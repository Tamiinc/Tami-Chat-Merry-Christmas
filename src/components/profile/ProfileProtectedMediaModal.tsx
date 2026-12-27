import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { LiquidGlassCloseButton } from '@/src/components/ui/LiquidGlassCloseButton';

export interface ProfileProtectedMediaModalProps {
  open: boolean;
  onClose: () => void;
  imageUrl?: string | null;
  mediaType: 'avatar' | 'cover';
  displayName: string;
  isProtected: boolean;
  onCaptureBlockedNotice?: (msg: string) => void;
}

export function ProfileProtectedMediaModal({
  open,
  onClose,
  imageUrl,
  mediaType,
  displayName,
  isProtected,
  onCaptureBlockedNotice,
}: ProfileProtectedMediaModalProps) {
  const [shieldReason, setShieldReason] = useState<string | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shieldTimerRef = useRef<number | null>(null);

  const triggerShield = useCallback(
    (reason: string, notify = false) => {
      if (!isProtected) return;
      setShieldReason(reason);
      if (shieldTimerRef.current !== null) {
        window.clearTimeout(shieldTimerRef.current);
      }
      if (notify && onCaptureBlockedNotice) {
        onCaptureBlockedNotice('Hình ảnh đã được mã hóa — không thể chụp ảnh hoặc quay màn hình.');
      }
    },
    [isProtected, onCaptureBlockedNotice]
  );

  // Close cleanly on Escape
  useEffect(() => {
    if (!open) {
      setShieldReason(null);
      return;
    }

    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [open, onClose]);

  // Multi-layer anti-screenshot, anti-screen-recording & Android FLAG_SECURE bridge
  useEffect(() => {
    if (!open || !isProtected) return;

    // Optional native Android WebView / TWA FLAG_SECURE bridge hook
    try {
      (window as any).AndroidBridge?.setSecureFlag?.(true);
    } catch {}

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerShield('blackout');
      } else {
        setShieldReason(null);
      }
    };

    const onWindowBlur = () => {
      triggerShield('blackout');
    };

    const onWindowFocus = () => {
      if (!document.hidden) {
        setShieldReason(null);
      }
    };

    const onBeforePrint = () => {
      triggerShield('blackout', false);
    };

    const onKeyDownOrUp = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const isPrintScreen = key === 'printscreen' || e.keyCode === 44;
      const isMacShot = e.metaKey && e.shiftKey && ['3', '4', '5', '6', 's'].includes(key);
      const isWinSnip = (e.metaKey || e.ctrlKey) && e.shiftKey && key === 's';
      const isPrintOrSave = (e.ctrlKey || e.metaKey) && ['p', 's', 'u'].includes(key);

      if (isPrintScreen || isMacShot || isWinSnip || isPrintOrSave) {
        try {
          e.preventDefault();
          e.stopPropagation();
        } catch {}

        if (isPrintScreen && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText('').catch(() => {});
        }
        triggerShield('Hình ảnh đã được mã hóa — không thể chụp hoặc sao chép màn hình.', true);
      }
    };

    // Guard browser-initiated screen capture (`getDisplayMedia`) while viewer is open
    const mediaDevices = navigator.mediaDevices as MediaDevices | undefined;
    const origGetDisplayMedia = mediaDevices?.getDisplayMedia?.bind(mediaDevices);
    if (mediaDevices && origGetDisplayMedia) {
      try {
        (mediaDevices as any).getDisplayMedia = async (...args: any[]) => {
          triggerShield('Không thể quay màn hình khi đang xem ảnh đã được mã hóa.', true);
          throw new DOMException('Encrypted profile media prevents screen capture.', 'NotAllowedError');
        };
      } catch {}
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('keydown', onKeyDownOrUp, true);
    window.addEventListener('keyup', onKeyDownOrUp, true);

    return () => {
      try {
        (window as any).AndroidBridge?.setSecureFlag?.(false);
      } catch {}
      if (mediaDevices && origGetDisplayMedia) {
        try {
          (mediaDevices as any).getDisplayMedia = origGetDisplayMedia;
        } catch {}
      }
      if (shieldTimerRef.current !== null) {
        window.clearTimeout(shieldTimerRef.current);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('keydown', onKeyDownOrUp, true);
      window.removeEventListener('keyup', onKeyDownOrUp, true);
    };
  }, [open, isProtected, triggerShield]);

  // Render protected photo to HTML5 <canvas> when CORS allows, isolating raw image URL from drag/save
  useEffect(() => {
    setCanvasReady(false);
    setCanvasFailed(false);
    if (!open || !imageUrl || !isProtected) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      try {
        const canvas = canvasRef.current;
        const size = mediaType === 'avatar' ? 720 : 880;
        const targetH = mediaType === 'avatar' ? 720 : 660;
        canvas.width = size;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setCanvasFailed(true);
          return;
        }
        ctx.clearRect(0, 0, size, targetH);

        if (mediaType === 'avatar') {
          // Cover-fit into square canvas
          const scale = Math.max(size / img.width, targetH / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          ctx.drawImage(img, (size - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
        } else {
          // Ambient blurred backdrop + crisp full uncropped cover image centered
          ctx.save();
          ctx.filter = 'blur(26px) brightness(0.65)';
          const bgScale = Math.max(size / img.width, targetH / img.height);
          ctx.drawImage(
            img,
            (size - img.width * bgScale) / 2,
            (targetH - img.height * bgScale) / 2,
            img.width * bgScale,
            img.height * bgScale
          );
          ctx.restore();

          const fgScale = Math.min(size / img.width, targetH / img.height);
          const drawW = img.width * fgScale;
          const drawH = img.height * fgScale;
          ctx.drawImage(img, (size - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
        }

        setCanvasReady(true);
      } catch {
        setCanvasFailed(true);
      }
    };

    img.onerror = () => {
      if (!cancelled) setCanvasFailed(true);
    };

    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [open, imageUrl, mediaType, isProtected]);

  if (typeof document === 'undefined') return null;

  const mediaTitle = mediaType === 'avatar' ? 'Ảnh đại diện' : 'Ảnh bìa';

  return createPortal(
    <AnimatePresence>
      {open && imageUrl && (
        <motion.div
          key="tami-profile-media-viewer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-label={`${mediaTitle} của ${displayName}`}
          className="fixed inset-0 z-[130] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md select-none"
          onClick={onClose}
          onContextMenu={(e) => {
            if (isProtected) e.preventDefault();
          }}
        >
          {/* Floating Close Button */}
          <LiquidGlassCloseButton
            size="md"
            tone="dark"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            ariaLabel="Đóng"
            className="!fixed top-[calc(16px+env(safe-area-inset-top,0px))] right-4 sm:right-6 z-30"
          />

          {isProtected ? (
            /* CLEAN DIRECT IMAGE DISPLAY — BLACKS OUT PURE BLACK ON LEAVE, RESTORES ON RETURN */
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 6 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              onCopy={(e) => e.preventDefault()}
              style={{ WebkitTouchCallout: 'none', userSelect: 'none' }}
              className="relative w-[min(92vw,520px)] rounded-[28px] overflow-hidden bg-black shadow-2xl select-none"
            >
              <div
                className={`relative w-full overflow-hidden bg-black ${
                  mediaType === 'avatar' ? 'aspect-square' : 'aspect-[4/3]'
                }`}
              >
                <div className="tami-protected-media-stage relative w-full h-full">
                  <canvas
                    ref={canvasRef}
                    aria-label={`${mediaTitle} của ${displayName}`}
                    className={`w-full h-full object-cover pointer-events-none select-none transition-opacity duration-150 ${
                      canvasReady && !canvasFailed ? 'opacity-100' : 'opacity-0 absolute inset-0'
                    }`}
                  />

                  {(!canvasReady || canvasFailed) && (
                    <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                      {mediaType === 'cover' && (
                        <img
                          src={imageUrl}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 brightness-75 pointer-events-none select-none"
                        />
                      )}
                      <img
                        src={imageUrl}
                        alt={`${mediaTitle} của ${displayName}`}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className={`relative z-10 w-full h-full pointer-events-none select-none ${
                          mediaType === 'avatar' ? 'object-cover' : 'object-contain'
                        }`}
                        style={{ WebkitUserDrag: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties}
                      />
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 z-20"
                    onContextMenu={(e) => e.preventDefault()}
                    onDragStart={(e) => e.preventDefault()}
                    onMouseDown={(e) => {
                      if (e.button === 2) e.preventDefault();
                    }}
                  />
                </div>

                {shieldReason && (
                  <div className="fixed inset-0 z-[99999] bg-black" aria-hidden="true" />
                )}

                <div className="tami-protected-media-print-fallback absolute inset-0 bg-black" />
              </div>
            </motion.div>
          ) : (
            /* STANDARD UNPROTECTED PREVIEW WHEN OWNER DISABLED PROTECTION IN SETTINGS */
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 6 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-[min(92vw,520px)] rounded-[30px] bg-[#161923] border border-white/15 p-3 sm:p-4 shadow-2xl overflow-hidden"
            >
              <div
                className={`w-full overflow-hidden rounded-[22px] bg-black/40 ${
                  mediaType === 'avatar' ? 'aspect-square' : 'aspect-video'
                }`}
              >
                <img
                  src={imageUrl}
                  alt={`${mediaTitle} của ${displayName}`}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full ${mediaType === 'avatar' ? 'object-cover' : 'object-contain'}`}
                />
              </div>
              <div className="pt-3 pb-1 px-2 flex items-center justify-between gap-2 text-xs text-white/80">
                <span className="font-bold text-white truncate">{displayName}</span>
                <span className="text-white/60 shrink-0">{mediaTitle}</span>
              </div>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
