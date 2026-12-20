import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Atom,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Cloud,
  Copy,
  Download,
  FileUp,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Settings2,
  Share2,
  ShieldAlert,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import {
  formatCountdownHhMmSs,
  TAMI_AI_MODE_MAP,
  TAMI_AI_MODES,
  type TamiAiModeId,
  type TamiAiQuotaSnapshot,
} from '@/lib/shared/tamiAiConfig';
import {
  AI_FILE_ACCEPT,
  formatAiFileSize,
  prepareAiAttachmentsFromFiles,
  type AiAttachmentItem,
} from '@/src/lib/ai/aiClient';
import {
  deleteAiConversation,
  fetchAiConversations,
  fetchTamiAiStatus,
  groupConversationsByDate,
  renameAiConversation,
  saveAiConversation,
  streamTamiAiMessage,
  TITANIUM_ADMIN_ONLY_MESSAGE,
  uploadAiAttachmentToStorage,
  type TamiAiAttachmentMeta,
  type TamiAiConversation,
  type TamiAiConversationMessage,
} from '@/src/lib/ai/tamiAiClient';
import { db } from '@/src/lib/firebase/config';
import { useAppState } from '@/src/context/AppStateContext';
import { Avatar } from '@/src/components/ui/Avatar';
import { TamiAiMarkdown } from '@/src/components/ai/TamiAiMarkdown';
import { AiProviderSettingsSection } from '@/src/components/settings/AiProviderSettingsSection';
import { TamiCloudWorkspace } from '@/src/components/cloud/TamiCloudWorkspace';

interface AiScheduleItem {
  id: string;
  title: string;
  dueAtIso?: string;
  notes?: string;
  status: 'pending' | 'completed';
  createdAtMs: number;
}

function TamiAiEmblem({ size = 56, mode = 'hydrogen' }: { size?: number; mode?: TamiAiModeId }) {
  const modeDef = TAMI_AI_MODE_MAP[mode];
  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 rounded-full blur-2xl opacity-70"
        style={{ background: modeDef.glowRgba }}
      />
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className="relative">
        <defs>
          <linearGradient id={`tamiAiGrad-${mode}`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={modeDef.accentHex} />
            <stop offset="52%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#818CF8" />
          </linearGradient>
        </defs>
        {/* Outer subtle orbital ring */}
        <circle
          cx="32"
          cy="32"
          r="25"
          stroke={`url(#tamiAiGrad-${mode})`}
          strokeWidth="2.4"
          strokeOpacity="0.45"
        />
        {/* Tami hexagonal prism emblem */}
        <path
          d="M32 10L51 21V43L32 54L13 43V21L32 10Z"
          fill={`url(#tamiAiGrad-${mode})`}
          fillOpacity="0.18"
          stroke={`url(#tamiAiGrad-${mode})`}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Inner stylized "T" wave */}
        <path
          d="M22 25H42M32 25V41"
          stroke="#FFFFFF"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <circle cx="32" cy="41" r="2.6" fill={modeDef.accentHex} />
      </svg>
    </div>
  );
}

