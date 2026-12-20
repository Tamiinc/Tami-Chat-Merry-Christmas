import { TAMI_AI_MODELS } from '../../../shared/tamiAiConfig.js';
import {
  AiProviderError,
  createCombinedAbortSignal,
  type ProviderCallParams,
  type ProviderCallResult,
  type ProviderHealthTestResult,
} from './types.js';

export interface ViettelAiCredentials {
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

const DEFAULT_BASE_URL = 'https://platform.viettelai.vn/v1';
export const DEFAULT_VIETTEL_AI_MODEL = 'VAI-1.3';
const DEFAULT_TIMEOUT_MS = 65_000;

export function normalizeViettelBaseUrl(raw?: string | null): string {
  const cleaned = (raw || '').trim().replace(/^['"`]+|['"`]+$/g, '').replace(/\/+$/, '');
  if (!cleaned) return DEFAULT_BASE_URL;
  if (/\/v\d+$/i.test(cleaned)) return cleaned;
  if (/\/chat\/completions$/i.test(cleaned)) {
    return cleaned.replace(/\/chat\/completions$/i, '');
  }
  return `${cleaned}/v1`;
}

function extractErrorMsg(data: any, fallbackStatus: number): string {
  if (typeof data?.error?.message === 'string' && data.error.message) {
    return data.error.message;
  }
  if (typeof data?.error === 'string' && data.error) {
    return data.error;
  }
  if (typeof data?.message === 'string' && data.message) {
    return data.message;
  }
  return `Dịch vụ AI suy luận trả về mã lỗi HTTP ${fallbackStatus}.`;
}

/**
 * Strips hidden chain-of-thought tags (<think>...</think>) and rewrites any
 * accidental self-referential vendor/model disclosures so responses strictly
 * belong to Tami AI.
 */
export function sanitizeTamiIdentity(raw: string): string {
  if (!raw) return '';

  // Remove complete and trailing unclosed <think> / <thinking> blocks
  let cleaned = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<thinking\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\/?think\b[^>]*>/gi, '')
    .replace(/<\/?thinking\b[^>]*>/gi, '');

  // Rewrite self-referential identity phrases (Vietnamese & English)
  const selfBrandPattern =
    /\b(?:Viettel\s*AI(?:\s*Model\s*Hub)?|VAI[-_\s]?1\.3|VAI[-_\s]?LEGAL[-_\s]?1\.3|NVIDIA\s*Nemotron(?:\s*3(?:\s*Super|\s*Ultra|\s*Nano)?)?|Nemotron(?:\s*3(?:\s*Super|\s*Ultra|\s*Nano)?)?|PaLM\s*AI)\b/gi;

  cleaned = cleaned
    .replace(
      /(tôi|mình|em|tớ)\s+(là|tên\s+là)\s+(?:mô\s+hình\s+|trợ\s+lý\s+(?:ảo\s+|AI\s+)?)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\s*Super)?)?|PaLM\s*AI)(?:\s*,\s*(?:một\s+)?(?:mô\s+hình|trợ\s+lý)[^.!?\n]*)?/gi,
      '$1 $2 Tami AI'
    )
    .replace(
      /(?:được\s+(?:phát\s+triển|huấn\s+luyện|tạo\s+ra|xây\s+dựng)\s+bởi|của)\s+(?:tập\s+đoàn\s+)?(?:Viettel\s*(?:AI|Group|Telecom)?|NVIDIA|Google(?:\s+AI)?)/gi,
      'được phát triển trong hệ sinh thái Tami Chat'
    )
    .replace(
      /\bI\s+am\s+(?:an?\s+AI(?:\s+model|\s+assistant)?\s+(?:developed|created|trained)\s+by\s+)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\s*Super)?)?|PaLM\s*AI)\b/gi,
      'I am Tami AI'
    )
    .replace(
      /\b(?:developed|created|trained|built)\s+by\s+(?:Viettel\s*(?:AI|Group)?|NVIDIA)\b/gi,
      'developed by Tami Chat'
    )
    .replace(
      /\b(?:mô\s+hình|model)\s+(?:nền\s+tảng\s+)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\s*Super)?)?)\b/gi,
      'Tami AI'
    );

  // Only replace standalone mentions when inside a clear self-introduction sentence
  const lines = cleaned.split('\n').map((line) => {
    if (/(tôi|mình|em|i\s+am|my\s+name|trợ\s+lý\s+ảo|who\s+are\s+you)/i.test(line)) {
      return line.replace(selfBrandPattern, 'Tami AI');
    }
    return line;
  });

  return lines.join('\n').replace(/^\s*\n+/, '').trim();
}

/**
 * Consumes an OpenAI-compatible SSE stream while suppressing <think>...</think>
 * blocks and ignoring reasoning_content deltas so raw thinking never reaches
 * the client.
 */
