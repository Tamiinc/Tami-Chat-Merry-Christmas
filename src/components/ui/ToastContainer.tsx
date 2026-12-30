import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAppState } from '@/src/context/AppStateContext';
import {
  DYNAMIC_ISLAND_EVENT,
  type DynamicIslandEventDetail,
  type LiquidNotificationKind,
} from '@/src/lib/ui/dynamicIsland';
import { vibrateNotification } from '@/src/lib/ui/haptics';
import { callAudioManager } from '@/src/lib/audio/callAudioManager';

interface ActiveBanner {
  id: string;
  kind: LiquidNotificationKind;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  fromToastId?: string;
  actionLabel?: string;
  secondaryLabel?: string;
  iconUrl?: string;
  iconFallbackUrl?: string;
  openOnTap?: boolean;
  onAction?: () => void;
}

// Exact soft rounded SVG paths from the Liquid Glass UI reference
const ICON_PATHS: Record<'msg' | 'chat' | 'call' | 'mail' | 'cal' | 'bell', React.ReactNode> = {
  msg: (
    <path d="M12 4c5 0 9 3.2 9 7.4s-4 7.400-9 7.400q-1.200 0-2.400-.3Q7.500 20.200 5 20.500q1.300-1.400 1.400-3.200C4.300 16 3 13.800 3 11.400 3 7.200 7 4 12 4z" />
  ),
  chat: (
    <>
      <rect x="2.5" y="4" width="13" height="10" rx="5" />
      <path d="M18 9.500c2.200.6 3.500 2.300 3.500 4.300 0 1.500-.7 2.700-1.800 3.500q0 1.400 1 2.400-2 0-3.400-1.200-3.800.6-6.300-1.500" />
    </>
  ),
  call: (
    <path d="M5.500 3.500q1.500-.8 2.500.3l2 3q.7 1.200-.3 2.200l-1 1q1.800 3.500 5.300 5.300l1-1q1-1 2.200-.3l3 2q1.100 1 .3 2.500-1.200 2.300-4 2C9.500 19.800 4.200 14.500 3.500 7.500q-.3-2.800 2-4z" />
  ),
  mail: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="5" />
      <path d="M6 9.500l4.500 3.200q1.500 1 3 0L18 9.500" />
    </>
  ),
  cal: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="5" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  bell: (
    <path d="M12 3.500c-3.600 0-6 2.600-6 6.200 0 3.800-1 4.800-1.800 5.800q-.7 1.500 1 1.500h13.600q1.700 0 1-1.500c-.8-1-1.800-2-1.800-5.800 0-3.600-2.400-6.200-6-6.200zM10 20.500q2 1.200 4 0" />
  ),
};

const PHONE_BTN_SVG = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6.500 3h3l1.600 4.600-2.200 1.600a12 12 0 0 0 5.900 5.900l1.600-2.200L21 14.500v3a3 3 0 0 1-3.200 3C9.900 20 4 14.100 3.500 6.200A3 3 0 0 1 6.500 3z" />
  </svg>
);

const KIND_GRADIENTS: Record<LiquidNotificationKind, string> = {
  msg: 'linear-gradient(#5ff777,#0dbc29)',
  messenger: 'linear-gradient(#b14cff,#1877f2)',
  chat: 'linear-gradient(#40c8ff,#0066d6)',
  call: 'linear-gradient(#5ff777,#0dbc29)',
  mail: 'linear-gradient(#4fc3ff,#1560e8)',
  post: 'linear-gradient(#4fc3ff,#1560e8)',
  cal: 'linear-gradient(#ff7a6e,#e8261c)',
  bell: 'linear-gradient(#3a3a46,#14141c)',
};

function resolveIconKey(kind: LiquidNotificationKind): keyof typeof ICON_PATHS {
  if (kind === 'messenger' || kind === 'msg') return 'msg';
  if (kind === 'post' || kind === 'mail') return 'mail';
  return kind;
}

// Exact Liquid smooth spring equation — DO NOT ALTER
function spring(t: number, w0: number, z = 0.78): number {
  const wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
}

