import { extractQrSessionIdFromText } from '@/src/lib/auth/qrLoginClient';

export interface VietQrBankInfo {
  bin: string;
  code: string;
  shortName: string;
  name: string;
  appId: string;
  accentColor: string;
}

export const VIETQR_BANKS: VietQrBankInfo[] = [
  { bin: '970436', code: 'VCB', shortName: 'Vietcombank', name: 'Ngân hàng Ngoại thương Việt Nam', appId: 'vcb', accentColor: '#16A34A' },
  { bin: '970407', code: 'TCB', shortName: 'Techcombank', name: 'Ngân hàng Kỹ thương Việt Nam', appId: 'tcb', accentColor: '#DC2626' },
  { bin: '970422', code: 'MB', shortName: 'MB Bank', name: 'Ngân hàng Quân đội', appId: 'mb', accentColor: '#2563EB' },
  { bin: '970418', code: 'BIDV', shortName: 'BIDV', name: 'Ngân hàng Đầu tư và Phát triển VN', appId: 'bidv', accentColor: '#0EA5E9' },
  { bin: '970415', code: 'ICB', shortName: 'VietinBank', name: 'Ngân hàng Công thương Việt Nam', appId: 'icb', accentColor: '#1D4ED8' },
  { bin: '970416', code: 'ACB', shortName: 'ACB', name: 'Ngân hàng Á Châu', appId: 'acb', accentColor: '#2563EB' },
  { bin: '970432', code: 'VPB', shortName: 'VPBank', name: 'Ngân hàng Việt Nam Thịnh Vượng', appId: 'vpb', accentColor: '#15803D' },
  { bin: '970423', code: 'TPB', shortName: 'TPBank', name: 'Ngân hàng Tiên Phong', appId: 'tpb', accentColor: '#7C3AED' },
  { bin: '970403', code: 'STB', shortName: 'Sacombank', name: 'Ngân hàng Sài Gòn Thương Tín', appId: 'stb', accentColor: '#0284C7' },
  { bin: '970405', code: 'VBA', shortName: 'Agribank', name: 'Ngân hàng NN&PTNT Việt Nam', appId: 'vba', accentColor: '#B91C1C' },
  { bin: '970437', code: 'HDB', shortName: 'HDBank', name: 'Ngân hàng Phát triển TP.HCM', appId: 'hdb', accentColor: '#DC2626' },
  { bin: '970441', code: 'VIB', shortName: 'VIB', name: 'Ngân hàng Quốc tế', appId: 'vib', accentColor: '#2563EB' },
  { bin: '970443', code: 'SHB', shortName: 'SHB', name: 'Ngân hàng Sài Gòn - Hà Nội', appId: 'shb', accentColor: '#EA580C' },
  { bin: '970426', code: 'MSB', shortName: 'MSB', name: 'Ngân hàng Hàng Hải', appId: 'msb', accentColor: '#F97316' },
  { bin: '970448', code: 'OCB', shortName: 'OCB', name: 'Ngân hàng Phương Đông', appId: 'ocb', accentColor: '#16A34A' },
  { bin: '970440', code: 'SEAB', shortName: 'SeABank', name: 'Ngân hàng Đông Nam Á', appId: 'seab', accentColor: '#DC2626' },
  { bin: '970431', code: 'EIB', shortName: 'Eximbank', name: 'Ngân hàng Xuất Nhập khẩu', appId: 'eib', accentColor: '#0284C7' },
  { bin: '970428', code: 'NAB', shortName: 'Nam A Bank', name: 'Ngân hàng Nam Á', appId: 'nab', accentColor: '#EAB308' },
  { bin: '970454', code: 'BVB', shortName: 'BVBank / Timo', name: 'Ngân hàng Bản Việt', appId: 'timo', accentColor: '#7C3AED' },
  { bin: '970449', code: 'LPB', shortName: 'LPBank', name: 'Ngân hàng Lộc Phát Việt Nam', appId: 'lpb', accentColor: '#D97706' },
  { bin: '970409', code: 'BAB', shortName: 'Bac A Bank', name: 'Ngân hàng Bắc Á', appId: 'bab', accentColor: '#B45309' },
  { bin: '970425', code: 'ABB', shortName: 'ABBANK', name: 'Ngân hàng An Bình', appId: 'abb', accentColor: '#0D9488' },
  { bin: '970419', code: 'NCB', shortName: 'NCB', name: 'Ngân hàng Quốc Dân', appId: 'ncb', accentColor: '#2563EB' },
  { bin: '970412', code: 'PVCB', shortName: 'PVcomBank', name: 'Ngân hàng Đại Chúng', appId: 'pvcb', accentColor: '#CA8A04' },
  { bin: '970458', code: 'UOB', shortName: 'UOB Vietnam', name: 'Ngân hàng UOB Việt Nam', appId: 'uob', accentColor: '#1D4ED8' },
  { bin: '970424', code: 'SHBVN', shortName: 'Shinhan Bank', name: 'Ngân hàng Shinhan Việt Nam', appId: 'shbvn', accentColor: '#2563EB' },
  { bin: '970462', code: 'KB', shortName: 'Kookmin', name: 'Kookmin Bank', appId: 'kbhn', accentColor: '#D97706' },
  { bin: '970438', code: 'BVB2', shortName: 'BaoViet Bank', name: 'Ngân hàng Bảo Việt', appId: 'bvb', accentColor: '#0284C7' },
  { bin: '971005', code: 'VTM', shortName: 'Viettel Money', name: 'Ví điện tử Viettel Money', appId: 'viettelmoney', accentColor: '#DC2626' },
  { bin: '971011', code: 'VNPT', shortName: 'VNPT Money', name: 'Ví điện tử VNPT Money', appId: 'vnptmoney', accentColor: '#2563EB' },
  { bin: '971025', code: 'MOMO', shortName: 'MoMo', name: 'Ví điện tử MoMo', appId: 'momo', accentColor: '#DB2777' },
];

