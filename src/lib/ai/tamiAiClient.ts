import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from '@/src/lib/firebase/config';
import { getTwoFactorAuthHeaders } from '@/src/lib/firebase/twoFactorService';
import {
  FRIENDLY_AI_BUSY_MESSAGE,
  sanitizeUserFacingAiError,
  type ProviderGuideSpec,
  type TamiAiModeDefinition,
  type TamiAiModeId,
  type TamiAiModelEntry,
  type TamiAiProviderId,
  type TamiAiQuotaSnapshot,
} from '@/lib/shared/tamiAiConfig';
export { FRIENDLY_AI_BUSY_MESSAGE, sanitizeUserFacingAiError };
import type { AiAttachmentItem } from '@/src/lib/ai/aiClient';

export const TITANIUM_ADMIN_ONLY_MESSAGE = 'Tami AI Titanium chỉ dành cho quản trị viên.';

export interface TamiAiAttachmentMeta {
  id?: string;
  name: string;
  formatLabel?: string;
  size?: number;
  kind: 'image' | 'document' | 'code';
  previewUrl?: string;
  url?: string;
  storagePath?: string;
  extractStatus?: 'processed' | 'vision' | 'failed' | 'unsupported';
}

export interface AttachmentReportItem {
  name: string;
  format: string;
  status: 'processed' | 'vision' | 'failed' | 'unsupported';
  error?: string;
}

export interface TamiAiStatusResponse {
  ok: boolean;
  isAdmin: boolean;
  ready: boolean;
  modes: TamiAiModeDefinition[];
  quota: TamiAiQuotaSnapshot;
  requestId?: string;
}

export interface ProviderHealthTestClientResult {
  provider: TamiAiProviderId;
  ok: boolean;
  latencyMs: number;
  availableModels: string[];
  matchedConfiguredModels: string[];
  quotaInfo?: Record<string, unknown> | null;
  error?: string;
  checkedAtMs: number;
}

export interface MaskedProviderClientStatus {
  id: TamiAiProviderId;
  configured: boolean;
  source: 'env' | 'saved' | 'none';
  accountIdMasked: string | null;
  apiKeyMasked: string | null;
  updatedAtMs: number | null;
  persistenceMode: 'env' | 'firestore_encrypted' | 'memory_only' | 'none';
  metrics: {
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
    lastHealthTest: ProviderHealthTestClientResult | null;
  };
}

export interface AdminProvidersResponse {
  ok: boolean;
  hasAnyConfigured: boolean;
  firestoreSecretsAvailable: boolean;
  providers: MaskedProviderClientStatus[];
  models?: Record<TamiAiProviderId, TamiAiModelEntry[]>;
  guides?: ProviderGuideSpec[];
  testResult?: ProviderHealthTestClientResult;
  message?: string;
  error?: string;
}

export interface TamiAiConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrl?: string;
  mode: TamiAiModeId;
  createdAtMs: number;
  status?: 'streaming' | 'done' | 'error';
  attachmentsSummary?: TamiAiAttachmentMeta[];
  attachmentReport?: AttachmentReportItem[];
  feedback?: 'up' | 'down' | null;
  suggestions?: string[];
  isHeavyTask?: boolean;
  isGeneratingImage?: boolean;
  imageProgress?: number;
  thinkingSteps?: string[];
}

export interface TamiAiConversation {
  id: string;
  uid?: string;
  title: string;
  mode: TamiAiModeId;
  status: 'active' | 'completed';
  messageCount: number;
  previewText: string;
  messages: TamiAiConversationMessage[];
  updatedAtMs: number;
  createdAtMs: number;
}

export interface TamiAiStreamCallbacks {
  onMeta?: (data: { requestId?: string; mode?: TamiAiModeId }) => void;
  onStatus?: (label: string) => void;
  onDelta?: (chunk: string) => void;
  onImage?: (imageUrl: string) => void;
  onQuota?: (quota: TamiAiQuotaSnapshot) => void;
  onDone?: (data: {
    requestId?: string;
    mode: TamiAiModeId;
    text: string;
    imageUrl?: string;
    attachmentReport?: AttachmentReportItem[];
    quota: TamiAiQuotaSnapshot;
  }) => void;
  onError?: (error: {
    code: string;
    message: string;
    quota?: TamiAiQuotaSnapshot;
    attachmentReport?: AttachmentReportItem[];
    requestId?: string;
  }) => void;
}

