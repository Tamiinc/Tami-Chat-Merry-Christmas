import React, { useState } from 'react';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [logoSrc, setLogoSrc] = useState(TAMI_OFFICIAL_LOGO_URL);

  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-0 z-[99997] bg-black/95 flex flex-col items-center justify-center px-6 text-center select-none"
    >
      <div className="flex flex-col items-center gap-5 max-w-md">
        <img
          src={logoSrc}
          alt="Tami Chat"
          referrerPolicy="no-referrer"
          onError={() => {
            if (logoSrc !== '/assets/tami-logo.png') {
              setLogoSrc('/assets/tami-logo.png');
            }
          }}
          className="w-18 h-18 sm:w-22 sm:h-22 object-contain drop-shadow-[0_6px_18px_rgba(220,38,38,0.4)]"
          draggable={false}
        />

        <TamiGradientSpinner size={52} color="#FFFFFF" />

        <div className="space-y-2">
          <p className="text-base sm:text-lg font-extrabold bg-gradient-to-r from-[#FB7185] via-[#F97316] to-[#FDE047] bg-clip-text text-transparent">
            Tami Chat™
          </p>
          <p className="text-sm sm:text-base font-bold text-white leading-relaxed">
            Không thể kết nối với dịch vụ. Vui lòng kiểm tra lại kết nối Internet.
          </p>
        </div>
      </div>
    </div>
  );
}
