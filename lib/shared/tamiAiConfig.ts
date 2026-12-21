export type TamiAiModeId = 'hydrogen' | 'helium' | 'neon' | 'carbon' | 'titanium';

export type TamiAiProviderId = 'cloudflare' | 'openrouter' | 'groq' | 'viettelai';

export type TamiAiTaskCategory =
  | 'general'
  | 'writing'
  | 'translation'
  | 'summary'
  | 'coding'
  | 'ui_ux'
  | 'data_analysis'
  | 'document'
  | 'reasoning'
  | 'architecture'
  | 'cybersecurity'
  | 'vision'
  | 'image_generation';

export type TamiAiDifficulty = 'light' | 'standard' | 'advanced' | 'extreme';

export interface TamiAiModeDefinition {
  id: TamiAiModeId;
  displayName: string;
  shortName: string;
  subtitle: string;
  description: string;
  quotaLimit: number;
  lockAllOnUseMs: number;
  isSpecialist: boolean;
  accentHex: string;
  glowRgba: string;
  badgeLabel: string;
  samplePrompts: string[];
}

export const TITANIUM_LOCK_DURATION_MS = 5 * 60 * 60 * 1000; // 5 hours exact

export const TAMI_AI_MODES: readonly TamiAiModeDefinition[] = [
  {
    id: 'hydrogen',
    displayName: 'Tami AI Hydrogen',
    shortName: 'Hydrogen',
    subtitle: 'Nhanh · Tác vụ nhẹ',
    description:
      'Hỏi đáp nhanh, trò chuyện tự nhiên, viết nội dung ngắn và giải thích kiến thức cơ bản.',
    quotaLimit: 1000,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#38BDF8',
    glowRgba: 'rgba(56, 189, 248, 0.24)',
    badgeLabel: 'Tốc độ cao',
    samplePrompts: [
      'Gợi ý 5 tiêu đề ngắn gọn cho bài đăng mới',
      'Giải thích ngắn gọn API là gì cho người mới',
      'Viết tin nhắn cảm ơn khách hàng lịch sự',
    ],
  },
  {
    id: 'helium',
    displayName: 'Tami AI Helium',
    shortName: 'Helium',
    subtitle: 'Cân bằng hằng ngày',
    description:
      'Viết bài, chỉnh sửa văn bản, học tập, dịch thuật, tóm tắt tài liệu và phân tích thông thường.',
    quotaLimit: 500,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#60A5FA',
    glowRgba: 'rgba(96, 165, 250, 0.26)',
    badgeLabel: 'Hằng ngày',
    samplePrompts: [
      'Dịch đoạn email sau sang tiếng Anh tự nhiên',
      'Tóm tắt ý chính từ tài liệu tôi đính kèm',
      'Lập kế hoạch học tập hiệu quả trong 7 ngày',
    ],
  },
  {
    id: 'neon',
    displayName: 'Tami AI Neon',
    shortName: 'Neon',
    subtitle: 'Lập trình & Suy luận',
    description:
      'Lập trình HTML/CSS/JS/React, thiết kế UI/UX, sửa lỗi code, phân tích dữ liệu và tài liệu phức tạp.',
    quotaLimit: 100,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#818CF8',
    glowRgba: 'rgba(129, 140, 248, 0.28)',
    badgeLabel: 'Nâng cao',
    samplePrompts: [
      'Tạo component React thẻ sản phẩm responsive tối giản',
      'Tìm nguyên nhân lỗi và tối ưu đoạn code TypeScript này',
      'Phân tích bảng số liệu và rút ra xu hướng chính',
    ],
  },
  {
    id: 'carbon',
    displayName: 'Tami AI Carbon',
    shortName: 'Carbon',
    subtitle: 'Kiến trúc & Siêu khó',
    description:
      'Kiến trúc hệ thống lớn, gỡ lỗi khó, nghiên cứu tổng hợp đa nguồn và phối hợp nhiều mô hình.',
    quotaLimit: 20,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#3B82F6',
    glowRgba: 'rgba(59, 130, 246, 0.34)',
    badgeLabel: 'Đa mô hình',
    samplePrompts: [
      'Thiết kế kiến trúc hệ thống chat thời gian thực chịu tải cao',
      'Đánh giá ưu nhược điểm giữa REST, GraphQL và tRPC cho dự án lớn',
      'Lập kế hoạch tái cấu trúc codebase quy mô enterprise',
    ],
  },
  {
    id: 'titanium',
    displayName: 'Tami AI Titanium',
    shortName: 'Titanium',
    subtitle: 'Chuyên ngành An ninh mạng',
    description:
      'Phân tích lỗ hổng, rà soát bảo mật mã nguồn, OWASP Top 10, phân tích log và ứng phó sự cố hợp pháp.',
    quotaLimit: 1,
    lockAllOnUseMs: TITANIUM_LOCK_DURATION_MS,
    isSpecialist: true,
    accentHex: '#22D3EE',
    glowRgba: 'rgba(34, 211, 238, 0.32)',
    badgeLabel: 'Cybersecurity',
    samplePrompts: [
      'Rà soát lỗ hổng OWASP Top 10 cho đoạn mã API này',
      'Phân tích log máy chủ tìm dấu hiệu bất thường hoặc xâm nhập',
      'Đề xuất cấu hình hardening Nginx và security headers chuẩn',
    ],
  },
] as const;

