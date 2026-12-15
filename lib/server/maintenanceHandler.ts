import {
  DEFAULT_MAINTENANCE_CONFIG,
  formatVietnamIsoDateTime,
  getMaintenanceSnapshot,
  normalizeMaintenanceConfig,
  sanitizeMaintenanceImageUrl,
  type MaintenanceConfigRecord,
} from '../shared/maintenanceSchedule.js';
import {
  extractBearerToken,
  firestoreGetDoc,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  isAdminCaller,
  logServerError,
  logServerEvent,
  requireAuthenticatedCaller,
  TokenAuthError,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseServer.js';

export const MAINTENANCE_CONFIG_DOC_PATH = 'system_config/maintenance';

export interface MaintenanceHandlerResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface MaintenanceStore {
  readConfig: (callerIdToken?: string | null) => Promise<MaintenanceConfigRecord | null>;
  writeConfig: (
    config: MaintenanceConfigRecord,
    callerIdToken?: string | null
  ) => Promise<void>;
}

export interface MaintenanceHandlerDependencies {
  store?: MaintenanceStore;
  verifyCaller?: (
    headers: Record<string, string | string[] | undefined>
  ) => Promise<{ user: VerifiedFirebaseUser; idToken: string }>;
  tryVerifyToken?: (token: string) => Promise<VerifiedFirebaseUser | null>;
  isAdmin?: (user: VerifiedFirebaseUser) => boolean;
  now?: () => number;
}

let inMemoryCachedConfig: MaintenanceConfigRecord = { ...DEFAULT_MAINTENANCE_CONFIG };

function createFirestoreMaintenanceStore(): MaintenanceStore {
  return {
    async readConfig(callerIdToken?: string | null) {
      try {
        const serviceToken = await getOptionalServiceAccountToken();
        const tokenToUse = serviceToken || callerIdToken || null;
        const snap = await firestoreGetDoc(MAINTENANCE_CONFIG_DOC_PATH, tokenToUse);
        if (snap.exists && snap.data) {
          const normalized = normalizeMaintenanceConfig(snap.data);
          if (normalized.updated_at_ms >= inMemoryCachedConfig.updated_at_ms) {
            inMemoryCachedConfig = normalized;
          }
          return inMemoryCachedConfig;
        }
      } catch {
        // Fall back to in-memory/default config if Firestore doc or rules are unavailable
      }
      return inMemoryCachedConfig;
    },

    async writeConfig(config: MaintenanceConfigRecord, callerIdToken?: string | null) {
      inMemoryCachedConfig = { ...config };
      const serviceToken = await getOptionalServiceAccountToken();
      const tokenToUse = serviceToken || callerIdToken || null;
      if (!tokenToUse) {
        return;
      }
      try {
        await firestoreSetDoc(
          MAINTENANCE_CONFIG_DOC_PATH,
          config as unknown as Record<string, unknown>,
          tokenToUse
        );
      } catch (err) {
        logServerError('maintenance_firestore_persist_warning', err, {
          docPath: MAINTENANCE_CONFIG_DOC_PATH,
        });
        // If no service account exists, propagate permission/rules failure for admin awareness unless local dev
        if (!serviceToken && callerIdToken) {
          throw err;
        }
      }
    },
  };
}

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  if (typeof raw === 'object') {
    return raw as Record<string, unknown>;
  }
  return {};
}

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

