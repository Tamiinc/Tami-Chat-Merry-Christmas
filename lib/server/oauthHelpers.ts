import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_STATE_ENTRIES = 200;
const MAX_SESSION_ENTRIES = 500;

export const OAUTH_STATE_COOKIE = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE = 'oauth_session';

interface OAuthStateEntry {
  nonceHash: string;
  expiresAt: number;
}

export interface GithubOAuthSession {
  accessToken: string;
  login?: string;
  avatarUrl?: string;
  name?: string;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __tamiGithubOAuthStates?: Map<string, OAuthStateEntry>;
  __tamiGithubOAuthSessions?: Map<string, GithubOAuthSession>;
};

const oauthStates = (g.__tamiGithubOAuthStates ??= new Map<string, OAuthStateEntry>());
const oauthSessions = (g.__tamiGithubOAuthSessions ??= new Map<string, GithubOAuthSession>());

function pruneExpiredMap<T extends { expiresAt: number }>(map: Map<string, T>, maxSize: number) {
  const now = Date.now();
  for (const [key, entry] of map.entries()) {
    if (entry.expiresAt <= now) {
      map.delete(key);
    }
  }
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function getAppUrl(): string {
  return (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
}

export function getGithubRedirectUri(): string {
  const appUrl = getAppUrl();
  if (!appUrl) return '';
  return `${appUrl}/auth/callback`;
}

export function isAllowedRequestOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin) {
    return false;
  }

  let originNormalized = '';
  try {
    originNormalized = new URL(origin).origin;
  } catch {
    return false;
  }

  const appUrl = getAppUrl();
  if (appUrl) {
    try {
      if (originNormalized === new URL(appUrl).origin) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL fallback check
    }
  }

  const host = req.get('host');
  if (!host) return false;
  const expectedProto = req.protocol === 'https' ? 'https' : 'https';
  const candidateA = `${expectedProto}://${host}`;
  const candidateB = `${req.protocol}://${host}`;
  return originNormalized === candidateA || originNormalized === candidateB;
}

export function createOAuthStateChallenge(res: Response): string {
  pruneExpiredMap(oauthStates, MAX_STATE_ENTRIES);
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');

  oauthStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  res.cookie(OAUTH_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: STATE_TTL_MS,
  });

  return state;
}

export function consumeOAuthStateChallenge(req: Request, res: Response, state: string): boolean {
  pruneExpiredMap(oauthStates, MAX_STATE_ENTRIES);
  const cookies = parseCookies(req.headers.cookie);
  const nonce = cookies[OAUTH_STATE_COOKIE];

  res.clearCookie(OAUTH_STATE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
  });

  if (!state || !nonce) return false;
  const entry = oauthStates.get(state);
  oauthStates.delete(state);
  if (!entry || entry.expiresAt <= Date.now()) return false;

  return constantTimeEqualHex(entry.nonceHash, sha256Hex(nonce));
}

export function setGithubSessionCookie(res: Response, session: Omit<GithubOAuthSession, 'expiresAt'>): string {
  pruneExpiredMap(oauthSessions, MAX_SESSION_ENTRIES);
  const sessionId = crypto.randomBytes(32).toString('base64url');
  oauthSessions.set(sessionId, {
    ...session,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  res.cookie(OAUTH_SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });

  return sessionId;
}

export function getGithubSessionFromRequest(req: Request): GithubOAuthSession | null {
  pruneExpiredMap(oauthSessions, MAX_SESSION_ENTRIES);
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[OAUTH_SESSION_COOKIE];
  if (!sid) return null;
  const session = oauthSessions.get(sid);
  if (!session || session.expiresAt <= Date.now()) {
    oauthSessions.delete(sid);
    return null;
  }
  return session;
}

export function clearGithubSession(req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[OAUTH_SESSION_COOKIE];
  if (sid) {
    oauthSessions.delete(sid);
  }
  res.clearCookie(OAUTH_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
}

export function renderOAuthCallbackHtml(payload: {
  ok: boolean;
  errorMessage?: string;
}): string {
  const messageObj = payload.ok
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'github' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'github',
        error: payload.errorMessage || 'Đăng nhập GitHub không thành công.',
      };

  const jsonSafePayload = JSON.stringify(messageObj).replace(/</g, '\\u003c');
  const title = payload.ok ? 'Kết nối GitHub thành công' : 'Không thể kết nối GitHub';
  const desc = payload.ok
    ? 'Cửa sổ này sẽ tự đóng sau giây lát.'
    : payload.errorMessage || 'Vui lòng đóng cửa sổ này và thử lại.';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#120b08; color:#fff7ed; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:20px; text-align:center; }
    .card { max-width:380px; padding:28px 24px; border-radius:28px; background:#1c110c; border:1px solid rgba(251,146,60,0.35); box-shadow:0 20px 50px rgba(0,0,0,0.6); }
    h1 { font-size:18px; margin:0 0 8px; background:linear-gradient(90deg,#ef4444,#f97316,#fbbf24); -webkit-background-clip:text; -webkit-text-fill-color:transparent; }
    p { font-size:14px; color:#fed7aa; line-height:1.5; margin:0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${desc.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
  </div>
  <script>
    (function () {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${jsonSafePayload}, window.location.origin);
        }
      } catch (e) {}
      setTimeout(function () { window.close(); }, 300);
    })();
  </script>
</body>
</html>`;
}
