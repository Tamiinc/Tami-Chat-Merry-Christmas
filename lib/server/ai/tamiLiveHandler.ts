import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createJsonResponse } from '../firebaseServer.js';
import { getResolvedProviderSecrets } from './providerConfig.js';

let cachedLiveAi: GoogleGenAI | null = null;
let cachedLiveKey = '';

function getLiveGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedLiveAi || cachedLiveKey !== apiKey) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedLiveKey = apiKey;
  }
  return cachedLiveAi;
}

interface LiveHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const LIVE_SYSTEM_PROMPT =
  'Bạn là Tami AI trong chế độ trò chuyện Live giọng nói trực tiếp. Trả lời bằng tiếng Việt thật ngọt ngào, dịu dàng, ấm áp và nữ tính, ngắn gọn (1 đến 3 câu súc tích), đi thẳng vào trọng tâm để đọc thành tiếng ngay lập tức. Không dùng ký tự markdown rườm rà (như **, ###, backtick hay bảng). Nếu có ảnh chụp tạm thời từ màn hình hoặc camera, hãy quan sát kỹ và trả lời chính xác nội dung trên đó.';

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function callOpenRouterLiveFallback(params: {
  apiKey: string;
  history: LiveHistoryTurn[];
  userPrompt: string;
  ephemeralMime: string | null;
  ephemeralData: string | null;
}): Promise<string> {
  const model = process.env.OPENROUTER_LIVE_FALLBACK_MODEL?.trim() || 'google/gemini-2.5-flash';
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: LIVE_SYSTEM_PROMPT },
    ...params.history.map((h) => ({
      role: h.role,
      content: h.text,
    })),
  ];

  if (params.ephemeralMime && params.ephemeralData) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: params.userPrompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${params.ephemeralMime};base64,${params.ephemeralData}`,
          },
        },
      ],
    });
  } else {
    messages.push({
      role: 'user',
      content: params.userPrompt,
    });
  }

  const referer = process.env.APP_URL?.trim() || 'https://tami-chat.vercel.app';
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
      'HTTP-Referer': referer,
      'X-Title': 'Tami Chat Live',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
      max_tokens: 280,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenRouter Live HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '';
}

/**
 * Handles ultra-fast Live Voice + Ephemeral Screen/Camera Vision turns on both
 * Node.js Express AND Vercel Serverless Functions.
 * Uses Gemini API (`store: false`) first, and seamlessly falls back to OpenRouter
 * when only `OPENROUTER_API_KEY` is configured (e.g. on Vercel).
 */
export async function handleTamiLiveRequest(req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    const resp = createJsonResponse(405, {
      ok: false,
      vatCode: 'VAT-405',
      error: 'METHOD_NOT_ALLOWED',
      message: 'Chỉ hỗ trợ phương thức POST cho Live.',
    });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  const rawHistory = Array.isArray(body.history) ? body.history : [];

  // Ephemeral snapshot (never persisted)
  let ephemeralMime: string | null = null;
  let ephemeralData: string | null = null;
  const rawImage = body.image;
  if (rawImage && typeof rawImage === 'object') {
    const imgObj = rawImage as Record<string, unknown>;
    const candidateMime = typeof imgObj.mimeType === 'string' ? imgObj.mimeType.trim().toLowerCase() : '';
    const candidateData = typeof imgObj.data === 'string' ? imgObj.data.trim() : '';
    const cleanedBase64 = candidateData.includes(',')
      ? candidateData.slice(candidateData.indexOf(',') + 1)
      : candidateData;
    if (ALLOWED_IMAGE_MIME.has(candidateMime) && cleanedBase64.length > 0 && cleanedBase64.length <= 5_500_000) {
      ephemeralMime = candidateMime === 'image/jpg' ? 'image/jpeg' : candidateMime;
      ephemeralData = cleanedBase64;
    }
  }

  if (!rawText && !ephemeralData) {
    const resp = createJsonResponse(400, {
      ok: false,
      vatCode: 'VAT-400',
      error: 'EMPTY_LIVE_INPUT',
      message: 'Không nhận được nội dung giọng nói hoặc hình ảnh tạm thời.',
    });
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  const recentHistory: LiveHistoryTurn[] = rawHistory
    .slice(-6)
    .map((item) => {
      const turn = item as Record<string, unknown>;
      const role: 'user' | 'assistant' = turn?.role === 'assistant' ? 'assistant' : 'user';
      const text = typeof turn?.text === 'string' ? turn.text.trim().slice(0, 600) : '';
      return { role, text };
    })
    .filter((t) => t.text.length > 0);

  const userPrompt = rawText || 'Hãy mô tả nhanh và rõ ràng những gì đang hiển thị trên màn hình này.';
  const hadImage = Boolean(ephemeralData);

  try {
    let rawReply = '';
    const geminiClient = getLiveGeminiClient();
    const secrets = await getResolvedProviderSecrets();
    const openRouterKey = secrets.openrouter?.apiKey?.trim() || '';

    if (geminiClient) {
      try {
        const historyText = recentHistory
          .map((t) => `${t.role === 'user' ? 'Người dùng' : 'Tami'}: ${t.text}`)
          .join('\n');

        const contentBlocks: Array<
          | { type: 'image'; mime_type: string; data: string }
          | { type: 'text'; text: string }
        > = [];

        if (ephemeralMime && ephemeralData) {
          contentBlocks.push({
            type: 'image',
            mime_type: ephemeralMime,
            data: ephemeralData,
          });
        }

        const finalTextPrompt = historyText
          ? `Ngữ cảnh trò chuyện gần đây:\n${historyText}\n\n${ephemeralData ? '[Người dùng đang chia sẻ hình ảnh/màn hình tạm thời tại khoảnh khắc câu hỏi này]\n' : ''}Câu nói mới của người dùng: ${userPrompt}`
          : `${ephemeralData ? '[Người dùng đang chia sẻ hình ảnh/màn hình tạm thời tại khoảnh khắc câu hỏi này]\n' : ''}${userPrompt}`;

        contentBlocks.push({ type: 'text', text: finalTextPrompt });

        const interaction = await geminiClient.interactions.create({
          model: 'gemini-helium',
          input: contentBlocks,
          system_instruction: LIVE_SYSTEM_PROMPT,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        });
        rawReply = interaction.output_text?.trim() || '';
        contentBlocks.length = 0;
      } catch (geminiErr) {
        if (!openRouterKey) throw geminiErr;
        rawReply = await callOpenRouterLiveFallback({
          apiKey: openRouterKey,
          history: recentHistory,
          userPrompt,
          ephemeralMime,
          ephemeralData,
        });
      }
    } else if (openRouterKey) {
      rawReply = await callOpenRouterLiveFallback({
        apiKey: openRouterKey,
        history: recentHistory,
        userPrompt,
        ephemeralMime,
        ephemeralData,
      });
    } else {
      const resp = createJsonResponse(503, {
        ok: false,
        vatCode: 'VAT-503',
        error: 'LIVE_KEY_MISSING',
        message: 'Hệ thống AI chưa được cấu hình khóa trên máy chủ.',
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    const spokenReply = stripMarkdownForSpeech(rawReply);
    if (!spokenReply) {
      const resp = createJsonResponse(502, {
        ok: false,
        vatCode: 'VAT-502',
        error: 'EMPTY_LIVE_RESPONSE',
        message: 'Tami chưa thể tạo câu trả lời lúc này. Bạn nói lại nhé.',
      });
      res.status(resp.statusCode).send(resp.body);
      return;
    }

    const resp = createJsonResponse(200, {
      ok: true,
      vatCode: 'VAT-200',
      reply: spokenReply,
      usedEphemeralFrame: hadImage,
    });
    res.status(resp.statusCode).send(resp.body);
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Lỗi kết nối AI Live.';
    const resp = createJsonResponse(502, {
      ok: false,
      vatCode: 'VAT-502',
      error: 'LIVE_UPSTREAM_ERROR',
      message: errMsg.includes('429')
        ? 'Hệ thống đang bận, bạn chờ vài giây rồi nói lại nhé.'
        : 'Không thể xử lý giọng nói ngay lúc này. Bạn thử lại nhé.',
    });
    res.status(resp.statusCode).send(resp.body);
  } finally {
    // Immediately drop ephemeral image buffer references from memory
    ephemeralData = null;
    ephemeralMime = null;
  }
}