const BANK_BY_BIN = new Map<string, VietQrBankInfo>(
  VIETQR_BANKS.map((bank) => [bank.bin, bank])
);

export const POPULAR_VIETQR_APPS: Array<{
  appId: string;
  label: string;
  schemePrefix?: string;
}> = [
  { appId: 'vcb', label: 'Vietcombank', schemePrefix: 'vcbdigibank://' },
  { appId: 'mb', label: 'MB Bank', schemePrefix: 'mbbank://' },
  { appId: 'tcb', label: 'Techcombank', schemePrefix: 'techcombankmobile://' },
  { appId: 'bidv', label: 'BIDV Smart', schemePrefix: 'bidvsmartbanking://' },
  { appId: 'icb', label: 'VietinBank', schemePrefix: 'vietinbankipay://' },
  { appId: 'acb', label: 'ACB ONE', schemePrefix: 'acbapp://' },
  { appId: 'tpb', label: 'TPBank', schemePrefix: 'tpbankmobile://' },
  { appId: 'vpb', label: 'VPBank NEO', schemePrefix: 'vpbankneo://' },
  { appId: 'momo', label: 'MoMo', schemePrefix: 'momo://' },
];

export interface VietQrParsedData {
  bankBin: string;
  bankInfo: VietQrBankInfo | null;
  accountNumber: string;
  accountName: string;
  amount: string;
  amountFormatted: string;
  description: string;
  currency: string;
  isDynamic: boolean;
}

export interface WifiQrParsedData {
  ssid: string;
  password: string;
  encryption: string;
  hidden: boolean;
}

