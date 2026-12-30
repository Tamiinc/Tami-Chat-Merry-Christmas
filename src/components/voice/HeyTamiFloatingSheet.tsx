import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Clock,
  ExternalLink,
  Mic,
  MonitorUp,
  Plus,
  X,
} from 'lucide-react';
import { useHeyTami } from '@/src/context/HeyTamiContext';
import { HeyTamiWaveCanvas } from '@/src/components/voice/HeyTamiWaveCanvas';

const GRADIENT_BG = 'linear-gradient(100deg,#e5202e,#ff7a18 55%,#ffc81f)';

function formatCountdown(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function HeyTamiFloatingSheet() {
  const {
    isSheetOpen,
    saidText,
    sources,
    suggestions,
    pendingPreference,
    timers,
    locationMessage,
    boostRef,
    closeSheet,
    askTami,
    shareScreen,
    attachFile,
    startListening,
    confirmPreference,
    dismissPreference,
    cancelTimer,
  } = useHeyTami();

  const [draft, setDraft] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = () => {
    const q = draft.trim();
    if (!q) return;
    setDraft('');
    void askTami(q);
  };

  return (
    <div
      className={`fixed left-2.5 right-2.5 bottom-[calc(10px+env(safe-area-inset-bottom,0px))] z-[96] max-w-[430px] mx-auto flex flex-col gap-2.5 transition-all duration-300 ${
        isSheetOpen
          ? 'translate-y-0 visible opacity-100'
          : 'translate-y-[130%] invisible opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-label="Hey Tami đang nghe"
      aria-hidden={!isSheetOpen}
    >
      {/* Floating standalone button above the rounded assistant sheet */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => void shareScreen()}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold bg-[#fffaf6]/95 dark:bg-[#1e1411]/95 backdrop-blur-md text-[#24140f] dark:text-[#fff3ec] border border-[#ff7a18]/35 shadow-lg active:scale-95 transition"
        >
          <MonitorUp className="w-4 h-4 text-[#ff7a18]" />
          <span>Chia sẻ màn hình</span>
        </button>

        <button
          type="button"
          onClick={closeSheet}
          aria-label="Đóng"
          className="w-9 h-9 rounded-full flex items-center justify-center bg-[#fffaf6]/95 dark:bg-[#1e1411]/95 backdrop-blur-md text-[#24140f] dark:text-[#fff3ec] border border-[#24140f]/10 dark:border-white/15 shadow-lg active:scale-95 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Rounded gradient-bordered bottom assistant bar */}
      <div
        className="p-[2px] rounded-[32px]"
        style={{
          background: GRADIENT_BG,
          boxShadow: '0 -10px 70px #ff6a1888',
        }}
      >
        <div className="bg-[#fffaf6] dark:bg-[#160e0c] text-[#24140f] dark:text-[#fff3ec] rounded-[30px] p-3.5 grid gap-2.5">
          {/* Active countdown timers */}
          {timers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {timers.map((t) => (
                <div
                  key={t.id}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-[#ff7a18]/15 dark:bg-[#ff7a18]/20 text-[#b83f00] dark:text-[#ffb37d] text-[12.5px] font-semibold"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[140px]">{t.label}</span>
                  <span className="tabular-nums">{formatCountdown(t.remainingSec)}</span>
                  <button
                    type="button"
                    onClick={() => cancelTimer(t.id)}
                    aria-label={`Huỷ hẹn giờ ${t.label}`}
                    className="ml-0.5 opacity-75 hover:opacity-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Reply text */}
          <p
            aria-live="polite"
            className="text-[16.5px] leading-snug max-h-[155px] overflow-y-auto px-1 whitespace-pre-line text-[#24140f] dark:text-[#fff3ec]"
          >
            {saidText || 'Tami đang nghe…'}
          </p>

          {/* Optional preference save confirmation */}
          {pendingPreference && (
            <div className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2 bg-[#fbeee6] dark:bg-[#261a16] text-[13px]">
              <div className="flex items-start gap-2 min-w-0">
                <BookmarkPlus className="w-4 h-4 text-[#ff7a18] shrink-0 mt-0.5" />
                <span className="leading-snug text-[#24140f] dark:text-[#fff3ec]">
                  Ghi nhớ: <b>{pendingPreference}</b>?
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={dismissPreference}
                  className="rounded-full px-2.5 py-1 text-[12px] font-medium bg-black/5 dark:bg-white/10 text-[#77605a] dark:text-[#c3aaa1] active:scale-95 transition"
                >
                  Bỏ qua
                </button>
                <button
                  type="button"
                  onClick={confirmPreference}
                  className="rounded-full px-3 py-1 text-[12px] font-semibold text-[#24140f] active:scale-95 transition"
                  style={{ background: GRADIENT_BG }}
                >
                  Lưu
                </button>
              </div>
            </div>
          )}

          {/* Clickable grounded sources */}
          {sources.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-0.5">
              {sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium bg-[#fbeee6] dark:bg-[#261a16] text-[#77605a] dark:text-[#e4cec5] hover:text-[#e5202e] dark:hover:text-[#ffc81f] transition max-w-full"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[180px]">{src.title}</span>
                </a>
              ))}
            </div>
          )}

          {/* Follow-up question suggestions */}
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-0.5">
              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => void askTami(sug)}
                  className="rounded-full px-3 py-1 text-[12px] font-medium border border-[#ff7a18]/30 text-[#774124] dark:text-[#ffd7ba] bg-[#fff3e9] dark:bg-[#2a1b14] hover:border-[#ff7a18]/70 active:scale-95 transition"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}

          {locationMessage && (
            <p className="text-[11.5px] leading-snug px-1 text-[#9a6352] dark:text-[#c99e8f]">
              {locationMessage}
            </p>
          )}

          <HeyTamiWaveCanvas
            boostRef={boostRef}
            active={isSheetOpen}
            className="w-full h-[76px]"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Đính kèm"
              className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
            >
              <Plus className="w-5 h-5" />
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) attachFile(file);
                e.target.value = '';
              }}
            />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Hỏi Tami"
              className="flex-1 min-w-0 h-11 rounded-full px-4 bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] placeholder:text-[#77605a] dark:placeholder:text-[#c3aaa1] text-[15.5px] outline-none border-0"
            />
            <button
              type="button"
              onClick={startListening}
              aria-label="Nói"
              className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-[#24140f] active:scale-95 transition"
              style={{ background: GRADIENT_BG }}
            >
              <Mic className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
