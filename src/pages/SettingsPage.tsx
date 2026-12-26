import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  ChevronDown,
  ChevronRight,
  Eye,
  FileText,
  Languages,
  Loader2,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Play,
  QrCode,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Sunset,
  User,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { Avatar } from '@/src/components/ui/Avatar';
import { IOSToggleSwitch } from '@/src/components/ui/IOSToggleSwitch';
import { LiquidGlassSegmentedDock } from '@/src/components/ui/LiquidGlassSegmentedDock';
import { Modal } from '@/src/components/ui/Modal';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { SolidPhoneSvgIcon } from '@/src/components/ui/TamiIcons';
import { AccountVerificationSection } from '@/src/components/settings/AccountVerificationSection';
import { AccountLifecycleSection } from '@/src/components/settings/AccountLifecycleSection';
import { AiPackageSubscriptionSection } from '@/src/components/settings/AiPackageSubscriptionSection';
import { TamiOsVersionCard } from '@/src/components/settings/TamiOsVersionCard';
import { PolicyModal } from '@/src/components/legal/PolicyModal';
import type { PolicyDocumentId } from '@/src/data/policies';
import { useTheme } from '@/src/context/ThemeContext';
import { useLanguage } from '@/src/context/LanguageContext';
import {
  getPeachPetalsEnabled,
  setPeachPetalsEnabled,
} from '@/src/components/effects/FallingPeachBlossomBranches';
import { SUPPORTED_LANGUAGES } from '@/src/i18n/translations';
import { useAppState } from '@/src/context/AppStateContext';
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
import type {
  CallRingtonePresetId,
  CallRingtoneSettings,
  PresencePrivacy,
  UserProfile,
} from '@/src/types/tami';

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
  const [ipFirewallGuard, setIpFirewallGuard] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tami_ip_firewall_strict') !== 'false';
    } catch {
      return true;
    }
  });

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
    ).then((profiles) => {
      if (cancelled) return;
      const next: Record<string, UserProfile> = {};
      for (const p of profiles) {
        if (p) next[p.id] = p;
      }
      setBlockedProfilesMap((prev) => ({ ...prev, ...next }));
    }).catch(() => {});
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
      val ? 'Đã bật hiệu ứng cánh hoa đào rơi.' : 'Đã tắt hiệu ứng cánh hoa đào rơi.',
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
        ? `Đã đặt thời gian tự hủy mặc định: ${sec === 86400 ? '24 giờ' : sec === 604800 ? '7 ngày' : '30 ngày'}.`
        : 'Đã tắt tự hủy tin nhắn mặc định.',
      'success'
    );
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
        pushToast('Đã hủy đăng ký thông báo đẩy Web Push cho thiết bị này.', 'info');
        return;
      }
      const res = await requestBrowserNotifications();
      const pushRes = res === 'granted' ? await subscribeIncomingCallWebPush() : null;
      const st = await inspectWebPushStatus();
      setWebPushStatus(st);
      if (res === 'granted') {
        pushToast(
          pushRes?.ok
            ? 'Đã bật thông báo cuộc gọi đến & tin nhắn nền (Web Push).'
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-2xl mx-auto space-y-4 pb-32 sm:pb-36"
    >
      <div className="px-1">
        <h1 className="text-2xl font-bold tracking-tight tami-gradient-text">
          {dict.settings.title}
        </h1>
      </div>

      {/* TamiOS 27.1 Version & Real Update Check Card */}
      <TamiOsVersionCard />

      {/* 1. Tài khoản & Hồ sơ cá nhân (Account) */}
      <GlassCard padding="md" className="space-y-4">
        <div className="border-b border-[var(--tami-divider)] pb-2.5">
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <User className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>1. {dict.settings.accountSectionTitle}</span>
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="md" />
            <div className="min-w-0">
              <p className="text-base font-bold text-[var(--tami-text-primary)] truncate">
                {isAuthenticated
                  ? currentUser.name
                  : dict.brandName}
              </p>
              <p className="text-xs text-[var(--tami-text-muted)] truncate">
                {isAuthenticated
                  ? `@${currentUser.username}`
                  : dict.auth.loginSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => openUserProfile(currentUser.id)}
                  className="min-h-[40px] px-4 rounded-full tami-glass-subtle text-xs font-bold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                  <span>{dict.nav.profile}</span>
                </button>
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
          </div>
        </div>

        {/* Real-time Push / Browser Notifications Row */}
        <div className="pt-3 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              {dict.settings.notificationSwitchLabel}
            </p>
            <p className="text-xs text-[var(--tami-text-muted)] leading-relaxed mt-0.5">
              {notificationPermission === 'granted'
                ? dict.common.onLabel
                : notificationPermission === 'denied'
                  ? dict.notifications.permissionPromptDesc
                  : dict.notifications.permissionPromptTitle}
            </p>
          </div>
          <IOSToggleSwitch
            checked={notificationPermission === 'granted'}
            onChange={(val) => void handleToggleBrowserNotifications(val)}
            ariaLabel={dict.settings.notificationSwitchLabel}
            size="md"
          />
        </div>

        <div className="pt-3 border-t border-[var(--tami-divider)] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => navigate('notifications')}
            className="min-h-[42px] px-4 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-2 transition-colors"
          >
            <Bell className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>{dict.nav.notifications}</span>
            {unreadNotificationsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full tami-gradient text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
            <ChevronRight className="w-3.5 h-3.5 text-[var(--tami-text-muted)]" />
          </button>

          <PWAInstallButton compact />
        </div>
      </GlassCard>

      {/* Gói Tami AI & Bộ tạo / quét mã QR kích hoạt gói (Plus, Pro, Max, Tami Business) */}
      <AiPackageSubscriptionSection />

      {/* Mục 2: Quyền riêng tư & bảo mật (Privacy & Security) */}
      <GlassCard padding="md" className="space-y-3">
        <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[var(--tami-accent-text)]" />
          <span>2. {dict.settings.privacySectionTitle}</span>
        </h2>

        <div className="divide-y divide-[var(--tami-divider)]">
          {/* Avatar & Cover Anti-Capture Protection */}
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Bảo vệ ảnh đại diện & ảnh bìa
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Khung mã hóa chống chụp màn hình và tải xuống.
              </p>
            </div>
            <IOSToggleSwitch
              checked={avatarProtection}
              onChange={toggleAvatarProtection}
              ariaLabel="Bảo vệ ảnh đại diện và ảnh bìa"
              size="md"
            />
          </div>

          {/* 3-Tier Presence Privacy (Bật / Người theo dõi / Tắt) */}
          <div className="py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[var(--tami-accent-text)]" />
                <span>Trạng thái hoạt động</span>
              </p>
              <span className="text-xs text-[var(--tami-text-muted)]">
                {(() => {
                  const tier: PresencePrivacy =
                    currentUser.presencePrivacy ||
                    (currentUser.showLastSeen === false ? 'nobody' : 'everyone');
                  if (tier === 'everyone') return 'Mọi người';
                  if (tier === 'followers') return 'Người theo dõi';
                  return 'Đang ẩn';
                })()}
              </span>
            </div>
            <LiquidGlassSegmentedDock<PresencePrivacy>
              ariaLabel="Trạng thái hoạt động"
              size="sm"
              value={
                currentUser.presencePrivacy ||
                (currentUser.showLastSeen === false ? 'nobody' : 'everyone')
              }
              onChange={(tier) => {
                const labelMap: Record<PresencePrivacy, string> = {
                  everyone: 'Bật',
                  followers: 'Người theo dõi',
                  nobody: 'Tắt',
                };
                void updateProfile({
                  presencePrivacy: tier,
                  showLastSeen: tier !== 'nobody',
                });
                pushToast(`Đã cập nhật trạng thái hoạt động: ${labelMap[tier]}.`, 'success');
              }}
              options={[
                { id: 'everyone', label: 'Bật' },
                { id: 'followers', label: 'Người theo dõi' },
                { id: 'nobody', label: 'Tắt' },
              ]}
            />
          </div>

          {/* Email Search */}
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Tìm kiếm bằng Email
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Cho phép người khác tìm tài khoản của bạn qua email.
              </p>
            </div>
            <IOSToggleSwitch
              checked={currentUser.allowEmailSearch ?? false}
              onChange={(val) => updateProfile({ allowEmailSearch: val })}
              ariaLabel="Cho phép tìm kiếm tài khoản bằng Email"
              size="md"
            />
          </div>

          {/* Tường lửa bảo vệ IP lạ & VPN */}
          <div className="py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Tường lửa bảo vệ IP lạ &amp; VPN
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Tự động chặn kết nối từ IP đáng ngờ, VPN hoặc vùng mạng rủi ro cao.
              </p>
            </div>
            <IOSToggleSwitch
              checked={ipFirewallGuard}
              onChange={(val) => {
                setIpFirewallGuard(val);
                try {
                  localStorage.setItem('tami_ip_firewall_strict', val ? 'true' : 'false');
                  window.dispatchEvent(new Event('tami-firewall-pref-changed'));
                } catch {}
                pushToast(
                  val
                    ? 'Đã bật chế độ tường lửa bảo vệ IP nghiêm ngặt.'
                    : 'Đã chuyển tường lửa sang chế độ tiêu chuẩn.',
                  'info'
                );
              }}
              ariaLabel="Tường lửa bảo vệ IP lạ và VPN"
              size="md"
            />
          </div>

          {/* Blocked Users Management (Collapsible) */}
          <div className="pt-2.5 space-y-2">
            <button
              type="button"
              onClick={() => setShowBlockedList((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left py-1"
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

            {showBlockedList && (
              blockedUserIds.length === 0 ? (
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
              )
            )}
          </div>
        </div>
      </GlassCard>

      {/* Mục 3: Cài đặt tin nhắn (Chat Settings) */}
      <GlassCard padding="md" className="space-y-3">
        <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[var(--tami-accent-text)]" />
          <span>3. {dict.settings.chatSectionTitle}</span>
        </h2>

        <div className="space-y-3.5">
          <div>
            <label className="text-sm font-semibold text-[var(--tami-text-primary)] block mb-1">
              Thời gian tự hủy tin nhắn mặc định
            </label>
            <p className="text-xs text-[var(--tami-text-muted)] mb-2.5">
              Áp dụng thời gian tự xóa mặc định cho các cuộc trò chuyện mới.
            </p>
            <LiquidGlassSegmentedDock<string>
              ariaLabel="Thời gian tự hủy tin nhắn mặc định"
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

          <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Nhấn Enter để gửi tin nhắn
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Tự động gửi khi nhấn Enter, Shift + Enter để xuống dòng.
              </p>
            </div>
            <IOSToggleSwitch
              checked={enterToSend}
              onChange={toggleEnterToSend}
              ariaLabel="Nhấn Enter để gửi tin nhắn"
              size="md"
            />
          </div>

          <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
                Tự động tải phương tiện (Hình ảnh & Video)
              </p>
              <p className="text-xs text-[var(--tami-text-muted)]">
                Tải ảnh và video tự động khi có kết nối mạng ổn định.
              </p>
            </div>
            <IOSToggleSwitch
              checked={autoDownload}
              onChange={toggleAutoDownload}
              ariaLabel="Tự động tải phương tiện"
              size="md"
            />
          </div>
        </div>
      </GlassCard>

      {/* Mục 4: Giao diện & hiển thị (Appearance & Display) */}
      <GlassCard padding="md" className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>4. {dict.settings.appearanceTitle}</span>
          </h2>
          <p className="text-sm text-[var(--tami-text-secondary)] mt-0.5">
            {dict.settings.appearanceDesc}
          </p>
        </div>

        {/* 3 Theme Modes: Dark, Light, Night Mode */}
        <div className="space-y-2">
          <LiquidGlassSegmentedDock<'dark' | 'light' | 'night'>
            ariaLabel="Chọn giao diện hiển thị"
            size="md"
            value={theme}
            onChange={(nextTheme) => setTheme(nextTheme)}
            options={[
              { id: 'dark', label: dict.settings.darkLabel, icon: <Moon className="w-4 h-4" /> },
              { id: 'light', label: dict.settings.lightLabel, icon: <Sun className="w-4 h-4" /> },
              { id: 'night', label: dict.settings.nightLabel, icon: <Sunset className="w-4 h-4" /> },
            ]}
          />
          <p className="text-xs text-[var(--tami-text-muted)] px-1">
            {theme === 'dark'
              ? 'Nền tối hiện đại, tương phản sắc nét.'
              : theme === 'light'
                ? 'Giao diện nền sáng trang nhã.'
                : 'Tông ấm dịu mắt, giảm ánh sáng xanh.'}
          </p>
        </div>

        <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4 min-h-[44px]">
          <div>
            <p className="text-sm font-medium text-[var(--tami-text-primary)]">
              {dict.settings.compactFeedLabel}
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Thu gọn khoảng cách giữa các bài đăng trên bảng tin.
            </p>
          </div>
          <IOSToggleSwitch
            checked={compactFeed}
            onChange={setCompactFeed}
            ariaLabel={dict.settings.compactFeedLabel}
            size="md"
          />
        </div>

        <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-4 min-h-[44px]">
          <div>
            <p className="text-sm font-medium text-[var(--tami-text-primary)]">
              Hiệu ứng cánh hoa đào rơi
            </p>
            <p className="text-xs text-[var(--tami-text-muted)]">
              Cánh hoa đào hồng phấn rơi từ trên cao; chạm vào một cánh hoa để ngắm cành đào nở hoa từ bên phải.
            </p>
          </div>
          <IOSToggleSwitch
            checked={peachPetalsEnabled}
            onChange={togglePeachPetals}
            ariaLabel="Bật hoặc tắt hiệu ứng cánh hoa đào rơi"
            size="md"
          />
        </div>
      </GlassCard>

      {/* Mục 5: Âm thanh, Nhạc chuông cuộc gọi & Thông báo đẩy */}
      <GlassCard padding="md" className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
            <SolidPhoneSvgIcon size={16} className="w-4 h-4 text-[var(--tami-accent-text)]" />
            <span>5. {dict.settings.audioSectionTitle}</span>
          </h2>
          <Volume2 className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        {/* Fixed Ringtone Details */}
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
              aria-label={
                previewingSound === 'preset:rooftop'
                  ? 'Dừng nghe thử Rock Top Lemonade'
                  : 'Nghe thử Rock Top Lemonade'
              }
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
              aria-label={
                previewingSound === 'preset:waiting'
                  ? 'Dừng nghe thử Clear Morning Time'
                  : 'Nghe thử Clear Morning Time'
              }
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

        {/* Volume Slider, Sound ON/OFF, Vibration ON/OFF */}
        <div className="pt-2 border-t border-[var(--tami-divider)] space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="tami-ringtone-volume" className="font-semibold text-[var(--tami-text-primary)]">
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

        {/* Collapsible Audio Cues Verification */}
        <div className="pt-2 border-t border-[var(--tami-divider)] space-y-2">
          <button
            type="button"
            onClick={() => setShowAudioCues((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-[var(--tami-text-muted)] hover:text-[var(--tami-text-primary)] py-0.5"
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

        {/* Background Web Push Status */}
        <div className="pt-2.5 border-t border-[var(--tami-divider)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--tami-text-primary)]">
              Thông báo cuộc gọi nền (Web Push)
            </p>
            <p className="text-xs text-[var(--tami-text-muted)] truncate">
              {webPushStatus?.subscribed ? 'Đã bật nhận cuộc gọi nền.' : 'Nhận cuộc gọi đến khi ẩn ứng dụng.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isPushBusy}
            onClick={() => void handleToggleBrowserNotifications(!webPushStatus?.subscribed)}
            className="min-h-[36px] px-3.5 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] shrink-0 disabled:opacity-50"
          >
            {isPushBusy
              ? 'Đang xử lý...'
              : webPushStatus?.subscribed
                ? 'Tắt Push'
                : 'Bật Push'}
          </button>
        </div>
      </GlassCard>

      {/* Mục 6: Xác minh tài khoản & Doanh nghiệp (QR Tami + Kiểm duyệt) */}
      <AccountVerificationSection />

      {/* Ngôn ngữ hệ thống */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[var(--tami-text-primary)]">
            {dict.settings.languageTitle}
          </h2>
          <Languages className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {SUPPORTED_LANGUAGES.map((item) => {
            const active = language === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLanguage(item.code);
                  pushToast(`${dict.common.languageLabel}: ${item.nativeName}`, 'success');
                }}
                className={`min-h-[46px] px-3 py-2 rounded-2xl text-left flex items-center justify-between gap-2 transition-all ${
                  active
                    ? 'bg-[var(--tami-canvas-elevated)] text-[var(--tami-text-primary)] border border-[#F59E0B] ring-1 ring-[#F59E0B]/35 shadow-sm'
                    : 'tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] border border-[var(--tami-glass-border)]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
                    {item.nativeName}
                  </p>
                  <p className="text-[10px] text-[var(--tami-text-muted)] truncate">
                    {item.englishName}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                    active
                      ? 'tami-gradient text-white'
                      : 'bg-black/10 dark:bg-white/10 text-[var(--tami-text-muted)]'
                  }`}
                >
                  {item.shortCode}
                </span>
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* Pháp lý & Chính sách (v27.1) */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
              <span>7. {dict.settings.legalSectionTitle}</span>
            </h2>
            <p className="text-xs text-[var(--tami-text-muted)] mt-0.5">
              Phiên bản 27.1 · TamiOS 27.1 · TimeSO™
            </p>
          </div>
          <ShieldCheck className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setPolicyModalTab('terms')}
            className="min-h-[48px] px-3.5 py-2.5 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-3 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--tami-text-primary)] truncate">
                Điều khoản dịch vụ
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)]">
                Phiên bản 27.1
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setPolicyModalTab('privacy')}
            className="min-h-[48px] px-3.5 py-2.5 rounded-2xl tami-glass-subtle hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-left flex items-center justify-between gap-3 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--tami-text-primary)] truncate">
                Chính sách quyền riêng tư
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)]">
                Bảo mật TimeSO™
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--tami-text-muted)] shrink-0" />
          </button>
        </div>
      </GlassCard>

      {/* Mục 8 (Cuối Cài đặt): Tài khoản và bảo mật → Vô hiệu hóa hoặc xóa tài khoản */}
      <AccountLifecycleSection />

      {/* Bottom Client IP Address */}
      <div className="pt-1 pb-2 flex items-center justify-center gap-1.5 text-xs text-[var(--tami-text-muted)] tabular-nums">
        <span>{dict.tamiOs.ipAddressLabel || 'Địa chỉ IP'}:</span>
        <span className="font-mono font-semibold text-[var(--tami-text-secondary)]">
          {clientIp || 'Đang xác định...'}
        </span>
      </div>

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
                    err?.message || 'Không thể thu hồi phiên trên các thiết bị. Vui lòng thử lại.'
                  );
                } finally {
                  setIsRevokingAll(false);
                }
              }}
              className="min-h-[40px] px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {isRevokingAll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Xác nhận đăng xuất tất cả</span>
            </button>
          </div>
        </div>
      </Modal>
    </motion.div>
  );
}
