import type { Request, Response, NextFunction } from 'express';

export type FirewallBlockCategory =
  | 'HIGH_RISK_COUNTRY'
  | 'VPN_PROXY_TOR'
  | 'SUSPICIOUS_IP'
  | 'WAF_THREAT'
  | 'RATE_LIMIT';

export interface IpIntelligenceResult {
  ip: string;
  countryCode: string | null;
  country: string | null;
  city: string | null;
  region: string | null;
  isp: string | null;
  org: string | null;
  asn: string | null;
  isVpn: boolean;
  isProxy: boolean;
  isTor: boolean;
  isHostingProxy: boolean;
  isHighRiskCountry: boolean;
  isSuspiciousIp: boolean;
  blocked: boolean;
  category: FirewallBlockCategory | null;
  reasonCode: string | null;
  reasonMessage: string | null;
  source: 'edge' | 'ipwhois' | 'ipapi' | 'heuristic' | 'local';
  checkedAtMs: number;
}

// High-risk cyberattack / malware-origin regions blocked at firewall edge
const HIGH_RISK_COUNTRY_CODES = new Set([
  'CN', // China
  'KP', // North Korea
  'RU', // Russia
  'IR', // Iran
  'BY', // Belarus
]);

const HIGH_RISK_TIMEZONES = new Set([
  'asia/shanghai',
  'asia/chongqing',
  'asia/harbin',
  'asia/urumqi',
  'asia/kashgar',
  'asia/pyongyang',
  'europe/moscow',
  'asia/tehran',
  'europe/minsk',
]);

// Known commercial VPNs, Tor relays, anonymizers & proxy-heavy networks
const VPN_OR_PROXY_KEYWORDS = [
  'nordvpn',
  'expressvpn',
  'protonvpn',
  'proton ag',
  'mullvad',
  'surfshark',
  'cyberghost',
  'private internet access',
  'windscribe',
  'ipvanish',
  'vyprvpn',
  'tunnelbear',
  'hotspot shield',
  'anchorfree',
  'hidemyass',
  'purevpn',
  'torguard',
  'airvpn',
  'ivpn',
  'adguard vpn',
  'cloudflare warp',
  'psiphon',
  'lantern',
  'astrill',
  'zenmate',
  'browsec',
  'betternet',
  'urban vpn',
  'ovpn',
  'perfect privacy',
  'azirevpn',
  'cactusvpn',
  'strongvpn',
  'fastestvpn',
  'zoogvpn',
  'keepsolid',
  'vpn unlimited',
  'tor exit',
  'tor project',
  'the tor project',
  'anonymizer',
  'socks5',
  'socks4',
  'open proxy',
];

// Datacenter / VPS providers overwhelmingly abused as VPN exit nodes or botnet proxies
const HOSTING_PROXY_KEYWORDS = [
  'm247',
  'datacamp limited',
  'cdn77',
  'tzulo',
  'choopa',
  'vultr',
  'digitalocean',
  'linode',
  'hetzner',
  'ovh',
  'scaleway',
  'contabo',
  'frantech',
  'buyvm',
  'leaseweb',
  'psychz',
  'sharktech',
  'quadranet',
  'serverius',
  'fdcservers',
  'hostwinds',
  'racknerd',
  'colocrossing',
  'nforce',
  'worldstream',
  'aeza',
  'stark industries',
  'alibaba cloud',
  'aliyun',
  'tencent cloud',
  'huawei cloud',
  'chinanet',
  'china telecom',
  'china unicom',
  'china mobile',
];

const MALICIOUS_USER_AGENT_RE =
  /(sqlmap|nikto|nmap|masscan|zgrab|nuclei|wpscan|gobuster|dirbuster|acunetix|nessus|openvas|havij|commix|w3af|hydra|metasploit|burp\s*suite)/i;

