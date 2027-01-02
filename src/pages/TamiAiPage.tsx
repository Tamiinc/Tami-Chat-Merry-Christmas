import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  Atom,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Cloud,
  CornerDownRight,
  Crown,
  Download,
  FileUp,
  Flame,
  History,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Plus,
  Puzzle,
  QrCode,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import {
  clampReasoningLevel,
  formatCountdownHhMmSs,
  resolvePlanEntitlements,
  TAMI_AI_AUTO_MODE,
  TAMI_AI_DEFAULT_REASONING_LEVEL,
  TAMI_AI_MODE_MAP,
  TAMI_AI_MODES,
  TAMI_AI_REASONING_LEVELS,
  TAMI_AI_REASONING_MAP,
  TAMI_LLM_MODEL_MAP,
  type TamiAiEntitlements,
  type TamiAiModeId,
  type TamiAiQuotaSnapshot,
  type TamiAiReasoningLevel,
  type TamiAiSelectableModeId,
} from '@/lib/shared/tamiAiConfig';
import {
  AI_FILE_ACCEPT,
  formatAiFileSize,
  prepareAiAttachmentsFromFiles,
  type AiAttachmentItem,
} from '@/src/lib/ai/aiClient';
import {
  deleteAiConversation,
  extractAiPlanPayloadFromText,
  fetchAiConversations,
  fetchTamiAiStatus,
  groupConversationsByDate,
  redeemAiPlanQr,
  renameAiConversation,
  saveAiConversation,
  speakWithBrowserFallback,
  streamTamiAiMessage,
  synthesizeTamiSpeech,
  TAMI_TTS_VOICE_STORAGE_KEY,
  TAMI_TTS_VOICES,
  TITANIUM_ADMIN_ONLY_MESSAGE,
  uploadAiAttachmentToStorage,
  type TamiAiAttachmentMeta,
  type TamiAiConversation,
  type TamiAiConversationMessage,
  type TamiTtsVoiceId,
} from '@/src/lib/ai/tamiAiClient';
import {
  consumePendingOpenAiConversation,
  getBgAiTask,
  isUserViewingAiConversation,
  notifyTamiAiFinished,
  removeBgAiTask,
  requestOpenAiConversation,
  setAiViewPresence,
  setBgAiTask,
  subscribeBgAiTask,
  TAMI_AI_OPEN_CONV_EVENT,
  updateBgAiTask,
} from '@/src/lib/ai/tamiAiBackground';
import { db, auth } from '@/src/lib/firebase/config';
import { useAppState } from '@/src/context/AppStateContext';
import { Avatar } from '@/src/components/ui/Avatar';
import { TamiAiMarkdown } from '@/src/components/ai/TamiAiMarkdown';
import { TamiCloudWorkspace } from '@/src/components/cloud/TamiCloudWorkspace';
import type { HeliumServerTask } from '@/src/components/ai/HeliumTasksView';
import { TamiAiBottomTabBar, type TamiAiTabId } from '@/src/components/ai/TamiAiBottomTabBar';
import { TamiCodeWorkspace } from '@/src/components/ai/TamiCodeWorkspace';
import { TamiProjectsTabView, type TamiAiProject } from '@/src/components/ai/TamiProjectsTabView';
import {
  TamiArtifactsTabView,
  type ArtifactCategoryFilter,
} from '@/src/components/ai/TamiArtifactsTabView';
import { TamiLiveOverlay } from '@/src/components/ai/TamiLiveOverlay';
import {
  TamiAmbientGlow,
  TamiLiveWaveIcon,
  TamiTaskSpinnerRing,
} from '@/src/components/ai/TamiMotionIcons';
import {
  TamiLoader,
  resolveDailyLoaderIconFromStatus,
} from '@/src/components/ai/TamiLoader';
import {
  ActionIconButton,
  ActionIconCopy,
  ActionIconDislike,
  ActionIconLike,
  ActionIconMore,
  ActionIconReload,
  ActionIconShare,
  ActionIconSpeak,
  DARK_SURFACE_FILL_CLASSES,
} from '@/src/components/ui/ActionIconBar';
import {
  addAiMemory,
  AI_PREFS_EVENT,
  buildAiPromptWithContext,
  extractAndSaveMemoriesFromPrompt,
  loadAiMemories,
  loadAiPreferences,
  resolveEffectiveModelTier,
  saveAiPreferences,
  setSettingsDeepLink,
  TAMI_MODEL_TIERS,
  type TamiAiPreferences,
} from '@/src/lib/ai/aiPreferences';
import { TamiAiPlanCards } from '@/src/components/settings/TamiAiPlanCards';
import { TamiPluginConfirmCard } from '@/src/components/ai/TamiPluginConfirmCard';
import { TamiPluginManager } from '@/src/components/ai/TamiPluginManager';
import {
  loadEnabledPlugins,
  setPluginEnabled,
  TAMI_PLUGINS_CHANGE_EVENT,
  type CalendarCreateEventParams,
  type CalendarUpdateEventParams,
  type DriveUploadActionParams,
  type EnabledPluginsMap,
  type GithubUpsertFileParams,
  type PendingPluginAction,
  type TamiPluginId,
} from '@/src/lib/plugins/registry';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  getGoogleWorkspaceAuthState,
  subscribeGoogleWorkspaceAuth,
  type GoogleWorkspaceAuthState,
} from '@/src/lib/plugins/googleWorkspaceAuth';
import { uploadFileToDrive } from '@/src/lib/plugins/googleDrivePlugin';
import {
  createCalendarEvent,
  updateCalendarEvent,
} from '@/src/lib/plugins/googleCalendarPlugin';
import {
  commitGithubFile,
  connectGithubWithPopup,
  disconnectGithub,
  fetchGithubAuthStatus,
  type GithubAuthStatus,
} from '@/src/lib/plugins/githubPlugin';
import { sendPluginChatTurn } from '@/src/lib/plugins/pluginChatClient';

// Exact logo used in Tami Chat OTP / account lifecycle emails, with local fallback
const TAMI_AI_OTP_LOGO_URL =
  'https://i.ibb.co/Kjq5TcJG/file-00000000730c81faad11af42bd438366.png';
const TAMI_AI_LOGO_FALLBACK =
  '/assets/aistudio/49c0bafb-69f9-4862-834e-dd856b2b79fa_632c9e01.png';

interface AiScheduleItem {
  id: string;
  title: string;
  dueAtIso?: string;
  notes?: string;
  status: 'pending' | 'completed';
  createdAtMs: number;
}

function TamiAiCircularLogo({
  size = 40,
}: {
  size?: number;
  glow?: boolean;
}) {
  return (
    <div
      className="relative shrink-0 select-none flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <img
        src={TAMI_AI_OTP_LOGO_URL}
        onError={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (!img.dataset.fallbackUsed) {
            img.dataset.fallbackUsed = '1';
            img.src = TAMI_AI_LOGO_FALLBACK;
          }
        }}
        alt="Tami AI"
        className="w-full h-full object-contain"
        draggable={false}
      />
    </div>
  );
}

function getModeDisplayMeta(mode: TamiAiSelectableModeId) {
  if (mode === 'auto') {
    return {
      ...TAMI_AI_AUTO_MODE,
      samplePrompts: [
        'Gợi ý 5 tiêu đề ngắn gọn cho bài đăng mới',
        'Tìm lỗi và tối ưu đoạn mã TypeScript của tôi',
        'Tóm tắt ý chính từ tài liệu tôi đính kèm',
      ],
    };
  }
  return TAMI_AI_MODE_MAP[mode] || TAMI_AI_MODES[0];
}

function ModeIcon({
  mode,
  className = 'w-4 h-4',
}: {
  mode: TamiAiSelectableModeId;
  className?: string;
}) {
  switch (mode) {
    case 'auto':
      return <Sparkles className={className} />;
    case 'hydrogen':
      return <Zap className={className} />;
    case 'helium':
      return <Wind className={className} />;
    case 'neon':
      return <Atom className={className} />;
    case 'carbon':
      return <Layers className={className} />;
    case 'titanium':
      return <ShieldAlert className={className} />;
  }
}

function formatRelativeTimeVi(tsMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hôm qua';
  return `${diffDays} ngày trước`;
}

