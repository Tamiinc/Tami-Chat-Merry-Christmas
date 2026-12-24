import crypto from 'crypto';
import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Duplex } from 'stream';
import type { Request, Response } from 'express';
import WebSocket, { WebSocketServer } from 'ws';
import {
  ALLOWED_GEMINI_LIVE_VOICE_IDS,
  ALLOWED_REALTIME_CLIENT_EVENT_TYPES,
  buildOpenRouterSessionUpdatePayload,
  DEFAULT_GEMINI_LIVE_VOICE,
  GEMINI_LIVE_INPUT_SAMPLE_RATE,
  GEMINI_LIVE_MODEL,
  GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
  GEMINI_LIVE_VOICE_PRESETS,
  GEMINI_LIVE_WS_PATH,
  OPENROUTER_REALTIME_DEFAULT_URL,
  type RealtimeSessionTicketResponse,
} from '../../shared/geminiLiveRealtime.js';
import {
  createJsonResponse,
  extractBearerToken,
  verifyFirebaseIdToken,
} from '../firebaseServer.js';
import { getResolvedProviderSecrets } from './providerConfig.js';

interface EphemeralRealtimeTicket {
  uid: string;
  email?: string;
  voice: string;
  firstName?: string;
  model: string;
  expiresAtMs: number;
}

const TICKET_TTL_MS = 2 * 60 * 1000;
const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024;
const PING_INTERVAL_MS = 25_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_TICKETS = 20;

const issuedTickets = new Map<string, EphemeralRealtimeTicket>();
const rateLimitBuckets = new Map<string, { count: number; resetAtMs: number }>();

let wsServerInstance: WebSocketServer | null = null;

function pruneExpiredTickets(now = Date.now()): void {
  for (const [token, info] of issuedTickets.entries()) {
    if (info.expiresAtMs <= now) {
      issuedTickets.delete(token);
    }
  }
  for (const [key, bucket] of rateLimitBuckets.entries()) {
    if (bucket.resetAtMs <= now) {
      rateLimitBuckets.delete(key);
    }
  }
}

function checkRateLimit(bucketKey: string): boolean {
  const now = Date.now();
  const existing = rateLimitBuckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= now) {
    rateLimitBuckets.set(bucketKey, { count: 1, resetAtMs: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_TICKETS) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function resolveRealtimeConfig() {
  const rawUrl = process.env.OPENROUTER_REALTIME_URL?.trim() || OPENROUTER_REALTIME_DEFAULT_URL;
  let safeWsUrl = OPENROUTER_REALTIME_DEFAULT_URL;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'wss:') {
      safeWsUrl = parsed.toString();
    }
  } catch {
    safeWsUrl = OPENROUTER_REALTIME_DEFAULT_URL;
  }

  const model = process.env.OPENROUTER_REALTIME_MODEL?.trim() || GEMINI_LIVE_MODEL;
  const envVoice = process.env.OPENROUTER_REALTIME_VOICE?.trim() || DEFAULT_GEMINI_LIVE_VOICE;
  const defaultVoice = ALLOWED_GEMINI_LIVE_VOICE_IDS.has(envVoice)
    ? envVoice
    : DEFAULT_GEMINI_LIVE_VOICE;
  const inputSampleRate = Number(process.env.OPENROUTER_REALTIME_SAMPLE_RATE) || GEMINI_LIVE_INPUT_SAMPLE_RATE;
  const outputSampleRate = Number(process.env.OPENROUTER_REALTIME_OUTPUT_SAMPLE_RATE) || GEMINI_LIVE_OUTPUT_SAMPLE_RATE;

  return {
    wsBaseUrl: safeWsUrl,
    model,
    defaultVoice,
    inputSampleRate: Math.min(48000, Math.max(8000, inputSampleRate)),
    outputSampleRate: Math.min(48000, Math.max(8000, outputSampleRate)),
  };
}

