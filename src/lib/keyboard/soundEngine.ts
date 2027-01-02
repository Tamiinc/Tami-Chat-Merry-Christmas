/**
 * Web Audio key click synthesizer matching ban-phim-tami-chat-v27.0.
 * Uses uniform sound across all keys so secure mode never leaks key identity via audio.
 */

export interface KbSoundProfile {
  name: string;
  f: number;
  tau: number;
  g: number;
}

export const KB_SOUND_PROFILES: readonly (KbSoundProfile | null)[] = [
  null,
  { name: 'Nhẹ', f: 750, tau: 0.0011, g: 0.36 },
  { name: 'Trầm', f: 420, tau: 0.0028, g: 0.5 },
  { name: 'Tách', f: 0, tau: 0.0012, g: 0.3 },
];

let audioCtx: AudioContext | null = null;
const cachedBuffers: Record<number, AudioBuffer> = {};

export function unlockKbAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state !== 'running') {
      void audioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio initialization failures on restricted browsers
  }
}

export function playKbClick(profileIndex: number): void {
  if (!profileIndex) return;
  const profile = KB_SOUND_PROFILES[profileIndex];
  if (!profile) return;
  unlockKbAudio();
  if (!audioCtx) return;

  try {
    if (!cachedBuffers[profileIndex]) {
      const sr = audioCtx.sampleRate;
      const len = Math.max(1, (sr * profile.tau * 7) | 0);
      const buf = audioCtx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let y = 0;
      for (let i = 0; i < data.length; i++) {
        const env = Math.min(1, i / (sr * 0.0006)) * Math.exp(-i / (sr * profile.tau));
        if (profile.f) {
          data[i] = Math.sin(2 * Math.PI * profile.f * (i / sr)) * env;
        } else {
          y += 0.45 * (Math.random() * 2 - 1 - y);
          data[i] = y * env * 1.6;
        }
      }
      cachedBuffers[profileIndex] = buf;
    }

    const src = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    src.buffer = cachedBuffers[profileIndex];
    gain.gain.value = profile.g;
    src.connect(gain).connect(audioCtx.destination);
    src.start();
  } catch {
    // Ignore playback errors
  }
}
