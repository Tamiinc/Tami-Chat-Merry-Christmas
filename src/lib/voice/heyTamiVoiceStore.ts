import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/src/lib/firebase/config';

export interface HeyTamiVoiceVector {
  p: number; // log2 fundamental pitch (Hz)
  c: number[]; // 12-band mel-cepstral spectral coefficients
}

export interface HeyTamiVoiceProfile {
  v: HeyTamiVoiceVector;
  thr: number;
  env: number[]; // up to 60 downsampled RMS waveform amplitudes
  updatedAtMs: number;
}

export interface HeyTamiPreference {
  id: string;
  text: string;
  createdAtMs: number;
}

export interface HeyTamiSettings {
  enabled: boolean;
  onlyMyVoice: boolean;
  profile: HeyTamiVoiceProfile | null;
  preferences: HeyTamiPreference[];
  updatedAtMs: number;
}

export interface HeyTamiFrame {
  t: number;
  f: HeyTamiVoiceVector;
  rms: number;
}

export const HEY_TAMI_PHRASES: readonly string[] = [
  'Hey Tami, tối nay nên nấu món gì?',
  'Ok Tami, hẹn giờ 5 phút',
  'Hey Tami, vì sao có cầu vồng?',
  'Tami ơi, nhắc tôi uống nước',
] as const;

export const DEFAULT_HEY_TAMI_SETTINGS: HeyTamiSettings = {
  enabled: false,
  onlyMyVoice: false,
  profile: null,
  preferences: [],
  updatedAtMs: 0,
};

function cacheKey(uid: string): string {
  return `tami_hey_tami_v1_${uid}`;
}

export function normalizeHeyTamiText(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\b(ta ?mi|ta ?my|tam mi|tammy)\b/g, 'tami')
    .replace(/\b(hay|he)\b/g, 'hey')
    .replace(/\bnam\b/g, '5');
}

export function stripWakeWordCommand(transcript: string): string {
  return (transcript || '')
    .replace(/^.*?(hey|ok|okay)?\s*(tami|ta mi|ta my|tam mi|tammy)(\s*ơi|\s*oi)?[,\s]*/i, '')
    .trim();
}

export function extractVoiceFeatures(
  timeDomain: Float32Array,
  freqData: Float32Array,
  sampleRate: number
): HeyTamiVoiceVector | null {
  let best = 0;
  let lag = 0;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.floor(sampleRate / 70);
  for (let l = minLag; l <= maxLag; l += 2) {
    let s = 0;
    let p = 0;
    let q = 0;
    for (let i = 0; i < 1024; i += 2) {
      const x = timeDomain[i] || 0;
      const y = timeDomain[i + l] || 0;
      s += x * y;
      p += x * x;
      q += y * y;
    }
    const c = s / Math.sqrt(p * q || 1);
    if (c > best + 0.02) {
      best = c;
      lag = l;
    }
  }
  if (best < 0.6 || lag <= 0) return null;

  const mel = (h: number) => 2595 * Math.log10(1 + h / 700);
  const a = mel(80);
  const z = mel(5000);
  const e = Array<number>(20).fill(0);
  const n = Array<number>(20).fill(0);
  for (let i = 0; i < freqData.length; i++) {
    const v = freqData[i];
    const k = Math.floor(((mel((i * sampleRate) / 2048) - a) / (z - a)) * 20);
    if (k >= 0 && k < 20) {
      e[k] += Math.max(Number.isFinite(v) ? v : -100, -100);
      n[k] += 1;
    }
  }

  const c = Array.from({ length: 12 }, (_, k) =>
    e.reduce(
      (sum, val, i) => sum + (val / (n[i] || 1)) * Math.cos((Math.PI * (k + 1) * (i + 0.5)) / 20),
      0
    ) / 20
  );

  return {
    p: Math.log2(sampleRate / lag),
    c,
  };
}

const avg = (list: number[]) =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;

export function meanVoiceVector(list: HeyTamiVoiceVector[]): HeyTamiVoiceVector {
  return {
    p: avg(list.map((x) => x.p)),
    c: list[0].c.map((_, k) => avg(list.map((x) => x.c[k] || 0))),
  };
}

export function framesToVoiceVector(frames: HeyTamiFrame[]): HeyTamiVoiceVector | null {
  if (frames.length < 8) return null;
  return meanVoiceVector(frames.map((x) => x.f));
}

