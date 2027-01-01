import React, { useCallback, useEffect, useRef, useState } from 'react';

export type TamiAiTabId = 'chat' | 'projects' | 'code' | 'artifacts';

export interface TamiAiTabMenuItem {
  text: string;
  plus?: boolean;
}

interface TabDef {
  id: TamiAiTabId;
  name: string;
  title?: string;
  items: Array<TamiAiTabMenuItem | '-'>;
}

const RUNG_MS = 50;

export const TAMI_AI_TABS: TabDef[] = [
  {
    id: 'chat',
    name: 'Chat',
    items: [
      { text: 'Cuộc trò chuyện gần đây' },
      '-',
      { text: 'Chat mới', plus: true },
    ],
  },
  {
    id: 'projects',
    name: 'Projects',
    title: 'Projects',
    items: [{ text: 'Dự án mới', plus: true }],
  },
  {
    id: 'code',
    name: 'Code',
    title: 'Code',
    items: [{ text: 'Phiên code mới', plus: true }],
  },
  {
    id: 'artifacts',
    name: 'Artifacts',
    title: 'Artifacts',
    items: [
      { text: 'Màn hình chính' },
      { text: 'Logo' },
      { text: 'Trang giới thiệu' },
    ],
  },
];

function TabIconSvg({
  id,
  variant,
}: {
  id: TamiAiTabId;
  variant: 'off' | 'on';
}) {
  const cls = variant;
  if (id === 'chat') {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {variant === 'off' ? (
          <>
            <path d="M14.5 7.5C13.6 5 11.5 3.5 9 3.5a6 6 0 0 0-5.2 9L3 15.5h4" />
            <path d="M15 9.5a5.5 5.5 0 0 1 4.8 8.200l.7 2.800H15a5.500 5.500 0 0 1 0-11z" />
          </>
        ) : (
          <>
            <path
              fill="currentColor"
              d="M9 3a6.500 6.500 0 0 1 6.200 4.600A7 7 0 0 0 8.300 16H2.500l1.200-3.500A6.500 6.500 0 0 1 9 3z"
            />
            <path
              fill="currentColor"
              stroke="#2c2c2c"
              strokeWidth="1.8"
              d="M15 9a6 6 0 0 1 5.300 8.800l.8 3.200H15a6 6 0 0 1 0-12z"
            />
          </>
        )}
      </svg>
    );
  }

  if (id === 'projects') {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path className="bar1" d="M8.500 3.500h7" />
        <path className="bar2" d="M6.500 7h11" />
        {variant === 'off' ? (
          <rect x="3.800" y="10.500" width="16.400" height="10.500" rx="4.200" />
        ) : (
          <rect
            fill="currentColor"
            x="3.800"
            y="10.500"
            width="16.400"
            height="10.500"
            rx="4.200"
          />
        )}
      </svg>
    );
  }

  if (id === 'code') {
    return (
      <svg
        className={cls}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {variant === 'off' ? (
          <>
            <rect x="3.200" y="3.200" width="17.600" height="17.600" rx="6.200" />
            <path className="chL" d="M9.800 9.300 7.400 12l2.400 2.700" />
            <path className="chR" d="M14.200 9.300l2.400 2.700-2.400 2.700" />
          </>
        ) : (
          <>
            <rect
              fill="currentColor"
              x="3.200"
              y="3.200"
              width="17.600"
              height="17.600"
              rx="6.200"
            />
            <path
              className="chL"
              stroke="#2c2c2c"
              strokeWidth="2"
              d="M9.800 9.300 7.400 12l2.400 2.700"
            />
            <path
              className="chR"
              stroke="#2c2c2c"
              strokeWidth="2"
              d="M14.200 9.300l2.400 2.700-2.400 2.700"
            />
          </>
        )}
      </svg>
    );
  }

  return (
    <svg
      className={cls}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {variant === 'off' ? (
        <>
          <g className="c1">
            <path d="M9.800 6.600v-.3a2.800 2.800 0 0 1 2.500-2.800l4.700-.5a3 3 0 0 1 3.300 3v7a3 3 0 0 1-2.7 3l-1.4.1" />
          </g>
          <g className="c2">
            <rect
              x="3.600"
              y="7.400"
              width="11.200"
              height="13.600"
              rx="3.800"
              transform="rotate(-6 9.2 14.2)"
            />
          </g>
        </>
      ) : (
        <>
          <g className="c1">
            <path
              fill="currentColor"
              d="M9.800 6.600v-.3a2.800 2.800 0 0 1 2.500-2.800l4.700-.5a3 3 0 0 1 3.300 3v7a3 3 0 0 1-2.7 3l-1.4.1"
            />
          </g>
          <g className="c2">
            <rect
              fill="currentColor"
              stroke="#2c2c2c"
              strokeWidth="1.6"
              x="3.600"
              y="7.400"
              width="11.200"
              height="13.600"
              rx="3.800"
              transform="rotate(-6 9.2 14.2)"
            />
          </g>
        </>
      )}
    </svg>
  );
}

