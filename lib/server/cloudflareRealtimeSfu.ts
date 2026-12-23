import {
  firestoreGetDoc,
  logServerError,
  logServerEvent,
} from './firebaseServer.js';
import { getServerCallSession } from './callSignalingServer.js';

const CF_RTC_BASE_URL = 'https://rtc.live.cloudflare.com/v1/apps';
const SAFE_CALL_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_CF_SESSION_ID_RE = /^[a-zA-Z0-9_-]{6,160}$/;
const SAFE_TRACK_NAME_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const SAFE_MID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_SDP_LENGTH = 120_000;
const MAX_TRACKS_PER_REQUEST = 16;
const CF_TIMEOUT_MS = 8_000;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;

const TERMINAL_CALL_STATUSES = new Set(['ended', 'rejected', 'missed', 'busy', 'failed']);

interface StoredSfuSession {
  callId: string;
  uid: string;
  sessionId: string;
  createdAtMs: number;
  trackNames: Set<string>;
}

// Tracks active Cloudflare Realtime SFU sessions per call/user for ownership checks
const sfuSessionByKey = new Map<string, StoredSfuSession>();
const sfuSessionById = new Map<string, StoredSfuSession>();

function pruneExpiredSessions(nowMs = Date.now()): void {
  const cutoff = nowMs - SESSION_TTL_MS;
  for (const [key, rec] of sfuSessionByKey.entries()) {
    if (rec.createdAtMs < cutoff) {
      sfuSessionByKey.delete(key);
      sfuSessionById.delete(rec.sessionId);
    }
  }
}

export interface CloudflareCallsConfig {
  appId: string;
  apiToken: string;
}

export function getCloudflareCallsConfig(): CloudflareCallsConfig | null {
  const appId = (
    process.env.CLOUDFLARE_CALLS_APP_ID ||
    process.env.CLOUDFLARE_REALTIME_APP_ID ||
    ''
  ).trim();
  const apiToken = (
    process.env.CLOUDFLARE_CALLS_API_TOKEN ||
    process.env.CLOUDFLARE_REALTIME_API_TOKEN ||
    process.env.CLOUDFLARE_CALLS_APP_SECRET ||
    ''
  ).trim();
  if (!appId || !apiToken) return null;
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(appId)) return null;
  return { appId, apiToken };
}

export function isCloudflareRealtimeConfigured(): boolean {
  return getCloudflareCallsConfig() !== null;
}

export function registerSfuSessionMapping(
  callId: string,
  uid: string,
  sessionId: string
): void {
  pruneExpiredSessions();
  const key = `${callId}:${uid}`;
  const existing = sfuSessionByKey.get(key);
  if (existing && existing.sessionId !== sessionId) {
    sfuSessionById.delete(existing.sessionId);
  }
  const rec: StoredSfuSession = {
    callId,
    uid,
    sessionId,
    createdAtMs: Date.now(),
    trackNames: new Set(),
  };
  sfuSessionByKey.set(key, rec);
  sfuSessionById.set(sessionId, rec);
}

export function verifySfuSessionOwnership(
  callId: string,
  uid: string,
  sessionId: string
): boolean {
  const existing = sfuSessionById.get(sessionId);
  if (!existing) {
    // Allow serverless cold starts once call membership has already been verified against Firestore
    return true;
  }
  return existing.callId === callId && existing.uid === uid;
}

export function resetSfuSessionsForTesting(): void {
  sfuSessionByKey.clear();
  sfuSessionById.clear();
}

export async function verifyCallMemberActive(
  callId: string,
  uid: string,
  dbToken: string | null
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!callId || !SAFE_CALL_ID_RE.test(callId)) {
    return { ok: false, status: 400, error: 'INVALID_CALL_ID' };
  }

  const memCall = getServerCallSession(callId);
  if (memCall) {
    const isMember =
      memCall.callerId === uid ||
      memCall.calleeId === uid ||
      memCall.participantIds.includes(uid);
    if (!isMember) {
      return { ok: false, status: 403, error: 'FORBIDDEN_CALL_ACCESS' };
    }
    if (TERMINAL_CALL_STATUSES.has(memCall.status)) {
      return { ok: false, status: 410, error: 'CALL_ALREADY_ENDED' };
    }
    return { ok: true };
  }

  if (!dbToken) {
    return { ok: false, status: 401, error: 'AUTH_REQUIRED' };
  }

  const snap = await firestoreGetDoc(`active_calls/${encodeURIComponent(callId)}`, dbToken);
  if (!snap.exists || !snap.data) {
    return { ok: false, status: 404, error: 'CALL_NOT_FOUND' };
  }
  const d = snap.data;
  const pIds = Array.isArray(d.participantIds) ? d.participantIds : [];
  if (d.callerId !== uid && d.calleeId !== uid && !pIds.includes(uid)) {
    return { ok: false, status: 403, error: 'FORBIDDEN_CALL_ACCESS' };
  }
  if (TERMINAL_CALL_STATUSES.has(String(d.status || ''))) {
    return { ok: false, status: 410, error: 'CALL_ALREADY_ENDED' };
  }
  return { ok: true };
}

