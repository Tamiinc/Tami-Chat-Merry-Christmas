import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import {
  isValidTamiAiPlanId,
  resolvePlanEntitlements,
  TAMI_AI_PLANS,
  type TamiAiEntitlements,
  type TamiAiPlanId,
} from '../../shared/tamiAiConfig.js';
import {
  firestoreGetDoc,
  firestoreRunQuery,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  logServerError,
  logServerEvent,
} from '../firebaseServer.js';

export type PaidAiPlanId = Exclude<TamiAiPlanId, 'free'>;

export interface StoredUserAiPlan {
  uid: string;
  planId: TamiAiPlanId;
  activatedAtMs: number;
  updatedAtMs: number;
  sourceCodeId?: string | null;
  grantedByUid?: string | null;
}

export type AiPlanCodeStatus = 'PENDING' | 'ACTIVATED' | 'REVOKED' | 'EXPIRED';

export interface StoredAiPlanQrCode {
  codeId: string;
  planId: PaidAiPlanId;
  planName: string;
  codeHash: string;
  codeMasked: string;
  signature: string;
  status: AiPlanCodeStatus;
  note?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAtMs: number;
  expiresAtMs: number;
  activatedByUid?: string | null;
  activatedByEmail?: string | null;
  activatedAtMs?: number | null;
  revokedAtMs?: number | null;
  updatedAtMs: number;
}

export interface IssuedAiPlanQrView {
  codeId: string;
  planId: PaidAiPlanId;
  planName: string;
  priceLabel: string;
  code: string;
  codeMasked: string;
  qrPayload: string;
  activateUrl: string;
  qrDataUrl: string;
  status: AiPlanCodeStatus;
  note?: string;
  createdAtMs: number;
  expiresAtMs: number;
}

const PLAN_CODES_COLLECTION = 'ai_plan_codes';
const LOCAL_STORE_PATH = '/tmp/tami_ai_plans_v1.json';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_TTL_MINUTES = 60 * 24 * 7; // 7 days default

interface LocalPlanStoreData {
  userPlans: Record<string, StoredUserAiPlan>;
  codes: Record<string, StoredAiPlanQrCode>;
}

const memoryUserPlans = new Map<string, StoredUserAiPlan>();
const memoryUserPlansFetchedAt = new Map<string, number>();
const USER_PLAN_CACHE_TTL_MS = 30_000;
const memoryCodes = new Map<string, StoredAiPlanQrCode>();
const codeMutexChains = new Map<string, Promise<unknown>>();
let loadedLocalFile = false;

function ensureLocalLoaded(): void {
  if (loadedLocalFile) return;
  loadedLocalFile = true;
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) return;
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalPlanStoreData>;
    if (parsed.userPlans && typeof parsed.userPlans === 'object') {
      for (const [k, v] of Object.entries(parsed.userPlans)) {
        if (v && typeof v === 'object') memoryUserPlans.set(k, v);
      }
    }
    if (parsed.codes && typeof parsed.codes === 'object') {
      for (const [k, v] of Object.entries(parsed.codes)) {
        if (v && typeof v === 'object') memoryCodes.set(k, v);
      }
    }
  } catch {
    // Ignore corrupt local file
  }
}

function persistLocalStore(): void {
  try {
    const dir = path.dirname(LOCAL_STORE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: LocalPlanStoreData = {
      userPlans: Object.fromEntries(memoryUserPlans.entries()),
      codes: Object.fromEntries(memoryCodes.entries()),
    };
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Best-effort local persistence
  }
}

async function withCodeMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = codeMutexChains.get(key) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate, () => gate);
  codeMutexChains.set(key, chained);
  try {
    await prev.catch(() => {});
    return await fn();
  } finally {
    release();
    if (codeMutexChains.get(key) === chained) {
      codeMutexChains.delete(key);
    }
  }
}

function getPlanSigningSecret(): string {
  const explicit =
    process.env.AI_PLAN_QR_SECRET?.trim() ||
    process.env.VERIFICATION_SIGNING_SECRET?.trim() ||
    process.env.AI_SECRETS_ENCRYPTION_KEY?.trim();
  if (explicit) return explicit;
  const scope =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    'tami-chat-default';
  return crypto
    .createHash('sha256')
    .update(`tami-ai-plan-qr-signing-v1:${scope}`)
    .digest('hex');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toUpperCase()).digest('hex');
}

