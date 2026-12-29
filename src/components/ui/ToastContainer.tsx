import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { useAppState } from '@/src/context/AppStateContext';
import { DYNAMIC_ISLAND_EVENT, type DynamicIslandEventDetail } from '@/src/lib/ui/dynamicIsland';

interface ActiveBanner {
  id: string;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  fromToastId?: string;
}

export function ToastContainer() {
  const { toasts, dismissToast } = useAppState();
  const [banner, setBanner] = useState<ActiveBanner | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedQuick, setCopiedQuick] = useState(false);

  const notiRef = useRef<HTMLDivElement | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const lastSproutedIdRef = useRef<string | null>(null);
  const swipeRef = useRef<{ startY: number | null; moved: boolean }>({
    startY: null,
    moved: false,
  });

  const clearTimer = useCallback(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const closeBanner = useCallback(
    (toastId?: string) => {
      clearTimer();
      setIsExpanded(false);
      setCopiedQuick(false);
      setBanner(null);
      if (toastId) {
        dismissToast(toastId);
      }
    },
    [clearTimer, dismissToast]
  );

  const scheduleAutoHide = useCallback(
    (toastId?: string, ms = 4000) => {
      clearTimer();
      autoHideTimerRef.current = window.setTimeout(() => {
        closeBanner(toastId);
      }, ms);
    },
    [clearTimer, closeBanner]
  );

  // Sync from global app toasts
  useEffect(() => {
    const latest = toasts[toasts.length - 1];
    if (!latest) {
      setBanner((prev) => (prev?.fromToastId ? null : prev));
      return;
    }
    const titleMap: Record<ActiveBanner['tone'], string> = {
      success: 'Thành công',
      warning: 'Lưu ý',
      error: 'Cảnh báo',
      info: 'Thông báo',
    };
    setIsExpanded(false);
    setCopiedQuick(false);
    setBanner({
      id: latest.id,
      title: titleMap[latest.tone] || 'Thông báo',
      message: latest.message,
      tone: latest.tone,
      fromToastId: latest.id,
    });
    scheduleAutoHide(latest.id, 4000);
  }, [toasts, scheduleAutoHide]);

  // Listen to explicit showDynamicIsland events
  useEffect(() => {
    const onDynamicEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<DynamicIslandEventDetail>).detail;
      if (!detail?.label) return;
      const id = `island-${Date.now()}`;
      setIsExpanded(false);
      setCopiedQuick(false);
      setBanner({
        id,
        title: detail.mode === 'face' ? 'Xác thực' : 'Thông báo',
        message: detail.label,
        tone: 'info',
      });
      scheduleAutoHide(undefined, detail.autoHideMs ?? 3800);
    };
    window.addEventListener(DYNAMIC_ISLAND_EVENT, onDynamicEvent);
    return () => {
      window.removeEventListener(DYNAMIC_ISLAND_EVENT, onDynamicEvent);
      clearTimer();
    };
  }, [scheduleAutoHide, clearTimer]);

  // Diagonal sprout animation from top-left whenever a new banner appears
  useEffect(() => {
    const el = notiRef.current;
    if (!banner || !el) return;
    if (lastSproutedIdRef.current === banner.id) return;
    lastSproutedIdRef.current = banner.id;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof el.animate !== 'function') return;

    const savedFilter = el.style.backdropFilter;
    const savedWebkitFilter = (el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string })
      .webkitBackdropFilter;
    el.style.backdropFilter = '';
    (el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = '';

    const anim = el.animate(
      [
        { scale: '0.12 0.1', borderRadius: '60px', opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { scale: '1 1', borderRadius: '34px', opacity: 1 },
      ],
      { duration: 760, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
    anim.onfinish = () => {
      if (el.isConnected && savedFilter) {
        el.style.backdropFilter = savedFilter;
        (el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
          savedWebkitFilter || savedFilter;
      }
    };
  }, [banner]);

  if (!banner) return null;

  const Icon =
    banner.tone === 'success'
      ? CheckCircle2
      : banner.tone === 'warning' || banner.tone === 'error'
        ? AlertTriangle
        : banner.tone === 'info'
          ? Bell
          : Info;

  const iconTint =
    banner.tone === 'success'
      ? 'text-emerald-400'
      : banner.tone === 'warning'
        ? 'text-amber-400'
        : banner.tone === 'error'
          ? 'text-rose-400'
          : 'text-white';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.tami-noti-more button')) return;
    swipeRef.current.startY = e.clientY;
    swipeRef.current.moved = false;
    e.currentTarget.style.transition = 'none';
    clearTimer();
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
    const dy = startY - e.clientY;
    const isUpSwipe = dy > 20;
    const isTap = Math.abs(dy) < 6 && !swipeRef.current.moved;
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

    if (isUpSwipe) {
      closeBanner(banner.fromToastId);
      return;
    }

    if (isTap) {
      setIsExpanded((prev) => {
        const next = !prev;
        if (!next) {
          scheduleAutoHide(banner.fromToastId, 4000);
        }
        return next;
      });
    } else if (!isExpanded) {
      scheduleAutoHide(banner.fromToastId, 4000);
    }
  };

  const handleCopyMessage = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      void navigator.clipboard?.writeText(banner.message);
      setCopiedQuick(true);
      window.setTimeout(() => {
        closeBanner(banner.fromToastId);
      }, 650);
    } catch {
      closeBanner(banner.fromToastId);
    }
  };

  return (
    <div
      id="tami-noti"
      ref={notiRef}
      role="status"
      aria-live="polite"
      data-lg-refract-key={`${banner.id}-${isExpanded ? 'big' : 'compact'}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className={`tami-lg-refract tami-noti-show ${isExpanded ? 'tami-noti-big' : ''}`}
    >
      <span className="tami-noti-ic" aria-hidden="true">
        <Icon className={`w-6 h-6 ${iconTint}`} strokeWidth={1.9} />
      </span>

      <div className="tami-noti-body">
        <div className="flex items-center justify-between gap-2">
          <b className="font-semibold text-[14px] truncate">{banner.title}</b>
          <small className="text-[12px] opacity-60 shrink-0">bây giờ</small>
        </div>
        <p className="m-0 mt-0.5 text-[13.5px] leading-snug line-clamp-2 opacity-90">
          {banner.message}
        </p>

        <div className="tami-noti-more">
          <button type="button" onClick={handleCopyMessage}>
            {copiedQuick ? 'Đã sao chép' : 'Sao chép'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              closeBanner(banner.fromToastId);
            }}
          >
            Đã đọc
          </button>
        </div>
      </div>
    </div>
  );
}
