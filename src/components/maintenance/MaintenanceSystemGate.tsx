import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { auth, db } from '@/src/lib/firebase/config';
import {
  DEFAULT_MAINTENANCE_CONFIG,
  MAINTENANCE_IMAGE_URL,
  type MaintenanceConfigRecord,
  type MaintenanceStatusSnapshot,
  computeRemainingTransitionMs,
  getMaintenanceSnapshot,
  isMaintenanceWindowActive,
  normalizeMaintenanceConfig,
  sanitizeMaintenanceImageUrl,
} from '@/lib/shared/maintenanceSchedule';
import { fetchMaintenanceStatus } from '@/src/lib/maintenance/maintenanceService';
import { MaintenanceAdminPanel } from '@/src/components/maintenance/MaintenanceAdminPanel';

interface MaintenanceSystemGateProps {
  children: React.ReactNode;
}

interface MaintenanceContextValue {
  snapshot: MaintenanceStatusSnapshot;
  isMaintenanceActive: boolean;
  callerIsAdmin: boolean;
  openAdminPanel: () => void;
}

const MaintenanceContext = createContext<MaintenanceContextValue | null>(null);

export function useMaintenanceContext() {
  return useContext(MaintenanceContext);
}

interface ServerClockAnchor {
  synced: boolean;
  anchorServerMs: number;
  anchorPerfMs: number;
  lastDeviceMs: number;
  lastPerfMs: number;
}

const INITIAL_SYNC_TIMEOUT_MS = 2500;
const NORMAL_POLL_MS = 60_000;
const NEAR_BOUNDARY_POLL_MS = 15_000;
const NEAR_BOUNDARY_THRESHOLD_MS = 5 * 60_000;

function isAdminMaintenanceRoute(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const pathname = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const search = new URLSearchParams(window.location.search);
    return (
      pathname === '/admin/maintenance' ||
      pathname === '/admin/maintenance/' ||
      hash === '#/admin/maintenance' ||
      search.get('admin') === 'maintenance'
    );
  } catch {
    return false;
  }
}

