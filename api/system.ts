import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleVersionRequest } from '../lib/server/versionHandler.js';
import { handleIpLocationRequest } from '../lib/server/ipLocationHandler.js';
import { handleCleanupExpiredRequest } from '../lib/server/cleanupExpiredMessages.js';
import { handleSecurityFirewallCheckRequest } from '../lib/server/firewallHandler.js';

function normalizeBody(body: unknown): string | null {
  if (body == null) return null;
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  return JSON.stringify(body);
}

function resolveSystemEndpoint(
  req: VercelRequest
): 'version' | 'ip-location' | 'cleanup' | 'security-check' {
  const endpoint = req.query?.endpoint || req.query?.target;
  if (endpoint === 'cleanup') return 'cleanup';
  if (endpoint === 'ip-location' || endpoint === 'location') return 'ip-location';
  if (endpoint === 'security-check') return 'security-check';
  if (endpoint === 'version') return 'version';
  const url = typeof req.url === 'string' ? req.url.toLowerCase() : '';
  if (url.includes('cleanup')) return 'cleanup';
  if (url.includes('ip-location')) return 'ip-location';
  if (url.includes('security/check')) return 'security-check';
  return 'version';
}

/**
 * Unified System, Security Firewall, Diagnostics & Cleanup Serverless Function
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const endpoint = resolveSystemEndpoint(req);
  const method = (req.method || 'GET').toUpperCase();

  let result;
  if (endpoint === 'cleanup') {
    const rawSource = Array.isArray(req.query?.source) ? req.query.source[0] : req.query?.source;
    const source = rawSource === 'http_trigger' ? 'http_trigger' : 'vercel_cron';
    result = await handleCleanupExpiredRequest(
      {
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: normalizeBody(req.body),
      },
      source
    );
  } else if (endpoint === 'security-check') {
    const rawTz = req.query?.tz;
    const timezone = Array.isArray(rawTz) ? String(rawTz[0] || '') : typeof rawTz === 'string' ? rawTz : null;
    result = await handleSecurityFirewallCheckRequest({
      httpMethod: method,
      headers: req.headers as Record<string, string | string[] | undefined>,
      clientIp: typeof req.socket?.remoteAddress === 'string' ? req.socket.remoteAddress : null,
      timezone,
    });
  } else if (endpoint === 'ip-location') {
    result = await handleIpLocationRequest({
      httpMethod: method,
      headers: req.headers as Record<string, string | string[] | undefined>,
      clientIp: typeof req.socket?.remoteAddress === 'string' ? req.socket.remoteAddress : null,
    });
  } else {
    const rawBeta = Array.isArray(req.query?.beta) ? req.query?.beta[0] : req.query?.beta;
    const rawCountry = Array.isArray(req.query?.country) ? req.query?.country[0] : req.query?.country;
    const beta = rawBeta === '1' || rawBeta === 'true';
    result = await handleVersionRequest({
      httpMethod: method,
      beta,
      country: typeof rawCountry === 'string' ? rawCountry : null,
    });
  }

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }

  return res.status(result.statusCode).send(result.body);
}
