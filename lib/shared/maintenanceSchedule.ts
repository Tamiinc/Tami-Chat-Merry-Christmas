export const MAINTENANCE_TIMEZONE = 'Asia/Ho_Chi_Minh' as const;
export const MAINTENANCE_START_ISO = '2026-12-15T20:30:00+07:00' as const;
export const MAINTENANCE_END_ISO = '2026-12-16T20:30:00+07:00' as const;

export const MAINTENANCE_START_MS = Date.parse(MAINTENANCE_START_ISO);
export const MAINTENANCE_END_MS = Date.parse(MAINTENANCE_END_ISO);

export const MAINTENANCE_IMAGE_URL =
  '/assets/aistudio/file_00000000aee481fa91c4bb61494ff596_546d3384.png' as const;

export const MAINTENANCE_DEFAULT_MESSAGE =
  'Tami Chat sẽ tiến hành bảo trì, nâng cấp để mang đến trải nghiệm trò chuyện mượt mà hơn, ổn định hơn và nhiều tính năng hấp dẫn hơn.' as const;

export type MaintenanceMode = 'scheduled' | 'manual_on' | 'manual_off';

export interface MaintenanceConfigRecord {
  maintenance_enabled: boolean;
  maintenance_mode: MaintenanceMode;
  maintenance_start_at: string;
  maintenance_end_at: string;
  maintenance_timezone: string;
  maintenance_image: string;
  maintenance_message: string;
  updated_at: string | null;
  updated_at_ms: number;
  updated_by_uid?: string | null;
}

export const DEFAULT_MAINTENANCE_CONFIG: MaintenanceConfigRecord = {
  maintenance_enabled: true,
  maintenance_mode: 'scheduled',
  maintenance_start_at: MAINTENANCE_START_ISO,
  maintenance_end_at: MAINTENANCE_END_ISO,
  maintenance_timezone: MAINTENANCE_TIMEZONE,
  maintenance_image: MAINTENANCE_IMAGE_URL,
  maintenance_message: MAINTENANCE_DEFAULT_MESSAGE,
  updated_at: null,
  updated_at_ms: 0,
  updated_by_uid: null,
};

export interface MaintenanceStatusSnapshot {
  ok: true;
  serverTimeMs: number;
  timezone: string;
  maintenanceStartIso: string;
  maintenanceEndIso: string;
  maintenanceStartMs: number;
  maintenanceEndMs: number;
  isMaintenanceActive: boolean;
  callerIsAdmin?: boolean;
  maintenance_enabled: boolean;
  maintenance_mode: MaintenanceMode;
  maintenance_start_at: string;
  maintenance_end_at: string;
  maintenance_timezone: string;
  maintenance_image: string;
  maintenance_message: string;
  updated_at: string | null;
  updated_at_ms: number;
}

export function sanitizeMaintenanceImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return MAINTENANCE_IMAGE_URL;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return MAINTENANCE_IMAGE_URL;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..') && !trimmed.includes('\\')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs and fall back to verified original maintenance image
  }
  return MAINTENANCE_IMAGE_URL;
}

export function normalizeMaintenanceConfig(
  raw?: Partial<MaintenanceConfigRecord> | Record<string, unknown> | null
): MaintenanceConfigRecord {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MAINTENANCE_CONFIG };
  }
  const obj = raw as Record<string, unknown>;

  const startIso =
    typeof obj.maintenance_start_at === 'string' &&
    Number.isFinite(Date.parse(obj.maintenance_start_at))
      ? obj.maintenance_start_at.trim()
      : DEFAULT_MAINTENANCE_CONFIG.maintenance_start_at;

  const endIso =
    typeof obj.maintenance_end_at === 'string' &&
    Number.isFinite(Date.parse(obj.maintenance_end_at))
      ? obj.maintenance_end_at.trim()
      : DEFAULT_MAINTENANCE_CONFIG.maintenance_end_at;

  const rawMode = obj.maintenance_mode;
  const enabled =
    typeof obj.maintenance_enabled === 'boolean'
      ? obj.maintenance_enabled
      : DEFAULT_MAINTENANCE_CONFIG.maintenance_enabled;

  let mode: MaintenanceMode =
    rawMode === 'scheduled' || rawMode === 'manual_on' || rawMode === 'manual_off'
      ? rawMode
      : enabled
        ? 'scheduled'
        : 'manual_off';

  if (!enabled) {
    mode = 'manual_off';
  } else if (mode === 'manual_off') {
    mode = 'scheduled';
  }

  const timezone =
    typeof obj.maintenance_timezone === 'string' &&
    obj.maintenance_timezone.trim().length > 0 &&
    obj.maintenance_timezone.trim().length <= 64
      ? obj.maintenance_timezone.trim()
      : MAINTENANCE_TIMEZONE;

  const message =
    typeof obj.maintenance_message === 'string' && obj.maintenance_message.trim().length > 0
      ? obj.maintenance_message.trim().slice(0, 500)
      : MAINTENANCE_DEFAULT_MESSAGE;

  const updatedAt =
    typeof obj.updated_at === 'string' && obj.updated_at.trim()
      ? obj.updated_at.trim()
      : null;

  const updatedAtMs =
    typeof obj.updated_at_ms === 'number' && Number.isFinite(obj.updated_at_ms)
      ? Math.max(0, Math.floor(obj.updated_at_ms))
      : 0;

  return {
    maintenance_enabled: enabled,
    maintenance_mode: mode,
    maintenance_start_at: startIso,
    maintenance_end_at: endIso,
    maintenance_timezone: timezone,
    maintenance_image: sanitizeMaintenanceImageUrl(obj.maintenance_image),
    maintenance_message: message,
    updated_at: updatedAt,
    updated_at_ms: updatedAtMs,
    updated_by_uid: typeof obj.updated_by_uid === 'string' ? obj.updated_by_uid : null,
  };
}