export type ParsedQrResult =
  | {
      kind: 'tami_login';
      raw: string;
      sessionId: string;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'tami_profile';
      raw: string;
      uid?: string;
      username?: string;
      profileUrl: string;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'vietqr';
      raw: string;
      bank: VietQrParsedData;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'url';
      raw: string;
      safeUrl: string;
      hostname: string;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'wifi';
      raw: string;
      wifi: WifiQrParsedData;
      title: string;
      subtitle: string;
    }
  | {
      kind: 'contact';
      raw: string;
      actionHref: string;
      contactType: 'phone' | 'email' | 'vcard';
      title: string;
      subtitle: string;
    }
  | {
      kind: 'text';
      raw: string;
      title: string;
      subtitle: string;
    };

export interface RecentQrScanEntry {
  id: string;
  kind: ParsedQrResult['kind'];
  raw: string;
  title: string;
  subtitle: string;
  scannedAtMs: number;
}

const RECENT_SCANS_STORAGE_KEY = 'tami_qr_recent_scans_v1';

/**
 * Parses standard EMVCo TLV (Tag 2 digits, Length 2 digits, Value N chars).
 */
export function parseEmvTlvMap(payload: string): Record<string, string> {
  const result: Record<string, string> = {};
  let index = 0;
  while (index + 4 <= payload.length) {
    const tag = payload.slice(index, index + 2);
    const lenStr = payload.slice(index + 2, index + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      break;
    }
    const len = parseInt(lenStr, 10);
    if (!Number.isFinite(len) || len < 0 || index + 4 + len > payload.length) {
      break;
    }
    const value = payload.slice(index + 4, index + 4 + len);
    result[tag] = value;
    index += 4 + len;
  }
  return result;
}

export function formatVndAmount(rawAmount: string): string {
  const numeric = Number(String(rawAmount || '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return '';
  return `${numeric.toLocaleString('vi-VN')} đ`;
}

export function parseVietQrPayload(rawText: string): VietQrParsedData | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed.startsWith('000201')) return null;

  const top = parseEmvTlvMap(trimmed);
  // Look through merchant account information tags 26..51 for NAPAS VietQR AID A000000727
  let bankBin = '';
  let accountNumber = '';

  for (let tagNum = 26; tagNum <= 51; tagNum += 1) {
    const tagKey = String(tagNum).padStart(2, '0');
    const block = top[tagKey];
    if (!block) continue;
    const sub = parseEmvTlvMap(block);
    const guid = (sub['00'] || '').toUpperCase();
    if (guid.includes('A000000727') || tagKey === '38') {
      const beneficiaryBlock = sub['01'] || '';
      if (beneficiaryBlock) {
        const benSub = parseEmvTlvMap(beneficiaryBlock);
        bankBin = (benSub['00'] || '').trim();
        accountNumber = (benSub['01'] || '').trim();
      }
      if (!bankBin && /^\d{6}$/.test(sub['01'] || '')) {
        bankBin = sub['01'].trim();
      }
      if (bankBin || accountNumber) break;
    }
  }

  if (!bankBin && !accountNumber) {
    return null;
  }

  const additionalBlock = top['62'] ? parseEmvTlvMap(top['62']) : {};
  const amount = (top['54'] || '').trim();
  const currency = (top['53'] || '704').trim();
  const accountName = (top['59'] || '').trim();
  const description = (additionalBlock['08'] || additionalBlock['05'] || additionalBlock['07'] || '').trim();
  const bankInfo = BANK_BY_BIN.get(bankBin) || null;
  const isDynamic = top['01'] === '12';

  return {
    bankBin,
    bankInfo,
    accountNumber,
    accountName,
    amount,
    amountFormatted: formatVndAmount(amount),
    description,
    currency,
    isDynamic,
  };
}

/**
 * Generates an official VietQR deep link to hand off transfer details to banking apps on iOS/Android.
 */
