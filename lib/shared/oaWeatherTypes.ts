export const OA_WEATHER_SYSTEM_ADMIN_EMAIL = 'tamiweather.by.tamiinc@gmail.com';
export const OA_WEATHER_DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

export type OaApiCategory = 'weather' | 'news' | 'currency' | 'business' | 'custom';
export type OaHttpMethod = 'GET' | 'POST';
export type OaScheduleMode = 'daily' | 'weekly' | 'interval' | 'once' | 'date';
export type OaDeliveryStatus = 'pending' | 'processing' | 'sent' | 'partial' | 'failed' | 'skipped';
export type OaActionKind = 'url' | 'internal';

export interface OaRichCardField {
  label: string;
  value: string;
  emoji?: string;
}

export interface OaRichCardAction {
  id: string;
  label: string;
  kind: OaActionKind;
  target: string;
  style?: 'primary' | 'secondary';
}

export interface OaRichCard {
  id: string;
  oaId: string;
  oaName: string;
  oaAvatarUrl?: string;
  category?: OaApiCategory;
  coverUrl?: string;
  title: string;
  body: string;
  emoji?: string;
  accentColor?: string;
  fields: OaRichCardField[];
  actions: OaRichCardAction[];
  sourceLabel?: string;
  sentAtIso: string;
  sentAtLabel: string;
  campaignId?: string;
  scheduleId?: string;
  templateId?: string;
}

