import crypto from 'crypto';
import fs from 'fs';
import QRCode from 'qrcode';
import {
  assertActiveAccountServer,
  createJsonResponse,
  firestoreGetDoc,
  firestoreRunQuery,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  getRequestHeader,
  logServerError,
  logServerEvent,
  requireAuthenticatedCaller,
  revokeUserRefreshTokensServer,
  TokenAuthError,
  type VerifiedFirebaseUser,
} from './firebaseServer.js';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodesBatch,
  generateTotpSecret,
  maskTotpSecret,
  mintTwoFactorSessionToken,
  TOTP_PERIOD_SEC,
  verifyHashedRecoveryCode,
  verifyTotpCode,
  verifyTwoFactorSessionToken,
  type HashedRecoveryCodeRecord,
} from './totpCrypto.js';

export const TWO_FA_MAX_FAILED_ATTEMPTS = 5;
export const TWO_FA_SETUP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const TWO_FA_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes
export const TWO_FA_SENSITIVE_REAUTH_AGE_SEC = 30 * 60; // 30 minutes
const TWO_FA_ISSUER = 'Tami Chat';
const LOCAL_2FA_STATE_FILE = '/tmp/tami_2fa_state_v1.json';

export interface UserTwoFactorSecretRecord {
  uid: string;
  enabled: boolean;
  generation: number;
  digits?: 6 | 8;
  secretEncrypted: string | null;
  pendingSecretEncrypted: string | null;
  pendingMode: 'enable' | 'relink' | null;
  pendingDigits?: 6 | 8 | null;
  pendingExpiresAtMs: number | null;
  lastUsedStep: number | null;
  failedAttempts: number;
  lockoutUntilMs: number | null;
  recoveryCodes: HashedRecoveryCodeRecord[];
  enabledAtMs: number | null;
  authenticatorLinkedAtMs: number | null;
  updatedAtMs: number;
}

export interface TwoFactorSessionRecord {
  sessionId: string;
  uid: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  browser: string;
  os: string;
  ipAddress: string | null;
  city: string | null;
  country: string | null;
  isOnline: boolean;
  twoFactorVerified: boolean;
  authMethod: 'totp' | 'recovery' | 'setup' | 'password';
  authTime: number;
  generation: number;
  loginAtMs: number;
  lastSeenAtMs: number;
  expiresAtMs: number;
  revokedAtMs: number | null;
  revokedByDeviceId?: string | null;
  status: 'active' | 'revoked' | 'expired';
}

export interface TwoFactorAuditLogEntry {
  logId: string;
  uid: string;
  eventType: string;
  deviceId: string;
  ipAddress: string | null;
  userAgent: string | null;
  success: boolean;
  reason?: string;
  createdAtMs: number;
}

export interface SecurityNotificationPayload {
  id: string;
  uid: string;
  type: 'security_2fa';
  title: string;
  message: string;
  createdAtMs: number;
  read: boolean;
  deviceId?: string;
  ipAddress?: string | null;
}

export interface TwoFactorStore {
  getSecretRecord(uid: string): Promise<UserTwoFactorSecretRecord | null>;
  saveSecretRecord(record: UserTwoFactorSecretRecord): Promise<void>;
  getUserDoc(uid: string): Promise<{ exists: boolean; data: Record<string, any> | null }>;
  patchUserTwoFactorFields(
    uid: string,
    patch: {
      twoFactorEnabled?: boolean;
      twoFactorUpdatedAtMs?: number | null;
      verifiedAuthTimes?: number[];
      sessionRevokedAtMs?: number | null;
    }
  ): Promise<void>;
  getSession(sessionId: string): Promise<TwoFactorSessionRecord | null>;
  saveSession(session: TwoFactorSessionRecord): Promise<void>;
  listSessionsForUser(uid: string): Promise<TwoFactorSessionRecord[]>;
  listTrackedDevicesForUser(uid: string): Promise<Array<Record<string, any>>>;
  markTrackedDeviceLoggedOut(
    uid: string,
    deviceId: string,
    callerDeviceId?: string | null
  ): Promise<void>;
  writeAuditLog(entry: TwoFactorAuditLogEntry): Promise<void>;
  writeSecurityNotification(notif: SecurityNotificationPayload): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<{ ok: boolean; error?: string }>;
}

interface LocalFallback2FAState {
  secrets: Record<string, UserTwoFactorSecretRecord>;
  users: Record<string, Record<string, any>>;
  sessions: Record<string, TwoFactorSessionRecord>;
  auditLogs: TwoFactorAuditLogEntry[];
  notifications: SecurityNotificationPayload[];
}

function readLocal2FAState(): LocalFallback2FAState {
  try {
    if (!fs.existsSync(LOCAL_2FA_STATE_FILE)) {
      return { secrets: {}, users: {}, sessions: {}, auditLogs: [], notifications: [] };
    }
    const raw = fs.readFileSync(LOCAL_2FA_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      secrets: parsed?.secrets && typeof parsed.secrets === 'object' ? parsed.secrets : {},
      users: parsed?.users && typeof parsed.users === 'object' ? parsed.users : {},
      sessions: parsed?.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs : [],
      notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
    };
  } catch {
    return { secrets: {}, users: {}, sessions: {}, auditLogs: [], notifications: [] };
  }
}

function writeLocal2FAState(state: LocalFallback2FAState): void {
  try {
    fs.writeFileSync(
      LOCAL_2FA_STATE_FILE,
      JSON.stringify({
        ...state,
        auditLogs: state.auditLogs.slice(-200),
        notifications: state.notifications.slice(-200),
      }),
      'utf8'
    );
  } catch {
    // Best-effort tmp persistence
  }
}

function parseUserAgentSummary(uaRaw: string | null): {
  deviceName: string;
  platform: string;
  browser: string;
  os: string;
} {
  const ua = String(uaRaw || '');
  let browser = 'Trình duyệt Web';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Không rõ HĐH';
  let platform = 'Web';
  if (/iPhone|iPad|iOS/i.test(ua)) {
    os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
    platform = 'Mobile';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    platform = 'Mobile';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
    platform = 'Desktop';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
    platform = 'Desktop';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    platform = 'Desktop';
  }

  return {
    deviceName: `${browser} trên ${os}`,
    platform,
    browser,
    os,
  };
}

