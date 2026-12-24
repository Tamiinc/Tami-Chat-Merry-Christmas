import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { handleTamiAiRequest } from '../lib/server/ai/tamiAiHandler.js';
import { handleRealtimeSessionRequest } from '../lib/server/ai/openRouterRealtimeProxy.js';
import { handleTamiLiveRequest } from '../lib/server/ai/tamiLiveHandler.js';
import { handleHeliumTasksRequest } from '../lib/server/ai/heliumTaskHandler.js';

/**
 * Unified Tami AI Multi-Provider Endpoint (/api/chat & rewritten /api/ai/*)
 * Supports: status, stream, tts, live, realtime_session, tasks, providers, conversations, and chat completion
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawAction = req.query?.action;
  const actionHint = Array.isArray(rawAction)
    ? String(rawAction[0] || '')
    : typeof rawAction === 'string'
      ? rawAction
      : undefined;

  try {
    if (actionHint === 'realtime_session') {
      await handleRealtimeSessionRequest(
        req as unknown as ExpressRequest,
        res as unknown as ExpressResponse
      );
      return;
    }

    if (actionHint === 'live') {
      await handleTamiLiveRequest(
        req as unknown as ExpressRequest,
        res as unknown as ExpressResponse
      );
      return;
    }

    if (actionHint === 'tasks') {
      await handleHeliumTasksRequest(
        req as unknown as ExpressRequest,
        res as unknown as ExpressResponse
      );
      return;
    }

    const result = await handleTamiAiRequest({
      httpMethod: (req.method || 'GET').toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.body,
      query: req.query as Record<string, string | string[] | undefined>,
      actionHint,
      rawRes: res as unknown as ExpressResponse,
      clientIp: req.socket?.remoteAddress,
    });

    if (result.handledStream || res.writableEnded) {
      return;
    }
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  } catch (err) {
    console.error('[api/chat] Unhandled error:', err);
    if (res.writableEnded) return;
    if (res.headersSent) {
      res.end();
      return;
    }
    return res.status(503).json({
      ok: false,
      error: 'AI_TEMPORARILY_UNAVAILABLE',
      message: 'Tami AI hiện đang bận. Bạn vui lòng thử gửi lại sau giây lát nhé.',
    });
  }
}
