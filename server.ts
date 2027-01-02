import 'dotenv/config';
import http from 'http';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleLiveKitTokenRequest } from './lib/server/livekitToken.js';
import { handleCallAvailabilityRequest } from './lib/server/callAvailabilityHandler.js';
import { handleCallManagementRequest } from './lib/server/callManagementHandler.js';
import { initCallSignalingServer } from './lib/server/callSignalingServer.js';
import { handleCleanupExpiredRequest } from './lib/server/cleanupExpiredMessages.js';
import { handleTamiAiRequest } from './lib/server/ai/tamiAiHandler.js';
import { handlePostsRequest } from './lib/server/postsHandler.js';
import { handleJournalsRequest } from './lib/server/journalsHandler.js';
import { handleEventsRequest } from './lib/server/eventsHandler.js';
import { handleMediaRequest } from './lib/server/mediaHandler.js';
import { handleFilesRequest } from './lib/server/filesHandler.js';
import { handleCloudRequest } from './lib/server/cloudHandler.js';
import { handleVerificationRequest } from './lib/server/verificationHandler.js';
import { handleGroupsRequest } from './lib/server/groupsHandler.js';
import { handleVersionRequest } from './lib/server/versionHandler.js';
import { handleIpLocationRequest } from './lib/server/ipLocationHandler.js';
import {
  applySecurityHeadersMiddleware,
  firewallProtectionMiddleware,
  handleSecurityFirewallCheckRequest,
} from './lib/server/firewallHandler.js';
import {
  handleDeviceRequest,
  handleReverseGeocodeRequest,
} from './lib/server/deviceLocationHandler.js';
import {
  handleAccountLifecycleRequest,
  runScheduledAccountDeletions,
} from './lib/server/accountLifecycleHandler.js';
import { handleQrAuthRequest } from './lib/server/qrAuthHandler.js';
import { handleHeliumTasksRequest } from './lib/server/ai/heliumTaskHandler.js';
import { handleTamiLiveRequest } from './lib/server/ai/tamiLiveHandler.js';
import { handleTamiVoiceRequest } from './lib/server/ai/tamiVoiceHandler.js';
import {
  handleRealtimeSessionRequest,
  initOpenRouterRealtimeProxy,
} from './lib/server/ai/openRouterRealtimeProxy.js';
import {
  handleOaWeatherRequest,
  runOaWeatherSchedulerTick,
} from './lib/server/oaWeatherHandler.js';
import {
  handleGithubAuthCallback,
  handleGithubAuthLogout,
  handleGithubAuthStatus,
  handleGithubAuthUrl,
  handleGithubCommitProxy,
  handleGithubFileProxy,
  handleGithubReposProxy,
} from './lib/server/plugins/githubProxy.js';
import { handleTamiPluginChatRequest } from './lib/server/plugins/tamiPluginChatHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(applySecurityHeadersMiddleware);
  app.use(firewallProtectionMiddleware);
  app.use(express.json({ limit: '50mb' }));

  // LiveKit Token generation endpoint (shares exact verification & issuance logic with Vercel Function)
  app.all(['/api/livekit-token', '/api/calls/token'], async (req, res) => {
    const result = await handleLiveKitTokenRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : null,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Authoritative callee availability verification endpoint for smart waiting chime vs ringing routing
  app.all(['/api/call-availability', '/api/calls/availability'], async (req, res) => {
    const result = await handleCallAvailabilityRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : null,
      bodyObj: req.method === 'POST' ? req.body : undefined,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Unified calls endpoint supporting availability, create, status, state, ice-config, push, and LiveKit token
  app.all('/api/calls', async (req, res) => {
    const rawAction = req.query.action || req.query.target || req.query.endpoint;
    const action = Array.isArray(rawAction) ? rawAction[0] : String(rawAction || 'token');
    const requestEvent = {
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : null,
      bodyObj: req.method === 'POST' ? req.body : undefined,
      query: req.query as Record<string, string | string[] | undefined>,
    };

    let result;
    if (action === 'availability') {
      result = await handleCallAvailabilityRequest(requestEvent);
    } else if (
      action === 'create' ||
      action === 'status' ||
      action === 'state' ||
      action === 'ice-config' ||
      action === 'push-config' ||
      action === 'push-subscribe' ||
      action === 'push-unsubscribe' ||
      action === 'sfu-config' ||
      action === 'sfu-session' ||
      action === 'sfu-tracks-new' ||
      action === 'sfu-renegotiate' ||
      action === 'sfu-tracks-close'
    ) {
      result = await handleCallManagementRequest({
        ...requestEvent,
        action,
      });
    } else {
      result = await handleLiveKitTokenRequest(requestEvent);
    }

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Tami AI Multi-Provider Smart Router, Quota, Titanium Lockout & Admin Connections API
  const mountTamiAiRoute = (routePath: string, actionHint?: string) => {
    app.all(routePath, async (req, res) => {
      const result = await handleTamiAiRequest({
        httpMethod: req.method.toUpperCase(),
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: req.body,
        query: req.query as Record<string, string | string[] | undefined>,
        actionHint,
        rawRes: res,
        clientIp: req.ip,
      });

      if (result.handledStream || res.writableEnded) {
        return;
      }
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
      return res.status(result.statusCode).send(result.body);
    });
  };

  mountTamiAiRoute('/api/ai/status', 'status');
  mountTamiAiRoute('/api/ai/quota', 'quota');
  mountTamiAiRoute('/api/ai/plans/qr-create', 'plan_qr_create');
  mountTamiAiRoute('/api/ai/plans/qr-list', 'plan_qr_list');
  mountTamiAiRoute('/api/ai/plans/qr-revoke', 'plan_qr_revoke');
  mountTamiAiRoute('/api/ai/plans/redeem', 'plan_redeem');
  mountTamiAiRoute('/api/ai/plans', 'plans');
  mountTamiAiRoute('/api/ai/stream', 'stream');
  mountTamiAiRoute('/api/ai/tts', 'tts');
  mountTamiAiRoute('/api/ai/providers/save', 'providers_save');
  mountTamiAiRoute('/api/ai/providers/test', 'providers_test');
  mountTamiAiRoute('/api/ai/providers/delete', 'providers_delete');
  mountTamiAiRoute('/api/ai/providers', 'providers');
  mountTamiAiRoute('/api/ai/conversations/rename', 'conversations_rename');
  mountTamiAiRoute('/api/ai/conversations', 'conversations');

  // Helium Server-Side Asynchronous Tasks API (Default for all accounts: free & pro)
  app.all(['/api/ai/tasks', '/api/ai/tasks/*'], (req, res) => {
    void handleHeliumTasksRequest(req, res);
  });

  // Live Voice + Ephemeral Screen/Camera Vision API (store: false, zero image persistence)
  app.all('/api/ai/live', (req, res) => {
    void handleTamiLiveRequest(req, res);
  });

  // OpenRouter Gemini 4 Live Realtime WebSocket session ticket API (keeps OPENROUTER_API_KEY server-side)
  app.all('/api/ai/realtime/session', (req, res) => {
    void handleRealtimeSessionRequest(req, res);
  });

  // Hey Tami Voice Assistant API (POST /api/tami -> { reply, sources, suggestions, timer, pendingPreference })
  app.all('/api/tami', (req, res) => {
    void handleTamiVoiceRequest(req, res);
  });

  // Tami AI Plugin Chat (Gemini Interactions API + Drive/Calendar/GitHub tools)
  app.post('/api/ai/plugin-chat', (req, res) => {
    void handleTamiPluginChatRequest(req, res);
  });

  // GitHub 3P OAuth 2.0 flow & Plugin Proxy (Server-side secret + HttpOnly SameSite=None session cookie)
  app.get('/api/auth/github/url', handleGithubAuthUrl);
  app.get(['/auth/callback', '/auth/callback/'], (req, res) => {
    void handleGithubAuthCallback(req, res);
  });
  app.get('/api/auth/github/status', handleGithubAuthStatus);
  app.post('/api/auth/github/logout', handleGithubAuthLogout);
  app.get('/api/plugins/github/repos', (req, res) => {
    void handleGithubReposProxy(req, res);
  });
  app.get('/api/plugins/github/file', (req, res) => {
    void handleGithubFileProxy(req, res);
  });
  app.post('/api/plugins/github/commit', (req, res) => {
    void handleGithubCommitProxy(req, res);
  });

  mountTamiAiRoute('/api/ai');
  mountTamiAiRoute('/api/chat');
  mountTamiAiRoute('/api/gemini');

  // Posts CRUD & Ownership API
  app.all('/api/posts', async (req, res) => {
    const result = await handlePostsRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      query: req.query as Record<string, string | string[] | undefined>,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Journals (Nhật ký) CRUD & Privacy API
  app.all('/api/journals', async (req, res) => {
    const result = await handleJournalsRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      query: req.query as Record<string, string | string[] | undefined>,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Profile & Business Events CRUD & RSVP API
  app.all('/api/events', async (req, res) => {
    const result = await handleEventsRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      query: req.query as Record<string, string | string[] | undefined>,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Media Validation, Cloudinary Upload & Metadata Registry API
  app.all('/api/media', async (req, res) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isMultipart = contentType.includes('multipart/form-data');
    const result = await handleMediaRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' || isMultipart ? null : JSON.stringify(req.body ?? {}),
      bodyObj: req.method === 'GET' || isMultipart ? undefined : req.body,
      rawReq: req,
      query: req.query as Record<string, string | string[] | undefined>,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Authorized Private File Download, Versioned Replace & Recall API (§13)
  app.all('/api/files', async (req, res) => {
    const result = await handleFilesRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      query: req.query as Record<string, string | string[] | undefined>,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    if (result.binaryBody) {
      return res.status(result.statusCode).send(result.binaryBody);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Personal Tami Cloud Storage, 5 GB Quota, Link Preview & T Cloud+ API
  app.all('/api/cloud', async (req, res) => {
    const result = await handleCloudRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      bodyObj: req.method === 'GET' ? undefined : req.body,
      query: req.query as Record<string, string | string[] | undefined>,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    if (result.binaryBody) {
      return res.status(result.statusCode).send(result.binaryBody);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Account & Business Verification APIs (/api/verification/create, /register, /activate, /status, /revoke, & /api/verification)
  const mountVerificationRoute = (
    routePath: string,
    allowedMethods: string[] | null,
    actionHint?: 'create' | 'register' | 'activate' | 'status' | 'revoke' | 'approve'
  ) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      if (allowedMethods && method !== 'OPTIONS' && !allowedMethods.includes(method)) {
        return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
      }
      const result = await handleVerificationRequest({
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
        query: req.query as Record<string, string | string[] | undefined>,
        actionHint,
        endpoint: req.path || routePath,
      });
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
      return res.status(result.statusCode).send(result.body);
    });
  };

  mountVerificationRoute('/api/verification/create', ['POST'], 'create');
  mountVerificationRoute('/api/verification/register', ['POST'], 'register');
  mountVerificationRoute('/api/verification/activate', ['POST'], 'activate');
  mountVerificationRoute('/api/verification/status', ['GET'], 'status');
  mountVerificationRoute('/api/verification/revoke', ['POST'], 'revoke');
  mountVerificationRoute('/api/verification', null);

  // Group Chat & Community RBAC API
  app.all('/api/groups', async (req, res) => {
    const result = await handleGroupsRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : JSON.stringify(req.body ?? {}),
      query: req.query as Record<string, string | string[] | undefined>,
    });

    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Live Production version & build metadata API
  app.all('/api/version', async (req, res) => {
    const rawBeta = Array.isArray(req.query?.beta) ? req.query?.beta[0] : req.query?.beta;
    const rawCountry = Array.isArray(req.query?.country) ? req.query?.country[0] : req.query?.country;
    const beta = rawBeta === '1' || rawBeta === 'true';
    const result = await handleVersionRequest({
      httpMethod: req.method.toUpperCase(),
      beta,
      country: typeof rawCountry === 'string' ? rawCountry : null,
    });
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Real client IP & geographic location lookup API for TamiOS
  app.all('/api/ip-location', async (req, res) => {
    const result = await handleIpLocationRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      clientIp: req.ip || req.socket?.remoteAddress || null,
    });
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Strict Website Firewall Check (VPN / Tor / High-Risk Country / Suspicious IP)
  app.all('/api/security/check', async (req, res) => {
    const rawTz = req.query?.tz || (req.body && typeof req.body === 'object' ? (req.body as any).tz : undefined);
    const timezone = Array.isArray(rawTz) ? String(rawTz[0] || '') : typeof rawTz === 'string' ? rawTz : null;
    const result = await handleSecurityFirewallCheckRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      clientIp: req.ip || req.socket?.remoteAddress || null,
      timezone,
    });
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // OpenStreetMap Nominatim reverse geocoding endpoint
  app.all('/api/geocode/reverse', async (req, res) => {
    const result = await handleReverseGeocodeRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      query: req.query as Record<string, string | string[] | undefined>,
    });
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Device real-time geolocation, remote ping, remote lock & remote logout API
  const mountDeviceRoute = (routePath: string, endpointHint?: string) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      const result = await handleDeviceRequest({
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
        bodyObj: method === 'GET' ? undefined : req.body,
        query: req.query as Record<string, string | string[] | undefined>,
        clientIp: req.ip || req.socket?.remoteAddress || null,
        endpointHint,
      });
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
      return res.status(result.statusCode).send(result.body);
    });
  };

  mountDeviceRoute('/api/devices/check', 'check');
  mountDeviceRoute('/api/devices/register', 'register');
  mountDeviceRoute('/api/devices/location', 'location');
  mountDeviceRoute('/api/devices/sw-location', 'sw-location');
  mountDeviceRoute('/api/devices/ping-remote', 'ping-remote');
  mountDeviceRoute('/api/devices/play-sound', 'play-sound');
  mountDeviceRoute('/api/devices/stop-sound', 'stop-sound');
  mountDeviceRoute('/api/devices/action', 'action');
  mountDeviceRoute('/api/devices');

  // Backend disappearing message & attachment cleanup endpoint (HTTP trigger)
  app.all(['/api/cleanup-expired', '/api/cleanup'], async (req, res) => {
    const result = await handleCleanupExpiredRequest(
      {
        httpMethod: req.method.toUpperCase(),
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : null,
      },
      'http_trigger'
    );

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Account Deactivation, Email OTP & 30-Day Deletion API
  const mountAccountRoute = (routePath: string, actionHint?: string) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      const result = await handleAccountLifecycleRequest({
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
        query: req.query as Record<string, string | string[] | undefined>,
        actionHint,
      });

      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) {
          res.setHeader(k, v);
        }
      }
      return res.status(result.statusCode).send(result.body);
    });
  };

  mountAccountRoute('/api/account/status', 'status');
  mountAccountRoute('/api/account/otp/send', 'otp_send');
  mountAccountRoute('/api/account/deactivate', 'deactivate');
  mountAccountRoute('/api/account/delete', 'delete');
  mountAccountRoute('/api/account/reactivate', 'reactivate');
  mountAccountRoute('/api/account/recover', 'recover');
  mountAccountRoute('/api/account/logout-all', 'logout_all_devices');
  mountAccountRoute('/api/cron/account-deletions', 'cron_delete');
  mountAccountRoute('/api/account');

  // TamiID QR Login Handshake API
  const mountQrAuthRoute = (routePath: string, actionHint?: string) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      const result = await handleQrAuthRequest({
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
        bodyObj: method === 'GET' ? undefined : req.body,
        query: req.query as Record<string, string | string[] | undefined>,
        clientIp: req.ip || req.socket?.remoteAddress || null,
        actionHint,
      });

      if (result.headers) {
        for (const [k, v] of Object.entries(result.headers)) {
          res.setHeader(k, v);
        }
      }
      return res.status(result.statusCode).send(result.body);
    });
  };

  mountQrAuthRoute('/api/auth/qr/create', 'create');
  mountQrAuthRoute('/api/auth/qr/inspect', 'inspect');
  mountQrAuthRoute('/api/auth/qr/approve', 'approve');
  mountQrAuthRoute('/api/auth/qr/reject', 'reject');
  mountQrAuthRoute('/api/auth/qr/status', 'status');
  mountQrAuthRoute('/api/auth/qr');

  // Vercel Cron compatible cleanup endpoint (supports GET & POST with Bearer CRON_SECRET)
  app.all('/api/cron/cleanup-expired', async (req, res) => {
    const result = await handleCleanupExpiredRequest(
      {
        httpMethod: req.method.toUpperCase(),
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : null,
      },
      'vercel_cron'
    );

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  // Tami OA Weather multi-OA API, Rich Message, Scheduling & Cron endpoints
  app.all(['/api/oa-weather', '/api/oa-weather/:action'], async (req, res) => {
    const paramAction = req.params?.action;
    const rawQueryAction = Array.isArray(req.query?.action) ? req.query?.action[0] : req.query?.action;
    const actionHint = typeof paramAction === 'string' && paramAction
      ? paramAction
      : typeof rawQueryAction === 'string'
        ? rawQueryAction
        : undefined;
    const result = await handleOaWeatherRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : req.body,
      query: req.query as Record<string, string | string[] | undefined>,
      actionHint,
    });
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  app.all('/api/cron/oa-weather', async (req, res) => {
    const result = await handleOaWeatherRequest({
      httpMethod: req.method.toUpperCase(),
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.method === 'GET' ? null : req.body,
      query: req.query as Record<string, string | string[] | undefined>,
      actionHint: 'cron',
    });
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    return res.status(result.statusCode).send(result.body);
  });

  const OA_WEATHER_INTERVAL_MS = 60 * 1000;
  const oaWeatherTimer = setInterval(() => {
    void runOaWeatherSchedulerTick('server_interval').catch((err) => {
      console.warn('[Tami OA Weather Worker] Scheduled tick warning:', err?.message || err);
    });
  }, OA_WEATHER_INTERVAL_MS);
  oaWeatherTimer.unref?.();

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    const DELETION_INTERVAL_MS = 15 * 60 * 1000;
    const timer = setInterval(() => {
      void runScheduledAccountDeletions('server_interval').catch((err) => {
        console.warn('[Tami Account Deletion Worker] Scheduled run warning:', err?.message || err);
      });
    }, DELETION_INTERVAL_MS);
    timer.unref?.();
  }

  // Global Express API safety-net middleware (catches malformed JSON body / unexpected throws)
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent || res.writableEnded) return;
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return res.status(400).json({
        ok: false,
        vatCode: 'VAT-400',
        error: 'INVALID_JSON_BODY',
        message: '[VAT-400] Dữ liệu JSON gửi lên không hợp lệ.',
      });
    }
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 503;
    const vatCode = status === 429 ? 'VAT-429' : status >= 500 ? 'VAT-503' : `VAT-${status}`;
    return res.status(status).json({
      ok: false,
      vatCode,
      error: 'API_REQUEST_ERROR',
      message: `[${vatCode}] Không thể xử lý yêu cầu lúc này, vui lòng thử lại sau giây lát.`,
    });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isDevRuntime =
    process.env.NODE_ENV !== 'production' && process.argv[1]?.endsWith('.ts');

  if (!isDevRuntime && fs.existsSync(distIndex)) {
    app.use(
      express.static(distDir, {
        index: 'index.html',
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  initCallSignalingServer(httpServer);
  initOpenRouterRealtimeProxy(httpServer);
  httpServer.listen(port, '0.0.0.0', () => {
    console.info(
      `[Tami Chat Server] Running HTTP + Socket.IO Signaling + Gemini Live WS Proxy on http://0.0.0.0:${port}`
    );
  });
}

startServer().catch((err) => {
  console.error('[Tami Chat Server] Fatal startup error:', err);
  process.exit(1);
});
