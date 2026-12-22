import {
  formatCountdownHhMmSs,
  resolvePlanEntitlements,
  TAMI_AI_MODE_IDS,
  TAMI_AI_MODE_MAP,
  TAMI_AI_QUOTA_LIMITS,
  TITANIUM_LOCK_DURATION_MS,
  type TamiAiEntitlements,
  type TamiAiModeId,
  type TamiAiQuotaSnapshot,
} from '../../shared/tamiAiConfig.js';
import {
  firestoreGetDoc,
  firestoreSetDoc,
  getOptionalServiceAccountToken,
} from '../firebaseServer.js';

interface StoredUsageRecord {
  uid: string;
  cycleStartedAtMs: number;
  used: Record<TamiAiModeId, number>;
  reserved: Record<TamiAiModeId, number>;
  titaniumUsedAtMs: number | null;
  unlockAtMs: number | null;
  lockedReason: 'titanium_cooldown' | null;
  updatedAtMs: number;
}

const QUOTA_COLLECTION = 'ai_usage_quotas';
const memoryQuotaStore = new Map<string, StoredUsageRecord>();
const userMutexChains = new Map<string, Promise<unknown>>();
const MAX_OPTIMISTIC_RETRIES = 6;

function createFreshRecord(uid: string, nowMs: number): StoredUsageRecord {
  return {
    uid,
    cycleStartedAtMs: nowMs,
    used: {
      hydrogen: 0,
      helium: 0,
      neon: 0,
      carbon: 0,
      titanium: 0,
    },
    reserved: {
      hydrogen: 0,
      helium: 0,
      neon: 0,
      carbon: 0,
      titanium: 0,
    },
    titaniumUsedAtMs: null,
    unlockAtMs: null,
    lockedReason: null,
    updatedAtMs: nowMs,
  };
}

function normalizeRecord(uid: string, raw: Record<string, any> | null, nowMs: number): StoredUsageRecord {
  if (!raw) return createFreshRecord(uid, nowMs);

  const used: Record<TamiAiModeId, number> = {
    hydrogen: Math.max(0, Math.floor(Number(raw.used?.hydrogen ?? raw.usedHydrogen ?? 0) || 0)),
    helium: Math.max(0, Math.floor(Number(raw.used?.helium ?? raw.usedHelium ?? 0) || 0)),
    neon: Math.max(0, Math.floor(Number(raw.used?.neon ?? raw.usedNeon ?? 0) || 0)),
    carbon: Math.max(0, Math.floor(Number(raw.used?.carbon ?? raw.usedCarbon ?? 0) || 0)),
    titanium: Math.max(0, Math.floor(Number(raw.used?.titanium ?? raw.usedTitanium ?? 0) || 0)),
  };

  const reserved: Record<TamiAiModeId, number> = {
    hydrogen: Math.max(0, Math.floor(Number(raw.reserved?.hydrogen ?? 0) || 0)),
    helium: Math.max(0, Math.floor(Number(raw.reserved?.helium ?? 0) || 0)),
    neon: Math.max(0, Math.floor(Number(raw.reserved?.neon ?? 0) || 0)),
    carbon: Math.max(0, Math.floor(Number(raw.reserved?.carbon ?? 0) || 0)),
    titanium: Math.max(0, Math.floor(Number(raw.reserved?.titanium ?? 0) || 0)),
  };

  const unlockAtMs =
    typeof raw.unlockAtMs === 'number' && raw.unlockAtMs > 0 ? raw.unlockAtMs : null;
  const titaniumUsedAtMs =
    typeof raw.titaniumUsedAtMs === 'number' && raw.titaniumUsedAtMs > 0
      ? raw.titaniumUsedAtMs
      : null;

  // Auto-unlock & reset ALL 5 modes once server time passes 5-hour Titanium lock
  if (unlockAtMs && nowMs >= unlockAtMs) {
    return createFreshRecord(uid, nowMs);
  }

  return {
    uid,
    cycleStartedAtMs: Number(raw.cycleStartedAtMs) || nowMs,
    used,
    reserved,
    titaniumUsedAtMs,
    unlockAtMs,
    lockedReason: unlockAtMs && nowMs < unlockAtMs ? 'titanium_cooldown' : null,
    updatedAtMs: Number(raw.updatedAtMs) || nowMs,
  };
}

