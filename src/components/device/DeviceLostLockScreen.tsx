import React, { useState } from 'react';
import { RefreshCw, ShieldAlert, LogIn, LogOut } from 'lucide-react';
import { clearLocalLockTombstone, type DeviceLockTombstone } from '@/src/lib/device/deviceId';

interface DeviceLostLockScreenProps {
  tombstone: DeviceLockTombstone;
  onCheckStatus: () => Promise<void>;
}

export function DeviceLostLockScreen({
  tombstone,
  onCheckStatus,
}: DeviceLostLockScreenProps) {
  const [checking, setChecking] = useState(false);
  const isLoggedOut = tombstone.status === 'logged_out';

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onCheckStatus();
    } finally {
      setChecking(false);
    }
  };

  const handleRelogin = async () => {
    await clearLocalLockTombstone();
    window.location.reload();
  };

  return (
    <div
      className="fixed inset-0 z-[100010] bg-[#07090F] text-white flex flex-col items-center justify-center px-6 py-10 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tami-lost-device-heading"
    >
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_top,rgba(220,38,38,0.20),transparent_55%),radial-gradient(circle_at_bottom,rgba(220,38,38,0.14),transparent_55%)]" />

      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#111521]/95 border border-red-500/35 shadow-[0_24px_80px_rgba(0,0,0,0.75)] p-7 sm:p-9 text-center space-y-5">
        <div className={`w-16 h-16 rounded-2xl mx-auto bg-gradient-to-br ${isLoggedOut ? 'from-amber-600 to-orange-600 border-amber-400/40 shadow-amber-950/60' : 'from-[#DC2626] to-[#991B1B] border-red-400/40 shadow-red-950/60'} border flex items-center justify-center shadow-lg`}>
          {isLoggedOut ? (
            <LogOut className="w-8 h-8 text-white" />
          ) : (
            <ShieldAlert className="w-8 h-8 text-white" />
          )}
        </div>

        <div className="space-y-3">
          <h1
            id="tami-lost-device-heading"
            className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
          >
            {isLoggedOut ? 'Đã đăng xuất từ xa [VAT-200]' : 'Thiết bị này đã bị mất'}
          </h1>

          {tombstone.lostMessage?.trim() && (
            <div className="rounded-2xl bg-white/[0.06] border border-white/[0.10] px-4 py-3.5 text-sm sm:text-base font-medium text-[#E6EBF5] leading-relaxed break-words">
              {tombstone.lostMessage.trim()}
            </div>
          )}
        </div>

        <div className="pt-2 space-y-3">
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            {isLoggedOut
              ? 'Tài khoản của bạn trên thiết bị này đã được ngắt kết nối an toàn. Bạn có thể đăng nhập lại bất kỳ lúc nào.'
              : 'Chỉ có tài khoản và thiết bị đã thực hiện khóa mới có thể mở lại quyền truy cập cho thiết bị này.'}
          </p>

          <div className="flex flex-col gap-2.5">
            {isLoggedOut ? (
              <button
                type="button"
                onClick={() => void handleRelogin()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 text-sm font-bold text-white shadow-lg shadow-orange-500/20 hover:brightness-110 transition-all active:scale-95"
              >
                <LogIn className="w-4 h-4" />
                <span>Đăng nhập lại ngay</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-bold text-[#E2E8F0] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>{checking ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái mở khóa'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