function extractClientIp(headers: Record<string, string | string[] | undefined>): string | null {
  const fwd = getRequestHeader(headers, 'x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return getRequestHeader(headers, 'x-real-ip') || null;
}

class FirestoreTwoFactorStore implements TwoFactorStore {
  private readonly callerIdToken?: string;

  constructor(callerIdToken?: string) {
    this.callerIdToken = callerIdToken;
  }

  private async getServiceToken(): Promise<string | null> {
    return getOptionalServiceAccountToken();
  }

  async getSecretRecord(uid: string): Promise<UserTwoFactorSecretRecord | null> {
    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      try {
        const doc = await firestoreGetDoc(`user_2fa_secrets/${uid}`, serviceToken);
        if (doc.exists && doc.data) {
          return doc.data as UserTwoFactorSecretRecord;
        }
      } catch (err) {
        logServerError('two_factor_get_secret_firestore', err, { uid });
      }
    }
    const local = readLocal2FAState();
    return local.secrets[uid] ? structuredClone(local.secrets[uid]) : null;
  }

  async saveSecretRecord(record: UserTwoFactorSecretRecord): Promise<void> {
    const local = readLocal2FAState();
    local.secrets[record.uid] = structuredClone(record);
    writeLocal2FAState(local);

    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      await firestoreSetDoc(
        `user_2fa_secrets/${record.uid}`,
        record as unknown as Record<string, unknown>,
        serviceToken
      ).catch((err) => {
        logServerError('two_factor_save_secret_firestore', err, { uid: record.uid });
      });
    }
  }

  async getUserDoc(uid: string): Promise<{ exists: boolean; data: Record<string, any> | null }> {
    const serviceToken = await this.getServiceToken();
    const bearer = serviceToken || this.callerIdToken || null;
    if (bearer) {
      try {
        const doc = await firestoreGetDoc(`users/${uid}`, bearer);
        if (doc.exists) {
          const local = readLocal2FAState();
          const localPatch = local.users[uid] || {};
          return { exists: true, data: { ...(doc.data || {}), ...localPatch } };
        }
      } catch {
        // Fallback to local state
      }
    }
    const local = readLocal2FAState();
    const u = local.users[uid];
    return { exists: Boolean(u), data: u ? structuredClone(u) : null };
  }

  async patchUserTwoFactorFields(
    uid: string,
    patch: {
      twoFactorEnabled?: boolean;
      twoFactorUpdatedAtMs?: number | null;
      verifiedAuthTimes?: number[];
      sessionRevokedAtMs?: number | null;
    }
  ): Promise<void> {
    const local = readLocal2FAState();
    local.users[uid] = { ...(local.users[uid] || { uid }), ...patch };
    writeLocal2FAState(local);

    const serviceToken = await this.getServiceToken();
    const bearer = serviceToken || this.callerIdToken || null;
    if (bearer) {
      const updatePayload: Record<string, unknown> = {};
      if (patch.twoFactorEnabled !== undefined) updatePayload.twoFactorEnabled = patch.twoFactorEnabled;
      if (patch.twoFactorUpdatedAtMs !== undefined) {
        updatePayload.twoFactorUpdatedAtMs = patch.twoFactorUpdatedAtMs;
      }
      if (patch.verifiedAuthTimes !== undefined) updatePayload.verifiedAuthTimes = patch.verifiedAuthTimes;
      if (patch.sessionRevokedAtMs !== undefined && serviceToken) {
        updatePayload.sessionRevokedAtMs = patch.sessionRevokedAtMs;
      }
      const fieldPaths = Object.keys(updatePayload);
      if (fieldPaths.length > 0) {
        await firestoreSetDoc(`users/${uid}`, updatePayload, bearer, fieldPaths).catch(() => {});
      }
    }
  }

  async getSession(sessionId: string): Promise<TwoFactorSessionRecord | null> {
    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      try {
        const doc = await firestoreGetDoc(`user_2fa_sessions/${sessionId}`, serviceToken);
        if (doc.exists && doc.data) {
          return doc.data as TwoFactorSessionRecord;
        }
      } catch {
        // Fallback to local
      }
    }
    const local = readLocal2FAState();
    return local.sessions[sessionId] ? structuredClone(local.sessions[sessionId]) : null;
  }

  async saveSession(session: TwoFactorSessionRecord): Promise<void> {
    const local = readLocal2FAState();
    local.sessions[session.sessionId] = structuredClone(session);
    writeLocal2FAState(local);

    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      await firestoreSetDoc(
        `user_2fa_sessions/${session.sessionId}`,
        session as unknown as Record<string, unknown>,
        serviceToken
      ).catch(() => {});
    }
  }

  async listSessionsForUser(uid: string): Promise<TwoFactorSessionRecord[]> {
    const byId = new Map<string, TwoFactorSessionRecord>();
    const local = readLocal2FAState();
    for (const s of Object.values(local.sessions)) {
      if (s.uid === uid) byId.set(s.sessionId, structuredClone(s));
    }

    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      try {
        const docs = await firestoreRunQuery(
          {
            from: [{ collectionId: 'user_2fa_sessions' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'uid' },
                op: 'EQUAL',
                value: { stringValue: uid },
              },
            },
            limit: 50,
          },
          serviceToken
        );
        for (const d of docs) {
          if (d.data?.sessionId) {
            byId.set(String(d.data.sessionId), d.data as TwoFactorSessionRecord);
          }
        }
      } catch {
        // Fallback to local entries
      }
    }

    return Array.from(byId.values()).sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);
  }

  async listTrackedDevicesForUser(uid: string): Promise<Array<Record<string, any>>> {
    const bearer = (await this.getServiceToken()) || this.callerIdToken || null;
    if (!bearer) return [];
    try {
      const docs = await firestoreRunQuery(
        {
          parentCollectionPath: `users/${uid}`,
          from: [{ collectionId: 'tracked_devices' }],
          limit: 50,
        },
        bearer
      );
      return docs.map((d) => ({ ...d.data, deviceId: d.data.deviceId || d.id }));
    } catch {
      return [];
    }
  }

  async markTrackedDeviceLoggedOut(
    uid: string,
    deviceId: string,
    callerDeviceId?: string | null
  ): Promise<void> {
    const bearer = (await this.getServiceToken()) || this.callerIdToken || null;
    if (!bearer || !deviceId) return;
    await firestoreSetDoc(
      `users/${uid}/tracked_devices/${deviceId}`,
      {
        status: 'logged_out',
        isOnline: false,
        revokedByDeviceId: callerDeviceId || null,
        updatedAtMs: Date.now(),
      },
      bearer,
      ['status', 'isOnline', 'revokedByDeviceId', 'updatedAtMs']
    ).catch(() => {});
  }

  async writeAuditLog(entry: TwoFactorAuditLogEntry): Promise<void> {
    const local = readLocal2FAState();
    local.auditLogs.push(structuredClone(entry));
    writeLocal2FAState(local);

    const serviceToken = await this.getServiceToken();
    if (serviceToken) {
      await firestoreSetDoc(
        `user_2fa_logs/${entry.logId}`,
        entry as unknown as Record<string, unknown>,
        serviceToken
      ).catch(() => {});
    }
  }

  async writeSecurityNotification(notif: SecurityNotificationPayload): Promise<void> {
    const local = readLocal2FAState();
    local.notifications.push(structuredClone(notif));
    writeLocal2FAState(local);

    const bearer = (await this.getServiceToken()) || this.callerIdToken || null;
    if (bearer) {
      await firestoreSetDoc(
        `users/${notif.uid}/notifications/${notif.id}`,
        notif as unknown as Record<string, unknown>,
        bearer
      ).catch(() => {});
    }
  }

  async revokeRefreshTokens(uid: string): Promise<{ ok: boolean; error?: string }> {
    return revokeUserRefreshTokensServer(uid);
  }
}

