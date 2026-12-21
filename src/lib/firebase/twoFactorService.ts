import { auth } from '@/src/lib/firebase/config';
import type {
  TwoFactorDeviceSession,
  TwoFactorSetupPayload,
  TwoFactorStatus,
} from '@/src/types/tami';

const TWO_FACTOR_SESSION_KEY_PREFIX = 'tami_2fa_session_';
const DEVICE_ID_KEY = 'tami_device_id';

export class TwoFactorApiError extends Error {
  code: string;
  status: number;
  lockoutUntilMs?: number | null;
  failedAttempts?: number;
  remainingAttempts?: number;
  attemptsRemaining?: number;

  constructor(
    message: string,
    options: {
      code?: string;
      status?: number;
      lockoutUntilMs?: number | null;
      failedAttempts?: number;
      remainingAttempts?: number;
      attemptsRemaining?: number;
    } = {}
  ) {
    super(message);
    this.name = 'TwoFactorApiError';
    this.code = options.code || 'TWO_FACTOR_ERROR';
    this.status = options.status ?? 400;
    this.lockoutUntilMs = options.lockoutUntilMs ?? null;
    this.failedAttempts = options.failedAttempts;
    this.remainingAttempts = options.remainingAttempts ?? options.attemptsRemaining;
    this.attemptsRemaining = options.attemptsRemaining ?? options.remainingAttempts;
  }
}

function getStorageKey(uid: string): string {
  return `${TWO_FACTOR_SESSION_KEY_PREFIX}${uid}`;
}

function getCurrentDeviceIdSafe(): string {
  try {
    if (typeof window === 'undefined') return 'server';
    return window.localStorage.getItem(DEVICE_ID_KEY) || 'web-browser';
  } catch {
    return 'web-browser';
  }
}

