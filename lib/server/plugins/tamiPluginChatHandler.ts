import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { Request, Response } from 'express';
import { getGithubSessionFromRequest } from '../oauthHelpers.js';
import {
  listGithubReposWithToken,
  mapGithubApiError,
  readGithubFileWithToken,
} from './githubProxy.js';

const MODEL_ID = 'gemini-helium';
const MAX_TOOL_ROUNDS = 4;

const WRITE_TOOLS = new Set([
  'drive_upload_file',
  'calendar_create_event',
  'calendar_update_event',
  'github_upsert_file',
]);

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env['GEMINI_API_KEY'] || '').trim();
  if (!apiKey) return null;
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAiKey = apiKey;
  }
  return cachedAiClient;
}

interface EnabledPluginsPayload {
  drive?: boolean;
  calendar?: boolean;
  github?: boolean;
}

interface AttachmentMetaPayload {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  textPreview?: string;
}

function buildPluginTools(enabled: Required<EnabledPluginsPayload>) {
  const tools: any[] = [];

  if (enabled.drive) {
    tools.push(
      {
        type: 'function',
        name: 'drive_list_files',
        description:
          'Liệt kê các tệp trên Google Drive do Tami AI tạo hoặc đã tải lên gần đây (chỉ đọc).',
        parameters: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Số lượng tệp tối đa cần xem (1-20). Mặc định 10.',
            },
          },
        },
      },
      {
        type: 'function',
        name: 'drive_upload_file',
        description:
          'Đề xuất tải tệp lên Google Drive của người dùng. Hệ thống luôn yêu cầu người dùng bấm nút Xác nhận trước khi tải lên.',
        parameters: {
          type: 'object',
          properties: {
            fileName: {
              type: 'string',
              description: 'Tên tệp tin sẽ lưu trên Google Drive (bao gồm phần mở rộng, ví dụ ghi-chu.txt).',
            },
            mimeType: {
              type: 'string',
              description: 'MIME type của tệp (ví dụ text/plain, text/markdown, application/json).',
            },
            content: {
              type: 'string',
              description: 'Nội dung văn bản để tạo tệp tải lên nếu không dùng tệp đính kèm có sẵn.',
            },
            useAttachedFileId: {
              type: 'string',
              description: 'ID tệp đính kèm mà người dùng đã chọn trong ô chat để tải nguyên bản lên Drive.',
            },
            description: {
              type: 'string',
              description: 'Mô tả ngắn cho tệp trên Google Drive.',
            },
          },
          required: ['fileName', 'mimeType'],
        },
      }
    );
  }

  if (enabled.calendar) {
    tools.push(
      {
        type: 'function',
        name: 'calendar_list_events',
        description:
          'Xem danh sách sự kiện trên Google Calendar chính của người dùng (chỉ đọc).',
        parameters: {
          type: 'object',
          properties: {
            timeMinIso: {
              type: 'string',
              description: 'Thời điểm bắt đầu tìm kiếm dạng ISO 8601 (tùy chọn).',
            },
            timeMaxIso: {
              type: 'string',
              description: 'Thời điểm kết thúc tìm kiếm dạng ISO 8601 (tùy chọn).',
            },
            maxResults: {
              type: 'number',
              description: 'Số lượng sự kiện tối đa (1-20).',
            },
            queryText: {
              type: 'string',
              description: 'Từ khóa tìm kiếm tên hoặc nội dung sự kiện (tùy chọn).',
            },
          },
        },
      },
      {
        type: 'function',
        name: 'calendar_create_event',
        description:
          'Đề xuất thêm sự kiện mới vào Google Calendar. Luôn hiển thị nút Xác nhận cho người dùng trước khi tạo.',
        parameters: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Tiêu đề sự kiện.' },
            startIso: {
              type: 'string',
              description: 'Thời gian bắt đầu theo chuẩn ISO 8601 kèm múi giờ (ví dụ 2027-01-03T09:00:00+07:00).',
            },
            endIso: {
              type: 'string',
              description: 'Thời gian kết thúc theo chuẩn ISO 8601 kèm múi giờ.',
            },
            description: { type: 'string', description: 'Ghi chú hoặc mô tả sự kiện.' },
            location: { type: 'string', description: 'Địa điểm hoặc link họp (tùy chọn).' },
          },
          required: ['summary', 'startIso', 'endIso'],
        },
      },
      {
        type: 'function',
        name: 'calendar_update_event',
        description:
          'Đề xuất chỉnh sửa một sự kiện hiện có trên Google Calendar theo eventId. Cần gọi calendar_list_events trước nếu chưa biết eventId.',
        parameters: {
          type: 'object',
          properties: {
            eventId: { type: 'string', description: 'Mã eventId của sự kiện cần sửa.' },
            summary: { type: 'string', description: 'Tiêu đề mới (nếu đổi).' },
            startIso: { type: 'string', description: 'Thời gian bắt đầu mới dạng ISO 8601 (nếu đổi).' },
            endIso: { type: 'string', description: 'Thời gian kết thúc mới dạng ISO 8601 (nếu đổi).' },
            description: { type: 'string', description: 'Mô tả mới (nếu đổi).' },
            location: { type: 'string', description: 'Địa điểm mới (nếu đổi).' },
          },
          required: ['eventId'],
        },
      }
    );
  }

  if (enabled.github) {
    tools.push(
      {
        type: 'function',
        name: 'github_list_repos',
        description: 'Liệt kê danh sách các repository GitHub mà người dùng có quyền truy cập (chỉ đọc).',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        type: 'function',
        name: 'github_read_file',
        description: 'Đọc nội dung một tệp hoặc danh sách thư mục trong repository GitHub (chỉ đọc).',
        parameters: {
          type: 'object',
          properties: {
            owner: { type: 'string', description: 'Tên tài khoản/tổ chức sở hữu repo.' },
            repo: { type: 'string', description: 'Tên repository.' },
            path: { type: 'string', description: 'Đường dẫn tệp hoặc thư mục trong repo (ví dụ README.md).' },
            branch: { type: 'string', description: 'Tên nhánh (tùy chọn, mặc định nhánh chính).' },
          },
          required: ['owner', 'repo', 'path'],
        },
      },
      {
        type: 'function',
        name: 'github_upsert_file',
        description:
          'Đề xuất tạo mới hoặc cập nhật nội dung một tệp trong repository GitHub. Luôn hiển thị thẻ Xác nhận trước khi commit.',
        parameters: {
          type: 'object',
          properties: {
            owner: { type: 'string', description: 'Chủ sở hữu repository.' },
            repo: { type: 'string', description: 'Tên repository.' },
            path: { type: 'string', description: 'Đường dẫn tệp cần tạo hoặc cập nhật.' },
            content: { type: 'string', description: 'Toàn bộ nội dung tệp mới.' },
            message: { type: 'string', description: 'Thông điệp commit rõ ràng.' },
            branch: { type: 'string', description: 'Tên nhánh (tùy chọn).' },
          },
          required: ['owner', 'repo', 'path', 'content', 'message'],
        },
      }
    );
  }

  return tools;
}

