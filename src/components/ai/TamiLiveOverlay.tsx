import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Mic,
  MicOff,
  MoreHorizontal,
  MonitorUp,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Square,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  GEMINI_LIVE_VOICE_PRESETS,
  DEFAULT_GEMINI_LIVE_VOICE,
} from '@/lib/shared/geminiLiveRealtime';
import {
  speakWithBrowserFallback,
  synthesizeTamiSpeech,
  type TamiTtsVoiceId,
} from '@/src/lib/ai/tamiAiClient';
import { useGeminiLiveRealtime } from '@/src/hooks/useGeminiLiveRealtime';
import {
  extractAndSaveMemoriesFromPrompt,
  loadAiMemories,
  loadAiPreferences,
} from '@/src/lib/ai/aiPreferences';
import { TamiAmbientGlow, TamiVoiceOrb } from './TamiMotionIcons';

interface LiveTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  hadEphemeralFrame?: boolean;
}

interface TamiLiveOverlayProps {
  open: boolean;
  firstName: string;
  voice: TamiTtsVoiceId;
  onClose: () => void;
  onToast?: (msg: string, tone?: 'info' | 'success' | 'error' | 'warning') => void;
}

type EngineMode = 'realtime' | 'standard';
type StandardPhase = 'idle' | 'listening' | 'thinking' | 'speaking';
type VisualSource = 'none' | 'camera' | 'screen';

/**
 * Full-Screen Immersive Tami Live Voice + Ephemeral Screen/Camera Vision.
 * Primary Engine: **Google Gemini 4 Live** via OpenRouter Realtime WebSocket proxy
 *   (/api/ai/realtime/session -> /api/ai/realtime/ws) with AudioWorklet PCM16 16kHz,
 *   gapless PCM16 streaming playback, Server VAD, instant barge-in interruption, and auto-reconnect.
 * Fallback Engine: Built-in standard live loop (/api/ai/live) if OPENROUTER_API_KEY is not configured.
 */