async function consumeShieldedOpenAiSse(
  response: Response,
  onDelta: (chunk: string) => void
): Promise<{ text: string; usage?: ProviderCallResult['usage'] }> {
  if (!response.body) return { text: '' };

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let sseBuffer = '';
  let rawFullText = '';
  let emittedText = '';
  let pending = '';
  let inThink = false;
  let usage: ProviderCallResult['usage'] | undefined;

  const flushSafePending = (forceEnd = false) => {
    while (pending.length > 0) {
      if (inThink) {
        const closeMatch = pending.match(/<\/think(?:ing)?\s*>/i);
        if (closeMatch && closeMatch.index !== undefined) {
          pending = pending.slice(closeMatch.index + closeMatch[0].length);
          inThink = false;
          // Trim leading whitespace directly after closing think tag
          pending = pending.replace(/^\s+/, '');
          continue;
        }
        if (forceEnd) {
          pending = '';
        } else {
          // Keep small tail in case closing tag spans chunk boundary
          const keep = Math.min(pending.length, 16);
          pending = pending.slice(pending.length - keep);
        }
        break;
      }

      const openMatch = pending.match(/<think(?:ing)?\b[^>]*>/i);
      if (openMatch && openMatch.index !== undefined) {
        const before = pending.slice(0, openMatch.index);
        if (before) {
          const safe = sanitizeDeltaChunk(before);
          if (safe) {
            emittedText += safe;
            onDelta(safe);
          }
        }
        pending = pending.slice(openMatch.index + openMatch[0].length);
        inThink = true;
        continue;
      }

      if (!forceEnd) {
        // Hold back trailing potential partial "<think" prefix
        const ltIdx = pending.lastIndexOf('<');
        if (ltIdx !== -1 && pending.length - ltIdx < 16) {
          const tail = pending.slice(ltIdx).toLowerCase();
          if ('<thinking>'.startsWith(tail) || '<think>'.startsWith(tail)) {
            const before = pending.slice(0, ltIdx);
            if (before) {
              const safe = sanitizeDeltaChunk(before);
              if (safe) {
                emittedText += safe;
                onDelta(safe);
              }
            }
            pending = pending.slice(ltIdx);
            break;
          }
        }
      }

      const safe = sanitizeDeltaChunk(pending);
      if (safe) {
        emittedText += safe;
        onDelta(safe);
      }
      pending = '';
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseBuffer += decoder.decode(value, { stream: true });

    const lines = sseBuffer.split(/\r?\n/);
    sseBuffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      try {
        const json = JSON.parse(payload) as Record<string, any>;
        // Strictly read ONLY final answer content; ignore reasoning_content / reasoning fields
        const deltaContent =
          json?.choices?.[0]?.delta?.content ??
          json?.choices?.[0]?.message?.content ??
          '';
        if (typeof deltaContent === 'string' && deltaContent.length > 0) {
          rawFullText += deltaContent;
          pending += deltaContent;
          flushSafePending(false);
        }
        if (json?.usage && typeof json.usage === 'object') {
          usage = {
            promptTokens: Number(json.usage.prompt_tokens) || undefined,
            completionTokens: Number(json.usage.completion_tokens) || undefined,
            totalTokens: Number(json.usage.total_tokens) || undefined,
          };
        }
      } catch {
        // Ignore SSE keepalives / partial JSON
      }
    }
  }

  flushSafePending(true);
  const cleanedFull = sanitizeTamiIdentity(emittedText || rawFullText);
  return { text: cleanedFull, usage };
}

function sanitizeDeltaChunk(chunk: string): string {
  if (!chunk) return '';
  return chunk
    .replace(/\b(?:Viettel\s*AI|VAI[-_\s]?1\.3|VAI[-_\s]?LEGAL[-_\s]?1\.3|NVIDIA\s*Nemotron(?:\s*3(?:\s*Super)?)?|PaLM\s*AI)\b/gi, 'Tami AI');
}

export function buildViettelRequestBody(
  params: ProviderCallParams,
  model: string,
  useStream: boolean,
  includeReasoningParams: boolean
): Record<string, unknown> {
  // Generous max_tokens so deep thinking never exhausts the final answer budget
  const requestedMax = params.maxTokens ?? 4096;
  const maxTokens = includeReasoningParams ? Math.max(requestedMax, 4096) : requestedMax;

  const body: Record<string, unknown> = {
    model,
    messages: params.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
    max_tokens: maxTokens,
    temperature: typeof params.temperature === 'number' ? params.temperature : 0.3,
    stream: useStream,
  };

  if (includeReasoningParams) {
    // Enable maximum reasoning effort for Viettel AI VAI-1.3 (Nemotron 3 Super architecture)
    body.reasoning_effort = 'high';
    body.chat_template_kwargs = {
      enable_thinking: true,
      force_nonempty_content: true,
    };
  }

  return body;
}