function extractTopicPhrase(prompt: string, assistantText: string): string {
  // Prefer bold heading or markdown heading from assistant response
  const headingMatch = assistantText.match(/(?:^|\n)#{1,3}\s+([^\n#*`]{3,42})/);
  if (headingMatch?.[1]) {
    const cleaned = headingMatch[1].replace(/[.:!?]+$/, '').trim();
    if (cleaned.length >= 4) return cleaned;
  }
  const boldMatch = assistantText.match(/\*\*([^*]{4,38})\*\*/);
  if (boldMatch?.[1]) {
    const cleaned = boldMatch[1].replace(/[.:!?]+$/, '').trim();
    if (cleaned.length >= 4) return cleaned;
  }
  // Fallback to clean words from user prompt
  const cleanPrompt = prompt
    .replace(/[`*_#>\[\]()]/g, ' ')
    .replace(/^(hãy|giúp tôi|làm ơn|cho tôi|hỏi|viết|tạo|giải thích|phân tích|tìm hiểu)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanPrompt) return '';
  const words = cleanPrompt.split(' ').slice(0, 6).join(' ');
  return words.length > 34 ? `${words.slice(0, 32).trim()}…` : words;
}

function buildContextualSuggestions(
  mode: TamiAiSelectableModeId,
  userPrompt: string,
  assistantText: string
): string[] {
  const lower = `${userPrompt} ${assistantText}`.toLowerCase();
  const topic = extractTopicPhrase(userPrompt, assistantText);
  const shortRef = topic ? `về "${topic}"` : 'cho nội dung này';

  if (mode === 'titanium' || /owasp|lỗ hổng|bảo mật|cyber|xss|sql injection|csrf|jwt/.test(lower)) {
    return [
      `Lập checklist khắc phục ưu tiên ${shortRef}`,
      `Viết cấu hình phòng thủ chuẩn cho vấn đề này`,
      `Cách kiểm thử lại sau khi đã vá lỗ hổng`,
    ];
  }
  if (
    mode === 'neon' ||
    assistantText.includes('```') ||
    /\b(react|typescript|javascript|html|css|api|code|lỗi|bug|sql|node)\b/.test(lower)
  ) {
    return [
      `Tối ưu hiệu năng và xử lý lỗi biên ${shortRef}`,
      `Viết ví dụ áp dụng thực tế hoàn chỉnh`,
      `Giải thích ngắn gọn từng bước hoạt động`,
    ];
  }
  if (mode === 'carbon' || /kiến trúc|hệ thống|scale|microservice|chịu tải/.test(lower)) {
    return [
      `Phân tích rủi ro khi mở rộng quy mô ${shortRef}`,
      `Đề xuất lộ trình triển khai từng giai đoạn`,
      `So sánh nhanh một phương án thay thế khác`,
    ];
  }
  if (/dịch|english|tiếng anh|tiếng trung|tiếng nhật/.test(lower)) {
    return [
      'Chuyển sang văn phong trang trọng hơn',
      'Rút gọn lại tự nhiên và dễ đọc hơn',
      'Giải thích các từ vựng quan trọng vừa dùng',
    ];
  }
  if (/vẽ|tạo ảnh|tạo hình|minh họa|image/.test(lower)) {
    return [
      'Gợi ý thêm 3 phong cách ánh sáng khác',
      'Viết lại prompt chi tiết sắc nét hơn',
      'Tạo phiên bản tông màu tối giản ấm áp',
    ];
  }
  if (topic) {
    return [
      `Cho thêm ví dụ thực tế ${shortRef}`,
      `Những lưu ý quan trọng cần tránh ${shortRef}`,
      `Tóm tắt ${shortRef} thành 3 ý ngắn gọn`,
    ];
  }
  return [
    'Tóm tắt thành 3 ý chính ngắn gọn',
    'Cho thêm ví dụ thực tế dễ hiểu',
    'Đề xuất bước tiếp theo cho tôi',
  ];
}

function isImagePromptText(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  if (/(cách|hướng dẫn|làm sao|làm thế nào|mẹo|how to|tutorial|guide)\s/i.test(lower)) {
    return false;
  }
  return (
    /^(?:hãy\s+|làm ơn\s+|vui lòng\s+|giúp\s+(?:tôi|mình|em)\s+|bạn\s+có\s+thể\s+|cho\s+(?:tôi|mình|em)\s+)?(?:vẽ|tạo(?:\s+(?:cho\s+(?:tôi|mình|em)|giúp\s+(?:tôi|mình|em)|một|1))?\s*(?:bức\s+|tấm\s+|hình\s+)?(?:ảnh|hình)|sinh\s+(?:một\s+|1\s+)?ảnh|minh\s+họa|generate\s+(?:an?\s+)?image|create\s+(?:an?\s+)?image|draw)\b/i.test(
      lower
    ) ||
    /(?:vẽ|tạo|sinh)\s+(?:cho\s+(?:tôi|mình|em)|giúp\s+(?:tôi|mình|em))?\s*(?:một\s+|1\s+)?(?:bức\s+|tấm\s+|hình\s+)?(?:ảnh|hình)\b/i.test(
      lower
    ) ||
    /\b(?:vẽ\s+giúp|vẽ\s+hình|tạo\s+ảnh\s+ai|generate\s+image|create\s+an\s+image)\b/i.test(lower)
  );
}

function detectHeavyTask(
  mode: TamiAiSelectableModeId,
  prompt: string,
  attachmentCount: number,
  reasoningLevel: TamiAiReasoningLevel = 'medium'
): boolean {
  if (
    reasoningLevel === 'high' ||
    reasoningLevel === 'very_high' ||
    reasoningLevel === 'max' ||
    reasoningLevel === 'ultra'
  ) {
    return true;
  }
  if (mode === 'neon' || mode === 'carbon' || mode === 'titanium') return true;
  if (attachmentCount > 0 || prompt.length > 140) return true;
  return /\b(code|lập trình|kiến trúc|phân tích|tối ưu|sửa lỗi|debug|bảo mật|owasp|suy luận|so sánh|kế hoạch chi tiết|react|typescript|sql|api|hệ thống)\b/i.test(
    prompt
  );
}

function buildThinkingSteps(
  mode: TamiAiSelectableModeId,
  prompt: string,
  attachments: AiAttachmentItem[]
): string[] {
  const snippet = extractTopicPhrase(prompt, '');
  const lower = prompt.toLowerCase();
  const focus = snippet ? `"${snippet}"` : 'yêu cầu của bạn';

  if (attachments.length > 0) {
    const fileLabel =
      attachments.length === 1
        ? `"${attachments[0].name.slice(0, 28)}"`
        : `${attachments.length} tệp đính kèm`;
    return [
      `Đang đọc và trích xuất nội dung từ ${fileLabel}…`,
      `Đang đối chiếu dữ liệu với câu hỏi ${focus}…`,
      'Đang tổng hợp kết quả phân tích rõ ràng…',
    ];
  }
  if (mode === 'titanium' || /owasp|lỗ hổng|bảo mật|xss|csrf|sql|log/.test(lower)) {
    return [
      `Đang rà soát bề mặt bảo mật cho ${focus}…`,
      'Đang đối chiếu chuẩn phòng thủ và rủi ro tiềm ẩn…',
      'Đang xây dựng khuyến nghị khắc phục an toàn…',
    ];
  }
  if (mode === 'carbon' || /kiến trúc|hệ thống|scale|chịu tải/.test(lower)) {
    return [
      `Đang phân rã bài toán kiến trúc ${focus}…`,
      'Đang suy luận luồng dữ liệu và điểm nghẽn mở rộng…',
      'Đang phối hợp góc nhìn kỹ thuật để tối ưu phương án…',
      'Đang hoàn thiện bản đề xuất có cấu trúc…',
    ];
  }
  if (
    mode === 'neon' ||
    /\b(code|react|typescript|javascript|css|html|api|debug|lỗi|sql|node)\b/i.test(lower)
  ) {
    return [
      `Đang phân tích cấu trúc kỹ thuật cho ${focus}…`,
      'Đang kiểm tra logic và các trường hợp ngoại lệ…',
      'Đang viết giải pháp gọn sạch, tối ưu…',
    ];
  }
  return [
    `Đang phân tích sâu ${focus}…`,
    'Đang suy luận từng bước logic liên quan…',
    'Đang tổng hợp câu trả lời mạch lạc…',
  ];
}

const THREE_DOT_TIMES = [0, 0.14, 0.28, 0.62, 0.76, 0.86, 1];
const THREE_DOT_DURATION = 3.0;

function ThreeDotLoader() {
  return (
    <span
      className="relative inline-flex w-10 h-8 items-center justify-center shrink-0"
      aria-label="Đang chờ phản hồi"
    >
      {/* Subtle warm pulse glow when the three dots pull together at the center */}
      <motion.span
        className="absolute w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-red-500 via-orange-400 to-amber-300 blur-[5px] pointer-events-none"
        animate={{
          opacity: [0, 0, 0.15, 0.2, 0.85, 0.6, 0],
          scale: [0.6, 0.6, 0.9, 1, 1.55, 1.1, 0.6],
        }}
        transition={{
          duration: THREE_DOT_DURATION,
          times: THREE_DOT_TIMES,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Orbiting container: spins smoothly 720° per cycle so loop resets seamlessly */}
      <motion.span
        className="relative inline-flex w-8 h-8 items-center justify-center"
        animate={{ rotate: [0, 0, 60, 540, 720, 720, 720] }}
        transition={{
          duration: THREE_DOT_DURATION,
          times: THREE_DOT_TIMES,
          repeat: Infinity,
          ease: ['linear', 'easeInOut', 'linear', 'easeIn', 'easeInOut', 'easeOut'],
        }}
      >
        <motion.span
          className="absolute w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.65)]"
          animate={{
            x: [-10, -10, -9, -9, 0, 0, -10],
            y: [0, 0, 0, 0, 0, 0, 0],
            scale: [1, 1, 0.95, 0.95, 1.18, 1.02, 1],
          }}
          transition={{
            duration: THREE_DOT_DURATION,
            times: THREE_DOT_TIMES,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        <motion.span
          className="absolute w-2 h-2 rounded-full bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.65)]"
          animate={{
            x: [0, 0, 4.5, 4.5, 0, 0, 0],
            y: [0, 0, -7.8, -7.8, 0, 0, 0],
            scale: [1, 1, 0.95, 0.95, 1.18, 1.02, 1],
          }}
          transition={{
            duration: THREE_DOT_DURATION,
            times: THREE_DOT_TIMES,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        <motion.span
          className="absolute w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.7)]"
          animate={{
            x: [10, 10, 4.5, 4.5, 0, 0, 10],
            y: [0, 0, 7.8, 7.8, 0, 0, 0],
            scale: [1, 1, 0.95, 0.95, 1.18, 1.02, 1],
          }}
          transition={{
            duration: THREE_DOT_DURATION,
            times: THREE_DOT_TIMES,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      </motion.span>
    </span>
  );
}

function ThinkingIndicator({
  serverLabel,
  isGeneratingImage = false,
}: {
  isHeavy?: boolean;
  steps?: string[];
  serverLabel: string | null;
  isGeneratingImage?: boolean;
}) {
  const cleanedLabel = (serverLabel || '').trim();
  const activeText = cleanedLabel || 'Thinking';
  const activeIcon = resolveDailyLoaderIconFromStatus(cleanedLabel, {
    isGeneratingImage,
  });

  return (
    <div className="w-full max-w-full py-0.5">
      <TamiLoader
        variant="daily"
        label={activeText}
        icon={activeIcon}
        radius={14.4}
        fontSize={14}
      />
    </div>
  );
}

function ImageGenerationCard({
  progress,
  imageUrl,
  isDone,
  onDownload,
}: {
  progress: number;
  imageUrl?: string;
  isDone: boolean;
  onDownload?: () => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const pct = Math.max(0, Math.min(100, Math.round(isDone && imageUrl ? 100 : progress)));
  const caption =
    pct < 32
      ? 'Đang phác thảo bố cục…'
      : pct < 68
        ? 'Đang tạo hình và phối màu…'
        : pct < 98
          ? 'Đang tinh chỉnh chi tiết & ánh sáng…'
          : 'Hoàn tất hình ảnh!';

  return (
    <div className="relative w-full max-w-[290px] sm:max-w-[330px] pt-1">
      {/* Ambient warm backdrop glow behind rounded image card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-[36px] blur-2xl opacity-55 transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(circle at 25% 20%, rgba(220,38,38,0.6), transparent 60%), radial-gradient(circle at 78% 75%, rgba(250,204,21,0.48), rgba(249,115,22,0.42), transparent 68%)',
        }}
      />

      {/* Rounded 4-corner frame */}
      <div className="relative aspect-square w-full rounded-[28px] overflow-hidden border border-amber-300/30 bg-[#170e09] shadow-2xl shadow-black/60">
        {imageUrl ? (
          <>
            <motion.img
              initial={{ opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              src={imageUrl}
              alt="Hình ảnh tạo bởi Tami AI"
              className="w-full h-full object-cover"
            />
            {/* Tami AI Watermark (translucent, no circle frame) */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute bottom-3 left-3 flex items-center gap-1.5 opacity-80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
            >
              <img
                src={TAMI_AI_OTP_LOGO_URL}
                onError={(e) => {
                  const img = e.currentTarget as HTMLImageElement;
                  if (!img.dataset.fallbackUsed) {
                    img.dataset.fallbackUsed = '1';
                    img.src = TAMI_AI_LOGO_FALLBACK;
                  }
                }}
                alt=""
                className="w-5 h-5 object-contain opacity-90"
                draggable={false}
              />
              <span className="text-[11px] font-bold tracking-wide text-white/90">
                Tami AI
              </span>
            </div>
            {onDownload && (
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="h-8 px-3 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Xem lớn</span>
                </button>
                <button
                  type="button"
                  onClick={onDownload}
                  aria-label="Tải ảnh"
                  className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <AnimatePresence>
              {previewOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[120] bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
                  onClick={() => setPreviewOpen(false)}
                >
                  <motion.div
                    initial={{ scale: 0.94, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.94, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="relative max-w-[92vw] max-h-[86vh] rounded-3xl overflow-hidden border border-orange-300/25 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <img
                      src={imageUrl}
                      alt="Hình ảnh tạo bởi Tami AI"
                      className="max-w-[92vw] max-h-[86vh] object-contain bg-[#0c0705]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute bottom-3 left-3 flex items-center gap-1.5 opacity-85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                    >
                      <img
                        src={TAMI_AI_OTP_LOGO_URL}
                        alt=""
                        className="w-5 h-5 object-contain"
                        draggable={false}
                      />
                      <span className="text-xs font-bold tracking-wide text-white/95">
                        Tami AI
                      </span>
                    </div>
                    <div className="absolute top-3 right-3 flex items-center gap-2">
                      {onDownload && (
                        <button
                          type="button"
                          onClick={onDownload}
                          aria-label="Tải ảnh"
                          className="h-9 px-3 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Tải xuống</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewOpen(false)}
                        aria-label="Đóng xem ảnh"
                        className="w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        ) : (
          <div className="relative w-full h-full flex flex-col justify-between p-4">
            {/* Animated warm backdrop inside preview */}
            <motion.div
              aria-hidden="true"
              animate={{
                opacity: [0.45, 0.78, 0.45],
                scale: [1, 1.08, 1],
              }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 22% 22%, rgba(239,68,68,0.45), transparent 55%), radial-gradient(circle at 80% 35%, rgba(249,115,22,0.48), transparent 58%), radial-gradient(circle at 48% 82%, rgba(250,204,21,0.38), transparent 60%)',
              }}
            />

            {/* Soft shimmer sweep */}
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-100%', '120%'] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/2 pointer-events-none bg-gradient-to-r from-transparent via-white/[0.08] to-transparent skew-x-[-18deg]"
            />

            {/* Top row: 2 glowing star dots + live percentage */}
            <div className="relative z-10 flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md border border-amber-200/20">
                <motion.span
                  animate={{ scale: [0.85, 1.2, 0.85], opacity: [0.7, 1, 0.7] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-amber-200 via-orange-400 to-red-500 shadow-[0_0_10px_rgba(251,191,36,0.9)] flex items-center justify-center"
                >
                  <span className="w-1 h-1 rounded-full bg-white" />
                </motion.span>
                <motion.span
                  animate={{ scale: [1.1, 0.8, 1.1], opacity: [0.95, 0.6, 0.95] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut', delay: 0.45 }}
                  className="w-2 h-2 rounded-full bg-gradient-to-br from-yellow-100 via-amber-300 to-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.85)]"
                />
              </div>

              <span className="px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md border border-amber-300/25 font-mono text-[12px] font-bold text-amber-100 tabular-nums">
                {pct}%
              </span>
            </div>

            {/* Center subtle image frame placeholder */}
            <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.08] border border-amber-200/20 backdrop-blur-sm flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-amber-200 animate-pulse" />
              </div>
              <p className="text-[12px] font-medium text-amber-50/90 drop-shadow-sm">
                {caption}
              </p>
            </div>

            {/* Bottom progress bar */}
            <div className="relative z-10 space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden border border-white/10">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300"
                  animate={{ width: `${Math.max(4, pct)}%` }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function TamiAiPage() {
  const { currentUser, navigate, pushToast } = useAppState();

  // Mode, plan entitlements, reasoning level & server quota state
  const [activeMode, setActiveMode] = useState<TamiAiSelectableModeId>('auto');
  const [entitlements, setEntitlements] = useState<TamiAiEntitlements>(() =>
    resolvePlanEntitlements('free', false)
  );
  const [aiPrefs, setAiPrefs] = useState<TamiAiPreferences>(() => loadAiPreferences());
  const [reasoningLevel, setReasoningLevel] = useState<TamiAiReasoningLevel>(() =>
    clampReasoningLevel(loadAiPreferences().reasoningLevel, false)
  );
  const [quota, setQuota] = useState<TamiAiQuotaSnapshot | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const syncPrefs = () => {
      const latest = loadAiPreferences();
      setAiPrefs(latest);
      setReasoningLevel(latest.reasoningLevel || TAMI_AI_DEFAULT_REASONING_LEVEL);
    };
    window.addEventListener(AI_PREFS_EVENT, syncPrefs);
    return () => window.removeEventListener(AI_PREFS_EVENT, syncPrefs);
  }, []);

  // Navigation & overlays
  const [activeView, setActiveView] = useState<'chat' | 'history' | 'plugins'>('chat');
  const [activeTab, setActiveTab] = useState<TamiAiTabId>('chat');
  const [aiSection, setAiSection] = useState<'chat' | 'tasks'>('chat');

  // Modular Plugins & OAuth state
  const [enabledPlugins, setEnabledPlugins] = useState<EnabledPluginsMap>(() =>
    loadEnabledPlugins()
  );
  const [googleAuthState, setGoogleAuthState] = useState<GoogleWorkspaceAuthState>(() =>
    getGoogleWorkspaceAuthState()
  );
  const [githubAuthState, setGithubAuthState] = useState<GithubAuthStatus>({
    configured: false,
    connected: false,
    user: null,
  });
  const rawFileMapRef = useRef<Map<string, File>>(new Map());
  const attachedFileNamesRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const syncPlugins = () => setEnabledPlugins(loadEnabledPlugins());
    window.addEventListener(TAMI_PLUGINS_CHANGE_EVENT, syncPlugins);
    const unsubGoogle = subscribeGoogleWorkspaceAuth(() => {
      setGoogleAuthState(getGoogleWorkspaceAuthState());
    });
    void fetchGithubAuthStatus().then((status) => {
      if (isMountedRef.current) setGithubAuthState(status);
    });
    return () => {
      window.removeEventListener(TAMI_PLUGINS_CHANGE_EVENT, syncPlugins);
      unsubGoogle();
    };
  }, []);
  const [codeChatMode, setCodeChatMode] = useState(false);
  const [projectCreateSignal, setProjectCreateSignal] = useState(0);
  const [artifactFilterSignal, setArtifactFilterSignal] = useState<{
    category: ArtifactCategoryFilter;
    seq: number;
  } | null>(null);
  const [activeProjectContext, setActiveProjectContext] = useState<TamiAiProject | null>(null);
  const [liveOpen, setLiveOpen] = useState(false);
  const [tasks, setTasks] = useState<HeliumServerTask[]>([]);
  const [taskSubmitting, setTaskSubmitting] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [historyInnerTab, setHistoryInnerTab] = useState<'conversations' | 'scheduled'>('conversations');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [sidebarCollapsedDesktop, setSidebarCollapsedDesktop] = useState(false);
  const [modeDropdownOpen, setModeDropdownOpen] = useState(false);
  const [reasoningSubmenuOpen, setReasoningSubmenuOpen] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [lockedPromptMode, setLockedPromptMode] = useState<TamiAiModeId | null>(null);
  const [inlineQrCodeInput, setInlineQrCodeInput] = useState('');
  const [inlineQrBusy, setInlineQrBusy] = useState(false);
  const [toolSheetOpen, setToolSheetOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);

  // Conversations & dialogs
  const [conversations, setConversations] = useState<TamiAiConversation[]>([]);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TamiAiConversation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TamiAiConversationMessage[]>([]);
  const isMountedRef = useRef(true);
  const activeConvIdRef = useRef<string | null>(activeConvId);
  activeConvIdRef.current = activeConvId;
  const [schedules, setSchedules] = useState<AiScheduleItem[]>([]);

  // Composer state
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<AiAttachmentItem[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatusLabel, setStreamingStatusLabel] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const copyFlashTimerRef = useRef<number | null>(null);
  const [openMoreMsgId, setOpenMoreMsgId] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);

  // Voice dictation, TTS reader & camera
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const [ttsVoice, setTtsVoice] = useState<TamiTtsVoiceId>(() => {
    try {
      const saved = window.localStorage.getItem(TAMI_TTS_VOICE_STORAGE_KEY);
      if (saved === 'zephyr' || saved === 'kore' || saved === 'puck') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'zephyr';
  });
  const [ttsActiveId, setTtsActiveId] = useState<string | null>(null);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  // Refs
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const modeDropdownRef = useRef<HTMLDivElement | null>(null);

  const currentModeDef = getModeDisplayMeta(activeMode);

  const firstName = useMemo(() => {
    const full = (currentUser?.displayName || currentUser?.name || '').trim();
    if (!full) return 'bạn';
    const parts = full.split(/\s+/);
    return parts[parts.length - 1] || full;
  }, [currentUser?.displayName, currentUser?.name]);

  const effectiveRemainingLockMs = useMemo(() => {
    if (entitlements.unlimited || !quota?.locked || !quota.unlockAtMs) return 0;
    return Math.max(0, quota.unlockAtMs - (nowTickMs + serverClockOffsetMs));
  }, [entitlements.unlimited, quota, nowTickMs, serverClockOffsetMs]);

  const isGloballyLocked = Boolean(
    !entitlements.unlimited && quota?.locked && effectiveRemainingLockMs > 0
  );

  const isModeUnlocked = useCallback(
    (modeId: TamiAiModeId, ent: TamiAiEntitlements = entitlements): boolean => {
      if (ent.isAdmin) return true;
      return ent.unlockedModes.includes(modeId);
    },
    [entitlements]
  );

  const getLockReasonForModel = useCallback((modeId: TamiAiModeId): string => {
    switch (modeId) {
      case 'hydrogen':
      case 'helium':
        return 'Mở khóa từ gói Tami AI Plus (33.000 đ/tháng)';
      case 'neon':
        return 'Mở khóa từ gói Tami AI Pro (244.500 đ/tháng)';
      case 'carbon':
      case 'titanium':
        return 'Mở khóa từ gói Tami AI Ultra (2.250.000 đ/tháng)';
    }
  }, []);

  const isModeExhausted = useCallback(
    (modeId: TamiAiModeId, snap: TamiAiQuotaSnapshot | null = quota): boolean => {
      if (entitlements.unlimited || snap?.unlimited) return false;
      if (!snap) return false;
      return (snap.remaining[modeId] ?? 0) <= 0;
    },
    [quota, entitlements.unlimited]
  );

  const nonHydrogenAvailableCount = useMemo(() => {
    if (entitlements.unlimited) return TAMI_AI_MODES.length;
    if (!quota || isGloballyLocked) return 0;
    return TAMI_AI_MODES.filter((m) => {
      if (m.id === 'hydrogen') return false;
      if (!isModeUnlocked(m.id)) return false;
      return (quota.remaining[m.id] ?? m.quotaLimit) > 0;
    }).length;
  }, [entitlements.unlimited, quota, isGloballyLocked, isModeUnlocked]);

  const applyQuotaSnapshot = useCallback(
    (nextQuota: TamiAiQuotaSnapshot, nextEntitlements?: TamiAiEntitlements, adminFlag?: boolean) => {
      const resolvedAdmin =
        typeof adminFlag === 'boolean'
          ? adminFlag
          : typeof nextEntitlements?.isAdmin === 'boolean'
            ? nextEntitlements.isAdmin
            : typeof nextQuota.isAdmin === 'boolean'
              ? nextQuota.isAdmin
              : isAdmin;

      const resolvedEnt =
        nextEntitlements ||
        resolvePlanEntitlements(nextQuota.planId || entitlements.planId, resolvedAdmin);

      setEntitlements(resolvedEnt);
      setReasoningLevel((prev) => clampReasoningLevel(prev, resolvedAdmin));
      setQuota(nextQuota);
      setServerClockOffsetMs(nextQuota.serverTimeMs - Date.now());

      const nowLocked = Boolean(
        !resolvedEnt.unlimited &&
          nextQuota.locked &&
          nextQuota.unlockAtMs &&
          nextQuota.unlockAtMs > nextQuota.serverTimeMs
      );

      setActiveMode((prev) => {
        if (prev === 'auto') return 'auto';
        if (!resolvedEnt.isAdmin && !resolvedEnt.unlockedModes.includes(prev)) {
          return 'auto';
        }
        if (!resolvedEnt.unlimited && nowLocked) {
          setModeDropdownOpen(false);
          return 'auto';
        }
        if (!resolvedEnt.unlimited && (nextQuota.remaining[prev] ?? 0) <= 0) {
          setModeDropdownOpen(false);
          pushToast(
            `Đã dùng hết 100% hạn mức ${TAMI_AI_MODE_MAP[prev].shortName}. Hệ thống đã chuyển về Tự động.`,
            'info'
          );
          return 'auto';
        }
        return prev;
      });
    },
    [isAdmin, entitlements.planId, pushToast]
  );

  const selectModeSafe = useCallback(
    (modeId: TamiAiSelectableModeId): boolean => {
      if (modeId === 'auto') {
        setActiveMode('auto');
        return true;
      }
      if (!isModeUnlocked(modeId)) {
        setModeDropdownOpen(false);
        setSidebarOpenMobile(false);
        setLockedPromptMode(modeId);
        return false;
      }
      if (!entitlements.unlimited && isGloballyLocked) {
        pushToast(
          `Các mô hình riêng đang tạm khóa. Mở lại sau ${formatCountdownHhMmSs(effectiveRemainingLockMs)}.`,
          'info'
        );
        setActiveMode('auto');
        setModeDropdownOpen(false);
        return false;
      }
      if (!entitlements.unlimited && isModeExhausted(modeId)) {
        pushToast(
          `${TAMI_AI_MODE_MAP[modeId].shortName} đã dùng hết 100% hạn mức. Đang chuyển về Tự động.`,
          'info'
        );
        setActiveMode('auto');
        setModeDropdownOpen(false);
        return false;
      }
      setActiveMode(modeId);
      return true;
    },
    [
      isModeUnlocked,
      getLockReasonForModel,
      entitlements.unlimited,
      isGloballyLocked,
      effectiveRemainingLockMs,
      isModeExhausted,
      pushToast,
    ]
  );

  const refreshStatus = useCallback(async () => {
    const res = await fetchTamiAiStatus();
    if (res.ok) {
      const nextAdmin = Boolean(res.data.isAdmin);
      setIsAdmin(nextAdmin);
      applyQuotaSnapshot(res.data.quota, res.data.entitlements, nextAdmin);
    }
  }, [applyQuotaSnapshot]);

  const handleInlineQrRedeem = useCallback(async () => {
    const raw = inlineQrCodeInput.trim();
    if (!raw || inlineQrBusy) return;
    setInlineQrBusy(true);
    const parsed = extractAiPlanPayloadFromText(raw);
    const res = await redeemAiPlanQr(parsed);
    setInlineQrBusy(false);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    setInlineQrCodeInput('');
    setPlanModalOpen(false);
    setIsAdmin(res.entitlements.isAdmin);
    applyQuotaSnapshot(res.quota, res.entitlements, res.entitlements.isAdmin);
    pushToast(res.message, 'success');
  }, [inlineQrCodeInput, inlineQrBusy, applyQuotaSnapshot, pushToast]);

  const refreshConversations = useCallback(async () => {
    const list = await fetchAiConversations();
    setConversations(list);
  }, []);

  const refreshSchedules = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      const q = query(
        collection(db, 'users', currentUser.id, 'ai_schedules'),
        orderBy('createdAtMs', 'desc'),
        limit(25)
      );
      const snap = await getDocs(q);
      setSchedules(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, any>;
          return {
            id: d.id,
            title: String(data.title || 'Nhắc nhở'),
            dueAtIso: typeof data.dueAtIso === 'string' ? data.dueAtIso : undefined,
            notes: typeof data.notes === 'string' ? data.notes : undefined,
            status: data.status === 'completed' ? 'completed' : 'pending',
            createdAtMs: Number(data.createdAtMs) || Date.now(),
          };
        })
      );
    } catch {
      setSchedules([]);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    void refreshStatus();
    void refreshConversations();
    void refreshSchedules();
  }, [refreshStatus, refreshConversations, refreshSchedules]);

  // Keep global presence synced so completion notifications know if user is looking at this chat
  useEffect(() => {
    setAiViewPresence(true, activeConvId);
  }, [activeConvId]);

  // Restore conversation requested by clicking a "Tami AI đã trả lời xong" notification
  useEffect(() => {
    const openById = (convId: string) => {
      if (!convId) return;
      const bgTask = getBgAiTask(convId);
      if (bgTask) {
        abortRef.current = bgTask.controller;
        setActiveConvId(convId);
        activeConvIdRef.current = convId;
        setActiveMode(bgTask.mode);
        setMessages(bgTask.messages);
        setIsStreaming(bgTask.status === 'streaming');
        setStreamingStatusLabel(bgTask.streamingStatusLabel);
        setActiveView('chat');
        setActiveTab('chat');
        setAiSection('chat');
        setSidebarOpenMobile(false);
        return;
      }
      const existing = conversations.find((c) => c.id === convId);
      if (existing) {
        setActiveConvId(existing.id);
        activeConvIdRef.current = existing.id;
        setMessages((existing.messages || []).map((m) => ({ ...m, status: 'done' })));
        setIsStreaming(false);
        setStreamingStatusLabel(null);
        setActiveView('chat');
        setActiveTab('chat');
        setAiSection('chat');
        setSidebarOpenMobile(false);
      } else {
        void fetchAiConversations().then((list) => {
          if (!isMountedRef.current) return;
          setConversations(list);
          const found = list.find((c) => c.id === convId);
          if (found) {
            setActiveConvId(found.id);
            activeConvIdRef.current = found.id;
            setMessages((found.messages || []).map((m) => ({ ...m, status: 'done' })));
            setIsStreaming(false);
            setStreamingStatusLabel(null);
            setActiveView('chat');
            setActiveTab('chat');
            setAiSection('chat');
            setSidebarOpenMobile(false);
          }
        });
      }
    };

    const pending = consumePendingOpenAiConversation();
    if (pending) {
      openById(pending);
    }

    const onOpenEvent = (ev: Event) => {
      const convId = (ev as CustomEvent<{ convId?: string }>).detail?.convId;
      if (convId) {
        consumePendingOpenAiConversation();
        openById(convId);
      }
    };
    window.addEventListener(TAMI_AI_OPEN_CONV_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener(TAMI_AI_OPEN_CONV_EVENT, onOpenEvent);
    };
  }, [conversations]);

  // Sync live updates from any background stream matching activeConvId
  useEffect(() => {
    const unsub = subscribeBgAiTask((convId, task) => {
      if (!isMountedRef.current || activeConvIdRef.current !== convId) return;
      setMessages(task.messages);
      setIsStreaming(task.status === 'streaming');
      setStreamingStatusLabel(task.streamingStatusLabel);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!quota?.locked || !quota.unlockAtMs) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTickMs(now);
      if (quota.unlockAtMs && now + serverClockOffsetMs >= quota.unlockAtMs) {
        window.clearInterval(timer);
        void refreshStatus();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [quota?.locked, quota?.unlockAtMs, serverClockOffsetMs, refreshStatus]);

  useEffect(() => {
    if (!modeDropdownOpen) {
      setReasoningSubmenuOpen(false);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (modeDropdownRef.current && !modeDropdownRef.current.contains(e.target as Node)) {
        setModeDropdownOpen(false);
        setReasoningSubmenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reasoningSubmenuOpen) {
          setReasoningSubmenuOpen(false);
        } else {
          setModeDropdownOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [modeDropdownOpen, reasoningSubmenuOpen]);

  useEffect(() => {
    if (
      activeView === 'chat' &&
      ((activeTab === 'chat' && messages.length > 0) ||
        (activeTab === 'code' && codeChatMode && tasks.length > 0))
    ) {
      scrollEndRef.current?.scrollIntoView({
        behavior: isStreaming ? 'auto' : 'smooth',
        block: 'end',
      });
    }
  }, [messages, isStreaming, activeView, activeTab, codeChatMode, tasks.length]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [inputText]);

  const imageProgressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      setAiViewPresence(false, null);
      // Do NOT abort abortRef here so Tami AI finishes responding in the background across tabs!
      recognitionRef.current?.stop?.();
      if (imageProgressTimerRef.current) {
        window.clearInterval(imageProgressTimerRef.current);
      }
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const q = historySearchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      if ((conv.title || '').toLowerCase().includes(q)) return true;
      if ((conv.previewText || '').toLowerCase().includes(q)) return true;
      return (conv.messages || []).some((m) => (m.text || '').toLowerCase().includes(q));
    });
  }, [conversations, historySearchQuery]);

  const groupedConversations = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations]
  );

  const persistConversation = useCallback(
    async (
      convId: string,
      nextMessages: TamiAiConversationMessage[],
      mode: TamiAiSelectableModeId
    ) => {
      if (nextMessages.length === 0) return null;
      const firstUser = nextMessages.find((m) => m.role === 'user');
      const existing = conversations.find((c) => c.id === convId);
      const title =
        existing?.title?.trim() ||
        (firstUser?.text || 'Cuộc trò chuyện Tami AI').trim().slice(0, 72);

      const saved = await saveAiConversation({
        id: convId,
        title,
        mode,
        status: nextMessages.some((m) => m.role === 'assistant' && m.status !== 'error')
          ? 'completed'
          : 'active',
        createdAtMs: existing?.createdAtMs,
        messages: nextMessages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          mode: m.mode,
          createdAtMs: m.createdAtMs,
          ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
          ...(m.attachmentsSummary && m.attachmentsSummary.length > 0
            ? {
                attachmentsSummary: m.attachmentsSummary.map((att) => ({
                  ...(att.id ? { id: att.id } : {}),
                  name: att.name,
                  ...(att.formatLabel ? { formatLabel: att.formatLabel } : {}),
                  ...(typeof att.size === 'number' ? { size: att.size } : {}),
                  kind: att.kind,
                  ...(att.url ? { url: att.url } : {}),
                  ...(att.storagePath ? { storagePath: att.storagePath } : {}),
                  ...(att.extractStatus ? { extractStatus: att.extractStatus } : {}),
                })),
              }
            : {}),
          ...(m.attachmentReport && m.attachmentReport.length > 0
            ? { attachmentReport: m.attachmentReport }
            : {}),
        })),
      });

      if (saved) {
        setConversations((prev) => {
          const rest = prev.filter((c) => c.id !== saved.id);
          return [saved, ...rest].slice(0, 60);
        });
      }
      return saved;
    },
    [conversations]
  );

  const stopTts = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = '';
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setTtsActiveId(null);
    setTtsStatus('idle');
  }, []);

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    stopTts();
    setIsStreaming(false);
    setStreamingStatusLabel(null);
    setActiveConvId(null);
    setMessages([]);
    setAttachments([]);
    setImageGenMode(false);
    setActiveProjectContext(null);
    setActiveView('chat');
    setActiveTab('chat');
    setAiSection('chat');
    setSidebarOpenMobile(false);
  }, [stopTts]);

  const handleOpenConversation = useCallback(
    (conv: TamiAiConversation) => {
      abortRef.current?.abort();
      stopTts();
      setIsStreaming(false);
      setStreamingStatusLabel(null);
      setActiveConvId(conv.id);
      const nextMode: TamiAiSelectableModeId =
        conv.mode && conv.mode !== 'auto' && isModeUnlocked(conv.mode) ? conv.mode : 'auto';
      setActiveMode(nextMode);
      setMessages((conv.messages || []).map((m) => ({ ...m, status: 'done' })));
      setActiveView('chat');
      setActiveTab('chat');
      setAiSection('chat');
      setSidebarOpenMobile(false);
    },
    [isModeUnlocked, stopTts]
  );

  const handleSelectBottomTab = useCallback((tab: TamiAiTabId) => {
    setActiveView('chat');
    setActiveTab(tab);
    setAiSection(tab === 'code' ? 'tasks' : 'chat');
  }, []);

  const handleTabMenuAction = useCallback(
    (tab: TamiAiTabId, actionText: string) => {
      if (tab === 'chat') {
        if (actionText === 'Chat mới') {
          handleNewChat();
        } else {
          setActiveView('history');
          setHistoryInnerTab('conversations');
          void refreshConversations();
        }
        return;
      }
      if (tab === 'projects') {
        setActiveView('chat');
        setActiveTab('projects');
        setAiSection('chat');
        setProjectCreateSignal((n) => n + 1);
        return;
      }
      if (tab === 'code') {
        setActiveView('chat');
        setActiveTab('code');
        setAiSection('tasks');
        setSelectedTaskId(null);
        setCodeChatMode(true);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
        return;
      }
      if (tab === 'artifacts') {
        setActiveView('chat');
        setActiveTab('artifacts');
        setAiSection('chat');
        const category: ArtifactCategoryFilter =
          actionText === 'Logo'
            ? 'logo'
            : actionText === 'Trang giới thiệu'
              ? 'landing'
              : 'home';
        setArtifactFilterSignal((prev) => ({
          category,
          seq: (prev?.seq || 0) + 1,
        }));
      }
    },
    [handleNewChat, refreshConversations]
  );

  const handleStartProjectChat = useCallback(
    (project: TamiAiProject) => {
      handleNewChat();
      setActiveProjectContext(project);
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [handleNewChat]
  );

  const handleCreateArtifactPrompt = useCallback(
    (kind: 'home' | 'logo' | 'landing') => {
      if (kind === 'logo') {
        setActiveView('chat');
        setActiveTab('chat');
        setAiSection('chat');
        setImageGenMode(true);
        setInputText('Thiết kế logo tối giản, hiện đại và sắc nét cho thương hiệu ');
        window.requestAnimationFrame(() => textareaRef.current?.focus());
        return;
      }
      setActiveView('chat');
      setActiveTab('code');
      setAiSection('tasks');
      setSelectedTaskId(null);
      setCodeChatMode(true);
      setInputText(
        kind === 'home'
          ? 'Hãy tạo mã HTML/CSS hoàn chỉnh cho một màn hình chính (Dashboard/Home UI) hiện đại, bố cục rõ ràng và responsive.'
          : 'Hãy tạo mã HTML/CSS hoàn chỉnh cho một trang giới thiệu sản phẩm (Landing Page) ấn tượng, chuyên nghiệp.'
      );
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    },
    []
  );

  const openRenameDialog = useCallback((conv: TamiAiConversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenameTarget({ id: conv.id, title: conv.title });
    setRenameInput(conv.title);
  }, []);

  const handleConfirmRename = useCallback(async () => {
    if (!renameTarget) return;
    const trimmed = renameInput.trim();
    if (!trimmed) {
      pushToast('Tên cuộc trò chuyện không được để trống.', 'error');
      return;
    }
    setRenameSaving(true);
    const updated = await renameAiConversation(renameTarget.id, trimmed);
    setRenameSaving(false);
    if (updated) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === updated.id ? { ...c, title: updated.title, updatedAtMs: updated.updatedAtMs } : c
        )
      );
      setRenameTarget(null);
      pushToast('Đã đổi tên cuộc trò chuyện.', 'success');
    } else {
      pushToast('Không thể đổi tên cuộc trò chuyện lúc này.', 'error');
    }
  }, [renameTarget, renameInput, pushToast]);

  const requestDeleteConversation = useCallback((conv: TamiAiConversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteTarget(conv);
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    const ok = await deleteAiConversation(deleteTarget.id);
    setDeleteBusy(false);
    if (ok) {
      setConversations((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      if (activeConvId === deleteTarget.id) {
        setActiveConvId(null);
        setMessages([]);
      }
      setDeleteTarget(null);
      pushToast('Đã xóa cuộc trò chuyện.', 'success');
    } else {
      pushToast('Không thể xóa cuộc trò chuyện lúc này.', 'error');
    }
  }, [deleteTarget, activeConvId, pushToast]);

  const handleTogglePlugin = useCallback(
    (id: TamiPluginId, enabled: boolean) => {
      const next = setPluginEnabled(id, enabled);
      setEnabledPlugins(next);
      pushToast(
        enabled ? `Đã bật plugin ${id.toUpperCase()}` : `Đã tắt plugin ${id.toUpperCase()}`,
        'info'
      );
    },
    [pushToast]
  );

  const handleConnectGoogle = useCallback(async (): Promise<boolean> => {
    const res = await connectGoogleWorkspace();
    setGoogleAuthState(getGoogleWorkspaceAuthState());
    if (!res.ok) {
      pushToast(res.error, 'error');
      return false;
    }
    pushToast(
      `Đã kết nối Google Workspace${res.email ? ` (${res.email})` : ''}.`,
      'success'
    );
    return true;
  }, [pushToast]);

  const handleDisconnectGoogle = useCallback(async () => {
    await disconnectGoogleWorkspace();
    setGoogleAuthState(getGoogleWorkspaceAuthState());
    pushToast('Đã ngắt kết nối Google Drive & Calendar.', 'info');
  }, [pushToast]);

  const handleConnectGithub = useCallback(async (): Promise<boolean> => {
    const res = await connectGithubWithPopup();
    if (!res.ok) {
      pushToast(res.error, 'error');
      return false;
    }
    setGithubAuthState(res.status);
    pushToast(
      `Đã kết nối GitHub (@${res.status.user?.login || 'user'}).`,
      'success'
    );
    return true;
  }, [pushToast]);

  const handleDisconnectGithub = useCallback(async () => {
    await disconnectGithub();
    const fresh = await fetchGithubAuthStatus();
    setGithubAuthState(fresh);
    pushToast('Đã ngắt kết nối GitHub.', 'info');
  }, [pushToast]);

  const updatePendingActionState = useCallback(
    (
      msgId: string,
      actionId: string,
      updater: (action: PendingPluginAction) => PendingPluginAction
    ) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId || !m.pendingActions) return m;
          return {
            ...m,
            pendingActions: m.pendingActions.map((a) => (a.id === actionId ? updater(a) : a)),
          };
        })
      );
    },
    []
  );

  const handleCancelPendingAction = useCallback(
    (msgId: string, actionId: string) => {
      updatePendingActionState(msgId, actionId, (act) => ({
        ...act,
        status: 'cancelled',
      }));
      pushToast('Đã hủy thao tác.', 'info');
    },
    [updatePendingActionState, pushToast]
  );

  const handleConfirmPendingAction = useCallback(
    async (msgId: string, actionId: string, overrideFile?: File | null) => {
      const targetMsg = messages.find((m) => m.id === msgId);
      const action = targetMsg?.pendingActions?.find((a) => a.id === actionId);
      if (!action || action.status === 'executing' || action.status === 'confirmed') return;

      updatePendingActionState(msgId, actionId, (act) => ({
        ...act,
        status: 'executing',
        errorMessage: undefined,
      }));

      try {
        if (action.toolName === 'drive_upload_file') {
          const p = action.params as DriveUploadActionParams;
          const attachedFile =
            overrideFile ||
            (p.useAttachedFileId ? rawFileMapRef.current.get(p.useAttachedFileId) : undefined);
          const result = await uploadFileToDrive({
            file: attachedFile || null,
            fileName: attachedFile?.name || p.fileName,
            mimeType: attachedFile?.type || p.mimeType,
            content: p.content,
            description: p.description,
          });
          setGoogleAuthState(getGoogleWorkspaceAuthState());
          if (!result.ok) {
            updatePendingActionState(msgId, actionId, (act) => ({
              ...act,
              status: 'error',
              errorMessage: result.error,
            }));
            pushToast(result.error, 'error');
            return;
          }
          updatePendingActionState(msgId, actionId, (act) => ({
            ...act,
            status: 'confirmed',
            resultMessage: `Đã tải "${result.file.name}" lên Google Drive.`,
            resultUrl: result.file.webViewLink,
          }));
          pushToast(`Đã tải "${result.file.name}" lên Google Drive.`, 'success');
          return;
        }

        if (action.toolName === 'calendar_create_event') {
          const p = action.params as CalendarCreateEventParams;
          const result = await createCalendarEvent(p);
          setGoogleAuthState(getGoogleWorkspaceAuthState());
          if (!result.ok) {
            updatePendingActionState(msgId, actionId, (act) => ({
              ...act,
              status: 'error',
              errorMessage: result.error,
            }));
            pushToast(result.error, 'error');
            return;
          }
          updatePendingActionState(msgId, actionId, (act) => ({
            ...act,
            status: 'confirmed',
            resultMessage: `Đã thêm sự kiện "${result.event.summary}" vào Google Calendar.`,
            resultUrl: result.event.htmlLink,
          }));
          pushToast('Đã thêm sự kiện vào Google Calendar.', 'success');
          return;
        }

        if (action.toolName === 'calendar_update_event') {
          const p = action.params as CalendarUpdateEventParams;
          const result = await updateCalendarEvent(p);
          setGoogleAuthState(getGoogleWorkspaceAuthState());
          if (!result.ok) {
            updatePendingActionState(msgId, actionId, (act) => ({
              ...act,
              status: 'error',
              errorMessage: result.error,
            }));
            pushToast(result.error, 'error');
            return;
          }
          updatePendingActionState(msgId, actionId, (act) => ({
            ...act,
            status: 'confirmed',
            resultMessage: `Đã cập nhật sự kiện "${result.event.summary}" trên Google Calendar.`,
            resultUrl: result.event.htmlLink,
          }));
          pushToast('Đã cập nhật sự kiện Google Calendar.', 'success');
          return;
        }

        if (action.toolName === 'github_upsert_file') {
          const p = action.params as GithubUpsertFileParams;
          const result = await commitGithubFile(p);
          if (!result.ok) {
            updatePendingActionState(msgId, actionId, (act) => ({
              ...act,
              status: 'error',
              errorMessage: result.error,
            }));
            pushToast(result.error, 'error');
            return;
          }
          const verb = result.action === 'updated' ? 'cập nhật' : 'tạo mới';
          updatePendingActionState(msgId, actionId, (act) => ({
            ...act,
            status: 'confirmed',
            resultMessage: `Đã ${verb} tệp "${result.path}" trên GitHub.`,
            resultUrl: result.htmlUrl,
          }));
          pushToast(`Đã ${verb} tệp trên GitHub.`, 'success');
        }
      } catch {
        const msg = 'Không thể hoàn tất thao tác lúc này. Vui lòng thử lại.';
        updatePendingActionState(msgId, actionId, (act) => ({
          ...act,
          status: 'error',
          errorMessage: msg,
        }));
        pushToast(msg, 'error');
      }
    },
    [messages, pushToast, updatePendingActionState]
  );

  const handleAddFiles = useCallback(
    async (files: FileList | null, fromCamera = false) => {
      if (!files || files.length === 0) return;
      const rawFilesArr = Array.from(files);
      const { items, errors } = await prepareAiAttachmentsFromFiles(files, {
        existingCount: attachments.length,
        fromCamera,
        unlimitedImages: entitlements.unlimitedImageUploads,
      });
      if (errors.length > 0) {
        pushToast(errors[0], 'error');
      }
      if (items.length === 0) return;

      for (const item of items) {
        const matchedFile =
          rawFilesArr.find((f) => f.name === item.name && f.size === item.size) ||
          rawFilesArr.find((f) => f.name === item.name);
        if (matchedFile) {
          rawFileMapRef.current.set(item.id, matchedFile);
          attachedFileNamesRef.current.set(item.id, matchedFile.name);
        }
      }

      setAttachments((prev) => [...prev, ...items]);

      if (currentUser?.id) {
        const targetConvId =
          activeConvId || `tami_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        if (!activeConvId) setActiveConvId(targetConvId);

        setUploadingCount((c) => c + items.length);
        for (const item of items) {
          void (async () => {
            setAttachments((prev) =>
              prev.map((a) =>
                a.id === item.id ? { ...a, status: 'processing', uploadProgress: 5 } : a
              )
            );
            const uploaded = await uploadAiAttachmentToStorage(
              item,
              currentUser.id,
              targetConvId,
              (pct) => {
                setAttachments((prev) =>
                  prev.map((a) => (a.id === item.id ? { ...a, uploadProgress: pct } : a))
                );
              }
            );
            setAttachments((prev) =>
              prev.map((a) =>
                a.id === item.id
                  ? uploaded
                    ? {
                        ...a,
                        storageUrl: uploaded.url,
                        storagePath: uploaded.storagePath,
                        uploadProgress: 100,
                        status: 'done',
                      }
                    : { ...a, uploadProgress: 0, status: 'ready' }
                  : a
              )
            );
            setUploadingCount((c) => Math.max(0, c - 1));
          })();
        }
      }
    },
    [attachments.length, activeConvId, currentUser?.id, entitlements.unlimitedImageUploads, pushToast]
  );

  const startCamera = useCallback(async () => {
    setToolSheetOpen(false);
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      cameraStreamRef.current = stream;
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Không thể truy cập camera. Vui lòng cấp quyền máy ảnh.');
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  }, []);

  const captureCameraPhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
        void handleAddFiles([file] as unknown as FileList, true);
        stopCamera();
      },
      'image/jpeg',
      0.9
    );
  }, [handleAddFiles, stopCamera]);

  const toggleVoiceInput = useCallback(() => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast('Trình duyệt hiện tại chưa hỗ trợ nhập liệu giọng nói.', 'info');
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop?.();
      setIsListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.continuous = false;
      const baseText = inputText.trim();
      rec.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript || '';
        }
        setInputText([baseText, transcript.trim()].filter(Boolean).join(' '));
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      pushToast('Không thể khởi động microphone.', 'error');
    }
  }, [inputText, isListening, pushToast]);

  const stopImageProgressTimer = useCallback(() => {
    if (imageProgressTimerRef.current) {
      window.clearInterval(imageProgressTimerRef.current);
      imageProgressTimerRef.current = null;
    }
  }, []);

  const handleStopStream = useCallback(() => {
    abortRef.current?.abort();
    stopImageProgressTimer();
    setIsStreaming(false);
    setStreamingStatusLabel(null);
    setMessages((prev) =>
      prev.map((m) =>
        m.status === 'streaming' ? { ...m, status: 'done', isGeneratingImage: false } : m
      )
    );
  }, [stopImageProgressTimer]);

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      const rawPrompt = (overridePrompt ?? inputText).trim();
      if ((!rawPrompt && attachments.length === 0) || isStreaming) return;

      if (uploadingCount > 0) {
        pushToast('Đang tải tệp đính kèm, vui lòng chờ giây lát...', 'info');
        return;
      }

      if (activeMode !== 'auto' && !isModeUnlocked(activeMode)) {
        pushToast(
          `${currentModeDef.displayName} đang bị khóa. Đã chuyển về chế độ Tự động.`,
          'info'
        );
        setActiveMode('auto');
        return;
      }

      if (!entitlements.unlimited && isGloballyLocked) {
        pushToast(
          `Tami AI đã đạt giới hạn sử dụng. Hệ thống sẽ mở khóa sau ${formatCountdownHhMmSs(effectiveRemainingLockMs)}.`,
          'error'
        );
        return;
      }

      const quotaBucket: TamiAiModeId = activeMode === 'auto' ? 'hydrogen' : activeMode;
      if (!entitlements.unlimited && quota && quota.remaining[quotaBucket] <= 0) {
        if (activeMode !== 'auto') {
          setActiveMode('auto');
          setModeDropdownOpen(false);
          pushToast(
            `Đã dùng hết 100% hạn mức ${currentModeDef.shortName}. Hệ thống đã tự chuyển về Tự động.`,
            'info'
          );
        } else {
          pushToast('Bạn đã dùng hết hạn mức lượt hỏi của gói hiện tại.', 'error');
        }
        return;
      }

      if (isListening) {
        recognitionRef.current?.stop?.();
        setIsListening(false);
      }

      const modeToSend: TamiAiSelectableModeId = activeMode;
      const effectiveReasoning = clampReasoningLevel(reasoningLevel, isAdmin);
      const currentAttachments = attachments;
      const shouldGenerateImage = imageGenMode || isImagePromptText(rawPrompt);
      const isHeavyTask =
        !shouldGenerateImage &&
        detectHeavyTask(modeToSend, rawPrompt, currentAttachments.length, effectiveReasoning);
      const thinkingSteps = isHeavyTask
        ? buildThinkingSteps(modeToSend, rawPrompt, currentAttachments)
        : [];
      const historyForApi = messages
        .filter((m) => m.status !== 'error' && m.text.trim())
        .slice(-14)
        .map((m) => ({ role: m.role, text: m.text }));

      const convIdForTurn =
        activeConvId || `tami_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (!activeConvId) setActiveConvId(convIdForTurn);

      const now = Date.now();
      const userMsgId = `u_${now}`;
      const assistantMsgId = `a_${now + 1}`;
      const effectivePrompt = rawPrompt || 'Hãy phân tích nội dung đính kèm.';

      // Save memorable facts (name, hobbies, age, location, job) into AI Memory box
      if (aiPrefs.memoryEnabled && rawPrompt) {
        const savedMems = extractAndSaveMemoriesFromPrompt(rawPrompt);
        if (savedMems.length > 0) {
          const preview = savedMems.map((m) => m.text).slice(0, 2).join(' · ');
          pushToast(`Đã ghi nhớ vào Ký ức AI: ${preview}`, 'info');
        }
      }

      // Route prompt according to unified Tami LLM model + reasoning level + memory context
      const tierSpec = resolveEffectiveModelTier(
        aiPrefs.selectedTier,
        effectivePrompt,
        currentAttachments.length
      );
      const apiModeToSend: TamiAiSelectableModeId =
        aiPrefs.selectedTier === 'auto'
          ? modeToSend
          : tierSpec.backendMode === 'auto' || isModeUnlocked(tierSpec.backendMode)
            ? tierSpec.backendMode
            : 'auto';
      const apiReasoningToSend: TamiAiReasoningLevel = effectiveReasoning;
      const projectPrefix = activeProjectContext
        ? `[Bối cảnh Dự án: ${activeProjectContext.name}${
            activeProjectContext.description ? ` — ${activeProjectContext.description}` : ''
          }]\n\n`
        : '';
      const promptForApi = buildAiPromptWithContext({
        rawPrompt: `${projectPrefix}${effectivePrompt}`,
        tierSpec,
        fastBeta: aiPrefs.fastBeta,
        memoryEnabled: aiPrefs.memoryEnabled,
        memories: loadAiMemories(),
      });

      const summaryList: TamiAiAttachmentMeta[] = currentAttachments.map((a) => ({
        id: a.id,
        name: a.name,
        formatLabel: a.formatLabel,
        size: a.size,
        kind: a.kind,
        previewUrl: a.kind === 'image' ? a.previewUrl : undefined,
        ...(a.storageUrl ? { url: a.storageUrl } : {}),
        ...(a.storagePath ? { storagePath: a.storagePath } : {}),
      }));

      const userMsg: TamiAiConversationMessage = {
        id: userMsgId,
        role: 'user',
        text: rawPrompt || 'Phân tích tệp đính kèm',
        mode: modeToSend,
        createdAtMs: now,
        status: 'done',
        attachmentsSummary: summaryList,
      };

      const placeholderAssistant: TamiAiConversationMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        mode: modeToSend,
        createdAtMs: now + 1,
        status: 'streaming',
        isHeavyTask,
        isGeneratingImage: shouldGenerateImage,
        imageProgress: shouldGenerateImage ? 8 : undefined,
        thinkingSteps,
      };

      const baseMessages = [...messages, userMsg];
      setMessages([...baseMessages, placeholderAssistant]);
      setActiveView('chat');
      setInputText('');
      setAttachments([]);
      setImageGenMode(false);
      setIsStreaming(true);
      setStreamingStatusLabel(null);

      // Drive smooth realistic percentage progression while image generates
      stopImageProgressTimer();
      let liveImagePct = 8;
      if (shouldGenerateImage) {
        imageProgressTimerRef.current = window.setInterval(() => {
          liveImagePct =
            liveImagePct < 45
              ? liveImagePct + 6
              : liveImagePct < 75
                ? liveImagePct + 3.5
                : liveImagePct < 94
                  ? liveImagePct + 1.4
                  : Math.min(97, liveImagePct + 0.35);
          const rounded = Math.round(liveImagePct);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId && !m.imageUrl ? { ...m, imageProgress: rounded } : m
            )
          );
        }, 320);
      }

      const controller = new AbortController();
      abortRef.current = controller;

      const convTitleSeed =
        conversations.find((c) => c.id === convIdForTurn)?.title?.trim() ||
        (userMsg.text || 'Cuộc trò chuyện Tami AI').trim().slice(0, 72);
      const convCreatedSeed = conversations.find((c) => c.id === convIdForTurn)?.createdAtMs;

      setBgAiTask({
        convId: convIdForTurn,
        mode: modeToSend,
        messages: [...baseMessages, placeholderAssistant],
        status: 'streaming',
        streamingStatusLabel: null,
        updatedAtMs: Date.now(),
        controller,
      });

      let accumulatedText = '';
      let receivedImageUrl: string | undefined;

      const hasAnyPluginEnabled =
        enabledPlugins.drive || enabledPlugins.calendar || enabledPlugins.github;
      const shouldUsePluginChat = hasAnyPluginEnabled && !shouldGenerateImage;

      if (shouldUsePluginChat) {
        updateBgAiTask(convIdForTurn, (prev) => ({
          ...prev,
          streamingStatusLabel: 'Đang kết nối Gemini & Plugin…',
          updatedAtMs: Date.now(),
        }));

        const pluginTurn = await sendPluginChatTurn({
          prompt: promptForApi,
          history: historyForApi,
          enabledPlugins,
          attachments: currentAttachments.map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            textPreview: a.textContent ? a.textContent.slice(0, 800) : undefined,
          })),
          signal: controller.signal,
        });

        if (pluginTurn.ok) {
          const finalText = pluginTurn.text;
          const dynamicSuggestions = buildContextualSuggestions(
            modeToSend,
            effectivePrompt,
            finalText
          );
          const completedAssistant: TamiAiConversationMessage = {
            ...placeholderAssistant,
            text: finalText,
            status: 'done',
            isGeneratingImage: false,
            suggestions: dynamicSuggestions,
            pendingActions: pluginTurn.pendingActions,
          };
          const finalMessages = [...messages, userMsg, completedAssistant];
          updateBgAiTask(convIdForTurn, (prev) => ({
            ...prev,
            messages: finalMessages,
            status: 'done',
            streamingStatusLabel: null,
            updatedAtMs: Date.now(),
          }));
          if (isMountedRef.current) {
            setMessages(finalMessages);
            setIsStreaming(false);
            setStreamingStatusLabel(null);
          }
          void persistConversation(convIdForTurn, finalMessages, modeToSend);
          removeBgAiTask(convIdForTurn);
        } else {
          updateBgAiTask(convIdForTurn, (prev) => ({
            ...prev,
            status: 'error',
            streamingStatusLabel: null,
            messages: prev.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: pluginTurn.error,
                    status: 'error',
                    isGeneratingImage: false,
                  }
                : m
            ),
            updatedAtMs: Date.now(),
          }));
          if (isMountedRef.current) {
            setIsStreaming(false);
            setStreamingStatusLabel(null);
          }
        }
        return;
      }

      await streamTamiAiMessage(
        {
          mode: apiModeToSend,
          reasoningLevel: apiReasoningToSend,
          prompt: promptForApi,
          history: historyForApi,
          attachments: currentAttachments,
          generateImage: shouldGenerateImage,
        },
        {
          onStatus: (label) => {
            const cleaned = label && label.trim() ? label.trim() : null;
            updateBgAiTask(convIdForTurn, (prev) => ({
              ...prev,
              streamingStatusLabel: cleaned,
              updatedAtMs: Date.now(),
            }));
          },
          onDelta: (chunk) => {
            accumulatedText += chunk;
            updateBgAiTask(convIdForTurn, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === assistantMsgId ? { ...m, text: accumulatedText } : m
              ),
              updatedAtMs: Date.now(),
            }));
          },
          onImage: (url) => {
            receivedImageUrl = url;
            stopImageProgressTimer();
            updateBgAiTask(convIdForTurn, (prev) => ({
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, imageUrl: url, imageProgress: 100, isGeneratingImage: false }
                  : m
              ),
              updatedAtMs: Date.now(),
            }));
          },
          onQuota: (nextQuota) => {
            if (isMountedRef.current) applyQuotaSnapshot(nextQuota);
          },
          onDone: (done) => {
            stopImageProgressTimer();
            const finalText = done.text || accumulatedText;
            const finalImage = done.imageUrl || receivedImageUrl;
            const report = done.attachmentReport;
            if (done.quota && isMountedRef.current) {
              applyQuotaSnapshot(done.quota);
            }

            const enrichedUserMsg: TamiAiConversationMessage =
              report && report.length > 0
                ? {
                    ...userMsg,
                    attachmentsSummary: (userMsg.attachmentsSummary || []).map((att) => {
                      const matched = report.find((r) => r.name === att.name);
                      return matched ? { ...att, extractStatus: matched.status } : att;
                    }),
                  }
                : userMsg;

            const dynamicSuggestions = buildContextualSuggestions(
              done.resolvedMode || modeToSend,
              effectivePrompt,
              finalText
            );

            const completedAssistant: TamiAiConversationMessage = {
              ...placeholderAssistant,
              text: finalText,
              imageUrl: finalImage,
              attachmentReport: report,
              status: 'done',
              isGeneratingImage: false,
              imageProgress: finalImage ? 100 : undefined,
              suggestions: dynamicSuggestions,
            };
            const finalMessages = [...messages, enrichedUserMsg, completedAssistant];

            updateBgAiTask(convIdForTurn, (prev) => ({
              ...prev,
              messages: finalMessages,
              status: 'done',
              streamingStatusLabel: null,
              updatedAtMs: Date.now(),
            }));

            // Persist even when unmounted so returning opens the exact saved conversation
            void saveAiConversation({
              id: convIdForTurn,
              title: convTitleSeed,
              mode: modeToSend,
              status: 'completed',
              createdAtMs: convCreatedSeed,
              messages: finalMessages.map((m) => ({
                id: m.id,
                role: m.role,
                text: m.text,
                mode: m.mode,
                createdAtMs: m.createdAtMs,
                ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
                ...(m.attachmentsSummary && m.attachmentsSummary.length > 0
                  ? {
                      attachmentsSummary: m.attachmentsSummary.map((att) => ({
                        ...(att.id ? { id: att.id } : {}),
                        name: att.name,
                        ...(att.formatLabel ? { formatLabel: att.formatLabel } : {}),
                        ...(typeof att.size === 'number' ? { size: att.size } : {}),
                        kind: att.kind,
                        ...(att.url ? { url: att.url } : {}),
                        ...(att.storagePath ? { storagePath: att.storagePath } : {}),
                        ...(att.extractStatus ? { extractStatus: att.extractStatus } : {}),
                      })),
                    }
                  : {}),
                ...(m.attachmentReport && m.attachmentReport.length > 0
                  ? { attachmentReport: m.attachmentReport }
                  : {}),
              })),
            }).then((saved) => {
              if (saved && isMountedRef.current) {
                setConversations((prev) => {
                  const rest = prev.filter((c) => c.id !== saved.id);
                  return [saved, ...rest].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
                });
              }
            });

            if (!isUserViewingAiConversation(convIdForTurn)) {
              notifyTamiAiFinished({
                source: 'chat',
                convId: convIdForTurn,
                onReturn: () => {
                  requestOpenAiConversation(convIdForTurn);
                  navigate('ai');
                },
              });
            } else {
              removeBgAiTask(convIdForTurn);
            }
          },
          onError: (err) => {
            stopImageProgressTimer();
            if (isMountedRef.current) {
              if (err.quota) {
                applyQuotaSnapshot(err.quota);
              }
              if (err.code === 'TITANIUM_ADMIN_ONLY' || err.code === 'MODEL_LOCKED') {
                setActiveMode('auto');
                pushToast(err.message || TITANIUM_ADMIN_ONLY_MESSAGE, 'info');
              }
            }
            updateBgAiTask(convIdForTurn, (prev) => ({
              ...prev,
              status: 'error',
              streamingStatusLabel: null,
              messages: prev.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: err.message,
                      attachmentReport: err.attachmentReport,
                      status: 'error',
                      isGeneratingImage: false,
                    }
                  : m
              ),
              updatedAtMs: Date.now(),
            }));
          },
        },
        controller.signal
      );
    },
    [
      inputText,
      attachments,
      isStreaming,
      uploadingCount,
      isAdmin,
      isModeUnlocked,
      entitlements.unlimited,
      isGloballyLocked,
      effectiveRemainingLockMs,
      quota,
      activeMode,
      reasoningLevel,
      currentModeDef.displayName,
      currentModeDef.shortName,
      isListening,
      imageGenMode,
      messages,
      persistConversation,
      activeConvId,
      pushToast,
      applyQuotaSnapshot,
      stopImageProgressTimer,
      aiPrefs.memoryEnabled,
      aiPrefs.selectedTier,
      aiPrefs.fastBeta,
      activeProjectContext,
      enabledPlugins,
    ]
  );

  const handleCopyMessage = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      if (copyFlashTimerRef.current !== null) {
        window.clearTimeout(copyFlashTimerRef.current);
      }
      copyFlashTimerRef.current = window.setTimeout(() => {
        setCopiedMsgId(null);
        copyFlashTimerRef.current = null;
      }, 600);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (!openMoreMsgId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-ai-more-menu]')) return;
      setOpenMoreMsgId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMoreMsgId(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMoreMsgId]);

  useEffect(() => {
    return () => {
      if (copyFlashTimerRef.current !== null) {
        window.clearTimeout(copyFlashTimerRef.current);
      }
    };
  }, []);

  const handleShareMessage = useCallback(
    async (text: string) => {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Tami AI', text });
          return;
        } catch {
          // Cancelled
        }
      }
      await navigator.clipboard.writeText(text).catch(() => {});
      pushToast('Đã sao chép nội dung để chia sẻ.', 'success');
    },
    [pushToast]
  );

  const handleSaveToMemory = useCallback(
    (text: string) => {
      const clean = text.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const snippet = clean.length > 220 ? `${clean.slice(0, 220).trimEnd()}…` : clean;
      addAiMemory(snippet);
      pushToast('Đã lưu vào bộ nhớ Tami AI.', 'success');
    },
    [pushToast]
  );

  const handleFeedback = useCallback((id: string, value: 'up' | 'down') => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, feedback: m.feedback === value ? null : value } : m))
    );
  }, []);

  const handleSelectTtsVoice = useCallback((voice: TamiTtsVoiceId) => {
    setTtsVoice(voice);
    try {
      window.localStorage.setItem(TAMI_TTS_VOICE_STORAGE_KEY, voice);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleToggleSpeak = useCallback(
    async (targetId: string, text: string, voiceOverride?: TamiTtsVoiceId) => {
      if (!text.trim()) return;
      if (ttsActiveId === targetId && ttsStatus !== 'idle') {
        stopTts();
        return;
      }

      stopTts();
      const chosenVoice = voiceOverride || ttsVoice;
      const cacheKey = `${targetId}:${chosenVoice}`;

      const playAudioUrl = (url: string) => {
        const audio = new Audio(url);
        ttsAudioRef.current = audio;
        setTtsActiveId(targetId);
        setTtsStatus('playing');
        audio.onended = () => {
          setTtsActiveId(null);
          setTtsStatus('idle');
          ttsAudioRef.current = null;
        };
        audio.onerror = () => {
          setTtsActiveId(null);
          setTtsStatus('idle');
          ttsAudioRef.current = null;
          pushToast('Không thể phát âm thanh giọng đọc.', 'error');
        };
        void audio.play().catch(() => {
          setTtsActiveId(null);
          setTtsStatus('idle');
          ttsAudioRef.current = null;
          pushToast('Trình duyệt chặn tự động phát âm thanh.', 'info');
        });
      };

      const cached = ttsCacheRef.current.get(cacheKey);
      if (cached) {
        playAudioUrl(cached);
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setTtsActiveId(targetId);
      setTtsStatus('loading');

      const result = await synthesizeTamiSpeech(text, chosenVoice, controller.signal);
      if (controller.signal.aborted) return;

      if (result.ok) {
        ttsCacheRef.current.set(cacheKey, result.audioUrl);
        playAudioUrl(result.audioUrl);
        return;
      }

      if (result.error === 'ABORTED') return;

      // Transparent fallback to the device's Vietnamese speech synthesis voice
      const started = speakWithBrowserFallback(text, chosenVoice, {
        onEnd: () => {
          setTtsActiveId(null);
          setTtsStatus('idle');
        },
        onError: () => {
          setTtsActiveId(null);
          setTtsStatus('idle');
          pushToast(result.error || 'Không thể phát giọng đọc lúc này.', 'error');
        },
      });
      if (started) {
        setTtsActiveId(targetId);
        setTtsStatus('playing');
        pushToast('Đang dùng giọng đọc dự phòng của thiết bị.', 'info');
      } else {
        setTtsActiveId(null);
        setTtsStatus('idle');
      }
    },
    [ttsActiveId, ttsStatus, ttsVoice, stopTts, pushToast]
  );

  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      stopTts();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [stopTts]);

  const buildTaskHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // fallback to x-user-id
      }
    }
    if (currentUser?.id) {
      headers['x-user-id'] = currentUser.id;
    }
    return headers;
  }, [currentUser?.id]);

  const fetchServerTasks = useCallback(async () => {
    try {
      const headers = await buildTaskHeaders();
      const res = await fetch('/api/ai/tasks', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.tasks)) {
        setTasks((prev) => {
          const pendingLocal = prev.filter((t) => t.id.startsWith('temp_task_'));
          return [...pendingLocal, ...data.tasks];
        });
      }
    } catch {
      // silent background sync
    }
  }, [buildTaskHeaders]);

  useEffect(() => {
    void fetchServerTasks();
  }, [fetchServerTasks]);

  const isAnyTaskRunning = useMemo(
    () =>
      tasks.some(
        (t) =>
          !t.id.startsWith('temp_task_') &&
          (t.status === 'queued' || t.status === 'running')
      ),
    [tasks]
  );

  // Continuously poll while any server task is running (keeps updating even after returning from background)
  useEffect(() => {
    if (!isAnyTaskRunning) return;
    const timer = window.setInterval(() => {
      void fetchServerTasks();
    }, 1400);
    return () => window.clearInterval(timer);
  }, [isAnyTaskRunning, fetchServerTasks]);

  const handleSendTask = useCallback(
    async (customPrompt?: string) => {
      const promptToSend = (customPrompt ?? inputText).trim();
      if (!promptToSend || taskSubmitting) return;
      setInputText('');
      setTaskSubmitting(true);
      setActiveView('chat');
      setActiveTab('code');
      setAiSection('tasks');
      setCodeChatMode(true);
      if (aiPrefs.memoryEnabled && promptToSend) {
        const savedMems = extractAndSaveMemoriesFromPrompt(promptToSend);
        if (savedMems.length > 0) {
          const preview = savedMems.map((m) => m.text).slice(0, 2).join(' · ');
          pushToast(`Đã ghi nhớ vào Ký ức AI: ${preview}`, 'info');
        }
      }
      const memories = aiPrefs.memoryEnabled ? loadAiMemories() : [];
      const memoryContext =
        memories.length > 0
          ? memories
              .slice(0, 15)
              .map((m) => `- ${m.text}`)
              .join('\n')
          : undefined;
      const tempTaskId = `temp_task_${Date.now()}`;
      const optimisticTask: HeliumServerTask = {
        id: tempTaskId,
        uid: currentUser?.id || 'guest',
        title: promptToSend.slice(0, 50).replace(/[#*`\n]/g, ' ').trim() || 'Đang xử lý nhiệm vụ',
        prompt: promptToSend,
        model: 'gemini-helium',
        status: 'running',
        progress: 25,
        currentStepIndex: 0,
        steps: [
          {
            id: 'step-1',
            stepNumber: 1,
            title: 'Khởi tạo & Bóc tách yêu cầu',
            reasoning: 'Đang phân tích nội dung nhiệm vụ và lập kế hoạch thực thi…',
            status: 'thinking',
            startedAtMs: Date.now(),
          },
          {
            id: 'step-2',
            stepNumber: 2,
            title: 'Lập luận phương án & Đối sánh tối ưu',
            reasoning: 'Chờ bước phân tích hoàn tất.',
            status: 'pending',
          },
          {
            id: 'step-3',
            stepNumber: 3,
            title: 'Tổng hợp luận điểm & Thực thi cốt lõi',
            reasoning: 'Chờ bước lập luận hoàn tất.',
            status: 'pending',
          },
          {
            id: 'step-4',
            stepNumber: 4,
            title: 'Kiểm chuẩn chất lượng & Xuất kết quả',
            reasoning: 'Chờ bước tổng hợp hoàn tất.',
            status: 'pending',
          },
        ],
        createdAtMs: Date.now(),
      };
      setTasks((prev) => [optimisticTask, ...prev]);
      setSelectedTaskId(tempTaskId);
      window.requestAnimationFrame(() => {
        scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
      try {
        const headers = await buildTaskHeaders();
        const res = await fetch('/api/ai/tasks', {
          method: 'POST',
          headers,
          body: JSON.stringify({ prompt: promptToSend, memoryContext }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.ok && data?.task) {
          setTasks((prev) => [
            data.task,
            ...prev.filter((t) => t.id !== data.task.id && t.id !== tempTaskId),
          ]);
          setSelectedTaskId(data.task.id);
          window.requestAnimationFrame(() => {
            scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          });
        } else {
          setTasks((prev) => prev.filter((t) => t.id !== tempTaskId));
          setSelectedTaskId(null);
          pushToast(data?.message || 'Không thể gửi nhiệm vụ lúc này.', 'error');
        }
      } catch {
        setTasks((prev) => prev.filter((t) => t.id !== tempTaskId));
        setSelectedTaskId(null);
        pushToast('Không thể kết nối máy chủ để tạo nhiệm vụ.', 'error');
      } finally {
        setTaskSubmitting(false);
      }
    },
    [aiPrefs.memoryEnabled, buildTaskHeaders, currentUser?.id, inputText, pushToast, taskSubmitting]
  );

  const displayedTasks = useMemo(() => {
    // Chronological order inside the chat stream (oldest top, newest bottom like normal chat)
    const filtered = selectedTaskId
      ? tasks.filter((t) => t.id === selectedTaskId)
      : tasks;
    return [...filtered].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [selectedTaskId, tasks]);

  const canSend =
    aiSection === 'tasks'
      ? inputText.trim().length > 0 && !taskSubmitting
      : (inputText.trim().length > 0 || attachments.length > 0) &&
        !isGloballyLocked &&
        uploadingCount === 0;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#120b08] text-orange-50 border-r border-orange-200/10">
      <div className="shrink-0 p-3.5 flex items-center justify-between border-b border-orange-200/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <TamiAiCircularLogo size={34} />
          <div className="min-w-0">
            <p className="text-sm font-bold bg-gradient-to-r from-red-400 via-orange-400 to-amber-300 bg-clip-text text-transparent leading-tight truncate">
              Tami AI
            </p>
            <p className="text-[10.5px] text-orange-200/55 truncate">Trợ lý trong Tami Chat</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpenMobile(false)}
          className="lg:hidden w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-orange-100"
          aria-label="Đóng thanh bên"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="shrink-0 p-3 space-y-2">
        <button
          type="button"
          onClick={handleNewChat}
          className="w-full h-10 px-3.5 rounded-xl bg-gradient-to-r from-red-600/90 via-orange-500/90 to-amber-400/90 hover:opacity-95 text-[#1a0905] text-xs font-bold flex items-center gap-2 shadow-lg shadow-orange-950/50 transition-opacity"
        >
          <SquarePen className="w-4 h-4 shrink-0" />
          <span>Cuộc trò chuyện mới</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveView('plugins');
            setSidebarOpenMobile(false);
          }}
          className={`w-full h-9 px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
            activeView === 'plugins'
              ? 'bg-gradient-to-r from-red-500/25 via-orange-500/25 to-amber-400/20 border-orange-400/45 text-amber-100'
              : 'bg-white/[0.05] hover:bg-white/[0.09] border-orange-200/10 text-orange-100/85'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Puzzle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">Quản lý Plugin</span>
          </span>
          <span className="text-[10.5px] font-bold text-amber-300 shrink-0">
            {Object.values(enabledPlugins).filter(Boolean).length}/3
          </span>
        </button>
        <button
          type="button"
          onClick={() => navigate('chat')}
          className="w-full h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-orange-200/10 text-orange-100/80 text-xs font-medium flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Quay lại Tami Chat</span>
        </button>
      </div>

      {/* Auto + 5 Modes List */}
      <div className="shrink-0 px-3 pt-1 pb-2 space-y-2">
        <div className="flex items-center justify-between px-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-200/45">
            Chế độ AI
          </p>
          <button
            type="button"
            onClick={() => {
              setSidebarOpenMobile(false);
              setPlanModalOpen(true);
            }}
            className="text-[10.5px] font-semibold text-amber-300 hover:text-amber-200 transition-colors"
          >
            {entitlements.planName}
          </button>
        </div>
        <div className="space-y-1">
          {TAMI_MODEL_TIERS.map((tier) => {
            const active = aiPrefs.selectedTier === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  const next = saveAiPreferences({ selectedTier: tier.id });
                  setAiPrefs(next);
                  setActiveMode(tier.id === 'auto' ? 'auto' : tier.backendMode);
                  setSidebarOpenMobile(false);
                  pushToast(`Đã chọn mô hình: Tami ${tier.shortName}`, 'info');
                }}
                className={`w-full px-2.5 py-2 rounded-2xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-red-500/22 via-orange-500/20 to-amber-400/15 border border-orange-400/35 text-white'
                    : 'text-orange-100/75 hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-xl bg-white/[0.06] text-amber-300 flex items-center justify-center shrink-0">
                    {tier.id === 'auto' ? (
                      <Sparkles className="w-3.5 h-3.5" />
                    ) : tier.id === 'oxygen_6_1' ? (
                      <Zap className="w-3.5 h-3.5" />
                    ) : tier.id === 'iron_6_5' ? (
                      <Flame className="w-3.5 h-3.5" />
                    ) : tier.id === 'silver_6_7' ? (
                      <Atom className="w-3.5 h-3.5" />
                    ) : (
                      <Layers className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span className="text-xs font-medium truncate">{tier.name}</span>
                </span>
                {active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Running & Recent Tasks inside History Sidebar (Video 01:00 - 01:03) */}
      {tasks.length > 0 && (
        <div className="shrink-0 px-3 pt-1 pb-2 space-y-1">
          <div className="flex items-center justify-between px-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-200/45">
              Nhiệm vụ
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedTaskId(null);
                setActiveView('chat');
                setActiveTab('code');
                setAiSection('tasks');
                setCodeChatMode(true);
                setSidebarOpenMobile(false);
              }}
              className="text-[10.5px] font-medium text-amber-300/90 hover:text-amber-200"
            >
              Xem tất cả
            </button>
          </div>
          <div className="space-y-0.5 max-h-36 overflow-y-auto pr-0.5">
            {tasks.slice(0, 5).map((task) => {
              const running = task.status === 'queued' || task.status === 'running';
              const active = aiSection === 'tasks' && selectedTaskId === task.id;
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    setSelectedTaskId(task.id);
                    setActiveView('chat');
                    setActiveTab('code');
                    setAiSection('tasks');
                    setCodeChatMode(true);
                    setSidebarOpenMobile(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-red-500/20 via-orange-500/20 to-amber-400/15 text-white border border-orange-400/30'
                      : 'text-orange-100/75 hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <span className="text-xs font-medium truncate">{task.title}</span>
                  {running ? (
                    <TamiTaskSpinnerRing size={15} />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* History List */}
      <div className="flex-1 min-h-0 flex flex-col px-3 pt-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-200/45 px-1.5 mb-1.5">
          Lịch sử trò chuyện
        </p>
        <div className="relative mb-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-orange-200/40 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={historySearchQuery}
            onChange={(e) => setHistorySearchQuery(e.target.value)}
            placeholder="Tìm cuộc trò chuyện..."
            className="w-full h-8 pl-8 pr-7 rounded-xl bg-white/[0.05] border border-orange-200/10 text-[11.5px] text-orange-50 placeholder:text-orange-200/35 focus:outline-none focus:border-orange-400/55"
          />
          {historySearchQuery && (
            <button
              type="button"
              onClick={() => setHistorySearchQuery('')}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-orange-200/50 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1 pb-4">
          {groupedConversations.length === 0 ? (
            <p className="text-xs text-orange-200/40 px-1.5 py-2">
              {historySearchQuery.trim()
                ? 'Không tìm thấy kết quả phù hợp.'
                : 'Chưa có cuộc trò chuyện nào.'}
            </p>
          ) : (
            groupedConversations.map((group) => (
              <div key={group.key} className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-200/40 px-1.5">
                  {group.label}
                </p>
                {group.items.map((conv) => {
                  const selected = activeConvId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenConversation(conv)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleOpenConversation(conv);
                      }}
                      className={`group px-2.5 py-2 rounded-xl flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-orange-500/18 border border-orange-400/25 text-white'
                          : 'border border-transparent text-orange-100/70 hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{conv.title}</p>
                        <p className="text-[10px] text-orange-200/45 truncate">
                          {getModeDisplayMeta(conv.mode).shortName} ·{' '}
                          {formatRelativeTimeVi(conv.updatedAtMs)}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => openRenameDialog(conv, e)}
                          aria-label="Đổi tên"
                          className="w-6 h-6 rounded-lg hover:bg-amber-400/20 text-orange-200/55 hover:text-amber-300 flex items-center justify-center"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => requestDeleteConversation(conv, e)}
                          aria-label="Xóa"
                          className="w-6 h-6 rounded-lg hover:bg-red-500/25 text-orange-200/55 hover:text-red-300 flex items-center justify-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  if (!aiPrefs.aiEnabled) {
    return (
      <div className="relative h-[100dvh] w-full flex flex-col items-center justify-center px-6 bg-[#0c0705] text-orange-50 text-center isolate">
        <TamiAmbientGlow mode="idle" />
        <div className="relative z-10 max-w-sm w-full rounded-[28px] bg-[#160e0a]/90 border border-orange-300/20 p-7 shadow-2xl space-y-5">
          <div className="flex justify-center">
            <TamiAiCircularLogo size={64} />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white tracking-tight">
              AI đang tắt
            </h1>
            <p className="text-sm text-orange-100/75 leading-relaxed">
              AI đang tắt. Hãy truy cập cài đặt để bật.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSettingsDeepLink('ai-toggle');
              navigate('settings');
            }}
            className="w-full min-h-[46px] px-5 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-500 hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Mở cài đặt</span>
          </button>
        </div>
      </div>
    );
  }

  const isCodeTabActive = activeView === 'chat' && activeTab === 'code';
  const isCodeHeroView = isCodeTabActive && !codeChatMode;
  const showComposerFooter =
    activeView === 'chat' && (activeTab === 'chat' || (activeTab === 'code' && codeChatMode));

  return (
    <div
      className={`relative h-[100dvh] w-full flex overflow-hidden text-orange-50 isolate transition-colors duration-300 ${
        isCodeTabActive ? 'bg-[#14102b]' : 'bg-[#0c0705]'
      }`}
    >
      {/* Dynamic Red-Orange-Yellow Gradient Ambient Aura matching Video */}
      {!isCodeHeroView && (
        <TamiAmbientGlow
          mode={
            isGloballyLocked
              ? 'locked'
              : isAnyTaskRunning || isStreaming
                ? 'thinking'
                : isListening
                  ? 'listening'
                  : 'idle'
          }
        />
      )}

      {/* Desktop Sidebar */}
      <aside
        className={`relative z-20 hidden lg:flex shrink-0 flex-col transition-all duration-200 ${
          sidebarCollapsedDesktop ? 'w-0 overflow-hidden opacity-0 pointer-events-none' : 'w-[268px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {sidebarOpenMobile && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpenMobile(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative w-[280px] max-w-[84vw] h-full z-10 shadow-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column — Heavily Rounded Top Surface with Red-Orange-Yellow Gradient Accent */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col h-full overflow-hidden rounded-t-[34px] sm:rounded-t-[40px] border-t-2 border-orange-400/35 shadow-[0_-12px_40px_rgba(249,115,22,0.12)]">
        <div
          aria-hidden="true"
          className="h-1 w-full shrink-0 bg-gradient-to-r from-red-600 via-orange-500 to-amber-300"
        />
        {/* Top Header — Explicit z-40 so Mode Dropdown ALWAYS paints above <main> */}
        <header
          className={`relative z-40 shrink-0 h-14 px-2.5 sm:px-5 flex items-center justify-between gap-2 border-b transition-colors duration-300 ${
            isCodeTabActive
              ? 'bg-[#14102b]/95 border-[#2c2558]/80'
              : 'bg-[#120b08]/95 border-orange-200/10'
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setSidebarCollapsedDesktop((v) => !v);
                } else {
                  setSidebarOpenMobile(true);
                }
              }}
              aria-label="Mở lịch sử trò chuyện"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 shrink-0 transition-colors"
            >
              <Menu className="w-[17px] h-[17px]" />
            </button>

            {/* Mode Selector Dropdown — Exact 5 Models + Reasoning Submenu */}
            <div ref={modeDropdownRef} className="relative min-w-0">
              {(() => {
                const activeModel =
                  TAMI_LLM_MODEL_MAP[aiPrefs.selectedTier] || TAMI_LLM_MODEL_MAP.auto;
                const activeReasoning =
                  TAMI_AI_REASONING_MAP[reasoningLevel] || TAMI_AI_REASONING_LEVELS[1];

                return (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setModeDropdownOpen((v) => {
                          if (v) setReasoningSubmenuOpen(false);
                          return !v;
                        });
                      }}
                      className="h-9 pl-2.5 pr-3 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-orange-300/22 flex items-center gap-1.5 max-w-[210px] sm:max-w-none transition-colors cursor-pointer"
                    >
                      <TamiAiCircularLogo size={18} />
                      <span className="text-[12.5px] sm:text-[13px] font-semibold truncate">
                        <span className="text-white">Tami </span>
                        <span className="text-orange-400">{activeModel.shortName}</span>
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-orange-200/70 shrink-0 transition-transform ${
                          modeDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence>
                      {modeDropdownOpen && (
                        <>
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => {
                              setModeDropdownOpen(false);
                              setReasoningSubmenuOpen(false);
                            }}
                            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] z-[60] sm:hidden"
                          />
                          <motion.div
                            initial={{ opacity: 0, y: -6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.97 }}
                            transition={{ duration: 0.14 }}
                            className="fixed left-3 right-3 top-[60px] max-h-[82vh] overflow-y-auto sm:absolute sm:left-0 sm:right-auto sm:top-11 sm:w-[356px] rounded-[28px] bg-[#160e0a] border border-orange-300/25 shadow-2xl shadow-black/95 p-3 z-[70]"
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              {!reasoningSubmenuOpen ? (
                                <motion.div
                                  key="models-menu"
                                  initial={{ opacity: 0, x: -10 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  exit={{ opacity: 0, x: -10 }}
                                  transition={{ duration: 0.14 }}
                                  className="space-y-1.5"
                                >
                                  <div className="px-2 pb-1 flex items-center justify-between gap-2">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-200/60">
                                      Chọn mô hình
                                    </p>
                                    {!isAdmin && entitlements.planId !== 'business' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setModeDropdownOpen(false);
                                          setReasoningSubmenuOpen(false);
                                          setPlanModalOpen(true);
                                        }}
                                        className="text-[11px] font-semibold text-orange-400 hover:text-amber-300 transition-colors cursor-pointer"
                                      >
                                        Gói &amp; QR mở khóa
                                      </button>
                                    )}
                                  </div>

                                  {TAMI_MODEL_TIERS.map((tier) => {
                                    const selected = aiPrefs.selectedTier === tier.id;
                                    return (
                                      <button
                                        key={tier.id}
                                        type="button"
                                        onClick={() => {
                                          const next = saveAiPreferences({ selectedTier: tier.id });
                                          setAiPrefs(next);
                                          setActiveMode(
                                            tier.id === 'auto' ? 'auto' : tier.backendMode
                                          );
                                          setModeDropdownOpen(false);
                                          setReasoningSubmenuOpen(false);
                                          pushToast(`Đã chọn Tami ${tier.shortName}`, 'info');
                                        }}
                                        className={`w-full px-3 py-2.5 rounded-[20px] text-left flex items-center gap-3 transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-gradient-to-r from-red-500/22 via-orange-500/20 to-amber-400/15 border border-orange-400/40'
                                            : 'hover:bg-white/[0.05] border border-transparent'
                                        }`}
                                      >
                                        <div
                                          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                            selected
                                              ? 'bg-gradient-to-br from-red-500/35 via-orange-500/35 to-amber-400/30 text-amber-200'
                                              : 'bg-gradient-to-br from-red-600/22 via-orange-500/20 to-amber-400/18 text-amber-300'
                                          }`}
                                        >
                                          {tier.id === 'auto' ? (
                                            <Sparkles className="w-4 h-4" />
                                          ) : tier.id === 'oxygen_6_1' ? (
                                            <Zap className="w-4 h-4" />
                                          ) : tier.id === 'iron_6_5' ? (
                                            <Flame className="w-4 h-4" />
                                          ) : tier.id === 'silver_6_7' ? (
                                            <Atom className="w-4 h-4" />
                                          ) : (
                                            <Layers className="w-4 h-4" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-[13px] font-semibold text-white truncate">
                                              {tier.name}
                                            </span>
                                            {selected && (
                                              <Check className="w-4 h-4 text-orange-400 shrink-0" />
                                            )}
                                          </div>
                                          <p className="text-[11px] text-orange-200/62 leading-snug mt-0.5">
                                            {tier.description}
                                          </p>
                                        </div>
                                      </button>
                                    );
                                  })}

                                  <div className="h-px bg-orange-200/10 mx-2 my-1.5" />

                                  {/* Clickable Row Opening Reasoning Submenu */}
                                  <button
                                    type="button"
                                    onClick={() => setReasoningSubmenuOpen(true)}
                                    className="w-full px-3 py-2.5 rounded-[20px] text-left flex items-center gap-3 hover:bg-white/[0.06] border border-orange-300/15 bg-white/[0.025] transition-colors cursor-pointer"
                                  >
                                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600/28 via-orange-500/25 to-amber-400/20 text-orange-300 flex items-center justify-center shrink-0">
                                      <Flame className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[13px] font-semibold text-white">
                                          Mức suy luận
                                        </span>
                                        <span className="flex items-center gap-1 text-[11.5px] font-semibold text-orange-400 shrink-0">
                                          <span>{activeReasoning.label}</span>
                                          <ChevronRight className="w-3.5 h-3.5 text-orange-200/70" />
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-orange-200/60 leading-snug mt-0.5 truncate">
                                        {activeReasoning.description}
                                      </p>
                                    </div>
                                  </button>
                                </motion.div>
                              ) : (
                                <motion.div
                                  key="reasoning-submenu"
                                  initial={{ opacity: 0, x: 10 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  exit={{ opacity: 0, x: 10 }}
                                  transition={{ duration: 0.14 }}
                                  className="space-y-1.5"
                                >
                                  <div className="px-1 pb-1.5 flex items-center gap-2 border-b border-orange-200/10 mb-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setReasoningSubmenuOpen(false)}
                                      aria-label="Quay lại danh sách mô hình"
                                      className="h-8 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-orange-100 text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <ArrowLeft className="w-3.5 h-3.5" />
                                      <span>Quay lại</span>
                                    </button>
                                    <p className="text-[12px] font-bold text-white truncate">
                                      Mức suy luận
                                    </p>
                                  </div>

                                  {TAMI_AI_REASONING_LEVELS.map((opt) => {
                                    const selected = reasoningLevel === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                          setReasoningLevel(opt.id);
                                          const next = saveAiPreferences({
                                            reasoningLevel: opt.id,
                                          });
                                          setAiPrefs(next);
                                          setReasoningSubmenuOpen(false);
                                          setModeDropdownOpen(false);
                                          pushToast(`Mức suy luận: ${opt.label}`, 'info');
                                        }}
                                        className={`w-full px-3 py-2.5 rounded-[20px] text-left flex items-center gap-3 transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-gradient-to-r from-red-500/22 via-orange-500/20 to-amber-400/15 border border-orange-400/40'
                                            : 'hover:bg-white/[0.05] border border-transparent'
                                        }`}
                                      >
                                        <div
                                          className={`w-2.5 h-2.5 rounded-full shrink-0 ml-1 ${
                                            selected
                                              ? 'bg-gradient-to-br from-red-500 via-orange-400 to-amber-300 shadow-[0_0_10px_rgba(249,115,22,0.8)]'
                                              : 'bg-orange-200/25'
                                          }`}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-[13px] font-semibold text-white truncate">
                                              {opt.label}
                                            </span>
                                            {selected && (
                                              <Check className="w-4 h-4 text-orange-400 shrink-0" />
                                            )}
                                          </div>
                                          <p className="text-[11px] text-orange-200/62 leading-snug mt-0.5">
                                            {opt.description}
                                          </p>
                                        </div>
                                      </button>
                                    );
                                  })}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </>
                );
              })()}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setModeDropdownOpen(false);
                setActiveView((v) => (v === 'plugins' ? 'chat' : 'plugins'));
              }}
              aria-label="Quản lý Plugin"
              title="Quản lý Plugin (Drive, Calendar, GitHub)"
              className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeView === 'plugins'
                  ? 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 text-[#1a0905] shadow-md'
                  : 'bg-white/[0.07] hover:bg-white/[0.13] border border-orange-300/20 text-orange-100'
              }`}
            >
              <Puzzle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Plugin</span>
              <span className="text-[10.5px] font-bold opacity-85">
                {Object.values(enabledPlugins).filter(Boolean).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModeDropdownOpen(false);
                setQuotaModalOpen(true);
                void refreshStatus();
              }}
              aria-label="Cài đặt Tami AI"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 transition-colors"
            >
              <Settings className="w-[16px] h-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => {
                setModeDropdownOpen(false);
                setActiveView((v) => (v === 'history' ? 'chat' : 'history'));
                void refreshConversations();
                void refreshSchedules();
              }}
              aria-label="Lịch sử hoạt động"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-colors ${
                activeView === 'history'
                  ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-orange-100'
              }`}
            >
              <History className="w-[16px] h-[16px]" />
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Cuộc trò chuyện mới"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 transition-colors"
            >
              <SquarePen className="w-[16px] h-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label="Hồ sơ cá nhân"
              className="shrink-0 rounded-full hover:opacity-90 transition-opacity"
            >
              <Avatar
                src={currentUser?.avatarUrl}
                name={currentUser?.displayName || currentUser?.name || 'Tami'}
                size="sm"
              />
            </button>
          </div>
        </header>

        {/* Show lock notice ONLY when globally locked (never for Admin/Business) */}
        {isGloballyLocked && (
          <div className="shrink-0 px-3 sm:px-5 py-2 flex items-center justify-center border-b border-red-400/15 bg-red-950/25">
            <div className="w-full max-w-xl px-3.5 py-1.5 rounded-xl bg-red-600/20 border border-red-400/40 text-red-100 text-xs font-medium flex items-center justify-center gap-2 text-center">
              <Lock className="w-3.5 h-3.5 shrink-0 text-red-300" />
              <span>
                Tạm khóa giới hạn · mở khóa sau{' '}
                <strong className="font-mono text-amber-200">
                  {formatCountdownHhMmSs(effectiveRemainingLockMs)}
                </strong>
              </span>
            </div>
          </div>
        )}

        {/* Scrollable Content Body */}
        <main className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6">
          {activeView === 'plugins' ? (
            <TamiPluginManager
              enabledPlugins={enabledPlugins}
              onTogglePlugin={handleTogglePlugin}
              googleState={googleAuthState}
              githubState={githubAuthState}
              onConnectGoogle={handleConnectGoogle}
              onDisconnectGoogle={handleDisconnectGoogle}
              onConnectGithub={handleConnectGithub}
              onDisconnectGithub={handleDisconnectGithub}
              onTryPromptInChat={(samplePrompt) => {
                setActiveView('chat');
                setActiveTab('chat');
                setAiSection('chat');
                setInputText(samplePrompt);
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              onBackToChat={() => setActiveView('chat')}
            />
          ) : activeView === 'history' ? (
            <div className="max-w-2xl mx-auto py-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-lg font-bold bg-gradient-to-r from-red-400 via-orange-400 to-amber-300 bg-clip-text text-transparent">
                  Lịch sử hoạt động
                </h1>
                <div className="inline-flex p-0.5 rounded-full bg-white/[0.06] border border-orange-200/10">
                  <button
                    type="button"
                    onClick={() => setHistoryInnerTab('conversations')}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-all ${
                      historyInnerTab === 'conversations'
                        ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                        : 'text-orange-100/75 hover:text-white'
                    }`}
                  >
                    Cuộc trò chuyện
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryInnerTab('scheduled')}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-all ${
                      historyInnerTab === 'scheduled'
                        ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                        : 'text-orange-100/75 hover:text-white'
                    }`}
                  >
                    Theo lịch
                  </button>
                </div>
              </div>

              {historyInnerTab === 'conversations' ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-orange-200/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={historySearchQuery}
                      onChange={(e) => setHistorySearchQuery(e.target.value)}
                      placeholder="Tìm kiếm trong lịch sử..."
                      className="w-full h-10 pl-10 pr-8 rounded-full bg-white/[0.06] border border-orange-200/12 text-xs text-white placeholder:text-orange-200/40 focus:outline-none focus:border-orange-400/60"
                    />
                    {historySearchQuery && (
                      <button
                        type="button"
                        onClick={() => setHistorySearchQuery('')}
                        aria-label="Xóa tìm kiếm"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-200/55 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {groupedConversations.length === 0 ? (
                    <div className="p-8 rounded-3xl bg-white/[0.03] border border-orange-200/10 text-center space-y-2">
                      <MessageSquare className="w-7 h-7 text-orange-400/60 mx-auto" />
                      <p className="text-sm font-semibold text-orange-50">
                        {historySearchQuery.trim()
                          ? 'Không tìm thấy cuộc trò chuyện phù hợp'
                          : 'Chưa có lịch sử trò chuyện'}
                      </p>
                      <p className="text-xs text-orange-200/50">
                        Mọi cuộc trò chuyện được tự động lưu và đồng bộ theo tài khoản của bạn.
                      </p>
                    </div>
                  ) : (
                    groupedConversations.map((group) => (
                      <div key={group.key} className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-200/45 px-1">
                          {group.label}
                        </p>
                        {group.items.map((conv) => (
                          <div
                            key={conv.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleOpenConversation(conv)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') handleOpenConversation(conv);
                            }}
                            className="p-3.5 rounded-2xl bg-[#160e0a] hover:bg-[#1f130e] border border-orange-200/10 flex items-start gap-3 transition-colors cursor-pointer"
                          >
                            <div className="mt-0.5 shrink-0">
                              {conv.status === 'completed' ? (
                                <CheckCircle2 className="w-4 h-4 text-amber-400" />
                              ) : (
                                <Circle className="w-4 h-4 text-orange-200/40" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-sm font-semibold text-white line-clamp-1">
                                {conv.title}
                              </p>
                              <p className="text-xs text-orange-200/55 line-clamp-1">
                                {conv.previewText}
                              </p>
                              <p className="text-[10.5px] text-orange-200/45">
                                {getModeDisplayMeta(conv.mode).displayName} ·{' '}
                                {formatRelativeTimeVi(conv.updatedAtMs)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => openRenameDialog(conv, e)}
                                aria-label="Đổi tên"
                                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-amber-400/20 text-orange-200/60 hover:text-amber-300 flex items-center justify-center"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => requestDeleteConversation(conv, e)}
                                aria-label="Xóa"
                                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-red-500/20 text-orange-200/60 hover:text-red-300 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {schedules.length === 0 ? (
                    <div className="p-8 rounded-3xl bg-white/[0.03] border border-orange-200/10 text-center space-y-2">
                      <Calendar className="w-7 h-7 text-orange-400/60 mx-auto" />
                      <p className="text-sm font-semibold text-orange-50">Chưa có lịch trình nào</p>
                      <p className="text-xs text-orange-200/50">
                        Các lời nhắc tạo trong Tami Chat sẽ xuất hiện tại đây.
                      </p>
                    </div>
                  ) : (
                    schedules.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl bg-[#160e0a] border border-orange-200/10 flex items-start gap-3"
                      >
                        {item.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Clock className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-semibold text-white">{item.title}</p>
                          {item.notes && (
                            <p className="text-xs text-orange-200/60 leading-relaxed">{item.notes}</p>
                          )}
                          <p className="text-[11px] text-orange-200/45">
                            {item.dueAtIso
                              ? new Date(item.dueAtIso).toLocaleString('vi-VN')
                              : formatRelativeTimeVi(item.createdAtMs)}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : activeTab === 'projects' ? (
            <TamiProjectsTabView
              uid={currentUser?.id || 'guest'}
              conversations={conversations}
              schedules={schedules}
              createSignal={projectCreateSignal}
              onOpenConversation={handleOpenConversation}
              onStartProjectChat={handleStartProjectChat}
            />
          ) : activeTab === 'artifacts' ? (
            <TamiArtifactsTabView
              messages={messages}
              conversations={conversations}
              tasks={tasks}
              filterSignal={artifactFilterSignal}
              onCreateArtifactPrompt={handleCreateArtifactPrompt}
            />
          ) : activeTab === 'code' ? (
            <TamiCodeWorkspace
              codeChatMode={codeChatMode}
              onEnterCodeChat={() => {
                setCodeChatMode(true);
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              onExitCodeChat={() => setCodeChatMode(false)}
              onNewCodeSession={() => {
                setSelectedTaskId(null);
                setCodeChatMode(true);
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              }}
              tasks={tasks}
              displayedTasks={displayedTasks}
              selectedTaskId={selectedTaskId}
              onClearSelectedTask={() => setSelectedTaskId(null)}
              onQuickPrompt={(prompt) => void handleSendTask(prompt)}
              onCopy={handleCopyMessage}
              copiedId={copiedMsgId}
              onSpeak={(id, text) => void handleToggleSpeak(id, text)}
              ttsActiveId={ttsActiveId}
              ttsStatus={ttsStatus}
              scrollEndRef={scrollEndRef}
            />
          ) : messages.length === 0 ? (
            /* Clean Video-Matched Empty State */
            <div className="min-h-full max-w-xl mx-auto flex flex-col items-center justify-center text-center py-6 gap-5">
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35 }}
              >
                <TamiAiCircularLogo size={64} />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.06 }}
                className="space-y-1.5"
              >
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Bắt đầu thôi,{' '}
                  <span className="bg-gradient-to-r from-red-400 via-orange-400 to-amber-300 bg-clip-text text-transparent">
                    {firstName}
                  </span>
                </h1>
                <p className="text-[13.5px] text-orange-100/60 max-w-md mx-auto leading-relaxed">
                  {currentModeDef.description}
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.09 }}
                className="flex flex-wrap items-center justify-center gap-2"
              >
                <button
                  type="button"
                  disabled={isGloballyLocked}
                  onClick={() => {
                    setImageGenMode(true);
                    window.requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-red-500/20 via-orange-500/20 to-amber-400/20 hover:from-red-500/32 hover:via-orange-500/32 hover:to-amber-400/30 border border-orange-400/45 text-[13px] font-semibold text-amber-100 shadow-[0_0_20px_rgba(249,115,22,0.18)] transition-all disabled:opacity-45"
                >
                  <ImagePlus className="w-4 h-4 text-amber-300" />
                  <span>Tạo ảnh AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('plugins')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-orange-300/30 text-[13px] font-semibold text-orange-50 transition-all cursor-pointer"
                >
                  <Puzzle className="w-4 h-4 text-amber-300" />
                  <span>Quản lý Plugin ({Object.values(enabledPlugins).filter(Boolean).length}/3)</span>
                </button>
              </motion.div>

              {/* 3 Automatic Left-Aligned Starter Suggestions */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.12 }}
                className="w-full max-w-md flex flex-col items-start gap-2 pt-1"
              >
                {currentModeDef.samplePrompts.slice(0, 3).map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={isGloballyLocked}
                    onClick={() => void handleSend(sample)}
                    className="max-w-full px-3.5 py-2.5 rounded-2xl rounded-tl-md bg-white/[0.05] hover:bg-gradient-to-r hover:from-red-500/18 hover:via-orange-500/18 hover:to-amber-400/15 border border-orange-200/12 hover:border-orange-400/38 text-left text-[13px] font-medium text-orange-50 inline-flex items-center gap-2.5 transition-all disabled:opacity-45"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 text-amber-300/85 shrink-0" />
                    <span className="leading-snug">{sample}</span>
                  </button>
                ))}
              </motion.div>
            </div>
          ) : (
            /* Messages Feed */
            <div className="max-w-3xl mx-auto py-4 space-y-5">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant =
                  !isUser && idx === messages.length - 1 && msg.status === 'done' && !isStreaming;

                if (isUser) {
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex flex-col items-end gap-2"
                    >
                      {msg.attachmentsSummary && msg.attachmentsSummary.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2 max-w-[88%]">
                          {msg.attachmentsSummary.map((att, aIdx) => {
                            const imageSrc = att.url || att.previewUrl;
                            if (att.kind === 'image' && imageSrc) {
                              return (
                                <a
                                  key={att.id || aIdx}
                                  href={imageSrc}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="relative block overflow-hidden rounded-2xl border border-orange-300/25 bg-black/30"
                                >
                                  <img
                                    src={imageSrc}
                                    alt={att.name}
                                    className="w-28 h-28 object-cover"
                                  />
                                  <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/65 text-[9.5px] text-white/90 truncate">
                                    {att.name}
                                  </span>
                                </a>
                              );
                            }
                            const cardBody = (
                              <>
                                <Paperclip className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                <div className="min-w-0 text-left">
                                  <p className="truncate max-w-[165px] font-medium text-white">
                                    {att.name}
                                  </p>
                                  <p className="text-[10px] text-orange-200/60">
                                    {att.formatLabel || att.kind.toUpperCase()}
                                    {typeof att.size === 'number'
                                      ? ` · ${formatAiFileSize(att.size)}`
                                      : ''}
                                  </p>
                                </div>
                                {att.url && (
                                  <Download className="w-3.5 h-3.5 text-orange-200/70 shrink-0" />
                                )}
                              </>
                            );
                            return att.url ? (
                              <a
                                key={att.id || aIdx}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-orange-200/15 text-xs transition-colors"
                              >
                                {cardBody}
                              </a>
                            ) : (
                              <span
                                key={att.id || aIdx}
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] border border-orange-200/15 text-xs"
                              >
                                {cardBody}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div className="max-w-[85%] sm:max-w-[75%] px-4 py-2.5 rounded-[20px] rounded-tr-md bg-gradient-to-br from-red-600/85 via-orange-500/85 to-amber-500/80 text-white text-[14.5px] leading-relaxed whitespace-pre-wrap break-words shadow-lg shadow-orange-950/35">
                        {msg.text}
                      </div>
                    </motion.div>
                  );
                }

                const prevUserMsg = idx > 0 && messages[idx - 1]?.role === 'user' ? messages[idx - 1] : null;
                const followUps = isLastAssistant
                  ? msg.suggestions && msg.suggestions.length === 3
                    ? msg.suggestions
                    : buildContextualSuggestions(msg.mode, prevUserMsg?.text || '', msg.text)
                  : [];

                const isWaitingFirstToken = msg.status === 'streaming' && !msg.text && !msg.imageUrl;
                const showImageCard = Boolean(msg.isGeneratingImage || msg.imageUrl);

                const handleDownloadGeneratedImage = async () => {
                  if (!msg.imageUrl) return;
                  const triggerDownload = (href: string) => {
                    const link = document.createElement('a');
                    link.href = href;
                    link.download = `tami-ai-${msg.id}.png`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                  };

                  try {
                    const loadImg = (src: string) =>
                      new Promise<HTMLImageElement>((resolve, reject) => {
                        const img = new Image();
                        img.crossOrigin = 'anonymous';
                        img.onload = () => resolve(img);
                        img.onerror = reject;
                        img.src = src;
                      });

                    const baseImg = await loadImg(msg.imageUrl);
                    const canvas = document.createElement('canvas');
                    canvas.width = baseImg.naturalWidth || 1024;
                    canvas.height = baseImg.naturalHeight || 1024;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                      triggerDownload(msg.imageUrl);
                      return;
                    }
                    ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);

                    // Stamp subtle Tami AI watermark at bottom-left
                    const pad = Math.round(canvas.width * 0.032);
                    const logoSize = Math.max(22, Math.round(canvas.width * 0.048));
                    const fontSize = Math.max(14, Math.round(canvas.width * 0.026));
                    let logoDrawn = false;
                    try {
                      const logoImg = await loadImg(TAMI_AI_LOGO_FALLBACK);
                      ctx.save();
                      ctx.globalAlpha = 0.78;
                      ctx.shadowColor = 'rgba(0,0,0,0.75)';
                      ctx.shadowBlur = Math.max(4, Math.round(canvas.width * 0.008));
                      ctx.drawImage(
                        logoImg,
                        pad,
                        canvas.height - pad - logoSize,
                        logoSize,
                        logoSize
                      );
                      ctx.restore();
                      logoDrawn = true;
                    } catch {
                      logoDrawn = false;
                    }

                    ctx.save();
                    ctx.globalAlpha = 0.78;
                    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
                    ctx.fillStyle = '#FFFFFF';
                    ctx.shadowColor = 'rgba(0,0,0,0.8)';
                    ctx.shadowBlur = Math.max(4, Math.round(canvas.width * 0.008));
                    ctx.textBaseline = 'middle';
                    const textX = pad + (logoDrawn ? logoSize + Math.round(logoSize * 0.3) : 0);
                    ctx.fillText('Tami AI', textX, canvas.height - pad - logoSize / 2);
                    ctx.restore();

                    const watermarkedUrl = canvas.toDataURL('image/png');
                    triggerDownload(watermarkedUrl);
                  } catch {
                    // Graceful fallback when CORS prevents canvas export
                    try {
                      triggerDownload(msg.imageUrl);
                    } catch {
                      pushToast('Không thể tải ảnh lúc này.', 'error');
                    }
                  }
                };

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col items-start gap-2.5"
                  >
                    <div className="w-full min-w-0 space-y-2.5">
                      {isWaitingFirstToken && !msg.isGeneratingImage && (
                        <ThinkingIndicator
                          serverLabel={streamingStatusLabel}
                          isGeneratingImage={Boolean(msg.isGeneratingImage)}
                        />
                      )}

                      {msg.status === 'error' ? (
                        <div className="p-3.5 rounded-2xl bg-red-600/15 border border-red-400/35 text-sm text-red-100 leading-relaxed">
                          {msg.text}
                        </div>
                      ) : (
                        <>
                          {showImageCard && (
                            <ImageGenerationCard
                              progress={msg.imageProgress ?? (msg.imageUrl ? 100 : 12)}
                              imageUrl={msg.imageUrl}
                              isDone={msg.status === 'done'}
                              onDownload={() => void handleDownloadGeneratedImage()}
                            />
                          )}
                          {msg.text && <TamiAiMarkdown text={msg.text} />}
                          {msg.pendingActions && msg.pendingActions.length > 0 && (
                            <div className="space-y-3 pt-1">
                              {msg.pendingActions.map((act) => {
                                const attachedId =
                                  act.toolName === 'drive_upload_file'
                                    ? (act.params as DriveUploadActionParams).useAttachedFileId
                                    : undefined;
                                return (
                                  <TamiPluginConfirmCard
                                    key={act.id}
                                    action={act}
                                    googleConnected={googleAuthState.connected}
                                    githubConnected={githubAuthState.connected}
                                    onConnectGoogle={handleConnectGoogle}
                                    onConnectGithub={handleConnectGithub}
                                    onConfirm={(aid, overrideFile) =>
                                      handleConfirmPendingAction(msg.id, aid, overrideFile)
                                    }
                                    onCancel={(aid) => handleCancelPendingAction(msg.id, aid)}
                                    attachedFileName={
                                      attachedId
                                        ? attachedFileNamesRef.current.get(attachedId)
                                        : undefined
                                    }
                                  />
                                );
                              })}
                            </div>
                          )}
                          {msg.attachmentReport &&
                            msg.attachmentReport.some(
                              (r) => r.status === 'failed' || r.status === 'unsupported'
                            ) && (
                              <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/35 text-xs text-amber-100 space-y-1">
                                <p className="font-semibold flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  <span>Một số tệp chưa thể đọc đầy đủ:</span>
                                </p>
                                <ul className="list-disc pl-5 space-y-0.5 text-amber-50/90">
                                  {msg.attachmentReport
                                    .filter(
                                      (r) => r.status === 'failed' || r.status === 'unsupported'
                                    )
                                    .map((r, rIdx) => (
                                      <li key={rIdx}>
                                        <strong>{r.name}</strong>:{' '}
                                        {r.error || 'Định dạng chưa được hỗ trợ trích xuất.'}
                                      </li>
                                    ))}
                                </ul>
                              </div>
                            )}
                        </>
                      )}

                      {msg.status === 'done' && (msg.text || msg.imageUrl) && (
                        <div className="inline-flex items-center gap-0.5 pt-0.5 -ml-1.5">
                          <ActionIconButton
                            surface="dark"
                            pressed={msg.feedback === 'up'}
                            onClick={() => handleFeedback(msg.id, 'up')}
                            aria-label="Thích"
                            title="Thích"
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconLike
                              className="w-full h-full"
                              filledClassName={DARK_SURFACE_FILL_CLASSES}
                            />
                          </ActionIconButton>

                          <ActionIconButton
                            surface="dark"
                            pressed={msg.feedback === 'down'}
                            onClick={() => handleFeedback(msg.id, 'down')}
                            aria-label="Không thích"
                            title="Không thích"
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconDislike
                              className="w-full h-full"
                              filledClassName={DARK_SURFACE_FILL_CLASSES}
                            />
                          </ActionIconButton>

                          <ActionIconButton
                            surface="dark"
                            disabled={isGloballyLocked || !prevUserMsg?.text?.trim()}
                            onClick={() => {
                              if (prevUserMsg?.text?.trim() && !isGloballyLocked) {
                                void handleSend(prevUserMsg.text);
                              }
                            }}
                            aria-label="Tải lại"
                            title="Tạo lại câu trả lời"
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconReload className="w-full h-full" />
                          </ActionIconButton>

                          <ActionIconButton
                            surface="dark"
                            onClick={() => void handleShareMessage(msg.text)}
                            aria-label="Chia sẻ"
                            title="Chia sẻ"
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconShare className="w-full h-full" />
                          </ActionIconButton>

                          <ActionIconButton
                            surface="dark"
                            pressed={copiedMsgId === msg.id}
                            onClick={() => void handleCopyMessage(msg.id, msg.text)}
                            aria-label="Sao chép"
                            title="Sao chép"
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconCopy
                              className="w-full h-full"
                              filledClassName={DARK_SURFACE_FILL_CLASSES}
                            />
                          </ActionIconButton>

                          <div className="relative shrink-0 flex justify-center" data-ai-more-menu>
                            <ActionIconButton
                              surface="dark"
                              aria-label="Thêm"
                              title="Thêm"
                              aria-haspopup="menu"
                              aria-expanded={openMoreMsgId === msg.id}
                              onClick={() =>
                                setOpenMoreMsgId((prev) => (prev === msg.id ? null : msg.id))
                              }
                              className="w-8 h-8 p-[7px]"
                            >
                              <ActionIconMore className="w-full h-full" />
                            </ActionIconButton>

                            {openMoreMsgId === msg.id && (
                              <div
                                role="menu"
                                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-40 min-w-[188px] rounded-2xl bg-[#16171d]/95 backdrop-blur-xl border border-white/12 shadow-[0_12px_32px_rgba(0,0,0,0.55)] p-1.5 text-[12.5px] text-[#e3e3e3]"
                              >
                                {msg.text.trim() && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMoreMsgId(null);
                                      void handleCopyMessage(msg.id, msg.text);
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] hover:text-white transition-colors"
                                  >
                                    Sao chép nội dung
                                  </button>
                                )}
                                {msg.text.trim() && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMoreMsgId(null);
                                      handleSaveToMemory(msg.text);
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] hover:text-white transition-colors"
                                  >
                                    Lưu vào bộ nhớ AI
                                  </button>
                                )}
                                {msg.text.trim() && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMoreMsgId(null);
                                      void handleToggleSpeak(msg.id, msg.text);
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] hover:text-white transition-colors"
                                  >
                                    {ttsActiveId === msg.id && ttsStatus !== 'idle'
                                      ? 'Dừng đọc'
                                      : 'Đọc to'}
                                  </button>
                                )}
                                {prevUserMsg?.text?.trim() && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    disabled={isGloballyLocked}
                                    onClick={() => {
                                      setOpenMoreMsgId(null);
                                      if (!isGloballyLocked) {
                                        void handleSend(prevUserMsg.text);
                                      }
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] hover:text-white transition-colors disabled:opacity-40"
                                  >
                                    Tạo lại câu trả lời
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <ActionIconButton
                            surface="dark"
                            disabled={!msg.text.trim()}
                            pressed={ttsActiveId === msg.id && ttsStatus !== 'idle'}
                            loading={ttsActiveId === msg.id && ttsStatus === 'loading'}
                            onClick={() => void handleToggleSpeak(msg.id, msg.text)}
                            aria-label={
                              ttsActiveId === msg.id && ttsStatus !== 'idle'
                                ? 'Dừng đọc'
                                : 'Đọc to'
                            }
                            title={
                              ttsActiveId === msg.id && ttsStatus !== 'idle'
                                ? 'Dừng đọc'
                                : 'Đọc to'
                            }
                            className="w-8 h-8 p-[7px] shrink-0"
                          >
                            <ActionIconSpeak
                              className="w-full h-full"
                              filledClassName={DARK_SURFACE_FILL_CLASSES}
                            />
                          </ActionIconButton>
                        </div>
                      )}

                      {msg.status === 'done' && (msg.text || msg.imageUrl) && (
                        <p className="text-[11px] text-zinc-400/70 leading-normal">
                          Tami AI có thể mắc sai sót. Hãy kiểm tra lại thông tin quan trọng.
                        </p>
                      )}

                      {/* 3 Automatic Left-Aligned Follow-Up Suggestions */}
                      {followUps.length > 0 && !isGloballyLocked && (
                        <div className="pt-1 flex flex-col items-start gap-1.5">
                          {followUps.slice(0, 3).map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => void handleSend(sug)}
                              className="max-w-full px-3.5 py-2 rounded-2xl rounded-tl-md bg-white/[0.045] hover:bg-orange-500/16 border border-orange-200/12 hover:border-orange-400/35 text-left text-[12.5px] font-medium text-orange-50 inline-flex items-center gap-2 transition-colors"
                            >
                              <CornerDownRight className="w-3.5 h-3.5 text-amber-300/85 shrink-0" />
                              <span className="leading-snug">{sug}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
              <div ref={scrollEndRef} />
            </div>
          )}
        </main>

        {/* Bottom Composer — Shown in Chat & Code Chat Window */}
        {showComposerFooter && (
          <footer className="relative z-20 shrink-0 px-3 sm:px-6 pt-2 pb-2.5 space-y-2">
            {activeProjectContext && activeTab === 'chat' && (
              <div className="max-w-3xl mx-auto flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-orange-500/12 border border-orange-400/25 text-xs text-amber-200">
                <span className="truncate font-medium">
                  Dự án: <strong className="text-white">{activeProjectContext.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveProjectContext(null)}
                  aria-label="Bỏ liên kết dự án"
                  className="w-5 h-5 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="max-w-3xl mx-auto space-y-2">
            {(attachments.length > 0 || imageGenMode) && (
              <div className="flex flex-wrap items-center gap-2">
                {imageGenMode && (
                  <button
                    type="button"
                    onClick={() => setImageGenMode(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-red-500/20 via-orange-500/20 to-amber-400/20 border border-orange-400/40 text-xs font-semibold text-amber-200"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Tạo ảnh AI</span>
                    <X className="w-3 h-3" />
                  </button>
                )}
                {attachments.map((att) => {
                  const pct = typeof att.uploadProgress === 'number' ? att.uploadProgress : 0;
                  const isUploading = att.status === 'processing';
                  const isSaved = att.status === 'done' && Boolean(att.storageUrl);
                  return (
                    <div
                      key={att.id}
                      className="relative overflow-hidden flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl bg-[#1a110c] border border-orange-300/20 text-xs text-orange-50 min-w-[155px] max-w-[230px]"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-orange-500/20 flex items-center justify-center shrink-0">
                          <FileUp className="w-4 h-4 text-amber-300" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[11px] leading-tight">{att.name}</p>
                        <p className="text-[9.5px] text-orange-200/55 truncate">
                          {formatAiFileSize(att.size)} ·{' '}
                          {isUploading ? `Tải lên ${pct}%` : isSaved ? 'Đã lưu' : 'Sẵn sàng'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        aria-label="Xóa tệp đính kèm"
                        className="w-5 h-5 rounded-full hover:bg-white/10 flex items-center justify-center text-orange-200/60 hover:text-white shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      {isUploading && (
                        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                          <div
                            className="h-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300 transition-all duration-150"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div
              className={`rounded-[26px] bg-transparent border min-h-[54px] px-2 py-2 flex items-end gap-1.5 transition-all duration-200 ${
                inputFocused
                  ? 'border-amber-400/75 shadow-[0_0_20px_rgba(249,115,22,0.18)]'
                  : 'border-amber-400/30'
              }`}
            >
              <button
                type="button"
                disabled={isGloballyLocked}
                onClick={() => setToolSheetOpen(true)}
                aria-label="Đính kèm tệp hoặc ảnh"
                className="w-9 h-9 rounded-full hover:bg-white/[0.08] text-orange-100 flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
              >
                <Plus className="w-5 h-5" />
              </button>

              <button
                type="button"
                disabled={isGloballyLocked}
                onClick={() => {
                  setImageGenMode((prev) => !prev);
                  window.requestAnimationFrame(() => textareaRef.current?.focus());
                }}
                aria-label={imageGenMode ? 'Tắt chế độ tạo ảnh AI' : 'Bật chế độ tạo ảnh AI'}
                aria-pressed={imageGenMode}
                title="Tạo ảnh AI"
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all disabled:opacity-40 ${
                  imageGenMode
                    ? 'bg-gradient-to-tr from-red-500 via-orange-500 to-amber-300 text-[#1a0905] shadow-[0_0_14px_rgba(249,115,22,0.45)]'
                    : 'text-orange-200/75 hover:bg-white/[0.08] hover:text-amber-200'
                }`}
              >
                <ImagePlus className="w-[18px] h-[18px]" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                disabled={aiSection === 'chat' && isGloballyLocked}
                value={inputText}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (aiSection === 'tasks') {
                      void handleSendTask();
                    } else {
                      void handleSend();
                    }
                  }
                }}
                placeholder={
                  aiSection === 'tasks'
                    ? displayedTasks.length > 0
                      ? 'Tiếp theo ...'
                      : 'Bạn cần mình lập trình gì nào?'
                    : isGloballyLocked
                      ? `Tạm khóa (${formatCountdownHhMmSs(effectiveRemainingLockMs)})`
                      : imageGenMode
                        ? 'Mô tả hình ảnh bạn muốn tạo...'
                        : 'Hỏi Tami'
                }
                className="flex-1 min-w-0 min-h-[36px] max-h-32 resize-none bg-transparent py-1.5 px-1.5 text-[14.5px] leading-snug text-white placeholder:text-orange-200/45 focus:outline-none disabled:opacity-60"
              />

              <button
                type="button"
                disabled={aiSection === 'chat' && isGloballyLocked}
                onClick={toggleVoiceInput}
                aria-label={isListening ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all disabled:opacity-40 ${
                  isListening
                    ? 'bg-gradient-to-br from-red-500/35 via-orange-500/35 to-amber-400/30 text-amber-200 ring-2 ring-orange-400/55 animate-pulse'
                    : 'text-orange-200/75 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {isStreaming || taskSubmitting ? (
                <button
                  type="button"
                  onClick={handleStopStream}
                  aria-label="Dừng phản hồi"
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.45)]"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : canSend ? (
                <button
                  type="button"
                  onClick={() => {
                    if (aiSection === 'tasks') {
                      void handleSendTask();
                    } else {
                      void handleSend();
                    }
                  }}
                  aria-label={aiSection === 'tasks' ? 'Gửi nhiệm vụ' : 'Gửi tin nhắn'}
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-red-600 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(249,115,22,0.45)] active:scale-95 transition-all"
                >
                  <ArrowUp className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLiveOpen(true)}
                  aria-label="Trò chuyện Live bằng giọng nói"
                  title="Tami Live"
                  className="w-10 h-9 rounded-full bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(249,115,22,0.5)] hover:brightness-110 active:scale-95 transition-all"
                >
                  <TamiLiveWaveIcon size={19} />
                </button>
              )}
            </div>
          </div>
          </footer>
        )}

        {/* New Spring Bottom Tab Bar */}
        <TamiAiBottomTabBar
          activeTab={activeTab}
          onSelectTab={handleSelectBottomTab}
          onMenuAction={handleTabMenuAction}
          isCodeHero={isCodeTabActive}
        />
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={AI_FILE_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Attachment Tool Sheet */}
      <AnimatePresence>
        {toolSheetOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setToolSheetOpen(false)}
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative z-10 w-full max-w-lg rounded-t-3xl bg-[#160e0a] border-t border-orange-300/20 p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] space-y-4 shadow-2xl"
            >
              <div className="w-10 h-1 rounded-full bg-orange-200/25 mx-auto" />
              <div className="grid grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'Tải ảnh',
                    icon: ImageIcon,
                    onClick: () => {
                      setToolSheetOpen(false);
                      imageInputRef.current?.click();
                    },
                  },
                  {
                    label: 'Chụp ảnh',
                    icon: Camera,
                    onClick: () => void startCamera(),
                  },
                  {
                    label: 'Tệp tin',
                    icon: FileUp,
                    onClick: () => {
                      setToolSheetOpen(false);
                      fileInputRef.current?.click();
                    },
                  },
                  {
                    label: 'Tami Cloud',
                    icon: Cloud,
                    onClick: () => {
                      setToolSheetOpen(false);
                      setCloudModalOpen(true);
                    },
                  },
                ].map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.label}
                      type="button"
                      onClick={tool.onClick}
                      className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-white/[0.05] hover:bg-orange-500/18 border border-orange-200/10 transition-colors"
                    >
                      <Icon className="w-5 h-5 text-amber-300" />
                      <span className="text-[11px] font-medium text-orange-50">{tool.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setImageGenMode(true);
                  setToolSheetOpen(false);
                  textareaRef.current?.focus();
                }}
                className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-red-600/20 via-orange-500/20 to-amber-400/20 hover:opacity-95 border border-orange-400/35 flex items-center gap-3 text-left"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0">
                  <ImagePlus className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">Tạo hình ảnh bằng AI</p>
                  <p className="text-xs text-orange-200/65">Tạo ảnh trực tiếp từ mô tả</p>
                </div>
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Camera Modal */}
      <AnimatePresence>
        {cameraOpen && (
          <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[#160e0a] border border-orange-300/25 space-y-3 p-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-sm font-bold text-white">Chụp ảnh gửi Tami AI</span>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {cameraError ? (
                <div className="p-6 text-center text-xs text-red-300">{cameraError}</div>
              ) : (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full aspect-[4/3] object-cover rounded-2xl bg-black"
                />
              )}
              <div className="flex items-center justify-center gap-3 pb-1">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="h-10 px-5 rounded-full bg-white/10 text-xs font-semibold text-white"
                >
                  Hủy
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    onClick={captureCameraPhoto}
                    className="h-10 px-6 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905] text-xs font-bold"
                  >
                    Chụp & đính kèm
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Rename Modal */}
      <AnimatePresence>
        {renameTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !renameSaving && setRenameTarget(null)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm rounded-3xl bg-[#160e0a] border border-orange-300/20 p-5 shadow-2xl space-y-4"
            >
              <h3 className="text-base font-bold text-white">Đổi tên cuộc trò chuyện</h3>
              <input
                type="text"
                autoFocus
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleConfirmRename();
                }}
                maxLength={100}
                placeholder="Nhập tên mới..."
                className="w-full h-11 px-3.5 rounded-2xl bg-white/[0.06] border border-orange-200/15 text-sm text-white placeholder:text-orange-200/40 focus:outline-none focus:border-orange-400"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={renameSaving}
                  onClick={() => setRenameTarget(null)}
                  className="h-10 px-4 rounded-xl bg-white/[0.08] text-xs font-semibold text-orange-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={renameSaving || !renameInput.trim()}
                  onClick={() => void handleConfirmRename()}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-xs font-bold text-[#1a0905] disabled:opacity-50"
                >
                  {renameSaving ? 'Đang lưu...' : 'Lưu tên'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deleteBusy && setDeleteTarget(null)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm rounded-3xl bg-[#160e0a] border border-orange-300/20 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-500/20 text-red-300 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-white">Xác nhận xóa cuộc trò chuyện</h3>
                  <p className="text-xs text-orange-200/65 leading-relaxed">
                    Xóa vĩnh viễn <strong className="text-white">"{deleteTarget.title}"</strong> khỏi lịch sử đồng bộ?
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteTarget(null)}
                  className="h-10 px-4 rounded-xl bg-white/[0.08] text-xs font-semibold text-orange-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleConfirmDelete()}
                  className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50"
                >
                  {deleteBusy ? 'Đang xóa...' : 'Xóa'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Quota Settings Modal */}
      <AnimatePresence>
        {quotaModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setQuotaModalOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-md rounded-3xl bg-[#160e0a] border border-orange-300/25 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-orange-200/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600/30 via-orange-500/30 to-amber-400/25 text-amber-300 flex items-center justify-center">
                    <Settings className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Cài đặt Tami AI</h3>
                    <p className="text-[11px] text-orange-200/55">
                      Giọng đọc ngọt ngào & hạn mức tài khoản
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotaModalOpen(false)}
                  aria-label="Đóng cài đặt"
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
                {/* Sweet Vietnamese Voice Selector */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 px-0.5">
                    <Volume2 className="w-4 h-4 text-amber-300" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-orange-100/80">
                      Giọng đọc văn bản
                    </h4>
                  </div>
                  <div className="space-y-2">
                    {TAMI_TTS_VOICES.map((voice) => {
                      const active = ttsVoice === voice.id;
                      const previewId = `preview_${voice.id}`;
                      const isPreviewLoading = ttsActiveId === previewId && ttsStatus === 'loading';
                      const isPreviewPlaying = ttsActiveId === previewId && ttsStatus === 'playing';
                      return (
                        <div
                          key={voice.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectTtsVoice(voice.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') handleSelectTtsVoice(voice.id);
                          }}
                          className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${
                            active
                              ? 'bg-gradient-to-r from-red-500/18 via-orange-500/16 to-amber-400/12 border-orange-400/45'
                              : 'bg-white/[0.04] border-orange-200/10 hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-semibold text-white">
                                {voice.name}
                              </span>
                              <span className="text-[10.5px] font-medium text-amber-300/90">
                                {voice.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-orange-200/55 leading-snug">
                              {voice.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectTtsVoice(voice.id);
                              void handleToggleSpeak(previewId, voice.sampleText, voice.id);
                            }}
                            className={`h-8 px-2.5 rounded-full shrink-0 inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors ${
                              isPreviewPlaying || isPreviewLoading
                                ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                                : 'bg-white/[0.08] hover:bg-white/[0.15] text-orange-50'
                            }`}
                          >
                            {isPreviewLoading ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isPreviewPlaying ? (
                              <Square className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>{isPreviewPlaying ? 'Dừng' : 'Thử'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="h-px bg-orange-200/10" />

                <div className="space-y-3">
                  <div className="flex items-center justify-between px-0.5">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-orange-100/80">
                        Hạn mức &amp; Gói hiện tại
                      </p>
                      <p className="text-[11px] text-amber-300/90 font-semibold mt-0.5">
                        {entitlements.planName}
                        {entitlements.unlimitedImageUploads ? ' · Tải ảnh không giới hạn' : ''}
                      </p>
                    </div>
                    {entitlements.unlimited ? (
                      <span className="font-mono text-xs font-bold text-amber-300">
                        Không giới hạn
                      </span>
                    ) : (
                      (() => {
                        const eligibleModes = TAMI_AI_MODES.filter(
                          (m) => entitlements.isAdmin || m.id !== 'titanium'
                        );
                        const totalLimit = eligibleModes.reduce(
                          (sum, m) => sum + (quota?.limits[m.id] ?? entitlements.limits[m.id]),
                          0
                        );
                        const totalUsed = eligibleModes.reduce(
                          (sum, m) => sum + (quota?.used[m.id] ?? 0),
                          0
                        );
                        const rawPct = totalLimit > 0 ? (totalUsed / totalLimit) * 100 : 0;
                        const pctLabel =
                          rawPct >= 100
                            ? '100%'
                            : rawPct === 0
                              ? '0%'
                              : rawPct < 10
                                ? `${Math.max(0.1, Number(rawPct.toFixed(1)))}%`
                                : `${Math.round(rawPct)}%`;
                        return (
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              rawPct >= 100 || isGloballyLocked
                                ? 'text-red-300'
                                : 'bg-gradient-to-r from-red-400 via-orange-300 to-amber-200 bg-clip-text text-transparent'
                            }`}
                          >
                            {pctLabel}
                          </span>
                        );
                      })()
                    )}
                  </div>

                  {entitlements.unlimited ? (
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-red-500/15 via-orange-500/15 to-amber-400/15 border border-orange-300/25 space-y-1.5">
                      <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300" />
                      <p className="text-xs text-amber-100 font-medium">
                        {isAdmin
                          ? 'Tài khoản quản trị viên có quyền truy cập toàn bộ mô hình Tự động, Oxygen 6.1, Iron 6.5, Silver 6.7 và Radon 8.0 không giới hạn.'
                          : 'Gói hiện tại mở khóa toàn bộ mô hình và lượt trả lời không giới hạn.'}
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const eligibleModes = TAMI_AI_MODES.filter((m) => m.id !== 'titanium');
                      const totalLimit = eligibleModes.reduce(
                        (sum, m) => sum + (quota?.limits[m.id] ?? entitlements.limits[m.id]),
                        0
                      );
                      const totalUsed = eligibleModes.reduce(
                        (sum, m) => sum + (quota?.used[m.id] ?? 0),
                        0
                      );
                      const rawPct =
                        totalLimit > 0 ? Math.min(100, (totalUsed / totalLimit) * 100) : 0;
                      const barWidth =
                        totalUsed <= 0 ? 0 : Math.min(100, Math.max(2, rawPct));
                      const isLockedOut =
                        isGloballyLocked ||
                        rawPct >= 100 ||
                        (nonHydrogenAvailableCount === 0 && Boolean(quota));

                      return (
                        <div className="p-4 rounded-2xl bg-white/[0.04] border border-orange-200/12 space-y-2.5">
                          <div className="h-3.5 w-full rounded-full bg-black/55 overflow-hidden border border-white/10 p-0.5">
                            <motion.div
                              initial={false}
                              animate={{ width: `${barWidth}%` }}
                              transition={{ duration: 0.45, ease: 'easeOut' }}
                              className="h-full rounded-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300 shadow-[0_0_12px_rgba(249,115,22,0.45)]"
                            />
                          </div>

                          {isGloballyLocked ? (
                            <div className="flex items-center gap-1.5 text-[11.5px] text-red-200">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Tạm khóa hạn mức · mở lại sau{' '}
                                <strong className="font-mono text-amber-200">
                                  {formatCountdownHhMmSs(effectiveRemainingLockMs)}
                                </strong>
                              </span>
                            </div>
                          ) : isLockedOut ? (
                            <p className="text-[11.5px] text-orange-200/85">
                              Các mô hình riêng đang khóa ở gói hiện tại · Chế độ{' '}
                              <strong className="text-white">Tự động</strong> vẫn sẵn sàng.
                            </p>
                          ) : null}
                        </div>
                      );
                    })()
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setQuotaModalOpen(false);
                      setPlanModalOpen(true);
                    }}
                    className="w-full min-h-[42px] px-4 rounded-2xl bg-gradient-to-r from-red-500/20 via-orange-500/20 to-amber-400/20 hover:from-red-500/30 hover:via-orange-500/30 hover:to-amber-400/30 border border-orange-400/35 text-xs font-bold text-amber-100 flex items-center justify-center gap-2 transition-all"
                  >
                    <Crown className="w-4 h-4 text-amber-300" />
                    <span>Xem gói Tami AI &amp; Kích hoạt mã QR</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Locked Model -> Prompt "Bạn có muốn đăng ký gói AI không?" */}
      <AnimatePresence>
        {lockedPromptMode && (
          <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLockedPromptMode(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 6 }}
              className="relative z-10 w-full max-w-sm rounded-[28px] bg-[#160e0a] border border-orange-300/25 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-red-600/30 via-orange-500/30 to-amber-400/25 border border-orange-400/35 text-orange-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-white leading-snug">
                    Bạn có muốn đăng ký gói AI không?
                  </h3>
                  <p className="text-xs text-orange-200/75 leading-relaxed">
                    Mô hình{' '}
                    <strong className="text-white">
                      {TAMI_AI_MODE_MAP[lockedPromptMode].displayName}
                    </strong>{' '}
                    hiện chưa được mở khóa trên tài khoản của bạn ({getLockReasonForModel(lockedPromptMode)}).
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLockedPromptMode(null)}
                  className="min-h-[40px] px-4 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-orange-100 transition-colors"
                >
                  Để sau
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLockedPromptMode(null);
                    setPlanModalOpen(true);
                  }}
                  className="min-h-[40px] px-4 rounded-2xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 text-xs font-bold text-[#1a0905] shadow-lg shadow-orange-950/50 hover:brightness-105 transition-all inline-flex items-center gap-1.5"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Đăng ký gói AI</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AI Subscription Plans & Quick QR Redemption Modal */}
      <AnimatePresence>
        {planModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPlanModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-2xl rounded-[28px] bg-[#160e0a] border border-orange-300/25 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-orange-200/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600/35 via-orange-500/30 to-amber-400/25 text-amber-300 flex items-center justify-center">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Gói nâng cấp Tami AI</h3>
                    <p className="text-[11px] text-orange-200/60">
                      Hiện tại: {entitlements.planName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  aria-label="Đóng"
                  className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[76vh] overflow-y-auto">
                <TamiAiPlanCards
                  selectedPlan={aiPrefs.selectedPlan}
                  onSelectPlan={(planId) => {
                    const next = saveAiPreferences({ selectedPlan: planId });
                    setAiPrefs(next);
                    pushToast(
                      `Đã chọn gói Tami AI ${planId === 'plus' ? 'Plus' : planId === 'pro' ? 'Pro' : 'Ultra'}.`,
                      'success'
                    );
                  }}
                />

                {/* Quick Code / QR Activation Box */}
                <div className="p-4 rounded-3xl bg-white/[0.04] border border-orange-200/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-300" />
                      <span className="text-xs font-bold text-white">
                        Kích hoạt bằng mã hoặc QR
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPlanModalOpen(false);
                        navigate('settings');
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Quét QR bằng Camera / Cài đặt</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={inlineQrCodeInput}
                      onChange={(e) => setInlineQrCodeInput(e.target.value)}
                      placeholder="Dán mã kích hoạt hoặc nội dung QR do Quản trị viên cấp..."
                      className="flex-1 min-h-[42px] px-3.5 rounded-2xl bg-[#0e0805] border border-orange-200/15 text-xs text-white placeholder:text-orange-200/40 focus:outline-none focus:border-orange-400"
                    />
                    <button
                      type="button"
                      disabled={inlineQrBusy || !inlineQrCodeInput.trim()}
                      onClick={() => void handleInlineQrRedeem()}
                      className="min-h-[42px] px-4 rounded-2xl bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905] text-xs font-bold disabled:opacity-50 shrink-0"
                    >
                      {inlineQrBusy ? 'Đang kích hoạt...' : 'Kích hoạt gói'}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Tami Cloud Modal */}
      <AnimatePresence>
        {cloudModalOpen && (
          <div className="fixed inset-0 z-50 bg-[#0c0705]">
            <TamiCloudWorkspace onBackMobile={() => setCloudModalOpen(false)} />
          </div>
        )}
      </AnimatePresence>
      {/* Tami Live Full-Screen Voice + Ephemeral Screen/Camera Vision Overlay */}
      <TamiLiveOverlay
        open={liveOpen}
        firstName={firstName}
        voice={ttsVoice}
        onClose={() => setLiveOpen(false)}
        onToast={pushToast}
      />
    </div>
  );
}
