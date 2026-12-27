import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DockWebGLSurface,
  type DockWebGLSurfaceHandle,
} from '@/src/components/navigation/DockWebGLSurface';
import { setStripCapturePaused } from '@/src/lib/liquidGlass/backdropStripCapture';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';
import { useTheme } from '@/src/context/ThemeContext';
import { SolidPhoneSvgIcon } from '@/src/components/ui/TamiIcons';
import type { RouteId } from '@/src/types/tami';

type DockTabId = 'chat' | 'ai' | 'calls' | 'settings';

interface DockTabConfig {
  id: DockTabId;
  label: string;
  badge?: number;
  renderIcon: () => React.ReactNode;
}

interface TabSlotMetric {
  id: DockTabId;
  left: number;
  width: number;
  center: number;
}

const DOCK_WEBGL_PAD = 44;

function DockSvgIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.95}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="dock-tab-svg shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function LiquidGlassDock() {
  const {
    route,
    navigate,
    unreadChatsCount,
    isChatThreadOpen,
    isChatSidebarCollapsed,
  } = useAppState();
  const { dict } = useLanguage();
  const { theme } = useTheme();
  const isDark = theme === 'dark' || theme === 'night' || route === 'chat' || route === 'profile';

  const shellRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<DockWebGLSurfaceHandle | null>(null);
  const itemRefs = useRef<Record<DockTabId, HTMLButtonElement | null>>({
    chat: null,
    ai: null,
    calls: null,
    settings: null,
  });

  const [pillWidth, setPillWidth] = useState(86);
  const [isHeld, setIsHeld] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isLensActive, setIsLensActive] = useState(false);
  const [dragHoverTab, setDragHoverTab] = useState<DockTabId | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  // Start visible on crisp CSS glass fallback; upgrade seamlessly once WebGL confirms frame 1
  const [webGLReady, setWebGLReady] = useState(false);

  const slotsCacheRef = useRef<TabSlotMetric[]>([]);
  const hasPositionedRef = useRef(false);
  const heightRef = useRef(58);
  const routeRef = useRef<RouteId>(route);
  const navigateRef = useRef(navigate);
  routeRef.current = route;
  navigateRef.current = navigate;

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    downTabId: null as DockTabId | null,
    moved: false,
    minCenter: 44,
    maxCenter: 320,
    slots: [] as TabSlotMetric[],
  });

  const springRef = useRef({
    x: 48,
    vx: 0,
    targetX: 48,
    restX: 48,
    restWidth: 86,
    targetRestWidth: 86,
    lensActive: 0,
    targetLensActive: 0,
    tapGliding: false,
    showRest: true,
    rafId: null as number | null,
    lastTime: 0,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChangeMq = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChangeMq);
    return () => mq.removeEventListener('change', onChangeMq);
  }, []);

  // Exact original 4 dock icons & labels
  const tabs: DockTabConfig[] = useMemo(
    () => [
      {
        id: 'chat',
        label: dict.nav.chat,
        badge: unreadChatsCount,
        renderIcon: () => (
          <DockSvgIcon>
            <path d="M4.5 11.5C4.5 7.63 7.86 4.5 12 4.5C16.14 4.5 19.5 7.63 19.5 11.5C19.5 15.37 16.14 18.5 12 18.5C10.72 18.5 9.51 18.2 8.46 17.68L4.75 19L5.65 15.48C4.92 14.32 4.5 12.96 4.5 11.5Z" />
          </DockSvgIcon>
        ),
      },
      {
        id: 'ai',
        label: 'Tami AI',
        renderIcon: () => (
          <img
            src="https://i.ibb.co/Kjq5TcJG/file-00000000730c81faad11af42bd438366.png"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src =
                '/assets/aistudio/49c0bafb-69f9-4862-834e-dd856b2b79fa_632c9e01.png';
            }}
            alt=""
            className="dock-tab-ai-img w-[21px] h-[21px] object-contain shrink-0"
            draggable={false}
          />
        ),
      },
      {
        id: 'calls',
        label: dict.nav.calls,
        renderIcon: () => <SolidPhoneSvgIcon size={18} className="dock-tab-svg" />,
      },
      {
        id: 'settings',
        label: dict.nav.settings,
        renderIcon: () => (
          <DockSvgIcon>
            <circle cx="12" cy="12" r="3.1" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
          </DockSvgIcon>
        ),
      },
    ],
    [dict.nav.chat, dict.nav.calls, dict.nav.settings, unreadChatsCount]
  );

  const isDockRoute = (value: RouteId): value is DockTabId =>
    value === 'chat' || value === 'ai' || value === 'calls' || value === 'settings';

  const activeDockTab: DockTabId | null = dragHoverTab ?? (isDockRoute(route) ? route : null);

  // Measure unscaled slot coordinates safely; never cache zero-width hidden layout
  const measureSlots = useCallback((): TabSlotMetric[] => {
    const shell = shellRef.current;
    if (!shell) return [];
    const rowEl = rowRef.current;
    const prevRowTransform = rowEl ? rowEl.style.transform : '';
    if (rowEl && prevRowTransform) rowEl.style.transform = '';

    const shellRect = shell.getBoundingClientRect();
    if (shellRect.width < 40 || shellRect.height < 20) {
      if (rowEl && prevRowTransform) rowEl.style.transform = prevRowTransform;
      return [];
    }

    heightRef.current = shell.offsetHeight || Math.round(shellRect.height) || 58;
    const slots = tabs.map((tab) => {
      const btn = itemRefs.current[tab.id];
      if (!btn) return { id: tab.id, left: 4, width: 78, center: 43 };
      const r = btn.getBoundingClientRect();
      const left = r.left - shellRect.left;
      return {
        id: tab.id,
        left,
        width: r.width,
        center: left + r.width * 0.5,
      };
    });

    if (rowEl && prevRowTransform) rowEl.style.transform = prevRowTransform;

    slotsCacheRef.current = slots;
    return slots;
  }, [tabs]);

  // Unified single-coordinate painter shared with DockWebGLSurface (same engine as LiquidGlassWebGLSwitcher)
  const applyOptics = useCallback(() => {
    const s = springRef.current;
    const dockH = heightRef.current || 58;
    const restH = Math.max(24, dockH - 8);
    const restW = Math.max(40, s.restWidth);

    // Balanced overflowing lens on hold/drag/tap-glide (~12% wider, ~24% taller than capsule)
    const raisedW = restW * 1.12;
    const raisedH = dockH * 1.24;
    const stretch = Math.min(10, Math.abs(s.vx) * 0.012);

    const lensW = restW + (raisedW - restW) * s.lensActive + stretch;
    const lensH = restH + (raisedH - restH) * s.lensActive - stretch * 0.3;

    // Lock single coordinate invariant: resting pill & raised lens never split into two pills
    s.restX = s.x;

    surfaceRef.current?.syncOptics({
      lensCenterX: s.x,
      lensWidth: lensW,
      lensHeight: lensH,
      lensActive: s.lensActive,
      restX: s.x,
      restWidth: restW,
      restHeight: restH,
      showRest: s.showRest,
      velocity: s.vx,
    });

    const rowEl = rowRef.current;
    if (rowEl) {
      const breathX = 1 - s.lensActive * 0.035;
      const breathY = 1 - s.lensActive * 0.06;
      rowEl.style.transform =
        s.lensActive > 0.001 ? `scale(${breathX.toFixed(4)}, ${breathY.toFixed(4)})` : '';
      rowEl.style.setProperty('--lens-lift', s.lensActive.toFixed(3));
    }

    // Keep fallback pill synced strictly when WebGL is unavailable
    const pillEl = pillRef.current;
    if (pillEl) {
      const left = s.x - restW * 0.5;
      const sx = 1 + s.lensActive * 0.08 + Math.min(0.06, Math.abs(s.vx) / 2400);
      const sy = 1 + s.lensActive * 0.22 - Math.min(0.04, Math.abs(s.vx) / 4200);
      pillEl.style.opacity = s.showRest ? '1' : '0';
      pillEl.style.width = `${restW.toFixed(1)}px`;
      pillEl.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      pillEl.style.setProperty('--dock-lens-pulse', s.lensActive.toFixed(3));
    }

    // Frame-locked smooth gradual tab color/opacity/scale reveal as the lens touches each tab
    const slots = slotsCacheRef.current;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const btn = itemRefs.current[slot.id];
      if (!btn) continue;
      const dist = Math.abs(slot.center - s.x);
      const span = Math.max(26, slot.width * 0.90);
      const raw = Math.max(0, Math.min(1, 1 - dist / span));
      const smooth = raw * raw * (3 - 2 * raw);
      btn.style.setProperty('--tab-p', smooth.toFixed(3));
    }
  }, []);

  const stopSpringLoop = useCallback(() => {
    if (springRef.current.rafId !== null) {
      window.cancelAnimationFrame(springRef.current.rafId);
      springRef.current.rafId = null;
      springRef.current.lastTime = 0;
    }
  }, []);

  const runSpringLoop = useCallback(() => {
    if (springRef.current.rafId !== null) return;
    const tick = (now: number) => {
      const s = springRef.current;
      let keepRunning = false;
      try {
        if (!s.lastTime) s.lastTime = now;
        const dt = Math.min(0.032, Math.max(0.002, (now - s.lastTime) / 1000));
        s.lastTime = now;

        // Guard against any non-finite coordinate ever freezing the dock
        if (!Number.isFinite(s.targetX)) s.targetX = 48;
        if (!Number.isFinite(s.x)) s.x = s.targetX;
        if (!Number.isFinite(s.vx)) s.vx = 0;
        if (!Number.isFinite(s.restWidth) || s.restWidth < 20) s.restWidth = s.targetRestWidth || 86;
        if (!Number.isFinite(s.lensActive)) s.lensActive = 0;

        if (prefersReducedMotion) {
          s.x = s.targetX;
          s.vx = 0;
          s.restX = s.targetX;
          s.restWidth = s.targetRestWidth;
          s.lensActive = s.targetLensActive;
          s.tapGliding = false;
          setIsLensActive(s.lensActive > 0.05);
          applyOptics();
          return;
        }

        const stiffness = dragRef.current.active ? 500 : 290;
        const damping = dragRef.current.active ? 32 : 24;
        const ax = (s.targetX - s.x) * stiffness - s.vx * damping;
        s.vx += ax * dt;
        s.x += s.vx * dt;
        s.restX = s.x;

        const wLerp = 1 - Math.exp(-20 * dt);
        s.restWidth += (s.targetRestWidth - s.restWidth) * wLerp;

        if (s.tapGliding && Math.abs(s.targetX - s.x) < 14) {
          s.tapGliding = false;
          s.targetLensActive = 0;
        }

        const lLerp = 1 - Math.exp((s.targetLensActive > s.lensActive ? -25 : -18) * dt);
        s.lensActive += (s.targetLensActive - s.lensActive) * lLerp;
        if (Math.abs(s.targetLensActive - s.lensActive) < 0.004 && s.targetLensActive === 0) {
          s.lensActive = 0;
        }

        const activeNow = s.lensActive > 0.08 || s.targetLensActive > 0.08;
        setIsLensActive((prev) => (prev === activeNow ? prev : activeNow));

        applyOptics();

        const settled =
          !dragRef.current.active &&
          Math.abs(s.targetX - s.x) < 0.08 &&
          Math.abs(s.vx) < 0.25 &&
          Math.abs(s.targetRestWidth - s.restWidth) < 0.1 &&
          Math.abs(s.targetLensActive - s.lensActive) < 0.005;

        if (!settled) {
          keepRunning = true;
        } else {
          s.x = s.targetX;
          s.vx = 0;
          s.restX = s.targetX;
          s.restWidth = s.targetRestWidth;
          s.lensActive = s.targetLensActive;
          setIsLensActive(s.lensActive > 0.08);
          applyOptics();
        }
      } catch (err) {
        console.error('[TAMI Dock] Spring tick error:', err);
        s.vx = 0;
        s.lensActive = 0;
        s.targetLensActive = 0;
        s.tapGliding = false;
        setIsLensActive(false);
      } finally {
        if (keepRunning) {
          springRef.current.rafId = window.requestAnimationFrame(tick);
        } else {
          springRef.current.rafId = null;
          springRef.current.lastTime = 0;
        }
      }
    };
    springRef.current.rafId = window.requestAnimationFrame(tick);
  }, [applyOptics, prefersReducedMotion]);

  const snapToTab = useCallback(
    (tabId: DockTabId | null, immediate = false) => {
      const s = springRef.current;
      const slots = measureSlots();
      if (slots.length === 0) return;

      if (!tabId) {
        s.showRest = false;
        applyOptics();
        return;
      }

      const slot = slots.find((item) => item.id === tabId);
      if (!slot) {
        s.showRest = false;
        applyOptics();
        return;
      }

      const distMoved = Math.abs(slot.center - s.x);
      s.showRest = true;
      s.targetRestWidth = slot.width;
      setPillWidth((prev) => (Math.abs(prev - slot.width) < 0.5 ? prev : slot.width));
      s.targetX = slot.center;

      if (immediate || prefersReducedMotion) {
        s.x = slot.center;
        s.vx = 0;
        s.restX = slot.center;
        s.restWidth = slot.width;
        s.lensActive = 0;
        s.targetLensActive = 0;
        s.tapGliding = false;
        setIsLensActive(false);
        applyOptics();
      } else {
        if (distMoved > 12) {
          s.tapGliding = true;
          s.targetLensActive = 1.0;
        }
        runSpringLoop();
      }
    },
    [applyOptics, measureSlots, prefersReducedMotion, runSpringLoop]
  );

  useLayoutEffect(() => {
    if (!dragRef.current.active) {
      snapToTab(activeDockTab, !hasPositionedRef.current);
      hasPositionedRef.current = true;
    }
  }, [activeDockTab, snapToTab]);

  // Immediately sync fallback pill geometry whenever WebGL ready state flips
  useLayoutEffect(() => {
    applyOptics();
  }, [webGLReady, applyOptics]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const sync = () => {
      if (!dragRef.current.active && activeDockTab) {
        snapToTab(activeDockTab, true);
      }
    };
    const ro = new ResizeObserver(sync);
    ro.observe(shell);
    window.addEventListener('resize', sync, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [activeDockTab, snapToTab]);

  useEffect(() => {
    if (!isChatSidebarCollapsed && !dragRef.current.active && activeDockTab) {
      const raf = window.requestAnimationFrame(() => snapToTab(activeDockTab, true));
      return () => window.cancelAnimationFrame(raf);
    }
  }, [isChatSidebarCollapsed, activeDockTab, snapToTab]);

  // Safety reset so the lens can never get stuck raised or halfway between tabs on blur/hidden
  useEffect(() => {
    const resetStuckDrag = () => {
      if (dragRef.current.active) {
        dragRef.current.active = false;
        dragRef.current.pointerId = -1;
        setStripCapturePaused(false);
        setIsHeld(false);
        setIsDragging(false);
        setDragHoverTab(null);
      }
      const s = springRef.current;
      s.tapGliding = false;
      s.targetLensActive = 0;
      const target = isDockRoute(routeRef.current) ? routeRef.current : null;
      snapToTab(target, true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') resetStuckDrag();
    };
    window.addEventListener('blur', resetStuckDrag);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', resetStuckDrag);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [snapToTab]);

  useEffect(() => () => stopSpringLoop(), [stopSpringLoop]);

  const findNearestSlot = (slots: TabSlotMetric[], centerX: number): TabSlotMetric | null => {
    if (slots.length === 0) return null;
    let nearest = slots[0];
    let minDist = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const d = Math.abs(slots[i].center - centerX);
      if (d < minDist) {
        minDist = d;
        nearest = slots[i];
      }
    }
    return nearest;
  };

  const clampDragCenter = (rawX: number, minCenter: number, maxCenter: number): number => {
    if (rawX < minCenter) return minCenter + 8 * Math.tanh((rawX - minCenter) / 16);
    if (rawX > maxCenter) return maxCenter + 8 * Math.tanh((rawX - maxCenter) / 16);
    return rawX;
  };

  const windowListenersRef = useRef<{
    move: (ev: PointerEvent) => void;
    up: (ev: PointerEvent) => void;
    cancel: (ev: PointerEvent) => void;
  } | null>(null);

  const detachWindowDragListeners = useCallback(() => {
    const ls = windowListenersRef.current;
    if (!ls) return;
    window.removeEventListener('pointermove', ls.move);
    window.removeEventListener('pointerup', ls.up);
    window.removeEventListener('pointercancel', ls.cancel);
    windowListenersRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      detachWindowDragListeners();
      setStripCapturePaused(false);
    };
  }, [detachWindowDragListeners]);

  const handleMoveCoord = useCallback(
    (pointerId: number, clientX: number) => {
      const d = dragRef.current;
      if (!d.active || d.pointerId !== pointerId) return;
      const shell = shellRef.current;
      if (!shell) return;

      const shellRect = shell.getBoundingClientRect();
      if (Math.abs(clientX - d.startX) > 5 && !d.moved) {
        d.moved = true;
        setIsDragging(true);
      }

      const s = springRef.current;
      s.targetX = clampDragCenter(clientX - shellRect.left, d.minCenter, d.maxCenter);
      s.targetLensActive = prefersReducedMotion ? 0 : 1.0;

      if (d.moved) {
        const nearest = findNearestSlot(d.slots, s.x);
        if (nearest) {
          setDragHoverTab((prev) => (prev === nearest.id ? prev : nearest.id));
        }
      }

      runSpringLoop();
    },
    [prefersReducedMotion, runSpringLoop]
  );

  const handleEndCoord = useCallback(
    (pointerId: number, clientX: number, cancelled: boolean, captureEl?: HTMLElement | null) => {
      const d = dragRef.current;
      if (!d.active || d.pointerId !== pointerId) return;

      const wasMoved = d.moved;
      const downTabId = d.downTabId;
      const slots = d.slots;

      d.active = false;
      d.pointerId = -1;
      detachWindowDragListeners();
      setStripCapturePaused(false);
      setIsHeld(false);
      setIsDragging(false);
      setDragHoverTab(null);

      if (captureEl?.hasPointerCapture?.(pointerId)) {
        try {
          captureEl.releasePointerCapture(pointerId);
        } catch {
          // Ignore
        }
      }

      const s = springRef.current;
      if (cancelled) {
        s.tapGliding = false;
        s.targetLensActive = 0;
        snapToTab(isDockRoute(routeRef.current) ? routeRef.current : null);
        return;
      }

      let chosenTab: DockTabId | null = null;
      if (!wasMoved && downTabId) {
        chosenTab = downTabId;
      } else {
        const nearest = findNearestSlot(slots, s.targetX);
        chosenTab = nearest?.id ?? (isDockRoute(routeRef.current) ? routeRef.current : 'chat');
      }

      if (chosenTab) {
        const slot = slots.find((sl) => sl.id === chosenTab);
        if (slot) {
          s.targetRestWidth = slot.width;
          setPillWidth((prev) => (Math.abs(prev - slot.width) < 0.5 ? prev : slot.width));
          s.targetX = slot.center;

          const movedDist = Math.abs(clientX - d.startX);
          if (movedDist < 10 && Math.abs(s.targetX - s.x) > 12 && !prefersReducedMotion) {
            s.tapGliding = true;
            s.targetLensActive = 1.0;
          } else {
            s.tapGliding = false;
            s.targetLensActive = 0.0;
          }
        }
        runSpringLoop();

        if (chosenTab !== routeRef.current) {
          navigateRef.current(chosenTab);
        }
      } else {
        s.tapGliding = false;
        s.targetLensActive = 0;
        runSpringLoop();
      }
    },
    [detachWindowDragListeners, prefersReducedMotion, runSpringLoop, snapToTab]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const shell = shellRef.current;
    if (!shell) return;

    const shellRect = shell.getBoundingClientRect();
    const slots = measureSlots();
    if (slots.length === 0) return;

    const targetEl = e.target as HTMLElement | null;
    const btn = targetEl?.closest?.('[data-dock-tab]') as HTMLElement | null;
    const downTabId = (btn?.getAttribute('data-dock-tab') as DockTabId | null) ?? null;

    const minCenter = slots[0].center;
    const maxCenter = slots[slots.length - 1].center;
    const localX = clampDragCenter(e.clientX - shellRect.left, minCenter, maxCenter);

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      downTabId,
      moved: false,
      minCenter,
      maxCenter,
      slots,
    };

    const s = springRef.current;
    s.tapGliding = false;
    s.showRest = true;
    s.targetX = localX;
    s.targetLensActive = prefersReducedMotion ? 0 : 1.0;

    setStripCapturePaused(true);
    if (downTabId) setDragHoverTab(downTabId);
    setIsHeld(true);
    setIsDragging(false);
    setIsLensActive(!prefersReducedMotion);

    // Fail-safe window listeners guarantee drag always completes even if pointer capture is denied
    detachWindowDragListeners();
    const onWinMove = (ev: PointerEvent) => handleMoveCoord(ev.pointerId, ev.clientX);
    const onWinUp = (ev: PointerEvent) =>
      handleEndCoord(ev.pointerId, ev.clientX, false, shellRef.current);
    const onWinCancel = (ev: PointerEvent) =>
      handleEndCoord(ev.pointerId, ev.clientX, true, shellRef.current);
    windowListenersRef.current = { move: onWinMove, up: onWinUp, cancel: onWinCancel };
    window.addEventListener('pointermove', onWinMove, { passive: true });
    window.addEventListener('pointerup', onWinUp, { passive: true });
    window.addEventListener('pointercancel', onWinCancel, { passive: true });

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners above handle environments without pointer capture
    }

    runSpringLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    handleMoveCoord(e.pointerId, e.clientX);
  };

  const finishInteraction = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    handleEndCoord(e.pointerId, e.clientX, cancelled, e.currentTarget);
  };

  const handleKeyNavigate = (tabId: DockTabId) => {
    if (dragRef.current.active) return;
    if (tabId !== route) {
      navigate(tabId);
    }
  };

  const lensActiveClass = isHeld || isDragging || isLensActive;
  const hideOnMobileThread = route === 'chat' && isChatThreadOpen;
  const hideOnSidebarCollapsed = route === 'chat' && isChatSidebarCollapsed;

  return (
    <div
      aria-hidden={hideOnMobileThread || hideOnSidebarCollapsed || undefined}
      className={`tami-bottom-bar-wrap ${route === 'chat' ? 'is-chat-desktop' : ''} ${
        hideOnMobileThread ? 'is-hidden-in-thread' : ''
      } ${hideOnSidebarCollapsed ? 'is-hidden-sidebar-collapsed' : ''}`}
    >
      <div className="tami-bottom-bar-inner">
        <nav
          id="tamiBottomDock"
          ref={shellRef}
          aria-label="Primary Bottom Dock"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishInteraction(e, false)}
          onPointerCancel={(e) => finishInteraction(e, true)}
          onLostPointerCapture={(e) => finishInteraction(e, true)}
          className={`liquid-dock-shell ${isDark ? 'is-tone-dark' : 'is-tone-light'} ${
            webGLReady ? 'dock-webgl-active' : 'dock-webgl-fallback'
          } ${isHeld ? 'dock-held' : ''} ${isDragging ? 'dock-dragging' : ''}`}
        >
          {/* Unified WebGL Optical Liquid Glass Stage — exact same engine as LiquidGlassWebGLSwitcher */}
          <div
            className="dock-webgl-stage"
            style={{ inset: `-${DOCK_WEBGL_PAD}px` }}
            aria-hidden="true"
          >
            <DockWebGLSurface
              ref={surfaceRef}
              isDark={isDark}
              paddingPx={DOCK_WEBGL_PAD}
              triggerKey={`${route}-${isDark ? 'dark' : 'light'}-${
                isChatSidebarCollapsed ? 'c' : 'o'
              }`}
              captureMode="bottom-dock"
              excludeSelector="#tamiBottomDock"
              onWebGLReadyChange={setWebGLReady}
            />
          </div>

          {/* CSS Fallback Pill mounted ONLY when WebGL is genuinely unavailable */}
          {!webGLReady && (
            <div
              id="dockSlidingPill"
              ref={pillRef}
              aria-hidden="true"
              className={`tami-sliding-pill pill-webgl-fallback ${
                lensActiveClass ? 'dock-lens-active' : ''
              } ${isHeld ? 'dock-pill-held' : ''}`}
              style={{ width: `${pillWidth}px` }}
            >
              <div className="dock-glass-edge-sheen" aria-hidden="true" />
            </div>
          )}

          {/* Crisp Foreground Tab Items — exact original 4 icons & labels */}
          <div ref={rowRef} className="dock-tabs-row">
            {tabs.map((tab) => {
              const isActive = activeDockTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    itemRefs.current[tab.id] = el;
                  }}
                  type="button"
                  data-dock-tab={tab.id}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={tab.label}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleKeyNavigate(tab.id);
                    }
                  }}
                  className={`dock-item ${isActive ? 'is-active' : ''}`}
                >
                  <span className="dock-item-icon relative inline-flex items-center justify-center">
                    {tab.renderIcon()}
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="dock-unread-badge">
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </span>
                  <span className="dock-item-label">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
