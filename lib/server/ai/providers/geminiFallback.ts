import { GoogleGenAI } from '@google/genai';
import {
  AiProviderError,
  sanitizeTamiIdentity,
  type ProviderInlineImage,
  type ProviderMessage,
} from './types.js';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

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

  const candidateModels = ['gemini-helium', 'gemini-3.5-flash-lite'] as const;
  let lastErr: unknown = null;

  for (const model of candidateModels) {
    if (params.signal?.aborted) {
      throw new Error('CLIENT_ABORTED');
    }

    try {
      if (params.stream && params.onDelta) {
        const stream = await ai.interactions.create({
          model,
          input: inputPayload,
          ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
          stream: true,
          store: false,
        });

        let fullText = '';
        for await (const event of stream as AsyncIterable<any>) {
          if (params.signal?.aborted) break;
          if (
            event?.event_type === 'step.delta' &&
            event?.delta?.type === 'text' &&
            typeof event.delta.text === 'string' &&
            event.delta.text
          ) {
            const safeChunk = sanitizeTamiIdentity(event.delta.text) || event.delta.text;
            fullText += safeChunk;
            params.onDelta(safeChunk);
          }
        }

        const cleaned = sanitizeTamiIdentity(fullText) || fullText.trim();
        if (cleaned) {
          return {
            provider: 'gemini',
            model,
            text: cleaned,
            latencyMs: Date.now() - startMs,
          };
        }
      }

      const interaction = await ai.interactions.create({
        model,
        input: inputPayload,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        store: false,
      });

      const rawText = String(interaction?.output_text || '').trim();
      const cleaned = sanitizeTamiIdentity(rawText) || rawText;
      if (cleaned) {
        if (params.stream && params.onDelta) {
          params.onDelta(cleaned);
        }
        return {
          provider: 'gemini',
          model,
          text: cleaned,
          latencyMs: Date.now() - startMs,
        };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw new AiProviderError({
    provider: 'openrouter',
    model: candidateModels[0],
    status: Number((lastErr as any)?.status || (lastErr as any)?.statusCode) || 502,
    retryable: true,
    message:
      lastErr instanceof Error ? lastErr.message : 'Emergency Gemini fallback failed.',
  });
}
