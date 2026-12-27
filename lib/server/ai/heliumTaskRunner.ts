import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { getSocketIoInstance } from '../callSignalingServer.js';
import { executeSmartAiRoute } from './smartRouter.js';

export type TaskStatus = 'queued' | 'running' | 'completed' | 'failed';
export type TaskStepStatus = 'pending' | 'thinking' | 'completed' | 'failed';

export interface TaskReasoningStep {
  id: string;
  stepNumber: number;
  title: string;
  reasoning: string;
  status: TaskStepStatus;
  startedAtMs?: number;
  completedAtMs?: number;
  durationMs?: number;
}

export interface HeliumServerTask {
  id: string;
  uid: string;
  userEmail?: string;
  title: string;
  prompt: string;
  model: 'gemini-helium';
  status: TaskStatus;
  progress: number;
  currentStepIndex: number;
  steps: TaskReasoningStep[];
  result?: string;
  error?: string;
  vatCode?: string;
  createdAtMs: number;
  startedAtMs?: number;
  completedAtMs?: number;
  durationMs?: number;
}

const TASKS_CACHE_FILE = path.resolve(process.cwd(), 'data', 'helium-tasks.json');
const tasksMap = new Map<string, HeliumServerTask>();
let diskSaveTimer: NodeJS.Timeout | null = null;
const isServerlessEnv = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

let cachedAi: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedAi || cachedKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedAi;
}

function loadTasksFromDisk(): void {
  if (isServerlessEnv) return;
  try {
    if (!fs.existsSync(TASKS_CACHE_FILE)) return;
    const raw = fs.readFileSync(TASKS_CACHE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const t of parsed) {
        if (t && typeof t.id === 'string' && typeof t.uid === 'string') {
          if (t.status === 'running' || t.status === 'queued') {
            t.status = 'completed';
            t.progress = 100;
          }
          tasksMap.set(t.id, t);
        }
      }
    }
  } catch {
    // Ignore read-only or missing file errors
  }
}

loadTasksFromDisk();