function serializeRecord(rec: StoredUsageRecord): Record<string, unknown> {
  return {
    uid: rec.uid,
    cycleStartedAtMs: rec.cycleStartedAtMs,
    used: rec.used,
    reserved: rec.reserved,
    titaniumUsedAtMs: rec.titaniumUsedAtMs,
    unlockAtMs: rec.unlockAtMs,
    lockedReason: rec.lockedReason,
    updatedAtMs: rec.updatedAtMs,
  };
}

export function buildQuotaSnapshot(
  rec: StoredUsageRecord,
  nowMs = Date.now(),
  entitlements?: TamiAiEntitlements
): TamiAiQuotaSnapshot {
  const effectiveEntitlements = entitlements || null;
  const limits: Record<TamiAiModeId, number> = effectiveEntitlements
    ? { ...effectiveEntitlements.limits }
    : { ...TAMI_AI_QUOTA_LIMITS };

  const isUnlimited = Boolean(effectiveEntitlements?.unlimited);
  const lockExpired = Boolean(rec.unlockAtMs && nowMs >= rec.unlockAtMs);
  const locked = isUnlimited ? false : Boolean(rec.unlockAtMs && nowMs < rec.unlockAtMs);
  const remainingLockMs = locked && rec.unlockAtMs ? Math.max(0, rec.unlockAtMs - nowMs) : 0;

  const safeUsed = (mode: TamiAiModeId) => (lockExpired ? 0 : Number(rec.used?.[mode]) || 0);
  const safeReserved = (mode: TamiAiModeId) => (lockExpired ? 0 : Number(rec.reserved?.[mode]) || 0);

  const used: Record<TamiAiModeId, number> = {
    hydrogen: safeUsed('hydrogen'),
    helium: safeUsed('helium'),
    neon: safeUsed('neon'),
    carbon: safeUsed('carbon'),
    titanium: safeUsed('titanium'),
  };
  const remaining: Record<TamiAiModeId, number> = {
    hydrogen: isUnlimited
      ? limits.hydrogen
      : locked
        ? 0
        : Math.max(0, limits.hydrogen - (safeUsed('hydrogen') + safeReserved('hydrogen'))),
    helium: isUnlimited
      ? limits.helium
      : locked
        ? 0
        : Math.max(0, limits.helium - (safeUsed('helium') + safeReserved('helium'))),
    neon: isUnlimited
      ? limits.neon
      : locked
        ? 0
        : Math.max(0, limits.neon - (safeUsed('neon') + safeReserved('neon'))),
    carbon: isUnlimited
      ? limits.carbon
      : locked
        ? 0
        : Math.max(0, limits.carbon - (safeUsed('carbon') + safeReserved('carbon'))),
    titanium: isUnlimited
      ? limits.titanium
      : locked
        ? 0
        : Math.max(0, limits.titanium - (safeUsed('titanium') + safeReserved('titanium'))),
  };

  return {
    serverTimeMs: nowMs,
    cycleStartedAtMs: lockExpired ? nowMs : rec.cycleStartedAtMs,
    locked,
    lockedReason: locked ? 'titanium_cooldown' : null,
    lockedAtMs: locked ? rec.titaniumUsedAtMs : null,
    unlockAtMs: locked ? rec.unlockAtMs : null,
    remainingLockMs,
    limits,
    used,
    remaining,
    ...(effectiveEntitlements
      ? {
          planId: effectiveEntitlements.planId,
          planName: effectiveEntitlements.planName,
          isAdmin: effectiveEntitlements.isAdmin,
          unlimited: effectiveEntitlements.unlimited,
          unlockedModes: [...effectiveEntitlements.unlockedModes],
          allowedReasoningLevels: [...effectiveEntitlements.allowedReasoningLevels],
          unlimitedImageUploads: effectiveEntitlements.unlimitedImageUploads,
          freeCloudGb: effectiveEntitlements.freeCloudGb,
        }
      : {}),
  };
}

async function withUserMutex<T>(uid: string, task: () => Promise<T>): Promise<T> {
  const prev = userMutexChains.get(uid) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate, () => gate);
  userMutexChains.set(uid, chained);

  try {
    await prev.catch(() => {});
    return await task();
  } finally {
    release();
    if (userMutexChains.get(uid) === chained) {
      userMutexChains.delete(uid);
    }
  }
}