async function buildAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  await auth.authStateReady().catch(() => {});
  const user = auth.currentUser;
  if (user) {
    const idToken = await user.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
      Object.assign(headers, getTwoFactorAuthHeaders(user.uid));
    }
  }
  return headers;
}

export async function fetchTamiAiStatus(): Promise<
  { ok: true; data: TamiAiStatusResponse } | { ok: false; error: string }
> {
  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) {
      return { ok: false, error: 'Vui lòng đăng nhập để sử dụng Tami AI.' };
    }
    const resp = await fetch('/api/ai/status', {
      method: 'GET',
      headers,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.message || data?.error || 'Không thể tải trạng thái Tami AI.',
      };
    }
    return { ok: true, data: data as TamiAiStatusResponse };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ Tami AI.' };
  }
}

export async function streamTamiAiMessage(
  payload: {
    mode: TamiAiModeId;
    prompt: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    attachments?: AiAttachmentItem[];
    generateImage?: boolean;
  },
  callbacks: TamiAiStreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  let headers: Record<string, string>;
  try {
    headers = await buildAuthHeaders({ Accept: 'text/event-stream' });
  } catch {
    callbacks.onError?.({
      code: 'AUTH_ERROR',
      message: 'Không thể xác thực phiên đăng nhập. Vui lòng đăng nhập lại.',
    });
    return;
  }

  if (!headers.Authorization) {
    callbacks.onError?.({
      code: 'AUTH_REQUIRED',
      message: 'Vui lòng đăng nhập tài khoản Tami Chat để sử dụng Tami AI.',
    });
    return;
  }

  const serializedAttachments = (payload.attachments || [])
    .filter((a) => a.status !== 'error')
    .map((a) => ({
      id: a.id,
      name: a.name,
      mimeType: a.mimeType,
      size: a.size,
      kind: a.kind,
      ...(a.base64 ? { base64: a.base64 } : {}),
      ...(a.textContent ? { textContent: a.textContent } : {}),
    }));

  let resp: Response;
  try {
    resp = await fetch('/api/ai/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        mode: payload.mode,
        prompt: payload.prompt,
        history: (payload.history || []).slice(-16),
        attachments: serializedAttachments,
        generateImage: Boolean(payload.generateImage),
        stream: true,
      }),
      signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return;
    }
    callbacks.onError?.({
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối tới Tami AI lúc này. Bạn vui lòng kiểm tra mạng và thử lại nhé.',
    });
    return;
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  // JSON error or fallback response (e.g., 429 Titanium lock, 503 unconfigured, 401 auth)
  if (!contentType.includes('text/event-stream')) {
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      if (data?.quota) callbacks.onQuota?.(data.quota as TamiAiQuotaSnapshot);
      callbacks.onError?.({
        code: String(data?.error || 'REQUEST_FAILED'),
        message: sanitizeUserFacingAiError(data?.message, data?.error),
        quota: data?.quota as TamiAiQuotaSnapshot | undefined,
        requestId: data?.requestId,
      });
      return;
    }

    if (data.quota) callbacks.onQuota?.(data.quota as TamiAiQuotaSnapshot);
    if (data.imageUrl) callbacks.onImage?.(String(data.imageUrl));
    if (data.text) callbacks.onDelta?.(String(data.text));
    callbacks.onDone?.({
      requestId: data.requestId,
      mode: data.mode || payload.mode,
      text: String(data.text || ''),
      imageUrl: data.imageUrl,
      quota: data.quota as TamiAiQuotaSnapshot,
    });
    return;
  }

  if (!resp.body) {
    callbacks.onError?.({
      code: 'EMPTY_STREAM',
      message: 'Không nhận được luồng phản hồi từ máy chủ Tami AI.',
    });
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedTerminal = false;
  let receivedDeltaText = '';

  const dispatchEvent = (rawEvent: string) => {
    const lines = rawEvent.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (!dataLines.length) return;
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    switch (eventName) {
      case 'meta':
        callbacks.onMeta?.({ requestId: parsed.requestId, mode: parsed.mode });
        break;
      case 'status':
        if (typeof parsed.label === 'string') callbacks.onStatus?.(parsed.label);
        break;
      case 'delta':
        if (typeof parsed.chunk === 'string') {
          receivedDeltaText += parsed.chunk;
          callbacks.onDelta?.(parsed.chunk);
        }
        break;
      case 'image':
        if (typeof parsed.imageUrl === 'string') callbacks.onImage?.(parsed.imageUrl);
        break;
      case 'quota':
        if (parsed.quota) callbacks.onQuota?.(parsed.quota as TamiAiQuotaSnapshot);
        break;
      case 'done':
        receivedTerminal = true;
        if (parsed.quota) callbacks.onQuota?.(parsed.quota as TamiAiQuotaSnapshot);
        callbacks.onDone?.({
          requestId: parsed.requestId,
          mode: parsed.mode || payload.mode,
          text: String(parsed.text || ''),
          imageUrl: parsed.imageUrl,
          attachmentReport: Array.isArray(parsed.attachmentReport)
            ? (parsed.attachmentReport as AttachmentReportItem[])
            : undefined,
          quota: parsed.quota as TamiAiQuotaSnapshot,
        });
        break;
      case 'error':
        receivedTerminal = true;
        if (parsed.quota) callbacks.onQuota?.(parsed.quota as TamiAiQuotaSnapshot);
        callbacks.onError?.({
          code: String(parsed.error || 'STREAM_ERROR'),
          message: sanitizeUserFacingAiError(parsed.message, parsed.error),
          quota: parsed.quota as TamiAiQuotaSnapshot | undefined,
          attachmentReport: Array.isArray(parsed.attachmentReport)
            ? (parsed.attachmentReport as AttachmentReportItem[])
            : undefined,
          requestId: parsed.requestId,
        });
        break;
      default:
        break;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let match = /\r?\n\r?\n/.exec(buffer);
      while (match) {
        const block = buffer.slice(0, match.index).trim();
        buffer = buffer.slice(match.index + match[0].length);
        if (block) dispatchEvent(block);
        match = /\r?\n\r?\n/.exec(buffer);
      }
    }
    const tail = buffer.trim();
    if (tail) dispatchEvent(tail);

    if (!receivedTerminal && !signal?.aborted) {
      // If deltas already arrived, finalize cleanly with accumulated text instead of throwing a false error
      if (receivedDeltaText.trim()) {
        callbacks.onDone?.({
          mode: payload.mode,
          text: receivedDeltaText,
          quota: undefined as unknown as TamiAiQuotaSnapshot,
        });
        return;
      }

      // Automatic single JSON fallback retry when proxy/gateway drops SSE stream early
      try {
        callbacks.onStatus?.('Đang thử kết nối ổn định hơn...');
        const fallbackResp = await fetch('/api/chat', {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify({
            mode: payload.mode,
            prompt: payload.prompt,
            history: payload.history || [],
            attachments: serializedAttachments,
            generateImage: Boolean(payload.generateImage),
            stream: false,
          }),
        });
        const fallbackData = await fallbackResp.json().catch(() => ({}));
        if (fallbackResp.ok && fallbackData?.ok && (fallbackData?.text || fallbackData?.imageUrl)) {
          if (fallbackData.quota) callbacks.onQuota?.(fallbackData.quota as TamiAiQuotaSnapshot);
          if (fallbackData.imageUrl) callbacks.onImage?.(String(fallbackData.imageUrl));
          if (fallbackData.text) callbacks.onDelta?.(String(fallbackData.text));
          callbacks.onDone?.({
            requestId: fallbackData.requestId,
            mode: fallbackData.mode || payload.mode,
            text: String(fallbackData.text || ''),
            imageUrl: fallbackData.imageUrl,
            quota: fallbackData.quota as TamiAiQuotaSnapshot,
          });
          return;
        }
        if (fallbackData?.quota) callbacks.onQuota?.(fallbackData.quota as TamiAiQuotaSnapshot);
        if (fallbackData?.message) {
          callbacks.onError?.({
            code: String(fallbackData.error || 'REQUEST_FAILED'),
            message: sanitizeUserFacingAiError(fallbackData.message, fallbackData.error),
            quota: fallbackData.quota as TamiAiQuotaSnapshot | undefined,
            requestId: fallbackData.requestId,
          });
          return;
        }
      } catch {
        // Fall through to STREAM_INCOMPLETE error
      }

      callbacks.onError?.({
        code: 'STREAM_INCOMPLETE',
        message: FRIENDLY_AI_BUSY_MESSAGE,
      });
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return;
    if (!receivedTerminal) {
      if (receivedDeltaText.trim()) {
        callbacks.onDone?.({
          mode: payload.mode,
          text: receivedDeltaText,
          quota: undefined as unknown as TamiAiQuotaSnapshot,
        });
        return;
      }
      callbacks.onError?.({
        code: 'STREAM_INTERRUPTED',
        message: 'Kết nối phản hồi bị gián đoạn. Bạn vui lòng thử lại sau giây lát nhé.',
      });
    }
  }
}

// =========================================================================
// ADMIN PROVIDER MANAGEMENT
// =========================================================================

export async function fetchAiProvidersAdmin(): Promise<
  { ok: true; data: AdminProvidersResponse } | { ok: false; error: string; status?: number }
> {
  try {
    const headers = await buildAuthHeaders();
    const resp = await fetch('/api/ai/providers', { method: 'GET', headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        status: resp.status,
        error: data?.message || data?.error || 'Không thể tải cấu hình kết nối API.',
      };
    }
    return { ok: true, data: data as AdminProvidersResponse };
  } catch {
    return { ok: false, error: 'Lỗi kết nối máy chủ khi tải cấu hình API.' };
  }
}

export async function saveAiProviderAdmin(payload: {
  provider: TamiAiProviderId;
  accountId?: string;
  apiToken?: string;
  apiKey?: string;
}): Promise<{ ok: true; data: AdminProvidersResponse } | { ok: false; error: string }> {
  try {
    const headers = await buildAuthHeaders();
    const resp = await fetch('/api/ai/providers/save', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.message || data?.error || 'Không thể lưu thông tin kết nối.',
      };
    }
    return { ok: true, data: data as AdminProvidersResponse };
  } catch {
    return { ok: false, error: 'Không thể gửi cấu hình tới backend.' };
  }
}

