import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type { Response as ExpressResponse } from 'express';
import {
  clampReasoningLevel,
  isValidTamiAiMode,
  isValidTamiAiSelectableMode,
  TAMI_AI_MODELS,
  TAMI_AI_MODES,
  TAMI_AI_PLANS,
  TAMI_AI_PROVIDER_GUIDES,
  TAMI_AI_REASONING_LEVELS,
  type TamiAiModeId,
  type TamiAiProviderId,
  type TamiAiReasoningLevel,
  type TamiAiSelectableModeId,
} from '../../shared/tamiAiConfig.js';
import {
  createAiPlanQrActivation,
  getUserAiEntitlements,
  isPaidAiPlanId,
  listAiPlanQrActivations,
  redeemAiPlanQrActivation,
  revokeAiPlanQrActivation,
} from './aiPlans.js';
import { extractSpreadsheetText } from '../../shared/xlsxReader.js';
import {
  assertActiveAccountServer,
  createJsonResponse,
  createRequestId,
  extractBearerToken,
  firestoreDeleteDoc,
  firestoreGetDoc,
  firestoreRunQuery,
  firestoreSetDoc,
  FirestoreRestError,
  getOptionalServiceAccountToken,
  isAdminCaller,
  logServerError,
  logServerEvent,
  mapCaughtServerError,
  resolveFirestoreBearerToken,
  TokenAuthError,
  verifyFirebaseIdToken,
} from '../firebaseServer.js';
import {
  deleteProviderSecret,
  getMaskedProvidersStatus,
  getResolvedProviderSecrets,
  recordProviderHealthTest,
  saveProviderSecret,
} from './providerConfig.js';
import { testCloudflareConnection } from './providers/cloudflare.js';
import { testGroqConnection } from './providers/groq.js';
import { testOpenRouterConnection } from './providers/openrouter.js';
import { testViettelAiConnection } from './providers/viettelai.js';

let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioAiKey = '';

function getAudioAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  if (!key) return null;
  if (!cachedAudioAi || cachedAudioAiKey !== key) {
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAudioAiKey = key;
  }
  return cachedAudioAi;
}

const TTS_VOICE_PRESETS: Record<'zephyr' | 'kore' | 'puck', { voice: string; style: string }> = {
  zephyr: {
    voice: 'Zephyr',
    style:
      'Sweet, gentle, warm, melodious young Vietnamese female voice with soft natural phrasing, tender smile, and crystal-clear soothing pronunciation.',
  },
  kore: {
    voice: 'Kore',
    style:
      'Warm, expressive, graceful Vietnamese female narrator voice with soothing cadence, calm empathy, and natural conversational flow.',
  },
  puck: {
    voice: 'Puck',
    style:
      'Bright, cheerful, friendly, lively Vietnamese companion voice with pleasant upbeat tone and effortless clarity.',
  },
};
import type { ProviderInlineImage } from './providers/types.js';
import { executeSmartAiRoute } from './smartRouter.js';
import {
  commitAiQuotaTurn,
  getUserAiQuotaSnapshot,
  releaseAiQuotaTurn,
  reserveAiQuotaTurn,
} from './usageQuota.js';

export interface TamiAiHttpRequest {
  httpMethod: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  query?: Record<string, string | string[] | undefined>;
  actionHint?: string;
  rawRes?: ExpressResponse;
  clientIp?: string;
}

export interface TamiAiHttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  handledStream?: boolean;
}

interface AttachmentPayload {
  id?: string;
  name?: string;
  mimeType?: string;
  kind?: 'image' | 'document' | 'code';
  base64?: string;
  textContent?: string;
}

export const TITANIUM_ADMIN_ONLY_MESSAGE =
  'Chế độ Radon 8.0 (Bảo mật) chỉ dành cho quản trị viên hoặc gói Tami Business.';

export interface AttachmentExtractionReportItem {
  name: string;
  format: string;
  status: 'processed' | 'vision' | 'failed' | 'unsupported';
  error?: string;
}

export function isTitaniumAllowedForCaller(mode: TamiAiModeId, callerIsAdmin: boolean): boolean {
  if (mode !== 'titanium') return true;
  return Boolean(callerIsAdmin);
}

const VALID_PROVIDERS: readonly TamiAiProviderId[] = ['cloudflare', 'openrouter', 'groq', 'viettelai'];
const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
]);
const ALLOWED_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const TEXT_CODE_EXTS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'xml', 'yaml', 'yml', 'ini',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'java', 'go', 'rs', 'cpp', 'c', 'h',
  'cs', 'php', 'rb', 'sql', 'html', 'htm', 'css', 'scss', 'sh', 'bash', 'kt', 'swift', 'dart',
]);

const MAX_PROMPT_CHARS = 32_000;
const MAX_ATTACHMENT_TEXT = 45_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_DOC_BYTES = 15 * 1024 * 1024;

async function writeTitaniumAuditLog(entry: {
  uid: string;
  email?: string | null;
  isAdmin: boolean;
  requestId: string;
  status: 'allowed_success' | 'allowed_failed' | 'blocked_unauthorized' | 'blocked_cooldown';
  reason?: string;
  latencyMs?: number;
}): Promise<void> {
  const nowMs = Date.now();
  const payload = {
    uid: entry.uid,
    email: entry.email || '',
    isAdmin: entry.isAdmin,
    requestId: entry.requestId,
    status: entry.status,
    reason: (entry.reason || '').slice(0, 300),
    latencyMs: typeof entry.latencyMs === 'number' ? entry.latencyMs : null,
    timestampMs: nowMs,
  };
  logServerEvent('tami_ai_titanium_audit', payload);
  try {
    const svcToken = await getOptionalServiceAccountToken().catch(() => null);
    if (!svcToken) return;
    const logId = `ti_${nowMs}_${crypto.randomBytes(4).toString('hex')}`;
    await firestoreSetDoc(`titanium_audit_logs/${logId}`, payload, svcToken);
  } catch {
    // Never block user request on audit write failure after structured log
  }
}