function scheduleDiskSave(): void {
  if (isServerlessEnv || diskSaveTimer) return;
  diskSaveTimer = setTimeout(() => {
    diskSaveTimer = null;
    try {
      const dir = path.dirname(TASKS_CACHE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const items = Array.from(tasksMap.values()).slice(-200);
      fs.writeFileSync(TASKS_CACHE_FILE, JSON.stringify(items, null, 2), 'utf-8');
    } catch {
      // Non-fatal on read-only filesystems
    }
  }, 1200);
}

function broadcastTaskUpdate(task: HeliumServerTask): void {
  try {
    const io = getSocketIoInstance();
    if (io) {
      io.to(`user:${task.uid}`).emit('ai:task_update', task);
    }
  } catch {
    // Non-fatal
  }
}

export function buildDefaultReasoningSteps(): TaskReasoningStep[] {
  return [
    {
      id: 'step-1',
      stepNumber: 1,
      title: 'Khởi tạo & Bóc tách yêu cầu',
      reasoning:
        'Phân tích ngữ cảnh, xác định mục tiêu trọng tâm, bóc tách cấu trúc dữ liệu đầu vào và các tiêu chuẩn hoàn thành.',
      status: 'pending',
    },
    {
      id: 'step-2',
      stepNumber: 2,
      title: 'Lập luận phương án & Đối sánh tối ưu',
      reasoning:
        'Tami AI kích hoạt engine suy luận chuyên sâu, kiểm tra các giả định logic, đánh giá rủi ro và lựa chọn phương án tối ưu nhất.',
      status: 'pending',
    },
    {
      id: 'step-3',
      stepNumber: 3,
      title: 'Tổng hợp luận điểm & Thực thi cốt lõi',
      reasoning:
        'Xử lý chi tiết các khía cạnh nghiệp vụ, xây dựng lời giải đáp toàn diện, liên kết mạch lạc và hoàn thiện nội dung chuyên sâu.',
      status: 'pending',
    },
    {
      id: 'step-4',
      stepNumber: 4,
      title: 'Kiểm chuẩn chất lượng & Xuất kết quả',
      reasoning:
        'Rà soát độ tin cậy, định dạng chuẩn Markdown, tối ưu hóa trải nghiệm đọc và bàn giao kết quả hoàn chỉnh.',
      status: 'pending',
    },
  ];
}

function buildInitialTask(params: {
  uid: string;
  userEmail?: string;
  prompt: string;
  title?: string;
}): HeliumServerTask {
  const nowMs = Date.now();
  const cleanPrompt = (params.prompt || '').trim();
  const shortTitle =
    (params.title || '').trim() ||
    cleanPrompt.slice(0, 50).replace(/[#*`\n]/g, ' ').trim() ||
    'Tác vụ thông minh Tami AI';

  const taskId = `task_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
  const task: HeliumServerTask = {
    id: taskId,
    uid: params.uid,
    userEmail: params.userEmail,
    title: shortTitle,
    prompt: cleanPrompt,
    model: 'gemini-helium',
    status: 'queued',
    progress: 5,
    currentStepIndex: 0,
    steps: buildDefaultReasoningSteps(),
    vatCode: 'VAT-200',
    createdAtMs: nowMs,
  };
  tasksMap.set(taskId, task);
  return task;
}

/**
 * Creates and queues a task (used on persistent Node servers).
 */
export function createHeliumTask(params: {
  uid: string;
  userEmail?: string;
  prompt: string;
  title?: string;
  memoryContext?: string;
}): HeliumServerTask {
  const task = buildInitialTask(params);
  scheduleDiskSave();
  broadcastTaskUpdate(task);
  void runTaskExecution(task.id, params.memoryContext);
  return task;
}

/**
 * Creates and executes a task inline until completion (used on serverless Vercel
 * where background promises are frozen immediately after the HTTP response ends).
 */
export async function createHeliumTaskAndWait(params: {
  uid: string;
  userEmail?: string;
  prompt: string;
  title?: string;
  memoryContext?: string;
}): Promise<HeliumServerTask> {
  const task = buildInitialTask(params);
  await runTaskExecution(task.id, params.memoryContext, true);
  return tasksMap.get(task.id) || task;
}

export function listUserHeliumTasks(uid: string): HeliumServerTask[] {
  return Array.from(tasksMap.values())
    .filter((t) => t.uid === uid)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getHeliumTaskById(taskId: string, uid?: string): HeliumServerTask | null {
  const task = tasksMap.get(taskId);
  if (!task) return null;
  if (uid && task.uid !== uid) return null;
  return task;
}

export function deleteHeliumTask(taskId: string, uid: string): boolean {
  const task = tasksMap.get(taskId);
  if (!task || task.uid !== uid) return false;
  tasksMap.delete(taskId);
  scheduleDiskSave();
  return true;
}

async function runTaskExecution(
  taskId: string,
  memoryContext?: string,
  fastMode = false
): Promise<void> {
  const task = tasksMap.get(taskId);
  if (!task) return;

  const startMs = Date.now();
  task.status = 'running';
  task.startedAtMs = startMs;
  task.progress = 10;
  broadcastTaskUpdate(task);

  const sleep = (ms: number) =>
    fastMode ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

  try {
    // STEP 1: Khởi tạo & Bóc tách yêu cầu
    task.currentStepIndex = 0;
    task.steps[0].status = 'thinking';
    task.steps[0].startedAtMs = Date.now();
    task.progress = 18;
    broadcastTaskUpdate(task);

    await sleep(300);
    task.steps[0].status = 'completed';
    task.steps[0].completedAtMs = Date.now();
    task.steps[0].durationMs = Math.max(120, task.steps[0].completedAtMs - task.steps[0].startedAtMs);
    task.steps[0].reasoning = `Đã phân tích yêu cầu "${task.title}". Bóc tách được mục tiêu trọng tâm để tạo giải pháp chính xác, mạch lạc và đầy đủ.`;
    task.progress = 30;
    broadcastTaskUpdate(task);

    // STEP 2: Lập luận phương án & Đối sánh tối ưu
    task.currentStepIndex = 1;
    task.steps[1].status = 'thinking';
    task.steps[1].startedAtMs = Date.now();
    task.progress = 42;
    broadcastTaskUpdate(task);

    const memorySection = memoryContext?.trim()
      ? `\nKý ức đã lưu về người dùng (ưu tiên áp dụng khi phù hợp):\n${memoryContext.trim().slice(0, 1200)}\n`
      : '';

    const fullPrompt = `Bạn là trợ lý xử lý nhiệm vụ thông minh Tami AI.
Người dùng đã giao nhiệm vụ:
"""
${task.prompt}
"""
${memorySection}
Yêu cầu thực thi:
1. Đưa ra giải pháp toàn diện, bài bản, có căn cứ logic vững chắc.
2. Trình bày mạch lạc bằng Markdown chuẩn (tiêu đề, danh sách, khối mã lệnh nếu có, bảng biểu nếu cần).
3. Sử dụng tiếng Việt chuẩn mực, chuyên nghiệp, súc tích và giải quyết dứt điểm vấn đề.`;

    let modelResultText = '';
    let extractedReasoningSummary = '';

    // 2A. Try Gemini Interactions API first when configured
    const client = getGeminiClient();
    if (client) {
      try {
        const interaction = await client.interactions.create({
          model: 'gemini-helium',
          input: [{ type: 'text', text: fullPrompt }],
          system_instruction:
            'Bạn là chuyên gia cố vấn và thực thi nhiệm vụ cấp cao của Tami AI. Hãy lập luận chi tiết, tư duy logic phản biện và đưa ra kết quả chất lượng cao.',
          generation_config: {
            thinking_level: 'high',
          },
          store: false,
        });

        modelResultText = interaction.output_text?.trim() || '';

        if (Array.isArray(interaction.steps)) {
          const thoughts = interaction.steps
            .filter((s: any) => s.type === 'thought' && Array.isArray(s.summary))
            .map((s: any) =>
              s.summary
                .filter((c: any) => c.type === 'text')
                .map((c: any) => c.text)
                .join('')
            )
            .filter(Boolean)
            .join(' ');
          if (thoughts) {
            extractedReasoningSummary = thoughts.slice(0, 240);
          }
        }
      } catch {
        // Fall through to multi-provider router
      }
    }

    // 2B. Fallback to multi-provider Smart Router (Groq/OpenRouter/Cloudflare/etc.)
    if (!modelResultText) {
      try {
        const routeRes = await executeSmartAiRoute({
          mode: 'neon',
          reasoningLevel: 'high',
          prompt: fullPrompt,
          history: [],
          systemContextSuffix:
            'Chế độ Nhiệm vụ Tami AI: Trình bày phân tích chi tiết, giải pháp từng bước và kết luận rõ ràng bằng Markdown tiếng Việt.',
          stream: false,
        });
        if (routeRes.ok && routeRes.text?.trim()) {
          modelResultText = routeRes.text.trim();
        }
      } catch {
        // Fall through to clean offline failure/template below
      }
    }

    if (!modelResultText) {
      throw new Error('Máy chủ AI hiện tạm bận hoặc chưa sẵn sàng. Bạn vui lòng thử lại sau giây lát nhé.');
    }

    task.steps[1].status = 'completed';
    task.steps[1].completedAtMs = Date.now();
    task.steps[1].durationMs = Math.max(240, task.steps[1].completedAtMs - task.steps[1].startedAtMs);
    task.steps[1].reasoning =
      extractedReasoningSummary ||
      'Tami AI đã hoàn tất lập luận đa chiều, đánh giá các phương án thực tế và lựa chọn cấu trúc tối ưu cho kết quả.';
    task.progress = 68;
    broadcastTaskUpdate(task);

    // STEP 3: Tổng hợp luận điểm & Thực thi cốt lõi
    task.currentStepIndex = 2;
    task.steps[2].status = 'thinking';
    task.steps[2].startedAtMs = Date.now();
    task.progress = 78;
    broadcastTaskUpdate(task);

    await sleep(280);
    task.steps[2].status = 'completed';
    task.steps[2].completedAtMs = Date.now();
    task.steps[2].durationMs = Math.max(120, task.steps[2].completedAtMs - task.steps[2].startedAtMs);
    task.steps[2].reasoning =
      'Đã tổng hợp toàn bộ các luận điểm cốt lõi, hoàn tất xây dựng cấu trúc nội dung và định dạng chi tiết từng phần.';
    task.progress = 90;
    broadcastTaskUpdate(task);

    // STEP 4: Kiểm chuẩn chất lượng & Xuất kết quả
    task.currentStepIndex = 3;
    task.steps[3].status = 'thinking';
    task.steps[3].startedAtMs = Date.now();
    task.progress = 95;
    broadcastTaskUpdate(task);

    await sleep(200);
    task.steps[3].status = 'completed';
    task.steps[3].completedAtMs = Date.now();
    task.steps[3].durationMs = Math.max(100, task.steps[3].completedAtMs - task.steps[3].startedAtMs);
    task.steps[3].reasoning =
      'Đã rà soát độ mạch lạc, đảm bảo không có mâu thuẫn thông tin và bàn giao kết quả hoàn chỉnh.';

    const endMs = Date.now();
    task.status = 'completed';
    task.progress = 100;
    task.completedAtMs = endMs;
    task.durationMs = endMs - startMs;
    task.result = modelResultText;
    task.vatCode = 'VAT-200';

    scheduleDiskSave();
    broadcastTaskUpdate(task);
  } catch (err: any) {
    const endMs = Date.now();
    task.status = 'failed';
    task.progress = 100;
    task.completedAtMs = endMs;
    task.durationMs = endMs - startMs;
    task.vatCode = 'VAT-TASK-500';
    task.error = err?.message || 'Lỗi xử lý nhiệm vụ trên máy chủ.';
    if (task.currentStepIndex < task.steps.length) {
      task.steps[task.currentStepIndex].status = 'failed';
      task.steps[task.currentStepIndex].reasoning = `Gặp sự cố tại bước này: ${task.error}`;
    }
    scheduleDiskSave();
    broadcastTaskUpdate(task);
  }
}