export interface SanitizedSfuTrackRequest {
  location: 'local' | 'remote';
  trackName: string;
  mid?: string;
  sessionId?: string;
}

export function sanitizeSfuSessionDescription(
  raw: unknown
): { type: 'offer' | 'answer'; sdp: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'offer' || obj.type === 'answer' ? obj.type : null;
  const sdp = typeof obj.sdp === 'string' ? obj.sdp : '';
  if (!type || !sdp || sdp.length > MAX_SDP_LENGTH) return null;
  return { type, sdp };
}

export function sanitizeSfuTracksPayload(raw: unknown): SanitizedSfuTrackRequest[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TRACKS_PER_REQUEST) {
    return null;
  }
  const out: SanitizedSfuTrackRequest[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const t = item as Record<string, unknown>;
    const location = t.location === 'local' || t.location === 'remote' ? t.location : null;
    const trackName = typeof t.trackName === 'string' ? t.trackName.trim() : '';
    if (!location || !SAFE_TRACK_NAME_RE.test(trackName)) return null;

    if (location === 'local') {
      const mid = typeof t.mid === 'string' ? t.mid.trim() : '';
      if (mid && !SAFE_MID_RE.test(mid)) return null;
      out.push({
        location: 'local',
        trackName,
        ...(mid ? { mid } : {}),
      });
    } else {
      const remoteSessionId = typeof t.sessionId === 'string' ? t.sessionId.trim() : '';
      if (!SAFE_CF_SESSION_ID_RE.test(remoteSessionId)) return null;
      out.push({
        location: 'remote',
        trackName,
        sessionId: remoteSessionId,
      });
    }
  }
  return out;
}

export function sanitizeSfuCloseTracksPayload(raw: unknown): Array<{ mid: string }> | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TRACKS_PER_REQUEST) {
    return null;
  }
  const out: Array<{ mid: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const t = item as Record<string, unknown>;
    const mid = typeof t.mid === 'string' ? t.mid.trim() : '';
    if (!mid || !SAFE_MID_RE.test(mid)) return null;
    out.push({ mid });
  }
  return out;
}

async function callCloudflareRtcApi(
  config: CloudflareCallsConfig,
  method: 'GET' | 'POST' | 'PUT',
  pathSuffix: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CF_TIMEOUT_MS);
  try {
    const url = `${CF_RTC_BASE_URL}/${encodeURIComponent(config.appId)}${pathSuffix}`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        'Content-Type': 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { rawError: 'NON_JSON_RESPONSE' };
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

export function formatSafeSfuError(data: any, status: number): string {
  const code = typeof data?.errorCode === 'string' ? data.errorCode : '';
  if (status === 401 || status === 403) return 'CF_SFU_AUTH_FAILED';
  if (status === 404) return 'CF_SFU_SESSION_NOT_FOUND';
  if (status === 429) return 'CF_SFU_RATE_LIMITED';
  if (code) return code.slice(0, 64);
  return 'CF_SFU_UPSTREAM_ERROR';
}

export async function createCloudflareSfuSession(params: {
  callId: string;
  uid: string;
}): Promise<{ ok: true; sessionId: string } | { ok: false; status: number; error: string }> {
  const config = getCloudflareCallsConfig();
  if (!config) {
    return { ok: false, status: 503, error: 'CF_SFU_NOT_CONFIGURED' };
  }

  try {
    const upstream = await callCloudflareRtcApi(config, 'POST', '/sessions/new', {});
    const sessionId =
      typeof upstream.data?.sessionId === 'string' ? upstream.data.sessionId.trim() : '';
    if (!upstream.ok || !sessionId || !SAFE_CF_SESSION_ID_RE.test(sessionId)) {
      logServerError('cloudflare_sfu_create_session_failed', new Error(`HTTP ${upstream.status}`), {
        callId: params.callId,
        uid: params.uid,
        status: upstream.status,
      });
      return {
        ok: false,
        status: upstream.status >= 400 ? upstream.status : 502,
        error: formatSafeSfuError(upstream.data, upstream.status),
      };
    }

    registerSfuSessionMapping(params.callId, params.uid, sessionId);
    logServerEvent('cloudflare_sfu_session_created', {
      callId: params.callId,
      uid: params.uid,
    });
    return { ok: true, sessionId };
  } catch (err) {
    logServerError('cloudflare_sfu_create_session_error', err, {
      callId: params.callId,
      uid: params.uid,
    });
    return { ok: false, status: 502, error: 'CF_SFU_UNREACHABLE' };
  }
}

export async function proxyCloudflareSfuTracksNew(params: {
  callId: string;
  uid: string;
  sessionId: string;
  sessionDescription?: { type: 'offer' | 'answer'; sdp: string } | null;
  tracks: SanitizedSfuTrackRequest[];
}): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const config = getCloudflareCallsConfig();
  if (!config) return { ok: false, status: 503, error: 'CF_SFU_NOT_CONFIGURED' };
  if (!SAFE_CF_SESSION_ID_RE.test(params.sessionId)) {
    return { ok: false, status: 400, error: 'INVALID_SESSION_ID' };
  }
  if (!verifySfuSessionOwnership(params.callId, params.uid, params.sessionId)) {
    return { ok: false, status: 403, error: 'FORBIDDEN_SESSION_ACCESS' };
  }

  const payload: Record<string, unknown> = {
    tracks: params.tracks,
  };
  if (params.sessionDescription) {
    payload.sessionDescription = params.sessionDescription;
  }

  try {
    const upstream = await callCloudflareRtcApi(
      config,
      'POST',
      `/sessions/${encodeURIComponent(params.sessionId)}/tracks/new`,
      payload
    );
    if (!upstream.ok) {
      return {
        ok: false,
        status: upstream.status >= 400 ? upstream.status : 502,
        error: formatSafeSfuError(upstream.data, upstream.status),
      };
    }

    const stored = sfuSessionById.get(params.sessionId);
    if (stored) {
      for (const tr of params.tracks) {
        if (tr.location === 'local') stored.trackNames.add(tr.trackName);
      }
    }

    return { ok: true, data: upstream.data };
  } catch (err) {
    logServerError('cloudflare_sfu_tracks_new_error', err, {
      callId: params.callId,
      uid: params.uid,
    });
    return { ok: false, status: 502, error: 'CF_SFU_UNREACHABLE' };
  }
}