export interface OaAccount {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: OaApiCategory;
  avatarUrl?: string;
  coverUrl?: string;
  accentColor: string;
  ownerUid: string;
  ownerEmail?: string;
  adminUids: string[];
  status: 'active' | 'paused';
  subscriberCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OaApiJsonMap {
  location?: string;
  temperature?: string;
  condition?: string;
  rainChance?: string;
  humidity?: string;
  windSpeed?: string;
  forecast?: string;
  summary?: string;
  headline?: string;
  value?: string;
}

export interface OaApiConnectionView {
  id: string;
  oaId: string;
  name: string;
  category: OaApiCategory;
  endpoint: string;
  method: OaHttpMethod;
  headers: Record<string, string>;
  bodyTemplate?: string;
  apiKeyPlacement: 'header' | 'query' | 'bearer';
  apiKeyParamName: string;
  hasApiKey: boolean;
  apiKeyMask?: string;
  jsonMap: OaApiJsonMap;
  isDefaultWeather?: boolean;
  status: 'active' | 'error' | 'paused';
  lastTestedAtMs?: number;
  lastTestOk?: boolean;
  lastTestMessage?: string;
  lastSampleData?: Record<string, string>;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OaTemplate {
  id: string;
  oaId: string;
  name: string;
  category: OaApiCategory;
  coverUrl: string;
  title: string;
  body: string;
  emoji: string;
  accentColor: string;
  sourceLabel: string;
  fields: OaRichCardField[];
  actions: OaRichCardAction[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OaSchedule {
  id: string;
  oaId: string;
  name: string;
  apiId: string;
  templateId: string;
  mode: OaScheduleMode;
  timeOfDay: string; // HH:mm in UTC+7
  specificDate?: string; // YYYY-MM-DD
  daysOfWeek: number[]; // 0=Sun .. 6=Sat
  intervalMinutes?: number;
  timezone: string;
  enabled: boolean;
  lastRunAtMs?: number;
  lastWindowKey?: string;
  nextRunLabel?: string;
  lastStatus?: OaDeliveryStatus;
  lastError?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OaCampaign {
  id: string;
  oaId: string;
  name: string;
  apiId: string;
  templateId: string;
  scheduleId?: string;
  audience: 'all_opted_in';
  status: 'draft' | 'queued' | 'sending' | 'completed' | 'failed';
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  openCount: number;
  clickCount: number;
  lastSentAtMs?: number;
  lastError?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OaDeliveryLog {
  id: string;
  oaId: string;
  oaName: string;
  campaignId?: string;
  scheduleId?: string;
  templateId?: string;
  title: string;
  status: OaDeliveryStatus;
  totalRecipients: number;
  successCount: number;
  failedCount: number;
  skippedCount: number;
  openCount: number;
  clickCount: number;
  retries: number;
  isTest?: boolean;
  errorMessage?: string;
  sourceLabel?: string;
  sentAtMs: number;
  sentAtLabel: string;
}

export interface OaAuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  isSystemAdmin: boolean;
  oaId?: string;
  action: string;
  summary: string;
  createdAtMs: number;
}

export interface OaSystemSettings {
  timezone: string;
  batchSize: number;
  rateLimitPerMinute: number;
  maxRetries: number;
  schedulerEnabled: boolean;
  requireUserConsent: boolean;
  defaultLocationName: string;
  defaultLatitude: number;
  defaultLongitude: number;
  updatedAtMs: number;
}

export interface OaUserLocation {
  latitude: number;
  longitude: number;
  locationName: string;
  region?: string;
  source: 'gps' | 'manual' | 'ip' | 'auto';
  updatedAtMs: number;
}

export interface OaUserNotificationConsent {
  enabled: boolean;
  categories: Record<OaApiCategory, boolean>;
  mutedOaIds: string[];
  location?: OaUserLocation;
  updatedAtMs: number;
}

export interface OaAnalyticsSeriesPoint {
  dateKey: string;
  label: string;
  sent: number;
  failed: number;
  opens: number;
  clicks: number;
}

export interface OaStatsSummary {
  totalSent: number;
  totalSuccess: number;
  totalFailed: number;
  totalRecipients: number;
  totalOpens: number;
  totalClicks: number;
  openRate: number;
  clickRate: number;
  dailySeries: OaAnalyticsSeriesPoint[];
}

export interface OaWeatherBootstrap {
  role: 'system_admin' | 'oa_owner' | 'viewer';
  isSystemAdmin: boolean;
  canUseExclusiveWeather: boolean;
  isVerifiedBusiness: boolean;
  userEmail?: string;
  userUid: string;
  oaAccounts: OaAccount[];
  selectedOaId: string;
  apis: OaApiConnectionView[];
  templates: OaTemplate[];
  schedules: OaSchedule[];
  campaigns: OaCampaign[];
  logs: OaDeliveryLog[];
  stats: OaStatsSummary;
  settings: OaSystemSettings;
  auditLogs: OaAuditLog[];
  eligibleRecipientCount: number;
  locatedRecipientCount: number;
  userConsent: OaUserNotificationConsent;
  storageMode: 'firestore' | 'local_preview';
  cronConfigured: boolean;
  serverTimeLabel: string;
}

export const DEFAULT_OA_USER_CONSENT: OaUserNotificationConsent = {
  enabled: true,
  categories: {
    weather: true,
    news: true,
    currency: true,
    business: true,
    custom: true,
  },
  mutedOaIds: [],
  updatedAtMs: 0,
};

export const DEFAULT_OA_SYSTEM_SETTINGS: OaSystemSettings = {
  timezone: OA_WEATHER_DEFAULT_TIMEZONE,
  batchSize: 50,
  rateLimitPerMinute: 240,
  maxRetries: 3,
  schedulerEnabled: true,
  requireUserConsent: true,
  defaultLocationName: 'TP. Hồ Chí Minh',
  defaultLatitude: 10.8231,
  defaultLongitude: 106.6297,
  updatedAtMs: 0,
};

export function createDefaultMorningTemplate(oaId: string): Omit<OaTemplate, 'id' | 'createdAtMs' | 'updatedAtMs'> {
  return {
    oaId,
    name: 'Bản tin thời tiết buổi sáng',
    category: 'weather',
    coverUrl: '',
    title: 'BẢN TIN THỜI TIẾT HÔM NAY',
    body: 'Chào buổi sáng!\nDưới đây là thông tin thời tiết hôm nay tại khu vực {{location}}.\nChúc bạn một ngày tốt lành!',
    emoji: '☀️',
    accentColor: '#2563EB',
    sourceLabel: 'Nguồn: Open-Meteo',
    fields: [
      { label: 'Nhiệt độ', value: '{{temperature}}', emoji: '🌡️' },
      { label: 'Tình trạng', value: '{{condition}}', emoji: '🌤️' },
      { label: 'Khả năng mưa', value: '{{rainChance}}', emoji: '🌧️' },
      { label: 'Độ ẩm', value: '{{humidity}}', emoji: '💧' },
      { label: 'Tốc độ gió', value: '{{windSpeed}}', emoji: '💨' },
      { label: 'Dự báo trong ngày', value: '{{forecast}}', emoji: '📅' },
    ],
    actions: [
      {
        id: 'act_open_app',
        label: 'Xem trên Tami Chat',
        kind: 'internal',
        target: '#/oa-weather',
        style: 'primary',
      },
      {
        id: 'act_open_source',
        label: 'Nguồn dự báo',
        kind: 'url',
        target: 'https://open-meteo.com/',
        style: 'secondary',
      },
    ],
  };
}

export function createDefaultBusinessOaTemplate(
  oaId: string,
  oaName = 'Doanh nghiệp OA'
): Omit<OaTemplate, 'id' | 'createdAtMs' | 'updatedAtMs'> {
  return {
    oaId,
    name: `Bản tin thông báo · ${oaName}`,
    category: 'business',
    coverUrl: '',
    title: `THÔNG BÁO TỪ ${oaName.toUpperCase()}`,
    body: 'Xin chào!\nĐây là bản tin cập nhật tự động từ tài khoản OA của doanh nghiệp.\nNhấn nút bên dưới để xem chi tiết.',
    emoji: '📢',
    accentColor: '#2563EB',
    sourceLabel: `Nguồn: ${oaName}`,
    fields: [
      { label: 'Tiêu đề', value: '{{headline}}', emoji: '📌' },
      { label: 'Tóm tắt', value: '{{summary}}', emoji: '📝' },
      { label: 'Giá trị nổi bật', value: '{{value}}', emoji: '💡' },
      { label: 'Cập nhật lúc', value: '{{updatedAt}}', emoji: '🕒' },
    ],
    actions: [
      {
        id: 'act_open_chat',
        label: 'Mở trên Tami Chat',
        kind: 'internal',
        target: '#/chat',
        style: 'primary',
      },
    ],
  };
}

export function sanitizeOaActionUrl(kind: OaActionKind, rawTarget: string): string | null {
  const target = String(rawTarget || '').trim();
  if (!target) return null;
  if (kind === 'internal') {
    if (target.startsWith('#/')) return target;
    if (target.startsWith('/')) return `#${target}`;
    if (/^[a-z0-9-]+$/i.test(target)) return `#/${target}`;
    return null;
  }
  try {
    const parsed = new URL(target);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeAccentColor(raw?: string, fallback = '#2563EB'): string {
  const value = String(raw || '').trim();
  const withHash = value.startsWith('#') ? value : `#${value}`;
  if (/^#[0-9a-f]{6}$/i.test(withHash)) return withHash.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeOaAvatarUrl(raw?: string): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) {
    // Cap base64 image data URLs (~450KB chars) to keep Firestore documents fast and safe
    if (value.length > 450_000) return null;
    return value;
  }
  return sanitizeOaActionUrl('url', value);
}

export function sanitizeOaCoverUrl(raw?: string): string | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) {
    // Cap cover data URLs (~600KB chars) so Firestore documents stay fast and well under 1MB
    if (value.length > 600_000) return null;
    return value;
  }
  return sanitizeOaActionUrl('url', value);
}

export const VIETNAM_WEATHER_REGIONS: Array<{ name: string; latitude: number; longitude: number }> = [
  { name: 'TP. Hồ Chí Minh', latitude: 10.8231, longitude: 106.6297 },
  { name: 'Hà Nội', latitude: 21.0285, longitude: 105.8542 },
  { name: 'Đà Nẵng', latitude: 16.0544, longitude: 108.2022 },
  { name: 'Cần Thơ', latitude: 10.0452, longitude: 105.7469 },
  { name: 'Hải Phòng', latitude: 20.8449, longitude: 106.6881 },
  { name: 'Huế', latitude: 16.4637, longitude: 107.5909 },
  { name: 'Nha Trang', latitude: 12.2388, longitude: 109.1967 },
  { name: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583 },
  { name: 'Vũng Tàu', latitude: 10.346, longitude: 107.0843 },
  { name: 'Buôn Ma Thuột', latitude: 12.6667, longitude: 108.05 },
  { name: 'Vinh', latitude: 18.6796, longitude: 105.6813 },
  { name: 'Quy Nhơn', latitude: 13.783, longitude: 109.2197 },
  { name: 'Phan Thiết', latitude: 10.9289, longitude: 108.1021 },
  { name: 'Hạ Long', latitude: 20.9599, longitude: 107.0425 },
  { name: 'Biên Hòa', latitude: 10.946, longitude: 106.823 },
  { name: 'Thủ Dầu Một', latitude: 10.9805, longitude: 106.6519 },
  { name: 'Long Xuyên', latitude: 10.3864, longitude: 105.4352 },
  { name: 'Cà Mau', latitude: 9.1768, longitude: 105.1524 },
];

export function extractJsonPathValue(input: unknown, pathExpr?: string): string {
  if (!pathExpr || !pathExpr.trim()) return '';
  const clean = pathExpr.trim().replace(/^\$\.?/, '');
  const parts = clean.split('.').filter(Boolean);
  let cur: any = input;
  for (const part of parts) {
    if (cur === null || cur === undefined) return '';
    const arrMatch = /^([a-zA-Z0-9_-]+)\[(\d+)\]$/.exec(part);
    if (arrMatch) {
      cur = cur[arrMatch[1]];
      if (Array.isArray(cur)) {
        cur = cur[Number(arrMatch[2])];
      } else {
        return '';
      }
      continue;
    }
    if (/^\d+$/.test(part) && Array.isArray(cur)) {
      cur = cur[Number(part)];
      continue;
    }
    if (typeof cur === 'object' && part in cur) {
      cur = cur[part];
    } else {
      return '';
    }
  }
  if (cur === null || cur === undefined) return '';
  if (typeof cur === 'string' || typeof cur === 'number' || typeof cur === 'boolean') {
    return String(cur);
  }
  try {
    return JSON.stringify(cur).slice(0, 200);
  } catch {
    return '';
  }
}

export function renderTemplateString(template: string, variables: Record<string, string>): string {
  return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(variables, key)) {
      return variables[key];
    }
    return '';
  });
}

export function formatVietnamDateTime(ms: number, timezone = OA_WEATHER_DEFAULT_TIMEZONE): {
  dateKey: string;
  hhmm: string;
  dayOfWeek: number;
  label: string;
} {
  const date = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const dayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  const minute = map.minute || '00';
  const dateKey = `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`;
  const label = `${hour}:${minute} · ${map.day || '01'}/${map.month || '01'}/${map.year || '2026'}`;
  return {
    dateKey,
    hhmm: `${hour}:${minute}`,
    dayOfWeek: dayMap[map.weekday || 'Sun'] ?? 0,
    label,
  };
}

export function wmoWeatherCodeToVietnamese(code: number): string {
  const table: Record<number, string> = {
    0: 'Trời quang đãng',
    1: 'Ít mây, nắng nhẹ',
    2: 'Mây rải rác',
    3: 'Nhiều mây',
    45: 'Sương mù',
    48: 'Sương mù dày',
    51: 'Mưa phùn nhẹ',
    53: 'Mưa phùn vừa',
    55: 'Mưa phùn dày',
    61: 'Mưa nhẹ',
    63: 'Mưa vừa',
    65: 'Mưa to',
    71: 'Tuyết nhẹ',
    80: 'Mưa rào nhẹ',
    81: 'Mưa rào vừa',
    82: 'Mưa rào lớn',
    95: 'Có dông',
    96: 'Dông kèm mưa đá nhẹ',
    99: 'Dông kèm mưa đá mạnh',
  };
  return table[code] || 'Thời tiết biến đổi';
}
