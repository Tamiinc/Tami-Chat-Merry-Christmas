import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useHeyTami } from '@/src/context/HeyTamiContext';
import {
  HEY_TAMI_PHRASES,
  normalizeHeyTamiText,
  type HeyTamiVoiceVector,
} from '@/src/lib/voice/heyTamiVoiceStore';
import { HeyTamiWaveCanvas } from '@/src/components/voice/HeyTamiWaveCanvas';
import { IOSToggleSwitch } from '@/src/components/ui/IOSToggleSwitch';

const GRADIENT_BG = 'linear-gradient(100deg,#e5202e,#ff7a18 55%,#ffc81f)';

function HeyTamiLogoMark() {
  return (
    <div
      className="w-11 h-11 rounded-[50%_50%_50%_8px] flex items-center justify-center gap-1 shrink-0"
      style={{ background: GRADIENT_BG }}
      aria-hidden="true"
    >
      <i className="w-[5px] h-3 rounded-[5px] bg-white block" />
      <i className="w-[5px] h-6 rounded-[5px] bg-white block" />
      <i className="w-[5px] h-3 rounded-[5px] bg-white block" />
    </div>
  );
}

export function HeyTamiSetupModal() {
  const {
    settings,
    isSetupOpen,
    setupScreen,
    permMessage,
    voiceMessage,
    hintMessage,
    locationMessage,
    boostRef,
    closeSetupModal,
    setSetupScreen,
    openSheet,
    toggleEnabled,
    toggleOnlyMyVoice,
    forgetVoice,
    removePreference,
    clearPreferences,
    setTrainingBridge,
    resetTrainingCapture,
    snapshotTrainingPhrase,
    completeEnrollment,
  } = useHeyTami();

  const [step, setStep] = useState(0);
  const [matchedFlags, setMatchedFlags] = useState<boolean[]>([]);
  const [phraseDone, setPhraseDone] = useState(false);

  const stepRef = useRef(0);
  const phraseDoneRef = useRef(false);
  const vecsRef = useRef<Array<HeyTamiVoiceVector | null>>([]);
  const envRef = useRef<number[]>([]);
  const timersRef = useRef<number[]>([]);
  const openRef = useRef(isSetupOpen);
  openRef.current = isSetupOpen;
  const screenRef = useRef(setupScreen);
  screenRef.current = setupScreen;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const currentWords = HEY_TAMI_PHRASES[step]?.split(' ') || [];

  const initPhrase = useCallback(
    (nextStep: number) => {
      stepRef.current = nextStep;
      setStep(nextStep);
      phraseDoneRef.current = false;
      setPhraseDone(false);
      setMatchedFlags(HEY_TAMI_PHRASES[nextStep].split(' ').map(() => false));
      resetTrainingCapture();
    },
    [resetTrainingCapture]
  );

  const startTraining = useCallback(() => {
    clearTimers();
    vecsRef.current = [];
    envRef.current = [];
    initPhrase(0);
    setSetupScreen(2);
  }, [clearTimers, initPhrase, setSetupScreen]);

  const passPhrase = useCallback(() => {
    if (phraseDoneRef.current) return;
    phraseDoneRef.current = true;
    setPhraseDone(true);
    try {
      navigator.vibrate?.(40);
    } catch {
      // Ignore
    }

    const snap = snapshotTrainingPhrase();
    vecsRef.current.push(snap.vec);
    envRef.current.push(...snap.rmsList);

    const id = window.setTimeout(() => {
      if (!openRef.current || screenRef.current !== 2) return;
      const next = stepRef.current + 1;
      if (next < HEY_TAMI_PHRASES.length) {
        initPhrase(next);
      } else {
        completeEnrollment(vecsRef.current, envRef.current);
        setSetupScreen(3);
      }
    }, 1500);
    timersRef.current.push(id);
  }, [completeEnrollment, initPhrase, setSetupScreen, snapshotTrainingPhrase]);

  const simulatePhrase = useCallback(() => {
    if (phraseDoneRef.current) return;
    const words = HEY_TAMI_PHRASES[stepRef.current].split(' ');
    const atStep = stepRef.current;
    words.forEach((_, idx) => {
      const id = window.setTimeout(() => {
        if (!openRef.current || screenRef.current !== 2 || stepRef.current !== atStep) return;
        boostRef.current = 1;
        setMatchedFlags((prev) => {
          const next = prev.slice();
          next[idx] = true;
          return next;
        });
      }, idx * 180);
      timersRef.current.push(id);
    });
    const doneId = window.setTimeout(() => {
      if (openRef.current && screenRef.current === 2 && stepRef.current === atStep) {
        passPhrase();
      }
    }, words.length * 180 + 200);
    timersRef.current.push(doneId);
  }, [boostRef, passPhrase]);

  // Attach training bridge while on screen 2
  useEffect(() => {
    if (!isSetupOpen || setupScreen !== 2) {
      setTrainingBridge(null);
      clearTimers();
      return;
    }

    setTrainingBridge({
      onTranscript: (heard) => {
        if (phraseDoneRef.current) return;
        const words = HEY_TAMI_PHRASES[stepRef.current].split(' ');
        const h = normalizeHeyTamiText(heard).split(' ');
        let j = 0;
        let matchedCount = 0;
        const flags = words.map((word) => {
          const k = h.indexOf(normalizeHeyTamiText(word).trim(), j);
          if (k >= 0) {
            j = k + 1;
            matchedCount += 1;
            return true;
          }
          return false;
        });
        setMatchedFlags((prev) => prev.map((v, i) => v || flags[i]));
        if (matchedCount >= words.length * 0.7 && h.includes('tami')) {
          passPhrase();
        }
      },
      onVoiceProgress: (voiced, quiet) => {
        if (phraseDoneRef.current) return;
        const words = HEY_TAMI_PHRASES[stepRef.current].split(' ');
        const count = Math.floor(voiced / 4);
        if (count > 0) {
          setMatchedFlags(words.map((_, i) => i < count));
        }
        if (voiced >= 24 && quiet >= 18) {
          passPhrase();
        }
      },
    });

    return () => {
      setTrainingBridge(null);
      clearTimers();
    };
  }, [isSetupOpen, setupScreen, clearTimers, passPhrase, setTrainingBridge]);

  if (!isSetupOpen) return null;

  const waveform = settings.profile?.env || [];
  const maxWave = Math.max(...waveform, 0.01);

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/45 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cấu hình Hey Tami"
    >
      <div className="relative w-full h-[100dvh] sm:h-[min(740px,92dvh)] sm:max-w-[430px] sm:rounded-[34px] overflow-hidden bg-[#fffaf6] dark:bg-[#160e0c] text-[#24140f] dark:text-[#fff3ec] shadow-2xl border border-[#24140f]/10 dark:border-white/10">
        {/* Global close button on top-right for easy escape */}
        {setupScreen !== 2 && (
          <button
            type="button"
            onClick={closeSetupModal}
            aria-label="Đóng"
            className="absolute top-[calc(18px+env(safe-area-inset-top,0px))] right-5 z-20 w-9 h-9 rounded-full flex items-center justify-center bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] hover:opacity-90 active:scale-95 transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Screen 0: Intro */}
        {setupScreen === 0 && (
          <section className="h-full flex flex-col gap-4 px-6 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-[calc(20px+env(safe-area-inset-bottom,0px))] overflow-y-auto">
            <HeyTamiLogoMark />
            <h1 className="text-[28px] leading-[1.25] font-semibold tracking-tight pr-10">
              Chỉ cần gọi “Hey Tami”
            </h1>
            <p className="text-[15.5px] leading-relaxed text-[#77605a] dark:text-[#c3aaa1]">
              Nhờ Tami hẹn giờ, trả lời câu hỏi và làm việc giúp bạn mà không cần chạm tay.
            </p>
            <HeyTamiWaveCanvas
              boostRef={boostRef}
              className="w-[calc(100%+48px)] h-[230px] -mx-6 shrink-0 cursor-pointer"
            />
            <small className="text-[13px] text-[#77605a] dark:text-[#c3aaa1]">
              Khi bật, Tami nghe chờ câu “Hey Tami” trong lúc ứng dụng đang mở.
            </small>
            {permMessage && (
              <small
                aria-live="polite"
                className="text-[13px] text-[#e5202e] dark:text-[#ff7a6e]"
              >
                {permMessage}
              </small>
            )}
            {locationMessage && (
              <small
                aria-live="polite"
                className="text-[12.5px] text-[#9a6352] dark:text-[#c99e8f]"
              >
                {locationMessage}
              </small>
            )}
            <div className="flex items-center justify-between gap-3 mt-auto pt-3">
              <button
                type="button"
                onClick={() => setSetupScreen(3)}
                className="rounded-full px-6 py-3 text-[15px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={() => setSetupScreen(1)}
                className="rounded-full px-7 py-3 text-[15px] font-semibold text-[#24140f] active:scale-95 transition"
                style={{ background: GRADIENT_BG }}
              >
                Bật
              </button>
            </div>
          </section>
        )}

        {/* Screen 1: Preparation */}
        {setupScreen === 1 && (
          <section className="h-full flex flex-col gap-4 px-6 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-[calc(20px+env(safe-area-inset-bottom,0px))] overflow-y-auto">
            <h1 className="text-[28px] leading-[1.25] font-semibold tracking-tight pr-10">
              Luyện cùng Tami
            </h1>
            <HeyTamiWaveCanvas
              boostRef={boostRef}
              className="w-[calc(100%+48px)] h-[230px] -mx-6 shrink-0"
            />
            <ul className="pl-5 list-disc grid gap-3 text-[15px] text-[#77605a] dark:text-[#c3aaa1]">
              <li>Bạn đọc 4 câu ngắn để kiểm tra Tami nghe rõ bạn.</li>
              <li>Trình duyệt chuyển giọng nói thành chữ, có thể qua máy chủ của hãng trình duyệt.</li>
              <li>
                Đặc điểm giọng và dạng sóng được lưu đồng bộ riêng tư theo tài khoản của bạn; bạn xoá được bất cứ lúc nào trong cài đặt.
              </li>
            </ul>
            <div className="flex items-center justify-between gap-3 mt-auto pt-3">
              <button
                type="button"
                onClick={() => setSetupScreen(0)}
                className="rounded-full px-6 py-3 text-[15px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={startTraining}
                className="rounded-full px-7 py-3 text-[15px] font-semibold text-[#24140f] active:scale-95 transition"
                style={{ background: GRADIENT_BG }}
              >
                Bắt đầu
              </button>
            </div>
          </section>
        )}

        {/* Screen 2: 4-Phrase Training */}
        {setupScreen === 2 && (
          <section className="h-full flex flex-col gap-4 px-6 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-[calc(20px+env(safe-area-inset-bottom,0px))] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <HeyTamiLogoMark />
              <div className="flex gap-1.5 w-[130px]" aria-label={`Câu ${step + 1} / 4`}>
                {HEY_TAMI_PHRASES.map((_, i) => (
                  <i
                    key={i}
                    className="flex-1 h-1.5 rounded-full block bg-[#fbeee6] dark:bg-[#261a16] transition-all"
                    style={
                      i < step || (i === step && phraseDone)
                        ? { background: GRADIENT_BG }
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <h1 className="relative z-10 text-[28px] leading-[1.25] font-semibold tracking-tight">
              {currentWords.map((word, i) => (
                <span
                  key={`${step}-${i}`}
                  className={`transition-opacity duration-200 ${
                    matchedFlags[i] || phraseDone ? 'opacity-100' : 'opacity-35'
                  }`}
                >
                  {word}{' '}
                </span>
              ))}
            </h1>

            {!phraseDone ? (
              <HeyTamiWaveCanvas
                boostRef={boostRef}
                onClick={simulatePhrase}
                className="w-[calc(100%+48px)] flex-1 min-h-[240px] -mx-6 -mt-7 cursor-pointer"
              />
            ) : (
              <div className="flex-1 min-h-[240px] flex items-center justify-center">
                <svg
                  width="150"
                  height="150"
                  viewBox="0 0 120 120"
                  fill="none"
                  stroke="url(#heyTamiCheckGrad)"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  role="img"
                  aria-label="Đã xong"
                  className="hey-tami-ok-svg"
                >
                  <defs>
                    <linearGradient id="heyTamiCheckGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop stopColor="#ff3b30" />
                      <stop offset="0.5" stopColor="#ff7a18" />
                      <stop offset="1" stopColor="#ffc81f" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    strokeWidth="3.5"
                    pathLength={1}
                    transform="rotate(-90 60 60)"
                  />
                  <path d="M38 62L49 73Q53 77 57 73L83 48" strokeWidth="7" pathLength={1} />
                </svg>
              </div>
            )}

            <small className="text-[13px] text-[#77605a] dark:text-[#c3aaa1]">{hintMessage}</small>

            <div className="flex items-center justify-between gap-3 mt-auto">
              <button
                type="button"
                onClick={() => setSetupScreen(3)}
                className="rounded-full px-6 py-3 text-[15px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
              >
                Huỷ
              </button>
            </div>
          </section>
        )}

        {/* Screen 3: Dashboard & Remembered Voiceprint */}
        {setupScreen === 3 && (
          <section className="h-full flex flex-col gap-4 px-6 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-[calc(20px+env(safe-area-inset-bottom,0px))] overflow-y-auto">
            <div>
              <button
                type="button"
                onClick={() => setSetupScreen(0)}
                aria-label="Quay lại"
                className="w-10 h-10 rounded-full flex items-center justify-center bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-95 transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>

            <h1 className="text-[28px] leading-[1.25] font-semibold tracking-tight">
              Trò chuyện với Tami bằng giọng nói
            </h1>

            <div className="flex items-center justify-between gap-3 py-1">
              <div>
                <b className="text-[15.5px] font-semibold block">“Hey Tami”</b>
                <small className="text-[13px] text-[#77605a] dark:text-[#c3aaa1]">
                  Tami trả lời khi bạn gọi.
                </small>
              </div>
              <IOSToggleSwitch
                checked={settings.enabled}
                onChange={toggleEnabled}
                ariaLabel="Bật hoặc tắt Hey Tami"
                size="md"
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              <div>
                <b className="text-[15.5px] font-semibold block">Chỉ giọng của tôi</b>
                <small className="text-[13px] text-[#77605a] dark:text-[#c3aaa1]">
                  Thử nghiệm, có thể nhận nhầm.
                </small>
              </div>
              <IOSToggleSwitch
                checked={Boolean(settings.onlyMyVoice && settings.profile)}
                onChange={toggleOnlyMyVoice}
                disabled={!settings.profile}
                ariaLabel="Chỉ giọng của tôi"
                size="md"
              />
            </div>

            <small
              aria-live="polite"
              className="text-[13px] text-[#77605a] dark:text-[#c3aaa1]"
            >
              {voiceMessage}
            </small>

            {/* 60-bar remembered voice waveform envelope (#mem) */}
            <div className="flex items-center gap-[2px] h-[52px] shrink-0" aria-label="Dạng sóng giọng đã lưu">
              {waveform.length > 0 ? (
                waveform.map((val, idx) => (
                  <i
                    key={idx}
                    className="flex-1 rounded-[9px] block bg-[#ff7a18]"
                    style={{ height: `${Math.max(4, 4 + (val / maxWave) * 44)}px` }}
                  />
                ))
              ) : (
                <div className="w-full h-[52px] rounded-2xl border border-dashed border-[#77605a]/30 dark:border-white/15 flex items-center justify-center text-xs text-[#77605a] dark:text-[#c3aaa1]">
                  Chưa có mẫu sóng giọng nói
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={startTraining}
              className="w-full rounded-full py-3 text-[15px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] active:scale-[0.98] transition"
            >
              Luyện lại giọng nói
            </button>

            <button
              type="button"
              onClick={forgetVoice}
              disabled={!settings.profile}
              className="w-full rounded-full py-3 text-[15px] font-semibold bg-[#fbeee6] dark:bg-[#261a16] text-[#24140f] dark:text-[#fff3ec] disabled:opacity-45 active:scale-[0.98] transition"
            >
              Xoá giọng đã lưu
            </button>

            {/* Saved personal preferences (only stored after user confirmation) */}
            <div className="pt-2 border-t border-[#24140f]/10 dark:border-white/10 grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[14.5px] font-semibold">Sở thích đã nhớ</b>
                {settings.preferences.length > 0 && (
                  <button
                    type="button"
                    onClick={clearPreferences}
                    className="text-[12.5px] font-medium text-[#e5202e] dark:text-[#ff8a80] hover:underline"
                  >
                    Xoá tất cả
                  </button>
                )}
              </div>
              {settings.preferences.length === 0 ? (
                <small className="text-[12.5px] text-[#77605a] dark:text-[#c3aaa1]">
                  Chưa có sở thích nào. Khi bạn chia sẻ thói quen, Tami sẽ hỏi trước khi lưu.
                </small>
              ) : (
                <ul className="grid gap-1.5">
                  {settings.preferences.map((pref) => (
                    <li
                      key={pref.id}
                      className="flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 bg-[#fbeee6] dark:bg-[#261a16] text-[13.5px]"
                    >
                      <span className="truncate">{pref.text}</span>
                      <button
                        type="button"
                        onClick={() => removePreference(pref.id)}
                        aria-label={`Xoá sở thích ${pref.text}`}
                        className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#77605a] dark:text-[#c3aaa1]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {locationMessage && (
              <small className="text-[12.5px] text-[#9a6352] dark:text-[#c99e8f]">
                {locationMessage}
              </small>
            )}

            <div className="mt-auto pt-3">
              <button
                type="button"
                onClick={() => {
                  closeSetupModal();
                  openSheet();
                }}
                className="w-full rounded-full py-3.5 text-[15.5px] font-semibold text-[#24140f] active:scale-[0.98] transition"
                style={{ background: GRADIENT_BG }}
              >
                Gọi thử Tami
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