function signCodeRecord(codeId: string, planId: PaidAiPlanId, codeHash: string): string {
  return crypto
    .createHmac('sha256', getPlanSigningSecret())
    .update(`${codeId}:${planId}:${codeHash}`)
    .digest('hex')
    .slice(0, 24);
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateHumanCode(planId: PaidAiPlanId): string {
  const bytes = crypto.randomBytes(10);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  const tag = planId === 'business' ? 'BIZ' : planId.toUpperCase();
  return `TAMI-${tag}-${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

function maskCode(code: string): string {
  const clean = code.trim().toUpperCase();
  if (clean.length <= 8) return `${clean.slice(0, 3)}••••`;
  return `${clean.slice(0, 10)}••••${clean.slice(-4)}`;
}

export function isPaidAiPlanId(val: unknown): val is PaidAiPlanId {
  return val === 'plus' || val === 'pro' || val === 'max' || val === 'business';
}

export async function getUserAiPlanRecord(
  uid: string,
  prefetchedUserData?: Record<string, any> | null
): Promise<StoredUserAiPlan> {
  ensureLocalLoaded();
  const nowMs = Date.now();
  const cached = memoryUserPlans.get(uid);
  const cachedAt = memoryUserPlansFetchedAt.get(uid) || 0;

  if (prefetchedUserData && typeof prefetchedUserData === 'object') {
    const tierRaw = prefetchedUserData.aiPlanTier;
    const planId: TamiAiPlanId = isValidTamiAiPlanId(tierRaw) ? tierRaw : 'free';
    const rec: StoredUserAiPlan = {
      uid,
      planId,
      activatedAtMs:
        Number(prefetchedUserData.aiPlanActivatedAtMs || prefetchedUserData.aiPlanUpdatedAtMs) ||
        (planId === 'free' ? 0 : nowMs),
      updatedAtMs: Number(prefetchedUserData.aiPlanUpdatedAtMs) || (planId === 'free' ? 0 : nowMs),
      sourceCodeId:
        typeof prefetchedUserData.aiPlanSourceCodeId === 'string'
          ? prefetchedUserData.aiPlanSourceCodeId
          : null,
    };
    memoryUserPlans.set(uid, rec);
    memoryUserPlansFetchedAt.set(uid, nowMs);
    return rec;
  }

  if (cached && isValidTamiAiPlanId(cached.planId) && nowMs - cachedAt < USER_PLAN_CACHE_TTL_MS) {
    return cached;
  }

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);

  if (serviceToken) {
    try {
      const snap = await firestoreGetDoc(`users/${encodeURIComponent(uid)}`, serviceToken);
      if (snap.exists && snap.data) {
        const tierRaw = snap.data.aiPlanTier;
        if (isValidTamiAiPlanId(tierRaw)) {
          const rec: StoredUserAiPlan = {
            uid,
            planId: tierRaw,
            activatedAtMs: Number(snap.data.aiPlanActivatedAtMs || snap.data.aiPlanUpdatedAtMs) || Date.now(),
            updatedAtMs: Number(snap.data.aiPlanUpdatedAtMs) || Date.now(),
            sourceCodeId:
              typeof snap.data.aiPlanSourceCodeId === 'string' ? snap.data.aiPlanSourceCodeId : null,
          };
          memoryUserPlans.set(uid, rec);
          memoryUserPlansFetchedAt.set(uid, Date.now());
          persistLocalStore();
          return rec;
        }
      }
      memoryUserPlansFetchedAt.set(uid, Date.now());
    } catch {
      // Fallback to local/memory record
    }
  }

  if (cached && isValidTamiAiPlanId(cached.planId)) {
    return cached;
  }

  return {
    uid,
    planId: 'free',
    activatedAtMs: 0,
    updatedAtMs: 0,
    sourceCodeId: null,
  };
}

export async function getUserAiEntitlements(
  uid: string,
  isAdmin: boolean,
  prefetchedUserData?: Record<string, any> | null
): Promise<TamiAiEntitlements> {
  if (isAdmin) {
    return resolvePlanEntitlements('business', true);
  }
  const rec = await getUserAiPlanRecord(uid, prefetchedUserData);
  return resolvePlanEntitlements(rec.planId, false);
}

export async function setUserAiPlan(params: {
  uid: string;
  planId: TamiAiPlanId;
  sourceCodeId?: string | null;
  grantedByUid?: string | null;
}): Promise<StoredUserAiPlan> {
  ensureLocalLoaded();
  const nowMs = Date.now();
  const rec: StoredUserAiPlan = {
    uid: params.uid,
    planId: params.planId,
    activatedAtMs: nowMs,
    updatedAtMs: nowMs,
    sourceCodeId: params.sourceCodeId || null,
    grantedByUid: params.grantedByUid || null,
  };
  memoryUserPlans.set(params.uid, rec);
  memoryUserPlansFetchedAt.set(params.uid, nowMs);
  persistLocalStore();

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  if (serviceToken) {
    try {
      const userPath = `users/${encodeURIComponent(params.uid)}`;
      const existing = await firestoreGetDoc(userPath, serviceToken);
      if (existing.exists && existing.data) {
        await firestoreSetDoc(
          userPath,
          {
            ...existing.data,
            aiPlanTier: params.planId,
            aiPlanUpdatedAtMs: nowMs,
            aiPlanActivatedAtMs: nowMs,
            aiPlanSourceCodeId: params.sourceCodeId || null,
          },
          serviceToken
        );
      }
    } catch (err) {
      logServerError('tami_ai_plan_user_write_failed', err, { uid: params.uid, planId: params.planId });
    }
  }

  return rec;
}

export async function createAiPlanQrActivation(params: {
  planId: PaidAiPlanId;
  adminUid: string;
  adminEmail: string;
  ttlMinutes?: number;
  note?: string;
  originUrl?: string;
}): Promise<IssuedAiPlanQrView> {
  ensureLocalLoaded();
  const nowMs = Date.now();
  const ttlMin = Math.min(60 * 24 * 90, Math.max(5, Math.floor(Number(params.ttlMinutes) || DEFAULT_TTL_MINUTES)));
  const expiresAtMs = nowMs + ttlMin * 60 * 1000;
  const codeId = `aip_${nowMs}_${crypto.randomBytes(5).toString('hex')}`;
  const rawCode = generateHumanCode(params.planId);
  const codeHash = sha256Hex(rawCode);
  const signature = signCodeRecord(codeId, params.planId, codeHash);
  const planDef = TAMI_AI_PLANS[params.planId];

  const record: StoredAiPlanQrCode = {
    codeId,
    planId: params.planId,
    planName: planDef.name,
    codeHash,
    codeMasked: maskCode(rawCode),
    signature,
    status: 'PENDING',
    note: typeof params.note === 'string' ? params.note.trim().slice(0, 140) : '',
    createdByUid: params.adminUid,
    createdByEmail: params.adminEmail,
    createdAtMs: nowMs,
    expiresAtMs,
    activatedByUid: null,
    activatedByEmail: null,
    activatedAtMs: null,
    revokedAtMs: null,
    updatedAtMs: nowMs,
  };

  memoryCodes.set(codeId, record);
  persistLocalStore();

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  if (serviceToken) {
    try {
      await firestoreSetDoc(
        `${PLAN_CODES_COLLECTION}/${encodeURIComponent(codeId)}`,
        record as unknown as Record<string, unknown>,
        serviceToken
      );
    } catch (err) {
      logServerError('tami_ai_plan_qr_firestore_save_failed', err, { codeId, planId: params.planId });
    }
  }

  const baseOrigin = (
    params.originUrl ||
    process.env.APP_URL ||
    'https://tami-chat.vercel.app'
  ).replace(/\/+$/, '');
  const queryStr = new URLSearchParams({
    activateAiPlan: '1',
    plan: params.planId,
    cid: codeId,
    code: rawCode,
    sig: signature,
  }).toString();
  const activateUrl = `${baseOrigin}/#/settings?${queryStr}`;
  const qrPayload = activateUrl;

  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 340,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });

  logServerEvent('tami_ai_plan_qr_created', {
    codeId,
    planId: params.planId,
    adminUid: params.adminUid,
    expiresAtMs,
  });

  return {
    codeId,
    planId: params.planId,
    planName: planDef.name,
    priceLabel: planDef.priceLabel,
    code: rawCode,
    codeMasked: record.codeMasked,
    qrPayload,
    activateUrl,
    qrDataUrl,
    status: record.status,
    note: record.note,
    createdAtMs: record.createdAtMs,
    expiresAtMs: record.expiresAtMs,
  };
}

