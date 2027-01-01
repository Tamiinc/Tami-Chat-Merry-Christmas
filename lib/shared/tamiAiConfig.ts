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
    displayName: 'Tami Oxygen 6.1',
    shortName: 'Oxygen 6.1',
    subtitle: 'Nhanh và gọn nhẹ',
    description: 'Nhanh và gọn nhẹ cho hỏi đáp tốc độ cao và trò chuyện ngắn.',
    quotaLimit: 1000,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#FB923C',
    glowRgba: 'rgba(251, 146, 60, 0.24)',
    badgeLabel: 'Nhanh gọn',
    samplePrompts: [
      'Gợi ý 5 tiêu đề ngắn gọn cho bài đăng mới',
      'Giải thích ngắn gọn API là gì cho người mới',
      'Viết tin nhắn cảm ơn khách hàng lịch sự',
    ],
  },
  {
    id: 'helium',
    displayName: 'Tami Iron 6.5',
    shortName: 'Iron 6.5',
    subtitle: 'Trợ giúp hằng ngày',
    description:
      'Trợ giúp hằng ngày: viết bài, học tập, dịch thuật và tóm tắt tài liệu.',
    quotaLimit: 500,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#F97316',
    glowRgba: 'rgba(249, 115, 22, 0.26)',
    badgeLabel: 'Hằng ngày',
    samplePrompts: [
      'Dịch đoạn email sau sang tiếng Anh tự nhiên',
      'Tóm tắt ý chính từ tài liệu tôi đính kèm',
      'Lập kế hoạch học tập hiệu quả trong 7 ngày',
    ],
  },
  {
    id: 'neon',
    displayName: 'Tami Radon 8.0',
    shortName: 'Radon 8.0',
    subtitle: 'Lập trình và việc phức tạp',
    description:
      'Lập trình HTML/CSS/JS/React, thiết kế UI/UX, sửa lỗi code và các việc kỹ thuật phức tạp.',
    quotaLimit: 100,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#EA580C',
    glowRgba: 'rgba(234, 88, 12, 0.3)',
    badgeLabel: 'Lập trình',
    samplePrompts: [
      'Tạo component React thẻ sản phẩm responsive tối giản',
      'Tìm nguyên nhân lỗi và tối ưu đoạn code TypeScript này',
      'Thiết kế kiến trúc hệ thống chat thời gian thực chịu tải cao',
    ],
  },
  {
    id: 'carbon',
    displayName: 'Tami Silver 6.7',
    shortName: 'Silver 6.7',
    subtitle: 'Phân tích sâu hơn',
    description:
      'Phân tích sâu hơn, suy luận nhiều góc nhìn và tổng hợp thông tin đa nguồn.',
    quotaLimit: 20,
    lockAllOnUseMs: 0,
    isSpecialist: false,
    accentHex: '#F59E0B',
    glowRgba: 'rgba(245, 158, 11, 0.3)',
    badgeLabel: 'Phân tích sâu',
    samplePrompts: [
      'Đánh giá ưu nhược điểm giữa REST, GraphQL và tRPC cho dự án lớn',
      'Phân tích bảng số liệu và rút ra xu hướng chính',
      'Lập kế hoạch tái cấu trúc codebase quy mô lớn',
    ],
  },
  {
    id: 'titanium',
    displayName: 'Tami Radon 8.0 (Bảo mật)',
    shortName: 'Radon 8.0',
    subtitle: 'Chuyên sâu An ninh mạng',
    description:
      'Phân tích lỗ hổng, rà soát bảo mật mã nguồn, OWASP Top 10, phân tích log và ứng phó sự cố hợp pháp.',
    quotaLimit: 1,
    lockAllOnUseMs: TITANIUM_LOCK_DURATION_MS,
    isSpecialist: true,
    accentHex: '#F97316',
    glowRgba: 'rgba(249, 115, 22, 0.32)',
    badgeLabel: 'Bảo mật',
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
      model: 'openai/gpt-oss-120b',
      capability: 'coding',
      label: 'GPT-OSS 120B (Groq)',
    },
    {
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      capability: 'text',
      label: 'Llama 3.3 70B Versatile (Groq)',
    },
    {
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      capability: 'text',
      label: 'GPT-OSS 20B (Groq)',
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
      'GroqCloud phản hồi độ trễ rất thấp nên là ưu tiên hàng đầu cho chế độ Oxygen 6.1 và dự phòng tốc độ cao cho Silver 6.7 / Radon 8.0.',
    ],
  },
  {
    id: 'viettelai',
    name: 'Viettel AI Model Hub',
    tagline: 'Chạy mô hình VAI-1.3 với chế độ suy luận linh hoạt cho tác vụ Radon 8.0.',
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

export type TamiAiSelectableModeId = 'auto' | TamiAiModeId;

export type TamiAiPlanId = 'free' | 'plus' | 'pro' | 'max' | 'business';

export type TamiAiReasoningLevel =
  | 'none'
  | 'low'
  | 'medium'
  | 'high'
  | 'very_high'
  | 'max'
  | 'ultra';

export type TamiLlmModelId =
  | 'auto'
  | 'oxygen_6_1'
  | 'iron_6_5'
  | 'silver_6_7'
  | 'radon_8_0';

export interface TamiLlmReasoningApiMapping {
  geminiHelium: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  gemini4Hydrogen: 'low' | 'medium' | 'high' | 'xhigh';
  gemini35FlashLite: 'minimal' | 'low' | 'medium' | 'high';
  groqGptOss: 'low' | 'medium' | 'high';
  openRouter: 'low' | 'medium' | 'high';
  viettelAi: 'low' | 'medium' | 'high';
  cloudflareGptOss: 'low' | 'medium' | 'high';
}

export interface TamiAiReasoningOption {
  id: TamiAiReasoningLevel;
  label: string;
  shortLabel: string;
  description: string;
  isDefault?: boolean;
  adminOnly: boolean;
  apiParams: TamiLlmReasoningApiMapping;
}

export const TAMI_AI_REASONING_LEVELS: readonly TamiAiReasoningOption[] = [
  {
    id: 'low',
    label: 'Thấp',
    shortLabel: 'Thấp',
    description: 'Nhanh, gọn cho câu hỏi hằng ngày',
    adminOnly: false,
    apiParams: {
      geminiHelium: 'low',
      gemini4Hydrogen: 'low',
      gemini35FlashLite: 'low',
      groqGptOss: 'low',
      openRouter: 'low',
      viettelAi: 'low',
      cloudflareGptOss: 'low',
    },
  },
  {
    id: 'medium',
    label: 'Trung bình',
    shortLabel: 'Trung bình',
    description: 'Cân bằng tốc độ và độ sâu',
    isDefault: true,
    adminOnly: false,
    apiParams: {
      geminiHelium: 'medium',
      gemini4Hydrogen: 'medium',
      gemini35FlashLite: 'medium',
      groqGptOss: 'medium',
      openRouter: 'medium',
      viettelAi: 'medium',
      cloudflareGptOss: 'medium',
    },
  },
  {
    id: 'high',
    label: 'Cao',
    shortLabel: 'Cao',
    description: 'Phân tích kỹ, lập trình và việc phức tạp',
    adminOnly: false,
    apiParams: {
      geminiHelium: 'high',
      gemini4Hydrogen: 'high',
      gemini35FlashLite: 'high',
      groqGptOss: 'high',
      openRouter: 'high',
      viettelAi: 'high',
      cloudflareGptOss: 'high',
    },
  },
  {
    id: 'very_high',
    label: 'Cực cao',
    shortLabel: 'Cực cao',
    description: 'Đa tầng, kiểm chứng kỹ trường hợp biên',
    adminOnly: false,
    apiParams: {
      geminiHelium: 'xhigh',
      gemini4Hydrogen: 'xhigh',
      gemini35FlashLite: 'high',
      groqGptOss: 'high',
      openRouter: 'high',
      viettelAi: 'high',
      cloudflareGptOss: 'high',
    },
  },
  {
    id: 'ultra',
    label: 'Ultra',
    shortLabel: 'Ultra',
    description: 'Tư duy tối đa cho bài toán khó',
    adminOnly: false,
    apiParams: {
      geminiHelium: 'xhigh',
      gemini4Hydrogen: 'xhigh',
      gemini35FlashLite: 'high',
      groqGptOss: 'high',
      openRouter: 'high',
      viettelAi: 'high',
      cloudflareGptOss: 'high',
    },
  },
] as const;

export const TAMI_AI_REASONING_MAP: Partial<Record<TamiAiReasoningLevel, TamiAiReasoningOption>> = {
  low: TAMI_AI_REASONING_LEVELS[0],
  medium: TAMI_AI_REASONING_LEVELS[1],
  high: TAMI_AI_REASONING_LEVELS[2],
  very_high: TAMI_AI_REASONING_LEVELS[3],
  ultra: TAMI_AI_REASONING_LEVELS[4],
};

export const TAMI_AI_DEFAULT_REASONING_LEVEL: TamiAiReasoningLevel = 'medium';

export const TAMI_AI_REGULAR_REASONING_IDS: readonly TamiAiReasoningLevel[] = [
  'low',
  'medium',
  'high',
  'very_high',
  'ultra',
];

export const TAMI_AI_ADMIN_REASONING_IDS: readonly TamiAiReasoningLevel[] = [
  'low',
  'medium',
  'high',
  'very_high',
  'ultra',
];

export interface TamiLlmModelConfig {
  id: TamiLlmModelId;
  /** Hiển thị đầy đủ trên tiêu đề / cài đặt */
  name: string;
  /** Hiển thị màu cam ngay sau chữ "Tami" trên nút chọn mô hình */
  shortName: string;
  description: string;
  /** Ánh xạ về luồng điều phối backend hiện có */
  backendMode: TamiAiSelectableModeId;
  /** Danh sách model ID thật đang được cấu hình trong hệ thống (KHÔNG bịa ID mới) */
  realApiModelIds: readonly string[];
  primaryApiModelId: string;
  systemHint: string;
  reasoningLevels: readonly TamiAiReasoningLevel[];
}

export const TAMI_LLM_MODELS: readonly TamiLlmModelConfig[] = [
  {
    id: 'auto',
    name: 'Tự động',
    shortName: 'Tự động',
    description: 'Thích ứng với nhu cầu của bạn',
    backendMode: 'auto',
    realApiModelIds: [
      'auto-router',
      'qwen/qwen3.8-27b',
      'llama-3.3-70b-versatile',
      'openai/gpt-oss-120b',
      'VAI-1.3',
      'gemini-helium',
      'gemini-4-hydrogen',
    ],
    primaryApiModelId: 'auto-router',
    systemHint: '',
    reasoningLevels: TAMI_AI_REGULAR_REASONING_IDS,
  },
  {
    id: 'oxygen_6_1',
    name: 'Oxygen 6.1',
    shortName: 'Oxygen 6.1',
    description: 'Nhanh và gọn nhẹ',
    backendMode: 'hydrogen',
    realApiModelIds: [
      'qwen/qwen3.8-27b',
      'openai/gpt-oss-20b',
      '@cf/zai-org/glm-4.7-flash',
      'gemini-3.5-flash-lite',
    ],
    primaryApiModelId: 'qwen/qwen3.8-27b',
    systemHint:
      'Chế độ Oxygen 6.1: Trả lời nhanh, gọn nhẹ, súc tích và đi thẳng vào trọng tâm.',
    reasoningLevels: TAMI_AI_REGULAR_REASONING_IDS,
  },
  {
    id: 'iron_6_5',
    name: 'Iron 6.5',
    shortName: 'Iron 6.5',
    description: 'Trợ giúp hằng ngày',
    backendMode: 'helium',
    realApiModelIds: [
      'llama-3.3-70b-versatile',
      '@cf/google/gemma-4-26b-a4b-it',
      'google/gemma-4-31b-it:free',
      'gemini-helium',
    ],
    primaryApiModelId: 'llama-3.3-70b-versatile',
    systemHint:
      'Chế độ Iron 6.5: Cân bằng, tự nhiên, hỗ trợ tốt hỏi đáp, học tập, viết bài, dịch thuật và tóm tắt hằng ngày.',
    reasoningLevels: TAMI_AI_REGULAR_REASONING_IDS,
  },
  {
    id: 'silver_6_7',
    name: 'Silver 6.7',
    shortName: 'Silver 6.7',
    description: 'Phân tích sâu hơn',
    backendMode: 'carbon',
    realApiModelIds: [
      'openai/gpt-oss-120b',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      'z-ai/glm-5.3:free',
      'gemini-4-hydrogen',
    ],
    primaryApiModelId: 'openai/gpt-oss-120b',
    systemHint:
      'Chế độ Silver 6.7: Phân tích sâu hơn, cân nhắc nhiều góc nhìn, chỉ rõ giả định và lập luận chặt chẽ.',
    reasoningLevels: TAMI_AI_REGULAR_REASONING_IDS,
  },
  {
    id: 'radon_8_0',
    name: 'Radon 8.0',
    shortName: 'Radon 8.0',
    description: 'Lập trình và việc phức tạp',
    backendMode: 'neon',
    realApiModelIds: [
      'VAI-1.3',
      'openai/gpt-oss-120b',
      '@cf/qwen/qwen2.5-coder-32b-instruct',
      'recursive/flint-v1.1:free',
      'gemini-4-hydrogen',
    ],
    primaryApiModelId: 'VAI-1.3',
    systemHint:
      'Chế độ Radon 8.0: Ưu tiên tư duy kỹ thuật, mã nguồn đầy đủ chạy được ngay, xử lý edge case và giải quyết việc phức tạp.',
    reasoningLevels: TAMI_AI_REGULAR_REASONING_IDS,
  },
] as const;

export const TAMI_LLM_MODEL_MAP: Record<TamiLlmModelId, TamiLlmModelConfig> = {
  auto: TAMI_LLM_MODELS[0],
  oxygen_6_1: TAMI_LLM_MODELS[1],
  iron_6_5: TAMI_LLM_MODELS[2],
  silver_6_7: TAMI_LLM_MODELS[3],
  radon_8_0: TAMI_LLM_MODELS[4],
};

export function isValidTamiLlmModelId(val: unknown): val is TamiLlmModelId {
  return (
    val === 'auto' ||
    val === 'oxygen_6_1' ||
    val === 'iron_6_5' ||
    val === 'silver_6_7' ||
    val === 'radon_8_0'
  );
}

/**
 * Mọi lựa chọn cũ đã lưu mà không còn tồn tại sẽ chuyển về "Tự động".
 */
export function normalizeTamiLlmModelId(val: unknown): TamiLlmModelId {
  return isValidTamiLlmModelId(val) ? val : 'auto';
}

/**
 * Mọi mức suy luận cũ/không hợp lệ sẽ chuyển về "Trung bình" (mặc định).
 */
export function normalizeTamiReasoningLevel(val: unknown): TamiAiReasoningLevel {
  if (
    val === 'low' ||
    val === 'medium' ||
    val === 'high' ||
    val === 'very_high' ||
    val === 'ultra'
  ) {
    return val;
  }
  return TAMI_AI_DEFAULT_REASONING_LEVEL;
}

export function getReasoningApiParams(level: unknown): TamiLlmReasoningApiMapping {
  const normalized = normalizeTamiReasoningLevel(level);
  return (TAMI_AI_REASONING_MAP[normalized] || TAMI_AI_REASONING_LEVELS[1]).apiParams;
}

export const TAMI_AI_AUTO_MODE = {
  id: 'auto' as const,
  displayName: 'Tự động',
  shortName: 'Tự động',
  subtitle: 'Thích ứng với nhu cầu của bạn',
  description: 'Thích ứng với nhu cầu của bạn.',
  accentHex: '#FB923C',
};

export interface TamiAiPlanDefinition {
  id: TamiAiPlanId;
  name: string;
  priceVnd: number;
  priceLabel: string;
  tagline: string;
  unlockedModes: readonly TamiAiModeId[];
  limits: Record<TamiAiModeId, number>;
  unlimitedTurns: boolean;
  unlimitedImageUploads: boolean;
  freeCloudGb: number;
  enterpriseContactOnly: boolean;
  benefits: readonly string[];
}

export const TAMI_AI_PLANS: Record<TamiAiPlanId, TamiAiPlanDefinition> = {
  free: {
    id: 'free',
    name: 'Tiêu chuẩn',
    priceVnd: 0,
    priceLabel: 'Miễn phí',
    tagline: 'Tự động điều phối tác vụ thông minh',
    unlockedModes: [],
    limits: {
      hydrogen: 1000,
      helium: 500,
      neon: 100,
      carbon: 20,
      titanium: 0,
    },
    unlimitedTurns: false,
    unlimitedImageUploads: false,
    freeCloudGb: 0,
    enterpriseContactOnly: false,
    benefits: [
      'Điều phối Tự động thích ứng với nhu cầu của bạn',
      'Tùy chọn đầy đủ 5 mức suy luận: Thấp, Trung bình, Cao, Cực cao, Ultra',
      'Các mô hình riêng lẻ được khóa ở chế độ Tự động',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Tami Plus',
    priceVnd: 50_000,
    priceLabel: '50.000đ',
    tagline: 'Mở khóa Oxygen 6.1 & Iron 6.5 · Gấp đôi hạn mức',
    unlockedModes: ['hydrogen', 'helium'],
    limits: {
      hydrogen: 2000,
      helium: 1000,
      neon: 200,
      carbon: 40,
      titanium: 0,
    },
    unlimitedTurns: false,
    unlimitedImageUploads: true,
    freeCloudGb: 0,
    enterpriseContactOnly: false,
    benefits: [
      'Tăng gấp đôi lượt hỏi (Oxygen 6.1: 2.000 · Iron 6.5: 1.000 câu trả lời)',
      'Mở khóa lựa chọn trực tiếp Oxygen 6.1 và Iron 6.5',
      'Tự động tải ảnh lên không giới hạn',
      'Chưa mở khóa Silver 6.7 và Radon 8.0',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Tami Pro',
    priceVnd: 200_000,
    priceLabel: '200.000đ',
    tagline: 'Hạn mức gấp 4 lần · Mở khóa Radon 8.0 · Cloud 5 GB',
    unlockedModes: ['hydrogen', 'helium', 'neon'],
    limits: {
      hydrogen: 4000,
      helium: 2000,
      neon: 400,
      carbon: 80,
      titanium: 0,
    },
    unlimitedTurns: false,
    unlimitedImageUploads: true,
    freeCloudGb: 5,
    enterpriseContactOnly: false,
    benefits: [
      'Bao gồm toàn bộ quyền lợi của gói Plus',
      'Hạn mức tăng gấp 4 lần (Oxygen 6.1: 4.000 · Iron 6.5: 2.000 · Radon 8.0: 400)',
      'Mở khóa mô hình Radon 8.0 (Lập trình và việc phức tạp)',
      'Cloud miễn phí 5 GB lưu trữ trên Tami Cloud',
    ],
  },
  max: {
    id: 'max',
    name: 'Tami Max',
    priceVnd: 500_000,
    priceLabel: '500.000đ',
    tagline: 'Hạn mức gấp 8 lần Pro · Mở khóa Silver 6.7',
    unlockedModes: ['hydrogen', 'helium', 'neon', 'carbon'],
    limits: {
      hydrogen: 32000,
      helium: 16000,
      neon: 3200,
      carbon: 640,
      titanium: 0,
    },
    unlimitedTurns: false,
    unlimitedImageUploads: true,
    freeCloudGb: 5,
    enterpriseContactOnly: false,
    benefits: [
      'Bao gồm toàn bộ quyền lợi của gói Pro',
      'Hạn mức gấp 8 lần gói Pro (Oxygen 6.1: 32.000 · Iron 6.5: 16.000 · Silver 6.7: 640 · Radon 8.0: 3.200)',
      'Mở khóa mô hình Silver 6.7 (Phân tích sâu hơn)',
      'Tự động tải ảnh không giới hạn & Cloud miễn phí 5 GB',
    ],
  },
  business: {
    id: 'business',
    name: 'Tami Business',
    priceVnd: 2_000_000,
    priceLabel: '2.000.000đ',
    tagline: 'Toàn quyền doanh nghiệp · Mở khóa tất cả mô hình',
    unlockedModes: ['hydrogen', 'helium', 'neon', 'carbon', 'titanium'],
    limits: {
      hydrogen: 999999,
      helium: 999999,
      neon: 999999,
      carbon: 999999,
      titanium: 999999,
    },
    unlimitedTurns: true,
    unlimitedImageUploads: true,
    freeCloudGb: 5,
    enterpriseContactOnly: true,
    benefits: [
      'Dành riêng cho công ty & tổ chức (Liên hệ bộ phận bán hàng hoặc kích hoạt QR)',
      'Mở khóa toàn bộ mô hình (Tự động, Oxygen 6.1, Iron 6.5, Silver 6.7, Radon 8.0)',
      'Hạn mức doanh nghiệp không giới hạn lượt trả lời',
      'Bao gồm mọi quyền lợi của Max, tải ảnh không giới hạn & Cloud miễn phí 5 GB',
    ],
  },
};

export const TAMI_AI_PLAN_IDS: readonly TamiAiPlanId[] = [
  'free',
  'plus',
  'pro',
  'max',
  'business',
];

export const TAMI_AI_PAID_PLAN_IDS: readonly Exclude<TamiAiPlanId, 'free'>[] = [
  'plus',
  'pro',
  'max',
  'business',
];

export interface TamiAiEntitlements {
  planId: TamiAiPlanId;
  planName: string;
  isAdmin: boolean;
  unlimited: boolean;
  autoModeAllowed: boolean;
  unlockedModes: TamiAiModeId[];
  limits: Record<TamiAiModeId, number>;
  allowedReasoningLevels: TamiAiReasoningLevel[];
  unlimitedImageUploads: boolean;
  freeCloudGb: number;
}

export function isValidTamiAiPlanId(val: unknown): val is TamiAiPlanId {
  return val === 'free' || val === 'plus' || val === 'pro' || val === 'max' || val === 'business';
}

export function isValidTamiAiSelectableMode(val: unknown): val is TamiAiSelectableModeId {
  return val === 'auto' || isValidTamiAiMode(val);
}

export function isValidTamiAiReasoningLevel(val: unknown): val is TamiAiReasoningLevel {
  return (
    val === 'none' ||
    val === 'low' ||
    val === 'medium' ||
    val === 'high' ||
    val === 'very_high' ||
    val === 'max' ||
    val === 'ultra'
  );
}

export function resolvePlanEntitlements(
  planId: TamiAiPlanId = 'free',
  isAdmin = false
): TamiAiEntitlements {
  if (isAdmin) {
    return {
      planId: 'business',
      planName: 'Quản trị viên',
      isAdmin: true,
      unlimited: true,
      autoModeAllowed: true,
      unlockedModes: ['hydrogen', 'helium', 'neon', 'carbon', 'titanium'],
      limits: {
        hydrogen: 999999,
        helium: 999999,
        neon: 999999,
        carbon: 999999,
        titanium: 999999,
      },
      allowedReasoningLevels: [...TAMI_AI_ADMIN_REASONING_IDS],
      unlimitedImageUploads: true,
      freeCloudGb: 5,
    };
  }

  const safePlan: TamiAiPlanId = isValidTamiAiPlanId(planId) ? planId : 'free';
  const def = TAMI_AI_PLANS[safePlan];
  return {
    planId: safePlan,
    planName: def.name,
    isAdmin: false,
    unlimited: def.unlimitedTurns,
    autoModeAllowed: true,
    unlockedModes: [...def.unlockedModes],
    limits: { ...def.limits },
    allowedReasoningLevels: [...TAMI_AI_REGULAR_REASONING_IDS],
    unlimitedImageUploads: def.unlimitedImageUploads,
    freeCloudGb: def.freeCloudGb,
  };
}

export function clampReasoningLevel(
  requested: unknown,
  _isAdmin: boolean
): TamiAiReasoningLevel {
  return normalizeTamiReasoningLevel(requested);
}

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
  planId?: TamiAiPlanId;
  planName?: string;
  isAdmin?: boolean;
  unlimited?: boolean;
  unlockedModes?: TamiAiModeId[];
  allowedReasoningLevels?: TamiAiReasoningLevel[];
  unlimitedImageUploads?: boolean;
  freeCloudGb?: number;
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
