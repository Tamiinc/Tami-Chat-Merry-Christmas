import type { TamiAiProviderId } from '../../../shared/tamiAiConfig.js';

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
  timeoutMs?: number;
  stream?: boolean;
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface ProviderCallResult {
  provider: TamiAiProviderId;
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
  provider: TamiAiProviderId;
  model?: string;
  status: number;
  retryable: boolean;
  code: string;

  constructor(params: {
    provider: TamiAiProviderId;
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
        this.status === 408);
    this.code = params.code ?? `PROVIDER_HTTP_${this.status}`;
  }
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
  let buffer = '';
  let fullText = '';
  let usage: ProviderCallResult['usage'] | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith(':')) continue;
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      try {
        const json = JSON.parse(payload) as Record<string, any>;
        const deltaContent =
          json?.choices?.[0]?.delta?.content ??
          json?.choices?.[0]?.message?.content ??
          json?.response ??
          '';
        if (typeof deltaContent === 'string' && deltaContent.length > 0) {
          fullText += deltaContent;
          onDelta(deltaContent);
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

  return { text: fullText, usage };
}
