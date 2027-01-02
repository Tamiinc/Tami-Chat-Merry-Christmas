import {
  getCountryBetaLabel,
  getCountryOfficialLabel,
  getCountryRolloutInfo,
  isBetaSupportedCountry,
  TAMI_REGION_CONFIG,
} from '../data/tamiosRegions.js';

export interface VersionHandlerResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const DEFAULT_APP_VERSION = TAMI_REGION_CONFIG.version || '27.2';
const DEFAULT_BUILD_GENERATION = 'C27';
const VERSION_27_2_NOTES = [
  'việt nam là quốc gia đầu tiên nhận bản cập nhật tamios 27.2 (tami 27.2 c01), cùng đợt mở màn tháng 1 với trung quốc và hoa kỳ',
  'áp dụng mã vùng chính thức từ c01 đến c240 cho toàn bộ 242 quốc gia & vùng lãnh thổ theo 4 đợt (tháng 1–tháng 4)',
  'chương trình thử nghiệm beta (tami beta 27.2 c00) khả dụng tại việt nam, trung quốc và hoa kỳ',
  'làm mới tab điều hướng tami ai, không gian lập trình build with me và hệ thống chọn 5 mô hình tami llm',
  'tối ưu thông báo thời tiết oa tự động theo vị trí và đồng bộ giao diện liquid glass toàn hệ thống',
];

export interface RolloutWave {
  wave: number;
  monthLabel: string;
  regionCodes: string;
  regions: string;
  countryCount: number;
  priorityNote: string;
}

const MONTH_1_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 1).length;
const MONTH_2_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 2).length;
const MONTH_3_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 3).length;
const MONTH_4_COUNT = TAMI_REGION_CONFIG.countries.filter((c) => c.month === 4).length;

export const ROLLOUT_27_2_SCHEDULE: RolloutWave[] = [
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
    priorityNote: 'Mở rộng sau Trung Quốc tới 10 quốc gia Đông Nam Á',
  },
  {
    wave: 3,
    monthLabel: 'Tháng 3',
    regionCodes: 'C12–C30',
    regions: 'Tây Á (UAE, Ả Rập Xê-út, Qatar, Thổ Nhĩ Kỳ, Georgia...)',
    countryCount: MONTH_3_COUNT,
    priorityNote: 'Triển khai sang 19 quốc gia khu vực Tây Á',
  },
  {
    wave: 4,
    monthLabel: 'Tháng 4',
    regionCodes: 'C31–C240',
    regions: 'Toàn cầu (210 quốc gia & vùng lãnh thổ còn lại)',
    countryCount: MONTH_4_COUNT,
    priorityNote: 'Phát hành đồng bộ các khu vực còn lại',
  },
];

function sanitizeCountryCode(raw?: string | null): string {
  const cleaned = (raw || 'vn')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 2);
  return cleaned.length === 2 ? cleaned : 'vn';
}

function getBuildGenerationFromVersion(version: string): string {
  const trimmed = (version || DEFAULT_APP_VERSION).trim();
  const major = trimmed.split('.')[0]?.replace(/[^0-9]/g, '') || '27';
  const envGen = (process.env.TAMI_BUILD_GENERATION || '').trim();
  if (/^[A-Za-z0-9]{2,8}$/.test(envGen)) return envGen;
  return major === '27' ? DEFAULT_BUILD_GENERATION : `C${major}`;
}

export async function handleVersionRequest(req: {
  httpMethod: string;
  beta?: boolean;
  country?: string | null;
}): Promise<VersionHandlerResult> {
  const method = (req.httpMethod || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({
        ok: false,
        error: 'METHOD_NOT_ALLOWED',
        message: 'Only GET requests are supported.',
      }),
    };
  }

  // Strictly expose ONLY non-secret deployment metadata from Vercel/runtime environment
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
  const rawVercelEnv = (process.env.VERCEL_ENV || '').trim().toLowerCase();
  const channel: 'production' | 'preview' | 'development' | 'local' =
    rawVercelEnv === 'production'
      ? 'production'
      : rawVercelEnv === 'preview'
        ? 'preview'
        : rawVercelEnv === 'development'
          ? 'development'
          : isVercel
            ? 'preview'
            : 'local';

  const appVersion =
    (process.env.TAMI_APP_VERSION || DEFAULT_APP_VERSION).trim() || DEFAULT_APP_VERSION;
  const buildGeneration = getBuildGenerationFromVersion(appVersion);
  const defaultCountry = sanitizeCountryCode(
    req.country || process.env.TAMI_REGION_CODE || process.env.VITE_TAMI_COUNTRY_CODE || 'vn'
  );

  const countryInfo = getCountryRolloutInfo(defaultCountry);
  const officialLabel = getCountryOfficialLabel(countryInfo, appVersion);
  const betaLabel = getCountryBetaLabel(countryInfo, appVersion);
  const betaAvailable = isBetaSupportedCountry(countryInfo.iso);

  // Only allow Production deployments (or verified non-Vercel self-hosted server) to advertise releases.
  // Preview/Development deployments must never trigger update notifications for Production clients.
  const isProductionDeployment = channel === 'production';

  const commitSha = (process.env.VERCEL_GIT_COMMIT_SHA || '').trim() || null;
  const deploymentId = (process.env.VERCEL_DEPLOYMENT_ID || '').trim() || null;

  const isBeta = Boolean(req.beta);
  const betaAllowedForRequest = isBeta && betaAvailable;
  const betaBuildTag = betaLabel || `${buildGeneration}-${appVersion.split('.')[0] || '27'}T${appVersion}-C00`;

  const payload = {
    ok: true,
    osName: 'TamiOS',
    version: appVersion,
    buildGeneration,
    defaultCountry,
    country: countryInfo,
    regionCode: countryInfo.regionCode,
    dialCode: countryInfo.dialCode,
    rolloutMonth: countryInfo.month,
    officialLabel,
    betaLabel,
    firstRolloutCountry: 'vn',
    rolloutOrderSummary:
      'Việt Nam nhận bản 27.2 đầu tiên · Đợt 1 (Tháng 1 · C01): Việt Nam, Trung Quốc, Hoa Kỳ · Đợt 2 (Tháng 2 · C02–C11): Đông Nam Á · Đợt 3 (Tháng 3 · C12–C30): Tây Á · Đợt 4 (Tháng 4 · C31–C240): Toàn cầu',
    rolloutSchedule: ROLLOUT_27_2_SCHEDULE,
    totalCountries: TAMI_REGION_CONFIG.countries.length,
    betaCountries: TAMI_REGION_CONFIG.betaCountries,
    betaUnavailableMessage: TAMI_REGION_CONFIG.betaUnavailableMessage,
    betaAvailable,
    betaRequested: isBeta,
    betaDeniedReason: isBeta && !betaAvailable ? TAMI_REGION_CONFIG.betaUnavailableMessage : null,
    betaBuildTag: betaAllowedForRequest ? betaBuildTag : null,
    buildIdTemplate: `${countryInfo.regionCode}-${appVersion.split('.')[0] || '27'}T${appVersion}`,
    channel: betaAllowedForRequest ? 'beta' : channel,
    isProductionDeployment,
    deploymentId: isProductionDeployment ? deploymentId : null,
    commitSha: isProductionDeployment ? commitSha : null,
    releaseNotes: VERSION_27_2_NOTES,
    serverTimeMs: Date.now(),
  };

  return {
    statusCode: 200,
    headers,
    body: method === 'HEAD' ? '' : JSON.stringify(payload),
  };
}
