import crypto from 'crypto';

export const TOTP_PERIOD_SEC = 30;
export const TWO_FA_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getTotpEncryptionMasterKey(): Buffer {
  const raw =
    process.env.TAMI_2FA_ENCRYPTION_KEY?.trim() ||
    process.env.AI_SECRETS_ENCRYPTION_KEY?.trim() ||
    process.env.VERIFICATION_SIGNING_SECRET?.trim() ||
    process.env.OTP_HMAC_SECRET?.trim() ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(`tami-2fa-aes:${raw}`).digest();
}

function getTwoFactorSigningSecret(): string {
  return (
    process.env.TAMI_2FA_SIGNING_SECRET?.trim() ||
    process.env.TAMI_2FA_ENCRYPTION_KEY?.trim() ||
    process.env.AI_SECRETS_ENCRYPTION_KEY?.trim() ||
    process.env.VERIFICATION_SIGNING_SECRET?.trim() ||
    process.env.OTP_HMAC_SECRET?.trim() ||
    EPHEMERAL_FALLBACK_SECRET
  );
}

/**
 * RFC 4648 Base32 encoding without padding.
 */
export function encodeBase32(buf: Buffer): string {
  if (!buf.length) return '';
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * RFC 4648 Base32 decoding (case-insensitive, ignores spaces/hyphens/padding).
 */
export function decodeBase32(input: string): Buffer {
  const normalized = String(input || '')
    .toUpperCase()
    .replace(/[\s\-=]+/g, '');
  if (!normalized) return Buffer.alloc(0);

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(normalized[i]);
    if (idx < 0) {
      throw new Error('INVALID_BASE32_SECRET');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(bytes = 20): { raw: Buffer; base32: string } {
  const raw = crypto.randomBytes(bytes);
  return { raw, base32: encodeBase32(raw) };
}

export function maskTotpSecret(secretBase32: string): string {
  const clean = String(secretBase32 || '').replace(/\s+/g, '');
  if (clean.length <= 8) return '••••';
  return `${clean.slice(0, 4)} •••• •••• ${clean.slice(-4)}`;
}

/**
 * RFC 4226 / RFC 6238 HOTP/TOTP value at an explicit 30-second counter step (SHA-1).
 */
export function generateTotpAtCounter(
  secretBase32: string,
  counter: number,
  digits = 6
): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const safeCounter = Math.max(0, Math.floor(counter));
  counterBuf.writeUInt32BE(Math.floor(safeCounter / 0x100000000), 0);
  counterBuf.writeUInt32BE(safeCounter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const modulo = 10 ** digits;
  return String(binary % modulo).padStart(digits, '0');
}

export function generateTotp(
  secretBase32: string,
  nowMs = Date.now(),
  digits = 6
): string {
  const step = Math.floor(nowMs / 1000 / TOTP_PERIOD_SEC);
  return generateTotpAtCounter(secretBase32, step, digits);
}

export function verifyTotpCode(params: {
  secretBase32: string;
  code: string;
  nowMs?: number;
  lastUsedStep?: number | null;
  digits?: 6 | 8 | 'any';
  windowSteps?: number;
}): {
  valid: boolean;
  matchedStep?: number;
  matchedDigits?: 6 | 8;
  reason?: 'INVALID_FORMAT' | 'REPLAY_DETECTED' | 'INVALID_CODE';
} {
  const cleaned = String(params.code || '').replace(/[\s-]+/g, '');
  const expectedDigits = params.digits ?? 6;
  const windowSteps = params.windowSteps ?? 1;

  if (expectedDigits === 'any') {
    if (!/^(?:\d{6}|\d{8})$/.test(cleaned)) {
      return { valid: false, reason: 'INVALID_FORMAT' };
    }
  } else {
    const regex = expectedDigits === 8 ? /^\d{8}$/ : /^\d{6}$/;
    if (!regex.test(cleaned)) {
      return { valid: false, reason: 'INVALID_FORMAT' };
    }
  }

  const codeDigits: 6 | 8 = cleaned.length === 8 ? 8 : 6;
  const nowMs = params.nowMs ?? Date.now();
  const currentStep = Math.floor(nowMs / 1000 / TOTP_PERIOD_SEC);
  const inputBuf = Buffer.from(cleaned, 'utf8');

  let matchedStep: number | null = null;
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const candidateStep = currentStep + delta;
    if (candidateStep < 0) continue;
    const expected = generateTotpAtCounter(params.secretBase32, candidateStep, codeDigits);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      expectedBuf.length === inputBuf.length &&
      crypto.timingSafeEqual(expectedBuf, inputBuf)
    ) {
      matchedStep = candidateStep;
      break;
    }
  }

  if (matchedStep === null) {
    return { valid: false, reason: 'INVALID_CODE' };
  }

  if (
    typeof params.lastUsedStep === 'number' &&
    Number.isFinite(params.lastUsedStep) &&
    matchedStep <= params.lastUsedStep
  ) {
    return { valid: false, matchedStep, matchedDigits: codeDigits, reason: 'REPLAY_DETECTED' };
  }

  return {
    valid: true,
    matchedStep,
    matchedDigits: codeDigits,
  };
}

/**
 * AES-256-GCM authenticated encryption for stored TOTP secrets.
 * Format: v1:<iv_b64url>:<tag_b64url>:<cipher_b64url>
 */
export function encryptTotpSecret(plaintext: string): string {
  const key = getTotpEncryptionMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptTotpSecret(payload: string): string | null {
  try {
    const parts = String(payload || '').split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    const key = getTotpEncryptionMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountLabel: string;
  secretBase32: string;
  digits?: 6 | 8;
  period?: number;
  algorithm?: 'SHA1';
}): string {
  const issuer = params.issuer || 'Tami Chat';
  const accountLabel = params.accountLabel || 'user';
  const digits = params.digits === 8 ? 8 : 6;
  const period = params.period || TOTP_PERIOD_SEC;
  const algorithm = params.algorithm || 'SHA1';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountLabel)}`;
  const search = new URLSearchParams({
    secret: params.secretBase32,
    issuer,
    algorithm,
    digits: String(digits),
    period: String(period),
  });
  return `otpauth://totp/${label}?${search.toString()}`;
}

