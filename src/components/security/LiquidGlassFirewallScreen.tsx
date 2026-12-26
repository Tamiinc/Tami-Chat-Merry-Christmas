import React, { useState } from 'react';
import { GlobeLock, RefreshCw, ShieldAlert, Wifi } from 'lucide-react';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';
import type { FirewallBlockState } from '@/src/hooks/useSecurityFirewallGuard';

interface LiquidGlassFirewallScreenProps {
  blockState: FirewallBlockState;
  checking: boolean;
  onRecheck: () => Promise<void>;
}

export function LiquidGlassFirewallScreen({
  blockState,
  checking,
  onRecheck,
}: LiquidGlassFirewallScreenProps) {
  const [logoSrc, setLogoSrc] = useState(TAMI_OFFICIAL_LOGO_URL);

  const renderCategoryIcon = () => {
    switch (blockState.category) {
      case 'HIGH_RISK_COUNTRY':
        return <GlobeLock className="w-4 h-4 text-rose-300" strokeWidth={1.8} />;
      case 'VPN_PROXY_TOR':
        return <Wifi className="w-4 h-4 text-orange-300" strokeWidth={1.8} />;
      default:
        return <ShieldAlert className="w-4 h-4 text-rose-300" strokeWidth={1.8} />;
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tami-firewall-heading"
      aria-describedby="tami-firewall-desc"
      className="fixed inset-0 z-[100050] bg-black/72 backdrop-blur-xl text-white flex items-center justify-center p-5 select-none"
    >
      {/* Single Compact Centered Liquid Glass Frame */}
      <div className="relative w-full max-w-[330px] sm:max-w-[356px] rounded-[28px] p-5 sm:p-6 bg-white/[0.08] backdrop-blur-2xl saturate-150 border border-white/22 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.34),inset_0_-1px_0_rgba(255,255,255,0.08)] text-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[28px] bg-gradient-to-b from-white/[0.12] via-transparent to-black/25"
        />

        <div className="relative z-10 flex flex-col items-center space-y-3.5">
          {/* Compact Crest + Shield */}
          <div className="flex items-center gap-2">
            <img
              src={logoSrc}
              alt="Tami Chat"
              referrerPolicy="no-referrer"
              onError={() => {
                if (logoSrc !== '/assets/tami-logo.png') {
                  setLogoSrc('/assets/tami-logo.png');
                }
              }}
              className="w-7 h-7 object-contain shrink-0"
              draggable={false}
            />
            <span className="w-7 h-7 rounded-full bg-white/[0.09] border border-white/15 flex items-center justify-center shrink-0">
              {renderCategoryIcon()}
            </span>
          </div>

          {/* Refined Compact Title & Concise Copy */}
          <div className="space-y-1.5">
            <h1
              id="tami-firewall-heading"
              className="text-[15px] sm:text-base font-bold tracking-tight text-white [text-wrap:balance]"
            >
              {blockState.title}
            </h1>
            <p
              id="tami-firewall-desc"
              className="text-xs text-white/74 leading-relaxed"
            >
              {blockState.message}
            </p>
          </div>

          {/* Minimal Single-Line Metadata */}
          <div className="text-[11px] text-white/48 tabular-nums flex flex-wrap items-center justify-center gap-x-1.5">
            <span className="font-mono">{blockState.reasonCode}</span>
            {blockState.maskedIp && (
              <>
                <span aria-hidden="true">·</span>
                <span>{blockState.maskedIp}</span>
              </>
            )}
            {blockState.countryCode && (
              <>
                <span aria-hidden="true">·</span>
                <span>{blockState.countryCode}</span>
              </>
            )}
          </div>

          {/* Compact Primary Action */}
          <button
            type="button"
            disabled={checking}
            onClick={() => void onRecheck()}
            className="w-full min-h-[42px] px-5 py-2 rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-md shadow-red-950/35 hover:brightness-110 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Đang kiểm tra...' : 'Kiểm tra lại'}</span>
          </button>

          {/* Bottom IP Address Readout */}
          {blockState.maskedIp && (
            <div className="pt-1 text-[11px] text-white/58 tabular-nums flex items-center justify-center gap-1.5">
              <span>Địa chỉ IP:</span>
              <span className="font-mono font-semibold text-white/80">
                {blockState.maskedIp}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
