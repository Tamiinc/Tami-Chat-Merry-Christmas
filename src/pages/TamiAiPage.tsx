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
  History,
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
import { TamiCloudWorkspace } from '@/src/components/cloud/TamiCloudWorkspace';

// Exact logo used in Tami Chat OTP / account lifecycle emails, with local fallback
const TAMI_AI_OTP_LOGO_URL =
  'https://i.ibb.co/Kjq5TcJG/file-00000000730c81faad11af42bd438366.png';
const TAMI_AI_LOGO_FALLBACK = '/assets/tami-logo.png';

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
  glow = false,
}: {
  size?: number;
  glow?: boolean;
}) {
  const pad = Math.max(2, Math.round(size * 0.09));
  return (
    <div
      className="relative shrink-0 select-none flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {glow && (
        <div
          aria-hidden="true"
          className="absolute inset-[-18%] rounded-full blur-2xl opacity-75 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(249,115,22,0.75) 0%, rgba(220,38,38,0.45) 55%, rgba(250,204,21,0.18) 80%, transparent 100%)',
          }}
        />
      )}
      <div
        className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-[#180d09] ring-1 ring-amber-400/55 shadow-md shadow-orange-950/50"
        style={{ padding: pad }}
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
          className="w-full h-full rounded-full object-contain"
          draggable={false}
        />
      </div>
    </div>
  );
}

function ModeIcon({
  mode,
  className = 'w-4 h-4',
}: {
  mode: TamiAiModeId;
  className?: string;
}) {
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
  if (mode === 'titanium' || lower.includes('owasp') || lower.includes('bảo mật')) {
    return [
      'Lập checklist khắc phục theo mức độ ưu tiên',
      'Viết ví dụ cấu hình an toàn hơn',
      'Hướng dẫn kiểm thử sau khi vá lỗi',
    ];
  }
  if (mode === 'neon' || lower.includes('```')) {
    return [
      'Tối ưu hiệu năng và xử lý edge case',
      'Viết unit test cho các luồng quan trọng',
      'Giải thích ngắn gọn cách hoạt động',
    ];
  }
  if (mode === 'carbon') {
    return [
      'Phân tích rủi ro khi mở rộng quy mô',
      'Đề xuất lộ trình triển khai từng bước',
      'So sánh nhanh phương án thay thế',
    ];
  }
  return [
    'Tóm tắt thành 3 ý chính ngắn gọn',
    'Cho thêm ví dụ thực tế dễ hiểu',
    'Đề xuất bước tiếp theo cho tôi',
  ];
}