export async function proxyCloudflareSfuRenegotiate(params: {
  callId: string;
  uid: string;
  sessionId: string;
  sessionDescription: { type: 'offer' | 'answer'; sdp: string };
}): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const config = getCloudflareCallsConfig();
  if (!config) return { ok: false, status: 503, error: 'CF_SFU_NOT_CONFIGURED' };
  if (!SAFE_CF_SESSION_ID_RE.test(params.sessionId)) {
    return { ok: false, status: 400, error: 'INVALID_SESSION_ID' };
  }
  if (!verifySfuSessionOwnership(params.callId, params.uid, params.sessionId)) {
    return { ok: false, status: 403, error: 'FORBIDDEN_SESSION_ACCESS' };
  }

  try {
    const upstream = await callCloudflareRtcApi(
      config,
      'PUT',
      `/sessions/${encodeURIComponent(params.sessionId)}/renegotiate`,
      { sessionDescription: params.sessionDescription }
    );
    if (!upstream.ok) {
      return {
        ok: false,
        status: upstream.status >= 400 ? upstream.status : 502,
        error: formatSafeSfuError(upstream.data, upstream.status),
      };
    }
    return { ok: true, data: upstream.data };
  } catch (err) {
    logServerError('cloudflare_sfu_renegotiate_error', err, {
      callId: params.callId,
      uid: params.uid,
    });
    return { ok: false, status: 502, error: 'CF_SFU_UNREACHABLE' };
  }
}

export async function proxyCloudflareSfuTracksClose(params: {
  callId: string;
  uid: string;
  sessionId: string;
  tracks: Array<{ mid: string }>;
  sessionDescription?: { type: 'offer' | 'answer'; sdp: string } | null;
  force?: boolean;
}): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const config = getCloudflareCallsConfig();
  if (!config) return { ok: false, status: 503, error: 'CF_SFU_NOT_CONFIGURED' };
  if (!SAFE_CF_SESSION_ID_RE.test(params.sessionId)) {
    return { ok: false, status: 400, error: 'INVALID_SESSION_ID' };
  }
  if (!verifySfuSessionOwnership(params.callId, params.uid, params.sessionId)) {
    return { ok: false, status: 403, error: 'FORBIDDEN_SESSION_ACCESS' };
  }

  const body: Record<string, unknown> = {
    tracks: params.tracks,
    force: Boolean(params.force),
  };
  if (params.sessionDescription) {
    body.sessionDescription = params.sessionDescription;
  }

  try {
    const upstream = await callCloudflareRtcApi(
      config,
      'PUT',
      `/sessions/${encodeURIComponent(params.sessionId)}/tracks/close`,
      body
    );
    if (!upstream.ok) {
      return {
        ok: false,
        status: upstream.status >= 400 ? upstream.status : 502,
        error: formatSafeSfuError(upstream.data, upstream.status),
      };
    }
    return { ok: true, data: upstream.data };
  } catch (err) {
    logServerError('cloudflare_sfu_tracks_close_error', err, {
      callId: params.callId,
      uid: params.uid,
    });
    return { ok: false, status: 502, error: 'CF_SFU_UNREACHABLE' };
  }
}