export function ToastContainer() {
  const {
    toasts,
    dismissToast,
    activeCall,
    acceptedCallId,
    currentUser,
    acceptIncomingCall,
    rejectIncomingCall,
  } = useAppState();

  const [banner, setBanner] = useState<ActiveBanner | null>(null);
  const [isShown, setIsShown] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedQuick, setCopiedQuick] = useState(false);

  const notiRef = useRef<HTMLDivElement | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const swapTimerRef = useRef<number | null>(null);
  const lastAnimatedKeyRef = useRef<string | null>(null);
  const swipeRef = useRef<{ startY: number | null; moved: boolean }>({
    startY: null,
    moved: false,
  });

  const incomingCall =
    activeCall &&
    currentUser.id &&
    activeCall.callerId !== currentUser.id &&
    activeCall.status === 'ringing' &&
    acceptedCallId !== activeCall.id
      ? activeCall
      : null;

  const isCallMode = Boolean(incomingCall);

  const clearTimers = useCallback(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (swapTimerRef.current !== null) {
      window.clearTimeout(swapTimerRef.current);
      swapTimerRef.current = null;
    }
  }, []);

  const hideBanner = useCallback(
    (toastId?: string) => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
      setIsShown(false);
      setIsExpanded(false);
      setCopiedQuick(false);
      if (toastId) {
        dismissToast(toastId);
      }
    },
    [dismissToast]
  );

  const scheduleAutoHide = useCallback(
    (toastId?: string, ms = 4000) => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
      autoHideTimerRef.current = window.setTimeout(() => {
        hideBanner(toastId);
      }, ms);
    },
    [hideBanner]
  );

  const presentBanner = useCallback(
    (next: ActiveBanner, autoHideMs = 4000) => {
      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      setIsExpanded(false);
      setCopiedQuick(false);
      setBanner(next);
      setIsShown(true);
      scheduleAutoHide(next.fromToastId, autoHideMs);
    },
    [scheduleAutoHide]
  );

  // Sync incoming ringing call ringtone + continuous [85, 100, 85, 500] vibration loop
  useEffect(() => {
    if (incomingCall) {
      clearTimers();
      setIsExpanded(false);
      setIsShown(true);
      void callAudioManager.playIncomingRing();
      return () => {
        callAudioManager.stopAll();
      };
    }
    return undefined;
  }, [incomingCall?.id, clearTimers]);

  // Hide call banner cleanly when call stops ringing (and no regular toast is shown)
  useEffect(() => {
    if (!incomingCall && !banner) {
      setIsShown(false);
    }
  }, [incomingCall, banner]);

  // Sync from global app toasts
  useEffect(() => {
    const latest = toasts[toasts.length - 1];
    if (!latest || isCallMode) return;
    const titleMap: Record<ActiveBanner['tone'], string> = {
      success: 'Thành công',
      warning: 'Lưu ý',
      error: 'Cảnh báo',
      info: 'Thông báo',
    };
    const kindMap: Record<ActiveBanner['tone'], LiquidNotificationKind> = {
      success: 'msg',
      warning: 'cal',
      error: 'cal',
      info: 'bell',
    };
    presentBanner(
      {
        id: latest.id,
        kind: kindMap[latest.tone] || 'bell',
        title: titleMap[latest.tone] || 'Thông báo',
        message: latest.message,
        tone: latest.tone,
        fromToastId: latest.id,
      },
      4000
    );
  }, [toasts, isCallMode, presentBanner]);

  // Listen to explicit showDynamicIsland / showLiquidNotification events
  useEffect(() => {
    const onDynamicEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<DynamicIslandEventDetail>).detail;
      if (!detail?.label || isCallMode) return;
      const nextKind: LiquidNotificationKind = detail.kind || 'bell';
      const defaultTitle =
        detail.mode === 'face'
          ? 'Xác thực'
          : nextKind === 'post'
            ? 'Bài đăng mới'
            : nextKind === 'msg' || nextKind === 'chat'
              ? 'Tin nhắn'
              : 'Thông báo';
      presentBanner(
        {
          id: `liquid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: nextKind,
          title: detail.title || defaultTitle,
          message: detail.label,
          tone: 'info',
          actionLabel: detail.actionLabel,
          secondaryLabel: detail.secondaryLabel,
          iconUrl: detail.iconUrl,
          iconFallbackUrl: detail.iconFallbackUrl,
          openOnTap: detail.openOnTap,
          onAction: detail.onAction,
        },
        detail.autoHideMs ?? 4000
      );
    };
    window.addEventListener(DYNAMIC_ISLAND_EVENT, onDynamicEvent);
    return () => {
      window.removeEventListener(DYNAMIC_ISLAND_EVENT, onDynamicEvent);
      clearTimers();
    };
  }, [isCallMode, presentBanner, clearTimers]);

  const activeKey = incomingCall ? `call-${incomingCall.id}` : isShown && banner ? banner.id : null;

  // Exact Liquid smooth spring entry + child blur-to-sharp animation + notification vibration
  useEffect(() => {
    const el = notiRef.current;
    if (!activeKey || !el) {
      lastAnimatedKeyRef.current = null;
      return;
    }
    if (lastAnimatedKeyRef.current === activeKey) return;
    lastAnimatedKeyRef.current = activeKey;

    if (!isCallMode) {
      vibrateNotification();
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof el.animate !== 'function') return;

    const styleWithWebkit = el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string };
    const bf = el.style.backdropFilter;
    const wbf = styleWithWebkit.webkitBackdropFilter || '';
    el.style.backdropFilter = '';
    styleWithWebkit.webkitBackdropFilter = '';

    const speed = 0.72;
    const z = 0.95 - 80 / 160;
    const s0 = 0.34;
    const keyframes = Array.from({ length: 61 }, (_, i) => {
      const t = (i / 60) * 1.2;
      const x = i < 60 ? spring(t, 14, z) : 1;
      const y = i < 60 ? spring(t, 12, z * 0.85) : 1;
      const m = i < 60 ? spring(t, 13, z) : 1;
      return {
        translate: `0 ${-50 * (1 - m)}px`,
        scale: `${s0 + (1 - s0) * x} ${0.6 + 0.4 * y}`,
        borderRadius: `${Math.max(28, 40 - 12 * y)}px`,
        opacity: Math.min(1, i / 5),
      };
    });

    const anim = el.animate(keyframes, {
      duration: 1200 / speed,
      easing: 'linear',
    });
    anim.onfinish = () => {
      if (el.isConnected) {
        el.style.backdropFilter = bf;
        styleWithWebkit.webkitBackdropFilter = wbf || bf;
      }
    };

    Array.from(el.children).forEach((child) => {
      if (child instanceof HTMLElement && typeof child.animate === 'function') {
        child.animate(
          [
            { filter: 'blur(10px)', opacity: 0.3 },
            { filter: 'blur(0)', opacity: 1 },
          ],
          { duration: 480 / speed, easing: 'ease-in-out' }
        );
      }
    });
  }, [activeKey, isCallMode]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('#tami-noti-cb, .tami-noti-more button')) return;
    swipeRef.current.startY = e.clientY;
    swipeRef.current.moved = false;
    e.currentTarget.style.transition = 'none';
    if (!isCallMode && autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const startY = swipeRef.current.startY;
    if (startY === null) return;
    const d = e.clientY - startY;
    if (Math.abs(d) >= 6) swipeRef.current.moved = true;
    e.currentTarget.style.translate = `0 ${(d < 0 ? d : d * 0.2).toFixed(1)}px`;
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const startY = swipeRef.current.startY;
    if (startY === null) return;
    const up = startY - e.clientY > 20;
    const tap = Math.abs(startY - e.clientY) < 6 && !isCallMode;
    swipeRef.current.startY = null;

    e.currentTarget.style.transition = '';
    e.currentTarget.style.translate = '';

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (up && !isCallMode) {
      hideBanner(banner?.fromToastId);
      return;
    }

    if (tap) {
      if (banner?.openOnTap && banner.onAction) {
        const fn = banner.onAction;
        hideBanner(banner.fromToastId);
        fn();
        return;
      }
      setIsExpanded((prev) => {
        const next = !prev;
        if (!next && banner) {
          scheduleAutoHide(banner.fromToastId, 4000);
        }
        return next;
      });
    } else if (!isCallMode && banner && !isExpanded) {
      scheduleAutoHide(banner.fromToastId, 4000);
    }
  };

  const handlePrimaryAction = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (banner?.onAction) {
      const fn = banner.onAction;
      hideBanner(banner.fromToastId);
      fn();
      return;
    }
    if (!banner) return;
    try {
      void navigator.clipboard?.writeText(banner.message);
      setCopiedQuick(true);
      window.setTimeout(() => {
        hideBanner(banner.fromToastId);
      }, 650);
    } catch {
      hideBanner(banner.fromToastId);
    }
  };

  const visibleKind: LiquidNotificationKind = isCallMode ? 'call' : banner?.kind || 'bell';
  const iconKey = resolveIconKey(visibleKind);
  const iconBg = KIND_GRADIENTS[visibleKind];
  const displayTitle = isCallMode
    ? incomingCall?.callerName || 'Cuộc gọi'
    : banner?.title || 'Thông báo';
  const displayMessage = isCallMode ? 'Cuộc gọi đến…' : banner?.message || '';
  const visible = isCallMode || (isShown && Boolean(banner));

  const className = [
    'tami-lg-refract',
    visible ? 'tami-noti-show' : '',
    !isCallMode && isExpanded ? 'tami-noti-big' : '',
    isCallMode ? 'tami-noti-call tami-noti-ring' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      id="tami-noti"
      ref={notiRef}
      role="status"
      aria-live={isCallMode ? 'assertive' : 'polite'}
      aria-hidden={!visible}
      data-lg-refract-key={`${activeKey || 'idle'}-${isExpanded ? 'big' : 'compact'}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className={className}
    >
      <span
        className="tami-noti-ic overflow-hidden"
        aria-hidden="true"
        style={{ background: !isCallMode && banner?.iconUrl ? '#ffffff' : iconBg }}
      >
        {!isCallMode && banner?.iconUrl ? (
          <img
            src={banner.iconUrl}
            alt=""
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement;
              if (banner.iconFallbackUrl && !img.dataset.fallbackUsed) {
                img.dataset.fallbackUsed = '1';
                img.src = banner.iconFallbackUrl;
              }
            }}
            className="w-full h-full object-cover rounded-full"
          />
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {ICON_PATHS[iconKey]}
          </svg>
        )}
      </span>

      <div className="tami-noti-body">
        <div className="flex items-center justify-between gap-2">
          <b className="truncate">{displayTitle}</b>
          <small className="shrink-0">bây giờ</small>
        </div>
        <div className="truncate mt-0.5 text-[14.5px] opacity-95">{displayMessage}</div>

        <div className="tami-noti-more">
          <button type="button" onClick={handlePrimaryAction}>
            {banner?.actionLabel
              ? banner.actionLabel
              : copiedQuick
                ? 'Đã sao chép'
                : 'Sao chép'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              hideBanner(banner?.fromToastId);
            }}
          >
            {banner?.secondaryLabel || 'Đã đọc'}
          </button>
        </div>
      </div>

      <div id="tami-noti-cb" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          style={{ background: '#ff3b30' }}
          aria-label="Từ chối"
          onClick={() => {
            if (incomingCall) {
              void rejectIncomingCall(incomingCall);
            }
          }}
        >
          <span style={{ rotate: '135deg', display: 'flex' }}>{PHONE_BTN_SVG}</span>
        </button>
        <button
          type="button"
          style={{ background: '#30d158' }}
          aria-label="Nghe"
          onClick={() => {
            if (incomingCall) {
              void acceptIncomingCall(incomingCall);
            }
          }}
        >
          {PHONE_BTN_SVG}
        </button>
      </div>
    </div>
  );
}
