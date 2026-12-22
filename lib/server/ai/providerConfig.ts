import crypto from 'crypto';
import type { TamiAiProviderId } from '../../shared/tamiAiConfig.js';
import {
  firestoreGetDoc,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
  logServerEvent,
} from '../firebaseServer.js';
import type { ProviderHealthTestResult, ProviderSecretConfig } from './providers/types.js';

const SECRETS_DOC_PATH = 'system_secrets/ai_providers';
const EPHEMERAL_AES_KEY = crypto.randomBytes(32);

function getAesKey(): Buffer {
  const configured =
    process.env.AI_SECRETS_ENCRYPTION_KEY?.trim() ||
    process.env.VERIFICATION_SIGNING_SECRET?.trim() ||
    process.env.OTP_HMAC_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_AES_KEY;
}

function encryptSecret(plaintext: string): string {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSecret(payload: string): string | null {
  try {
    if (!payload || !payload.startsWith('v1:')) return null;
    const parts = payload.split(':');
    if (parts.length !== 4) return null;
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const encrypted = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecret(value?: string | null): string | null {
  if (!value) return null;
  const clean = value.trim();
  if (!clean) return null;
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

// Server-memory encrypted cache (never serialized directly to clients)
interface StoredProviderSecrets {
  cloudflare?: { accountId: string; apiToken: string; updatedAtMs: number };
  openrouter?: { apiKey: string; updatedAtMs: number };
  groq?: { apiKey: string; updatedAtMs: number };
  viettelai?: { apiKey: string; baseUrl?: string; model?: string; updatedAtMs: number };
}

let cachedStoredSecrets: StoredProviderSecrets = {};
let lastFirestoreLoadMs = 0;
const FIRESTORE_CACHE_TTL_MS = 60_000;

async function loadStoredSecretsFromFirestore(force = false): Promise<StoredProviderSecrets> {
  const now = Date.now();
  if (!force && lastFirestoreLoadMs > 0 && now - lastFirestoreLoadMs < FIRESTORE_CACHE_TTL_MS) {
    return cachedStoredSecrets;
  }

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  if (!serviceToken) {
    return cachedStoredSecrets;
  }

  try {
    const snap = await firestoreGetDoc(SECRETS_DOC_PATH, serviceToken);
    if (snap.exists && snap.data) {
      const next: StoredProviderSecrets = {};
      if (snap.data.cfAccountIdEnc || snap.data.cfApiTokenEnc) {
        const accountId = snap.data.cfAccountIdEnc
          ? decryptSecret(String(snap.data.cfAccountIdEnc))
          : null;
        const apiToken = snap.data.cfApiTokenEnc
          ? decryptSecret(String(snap.data.cfApiTokenEnc))
          : null;
        if (accountId || apiToken) {
          next.cloudflare = {
            accountId: accountId || '',
            apiToken: apiToken || '',
            updatedAtMs: Number(snap.data.cfUpdatedAtMs) || now,
          };
        }
      }
      if (snap.data.orApiKeyEnc) {
        const apiKey = decryptSecret(String(snap.data.orApiKeyEnc));
        if (apiKey) {
          next.openrouter = {
            apiKey,
            updatedAtMs: Number(snap.data.orUpdatedAtMs) || now,
          };
        }
      }
      if (snap.data.groqApiKeyEnc) {
        const apiKey = decryptSecret(String(snap.data.groqApiKeyEnc));
        if (apiKey) {
          next.groq = {
            apiKey,
            updatedAtMs: Number(snap.data.groqUpdatedAtMs) || now,
          };
        }
      }
      if (snap.data.viettelApiKeyEnc) {
        const apiKey = decryptSecret(String(snap.data.viettelApiKeyEnc));
        const baseUrl = snap.data.viettelBaseUrlEnc
          ? decryptSecret(String(snap.data.viettelBaseUrlEnc)) || undefined
          : undefined;
        const model = snap.data.viettelModelEnc
          ? decryptSecret(String(snap.data.viettelModelEnc)) || undefined
          : undefined;
        if (apiKey) {
          next.viettelai = {
            apiKey,
            ...(baseUrl ? { baseUrl } : {}),
            ...(model ? { model } : {}),
            updatedAtMs: Number(snap.data.viettelUpdatedAtMs) || now,
          };
        }
      }
      cachedStoredSecrets = { ...next };
      lastFirestoreLoadMs = now;
    }
  } catch {
    // Keep existing in-memory cache if Firestore read fails
  }

  return cachedStoredSecrets;
}

function sanitizeCredential(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/^bearer\s+/i, '')
    .trim();
}

function sanitizeCloudflareAccountId(raw?: string | null): string {
  const cleaned = sanitizeCredential(raw);
  if (!cleaned) return '';
  const hexMatch = cleaned.match(/\b([a-f0-9]{32})\b/i);
  return hexMatch ? hexMatch[1].toLowerCase() : cleaned;
}

export async function getResolvedProviderSecrets(): Promise<ProviderSecretConfig> {
  const stored = await loadStoredSecretsFromFirestore(false);

  const envCfAccount = sanitizeCloudflareAccountId(process.env.CLOUDFLARE_ACCOUNT_ID);
  const envCfToken = sanitizeCredential(process.env.CLOUDFLARE_API_TOKEN);
  const envOrKey = sanitizeCredential(process.env.OPENROUTER_API_KEY);
  const envGroqKey = sanitizeCredential(process.env.GROQ_API_KEY);
  const envViettelKey = sanitizeCredential(process.env.VIETTEL_AI_API_KEY);
  const envViettelBaseUrl = sanitizeCredential(process.env.VIETTEL_AI_BASE_URL);
  const envViettelModel = sanitizeCredential(process.env.VIETTEL_AI_MODEL);

  const resolved: ProviderSecretConfig = {};

  const cfAccountId = envCfAccount || sanitizeCloudflareAccountId(stored.cloudflare?.accountId);
  const cfApiToken = envCfToken || sanitizeCredential(stored.cloudflare?.apiToken);
  if (cfAccountId && cfApiToken) {
    resolved.cloudflare = { accountId: cfAccountId, apiToken: cfApiToken };
  }

  if (envOrKey) {
    resolved.openrouter = { apiKey: envOrKey };
  } else if (stored.openrouter?.apiKey) {
    resolved.openrouter = { apiKey: sanitizeCredential(stored.openrouter.apiKey) };
  }

  if (envGroqKey) {
    resolved.groq = { apiKey: envGroqKey };
  } else if (stored.groq?.apiKey) {
    resolved.groq = { apiKey: sanitizeCredential(stored.groq.apiKey) };
  }

  const viettelApiKey = envViettelKey || sanitizeCredential(stored.viettelai?.apiKey);
  if (viettelApiKey) {
    const baseUrl = envViettelBaseUrl || sanitizeCredential(stored.viettelai?.baseUrl) || undefined;
    const model = envViettelModel || sanitizeCredential(stored.viettelai?.model) || undefined;
    resolved.viettelai = {
      apiKey: viettelApiKey,
      ...(baseUrl ? { baseUrl } : {}),
      ...(model ? { model } : {}),
    };
  }

  return resolved;
}

export async function saveProviderSecret(
  provider: TamiAiProviderId,
  payload: { accountId?: string; apiToken?: string; apiKey?: string; baseUrl?: string; model?: string }
): Promise<{ ok: boolean; persistence: 'firestore_encrypted' | 'memory_only'; updatedAtMs: number }> {
  const now = Date.now();
  await loadStoredSecretsFromFirestore(false);

  if (provider === 'cloudflare') {
    const accountId = sanitizeCloudflareAccountId(payload.accountId);
    const apiToken = sanitizeCredential(payload.apiToken || payload.apiKey);
    if (!accountId || !apiToken) {
      throw new Error('Vui lòng nhập đầy đủ Cloudflare Account ID và API Token.');
    }
    cachedStoredSecrets.cloudflare = { accountId, apiToken, updatedAtMs: now };
  } else if (provider === 'openrouter') {
    const apiKey = sanitizeCredential(payload.apiKey || payload.apiToken);
    if (!apiKey) {
      throw new Error('Vui lòng nhập OpenRouter API Key.');
    }
    cachedStoredSecrets.openrouter = { apiKey, updatedAtMs: now };
  } else if (provider === 'groq') {
    const apiKey = sanitizeCredential(payload.apiKey || payload.apiToken);
    if (!apiKey) {
      throw new Error('Vui lòng nhập GroqCloud API Key.');
    }
    cachedStoredSecrets.groq = { apiKey, updatedAtMs: now };
  } else if (provider === 'viettelai') {
    const apiKey = sanitizeCredential(payload.apiKey || payload.apiToken);
    const baseUrl = sanitizeCredential(payload.baseUrl) || undefined;
    const model = sanitizeCredential(payload.model) || undefined;
    if (!apiKey) {
      throw new Error('Vui lòng nhập Viettel AI API Key.');
    }
    cachedStoredSecrets.viettelai = {
      apiKey,
      ...(baseUrl ? { baseUrl } : {}),
      ...(model ? { model } : {}),
      updatedAtMs: now,
    };
  }

  // Clear health cooldown after credentials change
  clearProviderCooldown(provider);

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  let persistence: 'firestore_encrypted' | 'memory_only' = 'memory_only';

  if (serviceToken) {
    try {
      const updateData: Record<string, unknown> = { updatedAtMs: now };
      const maskPaths: string[] = ['updatedAtMs'];

      if (provider === 'cloudflare' && cachedStoredSecrets.cloudflare) {
        updateData.cfAccountIdEnc = encryptSecret(cachedStoredSecrets.cloudflare.accountId);
        updateData.cfApiTokenEnc = encryptSecret(cachedStoredSecrets.cloudflare.apiToken);
        updateData.cfUpdatedAtMs = now;
        maskPaths.push('cfAccountIdEnc', 'cfApiTokenEnc', 'cfUpdatedAtMs');
      } else if (provider === 'openrouter' && cachedStoredSecrets.openrouter) {
        updateData.orApiKeyEnc = encryptSecret(cachedStoredSecrets.openrouter.apiKey);
        updateData.orUpdatedAtMs = now;
        maskPaths.push('orApiKeyEnc', 'orUpdatedAtMs');
      } else if (provider === 'groq' && cachedStoredSecrets.groq) {
        updateData.groqApiKeyEnc = encryptSecret(cachedStoredSecrets.groq.apiKey);
        updateData.groqUpdatedAtMs = now;
        maskPaths.push('groqApiKeyEnc', 'groqUpdatedAtMs');
      } else if (provider === 'viettelai' && cachedStoredSecrets.viettelai) {
        updateData.viettelApiKeyEnc = encryptSecret(cachedStoredSecrets.viettelai.apiKey);
        updateData.viettelBaseUrlEnc = cachedStoredSecrets.viettelai.baseUrl
          ? encryptSecret(cachedStoredSecrets.viettelai.baseUrl)
          : null;
        updateData.viettelModelEnc = cachedStoredSecrets.viettelai.model
          ? encryptSecret(cachedStoredSecrets.viettelai.model)
          : null;
        updateData.viettelUpdatedAtMs = now;
        maskPaths.push(
          'viettelApiKeyEnc',
          'viettelBaseUrlEnc',
          'viettelModelEnc',
          'viettelUpdatedAtMs'
        );
      }

      await firestoreSetDoc(SECRETS_DOC_PATH, updateData, serviceToken, maskPaths);
      lastFirestoreLoadMs = now;
      persistence = 'firestore_encrypted';
    } catch {
      persistence = 'memory_only';
    }
  }

  logServerEvent('tami_ai_provider_secret_updated', { provider, persistence });
  return { ok: true, persistence, updatedAtMs: now };
}

export async function deleteProviderSecret(provider: TamiAiProviderId): Promise<void> {
  const now = Date.now();
  await loadStoredSecretsFromFirestore(false);
  delete cachedStoredSecrets[provider];
  clearProviderCooldown(provider);

  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  if (serviceToken) {
    try {
      const updateData: Record<string, unknown> = { updatedAtMs: now };
      const maskPaths: string[] = ['updatedAtMs'];
      if (provider === 'cloudflare') {
        updateData.cfAccountIdEnc = null;
        updateData.cfApiTokenEnc = null;
        maskPaths.push('cfAccountIdEnc', 'cfApiTokenEnc');
      } else if (provider === 'openrouter') {
        updateData.orApiKeyEnc = null;
        maskPaths.push('orApiKeyEnc');
      } else if (provider === 'groq') {
        updateData.groqApiKeyEnc = null;
        maskPaths.push('groqApiKeyEnc');
      } else if (provider === 'viettelai') {
        updateData.viettelApiKeyEnc = null;
        updateData.viettelBaseUrlEnc = null;
        updateData.viettelModelEnc = null;
        maskPaths.push('viettelApiKeyEnc', 'viettelBaseUrlEnc', 'viettelModelEnc');
      }
      await firestoreSetDoc(SECRETS_DOC_PATH, updateData, serviceToken, maskPaths);
      lastFirestoreLoadMs = now;
    } catch {
      // Non-fatal
    }
  }
}

// =========================================================================
// Live Runtime Telemetry, Metrics & Circuit-Breaker Cooldowns
// =========================================================================

export interface ProviderRuntimeMetrics {
  totalCalls: number;
  successCalls: number;
  errorCalls: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastModel: string | null;
  lastSuccessAtMs: number | null;
  lastErrorAtMs: number | null;
  lastError: string | null;
  consecutiveErrors: number;
  cooldownUntilMs: number | null;
  lastHealthTest: ProviderHealthTestResult | null;
}

function emptyMetrics(): ProviderRuntimeMetrics {
  return {
    totalCalls: 0,
    successCalls: 0,
    errorCalls: 0,
    lastLatencyMs: null,
    avgLatencyMs: null,
    lastModel: null,
    lastSuccessAtMs: null,
    lastErrorAtMs: null,
    lastError: null,
    consecutiveErrors: 0,
    cooldownUntilMs: null,
    lastHealthTest: null,
  };
}

const providerMetrics = new Map<TamiAiProviderId, ProviderRuntimeMetrics>([
  ['cloudflare', emptyMetrics()],
  ['openrouter', emptyMetrics()],
  ['groq', emptyMetrics()],
  ['viettelai', emptyMetrics()],
]);

const modelCooldowns = new Map<string, number>();
const providerInFlight = new Map<TamiAiProviderId, number>([
  ['cloudflare', 0],
  ['openrouter', 0],
  ['groq', 0],
  ['viettelai', 0],
]);
const providerDispatches = new Map<TamiAiProviderId, number>([
  ['cloudflare', 0],
  ['openrouter', 0],
  ['groq', 0],
  ['viettelai', 0],
]);

export function recordProviderDispatchStart(provider: TamiAiProviderId): void {
  providerInFlight.set(provider, (providerInFlight.get(provider) || 0) + 1);
  providerDispatches.set(provider, (providerDispatches.get(provider) || 0) + 1);
}

export function recordProviderDispatchEnd(provider: TamiAiProviderId): void {
  const cur = providerInFlight.get(provider) || 0;
  providerInFlight.set(provider, Math.max(0, cur - 1));
}

export function recordProviderCallSuccess(
  provider: TamiAiProviderId,
  model: string,
  latencyMs: number
): void {
  const m = providerMetrics.get(provider) || emptyMetrics();
  m.totalCalls += 1;
  m.successCalls += 1;
  m.lastLatencyMs = latencyMs;
  m.avgLatencyMs =
    m.avgLatencyMs === null
      ? latencyMs
      : Math.round(m.avgLatencyMs * 0.65 + latencyMs * 0.35);
  m.lastModel = model;
  m.lastSuccessAtMs = Date.now();
  m.consecutiveErrors = 0;
  m.cooldownUntilMs = null;
  providerMetrics.set(provider, m);
  modelCooldowns.delete(`${provider}:${model}`);
}

export function recordProviderCallError(
  provider: TamiAiProviderId,
  model: string,
  errorMessage: string,
  status?: number
): void {
  const now = Date.now();
  const m = providerMetrics.get(provider) || emptyMetrics();
  m.totalCalls += 1;
  m.errorCalls += 1;
  m.lastModel = model;
  m.lastErrorAtMs = now;
  m.lastError = errorMessage.slice(0, 260);
  m.consecutiveErrors += 1;

  const isQuotaExhaustedMsg =
    /(quota|credit|balance|exceeded|rate.?limit|too many requests|limit reached|hạn mức|hết lượt|degraded)/i.test(
      errorMessage
    );

  // Model-level smart cooldowns
  if (status === 429 || isQuotaExhaustedMsg) {
    modelCooldowns.set(`${provider}:${model}`, now + 120_000);
  } else if (status === 400 || status === 404) {
    // Broken, deprecated, or degraded model slug — cool down longer so traffic avoids it
    modelCooldowns.set(`${provider}:${model}`, now + 600_000);
  } else if (status === 401 || status === 403) {
    // Invalid auth affects the whole provider immediately
    modelCooldowns.set(`${provider}:${model}`, now + 300_000);
    m.cooldownUntilMs = now + 300_000;
  } else if (status === 502 || status === 503 || status === 504 || status === 408) {
    modelCooldowns.set(`${provider}:${model}`, now + 30_000);
  }

  // Provider-level circuit breaker when rate-limited/quota-exhausted repeatedly
  if ((status === 429 && m.consecutiveErrors >= 2) || (status === 429 && isQuotaExhaustedMsg)) {
    m.cooldownUntilMs = Math.max(m.cooldownUntilMs || 0, now + 120_000);
  } else if (m.consecutiveErrors >= 3) {
    m.cooldownUntilMs = Math.max(m.cooldownUntilMs || 0, now + 45_000);
  }

  providerMetrics.set(provider, m);
}

export function recordProviderHealthTest(result: ProviderHealthTestResult): void {
  const m = providerMetrics.get(result.provider) || emptyMetrics();
  m.lastHealthTest = result;
  if (result.ok) {
    m.lastLatencyMs = result.latencyMs;
    m.lastSuccessAtMs = result.checkedAtMs;
    m.consecutiveErrors = 0;
    m.cooldownUntilMs = null;
  } else {
    m.lastErrorAtMs = result.checkedAtMs;
    m.lastError = result.error?.slice(0, 260) || 'Kiểm tra kết nối thất bại.';
  }
  providerMetrics.set(result.provider, m);
}

export function clearProviderCooldown(provider: TamiAiProviderId): void {
  const m = providerMetrics.get(provider);
  if (m) {
    m.consecutiveErrors = 0;
    m.cooldownUntilMs = null;
  }
  for (const key of modelCooldowns.keys()) {
    if (key.startsWith(`${provider}:`)) {
      modelCooldowns.delete(key);
    }
  }
}

export function resetProviderMetricsForTesting(): void {
  for (const p of ['cloudflare', 'openrouter', 'groq', 'viettelai'] as const) {
    providerMetrics.set(p, emptyMetrics());
    providerInFlight.set(p, 0);
    providerDispatches.set(p, 0);
  }
  modelCooldowns.clear();
}

export function isModelOnCooldown(provider: TamiAiProviderId, model: string): boolean {
  const now = Date.now();
  const providerCd = providerMetrics.get(provider)?.cooldownUntilMs;
  if (providerCd && now < providerCd) return true;
  const modelCd = modelCooldowns.get(`${provider}:${model}`);
  if (modelCd && now < modelCd) return true;
  return false;
}

/**
 * Returns a dynamic traffic routing penalty score (lower is healthier/faster/less loaded)
 * so Smart Router spreads requests away from degraded, slow, or rate-limited providers.
 */
export function getProviderTrafficPenalty(provider: TamiAiProviderId, model: string): number {
  if (isModelOnCooldown(provider, model)) {
    return 100_000;
  }
  const m = providerMetrics.get(provider);
  const inFlight = providerInFlight.get(provider) || 0;
  const dispatches = providerDispatches.get(provider) || 0;
  let penalty = inFlight * 180 + (dispatches % 4) * 15;

  if (m) {
    penalty += m.consecutiveErrors * 360;
    if (m.avgLatencyMs && m.avgLatencyMs > 1200) {
      penalty += Math.min(720, Math.round((m.avgLatencyMs - 1200) / 16));
    }
  }
  return penalty;
}

export interface MaskedProviderStatus {
  id: TamiAiProviderId;
  configured: boolean;
  source: 'env' | 'saved' | 'none';
  accountIdMasked: string | null;
  apiKeyMasked: string | null;
  updatedAtMs: number | null;
  persistenceMode: 'env' | 'firestore_encrypted' | 'memory_only' | 'none';
  metrics: ProviderRuntimeMetrics;
}

export async function getMaskedProvidersStatus(): Promise<{
  hasAnyConfigured: boolean;
  firestoreSecretsAvailable: boolean;
  providers: MaskedProviderStatus[];
}> {
  const stored = await loadStoredSecretsFromFirestore(false);
  const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
  const firestoreSecretsAvailable = Boolean(serviceToken);

  const envCfAccount = sanitizeCloudflareAccountId(process.env.CLOUDFLARE_ACCOUNT_ID);
  const envCfToken = sanitizeCredential(process.env.CLOUDFLARE_API_TOKEN);
  const envOrKey = sanitizeCredential(process.env.OPENROUTER_API_KEY);
  const envGroqKey = sanitizeCredential(process.env.GROQ_API_KEY);
  const envViettelKey = sanitizeCredential(process.env.VIETTEL_AI_API_KEY);

  const cfHasEnv = Boolean(envCfAccount && envCfToken);
  const cfHasSaved = Boolean(stored.cloudflare?.accountId && stored.cloudflare?.apiToken);
  const orHasEnv = Boolean(envOrKey);
  const orHasSaved = Boolean(stored.openrouter?.apiKey);
  const groqHasEnv = Boolean(envGroqKey);
  const groqHasSaved = Boolean(stored.groq?.apiKey);
  const viettelHasEnv = Boolean(envViettelKey);
  const viettelHasSaved = Boolean(stored.viettelai?.apiKey);

  const providers: MaskedProviderStatus[] = [
    {
      id: 'cloudflare',
      configured: cfHasEnv || cfHasSaved,
      source: cfHasEnv ? 'env' : cfHasSaved ? 'saved' : 'none',
      accountIdMasked: cfHasEnv
        ? maskSecret(envCfAccount)
        : cfHasSaved
          ? maskSecret(stored.cloudflare?.accountId)
          : null,
      apiKeyMasked: cfHasEnv
        ? maskSecret(envCfToken)
        : cfHasSaved
          ? maskSecret(stored.cloudflare?.apiToken)
          : null,
      updatedAtMs: cfHasEnv ? null : stored.cloudflare?.updatedAtMs || null,
      persistenceMode: cfHasEnv
        ? 'env'
        : cfHasSaved
          ? firestoreSecretsAvailable
            ? 'firestore_encrypted'
            : 'memory_only'
          : 'none',
      metrics: providerMetrics.get('cloudflare') || emptyMetrics(),
    },
    {
      id: 'openrouter',
      configured: orHasEnv || orHasSaved,
      source: orHasEnv ? 'env' : orHasSaved ? 'saved' : 'none',
      accountIdMasked: null,
      apiKeyMasked: orHasEnv
        ? maskSecret(envOrKey)
        : orHasSaved
          ? maskSecret(stored.openrouter?.apiKey)
          : null,
      updatedAtMs: orHasEnv ? null : stored.openrouter?.updatedAtMs || null,
      persistenceMode: orHasEnv
        ? 'env'
        : orHasSaved
          ? firestoreSecretsAvailable
            ? 'firestore_encrypted'
            : 'memory_only'
          : 'none',
      metrics: providerMetrics.get('openrouter') || emptyMetrics(),
    },
    {
      id: 'groq',
      configured: groqHasEnv || groqHasSaved,
      source: groqHasEnv ? 'env' : groqHasSaved ? 'saved' : 'none',
      accountIdMasked: null,
      apiKeyMasked: groqHasEnv
        ? maskSecret(envGroqKey)
        : groqHasSaved
          ? maskSecret(stored.groq?.apiKey)
          : null,
      updatedAtMs: groqHasEnv ? null : stored.groq?.updatedAtMs || null,
      persistenceMode: groqHasEnv
        ? 'env'
        : groqHasSaved
          ? firestoreSecretsAvailable
            ? 'firestore_encrypted'
            : 'memory_only'
          : 'none',
      metrics: providerMetrics.get('groq') || emptyMetrics(),
    },
    {
      id: 'viettelai',
      configured: viettelHasEnv || viettelHasSaved,
      source: viettelHasEnv ? 'env' : viettelHasSaved ? 'saved' : 'none',
      accountIdMasked: null,
      apiKeyMasked: viettelHasEnv
        ? maskSecret(envViettelKey)
        : viettelHasSaved
          ? maskSecret(stored.viettelai?.apiKey)
          : null,
      updatedAtMs: viettelHasEnv ? null : stored.viettelai?.updatedAtMs || null,
      persistenceMode: viettelHasEnv
        ? 'env'
        : viettelHasSaved
          ? firestoreSecretsAvailable
            ? 'firestore_encrypted'
            : 'memory_only'
          : 'none',
      metrics: providerMetrics.get('viettelai') || emptyMetrics(),
    },
  ];

  return {
    hasAnyConfigured: providers.some((p) => p.configured),
    firestoreSecretsAvailable,
    providers,
  };
}