export const TAMI_AI_MODE_MAP: Record<TamiAiModeId, TamiAiModeDefinition> = {
  hydrogen: TAMI_AI_MODES[0],
  helium: TAMI_AI_MODES[1],
  neon: TAMI_AI_MODES[2],
  carbon: TAMI_AI_MODES[3],
  titanium: TAMI_AI_MODES[4],
};

export const TAMI_AI_QUOTA_LIMITS: Record<TamiAiModeId, number> = {
  hydrogen: 1000,
  helium: 500,
  neon: 100,
  carbon: 20,
  titanium: 1,
};

export const TAMI_AI_MODE_IDS: readonly TamiAiModeId[] = [
  'hydrogen',
  'helium',
  'neon',
  'carbon',
  'titanium',
];

export interface TamiAiModelEntry {
  provider: TamiAiProviderId;
  model: string;
  capability: 'text' | 'coding' | 'vision' | 'image_gen' | 'reasoning';
  label: string;
}

export const TAMI_AI_MODELS: Record<TamiAiProviderId, readonly TamiAiModelEntry[]> = {
  cloudflare: [
    {
      provider: 'cloudflare',
      model: '@cf/zai-org/glm-4.7-flash',
      capability: 'text',
      label: 'GLM 4.7 Flash',
    },
    {
      provider: 'cloudflare',
      model: '@cf/google/gemma-4-26b-a4b-it',
      capability: 'text',
      label: 'Gemma 4 26B A4B IT',
    },
    {
      provider: 'cloudflare',
      model: '@cf/meta/llama-4-scout-17b-16e-instruct',
      capability: 'vision',
      label: 'Llama 4 Scout 17B Vision',
    },
    {
      provider: 'cloudflare',
      model: '@cf/openai/gpt-oss-120b',
      capability: 'coding',
      label: 'GPT-OSS 120B (Workers AI)',
    },
    {
      provider: 'cloudflare',
      model: '@cf/qwen/qwen2.5-coder-32b-instruct',
      capability: 'coding',
      label: 'Qwen 2.5 Coder 32B',
    },
    {
      provider: 'cloudflare',
      model: '@cf/meta/llama-3.2-11b-vision-instruct',
      capability: 'vision',
      label: 'Llama 3.2 11B Vision',
    },
    {
      provider: 'cloudflare',
      model: '@cf/black-forest-labs/flux-1-schnell',
      capability: 'image_gen',
      label: 'FLUX.1 Schnell',
    },
  ],
  openrouter: [
    {
      provider: 'openrouter',
      model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      capability: 'reasoning',
      label: 'Nemotron 3 Nano Omni 30B Free',
    },
    {
      provider: 'openrouter',
      model: 'recursive/flint-v1.1:free',
      capability: 'coding',
      label: 'Flint v1.1 Free',
    },
    {
      provider: 'openrouter',
      model: 'liquid/lfm-3-1.7b:free',
      capability: 'text',
      label: 'LFM 3 1.7B Free',
    },
    {
      provider: 'openrouter',
      model: 'z-ai/glm-5.3:free',
      capability: 'reasoning',
      label: 'GLM 5.3 Free',
    },
    {
      provider: 'openrouter',
      model: 'google/gemma-4-31b-it:free',
      capability: 'text',
      label: 'Gemma 4 31B IT Free',
    },
    {
      provider: 'openrouter',
      model: 'nvidia/nemotron-3.5-super-vl:free',
      capability: 'vision',
      label: 'Nemotron 3.5 Super VL Free',
    },
    {
      provider: 'openrouter',
      model: 'openrouter/free',
      capability: 'text',
      label: 'OpenRouter Free Auto-Router',
    },
  ],
  groq: [
    {
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      capability: 'text',
      label: 'Qwen 3.8 27B (Groq)',
    },
    {
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      capability: 'text',
      label: 'GPT-OSS 20B (Groq)',
    },
    {
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      capability: 'coding',
      label: 'GPT-OSS 120B (Groq)',
    },
  ],
  viettelai: [
    {
      provider: 'viettelai',
      model: 'VAI-1.3',
      capability: 'reasoning',
      label: 'VAI 1.3 (Reasoning High)',
    },
  ],
};

