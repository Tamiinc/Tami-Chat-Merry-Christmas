import {
  getReasoningApiParams,
  type TamiAiDifficulty,
  type TamiAiEngineProviderId,
  type TamiAiModeId,
  type TamiAiProviderId,
  type TamiAiReasoningLevel,
  type TamiAiSelectableModeId,
  type TamiAiTaskCategory,
} from '../../shared/tamiAiConfig.js';
import { buildTamiSystemInstruction } from '../../shared/tamiPersona.js';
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
  callDeepSeekChat,
  getConfiguredDeepSeekModel,
  isDeepSeekConfigured,
  isDeepSeekModelOnCooldown,
} from './providers/deepseek.js';
import {
  callXaiGrokChat,
  getConfiguredXaiBackupModel,
  isXaiGrokConfigured,
  isXaiGrokOnCooldown,
} from './providers/xaiGrok.js';
import {
  callGeminiSmartChat,
  callGeminiSpecificModel,
  classifyPromptWithAutoRouter,
  getConfiguredTierModels,
  isGeminiEndpointModelName,
  isGeminiFallbackConfigured,
  isGeminiModelOnCooldown,
  type AutoRouteTierLabel,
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
  providerUsed: TamiAiEngineProviderId;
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
    provider: TamiAiEngineProviderId;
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

export function mapAutoLabelToModeId(label: AutoRouteTierLabel): TamiAiModeId {
  switch (label) {
    case 'OXYGEN':
      return 'hydrogen';
    case 'IRON':
      return 'helium';
    case 'SILVER':
      return 'carbon';
    case 'RADON':
      return 'neon';
  }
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
  if (reasoningLevel === 'none') {
    return classification.requiresVision ? 'helium' : 'hydrogen';
  }
  if (
    classification.requiresVision ||
    classification.category === 'writing' ||
    classification.category === 'translation' ||
    classification.category === 'summary' ||
    classification.category === 'document' ||
    prompt.trim().length > 240 ||
    reasoningLevel === 'high' ||
    reasoningLevel === 'medium'
  ) {
    return 'helium';
  }
  return 'hydrogen';
}

export function buildSystemPrompt(
  mode: TamiAiModeId,
  classification: TaskClassification,
  reasoningLevel: TamiAiReasoningLevel,
  suffix?: string
): string {
  const categoryExtra =
    classification.category === 'document'
      ? 'Khi đọc tài liệu đính kèm, trích dẫn đúng nguồn tài liệu và tuyệt đối không suy diễn dữ kiện không có trong tệp.'
      : '';
  const combinedExtra = [categoryExtra, suffix?.trim() || ''].filter(Boolean).join('\n\n') || undefined;

  return buildTamiSystemInstruction({
    mode,
    reasoningLevel,
    includeTimeContext: true,
    extraSuffix: combinedExtra,
  });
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
      { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free', role: 'primary', timeoutMs: 18_000, pinned: true },
      { provider: 'cloudflare', model: '@cf/meta/llama-4-scout-17b-16e-instruct', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'cloudflare', model: '@cf/meta/llama-3.2-11b-vision-instruct', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 16_000 },
    ];
  } else if (mode === 'titanium') {
    raw = [
      { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 16_000 },
      { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 14_000 },
      { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'cloudflare', model: '@cf/qwen/qwen2.5-coder-32b-instruct', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'z-ai/glm-5.3:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 12_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 16_000 },
    ];
  } else if (mode === 'carbon') {
    raw = [
      { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 16_000 },
      { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 14_000 },
      { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 16_000 },
      { provider: 'openrouter', model: 'z-ai/glm-5.3:free', role: 'fallback', timeoutMs: 18_000 },
      { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 12_000 },
      { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 16_000 },
    ];
  } else if (mode === 'neon') {
    const viettelModel = secrets.viettelai?.model || DEFAULT_VIETTEL_AI_MODEL;
    if (classification.category === 'coding' || classification.category === 'ui_ux') {
      raw = [
        { provider: 'viettelai', model: viettelModel, role: 'primary', timeoutMs: 24_000, pinned: true },
        { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 15_000 },
        { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 13_000 },
        { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 16_000 },
        { provider: 'cloudflare', model: '@cf/qwen/qwen2.5-coder-32b-instruct', role: 'fallback', timeoutMs: 18_000 },
        { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
        { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 16_000 },
        { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 12_000 },
        { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 16_000 },
      ];
    } else {
      raw = [
        { provider: 'viettelai', model: viettelModel, role: 'primary', timeoutMs: 24_000, pinned: true },
        { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 15_000 },
        { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 13_000 },
        { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 16_000 },
        { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', role: 'fallback', timeoutMs: 18_000 },
        { provider: 'openrouter', model: 'recursive/flint-v1.1:free', role: 'fallback', timeoutMs: 16_000 },
        { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 12_000 },
        { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 16_000 },
      ];
    }
  } else if (mode === 'helium') {
    raw = isComplexTask
      ? [
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'primary', timeoutMs: 14_000 },
          { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 12_000 },
          { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 15_000 },
          { provider: 'openrouter', model: 'google/gemma-4-31b-it:free', role: 'fallback', timeoutMs: 16_000 },
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 11_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 15_000 },
        ]
      : [
          { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'primary', timeoutMs: 12_000 },
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'fallback', timeoutMs: 10_000 },
          { provider: 'openrouter', model: 'google/gemma-4-31b-it:free', role: 'fallback', timeoutMs: 15_000 },
          { provider: 'groq', model: 'openai/gpt-oss-20b', role: 'fallback', timeoutMs: 10_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 15_000 },
        ];
  } else {
    // Hydrogen: ultra-fast response on LPU / fast inference with strong 27B–70B quality
    raw = isComplexTask
      ? [
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'primary', timeoutMs: 11_000 },
          { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 12_000 },
          { provider: 'groq', model: 'openai/gpt-oss-120b', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'google/gemma-4-31b-it:free', role: 'fallback', timeoutMs: 15_000 },
          { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', role: 'fallback', timeoutMs: 14_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 15_000 },
        ]
      : [
          { provider: 'groq', model: 'qwen/qwen3.8-27b', role: 'primary', timeoutMs: 10_000 },
          { provider: 'groq', model: 'openai/gpt-oss-20b', role: 'fallback', timeoutMs: 10_000 },
          { provider: 'groq', model: 'llama-3.3-70b-versatile', role: 'fallback', timeoutMs: 12_000 },
          { provider: 'cloudflare', model: '@cf/zai-org/glm-4.7-flash', role: 'fallback', timeoutMs: 12_000 },
          { provider: 'openrouter', model: 'google/gemma-4-31b-it:free', role: 'fallback', timeoutMs: 15_000 },
          { provider: 'openrouter', model: 'openrouter/free', role: 'fallback', timeoutMs: 15_000 },
        ];
  }

  const configured = deduplicateCandidates(raw).filter((c) => isProviderConfigured(secrets, c.provider));
  const healthy = configured.filter((c) => !isModelOnCooldown(c.provider, c.model));
  const cooled = configured.filter((c) => isModelOnCooldown(c.provider, c.model));

  // Adaptive traffic balancing across healthy candidates:
  // Keeps pinned primary #1 when healthy (e.g. Viettel VAI-1.3 for Neon, Vision VL primary),
  // while reordering non-pinned candidates dynamically by capability rank + live provider health/load/latency penalty.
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

interface RunnerSpec {
  id: string;
  label: string;
  providerLogId: TamiAiEngineProviderId;
  modelLogId: string;
  isExternalEngine?: boolean;
  execute: (
    signal: AbortSignal,
    onDelta: ((chunk: string) => void) | undefined
  ) => Promise<{
    providerUsed: TamiAiEngineProviderId;
    modelUsed: string;
    text: string;
    latencyMs: number;
  }>;
}

/**
 * Runs a primary AI runner immediately and lazily hedges a diverse backup runner if the
 * primary does not start streaming tokens (or complete in non-stream mode) within `hedgeDelayMs`,
 * or immediately launches the backup if the primary errors before emitting output.
 * Whichever candidate produces valid output first claims the stream and aborts the slower runner.
 */
async function executeWithHedgedRace(params: {
  primary: RunnerSpec;
  hedgeBackup?: RunnerSpec;
  hedgeDelayMs: number;
  stream: boolean;
  onDelta?: (chunk: string) => void;
  externalSignal?: AbortSignal;
  attempts: SmartRouteFailureResult['attempts'];
}): Promise<
  | {
      ok: true;
      providerUsed: TamiAiEngineProviderId;
      modelUsed: string;
      text: string;
      latencyMs: number;
    }
  | { ok: false; emittedWinnerId: string | null }
> {
  if (!params.hedgeBackup) {
    const controller = new AbortController();
    const onExtAbort = () => controller.abort(params.externalSignal?.reason || new Error('CLIENT_ABORTED'));
    params.externalSignal?.addEventListener('abort', onExtAbort, { once: true });
    let emitted = false;
    try {
      const res = await params.primary.execute(
        controller.signal,
        params.stream && params.onDelta
          ? (chunk) => {
              if (chunk) emitted = true;
              params.onDelta!(chunk);
            }
          : undefined
      );
      if (!params.primary.isExternalEngine) {
        recordProviderCallSuccess(params.primary.providerLogId as TamiAiProviderId, params.primary.modelLogId, res.latencyMs);
      }
      return { ok: true, ...res };
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 502;
      const msg = err?.message || 'PROVIDER_CALL_FAILED';
      if (!params.primary.isExternalEngine) {
        recordProviderCallError(params.primary.providerLogId as TamiAiProviderId, params.primary.modelLogId, msg, status);
      }
      params.attempts.push({
        provider: params.primary.providerLogId,
        model: params.primary.modelLogId,
        error: msg,
        status,
      });
      return { ok: false, emittedWinnerId: emitted ? params.primary.id : null };
    } finally {
      params.externalSignal?.removeEventListener('abort', onExtAbort);
    }
  }

  return new Promise((resolve) => {
    const runners: RunnerSpec[] = [params.primary, params.hedgeBackup!];
    const controllers = runners.map(() => new AbortController());
    let winnerIndex: number | null = null;
    let settledCount = 0;
    let startedBackup = false;
    let resolved = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      params.externalSignal?.removeEventListener('abort', onExtAbort);
    };

    const onExtAbort = () => {
      controllers.forEach((c) => c.abort(params.externalSignal?.reason || new Error('CLIENT_ABORTED')));
    };
    if (params.externalSignal) {
      if (params.externalSignal.aborted) {
        cleanup();
        resolve({ ok: false, emittedWinnerId: null });
        return;
      }
      params.externalSignal.addEventListener('abort', onExtAbort, { once: true });
    }

    const totalExpected = () => (startedBackup ? 2 : 1);

    const launchRunner = (index: number) => {
      const spec = runners[index];
      const ctrl = controllers[index];

      const wrappedOnDelta =
        params.stream && params.onDelta
          ? (chunk: string) => {
              if (!chunk) return;
              if (winnerIndex === null) {
                winnerIndex = index;
                if (hedgeTimer) {
                  clearTimeout(hedgeTimer);
                  hedgeTimer = null;
                }
                controllers.forEach((c, idx) => {
                  if (idx !== index) c.abort(new Error('HEDGE_LOST'));
                });
              }
              if (winnerIndex === index) {
                params.onDelta!(chunk);
              }
            }
          : undefined;

      spec
        .execute(ctrl.signal, wrappedOnDelta)
        .then((res) => {
          if (resolved) return;
          if (winnerIndex !== null && winnerIndex !== index) {
            settledCount += 1;
            if (settledCount >= totalExpected() && !resolved) {
              resolved = true;
              cleanup();
              resolve({ ok: false, emittedWinnerId: runners[winnerIndex].id });
            }
            return;
          }

          winnerIndex = index;
          resolved = true;
          if (hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          controllers.forEach((c, idx) => {
            if (idx !== index) c.abort(new Error('HEDGE_LOST'));
          });
          if (!spec.isExternalEngine) {
            recordProviderCallSuccess(spec.providerLogId as TamiAiProviderId, spec.modelLogId, res.latencyMs);
          }
          cleanup();
          resolve({ ok: true, ...res });
        })
        .catch((err: any) => {
          settledCount += 1;
          if (resolved) return;

          const wasAbortedByLoss =
            (winnerIndex !== null && winnerIndex !== index) ||
            String(err?.message || '').includes('HEDGE_LOST');
          if (!wasAbortedByLoss) {
            const status = typeof err?.status === 'number' ? err.status : 502;
            const msg = err?.message || 'PROVIDER_CALL_FAILED';
            if (!spec.isExternalEngine) {
              recordProviderCallError(spec.providerLogId as TamiAiProviderId, spec.modelLogId, msg, status);
            }
            params.attempts.push({
              provider: spec.providerLogId,
              model: spec.modelLogId,
              error: msg,
              status,
            });
          }

          // If primary failed before backup started, fire backup immediately without waiting for timer!
          if (index === 0 && !startedBackup && winnerIndex === null && !params.externalSignal?.aborted) {
            startedBackup = true;
            if (hedgeTimer) {
              clearTimeout(hedgeTimer);
              hedgeTimer = null;
            }
            launchRunner(1);
            return;
          }

          if (winnerIndex === index) {
            // Winner broke mid-stream -> stop waiting for cancelled runner
            resolved = true;
            cleanup();
            resolve({ ok: false, emittedWinnerId: spec.id });
            return;
          }

          if (settledCount >= totalExpected() && !resolved) {
            resolved = true;
            cleanup();
            resolve({
              ok: false,
              emittedWinnerId: winnerIndex !== null ? runners[winnerIndex].id : null,
            });
          }
        });
    };

    launchRunner(0);
    hedgeTimer = setTimeout(() => {
      if (!resolved && winnerIndex === null && !startedBackup && !params.externalSignal?.aborted) {
        startedBackup = true;
        launchRunner(1);
      }
    }, params.hedgeDelayMs);
  });
}

export async function executeSmartAiRoute(
  params: SmartRouteExecutionParams
): Promise<SmartRouteExecutionResult | SmartRouteFailureResult> {
  const startMs = Date.now();
  const secrets = await getResolvedProviderSecrets();
  const hasGeminiFallback = isGeminiFallbackConfigured();
  const hasDeepSeek = isDeepSeekConfigured();
  const hasXaiGrok = isXaiGrokConfigured();
  const hasAnyProvider =
    hasGeminiFallback ||
    hasDeepSeek ||
    hasXaiGrok ||
    isProviderConfigured(secrets, 'cloudflare') ||
    isProviderConfigured(secrets, 'openrouter') ||
    isProviderConfigured(secrets, 'groq') ||
    isProviderConfigured(secrets, 'viettelai');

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
            { ...translator, timeoutMs: 4500 },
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
              maxTokens: 140,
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
        // Silently keep cleaned original prompt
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
  const hasImages = Boolean(params.images && params.images.length > 0);
  const hasDocuments = Boolean(params.documentContext && params.documentContext.trim());

  let effectiveMode: TamiAiModeId;
  if (params.mode === 'auto') {
    params.onStatus?.('Đang phân loại yêu cầu...');
    const apiLabel = await classifyPromptWithAutoRouter({
      prompt: params.prompt,
      hasImages,
      hasDocuments,
      signal: params.signal,
    }).catch(() => null);
    effectiveMode = apiLabel
      ? mapAutoLabelToModeId(apiLabel)
      : resolveAutoOrchestratedMode(classification, params.prompt, reasoningLevel);
  } else {
    effectiveMode = params.mode;
  }

  const candidates = buildCandidateChain(effectiveMode, classification, secrets);

  if (candidates.length === 0 && !hasGeminiFallback && !hasDeepSeek && !hasXaiGrok) {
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
        ? 3800
        : effectiveMode === 'titanium'
          ? 3600
          : effectiveMode === 'helium'
            ? 2400
            : 1600;

  const maxTokens =
    reasoningLevel === 'ultra'
      ? Math.max(baseMaxTokens, 6000)
      : reasoningLevel === 'max'
        ? Math.max(baseMaxTokens, 4800)
        : reasoningLevel === 'very_high'
          ? Math.max(baseMaxTokens, 4200)
          : reasoningLevel === 'none'
            ? Math.min(baseMaxTokens, 1400)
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
              ? 0.35
              : 0.6;

  const reasoningApiParams = getReasoningApiParams(reasoningLevel);
  const baseReasoningEffort: 'low' | 'medium' | 'high' = reasoningApiParams.groqGptOss;

  const attempts: SmartRouteFailureResult['attempts'] = [];

  params.onStatus?.(
    reasoningLevel === 'ultra'
      ? 'Đang suy luận tối đa...'
      : effectiveMode === 'titanium'
        ? 'Đang phân tích bảo mật chuyên sâu...'
        : effectiveMode === 'carbon' || reasoningLevel === 'max' || reasoningLevel === 'very_high'
          ? 'Đang phân tích sâu...'
          : 'Đang trả lời...'
  );

  const makeProviderRunner = (
    candidate: RouteCandidate,
    effort: 'low' | 'medium' | 'high'
  ): RunnerSpec => ({
    id: `${candidate.provider}:${candidate.model}`,
    label: candidate.model,
    providerLogId: candidate.provider,
    modelLogId: candidate.model,
    execute: async (signal, onDelta) => {
      const result = await invokeSingleCandidate(candidate, secrets, {
        messages,
        images: params.images,
        maxTokens,
        temperature,
        reasoningEffort: effort,
        stream: Boolean(params.stream && onDelta),
        onDelta,
        signal,
      });
      const shielded = sanitizeTamiIdentity(result.text) || result.text;
      return {
        providerUsed: result.provider,
        modelUsed: result.model,
        text: shielded,
        latencyMs: result.latencyMs,
      };
    },
  });

  const makeGeminiDirectRunner = (modelName: string): RunnerSpec => ({
    id: `gemini:${modelName}`,
    label: modelName,
    providerLogId: 'gemini',
    modelLogId: modelName,
    isExternalEngine: true,
    execute: async (signal, onDelta) => {
      const res = await callGeminiSpecificModel({
        model: modelName,
        messages,
        images: params.images,
        reasoningLevel,
        stream: Boolean(params.stream && onDelta),
        onDelta,
        signal,
      });
      const shielded = sanitizeTamiIdentity(res.text) || res.text;
      return {
        providerUsed: 'gemini',
        modelUsed: res.model,
        text: shielded,
        latencyMs: res.latencyMs,
      };
    },
  });

  const makeDeepSeekRunner = (modelName: string): RunnerSpec => ({
    id: `deepseek:${modelName}`,
    label: modelName,
    providerLogId: 'deepseek',
    modelLogId: modelName,
    isExternalEngine: true,
    execute: async (signal, onDelta) => {
      const res = await callDeepSeekChat({
        model: modelName,
        messages,
        maxTokens,
        temperature,
        stream: Boolean(params.stream && onDelta),
        onDelta,
        signal,
      });
      const shielded = sanitizeTamiIdentity(res.text) || res.text;
      return {
        providerUsed: 'deepseek',
        modelUsed: res.model,
        text: shielded,
        latencyMs: res.latencyMs,
      };
    },
  });

  const makeXaiGrokRunner = (modelName: string): RunnerSpec => ({
    id: `xai:${modelName}`,
    label: modelName,
    providerLogId: 'xai',
    modelLogId: modelName,
    isExternalEngine: true,
    execute: async (signal, onDelta) => {
      const res = await callXaiGrokChat({
        model: modelName,
        messages,
        images: params.images,
        maxTokens,
        temperature,
        stream: Boolean(params.stream && onDelta),
        onDelta,
        signal,
      });
      const shielded = sanitizeTamiIdentity(res.text) || res.text;
      return {
        providerUsed: 'xai',
        modelUsed: res.model,
        text: shielded,
        latencyMs: res.latencyMs,
      };
    },
  });

  const makeGeminiSmartRunner = (preferFast: boolean): RunnerSpec => ({
    id: 'gemini:smart',
    label: 'gemini-smart',
    providerLogId: 'gemini',
    modelLogId: preferFast ? 'gemini-helium' : 'gemini-4-hydrogen',
    isExternalEngine: true,
    execute: async (signal, onDelta) => {
      const gemResult = await callGeminiSmartChat({
        messages,
        images: params.images,
        mode: effectiveMode,
        reasoningLevel,
        difficulty: classification.difficulty,
        category: classification.category,
        preferFast,
        stream: Boolean(params.stream && onDelta),
        onDelta,
        signal,
      });
      const shielded = sanitizeTamiIdentity(gemResult.text) || gemResult.text;
      return {
        providerUsed: 'gemini',
        modelUsed: gemResult.model,
        text: shielded,
        latencyMs: gemResult.latencyMs,
      };
    },
  });

  // 1. Build prioritized env-configured primary runners per Tami model tier
  const envModels = getConfiguredTierModels();
  const primaryEngineQueue: RunnerSpec[] = [];

  if (effectiveMode === 'neon' || effectiveMode === 'titanium') {
    // RADON 8.0: Bidirectional failover between Gemma 4 (RADON_MODEL) & Grok (RADON_BACKUP_MODEL)
    const radonPrimary = envModels.radon;
    const radonBackup = getConfiguredXaiBackupModel();
    const gemmaReady = hasGeminiFallback && isGeminiEndpointModelName(radonPrimary);
    const grokReady = hasXaiGrok;
    const gemmaCooled = gemmaReady && isGeminiModelOnCooldown(radonPrimary);
    const grokCooled = grokReady && isXaiGrokOnCooldown(radonBackup);

    if (gemmaReady && grokReady) {
      if (gemmaCooled && !grokCooled) {
        // Primary hit cooldown/quota -> lead with Grok first, Gemma second
        primaryEngineQueue.push(makeXaiGrokRunner(radonBackup));
        primaryEngineQueue.push(makeGeminiDirectRunner(radonPrimary));
      } else {
        // Lead with Gemma 4 first, Grok second (immediate bidirectional failover)
        primaryEngineQueue.push(makeGeminiDirectRunner(radonPrimary));
        primaryEngineQueue.push(makeXaiGrokRunner(radonBackup));
      }
    } else if (gemmaReady) {
      primaryEngineQueue.push(makeGeminiDirectRunner(radonPrimary));
    } else if (grokReady) {
      primaryEngineQueue.push(makeXaiGrokRunner(radonBackup));
    }
  } else if (effectiveMode === 'carbon') {
    // SILVER 6.7: DeepSeek primary
    const silverModel = getConfiguredDeepSeekModel();
    if (hasDeepSeek && !isDeepSeekModelOnCooldown(silverModel)) {
      primaryEngineQueue.push(makeDeepSeekRunner(silverModel));
    }
    if (hasGeminiFallback) {
      primaryEngineQueue.push(makeGeminiSmartRunner(false));
    }
    if (hasDeepSeek && isDeepSeekModelOnCooldown(silverModel)) {
      primaryEngineQueue.push(makeDeepSeekRunner(silverModel));
    }
  } else if (effectiveMode === 'helium') {
    // IRON 6.5: Env IRON_MODEL primary
    if (hasGeminiFallback && isGeminiEndpointModelName(envModels.iron)) {
      primaryEngineQueue.push(makeGeminiDirectRunner(envModels.iron));
    }
  } else {
    // OXYGEN 6.1: Env OXYGEN_MODEL primary
    if (hasGeminiFallback && isGeminiEndpointModelName(envModels.oxygen)) {
      primaryEngineQueue.push(makeGeminiDirectRunner(envModels.oxygen));
    }
  }

  const triedIds = new Set<string>();
  let geminiSmartAttempted = false;

  if (primaryEngineQueue.length > 0) {
    const leadRunner = primaryEngineQueue[0];
    const secondRunner =
      primaryEngineQueue[1] ||
      (candidates[0] && !isModelOnCooldown(candidates[0].provider, candidates[0].model)
        ? makeProviderRunner(candidates[0], baseReasoningEffort)
        : undefined);

    triedIds.add(leadRunner.id);
    if (secondRunner) triedIds.add(secondRunner.id);

    const hedgeDelayMs =
      effectiveMode === 'hydrogen' || reasoningLevel === 'low' || reasoningLevel === 'none'
        ? 1800
        : effectiveMode === 'neon' || effectiveMode === 'carbon'
          ? 2800
          : 2400;

    const race = await executeWithHedgedRace({
      primary: leadRunner,
      hedgeBackup: secondRunner,
      hedgeDelayMs,
      stream: Boolean(params.stream && params.onDelta),
      onDelta: params.onDelta,
      externalSignal: params.signal,
      attempts,
    });

    if (race.ok) {
      return {
        ok: true,
        text: race.text,
        providerUsed: race.providerUsed,
        modelUsed: race.modelUsed,
        category: classification.category,
        difficulty: classification.difficulty,
        failoverCount: attempts.length,
        synthesized: false,
        latencyMs: Date.now() - startMs,
      };
    }
    if (race.emittedWinnerId) {
      return {
        ok: false,
        code: 'ALL_PROVIDERS_FAILED',
        message: 'Kết nối phản hồi bị gián đoạn giữa chừng. Bạn vui lòng thử lại nhé.',
        attempts,
      };
    }

    // Try any remaining primaryEngineQueue runners that were not part of the top pair
    for (const extraRunner of primaryEngineQueue.slice(2)) {
      if (triedIds.has(extraRunner.id) || params.signal?.aborted) continue;
      triedIds.add(extraRunner.id);
      const single = await executeWithHedgedRace({
        primary: extraRunner,
        hedgeDelayMs: 3000,
        stream: Boolean(params.stream && params.onDelta),
        onDelta: params.onDelta,
        externalSignal: params.signal,
        attempts,
      });
      if (single.ok) {
        return {
          ok: true,
          text: single.text,
          providerUsed: single.providerUsed,
          modelUsed: single.modelUsed,
          category: classification.category,
          difficulty: classification.difficulty,
          failoverCount: attempts.length,
          synthesized: false,
          latencyMs: Date.now() - startMs,
        };
      }
      if (single.emittedWinnerId) {
        return {
          ok: false,
          code: 'ALL_PROVIDERS_FAILED',
          message: 'Kết nối phản hồi bị gián đoạn giữa chừng. Bạn vui lòng thử lại nhé.',
          attempts,
        };
      }
    }
  } else if (candidates[0]) {
    // No env-primary engine configured for this tier: start directly with legacy chain + Gemini smart fallback
    const primaryCandidate = candidates[0];
    triedIds.add(`${primaryCandidate.provider}:${primaryCandidate.model}`);
    let backupRunner: RunnerSpec | undefined;
    if (hasGeminiFallback) {
      geminiSmartAttempted = true;
      const preferFastGemini =
        effectiveMode === 'hydrogen' ||
        reasoningLevel === 'none' ||
        reasoningLevel === 'low' ||
        (effectiveMode === 'helium' && reasoningLevel === 'medium');
      backupRunner = makeGeminiSmartRunner(preferFastGemini);
    } else {
      const alt = candidates.find(
        (c) =>
          c.provider !== primaryCandidate.provider &&
          !isModelOnCooldown(c.provider, c.model)
      );
      if (alt) {
        triedIds.add(`${alt.provider}:${alt.model}`);
        backupRunner = makeProviderRunner(alt, baseReasoningEffort);
      }
    }

    const race = await executeWithHedgedRace({
      primary: makeProviderRunner(primaryCandidate, baseReasoningEffort),
      hedgeBackup: backupRunner,
      hedgeDelayMs:
        primaryCandidate.pinned && primaryCandidate.provider === 'viettelai'
          ? 4200
          : effectiveMode === 'hydrogen' || reasoningLevel === 'none' || reasoningLevel === 'low'
            ? 1600
            : 2600,
      stream: Boolean(params.stream && params.onDelta),
      onDelta: params.onDelta,
      externalSignal: params.signal,
      attempts,
    });

    if (race.ok) {
      return {
        ok: true,
        text: race.text,
        providerUsed: race.providerUsed,
        modelUsed: race.modelUsed,
        category: classification.category,
        difficulty: classification.difficulty,
        failoverCount: attempts.length,
        synthesized: false,
        latencyMs: Date.now() - startMs,
      };
    }
    if (race.emittedWinnerId) {
      return {
        ok: false,
        code: 'ALL_PROVIDERS_FAILED',
        message: 'Kết nối phản hồi bị gián đoạn giữa chừng. Bạn vui lòng thử lại nhé.',
        attempts,
      };
    }
  }

  // Remaining adaptive fallback loop across untried configured candidates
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
    const cid = `${candidate.provider}:${candidate.model}`;
    if (triedIds.has(cid)) {
      continue;
    }
    triedIds.add(cid);

    const sameProviderRateLimitedNow = attempts.some(
      (a) =>
        a.provider === candidate.provider &&
        (a.status === 401 || a.status === 403 || a.status === 429) &&
        candidates.some(
          (other) =>
            other.provider !== candidate.provider &&
            !triedIds.has(`${other.provider}:${other.model}`)
        )
    );
    if (sameProviderRateLimitedNow && isModelOnCooldown(candidate.provider, candidate.model)) {
      continue;
    }

    if (attempts.length > 0) {
      params.onStatus?.('Đang điều phối luồng xử lý dự phòng...');
    }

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

  // Final emergency Gemini fallback if not already attempted
  if (hasGeminiFallback && !geminiSmartAttempted && !params.signal?.aborted) {
    try {
      if (attempts.length > 0) {
        params.onStatus?.('Đang điều phối sang máy chủ dự phòng...');
      }
      const gemResult = await callGeminiSmartChat({
        messages,
        images: params.images,
        mode: effectiveMode,
        reasoningLevel,
        difficulty: classification.difficulty,
        category: classification.category,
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
        provider: 'gemini',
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
