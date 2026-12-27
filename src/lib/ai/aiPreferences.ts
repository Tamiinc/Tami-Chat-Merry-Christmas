import type { TamiAiReasoningLevel, TamiAiSelectableModeId } from '@/lib/shared/tamiAiConfig';

export type TamiModelTierId = 'auto' | 'flash' | 'pro' | 'ultra';
export type TamiSubPlanId = 'free' | 'plus' | 'pro' | 'ultra';

export interface TamiAiMemoryItem {
  id: string;
  key?: string;
  text: string;
  createdAtMs: number;
}

export interface TamiAiPreferences {
  aiEnabled: boolean;
  memoryEnabled: boolean;
  fastBeta: boolean;
  selectedTier: TamiModelTierId;
  selectedPlan: TamiSubPlanId;
}

export interface TamiModelTierSpec {
  id: TamiModelTierId;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  backendMode: TamiAiSelectableModeId;
  reasoningLevel: TamiAiReasoningLevel;
  systemHint: string;
}

export const TAMI_AI_LOGO_URL =
  'https://i.ibb.co/Kjq5TcJG/file-00000000730c81faad11af42bd438366.png';
export const TAMI_AI_LOGO_FALLBACK =
  '/assets/aistudio/49c0bafb-69f9-4862-834e-dd856b2b79fa_632c9e01.png';

export const TAMI_MODEL_TIERS: readonly TamiModelTierSpec[] = [
  {
    id: 'auto',
    name: 'Tự động',
    shortName: 'Tự động',
    subtitle: 'Mặc định · Điều hướng thông minh',
    description:
      'Tự động chọn Tami Flash, Pro hoặc Ultra tùy theo độ phức tạp của từng câu hỏi.',
    backendMode: 'auto',
    reasoningLevel: 'medium',
    systemHint: '',
  },
  {
    id: 'flash',
    name: 'Tami Flash',
    shortName: 'Flash',
    subtitle: 'Suy nghĩ đơn giản, nhanh gọn',
    description:
      'Phù hợp hỏi đáp nhanh, tóm tắt ngắn, dịch câu và trò chuyện hằng ngày.',
    backendMode: 'hydrogen',
    reasoningLevel: 'low',
    systemHint:
      'Chế độ Tami Flash: Trả lời ngắn gọn, súc tích, suy nghĩ đơn giản vừa đủ và đi thẳng vào trọng tâm.',
  },
  {
    id: 'pro',
    name: 'Tami Pro',
    shortName: 'Pro',
    subtitle: 'Suy nghĩ phức tạp & phân tích sâu',
    description:
      'Phù hợp lập kế hoạch, suy luận đa bước, viết chuyên sâu và phân tích vấn đề khó.',
    backendMode: 'neon',
    reasoningLevel: 'high',
    systemHint:
      'Chế độ Tami Pro: Suy luận kỹ lưỡng, phân tích đa chiều các yếu tố và trình bày giải pháp mạch lạc, chặt chẽ.',
  },
  {
    id: 'ultra',
    name: 'Tami Ultra',
    shortName: 'Ultra',
    subtitle: 'Lập trình & nghiên cứu chuyên sâu',
    description:
      'Tối ưu cho viết/sửa mã nguồn, thiết kế kiến trúc hệ thống và nghiên cứu chuyên môn.',
    backendMode: 'carbon',
    reasoningLevel: 'high',
    systemHint:
      'Chế độ Tami Ultra: Ưu tiên tư duy kỹ thuật, kiểm tra lỗi biên, độ chính xác học thuật, mã nguồn hoàn chỉnh sẵn sàng chạy và phân tích nghiên cứu sâu.',
  },
] as const;

export const TAMI_MODEL_TIER_MAP: Record<TamiModelTierId, TamiModelTierSpec> = {
  auto: TAMI_MODEL_TIERS[0],
  flash: TAMI_MODEL_TIERS[1],
  pro: TAMI_MODEL_TIERS[2],
  ultra: TAMI_MODEL_TIERS[3],
};