export function buildUpstreamOpenRouterUrl(wsBaseUrl: string, model: string): string {
  const url = new URL(wsBaseUrl);
  url.searchParams.set('model', model);
  return url.toString();
}

export async function getOpenRouterApiKey(): Promise<string> {
  const secrets = await getResolvedProviderSecrets();
  return secrets.openrouter?.apiKey?.trim() || '';
}

export function issueRealtimeTicket(params: {
  uid: string;
  email?: string;
  voice?: string;
  firstName?: string;
  model?: string;
}): { ticket: string; expiresAtMs: number; info: EphemeralRealtimeTicket } {
  pruneExpiredTickets();
  const cfg = resolveRealtimeConfig();
  const ticket = crypto.randomBytes(24).toString('base64url');
  const expiresAtMs = Date.now() + TICKET_TTL_MS;
  const safeVoice =
    params.voice && ALLOWED_GEMINI_LIVE_VOICE_IDS.has(params.voice)
      ? params.voice
      : cfg.defaultVoice;
  const safeName = params.firstName?.trim().slice(0, 48) || undefined;
  const info: EphemeralRealtimeTicket = {
    uid: params.uid,
    email: params.email,
    voice: safeVoice,
    firstName: safeName,
    model: params.model || cfg.model,
    expiresAtMs,
  };
  issuedTickets.set(ticket, info);
  return { ticket, expiresAtMs, info };
}

export function consumeRealtimeTicket(ticket: string): EphemeralRealtimeTicket | null {
  if (!ticket || ticket.length < 16 || ticket.length > 128) {
    return null;
  }
  const info = issuedTickets.get(ticket);
  if (!info) return null;
  issuedTickets.delete(ticket); // Single-use enforcement
  if (info.expiresAtMs <= Date.now()) {
    return null;
  }
  return info;
}

