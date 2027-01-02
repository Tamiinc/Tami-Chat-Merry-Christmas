import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '@/src/context/LanguageContext';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';
import { detectPlatform } from '@/src/lib/platform/platformDetection';
import {
  getCountryBetaLabel,
  getCountryOfficialLabel,
  getCountryRolloutInfo,
  isBetaSupportedCountry,
  TAMI_REGION_CONFIG,
  type CountryRolloutEntry,
} from '@/lib/data/tamiosRegions';

type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'error';

type BetaDownloadState = 'idle' | 'downloading' | 'ready' | 'error';

export interface RolloutWaveItem {
  wave: number;
  monthLabel: string;
  regionCodes?: string;
  regions: string;
  countryCount?: number;
  priorityNote: string;
}

const COUNTRY_STORAGE_KEY = 'tami_os_country_code';
const COUNTRY_MANUAL_KEY = 'tami_os_country_manual';
const BETA_OPT_IN_STORAGE_KEY = 'tami_os_beta_enabled';

const CLIENT_VERSION =
  typeof __TAMI_APP_VERSION__ !== 'undefined'
    ? __TAMI_APP_VERSION__
    : TAMI_REGION_CONFIG.version || '27.2';
const CLIENT_GEN =
  typeof __TAMI_BUILD_GENERATION__ !== 'undefined' ? __TAMI_BUILD_GENERATION__ : 'C27';
const DEFAULT_COUNTRY =
  typeof __TAMI_DEFAULT_COUNTRY__ !== 'undefined' ? __TAMI_DEFAULT_COUNTRY__ : 'vn';

const DEFAULT_27_2_NOTES = [
  'việt nam là quốc gia đầu tiên nhận bản cập nhật tamios 27.2 (tami 27.2 c01), cùng đợt mở màn tháng 1 với trung quốc và hoa kỳ',
  'áp dụng mã vùng chính thức từ c01 đến c240 cho toàn bộ 242 quốc gia & vùng lãnh thổ theo 4 đợt (tháng 1–tháng 4)',
  'chương trình thử nghiệm beta (tami beta 27.2 c00) khả dụng tại việt nam, trung quốc và hoa kỳ',
  'làm mới tab điều hướng tami ai, không gian lập trình build with me và hệ thống chọn 5 mô hình tami llm',
  'tối ưu thông báo thời tiết oa tự động theo vị trí và đồng bộ giao diện liquid glass toàn hệ thống',
];

const MONTH_1_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 1).length;
const MONTH_2_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 2).length;
const MONTH_3_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 3).length;
const MONTH_4_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 4).length;

const DEFAULT_ROLLOUT_SCHEDULE: RolloutWaveItem[] = [
  {
    wave: 1,
    monthLabel: 'Tháng 1',
    regionCodes: 'C01',
    regions: 'Việt Nam (+84) · Trung Quốc (+86) · Hoa Kỳ (+1)',
    countryCount: MONTH_1_COUNT,
    priorityNote: 'Việt Nam phát hành đầu tiên (Tami 27.2 C01 · Beta Tami Beta 27.2 C00)',
  },
  {
    wave: 2,
    monthLabel: 'Tháng 2',
    regionCodes: 'C02–C11',
    regions: 'Đông Nam Á (Thái Lan, Lào, Campuchia, Singapore, Indonesia...)',
    countryCount: MONTH_2_COUNT,
    priorityNote: `Mở rộng sau Trung Quốc tới ${MONTH_2_COUNT} quốc gia Đông Nam Á`,
  },
  {
    wave: 3,
    monthLabel: 'Tháng 3',
    regionCodes: 'C12–C30',
    regions: 'Tây Á (UAE, Ả Rập Xê-út, Qatar, Thổ Nhĩ Kỳ, Georgia...)',
    countryCount: MONTH_3_COUNT,
    priorityNote: `Triển khai sang ${MONTH_3_COUNT} quốc gia khu vực Tây Á`,
  },
  {
    wave: 4,
    monthLabel: 'Tháng 4',
    regionCodes: 'C31–C240',
    regions: `Toàn cầu (${MONTH_4_COUNT} quốc gia & vùng lãnh thổ còn lại)`,
    countryCount: MONTH_4_COUNT,
    priorityNote: 'Phát hành đồng bộ các khu vực còn lại',
  },
];

