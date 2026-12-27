import React, { useEffect, useRef } from 'react';
import { SUPPORTED_LANGUAGES } from '@/src/i18n/translations';
import type { LanguageCode } from '@/src/types/tami';

const ITEM_HEIGHT = 44;

interface LanguageWheelPickerProps {
  value: LanguageCode;
  onChange: (code: LanguageCode) => void;
}

export function LanguageWheelPicker({ value, onChange }: LanguageWheelPickerProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const programmaticRef = useRef(false);

  // Sync scroll position when external value changes
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const idx = Math.max(
      0,
      SUPPORTED_LANGUAGES.findIndex((item) => item.code === value)
    );
    const targetTop = idx * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      programmaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'smooth' });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 280);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    if (programmaticRef.current) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      const el = scrollerRef.current;
      if (!el) return;
      const idx = Math.max(
        0,
        Math.min(SUPPORTED_LANGUAGES.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT))
      );
      const picked = SUPPORTED_LANGUAGES[idx];
      if (picked && picked.code !== value) {
        onChange(picked.code);
      }
    }, 90);
  };

  const scrollToIndex = (idx: number) => {
    const picked = SUPPORTED_LANGUAGES[idx];
    if (!picked) return;
    const el = scrollerRef.current;
    if (el) {
      programmaticRef.current = true;
      el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 280);
    }
    if (picked.code !== value) {
      onChange(picked.code);
    }
  };

  return (
    <div className="relative h-[220px] rounded-2xl overflow-hidden bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] select-none">
      {/* Center selection band */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 h-[44px] rounded-xl bg-[var(--tami-glass)] border border-[var(--tami-accent-text)]/35 shadow-sm z-10"
      />

      {/* Top & bottom fade masks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[76px] z-20"
        style={{
          background:
            'linear-gradient(to bottom, var(--tami-canvas-elevated) 10%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[76px] z-20"
        style={{
          background:
            'linear-gradient(to top, var(--tami-canvas-elevated) 10%, transparent 100%)',
        }}
      />

      {/* Scrollable snap drum */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        role="listbox"
        aria-label="Con lăn chọn ngôn ngữ hệ thống"
        className="h-full overflow-y-auto snap-y snap-mandatory px-4 py-[88px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden relative z-10"
      >
        {SUPPORTED_LANGUAGES.map((item, idx) => {
          const active = item.code === value;
          return (
            <button
              key={item.code}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => scrollToIndex(idx)}
              className={`w-full h-[44px] snap-center flex items-center justify-between px-4 transition-all duration-150 cursor-pointer ${
                active
                  ? 'text-[var(--tami-text-primary)] scale-[1.02]'
                  : 'text-[var(--tami-text-muted)] opacity-60 hover:opacity-85'
              }`}
            >
              <span className="text-sm font-bold truncate">{item.nativeName}</span>
              <span className="text-xs font-semibold tabular-nums text-[var(--tami-text-muted)]">
                {item.englishName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