export function isAllowedUpgradeOrigin(req: IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return true; // Non-browser clients / same-origin proxy
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const hostHeader = String(req.headers.host || '').trim().toLowerCase();
    if (forwardedHost && originHost === forwardedHost) return true;
    if (hostHeader && originHost === hostHeader) return true;
    // Allow local dev loopback hosts
    if (
      (originHost.startsWith('localhost:') || originHost.startsWith('127.0.0.1:')) &&
      (hostHeader.startsWith('localhost:') ||
        hostHeader.startsWith('127.0.0.1:') ||
        hostHeader.startsWith('0.0.0.0:'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function sendSafeJson(socket: WebSocket, payload: Record<string, unknown>): void {
  if (socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(JSON.stringify(payload));
    } catch {
      // ignore send errors on closing sockets
    }
  }
}

function sanitizeClientErrorMessage(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  if (!str) return 'Không thể kết nối tới phiên Gemini 4 Live trên OpenRouter.';
  // Never leak any token-like strings back to browser clients
  return str
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, 260);
}

/**
 * HTTP endpoint: POST /api/ai/realtime/session (also supports GET for readiness check)
 * Issues a short-lived, single-use WebSocket ticket while keeping OPENROUTER_API_KEY
 * strictly on the backend server.
 */
export async function handleRealtimeSessionRequest(req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    const resp = createJsonResponse(405, {
      ok: false,
      vatCode: 'VAT-405',
      error: 'METHOD_NOT_ALLOWED',
      message: 'Chỉ hỗ trợ GET hoặc POST cho phiên Live Realtime.',
    });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  const cfg = resolveRealtimeConfig();
  const apiKey = await getOpenRouterApiKey();
  const externalWsProxy = process.env.OPENROUTER_REALTIME_PROXY_URL?.trim() || '';
  const isVercelServerless = Boolean(process.env.VERCEL) && !externalWsProxy;
  const wsAvailable = !isVercelServerless;

  if (method === 'GET') {
    const payload: RealtimeSessionTicketResponse = {
      ok: true,
      vatCode: apiKey ? 'VAT-200' : 'VAT-503',
      configured: Boolean(apiKey),
      wsAvailable,
      ...(externalWsProxy ? { wsUrl: externalWsProxy } : {}),
      wsPath: GEMINI_LIVE_WS_PATH,
      model: cfg.model,
      defaultVoice: cfg.defaultVoice,
      inputSampleRate: cfg.inputSampleRate,
      outputSampleRate: cfg.outputSampleRate,
      voices: GEMINI_LIVE_VOICE_PRESETS,
      message: isVercelServerless
        ? 'Đang dùng chế độ Live tối ưu trên Vercel.'
        : apiKey
          ? undefined
          : 'Chưa cấu hình OPENROUTER_API_KEY trên máy chủ. Bạn có thể chuyển sang chế độ Live tiêu chuẩn hoặc thêm khóa OpenRouter.',
    };
    const resp = createJsonResponse(200, { ...payload });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  if (isVercelServerless) {
    const payload: RealtimeSessionTicketResponse = {
      ok: true,
      vatCode: 'VAT-200',
      configured: Boolean(apiKey),
      wsAvailable: false,
      wsPath: GEMINI_LIVE_WS_PATH,
      model: cfg.model,
      defaultVoice: cfg.defaultVoice,
      inputSampleRate: cfg.inputSampleRate,
      outputSampleRate: cfg.outputSampleRate,
      voices: GEMINI_LIVE_VOICE_PRESETS,
      message: 'Đang tự động chuyển sang chế độ Live giọng nói tối ưu cho Vercel.',
    };
    const resp = createJsonResponse(200, { ...payload });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  if (!apiKey) {
    const payload: RealtimeSessionTicketResponse = {
      ok: false,
      vatCode: 'VAT-503',
      configured: false,
      wsAvailable,
      wsPath: GEMINI_LIVE_WS_PATH,
      model: cfg.model,
      defaultVoice: cfg.defaultVoice,
      inputSampleRate: cfg.inputSampleRate,
      outputSampleRate: cfg.outputSampleRate,
      voices: GEMINI_LIVE_VOICE_PRESETS,
      message: 'Chưa cấu hình OPENROUTER_API_KEY trên máy chủ để kết nối Gemini 4 Live.',
    };
    const resp = createJsonResponse(503, { ...payload });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  // Resolve user identity from Firebase Bearer token when available
  let uid = 'guest-realtime';
  let email: string | undefined;
  const bearer = extractBearerToken(req.headers as Record<string, string | string[] | undefined>);
  if (bearer) {
    try {
      const verified = await verifyFirebaseIdToken(bearer);
      if (verified?.uid) {
        uid = verified.uid;
        email = verified.email;
      }
    } catch {
      // Allow preview / unauthenticated sessions with strict rate limiting
    }
  }

  const rateKey = `${uid}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  if (!checkRateLimit(rateKey)) {
    const resp = createJsonResponse(429, {
      ok: false,
      vatCode: 'VAT-429',
      configured: true,
      wsPath: GEMINI_LIVE_WS_PATH,
      model: cfg.model,
      defaultVoice: cfg.defaultVoice,
      inputSampleRate: cfg.inputSampleRate,
      outputSampleRate: cfg.outputSampleRate,
      voices: GEMINI_LIVE_VOICE_PRESETS,
      message: 'Bạn đã tạo phiên Live quá nhanh. Vui lòng chờ vài giây rồi thử lại.',
    });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : undefined;
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : undefined;

  const { ticket, expiresAtMs } = issueRealtimeTicket({
    uid,
    email,
    voice: requestedVoice,
    firstName,
    model: cfg.model,
  });

  const payload: RealtimeSessionTicketResponse = {
    ok: true,
    vatCode: 'VAT-200',
    configured: true,
    ticket,
    expiresAtMs,
    wsPath: GEMINI_LIVE_WS_PATH,
    model: cfg.model,
    defaultVoice: cfg.defaultVoice,
    inputSampleRate: cfg.inputSampleRate,
    outputSampleRate: cfg.outputSampleRate,
    voices: GEMINI_LIVE_VOICE_PRESETS,
  };
  const resp = createJsonResponse(200, { ...payload });
  res.status(resp.statusCode).send(resp.body);
}

function rejectUpgrade(socket: Duplex, statusCode: number, reason: string): void {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${reason}`
    );
  } catch {
    // ignore
  }
  try {
    socket.destroy();
  } catch {
    // ignore
  }
}

/**
 * Attaches the OpenRouter Realtime WebSocket proxy to the shared HTTP server
 * using `noServer: true` so it NEVER interferes with Socket.IO (`/socket.io/`).
 */
export function initOpenRouterRealtimeProxy(httpServer: HttpServer): WebSocketServer {
  if (wsServerInstance) return wsServerInstance;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    perMessageDeflate: false, // Minimize latency for realtime PCM16 audio frames
  });
  wsServerInstance = wss;

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    let searchParams: URLSearchParams;
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      pathname = parsed.pathname;
      searchParams = parsed.searchParams;
    } catch {
      return;
    }

    // Only intercept our dedicated Gemini Live WebSocket route; leave Socket.IO untouched
    if (pathname !== GEMINI_LIVE_WS_PATH) {
      return;
    }

    if (!isAllowedUpgradeOrigin(req)) {
      rejectUpgrade(socket, 403, 'Forbidden Origin');
      return;
    }

    const ticketToken = searchParams.get('ticket') || '';
    const ticketInfo = consumeRealtimeTicket(ticketToken);
    if (!ticketInfo) {
      rejectUpgrade(socket, 401, 'Invalid or Expired Realtime Ticket');
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      void bridgeClientToOpenRouter(clientWs, ticketInfo);
    });
  });

  return wss;
}