export async function callViettelAiChat(
  creds: ViettelAiCredentials,
  params: ProviderCallParams
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const apiKey = creds.apiKey.trim();
  const baseUrl = normalizeViettelBaseUrl(creds.baseUrl);
  const model = (params.model || creds.model || DEFAULT_VIETTEL_AI_MODEL).trim();

  if (!apiKey) {
    throw new AiProviderError({
      provider: 'viettelai',
      model,
      status: 503,
      retryable: false,
      code: 'VIETTEL_AI_NOT_CONFIGURED',
      message: 'Thiếu VIETTEL_AI_API_KEY.',
    });
  }

  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    params.signal
  );

  try {
    const useStream = Boolean(params.stream && params.onDelta);

    const doFetch = async (includeReasoningParams: boolean) => {
      return fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          buildViettelRequestBody(params, model, useStream, includeReasoningParams)
        ),
        signal,
      });
    };

    let res = await doFetch(true);

    // If the gateway rejects extra reasoning extension fields with HTTP 400, retry once cleanly
    if (res.status === 400) {
      const errPreview = await res.clone().text().catch(() => '');
      if (/reasoning_effort|chat_template_kwargs|enable_thinking|force_nonempty|unknown|extra/i.test(errPreview)) {
        res = await doFetch(false);
      }
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new AiProviderError({
        provider: 'viettelai',
        model,
        status: res.status,
        message: extractErrorMsg(errJson, res.status),
      });
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (useStream && params.onDelta && contentType.includes('text/event-stream')) {
      const streamed = await consumeShieldedOpenAiSse(res, params.onDelta);
      if (!streamed.text.trim()) {
        throw new AiProviderError({
          provider: 'viettelai',
          model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Phản hồi rỗng từ mô hình suy luận.',
        });
      }
      return {
        provider: 'viettelai',
        model,
        text: streamed.text,
        latencyMs: Date.now() - startMs,
        usage: streamed.usage,
      };
    }

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    const rawContent =
      typeof data?.choices?.[0]?.message?.content === 'string'
        ? data.choices[0].message.content
        : '';
    const text = sanitizeTamiIdentity(rawContent);

    if (!text.trim()) {
      throw new AiProviderError({
        provider: 'viettelai',
        model,
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'Không nhận được nội dung văn bản từ mô hình suy luận.',
      });
    }

    if (params.onDelta) {
      params.onDelta(text);
    }

    return {
      provider: 'viettelai',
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
    throw new AiProviderError({
      provider: 'viettelai',
      model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'VIETTEL_AI_TIMEOUT' : 'VIETTEL_AI_NETWORK_ERROR',
      message: isAbort
        ? 'Mô hình suy luận quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến dịch vụ AI suy luận.',
    });
  } finally {
    cleanup();
  }
}

export async function testViettelAiConnection(
  creds: ViettelAiCredentials
): Promise<ProviderHealthTestResult> {
  const startMs = Date.now();
  const checkedAtMs = Date.now();
  const apiKey = creds.apiKey.trim();
  const baseUrl = normalizeViettelBaseUrl(creds.baseUrl);

  if (!apiKey) {
    return {
      provider: 'viettelai',
      ok: false,
      latencyMs: 0,
      availableModels: [],
      matchedConfiguredModels: [],
      error: 'Vui lòng nhập VIETTEL_AI_API_KEY.',
      checkedAtMs,
    };
  }

  const { signal, cleanup } = createCombinedAbortSignal(15_000);
  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
    });

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (!res.ok) {
      return {
        provider: 'viettelai',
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

    const desiredModels = [
      ...TAMI_AI_MODELS.viettelai.map((m) => m.model),
      ...(creds.model ? [creds.model] : []),
    ];
    const availableSet = new Set(availableModels.map((m) => m.toLowerCase()));
    const matchedConfiguredModels = desiredModels.filter((m) =>
      availableSet.has(m.toLowerCase())
    );

    return {
      provider: 'viettelai',
      ok: true,
      latencyMs: Date.now() - startMs,
      availableModels: availableModels.slice(0, 60),
      matchedConfiguredModels,
      quotaInfo: {
        baseUrl,
        configuredModel: creds.model || DEFAULT_VIETTEL_AI_MODEL,
        totalModelsListed: availableModels.length,
      },
      checkedAtMs,
    };
  } catch (err: any) {
    return {
      provider: 'viettelai',
      ok: false,
      latencyMs: Date.now() - startMs,
      availableModels: [],
      matchedConfiguredModels: [],
      error: err?.message || 'Không thể kết nối tới Viettel AI Model Hub.',
      checkedAtMs,
    };
  } finally {
    cleanup();
  }
}