export async function testAiProviderAdmin(payload: {
  provider: TamiAiProviderId;
  accountId?: string;
  apiToken?: string;
  apiKey?: string;
}): Promise<
  | { ok: true; data: AdminProvidersResponse }
  | { ok: false; error: string; data?: AdminProvidersResponse }
> {
  try {
    const headers = await buildAuthHeaders();
    const resp = await fetch('/api/ai/providers/test', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.testResult?.error || data?.message || data?.error || 'Kiểm tra kết nối thất bại.',
        data: data?.providers ? (data as AdminProvidersResponse) : undefined,
      };
    }
    return { ok: true, data: data as AdminProvidersResponse };
  } catch {
    return { ok: false, error: 'Không thể kiểm tra kết nối API lúc này.' };
  }
}

export async function deleteAiProviderAdmin(
  provider: TamiAiProviderId
): Promise<{ ok: true; data: AdminProvidersResponse } | { ok: false; error: string }> {
  try {
    const headers = await buildAuthHeaders();
    const resp = await fetch('/api/ai/providers/delete', {
      method: 'POST',
      headers,
      body: JSON.stringify({ provider }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.message || data?.error || 'Không thể xóa kết nối.',
      };
    }
    return { ok: true, data: data as AdminProvidersResponse };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ để xóa key.' };
  }
}

// =========================================================================
// CROSS-DEVICE CONVERSATIONS HISTORY
// =========================================================================

export async function fetchAiConversations(): Promise<TamiAiConversation[]> {
  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) return [];
    const resp = await fetch('/api/ai/conversations', { method: 'GET', headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(data?.conversations)) return [];
    return data.conversations as TamiAiConversation[];
  } catch {
    return [];
  }
}

