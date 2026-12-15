import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Eye,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '@/src/lib/firebase/config';
import { signInWithEmail, signInWithGoogle, signOutUser } from '@/src/lib/firebase/authService';
import {
  MAINTENANCE_IMAGE_URL,
  formatVietnamIsoDateTime,
  type MaintenanceStatusSnapshot,
} from '@/lib/shared/maintenanceSchedule';
import {
  fetchMaintenanceStatus,
  updateMaintenanceConfig,
  type MaintenanceUpdatePayload,
} from '@/src/lib/maintenance/maintenanceService';

interface MaintenanceAdminPanelProps {
  snapshot: MaintenanceStatusSnapshot | null;
  onSnapshotUpdated: (next: MaintenanceStatusSnapshot) => void;
  adminBypassActive: boolean;
  onEnterAdminInspect: () => void;
  onExitAdminPanel: () => void;
}

function isoToDatetimeLocalValue(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  // Convert to UTC+7 wall clock for datetime-local input
  const d = new Date(ms + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function datetimeLocalValueToVnIso(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const sec = match[3] || '00';
  const candidate = `${match[1]}T${match[2]}:${sec}+07:00`;
  return Number.isFinite(Date.parse(candidate)) ? candidate : null;
}

function formatVnDisplay(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

export function MaintenanceAdminPanel({
  snapshot,
  onSnapshotUpdated,
  adminBypassActive,
  onEnterAdminInspect,
  onExitAdminPanel,
}: MaintenanceAdminPanelProps) {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [serverSnapshot, setServerSnapshot] = useState<MaintenanceStatusSnapshot | null>(snapshot);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Admin sign-in fields (only shown if not signed in yet)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Custom end time & message fields
  const [endLocalInput, setEndLocalInput] = useState(() =>
    snapshot ? isoToDatetimeLocalValue(snapshot.maintenance_end_at) : ''
  );
  const [messageInput, setMessageInput] = useState(() => snapshot?.maintenance_message || '');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (snapshot) {
      setServerSnapshot(snapshot);
      setEndLocalInput((prev) => prev || isoToDatetimeLocalValue(snapshot.maintenance_end_at));
      setMessageInput((prev) => prev || snapshot.maintenance_message);
    }
  }, [snapshot]);

  const refreshFromServer = async () => {
    setIsRefreshing(true);
    setErrorMsg(null);
    try {
      const { snapshot: fresh } = await fetchMaintenanceStatus();
      if (fresh) {
        setServerSnapshot(fresh);
        onSnapshotUpdated(fresh);
        setEndLocalInput(isoToDatetimeLocalValue(fresh.maintenance_end_at));
        setMessageInput(fresh.maintenance_message);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể kiểm tra trạng thái bảo trì từ máy chủ.');
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void refreshFromServer();
  }, [fbUser?.uid]);

  const runAdminMutation = async (payload: MaintenanceUpdatePayload, successText: string) => {
    setIsSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await updateMaintenanceConfig(payload);
      setServerSnapshot(updated);
      onSnapshotUpdated(updated);
      setEndLocalInput(isoToDatetimeLocalValue(updated.maintenance_end_at));
      setMessageInput(updated.maintenance_message);
      setStatusMsg(successText);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Thao tác thất bại.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
      await refreshFromServer();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Đăng nhập Google thất bại.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await signInWithEmail(email.trim(), password);
      await refreshFromServer();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Email hoặc mật khẩu không đúng.');
    } finally {
      setAuthBusy(false);
    }
  };

  const callerIsAdmin = Boolean(serverSnapshot?.callerIsAdmin);

  return (
    <div className="fixed inset-0 z-[100010] w-[100vw] h-[100dvh] overflow-y-auto bg-[#041A47] text-white px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExitAdminPanel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại màn hình bảo trì</span>
          </button>

          {fbUser && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white/85"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          )}
        </div>

        <div className="rounded-3xl bg-[#072158]/95 border border-white/15 shadow-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                <ShieldCheck className="w-4 h-4" />
                <span>Khu vực quản trị bảo trì · Tami Chat 27</span>
              </div>
              <h1 className="text-xl font-extrabold tracking-tight">
                Quản lý chế độ bảo trì hệ thống
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void refreshFromServer()}
              disabled={isRefreshing}
              aria-label="Kiểm tra trạng thái hiện tại"
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-red-500/20 border border-red-400/40 px-4 py-3 text-xs font-semibold text-red-100">
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-4 py-3 text-xs font-semibold text-emerald-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {!fbUser ? (
            <div className="space-y-4 pt-1">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 text-xs text-white/85 leading-relaxed">
                Chỉ tài khoản quản trị viên đã xác minh mới có quyền bật, tắt, gia hạn bảo trì hoặc vào kiểm tra hệ thống khi đang khóa.
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleAdminLogin()}
                className="w-full py-3 px-4 rounded-2xl bg-white text-[#041A47] font-extrabold text-sm hover:bg-white/90 transition-colors disabled:opacity-50"
              >
                {authBusy ? 'Đang xác thực...' : 'Đăng nhập quản trị bằng Google'}
              </button>

              <form onSubmit={handleEmailAdminLogin} className="space-y-3 pt-2 border-t border-white/10">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email quản trị viên"
                  className="w-full px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-white/50 focus:outline-none focus:border-sky-400"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mật khẩu"
                  className="w-full px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-white/50 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-sm transition-colors disabled:opacity-50"
                >
                  Đăng nhập bằng Email quản trị
                </button>
              </form>
            </div>
          ) : !callerIsAdmin ? (
            <div className="rounded-2xl bg-red-500/15 border border-red-400/35 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-red-100">
                    Tài khoản hiện tại ({fbUser.email || fbUser.uid}) không có quyền quản trị.
                  </p>
                  <p className="text-white/75">
                    Người dùng thông thường không được phép tự tắt hoặc bỏ qua màn hình bảo trì. Vui lòng đăng xuất và đăng nhập đúng tài khoản quản trị viên.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Current status summary */}
              <div className="rounded-2xl bg-white/5 border border-white/12 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/70">Trạng thái thực tế:</span>
                  <span
                    className={`px-2.5 py-1 rounded-full font-extrabold ${
                      serverSnapshot?.isMaintenanceActive
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                        : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                    }`}
                  >
                    {serverSnapshot?.isMaintenanceActive ? 'ĐANG KHÓA BẢO TRÌ' : 'ĐANG MỞ BÌNH THƯỜNG'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/70">Chế độ điều khiển:</span>
                  <span className="font-bold text-white">
                    {serverSnapshot?.maintenance_mode === 'manual_on'
                      ? 'Bật khóa thủ công (không tự mở)'
                      : serverSnapshot?.maintenance_mode === 'manual_off'
                        ? 'Đã tắt bảo trì thủ công'
                        : 'Theo lịch hẹn (tự mở khi hết giờ)'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/70">Bắt đầu (VN):</span>
                  <span className="font-semibold text-white">
                    {serverSnapshot ? formatVnDisplay(serverSnapshot.maintenance_start_at) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/70">Dự kiến hoàn thành (VN):</span>
                  <span className="font-semibold text-white">
                    {serverSnapshot ? formatVnDisplay(serverSnapshot.maintenance_end_at) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/70">Giờ máy chủ hiện tại:</span>
                  <span className="font-semibold text-sky-200">
                    {serverSnapshot ? formatVnDisplay(serverSnapshot.serverTimeMs) : '—'}
                  </span>
                </div>
              </div>

              {/* Primary mode buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() =>
                    void runAdminMutation(
                      { action: 'enable' },
                      'Đã bật khóa bảo trì thủ công. Website sẽ giữ khóa cho tới khi quản trị viên tắt.'
                    )
                  }
                  className="py-3 px-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" />
                  <span>Bật bảo trì</span>
                </button>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() =>
                    void runAdminMutation(
                      { action: 'enable_scheduled' },
                      'Đã bật chế độ bảo trì theo lịch hẹn (tự kết thúc đúng giờ kết thúc).'
                    )
                  }
                  className="py-3 px-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <CalendarClock className="w-4 h-4" />
                  <span>Theo lịch (Auto)</span>
                </button>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() =>
                    void runAdminMutation(
                      { action: 'disable' },
                      'Đã tắt chế độ bảo trì. Mọi người dùng có thể truy cập website bình thường.'
                    )
                  }
                  className="py-3 px-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Tắt bảo trì</span>
                </button>
              </div>

              {/* Quick extensions */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <p className="text-xs font-bold text-white/90">Gia hạn nhanh thời gian kết thúc:</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '+30 phút', mins: 30 },
                    { label: '+1 giờ', mins: 60 },
                    { label: '+2 giờ', mins: 120 },
                    { label: '+6 giờ', mins: 360 },
                    { label: '+12 giờ', mins: 720 },
                  ].map((item) => (
                    <button
                      key={item.mins}
                      type="button"
                      disabled={isSaving}
                      onClick={() =>
                        void runAdminMutation(
                          { action: 'extend', extendMinutes: item.mins },
                          `Đã gia hạn thêm ${item.label}.`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-colors disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom end time & message */}
              <div className="space-y-3 pt-2 border-t border-white/10">
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-white/90">
                    Thay đổi thời gian kết thúc (Giờ Việt Nam UTC+7):
                  </span>
                  <input
                    type="datetime-local"
                    value={endLocalInput}
                    onChange={(e) => setEndLocalInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-white/90">Thông điệp cấu hình backend:</span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    const isoEnd =
                      datetimeLocalValueToVnIso(endLocalInput) ||
                      formatVietnamIsoDateTime(Date.now() + 60 * 60_000);
                    void runAdminMutation(
                      {
                        action: 'update',
                        maintenance_end_at: isoEnd,
                        maintenance_message: messageInput.trim() || undefined,
                        maintenance_image: MAINTENANCE_IMAGE_URL,
                      },
                      'Đã lưu cấu hình thời gian & thông điệp bảo trì.'
                    );
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-extrabold text-white inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Power className="w-4 h-4" />
                  <span>Lưu thời gian kết thúc mới</span>
                </button>
              </div>

              {/* Admin inspection mode */}
              <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="text-xs text-white/75">
                  Tài khoản quản trị: <strong className="text-white">{fbUser.email}</strong>
                </div>
                <button
                  type="button"
                  onClick={onEnterAdminInspect}
                  className="py-2.5 px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  <span>
                    {adminBypassActive
                      ? 'Đang ở chế độ kiểm tra · Mở ứng dụng'
                      : 'Vào kiểm tra hệ thống (Admin)'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