export async function listAiPlanQrActivations(): Promise<
  Array<Omit<StoredAiPlanQrCode, 'codeHash' | 'signature'>>
> {
  ensureLocalLoaded();
  const nowMs = Date.now();
  const merged = new Map<string, StoredAiPlanQrCode>();

  for (const [k, v] of memoryCodes.entries()) {
    merged.set(k, v);
  }

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  if (serviceToken) {
    try {
      const docs = await firestoreRunQuery(
        {
          from: [{ collectionId: PLAN_CODES_COLLECTION }],
          orderBy: [{ field: { fieldPath: 'createdAtMs' }, direction: 'DESCENDING' }],
          limit: 40,
        },
        serviceToken
      );
      for (const d of docs) {
        const data = d.data as unknown as StoredAiPlanQrCode;
        if (data?.codeId) {
          merged.set(data.codeId, data);
          memoryCodes.set(data.codeId, data);
        }
      }
      persistLocalStore();
    } catch {
      // Fallback to local records
    }
  }

  return Array.from(merged.values())
    .map((item) => {
      const effectiveStatus: AiPlanCodeStatus =
        item.status === 'PENDING' && item.expiresAtMs > 0 && nowMs > item.expiresAtMs
          ? 'EXPIRED'
          : item.status;
      const { codeHash: _h, signature: _s, ...safe } = item;
      return {
        ...safe,
        status: effectiveStatus,
      };
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, 30);
}

export async function revokeAiPlanQrActivation(
  codeId: string,
  adminUid: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  ensureLocalLoaded();
  const cleanId = codeId.trim();
  if (!cleanId) return { ok: false, error: 'Thiếu mã QR cần thu hồi.' };

  return withCodeMutex(cleanId, async () => {
    const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
    let record: StoredAiPlanQrCode | null = memoryCodes.get(cleanId) || null;
    let updateTime: string | undefined;

    if (serviceToken) {
      const snap = await firestoreGetDoc(
        `${PLAN_CODES_COLLECTION}/${encodeURIComponent(cleanId)}`,
        serviceToken
      ).catch(() => ({ exists: false, data: null as any, updateTime: undefined }));
      if (snap.exists && snap.data) {
        record = snap.data as unknown as StoredAiPlanQrCode;
        updateTime = snap.updateTime ?? undefined;
      }
    }

    if (!record) {
      return { ok: false, error: 'Không tìm thấy mã QR gói AI này.' };
    }
    if (record.status === 'ACTIVATED') {
      return { ok: false, error: 'Mã QR này đã được người dùng kích hoạt trước đó.' };
    }

    const nowMs = Date.now();
    const updated: StoredAiPlanQrCode = {
      ...record,
      status: 'REVOKED',
      revokedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    memoryCodes.set(cleanId, updated);
    persistLocalStore();

    if (serviceToken) {
      await firestoreSetDoc(
        `${PLAN_CODES_COLLECTION}/${encodeURIComponent(cleanId)}`,
        updated as unknown as Record<string, unknown>,
        serviceToken,
        undefined,
        updateTime ? { updateTime } : undefined
      ).catch(() => {});
    }

    logServerEvent('tami_ai_plan_qr_revoked', { codeId: cleanId, adminUid });
    return { ok: true };
  });
}

export function extractAiPlanCodeInput(params: {
  rawPayload?: string;
  codeId?: string;
  code?: string;
  sig?: string;
}): { codeId: string; code: string; sig: string } {
  let codeId = (params.codeId || '').trim();
  let code = (params.code || '').trim();
  let sig = (params.sig || '').trim();
  const raw = (params.rawPayload || '').trim();

  if (raw) {
    if (raw.startsWith('{') && raw.endsWith('}')) {
      try {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        if (!codeId && typeof obj.codeId === 'string') codeId = obj.codeId.trim();
        if (!codeId && typeof obj.cid === 'string') codeId = obj.cid.trim();
        if (!code && typeof obj.code === 'string') code = obj.code.trim();
        if (!sig && typeof obj.sig === 'string') sig = obj.sig.trim();
      } catch {
        // Ignore invalid JSON
      }
    }

    const parseQuery = (qs: string) => {
      const p = new URLSearchParams(qs);
      const cid = p.get('cid') || p.get('codeId');
      const c = p.get('code');
      const s = p.get('sig');
      if (!codeId && cid) codeId = cid.trim();
      if (!code && c) code = c.trim();
      if (!sig && s) sig = s.trim();
    };

    const hashIdx = raw.indexOf('#');
    if (hashIdx >= 0) {
      const h = raw.slice(hashIdx + 1);
      const qIdx = h.indexOf('?');
      if (qIdx >= 0) parseQuery(h.slice(qIdx + 1));
    }
    const qIdx = raw.indexOf('?');
    if (qIdx >= 0) {
      const beforeHash = hashIdx > qIdx ? raw.slice(qIdx + 1, hashIdx) : raw.slice(qIdx + 1);
      parseQuery(beforeHash);
    }

    if (!code && /^TAMI-(?:PLUS|PRO|MAX|BIZ|BUSINESS)-[A-Z0-9-]{4,}$/i.test(raw)) {
      code = raw;
    }
  }

  return {
    codeId,
    code: code.toUpperCase(),
    sig: sig.toLowerCase(),
  };
}

export async function redeemAiPlanQrActivation(params: {
  uid: string;
  email: string;
  rawPayload?: string;
  codeId?: string;
  code?: string;
  sig?: string;
}): Promise<
  | { ok: true; planId: PaidAiPlanId; planName: string; message: string; entitlements: TamiAiEntitlements }
  | { ok: false; statusCode: number; error: string; message: string }
> {
  ensureLocalLoaded();
  const extracted = extractAiPlanCodeInput(params);
  if (!extracted.code) {
    return {
      ok: false,
      statusCode: 400,
      error: 'MISSING_CODE',
      message: 'Vui lòng quét mã QR hợp lệ hoặc nhập mã kích hoạt gói AI.',
    };
  }

  const submittedHash = sha256Hex(extracted.code);
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);

  let targetCodeId = extracted.codeId;
  if (!targetCodeId) {
    // Look up by codeHash in memory first, then Firestore
    for (const [id, rec] of memoryCodes.entries()) {
      if (constantTimeHexEqual(rec.codeHash, submittedHash)) {
        targetCodeId = id;
        break;
      }
    }
    if (!targetCodeId && serviceToken) {
      try {
        const docs = await firestoreRunQuery(
          {
            from: [{ collectionId: PLAN_CODES_COLLECTION }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'codeHash' },
                op: 'EQUAL',
                value: { stringValue: submittedHash },
              },
            },
            limit: 1,
          },
          serviceToken
        );
        const found = docs[0]?.data as unknown as StoredAiPlanQrCode | undefined;
        if (found?.codeId) {
          targetCodeId = found.codeId;
          memoryCodes.set(found.codeId, found);
        }
      } catch {
        // Ignore query error
      }
    }
  }

  if (!targetCodeId) {
    return {
      ok: false,
      statusCode: 404,
      error: 'INVALID_PLAN_CODE',
      message: 'Mã QR hoặc mã kích hoạt gói AI không hợp lệ hoặc không tồn tại.',
    };
  }

  return withCodeMutex(targetCodeId, async () => {
    let record: StoredAiPlanQrCode | null = memoryCodes.get(targetCodeId) || null;
    let updateTime: string | undefined;

    if (serviceToken) {
      const snap = await firestoreGetDoc(
        `${PLAN_CODES_COLLECTION}/${encodeURIComponent(targetCodeId)}`,
        serviceToken
      ).catch(() => ({ exists: false, data: null as any, updateTime: undefined }));
      if (snap.exists && snap.data) {
        record = snap.data as unknown as StoredAiPlanQrCode;
        updateTime = snap.updateTime ?? undefined;
      }
    }

    if (!record) {
      return {
        ok: false,
        statusCode: 404,
        error: 'INVALID_PLAN_CODE',
        message: 'Không tìm thấy mã kích hoạt gói AI trên hệ thống.',
      };
    }

    if (!constantTimeHexEqual(record.codeHash, submittedHash)) {
      return {
        ok: false,
        statusCode: 403,
        error: 'CODE_MISMATCH',
        message: 'Mã kích hoạt không khớp với mã QR đã phát hành.',
      };
    }

    if (extracted.sig) {
      const expectedSig = signCodeRecord(record.codeId, record.planId, record.codeHash);
      if (
        !constantTimeHexEqual(record.signature, extracted.sig) &&
        !constantTimeHexEqual(expectedSig, extracted.sig)
      ) {
        return {
          ok: false,
          statusCode: 403,
          error: 'INVALID_QR_SIGNATURE',
          message: 'Chữ ký bảo mật của mã QR không hợp lệ.',
        };
      }
    }

    if (record.status === 'REVOKED') {
      return {
        ok: false,
        statusCode: 410,
        error: 'PLAN_CODE_REVOKED',
        message: 'Mã QR kích hoạt gói này đã bị quản trị viên thu hồi.',
      };
    }

    if (record.status === 'ACTIVATED') {
      return {
        ok: false,
        statusCode: 409,
        error: 'PLAN_CODE_USED',
        message: 'Mã QR gói AI này đã được kích hoạt trước đó (mỗi mã chỉ dùng 1 lần).',
      };
    }

    const nowMs = Date.now();
    if (record.expiresAtMs > 0 && nowMs > record.expiresAtMs) {
      return {
        ok: false,
        statusCode: 410,
        error: 'PLAN_CODE_EXPIRED',
        message: 'Mã QR kích hoạt gói đã hết hạn. Vui lòng liên hệ quản trị viên cấp mã mới.',
      };
    }

    const updatedRecord: StoredAiPlanQrCode = {
      ...record,
      status: 'ACTIVATED',
      activatedByUid: params.uid,
      activatedByEmail: params.email,
      activatedAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    if (serviceToken) {
      try {
        await firestoreSetDoc(
          `${PLAN_CODES_COLLECTION}/${encodeURIComponent(targetCodeId)}`,
          updatedRecord as unknown as Record<string, unknown>,
          serviceToken,
          undefined,
          updateTime ? { updateTime } : { exists: true }
        );
      } catch (err: any) {
        const isConflict =
          err?.httpStatus === 409 ||
          err?.httpStatus === 412 ||
          /FAILED_PRECONDITION|ABORTED/i.test(String(err?.message || ''));
        if (isConflict) {
          return {
            ok: false,
            statusCode: 409,
            error: 'PLAN_CODE_USED',
            message: 'Mã QR gói AI này vừa được kích hoạt xong.',
          };
        }
      }
    }

    memoryCodes.set(targetCodeId, updatedRecord);
    persistLocalStore();

    await setUserAiPlan({
      uid: params.uid,
      planId: record.planId,
      sourceCodeId: record.codeId,
      grantedByUid: record.createdByUid,
    });

    const planDef = TAMI_AI_PLANS[record.planId];
    const entitlements = resolvePlanEntitlements(record.planId, false);

    logServerEvent('tami_ai_plan_qr_redeemed', {
      codeId: record.codeId,
      planId: record.planId,
      uid: params.uid,
      email: params.email,
    });

    return {
      ok: true,
      planId: record.planId,
      planName: planDef.name,
      message: `Kích hoạt thành công gói ${planDef.name}! Quyền lợi và mô hình AI tương ứng đã được mở khóa ngay.`,
      entitlements,
    };
  });
}

export function clearMemoryAiPlansForTesting(): void {
  memoryUserPlans.clear();
  memoryUserPlansFetchedAt.clear();
  memoryCodes.clear();
  loadedLocalFile = true;
}