export interface ProviderGuideSpec {
  id: TamiAiProviderId;
  name: string;
  tagline: string;
  officialUrl: string;
  consoleUrl: string;
  envVars: Array<{
    name: string;
    required: boolean;
    description: string;
  }>;
  steps: string[];
  notes: string[];
}

export const TAMI_AI_PROVIDER_GUIDES: readonly ProviderGuideSpec[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    tagline: 'Chạy văn bản, lập trình, phân tích ảnh và tạo ảnh FLUX.1 Schnell.',
    officialUrl: 'https://dash.cloudflare.com/',
    consoleUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    envVars: [
      {
        name: 'CLOUDFLARE_ACCOUNT_ID',
        required: true,
        description: 'Mã Account ID của tài khoản Cloudflare (32 ký tự hex).',
      },
      {
        name: 'CLOUDFLARE_API_TOKEN',
        required: true,
        description: 'API Token có quyền Workers AI: Read & Edit.',
      },
    ],
    steps: [
      'Truy cập https://dash.cloudflare.com/ và đăng ký hoặc đăng nhập tài khoản.',
      'Ở thanh điều hướng bên trái, chọn mục AI → Workers AI.',
      'Sao chép Account ID nằm ở cột bên phải (hoặc trên URL của trang dashboard).',
      'Mở Manage Account → Account API Tokens (hoặc My Profile → API Tokens) và bấm Create Token.',
      'Chọn Create Custom Token, cấp quyền Account → Workers AI → Read và Edit (hoặc mẫu Workers AI có sẵn).',
      'Tạo token và sao chép ngay (Cloudflare chỉ hiển thị 1 lần).',
      'Dán Account ID và API Token vào khung bên dưới rồi bấm "Lưu kết nối" và "Kiểm tra API".',
    ],
    notes: [
      'Khuyến nghị cấu hình thêm CLOUDFLARE_ACCOUNT_ID và CLOUDFLARE_API_TOKEN trong Environment Variables của Vercel / server để bền vững sau khi khởi động lại.',
      'Không bao giờ dán token vào frontend hoặc chia sẻ công khai.',
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: 'Suy luận chuyên sâu, lập trình, phân tích log và hình ảnh với nhóm mô hình miễn phí.',
    officialUrl: 'https://openrouter.ai/',
    consoleUrl: 'https://openrouter.ai/settings/keys',
    envVars: [
      {
        name: 'OPENROUTER_API_KEY',
        required: true,
        description: 'Khóa API dạng sk-or-v1-... tạo trong Settings → Keys.',
      },
    ],
    steps: [
      'Truy cập https://openrouter.ai/ và đăng ký hoặc đăng nhập.',
      'Mở menu tài khoản → Keys (https://openrouter.ai/settings/keys).',
      'Nhấn Create Key, đặt tên (ví dụ: TamiChat), tùy chọn đặt Credit limit nếu muốn giới hạn chi phí.',
      'Sao chép API Key vừa tạo (chỉ hiện một lần).',
      'Vào mục Models trên OpenRouter và lọc ":free" để kiểm tra danh sách mô hình miễn phí đang mở thực tế.',
      'Dán API Key vào khung bên dưới, bấm "Lưu kết nối" và "Kiểm tra API" để xem hạn mức và model khả dụng.',
    ],
    notes: [
      'Các model ":free" có thể thay đổi hạn mức hoặc tạm quá tải theo thời điểm; Smart Router sẽ tự chuyển dự phòng khi gặp 429/5xx.',
    ],
  },
  {
    id: 'groq',
    name: 'GroqCloud',
    tagline: 'Tốc độ phản hồi cực nhanh, mạnh về lập trình và làm lớp dự phòng tin cậy.',
    officialUrl: 'https://console.groq.com/',
    consoleUrl: 'https://console.groq.com/keys',
    envVars: [
      {
        name: 'GROQ_API_KEY',
        required: true,
        description: 'Khóa API dạng gsk_... tạo tại console.groq.com/keys.',
      },
    ],
    steps: [
      'Truy cập https://console.groq.com/ và đăng ký hoặc đăng nhập.',
      'Ở thanh bên trái, chọn mục API Keys (https://console.groq.com/keys).',
      'Bấm Create API Key, đặt tên (ví dụ: TamiChat) và sao chép ngay khóa bắt đầu bằng gsk_.',
      'Vào mục Models / Limits trong console Groq để kiểm tra model ID thực tế đang khả dụng và hạn mức RPM/TPM.',
      'Dán khóa vào khung bên dưới, bấm "Lưu kết nối" và "Kiểm tra API".',
    ],
    notes: [
      'GroqCloud phản hồi độ trễ rất thấp nên là ưu tiên hàng đầu cho chế độ Hydrogen và dự phòng tốc độ cao cho Neon/Carbon.',
    ],
  },
  {
    id: 'viettelai',
    name: 'Viettel AI Model Hub',
    tagline: 'Chạy mô hình VAI-1.3 với chế độ suy luận cao nhất cho tác vụ Neon.',
    officialUrl: 'https://platform.viettelai.vn/',
    consoleUrl: 'https://viettelai.vn/dashboard/token',
    envVars: [
      {
        name: 'VIETTEL_AI_API_KEY',
        required: true,
        description: 'Token / API Key lấy từ Viettel AI Model Hub.',
      },
      {
        name: 'VIETTEL_AI_BASE_URL',
        required: false,
        description: 'Base URL tương thích OpenAI (mặc định https://platform.viettelai.vn/v1).',
      },
      {
        name: 'VIETTEL_AI_MODEL',
        required: false,
        description: 'Mã mô hình trên Model Hub (mặc định VAI-1.3).',
      },
    ],
    steps: [
      'Truy cập https://platform.viettelai.vn/ và đăng nhập tài khoản Viettel AI.',
      'Vào mục Token / API Key để tạo khóa xác thực cho Model Hub.',
      'Cấu hình VIETTEL_AI_API_KEY (và VIETTEL_AI_BASE_URL / VIETTEL_AI_MODEL nếu gateway cấp đường dẫn riêng) trong biến môi trường máy chủ.',
    ],
    notes: [
      'Chỉ sử dụng ở phía máy chủ; toàn bộ phản hồi được chuẩn hóa dưới danh tính Tami AI và tự động ẩn khối suy luận nội bộ.',
    ],
  },
];