export async function saveAiConversation(payload: {
  id?: string;
  title: string;
  mode: TamiAiModeId;
  status: 'active' | 'completed';
  messages: TamiAiConversationMessage[];
  createdAtMs?: number;
}): Promise<TamiAiConversation | null> {
  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) return null;
    const resp = await fetch('/api/ai/conversations', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    return resp.ok && data?.conversation ? (data.conversation as TamiAiConversation) : null;
  } catch {
    return null;
  }
}

export async function renameAiConversation(
  id: string,
  title: string
): Promise<TamiAiConversation | null> {
  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) return null;
    const resp = await fetch('/api/ai/conversations/rename', {
      method: 'POST',
      headers,
      body: JSON.stringify({ id, title: title.trim() }),
    });
    const data = await resp.json().catch(() => ({}));
    return resp.ok && data?.conversation ? (data.conversation as TamiAiConversation) : null;
  } catch {
    return null;
  }
}

export async function deleteAiConversation(id: string): Promise<boolean> {
  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) return false;
    const resp = await fetch(`/api/ai/conversations?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Upload attachment to user-isolated Firebase Storage path (`ai_attachments/{uid}/{convId}/{fileId}`)
 * with real progress reporting (0–100%). Returns null URL cleanly if Storage is unavailable/denied.
 */
export async function uploadAiAttachmentToStorage(
  item: AiAttachmentItem,
  uid: string,
  convId: string,
  onProgress?: (pct: number) => void
): Promise<{ url: string; storagePath: string } | null> {
  if (!item.rawFile || !uid || !convId) return null;
  const safeName = item.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'file';
  const storagePath = `ai_attachments/${uid}/${convId}/${item.id}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  return new Promise((resolve) => {
    const task = uploadBytesResumable(storageRef, item.rawFile!, {
      contentType: item.mimeType || 'application/octet-stream',
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          onProgress?.(pct);
        }
      },
      () => {
        resolve(null);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve({ url, storagePath });
        } catch {
          resolve(null);
        }
      }
    );
  });
}

