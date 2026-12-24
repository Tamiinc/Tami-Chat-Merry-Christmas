import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuth } from 'firebase/auth';
import {
  buildOpenRouterSessionUpdatePayload,
  DEFAULT_GEMINI_LIVE_VOICE,
  GEMINI_LIVE_INPUT_SAMPLE_RATE,
  GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
  GEMINI_LIVE_SESSION_PATH,
  type RealtimeSessionTicketResponse,
} from '@/lib/shared/geminiLiveRealtime';

export type GeminiRealtimeState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'reconnecting'
  | 'error';

export interface RealtimeTranscriptTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  hadEphemeralFrame?: boolean;
}

export interface UseGeminiLiveRealtimeOptions {
  firstName?: string;
  initialVoice?: string;
  onToast?: (msg: string, tone?: 'info' | 'success' | 'error' | 'warning') => void;
  onFallbackNeeded?: () => void;
}

/** Encodes a Uint8Array / Int16Array buffer to base64 safely in small chunks. */
export function int16BufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/** Decodes a base64 PCM16 little-endian audio chunk into Float32 samples (-1..1). */
export function base64Pcm16ToFloat32(base64: string): { samples: Float32Array<ArrayBuffer>; rms: number } {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const samples = new Float32Array(new ArrayBuffer(sampleCount * 4));
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const s = view.getInt16(i * 2, true) / 0x8000;
    samples[i] = s;
    sumSq += s * s;
  }
  const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
  return { samples, rms };
}

/** Downsamples a Float32 frame to signed Int16 PCM at targetRate (used for ScriptProcessor fallback). */
export function downsampleFloat32ToInt16(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): { buffer: ArrayBuffer; rms: number } {
  const ratio = inputRate / targetRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);
  let sumSq = 0;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] || 0;
    const s1 = idx + 1 < input.length ? input[idx + 1] : s0;
    const clamped = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    sumSq += clamped * clamped;
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return { buffer: out.buffer, rms: Math.sqrt(sumSq / outLen) };
}

const MAX_RECONNECT_ATTEMPTS = 5;

