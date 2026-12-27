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

  const lower = text.toLowerCase();
  const saved: TamiAiMemoryItem[] = [];

  const recordMemory = (value: string, key?: string) => {
    const clean = value.trim().slice(0, 220);
    if (!clean) return;
    if (saved.some((m) => (key && m.key === key) || m.text.toLowerCase() === clean.toLowerCase())) {
      return;
    }
    addAiMemory(clean, key);
    saved.push({
      id: `tmp_${Date.now()}_${saved.length}`,
      ...(key ? { key } : {}),
      text: clean,
      createdAtMs: Date.now(),
    });
  };

  const isQuestionSegment = (seg: string): boolean => {
    const s = seg.trim().toLowerCase();
    if (!s) return true;
    if (s.includes('?')) return true;
    if (/\b(là gì|tên gì|thích gì|ở đâu|mấy tuổi|bao nhiêu tuổi|làm nghề gì|ai vậy|nào nhỉ|phải không|đúng không|biết không|what is|who am i|where do i)\b/i.test(s)) {
      return true;
    }
    return false;
  };

  const cleanValue = (raw: string): string =>
    raw
      .replace(/^[:\s-]+/, '')
      .replace(/[.,;!?]+$/g, '')
      .replace(/\s+(nhé|nha|ạ|nhỉ|nghen|đấy|đó|nè|luôn|với|nhưng mà|còn bạn|bạn ơi|tami ơi).*$/i, '')
      .trim()
      .slice(0, 90);

  const isInvalidName = (val: string): boolean => {
    if (!val || val.length > 40) return true;
    if (val.includes('?')) return true;
    return /^(gì|sao|nào|ai|đâu|nhỉ|không|chưa|người|một|đang|muốn|cần|biết|hỏi|thấy|nghĩ|nhớ|rất|khá|cũng|hay|thích|ghét|sinh viên|học sinh|lập trình viên|kỹ sư|bác sĩ|giáo viên|what|who|a|an|the)\b/i.test(val);
  };

  // Split into sentence/clause segments so "Mình tên Hiệp, mình thích chơi game" saves BOTH
  const segments = text
    .split(/(?:[.!;\n]+|\s*,\s*(?=(?:mình|tôi|em|tớ|anh|chị|sở thích|đam mê|quê|tuổi|tên|hiện|còn|đang|nhớ|i\s)))/i)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    if (isQuestionSegment(seg)) continue;

    // 1. Name extraction
    const namePatterns = [
      /(?:^|\s)(?:tôi|mình|em|tớ|anh|chị)\s+tên\s*(?:là|:)?\s+([A-ZÀ-Ỹa-zà-ỹ0-9][A-ZÀ-Ỹa-zà-ỹ0-9\s'-]{0,34})/i,
      /(?:^|\s)tên\s+(?:của\s+)?(?:tôi|mình|em|tớ|anh|chị)\s*(?:là|:)\s+([A-ZÀ-Ỹa-zà-ỹ0-9][A-ZÀ-Ỹa-zà-ỹ0-9\s'-]{0,34})/i,
      /(?:^|\s)(?:hãy\s+)?gọi\s+(?:tôi|mình|em|tớ)\s+là\s+([A-ZÀ-Ỹa-zà-ỹ0-9][A-ZÀ-Ỹa-zà-ỹ0-9\s'-]{0,34})/i,
      /(?:^|\s)(?:chào[^,]*,\s*)?(?:tôi|mình|em|tớ)\s+là\s+([A-ZÀ-Ỹ][a-zà-ỹ]+(?:\s+[A-ZÀ-Ỹ][a-zà-ỹ]+){0,2})\s*$/,
      /\bmy\s+name\s+is\s+([A-Za-z][A-Za-z\s'-]{0,34})/i,
      /\bcall\s+me\s+([A-Za-z][A-Za-z\s'-]{0,34})/i,
    ];
    for (const re of namePatterns) {
      const m = seg.match(re);
      if (m?.[1]) {
        const val = cleanValue(m[1]).replace(/\s+(và|nhưng|nên|rồi|đang|sống|ở|làm|thích|ghét).*$/i, '').trim();
        if (!isInvalidName(val)) {
          recordMemory(`Tên người dùng: ${val}`, 'user_name');
          break;
        }
      }
    }

    // 2. Age / Birth year
    const ageMatch = seg.match(/(?:tôi|mình|em|tớ|anh|chị)?\s*(?:năm\s+nay\s+)?(\d{1,2})\s*tuổi\b/i);
    if (ageMatch?.[1]) {
      const age = Number(ageMatch[1]);
      if (age >= 5 && age <= 110) {
        recordMemory(`Tuổi: ${age}`, 'user_age');
      }
    }
    const birthMatch = seg.match(/(?:sinh\s+năm|born\s+in)\s+(19\d{2}|20\d{2})\b/i);
    if (birthMatch?.[1]) {
      recordMemory(`Năm sinh: ${birthMatch[1]}`, 'user_birth_year');
    }

    // 3. Location / Hometown
    const locMatch = seg.match(
      /(?:(?:tôi|mình|em|tớ)\s+(?:đang\s+|hiện\s+)?(?:sống|ở|làm việc)\s+(?:tại|ở)|(?:quê(?:\s+(?:của\s+)?(?:tôi|mình|em|tớ))?)\s*(?:ở|tại|là)|(?:đến\s+từ))\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s-]{2,40})/i
    );
    if (locMatch?.[1]) {
      const val = cleanValue(locMatch[1]).replace(/\s+(và|nhưng|nên|rồi|thích|làm).*$/i, '').trim();
      if (val && !/^(đâu|nào|nhà|đây|đó|kia)\b/i.test(val)) {
        const isHometown = /quê|đến\s+từ/i.test(locMatch[0]);
        recordMemory(`${isHometown ? 'Quê quán' : 'Nơi sống'}: ${val}`, isHometown ? 'user_hometown' : 'user_location');
      }
    }

    // 4. Job / School
    const jobMatch = seg.match(
      /(?:tôi|mình|em|tớ)\s+(?:là(?:\s+một)?|làm\s+nghề|làm|đang\s+học|học(?:\s+ngành)?)\s+((?:lập trình viên|kỹ sư|sinh viên|học sinh|nhà thiết kế|thiết kế|giáo viên|bác sĩ|nhân viên|content|marketing|developer|designer|engineer|student|manager|công nghệ thông tin|cntt)[^.,!?\n]{0,40})/i
    );
    if (jobMatch?.[1]) {
      const val = cleanValue(jobMatch[1]);
      if (val && !/^(gì|nào)\b/i.test(val)) {
        recordMemory(`Công việc/Học tập: ${val}`, 'user_job');
      }
    }

    // 5. Likes / Hobbies / Favorites (natural phrases, no longer requiring "rất")
    const hobbyPatterns = [
      /(?:sở\s+thích|đam\s+mê)\s+(?:của\s+)?(?:tôi|mình|em|tớ|anh|chị)\s*(?:là|:)\s+([^.!?\n]{2,90})/i,
      /(?:món(?:\s+ăn)?|màu(?:\s+sắc)?|bài\s+hát|bộ\s+phim|trò\s+chơi|môn\s+thể\s+thao)\s+yêu\s+thích\s+(?:của\s+)?(?:tôi|mình|em|tớ)\s*(?:là|:)\s+([^.!?\n]{2,70})/i,
      /(?:^|\s)(?:tôi|mình|em|tớ|anh|chị)\s+(?:rất\s+|khá\s+|cũng\s+|đặc\s+biệt\s+|thực\s+sự\s+)?(?:thích|yêu\s+thích|mê|đam\s+mê)\s+([^.!?\n]{2,90})/i,
      /(?:^|\s)my\s+(?:hobby\s+is|hobbies\s+are)\s+([^.!?\n]{2,90})/i,
      /(?:^|\s)i\s+(?:really\s+)?(?:like|love|enjoy)\s+([^.!?\n]{2,80})/i,
    ];
    for (const re of hobbyPatterns) {
      const m = seg.match(re);
      if (m?.[1]) {
        const rawVal = cleanValue(m[1]).replace(/^(?:nhất\s+là|là)\s+/i, '').trim();
        if (
          rawVal &&
          !/^(bạn|cậu|tami|gì|nào|lắm|không|nhỉ|sao|thế|ai|hỏi|biết|muốn)\b/i.test(rawVal)
        ) {
          recordMemory(`Sở thích: ${rawVal}`);
          break;
        }
      }
    }

    // 6. Dislikes
    const dislikeMatch = seg.match(
      /(?:^|\s)(?:tôi|mình|em|tớ|anh|chị)\s+(?:rất\s+|cực\s+)?(?:ghét|không\s+thích)\s+([^.!?\n]{2,80})/i
    );
    if (dislikeMatch?.[1]) {
      const val = cleanValue(dislikeMatch[1]);
      if (val && !/^(bạn|gì|nào|lắm)\b/i.test(val)) {
        recordMemory(`Không thích: ${val}`);
      }
    }

    // 7. Explicit remember commands
    const rememberMatch = seg.match(
      /(?:hãy\s+)?(?:ghi\s+nhớ|nhớ\s+giúp(?:\s+(?:tôi|mình|em|tớ))?|nhớ\s+rằng|lưu\s+vào\s+ký\s+ức)(?:\s+(?:rằng|là))?\s*[:,-]?\s+([^!?\n]{3,160})/i
    );
    if (rememberMatch?.[1]) {
      const val = cleanValue(rememberMatch[1]);
      if (val) {
        recordMemory(val);
      }
    }
  }

  // Fallback for lowercase single-word check like "mình tên hiệp"
  if (!saved.some((m) => m.key === 'user_name') && !isQuestionSegment(lower)) {
    const looseName = text.match(/(?:mình|tôi|em|tớ)\s+tên\s+là\s+([^\s.,!?]+(?:\s+[^\s.,!?]+){0,2})/i);
    if (looseName?.[1]) {
      const val = cleanValue(looseName[1]);
      if (!isInvalidName(val)) {
        recordMemory(`Tên người dùng: ${val}`, 'user_name');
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