export function createMaintenanceHandlers(deps: MaintenanceHandlerDependencies = {}) {
  const store = deps.store || createFirestoreMaintenanceStore();
  const verifyCaller = deps.verifyCaller || requireAuthenticatedCaller;
  const tryVerifyToken =
    deps.tryVerifyToken ||
    (async (token: string) => {
      try {
        return await verifyFirebaseIdToken(token);
      } catch {
        return null;
      }
    });
  const checkAdmin = deps.isAdmin || isAdminCaller;
  const now = deps.now || (() => Date.now());

  async function handleMaintenanceRequest(req: {
    httpMethod: string;
    headers?: Record<string, string | string[] | undefined>;
    body?: string | null;
    bodyObj?: unknown;
  }): Promise<MaintenanceHandlerResult> {
    const method = (req.httpMethod || 'GET').toUpperCase();
    const headers = req.headers || {};

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: BASE_HEADERS, body: '' };
    }

    if (method === 'GET' || method === 'HEAD') {
      const bearerToken = extractBearerToken(headers);
      let callerIsAdmin = false;
      if (bearerToken) {
        const verified = await tryVerifyToken(bearerToken);
        if (verified && checkAdmin(verified)) {
          callerIsAdmin = true;
        }
      }

      const stored = await store.readConfig(bearerToken).catch(() => null);
      const currentConfig = normalizeMaintenanceConfig(stored || DEFAULT_MAINTENANCE_CONFIG);
      const snapshot = getMaintenanceSnapshot(now(), currentConfig, callerIsAdmin);

      return {
        statusCode: 200,
        headers: BASE_HEADERS,
        body: method === 'HEAD' ? '' : JSON.stringify(snapshot),
      };
    }

    if (method !== 'POST' && method !== 'PATCH' && method !== 'PUT') {
      return {
        statusCode: 405,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: 'METHOD_NOT_ALLOWED',
          message: 'Unsupported HTTP method.',
        }),
      };
    }

    let callerUser: VerifiedFirebaseUser;
    let idToken: string;
    try {
      const auth = await verifyCaller(headers);
      callerUser = auth.user;
      idToken = auth.idToken;
    } catch (err: any) {
      const statusCode = err instanceof TokenAuthError ? err.status : 401;
      return {
        statusCode,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: err?.message || 'UNAUTHORIZED',
          message: 'Yêu cầu đăng nhập quản trị viên hợp lệ.',
        }),
      };
    }

    if (!checkAdmin(callerUser)) {
      return {
        statusCode: 403,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: 'FORBIDDEN_ADMIN_ONLY',
          message: 'Chỉ tài khoản quản trị viên được cấp quyền mới có thể thay đổi trạng thái bảo trì.',
        }),
      };
    }

    let body: Record<string, unknown>;
    try {
      body = req.bodyObj !== undefined ? parseBody(req.bodyObj) : parseBody(req.body);
    } catch {
      return {
        statusCode: 400,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: 'INVALID_JSON',
          message: 'Dữ liệu JSON không hợp lệ.',
        }),
      };
    }

    const currentMs = now();
    const existing = normalizeMaintenanceConfig(
      (await store.readConfig(idToken).catch(() => null)) || DEFAULT_MAINTENANCE_CONFIG
    );

    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'update';
    const nextConfig: MaintenanceConfigRecord = { ...existing };

    if (action === 'enable') {
      nextConfig.maintenance_enabled = true;
      nextConfig.maintenance_mode = 'manual_on';
    } else if (action === 'enable_scheduled' || action === 'schedule') {
      nextConfig.maintenance_enabled = true;
      nextConfig.maintenance_mode = 'scheduled';
    } else if (action === 'disable') {
      nextConfig.maintenance_enabled = false;
      nextConfig.maintenance_mode = 'manual_off';
    } else if (action === 'extend') {
      nextConfig.maintenance_enabled = true;
      if (nextConfig.maintenance_mode === 'manual_off') {
        nextConfig.maintenance_mode = 'scheduled';
      }
      if (typeof body.maintenance_end_at === 'string' && body.maintenance_end_at.trim()) {
        nextConfig.maintenance_end_at = body.maintenance_end_at.trim();
      } else if (typeof body.extendMinutes === 'number' && Number.isFinite(body.extendMinutes)) {
        const mins = Math.max(1, Math.min(43200, Math.floor(body.extendMinutes)));
        const baseMs = Math.max(Date.parse(existing.maintenance_end_at) || currentMs, currentMs);
        nextConfig.maintenance_end_at = formatVietnamIsoDateTime(baseMs + mins * 60_000);
      } else {
        return {
          statusCode: 400,
          headers: BASE_HEADERS,
          body: JSON.stringify({
            ok: false,
            error: 'MISSING_EXTENSION_TARGET',
            message: 'Cần cung cấp thời gian kết thúc mới hoặc số phút gia hạn.',
          }),
        };
      }
    }

    if (typeof body.maintenance_enabled === 'boolean' && action === 'update') {
      nextConfig.maintenance_enabled = body.maintenance_enabled;
      if (!body.maintenance_enabled) {
        nextConfig.maintenance_mode = 'manual_off';
      } else if (nextConfig.maintenance_mode === 'manual_off') {
        nextConfig.maintenance_mode = 'scheduled';
      }
    }

    if (
      body.maintenance_mode === 'scheduled' ||
      body.maintenance_mode === 'manual_on' ||
      body.maintenance_mode === 'manual_off'
    ) {
      nextConfig.maintenance_mode = body.maintenance_mode;
      nextConfig.maintenance_enabled = body.maintenance_mode !== 'manual_off';
    }

    if (typeof body.maintenance_start_at === 'string' && body.maintenance_start_at.trim()) {
      nextConfig.maintenance_start_at = body.maintenance_start_at.trim();
    }
    if (
      action !== 'extend' &&
      typeof body.maintenance_end_at === 'string' &&
      body.maintenance_end_at.trim()
    ) {
      nextConfig.maintenance_end_at = body.maintenance_end_at.trim();
    }
    if (typeof body.maintenance_timezone === 'string' && body.maintenance_timezone.trim()) {
      nextConfig.maintenance_timezone = body.maintenance_timezone.trim().slice(0, 64);
    }
    if (typeof body.maintenance_image === 'string' && body.maintenance_image.trim()) {
      nextConfig.maintenance_image = sanitizeMaintenanceImageUrl(body.maintenance_image);
    }
    if (typeof body.maintenance_message === 'string' && body.maintenance_message.trim()) {
      nextConfig.maintenance_message = body.maintenance_message.trim().slice(0, 500);
    }

    const startMs = Date.parse(nextConfig.maintenance_start_at);
    const endMs = Date.parse(nextConfig.maintenance_end_at);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return {
        statusCode: 400,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: 'INVALID_MAINTENANCE_WINDOW',
          message: 'Thời gian kết thúc bảo trì phải lớn hơn thời gian bắt đầu.',
        }),
      };
    }

    nextConfig.updated_at = new Date(currentMs).toISOString();
    nextConfig.updated_at_ms = currentMs;
    nextConfig.updated_by_uid = callerUser.uid;

    try {
      await store.writeConfig(nextConfig, idToken);
    } catch (err: any) {
      return {
        statusCode: 500,
        headers: BASE_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: 'MAINTENANCE_PERSIST_FAILED',
          message:
            err?.message ||
            'Không thể lưu cấu hình bảo trì vào Firestore. Hãy kiểm tra Firestore Rules cho system_config/maintenance.',
        }),
      };
    }

    logServerEvent('maintenance_config_updated', {
      action,
      uid: callerUser.uid,
      maintenance_enabled: nextConfig.maintenance_enabled,
      maintenance_mode: nextConfig.maintenance_mode,
      maintenance_start_at: nextConfig.maintenance_start_at,
      maintenance_end_at: nextConfig.maintenance_end_at,
    });

    const snapshot = getMaintenanceSnapshot(currentMs, nextConfig, true);
    return {
      statusCode: 200,
      headers: BASE_HEADERS,
      body: JSON.stringify(snapshot),
    };
  }

  return { handleMaintenanceRequest };
}

const defaultHandlers = createMaintenanceHandlers();

export async function handleMaintenanceRequest(req: {
  httpMethod: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: string | null;
  bodyObj?: unknown;
}): Promise<MaintenanceHandlerResult> {
  return defaultHandlers.handleMaintenanceRequest(req);
}
