import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAppState } from '@/src/context/AppStateContext';
import {
  buildEnrolledProfile,
  computeVoiceDistance,
  DEFAULT_HEY_TAMI_SETTINGS,
  extractVoiceFeatures,
  framesToVoiceVector,
  loadHeyTamiSettingsCache,
  loadHeyTamiSettingsFromCloud,
  normalizeHeyTamiText,
  saveHeyTamiSettingsToCloud,
  stripWakeWordCommand,
  type HeyTamiFrame,
  type HeyTamiSettings,
  type HeyTamiVoiceVector,
} from '@/src/lib/voice/heyTamiVoiceStore';
import {
  speakWithBrowserFallback,
  streamTamiAiMessage,
  synthesizeTamiSpeech,
  TAMI_TTS_VOICE_STORAGE_KEY,
  type TamiTtsVoiceId,
} from '@/src/lib/ai/tamiAiClient';

export type HeyTamiScreen = 0 | 1 | 2 | 3;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getSavedTtsVoice(): TamiTtsVoiceId {
  if (typeof window === 'undefined') return 'zephyr';
  try {
    const saved = window.localStorage.getItem(TAMI_TTS_VOICE_STORAGE_KEY);
    if (saved === 'zephyr' || saved === 'kore' || saved === 'puck') return saved;
  } catch {
    // Ignore storage error
  }
  return 'zephyr';
}

interface TrainingBridge {
  onTranscript?: (transcript: string) => void;
  onVoiceProgress?: (voiced: number, quiet: number) => void;
}

interface HeyTamiContextValue {
  settings: HeyTamiSettings;
  isLoaded: boolean;
  isSetupOpen: boolean;
  setupScreen: HeyTamiScreen;
  isSheetOpen: boolean;
  saidText: string;
  isAsking: boolean;
  isSpeaking: boolean;
  permMessage: string;
  voiceMessage: string;
  hintMessage: string;
  isListeningActive: boolean;
  boostRef: React.MutableRefObject<number>;
  openSetupModal: (initialScreen?: HeyTamiScreen) => void;
  closeSetupModal: () => void;
  setSetupScreen: (screen: HeyTamiScreen) => void;
  openSheet: () => void;
  closeSheet: () => void;
  setSaidText: (text: string) => void;
  askTami: (text: string) => Promise<void>;
  shareScreen: () => Promise<void>;
  attachFile: (file: File) => void;
  toggleEnabled: (enabled: boolean) => void;
  toggleOnlyMyVoice: (only: boolean) => void;
  forgetVoice: () => void;
  ensureMicOn: () => Promise<boolean>;
  releaseMic: () => void;
  startListening: () => void;
  stopListening: () => void;
  setTrainingBridge: (bridge: TrainingBridge | null) => void;
  resetTrainingCapture: () => void;
  snapshotTrainingPhrase: () => { vec: HeyTamiVoiceVector | null; rmsList: number[] };
  completeEnrollment: (vecs: Array<HeyTamiVoiceVector | null>, envRms: number[]) => boolean;
}

const HeyTamiContext = createContext<HeyTamiContextValue | null>(null);