export function MaintenanceSystemGate({ children }: MaintenanceSystemGateProps) {
  const [config, setConfig] = useState<MaintenanceConfigRecord>(() => ({
    ...DEFAULT_MAINTENANCE_CONFIG,
  }));
  const [callerIsAdmin, setCallerIsAdmin] = useState(false);
  const [isMaintenanceActive, setIsMaintenanceActive] = useState<boolean>(() =>
    isMaintenanceWindowActive(Date.now(), DEFAULT_MAINTENANCE_CONFIG)
  );
  const [adminRouteOpen, setAdminRouteOpen] = useState<boolean>(() => isAdminMaintenanceRoute());
  const [adminInspectBypass, setAdminInspectBypass] = useState(false);

  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imageRetryAttempt, setImageRetryAttempt] = useState(0);

  const configRef = useRef<MaintenanceConfigRecord>(config);
  configRef.current = config;

  const clockRef = useRef<ServerClockAnchor>({
    synced: false,
    anchorServerMs: Date.now(),
    anchorPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
    lastDeviceMs: Date.now(),
    lastPerfMs: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const syncInFlightRef = useRef<boolean>(false);

  const getAuthoritativeNowMs = useCallback((): number => {
    const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
    if (clockRef.current.synced && typeof performance !== 'undefined') {
      return clockRef.current.anchorServerMs + (perfNow - clockRef.current.anchorPerfMs);
    }
    return Date.now();
  }, []);

  const evaluateWindow = useCallback(
    (overrideConfig?: MaintenanceConfigRecord) => {
      const targetConfig = overrideConfig || configRef.current;
      const nowMs = getAuthoritativeNowMs();
      const active = isMaintenanceWindowActive(nowMs, targetConfig);
      setIsMaintenanceActive((prev) => (prev === active ? prev : active));
      return { nowMs, active };
    },
    [getAuthoritativeNowMs]
  );

  const applyServerSnapshot = useCallback(
    (snapshot: MaintenanceStatusSnapshot, dateHeaderMs: number | null, reqPerf: number, respPerf: number) => {
      const serverMs =
        typeof snapshot.serverTimeMs === 'number' && Number.isFinite(snapshot.serverTimeMs)
          ? snapshot.serverTimeMs
          : dateHeaderMs;

      if (serverMs !== null && Number.isFinite(serverMs)) {
        const halfRtt = Math.max(0, Math.round((respPerf - reqPerf) / 2));
        clockRef.current = {
          synced: true,
          anchorServerMs: serverMs + halfRtt,
          anchorPerfMs: respPerf,
          lastDeviceMs: Date.now(),
          lastPerfMs: respPerf,
        };
      }

      const nextConfig = normalizeMaintenanceConfig({
        maintenance_enabled: snapshot.maintenance_enabled,
        maintenance_mode: snapshot.maintenance_mode,
        maintenance_start_at: snapshot.maintenance_start_at,
        maintenance_end_at: snapshot.maintenance_end_at,
        maintenance_timezone: snapshot.maintenance_timezone,
        maintenance_image: snapshot.maintenance_image,
        maintenance_message: snapshot.maintenance_message,
        updated_at: snapshot.updated_at,
        updated_at_ms: snapshot.updated_at_ms,
      });

      configRef.current = nextConfig;
      setConfig(nextConfig);
      const nextAdmin = Boolean(snapshot.callerIsAdmin);
      setCallerIsAdmin(nextAdmin);
      if (!nextAdmin) {
        setAdminInspectBypass(false);
      }

      evaluateWindow(nextConfig);
    },
    [evaluateWindow]
  );

  const syncWithServer = useCallback(
    async (force = false) => {
      if (syncInFlightRef.current && !force) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        evaluateWindow();
        return;
      }

      syncInFlightRef.current = true;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), INITIAL_SYNC_TIMEOUT_MS);

      try {
        const reqPerf = typeof performance !== 'undefined' ? performance.now() : 0;
        const { snapshot, dateHeaderMs } = await fetchMaintenanceStatus(controller.signal);
        const respPerf = typeof performance !== 'undefined' ? performance.now() : 0;

        if (snapshot) {
          applyServerSnapshot(snapshot, dateHeaderMs, reqPerf, respPerf);
        } else if (dateHeaderMs !== null) {
          const halfRtt = Math.max(0, Math.round((respPerf - reqPerf) / 2));
          clockRef.current = {
            synced: true,
            anchorServerMs: dateHeaderMs + halfRtt,
            anchorPerfMs: respPerf,
            lastDeviceMs: Date.now(),
            lastPerfMs: respPerf,
          };
          evaluateWindow();
        }
      } catch {
        // Offline or transient network issue: continue with monotonic/default schedule evaluation
      } finally {
        window.clearTimeout(timeoutId);
        syncInFlightRef.current = false;
        evaluateWindow();
      }
    },
    [applyServerSnapshot, evaluateWindow]
  );

  // Initial sync + auth state re-verification
  useEffect(() => {
    void syncWithServer(true);
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setCallerIsAdmin(false);
        setAdminInspectBypass(false);
      }
      void syncWithServer(true);
    });
    return unsubAuth;
  }, [syncWithServer]);

  // Real-time Firestore listener for instant Admin enable/disable/extend propagation across all clients
  useEffect(() => {
    let unsub: (() => void) | null = null;
    try {
      const ref = doc(db, 'system_config', 'maintenance');
      unsub = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const next = normalizeMaintenanceConfig(snap.data());
          if (next.updated_at_ms >= configRef.current.updated_at_ms) {
            configRef.current = next;
            setConfig(next);
            evaluateWindow(next);
          }
        },
        () => {
          // Silent fallback to /api/maintenance polling if Firestore doc rules haven't been published yet
        }
      );
    } catch {
      // Ignore listener init errors
    }
    return () => {
      unsub?.();
    };
  }, [evaluateWindow]);

  // Watch browser navigation for isolated /admin/maintenance route
  useEffect(() => {
    const syncRoute = () => setAdminRouteOpen(isAdminMaintenanceRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Continuous 1-second boundary check, clock-tamper detection & periodic server sync
  useEffect(() => {
    let boundaryTimer: number | null = null;

    const scheduleBoundaryCheck = () => {
      if (boundaryTimer !== null) {
        window.clearTimeout(boundaryTimer);
        boundaryTimer = null;
      }
      const { nowMs } = evaluateWindow();
      const remaining = computeRemainingTransitionMs(nowMs, configRef.current);
      if (remaining !== null && remaining <= 120_000) {
        boundaryTimer = window.setTimeout(() => {
          evaluateWindow();
          void syncWithServer(true);
          scheduleBoundaryCheck();
        }, Math.max(50, remaining + 60));
      }
    };

    scheduleBoundaryCheck();

    const tickInterval = window.setInterval(() => {
      const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
      const devNow = Date.now();
      const devDelta = devNow - clockRef.current.lastDeviceMs;
      const perfDelta = perfNow - clockRef.current.lastPerfMs;
      clockRef.current.lastDeviceMs = devNow;
      clockRef.current.lastPerfMs = perfNow;

      // Detect sleep/wake or local clock tampering (> 8s skew) and re-verify against authoritative server time
      if (Math.abs(devDelta - perfDelta) > 8_000) {
        void syncWithServer(true);
      }

      const { nowMs } = evaluateWindow();
      const startMs = Date.parse(configRef.current.maintenance_start_at);
      const endMs = Date.parse(configRef.current.maintenance_end_at);
      if (
        (Number.isFinite(startMs) && Math.abs(startMs - nowMs) <= 2_000) ||
        (Number.isFinite(endMs) && Math.abs(endMs - nowMs) <= 2_000)
      ) {
        scheduleBoundaryCheck();
      }
    }, 1000);

    let pollTimer: number | null = null;
    const scheduleNextPoll = () => {
      const nowMs = getAuthoritativeNowMs();
      const remaining = computeRemainingTransitionMs(nowMs, configRef.current);
      const delay =
        remaining !== null && remaining <= NEAR_BOUNDARY_THRESHOLD_MS
          ? NEAR_BOUNDARY_POLL_MS
          : NORMAL_POLL_MS;
      pollTimer = window.setTimeout(() => {
        void syncWithServer(false).finally(() => {
          scheduleBoundaryCheck();
          scheduleNextPoll();
        });
      }, delay);
    };
    scheduleNextPoll();

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void syncWithServer(true);
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      window.clearInterval(tickInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [evaluateWindow, getAuthoritativeNowMs, syncWithServer]);

  // Lock body scroll strictly while fullscreen maintenance image is displayed
  const showingFullscreenLock =
    isMaintenanceActive && !adminRouteOpen && !(adminInspectBypass && callerIsAdmin);

  useEffect(() => {
    if (!showingFullscreenLock || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    const prevBg = document.body.style.backgroundColor;
    document.body.style.overflow = 'hidden';
    document.body.style.backgroundColor = '#041A47';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.backgroundColor = prevBg;
    };
  }, [showingFullscreenLock]);

  const contextValue = useMemo<MaintenanceContextValue>(() => {
    const snap = getMaintenanceSnapshot(getAuthoritativeNowMs(), config, callerIsAdmin);
    return {
      snapshot: snap,
      isMaintenanceActive,
      callerIsAdmin,
      openAdminPanel: () => setAdminRouteOpen(true),
    };
  }, [config, callerIsAdmin, isMaintenanceActive, getAuthoritativeNowMs]);

  const exitAdminPanelToRoot = useCallback(() => {
    setAdminRouteOpen(false);
    setAdminInspectBypass(false);
    if (typeof window !== 'undefined' && isAdminMaintenanceRoute()) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const currentSnapshot = useMemo(
    () => getMaintenanceSnapshot(getAuthoritativeNowMs(), config, callerIsAdmin),
    [config, callerIsAdmin, getAuthoritativeNowMs]
  );

  // Isolated Admin Maintenance Console route (/admin/maintenance or opened by verified Admin)
  if (adminRouteOpen) {
    return (
      <MaintenanceContext.Provider value={contextValue}>
        <MaintenanceAdminPanel
          snapshot={currentSnapshot}
          onSnapshotUpdated={(nextSnap) => {
            const perf = typeof performance !== 'undefined' ? performance.now() : 0;
            applyServerSnapshot(nextSnap, null, perf, perf);
          }}
          adminBypassActive={adminInspectBypass && callerIsAdmin}
          onEnterAdminInspect={() => {
            if (!callerIsAdmin) return;
            setAdminInspectBypass(true);
            setAdminRouteOpen(false);
          }}
          onExitAdminPanel={exitAdminPanelToRoot}
        />
      </MaintenanceContext.Provider>
    );
  }

  // Fullscreen Maintenance Lock Screen:
  // 100vw x 100dvh, exact unmodified image with object-contain, deep matching blue backdrop,
  // zero children mounted behind it, zero overlays/close/login/nav elements for regular users.
  if (showingFullscreenLock) {
    const baseImageUrl = sanitizeMaintenanceImageUrl(config.maintenance_image || MAINTENANCE_IMAGE_URL);
    const imgSrc =
      imageRetryAttempt > 0 ? `${baseImageUrl}?retry=${imageRetryAttempt}` : baseImageUrl;

    return (
      <MaintenanceContext.Provider value={contextValue}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tami Chat đang bảo trì & nâng cấp hệ thống"
          data-maintenance-mode="fullscreen"
          className="fixed inset-0 z-[100000] w-[100vw] h-[100dvh] bg-[#041A47] flex items-center justify-center overflow-hidden select-none m-0 p-0"
        >
          {!imageLoaded && !imageError && (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center bg-[#041A47]"
            >
              <div className="w-9 h-9 rounded-full border-2 border-white/25 border-t-sky-300 animate-spin" />
            </div>
          )}

          {!imageError ? (
            <img
              src={imgSrc}
              alt="Tami Chat — Bảo trì & nâng cấp"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              draggable={false}
              onLoad={() => {
                setImageLoaded(true);
                setImageError(false);
              }}
              onError={() => {
                setImageError(true);
              }}
              className="relative z-10 block w-full h-full object-contain select-none"
            />
          ) : (
            <div className="relative z-10 max-w-md mx-4 rounded-2xl bg-[#072158] border border-white/15 p-6 text-center text-white space-y-4">
              <p className="text-lg font-extrabold">Tami Chat đang bảo trì & nâng cấp</p>
              <p className="text-sm text-white/80 leading-relaxed">
                {config.maintenance_message}
              </p>
              <button
                type="button"
                onClick={() => {
                  setImageError(false);
                  setImageLoaded(false);
                  setImageRetryAttempt((n) => n + 1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Tải lại hình ảnh thông báo</span>
              </button>
            </div>
          )}
        </div>
      </MaintenanceContext.Provider>
    );
  }

  return (
    <MaintenanceContext.Provider value={contextValue}>
      {isMaintenanceActive && adminInspectBypass && callerIsAdmin && (
        <div className="fixed top-2 right-2 z-[100020] flex items-center gap-2 rounded-full bg-[#041A47]/95 border border-sky-400/50 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
          <span>Admin Inspect</span>
          <button
            type="button"
            onClick={() => setAdminRouteOpen(true)}
            className="underline text-sky-300 hover:text-white ml-1"
          >
            Quản lý
          </button>
          <button
            type="button"
            onClick={() => setAdminInspectBypass(false)}
            className="ml-1 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-extrabold"
          >
            Khóa lại
          </button>
        </div>
      )}
      {children}
    </MaintenanceContext.Provider>
  );
}
