import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '@/src/lib/firebase/config';
import { callSignalingClient } from '@/src/lib/call/signalingClient';
import {
  isResolutionHd,
  type CallNetworkHealth,
  type NetworkEvaluationResult,
} from '@/src/lib/call/networkMonitor';
import {
  CloudflareRealtimeSession,
  fetchSfuConfig,
  type SfuPublishedTrack,
} from '@/src/lib/call/cloudflareRealtimeClient';

export type WebRtcRouteKind =
  | 'checking'
  | 'p2p_host'
  | 'p2p_srflx'
  | 'turn_relay'
  | 'cloudflare_sfu';
export type AdaptiveVideoTier = 'hd' | 'sd' | 'low';

export interface AdaptiveVideoTierProfile {
  tier: AdaptiveVideoTier;
  maxBitrateBps: number;
  maxFramerate: number;
  scaleResolutionDownBy: number;
}

export interface WebRtcStatsDeltaSnapshot {
  prevInBytes: number;
  prevOutBytes: number;
  prevPacketsLost: number;
  prevPacketsReceived: number;
  prevTimestampMs: number;
}

export const VIDEO_CALL_CONSTRAINTS = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30, max: 30 },
} as const;

export const SFU_VIDEO_CALL_CONSTRAINTS = {
  width: { ideal: 1920, max: 1920 },
  height: { ideal: 1080, max: 1080 },
  frameRate: { ideal: 30, max: 60 },
} as const;

export function buildAdaptiveVideoTierProfile(
  tier: AdaptiveVideoTier,
  highSpeedSfu = false
): AdaptiveVideoTierProfile {
  switch (tier) {
    case 'hd':
      return {
        tier: 'hd',
        maxBitrateBps: highSpeedSfu ? 4_000_000 : 2_800_000,
        maxFramerate: highSpeedSfu ? 60 : 30,
        scaleResolutionDownBy: 1,
      };
    case 'sd':
      return {
        tier: 'sd',
        maxBitrateBps: highSpeedSfu ? 1_600_000 : 1_200_000,
        maxFramerate: 30,
        scaleResolutionDownBy: 1.5,
      };
    case 'low':
    default:
      return {
        tier: 'low',
        maxBitrateBps: 450_000,
        maxFramerate: 15,
        scaleResolutionDownBy: 2,
      };
  }
}

export function selectAdaptiveVideoTier(params: {
  rttMs: number;
  packetLossPct: number;
  jitterMs: number;
  currentTier?: AdaptiveVideoTier;
}): AdaptiveVideoTierProfile {
  const { rttMs, packetLossPct, jitterMs, currentTier = 'hd' } = params;
  if (packetLossPct >= 7 || rttMs >= 450 || jitterMs >= 80) {
    return buildAdaptiveVideoTierProfile('low');
  }
  if (packetLossPct >= 3 || rttMs >= 260 || jitterMs >= 45) {
    return buildAdaptiveVideoTierProfile('sd');
  }
  if (currentTier === 'low' && (packetLossPct > 1.8 || rttMs > 200)) {
    return buildAdaptiveVideoTierProfile('sd');
  }
  return buildAdaptiveVideoTierProfile('hd');
}

export function tuneCallSdp(sdp: string): string {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const lineSep = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r?\n/);

  const opusPayloadTypes = new Set<string>();
  const videoPayloadTypes = new Set<string>();
  let inVideoSection = false;
  let inAudioSection = false;

  for (const line of lines) {
    if (line.startsWith('m=audio ')) {
      inAudioSection = true;
      inVideoSection = false;
      continue;
    }
    if (line.startsWith('m=video ')) {
      inAudioSection = false;
      inVideoSection = true;
      continue;
    }
    if (line.startsWith('m=')) {
      inAudioSection = false;
      inVideoSection = false;
      continue;
    }
    if (inAudioSection && line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+opus\/48000/i.exec(line);
      if (m?.[1]) opusPayloadTypes.add(m[1]);
    }
    if (inVideoSection && line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+(VP8|VP9|H264|AV1)\/90000/i.exec(line);
      if (m?.[1]) videoPayloadTypes.add(m[1]);
    }
  }

  const output: string[] = [];
  const seenFmtp = new Set<string>();

  for (const line of lines) {
    if (line.startsWith('a=fmtp:')) {
      const m = /^a=fmtp:(\d+)\s+(.*)$/.exec(line);
      if (m) {
        const pt = m[1];
        const paramsStr = m[2];
        seenFmtp.add(pt);
        if (opusPayloadTypes.has(pt)) {
          let updated = paramsStr;
          const desiredOpus: Record<string, string> = {
            stereo: '0',
            'sprop-stereo': '0',
            useinbandfec: '1',
            usedtx: '0',
            maxaveragebitrate: '48000',
          };
          for (const [k, v] of Object.entries(desiredOpus)) {
            const re = new RegExp(`(?:^|;\\s*)${k}=[^;]*`, 'i');
            if (re.test(updated)) {
              updated = updated.replace(re, (match) =>
                match.startsWith(';') ? `;${k}=${v}` : `${k}=${v}`
              );
            } else {
              updated = updated ? `${updated};${k}=${v}` : `${k}=${v}`;
            }
          }
          output.push(`a=fmtp:${pt} ${updated}`);
          continue;
        }
        if (videoPayloadTypes.has(pt)) {
          let updated = paramsStr;
          const desiredVideo: Record<string, string> = {
            'x-google-min-bitrate': '350',
            'x-google-start-bitrate': '1200',
            'x-google-max-bitrate': '2800',
          };
          for (const [k, v] of Object.entries(desiredVideo)) {
            const re = new RegExp(`(?:^|;\\s*)${k}=[^;]*`, 'i');
            if (re.test(updated)) {
              updated = updated.replace(re, (match) =>
                match.startsWith(';') ? `;${k}=${v}` : `${k}=${v}`
              );
            } else {
              updated = updated ? `${updated};${k}=${v}` : `${k}=${v}`;
            }
          }
          output.push(`a=fmtp:${pt} ${updated}`);
          continue;
        }
      }
    }
    output.push(line);

    if (line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+(VP8|VP9|H264|AV1)\/90000/i.exec(line);
      if (m?.[1] && !seenFmtp.has(m[1]) && !lines.some((l) => l.startsWith(`a=fmtp:${m[1]} `))) {
        seenFmtp.add(m[1]);
        output.push(
          `a=fmtp:${m[1]} x-google-min-bitrate=350;x-google-start-bitrate=1200;x-google-max-bitrate=2800`
        );
      }
    }
  }

  return output.join(lineSep);
}

/**
 * High-speed SDP tuning specifically for Cloudflare Realtime SFU edge connections.
 * Targets 64kbps studio-clarity Opus voice (10ms low packetization delay + FEC)
 * and fast Full HD video ramp-up (2.2 Mbps start, 4.5 Mbps peak).
 */
