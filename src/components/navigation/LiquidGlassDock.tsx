import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
      className="tami-dock-svg shrink-0"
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

  const barRef = useRef<HTMLElement | null>(null);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<DockTabId, HTMLButtonElement | null>>({
    chat: null,
    ai: null,
    calls: null,
    settings: null,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const [isLensRaised, setIsLensRaised] = useState(false);
  const [dragHoverTab, setDragHoverTab] = useState<DockTabId | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const slotsCacheRef = useRef<TabSlotMetric[]>([]);
  const hasPositionedRef = useRef(false);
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
    width: 82,
    targetWidth: 82,
    lens: 0,
    targetLens: 0,
    visible: true,
    tapGliding: false,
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

  // Keep the exact original 4 icons & labels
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
            className="tami-dock-ai-img w-[21px] h-[21px] object-contain shrink-0"
            draggable={false}
          />
        ),
      },
      {
        id: 'calls',
        label: dict.nav.calls,
        renderIcon: () => (
          <SolidPhoneSvgIcon size={18} className="tami-dock-svg" />
        ),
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

  // Measure unscaled slot coordinates safely (called only on mount, resize, route change, pointerdown)
  const measureSlots = useCallback((): TabSlotMetric[] => {
    const barEl = barRef.current;
    if (!barEl) return [];
    const rowEl = rowRef.current;
    const prevBarTransform = barEl.style.transform;
    const prevRowTransform = rowEl ? rowEl.style.transform : '';
    if (prevBarTransform) barEl.style.transform = '';
    if (rowEl && prevRowTransform) rowEl.style.transform = '';

    const barRect = barEl.getBoundingClientRect();
    const slots = tabs.map((tab) => {
      const btn = itemRefs.current[tab.id];
      if (!btn) return { id: tab.id, left: 4, width: 78, center: 43 };
      const r = btn.getBoundingClientRect();
      const left = r.left - barRect.left;
      return {
        id: tab.id,
        left,
        width: r.width,
        center: left + r.width * 0.5,
      };
    });

    if (prevBarTransform) barEl.style.transform = prevBarTransform;
    if (rowEl && prevRowTransform) rowEl.style.transform = prevRowTransform;

    slotsCacheRef.current = slots;
    return slots;
  }, [tabs]);

  // Pure GPU transform + CSS variable painter (ZERO layout reflow, 120 FPS capable)
  const paintFrame = useCallback(() => {
    const s = springRef.current;
    const lensEl = lensRef.current;
    const barEl = barRef.current;
    const rowEl = rowRef.current;

    const stretch = Math.min(0.14, Math.abs(s.vx) * 0.00018);
    const squishY = stretch * 0.38;

    // Single unified overflowing Liquid Glass lens:
    // - At s.lens = 0: fits cleanly inside the dock capsule
    // - At s.lens = 1: lifts & overflows boldly above and below the dock capsule
    const sx = 1 + s.lens * 0.14 + stretch;
    const sy = 1 + s.lens * 0.36 - squishY;
    const left = s.x - s.width * 0.5;
    const tiltDeg = 112 + Math.max(-42, Math.min(42, s.vx * 0.032));

    if (lensEl) {
      lensEl.style.opacity = s.visible ? '1' : '0';
      lensEl.style.width = `${s.width.toFixed(1)}px`;
      lensEl.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      lensEl.style.setProperty('--lens-lift', s.lens.toFixed(3));
      lensEl.style.setProperty('--lens-angle', `${tiltDeg.toFixed(1)}deg`);
    }

    // Drive subtle breath-in shrink on the ::before shell via --lens-lift so the outer bar
    // never creates a backdrop-filter root that would clip or freeze the lens refraction
    if (barEl) {
      barEl.style.setProperty('--lens-lift', s.lens.toFixed(3));
    }

    if (rowEl) {
      const rx = 1 - s.lens * 0.015;
      const ry = 1 - s.lens * 0.025;
      rowEl.style.transform =
        s.lens > 0.001 ? `scale(${rx.toFixed(4)}, ${ry.toFixed(4)})` : '';
    }

    // Smooth real-time color, stroke, scale & glow reveal as the pill touches each tab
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

  const stopSpring = useCallback(() => {
    if (springRef.current.rafId !== null) {
      window.cancelAnimationFrame(springRef.current.rafId);
      springRef.current.rafId = null;
      springRef.current.lastTime = 0;
    }
  }, []);

  const startSpring = useCallback(() => {
    if (springRef.current.rafId !== null) return;
    const step = (now: number) => {
      const s = springRef.current;
      if (!s.lastTime) s.lastTime = now;
      const dt = Math.min(0.032, Math.max(0.001, (now - s.lastTime) / 1000));
      s.lastTime = now;

      if (prefersReducedMotion) {
        s.x = s.targetX;
        s.vx = 0;
        s.width = s.targetWidth;
        s.lens = s.targetLens;
        s.tapGliding = false;
        s.rafId = null;
        s.lastTime = 0;
        setIsLensRaised(s.lens > 0.06);
        paintFrame();
        return;
      }

      // Critically-tuned snappy spring physics (zero rubbery delay, silky at 60/90/120Hz)
      const stiffness = dragRef.current.active ? 540 : 320;
      const damping = dragRef.current.active ? 34 : 25;
      const ax = (s.targetX - s.x) * stiffness - s.vx * damping;
      s.vx += ax * dt;
      s.x += s.vx * dt;

      const wLerp = 1 - Math.exp(-20 * dt);
      s.width += (s.targetWidth - s.width) * wLerp;

      if (s.tapGliding && Math.abs(s.targetX - s.x) < 16) {
        s.tapGliding = false;
        s.targetLens = 0;
      }

      const lSpeed = s.targetLens > s.lens ? 26 : 16;
      const lLerp = 1 - Math.exp(-lSpeed * dt);
      s.lens += (s.targetLens - s.lens) * lLerp;
      if (Math.abs(s.targetLens - s.lens) < 0.004 && s.targetLens === 0) {
        s.lens = 0;
      }

      const raised = s.lens > 0.08 || s.targetLens > 0.08;
      setIsLensRaised((prev) => (prev === raised ? prev : raised));

      paintFrame();

      const settled =
        !dragRef.current.active &&
        Math.abs(s.targetX - s.x) < 0.08 &&
        Math.abs(s.vx) < 0.25 &&
        Math.abs(s.targetWidth - s.width) < 0.1 &&
        Math.abs(s.targetLens - s.lens) < 0.004;

      if (!settled) {
        s.rafId = window.requestAnimationFrame(step);
      } else {
        s.x = s.targetX;
        s.vx = 0;
        s.width = s.targetWidth;
        s.lens = s.targetLens;
        s.rafId = null;
        s.lastTime = 0;
        setIsLensRaised(s.lens > 0.08);
        paintFrame();
      }
    };
    springRef.current.rafId = window.requestAnimationFrame(step);
  }, [paintFrame, prefersReducedMotion]);

  const snapToTab = useCallback(
    (tabId: DockTabId | null, immediate = false) => {
      const s = springRef.current;
      const slots = measureSlots();
      if (slots.length === 0) return;

      if (!tabId) {
        s.visible = false;
        paintFrame();
        return;
      }

      const slot = slots.find((item) => item.id === tabId);
      if (!slot) {
        s.visible = false;
        paintFrame();
        return;
      }

      const dist = Math.abs(slot.center - s.x);
      s.visible = true;
      s.targetWidth = slot.width;
      s.targetX = slot.center;

      if (immediate || prefersReducedMotion) {
        s.x = slot.center;
        s.vx = 0;
        s.width = slot.width;
        s.lens = 0;
        s.targetLens = 0;
        s.tapGliding = false;
        setIsLensRaised(false);
        paintFrame();
      } else {
        if (dist > 10) {
          s.tapGliding = true;
          s.targetLens = 1;
        }
        startSpring();
      }
    },
    [measureSlots, paintFrame, prefersReducedMotion, startSpring]
  );

  useLayoutEffect(() => {
    if (!dragRef.current.active) {
      snapToTab(activeDockTab, !hasPositionedRef.current);
      hasPositionedRef.current = true;
    }
  }, [activeDockTab, snapToTab]);

  useEffect(() => {
    const barEl = barRef.current;
    if (!barEl) return;
    const sync = () => {
      if (!dragRef.current.active && activeDockTab) {
        snapToTab(activeDockTab, true);
      }
    };
    const ro = new ResizeObserver(sync);
    ro.observe(barEl);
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

  useEffect(() => () => stopSpring(), [stopSpring]);

  const findNearestSlot = (slots: TabSlotMetric[], centerX: number): TabSlotMetric | null => {
    if (slots.length === 0) return null;
    let best = slots[0];
    let minD = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const d = Math.abs(slots[i].center - centerX);
      if (d < minD) {
        minD = d;
        best = slots[i];
      }
    }
    return best;
  };

  const clampDragX = (rawX: number, minC: number, maxC: number): number => {
    if (rawX < minC) return minC + 10 * Math.tanh((rawX - minC) / 18);
    if (rawX > maxC) return maxC + 10 * Math.tanh((rawX - maxC) / 18);
    return rawX;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const barEl = barRef.current;
    if (!barEl) return;

    const barRect = barEl.getBoundingClientRect();
    const slots = measureSlots();
    if (slots.length === 0) return;

    const minCenter = slots[0].center;
    const maxCenter = slots[slots.length - 1].center;
    const targetEl = e.target as HTMLElement | null;
    const btn = targetEl?.closest?.('[data-dock-tab]') as HTMLElement | null;
    const downTabId = (btn?.getAttribute('data-dock-tab') as DockTabId | null) ?? null;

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
    s.visible = true;
    s.targetX = clampDragX(e.clientX - barRect.left, minCenter, maxCenter);
    s.targetLens = prefersReducedMotion ? 0 : 1;

    if (downTabId) setDragHoverTab(downTabId);
    setIsHeld(true);
    setIsDragging(false);
    setIsLensRaised(!prefersReducedMotion);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }

    startSpring();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const barEl = barRef.current;
    if (!barEl) return;

    const barRect = barEl.getBoundingClientRect();
    if (Math.abs(e.clientX - d.startX) > 5 && !d.moved) {
      d.moved = true;
      setIsDragging(true);
    }

    const s = springRef.current;
    s.targetX = clampDragX(e.clientX - barRect.left, d.minCenter, d.maxCenter);
    s.targetLens = prefersReducedMotion ? 0 : 1;

    if (d.moved) {
      const nearest = findNearestSlot(d.slots, s.x);
      if (nearest) setDragHoverTab(nearest.id);
    }

    startSpring();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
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
      s.targetLens = 0;
      snapToTab(isDockRoute(routeRef.current) ? routeRef.current : 'chat');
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
        s.targetWidth = slot.width;
        s.targetX = slot.center;
        const movedDist = Math.abs(e.clientX - d.startX);
        if (movedDist < 10 && Math.abs(s.targetX - s.x) > 10 && !prefersReducedMotion) {
          s.tapGliding = true;
          s.targetLens = 1;
        } else {
          s.tapGliding = false;
          s.targetLens = 0;
        }
      }
      startSpring();

      if (chosenTab !== routeRef.current) {
        navigateRef.current(chosenTab);
      }
    } else {
      s.tapGliding = false;
      s.targetLens = 0;
      startSpring();
    }
  };

  const handleKeyNavigate = (tabId: DockTabId) => {
    if (dragRef.current.active) return;
    if (tabId !== route) {
      navigate(tabId);
    }
  };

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
          ref={barRef}
          aria-label="Primary Bottom Dock"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => handlePointerEnd(e, false)}
          onPointerCancel={(e) => handlePointerEnd(e, true)}
          className={`tami-dock-bar ${isDark ? 'is-dark' : 'is-light'} ${
            isHeld || isDragging ? 'is-pressed' : ''
          } ${isLensRaised ? 'is-lens-raised' : ''}`}
        >
          {/* Single unified Liquid Glass pill that lifts & overflows cleanly on hold/drag/tap */}
          <div ref={lensRef} className="tami-dock-lens" aria-hidden="true">
            <span className="tami-dock-lens-rim" />
            <span className="tami-dock-lens-crown" />
          </div>

          {/* Exact original 4 tab icons & labels */}
          <div ref={rowRef} className="tami-dock-row">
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
                  className={`tami-dock-tab ${isActive ? 'is-active' : ''}`}
                >
                  <span className="tami-dock-icon-wrap">
                    {tab.renderIcon()}
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="dock-unread-badge">
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </span>
                  <span className="tami-dock-label">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
