import { TAMI_AI_MODELS } from '../../../shared/tamiAiConfig.js';
import {
  AiProviderError,
  consumeOpenAiCompatibleSse,
  createCombinedAbortSignal,
  extractOpenAiTextContent,
  sanitizeTamiIdentity,
  type ProviderCallParams,
  type ProviderCallResult,
  type ProviderHealthTestResult,
} from './types.js';

export interface GroqCredentials {
  apiKey: string;
}

const DEFAULT_TIMEOUT_MS = 18_000;
const BASE_URL = 'https://api.groq.com/openai/v1';

function extractErrorMsg(data: any, fallbackStatus: number): string {
  if (typeof data?.error?.message === 'string' && data.error.message) {
    return data.error.message;
  }
  if (typeof data?.error === 'string' && data.error) {
    return data.error;
  }
  return `GroqCloud HTTP ${fallbackStatus}`;
}

export async function callGroqChat(
  creds: GroqCredentials,
  params: ProviderCallParams
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const apiKey = creds.apiKey.trim();

  if (!apiKey) {
    throw new AiProviderError({
      provider: 'groq',
      model: params.model,
      status: 503,
      retryable: false,
      code: 'GROQ_NOT_CONFIGURED',
      message: 'Thiếu GROQ_API_KEY.',
    });
  }

  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    params.signal
  );

  try {
    const useStream = Boolean(params.stream && params.onDelta);
    const isGptOss = params.model.toLowerCase().includes('gpt-oss');
    const requestedMax = params.maxTokens ?? 2048;
    const maxTokens = isGptOss && params.reasoningEffort === 'high' ? Math.max(requestedMax, 2400) : requestedMax;

    const doFetch = async (withReasoningEffort: boolean) => {
      const body: Record<string, unknown> = {
        model: params.model,
        messages: params.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        max_tokens: maxTokens,
        temperature: typeof params.temperature === 'number' ? params.temperature : 0.6,
        stream: useStream,
      };
      if (withReasoningEffort && isGptOss) {
        body.reasoning_effort = params.reasoningEffort || 'low';
      }
      return fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
      });
    };

    let res = await doFetch(true);
    if (res.status === 400 && isGptOss) {
      const preview = await res.clone().text().catch(() => '');
      if (/reasoning_effort|unsupported|unknown/i.test(preview)) {
        res = await doFetch(false);
      }
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new AiProviderError({
        provider: 'groq',
        model: params.model,
        status: res.status,
        message: extractErrorMsg(errJson, res.status),
      });
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (useStream && params.onDelta && contentType.includes('text/event-stream')) {
      const streamed = await consumeOpenAiCompatibleSse(res, params.onDelta);
      if (!streamed.text.trim()) {
        throw new AiProviderError({
          provider: 'groq',
          model: params.model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Phản hồi rỗng từ mô hình tốc độ cao.',
        });
      }
      return {
        provider: 'groq',
        model: params.model,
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
        provider: 'groq',
        model: params.model,
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'Không nhận được nội dung văn bản từ mô hình.',
      });
    }

    if (params.onDelta) {
      params.onDelta(text);
    }

    return {
      provider: 'groq',
      model: params.model,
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
    throw new AiProviderError({
      provider: 'groq',
      model: params.model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'GROQ_TIMEOUT' : 'GROQ_NETWORK_ERROR',
      message: isAbort
        ? 'GroqCloud quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến GroqCloud.',
    });
  } finally {
    cleanup();
  }
}

export async function testGroqConnection(
  creds: GroqCredentials
): Promise<ProviderHealthTestResult> {
  const startMs = Date.now();
  const checkedAtMs = Date.now();
  const apiKey = creds.apiKey.trim();

  if (!apiKey) {
    return {
      provider: 'groq',
      ok: false,
      latencyMs: 0,
      availableModels: [],
      matchedConfiguredModels: [],
      error: 'Vui lòng nhập GroqCloud API Key.',
      checkedAtMs,
    };
  }

  const { signal, cleanup } = createCombinedAbortSignal(15_000);
  try {
    const res = await fetch(`${BASE_URL}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
    });

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (!res.ok) {
      return {
        provider: 'groq',
        ok: false,
        latencyMs: Date.now() - startMs,
        availableModels: [],
        matchedConfiguredModels: [],
        error: extractErrorMsg(data, res.status),
        checkedAtMs,
      };
    }

    const rows = Array.isArray(data?.data) ? data.data : [];
    const availableModels = rows
      .map((m: any) => String(m?.id || '').trim())
      .filter(Boolean);

    const desiredModels = TAMI_AI_MODELS.groq.map((m) => m.model);
    const availableSet = new Set(availableModels.map((m) => m.toLowerCase()));
    const matchedConfiguredModels = desiredModels.filter((m) =>
      availableSet.has(m.toLowerCase())
    );

    const rateLimitRequests = res.headers.get('x-ratelimit-remaining-requests');
    const rateLimitTokens = res.headers.get('x-ratelimit-remaining-tokens');

    return {
      provider: 'groq',
      ok: true,
      latencyMs: Date.now() - startMs,
      availableModels: availableModels.slice(0, 60),
      matchedConfiguredModels,
      quotaInfo: {
        remainingRequests: rateLimitRequests ? Number(rateLimitRequests) : null,
        remainingTokens: rateLimitTokens ? Number(rateLimitTokens) : null,
        totalModelsListed: availableModels.length,
      },
      checkedAtMs,
    };
  } catch (err: any) {
    return {
      provider: 'groq',
      ok: false,
      latencyMs: Date.now() - startMs,
      availableModels: [],
      matchedConfiguredModels: [],
      error: err?.message || 'Không thể kết nối tới GroqCloud API.',
      checkedAtMs,
    };
  } finally {
    cleanup();
  }
}
