import {
  AiProviderError,
  consumeOpenAiCompatibleSse,
  createCombinedAbortSignal,
  extractOpenAiTextContent,
  sanitizeTamiIdentity,
  type ProviderCallParams,
  type ProviderCallResult,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 24_000;
const DEFAULT_BASE_URL = 'https://api.x.ai/v1';

const xaiCooldowns = new Map<string, number>();

export function getConfiguredXaiBackupModel(): string {
  return process.env.RADON_BACKUP_MODEL?.trim() || 'grok-4';
}

export function isXaiGrokConfigured(): boolean {
  return Boolean(process.env.XAI_API_KEY?.trim() && getConfiguredXaiBackupModel());
}

export function isXaiGrokOnCooldown(model: string = getConfiguredXaiBackupModel()): boolean {
  const until = xaiCooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    xaiCooldowns.delete(model);
    return false;
  }
  return true;
}

export function recordXaiGrokError(model: string, status?: number): void {
  const now = Date.now();
  if (status === 429 || status === 402) {
    xaiCooldowns.set(model, now + 90_000);
  } else if (status === 401 || status === 403 || status === 404) {
    xaiCooldowns.set(model, now + 240_000);
  } else if (!status || status >= 500 || status === 408) {
    xaiCooldowns.set(model, now + 25_000);
  }
}

export function clearXaiGrokCooldown(model: string): void {
  xaiCooldowns.delete(model);
}

export function resetXaiGrokCooldownsForTesting(): void {
  xaiCooldowns.clear();
}

function normalizeBaseUrl(raw?: string): string {
  const clean = (raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return clean.endsWith('/v1') ? clean : `${clean}/v1`;
}

export async function callXaiGrokChat(
  params: Omit<ProviderCallParams, 'model'> & { model?: string }
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const apiKey = process.env.XAI_API_KEY?.trim() || '';
  const model = (params.model || getConfiguredXaiBackupModel()).trim();

  if (!apiKey) {
    throw new AiProviderError({
      provider: 'xai',
      model,
      status: 503,
      retryable: false,
      code: 'XAI_NOT_CONFIGURED',
      message: 'Thiếu XAI_API_KEY.',
    });
  }

  const baseUrl = normalizeBaseUrl(process.env.XAI_BASE_URL);
  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    params.signal
  );

  try {
    const formattedMessages = params.messages.map((msg, idx) => {
      const isLastUser =
        msg.role === 'user' &&
        idx === params.messages.length - 1 &&
        Boolean(params.images && params.images.length > 0);

      if (isLastUser && params.images && params.images.length > 0) {
        const parts: Array<Record<string, unknown>> = [
          { type: 'text', text: msg.content || 'Phân tích hình ảnh đính kèm.' },
          ...params.images.slice(0, 4).map((img) => ({
            type: 'image_url',
            image_url: {
              url: `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}`,
            },
          })),
        ];
        return { role: msg.role, content: parts };
      }
      return { role: msg.role, content: msg.content };
    });

    const useStream = Boolean(params.stream && params.onDelta);
    const body: Record<string, unknown> = {
      model,
      messages: formattedMessages,
      max_tokens: Math.max(params.maxTokens ?? 4096, 2048),
      temperature: typeof params.temperature === 'number' ? params.temperature : 0.3,
      stream: useStream,
    };

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as Record<string, any> | null;
      const msg =
        errJson?.error?.message ||
        errJson?.message ||
        `xAI Grok HTTP ${res.status}`;
      recordXaiGrokError(model, res.status);
      throw new AiProviderError({
        provider: 'xai',
        model,
        status: res.status,
        message: String(msg),
      });
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (useStream && params.onDelta && contentType.includes('text/event-stream')) {
      const streamed = await consumeOpenAiCompatibleSse(res, params.onDelta);
      if (!streamed.text.trim()) {
        throw new AiProviderError({
          provider: 'xai',
          model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Không nhận được nội dung văn bản từ mô hình.',
        });
      }
      clearXaiGrokCooldown(model);
      return {
        provider: 'xai',
        model,
        text: streamed.text,
        latencyMs: Date.now() - startMs,
        usage: streamed.usage,
      };
    }

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    const rawText = extractOpenAiTextContent(data?.choices?.[0]?.message?.content);
    const text = sanitizeTamiIdentity(rawText);

    if (!text.trim()) {
      throw new AiProviderError({
        provider: 'xai',
        model,
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'Không nhận được nội dung văn bản từ mô hình.',
      });
    }

    clearXaiGrokCooldown(model);
    if (params.onDelta) {
      params.onDelta(text);
    }

    return {
      provider: 'xai',
      model,
      text,
      latencyMs: Date.now() - startMs,
      usage: data?.usage
        ? {
            promptTokens: Number(data.usage.prompt_tokens) || undefined,
            completionTokens: Number(data.usage.completion_tokens) || undefined,
            totalTokens: Number(data.usage.total_tokens) || undefined,
          }
        : undefined,
    };
  } catch (err: any) {
    if (err instanceof AiProviderError) throw err;
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').includes('TIMEOUT_');
    recordXaiGrokError(model, isAbort ? 504 : 502);
    throw new AiProviderError({
      provider: 'xai',
      model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'XAI_TIMEOUT' : 'XAI_NETWORK_ERROR',
      message: isAbort
        ? 'xAI Grok quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến xAI Grok.',
    });
  } finally {
    cleanup();
  }
}
