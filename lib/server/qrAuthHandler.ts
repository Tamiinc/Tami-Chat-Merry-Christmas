import crypto from 'crypto';
import fs from 'fs';
import {
  assertActiveAccountServer,
  createJsonResponse,
  createRequestId,
  encodeBase64Url,
  firestoreGetDoc,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  getServiceAccountCredentials,
  logServerError,
  logServerEvent,
  requireAuthenticatedCaller,
  TokenAuthError,
  type VerifiedFirebaseUser,
} from './firebaseServer.js';
import { isKnownActiveUserDevice } from './deviceLocationHandler.js';
import { handleIpLocationRequest } from './ipLocationHandler.js';

export type QrLoginStatus =
  | 'pending'
  | 'scanned'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'consumed';

export interface StoredQrLoginSession {
  sessionId: string;
  pollSecretHash: string;
  status: QrLoginStatus;
  targetDeviceId: string;
  targetDeviceName: string;
  targetBrowser: string;
  targetOs: string;
  targetPlatform: string;
  locationLabel: string;
  createdAtMs: number;
  expiresAtMs: number;
  scannedByUid: string | null;
  scannedAtMs: number | null;
  confirmUnlockAtMs: number | null;
  isUnknownDevice: boolean | null;
  approvedAtMs: number | null;
  rejectedAtMs: number | null;
  customToken: string | null;
}

export interface QrAuthStore {
  getSession(sessionId: string): Promise<StoredQrLoginSession | null>;
  saveSession(session: StoredQrLoginSession): Promise<void>;
}

export interface QrAuthHandlerDeps {
  store?: QrAuthStore;
  now?: () => number;
  authenticateCaller?: (
    headers: Record<string, string | string[] | undefined>
  ) => Promise<{ user: VerifiedFirebaseUser; idToken: string }>;
  checkAccountActive?: (
    uid: string,
    idToken: string | null,
    caller: VerifiedFirebaseUser
  ) => Promise<void>;
  isKnownDevice?: (uid: string, deviceId: string, idToken?: string) => Promise<boolean>;
  hasCustomTokenAuthority?: () => boolean;
  mintCustomToken?: (uid: string) => Promise<string>;
  resolveIpLocation?: (
    headers: Record<string, string | string[] | undefined>,
    clientIp?: string | null
  ) => Promise<string>;
}

const QR_SESSION_TTL_MS = 180 * 1000;
const UNKNOWN_DEVICE_WAIT_MS = 5000;
const VALID_SESSION_ID_REGEX = /^qr_[a-zA-Z0-9_-]{12,96}$/;
const STATE_FILE_PATH = '/tmp/tami_qr_sessions_v1.json';

const memorySessions = new Map<string, StoredQrLoginSession>();
let cacheLoaded = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function ensureCacheLoaded() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    if (!fs.existsSync(STATE_FILE_PATH)) return;
    const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, StoredQrLoginSession>;
    const now = Date.now();
    for (const [id, item] of Object.entries(parsed || {})) {
      if (item && item.sessionId && item.expiresAtMs + 60_000 > now) {
        memorySessions.set(id, item);
      }
    }
  } catch {
    // Ignore corrupt temp cache
  }
}

function scheduleCacheFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      const now = Date.now();
      const pruned: Record<string, StoredQrLoginSession> = {};
      for (const [id, s] of memorySessions.entries()) {
        if (s.expiresAtMs + 120_000 > now) {
          pruned[id] = s;
        } else {
          memorySessions.delete(id);
        }
      }
      fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(pruned), 'utf8');
    } catch {
      // Non-fatal on read-only fs
    }
  }, 150);
  flushTimer.unref?.();
}

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function verifySecretConstantTime(providedSecret: string, expectedHash: string): boolean {
  if (!providedSecret || !expectedHash) return false;
  const providedHash = hashSecret(providedSecret);
  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeField(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().replace(/[\r\n\t]+/g, ' ');
  return (cleaned || fallback).slice(0, maxLen);
}

export function hasFirebaseCustomTokenSigningAuthority(): boolean {
  return Boolean(getServiceAccountCredentials());
}

export async function createFirebaseCustomTokenServer(uid: string): Promise<string> {
  const creds = getServiceAccountCredentials();
  if (!creds) {
    throw new Error('SERVICE_ACCOUNT_NOT_CONFIGURED');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = encodeBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payloadB64 = encodeBase64Url(
    JSON.stringify({
      iss: creds.client_email,
      sub: creds.client_email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: nowSec,
      exp: nowSec + 3600,
      uid,
    })
  );
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${payloadB64}`);
  signer.end();
  const signatureB64 = encodeBase64Url(signer.sign(creds.private_key));
  return `${headerB64}.${payloadB64}.${signatureB64}`;
}

const defaultStore: QrAuthStore = {
  async getSession(sessionId: string): Promise<StoredQrLoginSession | null> {
    ensureCacheLoaded();
    const local = memorySessions.get(sessionId);
    const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
    if (serviceToken) {
      try {
        const snap = await firestoreGetDoc(
          `qr_login_sessions/${encodeURIComponent(sessionId)}`,
          serviceToken
        );
        if (snap.exists && snap.data) {
          const remote = snap.data as unknown as StoredQrLoginSession;
          memorySessions.set(sessionId, remote);
          scheduleCacheFlush();
          return remote;
        }
      } catch {
        // Fallback to local memory/temp cache
      }
    }
    return local ? { ...local } : null;
  },

  async saveSession(session: StoredQrLoginSession): Promise<void> {
    ensureCacheLoaded();
    const copy: StoredQrLoginSession = { ...session };
    memorySessions.set(copy.sessionId, copy);
    scheduleCacheFlush();
    const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
    if (serviceToken) {
      try {
        await firestoreSetDoc(
          `qr_login_sessions/${encodeURIComponent(copy.sessionId)}`,
          copy as unknown as Record<string, unknown>,
          serviceToken
        );
      } catch {
        // Non-fatal fallback
      }
    }
  },
};

async function defaultResolveIpLocation(
  headers: Record<string, string | string[] | undefined>,
  clientIp?: string | null
): Promise<string> {
  try {
    const res = await handleIpLocationRequest({
      httpMethod: 'GET',
      headers,
      clientIp,
    });
    if (res.statusCode === 200 && res.body) {
      const geo = JSON.parse(res.body) as { city?: string; country?: string; ip?: string };
      const place = [geo.city, geo.country].filter(Boolean).join(', ');
      if (place) return place.slice(0, 100);
    }
  } catch {
    // Non-fatal location lookup
  }
  return 'Trình duyệt web';
}

function parseJsonBody(body?: string | null, bodyObj?: Record<string, any>): Record<string, any> {
  if (bodyObj && typeof bodyObj === 'object') return bodyObj;
  if (!body) return {};
  try {
    const parsed = JSON.parse(body);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new Error('INVALID_JSON');
  }
}

export function createQrAuthHandlers(deps: QrAuthHandlerDeps = {}) {
  const store = deps.store || defaultStore;
  const now = deps.now || (() => Date.now());
  const authenticateCaller = deps.authenticateCaller || requireAuthenticatedCaller;
  const checkAccountActive =
    deps.checkAccountActive ||
    (async (uid, idToken, caller) => {
      await assertActiveAccountServer(uid, idToken, caller);
    });
  const isKnownDevice = deps.isKnownDevice || isKnownActiveUserDevice;
  const hasCustomTokenAuthority =
    deps.hasCustomTokenAuthority || hasFirebaseCustomTokenSigningAuthority;
  const mintCustomToken = deps.mintCustomToken || createFirebaseCustomTokenServer;
  const resolveIpLocation = deps.resolveIpLocation || defaultResolveIpLocation;

  return async function handleRequest(req: {
    httpMethod: string;
    headers: Record<string, string | string[] | undefined>;
    body?: string | null;
    bodyObj?: Record<string, any>;
    query?: Record<string, string | string[] | undefined>;
    clientIp?: string | null;
    actionHint?: string;
  }) {
    const requestId = createRequestId();
    const method = (req.httpMethod || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      return createJsonResponse(204, {});
    }

    let body: Record<string, any> = {};
    if (method !== 'GET') {
      try {
        body = parseJsonBody(req.body, req.bodyObj);
      } catch {
        return createJsonResponse(400, { ok: false, error: 'INVALID_JSON', requestId });
      }
    }

    const rawAction =
      req.actionHint ||
      (Array.isArray(req.query?.action) ? req.query?.action[0] : req.query?.action) ||
      body.action ||
      '';
    const action = String(rawAction).trim().toLowerCase().replace(/^qr[_-]/, '');

    try {
      // 1. CREATE QR LOGIN SESSION (Desktop / unauthenticated browser)
      if (action === 'create') {
        if (method !== 'POST') {
          return createJsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED', requestId });
        }

        const currentMs = now();
        const sessionId = `qr_${encodeBase64Url(crypto.randomBytes(18))}`;
        const pollSecret = encodeBase64Url(crypto.randomBytes(24));

        const targetDeviceId = sanitizeField(
          body.deviceId,
          120,
          `dev-web-${encodeBase64Url(crypto.randomBytes(6))}`
        );
        const targetBrowser = sanitizeField(body.browser, 48, 'Trình duyệt Web');
        const targetOs = sanitizeField(body.os, 48, 'Thiết bị');
        const targetPlatform = sanitizeField(body.platform, 40, 'desktop-web');
        const targetDeviceName = sanitizeField(
          body.deviceName,
          90,
          `${targetBrowser} trên ${targetOs}`
        );
        const locationLabel = await resolveIpLocation(req.headers, req.clientIp);

        const session: StoredQrLoginSession = {
          sessionId,
          pollSecretHash: hashSecret(pollSecret),
          status: 'pending',
          targetDeviceId,
          targetDeviceName,
          targetBrowser,
          targetOs,
          targetPlatform,
          locationLabel,
          createdAtMs: currentMs,
          expiresAtMs: currentMs + QR_SESSION_TTL_MS,
          scannedByUid: null,
          scannedAtMs: null,
          confirmUnlockAtMs: null,
          isUnknownDevice: null,
          approvedAtMs: null,
          rejectedAtMs: null,
          customToken: null,
        };

        await store.saveSession(session);
        logServerEvent('qr_login_created', {
          requestId,
          sessionId,
          targetDeviceName,
        });

        return createJsonResponse(200, {
          ok: true,
          sessionId,
          pollSecret,
          expiresAtMs: session.expiresAtMs,
          lifetimeSec: Math.floor(QR_SESSION_TTL_MS / 1000),
          requestingDevice: {
            deviceId: targetDeviceId,
            deviceName: targetDeviceName,
            browser: targetBrowser,
            os: targetOs,
            platform: targetPlatform,
            locationLabel,
          },
          requestId,
        });
      }

      // 2. POLL QR STATUS (Desktop browser holding pollSecret)
      if (action === 'status') {
        if (method !== 'POST') {
          return createJsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED', requestId });
        }

        const sessionId = sanitizeField(body.sessionId, 128);
        const pollSecret = sanitizeField(body.pollSecret, 160);
        if (!VALID_SESSION_ID_REGEX.test(sessionId)) {
          return createJsonResponse(400, { ok: false, error: 'INVALID_SESSION_ID', requestId });
        }

        const session = await store.getSession(sessionId);
        if (!session) {
          return createJsonResponse(404, { ok: false, error: 'QR_SESSION_NOT_FOUND', requestId });
        }

        if (!verifySecretConstantTime(pollSecret, session.pollSecretHash)) {
          return createJsonResponse(403, { ok: false, error: 'INVALID_POLL_SECRET', requestId });
        }

        const currentMs = now();
        if (
          currentMs > session.expiresAtMs &&
          (session.status === 'pending' || session.status === 'scanned')
        ) {
          session.status = 'expired';
          await store.saveSession(session);
        }

        if (session.status === 'approved' && session.customToken) {
          const issuedToken = session.customToken;
          session.customToken = null;
          session.status = 'consumed';
          await store.saveSession(session);
          logServerEvent('qr_login_token_delivered', { requestId, sessionId });
          return createJsonResponse(200, {
            ok: true,
            status: 'approved',
            customToken: issuedToken,
            remainingSec: 0,
            requestId,
          });
        }

        return createJsonResponse(200, {
          ok: true,
          status: session.status,
          isUnknownDevice: session.isUnknownDevice,
          remainingSec: Math.max(0, Math.ceil((session.expiresAtMs - currentMs) / 1000)),
          requestId,
        });
      }

      // 3. AUTHENTICATED MOBILE ACTIONS: INSPECT, APPROVE, REJECT
      let caller: { user: VerifiedFirebaseUser; idToken: string };
      try {
        caller = await authenticateCaller(req.headers);
      } catch (err: any) {
        if (err instanceof TokenAuthError) {
          return createJsonResponse(err.status, { ok: false, error: err.message, requestId });
        }
        return createJsonResponse(401, { ok: false, error: 'UNAUTHORIZED', requestId });
      }

      await checkAccountActive(caller.user.uid, caller.idToken, caller.user);

      // 3a. INSPECT QR SESSION FROM SIGNED-IN PHONE
      if (action === 'inspect') {
        if (method !== 'GET' && method !== 'POST') {
          return createJsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED', requestId });
        }
        const rawSid =
          (Array.isArray(req.query?.sessionId) ? req.query?.sessionId[0] : req.query?.sessionId) ||
          body.sessionId;
        const sessionId = sanitizeField(rawSid, 128);
        if (!VALID_SESSION_ID_REGEX.test(sessionId)) {
          return createJsonResponse(400, { ok: false, error: 'INVALID_SESSION_ID', requestId });
        }

        const session = await store.getSession(sessionId);
        if (!session) {
          return createJsonResponse(404, {
            ok: false,
            error: 'QR_SESSION_NOT_FOUND',
            message: 'Mã QR không tồn tại hoặc đã bị hủy.',
            requestId,
          });
        }

        const currentMs = now();
        if (currentMs > session.expiresAtMs) {
          if (session.status === 'pending' || session.status === 'scanned') {
            session.status = 'expired';
            await store.saveSession(session);
          }
          return createJsonResponse(410, {
            ok: false,
            error: 'QR_EXPIRED',
            message: 'Mã QR đã hết hạn. Vui lòng tạo mã mới trên thiết bị cần đăng nhập.',
            requestId,
          });
        }

        if (
          session.status === 'approved' ||
          session.status === 'consumed' ||
          session.status === 'rejected'
        ) {
          return createJsonResponse(409, {
            ok: false,
            error: `QR_ALREADY_${session.status.toUpperCase()}`,
            message:
              session.status === 'rejected'
                ? 'Yêu cầu đăng nhập này đã bị từ chối.'
                : 'Mã QR này đã được sử dụng.',
            requestId,
          });
        }

        if (session.scannedByUid && session.scannedByUid !== caller.user.uid) {
          return createJsonResponse(409, {
            ok: false,
            error: 'QR_LOCKED_TO_OTHER_ACCOUNT',
            message: 'Mã QR này đang được xử lý bởi một tài khoản khác.',
            requestId,
          });
        }

        const knownDevice = await isKnownDevice(
          caller.user.uid,
          session.targetDeviceId,
          caller.idToken
        );
        const isUnknownDevice =
          session.isUnknownDevice !== null ? session.isUnknownDevice : !knownDevice;

        if (!session.scannedByUid) {
          session.scannedByUid = caller.user.uid;
          session.scannedAtMs = currentMs;
          session.isUnknownDevice = isUnknownDevice;
          session.confirmUnlockAtMs = isUnknownDevice
            ? currentMs + UNKNOWN_DEVICE_WAIT_MS
            : currentMs;
          session.status = 'scanned';
          await store.saveSession(session);
        }

        const confirmUnlockAtMs = session.confirmUnlockAtMs ?? currentMs;
        const remainingWaitMs = Math.max(0, confirmUnlockAtMs - currentMs);

        logServerEvent('qr_login_inspected', {
          requestId,
          sessionId,
          uid: caller.user.uid,
          isUnknownDevice: Boolean(session.isUnknownDevice),
        });

        return createJsonResponse(200, {
          ok: true,
          sessionId: session.sessionId,
          status: session.status,
          targetDevice: {
            deviceId: session.targetDeviceId,
            deviceName: session.targetDeviceName,
            browser: session.targetBrowser,
            os: session.targetOs,
            platform: session.targetPlatform,
            locationLabel: session.locationLabel,
          },
          isUnknownDevice: Boolean(session.isUnknownDevice),
          waitSeconds: session.isUnknownDevice ? Math.ceil(UNKNOWN_DEVICE_WAIT_MS / 1000) : 0,
          remainingWaitMs,
          confirmUnlockAtMs,
          expiresAtMs: session.expiresAtMs,
          requestId,
        });
      }

      // 3b. APPROVE QR LOGIN FROM SIGNED-IN PHONE
      if (action === 'approve') {
        if (method !== 'POST') {
          return createJsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED', requestId });
        }
        const sessionId = sanitizeField(body.sessionId, 128);
        if (!VALID_SESSION_ID_REGEX.test(sessionId)) {
          return createJsonResponse(400, { ok: false, error: 'INVALID_SESSION_ID', requestId });
        }

        const session = await store.getSession(sessionId);
        if (!session) {
          return createJsonResponse(404, { ok: false, error: 'QR_SESSION_NOT_FOUND', requestId });
        }

        const currentMs = now();
        if (currentMs > session.expiresAtMs) {
          session.status = 'expired';
          await store.saveSession(session);
          return createJsonResponse(410, {
            ok: false,
            error: 'QR_EXPIRED',
            message: 'Mã QR đã hết hạn.',
            requestId,
          });
        }

        if (session.status !== 'scanned' || session.scannedByUid !== caller.user.uid) {
          return createJsonResponse(409, {
            ok: false,
            error: 'QR_NOT_READY_FOR_APPROVAL',
            message: 'Phiên QR chưa sẵn sàng hoặc đã được xử lý.',
            requestId,
          });
        }

        if (session.isUnknownDevice && currentMs < (session.confirmUnlockAtMs || 0)) {
          const remainingWaitMs = Math.max(0, (session.confirmUnlockAtMs || 0) - currentMs);
          return createJsonResponse(429, {
            ok: false,
            error: 'CONFIRM_WAIT_REQUIRED',
            remainingWaitMs,
            message: `Vui lòng đợi đủ 5 giây cảnh báo bảo mật trước khi xác thực (${Math.ceil(
              remainingWaitMs / 1000
            )}s).`,
            requestId,
          });
        }

        if (!hasCustomTokenAuthority()) {
          return createJsonResponse(503, {
            ok: false,
            error: 'SERVICE_ACCOUNT_NOT_CONFIGURED',
            message:
              'Máy chủ chưa cấu hình FIREBASE_SERVICE_ACCOUNT_JSON để cấp phiên đăng nhập QR an toàn.',
            requestId,
          });
        }

        const customToken = await mintCustomToken(caller.user.uid);
        session.customToken = customToken;
        session.status = 'approved';
        session.approvedAtMs = currentMs;
        await store.saveSession(session);

        logServerEvent('qr_login_approved', {
          requestId,
          sessionId,
          uid: caller.user.uid,
          isUnknownDevice: Boolean(session.isUnknownDevice),
        });

        return createJsonResponse(200, {
          ok: true,
          sessionId: session.sessionId,
          status: 'approved',
          approvedAtMs: currentMs,
          requestId,
        });
      }

      // 3c. REJECT QR LOGIN FROM SIGNED-IN PHONE
      if (action === 'reject') {
        if (method !== 'POST') {
          return createJsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED', requestId });
        }
        const sessionId = sanitizeField(body.sessionId, 128);
        if (!VALID_SESSION_ID_REGEX.test(sessionId)) {
          return createJsonResponse(400, { ok: false, error: 'INVALID_SESSION_ID', requestId });
        }

        const session = await store.getSession(sessionId);
        if (!session) {
          return createJsonResponse(404, { ok: false, error: 'QR_SESSION_NOT_FOUND', requestId });
        }

        if (
          session.scannedByUid &&
          session.scannedByUid !== caller.user.uid
        ) {
          return createJsonResponse(403, { ok: false, error: 'FORBIDDEN', requestId });
        }

        const currentMs = now();
        session.status = 'rejected';
        session.customToken = null;
        session.rejectedAtMs = currentMs;
        await store.saveSession(session);

        logServerEvent('qr_login_rejected', {
          requestId,
          sessionId,
          uid: caller.user.uid,
        });

        return createJsonResponse(200, {
          ok: true,
          sessionId: session.sessionId,
          status: 'rejected',
          requestId,
        });
      }

      return createJsonResponse(400, { ok: false, error: 'UNKNOWN_QR_AUTH_ACTION', requestId });
    } catch (err: any) {
      if (err instanceof TokenAuthError) {
        return createJsonResponse(err.status, { ok: false, error: err.message, requestId });
      }
      logServerError('qr_auth_handler_error', err, { requestId, action });
      return createJsonResponse(500, {
        ok: false,
        error: 'QR_AUTH_INTERNAL_ERROR',
        message: 'Không thể xử lý yêu cầu đăng nhập QR lúc này.',
        requestId,
      });
    }
  };
}

export const handleQrAuthRequest = createQrAuthHandlers();
