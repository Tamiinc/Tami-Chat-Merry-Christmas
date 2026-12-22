import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

const ANNOUNCEMENT_IMAGE_URL = '/assets/aistudio/1797914332986_45cc88a5.png';
const ANNOUNCEMENT_AUDIO_URL = '/assets/aistudio/snaptik.vn_7412967505217588501_8367dc68.mp3';

export function MaintenanceAnnouncementOverlay() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  const tryPlayAudio = useCallback(async () => {
    const el = audioRef.current;
    if (!el) return false;
    el.loop = true;
    el.muted = false;
    el.volume = 1;
    try {
      if (!el.paused) {
        setAutoplayBlocked(false);
        setIsPlaying(true);
        return true;
      }
      await el.play();
      setAutoplayBlocked(false);
      setIsPlaying(true);
      return true;
    } catch {
      setAutoplayBlocked(true);
      return false;
    }
  }, []);

  useEffect(() => {
    void tryPlayAudio();

    const handleUserGesture = () => {
      if (isPlayingRef.current && audioRef.current && !audioRef.current.paused) return;
      void tryPlayAudio();
    };

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const el = audioRef.current;
      if (el && el.paused) {
        void tryPlayAudio();
      }
    };

    window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('mousedown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleUserGesture, { capture: true, passive: true });
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.removeEventListener('pointerdown', handleUserGesture, true);
      window.removeEventListener('touchstart', handleUserGesture, true);
      window.removeEventListener('mousedown', handleUserGesture, true);
      window.removeEventListener('keydown', handleUserGesture, true);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [tryPlayAudio]);

  const handleEnded = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    el.loop = true;
    void el.play().catch(() => {
      setAutoplayBlocked(true);
    });
  }, []);

  const handlePause = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (isPlayingRef.current) {
      window.setTimeout(() => {
        if (audioRef.current && audioRef.current.paused && !document.hidden) {
          void audioRef.current.play().catch(() => {});
        }
      }, 150);
    }
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Thông báo từ Tami Chat"
      onClick={() => void tryPlayAudio()}
      className="fixed inset-0 z-[100050] flex items-center justify-center bg-black/78 backdrop-blur-md pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:p-6 md:p-8 overflow-hidden select-none"
    >
      <audio
        ref={audioRef}
        src={ANNOUNCEMENT_AUDIO_URL}
        loop
        autoPlay
        playsInline
        preload="auto"
        onCanPlay={() => void tryPlayAudio()}
        onPlay={() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        }}
        onEnded={handleEnded}
        onPause={handlePause}
      />

      <div className="relative flex items-center justify-center w-full h-full">
        <img
          src={ANNOUNCEMENT_IMAGE_URL}
          alt="Thông báo: Trang web Tami Chat sẽ tạm thời đóng cửa trong một thời gian dài để tiến hành bảo trì hệ thống và nâng cấp dung lượng máy chủ."
          draggable={false}
          className="block w-auto h-auto max-w-[min(94vw,980px)] max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] md:max-h-[calc(100dvh-4rem)] object-contain pointer-events-none select-none drop-shadow-[0_24px_65px_rgba(0,0,0,0.85)]"
        />
      </div>

      {autoplayBlocked && !isPlaying && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void tryPlayAudio();
          }}
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[100051] inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] text-white text-xs sm:text-sm font-extrabold shadow-xl shadow-black/60 border border-white/25 hover:brightness-110 active:scale-95 transition whitespace-nowrap cursor-pointer"
        >
          <Volume2 className="w-4 h-4 shrink-0 animate-pulse" />
          <span>Chạm để bật âm thanh thông báo</span>
        </button>
      )}
    </div>
  );
}
