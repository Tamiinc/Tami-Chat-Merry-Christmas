import type { TamiAiEngineProviderId, TamiAiProviderId } from '../../../shared/tamiAiConfig.js';

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderInlineImage {
  name: string;
  mimeType: string;
  base64: string;
}

export interface ProviderSecretConfig {
  cloudflare?: {
    accountId: string;
    apiToken: string;
  };
  openrouter?: {
    apiKey: string;
  };
  groq?: {
    apiKey: string;
  };
  viettelai?: {
    apiKey: string;
    baseUrl?: string;
    model?: string;
  };
}

export interface ProviderCallParams {
  model: string;
  messages: ProviderMessage[];
  images?: ProviderInlineImage[];
  maxTokens?: number;
  temperature?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
  timeoutMs?: number;
  stream?: boolean;
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface ProviderCallResult {
  provider: TamiAiEngineProviderId;
  model: string;
  text: string;
  imageUrl?: string;
  latencyMs: number;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface ProviderImageGenParams {
  model: string;
  prompt: string;
  width?: number;
  height?: number;
  steps?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ProviderHealthTestResult {
  provider: TamiAiProviderId;
  ok: boolean;
  latencyMs: number;
  availableModels: string[];
  matchedConfiguredModels: string[];
  quotaInfo?: Record<string, unknown> | null;
  error?: string;
  checkedAtMs: number;
}

export class AiProviderError extends Error {
  provider: TamiAiEngineProviderId;
  model?: string;
  status: number;
  retryable: boolean;
  code: string;

  constructor(params: {
    provider: TamiAiEngineProviderId;
    model?: string;
    message: string;
    status?: number;
    retryable?: boolean;
    code?: string;
  }) {
    super(params.message);
    this.name = 'AiProviderError';
    this.provider = params.provider;
    this.model = params.model;
    this.status = params.status ?? 502;
    this.retryable =
      params.retryable ??
      (this.status === 429 ||
        this.status === 502 ||
        this.status === 503 ||
        this.status === 504 ||
        this.status === 408 ||
        this.status === 400 ||
        this.status === 404);
    this.code = params.code ?? `PROVIDER_HTTP_${this.status}`;
  }
}

export function extractOpenAiTextContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as any).text === 'string') {
          return (part as any).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

const STREAM_BRAND_PATTERN =
  /\b(?:Viettel\s*AI|VAI[-_\s]?1\.3|VAI[-_\s]?LEGAL[-_\s]?1\.3|NVIDIA\s*Nemotron(?:\s*3(?:\.5)?(?:\s*Super|\s*Ultra|\s*Nano)?)?|PaLM\s*AI|GroqCloud|OpenRouter|Workers\s*AI|Google\s*Gemini(?:\s*\d+(?:\.\d+)?)?|DeepSeek(?:\s*R1|\s*V3)?|xAI\s*Grok)\b/gi;

export function sanitizeStreamChunk(chunk: string): string {
  if (!chunk) return '';
  return chunk.replace(STREAM_BRAND_PATTERN, 'Tami AI');
}

function sanitizeDeltaChunk(chunk: string): string {
  return sanitizeStreamChunk(chunk);
}

/**
 * Strips hidden chain-of-thought tags (<think>...</think>) and rewrites any
 * accidental self-referential vendor/model disclosures so responses strictly
 * belong to Tami AI.
 */
export function sanitizeTamiIdentity(raw: string): string {
  if (!raw) return '';

  let cleaned = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<thinking\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\/?think\b[^>]*>/gi, '')
    .replace(/<\/?thinking\b[^>]*>/gi, '');

  const selfBrandPattern =
    /\b(?:Viettel\s*AI(?:\s*Model\s*Hub)?|VAI[-_\s]?1\.3|VAI[-_\s]?LEGAL[-_\s]?1\.3|NVIDIA\s*Nemotron(?:\s*3(?:\.5)?(?:\s*Super|\s*Ultra|\s*Nano|\s*Lightning)?)?|Nemotron(?:\s*3(?:\.5)?(?:\s*Super|\s*Ultra|\s*Nano|\s*Lightning)?)?|PaLM\s*AI|OpenRouter|GroqCloud|Cloudflare\s*Workers\s*AI|DeepSeek(?:\s*R1|\s*V3|\s*AI)?|xAI|Grok(?:\s*\d+(?:\.\d+)?)?)\b/gi;

  cleaned = cleaned
    .replace(
      /(tôi|mình|em|tớ|tao)\s+(là|tên\s+là)\s+(?:mô\s+hình\s+|trợ\s+lý\s+(?:ảo\s+|AI\s+)?)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\.5)?(?:\s*Super)?)?|PaLM\s*AI|GPT-OSS|Qwen|Gemma(?:\s*\d+)?|GLM|Flint|Llama|DeepSeek|Grok)(?:\s*,\s*(?:một\s+)?(?:mô\s+hình|trợ\s+lý)[^.!?\n]*)?/gi,
      '$1 $2 Tami'
    )
    .replace(
      /(?:được\s+(?:phát\s+triển|huấn\s+luyện|tạo\s+ra|xây\s+dựng)\s+bởi|của)\s+(?:tập\s+đoàn\s+)?(?:Viettel\s*(?:AI|Group|Telecom)?|NVIDIA|Google(?:\s+AI)?|OpenAI|Meta|Alibaba|Zhipu|Liquid|DeepSeek|xAI)/gi,
      'được phát triển trong ứng dụng Tami'
    )
    .replace(
      /\bI\s+am\s+(?:an?\s+AI(?:\s+model|\s+assistant)?\s+(?:developed|created|trained)\s+by\s+)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\.5)?(?:\s*Super)?)?|PaLM\s*AI|GPT-OSS|Qwen|Gemma(?:\s*\d+)?|GLM|Flint|Llama|DeepSeek|Grok)\b/gi,
      'I am Tami'
    )
    .replace(
      /\b(?:developed|created|trained|built)\s+by\s+(?:Viettel\s*(?:AI|Group)?|NVIDIA|OpenAI|Meta|Alibaba|Zhipu|Liquid|DeepSeek|xAI)\b/gi,
      'developed by Tami'
    )
    .replace(
      /\b(?:mô\s+hình|model)\s+(?:nền\s+tảng\s+)?(?:Viettel\s*AI|VAI[-_\s]?1\.3|NVIDIA\s*Nemotron|Nemotron(?:\s*3(?:\.5)?(?:\s*Super)?)?|DeepSeek|Gemma|Grok)\b/gi,
      'Tami'
    );

  const lines = cleaned.split('\n').map((line) => {
    if (/(tôi|mình|em|i\s+am|my\s+name|trợ\s+lý\s+ảo|who\s+are\s+you)/i.test(line)) {
      return line.replace(selfBrandPattern, 'Tami AI');
    }
    return line;
  });

  return lines.join('\n').replace(/^\s*\n+/, '').trim();
}

export function createCombinedAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`TIMEOUT_${timeoutMs}MS`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason || new Error('CLIENT_ABORTED'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason || new Error('CLIENT_ABORTED'));
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function consumeOpenAiCompatibleSse(
  response: Response,
  onDelta: (chunk: string) => void
): Promise<{ text: string; usage?: ProviderCallResult['usage'] }> {
  if (!response.body) {
    return { text: '' };
  }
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
          pending = pending.slice(closeMatch.index + closeMatch[0].length).replace(/^\s+/, '');
          inThink = false;
          continue;
        }
        if (forceEnd) {
          pending = '';
        } else {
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
        const deltaRaw =
          json?.choices?.[0]?.delta?.content ??
          json?.choices?.[0]?.message?.content ??
          json?.response ??
          '';
        const deltaContent = extractOpenAiTextContent(deltaRaw);
        if (deltaContent.length > 0) {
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
        // Ignore partial non-JSON SSE keepalive fragments
      }
    }
  }

  flushSafePending(true);
  const finalClean = sanitizeTamiIdentity(emittedText || rawFullText);
  return { text: finalClean, usage };
}
