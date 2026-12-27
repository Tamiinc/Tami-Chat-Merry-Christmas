import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  captureBottomDockStrip,
  captureElementBackdropStrip,
  getLatestCapturedStrip,
  requestStripCapture,
  subscribeBackdropStrip,
  type CapturedStrip,
} from '@/src/lib/liquidGlass/backdropStripCapture';
import {
  isSharedWebGLAvailable,
  releaseSharedDockTexture,
  renderSharedDockToCanvas,
  subscribeSharedWebGLReady,
} from '@/src/lib/liquidGlass/sharedDockRenderer';

export interface DockOpticsUniforms {
  lensCenterX: number;
  lensWidth: number;
  lensHeight: number;
  lensActive: number;
  restX: number;
  restWidth: number;
  restHeight: number;
  showRest: boolean;
  velocity: number;
  isInteracting?: boolean;
}

export interface DockWebGLSurfaceHandle {
  syncOptics: (optics: DockOpticsUniforms) => void;
}

interface DockWebGLSurfaceProps {
  isDark: boolean;
  paddingPx?: number;
  triggerKey?: string;
  captureMode?: 'bottom-dock' | 'element';
  excludeSelector?: string;
  onWebGLReadyChange?: (ready: boolean) => void;
  className?: string;
}

export const DockWebGLSurface = forwardRef<DockWebGLSurfaceHandle, DockWebGLSurfaceProps>(
  function DockWebGLSurface(
    {
      isDark,
      paddingPx = 44,
      triggerKey,
      captureMode = 'bottom-dock',
      excludeSelector = '.tami-webgl-switcher-shell',
      onWebGLReadyChange,
      className = '',
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const textureKeyRef = useRef<object>({});
    const localCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const elementCacheRef = useRef<{
      strip: CapturedStrip | null;
      dirty: boolean;
      ts: number;
      version: number;
      lastRectKey: string;
    }>({
      strip: null,
      dirty: true,
      ts: 0,
      version: 0,
      lastRectKey: '',
    });

    const cachedMetricsRef = useRef<{
      cssW: number;
      cssH: number;
      left: number;
      top: number;
      width: number;
      height: number;
      valid: boolean;
    }>({
      cssW: 0,
      cssH: 0,
      left: 0,
      top: 0,
      width: 0,
      height: 0,
      valid: false,
    });

    const renderScheduledRef = useRef(false);
    const elementCaptureTimerRef = useRef<number | null>(null);

    const opticsRef = useRef<DockOpticsUniforms>({
      lensCenterX: 48,
      lensWidth: 84,
      lensHeight: 48,
      lensActive: 0,
      restX: 48,
      restWidth: 84,
      restHeight: 48,
      showRest: true,
      velocity: 0,
      isInteracting: false,
    });

    const propsRef = useRef({ isDark, paddingPx, captureMode, excludeSelector });
    propsRef.current = { isDark, paddingPx, captureMode, excludeSelector };

    const onReadyRef = useRef(onWebGLReadyChange);
    onReadyRef.current = onWebGLReadyChange;

    const refreshMetrics = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) {
        cachedMetricsRef.current.valid = false;
        return false;
      }
      cachedMetricsRef.current = {
        cssW: Math.max(4, canvas.offsetWidth || rect.width),
        cssH: Math.max(4, canvas.offsetHeight || rect.height),
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        valid: true,
      };
      return true;
    }, []);

    const drawFrame = useCallback(
      (overrideOptics?: DockOpticsUniforms, forceRecapture = false) => {
        const canvas = canvasRef.current;
        if (!canvas || document.visibilityState === 'hidden') return;

        const o = overrideOptics ?? opticsRef.current;
        const interacting = Boolean(o.isInteracting);

        // During active high-FPS drag/spring frames, reuse cached layout metrics (zero reflow!)
        if (!interacting || !cachedMetricsRef.current.valid || forceRecapture) {
          if (!refreshMetrics()) return;
        }
        const m = cachedMetricsRef.current;
        if (!m.valid || m.width < 4 || m.height < 4) return;

        const {
          isDark: darkMode,
          paddingPx: pad,
          captureMode: mode,
          excludeSelector: exclSel,
        } = propsRef.current;

        let captured: CapturedStrip | null = null;
        let forceUpload = false;

        if (mode === 'element') {
          const cache = elementCacheRef.current;
          const rectKey = `${Math.round(m.left)}:${Math.round(m.top)}:${Math.round(m.width)}:${Math.round(m.height)}:${darkMode ? 1 : 0}`;
          const moved = cache.lastRectKey !== rectKey;
          const needsCapture =
            !cache.strip || (!interacting && (forceRecapture || cache.dirty || moved));

          if (needsCapture) {
            const shellEl =
              (canvas.closest(exclSel) as HTMLElement | null) ??
              canvas.parentElement?.parentElement ??
              canvas;
            if (!localCaptureCanvasRef.current) {
              localCaptureCanvasRef.current = document.createElement('canvas');
            }
            const nextStrip = captureElementBackdropStrip(
              shellEl,
              localCaptureCanvasRef.current,
              exclSel
            );
            if (nextStrip) {
              cache.version += 1;
              cache.strip = { ...nextStrip, version: cache.version };
              cache.dirty = false;
              cache.ts = performance.now();
              cache.lastRectKey = rectKey;
              forceUpload = true;
            }
          }
          captured = cache.strip;
        } else {
          captured = getLatestCapturedStrip() ?? captureBottomDockStrip();
        }

        if (!captured) {
          if (mode !== 'element') requestStripCapture(0);
          return;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
        const targetW = Math.max(4, Math.round(m.cssW * dpr));
        const targetH = Math.max(4, Math.round(m.cssH * dpr));

        const ok = renderSharedDockToCanvas(canvas, {
          textureKey: textureKeyRef.current,
          bgCanvas: captured.canvas,
          bgVersion: captured.version,
          forceUpload,
          cssW: m.cssW,
          cssH: m.cssH,
          targetW,
          targetH,
          viewportRect: {
            left: m.left,
            top: m.top,
            width: m.width,
            height: m.height,
          },
          stripRect: captured.rect,
          pad,
          lensCenterX: o.lensCenterX,
          lensWidth: o.lensWidth,
          lensHeight: o.lensHeight,
          lensActive: o.lensActive,
          restX: o.restX,
          restWidth: o.restWidth,
          restHeight: o.restHeight,
          showRest: o.showRest,
          velocity: o.velocity,
          isDark: darkMode,
        });

        onReadyRef.current?.(ok);
      },
      [refreshMetrics]
    );

    const scheduleDraw = useCallback(
      (forceRecapture = false) => {
        if (forceRecapture && propsRef.current.captureMode === 'element') {
          elementCacheRef.current.dirty = true;
        }
        if (renderScheduledRef.current || document.visibilityState === 'hidden') return;
        renderScheduledRef.current = true;
        window.requestAnimationFrame(() => {
          renderScheduledRef.current = false;
          drawFrame(undefined, forceRecapture);
        });
      },
      [drawFrame]
    );

    useImperativeHandle(
      ref,
      () => ({
        syncOptics(nextOptics: DockOpticsUniforms) {
          opticsRef.current = nextOptics;
          drawFrame(nextOptics, false);
        },
      }),
      [drawFrame]
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const available = isSharedWebGLAvailable();
      onReadyRef.current?.(available);

      const unsubReady = subscribeSharedWebGLReady((ready) => {
        onReadyRef.current?.(ready);
        if (ready) {
          scheduleDraw(true);
        }
      });

      const resizeObserver = new ResizeObserver(() => {
        cachedMetricsRef.current.valid = false;
        if (propsRef.current.captureMode === 'element') {
          elementCacheRef.current.dirty = true;
          scheduleDraw(true);
        } else {
          requestStripCapture(16);
          scheduleDraw(false);
        }
      });
      resizeObserver.observe(canvas);

      let cleanupCapture: (() => void) | undefined;

      if (captureMode === 'bottom-dock') {
        cleanupCapture = subscribeBackdropStrip(() => {
          cachedMetricsRef.current.valid = false;
          scheduleDraw(false);
        });
      } else {
        const markDirtyAndSchedule = () => {
          cachedMetricsRef.current.valid = false;
          elementCacheRef.current.dirty = true;
          if (opticsRef.current.isInteracting) return;
          if (elementCaptureTimerRef.current !== null) return;
          elementCaptureTimerRef.current = window.setTimeout(() => {
            elementCaptureTimerRef.current = null;
            scheduleDraw(true);
          }, 60);
        };
        const onImmediate = () => {
          cachedMetricsRef.current.valid = false;
          elementCacheRef.current.dirty = true;
          scheduleDraw(true);
        };

        window.addEventListener('scroll', markDirtyAndSchedule, { passive: true, capture: true });
        window.addEventListener('resize', markDirtyAndSchedule, { passive: true });
        document.addEventListener('visibilitychange', onImmediate);
        if (document.fonts?.ready) {
          document.fonts.ready.then(onImmediate).catch(() => {});
        }

        cleanupCapture = () => {
          if (elementCaptureTimerRef.current !== null) {
            window.clearTimeout(elementCaptureTimerRef.current);
            elementCaptureTimerRef.current = null;
          }
          window.removeEventListener('scroll', markDirtyAndSchedule, { capture: true });
          window.removeEventListener('resize', markDirtyAndSchedule);
          document.removeEventListener('visibilitychange', onImmediate);
        };
      }

      // Initial paint + short settle paint for animated cards (e.g. AuthPages fade-in)
      scheduleDraw(true);
      const settleTimer = window.setTimeout(() => {
        cachedMetricsRef.current.valid = false;
        if (propsRef.current.captureMode === 'element') {
          elementCacheRef.current.dirty = true;
        } else {
          requestStripCapture(0);
        }
        scheduleDraw(true);
      }, 260);

      const texKey = textureKeyRef.current;
      return () => {
        window.clearTimeout(settleTimer);
        unsubReady();
        resizeObserver.disconnect();
        cleanupCapture?.();
        releaseSharedDockTexture(texKey);
      };
    }, [captureMode, scheduleDraw]);

    useEffect(() => {
      cachedMetricsRef.current.valid = false;
      if (captureMode === 'bottom-dock') {
        requestStripCapture(0);
        scheduleDraw(false);
      } else {
        elementCacheRef.current.dirty = true;
        scheduleDraw(true);
      }
    }, [isDark, triggerKey, paddingPx, captureMode, scheduleDraw]);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`dock-webgl-canvas ${className}`}
      />
    );
  }
);
