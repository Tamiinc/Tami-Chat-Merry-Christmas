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
const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';

const deepSeekModelCooldowns = new Map<string, number>();

export function getConfiguredDeepSeekModel(): string {
  return process.env.SILVER_MODEL?.trim() || 'deepseek-chat';
}

export function isDeepSeekConfigured(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY?.trim());
}

export function isDeepSeekModelOnCooldown(model: string = getConfiguredDeepSeekModel()): boolean {
  const until = deepSeekModelCooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    deepSeekModelCooldowns.delete(model);
    return false;
  }
  return true;
}

export function recordDeepSeekError(model: string, status?: number): void {
  const now = Date.now();
  if (status === 429 || status === 402) {
    deepSeekModelCooldowns.set(model, now + 90_000);
  } else if (status === 401 || status === 403 || status === 404) {
    deepSeekModelCooldowns.set(model, now + 240_000);
  } else if (!status || status >= 500 || status === 408) {
    deepSeekModelCooldowns.set(model, now + 25_000);
  }
}

export function resetDeepSeekCooldownsForTesting(): void {
  deepSeekModelCooldowns.clear();
}

function normalizeBaseUrl(raw?: string): string {
  const clean = (raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return clean.endsWith('/v1') ? clean : `${clean}/v1`;
}

export async function callDeepSeekChat(
  params: Omit<ProviderCallParams, 'model'> & { model?: string }
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() || '';
  const model = (params.model || getConfiguredDeepSeekModel()).trim();

  if (!apiKey) {
    throw new AiProviderError({
      provider: 'deepseek',
      model,
      status: 503,
      retryable: false,
      code: 'DEEPSEEK_NOT_CONFIGURED',
      message: 'Thiếu DEEPSEEK_API_KEY.',
    });
  }

  const baseUrl = normalizeBaseUrl(process.env.DEEPSEEK_BASE_URL);
  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    params.signal
  );

  try {
    const useStream = Boolean(params.stream && params.onDelta);
    const body: Record<string, unknown> = {
      model,
      messages: params.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      max_tokens: Math.max(params.maxTokens ?? 3200, 1800),
      stream: useStream,
    };

    if (!model.toLowerCase().includes('reasoner') && typeof params.temperature === 'number') {
      body.temperature = params.temperature;
    }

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
        `DeepSeek HTTP ${res.status}`;
      recordDeepSeekError(model, res.status);
      throw new AiProviderError({
        provider: 'deepseek',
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
          provider: 'deepseek',
          model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Không nhận được nội dung văn bản từ mô hình.',
        });
      }
      return {
        provider: 'deepseek',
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
        provider: 'deepseek',
        model,
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'Không nhận được nội dung văn bản từ mô hình.',
      });
    }

    if (params.onDelta) {
      params.onDelta(text);
    }

    return {
      provider: 'deepseek',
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
    recordDeepSeekError(model, isAbort ? 504 : 502);
    throw new AiProviderError({
      provider: 'deepseek',
      model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'DEEPSEEK_TIMEOUT' : 'DEEPSEEK_NETWORK_ERROR',
      message: isAbort
        ? 'DeepSeek quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến DeepSeek.',
    });
  } finally {
    cleanup();
  }
}
