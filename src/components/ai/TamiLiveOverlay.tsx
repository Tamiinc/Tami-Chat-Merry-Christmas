import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Image as ImageIcon,
  Mic,
  MicOff,
  MoreHorizontal,
  MonitorUp,
  Plus,
  Send,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  speakWithBrowserFallback,
  synthesizeTamiSpeech,
  type TamiTtsVoiceId,
} from '@/src/lib/ai/tamiAiClient';
import { TamiAmbientGlow, TamiSparkIcon } from './TamiMotionIcons';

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

type LivePhase = 'idle' | 'listening' | 'thinking' | 'speaking';
type VisualSource = 'none' | 'camera' | 'screen';

/**
 * Full-Screen Immersive Tami Live Voice + Ephemeral Screen/Camera Vision
 * - Speech -> instant AI call (/api/ai/live) -> instant TTS playback -> auto-resume listening.
 * - Camera or Screen Mirror (`getDisplayMedia`): when the user finishes speaking,
 *   captures the single LAST video frame in memory, sends it ONLY for that question,
 *   and discards it immediately. Zero permanent storage.
 * - Strictly styled in Tami Chat's red-orange-yellow gradient.
 */
export function TamiLiveOverlay({
  open,
  firstName,
  voice,
  onClose,
  onToast,
}: TamiLiveOverlayProps) {
  const [phase, setPhase] = useState<LivePhase>('idle');
  const [micMuted, setMicMuted] = useState(false);
  const [visualSource, setVisualSource] = useState<VisualSource>('none');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [turns, setTurns] = useState<LiveTurn[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [quickInput, setQuickInput] = useState('');
  const [ephemeralNotice, setEphemeralNotice] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isOpenRef = useRef(open);
  const micMutedRef = useRef(micMuted);
  const phaseRef = useRef<LivePhase>(phase);
  const turnsRef = useRef<LiveTurn[]>(turns);

  isOpenRef.current = open;
  micMutedRef.current = micMuted;
  phaseRef.current = phase;
  turnsRef.current = turns;

  const stopAudioOutput = useCallback(() => {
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

  const stopRecognition = useCallback(() => {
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
    setInterimTranscript('');
  }, []);

  /**
   * Captures the SINGLE latest frame from the active screen mirror or camera `<video>`.
   * Never saved to disk, localStorage, Firestore, or Storage — caller wipes reference immediately.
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
    // Clear canvas immediately after extraction
    ctx.clearRect(0, 0, tw, th);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) return null;

    return {
      mimeType: 'image/jpeg',
      data: base64,
    };
  }, []);

  const startRecognitionRef = useRef<() => void>(() => {});

  const speakFast = useCallback(
    async (text: string) => {
      if (!isOpenRef.current || !text.trim()) return;
      stopAudioOutput();
      setPhase('speaking');

      // Prefer instant Vietnamese browser TTS or fast server TTS with fallback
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
        // Fallback immediately to native speech synthesis for speed
      }

      if (!playedServerAudio && isOpenRef.current) {
        await new Promise<void>((resolve) => {
          const started = speakWithBrowserFallback(text, voice, {
            onEnd: () => resolve(),
            onError: () => resolve(),
          });
          if (!started) {
            resolve();
          }
        });
      }

      if (!isOpenRef.current) return;
      audioRef.current = null;
      if (!micMutedRef.current) {
        setPhase('listening');
        startRecognitionRef.current();
      } else {
        setPhase('idle');
      }
    },
    [stopAudioOutput, voice]
  );

  const sendLiveTurn = useCallback(
    async (spokenText: string, overrideFrame?: { mimeType: string; data: string } | null) => {
      const cleaned = spokenText.trim();
      let ephemeralFrame = overrideFrame ?? captureEphemeralLastFrame();
      if (!cleaned && !ephemeralFrame) return;

      // Pause listening & prior speech while AI processes
      stopRecognition();
      stopAudioOutput();
      if (abortRef.current) {
        abortRef.current.abort();
      }

      const hadFrame = Boolean(ephemeralFrame);
      if (hadFrame) {
        setEphemeralNotice(true);
        window.setTimeout(() => setEphemeralNotice(false), 3200);
      }

      const userTurn: LiveTurn = {
        id: `live_u_${Date.now()}`,
        role: 'user',
        text: cleaned || 'Xem nội dung màn hình giúp tôi.',
        hadEphemeralFrame: hadFrame,
      };
      setTurns((prev) => [...prev.slice(-8), userTurn]);
      setPhase('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch('/api/ai/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleaned,
            image: ephemeralFrame || undefined,
            history: turnsRef.current.slice(-6).map((t) => ({
              role: t.role,
              text: t.text,
            })),
          }),
          signal: controller.signal,
        });

        // Immediately discard ephemeral image reference from memory!
        ephemeralFrame = null;

        const data = await res.json().catch(() => ({}));
        if (!isOpenRef.current) return;

        if (!res.ok || !data?.ok || !data?.reply) {
          const errMsg = data?.message || 'Không thể xử lý câu nói lúc này.';
          onToast?.(errMsg, 'error');
          setTurns((prev) => [
            ...prev.slice(-8),
            { id: `live_e_${Date.now()}`, role: 'assistant', text: errMsg },
          ]);
          if (!micMutedRef.current) {
            setPhase('listening');
            startRecognitionRef.current();
          } else {
            setPhase('idle');
          }
          return;
        }

        const aiReply = String(data.reply).trim();
        setTurns((prev) => [
          ...prev.slice(-8),
          {
            id: `live_a_${Date.now()}`,
            role: 'assistant',
            text: aiReply,
          },
        ]);

        await speakFast(aiReply);
      } catch (err: unknown) {
        ephemeralFrame = null;
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!isOpenRef.current) return;
        onToast?.('Mất kết nối tạm thời khi xử lý Live.', 'error');
        if (!micMutedRef.current) {
          setPhase('listening');
          startRecognitionRef.current();
        } else {
          setPhase('idle');
        }
      } finally {
        ephemeralFrame = null;
      }
    },
    [captureEphemeralLastFrame, onToast, speakFast, stopAudioOutput, stopRecognition]
  );

  const startRecognition = useCallback(() => {
    if (!isOpenRef.current || micMutedRef.current) return;
    const win = window as unknown as {
      SpeechRecognition?: any;
      webkitSpeechRecognition?: any;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setPhase('idle');
      return;
    }

    stopRecognition();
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
          if (item.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }
        if (interim) setInterimTranscript(interim.trim());
        if (finalText.trim()) {
          setInterimTranscript('');
          void sendLiveTurn(finalText.trim());
        }
      };

      rec.onerror = () => {
        if (!isOpenRef.current || micMutedRef.current) return;
        // Soft restart only when idle/listening
        if (phaseRef.current === 'listening') {
          window.setTimeout(() => {
            if (isOpenRef.current && !micMutedRef.current && phaseRef.current === 'listening') {
              startRecognitionRef.current();
            }
          }, 500);
        }
      };

      rec.onend = () => {
        if (!isOpenRef.current || micMutedRef.current) return;
        if (phaseRef.current === 'listening') {
          window.setTimeout(() => {
            if (isOpenRef.current && !micMutedRef.current && phaseRef.current === 'listening') {
              startRecognitionRef.current();
            }
          }, 260);
        }
      };

      recognitionRef.current = rec;
      setPhase('listening');
      rec.start();
    } catch {
      setPhase('idle');
    }
  }, [sendLiveTurn, stopRecognition]);

  startRecognitionRef.current = startRecognition;

  // Boot & cleanup when overlay opens/closes
  useEffect(() => {
    if (open) {
      setMicMuted(false);
      setTurns([]);
      setPhase('listening');
      window.setTimeout(() => {
        if (isOpenRef.current) {
          startRecognitionRef.current();
        }
      }, 220);
    } else {
      if (abortRef.current) abortRef.current.abort();
      stopRecognition();
      stopAudioOutput();
      stopMediaStream();
      setSheetOpen(false);
      setMenuOpen(false);
      setPhase('idle');
    }
    return () => {
      if (abortRef.current) abortRef.current.abort();
      stopRecognition();
      stopAudioOutput();
      stopMediaStream();
    };
  }, [open, stopAudioOutput, stopMediaStream, stopRecognition]);

  const toggleMic = () => {
    if (phase === 'speaking' || phase === 'thinking') {
      // Barge-in: interrupt AI immediately and listen
      if (abortRef.current) abortRef.current.abort();
      stopAudioOutput();
      setMicMuted(false);
      setPhase('listening');
      startRecognition();
      return;
    }
    if (micMuted) {
      setMicMuted(false);
      setPhase('listening');
      startRecognition();
    } else {
      setMicMuted(true);
      stopRecognition();
      setPhase('idle');
    }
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
        track.onended = () => {
          stopMediaStream();
        };
      }
      mediaStreamRef.current = stream;
      setVisualSource('screen');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      onToast?.('Đang phản chiếu màn hình · Tami chỉ chụp khung hình cuối khi bạn hỏi.', 'info');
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
      void sendLiveTurn('Hãy xem và giải thích ngắn gọn nội dung ảnh này.', {
        mimeType: file.type || 'image/jpeg',
        data: base64,
      });
    } catch {
      onToast?.('Không thể đọc ảnh tạm thời.', 'error');
    }
  };

  const handleQuickSend = () => {
    const val = quickInput.trim();
    if (!val) return;
    setQuickInput('');
    void sendLiveTurn(val);
  };

  const statusLabel =
    phase === 'thinking'
      ? 'Đang xử lý'
      : phase === 'speaking'
        ? 'Đang trả lời'
        : phase === 'listening'
          ? 'Hoạt động'
          : 'Tạm dừng';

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
          aria-label="Chế độ Tami Live"
        >
          {/* Optional Full-Screen Camera or Screen Share Preview */}
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`absolute inset-0 w-full h-full object-cover z-0 transition-opacity duration-300 ${
              visualSource !== 'none' ? 'opacity-90' : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* Measured dark scrim when video is active so text remains legible */}
          {visualSource !== 'none' && (
            <div className="absolute inset-0 z-[1] pointer-events-none bg-gradient-to-b from-black/55 via-black/20 to-black/80" />
          )}

          {/* Reactive Red-Orange-Yellow Gradient Ambient Aura */}
          <TamiAmbientGlow mode={phase} />

          {/* Top Bar (Matches Video 00:05 - 00:18) */}
          <header className="relative z-20 shrink-0 h-16 px-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng Live"
              className="w-10 h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] backdrop-blur-md flex items-center justify-center text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="h-9 px-4 rounded-full bg-black/45 border border-orange-300/20 backdrop-blur-md flex items-center gap-2 text-xs font-semibold text-white">
              <span>{statusLabel}</span>
              {visualSource === 'screen' && (
                <span className="text-[11px] text-amber-300">· Đang xem màn hình</span>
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
                    className="absolute right-0 top-12 w-52 rounded-2xl bg-[#18100c]/95 border border-orange-300/20 shadow-2xl p-1.5 backdrop-blur-xl z-40"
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
                    {visualSource !== 'none' && (
                      <button
                        type="button"
                        onClick={() => {
                          stopMediaStream();
                          setMenuOpen(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-red-300 hover:bg-red-500/15"
                      >
                        Dừng chia sẻ hình ảnh
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </header>

          {/* Center Stage: Spark Icon + Live Subtitles */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center px-5 sm:px-8 overflow-y-auto">
            {ephemeralNotice && (
              <div className="mx-auto mb-3 px-3 py-1 rounded-full bg-black/60 border border-amber-400/35 text-[11px] font-medium text-amber-200 backdrop-blur-md">
                Đã cắt 1 khung hình tạm để phân tích · không lưu vĩnh viễn
              </div>
            )}

            {turns.length === 0 && !interimTranscript ? (
              <div className="flex flex-col items-center text-center gap-4">
                <TamiSparkIcon
                  size={56}
                  animated={phase === 'listening' || phase === 'thinking' || phase === 'speaking'}
                />
                <div className="space-y-1.5">
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Bắt đầu thôi, {firstName}
                  </h2>
                  <p className="text-sm text-orange-100/70">
                    Nói bất cứ điều gì — Tami nghe và trả lời trực tiếp bằng giọng nói.
                  </p>
                </div>
              </div>
            ) : (
              showSubtitles && (
                <div className="max-w-2xl w-full mx-auto space-y-3 py-4">
                  {turns.slice(-4).map((t) => (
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
                  {interimTranscript && (
                    <div className="flex justify-end">
                      <div className="max-w-[86%] rounded-2xl rounded-tr-sm px-4 py-2 bg-white/[0.08] text-orange-100/80 text-[14px] italic">
                        {interimTranscript}…
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Bottom Floating Glass Pill Control Bar (Matches Video 00:05 - 00:18) */}
          <div className="relative z-20 shrink-0 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+18px)] pt-2">
            <div className="max-w-md mx-auto rounded-full bg-black/55 border border-orange-300/25 backdrop-blur-xl px-2 py-2 flex items-center gap-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.6)]">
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
                    phase === 'listening'
                      ? 'Đang nghe…'
                      : phase === 'thinking'
                        ? 'Đang xử lý…'
                        : 'Hỏi Tami…'
                  }
                  className="w-full bg-transparent px-2 text-sm text-white placeholder:text-orange-100/60 focus:outline-none"
                />
                {quickInput.trim() && (
                  <button
                    type="button"
                    onClick={handleQuickSend}
                    aria-label="Gửi câu hỏi"
                    className="w-8 h-8 rounded-full bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 mr-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={toggleMic}
                aria-label={micMuted ? 'Bật micro' : 'Tắt micro'}
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  !micMuted && phase === 'listening'
                    ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] shadow-[0_0_22px_rgba(249,115,22,0.55)]'
                    : micMuted
                      ? 'bg-red-500/25 text-red-200 border border-red-400/40'
                      : 'bg-white/[0.08] hover:bg-white/[0.16] text-white'
                }`}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Thoát Live"
                className="w-11 h-11 rounded-full bg-white/[0.10] hover:bg-red-500/30 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Bottom Sheet with 3 circular buttons: Camera, Chia sẻ màn hình, Ảnh (Matches Video 00:17) */}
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
