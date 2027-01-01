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
  type ProviderImageGenParams,
} from './types.js';

export interface CloudflareCredentials {
  accountId: string;
  apiToken: string;
}

const DEFAULT_TIMEOUT_MS = 40_000;

function extractCloudflareErrorMessage(data: any, fallbackStatus: number): string {
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const first = data.errors[0];
    if (first?.message) return String(first.message);
  }
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (typeof data?.message === 'string' && data.message) return data.message;
  return `Workers AI HTTP ${fallbackStatus}`;
}

function cleanCfAccountId(raw: string): string {
  const cleaned = raw.trim().replace(/^['"`]+|['"`]+$/g, '').trim();
  const hexMatch = cleaned.match(/\b([a-f0-9]{32})\b/i);
  return hexMatch ? hexMatch[1].toLowerCase() : cleaned;
}

function cleanCfToken(raw: string): string {
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/^bearer\s+/i, '')
    .trim();
}

export async function callCloudflareChat(
  creds: CloudflareCredentials,
  params: ProviderCallParams
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const accountId = cleanCfAccountId(creds.accountId);
  const apiToken = cleanCfToken(creds.apiToken);

  if (!accountId || !apiToken) {
    throw new AiProviderError({
      provider: 'cloudflare',
      model: params.model,
      status: 503,
      retryable: false,
      code: 'CLOUDFLARE_NOT_CONFIGURED',
      message: 'Thiếu CLOUDFLARE_ACCOUNT_ID hoặc CLOUDFLARE_API_TOKEN.',
    });
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/${params.model}`;

  const lowerModel = params.model.toLowerCase();
  const isLegacyVisionModel = lowerModel.includes('llama-3.2') && lowerModel.includes('vision');
  const isMultimodalChatModel = lowerModel.includes('llama-4-scout');
  const hasImages = Boolean(params.images && params.images.length > 0);
  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    params.signal
  );

  try {
    let requestBody: Record<string, unknown>;

    if (isLegacyVisionModel && hasImages && params.images?.[0]) {
      const systemMsg = params.messages.find((m) => m.role === 'system')?.content || '';
      const latestUser = [...params.messages].reverse().find((m) => m.role === 'user')?.content || '';
      const imgBytes = Array.from(Buffer.from(params.images[0].base64, 'base64'));
      requestBody = {
        prompt: `${systemMsg ? `${systemMsg}\n\n` : ''}${latestUser || 'Hãy phân tích hình ảnh này chi tiết.'}`,
        image: imgBytes,
        max_tokens: params.maxTokens ?? 1600,
      };
    } else if (isMultimodalChatModel && hasImages && params.images && params.images.length > 0) {
      const formattedMessages = params.messages.map((msg, idx) => {
        const isLastUser = msg.role === 'user' && idx === params.messages.length - 1;
        if (isLastUser) {
          return {
            role: msg.role,
            content: [
              { type: 'text', text: msg.content || 'Hãy phân tích hình ảnh này chi tiết.' },
              ...params.images!.map((img) => ({
                type: 'image_url',
                image_url: {
                  url: `data:${img.mimeType};base64,${img.base64}`,
                },
              })),
            ],
          };
        }
        return { role: msg.role, content: msg.content };
      });
      requestBody = {
        messages: formattedMessages,
        max_tokens: params.maxTokens ?? 2048,
        temperature: typeof params.temperature === 'number' ? params.temperature : 0.5,
        stream: Boolean(params.stream && params.onDelta),
      };
    } else {
      requestBody = {
        messages: params.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        max_tokens: params.maxTokens ?? 2048,
        temperature: typeof params.temperature === 'number' ? params.temperature : 0.6,
        stream: Boolean(params.stream && params.onDelta),
      };
    }

    const isGptOss = lowerModel.includes('gpt-oss');
    if (isGptOss && params.reasoningEffort) {
      requestBody.reasoning_effort = params.reasoningEffort;
    }

    let res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal,
    });

    if (res.status === 400 && isGptOss && requestBody.reasoning_effort) {
      const preview = await res.clone().text().catch(() => '');
      if (/reasoning_effort|unsupported|unknown/i.test(preview)) {
        const retryBody = { ...requestBody };
        delete retryBody.reasoning_effort;
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(retryBody),
          signal,
        });
      }
    }

    if (!res.ok) {
      const rawErr = await res.json().catch(() => null);
      const msg = extractCloudflareErrorMessage(rawErr, res.status);
      throw new AiProviderError({
        provider: 'cloudflare',
        model: params.model,
        status: res.status,
        message: msg,
      });
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (params.stream && params.onDelta && contentType.includes('text/event-stream')) {
      const streamed = await consumeOpenAiCompatibleSse(res, params.onDelta);
      if (!streamed.text.trim()) {
        throw new AiProviderError({
          provider: 'cloudflare',
          model: params.model,
          status: 502,
          code: 'EMPTY_STREAM_RESPONSE',
          message: 'Không nhận được nội dung văn bản từ mô hình.',
        });
      }
      return {
        provider: 'cloudflare',
        model: params.model,
        text: streamed.text,
        latencyMs: Date.now() - startMs,
        usage: streamed.usage,
      };
    }

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (data && data.success === false) {
      throw new AiProviderError({
        provider: 'cloudflare',
        model: params.model,
        status: 502,
        message: extractCloudflareErrorMessage(data, 502),
      });
    }

    const rawText =
      (typeof data?.result?.response === 'string' && data.result.response) ||
      extractOpenAiTextContent(data?.result?.choices?.[0]?.message?.content) ||
      (typeof data?.response === 'string' && data.response) ||
      '';
    const text = sanitizeTamiIdentity(rawText);

    if (!text.trim()) {
      throw new AiProviderError({
        provider: 'cloudflare',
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
      provider: 'cloudflare',
      model: params.model,
      text,
      latencyMs: Date.now() - startMs,
      usage: data?.result?.usage
        ? {
            promptTokens: Number(data.result.usage.prompt_tokens) || undefined,
            completionTokens: Number(data.result.usage.completion_tokens) || undefined,
            totalTokens: Number(data.result.usage.total_tokens) || undefined,
          }
        : undefined,
    };
  } catch (err: any) {
    if (err instanceof AiProviderError) throw err;
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').includes('TIMEOUT_');
    throw new AiProviderError({
      provider: 'cloudflare',
      model: params.model,
      status: isAbort ? 504 : 502,
      retryable: true,
      code: isAbort ? 'CLOUDFLARE_TIMEOUT' : 'CLOUDFLARE_NETWORK_ERROR',
      message: isAbort
        ? 'Cloudflare Workers AI quá thời gian phản hồi.'
        : err?.message || 'Lỗi kết nối đến Cloudflare Workers AI.',
    });
  } finally {
    cleanup();
  }
}

export async function callCloudflareImageGeneration(
  creds: CloudflareCredentials,
  params: ProviderImageGenParams
): Promise<ProviderCallResult> {
  const startMs = Date.now();
  const accountId = cleanCfAccountId(creds.accountId);
  const apiToken = cleanCfToken(creds.apiToken);

  if (!accountId || !apiToken) {
    throw new AiProviderError({
      provider: 'cloudflare',
      model: params.model,
      status: 503,
      retryable: false,
      code: 'CLOUDFLARE_NOT_CONFIGURED',
      message: 'Thiếu CLOUDFLARE_ACCOUNT_ID hoặc CLOUDFLARE_API_TOKEN để tạo hình ảnh.',
    });
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/${params.model}`;

  const { signal, cleanup } = createCombinedAbortSignal(
    params.timeoutMs ?? 60_000,
    params.signal
  );

  const isFluxModel = params.model.toLowerCase().includes('flux');
  const requestBody: Record<string, unknown> = isFluxModel
    ? {
        prompt: params.prompt,
        steps: Math.min(8, Math.max(2, params.steps ?? 4)),
      }
    : {
        prompt: params.prompt,
        num_steps: Math.min(20, Math.max(10, params.steps ?? 20)),
      };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal,
    });

    if (!res.ok) {
      const rawText = await res.text().catch(() => '');
      let parsedErr: any = null;
      try {
        parsedErr = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsedErr = rawText ? { message: rawText.slice(0, 260) } : null;
      }
      throw new AiProviderError({
        provider: 'cloudflare',
        model: params.model,
        status: res.status,
        retryable: res.status >= 500 || res.status === 429 || res.status === 404,
        message: extractCloudflareErrorMessage(parsedErr, res.status),
      });
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let imageDataUrl = '';

    if (contentType.includes('image/')) {
      const arrayBuf = await res.arrayBuffer();
      const b64 = Buffer.from(arrayBuf).toString('base64');
      const mime = contentType.split(';')[0] || 'image/png';
      imageDataUrl = `data:${mime};base64,${b64}`;
    } else {
      const json = (await res.json().catch(() => null)) as Record<string, any> | null;
      const b64 = json?.result?.image || json?.image;
      if (typeof b64 === 'string' && b64.trim()) {
        const cleanB64 = b64.trim();
        if (cleanB64.startsWith('data:image/')) {
          imageDataUrl = cleanB64;
        } else {
          const detectedMime = cleanB64.startsWith('iVBOR')
            ? 'image/png'
            : cleanB64.startsWith('UklGR')
              ? 'image/webp'
              : cleanB64.startsWith('R0lGOD')
                ? 'image/gif'
                : 'image/jpeg';
          imageDataUrl = `data:${detectedMime};base64,${cleanB64}`;
        }
      }
    }

    if (!imageDataUrl) {
      throw new AiProviderError({
        provider: 'cloudflare',
        model: params.model,
        status: 502,
        code: 'IMAGE_GENERATION_EMPTY',
        message: 'Cloudflare Workers AI không trả về dữ liệu hình ảnh.',
      });
    }

    return {
      provider: 'cloudflare',
      model: params.model,
      text: 'Đã tạo hình ảnh theo mô tả của bạn.',
      imageUrl: imageDataUrl,
      latencyMs: Date.now() - startMs,
    };
  } catch (err: any) {
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError({
      provider: 'cloudflare',
      model: params.model,
      status: 502,
      message: err?.message || 'Lỗi tạo ảnh bằng Cloudflare Workers AI.',
    });
  } finally {
    cleanup();
  }
}

