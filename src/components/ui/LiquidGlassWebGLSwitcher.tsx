import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DockWebGLSurface,
  type DockWebGLSurfaceHandle,
} from '@/src/components/navigation/DockWebGLSurface';
import { useTheme } from '@/src/context/ThemeContext';

export interface WebGLSwitcherOption<T extends string = string> {
  id: T;
  label: string;
  badge?: number;
  icon?: React.ReactNode;
  disabled?: boolean;
  title?: string;
}

interface SlotMetric<T extends string> {
  id: T;
  left: number;
  width: number;
  center: number;
  disabled?: boolean;
}

export interface LiquidGlassWebGLSwitcherProps<T extends string = string> {
  options: WebGLSwitcherOption<T>[];
  value: T;
  onChange: (next: T) => void;
  isDark?: boolean;
  tone?: 'auto' | 'dark' | 'light';
  size?: 'xs' | 'sm' | 'md';
  fullWidth?: boolean;
  equalWidth?: boolean;
  pillAccent?: 'crystal' | 'brand';
  ariaLabel?: string;
  className?: string;
}

const SWITCHER_WEBGL_PAD = 40;

export function LiquidGlassWebGLSwitcher<T extends string = string>({
  options,
  value,
  onChange,
  isDark: isDarkProp,
  tone = 'auto',
  size = 'md',
  fullWidth = true,
  equalWidth = true,
  ariaLabel = 'Chuyển chế độ',
  className = '',
}: LiquidGlassWebGLSwitcherProps<T>) {
  const { theme } = useTheme();
  const isDark =
    typeof isDarkProp === 'boolean'
      ? isDarkProp
      : tone === 'dark'
        ? true
        : tone === 'light'
          ? false
          : theme === 'dark' || theme === 'night';

  const shellRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<DockWebGLSurfaceHandle | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const defaultHeight = size === 'xs' ? 34 : size === 'sm' ? 40 : 46;
  const [pillWidth, setPillWidth] = useState(110);
  const [isHeld, setIsHeld] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isLensActive, setIsLensActive] = useState(false);
  const [dragHoverId, setDragHoverId] = useState<T | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [webGLReady, setWebGLReady] = useState(true);

  const hasPositionedRef = useRef(false);
  const heightRef = useRef(defaultHeight);
  const slotsCacheRef = useRef<SlotMetric<T>[]>([]);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const optionsRef = useRef(options);
  valueRef.current = value;
  onChangeRef.current = onChange;
  optionsRef.current = options;

  const optionsKey = options
    .map((o) => `${o.id}:${o.label}:${o.disabled ? 1 : 0}`)
    .join('|');

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    downId: null as T | null,
    moved: false,
    minCenter: 44,
    maxCenter: 280,
    slots: [] as SlotMetric<T>[],
  });

  const springRef = useRef({
    x: 80,
    vx: 0,
    targetX: 80,
    restX: 80,
    targetRestX: 80,
    restWidth: 110,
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

  const activeId: T = dragHoverId ?? value;

  const measureSlots = useCallback((): SlotMetric<T>[] => {
    const shell = shellRef.current;
    if (!shell) return [];
    const row = rowRef.current;
    const prevTransform = row ? row.style.transform : '';
    if (row && prevTransform) {
      row.style.transform = '';
    }
    const shellRect = shell.getBoundingClientRect();
    heightRef.current = shell.offsetHeight || Math.round(shellRect.height) || defaultHeight;
    const slots = optionsRef.current.map((opt) => {
      const btn = itemRefs.current[opt.id];
      if (!btn) {
        return { id: opt.id, left: 4, width: 96, center: 52, disabled: opt.disabled };
      }
      const btnRect = btn.getBoundingClientRect();
      const left = btnRect.left - shellRect.left;
      return {
        id: opt.id,
        left,
        width: btnRect.width,
        center: left + btnRect.width * 0.5,
        disabled: opt.disabled,
      };
    });
    if (row && prevTransform) {
      row.style.transform = prevTransform;
    }
    slotsCacheRef.current = slots;
    return slots;
  }, [defaultHeight]);

  const applyOptics = useCallback(() => {
    const s = springRef.current;
    const dockH = heightRef.current || defaultHeight;
    const restH = Math.max(24, dockH - 8);
    const restW = Math.max(40, s.restWidth);
    const raisedW = restW * 1.12;
    const raisedH = dockH * 1.24;
    const stretch = Math.min(12, Math.abs(s.vx) * 0.012);

    const lensW = restW + (raisedW - restW) * s.lensActive + stretch;
    const lensH = restH + (raisedH - restH) * s.lensActive - stretch * 0.30;

    // Unified single pill center (never split into two jelly pills)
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
      isInteracting: dragRef.current.active || s.rafId !== null,
    });

    if (rowRef.current) {
      const breathX = 1 - s.lensActive * 0.03;
      const breathY = 1 - s.lensActive * 0.045;
      rowRef.current.style.transform =
        s.lensActive > 0.001 ? `scale(${breathX.toFixed(4)}, ${breathY.toFixed(4)})` : '';
    }

    // Zero-reflow gradual color & scale interpolation using cached slot geometry
    const slots = slotsCacheRef.current;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const btn = itemRefs.current[slot.id];
      if (!btn) continue;
      const dist = Math.abs(slot.center - s.x);
      const span = Math.max(24, slot.width * 0.92);
      const raw = Math.max(0, Math.min(1, 1 - dist / span));
      const blend = raw * raw * (3 - 2 * raw);
      btn.style.setProperty('--pill-blend', blend.toFixed(3));
    }

    const pillEl = pillRef.current;
    if (pillEl) {
      const left = s.x - restW * 0.5;
      const sx = 1 + s.lensActive * 0.08 + Math.min(0.06, Math.abs(s.vx) / 2200);
      const sy = 1 + s.lensActive * 0.16 - Math.min(0.04, Math.abs(s.vx) / 4000);
      pillEl.style.opacity = s.showRest ? '1' : '0';
      pillEl.style.width = `${restW.toFixed(1)}px`;
      pillEl.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      pillEl.style.setProperty('--dock-lens-pulse', s.lensActive.toFixed(3));
    }
  }, [defaultHeight]);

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
        applyOptics();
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

      applyOptics();

      const settled =
        !dragRef.current.active &&
        Math.abs(s.targetX - s.x) < 0.08 &&
        Math.abs(s.vx) < 0.25 &&
        Math.abs(s.targetLensActive - s.lensActive) < 0.005;

      if (!settled) {
        s.rafId = window.requestAnimationFrame(tick);
      } else {
        s.x = s.targetX;
        s.vx = 0;
        s.restX = s.targetX;
        s.lensActive = s.targetLensActive;
        s.rafId = null;
        s.lastTime = 0;
        setIsLensActive(s.lensActive > 0.08);
        applyOptics();
      }
    };
    springRef.current.rafId = window.requestAnimationFrame(tick);
  }, [applyOptics, prefersReducedMotion]);

  const updateTargetForId = useCallback(
    (id: T, immediate = false) => {
      const s = springRef.current;
      const slots = measureSlots();
      if (slots.length === 0) return;
      const slot = slots.find((item) => item.id === id) ?? slots[0];
      if (!slot) return;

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
      updateTargetForId(activeId, !hasPositionedRef.current);
      hasPositionedRef.current = true;
    }
  }, [activeId, optionsKey, updateTargetForId]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const sync = () => {
      if (!dragRef.current.active) {
        updateTargetForId(activeId, true);
      }
    };
    const ro = new ResizeObserver(sync);
    ro.observe(shell);
    window.addEventListener('resize', sync, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [activeId, updateTargetForId]);

  useEffect(() => {
    return () => {
      stopSpringLoop();
    };
  }, [stopSpringLoop]);

  const findNearestSlot = (slots: SlotMetric<T>[], centerX: number): SlotMetric<T> | null => {
    const enabled = slots.filter((sl) => !sl.disabled);
    const pool = enabled.length > 0 ? enabled : slots;
    if (pool.length === 0) return null;
    let nearest = pool[0];
    let minDist = Infinity;
    for (const slot of pool) {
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
      return minCenter + 8 * Math.tanh((rawX - minCenter) / 16);
    }
    if (rawX > maxCenter) {
      return maxCenter + 8 * Math.tanh((rawX - maxCenter) / 16);
    }
    return rawX;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const shell = shellRef.current;
    if (!shell) return;

    const shellRect = shell.getBoundingClientRect();
    const slots = measureSlots();
    if (slots.length === 0) return;

    const targetEl = e.target as HTMLElement | null;
    const btn = targetEl?.closest?.('[data-switcher-id]') as HTMLElement | null;
    const downId = (btn?.getAttribute('data-switcher-id') as T | null) ?? null;
    const downSlot = downId ? slots.find((sl) => sl.id === downId) : null;
    if (downSlot?.disabled) return;

    const minCenter = slots[0].center;
    const maxCenter = slots[slots.length - 1].center;
    const localX = clampDragCenter(e.clientX - shellRect.left, minCenter, maxCenter);

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      downId,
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

    if (downId) {
      setDragHoverId(downId);
    }

    setIsHeld(true);
    setIsDragging(false);
    setIsLensActive(!prefersReducedMotion);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    runSpringLoop();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const shell = shellRef.current;
    if (!shell) return;

    const shellRect = shell.getBoundingClientRect();
    if (Math.abs(e.clientX - d.startX) > 5 && !d.moved) {
      d.moved = true;
      setIsDragging(true);
    }

    const s = springRef.current;
    s.targetX = clampDragCenter(e.clientX - shellRect.left, d.minCenter, d.maxCenter);
    s.targetLensActive = prefersReducedMotion ? 0 : 1.0;

    if (d.moved) {
      const nearest = findNearestSlot(d.slots, s.x);
      if (nearest) {
        setDragHoverId(nearest.id);
      }
    }

    runSpringLoop();
  };

  const finishInteraction = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const wasMoved = d.moved;
    const downId = d.downId;
    const slots = d.slots;

    d.active = false;
    d.pointerId = -1;
    setIsHeld(false);
    setIsDragging(false);
    setDragHoverId(null);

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
      updateTargetForId(valueRef.current);
      return;
    }

    let chosenId: T = valueRef.current;
    if (!wasMoved && downId) {
      const downSlot = slots.find((sl) => sl.id === downId);
      if (downSlot && !downSlot.disabled) {
        chosenId = downId;
      }
    } else {
      const nearest = findNearestSlot(slots, s.targetX);
      if (nearest && !nearest.disabled) chosenId = nearest.id;
    }

    const slot = slots.find((sl) => sl.id === chosenId);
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

    if (chosenId !== valueRef.current) {
      onChangeRef.current(chosenId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      for (let step = 1; step <= options.length; step++) {
        const idx = (index + dir * step + options.length) % options.length;
        const candidate = options[idx];
        if (candidate && !candidate.disabled) {
          onChange(candidate.id);
          itemRefs.current[candidate.id]?.focus();
          break;
        }
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      const opt = options[index];
      if (opt && !opt.disabled && opt.id !== value) {
        e.preventDefault();
        onChange(opt.id);
      }
    }
  };

  const lensActiveClass = isHeld || isDragging || isLensActive;
  const sizeClass =
    size === 'xs'
      ? 'is-size-xs !min-h-[34px] !h-[34px] !p-[3px]'
      : size === 'sm'
        ? 'is-size-sm !min-h-[40px] !h-[40px] !p-[3.5px]'
        : 'is-size-md !min-h-[46px] !h-[46px] !p-[4px]';

  const itemSizeClass =
    size === 'xs'
      ? '!min-h-[28px] !py-0.5 !px-2.5 text-[11px]'
      : size === 'sm'
        ? '!min-h-[33px] !py-0.5 !px-3 text-xs'
        : '!min-h-[38px] !py-1 !px-3.5 text-xs sm:text-[13px]';

  const labelSizeClass =
    size === 'xs'
      ? '!text-[11px]'
      : size === 'sm'
        ? '!text-xs'
        : '!text-xs sm:!text-[13px]';

  return (
    <div
      ref={shellRef}
      role="tablist"
      aria-label={ariaLabel}
      data-swipe-ignore="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishInteraction(e, false)}
      onPointerCancel={(e) => finishInteraction(e, true)}
      className={`tami-webgl-switcher-shell liquid-dock-shell ${sizeClass} ${
        fullWidth ? '!w-full !max-w-none' : '!w-auto !max-w-full inline-flex !mx-0'
      } rounded-full ${isDark ? 'is-tone-dark' : 'is-tone-light'} ${
        webGLReady ? 'dock-webgl-active' : 'dock-webgl-fallback'
      } ${isHeld ? 'dock-held' : ''} ${isDragging ? 'dock-dragging' : ''} ${className}`}
    >
      {/* Unified Padded WebGL Optical Liquid Glass Stage */}
      <div
        className="dock-webgl-stage"
        style={{ inset: `-${SWITCHER_WEBGL_PAD}px` }}
        aria-hidden="true"
      >
        <DockWebGLSurface
          ref={surfaceRef}
          isDark={isDark}
          paddingPx={SWITCHER_WEBGL_PAD}
          triggerKey={`${value}-${options.length}-${size}-${isDark ? 'dark' : 'light'}`}
          captureMode="element"
          excludeSelector=".tami-webgl-switcher-shell"
          onWebGLReadyChange={setWebGLReady}
        />
      </div>

      {/* CSS Fallback Pill (only mounted if WebGL is truly unavailable) */}
      {!webGLReady && (
        <div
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

      {/* Crisp Foreground Tab Items */}
      <div
        ref={rowRef}
        onScroll={() => {
          if (!dragRef.current.active) {
            updateTargetForId(activeId, true);
          }
        }}
        className={`dock-tabs-row ${
          equalWidth
            ? '!grid overflow-hidden rounded-full'
            : '!flex items-center overflow-x-auto no-scrollbar rounded-full'
        }`}
        style={
          equalWidth
            ? { gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }
            : undefined
        }
      >
        {options.map((opt, idx) => {
          const isActive = activeId === opt.id;
          const isMagnified = isActive && lensActiveClass;

          return (
            <button
              key={opt.id}
              ref={(el) => {
                itemRefs.current[opt.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={value === opt.id}
              aria-disabled={opt.disabled || undefined}
              disabled={opt.disabled}
              title={opt.title || opt.label}
              data-switcher-id={opt.id}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`dock-item !flex-row !gap-1.5 font-extrabold rounded-full ${itemSizeClass} ${
                equalWidth ? 'w-full' : '!flex-none shrink-0'
              } ${isActive ? 'is-active' : ''} ${isMagnified ? 'is-magnified' : ''} ${
                opt.disabled ? 'opacity-40 cursor-not-allowed' : ''
              }`}
            >
              {opt.icon && (
                <span className="dock-item-icon flex items-center justify-center shrink-0">
                  {opt.icon}
                </span>
              )}
              <span
                className={`dock-item-label ${labelSizeClass} !max-h-none font-extrabold tracking-tight whitespace-nowrap`}
              >
                {opt.label}
              </span>
              {typeof opt.badge === 'number' && opt.badge > 0 && (
                <span
                  className={`shrink-0 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                    isActive
                      ? 'bg-[#B91C1C] text-white dark:bg-[#F59E0B] dark:text-[#0B1116]'
                      : 'bg-black/10 text-[var(--tami-text-secondary)] dark:bg-white/15 dark:text-white/85'
                  }`}
                >
                  {opt.badge > 99 ? '99+' : opt.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
