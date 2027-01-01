import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_OA_SYSTEM_SETTINGS,
  DEFAULT_OA_USER_CONSENT,
  OA_WEATHER_DEFAULT_TIMEZONE,
  OA_WEATHER_SYSTEM_ADMIN_EMAIL,
  createDefaultBusinessOaTemplate,
  createDefaultMorningTemplate,
  extractJsonPathValue,
  formatVietnamDateTime,
  renderTemplateString,
  sanitizeAccentColor,
  sanitizeOaActionUrl,
  sanitizeOaAvatarUrl,
  sanitizeOaCoverUrl,
  wmoWeatherCodeToVietnamese,
  type OaAccount,
  type OaAnalyticsSeriesPoint,
  type OaApiCategory,
  type OaApiConnectionView,
  type OaApiJsonMap,
  type OaAuditLog,
  type OaCampaign,
  type OaDeliveryLog,
  type OaDeliveryStatus,
  type OaHttpMethod,
  type OaRichCard,
  type OaRichCardAction,
  type OaRichCardField,
  type OaSchedule,
  type OaScheduleMode,
  type OaStatsSummary,
  type OaSystemSettings,
  type OaTemplate,
  type OaUserLocation,
  type OaUserNotificationConsent,
} from '../shared/oaWeatherTypes.js';
import {
  createJsonResponse,
  extractBearerToken,
  firestoreGetDoc,
  firestoreRunQuery,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  getRequestHeader,
  safeParseJsonObject,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseServer.js';

interface OaApiSecretRecord {
  apiId: string;
  oaId: string;
  encryptedApiKey?: string;
  encryptedHeaders?: string;
  apiKeyMask?: string;
  updatedAtMs: number;
}

interface OaQueueJob {
  id: string;
  oaId: string;
  oaName: string;
  campaignId?: string;
  scheduleId?: string;
  templateId?: string;
  apiId?: string;
  windowKey: string;
  recipientUid: string;
  card: OaRichCard;
  status: 'pending' | 'processing' | 'sent' | 'failed';
  attempts: number;
  maxRetries: number;
  nextAttemptAtMs: number;
  lastError?: string;
  isTest?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

interface OaEventRecord {
  id: string; // dedup key: uid:messageId:type:actionId
  oaId: string;
  campaignId?: string;
  scheduleId?: string;
  logId?: string;
  messageId: string;
  userId: string;
  type: 'open' | 'click';
  actionId?: string;
  createdAtMs: number;
}

interface OaStoreState {
  version: number;
  oaAccounts: OaAccount[];
  apis: Array<Omit<OaApiConnectionView, 'hasApiKey' | 'apiKeyMask'>>;
  secrets: Record<string, OaApiSecretRecord>;
  templates: OaTemplate[];
  schedules: OaSchedule[];
  campaigns: OaCampaign[];
  queue: OaQueueJob[];
  logs: OaDeliveryLog[];
  events: Record<string, OaEventRecord>;
  auditLogs: OaAuditLog[];
  settings: OaSystemSettings;
  userConsents: Record<string, OaUserNotificationConsent>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'oa_weather_store.json');
const DEFAULT_OA_ID = 'tami_weather_official';
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

let memoryStore: OaStoreState | null = null;
let schedulerRunning = false;

function getEncryptionKey(): Buffer {
  const raw =
    process.env.OA_WEATHER_ENCRYPTION_KEY?.trim() ||
    process.env.AI_SECRETS_ENCRYPTION_KEY?.trim() ||
    process.env.VERIFICATION_SIGNING_SECRET?.trim() ||
    '';
  if (raw) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSecret(encoded?: string): string {
  if (!encoded || !encoded.startsWith('v1:')) return '';
  try {
    const [, ivB64, tagB64, dataB64] = encoded.split(':');
    if (!ivB64 || !tagB64 || !dataB64) return '';
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function maskApiKey(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

function createInitialSeedStore(): OaStoreState {
  const now = Date.now();
  const defaultOa: OaAccount = {
    id: DEFAULT_OA_ID,
    name: 'Tami OA Weather',
    slug: 'tami-oa-weather',
    description: 'Kênh bản tin thời tiết tự động chính thức của Tami Chat (múi giờ Việt Nam UTC+7).',
    category: 'weather',
    accentColor: '#2563EB',
    ownerUid: 'system:tami_weather',
    ownerEmail: OA_WEATHER_SYSTEM_ADMIN_EMAIL,
    adminUids: [],
    status: 'active',
    subscriberCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };

  const defaultApiId = 'api_open_meteo_default';
  const defaultApi = {
    id: defaultApiId,
    oaId: DEFAULT_OA_ID,
    name: 'Open-Meteo TP.HCM (Mặc định)',
    category: 'weather' as OaApiCategory,
    endpoint:
      'https://api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FHo_Chi_Minh&forecast_days=1',
    method: 'GET' as OaHttpMethod,
    headers: {},
    bodyTemplate: '',
    apiKeyPlacement: 'header' as const,
    apiKeyParamName: 'x-api-key',
    jsonMap: {
      temperature: 'current.temperature_2m',
      humidity: 'current.relative_humidity_2m',
      windSpeed: 'current.wind_speed_10m',
      condition: 'current.weather_code',
      rainChance: 'daily.precipitation_probability_max[0]',
    },
    isDefaultWeather: true,
    status: 'active' as const,
    createdAtMs: now,
    updatedAtMs: now,
  };

  const tplId = 'tpl_morning_weather';
  const defaultTpl: OaTemplate = {
    id: tplId,
    ...createDefaultMorningTemplate(DEFAULT_OA_ID),
    createdAtMs: now,
    updatedAtMs: now,
  };

  const schedules: OaSchedule[] = [
    {
      id: 'sch_weather_0700',
      oaId: DEFAULT_OA_ID,
      name: 'Bản tin buổi sáng 07:00',
      apiId: defaultApiId,
      templateId: tplId,
      mode: 'daily',
      timeOfDay: '07:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timezone: OA_WEATHER_DEFAULT_TIMEZONE,
      enabled: true,
      nextRunLabel: '07:00 hằng ngày (UTC+7)',
      createdAtMs: now,
      updatedAtMs: now,
    },
    {
      id: 'sch_weather_1200',
      oaId: DEFAULT_OA_ID,
      name: 'Bản tin buổi trưa 12:00',
      apiId: defaultApiId,
      templateId: tplId,
      mode: 'daily',
      timeOfDay: '12:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timezone: OA_WEATHER_DEFAULT_TIMEZONE,
      enabled: false,
      nextRunLabel: '12:00 hằng ngày (UTC+7)',
      createdAtMs: now,
      updatedAtMs: now,
    },
    {
      id: 'sch_weather_1800',
      oaId: DEFAULT_OA_ID,
      name: 'Bản tin buổi tối 18:00',
      apiId: defaultApiId,
      templateId: tplId,
      mode: 'daily',
      timeOfDay: '18:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timezone: OA_WEATHER_DEFAULT_TIMEZONE,
      enabled: false,
      nextRunLabel: '18:00 hằng ngày (UTC+7)',
      createdAtMs: now,
      updatedAtMs: now,
    },
  ];

  return {
    version: 1,
    oaAccounts: [defaultOa],
    apis: [defaultApi],
    secrets: {},
    templates: [defaultTpl],
    schedules,
    campaigns: [],
    queue: [],
    logs: [],
    events: {},
    auditLogs: [
      {
        id: `audit_${now}`,
        actorUid: 'system',
        actorEmail: OA_WEATHER_SYSTEM_ADMIN_EMAIL,
        isSystemAdmin: true,
        oaId: DEFAULT_OA_ID,
        action: 'SYSTEM_INIT',
        summary: 'Khởi tạo Tami OA Weather với kết nối Open-Meteo mặc định và mẫu bản tin buổi sáng.',
        createdAtMs: now,
      },
    ],
    settings: { ...DEFAULT_OA_SYSTEM_SETTINGS, updatedAtMs: now },
    userConsents: {},
  };
}

function loadStore(): OaStoreState {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<OaStoreState>;
      if (parsed && Array.isArray(parsed.oaAccounts) && parsed.oaAccounts.length > 0) {
        memoryStore = {
          version: 1,
          oaAccounts: parsed.oaAccounts,
          apis: Array.isArray(parsed.apis) ? parsed.apis : [],
          secrets: parsed.secrets && typeof parsed.secrets === 'object' ? parsed.secrets : {},
          templates: Array.isArray(parsed.templates) ? parsed.templates : [],
          schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
          campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
          queue: Array.isArray(parsed.queue) ? parsed.queue : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          events: parsed.events && typeof parsed.events === 'object' ? parsed.events : {},
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          settings: {
            ...DEFAULT_OA_SYSTEM_SETTINGS,
            ...(parsed.settings || {}),
          },
          userConsents:
            parsed.userConsents && typeof parsed.userConsents === 'object'
              ? parsed.userConsents
              : {},
        };
        return memoryStore;
      }
    }
  } catch (err) {
    console.warn('[OA Weather] Could not read local store, initializing seed:', err);
  }
  memoryStore = createInitialSeedStore();
  persistStore(memoryStore);
  return memoryStore;
}

function persistStore(state: OaStoreState): void {
  memoryStore = state;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.warn('[OA Weather] Local persistence write skipped (read-only fs?):', (err as Error)?.message);
  }
}

async function syncStoreToFirestoreOptional(state: OaStoreState): Promise<boolean> {
  const token = await getOptionalServiceAccountToken().catch(() => null);
  if (!token) return false;
  try {
    await firestoreSetDoc(
      'oa_weather_system/config',
      { ...state.settings, updatedAtMs: Date.now() },
      token
    );
    return true;
  } catch {
    return false;
  }
}

async function syncOaToFirestoreOptional(oa: OaAccount): Promise<void> {
  const token = await getOptionalServiceAccountToken().catch(() => null);
  if (!token) return;
  await firestoreSetDoc(`oa_weather_accounts/${encodeURIComponent(oa.id)}`, oa as any, token).catch(
    (err) => console.warn('[OA Weather] Failed to sync OA account to Firestore:', (err as Error)?.message)
  );
}

async function syncTemplateToFirestoreOptional(tpl: OaTemplate): Promise<void> {
  const token = await getOptionalServiceAccountToken().catch(() => null);
  if (!token) return;
  await firestoreSetDoc(`oa_weather_templates/${encodeURIComponent(tpl.id)}`, tpl as any, token).catch(
    (err) => console.warn('[OA Weather] Failed to sync template to Firestore:', (err as Error)?.message)
  );
}

async function hydrateOasAndTemplatesFromFirestoreOptional(state: OaStoreState): Promise<void> {
  const token = await getOptionalServiceAccountToken().catch(() => null);
  if (!token) return;
  try {
    const [remoteOas, remoteTpls] = await Promise.all([
      firestoreRunQuery({ from: [{ collectionId: 'oa_weather_accounts' }], limit: 100 }, token).catch(() => []),
      firestoreRunQuery({ from: [{ collectionId: 'oa_weather_templates' }], limit: 200 }, token).catch(() => []),
    ]);
    for (const doc of remoteOas) {
      const r = doc.data as Partial<OaAccount>;
      if (!r?.id || !r?.name) continue;
      const idx = state.oaAccounts.findIndex((o) => o.id === r.id);
      if (idx === -1) {
        state.oaAccounts.push(r as OaAccount);
      } else if (Number(r.updatedAtMs || 0) >= Number(state.oaAccounts[idx].updatedAtMs || 0)) {
        state.oaAccounts[idx] = { ...state.oaAccounts[idx], ...r } as OaAccount;
      }
    }
    for (const doc of remoteTpls) {
      const t = doc.data as Partial<OaTemplate>;
      if (!t?.id || !t?.oaId) continue;
      const idx = state.templates.findIndex((x) => x.id === t.id);
      if (idx === -1) {
        state.templates.push(t as OaTemplate);
      } else if (Number(t.updatedAtMs || 0) >= Number(state.templates[idx].updatedAtMs || 0)) {
        state.templates[idx] = { ...state.templates[idx], ...t } as OaTemplate;
      }
    }
  } catch {
    // Non-fatal; keep local store
  }
}

function isSystemAdminUser(user: VerifiedFirebaseUser): boolean {
  if (!user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === OA_WEATHER_SYSTEM_ADMIN_EMAIL.toLowerCase();
}

function canManageOa(user: VerifiedFirebaseUser, oa: OaAccount): boolean {
  if (isSystemAdminUser(user)) return true;
  if (oa.ownerUid && oa.ownerUid === user.uid) return true;
  if (Array.isArray(oa.adminUids) && oa.adminUids.includes(user.uid)) return true;
  return false;
}

function sanitizeId(raw: unknown, prefix: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return clean || `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function appendAudit(
  state: OaStoreState,
  user: { uid: string; email?: string; isSystemAdmin: boolean },
  action: string,
  summary: string,
  oaId?: string
) {
  state.auditLogs.unshift({
    id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    actorUid: user.uid,
    actorEmail: user.email,
    isSystemAdmin: user.isSystemAdmin,
    oaId,
    action,
    summary: summary.slice(0, 400),
    createdAtMs: Date.now(),
  });
  if (state.auditLogs.length > 300) {
    state.auditLogs = state.auditLogs.slice(0, 300);
  }
}

function validateExternalEndpointUrl(rawUrl: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 1000) {
    throw new Error('INVALID_ENDPOINT_URL');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('UNSUPPORTED_PROTOCOL');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('BLOCKED_PRIVATE_HOST');
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      throw new Error('BLOCKED_PRIVATE_IP');
    }
  }
  return parsed;
}

function sanitizeHeadersMap(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const forbidden = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const cleanKey = String(k || '').trim().slice(0, 80);
    if (!cleanKey || forbidden.has(cleanKey.toLowerCase())) continue;
    if (!/^[a-zA-Z0-9-]+$/.test(cleanKey)) continue;
    out[cleanKey] = String(v ?? '').trim().slice(0, 400);
  }
  return out;
}

function toApiView(
  api: OaStoreState['apis'][number],
  secrets: Record<string, OaApiSecretRecord>
): OaApiConnectionView {
  const sec = secrets[api.id];
  return {
    ...api,
    hasApiKey: Boolean(sec?.encryptedApiKey),
    apiKeyMask: sec?.apiKeyMask || undefined,
  };
}

function extractNormalizedVariables(
  rawJson: any,
  category: OaApiCategory,
  jsonMap: OaApiJsonMap,
  settings: OaSystemSettings
): Record<string, string> {
  const nowLabel = formatVietnamDateTime(Date.now(), settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE).label;
  const vars: Record<string, string> = {
    location: extractJsonPathValue(rawJson, jsonMap.location) || settings.defaultLocationName || 'Việt Nam',
    updatedAt: nowLabel,
  };

  if (category === 'weather' && rawJson?.current) {
    const temp = rawJson.current.temperature_2m;
    const hum = rawJson.current.relative_humidity_2m;
    const wind = rawJson.current.wind_speed_10m;
    const wmo = Number(rawJson.current.weather_code);
    const rainProb = Array.isArray(rawJson.daily?.precipitation_probability_max)
      ? rawJson.daily.precipitation_probability_max[0]
      : rawJson.current.precipitation_probability;
    const tMax = Array.isArray(rawJson.daily?.temperature_2m_max)
      ? rawJson.daily.temperature_2m_max[0]
      : undefined;
    const tMin = Array.isArray(rawJson.daily?.temperature_2m_min)
      ? rawJson.daily.temperature_2m_min[0]
      : undefined;

    vars.temperature = temp !== undefined ? `${Math.round(Number(temp))}°C` : 'Chưa rõ';
    vars.humidity = hum !== undefined ? `${Math.round(Number(hum))}%` : 'Chưa rõ';
    vars.windSpeed = wind !== undefined ? `${Number(wind).toFixed(1)} km/h` : 'Chưa rõ';
    vars.condition = Number.isFinite(wmo) ? wmoWeatherCodeToVietnamese(wmo) : 'Chưa rõ';
    vars.rainChance = rainProb !== undefined ? `${Math.round(Number(rainProb))}%` : 'Chưa rõ';
    vars.forecast =
      tMin !== undefined && tMax !== undefined
        ? `${Math.round(Number(tMin))}°C – ${Math.round(Number(tMax))}°C · ${vars.condition}`
        : vars.condition;
    return vars;
  }

  for (const [fieldKey, expr] of Object.entries(jsonMap || {})) {
    if (!expr) continue;
    const val = extractJsonPathValue(rawJson, expr);
    if (val) {
      if (fieldKey === 'condition' && /^\d+$/.test(val)) {
        vars[fieldKey] = wmoWeatherCodeToVietnamese(Number(val));
      } else {
        vars[fieldKey] = val;
      }
    }
  }

  if (!vars.temperature) vars.temperature = extractJsonPathValue(rawJson, 'main.temp') || '';
  if (!vars.humidity) vars.humidity = extractJsonPathValue(rawJson, 'main.humidity') || '';
  if (!vars.windSpeed) vars.windSpeed = extractJsonPathValue(rawJson, 'wind.speed') || '';
  if (!vars.summary) vars.summary = extractJsonPathValue(rawJson, 'summary') || extractJsonPathValue(rawJson, 'description') || '';
  if (!vars.headline) vars.headline = extractJsonPathValue(rawJson, 'title') || extractJsonPathValue(rawJson, 'articles[0].title') || '';
  if (!vars.value) vars.value = extractJsonPathValue(rawJson, 'value') || extractJsonPathValue(rawJson, 'rates.VND') || '';

  return vars;
}

function sanitizeUserLocationInput(raw: any): OaUserLocation | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const lat = Number(raw.latitude);
  const lon = Number(raw.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return undefined;
  const locationName = String(raw.locationName || '').trim().slice(0, 120);
  const region = raw.region ? String(raw.region).trim().slice(0, 80) : undefined;
  const source: 'gps' | 'manual' = raw.source === 'gps' ? 'gps' : 'manual';
  return {
    latitude: Number(lat.toFixed(5)),
    longitude: Number(lon.toFixed(5)),
    locationName: locationName || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    region,
    source,
    updatedAtMs: Number(raw.updatedAtMs) || Date.now(),
  };
}

async function reverseGeocodeLocationName(lat: number, lon: number): Promise<string> {
  const fallback = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4_500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lon))}&accept-language=vi&zoom=12`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TamiChat-OA-Weather/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) return fallback;
    const data: any = await res.json();
    const addr = data?.address || {};
    const primary =
      addr.city_district ||
      addr.district ||
      addr.suburb ||
      addr.town ||
      addr.city ||
      addr.county ||
      addr.state;
    const secondary = addr.city || addr.state || addr.province;
    if (primary && secondary && primary !== secondary) {
      return `${primary}, ${secondary}`.slice(0, 100);
    }
    if (primary) return String(primary).slice(0, 100);
    if (data?.name) return String(data.name).slice(0, 100);
    return fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function loadConsentFromFirestoreOptional(
  uid: string,
  token: string | null
): Promise<OaUserNotificationConsent | null> {
  if (!token || !uid) return null;
  const snap = await firestoreGetDoc(
    `users/${encodeURIComponent(uid)}/private_settings/oa_notifications`,
    token
  ).catch(() => null);
  if (!snap?.exists || !snap.data) return null;
  const location = sanitizeUserLocationInput(snap.data.location);
  return {
    enabled: snap.data.enabled !== false,
    categories: {
      ...DEFAULT_OA_USER_CONSENT.categories,
      ...(snap.data.categories || {}),
    },
    mutedOaIds: Array.isArray(snap.data.mutedOaIds) ? snap.data.mutedOaIds : [],
    ...(location ? { location } : {}),
    updatedAtMs: Number(snap.data.updatedAtMs || 0),
  };
}

async function saveConsentToFirestoreOptional(
  uid: string,
  consent: OaUserNotificationConsent,
  token: string | null
): Promise<void> {
  if (!token || !uid) return;
  await firestoreSetDoc(
    `users/${encodeURIComponent(uid)}/private_settings/oa_notifications`,
    {
      enabled: consent.enabled,
      categories: consent.categories,
      mutedOaIds: consent.mutedOaIds,
      ...(consent.location ? { location: consent.location } : {}),
      updatedAtMs: consent.updatedAtMs,
    },
    token
  ).catch((err) => {
    console.warn('[OA Weather] Failed to save user OA consent/location:', (err as Error)?.message);
  });
}

async function fetchExternalApiData(
  state: OaStoreState,
  apiId: string,
  locationOverride?: OaUserLocation
): Promise<{
  ok: boolean;
  variables: Record<string, string>;
  rawSnippet: string;
  sourceName: string;
  error?: string;
}> {
  const api = state.apis.find((a) => a.id === apiId);
  if (!api) {
    return {
      ok: false,
      variables: {},
      rawSnippet: '',
      sourceName: 'API',
      error: 'Không tìm thấy cấu hình API.',
    };
  }

  let effectiveEndpoint = api.endpoint;
  if (locationOverride && api.category === 'weather') {
    effectiveEndpoint = effectiveEndpoint
      .replace(/\{\{\s*latitude\s*\}\}/gi, encodeURIComponent(String(locationOverride.latitude)))
      .replace(/\{\{\s*longitude\s*\}\}/gi, encodeURIComponent(String(locationOverride.longitude)));
  }

  let parsedUrl: URL;
  try {
    parsedUrl = validateExternalEndpointUrl(effectiveEndpoint);
  } catch (err: any) {
    return {
      ok: false,
      variables: {},
      rawSnippet: '',
      sourceName: api.name,
      error: `URL API không hợp lệ hoặc bị chặn bảo mật (${err?.message || 'INVALID_URL'}).`,
    };
  }

  const isOpenMeteo = parsedUrl.hostname.toLowerCase().endsWith('open-meteo.com');
  if (locationOverride && api.category === 'weather') {
    if (isOpenMeteo || parsedUrl.searchParams.has('latitude') || parsedUrl.searchParams.has('longitude')) {
      parsedUrl.searchParams.set('latitude', String(locationOverride.latitude));
      parsedUrl.searchParams.set('longitude', String(locationOverride.longitude));
    }
    if (isOpenMeteo && !parsedUrl.searchParams.has('current')) {
      parsedUrl.searchParams.set(
        'current',
        'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m'
      );
    }
    if (isOpenMeteo && !parsedUrl.searchParams.has('daily')) {
      parsedUrl.searchParams.set(
        'daily',
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
      );
    }
    if (isOpenMeteo && !parsedUrl.searchParams.has('timezone')) {
      parsedUrl.searchParams.set('timezone', state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE);
    }
  }

  const secret = state.secrets[api.id];
  const plainApiKey = decryptSecret(secret?.encryptedApiKey);
  const plainExtraHeadersRaw = decryptSecret(secret?.encryptedHeaders);
  let extraHeaders: Record<string, string> = {};
  if (plainExtraHeadersRaw) {
    try {
      extraHeaders = sanitizeHeadersMap(JSON.parse(plainExtraHeadersRaw));
    } catch {
      extraHeaders = {};
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...sanitizeHeadersMap(api.headers),
    ...extraHeaders,
  };

  if (plainApiKey) {
    // Open-Meteo commercial API expects ?apikey=... query parameter
    if (isOpenMeteo && (api.apiKeyPlacement === 'query' || api.apiKeyParamName === 'x-api-key')) {
      parsedUrl.searchParams.set(
        api.apiKeyParamName && api.apiKeyParamName !== 'x-api-key' ? api.apiKeyParamName : 'apikey',
        plainApiKey
      );
    } else if (api.apiKeyPlacement === 'query') {
      parsedUrl.searchParams.set(api.apiKeyParamName || 'apikey', plainApiKey);
    } else if (api.apiKeyPlacement === 'bearer') {
      headers.Authorization = `Bearer ${plainApiKey}`;
    } else {
      headers[api.apiKeyParamName || 'x-api-key'] = plainApiKey;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(parsedUrl.toString(), {
      method: api.method === 'POST' ? 'POST' : 'GET',
      headers,
      body:
        api.method === 'POST' && api.bodyTemplate
          ? api.bodyTemplate
          : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        variables: {},
        rawSnippet: text.slice(0, 300),
        sourceName: api.name,
        error: `API trả lỗi HTTP ${res.status}`,
      };
    }
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return {
        ok: false,
        variables: {},
        rawSnippet: text.slice(0, 300),
        sourceName: api.name,
        error: 'Phản hồi không phải định dạng JSON hợp lệ.',
      };
    }
    const variables = extractNormalizedVariables(json, api.category, api.jsonMap || {}, state.settings);
    if (locationOverride?.locationName) {
      variables.location = locationOverride.locationName;
    }
    return {
      ok: true,
      variables,
      rawSnippet: JSON.stringify(json, null, 2).slice(0, 1200),
      sourceName: api.name,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      variables: {},
      rawSnippet: '',
      sourceName: api.name,
      error: isAbort ? 'Quá thời gian chờ API (10 giây).' : `Lỗi kết nối API: ${err?.message || 'Unknown'}`,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildRichCardFromTemplate(params: {
  oa: OaAccount;
  template: OaTemplate;
  variables: Record<string, string>;
  timezone: string;
  campaignId?: string;
  scheduleId?: string;
}): OaRichCard {
  const { oa, template, variables, timezone, campaignId, scheduleId } = params;
  const now = Date.now();
  const formatted = formatVietnamDateTime(now, timezone);

  const fields: OaRichCardField[] = (template.fields || [])
    .map((f) => ({
      label: renderTemplateString(f.label, variables).trim().slice(0, 80),
      value: renderTemplateString(f.value, variables).trim().slice(0, 180) || '—',
      emoji: f.emoji ? String(f.emoji).slice(0, 8) : undefined,
    }))
    .filter((f) => f.label.length > 0);

  const actions: OaRichCardAction[] = (template.actions || [])
    .map((a, idx) => {
      const target = sanitizeOaActionUrl(a.kind, renderTemplateString(a.target, variables));
      if (!target) return null;
      return {
        id: a.id || `act_${idx}`,
        label: renderTemplateString(a.label, variables).trim().slice(0, 60) || 'Xem chi tiết',
        kind: a.kind,
        target,
        style: a.style === 'secondary' ? 'secondary' : 'primary',
      } as OaRichCardAction;
    })
    .filter(Boolean) as OaRichCardAction[];

  const coverUrl = sanitizeOaCoverUrl(template.coverUrl || oa.coverUrl || '') || undefined;

  return {
    id: `card_${now}_${crypto.randomBytes(4).toString('hex')}`,
    oaId: oa.id,
    oaName: oa.name,
    oaAvatarUrl: oa.avatarUrl || undefined,
    category: template.category,
    coverUrl,
    title: renderTemplateString(template.title, variables).trim().slice(0, 140) || oa.name,
    body: renderTemplateString(template.body, variables).trim().slice(0, 1200),
    emoji: template.emoji ? String(template.emoji).slice(0, 8) : undefined,
    accentColor: sanitizeAccentColor(template.accentColor, oa.accentColor),
    fields,
    actions,
    sourceLabel:
      renderTemplateString(template.sourceLabel || '', variables).trim().slice(0, 120) ||
      `Nguồn: ${oa.name}`,
    sentAtIso: new Date(now).toISOString(),
    sentAtLabel: formatted.label,
    campaignId,
    scheduleId,
    templateId: template.id,
  };
}

function getScheduleNextLabel(schedule: OaSchedule): string {
  const tz = schedule.timezone || OA_WEATHER_DEFAULT_TIMEZONE;
  if (!schedule.enabled) return 'Đang tạm dừng';
  if (schedule.mode === 'daily') return `${schedule.timeOfDay} hằng ngày (${tz === 'Asia/Ho_Chi_Minh' ? 'UTC+7' : tz})`;
  if (schedule.mode === 'weekly') {
    const names = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const days = (schedule.daysOfWeek || []).map((d) => names[d] || '').filter(Boolean).join(', ');
    return `${schedule.timeOfDay} · ${days || 'Chưa chọn thứ'}`;
  }
  if (schedule.mode === 'interval') {
    return `Mỗi ${Math.max(15, Number(schedule.intervalMinutes || 60))} phút`;
  }
  if (schedule.mode === 'date' && schedule.specificDate) {
    return `${schedule.timeOfDay} · ${schedule.specificDate}`;
  }
  return `${schedule.timeOfDay} · Chạy một lần`;
}

interface ResolvedOaRecipient {
  uid: string;
  location?: OaUserLocation;
}

async function resolveEligibleRecipients(
  state: OaStoreState,
  oa: OaAccount,
  fallbackToken?: string | null
): Promise<ResolvedOaRecipient[]> {
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  const queryToken = serviceToken || fallbackToken || null;
  const candidates = new Set<string>();

  if (serviceToken) {
    try {
      const users = await firestoreRunQuery(
        {
          from: [{ collectionId: 'users' }],
          limit: 1000,
        },
        serviceToken
      );
      for (const u of users) {
        if (u.data?.account_status && u.data.account_status !== 'active') continue;
        candidates.add(u.id);
      }
    } catch (err) {
      console.warn('[OA Weather] Failed to query users collection:', (err as Error)?.message);
    }
  }

  // Also index active accounts from public_profiles (works even without service account key!)
  if (queryToken) {
    try {
      const profiles = await firestoreRunQuery(
        {
          from: [{ collectionId: 'public_profiles' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'account_status' },
              op: 'EQUAL',
              value: { stringValue: 'active' },
            },
          },
          limit: 1000,
        },
        queryToken
      );
      for (const p of profiles) {
        if (p.id && p.id !== 'system') candidates.add(p.id);
      }
    } catch (err) {
      // Fallback: try unfiltered query in case older docs omit account_status
      try {
        const profiles = await firestoreRunQuery(
          {
            from: [{ collectionId: 'public_profiles' }],
            limit: 1000,
          },
          queryToken
        );
        for (const p of profiles) {
          if (p.data?.account_status && p.data.account_status !== 'active') continue;
          if (p.id && p.id !== 'system') candidates.add(p.id);
        }
      } catch (innerErr) {
        console.warn('[OA Weather] Failed to query public_profiles:', (innerErr as Error)?.message);
      }
    }
  }

  for (const uid of Object.keys(state.userConsents)) {
    if (uid && uid !== 'system') candidates.add(uid);
  }

  const eligible: ResolvedOaRecipient[] = [];
  for (const uid of candidates) {
    let consent = state.userConsents[uid];
    if (serviceToken) {
      const remote = await loadConsentFromFirestoreOptional(uid, serviceToken);
      if (remote && (!consent || remote.updatedAtMs >= consent.updatedAtMs)) {
        consent = remote;
        state.userConsents[uid] = remote;
      }
    }
    const effective = consent || DEFAULT_OA_USER_CONSENT;
    // Respect ONLY explicit opt-out (enabled === false, category disabled, or OA muted)
    if (consent && effective.enabled === false) continue;
    if (consent && effective.categories && effective.categories[oa.category] === false) continue;
    if (Array.isArray(effective.mutedOaIds) && effective.mutedOaIds.includes(oa.id)) continue;
    eligible.push({
      uid,
      location: effective.location,
    });
  }

  return eligible;
}

function readHeaderValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === lower) {
      return (Array.isArray(v) ? v[0] : v || '').trim();
    }
  }
  return '';
}

function isPrivateIpAddress(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

async function detectLocationFromRequest(
  headers: Record<string, string | string[] | undefined>,
  fallback: { name: string; lat: number; lon: number }
): Promise<OaUserLocation> {
  const now = Date.now();

  // 1. Check Vercel / Cloudflare / reverse-proxy geo headers (instant, accurate, zero external call)
  const headerLat = Number(
    readHeaderValue(headers, 'x-vercel-ip-latitude') ||
      readHeaderValue(headers, 'cf-iplatitude')
  );
  const headerLon = Number(
    readHeaderValue(headers, 'x-vercel-ip-longitude') ||
      readHeaderValue(headers, 'cf-iplongitude')
  );
  const rawCity =
    readHeaderValue(headers, 'x-vercel-ip-city') ||
    readHeaderValue(headers, 'cf-ipcity');
  const headerCity = rawCity ? decodeURIComponent(rawCity).trim() : '';

  if (
    Number.isFinite(headerLat) &&
    Number.isFinite(headerLon) &&
    headerLat >= -90 &&
    headerLat <= 90 &&
    headerLon >= -180 &&
    headerLon <= 180 &&
    (headerLat !== 0 || headerLon !== 0)
  ) {
    return {
      latitude: Number(headerLat.toFixed(5)),
      longitude: Number(headerLon.toFixed(5)),
      locationName: headerCity || (await reverseGeocodeLocationName(headerLat, headerLon)),
      source: 'ip',
      updatedAtMs: now,
    };
  }

  // 2. Fallback: public IP lookup via GeoJS (free, no API key)
  const fwd = readHeaderValue(headers, 'x-forwarded-for');
  const clientIp = (fwd.split(',')[0] || readHeaderValue(headers, 'x-real-ip') || '').trim();
  if (clientIp && !isPrivateIpAddress(clientIp)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(clientIp)}.json`, {
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      if (res.ok) {
        const data: any = await res.json();
        const lat = Number(data?.latitude);
        const lon = Number(data?.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
          const cityName = [data?.city, data?.region].filter(Boolean).join(', ').trim();
          return {
            latitude: Number(lat.toFixed(5)),
            longitude: Number(lon.toFixed(5)),
            locationName: cityName || (await reverseGeocodeLocationName(lat, lon)),
            source: 'ip',
            updatedAtMs: now,
          };
        }
      }
    } catch {
      // Non-fatal fallback to default Vietnam location
    }
  }

  // 3. Final graceful fallback to configured default location
  return {
    latitude: Number(fallback.lat.toFixed(5)),
    longitude: Number(fallback.lon.toFixed(5)),
    locationName: fallback.name || 'TP. Hồ Chí Minh',
    source: 'auto',
    updatedAtMs: now,
  };
}

async function deliverCardToUserChat(params: {
  oa: OaAccount;
  recipientUid: string;
  card: OaRichCard;
  authToken?: string | null;
}): Promise<{ ok: boolean; error?: string; conversationId?: string; messageId?: string }> {
  const { oa, recipientUid, card } = params;
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  const token = serviceToken || params.authToken || null;
  if (!token) {
    return {
      ok: false,
      error: 'Chưa có khóa xác thực máy chủ để gửi tin nhắn vào Firestore.',
    };
  }

  const convId = `oa_${oa.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_${recipientUid}`;
  const oaActorId = `oa_${oa.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const previewText = `${card.emoji ? `${card.emoji} ` : ''}${card.title}`;

  try {
    const existingConv = await firestoreGetDoc(`conversations/${convId}`, token).catch(() => null);
    const prevUnread = Number(existingConv?.data?.unreadCounts?.[recipientUid] || 0);
    const prevUpdatedAtMs = Number(existingConv?.data?.updatedAtMs || 0);
    const nowMs = Math.max(Date.now(), prevUpdatedAtMs + 10);
    const msgId = `oamsg_${nowMs}_${crypto.randomBytes(3).toString('hex')}`;

    const participantDetails = {
      ...(existingConv?.data?.participantDetails || {}),
      [oaActorId]: {
        uid: oaActorId,
        name: oa.name,
        username: oa.slug,
        avatarUrl: oa.avatarUrl || '',
        roleLabel: 'Tài khoản OA',
      },
      [recipientUid]: existingConv?.data?.participantDetails?.[recipientUid] || {
        uid: recipientUid,
        name: 'Người dùng Tami',
        username: recipientUid.slice(0, 8),
        roleLabel: 'Thành viên',
      },
    };

    const messagePayload: Record<string, any> = {
      id: msgId,
      senderId: oaActorId,
      senderName: oa.name,
      senderAvatar: oa.avatarUrl || '',
      content: `${card.title}\n${card.body}`.slice(0, 1800),
      createdAt: card.sentAtLabel,
      createdAtMs: nowMs,
      status: 'sent',
      deliveredTo: [recipientUid],
      readBy: [],
      isDisappearing: false,
      expiresAtMs: null,
      richCard: { ...card, id: msgId },
    };

    await firestoreSetDoc(
      `conversations/${convId}`,
      {
        participantIds: [recipientUid, oaActorId],
        participantDetails,
        participantName: oa.name,
        participantUsername: oa.slug,
        participantAvatar: oa.avatarUrl || '',
        participantRole: 'Tài khoản OA',
        isGroup: false,
        isOfficialAccount: true,
        oaId: oa.id,
        oaCategory: oa.category,
        oaLastSentAtMs: nowMs,
        lastMessage: previewText.slice(0, 160),
        lastMessageAt: card.sentAtLabel,
        updatedAtMs: nowMs,
        unreadCounts: {
          ...(existingConv?.data?.unreadCounts || {}),
          [recipientUid]: prevUnread + 1,
        },
        messages: [...(Array.isArray(existingConv?.data?.messages) ? existingConv!.data!.messages.slice(-29) : []), messagePayload],
      },
      token
    );

    await firestoreSetDoc(
      `conversations/${convId}/messages/${msgId}`,
      messagePayload,
      token
    );

    return { ok: true, conversationId: convId, messageId: msgId };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'FIRESTORE_DELIVERY_FAILED',
    };
  }
}

async function processQueueJobs(
  state: OaStoreState,
  callerToken?: string | null
): Promise<{ processed: number; sent: number; failed: number }> {
  const now = Date.now();
  const batchLimit = Math.max(1, Math.min(200, Number(state.settings.batchSize || 50)));
  const dueJobs = state.queue
    .filter((j) => (j.status === 'pending' || j.status === 'failed') && j.attempts < j.maxRetries && j.nextAttemptAtMs <= now)
    .slice(0, batchLimit);

  let processed = 0;
  let sent = 0;
  let failed = 0;

  for (const job of dueJobs) {
    processed++;
    job.status = 'processing';
    job.attempts += 1;
    job.updatedAtMs = Date.now();

    const oa = state.oaAccounts.find((o) => o.id === job.oaId);
    if (!oa || oa.status !== 'active') {
      job.status = 'failed';
      job.lastError = 'Tài khoản OA không hoạt động.';
      failed++;
      continue;
    }

    const res = await deliverCardToUserChat({
      oa,
      recipientUid: job.recipientUid,
      card: job.card,
      authToken: callerToken || null,
    });

    const log = state.logs.find(
      (l) =>
        (job.campaignId && l.campaignId === job.campaignId) ||
        (job.scheduleId && l.scheduleId === job.scheduleId && l.sentAtMs >= job.createdAtMs - 60_000)
    );

    if (res.ok) {
      job.status = 'sent';
      job.lastError = undefined;
      sent++;
      if (log) {
        log.successCount += 1;
      }
      if (job.campaignId) {
        const camp = state.campaigns.find((c) => c.id === job.campaignId);
        if (camp) camp.sentCount += 1;
      }
    } else {
      job.status = 'failed';
      job.lastError = res.error;
      const backoffMs = Math.min(15 * 60_000, 30_000 * Math.pow(2, job.attempts - 1));
      job.nextAttemptAtMs = Date.now() + backoffMs;
      failed++;
      if (job.attempts >= job.maxRetries) {
        if (log) log.failedCount += 1;
        if (job.campaignId) {
          const camp = state.campaigns.find((c) => c.id === job.campaignId);
          if (camp) camp.failedCount += 1;
        }
      }
    }
    job.updatedAtMs = Date.now();
  }

  // Reconcile campaign & log statuses
  for (const log of state.logs) {
    if (log.status === 'pending' || log.status === 'processing') {
      const done = log.successCount + log.failedCount + log.skippedCount;
      if (log.totalRecipients === 0) {
        log.status = 'skipped';
      } else if (done >= log.totalRecipients) {
        log.status =
          log.failedCount === 0
            ? 'sent'
            : log.successCount > 0
              ? 'partial'
              : 'failed';
      }
    }
  }
  for (const camp of state.campaigns) {
    if (camp.status === 'queued' || camp.status === 'sending') {
      const done = camp.sentCount + camp.failedCount;
      if (camp.totalRecipients === 0 || done >= camp.totalRecipients) {
        camp.status = camp.failedCount > 0 && camp.sentCount === 0 ? 'failed' : 'completed';
      }
    }
  }

  // Keep queue trimmed to recent jobs
  if (state.queue.length > 500) {
    state.queue = state.queue.slice(-500);
  }

  persistStore(state);
  return { processed, sent, failed };
}

async function enqueueDispatch(params: {
  state: OaStoreState;
  oa: OaAccount;
  apiId: string;
  templateId: string;
  windowKey: string;
  campaignId?: string;
  scheduleId?: string;
  recipientOverrideUid?: string;
  isTest?: boolean;
  callerToken?: string | null;
}): Promise<{
  ok: boolean;
  log?: OaDeliveryLog;
  card?: OaRichCard;
  error?: string;
  queuedCount: number;
  skippedDuplicateCount: number;
  regionCount?: number;
}> {
  const { state, oa, apiId, templateId, windowKey, campaignId, scheduleId, recipientOverrideUid, isTest, callerToken } = params;
  const template = state.templates.find((t) => t.id === templateId && t.oaId === oa.id);
  if (!template) {
    return { ok: false, error: 'Không tìm thấy mẫu Rich Message.', queuedCount: 0, skippedDuplicateCount: 0 };
  }

  const api = state.apis.find((a) => a.id === apiId);
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);

  let recipients: ResolvedOaRecipient[];
  if (recipientOverrideUid) {
    let loc = state.userConsents[recipientOverrideUid]?.location;
    if (!loc && (serviceToken || callerToken)) {
      const remote = await loadConsentFromFirestoreOptional(recipientOverrideUid, serviceToken || callerToken || null);
      if (remote?.location) {
        loc = remote.location;
        state.userConsents[recipientOverrideUid] = remote;
      }
    }
    recipients = [{ uid: recipientOverrideUid, location: loc }];
  } else {
    recipients = await resolveEligibleRecipients(state, oa, callerToken);
  }

  const buildFallbackVariables = (errMsg?: string, locName?: string): Record<string, string> => ({
    location: locName || state.settings.defaultLocationName || 'TP. Hồ Chí Minh',
    temperature: 'Chưa có dữ liệu',
    condition: 'Tạm mất kết nối API',
    rainChance: '—',
    humidity: '—',
    windSpeed: '—',
    forecast: errMsg || 'Đang thử lại',
    updatedAt: formatVietnamDateTime(Date.now(), state.settings.timezone).label,
  });

  // Group recipients by rounded coordinate (~1km grid) when calling weather APIs
  const useRegionalWeather = Boolean(api && api.category === 'weather');
  const coordGroups = new Map<string, { sampleLocation?: OaUserLocation; recipients: ResolvedOaRecipient[] }>();

  for (const r of recipients) {
    const key =
      useRegionalWeather && r.location
        ? `${r.location.latitude.toFixed(2)},${r.location.longitude.toFixed(2)}`
        : 'default';
    const existing = coordGroups.get(key);
    if (existing) {
      existing.recipients.push(r);
    } else {
      coordGroups.set(key, {
        sampleLocation: useRegionalWeather ? r.location : undefined,
        recipients: [r],
      });
    }
  }

  if (coordGroups.size === 0) {
    coordGroups.set('default', { recipients: [] });
  }

  // Fetch default forecast once as baseline / fallback
  const defaultFetched = await fetchExternalApiData(state, apiId);
  const groupVariables = new Map<string, { ok: boolean; variables: Record<string, string>; error?: string }>();
  groupVariables.set('default', {
    ok: defaultFetched.ok,
    variables: defaultFetched.ok
      ? defaultFetched.variables
      : buildFallbackVariables(defaultFetched.error),
    error: defaultFetched.error,
  });

  // Fetch Open-Meteo per unique user region (bounded concurrency of 5)
  const regionEntries = Array.from(coordGroups.entries()).filter(([k, g]) => k !== 'default' && g.sampleLocation);
  for (let i = 0; i < regionEntries.length; i += 5) {
    const chunk = regionEntries.slice(i, i + 5);
    await Promise.all(
      chunk.map(async ([key, grp]) => {
        const fetched = await fetchExternalApiData(state, apiId, grp.sampleLocation);
        if (fetched.ok) {
          groupVariables.set(key, { ok: true, variables: fetched.variables });
        } else {
          // Graceful fallback to default weather with the user's location name preserved
          groupVariables.set(key, {
            ok: defaultFetched.ok,
            variables: defaultFetched.ok
              ? { ...defaultFetched.variables, location: grp.sampleLocation?.locationName || defaultFetched.variables.location }
              : buildFallbackVariables(fetched.error, grp.sampleLocation?.locationName),
            error: fetched.error,
          });
        }
      })
    );
  }

  const anyRegionOk = Array.from(groupVariables.values()).some((v) => v.ok);
  const primaryVariables = groupVariables.get(regionEntries[0]?.[0] || 'default')?.variables || buildFallbackVariables(defaultFetched.error);
  const previewCard = buildRichCardFromTemplate({
    oa,
    template,
    variables: primaryVariables,
    timezone: state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE,
    campaignId,
    scheduleId,
  });

  if (!anyRegionOk && !isTest) {
    const failedLog: OaDeliveryLog = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      oaId: oa.id,
      oaName: oa.name,
      campaignId,
      scheduleId,
      templateId,
      title: previewCard.title,
      status: 'failed',
      totalRecipients: 0,
      successCount: 0,
      failedCount: 1,
      skippedCount: 0,
      openCount: 0,
      clickCount: 0,
      retries: 0,
      errorMessage: defaultFetched.error || 'Lỗi lấy dữ liệu API',
      sourceLabel: previewCard.sourceLabel,
      sentAtMs: Date.now(),
      sentAtLabel: previewCard.sentAtLabel,
    };
    state.logs.unshift(failedLog);
    persistStore(state);
    return { ok: false, log: failedLog, error: defaultFetched.error, queuedCount: 0, skippedDuplicateCount: 0, regionCount: 0 };
  }

  let queuedCount = 0;
  let skippedDuplicateCount = 0;
  const now = Date.now();
  const timezone = state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE;
  let firstCard: OaRichCard = previewCard;

  for (const r of recipients) {
    const dedupId = `${scheduleId || campaignId || 'manual'}:${windowKey}:${r.uid}`;
    const exists = state.queue.some((j) => j.id === dedupId);
    if (exists && !isTest) {
      skippedDuplicateCount++;
      continue;
    }

    const groupKey =
      useRegionalWeather && r.location
        ? `${r.location.latitude.toFixed(2)},${r.location.longitude.toFixed(2)}`
        : 'default';
    const grp = groupVariables.get(groupKey) || groupVariables.get('default')!;
    const userVariables = r.location?.locationName
      ? { ...grp.variables, location: r.location.locationName }
      : grp.variables;

    const userCard = buildRichCardFromTemplate({
      oa,
      template,
      variables: userVariables,
      timezone,
      campaignId,
      scheduleId,
    });
    if (queuedCount === 0) firstCard = userCard;

    const job: OaQueueJob = {
      id: isTest ? `${dedupId}:${now}` : dedupId,
      oaId: oa.id,
      oaName: oa.name,
      campaignId,
      scheduleId,
      templateId,
      apiId,
      windowKey,
      recipientUid: r.uid,
      card: userCard,
      status: 'pending',
      attempts: 0,
      maxRetries: Math.max(1, Math.min(5, state.settings.maxRetries || 3)),
      nextAttemptAtMs: now,
      isTest,
      createdAtMs: now,
      updatedAtMs: now,
    };
    state.queue.push(job);
    queuedCount++;
  }

  const regionCount = coordGroups.size;
  const sourceSuffix = useRegionalWeather && regionEntries.length > 0 ? ` · ${regionCount} vùng vị trí` : '';
  const log: OaDeliveryLog = {
    id: `log_${now}_${crypto.randomBytes(3).toString('hex')}`,
    oaId: oa.id,
    oaName: oa.name,
    campaignId,
    scheduleId,
    templateId,
    title: firstCard.title,
    status: queuedCount > 0 ? 'pending' : 'skipped',
    totalRecipients: queuedCount,
    successCount: 0,
    failedCount: 0,
    skippedCount: skippedDuplicateCount,
    openCount: 0,
    clickCount: 0,
    retries: 0,
    isTest: Boolean(isTest),
    errorMessage: anyRegionOk ? undefined : `API fallback: ${defaultFetched.error}`,
    sourceLabel: `${firstCard.sourceLabel || 'Open-Meteo'}${sourceSuffix}`,
    sentAtMs: now,
    sentAtLabel: firstCard.sentAtLabel,
  };
  state.logs.unshift(log);
  if (state.logs.length > 300) state.logs = state.logs.slice(0, 300);

  if (campaignId) {
    const camp = state.campaigns.find((c) => c.id === campaignId);
    if (camp) {
      camp.status = queuedCount > 0 ? 'queued' : 'completed';
      camp.totalRecipients = queuedCount;
      camp.lastSentAtMs = now;
      camp.updatedAtMs = now;
    }
  }

  persistStore(state);
  await processQueueJobs(state, callerToken);
  return { ok: true, log, card: firstCard, queuedCount, skippedDuplicateCount, regionCount };
}

export async function runOaWeatherSchedulerTick(
  source: 'server_interval' | 'cron_endpoint' = 'server_interval'
): Promise<{ ok: boolean; source: string; triggeredSchedules: number; queueResult: { processed: number; sent: number; failed: number } }> {
  if (schedulerRunning) {
    return {
      ok: true,
      source,
      triggeredSchedules: 0,
      queueResult: { processed: 0, sent: 0, failed: 0 },
    };
  }
  schedulerRunning = true;
  try {
    const state = loadStore();
    if (!state.settings.schedulerEnabled) {
      return {
        ok: true,
        source,
        triggeredSchedules: 0,
        queueResult: { processed: 0, sent: 0, failed: 0 },
      };
    }

    const now = Date.now();
    const tz = state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE;
    const local = formatVietnamDateTime(now, tz);
    let triggeredSchedules = 0;

    for (const sch of state.schedules) {
      if (!sch.enabled) continue;
      const oa = state.oaAccounts.find((o) => o.id === sch.oaId);
      if (!oa || oa.status !== 'active') continue;

      let shouldRun = false;
      let windowKey = '';

      if (sch.mode === 'daily') {
        windowKey = `${local.dateKey}_${sch.timeOfDay}`;
        shouldRun = local.hhmm === sch.timeOfDay && sch.lastWindowKey !== windowKey;
      } else if (sch.mode === 'weekly') {
        windowKey = `${local.dateKey}_${sch.timeOfDay}`;
        shouldRun =
          Array.isArray(sch.daysOfWeek) &&
          sch.daysOfWeek.includes(local.dayOfWeek) &&
          local.hhmm === sch.timeOfDay &&
          sch.lastWindowKey !== windowKey;
      } else if (sch.mode === 'date') {
        windowKey = `${sch.specificDate || ''}_${sch.timeOfDay}`;
        shouldRun =
          sch.specificDate === local.dateKey &&
          local.hhmm === sch.timeOfDay &&
          sch.lastWindowKey !== windowKey;
      } else if (sch.mode === 'once') {
        windowKey = `once_${local.dateKey}_${sch.timeOfDay}`;
        shouldRun = local.hhmm === sch.timeOfDay && !sch.lastRunAtMs;
      } else if (sch.mode === 'interval') {
        const intervalMs = Math.max(15, Number(sch.intervalMinutes || 60)) * 60_000;
        const bucket = Math.floor(now / intervalMs);
        windowKey = `interval_${bucket}`;
        shouldRun = (!sch.lastRunAtMs || now - sch.lastRunAtMs >= intervalMs) && sch.lastWindowKey !== windowKey;
      }

      if (!shouldRun) continue;

      sch.lastWindowKey = windowKey;
      sch.lastRunAtMs = now;
      sch.updatedAtMs = now;
      triggeredSchedules++;

      const dispatch = await enqueueDispatch({
        state,
        oa,
        apiId: sch.apiId,
        templateId: sch.templateId,
        windowKey,
        scheduleId: sch.id,
      });

      sch.lastStatus = dispatch.log?.status || (dispatch.ok ? 'sent' : 'failed');
      sch.lastError = dispatch.error;
      if (sch.mode === 'once' || sch.mode === 'date') {
        sch.enabled = false;
      }
      sch.nextRunLabel = getScheduleNextLabel(sch);
    }

    const queueResult = await processQueueJobs(state);
    persistStore(state);
    await syncStoreToFirestoreOptional(state);
    return { ok: true, source, triggeredSchedules, queueResult };
  } finally {
    schedulerRunning = false;
  }
}

function buildStatsSummary(logs: OaDeliveryLog[], timezone: string): OaStatsSummary {
  const totalSent = logs.reduce((s, l) => s + l.totalRecipients, 0);
  const totalSuccess = logs.reduce((s, l) => s + l.successCount, 0);
  const totalFailed = logs.reduce((s, l) => s + l.failedCount, 0);
  const totalOpens = logs.reduce((s, l) => s + l.openCount, 0);
  const totalClicks = logs.reduce((s, l) => s + l.clickCount, 0);

  const seriesMap = new Map<string, OaAnalyticsSeriesPoint>();
  const now = Date.now();
  for (let i = 6; i >= 0; i--) {
    const dt = formatVietnamDateTime(now - i * 86_400_000, timezone);
    const shortLabel = `${dt.dateKey.slice(8, 10)}/${dt.dateKey.slice(5, 7)}`;
    seriesMap.set(dt.dateKey, {
      dateKey: dt.dateKey,
      label: shortLabel,
      sent: 0,
      failed: 0,
      opens: 0,
      clicks: 0,
    });
  }

  for (const l of logs) {
    const dt = formatVietnamDateTime(l.sentAtMs, timezone);
    const point = seriesMap.get(dt.dateKey);
    if (point) {
      point.sent += l.successCount;
      point.failed += l.failedCount;
      point.opens += l.openCount;
      point.clicks += l.clickCount;
    }
  }

  return {
    totalSent,
    totalSuccess,
    totalFailed,
    totalRecipients: totalSent,
    totalOpens,
    totalClicks,
    openRate: totalSuccess > 0 ? Math.round((totalOpens / totalSuccess) * 100) : 0,
    clickRate: totalOpens > 0 ? Math.round((totalClicks / totalOpens) * 100) : 0,
    dailySeries: Array.from(seriesMap.values()),
  };
}

function verifyCronSecret(headers: Record<string, string | string[] | undefined>): boolean {
  const configured = (process.env.CRON_SECRET || process.env.CLEANUP_CRON_SECRET || '').trim();
  if (!configured) return false;
  const authHeader = getRequestHeader(headers, 'authorization').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function handleOaWeatherRequest(params: {
  httpMethod: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  actionHint?: string;
}) {
  const method = params.httpMethod.toUpperCase();
  if (method === 'OPTIONS') {
    return createJsonResponse(200, { ok: true });
  }

  const rawAction =
    params.actionHint ||
    (Array.isArray(params.query?.action) ? params.query?.action[0] : params.query?.action) ||
    'bootstrap';
  const action = String(rawAction || 'bootstrap').trim().toLowerCase();

  if (action === 'cron') {
    if (!verifyCronSecret(params.headers)) {
      return createJsonResponse(401, {
        ok: false,
        error: 'UNAUTHORIZED_CRON',
        message: 'Cron secret không hợp lệ.',
      });
    }
    const result = await runOaWeatherSchedulerTick('cron_endpoint');
    return createJsonResponse(200, result);
  }

  const idToken = extractBearerToken(params.headers);
  if (!idToken) {
    return createJsonResponse(401, {
      ok: false,
      error: 'MISSING_AUTH_TOKEN',
      message: 'Vui lòng đăng nhập để truy cập Tami OA Weather.',
    });
  }

  let user: VerifiedFirebaseUser;
  try {
    user = await verifyFirebaseIdToken(idToken);
  } catch {
    return createJsonResponse(401, {
      ok: false,
      error: 'INVALID_AUTH_TOKEN',
      message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
    });
  }

  let payload: Record<string, any> = {};
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    try {
      payload = safeParseJsonObject(params.body, params.body);
    } catch {
      return createJsonResponse(400, {
        ok: false,
        error: 'INVALID_JSON',
        message: 'Dữ liệu gửi lên không đúng định dạng JSON.',
      });
    }
  }

  const state = loadStore();
  const isSysAdmin = isSystemAdminUser(user);
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  const storageMode = serviceToken ? 'firestore' : 'local_preview';
  if (serviceToken) {
    await hydrateOasAndTemplatesFromFirestoreOptional(state);
  }

  // Public-to-authenticated user consent & exact location endpoints
  if (action === 'my_consent') {
    let consent = state.userConsents[user.uid];
    const remote = await loadConsentFromFirestoreOptional(user.uid, serviceToken || idToken);
    if (remote && (!consent || remote.updatedAtMs >= consent.updatedAtMs)) {
      consent = remote;
      state.userConsents[user.uid] = remote;
    }
    return createJsonResponse(200, { ok: true, consent: consent || DEFAULT_OA_USER_CONSENT });
  }

  if (action === 'my_consent_save') {
    const existing = state.userConsents[user.uid] || (await loadConsentFromFirestoreOptional(user.uid, serviceToken || idToken)) || DEFAULT_OA_USER_CONSENT;
    const incomingLocation = payload.location !== undefined ? sanitizeUserLocationInput(payload.location) : existing.location;
    const nextConsent: OaUserNotificationConsent = {
      enabled: payload.enabled !== false,
      categories: {
        weather: payload.categories?.weather !== false,
        news: payload.categories?.news !== false,
        currency: payload.categories?.currency !== false,
        business: payload.categories?.business !== false,
        custom: payload.categories?.custom !== false,
      },
      mutedOaIds: Array.isArray(payload.mutedOaIds)
        ? payload.mutedOaIds.map((v: unknown) => String(v || '').slice(0, 80)).filter(Boolean)
        : [],
      ...(incomingLocation ? { location: incomingLocation } : {}),
      updatedAtMs: Date.now(),
    };
    state.userConsents[user.uid] = nextConsent;
    persistStore(state);
    await saveConsentToFirestoreOptional(user.uid, nextConsent, serviceToken || idToken);
    return createJsonResponse(200, { ok: true, consent: nextConsent });
  }

  if (action === 'my_location_auto') {
    const existing =
      state.userConsents[user.uid] ||
      (await loadConsentFromFirestoreOptional(user.uid, serviceToken || idToken)) ||
      DEFAULT_OA_USER_CONSENT;

    const incomingLat = Number(payload.latitude);
    const incomingLon = Number(payload.longitude);
    const hasIncomingGps =
      Number.isFinite(incomingLat) &&
      Number.isFinite(incomingLon) &&
      incomingLat >= -90 &&
      incomingLat <= 90 &&
      incomingLon >= -180 &&
      incomingLon <= 180 &&
      (incomingLat !== 0 || incomingLon !== 0);

    // Keep fresher manual/GPS location if no new GPS coords are sent
    if (!hasIncomingGps && existing.location && (existing.location.source === 'manual' || existing.location.source === 'gps')) {
      return createJsonResponse(200, {
        ok: true,
        location: existing.location,
        consent: existing,
      });
    }

    let nextLocation: OaUserLocation;
    if (hasIncomingGps) {
      const resolvedName =
        String(payload.locationName || '').trim().slice(0, 120) ||
        (await reverseGeocodeLocationName(incomingLat, incomingLon));
      nextLocation = {
        latitude: Number(incomingLat.toFixed(5)),
        longitude: Number(incomingLon.toFixed(5)),
        locationName: resolvedName,
        source: 'gps',
        updatedAtMs: Date.now(),
      };
    } else {
      nextLocation = await detectLocationFromRequest(params.headers, {
        name: state.settings.defaultLocationName || 'TP. Hồ Chí Minh',
        lat: state.settings.defaultLatitude || 10.8231,
        lon: state.settings.defaultLongitude || 106.6297,
      });
    }

    const nextConsent: OaUserNotificationConsent = {
      ...existing,
      enabled: existing.enabled !== false,
      location: nextLocation,
      updatedAtMs: Date.now(),
    };
    state.userConsents[user.uid] = nextConsent;
    persistStore(state);
    await saveConsentToFirestoreOptional(user.uid, nextConsent, serviceToken || idToken);
    return createJsonResponse(200, {
      ok: true,
      location: nextLocation,
      consent: nextConsent,
    });
  }

  if (action === 'my_location_save') {
    const lat = Number(payload.latitude);
    const lon = Number(payload.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return createJsonResponse(400, {
        ok: false,
        error: 'INVALID_COORDINATES',
        message: 'Tọa độ vị trí không hợp lệ.',
      });
    }
    let locationName = String(payload.locationName || '').trim().slice(0, 120);
    if (!locationName) {
      locationName = await reverseGeocodeLocationName(lat, lon);
    }
    const existing =
      state.userConsents[user.uid] ||
      (await loadConsentFromFirestoreOptional(user.uid, serviceToken || idToken)) ||
      DEFAULT_OA_USER_CONSENT;
    const nextLocation: OaUserLocation = {
      latitude: Number(lat.toFixed(5)),
      longitude: Number(lon.toFixed(5)),
      locationName,
      source: payload.source === 'gps' ? 'gps' : 'manual',
      updatedAtMs: Date.now(),
    };
    const nextConsent: OaUserNotificationConsent = {
      ...existing,
      location: nextLocation,
      updatedAtMs: Date.now(),
    };
    state.userConsents[user.uid] = nextConsent;
    persistStore(state);
    await saveConsentToFirestoreOptional(user.uid, nextConsent, serviceToken || idToken);
    return createJsonResponse(200, {
      ok: true,
      location: nextLocation,
      consent: nextConsent,
      message: `Đã lưu vị trí thời tiết: ${nextLocation.locationName}`,
    });
  }

  // Tracking open/click events on OA Rich Messages
  if (action === 'track') {
    const eventType = payload.type === 'click' ? 'click' : 'open';
    const messageId = String(payload.messageId || '').trim().slice(0, 120);
    const oaId = String(payload.oaId || '').trim().slice(0, 80);
    const actionId = payload.actionId ? String(payload.actionId).slice(0, 80) : '';
    const campaignId = payload.campaignId ? String(payload.campaignId).slice(0, 80) : undefined;
    const scheduleId = payload.scheduleId ? String(payload.scheduleId).slice(0, 80) : undefined;
    if (!messageId || !oaId) {
      return createJsonResponse(400, { ok: false, error: 'MISSING_TRACK_FIELDS' });
    }
    const dedupKey = `${user.uid}:${messageId}:${eventType}:${actionId}`;
    if (!state.events[dedupKey]) {
      state.events[dedupKey] = {
        id: dedupKey,
        oaId,
        campaignId,
        scheduleId,
        messageId,
        userId: user.uid,
        type: eventType,
        actionId: actionId || undefined,
        createdAtMs: Date.now(),
      };
      const matchedLog = state.logs.find(
        (l) =>
          l.oaId === oaId &&
          ((campaignId && l.campaignId === campaignId) ||
            (scheduleId && l.scheduleId === scheduleId))
      );
      if (matchedLog) {
        if (eventType === 'open') matchedLog.openCount += 1;
        else matchedLog.clickCount += 1;
      } else if (state.logs.length > 0) {
        const latestOaLog = state.logs.find((l) => l.oaId === oaId);
        if (latestOaLog) {
          if (eventType === 'open') latestOaLog.openCount += 1;
          else latestOaLog.clickCount += 1;
        }
      }
      if (campaignId) {
        const camp = state.campaigns.find((c) => c.id === campaignId);
        if (camp) {
          if (eventType === 'open') camp.openCount += 1;
          else camp.clickCount += 1;
        }
      }
      persistStore(state);
    }
    return createJsonResponse(200, { ok: true });
  }

  // Verify authoritative Business OA status from Firestore for non-admin accounts
  let isVerifiedBusiness = false;
  if (!isSysAdmin) {
    const authTokenForLookup = serviceToken || idToken;
    const [userSnap, pubSnap] = await Promise.all([
      firestoreGetDoc(`users/${encodeURIComponent(user.uid)}`, authTokenForLookup).catch(() => null),
      firestoreGetDoc(`public_profiles/${encodeURIComponent(user.uid)}`, authTokenForLookup).catch(() => null),
    ]);
    const uData = userSnap?.exists && userSnap.data ? userSnap.data : {};
    const pData = pubSnap?.exists && pubSnap.data ? pubSnap.data : {};
    const vStatus = uData.verificationStatus || pData.verificationStatus;
    const vType = uData.verificationType || pData.verificationType;
    if (vStatus === 'verified' && vType === 'business') {
      isVerifiedBusiness = true;
      const existingOwned = state.oaAccounts.some((oa) => canManageOa(user, oa));
      if (!existingOwned) {
        const bizOaId = `oa_biz_${sanitizeId(user.uid, 'biz').slice(0, 40)}`;
        if (!state.oaAccounts.some((o) => o.id === bizOaId)) {
          const now = Date.now();
          const bizName = String(
            uData.businessLegalName ||
              pData.businessLegalName ||
              uData.name ||
              pData.name ||
              uData.displayName ||
              'Doanh nghiệp OA'
          )
            .trim()
            .slice(0, 80);
          const rawAvatar = uData.avatarUrl || uData.avatar || pData.avatarUrl || pData.avatar || '';
          const safeAvatar = sanitizeOaAvatarUrl(rawAvatar) || undefined;
          const bizSlug =
            bizName
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 48) || bizOaId;

          const newBizOa: OaAccount = {
            id: bizOaId,
            name: bizName,
            slug: bizSlug,
            description: 'Kênh thông báo OA chính thức dành cho doanh nghiệp đã xác minh trên Tami Chat.',
            category: 'business',
            avatarUrl: safeAvatar,
            accentColor: '#2563EB',
            ownerUid: user.uid,
            ownerEmail: user.email,
            adminUids: [],
            status: 'active',
            subscriberCount: 0,
            createdAtMs: now,
            updatedAtMs: now,
          };
          state.oaAccounts.push(newBizOa);
          state.templates.push({
            id: `tpl_${now}_${crypto.randomBytes(3).toString('hex')}`,
            ...createDefaultBusinessOaTemplate(newBizOa.id, newBizOa.name),
            createdAtMs: now,
            updatedAtMs: now,
          });
          appendAudit(
            state,
            { uid: user.uid, email: user.email, isSystemAdmin: false },
            'OA_AUTO_PROVISION',
            `Tự động cấp Công cụ OA cho doanh nghiệp xác minh: ${newBizOa.name}`,
            newBizOa.id
          );
          persistStore(state);
        }
      }
    }
  }

  // Filter visible OA accounts by role
  const accessibleOas = isSysAdmin
    ? state.oaAccounts
    : state.oaAccounts.filter((oa) => canManageOa(user, oa));

  const queryOaId = Array.isArray(params.query?.oaId) ? params.query?.oaId[0] : params.query?.oaId;
  const requestedOaId = String(payload.oaId || queryOaId || '').trim();
  const selectedOa =
    accessibleOas.find((oa) => oa.id === requestedOaId) ||
    accessibleOas[0] ||
    null;

  const role: 'system_admin' | 'oa_owner' | 'viewer' = isSysAdmin
    ? 'system_admin'
    : accessibleOas.length > 0
      ? 'oa_owner'
      : 'viewer';

  const requireOaAccess = (oaId: string): OaAccount | null => {
    const oa = state.oaAccounts.find((o) => o.id === oaId);
    if (!oa) return null;
    return canManageOa(user, oa) ? oa : null;
  };

  if (action === 'bootstrap' || action === 'overview') {
    const visibleOaIds = new Set(accessibleOas.map((o) => o.id));
    const scopedLogs = state.logs.filter((l) =>
      selectedOa ? l.oaId === selectedOa.id : visibleOaIds.has(l.oaId)
    );
    const eligibleRecipients = selectedOa
      ? await resolveEligibleRecipients(state, selectedOa, idToken)
      : [];
    const eligibleCount = selectedOa
      ? eligibleRecipients.length
      : Object.values(state.userConsents).filter((c) => c.enabled).length;
    const locatedCount = selectedOa
      ? eligibleRecipients.filter((r) => Boolean(r.location)).length
      : Object.values(state.userConsents).filter((c) => c.enabled && Boolean(c.location)).length;

    return createJsonResponse(200, {
      ok: true,
      role,
      isSystemAdmin: isSysAdmin,
      canUseExclusiveWeather: isSysAdmin,
      isVerifiedBusiness,
      userEmail: user.email,
      userUid: user.uid,
      oaAccounts: accessibleOas,
      selectedOaId: selectedOa?.id || '',
      apis: state.apis
        .filter((a) => (selectedOa ? a.oaId === selectedOa.id : visibleOaIds.has(a.oaId)))
        .map((a) => toApiView(a, state.secrets)),
      templates: state.templates.filter((t) =>
        selectedOa ? t.oaId === selectedOa.id : visibleOaIds.has(t.oaId)
      ),
      schedules: state.schedules.filter((s) =>
        selectedOa ? s.oaId === selectedOa.id : visibleOaIds.has(s.oaId)
      ),
      campaigns: state.campaigns.filter((c) =>
        selectedOa ? c.oaId === selectedOa.id : visibleOaIds.has(c.oaId)
      ),
      logs: scopedLogs.slice(0, 120),
      stats: buildStatsSummary(scopedLogs, state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE),
      settings: state.settings,
      auditLogs: isSysAdmin
        ? state.auditLogs.slice(0, 100)
        : state.auditLogs.filter((a) => a.oaId && visibleOaIds.has(a.oaId)).slice(0, 40),
      eligibleRecipientCount: eligibleCount,
      locatedRecipientCount: isSysAdmin ? locatedCount : 0,
      userConsent: state.userConsents[user.uid] || DEFAULT_OA_USER_CONSENT,
      storageMode,
      cronConfigured: Boolean((process.env.CRON_SECRET || process.env.CLEANUP_CRON_SECRET || '').trim()),
      serverTimeLabel: formatVietnamDateTime(Date.now(), state.settings.timezone || OA_WEATHER_DEFAULT_TIMEZONE).label,
    });
  }

  // Create/Register or update an OA Account
  if (action === 'oa_save') {
    const id = sanitizeId(payload.id, 'oa');
    const existing = state.oaAccounts.find((o) => o.id === id);
    if (existing && !canManageOa(user, existing)) {
      return createJsonResponse(403, { ok: false, error: 'FORBIDDEN_OA_ACCESS', message: 'Bạn không có quyền sửa OA này.' });
    }
    if (!existing && !isSysAdmin) {
      if (!isVerifiedBusiness) {
        return createJsonResponse(403, {
          ok: false,
          error: 'BUSINESS_VERIFICATION_REQUIRED',
          message: 'Công cụ OA chỉ dành cho tài khoản đã xác minh doanh nghiệp.',
        });
      }
      if (state.oaAccounts.some((o) => o.ownerUid === user.uid)) {
        return createJsonResponse(403, {
          ok: false,
          error: 'OA_LIMIT_REACHED',
          message: 'Mỗi doanh nghiệp đã xác minh được cấp 1 tài khoản Công cụ OA.',
        });
      }
    }
    const name = String(payload.name || '').trim().slice(0, 80);
    if (!name) {
      return createJsonResponse(400, { ok: false, error: 'NAME_REQUIRED', message: 'Vui lòng nhập tên tài khoản OA.' });
    }
    const now = Date.now();
    const requestedCat = String(payload.category || (isSysAdmin ? 'weather' : 'business'));
    if (!isSysAdmin && requestedCat === 'weather') {
      return createJsonResponse(403, {
        ok: false,
        error: 'WEATHER_EXCLUSIVE',
        message: 'Tính năng thời tiết chỉ dành riêng cho Tami OA Weather.',
      });
    }
    const category = (['weather', 'news', 'currency', 'business', 'custom'].includes(requestedCat)
      ? requestedCat
      : isSysAdmin
        ? 'weather'
        : 'business') as OaApiCategory;
    const slug =
      String(payload.slug || name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || id;

    const nextAvatar =
      payload.clearAvatar === true
        ? undefined
        : payload.avatarUrl !== undefined
          ? sanitizeOaAvatarUrl(payload.avatarUrl) || undefined
          : existing?.avatarUrl;
    if (payload.avatarUrl && !payload.clearAvatar && !nextAvatar) {
      return createJsonResponse(400, {
        ok: false,
        error: 'INVALID_AVATAR',
        message: 'Ảnh đại diện phải là link HTTPS hợp lệ hoặc ảnh PNG/JPG/WEBP nhỏ hơn 350KB.',
      });
    }

    const nextAccent = sanitizeAccentColor(
      payload.accentColor,
      existing?.accentColor || '#2563EB'
    );

    const nextCover =
      payload.clearCover === true
        ? undefined
        : payload.coverUrl !== undefined
          ? sanitizeOaCoverUrl(payload.coverUrl) || undefined
          : existing?.coverUrl;

    const oaRecord: OaAccount = existing
      ? {
          ...existing,
          name,
          slug,
          description: String(payload.description ?? existing.description).slice(0, 300),
          category,
          avatarUrl: nextAvatar,
          coverUrl: nextCover,
          accentColor: nextAccent,
          ownerUid: isSysAdmin && payload.ownerUid ? String(payload.ownerUid).trim() : existing.ownerUid,
          ownerEmail: isSysAdmin && payload.ownerEmail ? String(payload.ownerEmail).trim() : existing.ownerEmail,
          status: payload.status === 'paused' ? 'paused' : 'active',
          updatedAtMs: now,
        }
      : {
          id,
          name,
          slug,
          description: String(payload.description || '').slice(0, 300),
          category,
          avatarUrl: nextAvatar,
          coverUrl: nextCover,
          accentColor: nextAccent,
          ownerUid: isSysAdmin && payload.ownerUid ? String(payload.ownerUid).trim() : user.uid,
          ownerEmail: isSysAdmin && payload.ownerEmail ? String(payload.ownerEmail).trim() : user.email,
          adminUids: [],
          status: 'active',
          subscriberCount: 0,
          createdAtMs: now,
          updatedAtMs: now,
        };

    const updatedTemplates: OaTemplate[] = [];
    if (existing) {
      const idx = state.oaAccounts.findIndex((o) => o.id === id);
      state.oaAccounts[idx] = oaRecord;
      // Always propagate OA accent color change to all templates of that OA unless opted out
      const prevAccent = sanitizeAccentColor(existing.accentColor).toLowerCase();
      if (payload.syncTemplatesAccent !== false && prevAccent !== nextAccent.toLowerCase()) {
        for (const tpl of state.templates) {
          if (tpl.oaId !== oaRecord.id) continue;
          tpl.accentColor = nextAccent;
          tpl.updatedAtMs = now;
          updatedTemplates.push(tpl);
        }
      }
    } else {
      state.oaAccounts.push(oaRecord);
      // Seed a starter template matching role (non-weather for Business OA)
      const starter =
        oaRecord.category === 'weather' && isSysAdmin
          ? createDefaultMorningTemplate(oaRecord.id)
          : createDefaultBusinessOaTemplate(oaRecord.id, oaRecord.name);
      const newTpl: OaTemplate = {
        id: `tpl_${now}_${crypto.randomBytes(3).toString('hex')}`,
        ...starter,
        name: `Mẫu thông báo · ${oaRecord.name}`,
        category: oaRecord.category,
        accentColor: oaRecord.accentColor,
        createdAtMs: now,
        updatedAtMs: now,
      };
      state.templates.push(newTpl);
      updatedTemplates.push(newTpl);
    }

    appendAudit(
      state,
      { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin },
      existing ? 'OA_UPDATE' : 'OA_CREATE',
      `${existing ? 'Cập nhật' : 'Tạo mới'} tài khoản OA: ${oaRecord.name} (màu nhấn ${oaRecord.accentColor})`,
      oaRecord.id
    );
    persistStore(state);
    await syncOaToFirestoreOptional(oaRecord);
    for (const ut of updatedTemplates) {
      await syncTemplateToFirestoreOptional(ut);
    }
    return createJsonResponse(200, {
      ok: true,
      oa: oaRecord,
      syncedTemplatesCount: updatedTemplates.length,
    });
  }

  if (action === 'oa_delete') {
    if (!isSysAdmin) {
      return createJsonResponse(403, { ok: false, error: 'ADMIN_ONLY', message: 'Chỉ quản trị viên hệ thống mới được xóa OA.' });
    }
    const id = String(payload.id || '').trim();
    if (id === DEFAULT_OA_ID) {
      return createJsonResponse(400, { ok: false, error: 'CANNOT_DELETE_DEFAULT_OA', message: 'Không thể xóa OA mặc định của hệ thống.' });
    }
    state.oaAccounts = state.oaAccounts.filter((o) => o.id !== id);
    state.apis = state.apis.filter((a) => a.oaId !== id);
    state.templates = state.templates.filter((t) => t.oaId !== id);
    state.schedules = state.schedules.filter((s) => s.oaId !== id);
    state.campaigns = state.campaigns.filter((c) => c.oaId !== id);
    for (const [k, v] of Object.entries(state.secrets)) {
      if (v.oaId === id) delete state.secrets[k];
    }
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: true }, 'OA_DELETE', `Xóa tài khoản OA: ${id}`, id);
    persistStore(state);
    return createJsonResponse(200, { ok: true });
  }

  // API Connections CRUD + Live Test
  if (action === 'api_save') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) {
      return createJsonResponse(403, { ok: false, error: 'FORBIDDEN_OA', message: 'Bạn không có quyền quản lý API của OA này.' });
    }
    const endpoint = String(payload.endpoint || '').trim();
    let parsedApiUrl: URL;
    try {
      parsedApiUrl = validateExternalEndpointUrl(endpoint);
    } catch (err: any) {
      return createJsonResponse(400, {
        ok: false,
        error: 'INVALID_ENDPOINT_URL',
        message: `Địa chỉ API không hợp lệ hoặc bị chặn bảo mật (${err?.message || 'URL'}).`,
      });
    }

    if (!isSysAdmin && parsedApiUrl.hostname.toLowerCase().endsWith('open-meteo.com')) {
      return createJsonResponse(403, {
        ok: false,
        error: 'WEATHER_EXCLUSIVE',
        message: 'Kết nối Open-Meteo thời tiết chỉ dành riêng cho Tami OA Weather.',
      });
    }

    const id = payload.id ? sanitizeId(payload.id, 'api') : `api_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const existing = state.apis.find((a) => a.id === id);
    if (existing && existing.oaId !== oa.id && !isSysAdmin) {
      return createJsonResponse(403, { ok: false, error: 'TENANT_ISOLATION' });
    }
    const now = Date.now();
    const requestedApiCat = String(payload.category || oa.category || (isSysAdmin ? 'weather' : 'business'));
    if (!isSysAdmin && requestedApiCat === 'weather') {
      return createJsonResponse(403, {
        ok: false,
        error: 'WEATHER_EXCLUSIVE',
        message: 'Danh mục API thời tiết chỉ dành riêng cho Tami OA Weather.',
      });
    }
    const category = (['weather', 'news', 'currency', 'business', 'custom'].includes(requestedApiCat)
      ? requestedApiCat
      : isSysAdmin
        ? oa.category
        : 'business') as OaApiCategory;

    const record = {
      id,
      oaId: oa.id,
      name: String(payload.name || 'Kết nối API mới').trim().slice(0, 100),
      category,
      endpoint,
      method: (payload.method === 'POST' ? 'POST' : 'GET') as OaHttpMethod,
      headers: sanitizeHeadersMap(payload.headers),
      bodyTemplate: String(payload.bodyTemplate || '').slice(0, 2000),
      apiKeyPlacement: (['header', 'query', 'bearer'].includes(payload.apiKeyPlacement)
        ? payload.apiKeyPlacement
        : 'header') as 'header' | 'query' | 'bearer',
      apiKeyParamName: String(payload.apiKeyParamName || 'x-api-key').trim().slice(0, 60),
      jsonMap: (payload.jsonMap && typeof payload.jsonMap === 'object' ? payload.jsonMap : {}) as OaApiJsonMap,
      isDefaultWeather: existing?.isDefaultWeather,
      status: (payload.status === 'paused' ? 'paused' : 'active') as 'active' | 'error' | 'paused',
      lastTestedAtMs: existing?.lastTestedAtMs,
      lastTestOk: existing?.lastTestOk,
      lastTestMessage: existing?.lastTestMessage,
      lastSampleData: existing?.lastSampleData,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };

    if (existing) {
      const idx = state.apis.findIndex((a) => a.id === id);
      state.apis[idx] = record;
    } else {
      state.apis.push(record);
    }

    // Store encrypted API key only if a new value was provided; never return plaintext
    const newApiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
    if (newApiKey) {
      state.secrets[id] = {
        apiId: id,
        oaId: oa.id,
        encryptedApiKey: encryptSecret(newApiKey),
        encryptedHeaders: state.secrets[id]?.encryptedHeaders,
        apiKeyMask: maskApiKey(newApiKey),
        updatedAtMs: now,
      };
    } else if (payload.clearApiKey === true && state.secrets[id]) {
      delete state.secrets[id];
    }

    appendAudit(
      state,
      { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin },
      existing ? 'API_UPDATE' : 'API_CREATE',
      `${existing ? 'Cập nhật' : 'Thêm'} kết nối API: ${record.name}`,
      oa.id
    );
    persistStore(state);
    return createJsonResponse(200, { ok: true, api: toApiView(record, state.secrets) });
  }

  if (action === 'api_delete') {
    const id = String(payload.id || '').trim();
    const existing = state.apis.find((a) => a.id === id);
    if (!existing) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    if (!requireOaAccess(existing.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    state.apis = state.apis.filter((a) => a.id !== id);
    delete state.secrets[id];
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'API_DELETE', `Xóa kết nối API: ${existing.name}`, existing.oaId);
    persistStore(state);
    return createJsonResponse(200, { ok: true });
  }

  if (action === 'api_test') {
    const id = String(payload.id || '').trim();
    const existing = state.apis.find((a) => a.id === id);
    if (!existing) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy API.' });
    if (!requireOaAccess(existing.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const res = await fetchExternalApiData(state, id);
    existing.lastTestedAtMs = Date.now();
    existing.lastTestOk = res.ok;
    existing.lastTestMessage = res.ok ? 'Kết nối thành công' : res.error;
    existing.lastSampleData = res.ok ? res.variables : undefined;
    existing.status = res.ok ? 'active' : 'error';
    existing.updatedAtMs = Date.now();
    persistStore(state);
    return createJsonResponse(200, {
      ok: res.ok,
      message: res.ok ? 'Kết nối API thành công.' : res.error,
      variables: res.variables,
      rawSnippet: res.rawSnippet,
      api: toApiView(existing, state.secrets),
    });
  }

  // Templates CRUD & Preview
  if (action === 'template_save') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });

    const id = payload.id ? sanitizeId(payload.id, 'tpl') : `tpl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const existing = state.templates.find((t) => t.id === id);
    if (existing && existing.oaId !== oa.id && !isSysAdmin) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const now = Date.now();

    const fields: OaRichCardField[] = Array.isArray(payload.fields)
      ? payload.fields
          .slice(0, 12)
          .map((f: any) => ({
            label: String(f?.label || '').trim().slice(0, 80),
            value: String(f?.value || '').trim().slice(0, 180),
            emoji: f?.emoji ? String(f.emoji).slice(0, 8) : undefined,
          }))
          .filter((f: OaRichCardField) => f.label)
      : [];

    const actions: OaRichCardAction[] = Array.isArray(payload.actions)
      ? payload.actions
          .slice(0, 4)
          .map((a: any, i: number): OaRichCardAction => ({
            id: sanitizeId(a?.id, `act_${i}`),
            label: String(a?.label || 'Xem thêm').trim().slice(0, 60),
            kind: a?.kind === 'internal' ? 'internal' : 'url',
            target: String(a?.target || '').trim().slice(0, 500),
            style: a?.style === 'secondary' ? 'secondary' : 'primary',
          }))
          .filter((a: OaRichCardAction) => Boolean(sanitizeOaActionUrl(a.kind, a.target)))
      : [];

    const requestedTplCat = String(payload.category || oa.category || (isSysAdmin ? 'weather' : 'business'));
    if (!isSysAdmin && requestedTplCat === 'weather') {
      return createJsonResponse(403, {
        ok: false,
        error: 'WEATHER_EXCLUSIVE',
        message: 'Mẫu thông báo thời tiết chỉ dành riêng cho Tami OA Weather.',
      });
    }
      const nextTplCover =
        payload.clearCover === true
          ? ''
          : payload.coverUrl !== undefined
            ? sanitizeOaCoverUrl(payload.coverUrl) || ''
            : existing?.coverUrl || '';
      if (payload.coverUrl && !payload.clearCover && !nextTplCover) {
        return createJsonResponse(400, {
          ok: false,
          error: 'INVALID_COVER',
          message: 'Ảnh bìa phải là ảnh PNG/JPG/WEBP tải lên (dưới 450KB) hoặc link HTTPS hợp lệ.',
        });
      }

      const tpl: OaTemplate = {
      id,
      oaId: oa.id,
      name: String(payload.name || 'Mẫu Rich Message mới').trim().slice(0, 100),
      category: (['weather', 'news', 'currency', 'business', 'custom'].includes(requestedTplCat)
        ? requestedTplCat
        : isSysAdmin
          ? oa.category
          : 'business') as OaApiCategory,
      coverUrl: nextTplCover,
      title: String(payload.title || '').trim().slice(0, 140),
      body: String(payload.body || '').trim().slice(0, 1400),
      emoji: String(payload.emoji || '').slice(0, 8),
      accentColor: sanitizeAccentColor(payload.accentColor, existing?.accentColor || oa.accentColor),
      sourceLabel: String(payload.sourceLabel || '').trim().slice(0, 120),
      fields,
      actions,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };

    if (existing) {
      const idx = state.templates.findIndex((t) => t.id === id);
      state.templates[idx] = tpl;
    } else {
      state.templates.push(tpl);
    }

    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, existing ? 'TEMPLATE_UPDATE' : 'TEMPLATE_CREATE', `${existing ? 'Sửa' : 'Tạo'} mẫu thẻ: ${tpl.name} (${tpl.accentColor})`, oa.id);
    persistStore(state);
    await syncTemplateToFirestoreOptional(tpl);
    return createJsonResponse(200, { ok: true, template: tpl });
  }

  if (action === 'template_delete') {
    const id = String(payload.id || '').trim();
    const existing = state.templates.find((t) => t.id === id);
    if (!existing) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    if (!requireOaAccess(existing.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    state.templates = state.templates.filter((t) => t.id !== id);
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'TEMPLATE_DELETE', `Xóa mẫu thẻ: ${existing.name}`, existing.oaId);
    persistStore(state);
    return createJsonResponse(200, { ok: true });
  }

  // Schedules CRUD + Pause/Resume + Run Now
  if (action === 'schedule_save') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const id = payload.id ? sanitizeId(payload.id, 'sch') : `sch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const existing = state.schedules.find((s) => s.id === id);
    if (existing && existing.oaId !== oa.id && !isSysAdmin) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const now = Date.now();
    const mode = (['daily', 'weekly', 'interval', 'once', 'date'].includes(payload.mode)
      ? payload.mode
      : 'daily') as OaScheduleMode;

    const sch: OaSchedule = {
      id,
      oaId: oa.id,
      name: String(payload.name || 'Lịch gửi mới').trim().slice(0, 100),
      apiId: String(payload.apiId || '').trim(),
      templateId: String(payload.templateId || '').trim(),
      mode,
      timeOfDay: /^\d{2}:\d{2}$/.test(String(payload.timeOfDay || '')) ? String(payload.timeOfDay) : '07:00',
      specificDate: payload.specificDate ? String(payload.specificDate).slice(0, 10) : undefined,
      daysOfWeek: Array.isArray(payload.daysOfWeek)
        ? payload.daysOfWeek.map(Number).filter((d: number) => d >= 0 && d <= 6)
        : [0, 1, 2, 3, 4, 5, 6],
      intervalMinutes: mode === 'interval' ? Math.max(15, Math.min(1440, Number(payload.intervalMinutes || 60))) : undefined,
      timezone: String(payload.timezone || OA_WEATHER_DEFAULT_TIMEZONE).trim(),
      enabled: payload.enabled !== false,
      lastRunAtMs: existing?.lastRunAtMs,
      lastWindowKey: existing?.lastWindowKey,
      lastStatus: existing?.lastStatus,
      lastError: existing?.lastError,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    sch.nextRunLabel = getScheduleNextLabel(sch);

    if (existing) {
      const idx = state.schedules.findIndex((s) => s.id === id);
      state.schedules[idx] = sch;
    } else {
      state.schedules.push(sch);
    }

    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, existing ? 'SCHEDULE_UPDATE' : 'SCHEDULE_CREATE', `${existing ? 'Sửa' : 'Tạo'} lịch gửi: ${sch.name}`, oa.id);
    persistStore(state);
    return createJsonResponse(200, { ok: true, schedule: sch });
  }

  if (action === 'schedule_toggle') {
    const id = String(payload.id || '').trim();
    const sch = state.schedules.find((s) => s.id === id);
    if (!sch) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    if (!requireOaAccess(sch.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    sch.enabled = Boolean(payload.enabled);
    sch.nextRunLabel = getScheduleNextLabel(sch);
    sch.updatedAtMs = Date.now();
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'SCHEDULE_TOGGLE', `${sch.enabled ? 'Kích hoạt' : 'Tạm dừng'} lịch gửi: ${sch.name}`, sch.oaId);
    persistStore(state);
    return createJsonResponse(200, { ok: true, schedule: sch });
  }

  if (action === 'schedule_delete') {
    const id = String(payload.id || '').trim();
    const sch = state.schedules.find((s) => s.id === id);
    if (!sch) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    if (!requireOaAccess(sch.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    state.schedules = state.schedules.filter((s) => s.id !== id);
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'SCHEDULE_DELETE', `Xóa lịch gửi: ${sch.name}`, sch.oaId);
    persistStore(state);
    return createJsonResponse(200, { ok: true });
  }

  if (action === 'schedule_run_now') {
    const id = String(payload.id || '').trim();
    const sch = state.schedules.find((s) => s.id === id);
    if (!sch) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    const oa = requireOaAccess(sch.oaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const windowKey = `manual_${Date.now()}`;
    const result = await enqueueDispatch({
      state,
      oa,
      apiId: sch.apiId,
      templateId: sch.templateId,
      windowKey,
      scheduleId: sch.id,
      callerToken: idToken,
    });
    sch.lastRunAtMs = Date.now();
    sch.lastStatus = result.log?.status || (result.ok ? 'sent' : 'failed');
    sch.lastError = result.error;
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'SCHEDULE_RUN_NOW', `Chạy ngay lịch gửi: ${sch.name}`, oa.id);
    persistStore(state);
    return createJsonResponse(200, { ...result, schedule: sch });
  }

  // Campaigns CRUD + Send
  if (action === 'campaign_save') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const id = payload.id ? sanitizeId(payload.id, 'cmp') : `cmp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const existing = state.campaigns.find((c) => c.id === id);
    if (existing && existing.oaId !== oa.id && !isSysAdmin) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const now = Date.now();
    const camp: OaCampaign = {
      id,
      oaId: oa.id,
      name: String(payload.name || 'Chiến dịch mới').trim().slice(0, 120),
      apiId: String(payload.apiId || '').trim(),
      templateId: String(payload.templateId || '').trim(),
      scheduleId: payload.scheduleId ? String(payload.scheduleId).trim() : undefined,
      audience: 'all_opted_in',
      status: existing?.status || 'draft',
      totalRecipients: existing?.totalRecipients || 0,
      sentCount: existing?.sentCount || 0,
      failedCount: existing?.failedCount || 0,
      openCount: existing?.openCount || 0,
      clickCount: existing?.clickCount || 0,
      lastSentAtMs: existing?.lastSentAtMs,
      lastError: existing?.lastError,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    if (existing) {
      const idx = state.campaigns.findIndex((c) => c.id === id);
      state.campaigns[idx] = camp;
    } else {
      state.campaigns.push(camp);
    }
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, existing ? 'CAMPAIGN_UPDATE' : 'CAMPAIGN_CREATE', `${existing ? 'Sửa' : 'Tạo'} chiến dịch: ${camp.name}`, oa.id);
    persistStore(state);
    return createJsonResponse(200, { ok: true, campaign: camp });
  }

  if (action === 'campaign_delete') {
    const id = String(payload.id || '').trim();
    const camp = state.campaigns.find((c) => c.id === id);
    if (!camp) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    if (!requireOaAccess(camp.oaId)) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    state.campaigns = state.campaigns.filter((c) => c.id !== id);
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'CAMPAIGN_DELETE', `Xóa chiến dịch: ${camp.name}`, camp.oaId);
    persistStore(state);
    return createJsonResponse(200, { ok: true });
  }

  if (action === 'campaign_send') {
    const id = String(payload.id || '').trim();
    const camp = state.campaigns.find((c) => c.id === id);
    if (!camp) return createJsonResponse(404, { ok: false, error: 'NOT_FOUND' });
    const oa = requireOaAccess(camp.oaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN' });
    const result = await enqueueDispatch({
      state,
      oa,
      apiId: camp.apiId,
      templateId: camp.templateId,
      windowKey: `cmp_${Date.now()}`,
      campaignId: camp.id,
      callerToken: idToken,
    });
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'CAMPAIGN_SEND', `Phát chiến dịch: ${camp.name}`, oa.id);
    persistStore(state);
    return createJsonResponse(200, { ...result, campaign: camp });
  }

  // Broadcast a live Rich Message straight to ALL active Tami Chat accounts right now
  if (action === 'broadcast_now') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) {
      return createJsonResponse(403, {
        ok: false,
        error: 'FORBIDDEN',
        message: 'Bạn không có quyền gửi thông báo từ OA này.',
      });
    }
    const apiId = String(payload.apiId || state.apis.find((a) => a.oaId === oa.id)?.id || '').trim();
    const templateId = String(payload.templateId || state.templates.find((t) => t.oaId === oa.id)?.id || '').trim();
    const result = await enqueueDispatch({
      state,
      oa,
      apiId,
      templateId,
      windowKey: `broadcast_${Date.now()}`,
      callerToken: idToken,
    });
    const successCount = result.log?.successCount ?? 0;
    const failedCount = result.log?.failedCount ?? 0;
    appendAudit(
      state,
      { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin },
      'BROADCAST_SEND',
      `Gửi toàn hệ thống (${oa.name}): ${successCount}/${result.queuedCount} thành công${failedCount > 0 ? `, ${failedCount} lỗi` : ''}`,
      oa.id
    );
    persistStore(state);
    return createJsonResponse(200, {
      ...result,
      successCount,
      failedCount,
      message: result.ok
        ? result.queuedCount === 0
          ? 'Chưa tìm thấy tài khoản người dùng nào để gửi.'
          : failedCount === 0
            ? `Đã gửi thành công tới ${successCount}/${result.queuedCount} tài khoản trên Tami Chat.`
            : `Đã gửi tới ${successCount}/${result.queuedCount} tài khoản (${failedCount} lỗi).`
        : result.error || 'Không thể gửi thông báo tới tất cả tài khoản.',
    });
  }

  // Send a live test Rich Message straight into the caller's own OA Chat conversation
  if (action === 'test_send') {
    const targetOaId = String(payload.oaId || selectedOa?.id || '').trim();
    const oa = requireOaAccess(targetOaId);
    if (!oa) return createJsonResponse(403, { ok: false, error: 'FORBIDDEN', message: 'Bạn không có quyền gửi thử OA này.' });
    const apiId = String(payload.apiId || state.apis.find((a) => a.oaId === oa.id)?.id || '').trim();
    const templateId = String(payload.templateId || state.templates.find((t) => t.oaId === oa.id)?.id || '').trim();
    const result = await enqueueDispatch({
      state,
      oa,
      apiId,
      templateId,
      windowKey: `test_${user.uid}_${Date.now()}`,
      recipientOverrideUid: user.uid,
      isTest: true,
      callerToken: idToken,
    });
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: isSysAdmin }, 'TEST_SEND', `Gửi thử Rich Message tới chat cá nhân (${oa.name})`, oa.id);
    persistStore(state);
    return createJsonResponse(200, {
      ...result,
      message: result.ok
        ? 'Đã gửi thử thẻ Rich Message tới cuộc trò chuyện OA của bạn.'
        : result.error || 'Không thể gửi thử.',
    });
  }

  if (action === 'settings_save') {
    if (!isSysAdmin) {
      return createJsonResponse(403, { ok: false, error: 'ADMIN_ONLY', message: 'Chỉ quản trị viên hệ thống mới được chỉnh cài đặt này.' });
    }
    state.settings = {
      timezone: String(payload.timezone || OA_WEATHER_DEFAULT_TIMEZONE).trim(),
      batchSize: Math.max(5, Math.min(200, Number(payload.batchSize || 50))),
      rateLimitPerMinute: Math.max(10, Math.min(1000, Number(payload.rateLimitPerMinute || 240))),
      maxRetries: Math.max(1, Math.min(5, Number(payload.maxRetries || 3))),
      schedulerEnabled: payload.schedulerEnabled !== false,
      requireUserConsent: payload.requireUserConsent !== false,
      defaultLocationName: String(payload.defaultLocationName || 'TP. Hồ Chí Minh').trim().slice(0, 80),
      defaultLatitude: Number.isFinite(Number(payload.defaultLatitude)) ? Number(payload.defaultLatitude) : 10.8231,
      defaultLongitude: Number.isFinite(Number(payload.defaultLongitude)) ? Number(payload.defaultLongitude) : 106.6297,
      updatedAtMs: Date.now(),
    };
    appendAudit(state, { uid: user.uid, email: user.email, isSystemAdmin: true }, 'SETTINGS_UPDATE', 'Cập nhật cài đặt hệ thống Tami OA Weather.');
    persistStore(state);
    await syncStoreToFirestoreOptional(state);
    return createJsonResponse(200, { ok: true, settings: state.settings });
  }

  return createJsonResponse(400, {
    ok: false,
    error: 'UNKNOWN_ACTION',
    message: `Hành động không được hỗ trợ: ${action}`,
  });
}