export function getStoredTwoFactorSessionToken(uid?: string | null): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const resolvedUid = uid || auth.currentUser?.uid;
    if (!resolvedUid) return null;
    const token = window.localStorage.getItem(getStorageKey(resolvedUid));
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredTwoFactorSessionToken(uid: string, token: string): void {
  try {
    if (typeof window === 'undefined' || !uid || !token) return;
    window.localStorage.setItem(getStorageKey(uid), token);
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredTwoFactorSession(uid?: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    const resolvedUid = uid || auth.currentUser?.uid;
    if (resolvedUid) {
      window.localStorage.removeItem(getStorageKey(resolvedUid));
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(TWO_FACTOR_SESSION_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getTwoFactorAuthHeaders(uid?: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  const deviceId = getCurrentDeviceIdSafe();
  if (deviceId) {
    headers['X-Tami-Device-Id'] = deviceId;
  }
  const sessionToken = getStoredTwoFactorSessionToken(uid);
  if (sessionToken) {
    headers['X-Tami-2FA-Session'] = sessionToken;
  }
  return headers;
}

async function callTwoFactorApi<T>(
  action: string,
  options: {
    method?: 'GET' | 'POST';
    body?: Record<string, unknown>;
    forceRefreshToken?: boolean;
  } = {}
): Promise<T> {
  await auth.authStateReady().catch(() => {});
  const user = auth.currentUser;
  if (!user) {
    throw new TwoFactorApiError('Vui lòng đăng nhập để sử dụng xác minh hai bước (2FA).', {
      code: 'AUTH_REQUIRED',
      status: 401,
    });
  }

  const idToken = await user.getIdToken(Boolean(options.forceRefreshToken));
  const method = options.method || (options.body ? 'POST' : 'GET');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    ...getTwoFactorAuthHeaders(user.uid),
  };
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
  }

  const resp = await fetch(`/api/account?action=${encodeURIComponent(action)}`, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new TwoFactorApiError(
      String(data?.message || data?.error || 'Dịch vụ xác minh hai bước (2FA) hiện chưa khả dụng.'),
      {
        code: String(data?.error || data?.code || 'TWO_FACTOR_UNAVAILABLE'),
        status: resp.status,
        lockoutUntilMs: data?.lockoutUntilMs ?? null,
        failedAttempts: typeof data?.failedAttempts === 'number' ? data.failedAttempts : undefined,
        remainingAttempts:
          typeof data?.remainingAttempts === 'number' ? data.remainingAttempts : undefined,
        attemptsRemaining:
          typeof data?.attemptsRemaining === 'number'
            ? data.attemptsRemaining
            : typeof data?.remainingAttempts === 'number'
              ? data.remainingAttempts
              : undefined,
      }
    );
  }

  return data as T;
}

export async function fetchTwoFactorStatus(): Promise<TwoFactorStatus> {
  return callTwoFactorApi<TwoFactorStatus>('2fa_status', { method: 'GET' });
}

export async function fetchTwoFactorSessions(): Promise<{
  sessions: TwoFactorDeviceSession[];
  currentDeviceId: string;
}> {
  return callTwoFactorApi<{ sessions: TwoFactorDeviceSession[]; currentDeviceId: string }>(
    '2fa_sessions',
    { method: 'GET' }
  );
}

export async function startTwoFactorSetup(params: {
  mode: 'enable' | 'relink';
  digits?: 6 | 8;
  otp?: string;
  currentOtp?: string;
  recoveryCode?: string;
  forceRefreshToken?: boolean;
}): Promise<TwoFactorSetupPayload> {
  const otpValue = params.currentOtp || params.otp;
  return callTwoFactorApi<TwoFactorSetupPayload>('2fa_setup_start', {
    method: 'POST',
    forceRefreshToken: params.forceRefreshToken,
    body: {
      mode: params.mode,
      ...(params.digits ? { digits: params.digits } : {}),
      ...(otpValue ? { otp: otpValue, currentOtp: otpValue } : {}),
      ...(params.recoveryCode ? { recoveryCode: params.recoveryCode } : {}),
    },
  });
}

export async function verifyTwoFactorSetup(params: {
  otp: string;
  regenerateRecoveryCodes?: boolean;
  forceRefreshToken?: boolean;
}): Promise<{
  ok: boolean;
  enabled: boolean;
  relinked?: boolean;
  sessionVerified: boolean;
  sessionToken?: string;
  recoveryCodes?: string[];
  status?: TwoFactorStatus;
}> {
  const res = await callTwoFactorApi<{
    ok: boolean;
    enabled: boolean;
    relinked?: boolean;
    sessionVerified: boolean;
    sessionToken?: string;
    recoveryCodes?: string[];
    status?: TwoFactorStatus;
  }>('2fa_setup_verify', {
    method: 'POST',
    forceRefreshToken: params.forceRefreshToken,
    body: {
      otp: params.otp,
      regenerateRecoveryCodes: Boolean(params.regenerateRecoveryCodes),
    },
  });
  if (res.sessionToken && auth.currentUser?.uid) {
    saveStoredTwoFactorSessionToken(auth.currentUser.uid, res.sessionToken);
  }
  return res;
}

export async function cancelTwoFactorSetup(): Promise<{ ok: boolean }> {
  return callTwoFactorApi<{ ok: boolean }>('2fa_setup_cancel', {
    method: 'POST',
    body: {},
  });
}

export async function verifyTwoFactorLogin(otp: string): Promise<{
  ok: boolean;
  sessionVerified: boolean;
  sessionToken?: string;
}> {
  const res = await callTwoFactorApi<{
    ok: boolean;
    sessionVerified: boolean;
    sessionToken?: string;
  }>('2fa_login_verify', {
    method: 'POST',
    body: { otp },
  });
  if (res.sessionToken && auth.currentUser?.uid) {
    saveStoredTwoFactorSessionToken(auth.currentUser.uid, res.sessionToken);
  }
  return res;
}

export async function verifyTwoFactorRecovery(recoveryCode: string): Promise<{
  ok: boolean;
  sessionVerified: boolean;
  sessionToken?: string;
  recoveryCodesRemaining?: number;
}> {
  const res = await callTwoFactorApi<{
    ok: boolean;
    sessionVerified: boolean;
    sessionToken?: string;
    recoveryCodesRemaining?: number;
  }>('2fa_recovery_verify', {
    method: 'POST',
    body: { recoveryCode },
  });
  if (res.sessionToken && auth.currentUser?.uid) {
    saveStoredTwoFactorSessionToken(auth.currentUser.uid, res.sessionToken);
  }
  return res;
}

export async function regenerateTwoFactorRecoveryCodes(params: {
  otp: string;
  forceRefreshToken?: boolean;
}): Promise<{ ok: boolean; recoveryCodes: string[] }> {
  return callTwoFactorApi<{ ok: boolean; recoveryCodes: string[] }>('2fa_recovery_regenerate', {
    method: 'POST',
    forceRefreshToken: params.forceRefreshToken,
    body: { otp: params.otp },
  });
}

export async function disableTwoFactor(params: {
  otp?: string;
  recoveryCode?: string;
  forceRefreshToken?: boolean;
}): Promise<{ ok: boolean }> {
  const res = await callTwoFactorApi<{ ok: boolean }>('2fa_disable', {
    method: 'POST',
    forceRefreshToken: params.forceRefreshToken,
    body: {
      ...(params.otp ? { otp: params.otp } : {}),
      ...(params.recoveryCode ? { recoveryCode: params.recoveryCode } : {}),
    },
  });
  if (res.ok) {
    clearStoredTwoFactorSession(auth.currentUser?.uid);
  }
  return res;
}

export async function revokeTwoFactorSession(params: {
  scope: 'all' | 'all_other' | 'device';
  deviceId?: string;
  sessionId?: string;
}): Promise<{ ok: boolean; revokedCount: number; revokedSelf?: boolean }> {
  return callTwoFactorApi<{ ok: boolean; revokedCount: number; revokedSelf?: boolean }>(
    '2fa_sessions_revoke',
    {
      method: 'POST',
      body: { ...params },
    }
  );
}