async function atomicUpdateUsage<T>(
  uid: string,
  mutator: (
    rec: StoredUsageRecord,
    nowMs: number
  ) => { next: StoredUsageRecord | null; result: T }
): Promise<T> {
  return withUserMutex(uid, async () => {
    const serviceToken = await getOptionalServiceAccountToken().catch(() => null);
    const docPath = `${QUOTA_COLLECTION}/${encodeURIComponent(uid)}`;

    if (serviceToken) {
      try {
        for (let attempt = 0; attempt < MAX_OPTIMISTIC_RETRIES; attempt++) {
          const nowMs = Date.now();
          const snap = await firestoreGetDoc(docPath, serviceToken);
          const current = normalizeRecord(uid, snap.data, nowMs);
          const { next, result } = mutator(current, nowMs);

          if (!next) {
            return result;
          }

          try {
            await firestoreSetDoc(
              docPath,
              serializeRecord(next),
              serviceToken,
              undefined,
              snap.exists && snap.updateTime
                ? { updateTime: snap.updateTime }
                : { exists: false }
            );
            memoryQuotaStore.set(uid, next);
            return result;
          } catch (err: any) {
            const isConflict =
              err?.httpStatus === 409 ||
              err?.httpStatus === 412 ||
              /FAILED_PRECONDITION|ABORTED|ALREADY_EXISTS/i.test(String(err?.message || ''));
            if (!isConflict || attempt === MAX_OPTIMISTIC_RETRIES - 1) {
              throw err;
            }
            await new Promise((r) => setTimeout(r, 40 + Math.floor(Math.random() * 80)));
          }
        }
      } catch (firestoreErr) {
        console.warn('[Tami AI Quota] Firestore unavailable, falling back to local quota state:', (firestoreErr as any)?.message || firestoreErr);
      }
    }

    // Fallback: atomic in-process server memory store serialized by per-user mutex
    const nowMs = Date.now();
    const existing = memoryQuotaStore.get(uid) || null;
    const current = normalizeRecord(uid, existing, nowMs);
    const { next, result } = mutator(current, nowMs);
    if (next) {
      memoryQuotaStore.set(uid, next);
    } else {
      memoryQuotaStore.set(uid, current);
    }
    return result;
  });
}

export async function getUserAiQuotaSnapshot(
  uid: string,
  entitlements?: TamiAiEntitlements
): Promise<TamiAiQuotaSnapshot> {
  return atomicUpdateUsage(uid, (current, nowMs) => {
    const expiredReset =
      current.unlockAtMs === null &&
      memoryQuotaStore.get(uid)?.unlockAtMs &&
      nowMs >= (memoryQuotaStore.get(uid)?.unlockAtMs || 0);
    return {
      next: expiredReset ? current : null,
      result: buildQuotaSnapshot(current, nowMs, entitlements),
    };
  });
}

export type ReserveQuotaResult =
  | {
      ok: true;
      mode: TamiAiModeId;
      reservationId: string;
      snapshot: TamiAiQuotaSnapshot;
    }
  | {
      ok: false;
      code: 'SYSTEM_LOCKED_TITANIUM' | 'MODE_QUOTA_EXHAUSTED';
      message: string;
      snapshot: TamiAiQuotaSnapshot;
    };

/**
 * Atomically reserves 1 turn BEFORE calling external AI providers.
 * Admin and Enterprise (Tami Business) bypass cooldown lockouts & turn exhaustion cleanly.
 */
export async function reserveAiQuotaTurn(
  uid: string,
  mode: TamiAiModeId,
  reservationId: string,
  entitlements?: TamiAiEntitlements
): Promise<ReserveQuotaResult> {
  if (entitlements?.unlimited) {
    const nowMs = Date.now();
    const current = normalizeRecord(uid, memoryQuotaStore.get(uid) || null, nowMs);
    memoryQuotaStore.set(uid, current);
    return {
      ok: true,
      mode,
      reservationId,
      snapshot: buildQuotaSnapshot(current, nowMs, entitlements),
    };
  }

  return atomicUpdateUsage<ReserveQuotaResult>(uid, (current, nowMs) => {

    if (current.unlockAtMs && nowMs < current.unlockAtMs) {
      const remainingMs = Math.max(0, current.unlockAtMs - nowMs);
      const formatted = formatCountdownHhMmSs(remainingMs);
      return {
        next: null,
        result: {
          ok: false,
          code: 'SYSTEM_LOCKED_TITANIUM',
          message: `Tami AI đã đạt giới hạn sử dụng. Hệ thống sẽ mở khóa sau ${formatted}.`,
          snapshot: buildQuotaSnapshot(current, nowMs, entitlements),
        },
      };
    }

    const effectiveLimits = entitlements ? entitlements.limits : TAMI_AI_QUOTA_LIMITS;
    const limit = effectiveLimits[mode];
    const effectiveUsed = current.used[mode] + current.reserved[mode];
    if (effectiveUsed >= limit) {
      return {
        next: null,
        result: {
          ok: false,
          code: 'MODE_QUOTA_EXHAUSTED',
          message: `${TAMI_AI_MODE_MAP[mode].displayName} đã sử dụng hết hạn mức ${limit.toLocaleString('vi-VN')}/${limit.toLocaleString('vi-VN')} lượt trong chu kỳ này.`,
          snapshot: buildQuotaSnapshot(current, nowMs, entitlements),
        },
      };
    }

    const next: StoredUsageRecord = {
      ...current,
      used: { ...current.used },
      reserved: {
        ...current.reserved,
        [mode]: current.reserved[mode] + 1,
      },
      updatedAtMs: nowMs,
    };

    return {
      next,
      result: {
        ok: true,
        mode,
        reservationId,
        snapshot: buildQuotaSnapshot(next, nowMs, entitlements),
      },
    };
  });
}