export function normalizeTwoFactorAction(raw?: string): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  const map: Record<string, string> = {
    status: 'status',
    '2fa_status': 'status',
    setup: 'setup',
    '2fa_setup_start': 'setup',
    verify_setup: 'verify_setup',
    '2fa_setup_verify': 'verify_setup',
    cancel_setup: 'cancel_setup',
    '2fa_setup_cancel': 'cancel_setup',
    login: 'login',
    '2fa_login_verify': 'login',
    recovery: 'recovery',
    '2fa_recovery_verify': 'recovery',
    sessions: 'sessions',
    '2fa_sessions': 'sessions',
    sessions_revoke: 'sessions_revoke',
    '2fa_sessions_revoke': 'sessions_revoke',
    regenerate_recovery_codes: 'regenerate_recovery_codes',
    '2fa_recovery_regenerate': 'regenerate_recovery_codes',
    disable: 'disable',
    '2fa_disable': 'disable',
  };
  return map[cleaned] || cleaned;
}

async function resolveSessionVerificationState(params: {
  caller: VerifiedFirebaseUser;
  headers: Record<string, string | string[] | undefined>;
  deviceId: string;
  record: UserTwoFactorSecretRecord | null;
  userData: Record<string, any> | null;
  store: TwoFactorStore;
  nowMs: number;
}): Promise<{ verified: boolean; reason: string | null; claimsSessionId?: string }> {
  const enabled = Boolean(params.record?.enabled || params.userData?.twoFactorEnabled);
  if (!enabled) {
    return { verified: true, reason: null };
  }

  const token = getRequestHeader(params.headers, 'x-tami-2fa-session');
  if (!token) {
    return { verified: false, reason: 'MISSING_2FA_SESSION_TOKEN' };
  }

  const verifiedToken = verifyTwoFactorSessionToken(token, params.nowMs);
  if (!verifiedToken.ok) {
    return { verified: false, reason: verifiedToken.reason };
  }

  const { claims } = verifiedToken;
  if (claims.uid !== params.caller.uid) {
    return { verified: false, reason: 'UID_MISMATCH' };
  }

  if (params.deviceId && claims.deviceId && claims.deviceId !== params.deviceId) {
    return { verified: false, reason: 'DEVICE_MISMATCH' };
  }

  const callerAuthTime = Math.floor(params.caller.authTime || 0);
  if (callerAuthTime > 0 && claims.authTime > 0 && claims.authTime !== callerAuthTime) {
    return { verified: false, reason: 'AUTH_TIME_CHANGED' };
  }

  const expectedGen = params.record?.generation ?? 1;
  if (claims.generation !== expectedGen) {
    return { verified: false, reason: 'TWO_FACTOR_GENERATION_ROTATED' };
  }

  const sessionRevokedAtMs = Number(params.userData?.sessionRevokedAtMs || 0);
  if (sessionRevokedAtMs > 0 && claims.issuedAtMs <= sessionRevokedAtMs) {
    return { verified: false, reason: 'ALL_SESSIONS_REVOKED' };
  }

  const storedSession = await params.store.getSession(claims.sessionId);
  if (!storedSession || storedSession.revokedAtMs != null || storedSession.status !== 'active') {
    return { verified: false, reason: 'SESSION_REVOKED' };
  }

  return { verified: true, reason: null, claimsSessionId: claims.sessionId };
}

export async function assertTwoFactorVerifiedForServerCaller(params: {
  caller: VerifiedFirebaseUser;
  headers: Record<string, string | string[] | undefined>;
  userData: Record<string, any> | null;
  store?: TwoFactorStore;
  nowMs?: number;
}): Promise<void> {
  const store = params.store || new FirestoreTwoFactorStore();
  const nowMs = params.nowMs ?? Date.now();
  const record = await store.getSecretRecord(params.caller.uid);
  const enabled = Boolean(params.userData?.twoFactorEnabled || record?.enabled);
  if (!enabled) return;

  const deviceId = getRequestHeader(params.headers, 'x-tami-device-id') || 'web-browser';
  const check = await resolveSessionVerificationState({
    caller: params.caller,
    headers: params.headers,
    deviceId,
    record,
    userData: params.userData,
    store,
    nowMs,
  });

  if (!check.verified) {
    throw new TokenAuthError('TWO_FACTOR_REQUIRED', 403);
  }
}

function buildStatusPayload(params: {
  record: UserTwoFactorSecretRecord | null;
  userData: Record<string, any> | null;
  sessionVerified: boolean;
  sessionReason: string | null;
  activeSessionsCount: number;
  currentDeviceId: string;
  caller: VerifiedFirebaseUser;
  nowMs: number;
}) {
  const record = params.record;
  const enabled = Boolean(record?.enabled || params.userData?.twoFactorEnabled);
  const pendingValid = Boolean(
    record?.pendingSecretEncrypted &&
      record?.pendingExpiresAtMs &&
      record.pendingExpiresAtMs > params.nowMs
  );
  const unusedRecovery = (record?.recoveryCodes || []).filter((r) => r.usedAtMs == null).length;

  let maskedSecret: string | null = null;
  if (record?.secretEncrypted) {
    const plain = decryptTotpSecret(record.secretEncrypted);
    if (plain) maskedSecret = maskTotpSecret(plain);
  }

  const nowSec = Math.floor(params.nowMs / 1000);
  const authTime = Math.floor(params.caller.authTime || 0);
  const requiresReauthForChanges =
    authTime > 0 && nowSec - authTime > TWO_FA_SENSITIVE_REAUTH_AGE_SEC;

  return {
    enabled,
    twoFactorRequired: enabled,
    sessionVerified: enabled ? params.sessionVerified : true,
    sessionReason: enabled ? params.sessionReason : null,
    digits: record?.digits || 6,
    pendingSetup: pendingValid,
    pendingMode: pendingValid ? record?.pendingMode || null : null,
    pendingDigits: pendingValid ? record?.pendingDigits || 6 : null,
    pendingExpiresAtMs: pendingValid ? record?.pendingExpiresAtMs || null : null,
    enabledAtMs: record?.enabledAtMs ?? null,
    authenticatorLinkedAtMs: record?.authenticatorLinkedAtMs ?? null,
    updatedAtMs: record?.updatedAtMs ?? null,
    recoveryCodesRemaining: enabled ? unusedRecovery : 0,
    maskedSecret,
    lockoutUntilMs:
      record?.lockoutUntilMs && record.lockoutUntilMs > params.nowMs ? record.lockoutUntilMs : null,
    failedAttempts: record?.failedAttempts ?? 0,
    activeSessionsCount: params.activeSessionsCount,
    currentDeviceId: params.currentDeviceId,
    requiresReauthForChanges,
  };
}

