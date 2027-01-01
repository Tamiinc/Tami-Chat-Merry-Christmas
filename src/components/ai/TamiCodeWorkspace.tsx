import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Code2, Plus, Sparkles, Terminal } from 'lucide-react';
import type { HeliumServerTask } from './HeliumTasksView';
import { InlineTaskBubble } from './InlineTaskBubble';

const HINH = [
  '....xxxx....',
  '..xxxxxxxx..',
  '.xxxxxxxxxx.',
  '.xxxxxxxxxx.',
  'xxxexxxxexxx',
  'xxxexxxxexxx',
  'xxxxxxxxxxxx',
  '.xxxxxxxxxx.',
];

const NGANG = [
  '...xxxx...',
  '.xxxxxxxx.',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  'xxxxxxxexx',
  'xxxxxxxexx',
  'xxxxxxxxxx',
  '.xxxxxxxx.',
];

const MAU = [
  '#ee2b2f',
  '#f3422a',
  '#fa5a24',
  '#ff721e',
  '#ff8a1f',
  '#ffa022',
  '#ffb727',
  '#ffcc2f',
  '#ffdc45',
  '#ffe65c',
];

const CODE_QUICK_PROMPTS = [
  'Tạo component React giao diện hiện đại',
  'Tìm và sửa lỗi trong đoạn code của mình',
  'Thiết kế API endpoint & cấu trúc dữ liệu',
  'Tối ưu hiệu năng và viết test cho hàm',
];

interface TamiCodeWorkspaceProps {
  codeChatMode: boolean;
  onEnterCodeChat: () => void;
  onExitCodeChat: () => void;
  onNewCodeSession: () => void;
  tasks: HeliumServerTask[];
  displayedTasks: HeliumServerTask[];
  selectedTaskId: string | null;
  onClearSelectedTask: () => void;
  onQuickPrompt: (prompt: string) => void;
  onCopy: (id: string, text: string) => void;
  copiedId: string | null;
  onSpeak: (id: string, text: string) => void;
  ttsActiveId: string | null;
  ttsStatus: 'idle' | 'loading' | 'playing';
  scrollEndRef: React.RefObject<HTMLDivElement | null>;
}

function PixelJellyfishCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;

    const drawFrame = (ms: number) => {
      const chuKy = ms % 6000;
      const ngang = chuKy > 2000;
      const chop = ms % 2700 > 2550;
      const go = Math.floor(ms / 160) % 2;
      const x0 = ngang ? 3 : 6;
      const y0 = 6;
      const o = (x: number, y: number, w: number, h: number, c: string) => {
        g.fillStyle = c;
        g.fillRect(x, y, w, h);
      };

      g.clearRect(0, 0, 24, 24);
      const sprite = ngang ? NGANG : HINH;
      sprite.forEach((hang, j) => {
        for (let i = 0; i < hang.length; i++) {
          const k = hang[i];
          if (k === '.') continue;
          let c = MAU[j] || '#ee2b2f';
          if (k === 'e') c = chop && j === 4 ? MAU[j] : '#3b1208';
          if (k === 'p') c = '#ff6f7d';
          if (k === 'o') c = '#a8240a';
          if (k === 'w') c = '#ffd9b0';
          o(x0 + i, y0 + j, 1, 1, c);
        }
      });

      const tentacles = ngang ? [5, 7, 9] : [9, 11, 13];
      tentacles.forEach((x, n) => {
        for (let k = 0; k < 5; k++) {
          const dx = k ? Math.round(Math.sin(ms / 220 - k + n * 2) * 0.8) : 0;
          o(x + dx, y0 + 8 + k, 1, 1, '#ffc229');
        }
      });

      if (ngang) {
        o(14, 19, 6, 1, '#b9b2e0');
        for (let k = 0; k < 6; k++) {
          o(19 + ((k / 2) | 0), 18 - k, 1, 1, '#b9b2e0');
        }
        const tay = 17 + go;
        o(12, 14, 2, 1, '#ff9f1a');
        o(13, 15, 1, tay - 15, '#ff9f1a');
        o(14, tay, 2, 1, '#ffe65c');
      }
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!active || reducedMotion) {
      drawFrame(2400);
      return;
    }

    let rafId: number | null = null;
    const loop = (ms: number) => {
      if (!document.hidden) {
        drawFrame(ms);
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      width={24}
      height={24}
      aria-label="Sứa pixel đang lập trình"
      className="w-[120px] h-[120px] block [image-rendering:pixelated]"
    />
  );
}

