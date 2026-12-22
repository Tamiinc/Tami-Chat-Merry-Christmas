import { GoogleGenAI } from '@google/genai';
import type {
  TamiAiDifficulty,
  TamiAiModeId,
  TamiAiReasoningLevel,
  TamiAiTaskCategory,
} from '../../../shared/tamiAiConfig.js';
import {
  AiProviderError,
  createCombinedAbortSignal,
  sanitizeStreamChunk,
  sanitizeTamiIdentity,
  type ProviderInlineImage,
  type ProviderMessage,
} from './types.js';

export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-helium' | 'gemini-3.5-flash-lite';
export type GeminiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export interface GeminiCandidatePlan {
  model: GeminiModelId;
  thinkingLevel: GeminiThinkingLevel;
  timeoutMs: number;
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';
const geminiCooldowns = new Map<GeminiModelId, number>();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export function isGeminiFallbackConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isGeminiModelOnCooldown(model: GeminiModelId): boolean {
  const until = geminiCooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    geminiCooldowns.delete(model);
    return false;
  }
  return true;
}

export function recordGeminiModelError(model: GeminiModelId, status?: number): void {
  const now = Date.now();
  if (status === 429) {
    geminiCooldowns.set(model, now + 45_000);
  } else if (status === 400 || status === 404) {
    geminiCooldowns.set(model, now + 180_000);
  } else if (status && status >= 500) {
    geminiCooldowns.set(model, now + 15_000);
  }
}

export function resetGeminiCooldownsForTesting(): void {
  geminiCooldowns.clear();
}

/**
 * Strictly maps (model, reasoningLevel, mode, difficulty) to a valid thinking_level:
 * - gemini-helium: supports minimal | low | medium | high | xhigh
 * - gemini-4-hydrogen: supports low | medium | high | xhigh (NO minimal)
 * - gemini-3.5-flash-lite: supports minimal | low | medium | high (NO xhigh)
 */
export function resolveGeminiThinkingLevel(
  model: GeminiModelId,
  reasoningLevel: TamiAiReasoningLevel = 'medium',
  mode: TamiAiModeId = 'helium',
  difficulty: TamiAiDifficulty = 'standard'
): GeminiThinkingLevel {
  if (model === 'gemini-4-hydrogen') {
    if (reasoningLevel === 'none' || reasoningLevel === 'low') return 'low';
    if (reasoningLevel === 'medium') {
      return mode === 'carbon' || mode === 'titanium' || difficulty === 'extreme'
        ? 'high'
        : 'medium';
    }
    if (reasoningLevel === 'high') return 'high';
    return 'xhigh'; // very_high | max | ultra
  }

  if (model === 'gemini-3.5-flash-lite') {
    if (reasoningLevel === 'none' || reasoningLevel === 'low') return 'minimal';
    if (reasoningLevel === 'medium') return 'low';
    return 'high'; // cap at high (xhigh is unsupported)
  }

  // gemini-helium
  if (reasoningLevel === 'none') return 'minimal';
  if (reasoningLevel === 'low') {
    return mode === 'hydrogen' || difficulty === 'light' ? 'minimal' : 'low';
  }
  if (reasoningLevel === 'medium') {
    return mode === 'hydrogen' && difficulty === 'light' ? 'minimal' : 'low';
  }
  if (reasoningLevel === 'high') return 'high';
  return 'xhigh'; // very_high | max | ultra
}

export function resolveGeminiExecutionPlan(params: {
  mode?: TamiAiModeId;
  reasoningLevel?: TamiAiReasoningLevel;
  difficulty?: TamiAiDifficulty;
  category?: TamiAiTaskCategory;
  hasImages?: boolean;
  preferFast?: boolean;
}): GeminiCandidatePlan[] {
  const mode = params.mode || 'helium';
  const reasoningLevel = params.reasoningLevel || 'medium';
  const difficulty = params.difficulty || 'standard';
  const category = params.category || 'general';
  const isPowerMode =
    !params.preferFast &&
    (mode === 'carbon' ||
      mode === 'titanium' ||
      mode === 'neon' ||
      difficulty === 'extreme' ||
      difficulty === 'advanced' ||
      category === 'coding' ||
      category === 'architecture' ||
      category === 'cybersecurity' ||
      category === 'vision' ||
      reasoningLevel === 'high' ||
      reasoningLevel === 'very_high' ||
      reasoningLevel === 'max' ||
      reasoningLevel === 'ultra' ||
      Boolean(params.hasImages));

  const order: GeminiModelId[] = isPowerMode
    ? ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite']
    : ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

  const healthy = order.filter((m) => !isGeminiModelOnCooldown(m));
  const cooled = order.filter((m) => isGeminiModelOnCooldown(m));

  return [...healthy, ...cooled].map((model) => ({
    model,
    thinkingLevel: resolveGeminiThinkingLevel(model, reasoningLevel, mode, difficulty),
    timeoutMs:
      model === 'gemini-4-hydrogen'
        ? reasoningLevel === 'ultra' || reasoningLevel === 'max'
          ? 24_000
          : 18_000
        : model === 'gemini-helium'
          ? 14_000
          : 10_000,
  }));
}