export function buildVietQrBankAppLink(
  bankData: VietQrParsedData,
  preferredAppId?: string
): string {
  const safeAppId = (preferredAppId || bankData.bankInfo?.appId || 'vcb')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .toLowerCase();
  const params = new URLSearchParams();
  params.set('app', safeAppId);
  if (bankData.accountNumber && bankData.bankBin) {
    params.set('ba', `${bankData.accountNumber}@${bankData.bankBin}`);
  }
  if (bankData.amount) {
    params.set('am', bankData.amount);
  }
  if (bankData.description) {
    params.set('tn', bankData.description);
  }
  if (bankData.accountName) {
    params.set('bn', bankData.accountName);
  }
  return `https://dl.vietqr.io/pay?${params.toString()}`;
}

export function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const candidate =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/|$|\?|#)/i.test(trimmed)
        ? `https://${trimmed}`
        : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractTamiProfileTarget(
  rawText: string
): { uid?: string; username?: string; profileUrl: string } | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  // 1. Direct deep link scheme: tami://profile?uid=... or tami://profile?username=...
  if (/^tami:\/\/profile/i.test(trimmed)) {
    const queryPart = trimmed.split('?')[1] || '';
    const params = new URLSearchParams(queryPart);
    const uid = params.get('uid')?.trim() || undefined;
    const username = params.get('username')?.trim().replace(/^@/, '') || undefined;
    if (uid || username) {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const profileUrl = uid
        ? `${origin}/#/profile?uid=${encodeURIComponent(uid)}`
        : `${origin}/#/profile?username=${encodeURIComponent(username!)}`;
      return { uid, username, profileUrl };
    }
  }

  // 2. HTTP/HTTPS URL containing /#/profile?uid=... or /profile?uid=...
  const safeUrl = sanitizeHttpUrl(trimmed);
  if (safeUrl) {
    try {
      const parsed = new URL(safeUrl);
      const hashPath = parsed.hash.replace(/^#\/?/, '');
      const hashQueryIdx = hashPath.indexOf('?');
      const hashRoute = (hashQueryIdx >= 0 ? hashPath.slice(0, hashQueryIdx) : hashPath).toLowerCase();
      const hashParams =
        hashQueryIdx >= 0 ? new URLSearchParams(hashPath.slice(hashQueryIdx + 1)) : null;

      if (hashRoute === 'profile' && hashParams) {
        const uid = hashParams.get('uid')?.trim() || undefined;
        const username = hashParams.get('username')?.trim().replace(/^@/, '') || undefined;
        if (uid || username) {
          return { uid, username, profileUrl: safeUrl };
        }
      }

      if (parsed.pathname.toLowerCase().endsWith('/profile')) {
        const uid = parsed.searchParams.get('uid')?.trim() || undefined;
        const username = parsed.searchParams.get('username')?.trim().replace(/^@/, '') || undefined;
        if (uid || username) {
          return { uid, username, profileUrl: safeUrl };
        }
      }
    } catch {
      // Fall through
    }
  }

  // 3. Direct @username handle
  if (/^@[a-zA-Z0-9._-]{2,40}$/.test(trimmed)) {
    const username = trimmed.slice(1);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return {
      username,
      profileUrl: `${origin}/#/profile?username=${encodeURIComponent(username)}`,
    };
  }

  return null;
}

function parseWifiPayload(raw: string): WifiQrParsedData | null {
  if (!/^WIFI:/i.test(raw)) return null;
  const body = raw.slice(5);
  const extract = (key: string) => {
    const m = body.match(new RegExp(`(?:^|;)${key}:([^;]*)`, 'i'));
    return m ? m[1].replace(/\\([\\;,:])/g, '$1') : '';
  };
  const ssid = extract('S');
  if (!ssid) return null;
  return {
    ssid,
    password: extract('P'),
    encryption: (extract('T') || 'WPA').toUpperCase(),
    hidden: extract('H').toLowerCase() === 'true',
  };
}