function isValidProviderId(val: unknown): val is TamiAiProviderId {
  return VALID_PROVIDERS.includes(val as TamiAiProviderId);
}

function getQueryString(
  query: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  const val = query?.[key];
  if (Array.isArray(val)) return String(val[0] || '');
  return typeof val === 'string' ? val : '';
}

function parseBodyObject(body: unknown): Record<string, any> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(body)) {
    try {
      const parsed = JSON.parse(body.toString('utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof body === 'object' ? (body as Record<string, any>) : {};
}

function stripDataUrl(raw: string): { base64: string; mimeType?: string } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/i);
  if (match) return { mimeType: match[1].toLowerCase(), base64: match[2].trim() };
  return { base64: trimmed };
}

function getFileExt(name: string): string {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1) : '';
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  const mod: any = await import('pdf-parse');
  if (typeof mod.PDFParse === 'function') {
    const parser = new mod.PDFParse({ data: buffer });
    try {
      const res = await parser.getText();
      return String(res?.text || '').trim();
    } finally {
      await parser.destroy().catch(() => {});
    }
  }
  if (typeof mod.default === 'function') {
    const res = await mod.default(buffer);
    return String(res?.text || '').trim();
  }
  return '';
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zipMod = await import('jszip');
  const JSZipCtor = (zipMod as any).default || zipMod;
  const zip = await JSZipCtor.loadAsync(buffer);
  const slides = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1] || 0) - Number(b.match(/slide(\d+)/i)?.[1] || 0));

  const sections: string[] = [];
  for (const slidePath of slides.slice(0, 80)) {
    const rawXml = await zip.file(slidePath)?.async('string');
    const xml = typeof rawXml === 'string' ? rawXml : '';
    if (!xml) continue;
    const text = Array.from(xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g))
      .map((m) => m[1] || '')
      .join(' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
    if (text) sections.push(text);
  }
  return sections.join('\n\n').trim();
}

async function parseAttachmentsForRouter(
  attachments: AttachmentPayload[],
  unlimitedImages = false
): Promise<{
  images: ProviderInlineImage[];
  documentContext: string;
  report: AttachmentExtractionReportItem[];
}> {
  const images: ProviderInlineImage[] = [];
  const blocks: string[] = [];
  const report: AttachmentExtractionReportItem[] = [];

  const maxItems = unlimitedImages ? Math.min(40, attachments.length) : Math.min(8, attachments.length);
  let docCount = 0;

  for (let i = 0; i < maxItems; i++) {
    const att = attachments[i];
    if (!att || typeof att.name !== 'string') continue;
    const safeName = att.name.replace(/[\r\n\0]/g, '').trim().slice(0, 140) || `file-${i + 1}`;
    const ext = getFileExt(safeName);
    const formatLabel = ext.toUpperCase() || 'FILE';
    const rawMime = String(att.mimeType || '').toLowerCase();
    const looksLikeImage = ALLOWED_IMAGE_MIME.has(rawMime) || ALLOWED_IMAGE_EXTS.has(ext);
    if (!looksLikeImage) {
      docCount += 1;
      if (docCount > 8) continue;
    }

    if (typeof att.textContent === 'string' && att.textContent.trim() && !ALLOWED_IMAGE_MIME.has(rawMime)) {
      blocks.push(
        `=== TÀI LIỆU #${i + 1}: ${safeName} (${formatLabel}) ===\n${att.textContent.trim().slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
      );
      report.push({ name: safeName, format: formatLabel, status: 'processed' });
      continue;
    }

    if (typeof att.base64 !== 'string' || !att.base64.trim()) {
      report.push({
        name: safeName,
        format: formatLabel,
        status: 'failed',
        error: 'Không có dữ liệu nội dung để đọc tệp.',
      });
      continue;
    }
    const stripped = stripDataUrl(att.base64);
    const mimeType = rawMime || stripped.mimeType || '';
    const byteSize = Math.floor((stripped.base64.length * 3) / 4);

    if (ALLOWED_IMAGE_MIME.has(mimeType) || ALLOWED_IMAGE_EXTS.has(ext)) {
      if (byteSize > MAX_IMAGE_BYTES) {
        throw new Error(`Ảnh "${safeName}" vượt quá giới hạn 10 MB.`);
      }
      images.push({
        name: safeName,
        mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType || 'image/jpeg',
        base64: stripped.base64,
      });
      report.push({ name: safeName, format: formatLabel, status: 'vision' });
      continue;
    }

    if (byteSize > MAX_DOC_BYTES) {
      throw new Error(`Tệp "${safeName}" vượt quá giới hạn 15 MB.`);
    }

    try {
      const buffer = Buffer.from(stripped.base64, 'base64');
      if (TEXT_CODE_EXTS.has(ext)) {
        const text = buffer.toString('utf8').trim();
        if (text) {
          blocks.push(
            `=== TÀI LIỆU #${i + 1}: ${safeName} (${formatLabel}) ===\n${text.slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
          );
          report.push({ name: safeName, format: formatLabel, status: 'processed' });
        } else {
          report.push({ name: safeName, format: formatLabel, status: 'failed', error: 'Tệp văn bản trống.' });
        }
      } else if (ext === 'pdf' || mimeType === 'application/pdf') {
        const text = await extractPdfText(buffer);
        if (text) {
          blocks.push(
            `=== TÀI LIỆU #${i + 1}: ${safeName} (PDF) ===\n${text.slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
          );
          report.push({ name: safeName, format: 'PDF', status: 'processed' });
        } else {
          report.push({
            name: safeName,
            format: 'PDF',
            status: 'failed',
            error: 'Không trích xuất được văn bản từ PDF (có thể là PDF dạng ảnh quét).',
          });
        }
      } else if (ext === 'docx') {
        const mammothMod: any = await import('mammoth');
        const extractor = mammothMod.extractRawText || mammothMod.default?.extractRawText;
        const res = extractor ? await extractor({ buffer }) : { value: '' };
        const text = (res?.value || '').trim();
        if (text) {
          blocks.push(
            `=== TÀI LIỆU #${i + 1}: ${safeName} (DOCX) ===\n${text.slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
          );
          report.push({ name: safeName, format: 'DOCX', status: 'processed' });
        } else {
          report.push({ name: safeName, format: 'DOCX', status: 'failed', error: 'Không có văn bản trong DOCX.' });
        }
      } else if (ext === 'xlsx' || ext === 'xls') {
        const text = await extractSpreadsheetText(buffer, safeName);
        if (text) {
          blocks.push(
            `=== TÀI LIỆU #${i + 1}: ${safeName} (${formatLabel}) ===\n${text.slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
          );
          report.push({ name: safeName, format: formatLabel, status: 'processed' });
        } else {
          report.push({ name: safeName, format: formatLabel, status: 'failed', error: 'Bảng tính không có dữ liệu đọc được.' });
        }
      } else if (ext === 'pptx') {
        const text = await extractPptxText(buffer);
        if (text) {
          blocks.push(
            `=== TÀI LIỆU #${i + 1}: ${safeName} (PPTX) ===\n${text.slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT TÀI LIỆU ===`
          );
          report.push({ name: safeName, format: 'PPTX', status: 'processed' });
        } else {
          report.push({ name: safeName, format: 'PPTX', status: 'failed', error: 'Không trích xuất được chữ trong PPTX.' });
        }
      } else if (ext === 'doc' || ext === 'ppt') {
        report.push({
          name: safeName,
          format: formatLabel,
          status: 'unsupported',
          error: `Định dạng cũ .${ext} chưa hỗ trợ đọc trực tiếp trên máy chủ; vui lòng chuyển sang .${ext}x hoặc .pdf.`,
        });
      } else {
        report.push({
          name: safeName,
          format: formatLabel,
          status: 'unsupported',
          error: `Hệ thống chưa hỗ trợ trích xuất trực tiếp định dạng .${ext || 'unknown'}.`,
        });
      }
    } catch (err: any) {
      report.push({
        name: safeName,
        format: formatLabel,
        status: 'failed',
        error: err?.message || `Lỗi khi đọc tệp ${safeName}.`,
      });
    }
  }

  return {
    images,
    documentContext: blocks.join('\n\n'),
    report,
  };
}

