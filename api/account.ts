import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleAccountLifecycleRequest } from '../lib/server/accountLifecycleHandler.js';
import { handleTwoFactorRequest } from '../lib/server/twoFactorHandler.js';

type AccountActionHint =
  | 'status'
  | 'otp_send'
  | 'deactivate'
  | 'delete'
  | 'reactivate'
  | 'recover'
  | 'logout_all_devices'
  | 'cron_delete';

type TwoFactorActionHint =
  | '2fa_status'
  | '2fa_sessions'
  | '2fa_setup_start'
  | '2fa_setup_verify'
  | '2fa_setup_cancel'
  | '2fa_login_verify'
  | '2fa_recovery_verify'
  | '2fa_recovery_regenerate'
  | '2fa_disable'
  | '2fa_sessions_revoke';

const TWO_FACTOR_ACTIONS = new Set<string>([
  '2fa_status',
  '2fa_sessions',
  '2fa_setup_start',
  '2fa_setup_verify',
  '2fa_setup_cancel',
  '2fa_login_verify',
  '2fa_recovery_verify',
  '2fa_recovery_regenerate',
  '2fa_disable',
  '2fa_sessions_revoke',
]);

function resolveTwoFactorActionHint(
  query: VercelRequest['query'],
  url?: string
): TwoFactorActionHint | undefined {
  const rawHint = Array.isArray(query?.action) ? query.action[0] : query?.action;
  const candidate = String(rawHint || '').trim().toLowerCase();
  if (TWO_FACTOR_ACTIONS.has(candidate)) {
    return candidate as TwoFactorActionHint;
  }
  if (typeof url === 'string') {
    const pathname = url.split('?')[0].toLowerCase();
    if (pathname.endsWith('/account/2fa/status')) return '2fa_status';
    if (pathname.endsWith('/account/2fa/sessions/revoke')) return '2fa_sessions_revoke';
    if (pathname.endsWith('/account/2fa/sessions')) return '2fa_sessions';
    if (pathname.endsWith('/account/2fa/setup/start')) return '2fa_setup_start';
    if (pathname.endsWith('/account/2fa/setup/verify')) return '2fa_setup_verify';
    if (pathname.endsWith('/account/2fa/setup/cancel')) return '2fa_setup_cancel';
    if (pathname.endsWith('/account/2fa/login/verify')) return '2fa_login_verify';
    if (pathname.endsWith('/account/2fa/recovery/verify')) return '2fa_recovery_verify';
    if (pathname.endsWith('/account/2fa/recovery/regenerate')) return '2fa_recovery_regenerate';
    if (pathname.endsWith('/account/2fa/disable')) return '2fa_disable';
  }
  return undefined;
}

function resolveActionHint(
  query: VercelRequest['query'],
  url?: string
): AccountActionHint | undefined {
  const rawHint = Array.isArray(query?.action) ? query.action[0] : query?.action;
  const candidate = String(rawHint || '').trim().toLowerCase();
  if (candidate === 'logout-all' || candidate === 'logout_all_devices') {
    return 'logout_all_devices';
  }
  if (
    candidate === 'status' ||
    candidate === 'otp_send' ||
    candidate === 'deactivate' ||
    candidate === 'delete' ||
    candidate === 'reactivate' ||
    candidate === 'recover' ||
    candidate === 'cron_delete'
  ) {
    return candidate;
  }

  if (typeof url === 'string') {
    const pathname = url.split('?')[0].toLowerCase();
    if (pathname.endsWith('/account/status')) return 'status';
    if (pathname.endsWith('/account/otp/send')) return 'otp_send';
    if (pathname.endsWith('/account/deactivate')) return 'deactivate';
    if (pathname.endsWith('/account/delete')) return 'delete';
    if (pathname.endsWith('/account/reactivate')) return 'reactivate';
    if (pathname.endsWith('/account/recover')) return 'recover';
    if (pathname.endsWith('/account/logout-all')) return 'logout_all_devices';
    if (pathname.endsWith('/cron/account-deletions')) return 'cron_delete';
  }

  return undefined;
}

function normalizeBody(body: unknown): string | null {
  if (body == null) return null;
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  return JSON.stringify(body);
}

/**
 * Unified Account Lifecycle & Two-Factor Authentication (2FA) API
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const method = (req.method || 'GET').toUpperCase();
  const twoFactorHint = resolveTwoFactorActionHint(req.query, req.url);

  if (twoFactorHint) {
    const result = await handleTwoFactorRequest({
      httpMethod: method,
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: method === 'GET' ? null : normalizeBody(req.body),
      bodyObj:
        method !== 'GET' && req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)
          ? (req.body as Record<string, any>)
          : undefined,
      query: req.query as Record<string, string | string[] | undefined>,
      actionHint: twoFactorHint,
    });
    if (result.headers) {
      for (const [key, value] of Object.entries(result.headers)) {
        res.setHeader(key, value);
      }
    }
    return res.status(result.statusCode).send(result.body);
  }

  const actionHint = resolveActionHint(req.query, req.url);

  const result = await handleAccountLifecycleRequest({
    httpMethod: method,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: method === 'GET' ? null : normalizeBody(req.body),
    query: req.query as Record<string, string | string[] | undefined>,
    actionHint,
  });

  if (result.headers) {
    for (const [key, value] of Object.entries(result.headers)) {
      res.setHeader(key, value);
    }
  }
  return res.status(result.statusCode).send(result.body);
}
