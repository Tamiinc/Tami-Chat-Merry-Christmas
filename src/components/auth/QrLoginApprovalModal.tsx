import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Laptop,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';
import { Avatar } from '@/src/components/ui/Avatar';
import { useAppState } from '@/src/context/AppStateContext';
import {
  approveQrLoginSession,
  inspectQrLoginSession,
  rejectQrLoginSession,
  type QrInspectSessionResponse,
} from '@/src/lib/auth/qrLoginClient';

export function QrLoginApprovalModal({
  sessionId,
  onClose,
}: {
  sessionId: string;
  onClose: () => void;
}) {
  const { currentUser, pushToast } = useAppState();

  const [loading, setLoading] = useState(true);
  const [inspectData, setInspectData] = useState<QrInspectSessionResponse | null>(null);
  const [inspectError, setInspectError] = useState('');
  const [unlockAtMs, setUnlockAtMs] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null);
  const [actionError, setActionError] = useState('');
  const [approvedSuccess, setApprovedSuccess] = useState(false);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setInspectError('');
    setActionError('');
    try {
      const res = await inspectQrLoginSession(sessionId);
      if (!res.ok || !res.targetDevice) {
        setInspectData(null);
        setInspectError(res.message || 'Mã QR không hợp lệ hoặc đã hết hạn.');
        return;
      }
      setInspectData(res);
      if (res.isUnknownDevice) {
        const waitMs =
          typeof res.remainingWaitMs === 'number'
            ? Math.max(0, res.remainingWaitMs)
            : 5000;
        const targetUnlock = Date.now() + waitMs;
        setUnlockAtMs(targetUnlock);
        setRemainingSec(Math.ceil(waitMs / 1000));
      } else {
        setUnlockAtMs(0);
        setRemainingSec(0);
      }
    } catch (err: any) {
      setInspectError(err?.message || 'Không thể tải thông tin phiên đăng nhập QR.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!unlockAtMs || remainingSec <= 0) return;
    const tick = () => {
      const diff = Math.max(0, unlockAtMs - Date.now());
      const secs = Math.ceil(diff / 1000);
      setRemainingSec(secs);
      if (diff <= 0) {
        return true;
      }
      return false;
    };
    if (tick()) return;
    const timer = window.setInterval(() => {
      if (tick()) {
        window.clearInterval(timer);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [unlockAtMs, remainingSec]);

  const handleReject = async () => {
    setSubmitting('reject');
    setActionError('');
    try {
      await rejectQrLoginSession(sessionId);
      pushToast('Đã từ chối yêu cầu đăng nhập QR.', 'info');
      onClose();
    } catch {
      onClose();
    } finally {
      setSubmitting(null);
    }
  };

  const handleApprove = async () => {
    if (inspectData?.isUnknownDevice && remainingSec > 0) return;
    setSubmitting('approve');
    setActionError('');
    try {
      const res = await approveQrLoginSession(sessionId);
      if (!res.ok) {
        if (res.error === 'CONFIRM_WAIT_REQUIRED' && typeof res.remainingWaitMs === 'number') {
          const nextUnlock = Date.now() + res.remainingWaitMs;
          setUnlockAtMs(nextUnlock);
          setRemainingSec(Math.ceil(res.remainingWaitMs / 1000));
        }
        setActionError(res.message || 'Không thể xác thực đăng nhập QR.');
        return;
      }
      setApprovedSuccess(true);
      pushToast('Đã xác thực đăng nhập cho thiết bị.', 'success');
      window.setTimeout(() => {
        onClose();
      }, 1300);
    } catch (err: any) {
      setActionError(err?.message || 'Lỗi xác thực đăng nhập QR.');
    } finally {
      setSubmitting(null);
    }
  };

  const isUnknown = Boolean(inspectData?.isUnknownDevice);
  const isWaitLocked = isUnknown && remainingSec > 0;
  const targetName =
    inspectData?.targetDevice?.deviceName || 'Thiết bị chưa rõ';
  const isMobileTarget =
    inspectData?.targetDevice?.platform?.includes('ios') ||
    inspectData?.targetDevice?.platform?.includes('android');

  return (
    <div
      className="fixed inset-0 z-[100050] bg-black/80 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tami-qr-confirm-title"
    >
      <div className="w-full sm:max-w-[430px] rounded-t-[28px] sm:rounded-[28px] bg-[#10131A] border border-white/15 shadow-2xl overflow-hidden text-white">
        {/* Top bar */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isUnknown
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : 'bg-amber-500/15 text-emerald-400 border border-amber-500/35'
              }`}
            >
              {isUnknown ? (
                <ShieldAlert className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <h2
              id="tami-qr-confirm-title"
              className="text-sm font-extrabold tracking-tight truncate"
            >
              Xác nhận đăng nhập QR
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Active Signed-in Account on This Scanning Device */}
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
            <Avatar
              src={currentUser.avatarUrl}
              name={currentUser.name}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-white/55">
                Tài khoản trên thiết bị này
              </p>
              <p className="text-sm font-bold text-white truncate">
                {currentUser.name}
              </p>
              <p className="text-xs text-white/65 truncate">
                {currentUser.email || `@${currentUser.username}`}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-white/70">
              <TamiGradientSpinner size={28} color="#FFFFFF" />
              <p className="text-xs font-semibold">Đang kiểm tra thiết bị yêu cầu...</p>
            </div>
          ) : inspectError ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-semibold text-center leading-relaxed">
                {inspectError}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[46px] rounded-2xl bg-white/10 hover:bg-white/15 text-sm font-bold text-white transition-colors"
              >
                Đóng
              </button>
            </div>
          ) : approvedSuccess ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-extrabold text-white">
                Đăng nhập đã được xác thực
              </p>
              <p className="text-xs text-white/65">
                Thiết bị {targetName} đang tự động đăng nhập vào Tami Chat.
              </p>
            </div>
          ) : (
            <>
              {/* Requesting Device Question */}
              <div className="p-4 rounded-2xl bg-[#161B26] border border-white/10 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/8 flex items-center justify-center text-white/80 shrink-0 mt-0.5">
                    {isMobileTarget ? (
                      <Smartphone className="w-5 h-5" />
                    ) : (
                      <Laptop className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-extrabold text-white leading-snug">
                      Bạn có muốn đăng nhập vào thiết bị{' '}
                      <span className="text-emerald-400">{targetName}</span>?
                    </p>
                    <p className="text-xs text-white/60 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-white/45" />
                      <span className="truncate">
                        {inspectData?.targetDevice?.locationLabel || 'Trình duyệt web'} ·{' '}
                        {inspectData?.targetDevice?.os || 'Web'}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Unrecognized / Unknown Device Mandatory Red Alert + 5s Timer */}
              {isUnknown && (
                <div
                  role="alert"
                  className="p-4 rounded-2xl bg-red-600/20 border-2 border-red-500 shadow-[0_0_24px_rgba(239,68,68,0.22)] space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-red-400">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span className="text-xs font-black uppercase tracking-wider">
                      Cảnh báo thiết bị lạ
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] font-bold text-red-100 leading-relaxed">
                    Bạn chắc chắn muốn đăng nhập? Vấn đề này có thể có hại đến tài khoản của bạn.
                  </p>
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold text-center"
                >
                  {actionError}
                </div>
              )}

              {/* Thumb-zone Action Buttons (>= 44px touch targets) */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 pb-[env(safe-area-inset-bottom,0px)]">
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => void handleReject()}
                  className="min-h-[48px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-bold text-white transition-colors disabled:opacity-50"
                >
                  {submitting === 'reject' ? 'Đang từ chối...' : 'Từ chối'}
                </button>

                <button
                  type="button"
                  disabled={submitting !== null || isWaitLocked}
                  onClick={() => void handleApprove()}
                  className={`min-h-[48px] px-4 rounded-2xl text-sm font-extrabold text-white transition-all flex items-center justify-center gap-2 ${
                    isUnknown
                      ? isWaitLocked
                        ? 'bg-red-950/80 border-2 border-red-500/50 text-red-200 cursor-not-allowed'
                        : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:brightness-110 shadow-lg shadow-red-600/35'
                      : 'bg-gradient-to-r from-[#DC2626] to-[#F59E0B] hover:brightness-110 shadow-lg shadow-amber-500/30'
                  } disabled:opacity-80`}
                >
                  {submitting === 'approve' && <TamiGradientSpinner size={16} color="#FFFFFF" />}
                  <span>
                    {isWaitLocked
                      ? `Xác thực (${remainingSec}s)`
                      : 'Xác thực đăng nhập'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