function emptySecretRecord(uid: string, nowMs: number): UserTwoFactorSecretRecord {
  return {
    uid,
    enabled: false,
    generation: 0,
    digits: 6,
    secretEncrypted: null,
    pendingSecretEncrypted: null,
    pendingMode: null,
    pendingDigits: null,
    pendingExpiresAtMs: null,
    lastUsedStep: null,
    failedAttempts: 0,
    lockoutUntilMs: null,
    recoveryCodes: [],
    enabledAtMs: null,
    authenticatorLinkedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export async function handleTwoFactorRequest(
  req: {
    httpMethod: string;
    headers: Record<string, string | string[] | undefined>;
    body?: string | null;
    bodyObj?: Record<string, any>;
    query?: Record<string, string | string[] | undefined>;
    actionHint?: string;
  },
  deps?: {
    store?: TwoFactorStore;
    verifyCaller?: (
      headers: Record<string, string | string[] | undefined>
    ) => Promise<{ user: VerifiedFirebaseUser; idToken: string }>;
    nowMs?: () => number;
  }
): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  if (req.httpMethod === 'OPTIONS') {
    return createJsonResponse(204, {});
  }

  const nowMs = deps?.nowMs ? deps.nowMs() : Date.now();
  const rawAction =
    req.actionHint ||
    (Array.isArray(req.query?.action) ? req.query?.action[0] : req.query?.action) ||
    '';
  const action = normalizeTwoFactorAction(rawAction);

  let bodyObj: Record<string, any> = {};
  if (req.bodyObj && typeof req.bodyObj === 'object') {
    bodyObj = req.bodyObj;
  } else if (typeof req.body === 'string' && req.body.trim()) {
    try {
      bodyObj = JSON.parse(req.body);
    } catch {
      return createJsonResponse(400, {
        error: 'INVALID_JSON',
        message: 'Dữ liệu gửi lên không hợp lệ.',
      });
    }
  }

  let caller: VerifiedFirebaseUser;
  let idToken: string;
  try {
    const authRes = deps?.verifyCaller
      ? await deps.verifyCaller(req.headers)
      : await requireAuthenticatedCaller(req.headers);
    caller = authRes.user;
    idToken = authRes.idToken;
  } catch (err: any) {
    const status = err instanceof TokenAuthError ? err.status : 401;
    return createJsonResponse(status, {
      error: err?.message || 'UNAUTHORIZED',
      message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
    });
  }

  const store = deps?.store || new FirestoreTwoFactorStore(idToken);
  const userDoc = await store.getUserDoc(caller.uid);
  const userData = userDoc.data;

  try {
    const accountStatus = String(userData?.account_status || 'active');
    if (accountStatus !== 'active') {
      throw new TokenAuthError(`ACCOUNT_${accountStatus.toUpperCase()}`, 403);
    }
    if (!deps?.store) {
      const dbToken = (await getOptionalServiceAccountToken()) || idToken;
      await assertActiveAccountServer(caller.uid, dbToken, caller);
    }
  } catch (err: any) {
    const status = err instanceof TokenAuthError ? err.status : 403;
    return createJsonResponse(status, {
      error: err?.message || 'ACCOUNT_NOT_ACTIVE',
      message: 'Tài khoản hiện không ở trạng thái hoạt động.',
    });
  }

  const deviceId =
    String(bodyObj.deviceId || getRequestHeader(req.headers, 'x-tami-device-id') || 'web-browser').trim() ||
    'web-browser';
  const ipAddress = extractClientIp(req.headers);
  const userAgent = getRequestHeader(req.headers, 'user-agent') || null;
  const uaInfo = parseUserAgentSummary(userAgent);

  let record = (await store.getSecretRecord(caller.uid)) || emptySecretRecord(caller.uid, nowMs);

  const emitAuditAndNotif = async (
    eventType: string,
    success: boolean,
    opts?: { reason?: string; title?: string; message?: string }
  ) => {
    await store.writeAuditLog({
      logId: `log_${nowMs}_${crypto.randomBytes(4).toString('hex')}`,
      uid: caller.uid,
      eventType,
      deviceId,
      ipAddress,
      userAgent,
      success,
      reason: opts?.reason,
      createdAtMs: nowMs,
    });
    if (opts?.title && opts?.message) {
      await store.writeSecurityNotification({
        id: `notif_2fa_${nowMs}_${crypto.randomBytes(4).toString('hex')}`,
        uid: caller.uid,
        type: 'security_2fa',
        title: opts.title,
        message: opts.message,
        createdAtMs: nowMs,
        read: false,
        deviceId,
        ipAddress,
      });
    }
  };

  try {
    // 1. STATUS
    if (action === 'status') {
      const sessions = await store.listSessionsForUser(caller.uid);
      const activeSessions = sessions.filter((s) => s.revokedAtMs == null && s.status === 'active');
      const sessionState = await resolveSessionVerificationState({
        caller,
        headers: req.headers,
        deviceId,
        record,
        userData,
        store,
        nowMs,
      });
      return createJsonResponse(
        200,
        buildStatusPayload({
          record,
          userData,
          sessionVerified: sessionState.verified,
          sessionReason: sessionState.reason,
          activeSessionsCount: activeSessions.length,
          currentDeviceId: deviceId,
          caller,
          nowMs,
        })
      );
    }

    // 2. SETUP START (enable or relink)
    if (action === 'setup') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      const mode: 'enable' | 'relink' = bodyObj.mode === 'relink' ? 'relink' : 'enable';
      const requestedDigits: 6 | 8 = Number(bodyObj.digits) === 8 ? 8 : 6;

      if (mode === 'enable' && record.enabled) {
        return createJsonResponse(400, {
          error: 'TWO_FACTOR_ALREADY_ENABLED',
          message: 'Tài khoản đã bật xác minh hai bước (2FA). Hãy dùng tính năng liên kết lại.',
        });
      }

      if (mode === 'relink') {
        if (!record.enabled || !record.secretEncrypted) {
          return createJsonResponse(400, {
            error: 'TWO_FACTOR_NOT_ENABLED',
            message: 'Tài khoản chưa bật xác minh hai bước.',
          });
        }
        const currentPlain = decryptTotpSecret(record.secretEncrypted);
        if (!currentPlain) {
          return createJsonResponse(500, { error: 'SECRET_DECRYPT_FAILED' });
        }

        const currentOtp = String(bodyObj.currentOtp || bodyObj.otp || '').trim();
        const recoveryCode = String(bodyObj.recoveryCode || '').trim();
        if (recoveryCode) {
          const matchedRec = verifyHashedRecoveryCode({
            uid: caller.uid,
            inputCode: recoveryCode,
            records: record.recoveryCodes,
          });
          if (!matchedRec) {
            await emitAuditAndNotif('relink_start_failed', false, { reason: 'INVALID_RECOVERY_CODE' });
            return createJsonResponse(401, {
              error: 'INVALID_RECOVERY_CODE',
              message: 'Mã khôi phục không đúng hoặc đã được sử dụng.',
            });
          }
          matchedRec.usedAtMs = nowMs;
        } else {
          const otpCheck = verifyTotpCode({
            secretBase32: currentPlain,
            code: currentOtp,
            nowMs,
            lastUsedStep: record.lastUsedStep,
            digits: 'any',
          });
          if (!otpCheck.valid) {
            await emitAuditAndNotif('relink_start_failed', false, { reason: otpCheck.reason });
            return createJsonResponse(401, {
              error: otpCheck.reason === 'REPLAY_DETECTED' ? 'OTP_REPLAY_DETECTED' : 'INVALID_OTP',
              message: 'Mã OTP hiện tại không hợp lệ hoặc đã được sử dụng.',
            });
          }
          record.lastUsedStep = otpCheck.matchedStep ?? record.lastUsedStep;
        }
      }

      const { base32 } = generateTotpSecret(20);
      const accountLabel =
        caller.email ||
        String(userData?.email || userData?.username || caller.uid).trim() ||
        caller.uid;
      const otpauthUri = buildOtpAuthUri({
        issuer: TWO_FA_ISSUER,
        accountLabel,
        secretBase32: base32,
        digits: requestedDigits,
        period: TOTP_PERIOD_SEC,
        algorithm: 'SHA1',
      });
      const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
      });

      const expiresAtMs = nowMs + TWO_FA_SETUP_TTL_MS;
      record = {
        ...record,
        pendingSecretEncrypted: encryptTotpSecret(base32),
        pendingMode: mode,
        pendingDigits: requestedDigits,
        pendingExpiresAtMs: expiresAtMs,
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);
      await emitAuditAndNotif('setup_started', true, { reason: `${mode}:${requestedDigits}` });

      return createJsonResponse(200, {
        ok: true,
        mode,
        otpauthUri,
        qrDataUrl,
        manualEntryKey: base32,
        maskedSecret: maskTotpSecret(base32),
        issuer: TWO_FA_ISSUER,
        accountLabel,
        periodSeconds: TOTP_PERIOD_SEC,
        digits: requestedDigits,
        algorithm: 'SHA1',
        expiresAtMs,
      });
    }

    // 3. CANCEL SETUP
    if (action === 'cancel_setup') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      record = {
        ...record,
        pendingSecretEncrypted: null,
        pendingMode: null,
        pendingDigits: null,
        pendingExpiresAtMs: null,
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);
      return createJsonResponse(200, { ok: true, pendingSetup: false });
    }

    // 4. VERIFY SETUP (mandatory first OTP activates 2FA)
    if (action === 'verify_setup') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      if (!record.pendingSecretEncrypted || !record.pendingExpiresAtMs) {
        return createJsonResponse(400, {
          error: 'NO_PENDING_2FA_SETUP',
          message: 'Không có phiên thiết lập 2FA nào đang chờ. Vui lòng tạo mã QR mới.',
        });
      }
      if (nowMs > record.pendingExpiresAtMs) {
        record = {
          ...record,
          pendingSecretEncrypted: null,
          pendingMode: null,
          pendingDigits: null,
          pendingExpiresAtMs: null,
          updatedAtMs: nowMs,
        };
        await store.saveSecretRecord(record);
        return createJsonResponse(400, {
          error: 'PENDING_2FA_SETUP_EXPIRED',
          message: 'Mã QR thiết lập đã hết hạn sau 10 phút. Vui lòng tạo lại mã QR mới.',
        });
      }

      const pendingPlain = decryptTotpSecret(record.pendingSecretEncrypted);
      if (!pendingPlain) {
        return createJsonResponse(500, { error: 'PENDING_SECRET_DECRYPT_FAILED' });
      }

      const otpCheck = verifyTotpCode({
        secretBase32: pendingPlain,
        code: String(bodyObj.otp || ''),
        nowMs,
        digits: 'any',
      });
      if (!otpCheck.valid) {
        await emitAuditAndNotif('verify_setup_failed', false, { reason: otpCheck.reason });
        return createJsonResponse(401, {
          error: otpCheck.reason || 'INVALID_OTP',
          message: 'Mã OTP 6 hoặc 8 chữ số chưa khớp. Hãy kiểm tra thời gian thiết bị và nhập mã mới nhất.',
        });
      }

      const wasRelink = record.pendingMode === 'relink' && record.enabled;
      const newGeneration = (record.generation || 0) + 1;
      const effectiveDigits: 6 | 8 = otpCheck.matchedDigits || record.pendingDigits || 6;

      let plaintextCodes: string[] | undefined;
      let recoveryRecords = record.recoveryCodes || [];
      if (!wasRelink || Boolean(bodyObj.regenerateRecoveryCodes) || recoveryRecords.length === 0) {
        const batch = generateRecoveryCodesBatch(caller.uid, 10);
        plaintextCodes = batch.plaintextCodes;
        recoveryRecords = batch.hashedRecords;
      }

      // If relinking, revoke all existing sessions except newly issued one
      if (wasRelink) {
        const existingSessions = await store.listSessionsForUser(caller.uid);
        for (const s of existingSessions) {
          if (s.revokedAtMs == null) {
            await store.saveSession({
              ...s,
              revokedAtMs: nowMs,
              revokedByDeviceId: deviceId,
              isOnline: false,
              status: 'revoked',
            });
          }
        }
      }

      const prevAuthTimes = Array.isArray(userData?.verifiedAuthTimes)
        ? (userData!.verifiedAuthTimes as number[]).slice(-10)
        : [];
      const authTimeSec = Math.floor(caller.authTime || 0);
      const nextAuthTimes =
        authTimeSec > 0 && !prevAuthTimes.includes(authTimeSec)
          ? [...prevAuthTimes, authTimeSec]
          : prevAuthTimes;

      record = {
        ...record,
        enabled: true,
        generation: newGeneration,
        digits: effectiveDigits,
        secretEncrypted: record.pendingSecretEncrypted,
        pendingSecretEncrypted: null,
        pendingMode: null,
        pendingDigits: null,
        pendingExpiresAtMs: null,
        lastUsedStep: otpCheck.matchedStep ?? null,
        failedAttempts: 0,
        lockoutUntilMs: null,
        recoveryCodes: recoveryRecords,
        enabledAtMs: record.enabledAtMs || nowMs,
        authenticatorLinkedAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      await store.saveSecretRecord(record);
      await store.patchUserTwoFactorFields(caller.uid, {
        twoFactorEnabled: true,
        twoFactorUpdatedAtMs: nowMs,
        verifiedAuthTimes: nextAuthTimes,
      });

      const sessionId = `2fa_${nowMs}_${crypto.randomBytes(6).toString('hex')}`;
      const minted = mintTwoFactorSessionToken({
        uid: caller.uid,
        deviceId,
        authTime: authTimeSec,
        generation: newGeneration,
        sessionId,
        nowMs,
      });

      await store.saveSession({
        sessionId,
        uid: caller.uid,
        deviceId,
        deviceName: uaInfo.deviceName,
        platform: uaInfo.platform,
        browser: uaInfo.browser,
        os: uaInfo.os,
        ipAddress,
        city: null,
        country: null,
        isOnline: true,
        twoFactorVerified: true,
        authMethod: 'setup',
        authTime: authTimeSec,
        generation: newGeneration,
        loginAtMs: nowMs,
        lastSeenAtMs: nowMs,
        expiresAtMs: minted.claims.expiresAtMs,
        revokedAtMs: null,
        status: 'active',
      });

      await emitAuditAndNotif(wasRelink ? 'relink_completed' : '2fa_enabled', true, {
        title: wasRelink ? 'Đã liên kết lại Authenticator (2FA)' : 'Đã bật xác minh hai bước (2FA)',
        message: wasRelink
          ? `Ứng dụng Authenticator đã được đổi trên ${uaInfo.deviceName}.`
          : `Tài khoản đã được bảo vệ bằng mã Authenticator (${effectiveDigits} chữ số) từ ${uaInfo.deviceName}.`,
      });

      const activeSessions = (await store.listSessionsForUser(caller.uid)).filter(
        (s) => s.revokedAtMs == null && s.status === 'active'
      );

      return createJsonResponse(200, {
        ok: true,
        enabled: true,
        relinked: wasRelink,
        sessionVerified: true,
        sessionToken: minted.token,
        ...(plaintextCodes ? { recoveryCodes: plaintextCodes } : {}),
        status: buildStatusPayload({
          record,
          userData: { ...userData, twoFactorEnabled: true },
          sessionVerified: true,
          sessionReason: null,
          activeSessionsCount: activeSessions.length,
          currentDeviceId: deviceId,
          caller,
          nowMs,
        }),
      });
    }

    // 5. LOGIN VERIFY (TOTP 6 or 8 digits)
    if (action === 'login') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      if (!record.enabled || !record.secretEncrypted) {
        return createJsonResponse(400, {
          error: 'TWO_FACTOR_NOT_ENABLED',
          message: 'Tài khoản chưa bật xác minh hai bước.',
        });
      }

      if (record.lockoutUntilMs && record.lockoutUntilMs > nowMs) {
        return createJsonResponse(429, {
          error: 'TOO_MANY_ATTEMPTS',
          lockoutUntilMs: record.lockoutUntilMs,
          attemptsRemaining: 0,
          message: 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.',
        });
      }

      // Expired lockout resets counter cleanly
      if (record.lockoutUntilMs && record.lockoutUntilMs <= nowMs) {
        record.failedAttempts = 0;
        record.lockoutUntilMs = null;
      }

      const secretPlain = decryptTotpSecret(record.secretEncrypted);
      if (!secretPlain) {
        return createJsonResponse(500, { error: 'SECRET_DECRYPT_FAILED' });
      }

      const otpCheck = verifyTotpCode({
        secretBase32: secretPlain,
        code: String(bodyObj.otp || ''),
        nowMs,
        lastUsedStep: record.lastUsedStep,
        digits: 'any',
      });

      if (!otpCheck.valid) {
        if (otpCheck.reason === 'REPLAY_DETECTED') {
          await emitAuditAndNotif('login_otp_replay', false, { reason: 'OTP_REPLAY_DETECTED' });
          return createJsonResponse(401, {
            error: 'OTP_REPLAY_DETECTED',
            message: 'Mã OTP này vừa được sử dụng. Vui lòng đợi mã 30 giây tiếp theo trên Authenticator.',
          });
        }

        const nextFailed = (record.failedAttempts || 0) + 1;
        if (nextFailed >= TWO_FA_MAX_FAILED_ATTEMPTS) {
          const lockoutUntilMs = nowMs + TWO_FA_LOCKOUT_MS;
          record = {
            ...record,
            failedAttempts: nextFailed,
            lockoutUntilMs,
            updatedAtMs: nowMs,
          };
          await store.saveSecretRecord(record);
          await emitAuditAndNotif('login_lockout', false, {
            reason: 'TOO_MANY_ATTEMPTS',
            title: 'Cảnh báo: Khóa tạm thời xác minh 2FA',
            message: `Phát hiện ${nextFailed} lần nhập sai mã Authenticator liên tiếp trên ${uaInfo.deviceName}.`,
          });
          return createJsonResponse(429, {
            error: 'TOO_MANY_ATTEMPTS',
            lockoutUntilMs,
            failedAttempts: nextFailed,
            attemptsRemaining: 0,
            message: 'Đã nhập sai quá 5 lần. Tài khoản tạm khóa xác minh 2FA trong 5 phút.',
          });
        }

        record = {
          ...record,
          failedAttempts: nextFailed,
          updatedAtMs: nowMs,
        };
        await store.saveSecretRecord(record);
        await emitAuditAndNotif('login_otp_failed', false, { reason: otpCheck.reason });
        const attemptsRemaining = TWO_FA_MAX_FAILED_ATTEMPTS - nextFailed;
        return createJsonResponse(401, {
          error: otpCheck.reason === 'INVALID_FORMAT' ? 'INVALID_OTP_FORMAT' : 'INVALID_OTP',
          failedAttempts: nextFailed,
          attemptsRemaining,
          remainingAttempts: attemptsRemaining,
          message: `Mã OTP không đúng. Bạn còn ${attemptsRemaining} lượt thử.`,
        });
      }

      const existingSessions = await store.listSessionsForUser(caller.uid);
      const isNewDevice = !existingSessions.some((s) => s.deviceId === deviceId);

      record = {
        ...record,
        digits: otpCheck.matchedDigits || record.digits || 6,
        lastUsedStep: otpCheck.matchedStep ?? record.lastUsedStep,
        failedAttempts: 0,
        lockoutUntilMs: null,
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);

      const authTimeSec = Math.floor(caller.authTime || 0);
      const prevAuthTimes = Array.isArray(userData?.verifiedAuthTimes)
        ? (userData!.verifiedAuthTimes as number[]).slice(-10)
        : [];
      if (authTimeSec > 0 && !prevAuthTimes.includes(authTimeSec)) {
        await store.patchUserTwoFactorFields(caller.uid, {
          verifiedAuthTimes: [...prevAuthTimes, authTimeSec],
        });
      }

      const generation = record.generation || 1;
      const sessionId = `2fa_${nowMs}_${crypto.randomBytes(6).toString('hex')}`;
      const minted = mintTwoFactorSessionToken({
        uid: caller.uid,
        deviceId,
        authTime: authTimeSec,
        generation,
        sessionId,
        nowMs,
      });

      await store.saveSession({
        sessionId,
        uid: caller.uid,
        deviceId,
        deviceName: uaInfo.deviceName,
        platform: uaInfo.platform,
        browser: uaInfo.browser,
        os: uaInfo.os,
        ipAddress,
        city: null,
        country: null,
        isOnline: true,
        twoFactorVerified: true,
        authMethod: 'totp',
        authTime: authTimeSec,
        generation,
        loginAtMs: nowMs,
        lastSeenAtMs: nowMs,
        expiresAtMs: minted.claims.expiresAtMs,
        revokedAtMs: null,
        status: 'active',
      });

      await emitAuditAndNotif('login_verified_totp', true, {
        title: isNewDevice ? 'Đăng nhập từ thiết bị mới (2FA)' : undefined,
        message: isNewDevice
          ? `Tài khoản vừa xác minh 2FA thành công trên ${uaInfo.deviceName}.`
          : undefined,
      });

      return createJsonResponse(200, {
        ok: true,
        sessionVerified: true,
        sessionToken: minted.token,
        isNewDevice,
      });
    }

    // 6. RECOVERY CODE LOGIN
    if (action === 'recovery') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      if (!record.enabled) {
        return createJsonResponse(400, { error: 'TWO_FACTOR_NOT_ENABLED' });
      }
      if (record.lockoutUntilMs && record.lockoutUntilMs > nowMs) {
        return createJsonResponse(429, {
          error: 'TOO_MANY_ATTEMPTS',
          lockoutUntilMs: record.lockoutUntilMs,
          attemptsRemaining: 0,
        });
      }

      const matched = verifyHashedRecoveryCode({
        uid: caller.uid,
        inputCode: String(bodyObj.recoveryCode || ''),
        records: record.recoveryCodes || [],
      });

      if (!matched) {
        const nextFailed = (record.failedAttempts || 0) + 1;
        const hitLock = nextFailed >= TWO_FA_MAX_FAILED_ATTEMPTS;
        const lockoutUntilMs = hitLock ? nowMs + TWO_FA_LOCKOUT_MS : null;
        record = {
          ...record,
          failedAttempts: nextFailed,
          lockoutUntilMs,
          updatedAtMs: nowMs,
        };
        await store.saveSecretRecord(record);
        await emitAuditAndNotif('login_recovery_failed', false, { reason: 'INVALID_RECOVERY_CODE' });
        return createJsonResponse(hitLock ? 429 : 401, {
          error: hitLock ? 'TOO_MANY_ATTEMPTS' : 'INVALID_RECOVERY_CODE',
          lockoutUntilMs,
          attemptsRemaining: Math.max(0, TWO_FA_MAX_FAILED_ATTEMPTS - nextFailed),
          message: 'Mã khôi phục không đúng hoặc đã được sử dụng.',
        });
      }

      matched.usedAtMs = nowMs;
      record = {
        ...record,
        failedAttempts: 0,
        lockoutUntilMs: null,
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);

      const existingSessions = await store.listSessionsForUser(caller.uid);
      const isNewDevice = !existingSessions.some((s) => s.deviceId === deviceId);
      const authTimeSec = Math.floor(caller.authTime || 0);
      const generation = record.generation || 1;
      const sessionId = `2fa_${nowMs}_${crypto.randomBytes(6).toString('hex')}`;
      const minted = mintTwoFactorSessionToken({
        uid: caller.uid,
        deviceId,
        authTime: authTimeSec,
        generation,
        sessionId,
        nowMs,
      });

      await store.saveSession({
        sessionId,
        uid: caller.uid,
        deviceId,
        deviceName: uaInfo.deviceName,
        platform: uaInfo.platform,
        browser: uaInfo.browser,
        os: uaInfo.os,
        ipAddress,
        city: null,
        country: null,
        isOnline: true,
        twoFactorVerified: true,
        authMethod: 'recovery',
        authTime: authTimeSec,
        generation,
        loginAtMs: nowMs,
        lastSeenAtMs: nowMs,
        expiresAtMs: minted.claims.expiresAtMs,
        revokedAtMs: null,
        status: 'active',
      });

      const remaining = record.recoveryCodes.filter((c) => c.usedAtMs == null).length;
      await emitAuditAndNotif('login_verified_recovery', true, {
        title: 'Đã sử dụng mã khôi phục 2FA',
        message: `1 mã khôi phục dự phòng vừa được dùng trên ${uaInfo.deviceName}. Còn ${remaining} mã.`,
      });

      return createJsonResponse(200, {
        ok: true,
        sessionVerified: true,
        sessionToken: minted.token,
        recoveryCodesRemaining: remaining,
        isNewDevice,
      });
    }

    // 7. SESSIONS LIST
    if (action === 'sessions') {
      const sessions = await store.listSessionsForUser(caller.uid);
      const tracked = await store.listTrackedDevicesForUser(caller.uid);
      const trackedByDevice = new Map<string, Record<string, any>>();
      for (const d of tracked) {
        if (d.deviceId) trackedByDevice.set(String(d.deviceId), d);
      }

      const activeSessions = sessions
        .filter((s) => s.revokedAtMs == null && s.status === 'active')
        .map((s) => {
          const td = trackedByDevice.get(s.deviceId);
          return {
            sessionId: s.sessionId,
            deviceId: s.deviceId,
            deviceName: td?.deviceName || s.deviceName,
            platform: td?.platform || s.platform,
            browser: td?.browser || s.browser,
            os: td?.os || s.os,
            ipAddress: td?.ipAddress || s.ipAddress || null,
            city: td?.city || s.city || null,
            country: td?.country || s.country || null,
            isOnline: td?.isOnline ?? s.isOnline,
            isCurrentDevice: s.deviceId === deviceId,
            twoFactorVerified: s.twoFactorVerified,
            authMethod: s.authMethod,
            loginAtMs: s.loginAtMs,
            lastSeenAtMs: Math.max(s.lastSeenAtMs, Number(td?.lastSeenAtMs || 0)),
            status: s.status,
          };
        })
        .sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);

      return createJsonResponse(200, {
        ok: true,
        sessions: activeSessions,
        currentDeviceId: deviceId,
      });
    }

    // 8. SESSIONS REVOKE
    if (action === 'sessions_revoke') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      const scope: 'device' | 'all_other' | 'all' =
        bodyObj.scope === 'all' || bodyObj.scope === 'all_other' ? bodyObj.scope : 'device';
      const targetDeviceId = bodyObj.deviceId ? String(bodyObj.deviceId) : undefined;
      const targetSessionId = bodyObj.sessionId ? String(bodyObj.sessionId) : undefined;

      const sessions = await store.listSessionsForUser(caller.uid);
      let revokedCount = 0;
      let revokedSelf = false;

      for (const s of sessions) {
        if (s.revokedAtMs != null) continue;
        let match = false;
        if (scope === 'all') {
          match = true;
        } else if (scope === 'all_other') {
          match = s.deviceId !== deviceId;
        } else {
          match = Boolean(
            (targetSessionId && s.sessionId === targetSessionId) ||
              (targetDeviceId && s.deviceId === targetDeviceId)
          );
        }
        if (match) {
          await store.saveSession({
            ...s,
            revokedAtMs: nowMs,
            revokedByDeviceId: deviceId,
            isOnline: false,
            status: 'revoked',
          });
          await store.markTrackedDeviceLoggedOut(caller.uid, s.deviceId, deviceId);
          revokedCount += 1;
          if (s.deviceId === deviceId) revokedSelf = true;
        }
      }

      if (scope === 'all') {
        await store.revokeRefreshTokens(caller.uid);
        await store.patchUserTwoFactorFields(caller.uid, {
          sessionRevokedAtMs: nowMs,
        });
      }

      await emitAuditAndNotif('sessions_revoked', true, {
        reason: scope,
        title: scope === 'all' ? 'Đã đăng xuất khỏi tất cả thiết bị' : undefined,
        message:
          scope === 'all'
            ? `Toàn bộ phiên đăng nhập (${revokedCount}) đã được thu hồi từ ${uaInfo.deviceName}.`
            : undefined,
      });

      return createJsonResponse(200, {
        ok: true,
        scope,
        revokedCount,
        revokedSelf,
        ...(targetDeviceId ? { revokedDeviceId: targetDeviceId } : {}),
      });
    }

    // 9. REGENERATE RECOVERY CODES
    if (action === 'regenerate_recovery_codes') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      if (!record.enabled || !record.secretEncrypted) {
        return createJsonResponse(400, { error: 'TWO_FACTOR_NOT_ENABLED' });
      }
      const plainSecret = decryptTotpSecret(record.secretEncrypted);
      if (!plainSecret) {
        return createJsonResponse(500, { error: 'SECRET_DECRYPT_FAILED' });
      }

      const otpCheck = verifyTotpCode({
        secretBase32: plainSecret,
        code: String(bodyObj.currentOtp || bodyObj.otp || ''),
        nowMs,
        lastUsedStep: record.lastUsedStep,
        digits: 'any',
      });
      if (!otpCheck.valid) {
        return createJsonResponse(401, {
          error: otpCheck.reason === 'REPLAY_DETECTED' ? 'OTP_REPLAY_DETECTED' : 'INVALID_OTP',
          message: 'Mã OTP không đúng hoặc vừa được sử dụng.',
        });
      }

      const batch = generateRecoveryCodesBatch(caller.uid, 10);
      record = {
        ...record,
        lastUsedStep: otpCheck.matchedStep ?? record.lastUsedStep,
        recoveryCodes: batch.hashedRecords,
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);
      await emitAuditAndNotif('recovery_codes_regenerated', true, {
        title: 'Đã tạo mới bộ mã khôi phục 2FA',
        message: '10 mã khôi phục dự phòng mới đã được tạo; các mã cũ đã bị hủy.',
      });

      return createJsonResponse(200, {
        ok: true,
        recoveryCodes: batch.plaintextCodes,
      });
    }

    // 10. DISABLE 2FA
    if (action === 'disable') {
      if (req.httpMethod !== 'POST') {
        return createJsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      if (!record.enabled || !record.secretEncrypted) {
        return createJsonResponse(400, { error: 'TWO_FACTOR_NOT_ENABLED' });
      }

      const recoveryCode = String(bodyObj.recoveryCode || '').trim();
      if (recoveryCode) {
        const matched = verifyHashedRecoveryCode({
          uid: caller.uid,
          inputCode: recoveryCode,
          records: record.recoveryCodes || [],
        });
        if (!matched) {
          return createJsonResponse(401, {
            error: 'INVALID_RECOVERY_CODE',
            message: 'Mã khôi phục không hợp lệ hoặc đã được sử dụng.',
          });
        }
      } else {
        const plainSecret = decryptTotpSecret(record.secretEncrypted);
        if (!plainSecret) {
          return createJsonResponse(500, { error: 'SECRET_DECRYPT_FAILED' });
        }
        const otpCheck = verifyTotpCode({
          secretBase32: plainSecret,
          code: String(bodyObj.otp || bodyObj.currentOtp || ''),
          nowMs,
          lastUsedStep: record.lastUsedStep,
          digits: 'any',
        });
        if (!otpCheck.valid) {
          return createJsonResponse(401, {
            error: otpCheck.reason === 'REPLAY_DETECTED' ? 'OTP_REPLAY_DETECTED' : 'INVALID_OTP',
            message: 'Mã OTP không đúng hoặc đã hết hạn.',
          });
        }
      }

      const sessions = await store.listSessionsForUser(caller.uid);
      for (const s of sessions) {
        if (s.revokedAtMs == null) {
          await store.saveSession({
            ...s,
            revokedAtMs: nowMs,
            revokedByDeviceId: deviceId,
            isOnline: false,
            status: 'revoked',
          });
        }
      }

      record = {
        ...record,
        enabled: false,
        generation: (record.generation || 1) + 1,
        secretEncrypted: null,
        pendingSecretEncrypted: null,
        pendingMode: null,
        pendingDigits: null,
        pendingExpiresAtMs: null,
        failedAttempts: 0,
        lockoutUntilMs: null,
        recoveryCodes: [],
        updatedAtMs: nowMs,
      };
      await store.saveSecretRecord(record);
      await store.patchUserTwoFactorFields(caller.uid, {
        twoFactorEnabled: false,
        twoFactorUpdatedAtMs: nowMs,
      });

      await emitAuditAndNotif('2fa_disabled', true, {
        title: 'Đã tắt xác minh hai bước (2FA)',
        message: `Bảo mật 2FA đã được tắt từ ${uaInfo.deviceName}.`,
      });

      return createJsonResponse(200, {
        ok: true,
        enabled: false,
        twoFactorRequired: false,
      });
    }

    return createJsonResponse(400, {
      error: 'UNKNOWN_2FA_ACTION',
      message: `Hành động 2FA không hợp lệ: ${action || 'empty'}`,
    });
  } catch (err: any) {
    logServerError('two_factor_handler_unexpected', err, { uid: caller.uid, action });
    logServerEvent('two_factor_error', { uid: caller.uid, action, error: String(err?.message || err) });
    return createJsonResponse(500, {
      error: 'TWO_FACTOR_INTERNAL_ERROR',
      message: 'Không thể xử lý yêu cầu xác minh hai bước lúc này.',
    });
  }
}