export interface HashedRecoveryCodeRecord {
  id: string;
  salt: string;
  hash: string;
  usedAtMs: number | null;
}

const RECOVERY_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeRecoveryInput(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function hashRecoveryCode(uid: string, normalizedCode: string, salt: string): string {
  return crypto
    .createHmac('sha256', `${getTwoFactorSigningSecret()}:${uid}:${salt}`)
    .update(normalizedCode)
    .digest('hex');
}

export function generateRecoveryCodesBatch(
  uid: string,
  count = 10
): {
  plaintextCodes: string[];
  hashedRecords: HashedRecoveryCodeRecord[];
} {
  const plaintextCodes: string[] = [];
  const hashedRecords: HashedRecoveryCodeRecord[] = [];

  for (let i = 0; i < count; i += 1) {
    let raw = '';
    const rand = crypto.randomBytes(12);
    for (let j = 0; j < 12; j += 1) {
      raw += RECOVERY_CHARSET[rand[j] % RECOVERY_CHARSET.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    const salt = crypto.randomBytes(8).toString('hex');
    plaintextCodes.push(formatted);
    hashedRecords.push({
      id: `rc_${i + 1}_${crypto.randomBytes(4).toString('hex')}`,
      salt,
      hash: hashRecoveryCode(uid, raw, salt),
      usedAtMs: null,
    });
  }

  return { plaintextCodes, hashedRecords };
}

export function verifyHashedRecoveryCode(params: {
  uid: string;
  inputCode: string;
  records: HashedRecoveryCodeRecord[];
}): HashedRecoveryCodeRecord | null {
  const normalized = normalizeRecoveryInput(params.inputCode);
  if (normalized.length < 8) return null;

  for (const record of params.records) {
    if (record.usedAtMs != null) continue;
    const expected = hashRecoveryCode(params.uid, normalized, record.salt);
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(record.hash, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return record;
    }
  }
  return null;
}

export interface TwoFactorSessionClaims {
  v: 1;
  uid: string;
  deviceId: string;
  authTime: number;
  generation: number;
  sessionId: string;
  issuedAtMs: number;
  expiresAtMs: number;
}

export function mintTwoFactorSessionToken(params: {
  uid: string;
  deviceId: string;
  authTime: number;
  generation: number;
  sessionId?: string;
  nowMs?: number;
  ttlMs?: number;
}): { token: string; claims: TwoFactorSessionClaims } {
  const nowMs = params.nowMs ?? Date.now();
  const claims: TwoFactorSessionClaims = {
    v: 1,
    uid: params.uid,
    deviceId: params.deviceId || 'web-browser',
    authTime: Math.floor(params.authTime || 0),
    generation: params.generation,
    sessionId: params.sessionId || `2fa_${crypto.randomBytes(10).toString('hex')}`,
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + (params.ttlMs ?? TWO_FA_SESSION_TTL_MS),
  };

  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTwoFactorSigningSecret())
    .update(payload)
    .digest('base64url');
  return {
    token: `${payload}.${sig}`,
    claims,
  };
}

export function verifyTwoFactorSessionToken(
  token: string,
  nowMs = Date.now()
): { ok: true; claims: TwoFactorSessionClaims } | { ok: false; reason: string } {
  try {
    const trimmed = String(token || '').trim();
    const parts = trimmed.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { ok: false, reason: 'INVALID_SESSION_TOKEN_FORMAT' };
    }
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getTwoFactorSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: 'INVALID_SESSION_TOKEN_SIGNATURE' };
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TwoFactorSessionClaims;
    if (!parsed || parsed.v !== 1 || !parsed.uid || !parsed.sessionId) {
      return { ok: false, reason: 'INVALID_SESSION_TOKEN_CLAIMS' };
    }
    if (!Number.isFinite(parsed.expiresAtMs) || parsed.expiresAtMs <= nowMs) {
      return { ok: false, reason: 'SESSION_TOKEN_EXPIRED' };
    }
    return { ok: true, claims: parsed };
  } catch {
    return { ok: false, reason: 'SESSION_TOKEN_PARSE_FAILED' };
  }
}