/**
 * Commits a previously reserved turn upon actual AI success.
 * For non-unlimited callers, Titanium activates the global 5-hour lock across all 5 modes.
 * For Admin / Tami Business (unlimited), Titanium never locks out and usage remains unlimited.
 */
export async function commitAiQuotaTurn(
  uid: string,
  mode: TamiAiModeId,
  entitlements?: TamiAiEntitlements
): Promise<TamiAiQuotaSnapshot> {
  return atomicUpdateUsage(uid, (current, nowMs) => {
    if (entitlements?.unlimited) {
      const next: StoredUsageRecord = {
        ...current,
        used: {
          ...current.used,
          [mode]: (current.used[mode] || 0) + 1,
        },
        reserved: { ...current.reserved },
        titaniumUsedAtMs: current.titaniumUsedAtMs,
        unlockAtMs: null,
        lockedReason: null,
        updatedAtMs: nowMs,
      };
      return {
        next,
        result: buildQuotaSnapshot(next, nowMs, entitlements),
      };
    }

    const effectiveLimits = entitlements ? entitlements.limits : TAMI_AI_QUOTA_LIMITS;
    const nextReserved = Math.max(0, current.reserved[mode] - 1);
    const nextUsed = Math.min(effectiveLimits[mode], current.used[mode] + 1);

    const isTitaniumTrigger = mode === 'titanium';
    const next: StoredUsageRecord = {
      ...current,
      used: {
        ...current.used,
        [mode]: nextUsed,
      },
      reserved: {
        ...current.reserved,
        [mode]: nextReserved,
      },
      titaniumUsedAtMs: isTitaniumTrigger ? nowMs : current.titaniumUsedAtMs,
      unlockAtMs: isTitaniumTrigger ? nowMs + TITANIUM_LOCK_DURATION_MS : current.unlockAtMs,
      lockedReason: isTitaniumTrigger ? 'titanium_cooldown' : current.lockedReason,
      updatedAtMs: nowMs,
    };

    return {
      next,
      result: buildQuotaSnapshot(next, nowMs, entitlements),
    };
  });
}

/**
 * Releases a reserved turn when all AI providers fail or the request aborts before returning a response.
 * Ensures users are never charged for failed API calls or internal fallbacks.
 */
export async function releaseAiQuotaTurn(
  uid: string,
  mode: TamiAiModeId,
  entitlements?: TamiAiEntitlements
): Promise<TamiAiQuotaSnapshot> {
  return atomicUpdateUsage(uid, (current, nowMs) => {
    if (entitlements?.unlimited) {
      return {
        next: null,
        result: buildQuotaSnapshot(current, nowMs, entitlements),
      };
    }

    const next: StoredUsageRecord = {
      ...current,
      used: { ...current.used },
      reserved: {
        ...current.reserved,
        [mode]: Math.max(0, current.reserved[mode] - 1),
      },
      updatedAtMs: nowMs,
    };

    return {
      next,
      result: buildQuotaSnapshot(next, nowMs, entitlements),
    };
  });
}

export function clearMemoryQuotaForTesting(uid?: string): void {
  if (uid) memoryQuotaStore.delete(uid);
  else memoryQuotaStore.clear();
}

export function getAllModeIds(): readonly TamiAiModeId[] {
  return TAMI_AI_MODE_IDS;
}

export function getDefaultFreeEntitlements(): TamiAiEntitlements {
  return resolvePlanEntitlements('free', false);
}
