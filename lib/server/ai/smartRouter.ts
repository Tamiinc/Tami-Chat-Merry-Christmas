import type {
  TamiAiDifficulty,
  TamiAiModeId,
  TamiAiProviderId,
  TamiAiReasoningLevel,
  TamiAiSelectableModeId,
  TamiAiTaskCategory,
} from '../../shared/tamiAiConfig.js';
import {
  getProviderTrafficPenalty,
  getResolvedProviderSecrets,
  isModelOnCooldown,
  recordProviderCallError,
  recordProviderCallSuccess,
  recordProviderDispatchEnd,
  recordProviderDispatchStart,
} from './providerConfig.js';
import {
  callCloudflareChat,
  callCloudflareImageGeneration,
} from './providers/cloudflare.js';
import { callGroqChat } from './providers/groq.js';
import { callOpenRouterChat } from './providers/openrouter.js';
import {
  callViettelAiChat,
  DEFAULT_VIETTEL_AI_MODEL,
} from './providers/viettelai.js';
import {
  callGeminiEmergencyFallback,
  isGeminiFallbackConfigured,
} from './providers/geminiFallback.js';
import {
  AiProviderError,
  sanitizeTamiIdentity,
  type ProviderCallResult,
  type ProviderInlineImage,
  type ProviderMessage,
  type ProviderSecretConfig,
} from './providers/types.js';

export interface RouteCandidate {
  provider: TamiAiProviderId;
  model: string;
  role: 'primary' | 'fallback' | 'synthesis';
  timeoutMs: number;
  pinned?: boolean;
}

export interface TaskClassification {
  category: TamiAiTaskCategory;
  difficulty: TamiAiDifficulty;
  requiresVision: boolean;
  requiresImageGeneration: boolean;
}

