import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createJsonResponse } from '../firebaseServer.js';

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

/**
 * Handles ultra-fast Live Voice + Ephemeral Screen/Camera Vision turns.
 * Privacy guarantee:
 * - Always calls Gemini with `store: false`.
 * - Ephemeral image frames are NEVER persisted to disk, Firestore, Storage, or logs.
 * - Base64 frame references are cleared immediately after the request completes.
 */
export async function handleTamiLiveRequest(req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method.toUpperCase() !== 'POST') {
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
    // Strip data URL prefix if caller sent one
    const cleanedBase64 = candidateData.includes(',')
      ? candidateData.slice(candidateData.indexOf(',') + 1)
      : candidateData;
    // Cap payload ~4MB base64 for fast live latency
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

  const client = getLiveGeminiClient();
  if (!client) {
    const resp = createJsonResponse(503, {
      ok: false,
      vatCode: 'VAT-503',
      error: 'GEMINI_KEY_MISSING',
      message: 'Hệ thống AI chưa sẵn sàng. Vui lòng thử lại sau.',
    });
    // Wipe ephemeral refs
    ephemeralData = null;
    ephemeralMime = null;
    res.status(resp.statusCode).send(resp.body);
    return;
  }

  // Keep concise rolling context (last 6 turns) for fast response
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

  contentBlocks.push({
    type: 'text',
    text: finalTextPrompt,
  });

  const hadImage = Boolean(ephemeralData);

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-helium',
      input: contentBlocks,
      system_instruction:
        'Bạn là Tami AI trong chế độ trò chuyện Live giọng nói trực tiếp. Trả lời bằng tiếng Việt tự nhiên, thân thiện, ngắn gọn (1 đến 3 câu súc tích), đi thẳng vào trọng tâm để đọc thành tiếng ngay lập tức. Không dùng ký tự markdown rườm rà (như **, ###, backtick hay bảng). Nếu có ảnh chụp tạm thời từ màn hình hoặc camera, hãy quan sát kỹ và trả lời chính xác nội dung trên đó.',
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });

    const rawReply = interaction.output_text?.trim() || '';
    // Strip light markdown symbols so TTS sounds crisp & natural
    const spokenReply = rawReply
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*_`#>~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!spokenReply) {
      const resp = createJsonResponse(502, {
        ok: false,
        vatCode: 'VAT-502',
        error: 'EMPTY_LIVE_RESPONSE',
        message: 'Tami chưa thể tạo câu trả lời lúc này. Vui lòng nói lại.',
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
        ? 'Hệ thống đang bận, vui lòng chờ vài giây rồi nói lại.'
        : 'Không thể xử lý giọng nói ngay lúc này. Vui lòng thử lại.',
    });
    res.status(resp.statusCode).send(resp.body);
  } finally {
    // Immediately drop ephemeral image buffer references from memory
    ephemeralData = null;
    ephemeralMime = null;
    contentBlocks.length = 0;
  }
}