export type ConversationDateGroupKey = 'today' | 'yesterday' | 'week' | 'older';

export interface GroupedConversations {
  key: ConversationDateGroupKey;
  label: string;
  items: TamiAiConversation[];
}

export function groupConversationsByDate(
  conversations: TamiAiConversation[],
  nowMs = Date.now()
): GroupedConversations[] {
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOf7Days = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const buckets: Record<ConversationDateGroupKey, TamiAiConversation[]> = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  };

  const sorted = [...conversations].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));

  for (const conv of sorted) {
    const ts = conv.updatedAtMs || conv.createdAtMs || 0;
    if (ts >= startOfToday) {
      buckets.today.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.yesterday.push(conv);
    } else if (ts >= startOf7Days) {
      buckets.week.push(conv);
    } else {
      buckets.older.push(conv);
    }
  }

  const ordered: Array<{ key: ConversationDateGroupKey; label: string }> = [
    { key: 'today', label: 'Hôm nay' },
    { key: 'yesterday', label: 'Hôm qua' },
    { key: 'week', label: '7 ngày gần đây' },
    { key: 'older', label: 'Cũ hơn' },
  ];

  return ordered
    .filter((g) => buckets[g.key].length > 0)
    .map((g) => ({ key: g.key, label: g.label, items: buckets[g.key] }));
}

// =========================================================================
// TEXT-TO-SPEECH (Sweet Vietnamese Voices)
// =========================================================================

export type TamiTtsVoiceId = 'zephyr' | 'kore' | 'puck';

export interface TamiTtsVoiceOption {
  id: TamiTtsVoiceId;
  name: string;
  label: string;
  description: string;
  pitch: number;
  rate: number;
  sampleText: string;
}