const BLOCKED_PROBE_PATH_RE =
  /(?:^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|\.svn(?:\/|$)|\.hg(?:\/|$)|\.aws(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php|xmlrpc\.php|phpmyadmin|pma(?:\/|$)|etc\/passwd|proc\/self|actuator(?:\/|$)|cgi-bin\/)/i;

const WAF_INJECTION_RE =
  /(\.\.[\/\\]|%2e%2e[%2f%5c]|<script[\s>]|javascript:|union\s+(?:all\s+)?select\b|sleep\(\s*\d+\s*\)|benchmark\(|waitfor\s+delay|\$\{jndi:|(?:;|\|\||&&)\s*(?:cat|ls|id|whoami|uname|wget|curl)\b)/i;

const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/;

const IP_INTEL_CACHE_TTL_MS = 15 * 60_000;
const MAX_INTEL_CACHE_SIZE = 2000;
const ipIntelCache = new Map<string, { expiresAtMs: number; value: IpIntelligenceResult }>();

const RATE_WINDOW_MS = 15_000;
const MAX_API_REQUESTS_PER_WINDOW = 140;
const WAF_BAN_DURATION_MS = 10 * 60_000;
const MAX_RATE_TRACKED_IPS = 4000;
const ipRateBuckets = new Map<string, number[]>();
const wafBannedIps = new Map<string, { untilMs: number; reason: string }>();

function getHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) return String(v[0] || '').trim();
      return String(v || '').trim();
    }
  }
  return '';
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  const normalized = ip.trim().toLowerCase();
  if (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === 'localhost' ||
    normalized === '0.0.0.0' ||
    normalized.startsWith('10.') ||
    normalized.startsWith('192.168.') ||
    normalized.startsWith('169.254.') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80:')
  ) {
    return true;
  }
  if (normalized.startsWith('172.')) {
    const second = Number(normalized.split('.')[1] || 0);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function isValidIpSyntax(ip: string): boolean {
  if (!ip) return false;
  return IPV4_RE.test(ip) || (ip.includes(':') && IPV6_RE.test(ip));
}

export function maskIpForDisplay(ip: string): string {
  if (!ip || isPrivateOrLoopbackIp(ip)) return 'Nội bộ';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.*.*`;
    }
  }
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return `${parts.slice(0, 2).join(':')}::*`;
  }
  return 'Ẩn danh';
}

export function extractFirewallClientIp(
  headers: Record<string, string | string[] | undefined>,
  rawClientIp?: string | null
): { ip: string; suspiciousHeaderAnomaly: boolean } {
  const cfIp = getHeader(headers, 'cf-connecting-ip');
  const vercelFwd = getHeader(headers, 'x-vercel-forwarded-for');
  const xff = getHeader(headers, 'x-forwarded-for');
  const xRealIp = getHeader(headers, 'x-real-ip');

  let suspiciousHeaderAnomaly = false;

  // Detect explicit anonymizer / proxy headers injected by web proxies or Tor bridges
  const proxyVia = getHeader(headers, 'via');
  if (
    getHeader(headers, 'x-tor') ||
    getHeader(headers, 'x-anonymous-proxy') ||
    /\b(tor|socks|privoxy|squid|3proxy|shadowsocks)\b/i.test(proxyVia)
  ) {
    suspiciousHeaderAnomaly = true;
  }

  // Detect spoofed multi-hop private/non-IP garbage in X-Forwarded-For
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('::ffff:') ? s.slice(7) : s));
    if (hops.length > 6) {
      suspiciousHeaderAnomaly = true;
    }
    for (const hop of hops) {
      if (!isValidIpSyntax(hop)) {
        suspiciousHeaderAnomaly = true;
        break;
      }
    }
  }

  const candidates = [cfIp, vercelFwd, xff, xRealIp, rawClientIp || ''];
  for (const candidate of candidates) {
    const first = candidate.split(',')[0]?.trim() || '';
    if (!first) continue;
    const stripped = first.startsWith('::ffff:') ? first.slice(7) : first;
    if (stripped) {
      if (!isValidIpSyntax(stripped) && stripped !== 'localhost') {
        return { ip: stripped, suspiciousHeaderAnomaly: true };
      }
      return { ip: stripped, suspiciousHeaderAnomaly };
    }
  }

  return { ip: '127.0.0.1', suspiciousHeaderAnomaly };
}

function classifyNetworkOrg(
  isp: string | null,
  org: string | null
): { isVpn: boolean; isTor: boolean; isHostingProxy: boolean } {
  const combined = `${isp || ''} ${org || ''}`.toLowerCase();
  if (!combined.trim()) {
    return { isVpn: false, isTor: false, isHostingProxy: false };
  }

  const isTor = /\b(tor exit|tor project|the tor project)\b/i.test(combined);
  const isVpn =
    isTor ||
    VPN_OR_PROXY_KEYWORDS.some((kw) => combined.includes(kw));
  const isHostingProxy = HOSTING_PROXY_KEYWORDS.some((kw) => combined.includes(kw));

  return { isVpn, isTor, isHostingProxy };
}

function setIntelCache(ip: string, value: IpIntelligenceResult) {
  if (ipIntelCache.size >= MAX_INTEL_CACHE_SIZE) {
    const firstKey = ipIntelCache.keys().next().value;
    if (firstKey) ipIntelCache.delete(firstKey);
  }
  ipIntelCache.set(ip, {
    expiresAtMs: Date.now() + IP_INTEL_CACHE_TTL_MS,
    value,
  });
}

function evaluatePolicy(
  partial: Omit<
    IpIntelligenceResult,
    'blocked' | 'category' | 'reasonCode' | 'reasonMessage'
  >,
  opts?: { suspiciousHeaderAnomaly?: boolean; clientTimezone?: string | null }
): IpIntelligenceResult {
  const countryUpper = partial.countryCode ? partial.countryCode.toUpperCase() : null;
  const isHighRiskCountry = Boolean(countryUpper && HIGH_RISK_COUNTRY_CODES.has(countryUpper));
  const tzLower = (opts?.clientTimezone || '').trim().toLowerCase();
  const isHighRiskTimezone = Boolean(tzLower && HIGH_RISK_TIMEZONES.has(tzLower));

  const isVpnOrProxy = partial.isVpn || partial.isProxy || partial.isTor || partial.isHostingProxy;
  const isSuspicious =
    partial.isSuspiciousIp ||
    Boolean(opts?.suspiciousHeaderAnomaly) ||
    (isHighRiskTimezone && countryUpper !== 'VN');

  let blocked = false;
  let category: FirewallBlockCategory | null = null;
  let reasonCode: string | null = null;
  let reasonMessage: string | null = null;

  if (isHighRiskCountry || isHighRiskTimezone) {
    blocked = true;
    category = 'HIGH_RISK_COUNTRY';
    reasonCode = `FW_GEO_${countryUpper || 'HIGH_RISK'}`;
    reasonMessage =
      'Tường lửa Tami Chat đã chặn truy cập từ quốc gia hoặc vùng mạng có mức độ rủi ro mã độc và tấn công mạng cao.';
  } else if (isVpnOrProxy) {
    blocked = true;
    category = 'VPN_PROXY_TOR';
    reasonCode = partial.isTor ? 'FW_TOR_BLOCKED' : 'FW_VPN_BLOCKED';
    reasonMessage =
      'Hệ thống không cho phép truy cập qua VPN, Proxy ẩn danh hoặc mạng Tor. Vui lòng tắt VPN và dùng kết nối IP gốc.';
  } else if (isSuspicious) {
    blocked = true;
    category = 'SUSPICIOUS_IP';
    reasonCode = 'FW_SUSPICIOUS_IP';
    reasonMessage =
      'Phát hiện địa chỉ IP lạ hoặc dấu hiệu chuyển tiếp mạng bất thường. Tường lửa đã tạm chặn để bảo vệ tài khoản.';
  }

  return {
    ...partial,
    countryCode: countryUpper,
    isHighRiskCountry,
    isSuspiciousIp: isSuspicious,
    blocked,
    category,
    reasonCode,
    reasonMessage,
  };
}

export async function inspectClientIpIntelligence(params: {
  headers: Record<string, string | string[] | undefined>;
  rawClientIp?: string | null;
  clientTimezone?: string | null;
}): Promise<IpIntelligenceResult> {
  const { ip, suspiciousHeaderAnomaly } = extractFirewallClientIp(
    params.headers,
    params.rawClientIp
  );

  const edgeCountry =
    (
      getHeader(params.headers, 'x-vercel-ip-country') ||
      getHeader(params.headers, 'cf-ipcountry') ||
      getHeader(params.headers, 'x-appengine-country')
    )
      .trim()
      .toUpperCase() || null;

  const edgeCity = getHeader(params.headers, 'x-vercel-ip-city') || null;
  const edgeRegion = getHeader(params.headers, 'x-vercel-ip-country-region') || null;

  if (!isValidIpSyntax(ip) && ip !== 'localhost') {
    return evaluatePolicy(
      {
        ip,
        countryCode: edgeCountry,
        country: null,
        city: edgeCity,
        region: edgeRegion,
        isp: null,
        org: null,
        asn: null,
        isVpn: false,
        isProxy: false,
        isTor: false,
        isHostingProxy: false,
        isHighRiskCountry: false,
        isSuspiciousIp: true,
        source: 'heuristic',
        checkedAtMs: Date.now(),
      },
      { suspiciousHeaderAnomaly: true, clientTimezone: params.clientTimezone }
    );
  }

  // Allow loopback/private container network traffic unless explicit proxy anomaly or high-risk TZ is present
  if (isPrivateOrLoopbackIp(ip)) {
    return evaluatePolicy(
      {
        ip,
        countryCode: edgeCountry,
        country: edgeCountry === 'VN' ? 'Việt Nam' : edgeCountry,
        city: edgeCity,
        region: edgeRegion,
        isp: null,
        org: null,
        asn: null,
        isVpn: false,
        isProxy: false,
        isTor: false,
        isHostingProxy: false,
        isHighRiskCountry: false,
        isSuspiciousIp: false,
        source: 'local',
        checkedAtMs: Date.now(),
      },
      { suspiciousHeaderAnomaly, clientTimezone: params.clientTimezone }
    );
  }

  // Immediate edge geo-block without waiting for external API if edge header already reports high-risk country
  if (edgeCountry && HIGH_RISK_COUNTRY_CODES.has(edgeCountry)) {
    return evaluatePolicy(
      {
        ip,
        countryCode: edgeCountry,
        country: edgeCountry,
        city: edgeCity,
        region: edgeRegion,
        isp: null,
        org: null,
        asn: null,
        isVpn: false,
        isProxy: false,
        isTor: false,
        isHostingProxy: false,
        isHighRiskCountry: true,
        isSuspiciousIp: false,
        source: 'edge',
        checkedAtMs: Date.now(),
      },
      { suspiciousHeaderAnomaly, clientTimezone: params.clientTimezone }
    );
  }

  // Check cached IP intelligence
  const cached = ipIntelCache.get(ip);
  if (cached && cached.expiresAtMs > Date.now()) {
    return evaluatePolicy(cached.value, {
      suspiciousHeaderAnomaly,
      clientTimezone: params.clientTimezone,
    });
  }

  // Query HTTPS IP intelligence provider (ipwho.is)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as Record<string, any>;
      if (data && data.success !== false) {
        const isp = typeof data.connection?.isp === 'string' ? data.connection.isp : null;
        const org = typeof data.connection?.org === 'string' ? data.connection.org : null;
        const asn = data.connection?.asn ? String(data.connection.asn) : null;
        const netFlags = classifyNetworkOrg(isp, org);
        const sec = (data.security && typeof data.security === 'object' ? data.security : {}) as Record<
          string,
          unknown
        >;
        const countryCode =
          typeof data.country_code === 'string'
            ? data.country_code.trim().toUpperCase()
            : edgeCountry;

        const baseResult: IpIntelligenceResult = evaluatePolicy(
          {
            ip,
            countryCode: countryCode || null,
            country: typeof data.country === 'string' ? data.country : null,
            city: typeof data.city === 'string' ? data.city : edgeCity,
            region: typeof data.region === 'string' ? data.region : edgeRegion,
            isp,
            org,
            asn,
            isVpn: Boolean(sec.vpn) || netFlags.isVpn,
            isProxy: Boolean(sec.proxy),
            isTor: Boolean(sec.tor) || netFlags.isTor,
            isHostingProxy: Boolean(sec.hosting) || netFlags.isHostingProxy,
            isHighRiskCountry: false,
            isSuspiciousIp: !isValidIpSyntax(ip),
            source: 'ipwhois',
            checkedAtMs: Date.now(),
          },
          { suspiciousHeaderAnomaly, clientTimezone: params.clientTimezone }
        );

        setIntelCache(ip, baseResult);
        return baseResult;
      }
    }
  } catch {
    // Fall through to secondary HTTPS lookup
  }

  // Secondary HTTPS lookup (ipapi.co)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    const resp = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
      headers: { Accept: 'application/json', 'User-Agent': 'TamiChat/27.2' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as Record<string, any>;
      if (data && !data.error) {
        const org = typeof data.org === 'string' ? data.org : null;
        const asn = typeof data.asn === 'string' ? data.asn : null;
        const netFlags = classifyNetworkOrg(org, org);
        const countryCode =
          typeof data.country_code === 'string'
            ? data.country_code.trim().toUpperCase()
            : edgeCountry;

        const baseResult: IpIntelligenceResult = evaluatePolicy(
          {
            ip,
            countryCode: countryCode || null,
            country: typeof data.country_name === 'string' ? data.country_name : null,
            city: typeof data.city === 'string' ? data.city : edgeCity,
            region: typeof data.region === 'string' ? data.region : edgeRegion,
            isp: org,
            org,
            asn,
            isVpn: netFlags.isVpn,
            isProxy: false,
            isTor: netFlags.isTor,
            isHostingProxy: netFlags.isHostingProxy,
            isHighRiskCountry: false,
            isSuspiciousIp: !isValidIpSyntax(ip),
            source: 'ipapi',
            checkedAtMs: Date.now(),
          },
          { suspiciousHeaderAnomaly, clientTimezone: params.clientTimezone }
        );

        setIntelCache(ip, baseResult);
        return baseResult;
      }
    }
  } catch {
    // Graceful fallback using edge headers and anomaly checks
  }

  return evaluatePolicy(
    {
      ip,
      countryCode: edgeCountry,
      country: edgeCountry,
      city: edgeCity,
      region: edgeRegion,
      isp: null,
      org: null,
      asn: null,
      isVpn: false,
      isProxy: false,
      isTor: false,
      isHostingProxy: false,
      isHighRiskCountry: false,
      isSuspiciousIp: !isValidIpSyntax(ip),
      source: 'heuristic',
      checkedAtMs: Date.now(),
    },
    { suspiciousHeaderAnomaly, clientTimezone: params.clientTimezone }
  );
}

function recordWafBan(ip: string, reason: string) {
  if (!ip || isPrivateOrLoopbackIp(ip)) return;
  if (wafBannedIps.size >= MAX_RATE_TRACKED_IPS) {
    const oldest = wafBannedIps.keys().next().value;
    if (oldest) wafBannedIps.delete(oldest);
  }
  wafBannedIps.set(ip, { untilMs: Date.now() + WAF_BAN_DURATION_MS, reason });
}

function checkIpRateLimit(ip: string): boolean {
  if (!ip || isPrivateOrLoopbackIp(ip)) return true;
  const now = Date.now();
  if (ipRateBuckets.size >= MAX_RATE_TRACKED_IPS) {
    const oldest = ipRateBuckets.keys().next().value;
    if (oldest) ipRateBuckets.delete(oldest);
  }
  const existing = (ipRateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  existing.push(now);
  ipRateBuckets.set(ip, existing);
  return existing.length <= MAX_API_REQUESTS_PER_WINDOW;
}

export function applySecurityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()'
  );
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export async function firewallProtectionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const pathStr = (req.path || '/').toLowerCase();
  const fullUrl = req.originalUrl || req.url || '/';
  const userAgent = String(req.headers['user-agent'] || '');
  const { ip, suspiciousHeaderAnomaly } = extractFirewallClientIp(
    req.headers as Record<string, string | string[] | undefined>,
    req.ip || req.socket?.remoteAddress || null
  );

  // 1. Always block exploit probe paths, SQLi/XSS/RCE query payloads & scanner bots across the whole server
  let decodedUrl = fullUrl;
  try {
    decodedUrl = decodeURIComponent(fullUrl);
  } catch {
    decodedUrl = fullUrl;
  }

  if (
    MALICIOUS_USER_AGENT_RE.test(userAgent) ||
    BLOCKED_PROBE_PATH_RE.test(pathStr) ||
    WAF_INJECTION_RE.test(decodedUrl)
  ) {
    recordWafBan(ip, 'WAF_EXPLOIT_SIGNATURE');
    return res.status(403).json({
      ok: false,
      blocked: true,
      category: 'WAF_THREAT',
      error: 'FIREWALL_WAF_BLOCKED',
      message: 'Tường lửa bảo vệ trang web đã chặn yêu cầu có dấu hiệu rà quét hoặc tấn công.',
    });
  }

  // 2. Enforce active WAF IP ban list & burst rate-limit on API routes
  const activeBan = wafBannedIps.get(ip);
  if (activeBan && activeBan.untilMs > Date.now() && pathStr.startsWith('/api/')) {
    return res.status(403).json({
      ok: false,
      blocked: true,
      category: 'WAF_THREAT',
      error: 'IP_TEMPORARILY_BLOCKED',
      message: 'Địa chỉ IP đang bị tường lửa tạm khóa do hành vi truy cập bất thường.',
    });
  }

  // Allow security check endpoints through to inspect and report block state cleanly
  const isSecuritySelfRoute =
    pathStr === '/api/security/check' || pathStr === '/api/ip-location';

  if (pathStr.startsWith('/api/') && !isSecuritySelfRoute && !checkIpRateLimit(ip)) {
    return res.status(429).json({
      ok: false,
      blocked: true,
      category: 'RATE_LIMIT',
      error: 'FIREWALL_RATE_LIMITED',
      message: 'Tốc độ truy cập từ địa chỉ IP của bạn vượt ngưỡng an toàn. Vui lòng thử lại sau.',
    });
  }

  // 3. Enforce Country/VPN/Suspicious-IP gate on protected API mutations & endpoints (except self-check)
  if (pathStr.startsWith('/api/') && !isSecuritySelfRoute) {
    if (suspiciousHeaderAnomaly) {
      return res.status(403).json({
        ok: false,
        blocked: true,
        category: 'SUSPICIOUS_IP',
        error: 'FW_SUSPICIOUS_IP',
        message: 'Tường lửa phát hiện dấu hiệu giả mạo hoặc chuyển tiếp IP bất thường.',
      });
    }

    const cached = ipIntelCache.get(ip);
    if (cached && cached.expiresAtMs > Date.now() && cached.value.blocked) {
      return res.status(403).json({
        ok: false,
        blocked: true,
        category: cached.value.category,
        error: cached.value.reasonCode || 'FIREWALL_BLOCKED',
        message:
          cached.value.reasonMessage ||
          'Tường lửa Tami Chat đã chặn kết nối từ địa chỉ IP hoặc khu vực này.',
      });
    }

    const edgeCountry =
      (
        getHeader(req.headers as Record<string, string | string[] | undefined>, 'x-vercel-ip-country') ||
        getHeader(req.headers as Record<string, string | string[] | undefined>, 'cf-ipcountry')
      )
        .trim()
        .toUpperCase() || null;

    if (edgeCountry && HIGH_RISK_COUNTRY_CODES.has(edgeCountry)) {
      return res.status(403).json({
        ok: false,
        blocked: true,
        category: 'HIGH_RISK_COUNTRY',
        error: `FW_GEO_${edgeCountry}`,
        message: 'Tường lửa đã chặn truy cập từ khu vực có mức độ rủi ro an ninh mạng cao.',
      });
    }
  }

  next();
}

export async function handleSecurityFirewallCheckRequest(req: {
  httpMethod: string;
  headers: Record<string, string | string[] | undefined>;
  clientIp?: string | null;
  timezone?: string | null;
}) {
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

  if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ ok: false, error: 'METHOD_NOT_ALLOWED' }),
    };
  }

  const intel = await inspectClientIpIntelligence({
    headers: req.headers,
    rawClientIp: req.clientIp,
    clientTimezone: req.timezone,
  });

  const payload = {
    ok: true,
    firewallLevel: 'STRICT',
    blocked: intel.blocked,
    category: intel.category,
    reasonCode: intel.reasonCode,
    reasonMessage: intel.reasonMessage,
    maskedIp: maskIpForDisplay(intel.ip),
    country: intel.country,
    countryCode: intel.countryCode,
    city: intel.city,
    isp: intel.isp,
    isVpn: intel.isVpn,
    isProxy: intel.isProxy,
    isTor: intel.isTor,
    isHostingProxy: intel.isHostingProxy,
    isHighRiskCountry: intel.isHighRiskCountry,
    isSuspiciousIp: intel.isSuspiciousIp,
    checkedAtMs: intel.checkedAtMs,
  };

  return {
    statusCode: 200,
    headers,
    body: method === 'HEAD' ? '' : JSON.stringify(payload),
  };
}