export function TamiAiPage() {
  const { currentUser, navigate, pushToast } = useAppState();

  // Mode & server quota state
  const [activeMode, setActiveMode] = useState<TamiAiModeId>('hydrogen');
  const [quota, setQuota] = useState<TamiAiQuotaSnapshot | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [isAdmin, setIsAdmin] = useState(false);

  // Navigation & overlays
  const [activeView, setActiveView] = useState<'chat' | 'history'>('chat');
  const [historyInnerTab, setHistoryInnerTab] = useState<'conversations' | 'scheduled'>('conversations');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [sidebarCollapsedDesktop, setSidebarCollapsedDesktop] = useState(false);
  const [modeDropdownOpen, setModeDropdownOpen] = useState(false);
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
  const [schedules, setSchedules] = useState<AiScheduleItem[]>([]);

  // Composer state
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<AiAttachmentItem[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatusLabel, setStreamingStatusLabel] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);

  // Voice dictation & camera
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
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
    const full = (currentUser?.displayName || currentUser?.name || '').trim();
    if (!full) return 'bạn';
    const parts = full.split(/\s+/);
    return parts[parts.length - 1] || full;
  }, [currentUser?.displayName, currentUser?.name]);

  const effectiveRemainingLockMs = useMemo(() => {
    if (!quota?.locked || !quota.unlockAtMs) return 0;
    return Math.max(0, quota.unlockAtMs - (nowTickMs + serverClockOffsetMs));
  }, [quota, nowTickMs, serverClockOffsetMs]);

  const isGloballyLocked = Boolean(quota?.locked && effectiveRemainingLockMs > 0);
  const activeModeRemaining = quota
    ? (quota.remaining[activeMode] ?? currentModeDef.quotaLimit)
    : currentModeDef.quotaLimit;

  const selectModeSafe = useCallback(
    (modeId: TamiAiModeId, adminOverride?: boolean): boolean => {
      const allowed = typeof adminOverride === 'boolean' ? adminOverride : isAdmin;
      if (modeId === 'titanium' && !allowed) {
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
      setQuota(res.data.quota);
      setServerClockOffsetMs(res.data.quota.serverTimeMs - Date.now());
      setIsAdmin(nextAdmin);
      if (!nextAdmin) {
        setActiveMode((prev) => (prev === 'titanium' ? 'hydrogen' : prev));
      }
    }
  }, []);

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
    if (!modeDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (modeDropdownRef.current && !modeDropdownRef.current.contains(e.target as Node)) {
        setModeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [modeDropdownOpen]);

  useEffect(() => {
    if (activeView === 'chat' && messages.length > 0) {
      scrollEndRef.current?.scrollIntoView({
        behavior: isStreaming ? 'auto' : 'smooth',
        block: 'end',
      });
    }
  }, [messages, isStreaming, activeView]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [inputText]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop?.();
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
    async (convId: string, nextMessages: TamiAiConversationMessage[], mode: TamiAiModeId) => {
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

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingStatusLabel(null);
    setActiveConvId(null);
    setMessages([]);
    setAttachments([]);
    setImageGenMode(false);
    setActiveView('chat');
    setSidebarOpenMobile(false);
  }, []);

  const handleOpenConversation = useCallback(
    (conv: TamiAiConversation) => {
      abortRef.current?.abort();
      setIsStreaming(false);
      setStreamingStatusLabel(null);
      setActiveConvId(conv.id);
      setActiveMode(conv.mode === 'titanium' && !isAdmin ? 'hydrogen' : conv.mode);
      setMessages((conv.messages || []).map((m) => ({ ...m, status: 'done' })));
      setActiveView('chat');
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
      if (items.length === 0) return;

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
        pushToast('Đang tải tệp đính kèm, vui lòng chờ giây lát...', 'info');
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

      const now = Date.now();
      const userMsgId = `u_${now}`;
      const assistantMsgId = `a_${now + 1}`;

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

      setMessages([...messages, userMsg, placeholderAssistant]);
      setActiveView('chat');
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
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: accumulatedText } : m))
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
            setIsStreaming(false);
            setStreamingStatusLabel(null);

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
          // Cancelled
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
          onClick={() => navigate('chat')}
          className="w-full h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-orange-200/10 text-orange-100/80 text-xs font-medium flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Quay lại Tami Chat</span>
        </button>
      </div>

      {/* 5 Modes List */}
      <div className="shrink-0 px-3 pt-1 pb-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-200/45 px-1.5 mb-1.5">
          Chế độ AI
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
                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-45 ${
                  lockedForUser
                    ? 'opacity-55 text-orange-200/50 hover:bg-white/[0.03]'
                    : active
                      ? 'bg-gradient-to-r from-red-500/20 via-orange-500/20 to-amber-400/15 border border-orange-400/35 text-white'
                      : 'text-orange-100/70 hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ModeIcon
                    mode={m.id}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      lockedForUser
                        ? 'text-orange-200/45'
                        : active
                          ? 'text-amber-300'
                          : 'text-orange-400/85'
                    }`}
                  />
                  <span className="text-xs font-medium truncate">{m.shortName}</span>
                  {lockedForUser && <Lock className="w-3 h-3 text-orange-200/50 shrink-0" />}
                </span>
                <span className="font-mono text-[10.5px] text-orange-200/50 shrink-0">
                  {lockedForUser ? 'Admin' : rem.toLocaleString('vi-VN')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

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
                          {TAMI_AI_MODE_MAP[conv.mode]?.shortName || 'Hydrogen'} ·{' '}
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

  return (
    <div className="relative h-[100dvh] w-full flex overflow-hidden bg-[#0c0705] text-orange-50 isolate">
      {/* Subtle Non-Overlapping Warm Background Glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute -bottom-28 left-1/2 -translate-x-1/2 w-[110vw] max-w-[920px] h-[44vh] rounded-full blur-[120px] opacity-40 transition-opacity duration-500"
          style={{
            background: isGloballyLocked
              ? 'radial-gradient(ellipse at center, rgba(220,38,38,0.55), transparent 72%)'
              : 'radial-gradient(ellipse at center, rgba(249,115,22,0.5), rgba(220,38,38,0.34), rgba(250,204,21,0.16), transparent 75%)',
          }}
        />
        <div className="absolute -top-16 right-1/4 w-[380px] h-[220px] rounded-full bg-amber-500/12 blur-[100px]" />
      </div>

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

      {/* Main Column — Strictly Sequential Flex Layout (Zero Layer Collisions) */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 bg-[#120b08]/88 backdrop-blur-xl border-b border-orange-200/10">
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
              aria-label="Mở lịch sử trò chuyện"
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 shrink-0 transition-colors"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => navigate('chat')}
              aria-label="Quay lại Tami Chat"
              className="lg:hidden w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 shrink-0 transition-colors"
            >
              <ArrowLeft className="w-[18px] h-[18px]" />
            </button>

            {/* Mode Selector Dropdown */}
            <div ref={modeDropdownRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => setModeDropdownOpen((v) => !v)}
                className="h-9 pl-1.5 pr-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-orange-300/20 flex items-center gap-2 max-w-[196px] sm:max-w-none transition-colors"
              >
                <TamiAiCircularLogo size={24} />
                <span className="text-[13px] font-semibold text-white truncate">
                  {currentModeDef.shortName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-orange-200/70 shrink-0 transition-transform ${
                    modeDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {modeDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="absolute left-0 top-11 w-[290px] sm:w-[325px] rounded-2xl bg-[#18100c] border border-orange-300/20 shadow-2xl shadow-black/80 p-2 z-50"
                  >
                    <p className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-orange-200/50">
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
                            className={`w-full px-2.5 py-2 rounded-xl text-left flex items-start gap-2.5 transition-colors disabled:opacity-45 ${
                              lockedForUser
                                ? 'opacity-60 hover:bg-white/[0.04]'
                                : selected
                                  ? 'bg-gradient-to-r from-red-500/22 via-orange-500/20 to-amber-400/15 border border-orange-400/35'
                                  : 'hover:bg-white/[0.05] border border-transparent'
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                lockedForUser
                                  ? 'bg-white/[0.06] text-orange-200/50'
                                  : 'bg-gradient-to-br from-red-600/30 via-orange-500/30 to-amber-400/25 text-amber-300'
                              }`}
                            >
                              {lockedForUser ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <ModeIcon mode={m.id} className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[12.5px] font-semibold text-white truncate flex items-center gap-1.5">
                                  <span>{m.displayName}</span>
                                  {lockedForUser && <Lock className="w-3 h-3 text-orange-200/50" />}
                                </span>
                                {selected && !lockedForUser && (
                                  <Check className="w-4 h-4 text-amber-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[10.5px] text-orange-200/55 leading-snug mt-0.5">
                                {lockedForUser ? (
                                  'Chỉ dành cho quản trị viên'
                                ) : (
                                  <>
                                    {m.subtitle} ·{' '}
                                    <span className="font-mono text-orange-100/85">
                                      {remaining.toLocaleString('vi-VN')}/{m.quotaLimit.toLocaleString('vi-VN')}
                                    </span>
                                  </>
                                )}
                              </p>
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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveView((v) => (v === 'history' ? 'chat' : 'history'));
                void refreshConversations();
                void refreshSchedules();
              }}
              aria-label="Lịch sử hoạt động"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                activeView === 'history'
                  ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-orange-100'
              }`}
            >
              <History className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Cuộc trò chuyện mới"
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-orange-100 transition-colors"
            >
              <SquarePen className="w-[17px] h-[17px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label="Hồ sơ cá nhân"
              className="rounded-full ring-1 ring-amber-400/35 hover:ring-amber-300/70 transition-all"
            >
              <Avatar
                src={currentUser?.avatarUrl}
                name={currentUser?.displayName || currentUser?.name || 'Tami'}
                size="sm"
              />
            </button>
          </div>
        </header>

        {/* Quota / Titanium Lock Row (strictly in normal flow, never overlaps content) */}
        <div className="shrink-0 px-3 sm:px-5 py-2 flex items-center justify-center border-b border-orange-200/[0.05]">
          {isGloballyLocked ? (
            <div className="w-full max-w-xl px-3.5 py-2 rounded-xl bg-red-600/20 border border-red-400/40 text-red-100 text-xs font-medium flex items-center justify-center gap-2 text-center">
              <Lock className="w-3.5 h-3.5 shrink-0 text-red-300" />
              <span>
                Tạm khóa giới hạn · mở khóa sau{' '}
                <strong className="font-mono text-amber-200">
                  {formatCountdownHhMmSs(effectiveRemainingLockMs)}
                </strong>
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 text-[11px] text-orange-200/65">
              <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300" />
              <span>
                {currentModeDef.shortName}:{' '}
                <strong className="font-mono text-amber-200">
                  {activeModeRemaining.toLocaleString('vi-VN')}
                </strong>
                /{currentModeDef.quotaLimit.toLocaleString('vi-VN')} lượt
              </span>
              {activeMode === 'titanium' && (
                <span className="hidden sm:inline text-amber-300/80">
                  · Khóa toàn bộ 5 giờ sau 1 lượt
                </span>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Content Body */}
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6">
          {activeView === 'history' ? (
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
                                {TAMI_AI_MODE_MAP[conv.mode]?.displayName || 'Tami AI'} ·{' '}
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
          ) : messages.length === 0 ? (
            /* Clean Warm Hero Empty State */
            <div className="min-h-full max-w-xl mx-auto flex flex-col items-center justify-center text-center py-6 gap-5">
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35 }}
              >
                <TamiAiCircularLogo size={76} glow />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.06 }}
                className="space-y-1.5"
              >
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  <span className="text-white">Chào {firstName}, </span>
                  <span className="bg-gradient-to-r from-red-400 via-orange-400 to-amber-300 bg-clip-text text-transparent">
                    Tami AI sẵn sàng
                  </span>
                </h1>
                <p className="text-[13.5px] text-orange-100/65 max-w-md mx-auto leading-relaxed">
                  {currentModeDef.description}
                </p>
              </motion.div>

              {/* Quick Starter Prompts */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.12 }}
                className="flex flex-wrap items-center justify-center gap-2 max-w-lg"
              >
                {currentModeDef.samplePrompts.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={isGloballyLocked}
                    onClick={() => void handleSend(sample)}
                    className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-gradient-to-r hover:from-red-500/20 hover:via-orange-500/20 hover:to-amber-400/20 border border-orange-200/15 hover:border-orange-400/40 text-xs sm:text-[13px] font-medium text-orange-50 transition-all disabled:opacity-45"
                  >
                    {sample}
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

                const followUps = isLastAssistant
                  ? getFollowUpSuggestions(msg.mode, msg.text)
                  : [];

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-start gap-2.5 sm:gap-3"
                  >
                    <div className="pt-0.5 shrink-0">
                      <TamiAiCircularLogo size={28} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {msg.status === 'streaming' && !msg.text && (
                        <div className="inline-flex items-center gap-2 text-xs text-orange-200/75 py-1.5">
                          <span className="flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-bounce [animation-delay:-0.2s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.1s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-bounce" />
                          </span>
                          <span>{streamingStatusLabel || 'Đang suy nghĩ...'}</span>
                        </div>
                      )}

                      {msg.status === 'error' ? (
                        <div className="p-3.5 rounded-2xl bg-red-600/15 border border-red-400/35 text-sm text-red-100 leading-relaxed">
                          {msg.text}
                        </div>
                      ) : (
                        <>
                          {msg.text && <TamiAiMarkdown text={msg.text} />}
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
                          {msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt="Hình ảnh tạo bởi Tami AI"
                              className="max-w-full sm:max-w-md rounded-2xl border border-orange-300/20 shadow-xl"
                            />
                          )}
                        </>
                      )}

                      {msg.status === 'done' && (msg.text || msg.imageUrl) && (
                        <div className="flex items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleFeedback(msg.id, 'up')}
                            aria-label="Hữu ích"
                            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                              msg.feedback === 'up'
                                ? 'bg-amber-400/20 text-amber-300'
                                : 'text-orange-200/50 hover:bg-white/[0.08] hover:text-white'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedback(msg.id, 'down')}
                            aria-label="Chưa hữu ích"
                            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                              msg.feedback === 'down'
                                ? 'bg-red-500/20 text-red-300'
                                : 'text-orange-200/50 hover:bg-white/[0.08] hover:text-white'
                            }`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.text)}
                            aria-label="Sao chép"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-orange-200/50 hover:bg-white/[0.08] hover:text-white transition-colors"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-amber-300" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareMessage(msg.text)}
                            aria-label="Chia sẻ"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-orange-200/50 hover:bg-white/[0.08] hover:text-white transition-colors"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {followUps.length > 0 && !isGloballyLocked && (
                        <div className="pt-1 flex flex-wrap gap-1.5">
                          {followUps.map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => void handleSend(sug)}
                              className="px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-orange-500/18 border border-orange-200/12 hover:border-orange-400/35 text-[11.5px] font-medium text-orange-100 inline-flex items-center gap-1.5 transition-colors"
                            >
                              <span>{sug}</span>
                              <ArrowRight className="w-3 h-3 text-amber-300 shrink-0" />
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

        {/* Bottom Composer — Normal Flow `shrink-0`, Never Overlaps Messages */}
        <footer className="shrink-0 px-3 sm:px-6 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] bg-[#0c0705]/92 border-t border-orange-200/[0.06]">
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
              className={`rounded-[26px] bg-[#17100c] border px-1.5 py-1.5 flex items-end gap-1.5 transition-all ${
                inputFocused
                  ? 'border-orange-400/65 shadow-[0_0_24px_rgba(249,115,22,0.24)]'
                  : 'border-orange-200/15 shadow-lg shadow-black/45'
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
                className="flex-1 min-w-0 max-h-32 resize-none bg-transparent py-1.5 px-1 text-[14.5px] leading-snug text-white placeholder:text-orange-200/40 focus:outline-none disabled:opacity-60"
              />

              <button
                type="button"
                disabled={isGloballyLocked}
                onClick={toggleVoiceInput}
                aria-label={isListening ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                  isListening
                    ? 'bg-red-500/25 text-red-200 ring-2 ring-red-400/50 animate-pulse'
                    : 'text-orange-200/75 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStopStream}
                  aria-label="Dừng phản hồi"
                  className="w-9 h-9 rounded-full bg-white text-[#1a0905] flex items-center justify-center shrink-0 shadow-md"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={() => void handleSend()}
                  aria-label="Gửi tin nhắn"
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
                    canSend
                      ? 'bg-gradient-to-br from-red-600 via-orange-500 to-amber-400 text-[#1a0905] shadow-lg shadow-orange-600/35 active:scale-95'
                      : 'bg-white/[0.08] text-orange-200/35 cursor-not-allowed'
                  }`}
                >
                  <ArrowUp className="w-5 h-5" />
                </button>
              )}
            </div>

            <p className="text-center text-[10px] text-orange-200/40">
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

      {/* Tami Cloud Modal */}
      <AnimatePresence>
        {cloudModalOpen && (
          <div className="fixed inset-0 z-50 bg-[#0c0705]">
            <TamiCloudWorkspace onBackMobile={() => setCloudModalOpen(false)} />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
