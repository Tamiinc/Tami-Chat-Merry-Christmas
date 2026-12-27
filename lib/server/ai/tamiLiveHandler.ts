import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createJsonResponse } from '../firebaseServer.js';
import { executeSmartAiRoute } from './smartRouter.js';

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

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Handles ultra-fast Live Voice + Ephemeral Screen/Camera Vision turns.
 * Uses Gemini Interactions API when available and automatically falls back
 * to the configured multi-provider router (OpenRouter/Groq/Cloudflare/etc.)
 * so Live always works reliably in both local and serverless deployments.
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
  const rawMemoryContext =
    typeof body.memoryContext === 'string' ? body.memoryContext.trim().slice(0, 1200) : '';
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

  const historyText = recentHistory
    .map((t) => `${t.role === 'user' ? 'Người dùng' : 'Tami'}: ${t.text}`)
    .join('\n');

  const userPrompt = rawText || 'Hãy mô tả nhanh và rõ ràng những gì đang hiển thị trên màn hình này.';
  const hadImage = Boolean(ephemeralData);

  const systemInstruction = [
    'Bạn là Tami AI trong chế độ trò chuyện Live giọng nói trực tiếp. Trả lời bằng tiếng Việt tự nhiên, thân thiện, ngắn gọn (1 đến 3 câu súc tích), đi thẳng vào trọng tâm để đọc thành tiếng ngay lập tức. Không dùng ký tự markdown rườm rà (như **, ###, backtick hay bảng). Nếu có ảnh chụp tạm thời từ màn hình hoặc camera, hãy quan sát kỹ và trả lời chính xác nội dung trên đó.',
    rawMemoryContext ? `Ký ức đã lưu về người dùng (dùng chính xác khi được hỏi hoặc phù hợp):\n${rawMemoryContext}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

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
    ? `Ngữ cảnh trò chuyện gần đây:\n${historyText}\n\n${hadImage ? '[Người dùng đang chia sẻ hình ảnh/màn hình tạm thời tại khoảnh khắc câu hỏi này]\n' : ''}Câu nói mới của người dùng: ${userPrompt}`
    : `${hadImage ? '[Người dùng đang chia sẻ hình ảnh/màn hình tạm thời tại khoảnh khắc câu hỏi này]\n' : ''}${userPrompt}`;

  contentBlocks.push({ type: 'text', text: finalTextPrompt });

  let spokenReply = '';
  let lastErrorMsg = '';

  try {
    // 1. Primary path: Gemini Interactions API (fast minimal thinking)
    const client = getLiveGeminiClient();
    if (client) {
      try {
        const interaction = await client.interactions.create({
          model: 'gemini-helium',
          input: contentBlocks,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        });
        spokenReply = stripMarkdownForSpeech(interaction.output_text?.trim() || '');
      } catch (err: unknown) {
        lastErrorMsg = err instanceof Error ? err.message : 'Lỗi Gemini Live.';
      }
    }

    // 2. Fallback path: Multi-provider Smart Router (works when Gemini key is absent or busy)
    if (!spokenReply) {
      try {
        const routeRes = await executeSmartAiRoute({
          mode: 'hydrogen',
          reasoningLevel: 'none',
          prompt: rawMemoryContext
            ? `[Ký ức về người dùng]:\n${rawMemoryContext}\n\n[Câu nói trong Live]: ${userPrompt}`
            : userPrompt,
          history: recentHistory,
          images:
            ephemeralMime && ephemeralData
              ? [{ name: 'live-frame.jpg', mimeType: ephemeralMime, base64: ephemeralData }]
              : undefined,
          systemContextSuffix:
            'Chế độ Tami Live giọng nói: Trả lời ngắn gọn 1-3 câu tự nhiên bằng tiếng Việt để đọc thành tiếng ngay, không dùng ký tự markdown.',
          stream: false,
        });
        if (routeRes.ok && routeRes.text?.trim()) {
          spokenReply = stripMarkdownForSpeech(routeRes.text.trim());
        } else if (!routeRes.ok && routeRes.message) {
          lastErrorMsg = routeRes.message;
        }
      } catch (err: unknown) {
        if (!lastErrorMsg && err instanceof Error) {
          lastErrorMsg = err.message;
        }
      }
    }

    if (!spokenReply) {
      const resp = createJsonResponse(502, {
        ok: false,
        vatCode: 'VAT-502',
        error: 'LIVE_UPSTREAM_ERROR',
        message: lastErrorMsg.includes('429')
          ? 'Hệ thống đang bận, vui lòng chờ vài giây rồi nói lại.'
          : 'Không thể xử lý giọng nói ngay lúc này. Vui lòng thử lại.',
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
  } finally {
    ephemeralData = null;
    ephemeralMime = null;
    contentBlocks.length = 0;
  }
}