export function tuneSfuCallSdp(sdp: string): string {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const lineSep = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r?\n/);

  const opusPayloadTypes = new Set<string>();
  const videoPayloadTypes = new Set<string>();
  let inVideoSection = false;
  let inAudioSection = false;

  for (const line of lines) {
    if (line.startsWith('m=audio ')) {
      inAudioSection = true;
      inVideoSection = false;
      continue;
    }
    if (line.startsWith('m=video ')) {
      inAudioSection = false;
      inVideoSection = true;
      continue;
    }
    if (line.startsWith('m=')) {
      inAudioSection = false;
      inVideoSection = false;
      continue;
    }
    if (inAudioSection && line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+opus\/48000/i.exec(line);
      if (m?.[1]) opusPayloadTypes.add(m[1]);
    }
    if (inVideoSection && line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+(VP8|VP9|H264|AV1)\/90000/i.exec(line);
      if (m?.[1]) videoPayloadTypes.add(m[1]);
    }
  }

  const output: string[] = [];
  const seenFmtp = new Set<string>();

  for (const line of lines) {
    if (line.startsWith('a=fmtp:')) {
      const m = /^a=fmtp:(\d+)\s+(.*)$/.exec(line);
      if (m) {
        const pt = m[1];
        const paramsStr = m[2];
        seenFmtp.add(pt);
        if (opusPayloadTypes.has(pt)) {
          let updated = paramsStr;
          const desiredOpus: Record<string, string> = {
            stereo: '0',
            'sprop-stereo': '0',
            minptime: '10',
            useinbandfec: '1',
            usedtx: '0',
            maxplaybackrate: '48000',
            maxaveragebitrate: '64000',
          };
          for (const [k, v] of Object.entries(desiredOpus)) {
            const re = new RegExp(`(?:^|;\\s*)${k}=[^;]*`, 'i');
            if (re.test(updated)) {
              updated = updated.replace(re, (match) =>
                match.startsWith(';') ? `;${k}=${v}` : `${k}=${v}`
              );
            } else {
              updated = updated ? `${updated};${k}=${v}` : `${k}=${v}`;
            }
          }
          output.push(`a=fmtp:${pt} ${updated}`);
          continue;
        }
        if (videoPayloadTypes.has(pt)) {
          let updated = paramsStr;
          const desiredVideo: Record<string, string> = {
            'x-google-min-bitrate': '500',
            'x-google-start-bitrate': '2200',
            'x-google-max-bitrate': '4500',
          };
          for (const [k, v] of Object.entries(desiredVideo)) {
            const re = new RegExp(`(?:^|;\\s*)${k}=[^;]*`, 'i');
            if (re.test(updated)) {
              updated = updated.replace(re, (match) =>
                match.startsWith(';') ? `;${k}=${v}` : `${k}=${v}`
              );
            } else {
              updated = updated ? `${updated};${k}=${v}` : `${k}=${v}`;
            }
          }
          output.push(`a=fmtp:${pt} ${updated}`);
          continue;
        }
      }
    }
    output.push(line);

    if (line.startsWith('a=rtpmap:')) {
      const m = /^a=rtpmap:(\d+)\s+(VP8|VP9|H264|AV1)\/90000/i.exec(line);
      if (m?.[1] && !seenFmtp.has(m[1]) && !lines.some((l) => l.startsWith(`a=fmtp:${m[1]} `))) {
        seenFmtp.add(m[1]);
        output.push(
          `a=fmtp:${m[1]} x-google-min-bitrate=500;x-google-start-bitrate=2200;x-google-max-bitrate=4500`
        );
      }
    }
  }

  return output.join(lineSep);
}

export function computeWebRtcStatsSnapshot(
  stats: Iterable<any>,
  prev: WebRtcStatsDeltaSnapshot,
  nowMs = Date.now()
): {
  next: WebRtcStatsDeltaSnapshot;
  route: WebRtcRouteKind;
  sample: {
    rttMs: number;
    jitterMs: number;
    packetLossPct: number;
    sendKbps: number;
    recvKbps: number;
    bitrateKbps: number;
    width?: number;
    height?: number;
    fps?: number;
    codec?: string;
    isHdVerified: boolean;
  };
} {
  let rttMs = 0;
  let jitterMs = 0;
  let route: WebRtcRouteKind = 'checking';
  let inBytesTotal = 0;
  let outBytesTotal = 0;
  let packetsLostTotal = 0;
  let packetsReceivedTotal = 0;
  let videoWidth = 0;
  let videoHeight = 0;
  let videoFps = 0;
  let videoCodec: string | undefined;

  let selectedPairId: string | null = null;
  const candidateTypes = new Map<string, string>();
  const codecMap = new Map<string, string>();
  const reports: any[] = Array.from(stats);

  for (const report of reports) {
    if (report.type === 'transport' && report.selectedCandidatePairId) {
      selectedPairId = report.selectedCandidatePairId;
    }
    if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
      candidateTypes.set(report.id, report.candidateType || '');
    }
    if (report.type === 'codec' && report.id && typeof report.mimeType === 'string') {
      codecMap.set(report.id, report.mimeType.replace(/^video\/|^audio\//i, '').toUpperCase());
    }
  }

  for (const report of reports) {
    if (
      report.type === 'candidate-pair' &&
      (report.id === selectedPairId || report.nominated || report.state === 'succeeded')
    ) {
      if (typeof report.currentRoundTripTime === 'number') {
        rttMs = Math.max(rttMs, Math.round(report.currentRoundTripTime * 1000));
      }
      const localType = candidateTypes.get(report.localCandidateId) || '';
      const remoteType = candidateTypes.get(report.remoteCandidateId) || '';
      if (localType === 'relay' || remoteType === 'relay') {
        route = 'turn_relay';
      } else if (localType === 'srflx' || remoteType === 'srflx' || localType === 'prflx') {
        route = 'p2p_srflx';
      } else if (localType === 'host') {
        route = 'p2p_host';
      }
    } else if (report.type === 'remote-inbound-rtp') {
      if (typeof report.roundTripTime === 'number') {
        rttMs = Math.max(rttMs, Math.round(report.roundTripTime * 1000));
      }
      if (typeof report.jitter === 'number') {
        jitterMs = Math.max(jitterMs, Math.round(report.jitter * 1000));
      }
    } else if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.kind === 'video')) {
      if (typeof report.jitter === 'number') {
        jitterMs = Math.max(jitterMs, Math.round(report.jitter * 1000));
      }
      packetsLostTotal += typeof report.packetsLost === 'number' ? report.packetsLost : 0;
      packetsReceivedTotal += typeof report.packetsReceived === 'number' ? report.packetsReceived : 0;
      inBytesTotal += typeof report.bytesReceived === 'number' ? report.bytesReceived : 0;
      if (report.kind === 'video') {
        if (typeof report.frameWidth === 'number' && typeof report.frameHeight === 'number') {
          if (report.frameHeight >= videoHeight) {
            videoWidth = report.frameWidth;
            videoHeight = report.frameHeight;
          }
        }
        if (typeof report.framesPerSecond === 'number' && report.framesPerSecond > 0) {
          videoFps = Math.max(videoFps, Math.round(report.framesPerSecond));
        }
        if (report.codecId && codecMap.has(report.codecId)) {
          videoCodec = codecMap.get(report.codecId);
        }
      }
    } else if (report.type === 'outbound-rtp' && (report.kind === 'audio' || report.kind === 'video')) {
      outBytesTotal += typeof report.bytesSent === 'number' ? report.bytesSent : 0;
      if (report.kind === 'video') {
        if (videoHeight === 0 && typeof report.frameWidth === 'number' && typeof report.frameHeight === 'number') {
          videoWidth = report.frameWidth;
          videoHeight = report.frameHeight;
        }
        if (videoFps === 0 && typeof report.framesPerSecond === 'number' && report.framesPerSecond > 0) {
          videoFps = Math.max(videoFps, Math.round(report.framesPerSecond));
        }
        if (!videoCodec && report.codecId && codecMap.has(report.codecId)) {
          videoCodec = codecMap.get(report.codecId);
        }
      }
    }
  }

  const deltaSec = prev.prevTimestampMs > 0 ? Math.max(0.2, (nowMs - prev.prevTimestampMs) / 1000) : 0;
  const deltaInBytes = prev.prevTimestampMs > 0 ? Math.max(0, inBytesTotal - prev.prevInBytes) : 0;
  const deltaOutBytes = prev.prevTimestampMs > 0 ? Math.max(0, outBytesTotal - prev.prevOutBytes) : 0;
  const sendKbps = deltaSec > 0 ? Math.round((deltaOutBytes * 8) / deltaSec / 1000) : 0;
  const recvKbps = deltaSec > 0 ? Math.round((deltaInBytes * 8) / deltaSec / 1000) : 0;

  const deltaLost = Math.max(0, packetsLostTotal - prev.prevPacketsLost);
  const deltaRec = Math.max(0, packetsReceivedTotal - prev.prevPacketsReceived);
  const totalDelta = deltaLost + deltaRec;
  const packetLossPct = totalDelta > 0 ? Math.round((deltaLost / totalDelta) * 1000) / 10 : 0;

  return {
    next: {
      prevInBytes: inBytesTotal,
      prevOutBytes: outBytesTotal,
      prevPacketsLost: packetsLostTotal,
      prevPacketsReceived: packetsReceivedTotal,
      prevTimestampMs: nowMs,
    },
    route,
    sample: {
      rttMs,
      jitterMs,
      packetLossPct,
      sendKbps,
      recvKbps,
      bitrateKbps: sendKbps + recvKbps,
      width: videoWidth > 0 ? videoWidth : undefined,
      height: videoHeight > 0 ? videoHeight : undefined,
      fps: videoFps > 0 ? videoFps : undefined,
      codec: videoCodec,
      isHdVerified: isResolutionHd(videoWidth, videoHeight),
    },
  };
}