export function computeVoiceDistance(a: HeyTamiVoiceVector, b: HeyTamiVoiceVector): number {
  const cepDist = Math.hypot(...a.c.map((val, k) => val - (b.c[k] || 0)));
  return cepDist + Math.abs(a.p - b.p) * 8;
}

export function buildEnrolledProfile(
  vecs: Array<HeyTamiVoiceVector | null>,
  envRms: number[]
): HeyTamiVoiceProfile | null {
  const valid = vecs.filter((v): v is HeyTamiVoiceVector => Boolean(v && v.c?.length === 12));
  if (valid.length < 3) return null;
  const v = meanVoiceVector(valid);
  const thr = Math.max(avg(valid.map((x) => computeVoiceDistance(x, v))) * 1.8, 5);
  const step = Math.max(1, Math.ceil(envRms.length / 60));
  const env = envRms
    .filter((_, i) => i % step === 0)
    .slice(0, 60)
    .map((val) => Number(val.toFixed(4)));
  return {
    v: {
      p: Number(v.p.toFixed(5)),
      c: v.c.map((val) => Number(val.toFixed(4))),
    },
    thr: Number(thr.toFixed(4)),
    env,
    updatedAtMs: Date.now(),
  };
}

function sanitizeSettings(raw: unknown): HeyTamiSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_HEY_TAMI_SETTINGS };
  const obj = raw as Partial<HeyTamiSettings>;
  let profile: HeyTamiVoiceProfile | null = null;
  if (obj.profile && typeof obj.profile === 'object') {
    const p = obj.profile;
    if (
      p.v &&
      typeof p.v.p === 'number' &&
      Array.isArray(p.v.c) &&
      p.v.c.length >= 12 &&
      typeof p.thr === 'number' &&
      Number.isFinite(p.thr)
    ) {
      profile = {
        v: {
          p: p.v.p,
          c: p.v.c.slice(0, 12).map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)),
        },
        thr: p.thr,
        env: Array.isArray(p.env)
          ? p.env
              .slice(0, 60)
              .map((n) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : 0))
          : [],
        updatedAtMs: typeof p.updatedAtMs === 'number' ? p.updatedAtMs : Date.now(),
      };
    }
  }
  const preferences: HeyTamiPreference[] = Array.isArray(obj.preferences)
    ? obj.preferences
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Partial<HeyTamiPreference>;
          const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 140) : '';
          if (!text) return null;
          const id =
            typeof rec.id === 'string' && rec.id.trim()
              ? rec.id.trim().slice(0, 64)
              : `pref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          return {
            id,
            text,
            createdAtMs: typeof rec.createdAtMs === 'number' ? rec.createdAtMs : Date.now(),
          };
        })
        .filter((x): x is HeyTamiPreference => Boolean(x))
        .slice(0, 20)
    : [];
  return {
    enabled: Boolean(obj.enabled),
    onlyMyVoice: Boolean(obj.onlyMyVoice && profile),
    profile,
    preferences,
    updatedAtMs: typeof obj.updatedAtMs === 'number' ? obj.updatedAtMs : 0,
  };
}

export function loadHeyTamiSettingsCache(uid: string): HeyTamiSettings {
  if (!uid || typeof window === 'undefined') return { ...DEFAULT_HEY_TAMI_SETTINGS };
  try {
    const raw = window.localStorage.getItem(cacheKey(uid));
    if (!raw) return { ...DEFAULT_HEY_TAMI_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_HEY_TAMI_SETTINGS };
  }
}

export function saveHeyTamiSettingsCache(uid: string, settings: HeyTamiSettings): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey(uid), JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadHeyTamiSettingsFromCloud(uid: string): Promise<HeyTamiSettings | null> {
  if (!uid) return null;
  try {
    const ref = doc(db, 'users', uid, 'private_settings', 'hey_tami');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const settings = sanitizeSettings(snap.data());
    saveHeyTamiSettingsCache(uid, settings);
    return settings;
  } catch {
    return null;
  }
}

export async function saveHeyTamiSettingsToCloud(
  uid: string,
  settings: HeyTamiSettings
): Promise<boolean> {
  if (!uid) return false;
  saveHeyTamiSettingsCache(uid, settings);
  try {
    const ref = doc(db, 'users', uid, 'private_settings', 'hey_tami');
    await setDoc(ref, {
      enabled: settings.enabled,
      onlyMyVoice: settings.onlyMyVoice && Boolean(settings.profile),
      profile: settings.profile,
      preferences: settings.preferences.slice(0, 20),
      updatedAtMs: settings.updatedAtMs || Date.now(),
    });
    return true;
  } catch {
    return false;
  }
}