function ModeIcon({ mode, className = 'w-4 h-4' }: { mode: TamiAiModeId; className?: string }) {
  switch (mode) {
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

function getFollowUpSuggestions(mode: TamiAiModeId, lastAssistantText: string): string[] {
  const lower = lastAssistantText.toLowerCase();
  if (mode === 'titanium' || lower.includes('owasp') || lower.includes('bảo mật') || lower.includes('lỗ hổng')) {
    return [
      'Lập checklist khắc phục theo mức độ ưu tiên',
      'Viết ví dụ cấu hình hardening an toàn',
      'Hướng dẫn kiểm thử xác minh sau khi vá lỗi',
    ];
  }
  if (mode === 'neon' || lower.includes('```')) {
    return [
      'Tối ưu hiệu năng và xử lý edge case cho đoạn code này',
      'Viết unit test kiểm tra các trường hợp quan trọng',
      'Giải thích chi tiết luồng hoạt động từng bước',
    ];
  }
  if (mode === 'carbon') {
    return [
      'Phân tích rủi ro mở rộng tải và điểm nghẽn',
      'Đề xuất lộ trình triển khai theo từng giai đoạn',
      'So sánh phương án kiến trúc thay thế ngắn gọn',
    ];
  }
  return [
    'Tóm tắt lại thành 3 gạch đầu dòng ngắn gọn',
    'Cho thêm ví dụ thực tế dễ áp dụng',
    'Đề xuất bước tiếp theo cụ thể cho tôi',
  ];
}

export function TamiAiPage() {
  const { currentUser, navigate, pushToast } = useAppState();

  // Mode & Quota state
  const [activeMode, setActiveMode] = useState<TamiAiModeId>('hydrogen');
  const [quota, setQuota] = useState<TamiAiQuotaSnapshot | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState<number>(0);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [isAdmin, setIsAdmin] = useState(false);
  const [backendReady, setBackendReady] = useState<boolean>(true);
  const [statusLoading, setStatusLoading] = useState(true);

  // Navigation & View state
  const [activeTab, setActiveTab] = useState<'chat' | 'tasks'>('chat');
  const [tasksInnerTab, setTasksInnerTab] = useState<'history' | 'scheduled'>('history');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [sidebarCollapsedDesktop, setSidebarCollapsedDesktop] = useState(false);
  const [modeDropdownOpen, setModeDropdownOpen] = useState(false);
  const [toolSheetOpen, setToolSheetOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [adminSettingsOpen, setAdminSettingsOpen] = useState(false);

  // Chat state
  const [conversations, setConversations] = useState<TamiAiConversation[]>([]);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TamiAiConversation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TamiAiConversationMessage[]>([]);
  const [schedules, setSchedules] = useState<AiScheduleItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<AiAttachmentItem[]>([]);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatusLabel, setStreamingStatusLabel] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);

  // Voice dictation (Web Speech API)
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Camera capture modal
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

  const currentModeDef = TAMI_AI_MODE_MAP[activeMode];

  const firstName = useMemo(() => {
    const full = (currentUser?.displayName || '').trim();
    if (!full) return 'bạn';
    const parts = full.split(/\s+/);
    return parts[parts.length - 1] || full;
  }, [currentUser?.displayName]);

  // Compute real-time server-synced Titanium lock countdown
  const effectiveRemainingLockMs = useMemo(() => {
    if (!quota?.locked || !quota.unlockAtMs) return 0;
    const syncedNow = nowTickMs + serverClockOffsetMs;
    return Math.max(0, quota.unlockAtMs - syncedNow);
  }, [quota, nowTickMs, serverClockOffsetMs]);

  const isGloballyLocked = Boolean(quota?.locked && effectiveRemainingLockMs > 0);

  const activeModeRemaining = useMemo(() => {
    if (!quota) return currentModeDef.quotaLimit;
    return quota.remaining[activeMode] ?? currentModeDef.quotaLimit;
  }, [quota, activeMode, currentModeDef.quotaLimit]);

  const selectModeSafe = useCallback(
    (modeId: TamiAiModeId, adminOverride?: boolean): boolean => {
      const allowedAdmin = typeof adminOverride === 'boolean' ? adminOverride : isAdmin;
      if (modeId === 'titanium' && !allowedAdmin) {
        pushToast(TITANIUM_ADMIN_ONLY_MESSAGE, 'info');
        return false;
      }
      setActiveMode(modeId);
      return true;
    },
    [isAdmin, pushToast]
  );

  const refreshStatus = useCallback(async () => {
    const res = await fetchTamiAiStatus();
    if (res.ok) {
      const nextAdmin = Boolean(res.data.isAdmin);
      const nextReady = Boolean(res.data.ready);
      setQuota(res.data.quota);
      setServerClockOffsetMs(res.data.quota.serverTimeMs - Date.now());
      setIsAdmin(nextAdmin);
      setBackendReady(nextReady);
      if (!nextAdmin) {
        setActiveMode((prev) => (prev === 'titanium' ? 'hydrogen' : prev));
      }
      window.dispatchEvent(
        new CustomEvent('tami-ai-status-updated', {
          detail: { isAdmin: nextAdmin, ready: nextReady },
        })
      );
    }
    setStatusLoading(false);
  }, []);

  const refreshConversations = useCallback(async () => {
    const list = await fetchAiConversations();
    setConversations(list);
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

  // Apply pending mode handoff from the dedicated Tami AI bar below the Dock
  useEffect(() => {
    if (statusLoading) return;
    try {
      const pending = window.sessionStorage.getItem('tami_ai_pending_mode') as TamiAiModeId | null;
      if (pending && TAMI_AI_MODE_MAP[pending]) {
        window.sessionStorage.removeItem('tami_ai_pending_mode');
        selectModeSafe(pending);
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }, [statusLoading, selectModeSafe]);

  useEffect(() => {
    const onSelectModeEvent = (ev: Event) => {
      const mode = (ev as CustomEvent<TamiAiModeId>).detail;
      if (mode && TAMI_AI_MODE_MAP[mode]) {
        selectModeSafe(mode);
      }
    };
    window.addEventListener('tami-ai-select-mode', onSelectModeEvent);
    return () => window.removeEventListener('tami-ai-select-mode', onSelectModeEvent);
  }, [selectModeSafe]);

  // 1-second timer only when Titanium lock is active; auto-unlock & reset at 00:00:00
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

  // Close mode dropdown on outside click
  useEffect(() => {
    if (!modeDropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (modeDropdownRef.current && !modeDropdownRef.current.contains(e.target as Node)) {
        setModeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [modeDropdownOpen]);

  // Auto-scroll on new messages / streaming chunks
  useEffect(() => {
    if (activeTab === 'chat' && messages.length > 0) {
      scrollEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth', block: 'end' });
    }
  }, [messages, isStreaming, activeTab]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [inputText]);

  // Cleanup camera stream & speech recognition on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop?.();
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const persistConversation = useCallback(
    async (convId: string | null, nextMessages: TamiAiConversationMessage[], mode: TamiAiModeId) => {
      if (nextMessages.length === 0) return null;
      const firstUser = nextMessages.find((m) => m.role === 'user');
      const existing = convId ? conversations.find((c) => c.id === convId) : null;
      const title =
        existing?.title?.trim() ||
        (firstUser?.text || 'Cuộc trò chuyện Tami AI').trim().slice(0, 72);
      const id = convId || `tami_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (!convId) setActiveConvId(id);

      const saved = await saveAiConversation({
        id,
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

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingStatusLabel(null);
    setActiveConvId(null);
    setMessages([]);
    setAttachments([]);
    setImageGenMode(false);
    setActiveTab('chat');
    setSidebarOpenMobile(false);
  }, []);

  const handleOpenConversation = useCallback(
    (conv: TamiAiConversation) => {
      abortRef.current?.abort();
      setIsStreaming(false);
      setStreamingStatusLabel(null);
      setActiveConvId(conv.id);
      if (conv.mode === 'titanium' && !isAdmin) {
        setActiveMode('hydrogen');
      } else {
        setActiveMode(conv.mode);
      }
      setMessages(
        (conv.messages || []).map((m) => ({
          ...m,
          status: 'done',
        }))
      );
      setActiveTab('chat');
      setSidebarOpenMobile(false);
    },
    [isAdmin]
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
        prev.map((c) => (c.id === updated.id ? { ...c, title: updated.title, updatedAtMs: updated.updatedAtMs } : c))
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

  const handleConfirmDeleteConversation = useCallback(async () => {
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

  const handleAddFiles = useCallback(
    async (files: FileList | null, fromCamera = false) => {
      if (!files || files.length === 0) return;
      const { items, errors } = await prepareAiAttachmentsFromFiles(files, {
        existingCount: attachments.length,
        fromCamera,
      });
      if (errors.length > 0) {
        pushToast(errors[0], 'error');
      }
      if (items.length > 0) {
        setAttachments((prev) => [...prev, ...items]);
        // Upload to user-isolated Firebase Storage right away with real progress bar
        if (currentUser?.id) {
          const targetConvId =
            activeConvId || `tami_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          if (!activeConvId) {
            setActiveConvId(targetConvId);
          }
          setUploadingCount((c) => c + items.length);
          for (const item of items) {
            void (async () => {
              setAttachments((prev) =>
                prev.map((a) =>
                  a.id === item.id ? { ...a, status: 'processing', uploadProgress: 4 } : a
                )
              );
              const uploaded = await uploadAiAttachmentToStorage(
                item,
                currentUser.id,
                targetConvId,
                (pct) => {
                  setAttachments((prev) =>
                    prev.map((a) =>
                      a.id === item.id ? { ...a, uploadProgress: pct } : a
                    )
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
                      : {
                          ...a,
                          uploadProgress: 0,
                          status: 'ready',
                        }
                    : a
                )
              );
              setUploadingCount((c) => Math.max(0, c - 1));
            })();
          }
        }
      }
    },
    [attachments.length, activeConvId, currentUser?.id, pushToast]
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
      setCameraError('Không thể truy cập camera. Vui lòng cấp quyền máy ảnh trong trình duyệt.');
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
      pushToast('Trình duyệt hiện tại chưa hỗ trợ nhập liệu giọng nói trực tiếp.', 'info');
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
        const merged = [baseText, transcript.trim()].filter(Boolean).join(' ');
        setInputText(merged);
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      pushToast('Không thể khởi động microphone.', 'error');
    }
  }, [inputText, isListening, pushToast]);

  const handleStopStream = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingStatusLabel(null);
    setMessages((prev) =>
      prev.map((m) => (m.status === 'streaming' ? { ...m, status: 'done' } : m))
    );
  }, []);

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      const rawPrompt = (overridePrompt ?? inputText).trim();
      if ((!rawPrompt && attachments.length === 0) || isStreaming) return;

      if (uploadingCount > 0) {
        pushToast('Đang tải tệp đính kèm lên máy chủ, vui lòng chờ giây lát...', 'info');
        return;
      }

      if (activeMode === 'titanium' && !isAdmin) {
        pushToast(TITANIUM_ADMIN_ONLY_MESSAGE, 'info');
        setActiveMode('hydrogen');
        return;
      }

      if (isGloballyLocked) {
        pushToast(
          `Tami AI đã đạt giới hạn sử dụng. Hệ thống sẽ mở khóa sau ${formatCountdownHhMmSs(effectiveRemainingLockMs)}.`,
          'error'
        );
        return;
      }

      if (quota && quota.remaining[activeMode] <= 0) {
        pushToast(`Bạn đã dùng hết lượt của ${currentModeDef.displayName}.`, 'error');
        return;
      }

      // Stop dictation if active
      if (isListening) {
        recognitionRef.current?.stop?.();
        setIsListening(false);
      }

      const modeToSend = activeMode;
      const currentAttachments = attachments;
      const shouldGenerateImage = imageGenMode;
      const historyForApi = messages
        .filter((m) => m.status !== 'error' && m.text.trim())
        .slice(-14)
        .map((m) => ({ role: m.role, text: m.text }));

      const convIdForTurn =
        activeConvId || `tami_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (!activeConvId) setActiveConvId(convIdForTurn);

      const userMsgId = `u_${Date.now()}`;
      const assistantMsgId = `a_${Date.now() + 1}`;
      const now = Date.now();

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
      };

      const nextBaseMessages = [...messages, userMsg];
      setMessages([...nextBaseMessages, placeholderAssistant]);
      setActiveTab('chat');
      setInputText('');
      setAttachments([]);
      setImageGenMode(false);
      setIsStreaming(true);
      setStreamingStatusLabel(shouldGenerateImage ? 'Đang tạo hình ảnh...' : 'Đang xử lý...');

      const controller = new AbortController();
      abortRef.current = controller;

      let accumulatedText = '';
      let receivedImageUrl: string | undefined;

      await streamTamiAiMessage(
        {
          mode: modeToSend,
          prompt: rawPrompt || 'Hãy phân tích nội dung đính kèm.',
          history: historyForApi,
          attachments: currentAttachments,
          generateImage: shouldGenerateImage,
        },
        {
          onStatus: (label) => setStreamingStatusLabel(label),
          onDelta: (chunk) => {
            accumulatedText += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, text: accumulatedText } : m
              )
            );
          },
          onImage: (url) => {
            receivedImageUrl = url;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, imageUrl: url } : m))
            );
          },
          onQuota: (nextQuota) => {
            setQuota(nextQuota);
            setServerClockOffsetMs(nextQuota.serverTimeMs - Date.now());
          },
          onDone: (done) => {
            const finalText = done.text || accumulatedText;
            const finalImage = done.imageUrl || receivedImageUrl;
            const report = done.attachmentReport;
            if (done.quota) {
              setQuota(done.quota);
              setServerClockOffsetMs(done.quota.serverTimeMs - Date.now());
            }
            setBackendReady(true);
            setIsStreaming(false);
            setStreamingStatusLabel(null);

            const enrichedUserMsg: TamiAiConversationMessage = report && report.length > 0
              ? {
                  ...userMsg,
                  attachmentsSummary: (userMsg.attachmentsSummary || []).map((att) => {
                    const matched = report.find((r) => r.name === att.name);
                    return matched ? { ...att, extractStatus: matched.status } : att;
                  }),
                }
              : userMsg;

            const completedAssistant: TamiAiConversationMessage = {
              ...placeholderAssistant,
              text: finalText,
              imageUrl: finalImage,
              attachmentReport: report,
              status: 'done',
            };
            const finalMessages = [...messages, enrichedUserMsg, completedAssistant];
            setMessages(finalMessages);
            void persistConversation(convIdForTurn, finalMessages, modeToSend);
          },
          onError: (err) => {
            if (err.quota) {
              setQuota(err.quota);
              setServerClockOffsetMs(err.quota.serverTimeMs - Date.now());
            }
            if (err.code === 'TITANIUM_ADMIN_ONLY') {
              setActiveMode('hydrogen');
              pushToast(TITANIUM_ADMIN_ONLY_MESSAGE, 'info');
            }
            if (err.code === 'NO_PROVIDER_CONFIGURED') {
              setBackendReady(false);
            }
            setIsStreaming(false);
            setStreamingStatusLabel(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: err.message,
                      attachmentReport: err.attachmentReport,
                      status: 'error',
                    }
                  : m
              )
            );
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
      isGloballyLocked,
      effectiveRemainingLockMs,
      quota,
      activeMode,
      currentModeDef.displayName,
      isListening,
      imageGenMode,
      messages,
      persistConversation,
      activeConvId,
      pushToast,
    ]
  );

  const handleCopyMessage = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      window.setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // Ignore
    }
  }, []);

  const handleShareMessage = useCallback(
    async (text: string) => {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Tami AI', text });
          return;
        } catch {
          // User cancelled share
        }
      }
      await navigator.clipboard.writeText(text).catch(() => {});
      pushToast('Đã sao chép nội dung để chia sẻ.', 'success');
    },
    [pushToast]
  );

  const handleFeedback = useCallback((id: string, value: 'up' | 'down') => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, feedback: m.feedback === value ? null : value } : m))
    );
  }, []);

  const canSend =
    (inputText.trim().length > 0 || attachments.length > 0) &&
    !isGloballyLocked &&
    uploadingCount === 0;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#070b15] text-slate-100 border-r border-white/[0.07]">
      <div className="p-3.5 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <TamiAiEmblem size={28} mode={activeMode} />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white leading-tight truncate">Tami AI</p>
            <p className="text-[10.5px] text-slate-400 truncate">Trợ lý thông minh Tami Chat</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpenMobile(false)}
          className="lg:hidden w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-slate-300"
          aria-label="Đóng thanh bên"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2">
        <button
          type="button"
          onClick={handleNewChat}
          className="w-full min-h-[42px] px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-semibold flex items-center gap-2.5 transition-colors"
        >
          <SquarePen className="w-4 h-4 shrink-0" />
          <span>Cuộc trò chuyện mới</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('chat')}
          className="w-full min-h-[40px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-slate-300 text-xs font-medium flex items-center gap-2.5 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Quay lại Tami Chat</span>
        </button>
      </div>

      <div className="px-3 pt-2 pb-1">
        <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 px-1 mb-1.5">
          Chế độ hoạt động
        </p>
        <div className="space-y-1">
          {TAMI_AI_MODES.map((m) => {
            const active = activeMode === m.id;
            const lockedForUser = m.id === 'titanium' && !isAdmin;
            const rem = quota?.remaining[m.id] ?? m.quotaLimit;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isGloballyLocked}
                aria-disabled={lockedForUser || undefined}
                onClick={() => {
                  if (selectModeSafe(m.id)) {
                    setSidebarOpenMobile(false);
                  }
                }}
                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50 ${
                  lockedForUser
                    ? 'opacity-60 text-slate-400 hover:bg-white/[0.04]'
                    : active
                      ? 'bg-white/[0.09] text-white'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span style={{ color: lockedForUser ? '#94a3b8' : m.accentHex }}>
                    <ModeIcon mode={m.id} className="w-3.5 h-3.5 shrink-0" />
                  </span>
                  <span className="text-xs font-medium truncate">{m.shortName}</span>
                  {lockedForUser && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                </span>
                <span className="font-mono text-[10.5px] text-slate-500 shrink-0">
                  {lockedForUser ? 'Admin' : rem.toLocaleString('vi-VN')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col px-3 pt-3">
        <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 px-1 mb-1.5">
          Lịch sử trò chuyện
        </p>
        <div className="relative mb-2">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={historySearchQuery}
            onChange={(e) => setHistorySearchQuery(e.target.value)}
            placeholder="Tìm cuộc trò chuyện..."
            className="w-full h-8 pl-8 pr-7 rounded-xl bg-white/[0.05] border border-white/[0.08] text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
          />
          {historySearchQuery && (
            <button
              type="button"
              onClick={() => setHistorySearchQuery('')}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-3">
          {groupedConversations.length === 0 ? (
            <p className="text-xs text-slate-500 px-1.5 py-2">
              {historySearchQuery.trim()
                ? 'Không tìm thấy cuộc trò chuyện phù hợp.'
                : 'Chưa có lịch sử trò chuyện.'}
            </p>
          ) : (
            groupedConversations.map((group) => (
              <div key={group.key} className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1.5">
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
                          ? 'bg-white/[0.09] text-white'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{conv.title}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {TAMI_AI_MODE_MAP[conv.mode]?.shortName || 'Hydrogen'} · {formatRelativeTimeVi(conv.updatedAtMs)}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => openRenameDialog(conv, e)}
                          aria-label="Đổi tên cuộc trò chuyện"
                          className="w-6 h-6 rounded-lg hover:bg-sky-500/20 text-slate-500 hover:text-sky-300 flex items-center justify-center transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => requestDeleteConversation(conv, e)}
                          aria-label="Xóa cuộc trò chuyện"
                          className="w-6 h-6 rounded-lg hover:bg-red-500/20 text-slate-500 hover:text-red-400 flex items-center justify-center transition-colors"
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

      {isAdmin && (
        <div className="p-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              setSidebarOpenMobile(false);
              setAdminSettingsOpen(true);
            }}
            className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-sky-300 flex items-center gap-2 transition-colors"
          >
            <Settings2 className="w-4 h-4 shrink-0" />
            <span>Quản trị kết nối API</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="relative h-[100dvh] w-full flex overflow-hidden bg-[#06080f] text-slate-100">
      {/* Ambient Midnight Glow Backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -bottom-32 left-1/2 -translate-x-1/2 w-[110vw] max-w-[960px] h-[52vh] rounded-full blur-[110px] opacity-45 transition-all duration-700"
          style={{
            background: isGloballyLocked
              ? 'radial-gradient(ellipse at center, rgba(239,68,68,0.45), rgba(30,58,138,0.18), transparent 72%)'
              : isStreaming
                ? 'radial-gradient(ellipse at center, rgba(34,197,94,0.28), rgba(59,130,246,0.34), transparent 72%)'
                : `radial-gradient(ellipse at center, ${currentModeDef.glowRgba}, rgba(37,99,235,0.24), transparent 72%)`,
          }}
        />
        <div className="absolute top-0 left-1/4 w-[420px] h-[240px] rounded-full bg-indigo-950/35 blur-[90px]" />
      </div>

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex shrink-0 flex-col transition-all duration-300 z-20 ${
          sidebarCollapsedDesktop ? 'w-0 overflow-hidden opacity-0' : 'w-[272px]'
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
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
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

      {/* Main Chat / Tasks Column */}
      <div className="relative flex-1 min-w-0 flex flex-col h-full z-10">
        {/* Top Bar */}
        <header className="shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 bg-[#06080f]/60 backdrop-blur-xl border-b border-white/[0.05]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setSidebarCollapsedDesktop((v) => !v);
                } else {
                  setSidebarOpenMobile(true);
                }
              }}
              aria-label="Mở menu lịch sử"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-200 transition-colors shrink-0"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>

            {/* Mode Selector Dropdown */}
            <div ref={modeDropdownRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => setModeDropdownOpen((v) => !v)}
                className="min-h-[40px] pl-3 pr-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] flex items-center gap-2 max-w-[205px] sm:max-w-none transition-colors"
              >
                <span style={{ color: currentModeDef.accentHex }} className="shrink-0">
                  <ModeIcon mode={activeMode} className="w-4 h-4" />
                </span>
                <span className="text-[13.5px] font-semibold text-white truncate">
                  {currentModeDef.displayName}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                    modeDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {modeDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                    className="absolute left-0 mt-2 w-[310px] sm:w-[340px] rounded-3xl bg-[#0e1424]/95 backdrop-blur-2xl border border-white/12 shadow-2xl shadow-black/70 p-2 z-50"
                  >
                    <p className="px-3 pt-1.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Chọn chế độ Tami AI
                    </p>
                    <div className="space-y-1">
                      {TAMI_AI_MODES.map((m) => {
                        const selected = m.id === activeMode;
                        const lockedForUser = m.id === 'titanium' && !isAdmin;
                        const remaining = quota?.remaining[m.id] ?? m.quotaLimit;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={isGloballyLocked}
                            aria-disabled={lockedForUser || undefined}
                            onClick={() => {
                              if (selectModeSafe(m.id)) {
                                setModeDropdownOpen(false);
                              }
                            }}
                            className={`w-full px-3 py-2.5 rounded-2xl text-left flex items-start gap-3 transition-colors disabled:opacity-50 ${
                              lockedForUser
                                ? 'opacity-65 hover:bg-white/[0.04] border border-transparent'
                                : selected
                                  ? 'bg-white/[0.1] border border-white/15'
                                  : 'hover:bg-white/[0.05] border border-transparent'
                            }`}
                          >
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                              style={{
                                background: lockedForUser ? 'rgba(148,163,184,0.14)' : m.glowRgba,
                                color: lockedForUser ? '#94a3b8' : m.accentHex,
                              }}
                            >
                              {lockedForUser ? (
                                <Lock className="w-4 h-4" />
                              ) : (
                                <ModeIcon mode={m.id} className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-semibold text-white truncate flex items-center gap-1.5">
                                  <span>{m.displayName}</span>
                                  {lockedForUser && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                                </span>
                                {selected && !lockedForUser && (
                                  <Check className="w-4 h-4 text-sky-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                                {lockedForUser ? (
                                  <span>Chỉ dành cho quản trị viên</span>
                                ) : (
                                  <>
                                    {m.subtitle} ·{' '}
                                    <span className="font-mono text-slate-300">
                                      {remaining.toLocaleString('vi-VN')}/{m.quotaLimit.toLocaleString('vi-VN')}
                                    </span>
                                  </>
                                )}
                              </p>
                              {m.id === 'titanium' && !lockedForUser && (
                                <p className="text-[10.5px] text-cyan-300/90 mt-1">
                                  1 lượt duy nhất · Khóa toàn bộ 5 chế độ trong 5 giờ
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setAdminSettingsOpen(true)}
                aria-label="Quản trị kết nối API"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-sky-300 transition-colors"
              >
                <Settings2 className="w-[18px] h-[18px]" />
              </button>
            )}
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Cuộc trò chuyện mới"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-200 transition-colors"
            >
              <SquarePen className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label="Hồ sơ cá nhân"
              className="rounded-full ring-1 ring-white/15 hover:ring-sky-400/50 transition-all"
            >
              <Avatar
                src={currentUser?.avatarUrl}
                name={currentUser?.displayName || currentUser?.name || 'Tami'}
                size="sm"
              />
            </button>
          </div>
        </header>

        {/* Live Quota / Lockout Status Strip */}
        <div className="shrink-0 px-3 sm:px-5 py-1.5 flex items-center justify-center">
          {isGloballyLocked ? (
            <div className="w-full max-w-2xl px-4 py-2 rounded-2xl bg-red-500/15 border border-red-400/35 text-red-200 text-xs font-medium flex items-center justify-center gap-2 text-center">
              <Lock className="w-3.5 h-3.5 shrink-0 text-red-400" />
              <span>
                Tami AI đã đạt giới hạn sử dụng. Hệ thống sẽ mở khóa sau{' '}
                <strong className="font-mono text-white">
                  {formatCountdownHhMmSs(effectiveRemainingLockMs)}
                </strong>
                .
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 text-[11.5px] text-slate-400">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: currentModeDef.accentHex }}
              />
              <span>
                {currentModeDef.shortName}:{' '}
                <strong className="font-mono text-slate-200">
                  {activeModeRemaining.toLocaleString('vi-VN')}
                </strong>
                /{currentModeDef.quotaLimit.toLocaleString('vi-VN')} lượt
              </span>
              {activeMode === 'titanium' && (
                <span className="text-cyan-300/90 hidden sm:inline">
                  · Dùng 1 lượt sẽ khóa hệ thống 5 giờ
                </span>
              )}
            </div>
          )}
        </div>

        {/* Unconfigured Provider Honest Banner */}
        {!statusLoading && !backendReady && (
          <div className="shrink-0 px-3 sm:px-5 pb-2 flex justify-center">
            <div className="w-full max-w-2xl px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Hệ thống Tami AI chưa được kết nối nhà cung cấp AI.{' '}
                  {isAdmin
                    ? 'Vui lòng cấu hình khóa API để kích hoạt.'
                    : 'Vui lòng liên hệ quản trị viên để kích hoạt.'}
                </span>
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminSettingsOpen(true)}
                  className="px-3 py-1 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 font-semibold"
                >
                  Cấu hình ngay
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Scroll Area */}
        <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pb-4">
          {activeTab === 'tasks' ? (
            /* VIDEO-INSPIRED ACTIVITY VIEW (Nhiệm vụ | Theo lịch) */
            <div className="max-w-2xl mx-auto pt-4 pb-6 space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-white">Hoạt động</h1>
                <div className="inline-flex p-1 rounded-full bg-white/[0.06] border border-white/10">
                  <button
                    type="button"
                    onClick={() => setTasksInnerTab('history')}
                    className={`min-h-[34px] px-4 rounded-full text-xs font-semibold transition-colors ${
                      tasksInnerTab === 'history'
                        ? 'bg-white text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Nhiệm vụ
                  </button>
                  <button
                    type="button"
                    onClick={() => setTasksInnerTab('scheduled')}
                    className={`min-h-[34px] px-4 rounded-full text-xs font-semibold transition-colors ${
                      tasksInnerTab === 'scheduled'
                        ? 'bg-white text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Theo lịch
                  </button>
                </div>
              </div>

              {tasksInnerTab === 'history' ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Nhật ký trò chuyện & tác vụ
                    </p>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={historySearchQuery}
                        onChange={(e) => setHistorySearchQuery(e.target.value)}
                        placeholder="Tìm kiếm lịch sử..."
                        className="w-full h-9 pl-8 pr-7 rounded-full bg-white/[0.06] border border-white/[0.1] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
                      />
                      {historySearchQuery && (
                        <button
                          type="button"
                          onClick={() => setHistorySearchQuery('')}
                          aria-label="Xóa từ khóa tìm kiếm"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {groupedConversations.length === 0 ? (
                    <div className="p-8 rounded-3xl bg-white/[0.03] border border-white/[0.07] text-center space-y-2">
                      <MessageSquare className="w-7 h-7 text-slate-500 mx-auto" />
                      <p className="text-sm font-medium text-slate-300">
                        {historySearchQuery.trim()
                          ? 'Không tìm thấy cuộc trò chuyện nào'
                          : 'Chưa có hoạt động nào'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {historySearchQuery.trim()
                          ? 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm.'
                          : 'Bắt đầu một cuộc trò chuyện mới để lưu lịch sử đồng bộ đa thiết bị.'}
                      </p>
                    </div>
                  ) : (
                    groupedConversations.map((group) => (
                      <div key={group.key} className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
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
                            className="w-full text-left p-4 rounded-3xl bg-[#101625]/90 hover:bg-[#151d31] border border-white/[0.08] flex items-start gap-3.5 transition-colors cursor-pointer"
                          >
                            <div className="mt-0.5 shrink-0">
                              {conv.status === 'completed' ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                              ) : (
                                <Circle className="w-5 h-5 text-slate-500" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-sm font-semibold text-white line-clamp-2">
                                {conv.title}
                              </p>
                              <p className="text-xs text-slate-400 line-clamp-1">{conv.previewText}</p>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                                <span style={{ color: TAMI_AI_MODE_MAP[conv.mode]?.accentHex }}>
                                  {TAMI_AI_MODE_MAP[conv.mode]?.displayName || 'Tami AI'}
                                </span>
                                <span>·</span>
                                <span>{formatRelativeTimeVi(conv.updatedAtMs)}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => openRenameDialog(conv, e)}
                                aria-label="Đổi tên cuộc trò chuyện"
                                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-sky-500/20 text-slate-400 hover:text-sky-300 flex items-center justify-center transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => requestDeleteConversation(conv, e)}
                                aria-label="Xóa cuộc trò chuyện"
                                className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-red-500/20 text-slate-400 hover:text-red-400 flex items-center justify-center transition-colors"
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
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Lời nhắc & lịch trình
                  </p>
                  {schedules.length === 0 ? (
                    <div className="p-8 rounded-3xl bg-white/[0.03] border border-white/[0.07] text-center space-y-2">
                      <Calendar className="w-7 h-7 text-slate-500 mx-auto" />
                      <p className="text-sm font-medium text-slate-300">Chưa có lịch trình nào</p>
                      <p className="text-xs text-slate-500">
                        Các lời nhắc bạn tạo trong Tami Chat sẽ tự động hiển thị tại đây.
                      </p>
                    </div>
                  ) : (
                    schedules.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-3xl bg-[#101625]/90 border border-white/[0.08] flex items-start gap-3.5"
                      >
                        {item.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Clock className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-semibold text-white">{item.title}</p>
                          {item.notes && (
                            <p className="text-xs text-slate-400 leading-relaxed">{item.notes}</p>
                          )}
                          <p className="text-[11px] text-slate-500">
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
          ) : messages.length === 0 ? (
            /* HERO EMPTY STATE */
            <div className="min-h-full max-w-2xl mx-auto flex flex-col items-center justify-center text-center py-8 gap-6">
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45 }}
              >
                <TamiAiEmblem size={64} mode={activeMode} />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.08 }}
                className="space-y-2"
              >
                <h1 className="text-[26px] sm:text-3xl font-semibold tracking-tight text-white leading-tight">
                  Chào {firstName}, Tami AI sẵn sàng!
                </h1>
                <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                  {currentModeDef.description}
                </p>
              </motion.div>

              {/* Compact Starter Chips */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.14 }}
                className="flex flex-wrap items-center justify-center gap-2 max-w-xl"
              >
                {currentModeDef.samplePrompts.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={isGloballyLocked}
                    onClick={() => void handleSend(sample)}
                    className="min-h-[42px] px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[13px] font-medium text-slate-100 transition-colors disabled:opacity-45"
                  >
                    {sample}
                  </button>
                ))}
              </motion.div>
            </div>
          ) : (
            /* STREAMING CONVERSATION LIST */
            <div className="max-w-3xl mx-auto pt-4 pb-6 space-y-6">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant =
                  !isUser && idx === messages.length - 1 && msg.status === 'done' && !isStreaming;

                if (isUser) {
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex flex-col items-end gap-2"
                    >
                      {msg.attachmentsSummary && msg.attachmentsSummary.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2 max-w-[85%]">
                          {msg.attachmentsSummary.map((att, aIdx) => {
                            const imageSrc = att.url || att.previewUrl;
                            if (att.kind === 'image' && imageSrc) {
                              return (
                                <a
                                  key={att.id || aIdx}
                                  href={imageSrc}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="group relative block overflow-hidden rounded-2xl border border-white/15 bg-black/30"
                                >
                                  <img
                                    src={imageSrc}
                                    alt={att.name}
                                    className="w-28 h-28 object-cover transition-transform group-hover:scale-105"
                                  />
                                  <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/65 text-[9.5px] text-white/90 truncate">
                                    {att.name}
                                  </span>
                                </a>
                              );
                            }
                            const cardContent = (
                              <>
                                <Paperclip className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                <div className="min-w-0 text-left">
                                  <p className="truncate max-w-[170px] font-medium text-slate-100">
                                    {att.name}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    {att.formatLabel || att.kind.toUpperCase()}
                                    {typeof att.size === 'number' ? ` · ${formatAiFileSize(att.size)}` : ''}
                                    {att.extractStatus === 'failed' || att.extractStatus === 'unsupported'
                                      ? ' · Chưa đọc được'
                                      : ''}
                                  </p>
                                </div>
                                {att.url && <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                              </>
                            );
                            return att.url ? (
                              <a
                                key={att.id || aIdx}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs text-slate-200 transition-colors"
                              >
                                {cardContent}
                              </a>
                            ) : (
                              <span
                                key={att.id || aIdx}
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] border border-white/10 text-xs text-slate-200"
                              >
                                {cardContent}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div className="max-w-[84%] sm:max-w-[75%] px-4 py-3 rounded-[22px] rounded-tr-md bg-[#181f32] border border-white/[0.09] text-[14.5px] leading-relaxed text-white whitespace-pre-wrap break-words">
                        {msg.text}
                      </div>
                    </motion.div>
                  );
                }

                const followUps = isLastAssistant
                  ? getFollowUpSuggestions(msg.mode, msg.text)
                  : [];

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="pt-0.5 shrink-0">
                        <TamiAiEmblem size={26} mode={msg.mode} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-3">
                        {msg.status === 'streaming' && !msg.text && (
                          <div className="inline-flex items-center gap-2.5 text-sm text-slate-300 py-1">
                            <span className="flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:-0.2s]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce [animation-delay:-0.1s]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
                            </span>
                            <span className="text-xs text-slate-400">
                              {streamingStatusLabel || 'Tami AI đang suy nghĩ...'}
                            </span>
                          </div>
                        )}

                        {msg.status === 'error' ? (
                          <div className="p-3.5 rounded-2xl bg-red-500/12 border border-red-400/30 text-sm text-red-200 leading-relaxed">
                            {msg.text}
                          </div>
                        ) : (
                          <>
                            {msg.text && <TamiAiMarkdown text={msg.text} />}
                            {msg.attachmentReport &&
                              msg.attachmentReport.some(
                                (r) => r.status === 'failed' || r.status === 'unsupported'
                              ) && (
                                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 space-y-1">
                                  <p className="font-semibold flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span>Một số tệp đính kèm chưa thể đọc đầy đủ:</span>
                                  </p>
                                  <ul className="list-disc pl-5 space-y-0.5 text-amber-100/90">
                                    {msg.attachmentReport
                                      .filter((r) => r.status === 'failed' || r.status === 'unsupported')
                                      .map((r, rIdx) => (
                                        <li key={rIdx}>
                                          <strong>{r.name}</strong>: {r.error || 'Định dạng chưa được hỗ trợ trích xuất.'}
                                        </li>
                                      ))}
                                  </ul>
                                </div>
                              )}
                            {msg.imageUrl && (
                              <div className="pt-1">
                                <img
                                  src={msg.imageUrl}
                                  alt="Hình ảnh được tạo bởi Tami AI"
                                  className="max-w-full sm:max-w-md rounded-3xl border border-white/15 shadow-2xl"
                                />
                              </div>
                            )}
                          </>
                        )}

                        {/* Action Bar */}
                        {msg.status === 'done' && (msg.text || msg.imageUrl) && (
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleFeedback(msg.id, 'up')}
                              aria-label="Hữu ích"
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                                msg.feedback === 'up'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
                              }`}
                            >
                              <ThumbsUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(msg.id, 'down')}
                              aria-label="Chưa hữu ích"
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                                msg.feedback === 'down'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
                              }`}
                            >
                              <ThumbsDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.text)}
                              aria-label="Sao chép"
                              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:bg-white/[0.08] hover:text-white transition-colors"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleShareMessage(msg.text)}
                              aria-label="Chia sẻ"
                              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:bg-white/[0.08] hover:text-white transition-colors"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {/* Follow-up Suggestions */}
                        {followUps.length > 0 && !isGloballyLocked && (
                          <div className="pt-2 space-y-2">
                            <p className="text-xs font-medium text-slate-400">
                              Nếu bạn muốn đi sâu hơn, tôi có thể hỗ trợ:
                            </p>
                            <div className="space-y-1.5">
                              {followUps.map((sug) => (
                                <button
                                  key={sug}
                                  type="button"
                                  onClick={() => void handleSend(sug)}
                                  className="w-full sm:w-auto min-w-[260px] max-w-full px-4 py-2.5 rounded-2xl bg-[#111726]/90 hover:bg-[#192238] border border-white/[0.08] flex items-center justify-between gap-3 text-left text-[13px] font-medium text-slate-100 transition-colors"
                                >
                                  <span className="truncate">{sug}</span>
                                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
              <div ref={scrollEndRef} />
            </div>
          )}
        </main>

        {/* Bottom Dock Area: Segmented Toggle + Pill Composer */}
        <footer className="shrink-0 px-3 sm:px-6 pt-1.5 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] space-y-2.5">
          {/* Segmented Toggle: Chat | Nhiệm vụ */}
          <div className="flex justify-center">
            <div className="inline-flex p-1 rounded-full bg-[#101625]/90 backdrop-blur-xl border border-white/[0.09]">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`min-h-[34px] px-5 rounded-full text-xs font-semibold transition-all ${
                  activeTab === 'chat'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('tasks');
                  void refreshConversations();
                  void refreshSchedules();
                }}
                className={`min-h-[34px] px-5 rounded-full text-xs font-semibold transition-all ${
                  activeTab === 'tasks'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Nhiệm vụ
              </button>
            </div>
          </div>

          {/* Composer Pill */}
          <div className="max-w-3xl mx-auto space-y-2">
            {/* Active Mode/Tool chips */}
            {(attachments.length > 0 || imageGenMode) && (
              <div className="flex flex-wrap items-center gap-2 px-1">
                {imageGenMode && (
                  <button
                    type="button"
                    onClick={() => setImageGenMode(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-xs font-semibold text-indigo-200"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Chế độ tạo ảnh AI</span>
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
                      className="relative overflow-hidden flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-2xl bg-[#131b2f] border border-white/15 text-xs text-slate-100 min-w-[160px] max-w-[240px]"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-9 h-9 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-sky-500/15 flex items-center justify-center shrink-0">
                          <FileUp className="w-4 h-4 text-sky-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate font-medium text-[11.5px] leading-tight">{att.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {formatAiFileSize(att.size)} ·{' '}
                          {isUploading
                            ? `Đang tải lên ${pct}%`
                            : isSaved
                              ? 'Đã lưu'
                              : att.status === 'error'
                                ? 'Lỗi tải lên'
                                : 'Sẵn sàng'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                        aria-label="Xóa tệp đính kèm"
                        className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      {isUploading && (
                        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                          <div
                            className="h-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all duration-150"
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
              className={`relative rounded-[28px] bg-[#101625]/92 backdrop-blur-2xl border transition-all px-2 py-1.5 flex items-end gap-1.5 ${
                inputFocused
                  ? 'border-sky-400/60 shadow-[0_0_28px_rgba(56,189,248,0.22)]'
                  : 'border-white/[0.12] shadow-[0_8px_32px_rgba(0,0,0,0.45)]'
              }`}
            >
              <button
                type="button"
                disabled={isGloballyLocked}
                onClick={() => setToolSheetOpen(true)}
                aria-label="Mở công cụ đính kèm"
                className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-slate-200 flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
              >
                <Plus className="w-5 h-5" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                disabled={isGloballyLocked}
                value={inputText}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  isGloballyLocked
                    ? `Tạm khóa (${formatCountdownHhMmSs(effectiveRemainingLockMs)})`
                    : imageGenMode
                      ? 'Mô tả hình ảnh bạn muốn tạo...'
                      : `Hỏi ${currentModeDef.displayName}...`
                }
                className="flex-1 min-w-0 max-h-32 resize-none bg-transparent py-2 px-1 text-[15px] leading-snug text-white placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
              />

              <button
                type="button"
                disabled={isGloballyLocked}
                onClick={toggleVoiceInput}
                aria-label={isListening ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                  isListening
                    ? 'bg-red-500/25 text-red-300 ring-2 ring-red-400/50 animate-pulse'
                    : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {isListening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStopStream}
                  aria-label="Dừng phản hồi"
                  className="w-10 h-10 rounded-full bg-white text-slate-950 flex items-center justify-center shrink-0 shadow-lg transition-transform active:scale-95"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={() => void handleSend()}
                  aria-label="Gửi tin nhắn"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all ${
                    canSend
                      ? 'bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-500 text-white shadow-[0_0_20px_rgba(59,130,246,0.55)] active:scale-95'
                      : 'bg-white/[0.08] text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <ArrowUp className="w-5 h-5" />
                </button>
              )}
            </div>

            <p className="text-center text-[10.5px] text-slate-500">
              Tami AI có thể mắc sai sót. Hãy kiểm tra lại thông tin quan trọng.
            </p>
          </div>
        </footer>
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

      {/* Slide-Up Tool Bottom Sheet (+ button — REAL working tools only!) */}
      <AnimatePresence>
        {toolSheetOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setToolSheetOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative w-full max-w-lg rounded-t-3xl bg-[#101625] border-t border-white/12 p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] space-y-5 z-10 shadow-2xl"
            >
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />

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
                      className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] transition-colors"
                    >
                      <Icon className="w-5 h-5 text-sky-300" />
                      <span className="text-[11.5px] font-medium text-slate-200">{tool.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                  Công cụ sáng tạo
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setImageGenMode(true);
                    setToolSheetOpen(false);
                    textareaRef.current?.focus();
                  }}
                  className="w-full px-4 py-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] flex items-center gap-3 text-left transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                    <ImagePlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">Tạo hình ảnh bằng AI</p>
                    <p className="text-xs text-slate-400">Tạo ảnh trực tiếp từ mô tả văn bản</p>
                  </div>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Live Camera Capture Modal */}
      <AnimatePresence>
        {cameraOpen && (
          <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl overflow-hidden bg-[#0e1424] border border-white/15 space-y-3 p-3">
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
                  className="min-h-[42px] px-5 rounded-full bg-white/10 text-xs font-semibold text-white"
                >
                  Hủy
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    onClick={captureCameraPhoto}
                    className="min-h-[42px] px-6 rounded-full bg-sky-500 text-slate-950 text-xs font-bold"
                  >
                    Chụp & đính kèm
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Tami Cloud Modal (real existing integration) */}
      <AnimatePresence>
        {cloudModalOpen && (
          <div className="fixed inset-0 z-50 bg-[#06080f]">
            <TamiCloudWorkspace onBackMobile={() => setCloudModalOpen(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Rename Conversation Modal */}
      <AnimatePresence>
        {renameTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !renameSaving && setRenameTarget(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative w-full max-w-sm rounded-3xl bg-[#101625] border border-white/12 p-5 z-10 shadow-2xl space-y-4"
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
                className="w-full h-11 px-3.5 rounded-2xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={renameSaving}
                  onClick={() => setRenameTarget(null)}
                  className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-slate-200"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={renameSaving || !renameInput.trim()}
                  onClick={() => void handleConfirmRename()}
                  className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-bold text-slate-950 disabled:opacity-50"
                >
                  {renameSaving ? 'Đang lưu...' : 'Lưu tên'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Conversation Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deleteBusy && setDeleteTarget(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative w-full max-w-sm rounded-3xl bg-[#101625] border border-white/12 p-5 z-10 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-white">Xác nhận xóa cuộc trò chuyện</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Cuộc trò chuyện <strong className="text-slate-200">"{deleteTarget.title}"</strong> sẽ bị xóa khỏi lịch sử đồng bộ trên mọi thiết bị.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-slate-200"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleConfirmDeleteConversation()}
                  className="min-h-[40px] px-4 rounded-xl bg-red-500 hover:bg-red-400 text-xs font-bold text-white disabled:opacity-50"
                >
                  {deleteBusy ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin AI Provider Settings Modal */}
      <AnimatePresence>
        {adminSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAdminSettingsOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#070b15] border border-white/12 p-4 sm:p-6 z-10 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setAdminSettingsOpen(false)}
                aria-label="Đóng"
                className="sticky top-0 ml-auto mb-2 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white z-20"
              >
                <X className="w-4 h-4" />
              </button>
              <AiProviderSettingsSection
                darkSurface
                showNonAdminMessage
                onStatusChanged={(hasAny) => setBackendReady(hasAny)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
