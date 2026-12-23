import { auth } from '@/src/lib/firebase/config';

export interface SfuPublishedTrack {
  trackName: string;
  kind: 'audio' | 'video';
  mid?: string;
}

export interface SfuTracksAnnouncement {
  callId: string;
  fromUid: string;
  provider: 'cloudflare_realtime';
  sessionId: string;
  tracks: SfuPublishedTrack[];
}

interface SfuApiResult<T = any> {
  ok: boolean;
  data?: T;
  error?: string;
  status?: number;
}

const SFU_FETCH_TIMEOUT_MS = 7_500;
const SFU_CONFIG_CACHE_TTL_MS = 20_000;

let cachedSfuConfig: { enabled: boolean; provider: string | null; fetchedAtMs: number } | null =
  null;

async function postSfuAction<T = any>(
  action: 'sfu-session' | 'sfu-tracks-new' | 'sfu-renegotiate' | 'sfu-tracks-close',
  body: Record<string, unknown>
): Promise<SfuApiResult<T>> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, error: 'AUTH_REQUIRED', status: 401 };
  }

  let idToken = '';
  try {
    idToken = await user.getIdToken();
  } catch {
    return { ok: false, error: 'AUTH_REQUIRED', status: 401 };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), SFU_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`/api/calls?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || data?.ok === false) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `HTTP_${res.status}`,
        status: res.status,
      };
    }
    return { ok: true, data: data as T, status: res.status };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'SFU_TIMEOUT' : 'SFU_NETWORK_ERROR',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchSfuConfig(): Promise<{ enabled: boolean; provider: string | null }> {
  const now = Date.now();
  if (cachedSfuConfig && now - cachedSfuConfig.fetchedAtMs < SFU_CONFIG_CACHE_TTL_MS) {
    return { enabled: cachedSfuConfig.enabled, provider: cachedSfuConfig.provider };
  }

  const user = auth.currentUser;
  if (!user) {
    return { enabled: false, provider: null };
  }

  try {
    const idToken = await user.getIdToken();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2800);
    const res = await fetch('/api/calls?action=sfu-config', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { enabled: false, provider: null };
    }
    const data = (await res.json().catch(() => null)) as any;
    const enabled = Boolean(data?.enabled);
    const provider = typeof data?.provider === 'string' ? data.provider : null;
    cachedSfuConfig = { enabled, provider, fetchedAtMs: Date.now() };
    return { enabled, provider };
  } catch {
    return { enabled: false, provider: null };
  }
}

export function resetSfuConfigCache(): void {
  cachedSfuConfig = null;
}

/**
 * Serialized client controller for Cloudflare Realtime SFU (Calls).
 * Runs all track push, pull, close, and renegotiation mutations sequentially
 * per Cloudflare's session ordering requirement.
 */
export class CloudflareRealtimeSession {
  private readonly callId: string;
  private readonly pc: RTCPeerConnection;
  private readonly applyLocalSdp: (desc: RTCSessionDescriptionInit) => Promise<void>;
  private readonly preferCodecs: () => void;

  private sessionId: string | null = null;
  private queue: Promise<void> = Promise.resolve();
  private pushedTrackByKind = new Map<'audio' | 'video', { trackName: string; mid: string }>();
  private pulledTrackKeys = new Set<string>();
  private destroyed = false;

  constructor(params: {
    callId: string;
    pc: RTCPeerConnection;
    applyLocalSdp: (desc: RTCSessionDescriptionInit) => Promise<void>;
    preferCodecs: () => void;
  }) {
    this.callId = params.callId;
    this.pc = params.pc;
    this.applyLocalSdp = params.applyLocalSdp;
    this.preferCodecs = params.preferCodecs;
  }

  getSessionId(): string | null {
    return this.sessionId;
  }

  getPublishedTracks(): SfuPublishedTrack[] {
    const out: SfuPublishedTrack[] = [];
    for (const [kind, info] of this.pushedTrackByKind.entries()) {
      out.push({ kind, trackName: info.trackName, mid: info.mid });
    }
    return out;
  }

  hasPushedKind(kind: 'audio' | 'video'): boolean {
    return this.pushedTrackByKind.has(kind);
  }

  getPushedTransceiver(kind: 'audio' | 'video'): RTCRtpTransceiver | null {
    const info = this.pushedTrackByKind.get(kind);
    if (!info) return null;
    return (
      this.pc
        .getTransceivers()
        .find((tr) => tr.mid === info.mid && tr.sender?.track?.kind === kind) ||
      this.pc.getTransceivers().find((tr) => tr.mid === info.mid) ||
      null
    );
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async initSession(): Promise<{ ok: true; sessionId: string } | { ok: false; error: string }> {
    const res = await postSfuAction<{ sessionId: string }>('sfu-session', {
      callId: this.callId,
    });
    if (!res.ok || !res.data?.sessionId) {
      return { ok: false, error: res.error || 'SFU_SESSION_FAILED' };
    }
    this.sessionId = res.data.sessionId;
    return { ok: true, sessionId: this.sessionId };
  }

  pushTracks(tracks: MediaStreamTrack[]): Promise<SfuPublishedTrack[]> {
    return this.enqueue(async () => {
      if (this.destroyed || !this.sessionId || tracks.length === 0) return [];
      const newTransceivers: Array<{
        transceiver: RTCRtpTransceiver;
        track: MediaStreamTrack;
        trackName: string;
        kind: 'audio' | 'video';
      }> = [];

      for (const track of tracks) {
        if (track.kind !== 'audio' && track.kind !== 'video') continue;
        if (track.readyState !== 'live') continue;
        if (this.pushedTrackByKind.has(track.kind)) continue;

        const transceiver = this.pc.addTransceiver(track, {
          direction: 'sendonly',
        });
        const suffix = (track.id || Math.random().toString(36).slice(2, 10))
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 14);
        const trackName = `tami-${track.kind}-${suffix || Date.now().toString(36)}`;
        newTransceivers.push({
          transceiver,
          track,
          trackName,
          kind: track.kind,
        });
      }

      if (newTransceivers.length === 0) return [];

      this.preferCodecs();
      const offer = await this.pc.createOffer();
      if (this.destroyed) return [];
      await this.applyLocalSdp(offer);

      const localDesc = this.pc.localDescription;
      if (!localDesc?.sdp) {
        throw new Error('MISSING_LOCAL_SDP');
      }

      const trackPayload = newTransceivers
        .map((item) => {
          const mid = item.transceiver.mid || '';
          if (!mid) return null;
          return {
            location: 'local' as const,
            mid,
            trackName: item.trackName,
          };
        })
        .filter((x): x is { location: 'local'; mid: string; trackName: string } => x !== null);

      if (trackPayload.length === 0) return [];

      const res = await postSfuAction<{
        sessionDescription?: RTCSessionDescriptionInit;
        tracks?: Array<{ mid?: string; trackName?: string; errorCode?: string }>;
      }>('sfu-tracks-new', {
        callId: this.callId,
        sessionId: this.sessionId,
        sessionDescription: {
          type: localDesc.type,
          sdp: localDesc.sdp,
        },
        tracks: trackPayload,
      });

      if (!res.ok || !res.data?.sessionDescription?.sdp) {
        throw new Error(res.error || 'SFU_PUSH_TRACKS_FAILED');
      }

      await this.pc.setRemoteDescription(
        new RTCSessionDescription(res.data.sessionDescription)
      );

      const published: SfuPublishedTrack[] = [];
      for (const item of newTransceivers) {
        const mid = item.transceiver.mid || '';
        if (!mid) continue;
        const failedEntry = res.data.tracks?.find(
          (t) => t.mid === mid && Boolean(t.errorCode)
        );
        if (failedEntry) continue;
        this.pushedTrackByKind.set(item.kind, { trackName: item.trackName, mid });
        published.push({ kind: item.kind, trackName: item.trackName, mid });
      }
      return published;
    });
  }

  pullRemoteTracks(remoteSessionId: string, tracks: SfuPublishedTrack[]): Promise<boolean> {
    return this.enqueue(async () => {
      if (this.destroyed || !this.sessionId || !remoteSessionId || tracks.length === 0) {
        return false;
      }

      const toPull = tracks.filter((t) => {
        const key = `${remoteSessionId}:${t.trackName}`;
        if (this.pulledTrackKeys.has(key)) return false;
        return Boolean(t.trackName);
      });

      if (toPull.length === 0) return false;

      const res = await postSfuAction<{
        requiresImmediateRenegotiation?: boolean;
        sessionDescription?: RTCSessionDescriptionInit;
      }>('sfu-tracks-new', {
        callId: this.callId,
        sessionId: this.sessionId,
        tracks: toPull.map((t) => ({
          location: 'remote',
          sessionId: remoteSessionId,
          trackName: t.trackName,
        })),
      });

      if (!res.ok) {
        return false;
      }

      for (const t of toPull) {
        this.pulledTrackKeys.add(`${remoteSessionId}:${t.trackName}`);
      }

      if (res.data?.requiresImmediateRenegotiation && res.data.sessionDescription?.sdp) {
        await this.pc.setRemoteDescription(
          new RTCSessionDescription(res.data.sessionDescription)
        );
        const answer = await this.pc.createAnswer();
        if (this.destroyed) return true;
        await this.applyLocalSdp(answer);
        const localDesc = this.pc.localDescription;
        if (localDesc?.sdp) {
          await postSfuAction('sfu-renegotiate', {
            callId: this.callId,
            sessionId: this.sessionId,
            sessionDescription: {
              type: 'answer',
              sdp: localDesc.sdp,
            },
          });
        }
      }

      return true;
    });
  }

  destroy(): void {
    this.destroyed = true;
    const sessionId = this.sessionId;
    const mids = Array.from(this.pushedTrackByKind.values()).map((v) => ({ mid: v.mid }));
    this.pushedTrackByKind.clear();
    this.pulledTrackKeys.clear();
    if (sessionId && mids.length > 0) {
      void postSfuAction('sfu-tracks-close', {
        callId: this.callId,
        sessionId,
        tracks: mids,
        force: true,
      }).catch(() => {});
    }
  }
}
