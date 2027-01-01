import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  Brain,
  Building2,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Crown,
  Eye,
  FileText,
  Languages,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Trash2,
  User,
  UserPlus,
  Volume2,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { Avatar } from '@/src/components/ui/Avatar';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';
import { IOSToggleSwitch } from '@/src/components/ui/IOSToggleSwitch';
import { LiquidGlassSegmentedDock } from '@/src/components/ui/LiquidGlassSegmentedDock';
import { Modal } from '@/src/components/ui/Modal';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { SolidPhoneSvgIcon } from '@/src/components/ui/TamiIcons';
import { AccountVerificationSection } from '@/src/components/settings/AccountVerificationSection';
import { AccountLifecycleSection } from '@/src/components/settings/AccountLifecycleSection';
import { AiPackageSubscriptionSection } from '@/src/components/settings/AiPackageSubscriptionSection';
import { TamiAiPlanCards } from '@/src/components/settings/TamiAiPlanCards';
import { LanguageWheelPicker } from '@/src/components/settings/LanguageWheelPicker';
import { TamiOsVersionCard } from '@/src/components/settings/TamiOsVersionCard';
import { PolicyModal } from '@/src/components/legal/PolicyModal';
import type { PolicyDocumentId } from '@/src/data/policies';
import { OA_WEATHER_SYSTEM_ADMIN_EMAIL } from '@/lib/shared/oaWeatherTypes';
import { useTheme } from '@/src/context/ThemeContext';
import { useLanguage } from '@/src/context/LanguageContext';
import {
  getPeachPetalsEnabled,
  setPeachPetalsEnabled,
} from '@/src/components/effects/FallingPeachBlossomBranches';
import { useAppState } from '@/src/context/AppStateContext';
import { useHeyTami } from '@/src/context/HeyTamiContext';
import {
  callAudioManager,
  DEFAULT_CALL_RINGTONE_SETTINGS,
} from '@/src/lib/audio/callAudioManager';
import {
  inspectWebPushStatus,
  subscribeIncomingCallWebPush,
  unsubscribeIncomingCallWebPush,
  type WebPushCapabilityStatus,
} from '@/src/lib/call/pushManager';
import { getUserProfile } from '@/src/lib/firebase/authService';
import { fetchTamiAiStatus } from '@/src/lib/ai/tamiAiClient';
import {
  addAiMemory,
  AI_MEMORIES_EVENT,
  AI_PREFS_EVENT,
  clearAiMemories,
  consumeSettingsDeepLink,
  loadAiMemories,
  loadAiPreferences,
  removeAiMemory,
  saveAiPreferences,
  TAMI_AI_LOGO_FALLBACK,
  TAMI_AI_LOGO_URL,
  TAMI_MODEL_TIERS,
  type TamiAiMemoryItem,
  type TamiAiPreferences,
  type TamiModelTierId,
  type TamiSubPlanId,
} from '@/src/lib/ai/aiPreferences';
import type { CallRingtoneSettings, UserProfile } from '@/src/types/tami';

type SettingsView =
  | 'hub'
  | 'account'
  | 'profile'
  | 'messages_utils'
  | 'general'
  | 'ai'
  | 'calls_messages'
  | 'privacy'
  | 'admin';

const VIEW_TITLES: Record<SettingsView, string> = {
  hub: 'Cài đặt',
  account: 'Tài khoản',
  profile: 'Hồ sơ',
  messages_utils: 'Tin nhắn và tiện ích',
  general: 'Cài đặt chung',
  ai: 'Gói đăng ký và AI',
  calls_messages: 'Cài đặt tin nhắn và cuộc gọi',
  privacy: 'Quyền riêng tư và bảo mật',
  admin: 'Quản trị viên',
};

const PARENT_VIEW: Partial<Record<SettingsView, SettingsView>> = {
  account: 'hub',
  profile: 'account',
  messages_utils: 'account',
  general: 'hub',
  ai: 'hub',
  calls_messages: 'hub',
  privacy: 'hub',
  admin: 'hub',
};

