import { auth } from '@/src/lib/firebase/config';
import type {
  OaAccount,
  OaApiConnectionView,
  OaCampaign,
  OaSchedule,
  OaSystemSettings,
  OaTemplate,
  OaUserLocation,
  OaUserNotificationConsent,
  OaWeatherBootstrap,
} from '@/lib/shared/oaWeatherTypes';

async function getBearerHeader(): Promise<Record<string, string>> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function requestOaWeather<T = any>(
  action: string,
  method: 'GET' | 'POST' = 'GET',
  body?: Record<string, unknown>,
  query?: Record<string, string>
): Promise<T> {
  const authHeaders = await getBearerHeader();
  const params = new URLSearchParams({ action, ...(query || {}) });
  const res = await fetch(`/api/oa-weather/${encodeURIComponent(action)}?${params.toString()}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
  });

  const data = await res.json().catch(() => ({ ok: false, message: `Lỗi HTTP ${res.status}` }));
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.message || data?.error || `Không thể xử lý yêu cầu (${res.status}).`);
  }
  return data as T;
}

export const oaWeatherApi = {
  bootstrap: (oaId?: string) =>
    requestOaWeather<OaWeatherBootstrap>(
      'bootstrap',
      'GET',
      undefined,
      oaId ? { oaId } : undefined
    ),

  saveOa: (payload: Partial<OaAccount> & { name: string; clearAvatar?: boolean; clearCover?: boolean }) =>
    requestOaWeather<{ ok: true; oa: OaAccount; syncedTemplatesCount?: number }>('oa_save', 'POST', payload),

  deleteOa: (id: string) => requestOaWeather<{ ok: true }>('oa_delete', 'POST', { id }),

  saveApi: (payload: Partial<OaApiConnectionView> & { oaId: string; endpoint: string; apiKey?: string; clearApiKey?: boolean }) =>
    requestOaWeather<{ ok: true; api: OaApiConnectionView }>('api_save', 'POST', payload),

  deleteApi: (id: string) => requestOaWeather<{ ok: true }>('api_delete', 'POST', { id }),

  testApi: (id: string) =>
    requestOaWeather<{
      ok: boolean;
      message: string;
      variables: Record<string, string>;
      rawSnippet: string;
      api: OaApiConnectionView;
    }>('api_test', 'POST', { id }),

  saveTemplate: (payload: Partial<OaTemplate> & { oaId: string; clearCover?: boolean }) =>
    requestOaWeather<{ ok: true; template: OaTemplate }>('template_save', 'POST', payload),

  deleteTemplate: (id: string) => requestOaWeather<{ ok: true }>('template_delete', 'POST', { id }),

  saveSchedule: (payload: Partial<OaSchedule> & { oaId: string }) =>
    requestOaWeather<{ ok: true; schedule: OaSchedule }>('schedule_save', 'POST', payload),

  toggleSchedule: (id: string, enabled: boolean) =>
    requestOaWeather<{ ok: true; schedule: OaSchedule }>('schedule_toggle', 'POST', { id, enabled }),

  deleteSchedule: (id: string) => requestOaWeather<{ ok: true }>('schedule_delete', 'POST', { id }),

  runScheduleNow: (id: string) =>
    requestOaWeather<{ ok: boolean; queuedCount: number; skippedDuplicateCount: number; error?: string }>(
      'schedule_run_now',
      'POST',
      { id }
    ),

  saveCampaign: (payload: Partial<OaCampaign> & { oaId: string }) =>
    requestOaWeather<{ ok: true; campaign: OaCampaign }>('campaign_save', 'POST', payload),

  deleteCampaign: (id: string) => requestOaWeather<{ ok: true }>('campaign_delete', 'POST', { id }),

  sendCampaign: (id: string) =>
    requestOaWeather<{ ok: boolean; queuedCount: number; skippedDuplicateCount: number; error?: string }>(
      'campaign_send',
      'POST',
      { id }
    ),

  sendTestToSelf: (payload: { oaId: string; apiId?: string; templateId?: string }) =>
    requestOaWeather<{ ok: boolean; message: string; card?: any }>('test_send', 'POST', payload),

  broadcastNow: (payload: { oaId: string; apiId?: string; templateId?: string }) =>
    requestOaWeather<{
      ok: boolean;
      message: string;
      queuedCount: number;
      successCount?: number;
      failedCount?: number;
      regionCount?: number;
      error?: string;
    }>('broadcast_now', 'POST', payload),

  saveSettings: (payload: Partial<OaSystemSettings>) =>
    requestOaWeather<{ ok: true; settings: OaSystemSettings }>('settings_save', 'POST', payload),

  getMyConsent: () =>
    requestOaWeather<{ ok: true; consent: OaUserNotificationConsent }>('my_consent', 'GET'),

  saveMyConsent: (payload: Partial<OaUserNotificationConsent>) =>
    requestOaWeather<{ ok: true; consent: OaUserNotificationConsent }>('my_consent_save', 'POST', payload),

  autoDetectLocation: (payload?: { latitude?: number; longitude?: number; locationName?: string }) =>
    requestOaWeather<{
      ok: true;
      location: OaUserLocation;
      consent: OaUserNotificationConsent;
    }>('my_location_auto', 'POST', payload || {}),

  saveMyLocation: (payload: {
    latitude: number;
    longitude: number;
    locationName?: string;
    source?: 'gps' | 'manual';
  }) =>
    requestOaWeather<{
      ok: true;
      location: OaUserLocation;
      consent: OaUserNotificationConsent;
      message: string;
    }>('my_location_save', 'POST', payload),

  trackEvent: async (payload: {
    oaId: string;
    messageId: string;
    type: 'open' | 'click';
    actionId?: string;
    campaignId?: string;
    scheduleId?: string;
  }) => {
    try {
      await requestOaWeather('track', 'POST', payload);
    } catch {
      // Non-blocking telemetry
    }
  },
};