export interface WebRtcSessionCallbacks {
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onIceConnectionStateChange: (state: RTCIceConnectionState) => void;
  onLocalStream: (stream: MediaStream) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onRemoteTrackMuteChange?: (hasLiveVideo: boolean) => void;
  onPeerMediaState?: (state: { micMuted: boolean; camOff: boolean; screenSharing?: boolean }) => void;
  onNetworkMetrics: (result: NetworkEvaluationResult, route: WebRtcRouteKind) => void;
  onError: (message: string, fatal: boolean) => void;
}

const DEFAULT_FALLBACK_ICE: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
      'stun:stun.relay.metered.ca:80',
      'stun:stun.nextcloud.com:443',
      'stun:stun.voip.blackberry.com:3478',
    ],
  },
];

export async function fetchCallIceConfig(callId: string): Promise<{
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
  forceRelay: boolean;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { iceServers: DEFAULT_FALLBACK_ICE, turnConfigured: false, forceRelay: false };
  }
  try {
    const idToken = await user.getIdToken();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `/api/calls?action=ice-config&callId=${encodeURIComponent(callId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller.signal,
        cache: 'no-store',
      }
    );
    window.clearTimeout(timer);
    if (!res.ok) {
      return { iceServers: DEFAULT_FALLBACK_ICE, turnConfigured: false, forceRelay: false };
    }
    const data = (await res.json().catch(() => null)) as any;
    const iceServers = Array.isArray(data?.iceServers) && data.iceServers.length > 0
      ? (data.iceServers as RTCIceServer[])
      : DEFAULT_FALLBACK_ICE;
    return {
      iceServers,
      turnConfigured: Boolean(data?.turnConfigured),
      forceRelay: Boolean(data?.forceRelay),
    };
  } catch {
    return { iceServers: DEFAULT_FALLBACK_ICE, turnConfigured: false, forceRelay: false };
  }
}

export class WebRtcCallSession {
  private readonly callId: string;
  private readonly localUid: string;
  private readonly peerUid: string;
  private readonly polite: boolean;
  private readonly callbacks: WebRtcSessionCallbacks;

  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream = new MediaStream();
  private remoteStream: MediaStream = new MediaStream();
  private makingOffer = false;
  private ignoreOffer = false;
  private isSettingRemoteAnswerPending = false;
  private negotiationQueued = false;
  private initialMediaReady = false;
  private bufferedRemoteOffers: RTCSessionDescriptionInit[] = [];
  private destroyed = false;
  private iceRestartCount = 0;
  private iceRestartTimer: number | null = null;
  private iceCheckStallTimer: number | null = null;
  private statsTimer: number | null = null;
  private statsDeltaSnapshot: WebRtcStatsDeltaSnapshot = {
    prevInBytes: 0,
    prevOutBytes: 0,
    prevPacketsLost: 0,
    prevPacketsReceived: 0,
    prevTimestampMs: 0,
  };
  private currentVideoTier: AdaptiveVideoTier = 'hd';

  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private processedSignalKeys = new Set<string>();
  private processedFirestoreSignalIds = new Set<string>();
  private socketUnsubs: Array<() => void> = [];
  private firestoreSignalUnsub: Unsubscribe | null = null;
  private sessionStartMs = Date.now();
  private currentFacingMode: 'user' | 'environment' = 'user';
  private screenStream: MediaStream | null = null;
  private turnConfigured = false;
  private iceServers: RTCIceServer[] = DEFAULT_FALLBACK_ICE;
  private switchedToRelayFallback = false;
  private cfSfu: CloudflareRealtimeSession | null = null;
  private sfuActive = false;
  private bufferedRemoteSfuAnnouncements: Array<{
    sessionId: string;
    tracks: SfuPublishedTrack[];
  }> = [];
  private processedSfuAnnouncementKeys = new Set<string>();

  constructor(params: {
    callId: string;
    localUid: string;
    peerUid: string;
    isCaller: boolean;
    facingMode?: 'user' | 'environment';
    callbacks: WebRtcSessionCallbacks;
  }) {
    this.callId = params.callId;
    this.localUid = params.localUid;
    this.peerUid = params.peerUid;
    // Callee is polite, Caller is impolite (standard Perfect Negotiation pattern)
    this.polite = !params.isCaller;
    this.currentFacingMode = params.facingMode || 'user';
    this.callbacks = params.callbacks;
  }

  getLocalStream(): MediaStream {
    return this.localStream;
  }

  getRemoteStream(): MediaStream {
    return this.remoteStream;
  }

  isTurnConfigured(): boolean {
    return this.turnConfigured;
  }

  async start(options: {
    initialVideo: boolean;
    initialMicMuted?: boolean;
    existingPreviewStream?: MediaStream | null;
  }): Promise<void> {
    if (this.destroyed) return;
    this.sessionStartMs = Date.now();
    this.initialMediaReady = false;

    if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      this.callbacks.onError('Trình duyệt trên thiết bị này không hỗ trợ WebRTC.', true);
      return;
    }

    const [{ iceServers, turnConfigured, forceRelay }, sfuConfig] = await Promise.all([
      fetchCallIceConfig(this.callId),
      fetchSfuConfig(),
      callSignalingClient.joinCall(this.callId),
    ]);
    this.turnConfigured = turnConfigured;
    this.iceServers = iceServers;
    this.switchedToRelayFallback = Boolean(forceRelay && turnConfigured);

    if (this.destroyed) return;

    const pc = new RTCPeerConnection({
      iceServers,
      iceTransportPolicy: !sfuConfig.enabled && forceRelay && turnConfigured ? 'relay' : 'all',
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
      iceCandidatePoolSize: sfuConfig.enabled ? 10 : 8,
    });
    this.pc = pc;

    pc.ontrack = (event) => {
      if (this.destroyed) return;
      const incomingTrack = event.track;
      if (!this.remoteStream.getTracks().some((t) => t.id === incomingTrack.id)) {
        this.remoteStream.addTrack(incomingTrack);
      }
      const notifyRemoteUpdate = () => {
        if (this.destroyed) return;
        this.callbacks.onRemoteStream(new MediaStream(this.remoteStream.getTracks()));
        this.callbacks.onRemoteTrackMuteChange?.(this.hasLiveRemoteVideo());
      };
      incomingTrack.onunmute = notifyRemoteUpdate;
      incomingTrack.onmute = () => {
        this.callbacks.onRemoteTrackMuteChange?.(this.hasLiveRemoteVideo());
      };
      incomingTrack.onended = () => {
        this.callbacks.onRemoteTrackMuteChange?.(this.hasLiveRemoteVideo());
      };
      notifyRemoteUpdate();
    };

    pc.onsignalingstatechange = () => {
      if (this.destroyed || this.sfuActive) return;
      if (pc.signalingState === 'stable' && this.negotiationQueued && !this.makingOffer) {
        this.negotiationQueued = false;
        void this.negotiateOffer(false);
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!this.initialMediaReady || this.sfuActive) return;
      await this.negotiateOffer(false);
    };

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.destroyed || this.sfuActive) return;
      const candidateInit = candidate.toJSON();
      void this.sendSignal('ice-candidate', { candidate: candidateInit });
    };

    pc.oniceconnectionstatechange = () => {
      if (this.destroyed) return;
      const state = pc.iceConnectionState;
      this.callbacks.onIceConnectionStateChange(state);

      if (state === 'checking') {
        if (!this.sfuActive) this.scheduleIceCheckStallWatch();
      } else if (state === 'disconnected' || state === 'failed') {
        this.clearIceCheckStallWatch();
        if (!this.sfuActive) {
          this.scheduleIceRestart(state === 'failed' ? 600 : 2500);
        }
      } else if (state === 'connected' || state === 'completed') {
        this.clearIceCheckStallWatch();
        this.clearIceRestartTimer();
        this.iceRestartCount = 0;
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed) return;
      const state = pc.connectionState;
      this.callbacks.onConnectionStateChange(state);
      if (state === 'failed' && !this.sfuActive && this.iceRestartCount >= 6) {
        this.callbacks.onError(
          this.turnConfigured
            ? 'Kết nối WebRTC bị gián đoạn do mạng hoặc tường lửa không ổn định.'
            : 'Không thể kết nối trực tiếp giữa hai mạng (thiếu máy chủ TURN relay cho 4G/NAT khắt khe).',
          true
        );
      }
    };

    // Bind signaling listeners BEFORE awaiting getUserMedia so early offers/ICE/SFU announcements are captured and buffered
    this.bindSignalingListeners();
    this.startStatsPolling();

    // Acquire microphone + optional camera (prefer Full HD 1080p when Cloudflare Realtime SFU is active)
    await this.acquireInitialMedia({
      ...options,
      preferFullHd: sfuConfig.enabled,
    });
    if (this.destroyed) {
      options.existingPreviewStream?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      return;
    }

    for (const track of this.localStream.getTracks()) {
      if (track.kind === 'video' && 'contentHint' in track) {
        try {
          track.contentHint = 'motion';
        } catch {}
      }
    }

    // Attempt Cloudflare Realtime SFU first when configured on server; falls back seamlessly to P2P/TURN on error
    if (sfuConfig.enabled) {
      try {
        const sfu = new CloudflareRealtimeSession({
          callId: this.callId,
          pc,
          applyLocalSdp: (desc) => this.applyLocalSdpSafely(pc, desc, true),
          preferCodecs: () => this.preferVideoCodecs(),
        });
        const initRes = await sfu.initSession();
        if (this.destroyed) {
          sfu.destroy();
          return;
        }
        if (initRes.ok) {
          this.cfSfu = sfu;
          this.sfuActive = true;
          this.initialMediaReady = true;

          const published = await sfu.pushTracks(this.localStream.getTracks());
          void this.applyVideoEncodingProfile(buildAdaptiveVideoTierProfile('hd', true));
          if (published.length > 0) {
            this.announceSfuTracks(initRes.sessionId, published);
          }

          if (this.bufferedRemoteSfuAnnouncements.length > 0) {
            const pending = [...this.bufferedRemoteSfuAnnouncements];
            this.bufferedRemoteSfuAnnouncements = [];
            for (const ann of pending) {
              await sfu.pullRemoteTracks(ann.sessionId, ann.tracks);
            }
          }
          return;
        }
      } catch (err) {
        console.warn('[Cloudflare Realtime SFU Fallback -> WebRTC P2P]:', err);
        this.cfSfu?.destroy();
        this.cfSfu = null;
        this.sfuActive = false;
      }
    }

    for (const track of this.localStream.getTracks()) {
      pc.addTrack(track, this.localStream);
    }
    this.preferVideoCodecs();
    void this.applyVideoEncodingProfile(buildAdaptiveVideoTierProfile('hd', false));

    // Guarantee non-empty m= lines in SDP even when microphone or camera failed/missing
    if (this.localStream.getAudioTracks().length === 0) {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {}
    }
    if (options.initialVideo && this.localStream.getVideoTracks().length === 0) {
      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
      } catch {}
    }

    this.initialMediaReady = true;

    // Process any buffered offers received while getUserMedia permission prompt was open
    if (this.bufferedRemoteOffers.length > 0) {
      const latestOffer = this.bufferedRemoteOffers[this.bufferedRemoteOffers.length - 1];
      this.bufferedRemoteOffers = [];
      if (latestOffer) {
        await this.handleRemoteDescription(latestOffer);
      }
    } else if (!this.polite && !this.makingOffer && pc.signalingState === 'stable') {
      await this.negotiateOffer(false);
    }
  }

  private hasLiveRemoteVideo(): boolean {
    return this.remoteStream
      .getVideoTracks()
      .some((t) => t.readyState === 'live' && t.enabled);
  }

  private async acquireInitialMedia(options: {
    initialVideo: boolean;
    initialMicMuted?: boolean;
    existingPreviewStream?: MediaStream | null;
    preferFullHd?: boolean;
  }): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      options.existingPreviewStream?.getTracks().forEach((t) => t.stop());
      this.callbacks.onError('Trình duyệt không hỗ trợ truy cập Micro/Camera.', true);
      return;
    }

    const activeVideoConstraints = options.preferFullHd
      ? SFU_VIDEO_CALL_CONSTRAINTS
      : VIDEO_CALL_CONSTRAINTS;

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    const previewVideoTracks =
      options.initialVideo && options.existingPreviewStream
        ? options.existingPreviewStream.getVideoTracks().filter((t) => t.readyState === 'live')
        : [];

    // Fast path: reuse already-acquired hardware camera preview track (prevents Windows webcam lock errors)
    if (previewVideoTracks.length > 0) {
      const combined = new MediaStream();
      previewVideoTracks.forEach((t) => combined.addTrack(t));
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        }).catch(() =>
          navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        );
        audioStream.getAudioTracks().forEach((t) => {
          if (options.initialMicMuted) t.enabled = false;
          combined.addTrack(t);
        });
      } catch (micErr: any) {
        this.callbacks.onError(
          micErr?.name === 'NotAllowedError'
            ? 'Bạn đã từ chối quyền Micro. Hãy cấp quyền Micro trong trình duyệt.'
            : 'Không tìm thấy hoặc không thể truy cập Micro thiết bị.',
          false
        );
      }
      this.localStream = combined;
      this.callbacks.onLocalStream(this.localStream);
      return;
    }

    // Release any stale non-live preview tracks cleanly before opening devices
    options.existingPreviewStream?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: options.initialVideo
          ? {
              facingMode: { ideal: this.currentFacingMode },
              width: activeVideoConstraints.width,
              height: activeVideoConstraints.height,
              frameRate: activeVideoConstraints.frameRate,
            }
          : false,
      });
      if (options.initialMicMuted) {
        stream.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      this.localStream = stream;
      this.callbacks.onLocalStream(this.localStream);
      return;
    } catch (err: any) {
      const errName = String(err?.name || '');
      // On Windows/USB webcams, NotReadableError/TrackStartError/AbortError/Overconstrained often recovers with simple {video:true} after brief settle
      if (
        options.initialVideo &&
        (errName === 'NotReadableError' ||
          errName === 'TrackStartError' ||
          errName === 'AbortError' ||
          errName === 'OverconstrainedError' ||
          errName === 'ConstraintNotSatisfiedError')
      ) {
        await new Promise((r) => window.setTimeout(r, 280));
        if (this.destroyed) return;
        try {
          const retryStream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: true,
          });
          if (options.initialMicMuted) {
            retryStream.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
          }
          this.localStream = retryStream;
          this.callbacks.onLocalStream(this.localStream);
          return;
        } catch {
          // Fall through to audio-only recovery
        }
      }

      // If video failed (e.g. camera denied/busy), retry audio-only so call continues cleanly
      if (options.initialVideo) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: false,
          }).catch(() =>
            navigator.mediaDevices.getUserMedia({ audio: true, video: false })
          );
          if (options.initialMicMuted) {
            audioOnly.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
          }
          this.localStream = audioOnly;
          this.callbacks.onLocalStream(this.localStream);
          this.callbacks.onError(
            err?.name === 'NotAllowedError'
              ? 'Không có quyền Camera — cuộc gọi vẫn tiếp tục bằng âm thanh.'
              : 'Không thể bật Camera, đang tiếp tục bằng âm thanh.',
            false
          );
          return;
        } catch (micErr: any) {
          this.callbacks.onError(
            micErr?.name === 'NotAllowedError'
              ? 'Bạn đã từ chối quyền Micro. Hãy cấp quyền Micro trong trình duyệt.'
              : 'Không tìm thấy hoặc không thể truy cập Micro thiết bị.',
            false
          );
          return;
        }
      }

      try {
        const basicAudio = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
        if (options.initialMicMuted) {
          basicAudio.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
        this.localStream = basicAudio;
        this.callbacks.onLocalStream(this.localStream);
        return;
      } catch {
        this.callbacks.onError(
          err?.name === 'NotAllowedError'
            ? 'Bạn đã từ chối quyền Micro. Hãy cấp quyền Micro trong trình duyệt.'
            : 'Không thể khởi tạo Micro thiết bị.',
          false
        );
      }
    }
  }

  private preferVideoCodecs() {
    const pc = this.pc;
    if (!pc) return;
    try {
      const capabilities =
        typeof RTCRtpReceiver !== 'undefined' && typeof RTCRtpReceiver.getCapabilities === 'function'
          ? RTCRtpReceiver.getCapabilities('video')
          : null;
      if (!capabilities?.codecs?.length) return;
      const priority = (mime: string) => {
        const lower = mime.toLowerCase();
        if (lower.includes('vp9')) return 0;
        if (lower.includes('h264')) return 1;
        if (lower.includes('vp8')) return 2;
        if (lower.includes('av1')) return 3;
        return 10;
      };
      const sortedCodecs = [...capabilities.codecs].sort(
        (a, b) => priority(a.mimeType) - priority(b.mimeType)
      );
      for (const transceiver of pc.getTransceivers()) {
        if (
          (transceiver.sender?.track?.kind === 'video' || transceiver.receiver?.track?.kind === 'video') &&
          typeof transceiver.setCodecPreferences === 'function'
        ) {
          transceiver.setCodecPreferences(sortedCodecs);
        }
      }
    } catch {
      // Codec preference tuning is best-effort per browser
    }
  }

  private async applyVideoEncodingProfile(profile: AdaptiveVideoTierProfile): Promise<void> {
    const pc = this.pc;
    if (!pc || this.destroyed) return;
    this.currentVideoTier = profile.tier;
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'video') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0] = {
          ...params.encodings[0],
          maxBitrate: profile.maxBitrateBps,
          maxFramerate: profile.maxFramerate,
          scaleResolutionDownBy: this.screenStream ? 1 : profile.scaleResolutionDownBy,
        };
        (params as any).degradationPreference = this.screenStream
          ? 'maintain-resolution'
          : 'maintain-framerate';
        await sender.setParameters(params);
      } catch {
        // Ignore if sender parameters cannot be updated on this platform
      }
    }
  }

  private async applyLocalSdpSafely(
    pc: RTCPeerConnection,
    desc: RTCSessionDescriptionInit,
    useSfuProfile = false
  ): Promise<void> {
    if (desc.sdp) {
      const tunedSdp = useSfuProfile ? tuneSfuCallSdp(desc.sdp) : tuneCallSdp(desc.sdp);
      try {
        await pc.setLocalDescription({ type: desc.type, sdp: tunedSdp });
        return;
      } catch {
        // Fall back to untuned browser-generated SDP if fmtp rewrite is rejected
      }
    }
    await pc.setLocalDescription(desc);
  }

  private announceSfuTracks(sessionId: string, tracks: SfuPublishedTrack[]) {
    const clean = tracks.map((t) => ({ trackName: t.trackName, kind: t.kind }));
    callSignalingClient.sendSfuTracks(this.callId, this.peerUid, sessionId, clean);
    void this.writeFirestoreSignal('renegotiate', {
      sfu: 'cloudflare_realtime',
      cfSessionId: sessionId,
      tracks: clean,
    });
  }

  private async handleRemoteSfuAnnouncement(
    sessionId: string,
    tracks: SfuPublishedTrack[]
  ): Promise<void> {
    if (!sessionId || !Array.isArray(tracks) || tracks.length === 0 || this.destroyed) return;
    const dedupeKey = `${sessionId}:${tracks
      .map((t) => t.trackName)
      .sort()
      .join(',')}`;
    if (this.processedSfuAnnouncementKeys.has(dedupeKey)) return;
    this.processedSfuAnnouncementKeys.add(dedupeKey);

    if (!this.cfSfu || !this.sfuActive) {
      this.bufferedRemoteSfuAnnouncements.push({ sessionId, tracks });
      return;
    }

    try {
      await this.cfSfu.pullRemoteTracks(sessionId, tracks);
    } catch (err) {
      console.warn('[Cloudflare Realtime SFU Pull Warning]:', err);
    }
  }

  private async negotiateOffer(iceRestart: boolean): Promise<void> {
    const pc = this.pc;
    if (!pc || this.destroyed) return;
    if (this.makingOffer || pc.signalingState !== 'stable') {
      this.negotiationQueued = true;
      return;
    }

    try {
      this.makingOffer = true;
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (this.destroyed || pc.signalingState !== 'stable') return;
      await this.applyLocalSdpSafely(pc, offer);
      if (pc.localDescription) {
        await this.sendSignal('offer', {
          sdp: pc.localDescription.toJSON(),
          renegotiate: iceRestart,
        });
      }
    } catch (err) {
      console.warn('[WebRTC Negotiate Offer Warning]:', err);
    } finally {
      this.makingOffer = false;
    }
  }

  private bindSignalingListeners() {
    this.socketUnsubs.push(
      callSignalingClient.on('webrtc:offer', (payload) => {
        if (payload.callId !== this.callId || payload.fromUid !== this.peerUid) return;
        void this.handleRemoteDescription(payload.sdp);
      }),
      callSignalingClient.on('webrtc:answer', (payload) => {
        if (payload.callId !== this.callId || payload.fromUid !== this.peerUid) return;
        void this.handleRemoteDescription(payload.sdp);
      }),
      callSignalingClient.on('webrtc:ice-candidate', (payload) => {
        if (payload.callId !== this.callId || payload.fromUid !== this.peerUid) return;
        void this.handleRemoteIceCandidate(payload.candidate);
      }),
      callSignalingClient.on('webrtc:sfu-tracks', (payload) => {
        if (payload.callId !== this.callId || payload.fromUid !== this.peerUid) return;
        void this.handleRemoteSfuAnnouncement(payload.sessionId, payload.tracks);
      }),
      callSignalingClient.on('call:media-state', (payload) => {
        if (payload.callId !== this.callId || payload.fromUid !== this.peerUid) return;
        this.callbacks.onPeerMediaState?.({
          micMuted: Boolean(payload.micMuted),
          camOff: Boolean(payload.camOff),
          screenSharing: Boolean(payload.screenSharing),
        });
      })
    );

    // Resilient Firestore signaling listener (delivers SDP/ICE/SFU/media-state on serverless Vercel AND if Socket.IO drops/races)
    try {
      const q = query(
        collection(db, 'active_calls', this.callId, 'signals'),
        orderBy('createdAtMs', 'asc')
      );
      this.firestoreSignalUnsub = onSnapshot(
        q,
        (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type !== 'added') continue;
            if (this.processedFirestoreSignalIds.has(change.doc.id)) continue;
            this.processedFirestoreSignalIds.add(change.doc.id);
            const data = change.doc.data() as any;
            if (data.fromUid === this.localUid || data.toUid !== this.localUid) continue;
            // Accept signals regardless of device clock skew across countries/VPNs
            const sdp = data.payload?.sdp || data.sdp;
            const candidate = data.payload?.candidate || data.candidate;
            if (data.type === 'offer' || data.type === 'answer') {
              if (sdp) void this.handleRemoteDescription(sdp);
            } else if ((data.type === 'ice' || data.type === 'ice-candidate') && candidate) {
              void this.handleRemoteIceCandidate(candidate);
            } else if (
              data.type === 'renegotiate' &&
              data.payload?.sfu === 'cloudflare_realtime' &&
              typeof data.payload?.cfSessionId === 'string' &&
              Array.isArray(data.payload?.tracks)
            ) {
              void this.handleRemoteSfuAnnouncement(
                data.payload.cfSessionId,
                data.payload.tracks
              );
            } else if (data.type === 'media_state' && data.payload) {
              this.callbacks.onPeerMediaState?.({
                micMuted: Boolean(data.payload.micMuted),
                camOff: Boolean(data.payload.camOff),
                screenSharing: Boolean(data.payload.screenSharing),
              });
            } else if (data.type === 'ice_restart_request' && !this.polite && !this.sfuActive) {
              void this.negotiateOffer(true);
            }
          }
        },
        (err) => {
          console.warn('[WebRTC Firestore Signals Listener Warning]:', err?.message || err);
        }
      );
    } catch {
      // Non-fatal
    }
  }

  private async writeFirestoreSignal(
    type: 'offer' | 'answer' | 'ice' | 'media_state' | 'ice_restart_request' | 'renegotiate',
    payload: Record<string, unknown>
  ) {
    if (this.destroyed) return;
    try {
      await addDoc(collection(db, 'active_calls', this.callId, 'signals'), {
        fromUid: this.localUid,
        toUid: this.peerUid,
        type,
        payload,
        createdAtMs: Date.now(),
      });
    } catch (err: any) {
      console.warn('[WebRTC Firestore Signal Write Warning]:', type, err?.code || err?.message || err);
    }
  }

  private async sendSignal(
    type: 'offer' | 'answer' | 'ice-candidate',
    data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; renegotiate?: boolean }
  ) {
    if (this.destroyed) return;
    if (type === 'offer' && data.sdp) {
      callSignalingClient.sendOffer(this.callId, this.peerUid, data.sdp, Boolean(data.renegotiate));
      await this.writeFirestoreSignal('offer', {
        sdp: { type: data.sdp.type, sdp: data.sdp.sdp },
      });
    } else if (type === 'answer' && data.sdp) {
      callSignalingClient.sendAnswer(this.callId, this.peerUid, data.sdp);
      await this.writeFirestoreSignal('answer', {
        sdp: { type: data.sdp.type, sdp: data.sdp.sdp },
      });
    } else if (type === 'ice-candidate' && data.candidate) {
      callSignalingClient.sendIceCandidate(this.callId, this.peerUid, data.candidate);
      await this.writeFirestoreSignal('ice', {
        candidate: data.candidate,
      });
    }
  }

  private async handleRemoteDescription(description: RTCSessionDescriptionInit) {
    const pc = this.pc;
    if (!pc || this.destroyed || !description?.type || !description?.sdp) return;

    if (!this.initialMediaReady && description.type === 'offer') {
      this.bufferedRemoteOffers.push(description);
      return;
    }

    const sigKey = `${description.type}:${description.sdp.slice(0, 120)}:${description.sdp.length}`;
    if (description.type === 'answer' && pc.signalingState === 'stable') return;
    if (this.processedSignalKeys.has(sigKey)) return;
    this.processedSignalKeys.add(sigKey);

    try {
      const readyForOffer =
        !this.makingOffer &&
        (pc.signalingState === 'stable' || this.isSettingRemoteAnswerPending);
      const offerCollision = description.type === 'offer' && !readyForOffer;

      this.ignoreOffer = !this.polite && offerCollision;
      if (this.ignoreOffer) {
        return;
      }

      this.isSettingRemoteAnswerPending = description.type === 'answer';
      await pc.setRemoteDescription(new RTCSessionDescription(description));
      this.isSettingRemoteAnswerPending = false;

      // Flush buffered ICE candidates that arrived prior to remoteDescription
      while (this.pendingIceCandidates.length > 0) {
        const queued = this.pendingIceCandidates.shift();
        if (queued) {
          await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => {});
        }
      }

      if (description.type === 'offer') {
        const answer = await pc.createAnswer();
        await this.applyLocalSdpSafely(pc, answer);
        if (pc.localDescription) {
          await this.sendSignal('answer', { sdp: pc.localDescription.toJSON() });
        }
      }
    } catch (err) {
      this.isSettingRemoteAnswerPending = false;
      console.warn('[WebRTC Remote Description Warning]:', err);
    }
  }

  private async handleRemoteIceCandidate(candidate: RTCIceCandidateInit) {
    const pc = this.pc;
    if (!pc || this.destroyed || !candidate) return;
    const key = `ice:${candidate.candidate || ''}:${candidate.sdpMid || ''}`;
    if (this.processedSignalKeys.has(key)) return;
    this.processedSignalKeys.add(key);

    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      this.pendingIceCandidates.push(candidate);
      return;
    }

    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      if (!this.ignoreOffer) {
        // Ignore stale ICE candidate mismatch during renegotiation
      }
    }
  }

  private clearIceRestartTimer() {
    if (this.iceRestartTimer !== null) {
      window.clearTimeout(this.iceRestartTimer);
      this.iceRestartTimer = null;
    }
  }

  private clearIceCheckStallWatch() {
    if (this.iceCheckStallTimer !== null) {
      window.clearTimeout(this.iceCheckStallTimer);
      this.iceCheckStallTimer = null;
    }
  }

  private scheduleIceCheckStallWatch() {
    if (this.destroyed || this.iceCheckStallTimer !== null) return;
    this.iceCheckStallTimer = window.setTimeout(() => {
      this.iceCheckStallTimer = null;
      if (this.destroyed || !this.pc) return;
      if (
        this.pc.iceConnectionState === 'checking' ||
        this.pc.iceConnectionState === 'new'
      ) {
        if (!this.turnConfigured && this.iceRestartCount >= 2) {
          this.callbacks.onError(
            'Đang thử thiết lập kết nối P2P qua mạng khác nhau/VPN.',
            false
          );
        }
        this.scheduleIceRestart(200);
      }
    }, 4_500);
  }

  private scheduleIceRestart(delayMs: number) {
    if (this.destroyed || this.iceRestartTimer !== null || this.iceRestartCount >= 6) return;
    this.iceRestartTimer = window.setTimeout(() => {
      this.iceRestartTimer = null;
      if (this.destroyed || !this.pc) return;
      if (
        this.pc.iceConnectionState === 'connected' ||
        this.pc.iceConnectionState === 'completed'
      ) {
        return;
      }
      this.iceRestartCount += 1;
      // When VPN / Private DNS / carrier firewall drops UDP P2P, toggle between TURN relay (TLS/443) and all automatically
      if (this.turnConfigured && typeof this.pc.setConfiguration === 'function') {
        try {
          const nextPolicy: RTCIceTransportPolicy = !this.switchedToRelayFallback
            ? 'relay'
            : this.iceRestartCount % 2 === 1
              ? 'all'
              : 'relay';
          this.switchedToRelayFallback = nextPolicy === 'relay';
          this.pc.setConfiguration({
            iceServers: this.iceServers,
            iceTransportPolicy: nextPolicy,
          });
        } catch {
          // Non-fatal
        }
      }
      if (typeof this.pc.restartIce === 'function') {
        try {
          this.pc.restartIce();
        } catch {}
      }
      if (!this.polite) {
        void this.negotiateOffer(true);
      } else {
        void this.writeFirestoreSignal('ice_restart_request', {
          attempt: this.iceRestartCount,
        });
      }
    }, delayMs);
  }

  private startStatsPolling() {
    this.statsTimer = window.setInterval(async () => {
      const pc = this.pc;
      if (!pc || this.destroyed) return;
      try {
        const stats = await pc.getStats();
        const computed = computeWebRtcStatsSnapshot(stats, this.statsDeltaSnapshot, Date.now());
        this.statsDeltaSnapshot = computed.next;

        const {
          rttMs,
          jitterMs,
          packetLossPct,
          sendKbps,
          recvKbps,
          bitrateKbps,
          width,
          height,
          fps,
          codec,
          isHdVerified,
        } = computed.sample;
        const route: WebRtcRouteKind = this.sfuActive ? 'cloudflare_sfu' : computed.route;

        const targetTier = selectAdaptiveVideoTier({
          rttMs,
          packetLossPct,
          jitterMs,
          currentTier: this.currentVideoTier,
        });
        if (targetTier.tier !== this.currentVideoTier) {
          void this.applyVideoEncodingProfile(
            buildAdaptiveVideoTierProfile(targetTier.tier, this.sfuActive)
          );
        }

        let health: CallNetworkHealth = 'good';
        if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
          health = 'reconnecting';
        } else if (rttMs > 450 || packetLossPct > 5 || jitterMs > 75) {
          health = 'unstable';
        }

        this.callbacks.onNetworkMetrics(
          {
            health,
            affectedTarget: health === 'unstable' || health === 'reconnecting' ? 'remote' : null,
            metrics: {
              packetLossPct,
              rttMs,
              jitterMs,
              bitrateKbps,
              sendKbps,
              recvKbps,
              width,
              height,
              fps,
              codec,
              iceRoute: route,
              isHdVerified,
              timestampMs: Date.now(),
            },
          },
          route
        );
      } catch {
        // Non-fatal
      }
    }, 2000);
  }

  private broadcastMediaState(state: { micMuted: boolean; camOff: boolean; screenSharing?: boolean }) {
    callSignalingClient.sendMediaState(this.callId, state);
    void this.writeFirestoreSignal('media_state', state);
  }

  async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
    if (this.destroyed) return false;
    let audioTracks = this.localStream.getAudioTracks();
    if (enabled && audioTracks.length === 0 && navigator.mediaDevices?.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const track = s.getAudioTracks()[0];
        if (track) {
          this.localStream.addTrack(track);
          if (this.sfuActive && this.cfSfu) {
            const sid = this.cfSfu.getSessionId();
            const existingTr = this.cfSfu.getPushedTransceiver('audio');
            if (existingTr?.sender) {
              await existingTr.sender.replaceTrack(track).catch(() => {});
            } else if (sid) {
              const published = await this.cfSfu.pushTracks([track]).catch(() => []);
              if (published.length > 0) this.announceSfuTracks(sid, published);
            }
          } else {
            this.pc?.addTrack(track, this.localStream);
          }
          this.callbacks.onLocalStream(new MediaStream(this.localStream.getTracks()));
          audioTracks = [track];
        }
      } catch {
        return false;
      }
    }
    audioTracks.forEach((t) => {
      t.enabled = enabled;
    });
    this.broadcastMediaState({
      micMuted: !enabled,
      camOff: !this.hasLiveLocalVideo(),
      screenSharing: Boolean(this.screenStream),
    });
    return true;
  }

  private hasLiveLocalVideo(): boolean {
    return this.localStream
      .getVideoTracks()
      .some((t) => t.readyState === 'live' && t.enabled);
  }

  async setCameraEnabled(enabled: boolean): Promise<boolean> {
    if (this.destroyed) return false;
    const pc = this.pc;

    if (!enabled) {
      const videoTracks = this.localStream.getVideoTracks();
      for (const track of videoTracks) {
        track.stop();
        this.localStream.removeTrack(track);
        const sender = pc?.getSenders().find((s) => s.track?.id === track.id);
        if (sender && pc) {
          await sender.replaceTrack(null).catch(() => {});
        }
      }
      this.callbacks.onLocalStream(new MediaStream(this.localStream.getTracks()));
      this.broadcastMediaState({
        micMuted: !this.localStream.getAudioTracks().some((t) => t.enabled),
        camOff: true,
        screenSharing: Boolean(this.screenStream),
      });
      return true;
    }

    if (!navigator.mediaDevices?.getUserMedia) return false;

    const activeConstraints = this.sfuActive ? SFU_VIDEO_CALL_CONSTRAINTS : VIDEO_CALL_CONSTRAINTS;
    let camStream: MediaStream;
    try {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: this.currentFacingMode },
          width: activeConstraints.width,
          height: activeConstraints.height,
          frameRate: activeConstraints.frameRate,
        },
        audio: false,
      });
    } catch (primaryErr: any) {
      const errName = String(primaryErr?.name || '');
      if (
        errName === 'OverconstrainedError' ||
        errName === 'ConstraintNotSatisfiedError' ||
        errName === 'AbortError' ||
        errName === 'NotReadableError' ||
        errName === 'TrackStartError'
      ) {
        await new Promise((r) => window.setTimeout(r, 280));
        if (this.destroyed) return false;
        camStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } else {
        throw primaryErr;
      }
    }

    const newTrack = camStream.getVideoTracks()[0];
    if (!newTrack) return false;

    // Stop previous camera track cleanly
    for (const oldTrack of this.localStream.getVideoTracks()) {
      oldTrack.stop();
      this.localStream.removeTrack(oldTrack);
    }
    this.localStream.addTrack(newTrack);

    if ('contentHint' in newTrack) {
      try {
        newTrack.contentHint = 'motion';
      } catch {}
    }

    if (this.sfuActive && this.cfSfu) {
      const existingTr = this.cfSfu.getPushedTransceiver('video');
      if (existingTr?.sender) {
        await existingTr.sender.replaceTrack(newTrack);
        void this.applyVideoEncodingProfile(
          buildAdaptiveVideoTierProfile(this.currentVideoTier, true)
        );
      } else {
        const sid = this.cfSfu.getSessionId();
        const published = await this.cfSfu.pushTracks([newTrack]).catch(() => []);
        void this.applyVideoEncodingProfile(
          buildAdaptiveVideoTierProfile(this.currentVideoTier, true)
        );
        if (sid && published.length > 0) {
          this.announceSfuTracks(sid, published);
        }
      }
    } else {
      const videoTransceiver = pc
        ?.getTransceivers()
        .find(
          (tr) =>
            tr.sender?.track?.kind === 'video' ||
            tr.receiver?.track?.kind === 'video'
        );
      const videoSender =
        videoTransceiver?.sender ||
        pc?.getSenders().find((s) => s.track?.kind === 'video');

      if (videoSender) {
        if (videoTransceiver && videoTransceiver.direction !== 'sendrecv') {
          try {
            videoTransceiver.direction = 'sendrecv';
          } catch {
            // Non-fatal
          }
        }
        await videoSender.replaceTrack(newTrack);
        this.preferVideoCodecs();
        void this.applyVideoEncodingProfile(
          buildAdaptiveVideoTierProfile(this.currentVideoTier, false)
        );
        // Force renegotiation if the m=video line didn't previously carry send capabilities
        if (pc && !this.makingOffer && pc.signalingState === 'stable') {
          void this.negotiateOffer(false);
        }
      } else if (pc) {
        pc.addTrack(newTrack, this.localStream);
        this.preferVideoCodecs();
        void this.applyVideoEncodingProfile(
          buildAdaptiveVideoTierProfile(this.currentVideoTier, false)
        );
        void this.negotiateOffer(false);
      }
    }

    this.callbacks.onLocalStream(new MediaStream(this.localStream.getTracks()));
    this.broadcastMediaState({
      micMuted: !this.localStream.getAudioTracks().some((t) => t.enabled),
      camOff: false,
      screenSharing: Boolean(this.screenStream),
    });
    return true;
  }

  async switchCamera(nextMode: 'user' | 'environment'): Promise<boolean> {
    this.currentFacingMode = nextMode;
    if (!this.hasLiveLocalVideo()) return false;
    return this.setCameraEnabled(true);
  }

  async setScreenShareEnabled(enabled: boolean): Promise<boolean> {
    if (this.destroyed || !this.pc) return false;
    if (!enabled) {
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }
      return true;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    const screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: false,
    });
    const screenTrack = screen.getVideoTracks()[0];
    if (!screenTrack) return false;
    if ('contentHint' in screenTrack) {
      try {
        screenTrack.contentHint = 'detail';
      } catch {}
    }
    this.screenStream = screen;

    const sender = this.pc.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(screenTrack);
      void this.applyVideoEncodingProfile(buildAdaptiveVideoTierProfile('hd', this.sfuActive));
    } else if (this.sfuActive && this.cfSfu) {
      const sid = this.cfSfu.getSessionId();
      const published = await this.cfSfu.pushTracks([screenTrack]).catch(() => []);
      if (sid && published.length > 0) this.announceSfuTracks(sid, published);
    } else {
      this.pc.addTrack(screenTrack, screen);
    }

    screenTrack.onended = () => {
      this.screenStream = null;
      const camTrack = this.localStream.getVideoTracks()[0] || null;
      if (sender && this.pc) {
        void sender.replaceTrack(camTrack).catch(() => {});
      }
    };

    return true;
  }

  cleanup() {
    this.destroyed = true;
    this.clearIceRestartTimer();
    this.clearIceCheckStallWatch();
    if (this.cfSfu) {
      this.cfSfu.destroy();
      this.cfSfu = null;
    }
    this.sfuActive = false;
    this.bufferedRemoteSfuAnnouncements = [];
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    for (const unsub of this.socketUnsubs) {
      try {
        unsub();
      } catch {}
    }
    this.socketUnsubs = [];
    if (this.firestoreSignalUnsub) {
      this.firestoreSignalUnsub();
      this.firestoreSignalUnsub = null;
    }
    if (this.screenStream) {
      this.screenStream.getTracks().forEach((t) => t.stop());
      this.screenStream = null;
    }
    this.localStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
    this.remoteStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
  }
}
