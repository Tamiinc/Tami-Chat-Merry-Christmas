import { auth } from '@/src/lib/firebase/config';
import { detectDeviceMetadata } from '@/src/lib/device/deviceId';

const VALID_QR_SESSION_REGEX = /^qr_[a-zA-Z0-9_-]{12,96}$/;
const PENDING_QR_STORAGE_KEY = 'tami_pending_qr_approval_session_v1';

export interface QrCreatedSessionInfo {
  sessionId: string;
  pollSecret: string;
  expiresAtMs: number;
  lifetimeSec: number;
  requestingDevice: {
    deviceId: string;
    deviceName: string;
    browser: string;
    os: string;
    platform: string;
    locationLabel: string;
  };
}

export interface QrPollStatusResponse {
  ok: boolean;
  status: 'pending' | 'scanned' | 'approved' | 'rejected' | 'expired' | 'consumed';
  customToken?: string;
  isUnknownDevice?: boolean | null;
  remainingSec?: number;
  error?: string;
  message?: string;
}

export interface QrInspectSessionResponse {
  ok: boolean;
  sessionId?: string;
  status?: string;
  targetDevice?: {
    deviceId: string;
    deviceName: string;
    browser: string;
    os: string;
    platform: string;
    locationLabel: string;
  };
  isUnknownDevice?: boolean;
  waitSeconds?: number;
  remainingWaitMs?: number;
  confirmUnlockAtMs?: number;
  expiresAtMs?: number;
  error?: string;
  message?: string;
}

export function isValidQrSessionId(value: string | null | undefined): boolean {
  return typeof value === 'string' && VALID_QR_SESSION_REGEX.test(value.trim());
}

export function buildQrLoginUrl(sessionId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://tami-chat.web.app';
  return `${origin}/#/?qr_session=${encodeURIComponent(sessionId)}`;
}

export function extractQrSessionIdFromText(rawText: string): string | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  if (isValidQrSessionId(trimmed)) {
    return trimmed;
  }

  // Try JSON payload
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { qr_session?: unknown; sessionId?: unknown };
      const cand =
        typeof parsed.qr_session === 'string'
          ? parsed.qr_session
          : typeof parsed.sessionId === 'string'
            ? parsed.sessionId
            : '';
      if (isValidQrSessionId(cand)) return cand.trim();
    } catch {
      // Continue URL parsing
    }
  }

  // Try URL query or hash query (?qr_session=... or #/login?qr_session=...)
  try {
    const parsedUrl = new URL(trimmed, 'https://tami-chat.local');
    const searchCand = parsedUrl.searchParams.get('qr_session');
    if (searchCand && isValidQrSessionId(searchCand)) return searchCand.trim();

    if (parsedUrl.hash) {
      const hashQIdx = parsedUrl.hash.indexOf('?');
      if (hashQIdx >= 0) {
        const hashParams = new URLSearchParams(parsedUrl.hash.slice(hashQIdx + 1));
        const hashCand = hashParams.get('qr_session');
        if (hashCand && isValidQrSessionId(hashCand)) return hashCand.trim();
      }
    }
  } catch {
    // Fallback regex
  }

  const match = trimmed.match(/qr_session=(qr_[a-zA-Z0-9_-]{12,96})/);
  if (match && isValidQrSessionId(match[1])) {
    return match[1];
  }
  return null;
}