export function TamiCodeWorkspace({
  codeChatMode,
  onEnterCodeChat,
  onExitCodeChat,
  onNewCodeSession,
  tasks,
  displayedTasks,
  selectedTaskId,
  onClearSelectedTask,
  onQuickPrompt,
  onCopy,
  copiedId,
  onSpeak,
  ttsActiveId,
  ttsStatus,
  scrollEndRef,
}: TamiCodeWorkspaceProps) {
  const [buildBoxOpen, setBuildBoxOpen] = useState(false);

  if (!codeChatMode) {
    return (
      <div className="min-h-full w-full flex flex-col items-center justify-center py-6 px-2">
        <div className="w-full max-w-[380px] flex flex-col items-center text-center gap-4">
          {/* Pixel Jellyfish + 6 Floating Dev Icons (from Thanh tab.html) */}
          <div className="relative w-full flex items-center justify-center text-[#8d84b8] pt-2">
            <span className="absolute left-[4%] top-[28px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="M6 9l3 3-3 3M12 15h5" />
              </svg>
            </span>
            <span className="absolute left-[14%] top-[66px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="5" r="2.5" />
                <circle cx="6" cy="19" r="2.5" />
                <circle cx="18" cy="8" r="2.5" />
                <path d="M6 7.5v9M18 10.5c0 5-7 3-11 7" />
              </svg>
            </span>
            <span className="absolute left-[23%] top-[22px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />
              </svg>
            </span>
            <span className="absolute right-[23%] top-[66px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3C4 3 7 11 3 12c4 1 1 9 5 9M16 3c4 0 1 8 5 9-4 1-1 9-5 9" />
              </svg>
            </span>
            <span className="absolute right-[14%] top-[22px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="7" y="2" width="10" height="20" rx="2" />
                <path d="M11 18h2" />
              </svg>
            </span>
            <span className="absolute right-[4%] top-[66px] opacity-85" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="5" r="2.5" />
                <circle cx="6" cy="19" r="2.5" />
                <circle cx="18" cy="19" r="2.5" />
                <path d="M6 7.5v9M18 16.5V9c0-3-2-4-6-4M14 2l-3 3 3 3" />
              </svg>
            </span>

            <PixelJellyfishCanvas active />
          </div>

          <div className="px-3 space-y-1.5">
            <h1 className="text-[22px] font-bold text-[#eeeeee] tracking-tight">
              Build with Tami Code
            </h1>
            <p className="text-[14px] leading-[1.65] text-[#a59ec9] font-medium">
              Tami helps you inside your own project
              <br />
              with new ideas, bug fixes and clear answers.
            </p>
          </div>

          {/* Step 1: Button "Build with me" */}
          <div className="w-full flex flex-col items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setBuildBoxOpen((v) => !v)}
              className="min-h-[46px] px-7 rounded-full bg-gradient-to-r from-[#ff2d2d] via-[#ff8a00] to-[#ffd60a] text-[#14102b] font-bold text-[14.5px] inline-flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(255,138,0,0.34)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Code2 className="w-4 h-4 stroke-[2.4]" />
              <span>Build with me</span>
            </button>

            {/* Step 2: Interactive Box "Build with me" — clicking enters Code Chat */}
            <AnimatePresence initial={false}>
              {buildBoxOpen && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  onClick={onEnterCodeChat}
                  className="w-full text-left p-4 rounded-[24px] bg-[#211b45] hover:bg-[#292254] border border-[#ffc229]/45 shadow-[0_14px_38px_rgba(0,0,0,0.45)] flex items-center gap-3.5 group transition-colors cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#ff2d2d]/25 via-[#ff8a00]/25 to-[#ffd60a]/25 border border-[#ffc229]/35 text-[#ffd60a] flex items-center justify-center shrink-0">
                    <Terminal className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold text-white leading-tight">
                      Build with me
                    </p>
                    <p className="text-[12px] text-[#b9b2e0] mt-0.5 truncate">
                      Chạm để mở cửa sổ chat lập trình &amp; nhiệm vụ
                    </p>
                  </div>
                  <span className="w-9 h-9 rounded-full bg-white/[0.08] group-hover:bg-[#ffc229] text-white group-hover:text-[#14102b] flex items-center justify-center shrink-0 transition-colors">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </motion.button>
              )}
            </AnimatePresence>

            {tasks.length > 0 && (
              <button
                type="button"
                onClick={onEnterCodeChat}
                className="min-h-[40px] px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-[#8d84b8]/25 text-[12.5px] font-semibold text-[#d2ccf0] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Mở {tasks.length} nhiệm vụ trong cửa sổ chat</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-3 space-y-5">
      {/* Compact Top Bar inside Code Chat Window */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onExitCodeChat}
            className="min-h-[38px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#d2ccf0] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Tami Code</span>
          </button>
          <span className="text-xs font-bold text-[#ffd60a] truncate">
            Build with me · Nhiệm vụ
          </span>
        </div>

        <button
          type="button"
          onClick={onNewCodeSession}
          className="min-h-[38px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#e5e1fa] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Phiên mới</span>
        </button>
      </div>

      {selectedTaskId && (
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onClearSelectedTask}
            className="text-xs font-medium text-amber-300/90 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Tất cả nhiệm vụ</span>
          </button>
        </div>
      )}

      {/* Clear Tami Code Assistant Greeting Message */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-start gap-3"
      >
        <div className="flex items-start gap-3 max-w-[92%] sm:max-w-[82%]">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#ff2d2d] via-[#ff8a00] to-[#ffd60a] text-[#14102b] flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(255,138,0,0.35)]">
            <Sparkles className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div className="rounded-[22px] rounded-tl-md bg-[#1f1a40] border border-[#8d84b8]/25 px-4 py-3 space-y-1.5 shadow-lg shadow-black/25">
            <p className="text-[15.5px] font-bold text-white leading-snug">
              Bạn cần mình lập trình gì nào?
            </p>
            <p className="text-[13px] text-[#c3bce3] leading-relaxed">
              Mô tả tính năng, đoạn code cần sửa hoặc nhiệm vụ bạn muốn mình xây dựng từng bước ngay trong đây nhé.
            </p>
          </div>
        </div>

        {displayedTasks.length === 0 && (
          <div className="w-full pl-12 flex flex-wrap gap-2">
            {CODE_QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onQuickPrompt(prompt)}
                className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-[#2a2356] border border-[#8d84b8]/25 hover:border-[#ffc229]/45 text-left text-[12.5px] font-medium text-[#edeaff] transition-colors cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </motion.div>

      {/* Active & Past Server Tasks rendered cleanly in the same chat feed */}
      {displayedTasks.length > 0 && (
        <div className="space-y-6 pt-1">
          {displayedTasks.map((task) => (
            <InlineTaskBubble
              key={task.id}
              task={task}
              onCopy={onCopy}
              copiedId={copiedId}
              onSpeak={onSpeak}
              ttsActiveId={ttsActiveId}
              ttsStatus={ttsStatus}
            />
          ))}
        </div>
      )}

      <div ref={scrollEndRef} />
    </div>
  );
}
