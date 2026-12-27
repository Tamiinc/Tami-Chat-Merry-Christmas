import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  DockWebGLSurface,
  type DockWebGLSurfaceHandle,
} from '@/src/components/navigation/DockWebGLSurface';
import { SolidPhoneSvgIcon } from '@/src/components/ui/TamiIcons';
import type { RouteId } from '@/src/types/tami';

type DockTabId = 'chat' | 'ai' | 'calls' | 'settings';

interface DockTabConfig {
  id: DockTabId;
  label: string;
  badge?: number;
  renderIcon: (active: boolean) => React.ReactNode;
}

interface TabSlotMetric {
  id: DockTabId;
  left: number;
  width: number;
  center: number;
}

const DOCK_WEBGL_PAD = 44;

function DockSvgIcon({
  children,
  active,
  isDark,
}: {
  children: React.ReactNode;
  active: boolean;
  isDark: boolean;
}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke={active ? (isDark ? '#FFFFFF' : '#B91C1C') : 'currentColor'}
      strokeWidth={active ? 2.15 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="dock-item-icon shrink-0"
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

  const dockRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const tabsRowRef = useRef<HTMLDivElement | null>(null);
  const dockSurfaceRef = useRef<DockWebGLSurfaceHandle | null>(null);

  const itemRefs = useRef<Record<DockTabId, HTMLButtonElement | null>>({
    chat: null,
    ai: null,
    calls: null,
    settings: null,
  });

  const [pillWidth, setPillWidth] = useState(74);
  const [isDragging, setIsDragging] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const [isLensActive, setIsLensActive] = useState(false);
  const [dragHoverTab, setDragHoverTab] = useState<DockTabId | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [dockWebGLReady, setDockWebGLReady] = useState(true);

  const hasPositionedRef = useRef(false);
  const dockHeightRef = useRef(56);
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
    x: 44,
    vx: 0,
    targetX: 44,
    restX: 44,
    targetRestX: 44,
    restWidth: 74,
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
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const tabs: DockTabConfig[] = useMemo(
    () => [
      {
        id: 'chat',
        label: dict.nav.chat,
        badge: unreadChatsCount,
        renderIcon: (active) => (
          <DockSvgIcon active={active} isDark={isDark}>
            <path d="M4.5 11.5C4.5 7.63 7.86 4.5 12 4.5C16.14 4.5 19.5 7.63 19.5 11.5C19.5 15.37 16.14 18.5 12 18.5C10.72 18.5 9.51 18.2 8.46 17.68L4.75 19L5.65 15.48C4.92 14.32 4.5 12.96 4.5 11.5Z" />
          </DockSvgIcon>
        ),
      },
      {
        id: 'ai',
        label: 'Tami AI',
        renderIcon: (active) => (
          <img
            src="https://i.ibb.co/Kjq5TcJG/file-00000000730c81faad11af42bd438366.png"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src =
                '/assets/aistudio/49c0bafb-69f9-4862-834e-dd856b2b79fa_632c9e01.png';
            }}
            alt=""
            className={`w-[21px] h-[21px] object-contain shrink-0 transition-all duration-200 ${
              active
                ? 'opacity-100 scale-110 drop-shadow-[0_0_8px_rgba(249,115,22,0.55)]'
                : 'opacity-40 grayscale-[50%] scale-95'
            }`}
            draggable={false}
          />
        ),
      },
      {
        id: 'calls',
        label: dict.nav.calls,
        renderIcon: () => (
          <SolidPhoneSvgIcon size={18} className="dock-item-icon" />
        ),
      },
      {
        id: 'settings',
        label: dict.nav.settings,
        renderIcon: (active) => (
          <DockSvgIcon active={active} isDark={isDark}>
            <circle cx="12" cy="12" r="3.1" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
          </DockSvgIcon>
        ),
      },
    ],
    [dict.nav.chat, dict.nav.calls, dict.nav.settings, unreadChatsCount, isDark]
  );

  const isDockRoute = (value: RouteId): value is DockTabId =>
    value === 'chat' || value === 'ai' || value === 'calls' || value === 'settings';

  const activeDockTab: DockTabId | null = dragHoverTab ?? (isDockRoute(route) ? route : null);

  const measureSlots = useCallback((): TabSlotMetric[] => {
    const dockEl = dockRef.current;
    if (!dockEl) return [];
    const dockRect = dockEl.getBoundingClientRect();
    dockHeightRef.current = dockEl.offsetHeight || Math.round(dockRect.height) || 56;
    return tabs.map((tab) => {
      const btn = itemRefs.current[tab.id];
      if (!btn) return { id: tab.id, left: 4, width: 74, center: 41 };
      const btnRect = btn.getBoundingClientRect();
      const left = btnRect.left - dockRect.left;
      return {
        id: tab.id,
        left,
        width: btnRect.width,
        center: left + btnRect.width * 0.5,
      };
    });
  }, [tabs]);

  const applyDockOptics = useCallback(() => {
    const s = springRef.current;
    const dockH = dockHeightRef.current || 56;
    const restH = Math.max(32, dockH - 8);
    const restW = Math.max(48, s.restWidth);
    const raisedW = restW * 1.18;
    const raisedH = dockH * 1.34;
    const stretch = Math.min(12, Math.abs(s.vx) * 0.014);

    const lensW = restW + (raisedW - restW) * s.lensActive + stretch;
    const lensH = restH + (raisedH - restH) * s.lensActive - stretch * 0.35;

    dockSurfaceRef.current?.syncOptics({
      lensCenterX: s.x,
      lensWidth: lensW,
      lensHeight: lensH,
      lensActive: s.lensActive,
      restX: s.restX,
      restWidth: restW,
      restHeight: restH,
      showRest: s.showRest,
      velocity: s.vx,
    });

    if (tabsRowRef.current) {
      const breathX = 1 - s.lensActive * 0.09;
      const breathY = 1 - s.lensActive * 0.14;
      tabsRowRef.current.style.transform =
        s.lensActive > 0.001 ? `scale(${breathX.toFixed(4)}, ${breathY.toFixed(4)})` : '';
    }

    // Gradual color and style appearance as the sliding pill glides over each tab
    const slots = measureSlots();
    slots.forEach((slot) => {
      const btn = itemRefs.current[slot.id];
      if (!btn) return;
      const dist = Math.abs(slot.center - s.x);
      const span = slot.width * 0.90;
      const blend = Math.max(0, Math.min(1, 1 - dist / span));
      btn.style.setProperty('--pill-blend', blend.toFixed(3));

      const iconEl = btn.querySelector('.dock-item-icon') as HTMLElement | null;
      const labelEl = btn.querySelector('.dock-item-label') as HTMLElement | null;
      const aiWrapEl = btn.querySelector('.dock-ai-badge-wrap') as HTMLElement | null;

      if (iconEl) {
        iconEl.style.opacity = (0.75 + 0.25 * blend).toFixed(3);
        iconEl.style.transform = `scale(${(1 + 0.05 * blend).toFixed(3)})`;
      }
      if (aiWrapEl) {
        aiWrapEl.style.transform = `scale(${(1 + 0.06 * blend).toFixed(3)})`;
      }
      if (labelEl) {
        labelEl.style.opacity = (0.8 + 0.2 * blend).toFixed(3);
        labelEl.style.fontWeight = blend > 0.45 ? '700' : '500';
      }
    });

    // CSS fallback pill (only mounted when WebGL is unavailable)
    const pillEl = pillRef.current;
    if (pillEl) {
      const left = s.x - restW * 0.5;
      const sx = 1 + s.lensActive * 0.12 + Math.min(0.08, Math.abs(s.vx) / 2200);
      const sy = 1 + s.lensActive * 0.24 - Math.min(0.04, Math.abs(s.vx) / 4000);
      pillEl.style.opacity = s.showRest ? '1' : '0';
      pillEl.style.width = `${restW.toFixed(1)}px`;
      pillEl.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      pillEl.style.setProperty('--dock-lens-pulse', s.lensActive.toFixed(3));
    }
  }, [measureSlots]);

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
      if (!s.lastTime) s.lastTime = now;
      const dt = Math.min(0.032, Math.max(0.004, (now - s.lastTime) / 1000));
      s.lastTime = now;

      if (prefersReducedMotion) {
        s.x = s.targetX;
        s.vx = 0;
        s.restX = s.targetRestX;
        s.lensActive = s.targetLensActive;
        s.tapGliding = false;
        setIsLensActive(s.lensActive > 0.05);
        applyDockOptics();
        s.rafId = null;
        s.lastTime = 0;
        return;
      }

      const stiffness = dragRef.current.active ? 460 : 270;
      const damping = dragRef.current.active ? 30 : 22;
      const ax = (s.targetX - s.x) * stiffness - s.vx * damping;
      s.vx += ax * dt;
      s.x += s.vx * dt;

      const rLerp = 1 - Math.exp(-18 * dt);
      s.restX += (s.targetRestX - s.restX) * rLerp;

      if (s.tapGliding && Math.abs(s.targetX - s.x) < 12) {
        s.tapGliding = false;
        s.targetLensActive = 0.0;
      }

      const lLerp = 1 - Math.exp((s.targetLensActive > s.lensActive ? -24 : -18) * dt);
      s.lensActive += (s.targetLensActive - s.lensActive) * lLerp;
      if (Math.abs(s.targetLensActive - s.lensActive) < 0.004 && s.targetLensActive === 0) {
        s.lensActive = 0;
      }

      const activeNow = s.lensActive > 0.08 || s.targetLensActive > 0.08;
      setIsLensActive((prev) => (prev === activeNow ? prev : activeNow));

      applyDockOptics();

      const settled =
        !dragRef.current.active &&
        Math.abs(s.targetX - s.x) < 0.08 &&
        Math.abs(s.vx) < 0.25 &&
        Math.abs(s.targetLensActive - s.lensActive) < 0.005 &&
        Math.abs(s.targetRestX - s.restX) < 0.08;

      if (!settled) {
        s.rafId = window.requestAnimationFrame(tick);
      } else {
        s.x = s.targetX;
        s.vx = 0;
        s.restX = s.targetRestX;
        s.lensActive = s.targetLensActive;
        setIsLensActive(s.lensActive > 0.08);
        applyDockOptics();
        s.rafId = null;
        s.lastTime = 0;
      }
    };
    springRef.current.rafId = window.requestAnimationFrame(tick);
  }, [applyDockOptics, prefersReducedMotion]);

  const updateTargetForTab = useCallback(
    (tabId: DockTabId | null, immediate = false) => {
      const s = springRef.current;
      const slots = measureSlots();
      if (slots.length === 0) return;

      if (!tabId) {
        s.showRest = false;
        applyDockOptics();
        return;
      }

      const slot = slots.find((item) => item.id === tabId);
      if (!slot) {
        s.showRest = false;
        applyDockOptics();
        return;
      }

      const distMoved = Math.abs(slot.center - s.x);
      s.showRest = true;
      s.restWidth = slot.width;
      setPillWidth(slot.width);
      s.targetRestX = slot.center;
      s.targetX = slot.center;

      if (immediate || prefersReducedMotion) {
        s.x = slot.center;
        s.vx = 0;
        s.restX = slot.center;
        s.lensActive = 0;
        s.targetLensActive = 0;
        s.tapGliding = false;
        setIsLensActive(false);
        applyDockOptics();
      } else {
        if (distMoved > 12) {
          s.tapGliding = true;
          s.targetLensActive = 1.0;
        }
        runSpringLoop();
      }
    },
    [applyDockOptics, measureSlots, prefersReducedMotion, runSpringLoop]
  );

  useLayoutEffect(() => {
    if (!dragRef.current.active) {
      updateTargetForTab(activeDockTab, !hasPositionedRef.current);
      hasPositionedRef.current = true;
    }
  }, [activeDockTab, updateTargetForTab]);

  useEffect(() => {
    const dockEl = dockRef.current;
    if (!dockEl) return;

    const syncSlotMetrics = () => {
      if (!dragRef.current.active && activeDockTab) {
        updateTargetForTab(activeDockTab, true);
      }
    };

    const ro = new ResizeObserver(syncSlotMetrics);
    ro.observe(dockEl);
    window.addEventListener('resize', syncSlotMetrics, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncSlotMetrics);
    };
  }, [activeDockTab, updateTargetForTab]);

  useEffect(() => {
    if (!isChatSidebarCollapsed && !dragRef.current.active && activeDockTab) {
      const raf = window.requestAnimationFrame(() => {
        updateTargetForTab(activeDockTab, true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [isChatSidebarCollapsed, activeDockTab, updateTargetForTab]);

  useEffect(() => {
    return () => {
      stopSpringLoop();
    };
  }, [stopSpringLoop]);

  const findNearestTabAtCenter = (slots: TabSlotMetric[], centerX: number): TabSlotMetric | null => {
    if (slots.length === 0) return null;
    let nearest = slots[0];
    let minDist = Infinity;
    for (const slot of slots) {
      const dist = Math.abs(slot.center - centerX);
      if (dist < minDist) {
        minDist = dist;
        nearest = slot;
      }
    }
    return nearest;
  };

  const clampDragCenter = (rawX: number, minCenter: number, maxCenter: number): number => {
    if (rawX < minCenter) {
      return minCenter + 10 * Math.tanh((rawX - minCenter) / 18);
    }
    if (rawX > maxCenter) {
      return maxCenter + 10 * Math.tanh((rawX - maxCenter) / 18);
    }
    return rawX;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const dockEl = dockRef.current;
    if (!dockEl) return;

    const dockRect = dockEl.getBoundingClientRect();
    const slots = measureSlots();
    if (slots.length === 0) return;

    const minCenter = slots[0].center;
    const maxCenter = slots[slots.length - 1].center;
    const targetEl = e.target as HTMLElement | null;
    const tabBtn = targetEl?.closest?.('[data-dock-tab]') as HTMLElement | null;
    const downTabId = (tabBtn?.getAttribute('data-dock-tab') as DockTabId | null) ?? null;

    const localX = clampDragCenter(e.clientX - dockRect.left, minCenter, maxCenter);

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

    if (downTabId) {
      setDragHoverTab(downTabId);
    }

    setIsHeld(true);
    setIsDragging(false);
    setIsLensActive(!prefersReducedMotion);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture support
    }

    runSpringLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dockEl = dockRef.current;
    if (!dockEl) return;

    const dockRect = dockEl.getBoundingClientRect();
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 5 && !d.moved) {
      d.moved = true;
      setIsDragging(true);
    }

    const s = springRef.current;
    const clampedX = clampDragCenter(e.clientX - dockRect.left, d.minCenter, d.maxCenter);
    s.targetX = clampedX;
    s.targetLensActive = prefersReducedMotion ? 0 : 1.0;

    if (d.moved) {
      const nearest = findNearestTabAtCenter(d.slots, s.x);
      if (nearest) {
        setDragHoverTab(nearest.id);
      }
    }

    runSpringLoop();
  };

  const finishInteraction = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const wasMoved = d.moved;
    const downTabId = d.downTabId;
    const slots = d.slots;

    d.active = false;
    d.pointerId = -1;
    setIsHeld(false);
    setIsDragging(false);
    setDragHoverTab(null);

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    const s = springRef.current;

    if (cancelled) {
      s.tapGliding = false;
      s.targetLensActive = 0;
      updateTargetForTab(isDockRoute(routeRef.current) ? routeRef.current : 'chat');
      return;
    }

    let chosenTab: DockTabId | null = null;
    if (!wasMoved && downTabId) {
      chosenTab = downTabId;
    } else {
      const nearest = findNearestTabAtCenter(slots, s.targetX);
      chosenTab = nearest?.id ?? (isDockRoute(routeRef.current) ? routeRef.current : 'chat');
    }

    if (chosenTab) {
      const slot = slots.find((sl) => sl.id === chosenTab);
      if (slot) {
        s.restWidth = slot.width;
        setPillWidth(slot.width);
        s.targetRestX = slot.center;
        s.targetX = slot.center;

        const movedDist = Math.abs(e.clientX - d.startX);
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
          id="bottomDockContainer"
          ref={dockRef}
          aria-label="Primary Bottom Dock"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishInteraction(e, false)}
          onPointerCancel={(e) => finishInteraction(e, true)}
          className={`liquid-dock-shell ${isDark ? 'is-tone-dark' : ''} ${
            dockWebGLReady ? 'dock-webgl-active' : 'dock-webgl-fallback'
          } ${isHeld ? 'dock-held' : ''} ${isDragging ? 'dock-dragging' : ''}`}
        >
          {/* Unified Padded WebGL Optical Liquid Glass Stage (shadows, caustics, refraction, resting pill & raised lens) */}
          <div className="dock-webgl-stage" aria-hidden="true">
            <DockWebGLSurface
              ref={dockSurfaceRef}
              isDark={isDark}
              paddingPx={DOCK_WEBGL_PAD}
              triggerKey={route}
              onWebGLReadyChange={setDockWebGLReady}
            />
          </div>

          {/* CSS Fallback Pill (active only if WebGL is unavailable) */}
          {!dockWebGLReady && (
            <div
              id="dockSlidingPill"
              ref={pillRef}
              aria-hidden="true"
              className={`tami-sliding-pill pill-webgl-fallback ${
                lensActiveClass ? 'dock-lens-active' : ''
              } ${isHeld ? 'dock-pill-held' : ''}`}
              style={{
                width: `${pillWidth}px`,
              }}
            >
              <div className="dock-glass-edge-sheen" aria-hidden="true" />
            </div>
          )}

          {/* Crisp Foreground Tab Items (Exact Original SVGs & Logo Preserved) */}
          <div ref={tabsRowRef} className="dock-tabs-row">
            {tabs.map((tab) => {
              const isActive = activeDockTab === tab.id;
              const isMagnified = isActive && lensActiveClass;

              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    itemRefs.current[tab.id] = el;
                  }}
                  type="button"
                  data-dock-tab={tab.id}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleKeyNavigate(tab.id);
                    }
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={tab.label}
                  className={`dock-item ${isActive ? 'is-active' : ''} ${
                    isMagnified ? 'is-magnified' : ''
                  }`}
                >
                  <span className="relative flex items-center justify-center">
                    {tab.renderIcon(isActive)}
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="dock-unread-badge">
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </span>

                  <span className="dock-item-label">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
