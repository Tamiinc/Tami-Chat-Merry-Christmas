import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleAccountLifecycleRequest } from '../lib/server/accountLifecycleHandler.js';
import { handleQrAuthRequest } from '../lib/server/qrAuthHandler.js';

type AccountActionHint =
  | 'status'
  | 'otp_send'
  | 'deactivate'
  | 'delete'
  | 'reactivate'
  | 'recover'
  | 'logout_all_devices'
  | 'cron_delete';

type QrAuthActionHint = 'create' | 'inspect' | 'approve' | 'reject' | 'status';

function resolveQrActionHint(
  query: VercelRequest['query'],
  url?: string
): QrAuthActionHint | undefined {
  const rawHint = Array.isArray(query?.action) ? query.action[0] : query?.action;
  const candidate = String(rawHint || '').trim().toLowerCase();
  if (candidate === 'qr_create') return 'create';
  if (candidate === 'qr_inspect') return 'inspect';
  if (candidate === 'qr_approve') return 'approve';
  if (candidate === 'qr_reject') return 'reject';
  if (candidate === 'qr_status') return 'status';

  if (typeof url === 'string') {
    const pathname = url.split('?')[0].toLowerCase();
    if (pathname.endsWith('/auth/qr/create')) return 'create';
    if (pathname.endsWith('/auth/qr/inspect')) return 'inspect';
    if (pathname.endsWith('/auth/qr/approve')) return 'approve';
    if (pathname.endsWith('/auth/qr/reject')) return 'reject';
    if (pathname.endsWith('/auth/qr/status')) return 'status';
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
 * Unified Account Lifecycle & TamiID QR Auth API
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const method = (req.method || 'GET').toUpperCase();
  const qrAction = resolveQrActionHint(req.query, req.url);

  if (qrAction || (typeof req.url === 'string' && req.url.toLowerCase().includes('/auth/qr'))) {
    const result = await handleQrAuthRequest({
      httpMethod: method,
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: method === 'GET' ? null : normalizeBody(req.body),
      bodyObj: method === 'GET' ? undefined : (req.body as Record<string, any> | undefined),
      query: req.query as Record<string, string | string[] | undefined>,
      clientIp: typeof req.socket?.remoteAddress === 'string' ? req.socket.remoteAddress : null,
      actionHint: qrAction,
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