function HubRow({
  icon,
  title,
  subtitle,
  badge,
  onClick,
  iconToneClass = 'text-[var(--tami-accent-text)] bg-[var(--tami-accent-text)]/10',
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  onClick: () => void;
  iconToneClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--tami-glass)]/60 active:scale-[0.995] transition-all cursor-pointer"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${iconToneClass}`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-[var(--tami-text-primary)] truncate">
            {title}
          </p>
          {subtitle && (
            <p className="text-xs text-[var(--tami-text-muted)] truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {badge}
        <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)]" />
      </div>
    </button>
  );
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, dict } = useLanguage();
  const {
    currentUser,
    isAuthenticated,
    unreadNotificationsCount,
    notificationPermission,
    requestBrowserNotifications,
    navigate,
    openUserProfile,
    openQrScanner,
    logoutSession,
    logoutAllDevices,
    updateProfile,
    compactFeed,
    setCompactFeed,
    blockedUserIds,
    unblockUserAccount,
    resolveDisplayName,
    pushToast,
  } = useAppState();

  const [view, setView] = useState<SettingsView>('hub');
  const [isAdmin, setIsAdmin] = useState(false);
  const [aiPrefs, setAiPrefs] = useState<TamiAiPreferences>(() => loadAiPreferences());
  const [aiMemories, setAiMemories] = useState<TamiAiMemoryItem[]>(() => loadAiMemories());
  const heyTami = useHeyTami();
  const [newMemoryInput, setNewMemoryInput] = useState('');
  const [highlightAiToggle, setHighlightAiToggle] = useState(false);
  const aiToggleRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const [savedRingtoneSettings, setSavedRingtoneSettings] = useState<CallRingtoneSettings>(() =>
    callAudioManager.getSettings()
  );
  const [draftRingtoneSettings, setDraftRingtoneSettings] = useState<CallRingtoneSettings>(() =>
    callAudioManager.getSettings()
  );
  const [previewingSound, setPreviewingSound] = useState<string | null>(null);
  const [webPushStatus, setWebPushStatus] = useState<WebPushCapabilityStatus | null>(null);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const [blockedProfilesMap, setBlockedProfilesMap] = useState<Record<string, UserProfile>>({});
  const [policyModalTab, setPolicyModalTab] = useState<PolicyDocumentId | null>(null);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [isRevokingAll, setIsRevokingAll] = useState(false);
  const [logoutAllError, setLogoutAllError] = useState<string | null>(null);
  const [showAudioCues, setShowAudioCues] = useState(false);
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [clientIp, setClientIp] = useState<string | null>(null);

  // Sync AI preferences & memories across views/tabs
  useEffect(() => {
    const onPrefs = () => setAiPrefs(loadAiPreferences());
    const onMemories = () => setAiMemories(loadAiMemories());
    window.addEventListener(AI_PREFS_EVENT, onPrefs);
    window.addEventListener(AI_MEMORIES_EVENT, onMemories);
    return () => {
      window.removeEventListener(AI_PREFS_EVENT, onPrefs);
      window.removeEventListener(AI_MEMORIES_EVENT, onMemories);
    };
  }, []);

  // Detect admin privileges safely via server status endpoint
  useEffect(() => {
    if (!isAuthenticated) {
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    fetchTamiAiStatus()
      .then((res) => {
        if (!cancelled && res.ok) {
          setIsAdmin(Boolean(res.data.isAdmin));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUser.id]);

  // Handle deep-link from Tami AI ("AI đang tắt" -> "Mở cài đặt")
  useEffect(() => {
    const applyDeepLink = () => {
      const target = consumeSettingsDeepLink();
      if (!target) return;
      if (target === 'ai-toggle') {
        setView('ai');
        setHighlightAiToggle(true);
        window.setTimeout(() => {
          aiToggleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
        if (highlightTimerRef.current !== null) {
          window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightAiToggle(false);
        }, 3200);
      } else if (target === 'ai-section') {
        setView('ai');
      } else if (target === 'privacy') {
        setView('privacy');
      }
    };
    applyDeepLink();
    window.addEventListener('hashchange', applyDeepLink);
    return () => {
      window.removeEventListener('hashchange', applyDeepLink);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    void inspectWebPushStatus().then(setWebPushStatus);
    return () => {
      callAudioManager.stopAll();
    };
  }, [notificationPermission]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/ip-location?_=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ip?: string } | null) => {
        if (!cancelled && data?.ip) setClientIp(data.ip);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (blockedUserIds.length === 0) return;
    let cancelled = false;
    Promise.all(
      blockedUserIds.map(async (uid) => {
        if (blockedProfilesMap[uid]) return blockedProfilesMap[uid];
        return getUserProfile(uid);
      })
    )
      .then((profiles) => {
        if (cancelled) return;
        const next: Record<string, UserProfile> = {};
        for (const p of profiles) {
          if (p) next[p.id] = p;
        }
        setBlockedProfilesMap((prev) => ({ ...prev, ...next }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [blockedUserIds]);

  const [avatarProtection, setAvatarProtection] = useState<boolean>(() => {
    if (typeof currentUser.protectProfileMedia === 'boolean') {
      return currentUser.protectProfileMedia;
    }
    try {
      return localStorage.getItem('tami_avatar_protection') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof currentUser.protectProfileMedia === 'boolean') {
      setAvatarProtection(currentUser.protectProfileMedia);
      try {
        localStorage.setItem(
          'tami_avatar_protection',
          currentUser.protectProfileMedia ? 'true' : 'false'
        );
      } catch {}
    }
  }, [currentUser.protectProfileMedia]);

  const [enterToSend, setEnterToSend] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_enter_to_send') !== 'false';
    } catch {
      return true;
    }
  });

  const [peachPetalsEnabled, setPeachPetalsEnabledState] = useState<boolean>(() =>
    getPeachPetalsEnabled()
  );

  const [autoDownload, setAutoDownload] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_auto_download') !== 'false';
    } catch {
      return true;
    }
  });

  const [defaultDisappearingSec, setDefaultDisappearingSec] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('tami_default_disappearing') || '0');
    } catch {
      return 0;
    }
  });

  const toggleAvatarProtection = (val: boolean) => {
    setAvatarProtection(val);
    try {
      localStorage.setItem('tami_avatar_protection', val ? 'true' : 'false');
    } catch {}
    void updateProfile({ protectProfileMedia: val });
    pushToast(
      val
        ? 'Đã bật bảo vệ ảnh đại diện và ảnh bìa.'
        : 'Đã tắt bảo vệ ảnh đại diện và ảnh bìa.',
      'info'
    );
  };

  const toggleEnterToSend = (val: boolean) => {
    setEnterToSend(val);
    try {
      localStorage.setItem('tami_enter_to_send', val ? 'true' : 'false');
    } catch {}
  };

  const toggleAutoDownload = (val: boolean) => {
    setAutoDownload(val);
    try {
      localStorage.setItem('tami_auto_download', val ? 'true' : 'false');
    } catch {}
  };

  const togglePeachPetals = (val: boolean) => {
    setPeachPetalsEnabledState(val);
    setPeachPetalsEnabled(val);
    pushToast(
      val ? 'Đã bật hiệu ứng hoa đào rơi.' : 'Đã tắt hiệu ứng hoa đào rơi.',
      'info'
    );
  };

  const selectDefaultDisappearing = (sec: number) => {
    setDefaultDisappearingSec(sec);
    try {
      localStorage.setItem('tami_default_disappearing', String(sec));
    } catch {}
    pushToast(
      sec > 0
        ? `Đã đặt thời gian hủy tin nhắn: ${sec === 86400 ? '24 giờ' : sec === 604800 ? '7 ngày' : '30 ngày'}.`
        : 'Đã tắt tự hủy tin nhắn mặc định.',
      'success'
    );
  };

  const updateAiPrefs = (patch: Partial<TamiAiPreferences>, toastMsg?: string) => {
    const next = saveAiPreferences(patch);
    setAiPrefs(next);
    if (toastMsg) pushToast(toastMsg, 'success');
  };

  const handleSelectPlan = (planId: Exclude<TamiSubPlanId, 'free'>) => {
    updateAiPrefs(
      { selectedPlan: planId },
      `Đã chọn gói Tami AI ${planId === 'plus' ? 'Plus' : planId === 'pro' ? 'Pro' : 'Ultra'}.`
    );
  };

  const handleSelectModelTier = (tierId: TamiModelTierId) => {
    const spec = TAMI_MODEL_TIERS.find((t) => t.id === tierId);
    updateAiPrefs(
      { selectedTier: tierId },
      `Đã chọn mô hình mặc định: ${spec?.name || 'Tự động'}.`
    );
  };

  const handleAddManualMemory = () => {
    const val = newMemoryInput.trim();
    if (!val) return;
    const next = addAiMemory(val);
    setAiMemories(next);
    setNewMemoryInput('');
    pushToast('Đã lưu vào Ký ức AI.', 'success');
  };

  const handleSaveRingtoneSettings = async () => {
    const committed = callAudioManager.saveSettings(draftRingtoneSettings);
    setSavedRingtoneSettings(committed);
    setDraftRingtoneSettings(committed);
    pushToast('Đã lưu cài đặt âm thanh và rung cuộc gọi.', 'success');
  };

  const handleResetRingtoneDefaults = async () => {
    callAudioManager.stopAll();
    setPreviewingSound(null);
    const defaults = await callAudioManager.resetDefaultSettings();
    setSavedRingtoneSettings(defaults);
    setDraftRingtoneSettings({ ...DEFAULT_CALL_RINGTONE_SETTINGS });
    pushToast('Đã khôi phục cài đặt âm thanh mặc định.', 'info');
  };

  const handlePreviewPreset = (which: 'rooftop' | 'waiting') => {
    const key = `preset:${which}`;
    if (previewingSound === key) {
      callAudioManager.stopAll();
      setPreviewingSound(null);
      return;
    }
    setPreviewingSound(key);
    void callAudioManager.previewRingtoneConfig({
      presetId: which === 'waiting' ? 'chime' : 'rooftop',
      volume: draftRingtoneSettings.volume,
      onEnded: () => setPreviewingSound(null),
    });
  };

  const handlePreviewToneCue = (
    cueId: 'busy' | 'rejected' | 'missed' | 'ended' | 'failed' | 'ringback'
  ) => {
    const key = `cue:${cueId}`;
    if (previewingSound === key) {
      callAudioManager.stopAll();
      setPreviewingSound(null);
      return;
    }
    setPreviewingSound(key);
    switch (cueId) {
      case 'busy':
        callAudioManager.playBusyTone();
        window.setTimeout(() => setPreviewingSound((p) => (p === key ? null : p)), 1400);
        break;
      case 'rejected':
        callAudioManager.playRejectedTone();
        window.setTimeout(() => setPreviewingSound((p) => (p === key ? null : p)), 850);
        break;
      case 'missed':
        callAudioManager.playMissedTone();
        window.setTimeout(() => setPreviewingSound((p) => (p === key ? null : p)), 950);
        break;
      case 'ended':
        callAudioManager.playEndedTone();
        window.setTimeout(() => setPreviewingSound((p) => (p === key ? null : p)), 700);
        break;
      case 'failed':
        callAudioManager.playFailedTone();
        window.setTimeout(() => setPreviewingSound((p) => (p === key ? null : p)), 1000);
        break;
      case 'ringback':
        callAudioManager.previewSound('unavailableWaiting');
        break;
    }
  };

  const hasUnsavedRingtoneChanges =
    Math.abs(draftRingtoneSettings.volume - savedRingtoneSettings.volume) > 0.001 ||
    draftRingtoneSettings.vibrationEnabled !== savedRingtoneSettings.vibrationEnabled ||
    draftRingtoneSettings.incomingSoundEnabled !== savedRingtoneSettings.incomingSoundEnabled;

  const handleToggleBrowserNotifications = async (next: boolean) => {
    setIsPushBusy(true);
    try {
      if (!next) {
        await unsubscribeIncomingCallWebPush();
        const st = await inspectWebPushStatus();
        setWebPushStatus(st);
        pushToast('Đã tắt thông báo đẩy trên thiết bị này.', 'info');
        return;
      }
      const res = await requestBrowserNotifications();
      const pushRes = res === 'granted' ? await subscribeIncomingCallWebPush() : null;
      const st = await inspectWebPushStatus();
      setWebPushStatus(st);
      if (res === 'granted') {
        pushToast(
          pushRes?.ok
            ? 'Đã bật thông báo tin nhắn & cuộc gọi trên thiết bị.'
            : pushRes?.reason || dict.notifications.permissionEnableBtn,
          pushRes?.ok ? 'success' : 'info'
        );
      } else if (res === 'denied') {
        pushToast(dict.notifications.permissionPromptDesc, 'warning');
      } else if (res === 'unsupported') {
        pushToast(dict.calls.failedMsg, 'warning');
      }
    } finally {
      setIsPushBusy(false);
    }
  };

  const isPresenceOn =
    currentUser.presencePrivacy
      ? currentUser.presencePrivacy !== 'nobody'
      : currentUser.showLastSeen !== false;

  // Reusable block: Tin nhắn và tiện ích
  const renderMessagesUtilitiesBlock = () => (
    <GlassCard padding="md" className="space-y-4">
      <div className="flex items-center gap-2 border-b border-[var(--tami-divider)] pb-2.5">
        <MessageSquare className="w-4 h-4 text-[var(--tami-accent-text)]" />
        <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
          Tin nhắn và tiện ích
        </h2>
      </div>

      <div className="space-y-3.5">
        <div>
          <label className="text-sm font-semibold text-[var(--tami-text-primary)] block mb-1">
            Thời gian hủy tin nhắn
          </label>
          <p className="text-xs text-[var(--tami-text-muted)] mb-2.5">
            Áp dụng thời gian tự hủy mặc định cho các cuộc trò chuyện mới.
          </p>
          <LiquidGlassSegmentedDock<string>
            ariaLabel="Thời gian hủy tin nhắn"
            size="sm"
            value={String(defaultDisappearingSec)}
            onChange={(val) => selectDefaultDisappearing(Number(val))}
            options={[
              { id: '0', label: 'Tắt' },
              { id: '86400', label: '24 giờ' },
              { id: '604800', label: '7 ngày' },
              { id: '2592000', label: '30 ngày' },
            ]}
          />
        </div>

        <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              Ấn Enter để gửi tin nhắn
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Gửi nhanh bằng phím Enter, Shift + Enter để xuống dòng.
            </p>
          </div>
          <IOSToggleSwitch
            checked={enterToSend}
            onChange={toggleEnterToSend}
            ariaLabel="Ấn Enter để gửi tin nhắn"
            size="md"
          />
        </div>

        <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              Tự động tải hình phương tiện (Ảnh &amp; Video)
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Tự động tải ảnh và video khi kết nối mạng ổn định.
            </p>
          </div>
          <IOSToggleSwitch
            checked={autoDownload}
            onChange={toggleAutoDownload}
            ariaLabel="Tự động tải phương tiện ảnh và video"
            size="md"
          />
        </div>
      </div>
    </GlassCard>
  );

  // Reusable block: Quyền riêng tư và bảo mật
  const renderPrivacySecurityBlock = () => (
    <GlassCard padding="md" className="space-y-3">
      <div className="flex items-center gap-2 border-b border-[var(--tami-divider)] pb-2.5">
        <Shield className="w-4 h-4 text-[var(--tami-accent-text)]" />
        <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
          Quyền riêng tư và bảo mật
        </h2>
      </div>

      <div className="divide-y divide-[var(--tami-divider)]">
        {/* Bảo vệ ảnh đại diện, ảnh bìa (blackout on leave, restore on return) */}
        <div className="py-2.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              Bảo vệ ảnh đại diện, ảnh bìa
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Tự động làm đen màn hình khi rời ứng dụng và hiện lại bình thường khi quay lại.
            </p>
          </div>
          <IOSToggleSwitch
            checked={avatarProtection}
            onChange={toggleAvatarProtection}
            ariaLabel="Bảo vệ ảnh đại diện và ảnh bìa"
            size="md"
          />
        </div>

        {/* Trạng thái hoạt động: chỉ Bật và Tắt */}
        <div className="py-2.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-[var(--tami-accent-text)]" />
              <span>Trạng thái hoạt động</span>
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              {isPresenceOn
                ? 'Đang bật — hiển thị khi bạn trực tuyến.'
                : 'Đang tắt — ẩn trạng thái hoạt động của bạn.'}
            </p>
          </div>
          <IOSToggleSwitch
            checked={isPresenceOn}
            onChange={(val) => {
              void updateProfile({
                presencePrivacy: val ? 'everyone' : 'nobody',
                showLastSeen: val,
              });
              pushToast(
                val ? 'Đã bật trạng thái hoạt động.' : 'Đã tắt trạng thái hoạt động.',
                'success'
              );
            }}
            ariaLabel="Trạng thái hoạt động"
            size="md"
          />
        </div>

        {/* Cho phép tìm kiếm bằng email (mặc định bật) */}
        <div className="py-2.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              Cho phép tìm kiếm bằng email
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Mặc định bật cho mọi tài khoản để bạn bè dễ tìm thấy bạn.
            </p>
          </div>
          <IOSToggleSwitch
            checked={currentUser.allowEmailSearch !== false}
            onChange={(val) => updateProfile({ allowEmailSearch: val })}
            ariaLabel="Cho phép tìm kiếm bằng email"
            size="md"
          />
        </div>

        {/* Tường lửa bảo vệ VPN: luôn bật */}
        <div className="py-2.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-500" />
              <span>Tường lửa bảo vệ VPN</span>
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Luôn bật để chặn kết nối từ VPN hoặc địa chỉ IP đáng ngờ.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-500 shrink-0">
            Luôn bật
          </span>
        </div>

        {/* Người dùng đã chặn */}
        <div className="pt-2.5 space-y-2">
          <button
            type="button"
            onClick={() => setShowBlockedList((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left py-1 cursor-pointer"
          >
            <span className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
              <Ban className="w-4 h-4 text-red-500" />
              <span>Người dùng đã chặn ({blockedUserIds.length})</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--tami-text-muted)] transition-transform ${
                showBlockedList ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showBlockedList &&
            (blockedUserIds.length === 0 ? (
              <p className="text-xs text-[var(--tami-text-muted)] italic py-1">
                Bạn chưa chặn tài khoản nào.
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {blockedUserIds.map((uid) => {
                  const prof = blockedProfilesMap[uid];
                  const label = resolveDisplayName(uid, prof?.name || uid);
                  return (
                    <div
                      key={uid}
                      className="px-3 py-2 rounded-2xl tami-glass-subtle flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={prof?.avatarUrl} name={label} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
                            {label}
                          </p>
                          <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
                            {prof?.username ? `@${prof.username}` : uid}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unblockUserAccount(uid)}
                        className="min-h-[32px] px-3.5 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-500 text-xs font-bold shrink-0 transition-colors"
                      >
                        Bỏ chặn
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
        </div>
      </div>
    </GlassCard>
  );

  // Reusable block: Âm thanh và thông báo
  const renderAudioNotificationsBlock = () => (
    <GlassCard padding="md" className="space-y-3.5">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--tami-divider)] pb-2.5">
        <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
          <SolidPhoneSvgIcon size={16} className="w-4 h-4 text-[var(--tami-accent-text)]" />
          <span>Âm thanh và thông báo</span>
        </h2>
        <Volume2 className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="p-3 rounded-2xl bg-[var(--tami-canvas-elevated)] border border-amber-500/40 flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
              Rock Top Lemonade
            </p>
            <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
              Nhạc chuông cuộc gọi đến
            </p>
          </div>
          <button
            type="button"
            onClick={() => handlePreviewPreset('rooftop')}
            className="min-h-[34px] px-3 rounded-full tami-glass-subtle text-xs font-bold inline-flex items-center gap-1.5 shrink-0 hover:bg-[var(--tami-glass)]"
          >
            {previewingSound === 'preset:rooftop' ? (
              <Square className="w-3 h-3 text-red-500" />
            ) : (
              <Play className="w-3 h-3 text-[var(--tami-accent-text)]" />
            )}
            <span>{previewingSound === 'preset:rooftop' ? 'Dừng' : 'Thử'}</span>
          </button>
        </div>

        <div className="p-3 rounded-2xl bg-[var(--tami-canvas-elevated)] border border-amber-500/30 flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
              Clear Morning Time
            </p>
            <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
              Nhạc chờ gọi đi
            </p>
          </div>
          <button
            type="button"
            onClick={() => handlePreviewPreset('waiting')}
            className="min-h-[34px] px-3 rounded-full tami-glass-subtle text-xs font-bold inline-flex items-center gap-1.5 shrink-0 hover:bg-[var(--tami-glass)]"
          >
            {previewingSound === 'preset:waiting' ? (
              <Square className="w-3 h-3 text-red-500" />
            ) : (
              <Play className="w-3 h-3 text-[var(--tami-accent-text)]" />
            )}
            <span>{previewingSound === 'preset:waiting' ? 'Dừng' : 'Thử'}</span>
          </button>
        </div>
      </div>

      <div className="pt-2 border-t border-[var(--tami-divider)] space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label
              htmlFor="tami-ringtone-volume"
              className="font-semibold text-[var(--tami-text-primary)]"
            >
              Âm lượng cuộc gọi
            </label>
            <span className="font-bold text-[var(--tami-accent-text)] tabular-nums">
              {Math.round(draftRingtoneSettings.volume * 100)}%
            </span>
          </div>
          <input
            id="tami-ringtone-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(draftRingtoneSettings.volume * 100)}
            onChange={(e) =>
              setDraftRingtoneSettings((prev) => ({
                ...prev,
                volume: Number(e.target.value) / 100,
              }))
            }
            className="w-full accent-[#DC2626] cursor-pointer h-2 rounded-lg"
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
            Âm thanh cuộc gọi đến
          </p>
          <IOSToggleSwitch
            checked={draftRingtoneSettings.incomingSoundEnabled}
            onChange={(val) =>
              setDraftRingtoneSettings((prev) => ({ ...prev, incomingSoundEnabled: val }))
            }
            ariaLabel="Bật hoặc tắt âm thanh cuộc gọi đến"
            size="md"
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
            Rung khi có cuộc gọi đến
          </p>
          <IOSToggleSwitch
            checked={draftRingtoneSettings.vibrationEnabled}
            onChange={(val) =>
              setDraftRingtoneSettings((prev) => ({ ...prev, vibrationEnabled: val }))
            }
            ariaLabel="Bật hoặc tắt rung cuộc gọi đến"
            size="md"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleResetRingtoneDefaults()}
            className="min-h-[38px] px-3.5 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-secondary)] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Mặc định</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveRingtoneSettings()}
            className={`min-h-[38px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
              hasUnsavedRingtoneChanges
                ? 'tami-gradient text-white shadow-md hover:brightness-105'
                : 'tami-glass-subtle text-[var(--tami-text-primary)]'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{hasUnsavedRingtoneChanges ? 'Lưu âm thanh' : 'Đã lưu'}</span>
          </button>
        </div>
      </div>

      <div className="pt-2 border-t border-[var(--tami-divider)] space-y-2">
        <button
          type="button"
          onClick={() => setShowAudioCues((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-semibold text-[var(--tami-text-muted)] hover:text-[var(--tami-text-primary)] py-0.5 cursor-pointer"
        >
          <span>Nghe thử tín hiệu trạng thái cuộc gọi</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${showAudioCues ? 'rotate-180' : ''}`}
          />
        </button>
        {showAudioCues && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                { id: 'ringback', label: 'Nhạc chờ gọi đi' },
                { id: 'busy', label: 'Máy bận' },
                { id: 'rejected', label: 'Bị từ chối' },
                { id: 'missed', label: 'Cuộc gọi nhỡ' },
                { id: 'ended', label: 'Kết thúc' },
                { id: 'failed', label: 'Lỗi kết nối' },
              ] as const
            ).map((cue) => {
              const active = previewingSound === `cue:${cue.id}`;
              return (
                <button
                  key={cue.id}
                  type="button"
                  onClick={() => handlePreviewToneCue(cue.id)}
                  className="min-h-[36px] px-3 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] flex items-center justify-between gap-2 font-semibold text-[var(--tami-text-primary)]"
                >
                  <span className="truncate">{cue.label}</span>
                  {active ? (
                    <Square className="w-3 h-3 text-red-500 shrink-0" />
                  ) : (
                    <Play className="w-3 h-3 text-[var(--tami-accent-text)] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
            Thông báo cuộc gọi nền (Web Push)
          </p>
          <p className="text-xs text-[var(--tami-text-muted)] truncate">
            {webPushStatus?.subscribed
              ? 'Đã bật nhận cuộc gọi nền.'
              : 'Nhận cuộc gọi đến khi ẩn ứng dụng.'}
          </p>
        </div>
        <button
          type="button"
          disabled={isPushBusy}
          onClick={() => void handleToggleBrowserNotifications(!webPushStatus?.subscribed)}
          className="min-h-[36px] px-3.5 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] shrink-0 disabled:opacity-50"
        >
          {isPushBusy ? 'Đang xử lý...' : webPushStatus?.subscribed ? 'Tắt Push' : 'Bật Push'}
        </button>
      </div>
    </GlassCard>
  );

  const handleGoBack = () => {
    const parent = PARENT_VIEW[view];
    if (parent) {
      setView(parent);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-2xl mx-auto space-y-4 pb-32 sm:pb-36"
    >
      {/* Top Header */}
      <div className="px-1 flex items-center gap-2.5">
        {view !== 'hub' && (
          <button
            type="button"
            onClick={handleGoBack}
            aria-label="Quay lại"
            className="w-9 h-9 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] flex items-center justify-center text-[var(--tami-text-primary)] shrink-0 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <h1 className="text-2xl font-bold tracking-tight tami-gradient-text truncate">
          {VIEW_TITLES[view]}
        </h1>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          {/* ================= HUB ================= */}
          {view === 'hub' && (
            <>
              {/* Direct Account Profile Card — tapping opens own profile immediately with nothing extra */}
              <button
                type="button"
                onClick={() => {
                  if (isAuthenticated) {
                    openUserProfile(currentUser.id);
                  } else {
                    navigate('login');
                  }
                }}
                className="w-full text-left cursor-pointer active:scale-[0.99] transition-transform"
              >
                <GlassCard padding="md" className="flex items-center justify-between gap-3.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="md" />
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[var(--tami-text-primary)] truncate">
                        {isAuthenticated ? currentUser.name : dict.brandName}
                      </p>
                      <p className="text-xs text-[var(--tami-text-muted)] truncate mt-0.5">
                        {isAuthenticated
                          ? `@${currentUser.username}`
                          : 'Chạm để đăng nhập tài khoản'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[var(--tami-text-muted)] shrink-0" />
                </GlassCard>
              </button>

              {/* 5 Main Required Settings Sections */}
              <GlassCard padding="none" className="overflow-hidden divide-y divide-[var(--tami-divider)]">
                <HubRow
                  icon={<User className="w-5 h-5" />}
                  iconToneClass="text-sky-400 bg-sky-500/12"
                  title="Tài khoản"
                  subtitle="Hồ sơ, tin nhắn & tiện ích, chính sách sử dụng"
                  badge={
                    unreadNotificationsCount > 0 ? (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full tami-gradient text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                        {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                      </span>
                    ) : null
                  }
                  onClick={() => setView('account')}
                />
                <HubRow
                  icon={<Settings className="w-5 h-5" />}
                  iconToneClass="text-amber-400 bg-amber-500/12"
                  title="Cài đặt chung"
                  subtitle="Thông báo thiết bị, sáng/tối, hoa đào rơi, ngôn ngữ"
                  onClick={() => setView('general')}
                />
                <HubRow
                  icon={<Sparkles className="w-5 h-5" />}
                  iconToneClass="text-orange-400 bg-orange-500/12"
                  title="Gói đăng ký và AI"
                  subtitle="Plus · Pro · Ultra, mô hình AI, ký ức & bật/tắt AI"
                  badge={
                    !aiPrefs.aiEnabled ? (
                      <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 text-[10px] font-bold">
                        AI tắt
                      </span>
                    ) : null
                  }
                  onClick={() => setView('ai')}
                />
                <HubRow
                  icon={<MessageSquare className="w-5 h-5" />}
                  iconToneClass="text-emerald-400 bg-emerald-500/12"
                  title="Cài đặt tin nhắn và cuộc gọi"
                  subtitle="Quyền riêng tư, âm thanh, xác minh & bảo mật"
                  onClick={() => setView('calls_messages')}
                />
                <HubRow
                  icon={<Shield className="w-5 h-5" />}
                  iconToneClass="text-indigo-400 bg-indigo-500/12"
                  title="Quyền riêng tư và bảo mật"
                  subtitle="Bảo vệ ảnh, trạng thái hoạt động, email & tường lửa"
                  onClick={() => setView('privacy')}
                />
              </GlassCard>

              {/* Exclusive Tami OA Weather Entry (strictly for tamiweather.by.tamiinc@gmail.com) */}
              {currentUser.email?.trim().toLowerCase() === OA_WEATHER_SYSTEM_ADMIN_EMAIL.toLowerCase() ? (
                <GlassCard padding="none" className="overflow-hidden border border-neutral-200/70 dark:border-neutral-800">
                  <HubRow
                    icon={<CloudSun className="w-5 h-5" />}
                    iconToneClass="text-blue-500 bg-blue-500/12"
                    title="Tami OA Weather"
                    subtitle="Thông báo Rich Message tự động, API thời tiết & quản lý hệ thống OA"
                    onClick={() => navigate('oa-weather')}
                  />
                </GlassCard>
              ) : currentUser.verificationStatus === 'verified' &&
                currentUser.verificationType === 'business' ? (
                <GlassCard padding="none" className="overflow-hidden border border-neutral-200/70 dark:border-neutral-800">
                  <HubRow
                    icon={<Building2 className="w-5 h-5" />}
                    iconToneClass="text-sky-500 bg-sky-500/12"
                    title="Công cụ OA"
                    subtitle="Gửi bản tin Rich Message, kết nối API doanh nghiệp, lịch gửi & ảnh đại diện OA"
                    onClick={() => navigate('oa-weather')}
                  />
                </GlassCard>
              ) : null}

              {/* Preserved Administrator Entry */}
              {isAdmin && (
                <GlassCard padding="none" className="overflow-hidden border border-amber-500/35">
                  <HubRow
                    icon={<Crown className="w-5 h-5" />}
                    iconToneClass="text-amber-400 bg-amber-500/15"
                    title="Quản trị viên"
                    subtitle="Duyệt xác minh tài khoản, cấp & thu hồi mã QR gói AI"
                    badge={
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-bold">
                        Admin
                      </span>
                    }
                    onClick={() => setView('admin')}
                  />
                </GlassCard>
              )}

              <div className="pt-1 pb-2 flex items-center justify-center gap-1.5 text-xs text-[var(--tami-text-muted)] tabular-nums">
                <span>{dict.tamiOs.ipAddressLabel || 'Địa chỉ IP'}:</span>
                <span className="font-mono font-semibold text-[var(--tami-text-secondary)]">
                  {clientIp || 'Đang xác định...'}
                </span>
              </div>
            </>
          )}

          {/* ================= 1. TÀI KHOẢN ================= */}
          {view === 'account' && (
            <GlassCard padding="none" className="overflow-hidden divide-y divide-[var(--tami-divider)]">
              <HubRow
                icon={<User className="w-5 h-5" />}
                iconToneClass="text-sky-400 bg-sky-500/12"
                title="Hồ sơ"
                subtitle="Hồ sơ cá nhân & thông báo đến tài khoản"
                badge={
                  unreadNotificationsCount > 0 ? (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full tami-gradient text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                      {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                    </span>
                  ) : null
                }
                onClick={() => setView('profile')}
              />
              <HubRow
                icon={<MessageSquare className="w-5 h-5" />}
                iconToneClass="text-emerald-400 bg-emerald-500/12"
                title="Tin nhắn và tiện ích"
                subtitle="Thời gian hủy tin nhắn, Enter để gửi, tự động tải ảnh/video"
                onClick={() => setView('messages_utils')}
              />
              {/* Chính sách sử dụng — LUÔN ĐẶT Ở CUỐI CÙNG */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[var(--tami-accent-text)]" />
                  <p className="text-[15px] font-bold text-[var(--tami-text-primary)]">
                    Chính sách sử dụng
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPolicyModalTab('terms')}
                    className="min-h-[46px] px-3.5 py-2 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-[var(--tami-text-primary)] truncate">
                      Điều khoản dịch vụ
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPolicyModalTab('privacy')}
                    className="min-h-[46px] px-3.5 py-2 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-[var(--tami-text-primary)] truncate">
                      Chính sách quyền riêng tư
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
                  </button>
                </div>
              </div>
            </GlassCard>
          )}

          {/* ================= 1a. HỒ SƠ ================= */}
          {view === 'profile' && (
            <GlassCard padding="md" className="space-y-4">
              <button
                type="button"
                onClick={() =>
                  isAuthenticated ? openUserProfile(currentUser.id) : navigate('login')
                }
                className="w-full p-3 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="md" />
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[var(--tami-text-primary)] truncate">
                      {isAuthenticated ? currentUser.name : dict.brandName}
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)] truncate">
                      {isAuthenticated ? `@${currentUser.username}` : dict.auth.loginSubtitle}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[var(--tami-accent-text)] shrink-0">
                  Xem hồ sơ
                </span>
              </button>

              {/* Thông báo đến tài khoản */}
              <button
                type="button"
                onClick={() => navigate('notifications')}
                className="w-full min-h-[48px] px-4 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 text-sm font-bold text-[var(--tami-text-primary)]">
                  <Bell className="w-4 h-4 text-[var(--tami-accent-text)]" />
                  <span>Thông báo tài khoản</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  {unreadNotificationsCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full tami-gradient text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                      {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)]" />
                </span>
              </button>

              <div className="pt-3 border-t border-[var(--tami-divider)] flex flex-wrap items-center gap-2">
                {isAuthenticated ? (
                  <>
                    <button
                      type="button"
                      onClick={openQrScanner}
                      className="min-h-[40px] px-4 rounded-full tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass)] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                      <span>Quét QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={logoutSession}
                      className="min-h-[40px] px-4 rounded-full tami-glass-subtle text-xs font-bold text-[var(--tami-text-secondary)] hover:text-red-500 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{dict.nav.logout}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLogoutAllError(null);
                        setLogoutAllOpen(true);
                      }}
                      className="min-h-[40px] px-4 rounded-full bg-red-500/12 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold text-red-500 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Đăng xuất tất cả thiết bị</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('login')}
                      className="min-h-[40px] px-4 rounded-full tami-gradient text-white text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-105 transition-all"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{dict.nav.login}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('register')}
                      className="min-h-[40px] px-4 rounded-full tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass)] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                      <span>{dict.auth.switchToRegister}</span>
                    </button>
                  </>
                )}
                <PWAInstallButton compact />
              </div>
            </GlassCard>
          )}

          {/* ================= 1b. TIN NHẮN VÀ TIỆN ÍCH ================= */}
          {view === 'messages_utils' && renderMessagesUtilitiesBlock()}

          {/* ================= 2. CÀI ĐẶT CHUNG ================= */}
          {view === 'general' && (
            <>
              {/* 1. Thông báo tin nhắn cuộc gọi trên thiết bị */}
              <GlassCard padding="md">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[var(--tami-accent-text)]" />
                      <span>Thông báo tin nhắn &amp; cuộc gọi trên thiết bị</span>
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed mt-1">
                      {notificationPermission === 'granted'
                        ? 'Đã bật nhận thông báo trên thiết bị này.'
                        : notificationPermission === 'denied'
                          ? 'Trình duyệt đang chặn thông báo. Hãy cấp quyền trong cài đặt trình duyệt.'
                          : 'Bật để nhận tin nhắn và cuộc gọi đến ngay cả khi thu nhỏ ứng dụng.'}
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={notificationPermission === 'granted'}
                    onChange={(val) => void handleToggleBrowserNotifications(val)}
                    ariaLabel="Thông báo tin nhắn và cuộc gọi trên thiết bị"
                    size="md"
                  />
                </div>
              </GlassCard>

              {/* 2. Giao diện hiển thị (chỉ bật sáng/tối, mặc định luôn bật tối) */}
              <GlassCard padding="md" className="space-y-4">
                <div className="flex items-center gap-2 border-b border-[var(--tami-divider)] pb-2.5">
                  <Sparkles className="w-4 h-4 text-[var(--tami-accent-text)]" />
                  <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
                    Giao diện hiển thị
                  </h2>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-2">
                      {theme === 'light' ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-sky-400" />
                      )}
                      <span>Chế độ tối</span>
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)]">
                      {theme === 'light'
                        ? 'Đang bật giao diện sáng.'
                        : 'Đang bật giao diện tối (mặc định).'}
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={theme !== 'light'}
                    onChange={(val) => setTheme(val ? 'dark' : 'light')}
                    ariaLabel="Bật hoặc tắt chế độ tối"
                    size="md"
                  />
                </div>

                <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                      Bố cục gọn gàng
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)]">
                      Thu gọn khoảng cách giữa các mục để hiển thị được nhiều nội dung hơn.
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={compactFeed}
                    onChange={setCompactFeed}
                    ariaLabel="Bố cục gọn gàng"
                    size="md"
                  />
                </div>

                <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                      Hiệu ứng hoa đào rơi
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)]">
                      Cánh hoa đào rơi nhẹ trên màn hình; chạm để ngắm cành đào nở hoa.
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={peachPetalsEnabled}
                    onChange={togglePeachPetals}
                    ariaLabel="Hiệu ứng hoa đào rơi"
                    size="md"
                  />
                </div>
              </GlassCard>

              {/* 3. Ngôn ngữ hệ thống — Con lăn chọn */}
              <GlassCard padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
                    Ngôn ngữ hệ thống
                  </h2>
                  <Languages className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
                </div>
                <p className="text-xs text-[var(--tami-text-muted)]">
                  Cuộn con lăn hoặc chạm vào ngôn ngữ bạn muốn sử dụng.
                </p>
                <LanguageWheelPicker
                  value={language}
                  onChange={(code) => {
                    setLanguage(code);
                    pushToast(`${dict.common.languageLabel}: ${code.toUpperCase()}`, 'success');
                  }}
                />
              </GlassCard>

              <TamiOsVersionCard />
            </>
          )}

          {/* ================= 3. GÓI ĐĂNG KÝ VÀ AI ================= */}
          {view === 'ai' && (
            <>
              {/* Cài đặt AI Beta */}
              <GlassCard padding="md" className="space-y-4">
                <div className="flex items-center gap-2.5 border-b border-[var(--tami-divider)] pb-2.5">
                  <img
                    src={TAMI_AI_LOGO_URL}
                    onError={(e) => {
                      const img = e.currentTarget as HTMLImageElement;
                      if (!img.dataset.fallbackUsed) {
                        img.dataset.fallbackUsed = '1';
                        img.src = TAMI_AI_LOGO_FALLBACK;
                      }
                    }}
                    alt="Tami AI"
                    className="w-5 h-5 object-contain shrink-0"
                  />
                  <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
                    Cài đặt AI Beta
                  </h2>
                </div>

                {/* Bật / Tắt AI — Deep-link target from Tami AI disabled state */}
                <div
                  ref={aiToggleRef}
                  className={`p-3 rounded-2xl transition-all duration-300 flex items-center justify-between gap-4 border ${
                    highlightAiToggle
                      ? 'bg-amber-500/15 border-amber-400 ring-2 ring-amber-400/60 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
                      : 'bg-[var(--tami-canvas-elevated)] border-[var(--tami-glass-border)]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--tami-text-primary)]">
                      {aiPrefs.aiEnabled ? 'Bật Tami AI' : 'AI đang tắt'}
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)]">
                      {aiPrefs.aiEnabled
                        ? 'Tắt công tắc này nếu bạn muốn tạm ngưng sử dụng Tami AI.'
                        : 'Gạt sang phải để kích hoạt lại Tami AI.'}
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={aiPrefs.aiEnabled}
                    onChange={(val) =>
                      updateAiPrefs(
                        { aiEnabled: val },
                        val ? 'Đã bật Tami AI.' : 'Đã tắt Tami AI.'
                      )
                    }
                    ariaLabel="Bật hoặc tắt Tami AI"
                    size="md"
                  />
                </div>

                {/* Xử lý AI siêu nhanh Beta */}
                <div className="pt-1 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-400" />
                      <span>Xử lý AI siêu nhanh Beta</span>
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)]">
                      Ưu tiên phản hồi tức thì, rút gọn độ trễ suy luận.
                    </p>
                  </div>
                  <IOSToggleSwitch
                    checked={aiPrefs.fastBeta}
                    onChange={(val) =>
                      updateAiPrefs(
                        { fastBeta: val },
                        val
                          ? 'Đã bật Xử lý AI siêu nhanh Beta.'
                          : 'Đã tắt Xử lý AI siêu nhanh Beta.'
                      )
                    }
                    ariaLabel="Xử lý AI siêu nhanh Beta"
                    size="md"
                  />
                </div>

                {/* Hey Tami — Gọi bằng giọng nói & Ghi nhớ giọng */}
                <div className="pt-3 border-t border-[var(--tami-divider)] space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => heyTami.openSetupModal(heyTami.settings.profile ? 3 : 0)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left group"
                    >
                      <span
                        className="w-10 h-10 rounded-[50%_50%_50%_8px] flex items-center justify-center shrink-0 text-white"
                        style={{
                          background: 'linear-gradient(100deg,#e5202e,#ff7a18 55%,#ffc81f)',
                        }}
                      >
                        <Mic className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--tami-text-primary)] flex items-center gap-1">
                          <span>“Hey Tami”</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                        </p>
                        <p className="text-xs text-[var(--tami-text-muted)] truncate">
                          {heyTami.settings.profile
                            ? heyTami.settings.enabled
                              ? heyTami.settings.onlyMyVoice
                                ? 'Đang nghe · Chỉ giọng của bạn'
                                : 'Đang nghe · Đã nhớ giọng'
                              : 'Đã nhớ giọng của bạn'
                            : 'Bật để luyện giọng và gọi rảnh tay'}
                        </p>
                      </div>
                    </button>
                    <IOSToggleSwitch
                      checked={heyTami.settings.enabled}
                      onChange={(val) => {
                        if (val && !heyTami.settings.profile) {
                          heyTami.openSetupModal(0);
                        } else {
                          heyTami.toggleEnabled(val);
                        }
                      }}
                      ariaLabel="Bật hoặc tắt Hey Tami"
                      size="md"
                    />
                  </div>
                  {heyTami.settings.profile && heyTami.settings.profile.env.length > 0 && (
                    <button
                      type="button"
                      onClick={() => heyTami.openSetupModal(3)}
                      className="w-full h-10 rounded-xl px-2.5 flex items-center gap-[2px] bg-[#ff7a18]/10 hover:bg-[#ff7a18]/15 transition"
                      aria-label="Mở cấu hình giọng nói Hey Tami"
                    >
                      {heyTami.settings.profile.env.map((v, i, arr) => {
                        const max = Math.max(...arr, 0.01);
                        return (
                          <i
                            key={i}
                            className="flex-1 rounded-full block bg-[#ff7a18]"
                            style={{ height: `${Math.max(3, 3 + (v / max) * 26)}px` }}
                          />
                        );
                      })}
                    </button>
                  )}
                </div>

                {/* Ký ức AI */}
                <div className="pt-3 border-t border-[var(--tami-divider)] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                        <Brain className="w-4 h-4 text-sky-400" />
                        <span>Ký ức AI (Lưu trữ ký ức)</span>
                      </p>
                      <p className="text-xs text-[var(--tami-text-muted)]">
                        Ghi nhớ thông tin bạn chia sẻ như tên, sở thích để trả lời chính xác lần sau.
                      </p>
                    </div>
                    <IOSToggleSwitch
                      checked={aiPrefs.memoryEnabled}
                      onChange={(val) =>
                        updateAiPrefs(
                          { memoryEnabled: val },
                          val ? 'Đã bật Ký ức AI.' : 'Đã tắt Ký ức AI.'
                        )
                      }
                      ariaLabel="Ký ức AI"
                      size="md"
                    />
                  </div>

                  {/* Hộp Ký ức AI */}
                  <div className="rounded-2xl bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--tami-text-primary)]">
                        Hộp ký ức ({aiMemories.length})
                      </p>
                      {aiMemories.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            clearAiMemories();
                            setAiMemories([]);
                            pushToast('Đã xóa toàn bộ Ký ức AI.', 'info');
                          }}
                          className="text-[11px] font-semibold text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          Xóa tất cả
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newMemoryInput}
                        onChange={(e) => setNewMemoryInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddManualMemory();
                          }
                        }}
                        placeholder="Ví dụ: Tên tôi là Minh, thích lập trình React..."
                        className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-xs text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus:border-amber-400/60"
                      />
                      <button
                        type="button"
                        onClick={handleAddManualMemory}
                        aria-label="Thêm ký ức"
                        className="min-h-[38px] px-3 rounded-xl tami-gradient text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Lưu</span>
                      </button>
                    </div>

                    {aiMemories.length === 0 ? (
                      <p className="text-xs text-[var(--tami-text-muted)] italic py-1">
                        Chưa có ký ức nào. Khi bạn giới thiệu tên hoặc sở thích trong Tami AI, hệ thống sẽ tự lưu tại đây.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {aiMemories.map((item) => (
                          <div
                            key={item.id}
                            className="px-3 py-2 rounded-xl bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] flex items-center justify-between gap-2"
                          >
                            <span className="text-xs text-[var(--tami-text-primary)] leading-snug break-words min-w-0">
                              {item.text}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = removeAiMemory(item.id);
                                setAiMemories(next);
                              }}
                              aria-label="Xóa ký ức này"
                              className="w-7 h-7 rounded-lg hover:bg-red-500/15 text-[var(--tami-text-muted)] hover:text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </GlassCard>

              {/* Chọn mô hình AI mặc định */}
              <GlassCard padding="md" className="space-y-3">
                <div className="border-b border-[var(--tami-divider)] pb-2.5">
                  <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
                    Chọn mô hình AI
                  </h2>
                  <p className="text-xs text-[var(--tami-text-muted)] mt-0.5">
                    Mặc định là Tự động. Bạn có thể chọn trực tiếp Flash, Pro hoặc Ultra.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TAMI_MODEL_TIERS.map((tier) => {
                    const active = aiPrefs.selectedTier === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => handleSelectModelTier(tier.id)}
                        className={`p-3.5 rounded-2xl text-left border transition-all cursor-pointer ${
                          active
                            ? 'bg-gradient-to-br from-orange-500/18 to-amber-500/10 border-amber-400/70 ring-1 ring-amber-400/40'
                            : 'tami-glass-subtle border-[var(--tami-glass-border)] hover:bg-[var(--tami-glass)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--tami-text-primary)]">
                            {tier.name}
                          </span>
                          {active && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-bold">
                              Đang chọn
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[var(--tami-accent-text)] mt-0.5">
                          {tier.subtitle}
                        </p>
                        <p className="text-[11.5px] text-[var(--tami-text-muted)] mt-1 leading-relaxed">
                          {tier.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </GlassCard>

              {/* 3 Gói đăng ký Plus / Pro / Ultra */}
              <div className="space-y-2">
                <h2 className="text-base font-bold text-[var(--tami-text-primary)] px-1">
                  Gói đăng ký Tami AI
                </h2>
                <TamiAiPlanCards
                  selectedPlan={aiPrefs.selectedPlan}
                  onSelectPlan={handleSelectPlan}
                />
              </div>

              {/* Preserved QR activation & Admin QR generator */}
              <AiPackageSubscriptionSection />
            </>
          )}

          {/* ================= 4. CÀI ĐẶT TIN NHẮN VÀ CUỘC GỌI ================= */}
          {view === 'calls_messages' && (
            <>
              {renderPrivacySecurityBlock()}
              {renderMessagesUtilitiesBlock()}
              {renderAudioNotificationsBlock()}
              <AccountVerificationSection />
              <AccountLifecycleSection />
            </>
          )}

          {/* ================= 5. QUYỀN RIÊNG TƯ VÀ BẢO MẬT ================= */}
          {view === 'privacy' && renderPrivacySecurityBlock()}

          {/* ================= QUẢN TRỊ VIÊN ================= */}
          {view === 'admin' && (
            <>
              <AccountVerificationSection />
              <AiPackageSubscriptionSection />
            </>
          )}
        </motion.div>
      </AnimatePresence>

      <PolicyModal
        open={policyModalTab !== null}
        initialTab={policyModalTab ?? 'terms'}
        onClose={() => setPolicyModalTab(null)}
      />

      <Modal
        open={logoutAllOpen}
        onClose={() => {
          if (!isRevokingAll) setLogoutAllOpen(false);
        }}
        title="Đăng xuất tất cả thiết bị"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div className="text-xs text-[var(--tami-text-primary)] space-y-1 leading-relaxed">
              <p className="font-bold">Thu hồi toàn bộ phiên đăng nhập hiện có</p>
              <p className="text-[var(--tami-text-secondary)]">
                Thao tác này sẽ thu hồi mã làm mới Firebase Auth và buộc tất cả các thiết bị, trình duyệt hoặc tab khác đang đăng nhập tài khoản của bạn phải đăng xuất ngay lập tức.
              </p>
            </div>
          </div>

          {logoutAllError && (
            <div className="p-3 rounded-2xl bg-red-500/12 border border-red-500/35 text-xs text-red-500 font-semibold">
              {logoutAllError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isRevokingAll}
              onClick={() => setLogoutAllOpen(false)}
              className="min-h-[40px] px-4 rounded-full tami-glass-subtle text-xs font-bold text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] transition-colors disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isRevokingAll}
              onClick={async () => {
                setLogoutAllError(null);
                setIsRevokingAll(true);
                try {
                  await logoutAllDevices();
                  setLogoutAllOpen(false);
                } catch (err: any) {
                  setLogoutAllError(
                    err?.message ||
                      'Không thể thu hồi phiên trên các thiết bị. Vui lòng thử lại.'
                  );
                } finally {
                  setIsRevokingAll(false);
                }
              }}
              className="min-h-[40px] px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {isRevokingAll && <TamiGradientSpinner size={14} color="#FFFFFF" />}
              <span>Xác nhận đăng xuất tất cả</span>
            </button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
}