const CLIENT_COMMIT =
  typeof __TAMI_CLIENT_COMMIT__ !== 'undefined' ? __TAMI_CLIENT_COMMIT__ : '';
const CLIENT_DEPLOYMENT_ID =
  typeof __TAMI_CLIENT_DEPLOYMENT_ID__ !== 'undefined' ? __TAMI_CLIENT_DEPLOYMENT_ID__ : '';

function sanitizeCountryCode(raw?: string | null): string {
  const cleaned = (raw || DEFAULT_COUNTRY || 'vn')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 2);
  return cleaned.length === 2 ? cleaned : 'vn';
}

function compareSemverStrings(a: string, b: string): number {
  const partsA = a.split('.').map((n) => parseInt(n, 10) || 0);
  const partsB = b.split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function formatTamiBuildId(
  version: string,
  countryCode: string,
  generation = CLIENT_GEN
): string {
  const safeVersion = (version || '27.2').trim() || '27.2';
  const entry = getCountryRolloutInfo(countryCode);
  return `${entry.regionCode || generation}-${safeVersion}-${entry.iso.toLowerCase()}`;
}

export function TamiOsVersionCard() {
  const { dict } = useLanguage();

  const [countryCode, setCountryCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(COUNTRY_STORAGE_KEY);
      return getCountryRolloutInfo(saved || DEFAULT_COUNTRY).iso;
    } catch {
      return getCountryRolloutInfo(DEFAULT_COUNTRY).iso;
    }
  });

  const [betaEnabled, setBetaEnabled] = useState<boolean>(() => {
    try {
      const savedCountry = localStorage.getItem(COUNTRY_STORAGE_KEY) || DEFAULT_COUNTRY;
      if (!isBetaSupportedCountry(savedCountry)) return false;
      return localStorage.getItem(BETA_OPT_IN_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [betaBlockedNotice, setBetaBlockedNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const [serverBuildId, setServerBuildId] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<string[]>(DEFAULT_27_2_NOTES);
  const [rolloutSchedule, setRolloutSchedule] = useState<RolloutWaveItem[]>(
    DEFAULT_ROLLOUT_SCHEDULE
  );
  const [notesOpen, setNotesOpen] = useState(false);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const [regionMonthFilter, setRegionMonthFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [regionSearch, setRegionSearch] = useState('');
  const [reloading, setReloading] = useState(false);

  const [betaDownloadState, setBetaDownloadState] = useState<BetaDownloadState>('idle');
  const [betaProgress, setBetaProgress] = useState<number>(0);
  const [betaBuildTag, setBetaBuildTag] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const autoStartedRef = useRef(false);
  const betaTimerRef = useRef<number | null>(null);

  const countryInfo = useMemo(() => getCountryRolloutInfo(countryCode), [countryCode]);
  const isBetaAllowed = useMemo(() => isBetaSupportedCountry(countryInfo.iso), [countryInfo.iso]);
  const officialLabel = useMemo(
    () => getCountryOfficialLabel(countryInfo, CLIENT_VERSION),
    [countryInfo]
  );
  const betaLabel = useMemo(
    () => getCountryBetaLabel(countryInfo, CLIENT_VERSION),
    [countryInfo]
  );

  const majorVersion = useMemo(
    () => (CLIENT_VERSION || '27.2').split('.')[0]?.replace(/[^0-9]/g, '') || '27',
    []
  );

  const filteredCountries = useMemo(() => {
    const q = regionSearch.trim().toLowerCase();
    return TAMI_REGION_CONFIG.countries.filter((entry) => {
      if (regionMonthFilter !== 'all' && entry.month !== regionMonthFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.iso.toLowerCase().includes(q) ||
        entry.regionCode.toLowerCase().includes(q) ||
        entry.dialCode.toLowerCase().includes(q)
      );
    });
  }, [regionMonthFilter, regionSearch]);

  const clearBetaTimers = useCallback(() => {
    if (betaTimerRef.current !== null) {
      window.clearInterval(betaTimerRef.current);
      betaTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearBetaTimers, [clearBetaTimers]);

  // Quietly detect initial region from IP only if the user has not manually chosen a country yet
  useEffect(() => {
    try {
      if (localStorage.getItem(COUNTRY_MANUAL_KEY) === '1') return;
    } catch {}
    let cancelled = false;
    fetch(`/api/ip-location?_=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { countryCode?: string | null } | null) => {
        if (cancelled || !data?.countryCode) return;
        const resolved = getCountryRolloutInfo(data.countryCode);
        setCountryCode(resolved.iso);
        try {
          localStorage.setItem(COUNTRY_STORAGE_KEY, resolved.iso);
        } catch {}
        if (!isBetaSupportedCountry(resolved.iso)) {
          setBetaEnabled(false);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectCountry = useCallback(
    (nextIso: string) => {
      const resolved = getCountryRolloutInfo(nextIso);
      setCountryCode(resolved.iso);
      try {
        localStorage.setItem(COUNTRY_STORAGE_KEY, resolved.iso);
        localStorage.setItem(COUNTRY_MANUAL_KEY, '1');
      } catch {}

      clearBetaTimers();
      setBetaDownloadState('idle');
      setBetaProgress(0);

      if (!isBetaSupportedCountry(resolved.iso)) {
        setBetaEnabled(false);
        try {
          localStorage.setItem(BETA_OPT_IN_STORAGE_KEY, '0');
        } catch {}
        setBetaBlockedNotice(TAMI_REGION_CONFIG.betaUnavailableMessage);
      } else {
        setBetaBlockedNotice(null);
      }
    },
    [clearBetaTimers]
  );

  const handleToggleBeta = useCallback(() => {
    if (!isBetaAllowed) {
      setBetaEnabled(false);
      setBetaBlockedNotice(TAMI_REGION_CONFIG.betaUnavailableMessage);
      return;
    }
    setBetaBlockedNotice(null);
    setBetaEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(BETA_OPT_IN_STORAGE_KEY, next ? '1' : '0');
      } catch {}
      if (!next) {
        clearBetaTimers();
        setBetaDownloadState('idle');
        setBetaProgress(0);
      }
      return next;
    });
  }, [clearBetaTimers, isBetaAllowed]);

  const handleCheckForUpdates = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setStatus('checking');
    setServerVersion(null);
    setServerBuildId(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);

    try {
      const betaQuery = betaEnabled && isBetaAllowed ? '&beta=1' : '';
      const countryQuery = `&country=${encodeURIComponent(countryInfo.iso)}`;
      const [verRes, swHasWaiting] = await Promise.all([
        fetch(`/api/version?t=${Date.now()}${betaQuery}${countryQuery}`, {
          cache: 'no-store',
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        (async () => {
          if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
          try {
            const regs = await navigator.serviceWorker.getRegistrations();
            for (const reg of regs) {
              await reg.update().catch(() => {});
              if (reg.waiting) return true;
            }
          } catch {}
          return false;
        })(),
      ]);

      if (!verRes || !verRes.ok) {
        setStatus('error');
        return;
      }

      if (Array.isArray(verRes.releaseNotes) && verRes.releaseNotes.length > 0) {
        setReleaseNotes(
          verRes.releaseNotes.map((item: unknown) => String(item).toLowerCase()).slice(0, 12)
        );
      }

      if (Array.isArray(verRes.rolloutSchedule) && verRes.rolloutSchedule.length > 0) {
        const parsedWaves: RolloutWaveItem[] = verRes.rolloutSchedule
          .filter((item: unknown): item is RolloutWaveItem =>
            Boolean(item && typeof item === 'object' && 'monthLabel' in item && 'regions' in item)
          )
          .slice(0, 6);
        if (parsedWaves.length > 0) {
          setRolloutSchedule(parsedWaves);
        }
      }

      const remoteVersion =
        typeof verRes.version === 'string' ? verRes.version.trim() : CLIENT_VERSION;
      const remoteOfficial =
        typeof verRes.officialLabel === 'string'
          ? verRes.officialLabel
          : getCountryOfficialLabel(countryInfo, remoteVersion);
      setServerVersion(remoteVersion);
      setServerBuildId(
        betaEnabled && isBetaAllowed && typeof verRes.betaBuildTag === 'string'
          ? verRes.betaBuildTag
          : remoteOfficial
      );

      const semverNewer = compareSemverStrings(remoteVersion, CLIENT_VERSION) > 0;
      const prodDeploymentNewer =
        Boolean(verRes.isProductionDeployment) &&
        ((Boolean(verRes.deploymentId) &&
          Boolean(CLIENT_DEPLOYMENT_ID) &&
          verRes.deploymentId !== CLIENT_DEPLOYMENT_ID) ||
          (Boolean(verRes.commitSha) &&
            Boolean(CLIENT_COMMIT) &&
            verRes.commitSha !== CLIENT_COMMIT));

      setStatus(semverNewer || prodDeploymentNewer || swHasWaiting ? 'update_available' : 'up_to_date');
    } catch {
      setStatus('error');
    } finally {
      window.clearTimeout(timeoutId);
      inFlightRef.current = false;
    }
  }, [betaEnabled, countryInfo, isBetaAllowed]);

  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    void handleCheckForUpdates();
  }, [handleCheckForUpdates]);

  const handleBetaUpdateDownload = useCallback(async () => {
    if (!isBetaAllowed) {
      setBetaBlockedNotice(TAMI_REGION_CONFIG.betaUnavailableMessage);
      return;
    }
    if (betaDownloadState === 'downloading' || reloading) return;
    clearBetaTimers();
    setBetaDownloadState('downloading');
    setBetaProgress(0.14);

    betaTimerRef.current = window.setInterval(() => {
      setBetaProgress((prev) => (prev < 0.88 ? Math.min(0.88, prev + 0.12) : prev));
    }, 280);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    try {
      const [verRes] = await Promise.all([
        fetch(`/api/version?beta=1&country=${encodeURIComponent(countryInfo.iso)}&t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        (async () => {
          if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            try {
              const regs = await navigator.serviceWorker.getRegistrations();
              for (const reg of regs) {
                await reg.update().catch(() => {});
              }
            } catch {}
          }
        })(),
        new Promise((resolve) => window.setTimeout(resolve, 1600)),
      ]);

      clearBetaTimers();

      if (!verRes || !verRes.ok) {
        setBetaDownloadState('error');
        setBetaProgress(0);
        return;
      }

      if (verRes.betaAvailable === false || verRes.betaDeniedReason) {
        setBetaDownloadState('idle');
        setBetaProgress(0);
        setBetaEnabled(false);
        setBetaBlockedNotice(verRes.betaDeniedReason || TAMI_REGION_CONFIG.betaUnavailableMessage);
        return;
      }

      const tag =
        typeof verRes.betaBuildTag === 'string' && verRes.betaBuildTag.trim()
          ? verRes.betaBuildTag.trim()
          : betaLabel || `Tami Beta ${CLIENT_VERSION} C00`;
      setBetaBuildTag(tag);
      setBetaProgress(1);
      setBetaDownloadState('ready');

      // Automatically redirect to the requested beta URL after successful download
      window.setTimeout(() => {
        window.location.href = 'https://tami-chat-beta-v27.vercel.app';
      }, 1200);
    } catch {
      clearBetaTimers();
      setBetaDownloadState('error');
      setBetaProgress(0);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [betaDownloadState, betaLabel, clearBetaTimers, countryInfo.iso, isBetaAllowed, reloading]);

  const handleReloadNow = useCallback(async () => {
    if (reloading) return;
    setReloading(true);
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          await reg.update().catch(() => {});
        }
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Proceed with redirect / reload
    } finally {
      window.location.href = 'https://tami-chat-beta-v27.vercel.app';
    }
  }, [reloading]);

  const activeBuildText = betaEnabled && isBetaAllowed && betaLabel ? betaLabel : officialLabel;

  return (
    <section
      aria-label="TamiOS version and update check"
      className="relative overflow-hidden rounded-[30px] border border-white/25 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.68)] px-5 py-7 sm:px-8 sm:py-9 text-center"
    >
      {/* Crisp Tết 2027 silk liquid wave backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-100 scale-[1.02]"
        style={{
          backgroundImage: "url('/assets/tami-tet-2027-backdrop.jpg')",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-black/48 to-black/82"
      />

      <div className="relative z-10 flex flex-col items-center space-y-4">
        {/* Top OS Label */}
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/45 border border-[#F59E0B]/35 text-[11px] font-bold tracking-[0.18em] uppercase text-white shadow-sm">
          <ShieldCheck strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5 text-[#FBBF24]" />
          <span>{detectPlatform().isDesktop ? 'TAMI PC · 27 DESKTOP' : dict.tamiOs.badgeLabel}</span>
        </span>

        {/* Prominent Hero Major Version Number "27" in Tết 2027 Crimson-Gold Gradient */}
        <div className="py-1 select-none drop-shadow-[0_10px_28px_rgba(220,38,38,0.58)]">
          <span className="text-7xl sm:text-8xl font-black tracking-tight leading-none bg-gradient-to-r from-[#FB7185] via-[#F97316] to-[#FDE047] bg-clip-text text-transparent tabular-nums">
            {majorVersion}
          </span>
        </div>

        {/* Clean Version, Official/Beta Label & Region Identifier */}
        <div className="space-y-1">
          <p className="text-sm font-extrabold tracking-wide text-white tabular-nums">
            {activeBuildText}
          </p>
          <p className="text-xs font-medium text-amber-100/85 tabular-nums">
            {countryInfo.name} ({countryInfo.iso} · {countryInfo.dialCode}) · Mã vùng{' '}
            {countryInfo.regionCode} · Đợt Tháng {countryInfo.month}
          </p>
        </div>

        {/* Country Selector */}
        <div className="w-full max-w-md">
          <label className="sr-only" htmlFor="tamios-country-select">
            Chọn quốc gia và mã vùng cập nhật
          </label>
          <div className="relative flex items-center">
            <Globe
              strokeWidth={TAMI_ICON_STROKE}
              className="pointer-events-none absolute left-3.5 w-4 h-4 text-[#FBBF24]"
            />
            <select
              id="tamios-country-select"
              value={countryInfo.iso}
              onChange={(e) => handleSelectCountry(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-9 rounded-full bg-black/55 hover:bg-black/68 border border-white/20 text-xs font-semibold text-white appearance-none cursor-pointer focus:outline-none focus:border-amber-400/75"
            >
              {TAMI_REGION_CONFIG.countries.map((item) => (
                <option key={item.iso} value={item.iso} className="bg-[#14161D] text-white">
                  {item.name} ({item.iso} · {item.dialCode}) — {item.regionCode} · Tháng {item.month}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 w-4 h-4 text-white/70" />
          </div>
        </div>

        {/* Fast Update Check Status */}
        {status === 'checking' && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black/50 border border-white/20 text-xs font-bold text-white shadow-sm">
            <TamiGradientSpinner size={15} />
            <span>Đang kiểm tra cập nhật...</span>
          </div>
        )}

        {status === 'update_available' && (
          <div className="w-full max-w-md rounded-3xl bg-black/68 border border-amber-400/50 px-4 py-3.5 text-left space-y-2.5 shadow-xl">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-bold text-white">{dict.tamiOs.updateAvailable}</p>
                <p className="text-xs text-white/80 leading-relaxed tabular-nums">
                  {serverBuildId || serverVersion}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleReloadNow()}
              disabled={reloading}
              className="w-full min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
            >
              {reloading ? (
                <TamiGradientSpinner size={14} />
              ) : (
                <RefreshCw strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
              )}
              <span>{dict.tamiOs.reloadNow}</span>
            </button>
          </div>
        )}

        {status === 'up_to_date' && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/20 border border-amber-300/40 text-xs font-bold text-white shadow-sm">
            <CheckCircle2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{dict.tamiOs.upToDate}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-500/28 border border-red-300/40 text-xs font-bold text-white shadow-sm">
            <WifiOff strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-red-200 shrink-0" />
            <span>Không thể kiểm tra cập nhật. Nhấn để thử lại.</span>
          </div>
        )}

        {/* Primary Update Trigger + Beta Opt-in Controls */}
        <div className="pt-1 w-full max-w-md space-y-2.5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              disabled={status === 'checking' || reloading}
              onClick={() => void handleCheckForUpdates()}
              className="flex-1 min-h-[44px] px-5 rounded-full bg-black/50 hover:bg-black/65 border border-white/25 text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer shadow-lg whitespace-nowrap"
            >
              {status === 'checking' ? (
                <>
                  <TamiGradientSpinner size={15} />
                  <span>Đang kiểm tra cập nhật...</span>
                </>
              ) : (
                <>
                  <RefreshCw strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FBBF24]" />
                  <span>Kiểm tra cập nhật</span>
                </>
              )}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={betaEnabled && isBetaAllowed}
              onClick={handleToggleBeta}
              className={`min-h-[44px] px-4 rounded-full border text-xs font-bold inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 ${
                betaEnabled && isBetaAllowed
                  ? 'bg-gradient-to-r from-[#DC2626]/85 via-[#EA580C]/85 to-[#F59E0B]/85 border-amber-300/65 text-white shadow-md'
                  : !isBetaAllowed
                    ? 'bg-black/35 border-white/15 text-white/55'
                    : 'bg-black/45 hover:bg-black/60 border-white/25 text-white/90'
              }`}
            >
              <span>Thử nghiệm Beta</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  betaEnabled && isBetaAllowed ? 'bg-black/35' : 'bg-white/20'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${
                    betaEnabled && isBetaAllowed ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Country Beta Availability Notice for Non-Beta Countries (outside VN, CN, US) */}
          {(!isBetaAllowed || betaBlockedNotice) && (
            <div className="w-full rounded-2xl bg-black/52 px-4 py-2.5 text-left text-xs text-amber-200/90 leading-relaxed">
              {betaBlockedNotice || TAMI_REGION_CONFIG.betaUnavailableMessage}{' '}
              <span className="text-white/65">
                (Thử nghiệm Beta hiện chỉ hỗ trợ Việt Nam, Trung Quốc và Hoa Kỳ.)
              </span>
            </div>
          )}

          {/* Beta Server Download Panel — visible when country is eligible (VN, CN, US) and Beta is toggled ON */}
          {betaEnabled && isBetaAllowed && (
            <div className="w-full rounded-2xl bg-black/58 px-4 py-3.5 text-left space-y-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-amber-200 tabular-nums">
                    {betaLabel || `Tami Beta ${CLIENT_VERSION} C00`}
                  </p>
                  <p className="text-[11.5px] text-white/75 leading-relaxed">
                    Kênh thử nghiệm dành riêng cho {countryInfo.name} ({countryInfo.regionCode}) · Chính thức: {officialLabel}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={betaDownloadState === 'downloading' || reloading}
                  onClick={() => void handleBetaUpdateDownload()}
                  className="min-h-[44px] px-4 rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 shadow-md"
                >
                  {betaDownloadState === 'downloading' ? (
                    <TamiGradientSpinner size={14} />
                  ) : (
                    <Download strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                  )}
                  <span>Cập nhật</span>
                </button>
              </div>

              {betaDownloadState === 'downloading' && (
                <div className="space-y-2 pt-1 border-t border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-100">
                    <TamiGradientSpinner size={14} />
                    <span>Đang tải bản cập nhật trên máy chủ, vui lòng đợi</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#FACC15] transition-transform duration-300"
                      style={{ transform: `scaleX(${betaProgress})` }}
                    />
                  </div>
                </div>
              )}

              {betaDownloadState === 'ready' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                    <CheckCircle2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">
                      Đã tải {betaBuildTag || betaLabel || `Tami Beta ${CLIENT_VERSION} C00`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleReloadNow()}
                    disabled={reloading}
                    className="min-h-[36px] px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11.5px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {dict.tamiOs.reloadNow}
                  </button>
                </div>
              )}

              {betaDownloadState === 'error' && (
                <div className="flex items-center gap-2 pt-2 border-t border-white/10 text-xs font-semibold text-red-200">
                  <WifiOff strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 shrink-0" />
                  <span>Không thể kết nối máy chủ Beta. Nhấn Cập nhật để thử lại.</span>
                </div>
              )}
            </div>
          )}

          {/* Phased Rollout Schedule — 242 Countries (C01..C240), Month 1..4 */}
          <div className="w-full rounded-2xl bg-black/52 px-4 py-3.5 text-left space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-xs font-bold text-white">
                Lộ trình phát hành TamiOS {CLIENT_VERSION}
              </h3>
              <span className="text-[11px] font-semibold text-amber-300 tabular-nums">
                {TAMI_REGION_CONFIG.countries.length} quốc gia · C01–C240
              </span>
            </div>

            <p className="text-[11.5px] text-white/80 leading-relaxed">
              Việt Nam là nơi đầu tiên nhận bản cập nhật {CLIENT_VERSION} (Tami 27.2 C01), cùng đợt Tháng 1 với Trung Quốc và Hoa Kỳ, sau đó mở rộng sang Đông Nam Á (Tháng 2), Tây Á (Tháng 3) và toàn cầu (Tháng 4).
            </p>

            <div className="divide-y divide-white/10">
              {rolloutSchedule.map((item) => {
                const isCurrentWave = item.wave === countryInfo.month;
                return (
                  <div
                    key={item.wave}
                    className={`py-2 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-0.5 sm:gap-3 ${
                      isCurrentWave ? 'text-amber-200' : ''
                    }`}
                  >
                    <div className="text-xs font-bold text-white tabular-nums shrink-0">
                      Đợt {item.wave} · {item.monthLabel}
                      {item.regionCodes ? ` · ${item.regionCodes}` : ''}
                    </div>
                    <div className="text-[11.5px] text-amber-100/90 sm:text-right">
                      <span className="font-semibold text-white">{item.regions}</span>
                      <span className="text-white/60"> — {item.priorityNote}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setRegionsOpen((v) => !v)}
              className="min-h-[40px] px-4 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11.5px] font-medium text-white/85 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Tra cứu {TAMI_REGION_CONFIG.countries.length} mã vùng</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${regionsOpen ? 'rotate-180' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              className="min-h-[40px] px-4 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11.5px] font-medium text-white/85 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>có gì mới ở phiên bản {CLIENT_VERSION}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${notesOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Full 242-Country Directory Drawer */}
        {regionsOpen && (
          <div className="w-full max-w-md rounded-2xl bg-black/62 px-4 py-3.5 text-left space-y-3">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 w-3.5 h-3.5 text-white/55" />
              <input
                type="search"
                value={regionSearch}
                onChange={(e) => setRegionSearch(e.target.value)}
                placeholder="Tìm tên nước, ISO, mã vùng (C01) hoặc +84..."
                className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-white/[0.07] border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-amber-400/70"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 1, label: 'Tháng 1' },
                  { id: 2, label: 'Tháng 2' },
                  { id: 3, label: 'Tháng 3' },
                  { id: 4, label: 'Tháng 4' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRegionMonthFilter(tab.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    regionMonthFilter === tab.id
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
                      : 'bg-white/[0.06] text-white/70 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-white/10 pr-1">
              {filteredCountries.length === 0 ? (
                <p className="py-4 text-center text-xs text-white/55">
                  Không tìm thấy quốc gia phù hợp.
                </p>
              ) : (
                filteredCountries.map((entry: CountryRolloutEntry) => {
                  const isSelected = entry.iso === countryInfo.iso;
                  return (
                    <button
                      key={entry.iso}
                      type="button"
                      onClick={() => handleSelectCountry(entry.iso)}
                      className={`w-full py-2 px-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer rounded-lg ${
                        isSelected ? 'bg-amber-500/18' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {entry.name} ({entry.iso} · {entry.dialCode})
                        </p>
                        <p className="text-[11px] text-white/60 tabular-nums">
                          {getCountryOfficialLabel(entry, CLIENT_VERSION)}
                          {entry.betaEnabled && entry.betaLabel
                            ? ` · Beta: ${entry.betaLabel}`
                            : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-amber-300 tabular-nums shrink-0">
                        {entry.regionCode} · T{entry.month}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {notesOpen && (
          <div className="w-full max-w-md rounded-2xl bg-black/55 px-4 py-3 text-left space-y-1.5">
            {releaseNotes.map((note, idx) => (
              <p key={idx} className="text-[11.5px] text-white/85 leading-relaxed flex gap-2">
                <span className="text-[#FBBF24] shrink-0">•</span>
                <span>{note}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