export function parseUniversalQr(rawText: string): ParsedQrResult {
  const raw = String(rawText || '').trim();

  // 1. TamiID QR Login
  const sessionId = extractQrSessionIdFromText(raw);
  if (sessionId) {
    return {
      kind: 'tami_login',
      raw,
      sessionId,
      title: 'Đăng nhập TamiID bằng mã QR',
      subtitle: 'Xác nhận đăng nhập an toàn trên thiết bị mới',
    };
  }

  // 2. VietQR / Bank Transfer EMVCo QR
  const vietqr = parseVietQrPayload(raw);
  if (vietqr) {
    const bankLabel = vietqr.bankInfo?.shortName || `Ngân hàng (${vietqr.bankBin})`;
    return {
      kind: 'vietqr',
      raw,
      bank: vietqr,
      title: bankLabel,
      subtitle: vietqr.accountNumber
        ? `STK: ${vietqr.accountNumber}${vietqr.amountFormatted ? ` · ${vietqr.amountFormatted}` : ''}`
        : 'Mã chuyển khoản VietQR',
    };
  }

  // 3. Tami Profile / Friend Finder QR
  const profileTarget = extractTamiProfileTarget(raw);
  if (profileTarget) {
    return {
      kind: 'tami_profile',
      raw,
      uid: profileTarget.uid,
      username: profileTarget.username,
      profileUrl: profileTarget.profileUrl,
      title: profileTarget.username ? `@${profileTarget.username}` : 'Hồ sơ Tami Chat',
      subtitle: 'Xem trang cá nhân, nhắn tin hoặc kết bạn nhanh',
    };
  }

  // 4. Wi-Fi QR
  const wifi = parseWifiPayload(raw);
  if (wifi) {
    return {
      kind: 'wifi',
      raw,
      wifi,
      title: `Wi-Fi: ${wifi.ssid}`,
      subtitle: wifi.password ? `Mật khẩu: ${wifi.password}` : `Bảo mật: ${wifi.encryption}`,
    };
  }

  // 5. Phone / Email / vCard
  if (/^tel:[+\d\s()-]{4,}$/i.test(raw)) {
    const num = raw.slice(4).trim();
    return {
      kind: 'contact',
      raw,
      actionHref: `tel:${num.replace(/[^\d+]/g, '')}`,
      contactType: 'phone',
      title: num,
      subtitle: 'Số điện thoại',
    };
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(raw)) {
    const email = raw.slice(7).split('?')[0].trim();
    return {
      kind: 'contact',
      raw,
      actionHref: `mailto:${email}`,
      contactType: 'email',
      title: email,
      subtitle: 'Địa chỉ email',
    };
  }

  // 6. Standard Web URL
  const safeUrl = sanitizeHttpUrl(raw);
  if (safeUrl) {
    const hostname = new URL(safeUrl).hostname.replace(/^www\./i, '');
    return {
      kind: 'url',
      raw,
      safeUrl,
      hostname,
      title: safeUrl,
      subtitle: hostname,
    };
  }

  // 7. Plain text fallback
  return {
    kind: 'text',
    raw,
    title: raw.length > 72 ? `${raw.slice(0, 72)}...` : raw,
    subtitle: 'Nội dung văn bản thuần',
  };
}

export function loadRecentQrScans(): RecentQrScanEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SCANS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.raw === 'string' &&
        typeof item.title === 'string'
    );
  } catch {
    return [];
  }
}

export function saveRecentQrScan(parsed: ParsedQrResult): RecentQrScanEntry[] {
  if (typeof window === 'undefined') return [];
  const current = loadRecentQrScans();
  const nextEntry: RecentQrScanEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: parsed.kind,
    raw: parsed.raw,
    title: parsed.title,
    subtitle: parsed.subtitle,
    scannedAtMs: Date.now(),
  };
  const deduped = [nextEntry, ...current.filter((item) => item.raw !== parsed.raw)].slice(0, 25);
  try {
    window.localStorage.setItem(RECENT_SCANS_STORAGE_KEY, JSON.stringify(deduped));
  } catch {
    // Ignore storage quota issues
  }
  return deduped;
}

export function clearRecentQrScans(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_SCANS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