export async function testCloudflareConnection(
  creds: CloudflareCredentials
): Promise<ProviderHealthTestResult> {
  const startMs = Date.now();
  const checkedAtMs = Date.now();
  const accountId = cleanCfAccountId(creds.accountId);
  const apiToken = cleanCfToken(creds.apiToken);

  if (!accountId || !apiToken) {
    return {
      provider: 'cloudflare',
      ok: false,
      latencyMs: 0,
      availableModels: [],
      matchedConfiguredModels: [],
      error: 'Vui lòng nhập đầy đủ Cloudflare Account ID và API Token.',
      checkedAtMs,
    };
  }

  const { signal, cleanup } = createCombinedAbortSignal(15_000);
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId
      )}/ai/models/search?per_page=100`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        signal,
      }
    );

    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (!res.ok || data?.success === false) {
      return {
        provider: 'cloudflare',
        ok: false,
        latencyMs: Date.now() - startMs,
        availableModels: [],
        matchedConfiguredModels: [],
        error: extractCloudflareErrorMessage(data, res.status),
        checkedAtMs,
      };
    }

    const modelsRaw = Array.isArray(data?.result) ? data.result : [];
    const availableModels = modelsRaw
      .map((m: any) => String(m?.name || m?.id || '').trim())
      .filter(Boolean);

    const desiredModels = TAMI_AI_MODELS.cloudflare.map((m) => m.model);
    const availableSet = new Set(availableModels.map((m) => m.toLowerCase()));
    const matchedConfiguredModels = desiredModels.filter((m) =>
      availableSet.has(m.toLowerCase())
    );

    return {
      provider: 'cloudflare',
      ok: true,
      latencyMs: Date.now() - startMs,
      availableModels: availableModels.slice(0, 60),
      matchedConfiguredModels,
      quotaInfo: {
        totalModelsListed: availableModels.length,
        note: 'Hạn mức Neurons hàng ngày xem trực tiếp tại Cloudflare Dashboard → AI → Workers AI.',
      },
      checkedAtMs,
    };
  } catch (err: any) {
    return {
      provider: 'cloudflare',
      ok: false,
      latencyMs: Date.now() - startMs,
      availableModels: [],
      matchedConfiguredModels: [],
      error: err?.message || 'Không thể kết nối tới Cloudflare API.',
      checkedAtMs,
    };
  } finally {
    cleanup();
  }
}