async function withTimeoutAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('ABORTED');
  }
  return await new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason instanceof Error ? signal.reason : new Error('TIMEOUT'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export async function callGeminiSmartChat(params: {
  messages: ProviderMessage[];
  images?: ProviderInlineImage[];
  mode?: TamiAiModeId;
  reasoningLevel?: TamiAiReasoningLevel;
  difficulty?: TamiAiDifficulty;
  category?: TamiAiTaskCategory;
  preferFast?: boolean;
  timeoutMs?: number;
  stream?: boolean;
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{
  provider: 'gemini';
  model: string;
  text: string;
  latencyMs: number;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AiProviderError({
      provider: 'openrouter',
      model: 'gemini-helium',
      status: 503,
      retryable: false,
      code: 'GEMINI_NOT_CONFIGURED',
      message: 'Emergency AI fallback is not configured.',
    });
  }

  const startMs = Date.now();
  const systemMsgs = params.messages
    .filter((m) => m.role === 'system' && m.content.trim())
    .map((m) => m.content.trim());
  const systemInstruction = systemMsgs.join('\n\n') || undefined;

  const nonSystem = params.messages.filter((m) => m.role !== 'system' && m.content.trim());
  const transcriptParts: string[] = [];
  if (nonSystem.length > 1) {
    for (const msg of nonSystem.slice(0, -1)) {
      transcriptParts.push(
        `${msg.role === 'assistant' ? 'Tami AI' : 'Người dùng'}: ${msg.content.trim()}`
      );
    }
  }
  const latestUserText =
    nonSystem[nonSystem.length - 1]?.content?.trim() || 'Hãy hỗ trợ yêu cầu của tôi.';
  const combinedPrompt =
    transcriptParts.length > 0
      ? `Lịch sử trò chuyện gần đây:\n${transcriptParts.join('\n\n')}\n\nYêu cầu hiện tại của người dùng:\n${latestUserText}`
      : latestUserText;

  const hasImages = Boolean(params.images && params.images.length > 0);
  const inputPayload: any = hasImages
    ? [
        ...params.images!.slice(0, 4).map((img) => ({
          type: 'image' as const,
          mime_type: img.mimeType || 'image/jpeg',
          data: img.base64,
        })),
        {
          type: 'text' as const,
          text: combinedPrompt,
        },
      ]
    : combinedPrompt;

  const plan = resolveGeminiExecutionPlan({
    mode: params.mode,
    reasoningLevel: params.reasoningLevel,
    difficulty: params.difficulty,
    category: params.category,
    hasImages,
    preferFast: params.preferFast,
  });

  let lastErr: unknown = null;

  for (const step of plan) {
    if (params.signal?.aborted) {
      throw new Error('CLIENT_ABORTED');
    }

    const { signal, cleanup } = createCombinedAbortSignal(
      params.timeoutMs ?? step.timeoutMs,
      params.signal
    );
    let emittedAnyDelta = false;

    try {
      const generationConfig = {
        thinking_level: step.thinkingLevel,
      };

      if (params.stream && params.onDelta) {
        const stream = await withTimeoutAbort(
          ai.interactions.create({
            model: step.model,
            input: inputPayload,
            ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
            generation_config: generationConfig,
            stream: true,
            store: false,
          }),
          signal
        );

        let fullText = '';
        for await (const event of stream as AsyncIterable<any>) {
          if (signal.aborted) break;
          if (
            event?.event_type === 'step.delta' &&
            event?.delta?.type === 'text' &&
            typeof event.delta.text === 'string' &&
            event.delta.text
          ) {
            const safeChunk = sanitizeStreamChunk(event.delta.text);
            if (safeChunk) {
              emittedAnyDelta = true;
              fullText += safeChunk;
              params.onDelta(safeChunk);
            }
          }
        }

        const cleaned = sanitizeTamiIdentity(fullText) || fullText.trim();
        if (cleaned) {
          return {
            provider: 'gemini',
            model: step.model,
            text: cleaned,
            latencyMs: Date.now() - startMs,
          };
        }
      }

      if (signal.aborted) {
        throw signal.reason instanceof Error ? signal.reason : new Error('TIMEOUT');
      }

      const interaction = await withTimeoutAbort(
        ai.interactions.create({
          model: step.model,
          input: inputPayload,
          ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
          generation_config: generationConfig,
          store: false,
        }),
        signal
      );

      const rawText = String(interaction?.output_text || '').trim();
      const cleaned = sanitizeTamiIdentity(rawText) || rawText;
      if (cleaned) {
        if (params.stream && params.onDelta && !emittedAnyDelta) {
          params.onDelta(cleaned);
        }
        return {
          provider: 'gemini',
          model: step.model,
          text: cleaned,
          latencyMs: Date.now() - startMs,
        };
      }
    } catch (err: any) {
      lastErr = err;
      const status = Number(err?.status || err?.statusCode) || 502;
      recordGeminiModelError(step.model, status);
      if (emittedAnyDelta || params.signal?.aborted) {
        throw err;
      }
    } finally {
      cleanup();
    }
  }

  throw new AiProviderError({
    provider: 'openrouter',
    model: plan[0]?.model || 'gemini-helium',
    status: Number((lastErr as any)?.status || (lastErr as any)?.statusCode) || 502,
    retryable: true,
    message:
      lastErr instanceof Error ? lastErr.message : 'Emergency Gemini fallback failed.',
  });
}

export async function callGeminiEmergencyFallback(params: {
  messages: ProviderMessage[];
  images?: ProviderInlineImage[];
  stream?: boolean;
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{
  provider: 'gemini';
  model: string;
  text: string;
  latencyMs: number;
}> {
  return callGeminiSmartChat(params);
}