export interface TamiAiQuotaSnapshot {
  serverTimeMs: number;
  cycleStartedAtMs: number;
  locked: boolean;
  lockedReason: 'titanium_cooldown' | null;
  lockedAtMs: number | null;
  unlockAtMs: number | null;
  remainingLockMs: number;
  limits: Record<TamiAiModeId, number>;
  used: Record<TamiAiModeId, number>;
  remaining: Record<TamiAiModeId, number>;
}

export function formatCountdownHhMmSs(remainingMs: number): string {
  const safeSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isValidTamiAiMode(val: unknown): val is TamiAiModeId {
  return (
    val === 'hydrogen' ||
    val === 'helium' ||
    val === 'neon' ||
    val === 'carbon' ||
    val === 'titanium'
  );
}

export const FRIENDLY_AI_BUSY_MESSAGE =
  'Tami AI hiện đang có lượng truy cập cao hoặc tạm gián đoạn. Bạn vui lòng thử gửi lại sau giây lát nhé.';

export function sanitizeUserFacingAiError(rawMessage?: unknown, rawCode?: unknown): string {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';

  if (!msg) {
    return FRIENDLY_AI_BUSY_MESSAGE;
  }

  const looksTechnical =
    /(?:^|\b)(?:HTTP\s*\d{3}|FUNCTION_INVOCATION_FAILED|EDGE_FUNCTION|GATEWAY_TIMEOUT|ECONNRESET|ETIMEDOUT|ENOTFOUND|SyntaxError|TypeError|Unexpected token|INTERNAL_AI_ERROR|REQUEST_FAILED|STREAM_ERROR|ALL_PROVIDERS_FAILED|PROVIDER_HTTP_\d+|GroqCloud|OpenRouter|Workers AI|Cloudflare|Viettel\s*AI|VAI-1\.3|Nemotron)\b/i.test(
      msg
    ) ||
    /^<!doctype|^<html|\{\s*"/i.test(msg) ||
    (code && msg === code) ||
    /^[A-Z0-9_:-]{4,}$/.test(msg);

  if (looksTechnical) {
    return FRIENDLY_AI_BUSY_MESSAGE;
  }

  return msg;
}