const PREFS_KEY = 'tami_ai_preferences_v2';
const MEMORIES_KEY = 'tami_ai_memories_v2';
const DEEP_LINK_KEY = 'tami_settings_deeplink';

export const AI_PREFS_EVENT = 'tami-ai-prefs-changed';
export const AI_MEMORIES_EVENT = 'tami-ai-memories-changed';

export const DEFAULT_AI_PREFERENCES: TamiAiPreferences = {
  aiEnabled: true,
  memoryEnabled: true,
  fastBeta: false,
  selectedTier: 'auto',
  selectedPlan: 'free',
};

export function isValidModelTier(val: unknown): val is TamiModelTierId {
  return val === 'auto' || val === 'flash' || val === 'pro' || val === 'ultra';
}

export function loadAiPreferences(): TamiAiPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_AI_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<TamiAiPreferences>;
    return {
      aiEnabled: typeof parsed.aiEnabled === 'boolean' ? parsed.aiEnabled : true,
      memoryEnabled: typeof parsed.memoryEnabled === 'boolean' ? parsed.memoryEnabled : true,
      fastBeta: typeof parsed.fastBeta === 'boolean' ? parsed.fastBeta : false,
      selectedTier: isValidModelTier(parsed.selectedTier) ? parsed.selectedTier : 'auto',
      selectedPlan:
        parsed.selectedPlan === 'plus' ||
        parsed.selectedPlan === 'pro' ||
        parsed.selectedPlan === 'ultra' ||
        parsed.selectedPlan === 'free'
          ? parsed.selectedPlan
          : 'free',
    };
  } catch {
    return { ...DEFAULT_AI_PREFERENCES };
  }
}

export function saveAiPreferences(patch: Partial<TamiAiPreferences>): TamiAiPreferences {
  const next: TamiAiPreferences = {
    ...loadAiPreferences(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(AI_PREFS_EVENT, { detail: next }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function loadAiMemories(): TamiAiMemoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is TamiAiMemoryItem => Boolean(item && typeof item.text === 'string' && item.text.trim()))
      .slice(0, 60);
  } catch {
    return [];
  }
}

function persistMemories(items: TamiAiMemoryItem[]): TamiAiMemoryItem[] {
  const capped = items.slice(0, 60);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MEMORIES_KEY, JSON.stringify(capped));
      window.dispatchEvent(new CustomEvent(AI_MEMORIES_EVENT, { detail: capped }));
    } catch {
      // Ignore storage errors
    }
  }
  return capped;
}

export function addAiMemory(text: string, key?: string): TamiAiMemoryItem[] {
  const clean = text.trim().slice(0, 220);
  if (!clean) return loadAiMemories();
  const existing = loadAiMemories();
  const deduped = existing.filter((m) => {
    if (key && m.key === key) return false;
    return m.text.toLowerCase() !== clean.toLowerCase();
  });
  const next: TamiAiMemoryItem = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...(key ? { key } : {}),
    text: clean,
    createdAtMs: Date.now(),
  };
  return persistMemories([next, ...deduped]);
}

export function removeAiMemory(id: string): TamiAiMemoryItem[] {
  return persistMemories(loadAiMemories().filter((m) => m.id !== id));
}

export function clearAiMemories(): TamiAiMemoryItem[] {
  return persistMemories([]);
}

/**
 * Extract memorable user facts (name, age, job, location, likes/dislikes, goals) from natural Vietnamese/English text.
 */
