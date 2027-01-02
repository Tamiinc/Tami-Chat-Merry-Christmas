import { GoogleGenAI } from '@google/genai';
import {
  getReasoningApiParams,
  type TamiAiDifficulty,
  type TamiAiModeId,
  type TamiAiReasoningLevel,
  type TamiAiTaskCategory,
} from '../../../shared/tamiAiConfig.js';
import { TAMI_AUTO_ROUTER_PROMPT } from '../../../shared/tamiPersona.js';
import {
  AiProviderError,
  createCombinedAbortSignal,
  sanitizeStreamChunk,
  sanitizeTamiIdentity,
  type ProviderInlineImage,
  type ProviderMessage,
} from './types.js';

export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-helium' | 'gemini-3.5-flash-lite';
export type AutoRouteTierLabel = 'OXYGEN' | 'IRON' | 'SILVER' | 'RADON';

export interface GeminiCandidatePlan {
  model: GeminiModelId;
  thinkingLevel: GeminiThinkingLevel;
  timeoutMs: number;
}

export type GeminiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';
const geminiCooldowns = new Map<string, number>();

export function getConfiguredTierModels(): {
  oxygen: string;
  iron: string;
  silver: string;
  radon: string;
  radonBackup: string;
} {
  return {
    oxygen: process.env.OXYGEN_MODEL?.trim() || 'gemini-3.5-flash-lite',
    iron: process.env.IRON_MODEL?.trim() || 'gemini-helium',
    silver: process.env.SILVER_MODEL?.trim() || 'deepseek-chat',
    radon: process.env.RADON_MODEL?.trim() || 'gemma-4-31b-it',
    radonBackup: process.env.RADON_BACKUP_MODEL?.trim() || 'grok-4',
  };
}

export function isGeminiEndpointModelName(model: string): boolean {
  const lower = (model || '').trim().toLowerCase();
  return lower.startsWith('gemini-') || lower.startsWith('gemma-');
}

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

export function isGeminiModelOnCooldown(model: string): boolean {
  const until = geminiCooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    geminiCooldowns.delete(model);
    return false;
  }
  return true;
}

export function recordGeminiModelError(model: string, status?: number): void {
  const now = Date.now();
  if (status === 429) {
    geminiCooldowns.set(model, now + 60_000);
  } else if (status === 400 || status === 404) {
    geminiCooldowns.set(model, now + 180_000);
  } else if (status && status >= 500) {
    geminiCooldowns.set(model, now + 20_000);
  }
}