interface SpringState {
  v: number;
  to: number;
  vel: number;
  k: number;
  d: number;
}

interface TamiAiBottomTabBarProps {
  activeTab: TamiAiTabId;
  onSelectTab: (tab: TamiAiTabId) => void;
  onMenuAction: (tab: TamiAiTabId, actionText: string) => void;
  isCodeHero?: boolean;
}

export function TamiAiBottomTabBar({
  activeTab,
  onSelectTab,
  onMenuAction,
  isCodeHero = false,
}: TamiAiBottomTabBarProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabLiftsRef = useRef<number[]>([0, 0, 0, 0]);

  const activeIdx = Math.max(
    0,
    TAMI_AI_TABS.findIndex((t) => t.id === activeTab)
  );
  const currentRef = useRef<number>(activeIdx);
  const hoverRef = useRef<number>(activeIdx);
  const pressRef = useRef<{
    id: number;
    x: number;
    i: number;
    scrub: boolean;
    held: boolean;
    timer: number | null;
  } | null>(null);

  const [litIdx, setLitIdx] = useState<number>(activeIdx);
  const [menuTabIdx, setMenuTabIdx] = useState<number | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; originX: number }>({
    left: 8,
    originX: 100,
  });
  const [tipLabel, setTipLabel] = useState<string>(TAMI_AI_TABS[activeIdx].name);

  const springsRef = useRef<{
    X: SpringState;
    W: SpringState;
    H: SpringState;
  }>({
    X: { v: 0, to: 0, vel: 0, k: 420, d: 30 },
    W: { v: 60, to: 60, vel: 0, k: 380, d: 22 },
    H: { v: 42, to: 42, vel: 0, k: 380, d: 22 },
  });

  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const centerOf = useCallback((i: number) => {
    const el = tabRefs.current[i];
    if (!el) return 0;
    return el.offsetLeft + el.offsetWidth / 2;
  }, []);

  const restPill = useCallback(
    (idx = currentRef.current) => {
      const { X, W, H } = springsRef.current;
      X.to = centerOf(idx);
      W.to = 60;
      H.to = 42;
    },
    [centerOf]
  );

  const closeMenu = useCallback(() => {
    setMenuTabIdx(null);
  }, []);

  const jump = useCallback((i: number) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const btn = tabRefs.current[i];
    if (!btn) return;
    const move = (sel: string, frames: string[], duration = 420, delay = 0) => {
      btn.querySelectorAll(sel).forEach((el) => {
        el.getAnimations().forEach((a) => a.cancel());
        el.animate(
          frames.map((transform) => ({ transform })),
          { duration, delay, easing: 'ease-in-out' }
        );
      });
    };
    const X_ = (xs: number[]) => xs.map((x) => `translateX(${x}px)`);
    const Y_ = (ys: number[]) => ys.map((y) => `translateY(${y}px)`);

    switch (TAMI_AI_TABS[i].id) {
      case 'projects':
        move('.bar1', Y_([0, 1.4, -0.8, 0.3, 0]));
        move('.bar2', Y_([0, 1.4, -0.8, 0.3, 0]), 420, 50);
        return;
      case 'code':
        move('.chL', X_([0, -1.5, 0.4, -0.2, 0]));
        move('.chR', X_([0, 1.5, -0.4, 0.2, 0]));
        return;
      case 'artifacts':
        move(
          '.c1',
          [
            'translate(0,0) rotate(0deg)',
            'translate(1px,-.6px) rotate(5deg)',
            'translate(0,0) rotate(0deg)',
          ],
          480
        );
        move(
          '.c2',
          [
            'translate(0,0) rotate(0deg)',
            'translate(-1px,.4px) rotate(-5deg)',
            'translate(0,0) rotate(0deg)',
          ],
          480
        );
        return;
      case 'chat':
      default:
        Array.from(btn.children).forEach((el) => {
          el.getAnimations().forEach((a) => a.id === 'jump' && a.cancel());
          el.animate(
            [
              { translate: '0 0' },
              { translate: '0 -4px' },
              { translate: '0 0' },
              { translate: '0 -1px' },
              { translate: '0 0' },
            ],
            { id: 'jump', duration: 450, easing: 'ease-in-out' }
          );
        });
    }
  }, []);

  const shake = useCallback((i: number) => {
    try {
      navigator.vibrate?.(RUNG_MS);
    } catch {
      // ignore
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const btn = tabRefs.current[i];
    if (!btn) return;
    btn.animate(
      [0, -2, 1.6, -1, 0.5, 0].map((x) => ({ translate: `${x}px 0` })),
      { duration: 260, easing: 'ease-out' }
    );
  }, []);

  const setHover = useCallback(
    (i: number) => {
      if (i !== hoverRef.current) {
        shake(i);
      }
      hoverRef.current = i;
      setLitIdx(i);
      setTipLabel(TAMI_AI_TABS[i].name);
    },
    [shake]
  );

  const openMenuFor = useCallback(
    (i: number) => {
      const root = rootRef.current;
      const bar = barRef.current;
      const menu = menuRef.current;
      const containerW = bar?.clientWidth || root?.clientWidth || 390;
      const mw = menu?.offsetWidth || Math.min(296, containerW - 16);
      const cx = centerOf(i);
      const left = Math.max(8, Math.min(containerW - mw - 8, cx - mw / 2));
      setMenuPos({ left, originX: cx - left });
      setMenuTabIdx(i);
      springsRef.current.W.to = 70;
      springsRef.current.H.to = 48;
    },
    [centerOf]
  );

  const commitSelect = useCallback(
    (i: number, notifyParent = true) => {
      closeMenu();
      currentRef.current = i;
      hoverRef.current = i;
      setLitIdx(i);
      setTipLabel(TAMI_AI_TABS[i].name);
      restPill(i);
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate(${centerOf(i) - 30}px, -50%)`;
      }
      if (notifyParent) {
        onSelectTabRef.current(TAMI_AI_TABS[i].id);
      }
    },
    [centerOf, closeMenu, restPill]
  );

  // Sync when external activeTab prop changes
  useEffect(() => {
    const idx = Math.max(
      0,
      TAMI_AI_TABS.findIndex((t) => t.id === activeTab)
    );
    if (currentRef.current !== idx) {
      commitSelect(idx, false);
      jump(idx);
    } else {
      restPill(idx);
    }
  }, [activeTab, commitSelect, jump, restPill]);

  // Initial snap & ResizeObserver alignment
  useEffect(() => {
    const snapCurrent = (snapImmediately: boolean) => {
      const idx = currentRef.current;
      const cx = centerOf(idx);
      const { X, W, H } = springsRef.current;
      X.to = cx;
      W.to = 60;
      H.to = 42;
      if (snapImmediately && cx > 0) {
        X.v = cx;
        X.vel = 0;
      }
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate(${cx - 30}px, -50%)`;
      }
    };

    snapCurrent(true);
    const ro =
      typeof ResizeObserver !== 'undefined' && barRef.current
        ? new ResizeObserver(() => snapCurrent(false))
        : null;
    if (ro && barRef.current) ro.observe(barRef.current);

    const onWinResize = () => snapCurrent(false);
    window.addEventListener('resize', onWinResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onWinResize);
    };
  }, [centerOf]);

  // Spring animation loop
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.032);
      last = now;
      const { X, W, H } = springsRef.current;

      for (let n = 0; n < 4; n++) {
        for (const s of [X, W, H]) {
          s.vel += ((s.k * (s.to - s.v) - s.d * s.vel) * dt) / 4;
          s.v += (s.vel * dt) / 4;
        }
      }

      const stretch = Math.min(Math.abs(X.vel) * 0.045, 30);
      const w = W.v + stretch;
      const h = H.v - stretch * 0.2;

      if (pillRef.current) {
        pillRef.current.style.width = `${w}px`;
        pillRef.current.style.height = `${h}px`;
        pillRef.current.style.transform = `translate(${X.v - w / 2}px, -50%)`;
      }

      const ease = 1 - Math.exp(-dt * 18);
      const isScrubbing = Boolean(pressRef.current?.scrub);
      tabRefs.current.forEach((t, i) => {
        if (!t) return;
        const near = isScrubbing
          ? Math.max(0, 1 - Math.abs(centerOf(i) - X.v) / Math.max(1, t.offsetWidth))
          : 0;
        const prevLift = tabLiftsRef.current[i] || 0;
        const nextLift = prevLift + (near * near * (3 - 2 * near) - prevLift) * ease;
        tabLiftsRef.current[i] = nextLift;
        t.style.transform = `translateY(${-5 * nextLift}px) scale(${1 + 0.14 * nextLift})`;
      });

      if (tipRef.current && barRef.current) {
        const containerW = barRef.current.clientWidth;
        const half = tipRef.current.offsetWidth / 2;
        const clamped = Math.max(8 + half, Math.min(containerW - 8 - half, X.v)) - half;
        tipRef.current.style.transform = `translateX(${clamped}px)`;
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [centerOf]);

  // Outside click / Escape dismissal for popup menu
  useEffect(() => {
    if (menuTabIdx === null) return;
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !menuRef.current?.contains(target) &&
        !barRef.current?.contains(target)
      ) {
        closeMenu();
        restPill();
      }
    };
    const onDocKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
        restPill();
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onDocKey);
    };
  }, [menuTabIdx, closeMenu, restPill]);

  const localX = (clientX: number) => {
    const bar = barRef.current;
    if (!bar) return 0;
    return clientX - bar.getBoundingClientRect().left;
  };

  const nearestTab = (x: number) => {
    return TAMI_AI_TABS.reduce(
      (best, _, i) =>
        Math.abs(centerOf(i) - x) < Math.abs(centerOf(best) - x) ? i : best,
      0
    );
  };

  const handleBarPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (pressRef.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const i = nearestTab(localX(e.clientX));
    closeMenu();
    const timer = window.setTimeout(() => {
      if (!pressRef.current || pressRef.current.id !== e.pointerId) return;
      pressRef.current.held = true;
      commitSelect(i, true);
      openMenuFor(i);
      try {
        navigator.vibrate?.(RUNG_MS);
      } catch {
        // ignore
      }
    }, 380);

    pressRef.current = {
      id: e.pointerId,
      x: e.clientX,
      i,
      scrub: false,
      held: false,
      timer,
    };

    rootRef.current?.classList.add('is-pressing');
    jump(i);
    setHover(i);
    springsRef.current.X.to = centerOf(i);
    springsRef.current.W.to = 68;
    springsRef.current.H.to = 48;
  };

  const handleBarPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const p = pressRef.current;
    if (!p || e.pointerId !== p.id) return;
    if (!p.scrub && Math.abs(e.clientX - p.x) > 10) {
      p.scrub = true;
      if (p.timer !== null) {
        window.clearTimeout(p.timer);
        p.timer = null;
      }
      closeMenu();
      rootRef.current?.classList.add('is-scrubbing');
      springsRef.current.W.to = 68;
      springsRef.current.H.to = 46;
    }
    if (p.scrub) {
      const x = Math.max(
        centerOf(0),
        Math.min(centerOf(TAMI_AI_TABS.length - 1), localX(e.clientX))
      );
      springsRef.current.X.to = x;
      setHover(nearestTab(x));
    }
  };

  const handleBarPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const p = pressRef.current;
    if (!p || e.pointerId !== p.id) return;
    if (p.timer !== null) {
      window.clearTimeout(p.timer);
      p.timer = null;
    }
    pressRef.current = null;
    rootRef.current?.classList.remove('is-pressing', 'is-scrubbing');

    if (e.type === 'pointercancel') {
      setLitIdx(currentRef.current);
      restPill();
    } else if (p.scrub) {
      commitSelect(hoverRef.current, true);
      jump(hoverRef.current);
    } else if (!p.held) {
      commitSelect(hoverRef.current, true);
    } else {
      restPill();
    }
  };

  const openMenuTab = menuTabIdx !== null ? TAMI_AI_TABS[menuTabIdx] : null;

  return (
    <div
      ref={rootRef}
      className={`tami-ai-tab-root relative shrink-0 w-full pb-[calc(env(safe-area-inset-bottom,0px)+8px)] pt-1 px-2 border-t transition-colors duration-300 ${
        isCodeHero
          ? 'is-code-active bg-[#14102b]/95 border-[#2c2558]/80'
          : 'bg-[#120b08]/95 border-orange-200/10'
      }`}
    >
      {/* Hidden SVG linear gradient (#tamiTabFire) shared by active tab icons */}
      <svg
        width="0"
        height="0"
        className="absolute pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="tamiTabFire"
            gradientUnits="userSpaceOnUse"
            x1="4"
            y1="21"
            x2="20"
            y2="3"
          >
            <stop offset="0" stopColor="#ff2d2d" />
            <stop offset="0.5" stopColor="#ff8a00" />
            <stop offset="1" stopColor="#ffd60a" />
          </linearGradient>
        </defs>
      </svg>

      {/* Dim overlay when horizontally scrubbing */}
      <div className="tami-ai-tab-dim" aria-hidden="true" />

      <div className="relative max-w-[390px] w-full mx-auto">
        {/* Long-press / ArrowUp Floating Menu */}
        <div
          ref={menuRef}
          role="menu"
          className={`tami-ai-tab-menu ${menuTabIdx !== null ? 'open' : ''}`}
          style={{
            left: `${menuPos.left}px`,
            transformOrigin: `${menuPos.originX}px 100%`,
          }}
        >
          {openMenuTab && (
            <>
              {openMenuTab.title && <h3>{openMenuTab.title}</h3>}
              {openMenuTab.items.map((item, idx) =>
                item === '-' ? (
                  <hr key={`div-${idx}`} />
                ) : (
                  <button
                    key={item.text}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const targetTab = openMenuTab.id;
                      closeMenu();
                      restPill();
                      onMenuAction(targetTab, item.text);
                    }}
                  >
                    {item.plus ? (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.85"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    ) : (
                      <TabIconSvg id={openMenuTab.id} variant="off" />
                    )}
                    <span>{item.text}</span>
                  </button>
                )
              )}
            </>
          )}
        </div>

        {/* Floating Tooltip during horizontal scrub */}
        <div ref={tipRef} className="tami-ai-tab-tip">
          {tipLabel}
        </div>

        {/* Interactive Tab Bar Track */}
        <nav
          ref={barRef}
          aria-label="Thanh tab Tami AI"
          onPointerDown={handleBarPointerDown}
          onPointerMove={handleBarPointerMove}
          onPointerUp={handleBarPointerEnd}
          onPointerCancel={handleBarPointerEnd}
          onContextMenu={(e) => e.preventDefault()}
          className="tami-ai-tab-bar"
        >
          <div ref={ghostRef} className="tami-ai-tab-ghost" aria-hidden="true" />
          <div ref={pillRef} className="tami-ai-tab-pill" aria-hidden="true" />

          {TAMI_AI_TABS.map((t, i) => {
            const isLit = litIdx === i;
            const isCurrent = activeIdx === i;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                aria-label={t.name}
                aria-current={isCurrent ? 'page' : 'false'}
                onClick={(e) => {
                  if (e.detail === 0) {
                    commitSelect(i, true);
                    jump(i);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    commitSelect(i, true);
                    openMenuFor(i);
                  }
                }}
                className={`tami-ai-tab-btn ${isLit ? 'lit' : ''}`}
              >
                <TabIconSvg id={t.id} variant="off" />
                <TabIconSvg id={t.id} variant="on" />
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