export function HeyTamiProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, currentUser, activeCall, pushToast } = useAppState();
  const uid = isAuthenticated ? currentUser.id : '';

  const [settings, setSettings] = useState<HeyTamiSettings>(DEFAULT_HEY_TAMI_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const [setupScreen, setSetupScreenState] = useState<HeyTamiScreen>(0);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [saidText, setSaidText] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [permMessage, setPermMessage] = useState('');
  const [voiceMessage, setVoiceMessage] = useState('');
  const [hintMessage, setHintMessage] = useState(
    'Đọc to câu trên. Không có micro? Chạm vào sóng.'
  );
  const [isListeningActive, setIsListeningActive] = useState(false);

  const settingsRef = useRef<HeyTamiSettings>(settings);
  settingsRef.current = settings;
  const uidRef = useRef(uid);
  uidRef.current = uid;
  const isSetupOpenRef = useRef(isSetupOpen);
  isSetupOpenRef.current = isSetupOpen;
  const setupScreenRef = useRef<HeyTamiScreen>(setupScreen);
  setupScreenRef.current = setupScreen;
  const isSheetOpenRef = useRef(isSheetOpen);
  isSheetOpenRef.current = isSheetOpen;
  const activeCallRef = useRef(activeCall);
  activeCallRef.current = activeCall;
  const speakingRef = useRef(false);
  const wantListenRef = useRef(false);

  const boostRef = useRef<number>(0);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const recRestartTimerRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micOpeningRef = useRef<Promise<boolean> | null>(null);
  const sampleTimerRef = useRef<number | null>(null);

  const framesRef = useRef<HeyTamiFrame[]>([]);
  const voicedCountRef = useRef(0);
  const quietCountRef = useRef(0);
  const gotSRRef = useRef(false);
  const trainingBridgeRef = useRef<TrainingBridge | null>(null);

  const askAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioUrlRef = useRef<string | null>(null);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  const isAndroid =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  // Persist helper (local cache + Firestore private_settings/hey_tami)
  const commitSettings = useCallback((next: HeyTamiSettings) => {
    const stamped: HeyTamiSettings = { ...next, updatedAtMs: Date.now() };
    settingsRef.current = stamped;
    setSettings(stamped);
    const activeUid = uidRef.current;
    if (activeUid) {
      void saveHeyTamiSettingsToCloud(activeUid, stamped);
    }
  }, []);

  // Update status message when settings/profile changes
  useEffect(() => {
    if (settings.profile) {
      setVoiceMessage('Đã nhớ giọng của bạn. Đây là dạng sóng lúc luyện:');
    } else {
      setVoiceMessage('Chưa lưu giọng nào.');
    }
  }, [settings.profile]);

  // Hydrate from cache then sync from Firestore on login / user switch
  useEffect(() => {
    if (!uid) {
      setSettings(DEFAULT_HEY_TAMI_SETTINGS);
      setIsLoaded(false);
      setIsSetupOpen(false);
      setIsSheetOpen(false);
      return;
    }
    const cached = loadHeyTamiSettingsCache(uid);
    setSettings(cached);
    setIsLoaded(true);

    let cancelled = false;
    void loadHeyTamiSettingsFromCloud(uid).then((cloud) => {
      if (cancelled || !cloud) return;
      if (cloud.updatedAtMs >= cached.updatedAtMs) {
        settingsRef.current = cloud;
        setSettings(cloud);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Resume AudioContext on first user gesture
  useEffect(() => {
    const onPointerDown = () => {
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const stopSpeechOutput = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current.onerror = null;
      } catch {
        // Ignore
      }
      ttsAudioRef.current = null;
    }
    if (ttsAudioUrlRef.current) {
      URL.revokeObjectURL(ttsAudioUrlRef.current);
      ttsAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    speakingRef.current = false;
    setIsSpeaking(false);
  }, []);

  const noMicFallback = useCallback(() => {
    setPermMessage(
      'Chưa được cấp quyền micro. Hãy mở bằng Chrome qua HTTPS và cho phép micro.'
    );
    setHintMessage('Micro chưa dùng được. Chạm vào sóng để thử.');
    if (isSheetOpenRef.current) {
      setSaidText('Micro chưa dùng được, bạn gõ câu hỏi nhé.');
    }
  }, []);

  const releaseMic = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    micOpeningRef.current = null;
  }, []);

  const sampleMicFrame = useCallback(() => {
    if (speakingRef.current || activeCallRef.current) return;
    const analyser = analyserRef.current;
    const ac = audioCtxRef.current;
    if (!analyser || !ac) return;

    const timeBuf = new Float32Array(2048);
    analyser.getFloatTimeDomainData(timeBuf);
    let sumSq = 0;
    for (let i = 0; i < timeBuf.length; i++) sumSq += timeBuf[i] * timeBuf[i];
    const rms = Math.sqrt(sumSq / timeBuf.length);
    boostRef.current = Math.max(boostRef.current, Math.min(1, rms * 9));

    let f: HeyTamiVoiceVector | null = null;
    if (rms > 0.012) {
      const freqBuf = new Float32Array(1024);
      analyser.getFloatFrequencyData(freqBuf);
      f = extractVoiceFeatures(timeBuf, freqBuf, ac.sampleRate);
    }

    if (f) {
      framesRef.current.push({ t: Date.now(), f, rms });
      if (framesRef.current.length > 200) {
        framesRef.current.shift();
      }
    }

    if (isSetupOpenRef.current && setupScreenRef.current === 2) {
      if (f) {
        voicedCountRef.current += 1;
        quietCountRef.current = 0;
      } else {
        quietCountRef.current += 1;
      }
      if (!gotSRRef.current) {
        trainingBridgeRef.current?.onVoiceProgress?.(
          voicedCountRef.current,
          quietCountRef.current
        );
      }
    }
  }, []);

  const ensureMicOn = useCallback(async (): Promise<boolean> => {
    if (activeCallRef.current) return false;
    if (streamRef.current && sampleTimerRef.current !== null) {
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return true;
    }
    if (micOpeningRef.current) return micOpeningRef.current;

    const opening = (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          noMicFallback();
          return false;
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (activeCallRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return false;
        }
        streamRef.current = stream;
        const win = window as Window & { webkitAudioContext?: typeof AudioContext };
        const AC = window.AudioContext || win.webkitAudioContext;
        if (!AC) {
          noMicFallback();
          return false;
        }
        const ac = audioCtxRef.current || new AC();
        audioCtxRef.current = ac;
        void ac.resume().catch(() => {});
        const an = ac.createAnalyser();
        an.fftSize = 2048;
        an.smoothingTimeConstant = 0;
        ac.createMediaStreamSource(stream).connect(an);
        analyserRef.current = an;

        if (sampleTimerRef.current !== null) window.clearInterval(sampleTimerRef.current);
        sampleTimerRef.current = window.setInterval(sampleMicFrame, 50);
        setPermMessage('');
        return true;
      } catch {
        micOpeningRef.current = null;
        noMicFallback();
        return false;
      }
    })();

    micOpeningRef.current = opening;
    return opening;
  }, [noMicFallback, sampleMicFrame]);

  const isMyVoiceMatched = useCallback((): boolean => {
    const s = settingsRef.current;
    if (!s.onlyMyVoice || !s.profile) return true;
    const now = Date.now();
    const recent = framesRef.current.filter((x) => now - x.t < 4000);
    const vec = framesToVoiceVector(recent);
    if (!vec) return false;
    return computeVoiceDistance(vec, s.profile.v) <= s.profile.thr;
  }, []);

  const stopListening = useCallback(() => {
    wantListenRef.current = false;
    if (recRestartTimerRef.current !== null) {
      window.clearTimeout(recRestartTimerRef.current);
      recRestartTimerRef.current = null;
    }
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
    setIsListeningActive(false);
  }, []);

  const speakAnswerWithTamiVoice = useCallback(
    async (text: string) => {
      stopSpeechOutput();
      const voiceId = getSavedTtsVoice();
      const abort = new AbortController();
      ttsAbortRef.current = abort;
      speakingRef.current = true;
      setIsSpeaking(true);

      const res = await synthesizeTamiSpeech(text, voiceId, abort.signal);
      if (abort.signal.aborted || !isSheetOpenRef.current) {
        if (res.ok) URL.revokeObjectURL(res.audioUrl);
        speakingRef.current = false;
        setIsSpeaking(false);
        return;
      }

      if (res.ok) {
        ttsAudioUrlRef.current = res.audioUrl;
        const audio = new Audio(res.audioUrl);
        ttsAudioRef.current = audio;
        const finish = () => {
          if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
          if (ttsAudioUrlRef.current === res.audioUrl) {
            URL.revokeObjectURL(res.audioUrl);
            ttsAudioUrlRef.current = null;
          }
          speakingRef.current = false;
          setIsSpeaking(false);
        };
        audio.onended = finish;
        audio.onerror = finish;
        try {
          await audio.play();
        } catch {
          finish();
          speakWithBrowserFallback(text, voiceId, {
            onEnd: () => {
              speakingRef.current = false;
              setIsSpeaking(false);
            },
            onError: () => {
              speakingRef.current = false;
              setIsSpeaking(false);
            },
          });
        }
        return;
      }

      // Fallback to browser Vietnamese voice if TTS endpoint is unavailable
      if (res.error === 'ABORTED') {
        speakingRef.current = false;
        setIsSpeaking(false);
        return;
      }
      const started = speakWithBrowserFallback(text, voiceId, {
        onEnd: () => {
          speakingRef.current = false;
          setIsSpeaking(false);
        },
        onError: () => {
          speakingRef.current = false;
          setIsSpeaking(false);
        },
      });
      if (!started) {
        speakingRef.current = false;
        setIsSpeaking(false);
      }
    },
    [stopSpeechOutput]
  );

  const askTami = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt) return;

      if (askAbortRef.current) {
        askAbortRef.current.abort();
      }
      stopSpeechOutput();

      const abort = new AbortController();
      askAbortRef.current = abort;
      setIsAsking(true);
      setSaidText('Đang nghĩ…');

      let accumulated = '';
      let doneText = '';
      let hadError = false;

      await streamTamiAiMessage(
        {
          mode: 'auto',
          prompt,
          history: historyRef.current.slice(-6),
        },
        {
          onDelta: (chunk) => {
            if (abort.signal.aborted || !isSheetOpenRef.current) return;
            accumulated += chunk;
            setSaidText(accumulated.replace(/[*_#`]+/g, '').trim() || 'Đang nghĩ…');
          },
          onDone: (data) => {
            doneText = data.text || accumulated;
          },
          onError: (err) => {
            hadError = true;
            if (!abort.signal.aborted && isSheetOpenRef.current) {
              setSaidText(err.message || 'Không kết nối được với Tami. Hãy thử lại.');
            }
          },
        },
        abort.signal
      );

      if (abort.signal.aborted) {
        setIsAsking(false);
        return;
      }
      setIsAsking(false);

      if (hadError || !doneText.trim()) return;
      const cleanDisplay = doneText.replace(/[*_#`]+/g, '').trim();
      if (!isSheetOpenRef.current) return;

      setSaidText(cleanDisplay);
      historyRef.current = [
        ...historyRef.current.slice(-5),
        { role: 'user', text: prompt },
        { role: 'assistant', text: cleanDisplay },
      ];
      void speakAnswerWithTamiVoice(cleanDisplay);
    },
    [speakAnswerWithTamiVoice, stopSpeechOutput]
  );

  const openSheetRef = useRef<() => void>(() => {});

  const startListening = useCallback(() => {
    if (activeCallRef.current) return;
    wantListenRef.current = true;
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
      noMicFallback();
      return;
    }
    if (recRef.current) return;

    const rec = new SR();
    rec.lang = 'vi-VN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      if (speakingRef.current || activeCallRef.current) return;
      boostRef.current = 1;
      const r = e.results[e.results.length - 1];
      const t = r?.[0]?.transcript || '';
      if (!t) return;

      if (isSetupOpenRef.current && setupScreenRef.current === 2) {
        gotSRRef.current = true;
        trainingBridgeRef.current?.onTranscript?.(t);
        return;
      }

      if (isSheetOpenRef.current) {
        setSaidText(t);
        if (r.isFinal) {
          const cmd = stripWakeWordCommand(t);
          if (cmd) void askTami(cmd);
        }
        return;
      }

      if (settingsRef.current.enabled && /\btami\b/.test(normalizeHeyTamiText(t))) {
        if (!isMyVoiceMatched()) {
          if (r.isFinal) {
            setVoiceMessage(
              'Giọng chưa khớp hoặc chưa nghe rõ. Thử lại, hoặc tắt “Chỉ giọng của tôi”.'
            );
          }
          return;
        }
        openSheetRef.current();
        if (r.isFinal) {
          const cmd = stripWakeWordCommand(t);
          if (cmd) void askTami(cmd);
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'audio-capture' && streamRef.current) {
        releaseMic();
        return;
      }
      if (/not-allowed|service|audio/.test(e.error)) {
        wantListenRef.current = false;
        setIsListeningActive(false);
        noMicFallback();
      }
    };

    rec.onend = () => {
      recRef.current = null;
      if (wantListenRef.current && !activeCallRef.current) {
        recRestartTimerRef.current = window.setTimeout(() => {
          recRestartTimerRef.current = null;
          startListening();
        }, 300);
      } else {
        setIsListeningActive(false);
      }
    };

    try {
      rec.start();
      recRef.current = rec;
      setIsListeningActive(true);
    } catch {
      recRef.current = null;
      setIsListeningActive(false);
    }
  }, [askTami, isMyVoiceMatched, noMicFallback, releaseMic]);

  const openSheet = useCallback(() => {
    setIsSheetOpen(true);
    isSheetOpenRef.current = true;
    setSaidText('Tami đang nghe…');
    try {
      navigator.vibrate?.(30);
    } catch {
      // Ignore
    }
    startListening();
  }, [startListening]);

  openSheetRef.current = openSheet;

  const closeSheet = useCallback(() => {
    setIsSheetOpen(false);
    isSheetOpenRef.current = false;
    if (askAbortRef.current) {
      askAbortRef.current.abort();
      askAbortRef.current = null;
    }
    setIsAsking(false);
    stopSpeechOutput();
  }, [stopSpeechOutput]);

  const openSetupModal = useCallback(
    (initialScreen?: HeyTamiScreen) => {
      setIsSetupOpen(true);
      isSetupOpenRef.current = true;
      const target: HeyTamiScreen =
        initialScreen !== undefined ? initialScreen : settingsRef.current.profile ? 3 : 0;
      setSetupScreenState(target);
      setupScreenRef.current = target;
      if (target === 0 || target === 1) {
        void ensureMicOn();
      }
    },
    [ensureMicOn]
  );

  const setSetupScreen = useCallback(
    (screen: HeyTamiScreen) => {
      setSetupScreenState(screen);
      setupScreenRef.current = screen;
      if (screen !== 2) {
        if (!settingsRef.current.enabled) {
          stopListening();
        }
        if (!(settingsRef.current.enabled && settingsRef.current.onlyMyVoice)) {
          if (screen !== 0 && screen !== 1) releaseMic();
        }
      }
      if (screen === 2) {
        void ensureMicOn();
        if (isAndroid) {
          stopListening();
        } else {
          startListening();
        }
      }
    },
    [ensureMicOn, isAndroid, releaseMic, startListening, stopListening]
  );

  const closeSetupModal = useCallback(() => {
    setIsSetupOpen(false);
    isSetupOpenRef.current = false;
    if (!settingsRef.current.enabled && !isSheetOpenRef.current) {
      stopListening();
      releaseMic();
    } else if (settingsRef.current.enabled && !settingsRef.current.onlyMyVoice) {
      releaseMic();
    }
  }, [releaseMic, stopListening]);

  // Global background wake-word listening lifecycle (pauses during active calls!)
  useEffect(() => {
    if (!isAuthenticated || !uid || !isLoaded) {
      stopListening();
      releaseMic();
      return;
    }
    if (activeCall) {
      stopListening();
      releaseMic();
      return;
    }
    if (settings.enabled) {
      if (settings.onlyMyVoice && settings.profile) {
        void ensureMicOn();
      } else if (!isSetupOpen || (setupScreen !== 0 && setupScreen !== 1 && setupScreen !== 2)) {
        releaseMic();
      }
      if (!(isSetupOpen && setupScreen === 2 && isAndroid)) {
        startListening();
      }
    } else if (!isSetupOpen && !isSheetOpen) {
      stopListening();
      releaseMic();
    }
  }, [
    isAuthenticated,
    uid,
    isLoaded,
    activeCall,
    settings.enabled,
    settings.onlyMyVoice,
    settings.profile,
    isSetupOpen,
    setupScreen,
    isSheetOpen,
    isAndroid,
    ensureMicOn,
    releaseMic,
    startListening,
    stopListening,
  ]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopListening();
      releaseMic();
      stopSpeechOutput();
      askAbortRef.current?.abort();
    };
  }, [releaseMic, stopListening, stopSpeechOutput]);

  const toggleEnabled = useCallback(
    (enabled: boolean) => {
      const next: HeyTamiSettings = {
        ...settingsRef.current,
        enabled,
        updatedAtMs: Date.now(),
      };
      commitSettings(next);
      if (enabled) {
        if (next.onlyMyVoice && next.profile) void ensureMicOn();
        startListening();
        pushToast('Đã bật nghe chờ “Hey Tami”.', 'success');
      } else {
        stopListening();
        if (!isSetupOpenRef.current) releaseMic();
        pushToast('Đã tắt “Hey Tami”.', 'info');
      }
    },
    [commitSettings, ensureMicOn, pushToast, releaseMic, startListening, stopListening]
  );

  const toggleOnlyMyVoice = useCallback(
    (only: boolean) => {
      if (!settingsRef.current.profile && only) {
        pushToast('Hãy luyện giọng nói trước khi bật “Chỉ giọng của tôi”.', 'warning');
        return;
      }
      const next: HeyTamiSettings = {
        ...settingsRef.current,
        onlyMyVoice: only && Boolean(settingsRef.current.profile),
        updatedAtMs: Date.now(),
      };
      commitSettings(next);
      if (next.onlyMyVoice && next.enabled) {
        void ensureMicOn();
      } else if (!isSetupOpenRef.current) {
        releaseMic();
      }
    },
    [commitSettings, ensureMicOn, pushToast, releaseMic]
  );

  const forgetVoice = useCallback(() => {
    const next: HeyTamiSettings = {
      ...settingsRef.current,
      onlyMyVoice: false,
      profile: null,
      updatedAtMs: Date.now(),
    };
    commitSettings(next);
    releaseMic();
    pushToast('Đã xoá hồ sơ giọng nói đã lưu.', 'info');
  }, [commitSettings, pushToast, releaseMic]);

  const setTrainingBridge = useCallback((bridge: TrainingBridge | null) => {
    trainingBridgeRef.current = bridge;
  }, []);

  const resetTrainingCapture = useCallback(() => {
    framesRef.current = [];
    voicedCountRef.current = 0;
    quietCountRef.current = 0;
    gotSRRef.current = false;
  }, []);

  const snapshotTrainingPhrase = useCallback(() => {
    const frames = framesRef.current;
    return {
      vec: framesToVoiceVector(frames),
      rmsList: frames.map((x) => x.rms),
    };
  }, []);

  const completeEnrollment = useCallback(
    (vecs: Array<HeyTamiVoiceVector | null>, envRms: number[]): boolean => {
      const profile = buildEnrolledProfile(vecs, envRms);
      if (!profile) {
        setVoiceMessage('Chưa lưu được giọng mới. Hãy cho phép micro và luyện lại.');
        commitSettings({
          ...settingsRef.current,
          enabled: true,
          updatedAtMs: Date.now(),
        });
        return false;
      }
      commitSettings({
        enabled: true,
        onlyMyVoice: true,
        profile,
        updatedAtMs: Date.now(),
      });
      setVoiceMessage('Đã nhớ giọng của bạn. Đây là dạng sóng lúc luyện:');
      void ensureMicOn();
      startListening();
      pushToast('Đã ghi nhớ giọng nói và bật “Hey Tami”.', 'success');
      return true;
    },
    [commitSettings, ensureMicOn, pushToast, startListening]
  );

  const shareScreen = useCallback(async () => {
    try {
      await navigator.mediaDevices.getDisplayMedia({ video: true });
      setSaidText('Đang chia sẻ màn hình.');
    } catch {
      setSaidText('Chưa chia sẻ được màn hình trên thiết bị này.');
    }
  }, []);

  const attachFile = useCallback((file: File) => {
    setSaidText(`Đã chọn: ${file.name}`);
  }, []);

  const value = useMemo<HeyTamiContextValue>(
    () => ({
      settings,
      isLoaded,
      isSetupOpen,
      setupScreen,
      isSheetOpen,
      saidText,
      isAsking,
      isSpeaking,
      permMessage,
      voiceMessage,
      hintMessage,
      isListeningActive,
      boostRef,
      openSetupModal,
      closeSetupModal,
      setSetupScreen,
      openSheet,
      closeSheet,
      setSaidText,
      askTami,
      shareScreen,
      attachFile,
      toggleEnabled,
      toggleOnlyMyVoice,
      forgetVoice,
      ensureMicOn,
      releaseMic,
      startListening,
      stopListening,
      setTrainingBridge,
      resetTrainingCapture,
      snapshotTrainingPhrase,
      completeEnrollment,
    }),
    [
      settings,
      isLoaded,
      isSetupOpen,
      setupScreen,
      isSheetOpen,
      saidText,
      isAsking,
      isSpeaking,
      permMessage,
      voiceMessage,
      hintMessage,
      isListeningActive,
      openSetupModal,
      closeSetupModal,
      setSetupScreen,
      openSheet,
      closeSheet,
      askTami,
      shareScreen,
      attachFile,
      toggleEnabled,
      toggleOnlyMyVoice,
      forgetVoice,
      ensureMicOn,
      releaseMic,
      startListening,
      stopListening,
      setTrainingBridge,
      resetTrainingCapture,
      snapshotTrainingPhrase,
      completeEnrollment,
    ]
  );

  return <HeyTamiContext.Provider value={value}>{children}</HeyTamiContext.Provider>;
}

export function useHeyTami(): HeyTamiContextValue {
  const ctx = useContext(HeyTamiContext);
  if (!ctx) {
    throw new Error('useHeyTami must be used within HeyTamiProvider');
  }
  return ctx;
}