export function clearGeminiModelCooldown(model: string): void {
  geminiCooldowns.delete(model);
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
  _mode: TamiAiModeId = 'helium',
  _difficulty: TamiAiDifficulty = 'standard'
): GeminiThinkingLevel {
  const apiParams = getReasoningApiParams(reasoningLevel);

  if (model === 'gemini-4-hydrogen') {
    return apiParams.gemini4Hydrogen;
  }

  if (model === 'gemini-3.5-flash-lite') {
    return apiParams.gemini35FlashLite;
  }

  // gemini-helium
  return apiParams.geminiHelium;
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

function buildConversationPayload(
  messages: ProviderMessage[],
  images?: ProviderInlineImage[],
  inlineSystemInstruction?: string
) {
  const systemMsgs = messages
    .filter((m) => m.role === 'system' && m.content.trim())
    .map((m) => m.content.trim());
  const systemInstruction = systemMsgs.join('\n\n') || undefined;

  const nonSystem = messages.filter((m) => m.role !== 'system' && m.content.trim());
  const transcriptParts: string[] = [];
  if (nonSystem.length > 1) {
    for (const msg of nonSystem.slice(0, -1)) {
      transcriptParts.push(
        `${msg.role === 'assistant' ? 'Tami' : 'Người dùng'}: ${msg.content.trim()}`
      );
    }
  }
  const latestUserText =
    nonSystem[nonSystem.length - 1]?.content?.trim() || 'Hãy hỗ trợ yêu cầu của tôi.';
  const promptBody =
    transcriptParts.length > 0
      ? `Lịch sử trò chuyện gần đây:\n${transcriptParts.join('\n\n')}\n\nYêu cầu hiện tại của người dùng:\n${latestUserText}`
      : latestUserText;

  const combinedPrompt = inlineSystemInstruction
    ? `${inlineSystemInstruction}\n\n---\n\n${promptBody}`
    : promptBody;

  const hasImages = Boolean(images && images.length > 0);
  const inputPayload: any = hasImages
    ? [
        ...images!.slice(0, 4).map((img) => ({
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

  return { systemInstruction, inputPayload, hasImages };
}

async function runSingleGeminiModel(
  ai: GoogleGenAI,
  params: {
    model: string;
    thinkingLevel?: GeminiThinkingLevel;
    messages: ProviderMessage[];
    images?: ProviderInlineImage[];
    stream?: boolean;
    onDelta?: (chunk: string) => void;
    signal: AbortSignal;
    startMs: number;
  }
): Promise<{
  provider: 'gemini';
  model: string;
  text: string;
  latencyMs: number;
}> {
  const isGemma = params.model.trim().toLowerCase().startsWith('gemma-');
  const { systemInstruction, inputPayload } = buildConversationPayload(params.messages, params.images);

  const attemptCall = async (useGenerationConfig: boolean, inlineSystem: boolean) => {
    const payload = inlineSystem
      ? buildConversationPayload(params.messages, params.images, systemInstruction).inputPayload
      : inputPayload;
    const reqArgs: Record<string, any> = {
      model: params.model,
      input: payload,
      store: false,
    };
    if (!inlineSystem && systemInstruction) {
      reqArgs.system_instruction = systemInstruction;
    }
    if (useGenerationConfig && params.thinkingLevel && !isGemma) {
      reqArgs.generation_config = { thinking_level: params.thinkingLevel };
    }

    if (params.stream && params.onDelta) {
      const stream = await withTimeoutAbort(
        ai.interactions.create({ ...reqArgs, stream: true } as any),
        params.signal
      );

      let fullText = '';
      for await (const event of stream as unknown as AsyncIterable<any>) {
        if (params.signal.aborted) break;
        if (
          event?.event_type === 'step.delta' &&
          event?.delta?.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text
        ) {
          const safeChunk = sanitizeStreamChunk(event.delta.text);
          if (safeChunk) {
            fullText += safeChunk;
            params.onDelta(safeChunk);
          }
        }
      }

      const cleaned = sanitizeTamiIdentity(fullText) || fullText.trim();
      if (cleaned) {
        clearGeminiModelCooldown(params.model);
        return {
          provider: 'gemini' as const,
          model: params.model,
          text: cleaned,
          latencyMs: Date.now() - params.startMs,
        };
      }
      throw new Error('EMPTY_STREAM_RESPONSE');
    }

    const interaction = await withTimeoutAbort(
      ai.interactions.create(reqArgs as any),
      params.signal
    );
    const rawText = String((interaction as any)?.output_text || '').trim();
    const cleaned = sanitizeTamiIdentity(rawText) || rawText;
    if (!cleaned) {
      throw new Error('EMPTY_RESPONSE');
    }
    if (params.stream && params.onDelta) {
      params.onDelta(cleaned);
    }
    clearGeminiModelCooldown(params.model);
    return {
      provider: 'gemini' as const,
      model: params.model,
      text: cleaned,
      latencyMs: Date.now() - params.startMs,
    };
  };

  try {
    return await attemptCall(!isGemma, false);
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode);
    const msg = String(err?.message || '').toLowerCase();
    // Gemma or certain models may reject system_instruction or thinking_level with HTTP 400
    if (
      status === 400 &&
      (msg.includes('thinking') || msg.includes('system_instruction') || msg.includes('developer instruction'))
    ) {
      return await attemptCall(false, true);
    }
    throw err;
  }
}

export async function callGeminiSpecificModel(params: {
  model: string;
  messages: ProviderMessage[];
  images?: ProviderInlineImage[];
  reasoningLevel?: TamiAiReasoningLevel;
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
      provider: 'gemini',
      model: params.model,
      status: 503,
      retryable: false,
      code: 'GEMINI_NOT_CONFIGURED',
      message: 'Thiếu GEMINI_API_KEY.',
    });
  }

  const startMs = Date.now();
  const isGemma = params.model.trim().toLowerCase().startsWith('gemma-');
  const thinkingLevel: GeminiThinkingLevel | undefined = isGemma
    ? undefined
    : params.model.includes('3.5-flash-lite')
      ? resolveGeminiThinkingLevel('gemini-3.5-flash-lite', params.reasoningLevel || 'medium')
      : params.model.includes('4-hydrogen')
        ? resolveGeminiThinkingLevel('gemini-4-hydrogen', params.reasoningLevel || 'medium')
        : resolveGeminiThinkingLevel('gemini-helium', params.reasoningLevel || 'medium');

  const defaultTimeout = isGemma
    ? 24_000
    : params.reasoningLevel === 'ultra' || params.reasoningLevel === 'very_high'
      ? 24_000
      : 16_000;

  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? defaultTimeout,
    params.signal
  );

  try {
    return await runSingleGeminiModel(ai, {
      model: params.model,
      thinkingLevel,
      messages: params.messages,
      images: params.images,
      stream: params.stream,
      onDelta: params.onDelta,
      signal,
      startMs,
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode) || 502;
    recordGeminiModelError(params.model, status);
    throw new AiProviderError({
      provider: 'gemini',
      model: params.model,
      status,
      retryable: true,
      message: err?.message || `Model ${params.model} failed.`,
    });
  } finally {
    cleanup();
  }
}

export async function classifyPromptWithAutoRouter(params: {
  prompt: string;
  hasImages: boolean;
  hasDocuments: boolean;
  signal?: AbortSignal;
}): Promise<AutoRouteTierLabel | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const configuredOxygen = getConfiguredTierModels().oxygen;
  const routerModel = isGeminiEndpointModelName(configuredOxygen) && !configuredOxygen.toLowerCase().startsWith('gemma-')
    ? configuredOxygen
    : 'gemini-3.5-flash-lite';

  const { signal, cleanup } = createCombinedAbortSignal(2800, params.signal);
  try {
    const inputSummary = [
      params.hasImages ? '[Người dùng có đính kèm hình ảnh]' : '',
      params.hasDocuments ? '[Người dùng có đính kèm tài liệu]' : '',
      params.prompt.trim().slice(0, 1200),
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await withTimeoutAbort(
      ai.interactions.create({
        model: routerModel,
        input: inputSummary || 'Xin chào',
        system_instruction: TAMI_AUTO_ROUTER_PROMPT,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      } as any),
      signal
    );

    const raw = String((interaction as any)?.output_text || '').trim().toUpperCase();
    const match = raw.match(/\b(OXYGEN|IRON|SILVER|RADON)\b/);
    return match ? (match[1] as AutoRouteTierLabel) : null;
  } catch {
    return null;
  } finally {
    cleanup();
  }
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
      provider: 'gemini',
      model: 'gemini-helium',
      status: 503,
      retryable: false,
      code: 'GEMINI_NOT_CONFIGURED',
      message: 'Emergency AI fallback is not configured.',
    });
  }

  const startMs = Date.now();
  const hasImages = Boolean(params.images && params.images.length > 0);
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
      return await runSingleGeminiModel(ai, {
        model: step.model,
        thinkingLevel: step.thinkingLevel,
        messages: params.messages,
        images: params.images,
        stream: params.stream,
        onDelta: params.onDelta
          ? (chunk) => {
              emittedAnyDelta = true;
              params.onDelta!(chunk);
            }
          : undefined,
        signal,
        startMs,
      });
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
    provider: 'gemini',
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