export function TamiLiveOverlay({
  open,
  firstName,
  voice,
  onClose,
  onToast,
}: TamiLiveOverlayProps) {
  const [engineMode, setEngineMode] = useState<EngineMode>('realtime');
  const [visualSource, setVisualSource] = useState<VisualSource>('none');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [quickInput, setQuickInput] = useState('');
  const [ephemeralNotice, setEphemeralNotice] = useState(false);

  // Fallback standard engine state (used only if user switches or OpenRouter key isn't set)
  const [stdPhase, setStdPhase] = useState<StandardPhase>('idle');
  const [stdMicMuted, setStdMicMuted] = useState(false);
  const [stdTurns, setStdTurns] = useState<LiveTurn[]>([]);
  const [stdInterim, setStdInterim] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isOpenRef = useRef(open);
  const autoFallbackDoneRef = useRef(false);
  const speechUnavailableNotifiedRef = useRef(false);
  const stdMicMutedRef = useRef(stdMicMuted);
  const stdPhaseRef = useRef<StandardPhase>(stdPhase);
  const stdTurnsRef = useRef<LiveTurn[]>(stdTurns);

  isOpenRef.current = open;
  stdMicMutedRef.current = stdMicMuted;
  stdPhaseRef.current = stdPhase;
  stdTurnsRef.current = stdTurns;

  const rt = useGeminiLiveRealtime({
    firstName,
    initialVoice: DEFAULT_GEMINI_LIVE_VOICE,
    onToast,
  });

  const stopStandardAudio = useCallback(() => {
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    } catch {
      // ignore
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }, []);

  const stopStandardRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      try {
        rec.onresult = null;
        rec.onend = null;
        rec.onerror = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    setStdInterim('');
  }, []);

  const stopMediaStream = useCallback(() => {
    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVisualSource('none');
  }, []);

  /**
   * Captures the SINGLE latest frame from active screen mirror or camera `<video>`.
   * Never persisted to disk, localStorage, Firestore, or Storage.
   */
  const captureEphemeralLastFrame = useCallback((): { mimeType: string; data: string } | null => {
    const video = videoRef.current;
    if (!video || !mediaStreamRef.current || video.readyState < 2) return null;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const tw = Math.max(1, Math.round(vw * scale));
    const th = Math.max(1, Math.round(vh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, tw, th);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    ctx.clearRect(0, 0, tw, th);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) return null;
    return { mimeType: 'image/jpeg', data: base64 };
  }, []);

  const triggerEphemeralNotice = useCallback(() => {
    setEphemeralNotice(true);
    window.setTimeout(() => setEphemeralNotice(false), 3000);
  }, []);

  const startStdRecognitionRef = useRef<() => void>(() => {});

  const speakStandardFast = useCallback(
    async (text: string) => {
      if (!isOpenRef.current || !text.trim()) return;
      stopStandardAudio();
      setStdPhase('speaking');
      let playedServerAudio = false;
      try {
        const ttsRes = await synthesizeTamiSpeech(text, voice);
        if (!isOpenRef.current) return;
        if (ttsRes.ok && ttsRes.audioUrl) {
          await new Promise<void>((resolve) => {
            const audio = new Audio(ttsRes.audioUrl);
            audioRef.current = audio;
            const cleanup = () => {
              try {
                URL.revokeObjectURL(ttsRes.audioUrl);
              } catch {
                // ignore
              }
              resolve();
            };
            audio.onended = cleanup;
            audio.onerror = cleanup;
            audio.play().catch(cleanup);
          });
          playedServerAudio = true;
        }
      } catch {
        // Fallback immediately to native speech synthesis
      }
      if (!playedServerAudio && isOpenRef.current) {
        await new Promise<void>((resolve) => {
          const started = speakWithBrowserFallback(text, voice, {
            onEnd: () => resolve(),
            onError: () => resolve(),
          });
          if (!started) resolve();
        });
      }
      if (!isOpenRef.current) return;
      audioRef.current = null;
      if (!stdMicMutedRef.current) {
        setStdPhase('listening');
        startStdRecognitionRef.current();
      } else {
        setStdPhase('idle');
      }
    },
    [stopStandardAudio, voice]
  );

  const sendStandardTurn = useCallback(
    async (spokenText: string, overrideFrame?: { mimeType: string; data: string } | null) => {
      const cleaned = spokenText.trim();
      let ephemeralFrame = overrideFrame ?? captureEphemeralLastFrame();
      if (!cleaned && !ephemeralFrame) return;

      stopStandardRecognition();
      stopStandardAudio();
      if (abortRef.current) abortRef.current.abort();

      const hadFrame = Boolean(ephemeralFrame);
      if (hadFrame) triggerEphemeralNotice();

      setStdTurns((prev) => [
        ...prev.slice(-10),
        {
          id: `std_u_${Date.now()}`,
          role: 'user',
          text: cleaned || 'Xem nội dung màn hình giúp tôi.',
          hadEphemeralFrame: hadFrame,
        },
      ]);
      setStdPhase('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      const prefs = loadAiPreferences();
      const savedMems = prefs.memoryEnabled && cleaned ? extractAndSaveMemoriesFromPrompt(cleaned) : [];
      if (savedMems.length > 0) {
        onToast?.(`Đã ghi nhớ vào Ký ức AI: ${savedMems[0].text}`, 'info');
      }
      const memories = prefs.memoryEnabled ? loadAiMemories() : [];
      const memoryContext =
        memories.length > 0
          ? memories
              .slice(0, 15)
              .map((m) => `- ${m.text}`)
              .join('\n')
          : undefined;

      try {
        const res = await fetch('/api/ai/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleaned,
            memoryContext,
            image: ephemeralFrame || undefined,
            history: stdTurnsRef.current.slice(-6).map((t) => ({ role: t.role, text: t.text })),
          }),
          signal: controller.signal,
        });
        ephemeralFrame = null;

        const data = await res.json().catch(() => ({}));
        if (!isOpenRef.current) return;

        if (!res.ok || !data?.ok || !data?.reply) {
          const errMsg = data?.message || 'Không thể xử lý câu nói lúc này.';
          onToast?.(errMsg, 'error');
          setStdTurns((prev) => [
            ...prev.slice(-10),
            { id: `std_e_${Date.now()}`, role: 'assistant', text: errMsg },
          ]);
          if (!stdMicMutedRef.current) {
            setStdPhase('listening');
            startStdRecognitionRef.current();
          } else {
            setStdPhase('idle');
          }
          return;
        }

        const aiReply = String(data.reply).trim();
        setStdTurns((prev) => [
          ...prev.slice(-10),
          { id: `std_a_${Date.now()}`, role: 'assistant', text: aiReply },
        ]);
        await speakStandardFast(aiReply);
      } catch (err: unknown) {
        ephemeralFrame = null;
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!isOpenRef.current) return;
        onToast?.('Mất kết nối tạm thời khi xử lý Live.', 'error');
        if (!stdMicMutedRef.current) {
          setStdPhase('listening');
          startStdRecognitionRef.current();
        } else {
          setStdPhase('idle');
        }
      } finally {
        ephemeralFrame = null;
      }
    },
    [
      captureEphemeralLastFrame,
      onToast,
      speakStandardFast,
      stopStandardAudio,
      stopStandardRecognition,
      triggerEphemeralNotice,
    ]
  );

  const startStandardRecognition = useCallback(() => {
    if (!isOpenRef.current || stdMicMutedRef.current) return;
    const win = window as unknown as {
      SpeechRecognition?: any;
      webkitSpeechRecognition?: any;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStdPhase('idle');
      if (!speechUnavailableNotifiedRef.current) {
        speechUnavailableNotifiedRef.current = true;
        onToast?.(
          'Trình duyệt này chưa hỗ trợ nhận diện giọng nói tự động. Bạn vẫn có thể gõ nhanh bên dưới để trò chuyện Live.',
          'info'
        );
      }
      return;
    }

    stopStandardRecognition();
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: any) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript || '';
          if (item.isFinal) finalText += text;
          else interim += text;
        }
        if (interim) setStdInterim(interim.trim());
        if (finalText.trim()) {
          setStdInterim('');
          void sendStandardTurn(finalText.trim());
        }
      };

      rec.onerror = () => {
        if (!isOpenRef.current || stdMicMutedRef.current) return;
        if (stdPhaseRef.current === 'listening') {
          window.setTimeout(() => {
            if (isOpenRef.current && !stdMicMutedRef.current && stdPhaseRef.current === 'listening') {
              startStdRecognitionRef.current();
            }
          }, 500);
        }
      };

      rec.onend = () => {
        if (!isOpenRef.current || stdMicMutedRef.current) return;
        if (stdPhaseRef.current === 'listening') {
          window.setTimeout(() => {
            if (isOpenRef.current && !stdMicMutedRef.current && stdPhaseRef.current === 'listening') {
              startStdRecognitionRef.current();
            }
          }, 260);
        }
      };

      recognitionRef.current = rec;
      setStdPhase('listening');
      rec.start();
    } catch {
      setStdPhase('idle');
    }
  }, [sendStandardTurn, stopStandardRecognition]);

  startStdRecognitionRef.current = startStandardRecognition;

  // Boot & teardown whenever overlay opens/closes or switches engine mode
  useEffect(() => {
    if (!open) {
      autoFallbackDoneRef.current = false;
      speechUnavailableNotifiedRef.current = false;
      rt.stop();
      if (abortRef.current) abortRef.current.abort();
      stopStandardRecognition();
      stopStandardAudio();
      stopMediaStream();
      setSheetOpen(false);
      setMenuOpen(false);
      setStdPhase('idle');
      return;
    }

    if (engineMode === 'realtime') {
      stopStandardRecognition();
      stopStandardAudio();
      if (abortRef.current) abortRef.current.abort();
      void rt.start();
    } else {
      rt.stop();
      setStdMicMuted(false);
      setStdTurns([]);
      setStdPhase('listening');
      window.setTimeout(() => {
        if (isOpenRef.current) {
          startStdRecognitionRef.current();
        }
      }, 200);
    }

    return () => {
      rt.stop();
      if (abortRef.current) abortRef.current.abort();
      stopStandardRecognition();
      stopStandardAudio();
      stopMediaStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, engineMode]);

  // Automatically fall back to built-in standard Live mode on serverless deployments (e.g. Vercel)
  // or when OpenRouter Realtime WebSocket is unconfigured/unreachable.
  useEffect(() => {
    if (!open || engineMode !== 'realtime' || autoFallbackDoneRef.current) return;
    if (rt.state === 'error') {
      const canFallback =
        rt.configured === false ||
        rt.errorCode === 'VAT-503' ||
        rt.errorCode === 'VAT-404' ||
        rt.errorCode === 'VAT-502' ||
        Boolean(rt.error);
      if (canFallback) {
        autoFallbackDoneRef.current = true;
        setEngineMode('standard');
        onToast?.('Đã chuyển sang Live tiêu chuẩn để trò chuyện ngay.', 'info');
      }
    }
  }, [open, engineMode, rt.state, rt.configured, rt.errorCode, rt.error, onToast]);

  const handleToggleMic = () => {
    if (engineMode === 'realtime') {
      rt.toggleMute();
      return;
    }
    if (stdPhase === 'speaking' || stdPhase === 'thinking') {
      if (abortRef.current) abortRef.current.abort();
      stopStandardAudio();
      setStdMicMuted(false);
      setStdPhase('listening');
      startStandardRecognition();
      return;
    }
    if (stdMicMuted) {
      setStdMicMuted(false);
      setStdPhase('listening');
      startStandardRecognition();
    } else {
      setStdMicMuted(true);
      stopStandardRecognition();
      setStdPhase('idle');
    }
  };

  const handleEndLive = () => {
    rt.stop();
    if (abortRef.current) abortRef.current.abort();
    stopStandardRecognition();
    stopStandardAudio();
    stopMediaStream();
    onClose();
  };

  const startCameraShare = async () => {
    setSheetOpen(false);
    if (visualSource === 'camera') {
      stopMediaStream();
      return;
    }
    stopMediaStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      if (!isOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      setVisualSource('camera');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      onToast?.('Không thể mở camera. Vui lòng kiểm tra quyền truy cập.', 'warning');
    }
  };

  const startScreenShare = async () => {
    setSheetOpen(false);
    if (visualSource === 'screen') {
      stopMediaStream();
      return;
    }
    stopMediaStream();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onToast?.('Trình duyệt hiện tại không hỗ trợ chia sẻ màn hình.', 'warning');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' } as MediaTrackConstraints,
        audio: false,
      });
      if (!isOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => stopMediaStream();
      }
      mediaStreamRef.current = stream;
      setVisualSource('screen');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      onToast?.('Đang phản chiếu màn hình · khung hình chỉ gửi tạm khi hỏi.', 'info');
    } catch {
      onToast?.('Bạn đã hủy chia sẻ màn hình.', 'info');
    }
  };

  const handleTemporaryPhotoPick = async (file: File | undefined) => {
    if (!file) return;
    setSheetOpen(false);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      if (!base64) return;
      const frame = { mimeType: file.type || 'image/jpeg', data: base64 };
      triggerEphemeralNotice();
      if (engineMode === 'realtime') {
        rt.sendImageFrame(frame, 'Hãy xem và giải thích ngắn gọn nội dung ảnh này.');
      } else {
        void sendStandardTurn('Hãy xem và giải thích ngắn gọn nội dung ảnh này.', frame);
      }
    } catch {
      onToast?.('Không thể đọc ảnh tạm thời.', 'error');
    }
  };

  const handleQuickSend = () => {
    const val = quickInput.trim();
    if (!val) return;
    setQuickInput('');

    const frame = captureEphemeralLastFrame();
    if (frame) triggerEphemeralNotice();

    if (engineMode === 'realtime') {
      if (frame) {
        rt.sendImageFrame(frame, val);
      } else {
        rt.sendTextMessage(val);
      }
    } else {
      void sendStandardTurn(val, frame);
    }
  };

  const activePhase = engineMode === 'realtime' ? rt.state : stdPhase;
  const activeMuted = engineMode === 'realtime' ? rt.isMuted : stdMicMuted;
  const activeTurns = engineMode === 'realtime' ? rt.turns : stdTurns;
  const activeInterim = engineMode === 'realtime' ? rt.interimUserText : stdInterim;
  const activeAssistantStreaming = engineMode === 'realtime' ? rt.assistantStreamingText : '';
  const activeLevel =
    engineMode === 'realtime'
      ? rt.state === 'speaking'
        ? rt.aiLevel
        : rt.state === 'listening'
          ? rt.micLevel
          : 0
      : stdPhase === 'speaking'
        ? 0.55
        : stdPhase === 'listening'
          ? 0.25
          : 0;

  const glowMode: 'idle' | 'listening' | 'thinking' | 'speaking' | 'locked' =
    activePhase === 'error'
      ? 'locked'
      : activePhase === 'thinking' || activePhase === 'connecting' || activePhase === 'reconnecting'
        ? 'thinking'
        : activePhase === 'speaking'
          ? 'speaking'
          : activePhase === 'listening'
            ? 'listening'
            : 'idle';

  const statusLabel =
    activePhase === 'connecting'
      ? 'Đang kết nối…'
      : activePhase === 'reconnecting'
        ? 'Đang kết nối lại…'
        : activePhase === 'listening'
          ? 'Đang lắng nghe'
          : activePhase === 'thinking'
            ? 'Đang suy nghĩ'
            : activePhase === 'speaking'
              ? 'Đang nói'
              : activePhase === 'error'
                ? 'Chưa kết nối'
                : activeMuted
                  ? 'Đã tắt mic'
                  : 'Tạm dừng';

  const showOpenRouterSetupCard =
    engineMode === 'realtime' &&
    rt.state === 'error' &&
    (rt.errorCode === 'VAT-503' || rt.configured === false);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-[100] bg-[#070403] text-orange-50 flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chế độ Tami Live Voice"
        >
          {/* Optional Full-Screen Camera or Screen Share Preview */}
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`absolute inset-0 w-full h-full object-cover z-0 transition-opacity duration-300 ${
              visualSource !== 'none' ? 'opacity-85' : 'opacity-0 pointer-events-none'
            }`}
          />

          {visualSource !== 'none' && (
            <div className="absolute inset-0 z-[1] pointer-events-none bg-gradient-to-b from-black/60 via-black/25 to-black/85" />
          )}

          {/* Reactive Red-Orange-Yellow Gradient Ambient Aura */}
          <TamiAmbientGlow mode={glowMode} />

          {/* Top Bar */}
          <header className="relative z-20 shrink-0 h-16 px-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleEndLive}
              aria-label="Đóng Live"
              className="w-10 h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] backdrop-blur-md flex items-center justify-center text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="h-9 px-4 rounded-full bg-black/50 border border-orange-300/20 backdrop-blur-md flex items-center gap-2 text-xs font-semibold text-white">
              <span
                className={`w-2 h-2 rounded-full ${
                  activePhase === 'error'
                    ? 'bg-red-400'
                    : activePhase === 'speaking'
                      ? 'bg-amber-300 animate-pulse'
                      : activePhase === 'listening'
                        ? 'bg-orange-400 animate-pulse'
                        : activePhase === 'thinking' ||
                            activePhase === 'connecting' ||
                            activePhase === 'reconnecting'
                          ? 'bg-yellow-300 animate-ping'
                          : 'bg-white/40'
                }`}
              />
              <span>{statusLabel}</span>
              {engineMode === 'realtime' && (
                <span className="text-[11px] text-amber-300/90 hidden sm:inline">
                  · Gemini 4 Live
                </span>
              )}
              {visualSource === 'screen' && (
                <span className="text-[11px] text-amber-300">· Màn hình</span>
              )}
              {visualSource === 'camera' && (
                <span className="text-[11px] text-amber-300">· Camera</span>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Tùy chọn Live"
                className="w-10 h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] backdrop-blur-md flex items-center justify-center text-white transition-colors"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    className="absolute right-0 top-12 w-64 rounded-2xl bg-[#18100c]/95 border border-orange-300/20 shadow-2xl p-2 backdrop-blur-xl z-40 space-y-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowSubtitles((v) => !v);
                        setMenuOpen(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-orange-50 hover:bg-white/[0.08] flex items-center justify-between"
                    >
                      <span>Hiển thị phụ đề</span>
                      <span className="text-amber-300">{showSubtitles ? 'Bật' : 'Tắt'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEngineMode((m) => (m === 'realtime' ? 'standard' : 'realtime'));
                        setMenuOpen(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-orange-50 hover:bg-white/[0.08] flex items-center justify-between"
                    >
                      <span>Chế độ kết nối</span>
                      <span className="text-amber-300">
                        {engineMode === 'realtime' ? 'Realtime' : 'Tiêu chuẩn'}
                      </span>
                    </button>

                    {engineMode === 'realtime' && (
                      <div className="pt-1.5 mt-1 border-t border-white/10">
                        <div className="px-3 pb-1 text-[11px] font-semibold text-orange-200/60">
                          Giọng đọc Gemini 4 Live
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
                          {GEMINI_LIVE_VOICE_PRESETS.map((preset) => {
                            const selected = rt.voice === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  rt.setVoice(preset.id);
                                  setMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between transition-colors ${
                                  selected
                                    ? 'bg-gradient-to-r from-red-500/25 via-orange-500/25 to-amber-400/20 text-white'
                                    : 'text-orange-100/80 hover:bg-white/[0.07]'
                                }`}
                              >
                                <div>
                                  <div className="font-semibold">{preset.label}</div>
                                  <div className="text-[11px] text-orange-100/55">
                                    {preset.style}
                                  </div>
                                </div>
                                {selected && <Check className="w-3.5 h-3.5 text-amber-300" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {visualSource !== 'none' && (
                      <button
                        type="button"
                        onClick={() => {
                          stopMediaStream();
                          setMenuOpen(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-red-300 hover:bg-red-500/15 border-t border-white/10"
                      >
                        Dừng chia sẻ hình ảnh
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </header>

          {/* Center Stage: Reactive Voice Orb + Live Subtitles */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-5 sm:px-8 overflow-y-auto gap-5">
            {ephemeralNotice && (
              <div className="px-3 py-1 rounded-full bg-black/65 border border-amber-400/35 text-[11px] font-medium text-amber-200 backdrop-blur-md">
                Đã cắt 1 khung hình tạm để phân tích · không lưu vĩnh viễn
              </div>
            )}

            {/* Fluid Reactive Liquid Voice Orb */}
            {visualSource === 'none' && (
              <button
                type="button"
                onClick={() => {
                  if (engineMode === 'realtime' && (rt.state === 'speaking' || rt.state === 'thinking')) {
                    rt.interrupt();
                  }
                }}
                aria-label="Ngắt lời AI"
                className="focus:outline-none cursor-pointer"
              >
                <TamiVoiceOrb
                  phase={activePhase}
                  level={activeLevel}
                  size={activeTurns.length > 0 ? 112 : 144}
                />
              </button>
            )}

            {/* Error / Missing OpenRouter Key Card */}
            {showOpenRouterSetupCard ? (
              <div className="max-w-md w-full rounded-3xl bg-[#18100c]/90 border border-orange-300/25 p-5 text-center space-y-3 backdrop-blur-xl">
                <h2 className="text-base font-bold text-white">
                  Cần cấu hình khóa OpenRouter
                </h2>
                <p className="text-xs leading-relaxed text-orange-100/75">
                  Để trò chuyện giọng nói thời gian thực qua <strong>Gemini 4 Live</strong>, hãy
                  thêm <code className="text-amber-300">OPENROUTER_API_KEY</code> ở phía máy chủ.
                  Trong lúc chờ, bạn vẫn có thể trò chuyện bằng chế độ Live tiêu chuẩn.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void rt.start()}
                    className="h-10 px-4 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Thử lại
                  </button>
                  <button
                    type="button"
                    onClick={() => setEngineMode('standard')}
                    className="h-10 px-4 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-xs font-bold text-[#1a0905]"
                  >
                    Dùng Live tiêu chuẩn
                  </button>
                </div>
              </div>
            ) : activePhase === 'error' && rt.error ? (
              <div className="max-w-md w-full rounded-3xl bg-[#18100c]/90 border border-red-400/30 p-5 text-center space-y-3 backdrop-blur-xl">
                <p className="text-sm font-medium text-red-200">{rt.error}</p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void rt.start()}
                    className="h-10 px-4 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-xs font-bold text-[#1a0905] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Kết nối lại
                  </button>
                  <button
                    type="button"
                    onClick={() => setEngineMode('standard')}
                    className="h-10 px-4 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-xs font-semibold text-white"
                  >
                    Live tiêu chuẩn
                  </button>
                </div>
              </div>
            ) : activeTurns.length === 0 && !activeInterim && !activeAssistantStreaming ? (
              <div className="flex flex-col items-center text-center gap-1.5 max-w-md">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Bắt đầu thôi, {firstName}
                </h2>
                <p className="text-sm text-orange-100/70 leading-relaxed">
                  {activePhase === 'connecting'
                    ? 'Đang mở luồng giọng nói trực tiếp…'
                    : 'Nói chuyện tự nhiên bất cứ lúc nào — bạn có thể ngắt lời Tami ngay khi đang nói.'}
                </p>
              </div>
            ) : (
              showSubtitles && (
                <div className="max-w-2xl w-full space-y-2.5 max-h-[42vh] overflow-y-auto px-1">
                  {activeTurns.slice(-5).map((t) => (
                    <div
                      key={t.id}
                      className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[86%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed backdrop-blur-md ${
                          t.role === 'user'
                            ? 'bg-white/[0.14] text-white border border-white/15 rounded-tr-sm'
                            : 'bg-gradient-to-br from-red-500/20 via-orange-500/20 to-amber-400/15 text-orange-50 border border-orange-300/25 rounded-tl-sm'
                        }`}
                      >
                        {t.text}
                      </div>
                    </div>
                  ))}
                  {activeAssistantStreaming && (
                    <div className="flex justify-start">
                      <div className="max-w-[86%] rounded-2xl rounded-tl-sm px-4 py-2.5 text-[15px] leading-relaxed bg-gradient-to-br from-red-500/20 via-orange-500/20 to-amber-400/15 text-orange-50 border border-orange-300/25 backdrop-blur-md">
                        {activeAssistantStreaming}
                      </div>
                    </div>
                  )}
                  {activeInterim && (
                    <div className="flex justify-end">
                      <div className="max-w-[86%] rounded-2xl rounded-tr-sm px-4 py-2 bg-white/[0.08] text-orange-100/80 text-[14px] italic">
                        {activeInterim}…
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Bottom Floating Glass Pill Control Bar */}
          <div className="relative z-20 shrink-0 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+18px)] pt-2">
            <div className="max-w-lg mx-auto rounded-full bg-black/60 border border-orange-300/25 backdrop-blur-xl px-2 py-2 flex items-center gap-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                aria-label="Mở camera, chia sẻ màn hình hoặc ảnh"
                className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Plus className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => void startCameraShare()}
                aria-label={visualSource === 'camera' ? 'Tắt camera' : 'Bật camera'}
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  visualSource === 'camera'
                    ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] shadow-[0_0_18px_rgba(249,115,22,0.5)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                }`}
              >
                {visualSource === 'camera' ? (
                  <Video className="w-5 h-5" />
                ) : (
                  <VideoOff className="w-5 h-5" />
                )}
              </button>

              <div className="flex-1 min-w-0 flex items-center">
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickSend();
                    }
                  }}
                  placeholder={
                    activePhase === 'listening'
                      ? 'Đang nghe…'
                      : activePhase === 'speaking'
                        ? 'Nói để ngắt lời…'
                        : activePhase === 'thinking'
                          ? 'Đang suy nghĩ…'
                          : 'Nhắn nhanh…'
                  }
                  className="w-full bg-transparent px-2 text-sm text-white placeholder:text-orange-100/60 focus:outline-none"
                />
                {quickInput.trim() && (
                  <button
                    type="button"
                    onClick={handleQuickSend}
                    aria-label="Gửi tin nhắn"
                    className="w-8 h-8 rounded-full bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 mr-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {engineMode === 'realtime' && activePhase === 'speaking' && (
                <button
                  type="button"
                  onClick={rt.interrupt}
                  aria-label="Ngắt lời AI"
                  title="Ngắt lời AI"
                  className="w-11 h-11 rounded-full bg-white/[0.14] hover:bg-white/[0.24] text-amber-200 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={activeMuted ? 'Bật micro' : 'Tắt micro'}
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  !activeMuted && activePhase === 'listening'
                    ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] shadow-[0_0_22px_rgba(249,115,22,0.55)]'
                    : activeMuted
                      ? 'bg-red-500/25 text-red-200 border border-red-400/40'
                      : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                }`}
              >
                {activeMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={handleEndLive}
                aria-label="Kết thúc cuộc gọi"
                title="Kết thúc Live"
                className="w-11 h-11 rounded-full bg-red-600/85 hover:bg-red-500 text-white flex items-center justify-center shrink-0 transition-colors shadow-[0_0_16px_rgba(220,38,38,0.45)]"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom Sheet: Camera, Screen Mirror, Photo */}
          <AnimatePresence>
            {sheetOpen && (
              <div className="fixed inset-0 z-50 flex items-end justify-center">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSheetOpen(false)}
                  className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
                />
                <motion.div
                  initial={{ y: 120, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 120, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  className="relative z-10 w-full max-w-md rounded-t-3xl bg-[#18100c] border-t border-orange-300/20 px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+28px)] space-y-5 shadow-2xl"
                >
                  <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <button
                      type="button"
                      onClick={() => void startCameraShare()}
                      className="flex flex-col items-center gap-2.5 group"
                    >
                      <span
                        className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
                          visualSource === 'camera'
                            ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                            : 'bg-white/[0.08] group-hover:bg-gradient-to-br group-hover:from-red-500/30 group-hover:to-amber-400/30 text-white'
                        }`}
                      >
                        <Camera className="w-6 h-6" />
                      </span>
                      <span className="text-xs font-medium text-orange-50">Camera</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void startScreenShare()}
                      className="flex flex-col items-center gap-2.5 group"
                    >
                      <span
                        className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
                          visualSource === 'screen'
                            ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                            : 'bg-white/[0.08] group-hover:bg-gradient-to-br group-hover:from-red-500/30 group-hover:to-amber-400/30 text-white'
                        }`}
                      >
                        <MonitorUp className="w-6 h-6" />
                      </span>
                      <span className="text-xs font-medium text-orange-50">Chia sẻ màn hình</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex flex-col items-center gap-2.5 group"
                    >
                      <span className="w-16 h-16 rounded-full bg-white/[0.08] group-hover:bg-gradient-to-br group-hover:from-red-500/30 group-hover:to-amber-400/30 text-white flex items-center justify-center transition-all">
                        <ImageIcon className="w-6 h-6" />
                      </span>
                      <span className="text-xs font-medium text-orange-50">Ảnh</span>
                    </button>
                  </div>
                  <p className="text-center text-[11px] text-orange-200/55">
                    Ảnh từ màn hình hoặc camera chỉ dùng tạm để trả lời và tự xóa ngay sau đó.
                  </p>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleTemporaryPhotoPick(file);
              e.target.value = '';
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
