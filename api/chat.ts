import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleTamiAiRequest } from '../lib/server/ai/tamiAiHandler.js';

/**
 * Unified Tami AI Multi-Provider Endpoint (/api/chat & rewritten /api/ai/*)
 * Supports: status, stream, providers, providers_save, providers_test, providers_delete, conversations, and chat completion
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawAction = req.query?.action;
  const actionHint = Array.isArray(rawAction) ? String(rawAction[0] || '') : typeof rawAction === 'string' ? rawAction : undefined;

  const result = await handleTamiAiRequest({
    httpMethod: (req.method || 'GET').toUpperCase(),
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    query: req.query as Record<string, string | string[] | undefined>,
    actionHint,
    clientIp: req.socket?.remoteAddress,
  });

  if (result.handledStream) {
    return;
  }
  for (const [k, v] of Object.entries(result.headers)) {
    res.setHeader(k, v);
  }
  return res.status(result.statusCode).send(result.body);
}