export function isMaintenanceWindowActive(
  nowMs: number,
  config: Partial<MaintenanceConfigRecord> | null = DEFAULT_MAINTENANCE_CONFIG
): boolean {
  if (!Number.isFinite(nowMs)) return false;
  const normalized = normalizeMaintenanceConfig(config);
  if (!normalized.maintenance_enabled || normalized.maintenance_mode === 'manual_off') {
    return false;
  }
  if (normalized.maintenance_mode === 'manual_on') {
    return true;
  }
  const startMs = Date.parse(normalized.maintenance_start_at);
  const endMs = Date.parse(normalized.maintenance_end_at);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return false;
  }
  return nowMs >= startMs && nowMs < endMs;
}

export function getMaintenanceSnapshot(
  nowMs: number = Date.now(),
  config: Partial<MaintenanceConfigRecord> | null = DEFAULT_MAINTENANCE_CONFIG,
  callerIsAdmin?: boolean
): MaintenanceStatusSnapshot {
  const safeNowMs = Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const normalized = normalizeMaintenanceConfig(config);
  const startMs = Date.parse(normalized.maintenance_start_at);
  const endMs = Date.parse(normalized.maintenance_end_at);
  const active = isMaintenanceWindowActive(safeNowMs, normalized);

  return {
    ok: true,
    serverTimeMs: safeNowMs,
    timezone: normalized.maintenance_timezone,
    maintenanceStartIso: normalized.maintenance_start_at,
    maintenanceEndIso: normalized.maintenance_end_at,
    maintenanceStartMs: Number.isFinite(startMs) ? startMs : MAINTENANCE_START_MS,
    maintenanceEndMs: Number.isFinite(endMs) ? endMs : MAINTENANCE_END_MS,
    isMaintenanceActive: active,
    ...(typeof callerIsAdmin === 'boolean' ? { callerIsAdmin } : {}),
    maintenance_enabled: normalized.maintenance_enabled,
    maintenance_mode: normalized.maintenance_mode,
    maintenance_start_at: normalized.maintenance_start_at,
    maintenance_end_at: normalized.maintenance_end_at,
    maintenance_timezone: normalized.maintenance_timezone,
    maintenance_image: normalized.maintenance_image,
    maintenance_message: normalized.maintenance_message,
    updated_at: normalized.updated_at,
    updated_at_ms: normalized.updated_at_ms,
  };
}

export function computeRemainingTransitionMs(
  nowMs: number,
  config: Partial<MaintenanceConfigRecord> | null = DEFAULT_MAINTENANCE_CONFIG
): number | null {
  if (!Number.isFinite(nowMs)) return null;
  const normalized = normalizeMaintenanceConfig(config);
  if (!normalized.maintenance_enabled || normalized.maintenance_mode !== 'scheduled') {
    return null;
  }
  const startMs = Date.parse(normalized.maintenance_start_at);
  const endMs = Date.parse(normalized.maintenance_end_at);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }
  if (nowMs < startMs) {
    return Math.max(0, startMs - nowMs);
  }
  if (nowMs < endMs) {
    return Math.max(0, endMs - nowMs);
  }
  return null;
}

export function formatVietnamIsoDateTime(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.floor(ms) : Date.now();
  const vnDate = new Date(safeMs + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = vnDate.getUTCFullYear();
  const m = pad(vnDate.getUTCMonth() + 1);
  const d = pad(vnDate.getUTCDate());
  const hh = pad(vnDate.getUTCHours());
  const mm = pad(vnDate.getUTCMinutes());
  const ss = pad(vnDate.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
}