export const TAMI_TTS_VOICES: readonly TamiTtsVoiceOption[] = [
  {
    id: 'zephyr',
    name: 'Mây Nhẹ',
    label: 'Ngọt ngào · Dịu dàng',
    description: 'Giọng nữ trẻ ấm áp, nhẹ nhàng và dễ nghe nhất',
    pitch: 1.07,
    rate: 0.96,
    sampleText: 'Xin chào bạn! Mình là Tami AI, rất vui được trò chuyện và lắng nghe bạn hôm nay.',
  },
  {
    id: 'kore',
    name: 'An Nhiên',
    label: 'Ấm áp · Truyền cảm',
    description: 'Giọng đọc sâu lắng, rõ ràng và giàu cảm xúc',
    pitch: 1.02,
    rate: 0.95,
    sampleText: 'Chào bạn nhé! Mình sẽ đọc lại nội dung này thật chậm rãi và dễ nghe cho bạn.',
  },
  {
    id: 'puck',
    name: 'Nắng Mai',
    label: 'Tươi sáng · Thân thiện',
    description: 'Giọng trẻ trung, năng động và gần gũi',
    pitch: 1.1,
    rate: 1.02,
    sampleText: 'Chào bạn! Có điều gì thú vị muốn cùng Tami khám phá hôm nay nào?',
  },
] as const;

export const TAMI_TTS_VOICE_STORAGE_KEY = 'tami_ai_tts_voice';

export function cleanTextForSpeech(markdown: string): string {
  return (markdown || '')
    .replace(/```[\s\S]*?```/g, ' đoạn mã. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' liên kết ')
    .replace(/[*_~#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3200);
}

export async function synthesizeTamiSpeech(
  text: string,
  voice: TamiTtsVoiceId,
  signal?: AbortSignal
): Promise<
  { ok: true; audioUrl: string; mimeType: string } | { ok: false; error: string; status?: number }
> {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) {
    return { ok: false, error: 'Không có nội dung văn bản để đọc.' };
  }

  try {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) {
      return { ok: false, error: 'Vui lòng đăng nhập để sử dụng giọng đọc AI.' };
    }
    const resp = await fetch('/api/ai/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: cleaned, voice }),
      signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok || !data?.audioBase64) {
      return {
        ok: false,
        status: resp.status,
        error: String(data?.message || data?.error || 'Không thể tạo giọng đọc AI lúc này.'),
      };
    }

    const mimeType = String(data.mimeType || 'audio/wav');
    const binary = atob(String(data.audioBase64));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    const audioUrl = URL.createObjectURL(blob);
    return { ok: true, audioUrl, mimeType };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, error: 'ABORTED' };
    }
    return { ok: false, error: 'Không thể kết nối dịch vụ đọc giọng nói.' };
  }
}

export function pickSweetVietnameseBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  const viVoices = voices.filter((v) => /vi(-|_)?vn|vietnamese|tiếng việt/i.test(`${v.lang} ${v.name}`));
  if (viVoices.length === 0) return null;

  // Prefer natural/female Vietnamese voices when available
  const preferredOrder = [/hoai\s*my/i, /linh/i, /google.*tiếng việt|google.*vi/i, /female|nữ/i, /natural|neural/i];
  for (const pattern of preferredOrder) {
    const match = viVoices.find((v) => pattern.test(v.name));
    if (match) return match;
  }
  return viVoices[0] || null;
}

export function speakWithBrowserFallback(
  text: string,
  voiceId: TamiTtsVoiceId,
  callbacks: { onEnd?: () => void; onError?: () => void }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks.onError?.();
    return false;
  }
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) {
    callbacks.onError?.();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const option = TAMI_TTS_VOICES.find((v) => v.id === voiceId) || TAMI_TTS_VOICES[0];
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'vi-VN';
    const picked = pickSweetVietnameseBrowserVoice();
    if (picked) utterance.voice = picked;
    utterance.rate = option.rate;
    utterance.pitch = option.pitch;
    utterance.onend = () => callbacks.onEnd?.();
    utterance.onerror = () => callbacks.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    callbacks.onError?.();
    return false;
  }
}

