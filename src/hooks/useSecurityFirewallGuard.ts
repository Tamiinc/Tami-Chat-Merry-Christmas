import { useCallback, useEffect, useRef, useState } from 'react';

export type ClientFirewallCategory =
  | 'VPN_PROXY_TOR'
  | 'HIGH_RISK_COUNTRY'
  | 'SUSPICIOUS_IP'
  | 'WAF_THREAT'
  | 'RATE_LIMIT';

export interface FirewallBlockState {
  blocked: boolean;
  category: ClientFirewallCategory;
  reasonCode: string;
  title: string;
  message: string;
  maskedIp: string | null;
  country: string | null;
  countryCode: string | null;
  isp: string | null;
  checkedAtMs: number;
}

interface ServerSecurityCheckResponse {
  ok?: boolean;
  blocked?: boolean;
  category?:
    | 'HIGH_RISK_COUNTRY'
    | 'VPN_PROXY_TOR'
    | 'SUSPICIOUS_IP'
    | 'WAF_THREAT'
    | 'RATE_LIMIT'
    | null;
  reasonCode?: string | null;
  reasonMessage?: string | null;
  maskedIp?: string | null;
  country?: string | null;
  countryCode?: string | null;
  isp?: string | null;
  checkedAtMs?: number;
}

function buildBlockMetadata(
  serverRes: ServerSecurityCheckResponse | null
): FirewallBlockState | null {
  if (!serverRes?.blocked || !serverRes.category) return null;

  const cat = serverRes.category;
  if (cat === 'HIGH_RISK_COUNTRY') {
    return {
      blocked: true,
      category: 'HIGH_RISK_COUNTRY',
      reasonCode: serverRes.reasonCode || 'FW_GEO_BLOCKED',
      title: 'Khu vực bị tường lửa chặn',
      message: 'Không hỗ trợ truy cập từ khu vực hoặc quốc gia có rủi ro mạng cao.',
      maskedIp: serverRes.maskedIp || null,
      country: serverRes.country || null,
      countryCode: serverRes.countryCode || null,
      isp: serverRes.isp || null,
      checkedAtMs: serverRes.checkedAtMs || Date.now(),
    };
  }

  if (cat === 'VPN_PROXY_TOR') {
    return {
      blocked: true,
      category: 'VPN_PROXY_TOR',
      reasonCode: serverRes.reasonCode || 'FW_VPN_BLOCKED',
      title: 'Phát hiện kết nối VPN / Proxy',
      message: 'Vui lòng tắt VPN, Proxy hoặc Tor và sử dụng mạng gốc để tiếp tục.',
      maskedIp: serverRes.maskedIp || null,
      country: serverRes.country || null,
      countryCode: serverRes.countryCode || null,
      isp: serverRes.isp || null,
      checkedAtMs: serverRes.checkedAtMs || Date.now(),
    };
  }

  return {
    blocked: true,
    category: cat,
    reasonCode: serverRes.reasonCode || 'FW_SECURITY_BLOCKED',
    title: 'Tường lửa chặn địa chỉ IP lạ',
    message: 'Phát hiện địa chỉ IP lạ hoặc lưu lượng bất thường. Vui lòng đổi mạng và thử lại.',
    maskedIp: serverRes.maskedIp || null,
    country: serverRes.country || null,
    countryCode: serverRes.countryCode || null,
    isp: serverRes.isp || null,
    checkedAtMs: serverRes.checkedAtMs || Date.now(),
  };
}

export function useSecurityFirewallGuard() {
  const [blockState, setBlockState] = useState<FirewallBlockState | null>(null);
  const [checking, setChecking] = useState(false);
  const inFlightRef = useRef(false);

  const runCheck = useCallback(async () => {
    if (typeof window === 'undefined' || inFlightRef.current) return;
    try {
      if (localStorage.getItem('tami_ip_firewall_strict') === 'false') {
        setBlockState(null);
        return;
      }
    } catch {
      // Ignore storage access errors
    }
    if (!navigator.onLine) return;

    inFlightRef.current = true;
    setChecking(true);

    try {
      let tz = '';
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {
        tz = '';
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5000);
      let serverData: ServerSecurityCheckResponse | null = null;

      try {
        const resp = await fetch(
          `/api/security/check?tz=${encodeURIComponent(tz)}&_=${Date.now()}`,
          {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal,
          }
        );
        if (resp.ok || resp.status === 403 || resp.status === 429) {
          serverData = (await resp.json().catch(() => null)) as ServerSecurityCheckResponse | null;
        }
      } catch {
        // Ignore transient network errors
      } finally {
        window.clearTimeout(timeoutId);
      }

      setBlockState(buildBlockMetadata(serverData));
    } finally {
      inFlightRef.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runCheck();

    const onFocusOrOnline = () => {
      void runCheck();
    };

    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('tami-firewall-pref-changed', onFocusOrOnline);
    const intervalId = window.setInterval(() => {
      void runCheck();
    }, 90_000);

    return () => {
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('tami-firewall-pref-changed', onFocusOrOnline);
      window.clearInterval(intervalId);
    };
  }, [runCheck]);

  return {
    blockState,
    checking,
    recheck: runCheck,
  };
}