export function capturePendingQrSessionFromWindowUrl(): string | null {
  if (typeof window === 'undefined') return null;

  let found: string | null = null;
  let cleanedUrl = false;

  try {
    const url = new URL(window.location.href);
    const searchParam = url.searchParams.get('qr_session');
    if (searchParam && isValidQrSessionId(searchParam)) {
      found = searchParam.trim();
      url.searchParams.delete('qr_session');
      cleanedUrl = true;
    }

    if (url.hash && url.hash.includes('qr_session=')) {
      const qIdx = url.hash.indexOf('?');
      if (qIdx >= 0) {
        const hashBase = url.hash.slice(0, qIdx);
        const params = new URLSearchParams(url.hash.slice(qIdx + 1));
        const hashParam = params.get('qr_session');
        if (!found && hashParam && isValidQrSessionId(hashParam)) {
          found = hashParam.trim();
        }
        if (params.has('qr_session')) {
          params.delete('qr_session');
          const qs = params.toString();
          url.hash = qs ? `${hashBase}?${qs}` : hashBase || '#/';
          cleanedUrl = true;
        }
      }
    }

    if (cleanedUrl) {
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // Ignore URL mutation errors
  }

  if (found) {
    savePendingQrSession(found);
    return found;
  }

  return loadPendingQrSession();
}

export function savePendingQrSession(sessionId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (sessionId && isValidQrSessionId(sessionId)) {
      window.sessionStorage.setItem(PENDING_QR_STORAGE_KEY, sessionId);
    } else {
      window.sessionStorage.removeItem(PENDING_QR_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function loadPendingQrSession(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(PENDING_QR_STORAGE_KEY);
    return isValidQrSessionId(val) ? val : null;
  } catch {
    return null;
  }
}

async function getCallerBearerToken(): Promise<string> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('UNAUTHENTICATED');
  }
  return user.getIdToken();
}

export async function createQrLoginSession(): Promise<QrCreatedSessionInfo> {
  const meta = detectDeviceMetadata();
  const res = await fetch('/api/auth/qr/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(meta),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as
    | (QrCreatedSessionInfo & { ok?: boolean; error?: string; message?: string })
    | null;
  if (!res.ok || !data?.ok || !data.sessionId || !data.pollSecret) {
    throw new Error(data?.message || data?.error || 'Không thể khởi tạo mã QR đăng nhập.');
  }
  return {
    sessionId: data.sessionId,
    pollSecret: data.pollSecret,
    expiresAtMs: data.expiresAtMs,
    lifetimeSec: data.lifetimeSec,
    requestingDevice: data.requestingDevice,
  };
}

export async function pollQrLoginStatus(
  sessionId: string,
  pollSecret: string
): Promise<QrPollStatusResponse> {
  const res = await fetch('/api/auth/qr/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, pollSecret }),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as QrPollStatusResponse | null;
  if (!res.ok || !data) {
    return {
      ok: false,
      status: res.status === 404 ? 'expired' : 'pending',
      error: data?.error || `HTTP_${res.status}`,
      message: data?.message,
    };
  }
  return data;
}

export async function inspectQrLoginSession(
  sessionId: string
): Promise<QrInspectSessionResponse> {
  const token = await getCallerBearerToken();
  const res = await fetch(
    `/api/auth/qr/inspect?sessionId=${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }
  );
  const data = (await res.json().catch(() => null)) as QrInspectSessionResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error: data?.error || `HTTP_${res.status}`,
      message:
        data?.message || 'Không thể đọc thông tin thiết bị từ mã QR này.',
    };
  }
  return data;
}

export async function approveQrLoginSession(sessionId: string): Promise<{
  ok: boolean;
  remainingWaitMs?: number;
  error?: string;
  message?: string;
}> {
  const token = await getCallerBearerToken();
  const res = await fetch('/api/auth/qr/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ sessionId }),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    remainingWaitMs?: number;
    error?: string;
    message?: string;
  } | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      remainingWaitMs: data?.remainingWaitMs,
      error: data?.error || `HTTP_${res.status}`,
      message: data?.message || 'Không thể xác thực đăng nhập QR.',
    };
  }
  return { ok: true };
}

export async function rejectQrLoginSession(sessionId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const token = await getCallerBearerToken();
  const res = await fetch('/api/auth/qr/reject', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ sessionId }),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  return { ok: Boolean(res.ok && data?.ok), error: data?.error };
}