function formatSseEvent(event: string, data: Record<string, unknown>): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function handleTamiAiRequest(
  req: TamiAiHttpRequest
): Promise<TamiAiHttpResponse> {
  const method = req.httpMethod.toUpperCase();
  if (method === 'OPTIONS') {
    return createJsonResponse(204, {}, {
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Tami-Device-Id',
    });
  }

  const requestId = createRequestId();
  const action = (req.actionHint || getQueryString(req.query, 'action') || '').trim().toLowerCase();
  const body = parseBodyObject(req.body);

  // Authenticate caller (required for quota isolation, Titanium lock, and admin secret management)
  const bearer = extractBearerToken(req.headers);
  if (!bearer) {
    return createJsonResponse(401, {
      ok: false,
      error: 'AUTH_REQUIRED',
      message: 'Vui lòng đăng nhập tài khoản Tami Chat để sử dụng Tami AI.',
      requestId,
    });
  }

  let user;
  let accountUserData: Record<string, any> | null = null;
  try {
    user = await verifyFirebaseIdToken(bearer);
    const [dbToken] = await Promise.all([
      resolveFirestoreBearerToken(bearer),
      method === 'POST' ? getResolvedProviderSecrets().catch(() => ({})) : Promise.resolve({}),
    ]);
    const accountCheck = await assertActiveAccountServer(user.uid, dbToken, user);
    accountUserData = accountCheck.userData;
  } catch (err: any) {
    if (err instanceof TokenAuthError) {
      return createJsonResponse(err.status, {
        ok: false,
        error: err.message,
        message: 'Phiên đăng nhập không hợp lệ hoặc tài khoản không hoạt động.',
        requestId,
      });
    }
    return createJsonResponse(401, {
      ok: false,
      error: 'INVALID_AUTH',
      message: 'Không thể xác thực tài khoản.',
      requestId,
    });
  }

  const callerIsAdmin = isAdminCaller(user);

  // =========================================================================
  // 1. GET /api/ai/status — Real-time Quota, Plan Entitlements & Readiness
  // =========================================================================
  if (method === 'GET' && (action === 'status' || action === 'quota')) {
    try {
      const entitlements = await getUserAiEntitlements(user.uid, callerIsAdmin, accountUserData);
      const [quota, masked] = await Promise.all([
        getUserAiQuotaSnapshot(user.uid, entitlements),
        getMaskedProvidersStatus(),
      ]);
      return createJsonResponse(200, {
        ok: true,
        isAdmin: callerIsAdmin,
        ready:
          masked.hasAnyConfigured ||
          Boolean(process.env.GEMINI_API_KEY?.trim()) ||
          Boolean(process.env.DEEPSEEK_API_KEY?.trim()) ||
          Boolean(process.env.XAI_API_KEY?.trim()),
        modes: TAMI_AI_MODES,
        entitlements,
        plans: Object.values(TAMI_AI_PLANS),
        reasoningLevels: TAMI_AI_REASONING_LEVELS,
        quota,
        requestId,
      });
    } catch (err: any) {
      return mapCaughtServerError(err, {
        requestId,
        event: 'tami_ai_status_error',
        defaultError: 'STATUS_FETCH_FAILED',
        defaultMessage: 'Không thể tải trạng thái hạn mức Tami AI.',
        extraLog: { uid: user.uid },
      });
    }
  }

  // =========================================================================
  // 1B. AI SUBSCRIPTION PLANS & ADMIN QR ACTIVATION ENDPOINTS
  // =========================================================================
  if (
    action === 'plans' ||
    action === 'plan_qr_create' ||
    action === 'plan_qr_list' ||
    action === 'plan_qr_revoke' ||
    action === 'plan_redeem'
  ) {
    if (method === 'GET' && action === 'plans') {
      try {
        const entitlements = await getUserAiEntitlements(user.uid, callerIsAdmin, accountUserData);
        const quota = await getUserAiQuotaSnapshot(user.uid, entitlements);
        return createJsonResponse(200, {
          ok: true,
          isAdmin: callerIsAdmin,
          entitlements,
          plans: Object.values(TAMI_AI_PLANS),
          quota,
          requestId,
        });
      } catch (err: any) {
        return mapCaughtServerError(err, {
          requestId,
          event: 'tami_ai_plans_error',
          defaultError: 'PLANS_FETCH_FAILED',
          defaultMessage: 'Không thể tải thông tin gói Tami AI.',
          extraLog: { uid: user.uid },
        });
      }
    }

    if (action === 'plan_redeem' && method === 'POST') {
      const redemption = await redeemAiPlanQrActivation({
        uid: user.uid,
        email: user.email || '',
        rawPayload: typeof body.qrPayload === 'string' ? body.qrPayload : typeof body.rawPayload === 'string' ? body.rawPayload : undefined,
        codeId: typeof body.codeId === 'string' ? body.codeId : undefined,
        code: typeof body.code === 'string' ? body.code : undefined,
        sig:
          typeof body.sig === 'string'
            ? body.sig
            : typeof body.signature === 'string'
              ? body.signature
              : undefined,
      });
      if (!redemption.ok) {
        return createJsonResponse(redemption.statusCode, {
          ok: false,
          error: redemption.error,
          message: redemption.message,
          requestId,
        });
      }
      const effectiveEntitlements = await getUserAiEntitlements(user.uid, callerIsAdmin);
      const updatedQuota = await getUserAiQuotaSnapshot(user.uid, effectiveEntitlements);
      return createJsonResponse(200, {
        ok: true,
        planId: redemption.planId,
        planName: redemption.planName,
        message: redemption.message,
        entitlements: effectiveEntitlements,
        quota: updatedQuota,
        requestId,
      });
    }

    if (!callerIsAdmin) {
      return createJsonResponse(403, {
        ok: false,
        error: 'ADMIN_ONLY',
        message: 'Chỉ quản trị viên mới có quyền tạo hoặc quản lý mã QR kích hoạt gói AI.',
        requestId,
      });
    }

    if (action === 'plan_qr_list' && method === 'GET') {
      const codes = await listAiPlanQrActivations();
      return createJsonResponse(200, {
        ok: true,
        codes,
        requestId,
      });
    }

    if (action === 'plan_qr_create' && method === 'POST') {
      if (!isPaidAiPlanId(body.planId)) {
        return createJsonResponse(400, {
          ok: false,
          error: 'INVALID_PLAN',
          message: 'Vui lòng chọn gói hợp lệ: Plus, Pro, Max hoặc Tami Business.',
          requestId,
        });
      }
      const originHeader =
        typeof req.headers.origin === 'string'
          ? req.headers.origin
          : typeof body.originUrl === 'string'
            ? body.originUrl
            : undefined;
      const qr = await createAiPlanQrActivation({
        planId: body.planId,
        adminUid: user.uid,
        adminEmail: user.email || '',
        ttlMinutes: typeof body.ttlMinutes === 'number' ? body.ttlMinutes : undefined,
        note: typeof body.note === 'string' ? body.note : undefined,
        originUrl: originHeader,
      });
      return createJsonResponse(200, {
        ok: true,
        qr,
        requestId,
      });
    }

    if (action === 'plan_qr_revoke' && method === 'POST') {
      const codeId = typeof body.codeId === 'string' ? body.codeId : '';
      const revoked = await revokeAiPlanQrActivation(codeId, user.uid);
      if (!revoked.ok) {
        return createJsonResponse(400, {
          ok: false,
          error: 'REVOKE_FAILED',
          message: revoked.error,
          requestId,
        });
      }
      return createJsonResponse(200, {
        ok: true,
        codeId,
        message: 'Đã thu hồi mã QR kích hoạt gói.',
        requestId,
      });
    }
  }

  // =========================================================================
  // 2. ADMIN PROVIDER MANAGEMENT (/api/ai/providers, save, test, delete)
  // =========================================================================
  if (
    action === 'providers' ||
    action === 'providers_save' ||
    action === 'providers_test' ||
    action === 'providers_delete'
  ) {
    if (!callerIsAdmin) {
      return createJsonResponse(403, {
        ok: false,
        error: 'ADMIN_ONLY',
        message: 'Chỉ tài khoản quản trị viên mới có quyền quản lý kết nối API Tami AI.',
        requestId,
      });
    }

    if (method === 'GET' && action === 'providers') {
      const status = await getMaskedProvidersStatus();
      return createJsonResponse(200, {
        ok: true,
        ...status,
        models: TAMI_AI_MODELS,
        guides: TAMI_AI_PROVIDER_GUIDES,
        requestId,
      });
    }

    if (method === 'POST' && action === 'providers_save') {
      const provider = body.provider;
      if (!isValidProviderId(provider)) {
        return createJsonResponse(400, {
          ok: false,
          error: 'INVALID_PROVIDER',
          message: 'Nhà cung cấp không hợp lệ (cloudflare, openrouter, groq hoặc viettelai).',
          requestId,
        });
      }

      try {
        const saved = await saveProviderSecret(provider, {
          accountId: typeof body.accountId === 'string' ? body.accountId : undefined,
          apiToken: typeof body.apiToken === 'string' ? body.apiToken : undefined,
          apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
          baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
          model: typeof body.model === 'string' ? body.model : undefined,
        });
        const masked = await getMaskedProvidersStatus();
        return createJsonResponse(200, {
          ok: true,
          saved,
          ...masked,
          message:
            saved.persistence === 'firestore_encrypted'
              ? 'Đã mã hóa và lưu kết nối an toàn trên backend.'
              : 'Đã lưu tạm trong bộ nhớ bảo mật server. Để giữ vĩnh viễn sau khi restart serverless, hãy cấu hình thêm biến môi trường tương ứng.',
          requestId,
        });
      } catch (err: any) {
        return createJsonResponse(400, {
          ok: false,
          error: 'SAVE_FAILED',
          message: err?.message || 'Không thể lưu thông tin kết nối.',
          requestId,
        });
      }
    }

    if (method === 'POST' && action === 'providers_test') {
      const provider = body.provider;
      if (!isValidProviderId(provider)) {
        return createJsonResponse(400, {
          ok: false,
          error: 'INVALID_PROVIDER',
          message: 'Nhà cung cấp không hợp lệ.',
          requestId,
        });
      }

      const resolved = await getResolvedProviderSecrets();
      let result;

      if (provider === 'cloudflare') {
        const accountId =
          typeof body.accountId === 'string' && body.accountId.trim()
            ? body.accountId.trim()
            : resolved.cloudflare?.accountId || '';
        const apiToken =
          typeof body.apiToken === 'string' && body.apiToken.trim()
            ? body.apiToken.trim()
            : typeof body.apiKey === 'string' && body.apiKey.trim()
              ? body.apiKey.trim()
              : resolved.cloudflare?.apiToken || '';
        result = await testCloudflareConnection({ accountId, apiToken });
      } else if (provider === 'openrouter') {
        const apiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim()
            ? body.apiKey.trim()
            : resolved.openrouter?.apiKey || '';
        result = await testOpenRouterConnection({ apiKey });
      } else if (provider === 'groq') {
        const apiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim()
            ? body.apiKey.trim()
            : resolved.groq?.apiKey || '';
        result = await testGroqConnection({ apiKey });
      } else {
        const apiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim()
            ? body.apiKey.trim()
            : resolved.viettelai?.apiKey || '';
        const baseUrl =
          typeof body.baseUrl === 'string' && body.baseUrl.trim()
            ? body.baseUrl.trim()
            : resolved.viettelai?.baseUrl;
        const model =
          typeof body.model === 'string' && body.model.trim()
            ? body.model.trim()
            : resolved.viettelai?.model;
        result = await testViettelAiConnection({ apiKey, baseUrl, model });
      }

      recordProviderHealthTest(result);
      const masked = await getMaskedProvidersStatus();
      return createJsonResponse(result.ok ? 200 : 400, {
        ok: result.ok,
        testResult: result,
        ...masked,
        requestId,
      });
    }

    if (method === 'POST' && action === 'providers_delete') {
      const provider = body.provider;
      if (!isValidProviderId(provider)) {
        return createJsonResponse(400, {
          ok: false,
          error: 'INVALID_PROVIDER',
          message: 'Nhà cung cấp không hợp lệ.',
          requestId,
        });
      }
      await deleteProviderSecret(provider);
      const masked = await getMaskedProvidersStatus();
      return createJsonResponse(200, {
        ok: true,
        ...masked,
        message: 'Đã xóa thông tin xác thực đã lưu trên backend.',
        requestId,
      });
    }
  }

  // =========================================================================
  // 3. CROSS-DEVICE CONVERSATIONS & ACTIVITY HISTORY (Strictly Owner-Isolated)
  // =========================================================================
  if (action === 'conversations' || action === 'conversations_rename') {
    const dbToken = await resolveFirestoreBearerToken(bearer);
    const parent = `users/${encodeURIComponent(user.uid)}`;

    if (action === 'conversations_rename' && method === 'POST') {
      const convId = String(body.id || '').trim();
      const newTitle = String(body.title || '').trim().slice(0, 140);
      if (!convId || !/^[A-Za-z0-9_-]{3,80}$/.test(convId)) {
        return createJsonResponse(400, { ok: false, error: 'INVALID_ID', message: 'Mã cuộc trò chuyện không hợp lệ.', requestId });
      }
      if (!newTitle) {
        return createJsonResponse(400, { ok: false, error: 'EMPTY_TITLE', message: 'Tên cuộc trò chuyện không được để trống.', requestId });
      }
      const docPath = `${parent}/ai_conversations/${encodeURIComponent(convId)}`;
      const existing = await firestoreGetDoc(docPath, dbToken).catch(() => ({ exists: false, data: null as any }));
      if (!existing.exists || !existing.data || existing.data.uid !== user.uid) {
        return createJsonResponse(404, { ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy cuộc trò chuyện.', requestId });
      }
      const updated = {
        ...existing.data,
        title: newTitle,
        updatedAtMs: Date.now(),
      };
      await firestoreSetDoc(docPath, updated, dbToken);
      return createJsonResponse(200, { ok: true, conversation: { id: convId, ...updated }, requestId });
    }

    if (method === 'GET') {
      try {
        const rows = await firestoreRunQuery(
          {
            from: [{ collectionId: 'ai_conversations' }],
            orderBy: [{ field: { fieldPath: 'updatedAtMs' }, direction: 'DESCENDING' }],
            limit: 60,
          },
          dbToken,
          parent
        );
        return createJsonResponse(200, {
          ok: true,
          conversations: rows
            .filter((r) => r.data?.uid === user.uid)
            .map((r) => ({ id: r.id, ...r.data })),
          requestId,
        });
      } catch {
        return createJsonResponse(200, { ok: true, conversations: [], requestId });
      }
    }

    if (method === 'POST') {
      const convId =
        typeof body.id === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(body.id)
          ? body.id
          : `tami_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const title = String(body.title || 'Cuộc trò chuyện mới').trim().slice(0, 140);
      const mode: TamiAiSelectableModeId = isValidTamiAiSelectableMode(body.mode) ? body.mode : 'auto';
      const status = body.status === 'completed' ? 'completed' : 'active';
      const rawMessages = Array.isArray(body.messages) ? body.messages.slice(-60) : [];
      const sanitizedMessages = rawMessages
        .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant'))
        .map((m: any) => {
          const safeAttachments = Array.isArray(m.attachmentsSummary)
            ? m.attachmentsSummary.slice(0, 24).map((a: any) => ({
                id: String(a.id || '').slice(0, 64),
                name: String(a.name || 'file').slice(0, 140),
                formatLabel: String(a.formatLabel || '').slice(0, 16),
                size: Math.max(0, Number(a.size) || 0),
                kind: a.kind === 'image' || a.kind === 'code' ? a.kind : 'document',
                ...(typeof a.url === 'string' && /^https:\/\//i.test(a.url)
                  ? { url: a.url.slice(0, 1200) }
                  : {}),
                ...(typeof a.storagePath === 'string' && a.storagePath.startsWith(`ai_attachments/${user.uid}/`)
                  ? { storagePath: a.storagePath.slice(0, 300) }
                  : {}),
                ...(typeof a.extractStatus === 'string' ? { extractStatus: a.extractStatus.slice(0, 24) } : {}),
              }))
            : [];
          const safeImageUrl =
            typeof m.imageUrl === 'string' &&
            (/^https:\/\//i.test(m.imageUrl) || (m.imageUrl.startsWith('data:image/') && m.imageUrl.length < 700_000))
              ? m.imageUrl
              : undefined;
          return {
            id: String(m.id || `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).slice(0, 64),
            role: m.role,
            text: String(m.text || '').slice(0, 12_000),
            ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
            ...(safeAttachments.length > 0 ? { attachmentsSummary: safeAttachments } : {}),
            mode: isValidTamiAiSelectableMode(m.mode) ? m.mode : mode,
            createdAtMs: Number(m.createdAtMs) || Date.now(),
          };
        });
      const nowMs = Date.now();
      const docData = {
        uid: user.uid,
        title,
        mode,
        status,
        messageCount: sanitizedMessages.length,
        previewText:
          sanitizedMessages[sanitizedMessages.length - 1]?.text?.slice(0, 140) || title,
        messages: sanitizedMessages,
        updatedAtMs: nowMs,
        createdAtMs: Number(body.createdAtMs) || nowMs,
      };
      try {
        await firestoreSetDoc(`${parent}/ai_conversations/${encodeURIComponent(convId)}`, docData, dbToken);
        return createJsonResponse(200, { ok: true, conversation: { id: convId, ...docData }, requestId });
      } catch (err: any) {
        return mapCaughtServerError(err, {
          requestId,
          event: 'tami_ai_conv_save_error',
          defaultError: 'CONV_SAVE_FAILED',
          defaultMessage: 'Không thể lưu lịch sử trò chuyện lên máy chủ.',
          extraLog: { uid: user.uid, convId },
        });
      }
    }

    if (method === 'DELETE') {
      const convId = getQueryString(req.query, 'id') || String(body.id || '');
      if (!convId || !/^[A-Za-z0-9_-]{3,80}$/.test(convId)) {
        return createJsonResponse(400, { ok: false, error: 'INVALID_ID', requestId });
      }
      await firestoreDeleteDoc(`${parent}/ai_conversations/${encodeURIComponent(convId)}`, dbToken);
      return createJsonResponse(200, { ok: true, deletedId: convId, requestId });
    }
  }

  // =========================================================================
  // 3B. POST /api/ai/tts — Sweet Vietnamese Text-to-Speech (Gemini 3.8 TTS)
  // =========================================================================
  if (action === 'tts') {
    if (method !== 'POST') {
      return createJsonResponse(405, {
        ok: false,
        error: 'METHOD_NOT_ALLOWED',
        message: 'Chỉ hỗ trợ phương thức POST.',
        requestId,
      });
    }

    const rawText = typeof body.text === 'string' ? body.text : '';
    const cleanedText = rawText
      .replace(/```[\s\S]*?```/g, ' đoạn mã ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/https?:\/\/\S+/g, ' liên kết ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_~#>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3200);

    if (!cleanedText) {
      return createJsonResponse(400, {
        ok: false,
        error: 'EMPTY_TTS_TEXT',
        message: 'Không có nội dung văn bản để đọc.',
        requestId,
      });
    }

    const rawVoice = String(body.voice || 'zephyr').trim().toLowerCase();
    const voiceKey: 'zephyr' | 'kore' | 'puck' =
      rawVoice === 'kore' || rawVoice === 'puck' ? rawVoice : 'zephyr';
    const preset = TTS_VOICE_PRESETS[voiceKey];

    const audioAi = getAudioAiClient();
    if (!audioAi) {
      return createJsonResponse(503, {
        ok: false,
        error: 'TTS_UNAVAILABLE',
        message: 'Máy chủ chưa cấu hình dịch vụ đọc giọng nói.',
        requestId,
      });
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanedText,
            annotations: [
              {
                type: 'speech_metadata',
                style: preset.style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'vi-VN',
              voice: preset.voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return createJsonResponse(502, {
          ok: false,
          error: 'TTS_EMPTY_AUDIO',
          message: 'Không tạo được âm thanh giọng đọc lúc này.',
          requestId,
        });
      }

      return createJsonResponse(200, {
        ok: true,
        voice: voiceKey,
        mimeType: audio.mime_type || 'audio/wav',
        audioBase64: audio.data,
        requestId,
      });
    } catch (err: any) {
      logServerError('tami_ai_tts_error', err, { requestId, uid: user.uid, voice: voiceKey });
      const status = Number(err?.status || err?.statusCode) || 502;
      return createJsonResponse(status >= 400 && status < 600 ? status : 502, {
        ok: false,
        error: 'TTS_GENERATION_FAILED',
        message: 'Không thể tạo giọng đọc AI lúc này. Vui lòng thử lại.',
        requestId,
      });
    }
  }

  // =========================================================================
  // 4. POST /api/ai/stream (or POST /api/chat) — Smart Router + RBAC + Quota
  // =========================================================================
  if (method !== 'POST') {
    return createJsonResponse(405, {
      ok: false,
      error: 'METHOD_NOT_ALLOWED',
      message: 'Chỉ hỗ trợ GET/POST.',
      requestId,
    });
  }

  const entitlements = await getUserAiEntitlements(user.uid, callerIsAdmin, accountUserData);
  const requestedMode: TamiAiSelectableModeId = isValidTamiAiSelectableMode(body.mode)
    ? body.mode
    : 'auto';
  const reasoningLevel: TamiAiReasoningLevel = clampReasoningLevel(
    body.reasoningLevel,
    callerIsAdmin
  );

  // STRICT BACKEND RBAC FOR MANUAL MODEL UNLOCKS & TITANIUM (never trust frontend!)
  if (requestedMode !== 'auto' && !entitlements.unlockedModes.includes(requestedMode)) {
    if (requestedMode === 'titanium') {
      await writeTitaniumAuditLog({
        uid: user.uid,
        email: user.email,
        isAdmin: callerIsAdmin,
        requestId,
        status: 'blocked_unauthorized',
        reason: 'Caller lacks Business/Admin entitlement for Titanium',
      });
      return createJsonResponse(403, {
        ok: false,
        error: 'TITANIUM_ADMIN_ONLY',
        message: 'Chế độ Radon 8.0 (Bảo mật) chỉ khả dụng với gói Tami Business hoặc tài khoản quản trị viên.',
        requestId,
      });
    }
    return createJsonResponse(403, {
      ok: false,
      error: 'MODEL_LOCKED',
      message: `Mô hình ${TAMI_AI_MODES.find((m) => m.id === requestedMode)?.displayName || requestedMode} đang bị khóa ở gói hiện tại. Vui lòng dùng chế độ Tự động hoặc nâng cấp gói.`,
      requestId,
    });
  }

  const quotaModeBucket: TamiAiModeId = requestedMode === 'auto' ? 'hydrogen' : requestedMode;

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT_CHARS) : '';
  const rawAttachments = Array.isArray(body.attachments) ? (body.attachments as AttachmentPayload[]) : [];
  const forceImageGeneration = Boolean(body.generateImage === true || body.tool === 'image');
  const wantsStream = Boolean(action === 'stream' || body.stream === true);
  const rawHistory = Array.isArray(body.history) ? body.history : [];

  if (!prompt && rawAttachments.length === 0) {
    return createJsonResponse(400, {
      ok: false,
      error: 'EMPTY_PROMPT',
      message: 'Vui lòng nhập nội dung câu hỏi hoặc đính kèm tệp.',
      requestId,
    });
  }

  // Prepare attachments before reserving quota (invalid file should never touch quota)
  let images: ProviderInlineImage[] = [];
  let documentContext = '';
  let attachmentReport: AttachmentExtractionReportItem[] = [];
  try {
    const parsed = await parseAttachmentsForRouter(
      rawAttachments,
      entitlements.unlimitedImageUploads
    );
    images = parsed.images;
    documentContext = parsed.documentContext;
    attachmentReport = parsed.report;
  } catch (err: any) {
    return createJsonResponse(400, {
      ok: false,
      error: 'ATTACHMENT_ERROR',
      message: err?.message || 'Không thể đọc tệp đính kèm.',
      requestId,
    });
  }

  if (typeof body.chatTranscript === 'string' && body.chatTranscript.trim()) {
    documentContext = [
      `=== ĐOẠN HỘI THOẠI GẦN ĐÂY ===\n${body.chatTranscript.trim().slice(0, 20_000)}\n=== HẾT HỘI THOẠI ===`,
      documentContext,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (typeof body.documentText === 'string' && body.documentText.trim()) {
    documentContext = [
      `=== NỘI DUNG VĂN BẢN ===\n${body.documentText.trim().slice(0, MAX_ATTACHMENT_TEXT)}\n=== HẾT VĂN BẢN ===`,
      documentContext,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // Atomically reserve 1 quota turn (enforces tier limits & Admin/Business unlimited bypass!)
  const reservation = await reserveAiQuotaTurn(
    user.uid,
    quotaModeBucket,
    requestId,
    entitlements
  );
  if (!reservation.ok) {
    if (requestedMode === 'titanium') {
      await writeTitaniumAuditLog({
        uid: user.uid,
        email: user.email,
        isAdmin: callerIsAdmin,
        requestId,
        status: 'blocked_cooldown',
        reason: reservation.code,
      });
    }
    return createJsonResponse(429, {
      ok: false,
      error: reservation.code,
      message: reservation.message,
      quota: reservation.snapshot,
      requestId,
    });
  }

  // Prepare SSE streaming if requested on Express server
  const res = wantsStream ? req.rawRes : undefined;
  let streamStarted = false;
  let clientClosed = false;
  const abortController = new AbortController();

  const writeSse = (event: string, payload: Record<string, unknown>) => {
    if (!res || clientClosed || res.writableEnded) return;
    try {
      if (!streamStarted) {
        if (!res.headersSent) {
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders?.();
        }
        streamStarted = true;
      }
      res.write(formatSseEvent(event, payload));
    } catch {
      clientClosed = true;
    }
  };

  if (res) {
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        abortController.abort(new Error('CLIENT_DISCONNECTED'));
      }
    });
    writeSse('meta', { requestId, mode: requestedMode, reasoningLevel });
  }

  const sseBuffer: string[] = [];
  const emitEvent = (event: string, payload: Record<string, unknown>) => {
    if (res) {
      writeSse(event, payload);
    } else if (wantsStream) {
      sseBuffer.push(formatSseEvent(event, payload));
    }
  };

  try {
    const messengerSuffix =
      body.tool === 'messenger' || body.tool === 'message'
        ? `Chế độ hỗ trợ tin nhắn: ${body.style || 'reply'}, sắc thái: ${body.tone || 'friendly'}. Đưa ra gợi ý ngắn gọn, tự nhiên để người dùng chọn gửi ngay.`
        : '';

    const failedAttachments = attachmentReport.filter(
      (r) => r.status === 'failed' || r.status === 'unsupported'
    );
    const attachmentHonestySuffix =
      failedAttachments.length > 0
        ? `Lưu ý trung thực về tệp đính kèm: KHÔNG đọc được nội dung các tệp sau, phải báo rõ cho người dùng và không được bịa nội dung:\n${failedAttachments
            .map((f) => `- ${f.name} (${f.format}): ${f.error || 'Không thể xử lý'}`)
            .join('\n')}`
        : '';

    const combinedSuffix = [messengerSuffix, attachmentHonestySuffix].filter(Boolean).join('\n\n');

    const routeResult = await executeSmartAiRoute({
      mode: requestedMode,
      reasoningLevel,
      prompt: prompt || 'Hãy phân tích nội dung đính kèm.',
      history: rawHistory
        .filter((h: any) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
        .map((h: any) => ({ role: h.role, text: h.text })),
      documentContext,
      images,
      forceImageGeneration,
      systemContextSuffix: combinedSuffix || undefined,
      stream: wantsStream,
      onStatus: (label) => emitEvent('status', { label }),
      onDelta: wantsStream ? (chunk) => emitEvent('delta', { chunk }) : undefined,
      signal: abortController.signal,
    });

    if (!routeResult.ok) {
      // Release reserved turn — users are NEVER charged for failed/unconfigured requests!
      const restoredQuota = await releaseAiQuotaTurn(user.uid, quotaModeBucket, entitlements);
      if (requestedMode === 'titanium') {
        await writeTitaniumAuditLog({
          uid: user.uid,
          email: user.email,
          isAdmin: callerIsAdmin,
          requestId,
          status: 'allowed_failed',
          reason: routeResult.code,
        });
      }
      logServerEvent('tami_ai_route_failed', {
        requestId,
        uid: user.uid,
        mode: requestedMode,
        reasoningLevel,
        code: routeResult.code,
        attemptsCount: routeResult.attempts.length,
      });

      const errorPayload: Record<string, unknown> = {
        ok: false,
        error: routeResult.code,
        message: routeResult.message,
        quota: restoredQuota,
        attachmentReport,
        requestId,
        ...(callerIsAdmin ? { attempts: routeResult.attempts } : {}),
      };

      if (res) {
        emitEvent('error', errorPayload);
        res.end();
        return { statusCode: 200, headers: {}, body: '', handledStream: true };
      }
      if (wantsStream) {
        sseBuffer.push(formatSseEvent('error', errorPayload));
        return {
          statusCode: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          },
          body: sseBuffer.join(''),
        };
      }
      return createJsonResponse(
        routeResult.code === 'NO_PROVIDER_CONFIGURED' ? 503 : 502,
        errorPayload
      );
    }

    // Commit EXACTLY 1 turn (if Admin/Business unlimited, no lock is ever triggered)
    const updatedQuota = await commitAiQuotaTurn(user.uid, quotaModeBucket, entitlements);
    if (requestedMode === 'titanium') {
      await writeTitaniumAuditLog({
        uid: user.uid,
        email: user.email,
        isAdmin: callerIsAdmin,
        requestId,
        status: 'allowed_success',
        latencyMs: routeResult.latencyMs,
      });
    }

    logServerEvent('tami_ai_route_success', {
      requestId,
      uid: user.uid,
      mode: requestedMode,
      reasoningLevel,
      category: routeResult.category,
      difficulty: routeResult.difficulty,
      provider: routeResult.providerUsed,
      model: routeResult.modelUsed,
      failoverCount: routeResult.failoverCount,
      synthesized: routeResult.synthesized,
      latencyMs: routeResult.latencyMs,
      titaniumLocked: requestedMode === 'titanium' && !entitlements.unlimited,
    });

    if (routeResult.imageUrl) {
      emitEvent('image', { imageUrl: routeResult.imageUrl });
    }

    const donePayload: Record<string, unknown> = {
      ok: true,
      requestId,
      mode: requestedMode,
      reasoningLevel,
      text: routeResult.text,
      ...(routeResult.imageUrl ? { imageUrl: routeResult.imageUrl } : {}),
      ...(attachmentReport.length > 0 ? { attachmentReport } : {}),
      quota: updatedQuota,
      ...(callerIsAdmin
        ? {
            adminMeta: {
              provider: routeResult.providerUsed,
              model: routeResult.modelUsed,
              category: routeResult.category,
              difficulty: routeResult.difficulty,
              failoverCount: routeResult.failoverCount,
              synthesized: routeResult.synthesized,
              latencyMs: routeResult.latencyMs,
            },
          }
        : {}),
    };

    if (res) {
      emitEvent('quota', { quota: updatedQuota });
      emitEvent('done', donePayload);
      res.end();
      return { statusCode: 200, headers: {}, body: '', handledStream: true };
    }
    if (wantsStream) {
      sseBuffer.push(formatSseEvent('quota', { quota: updatedQuota }));
      sseBuffer.push(formatSseEvent('done', donePayload));
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
        body: sseBuffer.join(''),
      };
    }

    return createJsonResponse(200, donePayload);
  } catch (err: any) {
    const restoredQuota = await releaseAiQuotaTurn(user.uid, quotaModeBucket, entitlements).catch(() => null);
    logServerError('tami_ai_unhandled_error', err, { requestId, uid: user.uid, mode: requestedMode });
    const statusCode =
      err instanceof FirestoreRestError
        ? err.httpStatus === 429
          ? 429
          : err.httpStatus >= 400
            ? err.httpStatus
            : 503
        : 503;
    const errPayload = {
      ok: false,
      error: statusCode === 429 ? 'AI_QUOTA_RATE_LIMITED' : 'AI_TEMPORARILY_UNAVAILABLE',
      message: 'Tami AI hiện đang có lượng truy cập cao hoặc tạm gián đoạn. Bạn vui lòng thử lại sau giây lát (lượt hỏi của bạn không bị trừ).',
      ...(restoredQuota ? { quota: restoredQuota } : {}),
      requestId,
    };
    if (res) {
      emitEvent('error', errPayload);
      if (!res.writableEnded) res.end();
      return { statusCode: 200, headers: {}, body: '', handledStream: true };
    }
    return createJsonResponse(statusCode, errPayload);
  }
}
