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
  handleDeviceRequest,
  handleReverseGeocodeRequest,
} from './lib/server/deviceLocationHandler.js';
import {
  handleAccountLifecycleRequest,
  runScheduledAccountDeletions,
} from './lib/server/accountLifecycleHandler.js';
import { handleTwoFactorRequest } from './lib/server/twoFactorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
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
      action === 'push-unsubscribe'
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
    const result = await handleVersionRequest({
      httpMethod: req.method.toUpperCase(),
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

  // Account Deactivation, Email OTP, Two-Factor Authentication (2FA) & 30-Day Deletion API
  const TWO_FACTOR_QUERY_ACTIONS = new Set([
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

  const mountTwoFactorRoute = (routePath: string, actionHint: string) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      const result = await handleTwoFactorRequest({
        httpMethod: method,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
        bodyObj: method === 'GET' ? undefined : req.body,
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

  const mountAccountRoute = (routePath: string, actionHint?: string) => {
    app.all(routePath, async (req, res) => {
      const method = req.method.toUpperCase();
      const rawQueryAction = Array.isArray(req.query?.action)
        ? req.query.action[0]
        : req.query?.action;
      const queryAction = String(rawQueryAction || '').trim().toLowerCase();

      if (!actionHint && TWO_FACTOR_QUERY_ACTIONS.has(queryAction)) {
        const twoFaResult = await handleTwoFactorRequest({
          httpMethod: method,
          headers: req.headers as Record<string, string | string[] | undefined>,
          body: method === 'GET' ? null : JSON.stringify(req.body ?? {}),
          bodyObj: method === 'GET' ? undefined : req.body,
          query: req.query as Record<string, string | string[] | undefined>,
          actionHint: queryAction,
        });
        if (twoFaResult.headers) {
          for (const [k, v] of Object.entries(twoFaResult.headers)) {
            res.setHeader(k, v);
          }
        }
        return res.status(twoFaResult.statusCode).send(twoFaResult.body);
      }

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

  mountTwoFactorRoute('/api/account/2fa/status', '2fa_status');
  mountTwoFactorRoute('/api/account/2fa/sessions', '2fa_sessions');
  mountTwoFactorRoute('/api/account/2fa/sessions/revoke', '2fa_sessions_revoke');
  mountTwoFactorRoute('/api/account/2fa/setup/start', '2fa_setup_start');
  mountTwoFactorRoute('/api/account/2fa/setup/verify', '2fa_setup_verify');
  mountTwoFactorRoute('/api/account/2fa/setup/cancel', '2fa_setup_cancel');
  mountTwoFactorRoute('/api/account/2fa/login/verify', '2fa_login_verify');
  mountTwoFactorRoute('/api/account/2fa/recovery/verify', '2fa_recovery_verify');
  mountTwoFactorRoute('/api/account/2fa/recovery/regenerate', '2fa_recovery_regenerate');
  mountTwoFactorRoute('/api/account/2fa/disable', '2fa_disable');

  mountAccountRoute('/api/account/status', 'status');
  mountAccountRoute('/api/account/otp/send', 'otp_send');
  mountAccountRoute('/api/account/deactivate', 'deactivate');
  mountAccountRoute('/api/account/delete', 'delete');
  mountAccountRoute('/api/account/reactivate', 'reactivate');
  mountAccountRoute('/api/account/recover', 'recover');
  mountAccountRoute('/api/account/logout-all', 'logout_all_devices');
  mountAccountRoute('/api/cron/account-deletions', 'cron_delete');
  mountAccountRoute('/api/account');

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

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    const DELETION_INTERVAL_MS = 15 * 60 * 1000;
    const timer = setInterval(() => {
      void runScheduledAccountDeletions('server_interval').catch((err) => {
        console.warn('[Tami Account Deletion Worker] Scheduled run warning:', err?.message || err);
      });
    }, DELETION_INTERVAL_MS);
    timer.unref?.();
  }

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
  httpServer.listen(port, '0.0.0.0', () => {
    console.info(`[Tami Chat Server] Running HTTP + Socket.IO Signaling on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('[Tami Chat Server] Fatal startup error:', err);
  process.exit(1);
});