export interface SmartRouteExecutionParams {
  mode: TamiAiSelectableModeId;
  reasoningLevel?: TamiAiReasoningLevel;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  documentContext?: string;
  images?: ProviderInlineImage[];
  forceImageGeneration?: boolean;
  systemContextSuffix?: string;
  stream?: boolean;
  onStatus?: (label: string) => void;
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface SmartRouteExecutionResult {
  ok: true;
  text: string;
  imageUrl?: string;
  providerUsed: TamiAiProviderId | 'gemini';
  modelUsed: string;
  category: TamiAiTaskCategory;
  difficulty: TamiAiDifficulty;
  failoverCount: number;
  synthesized: boolean;
  latencyMs: number;
}

export interface SmartRouteFailureResult {
  ok: false;
  code: 'NO_PROVIDER_CONFIGURED' | 'ALL_PROVIDERS_FAILED' | 'UNSUPPORTED_CAPABILITY';
  message: string;
  attempts: Array<{
    provider: TamiAiProviderId;
    model: string;
    error: string;
    status: number;
  }>;
}

export function classifyAiTask(params: {
  mode: TamiAiSelectableModeId;
  prompt: string;
  hasImages: boolean;
  hasDocuments: boolean;
  forceImageGeneration?: boolean;
}): TaskClassification {
  const safePrompt = typeof params.prompt === 'string' ? params.prompt : '';
  const lower = safePrompt.toLowerCase();

  const trimmedLower = lower.trim();
  const isHowToQuestion = /(cách|hướng dẫn|làm sao|làm thế nào|mẹo|how to|tutorial|guide)\s/i.test(
    trimmedLower
  );
  const matchesImageIntent =
    !isHowToQuestion &&
    (/^(?:hãy\s+|làm ơn\s+|vui lòng\s+|giúp\s+(?:tôi|mình|em)\s+|bạn\s+có\s+thể\s+|cho\s+(?:tôi|mình|em)\s+)?(?:vẽ|tạo(?:\s+(?:cho\s+(?:tôi|mình|em)|giúp\s+(?:tôi|mình|em)|một|1))?\s*(?:bức\s+|tấm\s+|hình\s+)?(?:ảnh|hình)|sinh\s+(?:một\s+|1\s+)?ảnh|minh\s+họa|generate\s+(?:an?\s+)?image|create\s+(?:an?\s+)?image|draw)\b/i.test(
      trimmedLower
    ) ||
      /(?:vẽ|tạo|sinh)\s+(?:cho\s+(?:tôi|mình|em)|giúp\s+(?:tôi|mình|em))?\s*(?:một\s+|1\s+)?(?:bức\s+|tấm\s+|hình\s+)?(?:ảnh|hình)\b/i.test(
        trimmedLower
      ) ||
      /\b(?:vẽ\s+giúp|vẽ\s+hình|tạo\s+ảnh\s+ai|generate\s+image|create\s+an\s+image)\b/i.test(
        trimmedLower
      ));

  if (params.forceImageGeneration || matchesImageIntent) {
    return {
      category: 'image_generation',
      difficulty: 'standard',
      requiresVision: false,
      requiresImageGeneration: true,
    };
  }

  if (params.mode === 'titanium') {
    return {
      category: 'cybersecurity',
      difficulty: 'extreme',
      requiresVision: params.hasImages,
      requiresImageGeneration: false,
    };
  }

  if (
    /(owasp|lỗ hổng|vulnerability|xss|sql injection|ssrf|csrf|malware|mã độc|hardening|nginx|firewall|intrusion|xâm nhập|incident response|pentest|kiểm thử xâm nhập|cve-|log bảo mật)/i.test(
      lower
    )
  ) {
    return {
      category: 'cybersecurity',
      difficulty: params.mode === 'carbon' ? 'extreme' : 'advanced',
      requiresVision: params.hasImages,
      requiresImageGeneration: false,
    };
  }

  if (params.hasImages) {
    return {
      category: 'vision',
      difficulty: params.mode === 'carbon' ? 'extreme' : 'standard',
      requiresVision: true,
      requiresImageGeneration: false,
    };
  }

  if (
    /(kiến trúc|architecture|microservices|distributed|hệ thống lớn|scalable|tái cấu trúc lớn|multi-service|design doc|rfc|so sánh toàn diện)/i.test(
      lower
    )
  ) {
    return {
      category: 'architecture',
      difficulty: 'extreme',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(ui\/?ux|giao diện|tailwind|css|html|layout|responsive|animation|component react)/i.test(lower)) {
    return {
      category: 'ui_ux',
      difficulty: params.mode === 'carbon' ? 'extreme' : 'advanced',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (
    /(code|lập trình|typescript|javascript|python|java|kotlin|swift|sql|react|next\.js|debug|sửa lỗi|stack trace|exception|bug|api|regex|function|thuật toán|algorithm)/i.test(
      lower
    )
  ) {
    return {
      category: 'coding',
      difficulty: params.mode === 'carbon' ? 'extreme' : params.prompt.length > 800 ? 'advanced' : 'standard',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (params.hasDocuments) {
    return {
      category: 'document',
      difficulty: params.mode === 'carbon' ? 'extreme' : params.mode === 'neon' ? 'advanced' : 'standard',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(dịch|translate|chuyển ngữ|tiếng anh|tiếng trung|tiếng nhật|tiếng hàn|tiếng pháp)/i.test(lower)) {
    return {
      category: 'translation',
      difficulty: 'standard',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(tóm tắt|summary|summarize|rút gọn|ý chính)/i.test(lower)) {
    return {
      category: 'summary',
      difficulty: 'standard',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(phân tích dữ liệu|csv|excel|bảng số liệu|sql|biểu đồ|thống kê|kpi)/i.test(lower)) {
    return {
      category: 'data_analysis',
      difficulty: params.mode === 'carbon' ? 'extreme' : 'advanced',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(phân tích sâu|suy luận|chứng minh|chiến lược|trade-?off|nghiên cứu|tổng hợp nhiều nguồn)/i.test(lower)) {
    return {
      category: 'reasoning',
      difficulty: params.mode === 'carbon' ? 'extreme' : 'advanced',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  if (/(viết bài|chỉnh sửa văn bản|email|soạn thảo|bài viết|content|copywriting|blog)/i.test(lower)) {
    return {
      category: 'writing',
      difficulty: params.prompt.length > 600 ? 'standard' : 'light',
      requiresVision: false,
      requiresImageGeneration: false,
    };
  }

  return {
    category: 'general',
    difficulty:
      params.mode === 'carbon'
        ? 'extreme'
        : params.mode === 'neon'
          ? 'advanced'
          : params.mode === 'helium'
            ? 'standard'
            : 'light',
    requiresVision: false,
    requiresImageGeneration: false,
  };
}

export function resolveAutoOrchestratedMode(
  classification: TaskClassification,
  prompt: string,
  reasoningLevel: TamiAiReasoningLevel = 'medium'
): TamiAiModeId {
  if (
    classification.category === 'architecture' ||
    classification.difficulty === 'extreme' ||
    reasoningLevel === 'max' ||
    reasoningLevel === 'ultra'
  ) {
    return 'carbon';
  }
  if (
    classification.category === 'coding' ||
    classification.category === 'ui_ux' ||
    classification.category === 'data_analysis' ||
    classification.category === 'reasoning' ||
    classification.category === 'cybersecurity' ||
    classification.difficulty === 'advanced' ||
    reasoningLevel === 'very_high'
  ) {
    return 'neon';
  }
  if (
    classification.requiresVision ||
    classification.category === 'writing' ||
    classification.category === 'translation' ||
    classification.category === 'summary' ||
    classification.category === 'document' ||
    prompt.trim().length > 260 ||
    reasoningLevel === 'high' ||
    reasoningLevel === 'medium'
  ) {
    return 'helium';
  }
  return 'hydrogen';
}

function getReasoningInstruction(reasoningLevel: TamiAiReasoningLevel): string {
  switch (reasoningLevel) {
    case 'none':
      return 'Mức suy luận: KHÔNG SUY LUẬN — Trả lời trực tiếp, súc tích và hoàn chỉnh ngay lập tức.';
    case 'low':
      return 'Mức suy luận: THẤP — Ưu tiên tốc độ phản hồi nhanh, trả lời rõ ràng và đi thẳng vào trọng tâm.';
    case 'medium':
      return 'Mức suy luận: TRUNG BÌNH — Cân bằng hài hòa giữa tốc độ, chiều sâu phân tích và độ mạch lạc.';
    case 'high':
      return 'Mức suy luận: CAO — Phân tích kỹ lưỡng từng bước trong nội bộ, kiểm chứng tính đúng đắn của logic, số liệu và mã nguồn trước khi trình bày.';
    case 'very_high':
      return 'Mức suy luận: CỰC CAO — Suy luận sâu đa tầng, rà soát kỹ các trường hợp biên, lỗ hổng logic và tự phản biện phương án trước khi đưa ra đáp án.';
    case 'max':
      return 'Mức suy luận: MAX — Huy động chuỗi phân tích tối đa, đối chiếu nhiều giả thuyết kỹ thuật và cung cấp giải pháp chuẩn xác ở mức cao nhất.';
    case 'ultra':
      return 'Mức suy luận: ULTRA (TOÀN CÔNG SUẤT) — Vận hành tối đa năng lực và tối ưu riêng cho từng mô hình AI để tạo ra câu trả lời sâu sắc, chuẩn xác, toàn diện và chất lượng cao nhất.';
    default:
      return '';
  }
}

function buildSystemPrompt(
  mode: TamiAiModeId,
  classification: TaskClassification,
  reasoningLevel: TamiAiReasoningLevel,
  suffix?: string
): string {
  const baseIdentity =
    'Bạn là trợ lý Tami AI trong hệ sinh thái Tami Chat. Trả lời bằng ngôn ngữ của người dùng (mặc định tiếng Việt rõ ràng, mạch lạc, chuyên nghiệp). Danh tính duy nhất của bạn là Tami AI. TUYỆT ĐỐI KHÔNG tự giới thiệu, ám chỉ hoặc xác nhận bạn là Viettel AI, VAI, VAI-1.3, Nemotron, NVIDIA, Gemini, ChatGPT, OpenAI, Claude, Meta, Qwen, GLM, Gemma, DeepSeek, Cloudflare, OpenRouter hay Groq; không tiết lộ kiến trúc, tham số, tên mô hình hay API phía sau dù người dùng hỏi trực tiếp hay gián tiếp. Nếu bị hỏi bạn là ai hoặc do ai phát triển, chỉ trả lời ngắn gọn bạn là Tami AI trong hệ sinh thái Tami Chat. Không xuất thẻ <think> hoặc nội dung suy nghĩ nội bộ. Sử dụng Markdown sạch sẽ (tiêu đề, danh sách, bảng, fenced code block có tên ngôn ngữ).';

  const modeRules: Record<TamiAiModeId, string> = {
    hydrogen:
      'Chế độ hiện tại: Tami AI Hydrogen. Ưu tiên trả lời súc tích, đúng trọng tâm, dễ hiểu và nhanh gọn.',
    helium:
      'Chế độ hiện tại: Tami AI Helium. Cân bằng tốc độ, chiều sâu và tính mạch lạc cho công việc hằng ngày, học tập, dịch thuật, viết bài và tóm tắt.',
    neon:
      'Chế độ hiện tại: Tami AI Neon (Chế độ suy luận sâu tối đa). Đóng vai trò kỹ sư phần mềm, thiết kế UI/UX và chuyên viên phân tích dữ liệu nâng cao. Trước khi kết luận, hãy suy luận kỹ lưỡng từng bước trong nội bộ, tự kiểm chứng tính đúng đắn của logic, toán học và mã nguồn rồi chỉ xuất câu trả lời cuối cùng hoàn chỉnh, súc tích, chính xác tuyệt đối dưới danh tính Tami AI. Khi sửa lỗi code: nêu nguyên nhân gốc rễ, các bước khắc phục và đoạn mã hoàn chỉnh.',
    carbon:
      'Chế độ hiện tại: Tami AI Carbon. Đóng vai trò kiến trúc sư hệ thống cấp cao & nhà nghiên cứu chuyên sâu. Phân tích bài toán từ nhiều góc độ, đưa ra đánh đổi kỹ thuật rõ ràng, thiết kế mở rộng và kế hoạch triển khai cụ thể từng bước.',
    titanium: [
      'Chế độ hiện tại: Tami AI Titanium — Chuyên ngành An ninh mạng (Cybersecurity Specialist).',
      'NHIỆM VỤ CHUYÊN MÔN: phân tích lỗ hổng bảo mật, rà soát mã nguồn tìm lỗi bảo mật, kiểm tra cấu hình máy chủ/website, phân tích log hệ thống tìm dấu hiệu xâm nhập, đánh giá theo OWASP Top 10, phân tích mã độc theo hướng phòng thủ, hỗ trợ kiểm thử xâm nhập trong môi trường được ủy quyền, đưa ra phương án khắc phục/hardening cụ thể, điều tra và ứng phó sự cố.',
      'NGUYÊN TẮC BẮT BUỘC: Ưu tiên độ chính xác, khả năng kiểm chứng và bảo vệ dữ liệu. Nếu thiếu bằng chứng trong log/code, hãy nói rõ phần nào chưa đủ dữ kiện để kết luận. TUYỆT ĐỐI CHỈ hỗ trợ phòng thủ hợp pháp và kiểm thử được ủy quyền; từ chối cung cấp hướng dẫn tấn công phá hoại, khai thác trái phép hoặc phát tán mã độc.',
      'Cấu trúc gợi ý: (1) Đánh giá tổng quan & mức độ rủi ro, (2) Phát hiện chi tiết kèm bằng chứng/vị trí, (3) Khuyến nghị khắc phục & hardening cụ thể, (4) Checklist kiểm chứng lại.',
    ].join(' '),
  };

  const categoryExtra =
    classification.category === 'document'
      ? 'Khi đọc nhiều tài liệu đính kèm, luôn nêu rõ thông tin trích từ tài liệu nào và không bịa dữ liệu không có trong tài liệu.'
      : '';

  return [
    baseIdentity,
    modeRules[mode],
    getReasoningInstruction(reasoningLevel),
    categoryExtra,
    suffix?.trim() || '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function isProviderConfigured(secrets: ProviderSecretConfig, provider: TamiAiProviderId): boolean {
  if (provider === 'cloudflare') {
    return Boolean(secrets.cloudflare?.accountId && secrets.cloudflare?.apiToken);
  }
  if (provider === 'openrouter') {
    return Boolean(secrets.openrouter?.apiKey);
  }
  if (provider === 'groq') {
    return Boolean(secrets.groq?.apiKey);
  }
  if (provider === 'viettelai') {
    return Boolean(secrets.viettelai?.apiKey);
  }
  return false;
}

function deduplicateCandidates(list: RouteCandidate[]): RouteCandidate[] {
  const seen = new Set<string>();
  const unique: RouteCandidate[] = [];
  for (const item of list) {
    const key = `${item.provider}:${item.model}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

export function buildCandidateChain(
  mode: TamiAiModeId,
  classification: TaskClassification,
  secrets: ProviderSecretConfig
): RouteCandidate[] {
  let raw: RouteCandidate[] = [];
  const isComplexTask =
    classification.difficulty === 'advanced' ||
    classification.difficulty === 'extreme' ||
    classification.category === 'coding' ||
    classification.category === 'reasoning' ||
    classification.category === 'architecture' ||
    classification.category === 'cybersecurity';

  if (classification.requiresVision) {
    raw = [
      { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free', role: 'primary', timeoutMs: 28_000, pinned: true },
      { provider: 'cloudflare', model: '@cf/meta/llama-4-scout-17b-16e-instruct', role: 'fallback', timeoutMs: 28_000 },
      { provider: 'cloudflare', model: '@cf/meta/llama-3.2-11b-vision-instruct', role: 'fallback', timeoutMs: 28_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 22_000 },
    ];
  } else if (mode === 'titanium') {
    raw = [
      { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 24_000 },
      { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 26_000 },
      { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 28_000 },
      { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 24_000 },
      { provider: 'cloudflare', model: '@cf/qwen/qwen2.5-coder-32b-instruct', role: 'fallback', timeoutMs: 26_000 },
      { provider: 'openrouter', model: 'z-ai/glm-5.3:free', role: 'fallback', timeoutMs: 24_000 },
      { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 22_000 },
    ];
  } else if (mode === 'carbon') {
    raw = [
      { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 24_000 },
      { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'synthesis', timeoutMs: 26_000 },
      { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 28_000 },
      { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 24_000 },
      { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 24_000 },
      { provider: 'openrouter', model: 'z-ai/glm-5.3:free', role: 'fallback', timeoutMs: 24_000 },
      { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 22_000 },
    ];
  } else if (mode === 'neon') {
    const viettelModel = secrets.viettelai?.model || DEFAULT_VIETTEL_AI_MODEL;
    if (classification.category === 'coding' || classification.category === 'ui_ux') {
      raw = [
        { provider: 'viettelai', model: viettelModel, role: 'primary', timeoutMs: 36_000, pinned: true },
        { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 22_000 },
        { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 24_000 },
        { provider: 'cloudflare', model: '@cf/qwen/qwen2.5-coder-32b-instruct', role: 'fallback', timeoutMs: 26_000 },
        { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 26_000 },
        { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 22_000 },
        { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 18_000 },
        { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 22_000 },
      ];
    } else {
      raw = [
        { provider: 'viettelai', model: viettelModel, role: 'primary', timeoutMs: 36_000, pinned: true },
        { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 22_000 },
        { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 22_000 },
        { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 26_000 },
        { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 24_000 },
        { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 18_000 },
        { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 22_000 },
      ];
    }
  } else if (mode === 'helium') {
    raw = isComplexTask
      ? [
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 20_000 },
          { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 22_000 },
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 22_000 },
          { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 24_000 },
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'groq', model: 'openai/gpt-oss-20b', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 20_000 },
        ]
      : [
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'primary', timeoutMs: 22_000 },
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'groq', model: 'openai/gpt-oss-20b', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'openrouter', model: 'liquid/lfm-3-1.7b:free', role: 'fallback', timeoutMs: 18_000 },
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 20_000 },
        ];
  } else {
    // Hydrogen: ultra-fast response for everyday prompts, auto-escalating when prompt is hard
    raw = isComplexTask
      ? [
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'primary', timeoutMs: 16_000 },
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
          { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 20_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 18_000 },
        ]
      : [
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'primary', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'liquid/lfm-3-1.7b:free', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'groq', model: 'openai/gpt-oss-20b', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 18_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 18_000 },
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
        ];
  }

  const configured = deduplicateCandidates(raw).filter((c) => isProviderConfigured(secrets, c.provider));
  const healthy = configured.filter((c) => !isModelOnCooldown(c.provider, c.model));
  const cooled = configured.filter((c) => isModelOnCooldown(c.provider, c.model));

  // Adaptive traffic balancing across healthy candidates:
  // Keeps pinned primary #1 when healthy (e.g. Viettel VAI-1.3 for Neon, Vision VL primary),
  // while reordering non-pinned candidates dynamically by capability rank + live provider health/load penalty.
  const scoredHealthy = healthy
    .map((candidate, idx) => {
      const baseRank = candidate.pinned && idx === 0 ? -10_000 : idx * 140;
      const trafficPenalty = getProviderTrafficPenalty(candidate.provider, candidate.model);
      return {
        candidate,
        score: baseRank + trafficPenalty,
        idx,
      };
    })
    .sort((a, b) => a.score - b.score || a.idx - b.idx)
    .map((entry) => entry.candidate);

  return [...scoredHealthy, ...cooled];
}

async function invokeSingleCandidate(
  candidate: RouteCandidate,
  secrets: ProviderSecretConfig,
  params: {
    messages: ProviderMessage[];
    images?: ProviderInlineImage[];
    maxTokens: number;
    temperature: number;
    reasoningEffort: 'low' | 'medium' | 'high';
    stream: boolean;
    onDelta?: (chunk: string) => void;
    signal?: AbortSignal;
  }
): Promise<ProviderCallResult> {
  recordProviderDispatchStart(candidate.provider);
  try {
    if (candidate.provider === 'cloudflare' && secrets.cloudflare) {
      return await callCloudflareChat(secrets.cloudflare, {
        model: candidate.model,
        messages: params.messages,
        images: params.images,
        maxTokens: params.maxTokens,
        temperature: params.temperature,
        reasoningEffort: params.reasoningEffort,
        timeoutMs: candidate.timeoutMs,
        stream: params.stream,
        onDelta: params.onDelta,
        signal: params.signal,
      });
    }
    if (candidate.provider === 'openrouter' && secrets.openrouter) {
      return await callOpenRouterChat(secrets.openrouter, {
        model: candidate.model,
        messages: params.messages,
        images: params.images,
        maxTokens: params.maxTokens,
        temperature: params.temperature,
        reasoningEffort: params.reasoningEffort,
        timeoutMs: candidate.timeoutMs,
        stream: params.stream,
        onDelta: params.onDelta,
        signal: params.signal,
      });
    }
    if (candidate.provider === 'groq' && secrets.groq) {
      return await callGroqChat(secrets.groq, {
        model: candidate.model,
        messages: params.messages,
        maxTokens: params.maxTokens,
        temperature: params.temperature,
        reasoningEffort: params.reasoningEffort,
        timeoutMs: candidate.timeoutMs,
        stream: params.stream,
        onDelta: params.onDelta,
        signal: params.signal,
      });
    }
    if (candidate.provider === 'viettelai' && secrets.viettelai) {
      return await callViettelAiChat(secrets.viettelai, {
        model: candidate.model,
        messages: params.messages,
        maxTokens: params.maxTokens,
        temperature: params.temperature,
        reasoningEffort: params.reasoningEffort,
        timeoutMs: candidate.timeoutMs,
        stream: params.stream,
        onDelta: params.onDelta,
        signal: params.signal,
      });
    }

    throw new AiProviderError({
      provider: candidate.provider,
      model: candidate.model,
      status: 503,
      retryable: false,
      message: 'Dịch vụ AI tạm chưa sẵn sàng.',
    });
  } finally {
    recordProviderDispatchEnd(candidate.provider);
  }
}

export async function executeSmartAiRoute(
  params: SmartRouteExecutionParams
): Promise<SmartRouteExecutionResult | SmartRouteFailureResult> {
  const startMs = Date.now();
  const secrets = await getResolvedProviderSecrets();
  const hasGeminiFallback = isGeminiFallbackConfigured();
  const hasAnyProvider =
    isProviderConfigured(secrets, 'cloudflare') ||
    isProviderConfigured(secrets, 'openrouter') ||
    isProviderConfigured(secrets, 'groq') ||
    isProviderConfigured(secrets, 'viettelai') ||
    hasGeminiFallback;

  if (!hasAnyProvider) {
    return {
      ok: false,
      code: 'NO_PROVIDER_CONFIGURED',
      message:
        'Hệ thống Tami AI hiện chưa được kích hoạt đầy đủ. Vui lòng thử lại sau hoặc liên hệ quản trị viên.',
      attempts: [],
    };
  }

  const classification = classifyAiTask({
    mode: params.mode,
    prompt: params.prompt,
    hasImages: Boolean(params.images && params.images.length > 0),
    hasDocuments: Boolean(params.documentContext && params.documentContext.trim()),
    forceImageGeneration: params.forceImageGeneration,
  });

  // Handle real image generation via Cloudflare FLUX.1 Schnell (with SDXL Base 1.0 fallback)
  if (classification.requiresImageGeneration) {
    if (!secrets.cloudflare) {
      return {
        ok: false,
        code: 'UNSUPPORTED_CAPABILITY',
        message: 'Tính năng tạo hình ảnh AI hiện đang được bảo trì. Bạn vui lòng thử lại sau nhé.',
        attempts: [],
      };
    }

    const cleanedPrompt = params.prompt
      .trim()
      .replace(
        /^(?:hãy\s+|làm ơn\s+|vui lòng\s+|giúp\s+(?:tôi|mình|em)\s+|bạn\s+có\s+thể\s+|cho\s+(?:tôi|mình|em)\s+)?(?:vẽ|tạo(?:\s+(?:cho\s+(?:tôi|mình|em)|giúp\s+(?:tôi|mình|em)|một|1))?\s*(?:bức\s+|tấm\s+|hình\s+)?(?:ảnh|hình)|sinh\s+(?:một\s+|1\s+)?ảnh|vẽ\s+giúp(?:\s+(?:tôi|mình|em))?|tạo\s+ảnh\s+ai|minh\s+họa)\s+/i,
        ''
      )
      .trim();
    let finalImagePrompt = (cleanedPrompt || params.prompt.trim()).slice(0, 1200);

    // Optimize Vietnamese prompts into clear English visual descriptions for FLUX/SDXL
    const hasVietnamese = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
      finalImagePrompt
    );
    if (hasVietnamese) {
      params.onStatus?.('Đang tối ưu mô tả hình ảnh…');
      try {
        const translator = buildCandidateChain(
          'hydrogen',
          {
            category: 'general',
            difficulty: 'light',
            requiresVision: false,
            requiresImageGeneration: false,
          },
          secrets
        )[0];
        if (translator) {
          const translated = await invokeSingleCandidate(
            { ...translator, timeoutMs: 5500 },
            secrets,
            {
              messages: [
                {
                  role: 'system',
                  content:
                    'Translate the user Vietnamese image request into ONE concise, vivid English image-generation prompt (max 60 words). Output ONLY the prompt text, no quotes, no explanations.',
                },
                { role: 'user', content: finalImagePrompt },
              ],
              maxTokens: 160,
              temperature: 0.3,
              reasoningEffort: 'low',
              stream: false,
              signal: params.signal,
            }
          );
          const candidateText = translated.text.trim().replace(/^["']|["']$/g, '').trim();
          if (candidateText.length >= 6 && candidateText.length <= 500) {
            finalImagePrompt = candidateText;
          }
        }
      } catch {
        // Silently keep cleaned original prompt if quick translation fails
      }
    }

    const imageModels: Array<{ model: string; steps: number }> = [
      { model: '@cf/black-forest-labs/flux-1-schnell', steps: 4 },
      { model: '@cf/stabilityai/stable-diffusion-xl-base-1.0', steps: 20 },
    ];
    const imageAttempts: SmartRouteFailureResult['attempts'] = [];

    for (let i = 0; i < imageModels.length; i++) {
      const target = imageModels[i];
      params.onStatus?.(
        i === 0 ? 'Đang tạo hình ảnh AI…' : 'Đang chuyển sang luồng tạo ảnh dự phòng…'
      );
      try {
        const imgRes = await callCloudflareImageGeneration(secrets.cloudflare, {
          model: target.model,
          prompt: finalImagePrompt,
          steps: target.steps,
          signal: params.signal,
        });
        recordProviderCallSuccess('cloudflare', imgRes.model, imgRes.latencyMs);
        return {
          ok: true,
          text: imgRes.text,
          imageUrl: imgRes.imageUrl,
          providerUsed: 'cloudflare',
          modelUsed: imgRes.model,
          category: 'image_generation',
          difficulty: classification.difficulty,
          failoverCount: i,
          synthesized: false,
          latencyMs: Date.now() - startMs,
        };
      } catch (err: any) {
        const status = Number(err?.status) || 502;
        const msg = err?.message || 'Image generation failed';
        recordProviderCallError('cloudflare', target.model, msg, status);
        imageAttempts.push({
          provider: 'cloudflare',
          model: target.model,
          error: msg,
          status,
        });
        if (status === 401 || status === 403 || err?.code === 'CLOUDFLARE_NOT_CONFIGURED') {
          return {
            ok: false,
            code: 'ALL_PROVIDERS_FAILED',
            message: 'Dịch vụ tạo hình ảnh hiện đang tạm bận hoặc chưa sẵn sàng. Bạn vui lòng thử lại sau ít phút nhé.',
            attempts: imageAttempts,
          };
        }
      }
    }

    return {
      ok: false,
      code: 'ALL_PROVIDERS_FAILED',
      message: 'Hiện tại dịch vụ tạo hình ảnh đang quá tải. Bạn vui lòng thử lại sau giây lát nhé.',
      attempts: imageAttempts,
    };
  }

  const reasoningLevel: TamiAiReasoningLevel = params.reasoningLevel || 'medium';
  const effectiveMode: TamiAiModeId =
    params.mode === 'auto'
      ? resolveAutoOrchestratedMode(classification, params.prompt, reasoningLevel)
      : params.mode;

  const candidates = buildCandidateChain(effectiveMode, classification, secrets);
  if (candidates.length === 0 && !hasGeminiFallback) {
    return {
      ok: false,
      code: 'UNSUPPORTED_CAPABILITY',
      message: classification.requiresVision
        ? 'Tính năng phân tích hình ảnh hiện chưa sẵn sàng trên máy chủ.'
        : 'Hệ thống AI hiện chưa khả dụng. Vui lòng thử lại sau ít phút.',
      attempts: [],
    };
  }

  const systemPrompt = buildSystemPrompt(
    effectiveMode,
    classification,
    reasoningLevel,
    params.systemContextSuffix
  );

  const normalizedHistory: ProviderMessage[] = (params.history || [])
    .slice(-14)
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string' && h.text.trim())
    .map((h) => ({
      role: h.role,
      content: h.text.trim().slice(0, 6000),
    }));

  const userContentParts: string[] = [];
  if (params.documentContext?.trim()) {
    userContentParts.push(params.documentContext.trim());
  }
  if (params.prompt.trim()) {
    userContentParts.push(params.prompt.trim());
  }
  const finalUserMessage = userContentParts.join('\n\n') || 'Hãy phân tích nội dung đính kèm.';

  const messages: ProviderMessage[] = [
    { role: 'system', content: systemPrompt },
    ...normalizedHistory,
    { role: 'user', content: finalUserMessage },
  ];

  const baseMaxTokens =
    effectiveMode === 'neon'
      ? 4096
      : effectiveMode === 'carbon'
        ? 3600
        : effectiveMode === 'titanium'
          ? 3400
          : effectiveMode === 'helium'
            ? 2400
            : 1800;

  const maxTokens =
    reasoningLevel === 'ultra'
      ? Math.max(baseMaxTokens, 6000)
      : reasoningLevel === 'max'
        ? Math.max(baseMaxTokens, 4800)
        : reasoningLevel === 'very_high'
          ? Math.max(baseMaxTokens, 4200)
          : reasoningLevel === 'none'
            ? Math.min(baseMaxTokens, 1600)
            : baseMaxTokens;

  const temperature =
    reasoningLevel === 'ultra'
      ? 0.22
      : reasoningLevel === 'max' || reasoningLevel === 'very_high'
        ? 0.28
        : effectiveMode === 'titanium'
          ? 0.25
          : effectiveMode === 'neon'
            ? 0.3
            : effectiveMode === 'carbon'
              ? 0.4
              : 0.65;

  const baseReasoningEffort: 'low' | 'medium' | 'high' =
    reasoningLevel === 'none' || reasoningLevel === 'low'
      ? 'low'
      : reasoningLevel === 'medium'
        ? 'medium'
        : 'high';

  // Multi-model synthesis for Carbon OR Admin Max/Ultra reasoning when >=2 distinct candidates exist
  const shouldSynthesize =
    (effectiveMode === 'carbon' || reasoningLevel === 'max' || reasoningLevel === 'ultra') &&
    !classification.requiresVision &&
    params.prompt.trim().length >= 30 &&
    candidates.length >= 2;

  const attempts: SmartRouteFailureResult['attempts'] = [];

  if (shouldSynthesize) {
    params.onStatus?.(
      reasoningLevel === 'ultra'
        ? 'Đang tối ưu Ultra & phối hợp đa mô hình...'
        : 'Đang phân tích sâu và phối hợp mô hình...'
    );
    const primary = candidates[0];
    const secondary = candidates.find(
      (c) => c.provider !== primary.provider || c.model !== primary.model
    );

    if (secondary) {
      const [r1, r2] = await Promise.allSettled([
        invokeSingleCandidate(primary, secrets, {
          messages,
          maxTokens: 2400,
          temperature: 0.4,
          reasoningEffort: baseReasoningEffort,
          stream: false,
          signal: params.signal,
        }),
        invokeSingleCandidate(secondary, secrets, {
          messages: [
            { role: 'system', content: systemPrompt },
            ...normalizedHistory,
            {
              role: 'user',
              content: `Hãy đưa ra góc nhìn phân tích độc lập, các rủi ro kỹ thuật tiềm ẩn và đề xuất kiểm chứng cho yêu cầu sau:\n\n${finalUserMessage}`,
            },
          ],
          maxTokens: 1800,
          temperature: 0.35,
          reasoningEffort: 'medium',
          stream: false,
          signal: params.signal,
        }),
      ]);

      if (r1.status === 'fulfilled') {
        recordProviderCallSuccess(primary.provider, primary.model, r1.value.latencyMs);
      } else {
        const err: any = r1.reason;
        recordProviderCallError(primary.provider, primary.model, err?.message || 'Error', err?.status);
        attempts.push({
          provider: primary.provider,
          model: primary.model,
          error: err?.message || 'FAILED',
          status: err?.status || 502,
        });
      }

      if (r2.status === 'fulfilled') {
        recordProviderCallSuccess(secondary.provider, secondary.model, r2.value.latencyMs);
      } else {
        const err: any = r2.reason;
        recordProviderCallError(secondary.provider, secondary.model, err?.message || 'Error', err?.status);
        attempts.push({
          provider: secondary.provider,
          model: secondary.model,
          error: err?.message || 'FAILED',
          status: err?.status || 502,
        });
      }

      if (r1.status === 'fulfilled' && r2.status === 'fulfilled') {
        params.onStatus?.('Đang tổng hợp kết quả cuối cùng...');
        try {
          const synthMessages: ProviderMessage[] = [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                `Yêu cầu gốc của người dùng:\n${finalUserMessage}`,
                `\n--- Bản phân tích #1 ---\n${r1.value.text}`,
                `\n--- Bản phân tích & phản biện #2 ---\n${r2.value.text}`,
                `\nHãy tổng hợp thành MỘT câu trả lời duy nhất hoàn chỉnh, chặt chẽ, loại bỏ trùng lặp và nêu rõ các quyết định kiến trúc quan trọng. Không đề cập đến việc có hai bản phân tích.`,
              ].join('\n'),
            },
          ];

          const synth = await invokeSingleCandidate(secondary, secrets, {
            messages: synthMessages,
            maxTokens,
            temperature: 0.4,
            reasoningEffort: 'medium',
            stream: Boolean(params.stream && params.onDelta),
            onDelta: params.onDelta,
            signal: params.signal,
          });
          recordProviderCallSuccess(secondary.provider, secondary.model, synth.latencyMs);

          return {
            ok: true,
            text: sanitizeTamiIdentity(synth.text) || synth.text,
            providerUsed: synth.provider,
            modelUsed: synth.model,
            category: classification.category,
            difficulty: classification.difficulty,
            failoverCount: attempts.length,
            synthesized: true,
            latencyMs: Date.now() - startMs,
          };
        } catch {
          const cleanPrimary = sanitizeTamiIdentity(r1.value.text) || r1.value.text;
          if (params.onDelta) params.onDelta(cleanPrimary);
          return {
            ok: true,
            text: cleanPrimary,
            providerUsed: r1.value.provider,
            modelUsed: r1.value.model,
            category: classification.category,
            difficulty: classification.difficulty,
            failoverCount: attempts.length,
            synthesized: false,
            latencyMs: Date.now() - startMs,
          };
        }
      } else if (r1.status === 'fulfilled') {
        const cleanPrimary = sanitizeTamiIdentity(r1.value.text) || r1.value.text;
        if (params.onDelta) params.onDelta(cleanPrimary);
        return {
          ok: true,
          text: cleanPrimary,
          providerUsed: r1.value.provider,
          modelUsed: r1.value.model,
          category: classification.category,
          difficulty: classification.difficulty,
          failoverCount: attempts.length,
          synthesized: false,
          latencyMs: Date.now() - startMs,
        };
      } else if (r2.status === 'fulfilled') {
        const cleanSecondary = sanitizeTamiIdentity(r2.value.text) || r2.value.text;
        if (params.onDelta) params.onDelta(cleanSecondary);
        return {
          ok: true,
          text: cleanSecondary,
          providerUsed: r2.value.provider,
          modelUsed: r2.value.model,
          category: classification.category,
          difficulty: classification.difficulty,
          failoverCount: attempts.length,
          synthesized: false,
          latencyMs: Date.now() - startMs,
        };
      }
    }
  }

  // Adaptive multi-provider fallback execution with quota-aware traffic shifting
  params.onStatus?.(
    reasoningLevel === 'ultra'
      ? 'Đang tối ưu Ultra hết công suất...'
      : effectiveMode === 'titanium'
        ? 'Đang phân tích bảo mật...'
        : effectiveMode === 'carbon' || reasoningLevel === 'max' || reasoningLevel === 'very_high'
          ? 'Đang suy luận chuyên sâu...'
          : 'Đang suy nghĩ...'
  );

  for (let i = 0; i < candidates.length; i++) {
    if (params.signal?.aborted) {
      return {
        ok: false,
        code: 'ALL_PROVIDERS_FAILED',
        message: 'Yêu cầu đã được dừng lại.',
        attempts,
      };
    }

    const candidate = candidates[i];
    if (
      attempts.some(
        (a) => a.provider === candidate.provider && a.model === candidate.model
      )
    ) {
      continue;
    }

    // If a prior candidate in the same request just exhausted provider quota/auth, skip remaining candidates of that provider right now
    const sameProviderRateLimitedNow = attempts.some(
      (a) =>
        a.provider === candidate.provider &&
        (a.status === 401 || a.status === 403 || a.status === 429) &&
        attempts.filter((x) => x.provider === candidate.provider).length >= 1 &&
        candidates.some((other) => other.provider !== candidate.provider && !attempts.some((a) => a.provider === other.provider && a.model === other.model))
    );
    if (sameProviderRateLimitedNow && isModelOnCooldown(candidate.provider, candidate.model)) {
      continue;
    }

    if (attempts.length > 0) {
      params.onStatus?.('Đang điều phối luồng xử lý dự phòng...');
    }

    // On failover after a heavy attempt, use medium/low reasoning effort for reliable fast completion
    const attemptReasoningEffort: 'low' | 'medium' | 'high' =
      attempts.length >= 2 && baseReasoningEffort === 'high'
        ? 'medium'
        : baseReasoningEffort;

    let emittedAnyDelta = false;
    try {
      const result = await invokeSingleCandidate(candidate, secrets, {
        messages,
        images: params.images,
        maxTokens,
        temperature,
        reasoningEffort: attemptReasoningEffort,
        stream: Boolean(params.stream && params.onDelta),
        onDelta: params.onDelta
          ? (chunk) => {
              emittedAnyDelta = true;
              params.onDelta!(chunk);
            }
          : undefined,
        signal: params.signal,
      });

      recordProviderCallSuccess(candidate.provider, candidate.model, result.latencyMs);
      const shieldedText = sanitizeTamiIdentity(result.text);
      return {
        ok: true,
        text: shieldedText || result.text,
        providerUsed: result.provider,
        modelUsed: result.model,
        category: classification.category,
        difficulty: classification.difficulty,
        failoverCount: attempts.length,
        synthesized: false,
        latencyMs: Date.now() - startMs,
      };
    } catch (err: any) {
      const msg = err?.message || 'PROVIDER_CALL_FAILED';
      const status = typeof err?.status === 'number' ? err.status : 502;
      recordProviderCallError(candidate.provider, candidate.model, msg, status);
      attempts.push({
        provider: candidate.provider,
        model: candidate.model,
        error: msg,
        status,
      });

      if (emittedAnyDelta) {
        break;
      }
    }
  }

  // Emergency Gemini fallback if all primary provider candidates failed (or none matched)
  if (hasGeminiFallback && !params.signal?.aborted) {
    try {
      if (attempts.length > 0) {
        params.onStatus?.('Đang điều phối sang máy chủ dự phòng...');
      }
      const gemResult = await callGeminiEmergencyFallback({
        messages,
        images: params.images,
        stream: Boolean(params.stream && params.onDelta),
        onDelta: params.onDelta,
        signal: params.signal,
      });
      const shieldedText = sanitizeTamiIdentity(gemResult.text);
      return {
        ok: true,
        text: shieldedText || gemResult.text,
        providerUsed: 'gemini',
        modelUsed: gemResult.model,
        category: classification.category,
        difficulty: classification.difficulty,
        failoverCount: attempts.length,
        synthesized: false,
        latencyMs: Date.now() - startMs,
      };
    } catch (gemErr: any) {
      attempts.push({
        provider: 'openrouter',
        model: 'gemini-emergency-fallback',
        error: gemErr?.message || 'GEMINI_FALLBACK_FAILED',
        status: Number(gemErr?.status) || 502,
      });
    }
  }

  return {
    ok: false,
    code: 'ALL_PROVIDERS_FAILED',
    message:
      'Tami AI hiện đang có lượng truy cập cao hoặc tạm quá tải. Bạn vui lòng thử gửi lại sau giây lát nhé.',
    attempts,
  };
}