async function bridgeClientToOpenRouter(
  clientWs: WebSocket,
  ticketInfo: EphemeralRealtimeTicket
): Promise<void> {
  const cfg = resolveRealtimeConfig();
  const apiKey = await getOpenRouterApiKey();

  if (!apiKey) {
    sendSafeJson(clientWs, {
      type: 'error',
      error: {
        code: 'VAT-503',
        message: 'OPENROUTER_API_KEY chưa được cấu hình trên máy chủ.',
      },
    });
    clientWs.close(1011, 'OpenRouter key missing');
    return;
  }

  const upstreamUrl = buildUpstreamOpenRouterUrl(cfg.wsBaseUrl, ticketInfo.model);
  const referer = process.env.APP_URL?.trim() || 'https://tami-chat.app';

  const upstreamWs = new WebSocket(upstreamUrl, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': referer,
      'X-Title': 'Tami Chat Live',
    },
    maxPayload: 8 * 1024 * 1024,
    perMessageDeflate: false,
  });

  let closed = false;
  let upstreamReady = false;
  let sentDefaultSessionUpdate = false;
  const pendingClientMessages: string[] = [];

  const cleanupBoth = (code = 1000, reason = 'Closed') => {
    if (closed) return;
    closed = true;
    clearInterval(pingTimer);
    pendingClientMessages.length = 0;

    try {
      if (upstreamWs.readyState === WebSocket.OPEN || upstreamWs.readyState === WebSocket.CONNECTING) {
        upstreamWs.close(code === 1006 ? 1000 : code, reason.slice(0, 120));
      }
    } catch {
      // ignore
    }

    try {
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close(code === 1006 ? 1000 : code, reason.slice(0, 120));
      }
    } catch {
      // ignore
    }
  };

  let clientAlive = true;
  clientWs.on('pong', () => {
    clientAlive = true;
  });

  const pingTimer = setInterval(() => {
    if (closed) return;
    if (!clientAlive) {
      cleanupBoth(1001, 'Client timeout');
      return;
    }
    clientAlive = false;
    try {
      if (clientWs.readyState === WebSocket.OPEN) clientWs.ping();
      if (upstreamWs.readyState === WebSocket.OPEN) upstreamWs.ping();
    } catch {
      // ignore
    }
  }, PING_INTERVAL_MS);
  pingTimer.unref?.();

  upstreamWs.on('open', () => {
    if (closed) {
      cleanupBoth();
      return;
    }
    upstreamReady = true;

    // Notify client that the OpenRouter upstream socket is ready
    sendSafeJson(clientWs, {
      type: 'tami.realtime.ready',
      model: ticketInfo.model,
      voice: ticketInfo.voice,
      inputSampleRate: cfg.inputSampleRate,
      outputSampleRate: cfg.outputSampleRate,
    });

    // If client hasn't queued a session.update yet, initialize immediately with Tami defaults
    const clientQueuedSessionUpdate = pendingClientMessages.some((msg) =>
      msg.includes('"session.update"')
    );
    if (!clientQueuedSessionUpdate && !sentDefaultSessionUpdate) {
      sentDefaultSessionUpdate = true;
      const defaultUpdate = buildOpenRouterSessionUpdatePayload({
        voice: ticketInfo.voice,
        firstName: ticketInfo.firstName,
        inputSampleRate: cfg.inputSampleRate,
        outputSampleRate: cfg.outputSampleRate,
      });
      upstreamWs.send(JSON.stringify(defaultUpdate));
    }

    // Flush queued client frames sent while upstream was connecting
    while (pendingClientMessages.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
      const next = pendingClientMessages.shift();
      if (next) upstreamWs.send(next);
    }
  });

  upstreamWs.on('message', (data, isBinary) => {
    if (closed || clientWs.readyState !== WebSocket.OPEN) return;
    if (isBinary) {
      clientWs.send(data, { binary: true });
      return;
    }
    const text = data.toString();
    clientWs.send(text);
  });

  upstreamWs.on('error', (err) => {
    if (closed) return;
    sendSafeJson(clientWs, {
      type: 'error',
      error: {
        code: 'VAT-502',
        message: sanitizeClientErrorMessage(err?.message),
      },
    });
  });

  upstreamWs.on('close', (code, reasonBuf) => {
    const reason = sanitizeClientErrorMessage(reasonBuf?.toString());
    if (!closed && clientWs.readyState === WebSocket.OPEN) {
      sendSafeJson(clientWs, {
        type: 'tami.realtime.upstream_closed',
        code,
        reason,
      });
    }
    cleanupBoth(code >= 1000 && code <= 4999 ? code : 1000, 'Upstream closed');
  });

  clientWs.on('message', (raw, isBinary) => {
    if (closed || isBinary) return; // Realtime OpenAI/OpenRouter protocol uses JSON frames
    const text = raw.toString();
    if (!text || text.length > MAX_WS_PAYLOAD_BYTES) return;

    let parsed: Record<string, unknown>;
    try {
      const obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object') return;
      parsed = obj as Record<string, unknown>;
    } catch {
      return;
    }

    const eventType = typeof parsed.type === 'string' ? parsed.type : '';
    if (!ALLOWED_REALTIME_CLIENT_EVENT_TYPES.has(eventType)) {
      return;
    }

    if (eventType === 'session.update') {
      sentDefaultSessionUpdate = true;
    }

    const outbound = JSON.stringify(parsed);
    if (upstreamReady && upstreamWs.readyState === WebSocket.OPEN) {
      upstreamWs.send(outbound);
    } else if (pendingClientMessages.length < 32) {
      pendingClientMessages.push(outbound);
    }
  });

  clientWs.on('close', () => {
    cleanupBoth(1000, 'Client disconnected');
  });

  clientWs.on('error', () => {
    cleanupBoth(1011, 'Client socket error');
  });
}