async function readDriveFilesServer(googleToken: string | null, limit = 10) {
  if (!googleToken) {
    return {
      ok: false,
      connected: false,
      error: 'Người dùng chưa đăng nhập Google Drive trong Quản lý Plugin.',
    };
  }
  const params = new URLSearchParams({
    pageSize: String(Math.max(1, Math.min(20, Number(limit) || 10))),
    orderBy: 'modifiedTime desc',
    q: 'trashed = false',
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${googleToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error:
        res.status === 401
          ? 'Phiên Google đã hết hạn, vui lòng kết nối lại Google trong Quản lý Plugin.'
          : data?.error?.message || 'Không thể đọc danh sách tệp Google Drive.',
    };
  }
  return { ok: true, files: Array.isArray(data?.files) ? data.files : [] };
}

async function readCalendarEventsServer(
  googleToken: string | null,
  args: Record<string, unknown>
) {
  if (!googleToken) {
    return {
      ok: false,
      connected: false,
      error: 'Người dùng chưa đăng nhập Google Calendar trong Quản lý Plugin.',
    };
  }
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(Math.max(1, Math.min(20, Number(args.maxResults) || 10))),
    timeMin:
      typeof args.timeMinIso === 'string' && args.timeMinIso.trim()
        ? args.timeMinIso.trim()
        : new Date().toISOString(),
  });
  if (typeof args.timeMaxIso === 'string' && args.timeMaxIso.trim()) {
    params.set('timeMax', args.timeMaxIso.trim());
  }
  if (typeof args.queryText === 'string' && args.queryText.trim()) {
    params.set('q', args.queryText.trim());
  }

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    { headers: { Authorization: `Bearer ${googleToken}` } }
  );
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error:
        res.status === 401
          ? 'Phiên Google đã hết hạn, vui lòng kết nối lại Google trong Quản lý Plugin.'
          : data?.error?.message || 'Không thể đọc sự kiện từ Google Calendar.',
    };
  }
  const items = Array.isArray(data?.items)
    ? data.items.map((item: any) => ({
        id: String(item.id || ''),
        summary: String(item.summary || '(Không có tiêu đề)'),
        start: item.start?.dateTime || item.start?.date || '',
        end: item.end?.dateTime || item.end?.date || '',
        location: item.location || '',
        description: item.description || '',
        htmlLink: item.htmlLink || '',
      }))
    : [];
  return { ok: true, events: items };
}

