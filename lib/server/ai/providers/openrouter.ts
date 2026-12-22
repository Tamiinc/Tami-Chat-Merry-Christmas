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

export interface OpenRouterCredentials {
  apiKey: string;
}

const DEFAULT_TIMEOUT_MS = 22_000;
const BASE_URL = 'https://openrouter.ai/api/v1';

function extractErrorMsg(data: any, fallbackStatus: number): string {
  if (typeof data?.error?.message === 'string' && data.error.message) {
    return data.error.message;
  }
  if (typeof data?.error === 'string' && data.error) {
    return data.error;
  }
  return `OpenRouter HTTP ${fallbackStatus}`;
}

export async function callOpenRouterChat(
  creds: OpenRouterCredentials,
  params: ProviderCallParams
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const apiKey = creds.apiKey.trim();

  if (!apiKey) {
    throw new AiProviderError({
      provider: 'openrouter',
      model: params.model,
      status: 503,
      retryable: false,
      code: 'OPENROUTER_NOT_CONFIGURED',
      message: 'Thiếu OPENROUTER_API_KEY.',
    });
  }

  const appUrl = (process.env.APP_URL || 'https://tami-chat.vercel.app').trim();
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
          ...params.images.map((img) => ({
            type: 'image_url',
            image_url: {
              url: `data:${img.mimeType};base64,${img.base64}`,
            },
          })),
        ];
        return { role: msg.role, content: parts };
      }
      return { role: msg.role, content: msg.content };
    });

    const useStream = Boolean(params.stream && params.onDelta);
    const maxTokens = Math.max(params.maxTokens ?? 2400, 1800);

    const doFetch = async (includeReasoningConfig: boolean) => {
      const body: Record<string, unknown> = {
        model: params.model,
        messages: formattedMessages,
        max_tokens: maxTokens,
        temperature: typeof params.temperature === 'number' ? params.temperature : 0.6,
        stream: useStream,
      };
      if (includeReasoningConfig) {
        body.reasoning = {
          effort: params.reasoningEffort || 'low',
          exclude: true,
        };
      }
      return fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': appUrl,
          'X-Title': 'Tami Chat',
        },
        body: JSON.stringify(body),
        signal,
      });
    };

    let res = await doFetch(true);
    if (res.status === 400) {
      const preview = await res.clone().text().catch(() => '');
      if (/reasoning|effort|exclude|unsupported/i.test(preview)) {
        res = await doFetch(false);
      }
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new AiProviderError({
        provider: 'openrouter',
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
          provider: 'openrouter',
          model: params.model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Không nhận được nội dung văn bản từ mô hình.',
        });
      }
      return {
        provider: 'openrouter',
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
        provider: 'openrouter',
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
      provider: 'openrouter',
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
      provider: 'openrouter',
      model: params.model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'OPENROUTER_TIMEOUT' : 'OPENROUTER_NETWORK_ERROR',
      message: isAbort
        ? 'OpenRouter quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến OpenRouter.',
    });
  } finally {
    cleanup();
  }
}

export async function testOpenRouterConnection(
  creds: OpenRouterCredentials
): Promise<ProviderHealthTestResult> {
  const startMs = Date.now();
  const checkedAtMs = Date.now();
  const apiKey = creds.apiKey.trim();

  if (!apiKey) {
    return {
      provider: 'openrouter',
      ok: false,
      latencyMs: 0,
      availableModels: [],
      matchedConfiguredModels: [],
      error: 'Vui lòng nhập OpenRouter API Key.',
      checkedAtMs,
    };
  }

  const { signal, cleanup } = createCombinedAbortSignal(15_000);
  try {
    const keyRes = await fetch(`${BASE_URL}/auth/key`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    const keyData = (await keyRes.json().catch(() => null)) as Record<string, any> | null;
    if (!keyRes.ok) {
      return {
        provider: 'openrouter',
        ok: false,
        latencyMs: Date.now() - startMs,
        availableModels: [],
        matchedConfiguredModels: [],
        error: extractErrorMsg(keyData, keyRes.status),
        checkedAtMs,
      };
    }

    let availableModels: string[] = [];
    try {
      const modelsRes = await fetch(`${BASE_URL}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal,
      });
      if (modelsRes.ok) {
        const modelsData = (await modelsRes.json().catch(() => null)) as Record<string, any> | null;
        const rows = Array.isArray(modelsData?.data) ? modelsData.data : [];
        availableModels = rows
          .map((m: any) => String(m?.id || '').trim())
          .filter(Boolean);
      }
    } catch {
      // Non-fatal; key auth already verified
    }

    const desiredModels = TAMI_AI_MODELS.openrouter.map((m) => m.model);
    const availableSet = new Set(availableModels.map((m) => m.toLowerCase()));
    const matchedConfiguredModels = desiredModels.filter((m) =>
      availableSet.has(m.toLowerCase())
    );

    const freeModelsSample = availableModels.filter((m) => m.endsWith(':free')).slice(0, 40);

    return {
      provider: 'openrouter',
      ok: true,
      latencyMs: Date.now() - startMs,
      availableModels: freeModelsSample.length > 0 ? freeModelsSample : availableModels.slice(0, 40),
      matchedConfiguredModels,
      quotaInfo: {
        label: keyData?.data?.label ?? null,
        usage: keyData?.data?.usage ?? null,
        limit: keyData?.data?.limit ?? null,
        limitRemaining: keyData?.data?.limit_remaining ?? null,
        isFreeTier: keyData?.data?.is_free_tier ?? null,
      },
      checkedAtMs,
    };
  } catch (err: any) {
    return {
      provider: 'openrouter',
      ok: false,
      latencyMs: Date.now() - startMs,
      availableModels: [],
      matchedConfiguredModels: [],
      error: err?.message || 'Không thể kết nối tới OpenRouter API.',
      checkedAtMs,
    };
  } finally {
    cleanup();
  }
}