export function extractAndSaveMemoriesFromPrompt(prompt: string): TamiAiMemoryItem[] {
  const prefs = loadAiPreferences();
  if (!prefs.memoryEnabled) return [];
  const text = (prompt || '').trim();
  if (!text) return [];

  // Skip pure questions so "tôi tên gì?" never overwrites stored name
  const lower = text.toLowerCase();
  const saved: TamiAiMemoryItem[] = [];

  const cleanValue = (raw: string): string =>
    raw
      .replace(/[.,;!?]+$/g, '')
      .replace(/\s+(nhé|nha|ạ|nhỉ|nghen|đấy|đó|nè|nhưng|và|còn).*$/i, '')
      .trim()
      .slice(0, 80);

  // Name patterns (explicitly exclude question words like "gì", "sao", "nào", "ai")
  const namePatterns = [
    /(?:^|[.,!;\n]\s*)(?:tôi|mình|em|tớ|anh|chị)\s+tên\s+(?:là\s+)?([A-ZÀ-Ỹa-zà-ỹ0-9][A-ZÀ-Ỹa-zà-ỹ0-9\s'-]{0,36})/i,
    /(?:^|[.,!;\n]\s*)(?:hãy\s+)?gọi\s+(?:tôi|mình|em|tớ)\s+là\s+([A-ZÀ-Ỹa-zà-ỹ0-9][A-ZÀ-Ỹa-zà-ỹ0-9\s'-]{0,36})/i,
    /\bmy\s+name\s+is\s+([A-Za-z][A-Za-z\s'-]{0,36})/i,
    /\bcall\s+me\s+([A-Za-z][A-Za-z\s'-]{0,36})/i,
  ];
  for (const re of namePatterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const val = cleanValue(m[1]);
      if (val && !/^(gì|sao|nào|ai|đâu|nhỉ|không|what|who)\b/i.test(val) && !val.includes('?')) {
        addAiMemory(`Tên người dùng: ${val}`, 'user_name');
        saved.push({ id: 'tmp', key: 'user_name', text: `Tên người dùng: ${val}`, createdAtMs: Date.now() });
        break;
      }
    }
  }

  // City / living place
  if (!/\b(ở đâu|where)\b/i.test(lower)) {
    const locMatch = text.match(/(?:tôi|mình|em|tớ)\s+(?:đang\s+)?sống\s+ở\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s,-]{2,40})/i);
    if (locMatch?.[1]) {
      const val = cleanValue(locMatch[1]);
      if (val && !/^(đâu|nào)\b/i.test(val)) {
        addAiMemory(`Nơi sống: ${val}`, 'user_location');
        saved.push({ id: 'tmp2', key: 'user_location', text: `Nơi sống: ${val}`, createdAtMs: Date.now() });
      }
    }
  }

  // Job / profession
  if (!/\b(làm nghề gì|gì)\b/i.test(lower)) {
    const jobMatch = text.match(/(?:tôi|mình|em|tớ)\s+(?:là\s+một|làm\s+nghề|làm)\s+(lập trình viên|kỹ sư|sinh viên|học sinh|thiết kế|giáo viên|bác sĩ|nhân viên|designer|developer|engineer|student|manager)[^.,!?\n]{0,32}/i);
    if (jobMatch?.[0]) {
      const val = cleanValue(jobMatch[0]);
      if (val) {
        addAiMemory(`Công việc/Vai trò: ${val}`, 'user_job');
        saved.push({ id: 'tmp3', key: 'user_job', text: `Công việc/Vai trò: ${val}`, createdAtMs: Date.now() });
      }
    }
  }

  // Explicit "hãy nhớ rằng..." / "lưu vào ký ức..."
  const rememberMatch = text.match(/(?:hãy\s+)?(?:ghi\s+nhớ|nhớ\s+giúp|nhớ\s+rằng|lưu\s+vào\s+ký\s+ức)(?:\s+(?:rằng|là))?\s*[:,-]?\s+([^!?\n]{3,160})/i);
  if (rememberMatch?.[1]) {
    const val = rememberMatch[1].trim().replace(/[.,;]+$/, '');
    if (val) {
      addAiMemory(val);
      saved.push({ id: 'tmp4', text: val, createdAtMs: Date.now() });
    }
  }

  // Preferences ("tôi thích...", "mình thích...")
  if (!/\b(gì|sao|không)\b/i.test(lower.slice(0, 60)) && !text.endsWith('?')) {
    const likeMatch = text.match(/(?:^|[.,!;\n]\s*)(?:tôi|mình|em|tớ)\s+rất\s+thích\s+([^.,!?\n]{2,80})/i);
    if (likeMatch?.[1]) {
      const val = cleanValue(likeMatch[1]);
      if (val) {
        addAiMemory(`Sở thích: ${val}`);
        saved.push({ id: 'tmp5', text: `Sở thích: ${val}`, createdAtMs: Date.now() });
      }
    }
  }

  return saved;
}

/**
 * Route an Auto prompt smartly to Flash (simple), Pro (complex), or Ultra (coding/research).
 */
export function resolveEffectiveModelTier(
  selectedTier: TamiModelTierId,
  prompt: string,
  attachmentCount = 0
): TamiModelTierSpec {
  if (selectedTier !== 'auto') {
    return TAMI_MODEL_TIER_MAP[selectedTier];
  }
  const lower = (prompt || '').toLowerCase();
  if (
    /\b(code|lập trình|typescript|javascript|python|java|sql|react|html|css|api|debug|sửa lỗi|bug|thuật toán|algorithm|kiến trúc|nghiên cứu|research|benchmark|paper|tối ưu hệ thống)\b/i.test(
      lower
    )
  ) {
    return TAMI_MODEL_TIER_MAP.ultra;
  }
  if (
    attachmentCount > 0 ||
    prompt.length > 140 ||
    /\b(phân tích|so sánh|chiến lược|kế hoạch|chứng minh|giải thích sâu|lập luận|suy luận|đánh giá|tài liệu|báo cáo|essay|viết bài dài)\b/i.test(
      lower
    )
  ) {
    return TAMI_MODEL_TIER_MAP.pro;
  }
  return TAMI_MODEL_TIER_MAP.flash;
}

/**
 * Build an unobtrusive context block for Tami AI including stored memories, tier routing hint, and Beta fast mode.
 */
export function buildAiPromptWithContext(params: {
  rawPrompt: string;
  tierSpec: TamiModelTierSpec;
  fastBeta: boolean;
  memoryEnabled: boolean;
  memories: TamiAiMemoryItem[];
}): string {
  const { rawPrompt, tierSpec, fastBeta, memoryEnabled, memories } = params;
  const notes: string[] = [];

  if (memoryEnabled && memories.length > 0) {
    const formatted = memories
      .slice(0, 15)
      .map((m) => `- ${m.text}`)
      .join('\n');
    notes.push(
      `[Ký ức đã lưu về người dùng — hãy sử dụng chính xác khi người dùng hỏi lại hoặc khi phù hợp]:\n${formatted}`
    );
  }

  if (tierSpec.systemHint) {
    notes.push(`[Hướng dẫn mô hình]: ${tierSpec.systemHint}`);
  }

  if (fastBeta) {
    notes.push(
      '[Xử lý AI siêu nhanh Beta]: Ưu tiên phản hồi trực diện, nhanh gọn, không rườm rà nhưng vẫn chính xác.'
    );
  }

  if (notes.length === 0) return rawPrompt;
  return `${notes.join('\n\n')}\n\n[Câu hỏi người dùng]:\n${rawPrompt}`;
}

export function setSettingsDeepLink(target: 'ai-toggle' | 'ai-section' | 'privacy' | null) {
  if (typeof window === 'undefined') return;
  try {
    if (target) {
      window.sessionStorage.setItem(DEEP_LINK_KEY, target);
    } else {
      window.sessionStorage.removeItem(DEEP_LINK_KEY);
    }
  } catch {}
}

export function consumeSettingsDeepLink(): 'ai-toggle' | 'ai-section' | 'privacy' | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(DEEP_LINK_KEY);
    if (val === 'ai-toggle' || val === 'ai-section' || val === 'privacy') {
      window.sessionStorage.removeItem(DEEP_LINK_KEY);
      return val;
    }
    return null;
  } catch {
    return null;
  }
}
