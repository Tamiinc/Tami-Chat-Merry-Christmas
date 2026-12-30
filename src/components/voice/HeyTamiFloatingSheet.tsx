import React, { useRef, useState } from 'react';
import { Mic, MonitorUp, Plus, X } from 'lucide-react';
import { useHeyTami } from '@/src/context/HeyTamiContext';
import { HeyTamiWaveCanvas } from '@/src/components/voice/HeyTamiWaveCanvas';

const GRADIENT_BG = 'linear-gradient(100deg,#e5202e,#ff7a18 55%,#ffc81f)';

export function HeyTamiFloatingSheet() {
  const {
    isSheetOpen,
    saidText,
    boostRef,
    closeSheet,
    askTami,
    shareScreen,
    attachFile,
    startListening,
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
      className={`fixed left-2.5 right-2.5 bottom-[calc(10px+env(safe-area-inset-bottom,0px))] z-[96] max-w-[430px] mx-auto p-[2px] rounded-[32px] transition-all duration-300 ${
        isSheetOpen
          ? 'translate-y-0 visible opacity-100'
          : 'translate-y-[130%] invisible opacity-0 pointer-events-none'
      }`}
      style={{
        background: GRADIENT_BG,
        boxShadow: '0 -10px 70px #ff6a1888',
      }}
      role="dialog"
      aria-label="Hey Tami đang nghe"
      aria-hidden={!isSheetOpen}
    >
      <div className="bg-[#fffaf6] dark:bg-[#160e0c] text-[#24140f] dark:text-[#fff3ec] rounded-[30px] p-3.5 grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void shareScreen()}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
          >
            <MonitorUp className="w-4 h-4" />
            <span>Chia sẻ màn hình</span>
          </button>
          <button
            type="button"
            onClick={closeSheet}
            aria-label="Đóng"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p
          aria-live="polite"
          className="text-[17px] leading-snug max-h-[140px] overflow-y-auto px-1 text-[#24140f] dark:text-[#fff3ec]"
        >
          {saidText || 'Tami đang nghe…'}
        </p>

        <HeyTamiWaveCanvas
          boostRef={boostRef}
          active={isSheetOpen}
          className="w-full h-[80px]"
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
  );
}