export function useGeminiLiveRealtime(options: UseGeminiLiveRealtimeOptions = {}) {
  const {
    firstName,
    initialVoice = DEFAULT_GEMINI_LIVE_VOICE,
    onToast,
    onFallbackNeeded,
  } = options;

  const [state, setState] = useState<GeminiRealtimeState>('idle');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [voice, setVoiceState] = useState<string>(initialVoice);
  const [micLevel, setMicLevel] = useState(0);
  const [aiLevel, setAiLevel] = useState(0);
  const [turns, setTurns] = useState<RealtimeTranscriptTurn[]>([]);
  const [interimUserText, setInterimUserText] = useState('');
  const [assistantStreamingText, setAssistantStreamingText] = useState('');
  const [modelName, setModelName] = useState<string>('google/gemini-4-live');

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const scriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const manualStopRef = useRef(true);
  const activeSessionRef = useRef(false);
  const isMutedRef = useRef(false);
  const voiceRef = useRef(voice);
  const firstNameRef = useRef(firstName);
  const stateRef = useRef<GeminiRealtimeState>('idle');
  const inputRateRef = useRef(GEMINI_LIVE_INPUT_SAMPLE_RATE);
  const outputRateRef = useRef(GEMINI_LIVE_OUTPUT_SAMPLE_RATE);
  const assistantTextAccumRef = useRef('');
  const aiLevelDecayTimerRef = useRef<number | null>(null);
  const onToastRef = useRef(onToast);
  const onFallbackNeededRef = useRef(onFallbackNeeded);

  isMutedRef.current = isMuted;
  voiceRef.current = voice;
  firstNameRef.current = firstName;
  stateRef.current = state;
  onToastRef.current = onToast;
  onFallbackNeededRef.current = onFallbackNeeded;

  const setSafeState = useCallback((next: GeminiRealtimeState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  /** Immediately stop all queued/playing AI audio buffers (used for barge-in interruption). */
  const clearPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    setAiLevel(0);
  }, []);

  /** Schedule a raw base64 PCM16 chunk for gapless low-latency playback. */
  const enqueuePcm16Audio = useCallback(
    (base64Delta: string) => {
      try {
        let ctx = playbackCtxRef.current;
        if (!ctx || ctx.state === 'closed') {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          ctx = new AudioCtx({ sampleRate: outputRateRef.current });
          playbackCtxRef.current = ctx;
          nextPlayTimeRef.current = ctx.currentTime;
        }
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }

        const { samples, rms } = base64Pcm16ToFloat32(base64Delta);
        if (samples.length === 0) return;

        const audioBuffer = ctx.createBuffer(1, samples.length, outputRateRef.current);
        audioBuffer.copyToChannel(samples, 0);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        // Guard against clock drift: slight 15ms cushion prevents clicks/stutter
        const startAt = nextPlayTimeRef.current > now + 0.005 ? nextPlayTimeRef.current : now + 0.015;
        nextPlayTimeRef.current = startAt + audioBuffer.duration;

        activeSourcesRef.current.add(source);
        source.onended = () => {
          activeSourcesRef.current.delete(source);
          if (
            activeSourcesRef.current.size === 0 &&
            activeSessionRef.current &&
            stateRef.current === 'speaking'
          ) {
            setAiLevel(0);
            setSafeState('listening');
          }
        };
        source.start(startAt);

        const normalized = Math.min(1, rms * 3.8);
        setAiLevel(normalized);
        if (stateRef.current !== 'speaking') {
          setSafeState('speaking');
        }

        if (aiLevelDecayTimerRef.current) {
          window.clearTimeout(aiLevelDecayTimerRef.current);
        }
        aiLevelDecayTimerRef.current = window.setTimeout(() => {
          if (activeSourcesRef.current.size === 0) {
            setAiLevel(0);
          }
        }, 280);
      } catch {
        // Ignore malformed audio chunk
      }
    },
    [setSafeState]
  );

  /** Cleanly release microphone & AudioWorklet capture pipeline. */
  const stopAudioCapture = useCallback(() => {
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }
    if (scriptNodeRef.current) {
      try {
        scriptNodeRef.current.onaudioprocess = null;
        scriptNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      scriptNodeRef.current = null;
    }
    if (captureCtxRef.current) {
      try {
        void captureCtxRef.current.close();
      } catch {
        // ignore
      }
      captureCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      micStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const sendJsonEvent = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  /** Send interruption signal to OpenRouter and immediately halt audio output. */
  const interrupt = useCallback(() => {
    const hadAudio = activeSourcesRef.current.size > 0 || stateRef.current === 'speaking';
    clearPlaybackQueue();
    assistantTextAccumRef.current = '';
    setAssistantStreamingText('');
    if (hadAudio || stateRef.current === 'thinking') {
      sendJsonEvent({ type: 'response.cancel' });
    }
    if (activeSessionRef.current && !isMutedRef.current) {
      setSafeState('listening');
    }
  }, [clearPlaybackQueue, sendJsonEvent, setSafeState]);

  /** Initialize microphone capture with AEC/NS/AGC + AudioWorklet PCM16 16kHz encoder. */
  const startAudioCapture = useCallback(async (): Promise<boolean> => {
    if (micStreamRef.current) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Trình duyệt hiện tại không hỗ trợ thu âm trực tiếp.');
      setErrorCode('VAT-400');
      setSafeState('error');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (!activeSessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      captureCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const sourceNode = ctx.createMediaStreamSource(stream);
      let usedWorklet = false;

      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await ctx.audioWorklet.addModule('/audio/pcm16-processor.js');
          const workletNode = new AudioWorkletNode(ctx, 'pcm16-capture-processor', {
            processorOptions: {
              targetSampleRate: inputRateRef.current,
              chunkSamples: Math.round(inputRateRef.current * 0.04), // ~40ms frames
            },
          });

          workletNode.port.onmessage = (event) => {
            if (!activeSessionRef.current) return;
            const { pcm16, rms } = event.data as { pcm16: ArrayBuffer; rms: number };
            if (isMutedRef.current) {
              setMicLevel(0);
              return;
            }
            setMicLevel(Math.min(1, rms * 4.5));
            const base64Audio = int16BufferToBase64(pcm16);
            sendJsonEvent({
              type: 'input_audio_buffer.append',
              audio: base64Audio,
            });
          };

          // Connect through a muted gain sink so browsers keep processing without mic feedback
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;
          sourceNode.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(ctx.destination);
          workletNodeRef.current = workletNode;
          usedWorklet = true;
        } catch {
          usedWorklet = false;
        }
      }

      if (!usedWorklet) {
        // Fallback for older browsers without AudioWorklet
        const processor = ctx.createScriptProcessor(2048, 1, 1);
        processor.onaudioprocess = (e) => {
          if (!activeSessionRef.current) return;
          if (isMutedRef.current) {
            setMicLevel(0);
            return;
          }
          const input = e.inputBuffer.getChannelData(0);
          const { buffer, rms } = downsampleFloat32ToInt16(
            input,
            ctx.sampleRate,
            inputRateRef.current
          );
          setMicLevel(Math.min(1, rms * 4.5));
          sendJsonEvent({
            type: 'input_audio_buffer.append',
            audio: int16BufferToBase64(buffer),
          });
        };
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;
        sourceNode.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);
        scriptNodeRef.current = processor;
      }

      return true;
    } catch {
      setError('Không thể truy cập micro. Vui lòng cấp quyền micro cho trình duyệt.');
      setErrorCode('VAT-403');
      setSafeState('error');
      return false;
    }
  }, [sendJsonEvent, setSafeState]);

  const flushAssistantTurn = useCallback(() => {
    const finalText = assistantTextAccumRef.current.trim();
    assistantTextAccumRef.current = '';
    setAssistantStreamingText('');
    if (finalText) {
      setTurns((prev) => [
        ...prev.slice(-14),
        {
          id: `rt_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          text: finalText,
        },
      ]);
    }
  }, []);

  const connectSocketRef = useRef<() => Promise<void>>(async () => {});

  const handleServerEvent = useCallback(
    (msg: Record<string, unknown>) => {
      const type = String(msg.type || '');

      switch (type) {
        case 'tami.realtime.ready': {
          if (typeof msg.model === 'string') setModelName(msg.model);
          if (typeof msg.inputSampleRate === 'number') inputRateRef.current = msg.inputSampleRate;
          if (typeof msg.outputSampleRate === 'number') outputRateRef.current = msg.outputSampleRate;
          setError(null);
          setErrorCode(null);
          if (activeSessionRef.current) {
            setSafeState(isMutedRef.current ? 'idle' : 'listening');
          }
          break;
        }

        case 'session.created':
        case 'session.updated': {
          if (activeSessionRef.current && stateRef.current === 'connecting') {
            setSafeState(isMutedRef.current ? 'idle' : 'listening');
          }
          break;
        }

        case 'input_audio_buffer.speech_started': {
          // Server VAD detected user speaking — instant barge-in interruption!
          const wasSpeakingOrThinking =
            stateRef.current === 'speaking' ||
            stateRef.current === 'thinking' ||
            activeSourcesRef.current.size > 0;
          if (wasSpeakingOrThinking) {
            clearPlaybackQueue();
            flushAssistantTurn();
            sendJsonEvent({ type: 'response.cancel' });
          }
          setSafeState('listening');
          break;
        }

        case 'input_audio_buffer.speech_stopped': {
          if (activeSessionRef.current && stateRef.current === 'listening') {
            setSafeState('thinking');
          }
          break;
        }

        case 'conversation.item.input_audio_transcription.delta': {
          const delta = typeof msg.delta === 'string' ? msg.delta : '';
          if (delta) {
            setInterimUserText((prev) => `${prev}${delta}`);
          }
          break;
        }

        case 'conversation.item.input_audio_transcription.completed': {
          const transcript = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
          setInterimUserText('');
          if (transcript) {
            setTurns((prev) => [
              ...prev.slice(-14),
              {
                id: `rt_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                role: 'user',
                text: transcript,
              },
            ]);
          }
          break;
        }

        case 'response.created': {
          assistantTextAccumRef.current = '';
          setAssistantStreamingText('');
          if (activeSessionRef.current && activeSourcesRef.current.size === 0) {
            setSafeState('thinking');
          }
          break;
        }

        case 'response.audio.delta':
        case 'response.output_audio.delta': {
          const delta = typeof msg.delta === 'string' ? msg.delta : '';
          if (delta && activeSessionRef.current) {
            enqueuePcm16Audio(delta);
          }
          break;
        }

        case 'response.audio_transcript.delta':
        case 'response.output_audio_transcript.delta':
        case 'response.text.delta': {
          const delta = typeof msg.delta === 'string' ? msg.delta : '';
          if (delta) {
            assistantTextAccumRef.current += delta;
            setAssistantStreamingText(assistantTextAccumRef.current);
          }
          break;
        }

        case 'response.audio_transcript.done':
        case 'response.output_audio_transcript.done': {
          const full = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
          if (full) {
            assistantTextAccumRef.current = full;
          }
          flushAssistantTurn();
          break;
        }

        case 'response.done': {
          flushAssistantTurn();
          if (activeSourcesRef.current.size === 0 && activeSessionRef.current) {
            setAiLevel(0);
            setSafeState(isMutedRef.current ? 'idle' : 'listening');
          }
          break;
        }

        case 'error': {
          const errObj = (msg.error && typeof msg.error === 'object' ? msg.error : {}) as Record<
            string,
            unknown
          >;
          const code = typeof errObj.code === 'string' ? errObj.code : 'VAT-502';
          const message =
            typeof errObj.message === 'string'
              ? errObj.message
              : 'Đã xảy ra lỗi khi kết nối Gemini 4 Live.';
          // Ignore benign cancellation errors when user barges in quickly
          if (code === 'response_cancel_not_active' || message.toLowerCase().includes('no active response')) {
            break;
          }
          setError(message);
          setErrorCode(code);
          onToastRef.current?.(message, 'warning');
          if (code === 'VAT-503') {
            manualStopRef.current = true;
            setConfigured(false);
            setSafeState('error');
          }
          break;
        }

        default:
          break;
      }
    },
    [clearPlaybackQueue, enqueuePcm16Audio, flushAssistantTurn, sendJsonEvent, setSafeState]
  );

  const connectSocket = useCallback(async () => {
    if (!activeSessionRef.current) return;

    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setSafeState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

    // Obtain Firebase Bearer token when user is signed in
    let idToken: string | null = null;
    try {
      const currentUser = getAuth().currentUser;
      if (currentUser) {
        idToken = await currentUser.getIdToken();
      }
    } catch {
      idToken = null;
    }

    let ticketRes: RealtimeSessionTicketResponse;
    try {
      const res = await fetch(GEMINI_LIVE_SESSION_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          voice: voiceRef.current,
          firstName: firstNameRef.current,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // Serverless / rewrite missing -> gracefully fall back to standard HTTP Live
        if (onFallbackNeededRef.current) {
          manualStopRef.current = true;
          activeSessionRef.current = false;
          setSafeState('idle');
          onFallbackNeededRef.current();
          return;
        }
        throw new Error('non_json_session_response');
      }
      ticketRes = (await res.json()) as RealtimeSessionTicketResponse;
    } catch {
      if (!activeSessionRef.current) return;
      if (onFallbackNeededRef.current) {
        manualStopRef.current = true;
        activeSessionRef.current = false;
        setSafeState('idle');
        onFallbackNeededRef.current();
        return;
      }
      setError('Không thể tạo phiên kết nối tới máy chủ Tami.');
      setErrorCode('VAT-502');
      setSafeState('error');
      return;
    }

    if (!activeSessionRef.current) return;

    setConfigured(Boolean(ticketRes.configured));
    setModelName(ticketRes.model || 'google/gemini-4-live');
    if (ticketRes.inputSampleRate) inputRateRef.current = ticketRes.inputSampleRate;
    if (ticketRes.outputSampleRate) outputRateRef.current = ticketRes.outputSampleRate;

    // On Vercel serverless (no persistent WebSocket upgrade), silently fall back to fast HTTP Live
    if (ticketRes.wsAvailable === false) {
      if (onFallbackNeededRef.current) {
        manualStopRef.current = true;
        activeSessionRef.current = false;
        setSafeState('idle');
        onFallbackNeededRef.current();
        return;
      }
    }

    if (!ticketRes.ok || !ticketRes.ticket) {
      if (onFallbackNeededRef.current && ticketRes.vatCode !== 'VAT-503') {
        manualStopRef.current = true;
        activeSessionRef.current = false;
        setSafeState('idle');
        onFallbackNeededRef.current();
        return;
      }
      setError(
        ticketRes.message || 'Chưa cấu hình OPENROUTER_API_KEY để sử dụng Gemini 4 Live Realtime.'
      );
      setErrorCode(ticketRes.vatCode || 'VAT-503');
      setSafeState('error');
      manualStopRef.current = true;
      return;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const baseWsUrl =
      ticketRes.wsUrl || `${wsProtocol}//${window.location.host}${ticketRes.wsPath}`;
    const wsUrl = `${baseWsUrl}${baseWsUrl.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticketRes.ticket)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!activeSessionRef.current || wsRef.current !== ws) {
        ws.close();
        return;
      }
      reconnectAttemptRef.current = 0;
      setError(null);
      setErrorCode(null);

      // Immediately configure session with Tami AI instructions, server VAD & voice
      const sessionUpdate = buildOpenRouterSessionUpdatePayload({
        voice: voiceRef.current,
        firstName: firstNameRef.current,
        inputSampleRate: inputRateRef.current,
        outputSampleRate: outputRateRef.current,
      });
      sendJsonEvent(sessionUpdate);

      // Ensure playback AudioContext is unlocked after user gesture
      try {
        if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          playbackCtxRef.current = new AudioCtx({ sampleRate: outputRateRef.current });
          nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
        }
        if (playbackCtxRef.current.state === 'suspended') {
          void playbackCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // ignore
      }

      void startAudioCapture().then((ok) => {
        if (ok && activeSessionRef.current) {
          setSafeState(isMutedRef.current ? 'idle' : 'listening');
        }
      });
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const parsed = JSON.parse(event.data) as Record<string, unknown>;
        handleServerEvent(parsed);
      } catch {
        // Ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      // Actual reconnect / error transition happens inside onclose
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (manualStopRef.current || !activeSessionRef.current) {
        return;
      }
      clearPlaybackQueue();
      if (reconnectAttemptRef.current < MAX_RECONNECT_ATTEMPTS) {
        reconnectAttemptRef.current += 1;
        const delayMs = Math.min(8000, 1000 * 2 ** (reconnectAttemptRef.current - 1));
        setSafeState('reconnecting');
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          void connectSocketRef.current();
        }, delayMs);
      } else {
        setError('Mất kết nối Gemini 4 Live. Vui lòng thử kết nối lại.');
        setErrorCode('VAT-502');
        setSafeState('error');
      }
    };
  }, [clearPlaybackQueue, handleServerEvent, sendJsonEvent, setSafeState, startAudioCapture]);

  connectSocketRef.current = connectSocket;

  const start = useCallback(async () => {
    manualStopRef.current = false;
    activeSessionRef.current = true;
    reconnectAttemptRef.current = 0;
    setError(null);
    setErrorCode(null);
    setIsMuted(false);
    isMutedRef.current = false;
    setTurns([]);
    setInterimUserText('');
    setAssistantStreamingText('');
    assistantTextAccumRef.current = '';
    await connectSocket();
  }, [connectSocket]);

  const stop = useCallback(() => {
    manualStopRef.current = true;
    activeSessionRef.current = false;
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (aiLevelDecayTimerRef.current) {
      window.clearTimeout(aiLevelDecayTimerRef.current);
      aiLevelDecayTimerRef.current = null;
    }
    clearPlaybackQueue();
    stopAudioCapture();
    if (playbackCtxRef.current) {
      try {
        void playbackCtxRef.current.close();
      } catch {
        // ignore
      }
      playbackCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close(1000, 'User ended Live');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setInterimUserText('');
    setAssistantStreamingText('');
    assistantTextAccumRef.current = '';
    setSafeState('idle');
  }, [clearPlaybackQueue, setSafeState, stopAudioCapture]);

  const toggleMute = useCallback(() => {
    if (stateRef.current === 'speaking') {
      // If user taps mic while AI is speaking, interrupt immediately & unmute
      interrupt();
      setIsMuted(false);
      isMutedRef.current = false;
      setSafeState('listening');
      return;
    }
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        setMicLevel(0);
        if (stateRef.current === 'listening') {
          setSafeState('idle');
        }
      } else if (activeSessionRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        setSafeState('listening');
      }
      return next;
    });
  }, [interrupt, setSafeState]);

  const setVoice = useCallback(
    (nextVoice: string) => {
      setVoiceState(nextVoice);
      voiceRef.current = nextVoice;
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        sendJsonEvent(
          buildOpenRouterSessionUpdatePayload({
            voice: nextVoice,
            firstName: firstNameRef.current,
            inputSampleRate: inputRateRef.current,
            outputSampleRate: outputRateRef.current,
          })
        );
      }
    },
    [sendJsonEvent]
  );

  const sendTextMessage = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return false;
      interrupt();
      const ok = sendJsonEvent({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: cleaned }],
        },
      });
      if (!ok) return false;
      setTurns((prev) => [
        ...prev.slice(-14),
        { id: `rt_u_${Date.now()}`, role: 'user', text: cleaned },
      ]);
      sendJsonEvent({ type: 'response.create' });
      setSafeState('thinking');
      return true;
    },
    [interrupt, sendJsonEvent, setSafeState]
  );

  /** Sends a single ephemeral JPEG snapshot over WebSocket for multimodal Q&A; never stored. */
  const sendImageFrame = useCallback(
    (frame: { mimeType: string; data: string }, promptText?: string) => {
      if (!frame.data) return false;
      interrupt();
      const label = promptText?.trim() || 'Hãy xem và giải thích ngắn gọn nội dung trên ảnh/màn hình này.';
      const dataUrl = `data:${frame.mimeType};base64,${frame.data}`;
      const ok = sendJsonEvent({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            { type: 'input_text', text: label },
            { type: 'input_image', image_url: dataUrl },
          ],
        },
      });
      if (!ok) return false;
      setTurns((prev) => [
        ...prev.slice(-14),
        {
          id: `rt_u_${Date.now()}`,
          role: 'user',
          text: label,
          hadEphemeralFrame: true,
        },
      ]);
      sendJsonEvent({ type: 'response.create' });
      setSafeState('thinking');
      return true;
    },
    [interrupt, sendJsonEvent, setSafeState]
  );

  // Quick readiness probe on mount
  useEffect(() => {
    let cancelled = false;
    fetch(GEMINI_LIVE_SESSION_PATH, { method: 'GET' })
      .then((r) => r.json())
      .then((data: RealtimeSessionTicketResponse) => {
        if (!cancelled) {
          setConfigured(Boolean(data.configured));
          if (data.model) setModelName(data.model);
        }
      })
      .catch(() => {
        // leave null until user starts
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Ensure complete teardown on unmount
  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    state,
    configured,
    error,
    errorCode,
    modelName,
    isMuted,
    voice,
    setVoice,
    micLevel,
    aiLevel,
    turns,
    interimUserText,
    assistantStreamingText,
    start,
    stop,
    toggleMute,
    interrupt,
    sendTextMessage,
    sendImageFrame,
  };
}