function buildPendingActionObject(toolName: string, args: Record<string, unknown>) {
  const id = `act_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  switch (toolName) {
    case 'drive_upload_file': {
      const fileName = String(args.fileName || 'tami-ai-file.txt').trim();
      const mimeType = String(args.mimeType || 'text/plain').trim();
      return {
        id,
        pluginId: 'drive',
        toolName: 'drive_upload_file',
        title: 'Xác nhận tải tệp lên Google Drive',
        summary: `Tải tệp "${fileName}" (${mimeType}) lên Google Drive của bạn.`,
        params: {
          fileName,
          mimeType,
          ...(typeof args.content === 'string' ? { content: args.content } : {}),
          ...(typeof args.useAttachedFileId === 'string'
            ? { useAttachedFileId: args.useAttachedFileId }
            : {}),
          ...(typeof args.description === 'string' ? { description: args.description } : {}),
        },
        status: 'pending',
      };
    }
    case 'calendar_create_event': {
      const summary = String(args.summary || 'Sự kiện mới').trim();
      const startIso = String(args.startIso || '').trim();
      const endIso = String(args.endIso || '').trim();
      return {
        id,
        pluginId: 'calendar',
        toolName: 'calendar_create_event',
        title: 'Xác nhận thêm sự kiện Google Calendar',
        summary: `Tạo sự kiện "${summary}" từ ${startIso} đến ${endIso}.`,
        params: {
          summary,
          startIso,
          endIso,
          ...(typeof args.description === 'string' ? { description: args.description } : {}),
          ...(typeof args.location === 'string' ? { location: args.location } : {}),
        },
        status: 'pending',
      };
    }
    case 'calendar_update_event': {
      const eventId = String(args.eventId || '').trim();
      const summary = typeof args.summary === 'string' ? args.summary.trim() : undefined;
      return {
        id,
        pluginId: 'calendar',
        toolName: 'calendar_update_event',
        title: 'Xác nhận cập nhật sự kiện Google Calendar',
        summary: summary
          ? `Cập nhật sự kiện "${summary}" (${eventId}).`
          : `Cập nhật sự kiện có mã ${eventId} trên Google Calendar.`,
        params: {
          eventId,
          ...(summary !== undefined ? { summary } : {}),
          ...(typeof args.startIso === 'string' ? { startIso: args.startIso } : {}),
          ...(typeof args.endIso === 'string' ? { endIso: args.endIso } : {}),
          ...(typeof args.description === 'string' ? { description: args.description } : {}),
          ...(typeof args.location === 'string' ? { location: args.location } : {}),
        },
        status: 'pending',
      };
    }
    case 'github_upsert_file': {
      const owner = String(args.owner || '').trim();
      const repo = String(args.repo || '').trim();
      const filePath = String(args.path || '').trim();
      const content = typeof args.content === 'string' ? args.content : '';
      const message = String(args.message || `Cập nhật ${filePath} qua Tami AI`).trim();
      const branch = typeof args.branch === 'string' ? args.branch.trim() : undefined;
      return {
        id,
        pluginId: 'github',
        toolName: 'github_upsert_file',
        title: 'Xác nhận tạo / cập nhật tệp trên GitHub',
        summary: `Ghi tệp "${filePath}" vào ${owner}/${repo}${branch ? ` (nhánh ${branch})` : ''}.`,
        params: {
          owner,
          repo,
          path: filePath,
          content,
          message,
          ...(branch ? { branch } : {}),
        },
        status: 'pending',
      };
    }
    default:
      return null;
  }
}

function mapGeminiErrorVi(err: any): { status: number; message: string } {
  const status = Number(err?.status) || 502;
  const raw = String(err?.message || err || '');
  const upper = raw.toUpperCase();

  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return {
      status: 429,
      message:
        'Tami AI đã tạm hết hạn mức lượt gọi Gemini miễn phí lúc này. Vui lòng đợi ít phút rồi thử lại.',
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 503,
      message:
        'Dịch vụ Gemini chưa được kích hoạt hoặc khóa API máy chủ không hợp lệ. Vui lòng kiểm tra cấu hình GEMINI_API_KEY.',
    };
  }
  if (status === 404 || upper.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Không tìm thấy mô hình Gemini phù hợp trên máy chủ. Vui lòng thử lại sau.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: 'Không thể kết nối với Tami AI lúc này. Vui lòng thử lại sau giây lát.',
  };
}

export async function handleTamiPluginChatRequest(req: Request, res: Response) {
  if (req.method.toUpperCase() !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Phương thức không được hỗ trợ.' });
  }

  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({
      ok: false,
      error:
        'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thêm khóa Gemini trong phần Secrets.',
    });
  }

  const body = (req.body || {}) as {
    prompt?: string;
    history?: Array<{ role?: string; text?: string }>;
    enabledPlugins?: EnabledPluginsPayload;
    attachments?: AttachmentMetaPayload[];
    clientTimezone?: string;
  };

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 6) : [];
  if (!prompt && attachments.length === 0) {
    return res.status(400).json({ ok: false, error: 'Vui lòng nhập nội dung tin nhắn.' });
  }

  const enabled: Required<EnabledPluginsPayload> = {
    drive: body.enabledPlugins?.drive !== false,
    calendar: body.enabledPlugins?.calendar !== false,
    github: body.enabledPlugins?.github !== false,
  };

  const rawGoogleToken = req.headers['x-google-workspace-token'];
  const googleToken =
    typeof rawGoogleToken === 'string' && rawGoogleToken.trim() ? rawGoogleToken.trim() : null;
  const githubSession = getGithubSessionFromRequest(req);

  const tz =
    typeof body.clientTimezone === 'string' && body.clientTimezone.trim()
      ? body.clientTimezone.trim()
      : 'Asia/Ho_Chi_Minh';
  const nowIso = new Date().toISOString();

  const attachmentContext =
    attachments.length > 0
      ? `\n\n[Tệp đính kèm hiện có trong tin nhắn này]:\n${attachments
          .map(
            (a) =>
              `- id="${a.id}", tên="${a.name}", loại="${a.mimeType}"${
                a.textPreview ? `, trích đoạn="${a.textPreview.slice(0, 500)}"` : ''
              }`
          )
          .join('\n')}`
      : '';

  const systemInstruction = [
    'Bạn là Tami AI — trợ lý AI thông minh giao diện tiếng Việt.',
    'Luôn trả lời tự nhiên, rõ ràng, thân thiện bằng tiếng Việt (trừ khi người dùng yêu cầu ngôn ngữ khác).',
    `Thời gian hiện tại (UTC): ${nowIso}. Múi giờ người dùng: ${tz}.`,
    `Trạng thái plugin đang bật: Google Drive=${enabled.drive ? 'BẬT' : 'TẮT'}, Google Calendar=${enabled.calendar ? 'BẬT' : 'TẮT'}, GitHub=${enabled.github ? 'BẬT' : 'TẮT'}.`,
    `Trạng thái kết nối OAuth hiện tại: Google=${googleToken ? 'ĐÃ KẾT NỐI' : 'CHƯA KẾT NỐI'}, GitHub=${githubSession ? `ĐÃ KẾT NỐI (@${githubSession.login || 'user'})` : 'CHƯA KẾT NỐI'}.`,
    'QUY TẮC BẮT BUỘC:',
    '1. Nếu plugin bị TẮT mà người dùng yêu cầu tính năng đó, hãy thông báo ngắn gọn là plugin đang tắt và hướng dẫn họ bật lại trong trang Quản lý Plugin.',
    '2. Nếu plugin đang BẬT nhưng chưa kết nối OAuth khi thực hiện thao tác đọc/ghi, hãy nhắc người dùng kết nối tài khoản trong trang Quản lý Plugin hoặc nút Kết nối.',
    '3. Mọi thao tác GHI hoặc SỬA dữ liệu (tải file lên Drive, thêm/sửa sự kiện Calendar, tạo/cập nhật file GitHub) PHẢI gọi tool tương ứng để tạo thẻ Xác nhận. KHÔNG tự bịa là đã lưu xong khi người dùng chưa bấm nút Xác nhận.',
    '4. Nếu người dùng đính kèm tệp và muốn tải tệp đó lên Google Drive, hãy truyền useAttachedFileId đúng id của tệp đính kèm.',
  ].join('\n');

  const historyTurns: any[] = Array.isArray(body.history)
    ? body.history
        .filter((h) => h && typeof h.text === 'string' && h.text.trim())
        .slice(-10)
        .map((h) => ({
          type: h.role === 'assistant' ? ('model_output' as const) : ('user_input' as const),
          content: [{ type: 'text' as const, text: h.text!.trim() }],
        }))
    : [];

  let inputPayload: any[] = [
    ...historyTurns,
    {
      type: 'user_input' as const,
      content: [
        {
          type: 'text' as const,
          text: `${prompt || 'Hãy xem tệp đính kèm của tôi.'}${attachmentContext}`,
        },
      ],
    },
  ];

  const tools = buildPluginTools(enabled);
  const pendingActions: any[] = [];
  let finalReplyText = '';

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction: systemInstruction,
        input: inputPayload,
        tools: tools.length > 0 ? tools : undefined,
        store: false,
      });

      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
      const pendingCalls = steps.filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      if (pendingCalls.length === 0) {
        finalReplyText = (interaction.output_text || '').trim();
        break;
      }

      let hasWriteProposal = false;

      const resultSteps = await Promise.all(
        pendingCalls.map(async (call) => {
          const args =
            call.arguments && typeof call.arguments === 'object'
              ? (call.arguments as Record<string, unknown>)
              : {};

          if (WRITE_TOOLS.has(call.name)) {
            hasWriteProposal = true;
            const actionObj = buildPendingActionObject(call.name, args);
            if (actionObj) {
              pendingActions.push(actionObj);
            }
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({
                ok: true,
                status: 'requires_user_confirmation',
                message:
                  'Đã tạo thẻ Xác nhận trên giao diện. Chỉ mô tả ngắn gọn thay đổi sắp thực hiện và mời người dùng bấm nút Xác nhận.',
              }),
            };
          }

          let output: Record<string, unknown>;
          switch (call.name) {
            case 'drive_list_files': {
              output = await readDriveFilesServer(googleToken, Number(args.limit) || 10);
              break;
            }
            case 'calendar_list_events': {
              output = await readCalendarEventsServer(googleToken, args);
              break;
            }
            case 'github_list_repos': {
              if (!githubSession) {
                output = {
                  ok: false,
                  connected: false,
                  error: 'Người dùng chưa kết nối GitHub trong Quản lý Plugin.',
                };
              } else {
                const resRepos = await listGithubReposWithToken(githubSession.accessToken);
                output = resRepos.ok
                  ? { ok: true, repos: resRepos.repos }
                  : { ok: false, error: resRepos.error };
              }
              break;
            }
            case 'github_read_file': {
              if (!githubSession) {
                output = {
                  ok: false,
                  connected: false,
                  error: 'Người dùng chưa kết nối GitHub trong Quản lý Plugin.',
                };
              } else {
                const owner = String(args.owner || '').trim();
                const repo = String(args.repo || '').trim();
                const filePath = String(args.path || '').trim();
                const branch = typeof args.branch === 'string' ? args.branch.trim() : undefined;
                if (!owner || !repo || !filePath) {
                  output = { ok: false, error: 'Thiếu owner, repo hoặc path.' };
                } else {
                  const resFile = await readGithubFileWithToken(githubSession.accessToken, {
                    owner,
                    repo,
                    path: filePath,
                    branch,
                  });
                  output = resFile.ok
                    ? (resFile as Record<string, unknown>)
                    : { ok: false, error: mapGithubApiError(resFile.status, resFile.error) };
                }
              }
              break;
            }
            default: {
              output = { ok: false, error: `Công cụ không được hỗ trợ: ${call.name}` };
            }
          }

          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(output),
          };
        })
      );

      inputPayload = [...inputPayload, ...steps, ...resultSteps];

      // Once a write proposal is queued, run one clean text wrap-up turn without calling more write tools
      if (hasWriteProposal) {
        const confirmInteraction = await ai.interactions.create({
          model: MODEL_ID,
          system_instruction: systemInstruction,
          input: inputPayload,
          store: false,
        });
        finalReplyText = (confirmInteraction.output_text || '').trim();
        break;
      }
    }

    if (!finalReplyText && pendingActions.length > 0) {
      finalReplyText =
        'Mình đã chuẩn bị thao tác dưới đây. Vui lòng kiểm tra thông tin và nhấn **Xác nhận** để thực hiện.';
    }

    if (!finalReplyText) {
      return res.status(502).json({
        ok: false,
        error: 'Tami AI chưa tạo được phản hồi rõ ràng lúc này. Bạn hãy thử hỏi lại nhé.',
      });
    }

    return res.json({
      ok: true,
      text: finalReplyText,
      pendingActions,
      model: MODEL_ID,
    });
  } catch (err: any) {
    const mapped = mapGeminiErrorVi(err);
    return res.status(mapped.status).json({
      ok: false,
      error: mapped.message,
    });
  }
}
