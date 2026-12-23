import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Github,
  Loader2,
  Moon,
  QrCode,
  RefreshCw,
  Sun,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';
import { TamiLiquidDots } from '@/src/components/ui/TamiLiquidDots';
import { PolicyModal } from '@/src/components/legal/PolicyModal';
import type { PolicyDocumentId } from '@/src/data/policies';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  clampName,
  getAuthErrorMessage,
  normalizeUsername,
} from '@/src/lib/firebase/authService';
import {
  buildQrLoginUrl,
  createQrLoginSession,
  pollQrLoginStatus,
  type QrCreatedSessionInfo,
} from '@/src/lib/auth/qrLoginClient';

type AuthPanelMode = 'login' | 'register' | 'forgot';
type LoginMethod = 'account' | 'qr';

function GoogleColorIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.18v3.15C3.15 21.32 7.18 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.61H1.18C.43 8.12 0 9.81 0 12s.43 3.88 1.18 5.39l4.09-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.18 0 3.15 2.68 1.18 6.61l4.09 3.15c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function formatCountdown(secs: number): string {
  const safe = Math.max(0, secs);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function TamiIdPortal({ initialMode }: { initialMode: 'login' | 'register' }) {
  const {
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    loginWithGithub,
    loginWithQrCustomToken,
    sendPasswordReset,
    pendingQrApprovalSessionId,
  } = useAppState();
  const { language, toggleLanguage, dict } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<AuthPanelMode>(initialMode);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('account');
  const [logoSrc, setLogoSrc] = useState(TAMI_OFFICIAL_LOGO_URL);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyDocumentId>('terms');

  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Đang đăng nhập...');
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Live QR Login State
  const [qrSession, setQrSession] = useState<QrCreatedSessionInfo | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrStatus, setQrStatus] = useState<
    'pending' | 'scanned' | 'approved' | 'rejected' | 'expired'
  >('pending');
  const [qrUnknownNotice, setQrUnknownNotice] = useState(false);
  const [qrRemainingSec, setQrRemainingSec] = useState(0);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const consumingQrTokenRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setStatusMessage('');
  }, [initialMode]);

  const initQrSession = useCallback(async () => {
    setQrLoading(true);
    setQrError('');
    setQrStatus('pending');
    setQrUnknownNotice(false);
    consumingQrTokenRef.current = false;
    try {
      const created = await createQrLoginSession();
      setQrSession(created);
      setQrRemainingSec(
        Math.max(1, Math.ceil((created.expiresAtMs - Date.now()) / 1000))
      );
    } catch (err: any) {
      setQrSession(null);
      setQrError(err?.message || 'Không thể tạo mã QR đăng nhập.');
    } finally {
      setQrLoading(false);
    }
  }, []);

  // Automatically create QR session when switching to QR tab
  useEffect(() => {
    if (mode !== 'login' || loginMethod !== 'qr') return;
    if (!qrSession && !qrLoading) {
      void initQrSession();
    }
  }, [mode, loginMethod, qrSession, qrLoading, initQrSession]);

  // Draw QR canvas whenever qrSession changes
  useEffect(() => {
    if (mode !== 'login' || loginMethod !== 'qr' || !qrSession || !qrCanvasRef.current) {
      return;
    }
    const qrUrl = buildQrLoginUrl(qrSession.sessionId);
    void QRCode.toCanvas(qrCanvasRef.current, qrUrl, {
      width: 196,
      margin: 1,
      color: { dark: '#09090b', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    }).catch(() => {});
  }, [mode, loginMethod, qrSession]);

  // Local 1s countdown
  useEffect(() => {
    if (
      mode !== 'login' ||
      loginMethod !== 'qr' ||
      !qrSession ||
      qrStatus === 'rejected' ||
      qrStatus === 'expired' ||
      qrStatus === 'approved'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((qrSession.expiresAtMs - Date.now()) / 1000));
      setQrRemainingSec(next);
      if (next <= 0) {
        setQrStatus('expired');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, loginMethod, qrSession, qrStatus]);

  // Server polling while QR is active
  useEffect(() => {
    if (
      mode !== 'login' ||
      loginMethod !== 'qr' ||
      !qrSession ||
      qrStatus === 'rejected' ||
      qrStatus === 'expired' ||
      qrStatus === 'approved'
    ) {
      return;
    }

    let cancelled = false;
    const pollOnce = async () => {
      if (cancelled || consumingQrTokenRef.current) return;
      const res = await pollQrLoginStatus(qrSession.sessionId, qrSession.pollSecret);
      if (cancelled) return;

      if (typeof res.remainingSec === 'number') {
        setQrRemainingSec(res.remainingSec);
      }

      if (res.status === 'scanned') {
        setQrStatus('scanned');
        setQrUnknownNotice(Boolean(res.isUnknownDevice));
      } else if (res.status === 'rejected') {
        setQrStatus('rejected');
      } else if (res.status === 'expired' || res.status === 'consumed') {
        setQrStatus('expired');
      } else if (res.status === 'approved' && res.customToken) {
        consumingQrTokenRef.current = true;
        setQrStatus('approved');
        setLoadingLabel('Đang đăng nhập từ QR...');
        setIsLoading(true);
        try {
          await loginWithQrCustomToken(res.customToken);
        } catch (err: any) {
          consumingQrTokenRef.current = false;
          setIsLoading(false);
          setQrError(err?.message || 'Đăng nhập bằng QR thất bại. Vui lòng thử mã mới.');
          setQrStatus('expired');
        }
      }
    };

    const intervalId = window.setInterval(() => {
      void pollOnce();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [mode, loginMethod, qrSession, qrStatus, loginWithQrCustomToken]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    if (!termsAccepted) {
      setError('Vui lòng đồng ý Điều khoản & Bảo mật.');
      return;
    }
    if (!email.includes('@')) {
      setError(dict.auth.errInvalidEmail);
      return;
    }
    if (password.length < 6) {
      setError(dict.auth.errPasswordLength);
      return;
    }

    setLoadingLabel('Đang đăng nhập Tami ID...');
    setIsLoading(true);
    try {
      await loginWithEmail(email.trim(), password);
    } catch (err: any) {
      const code = err?.code || (err instanceof Error ? err.message : '');
      setError(getAuthErrorMessage(code, language));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    if (!termsAccepted) {
      setError('Vui lòng đồng ý Điều khoản & Bảo mật.');
      return;
    }
    if (!name.trim()) {
      setError(dict.auth.errNameRequired);
      return;
    }
    const effectiveUsername =
      username.trim() ||
      normalizeUsername(name, email.trim().split('@')[0] || 'member');
    if (!effectiveUsername || /\s/.test(effectiveUsername)) {
      setError(dict.auth.errUsernameRequired);
      return;
    }
    if (!email.includes('@')) {
      setError(dict.auth.errInvalidEmail);
      return;
    }
    if (password.length < 6) {
      setError(dict.auth.errPasswordLength);
      return;
    }
    if (confirmPassword && password !== confirmPassword) {
      setError(dict.auth.errPasswordMismatch);
      return;
    }

    setLoadingLabel('Đang tạo tài khoản Tami ID...');
    setIsLoading(true);
    try {
      await registerWithEmail({
        name: clampName(name, email.trim().split('@')[0] || 'member'),
        username: normalizeUsername(effectiveUsername, email.trim().split('@')[0] || 'member'),
        email: email.trim(),
        pass: password,
      });
    } catch (err: any) {
      const code = err?.code || (err instanceof Error ? err.message : '');
      setError(getAuthErrorMessage(code, language));
      setIsLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    if (!email.includes('@')) {
      setError(dict.auth.errInvalidEmail);
      return;
    }
    setLoadingLabel('Đang gửi email khôi phục...');
    setIsLoading(true);
    try {
      await sendPasswordReset(email.trim());
      setStatusMessage(
        language === 'vi'
          ? 'Đã gửi liên kết đặt lại mật khẩu qua email.'
          : 'Password reset link sent to your email.'
      );
    } catch (err: any) {
      const code = err?.code || (err instanceof Error ? err.message : '');
      setError(getAuthErrorMessage(code, language));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setStatusMessage('');
    setLoadingLabel('Đang kết nối Google...');
    setIsLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      const code = err?.code || (err instanceof Error ? err.message : '');
      setError(getAuthErrorMessage(code, language));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGithub = async () => {
    setError('');
    setStatusMessage('');
    setLoadingLabel('Đang kết nối GitHub...');
    setIsLoading(true);
    try {
      await loginWithGithub();
    } catch (err: any) {
      const code = err?.code || (err instanceof Error ? err.message : '');
      setError(getAuthErrorMessage(code, language));
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    'w-full min-h-[46px] px-4 rounded-2xl bg-black/30 dark:bg-black/45 border border-white/12 text-sm text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus:border-emerald-400 transition';

  return (
    <div className="relative w-full min-h-[calc(100dvh-3rem)] flex items-center justify-center px-1">
      {/* Subtle Ambient Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0" aria-hidden="true">
        <div
          className="absolute w-[420px] h-[420px] -top-28 -left-24 rounded-full blur-[110px] opacity-45"
          style={{
            background: 'radial-gradient(circle, rgba(22, 163, 74, 0.36) 0%, transparent 72%)',
          }}
        />
        <div
          className="absolute w-[420px] h-[420px] -bottom-28 -right-24 rounded-full blur-[110px] opacity-40"
          style={{
            background: 'radial-gradient(circle, rgba(220, 38, 38, 0.32) 0%, transparent 72%)',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[420px] rounded-[32px] tami-glass-strong border border-white/20 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.6)] backdrop-blur-2xl p-6 sm:p-7 overflow-hidden"
      >
        {/* Loader Overlay */}
        {isLoading && (
          <div className="absolute inset-0 z-50 rounded-[32px] bg-black/88 backdrop-blur-xl flex flex-col items-center justify-center gap-2 px-6 text-center">
            <TamiLiquidDots size={140} transparent={true} />
            <p className="text-xs font-bold text-white/90">{loadingLabel}</p>
          </div>
        )}

        {/* Minimal Brand Header */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-black/35 border border-white/15 p-1.5 flex items-center justify-center shrink-0">
              <img
                src={logoSrc}
                alt="Tami Chat"
                referrerPolicy="no-referrer"
                onError={() => {
                  if (logoSrc !== '/assets/tami-logo.png') {
                    setLogoSrc('/assets/tami-logo.png');
                  }
                }}
                className="w-full h-full object-contain"
                draggable={false}
              />
            </div>
            <div>
              <h1 className="text-lg font-black tracking-tight bg-gradient-to-r from-[#4ADE80] via-[#22C55E] to-[#EF4444] bg-clip-text text-transparent leading-tight">
                Tami ID
              </h1>
              <p className="text-xs text-[var(--tami-text-muted)] font-medium">
                {mode === 'login'
                  ? 'Đăng nhập Tami Chat'
                  : mode === 'register'
                    ? 'Tạo tài khoản mới'
                    : 'Khôi phục mật khẩu'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={dict.common.languageLabel}
              className="w-9 h-9 rounded-full tami-glass-subtle text-[11px] font-bold text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] flex items-center justify-center"
            >
              {language.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? dict.common.switchToLight : dict.common.switchToDark
              }
              className="w-9 h-9 rounded-full tami-glass-subtle text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] flex items-center justify-center"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Pending QR Notice (when user scanned QR with phone browser while logged out) */}
        {pendingQrApprovalSessionId && mode === 'login' && (
          <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-semibold text-emerald-300 text-center">
            Đăng nhập tài khoản để xác nhận mã QR cho thiết bị kia.
          </div>
        )}

        {/* LOGIN VIEW */}
        {mode === 'login' && (
          <div className="space-y-4">
            {/* Clean 2-tab Selector: TamiID Account vs QR */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/30 border border-white/10 gap-1">
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('account');
                  setError('');
                }}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  loginMethod === 'account'
                    ? 'bg-gradient-to-r from-[#16A34A] to-[#DC2626] text-white shadow-sm'
                    : 'text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Tài khoản</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('qr');
                  setError('');
                }}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  loginMethod === 'qr'
                    ? 'bg-gradient-to-r from-[#16A34A] to-[#DC2626] text-white shadow-sm'
                    : 'text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Mã QR</span>
              </button>
            </div>

            {loginMethod === 'qr' ? (
              <div className="flex flex-col items-center text-center space-y-3.5 py-1">
                <div className="relative p-3.5 rounded-3xl bg-white shadow-xl border border-white/30">
                  {qrLoading ? (
                    <div className="w-[196px] h-[196px] flex flex-col items-center justify-center gap-2 text-slate-600">
                      <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
                      <span className="text-xs font-semibold">Đang tạo mã QR...</span>
                    </div>
                  ) : qrSession ? (
                    <div className="relative">
                      <canvas ref={qrCanvasRef} className="block rounded-xl" />
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="w-9 h-9 rounded-xl bg-white p-1 shadow-md flex items-center justify-center">
                          <img
                            src={logoSrc}
                            alt="Tami"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="w-[196px] h-[196px] flex flex-col items-center justify-center gap-2 text-slate-600 px-3">
                      <p className="text-xs font-semibold text-red-600">
                        {qrError || 'Không thể tải mã QR.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void initQrSession()}
                        className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        Thử lại
                      </button>
                    </div>
                  )}

                  {(qrStatus === 'expired' || qrStatus === 'rejected') && qrSession && (
                    <div className="absolute inset-0 bg-black/88 rounded-3xl flex flex-col items-center justify-center p-4 gap-2.5 text-white">
                      <p className="text-xs font-extrabold">
                        {qrStatus === 'rejected' ? 'Yêu cầu bị từ chối' : 'Mã QR đã hết hạn'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void initQrSession()}
                        className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#DC2626] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Tạo mã mới</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Concise status & countdown */}
                {qrSession && (
                  <div className="w-full space-y-2">
                    <div className="flex items-center justify-between px-3 py-2 rounded-2xl bg-black/25 border border-white/10 text-xs">
                      <span className="text-[var(--tami-text-secondary)] truncate">
                        {qrSession.requestingDevice.deviceName}
                      </span>
                      <span className="font-bold text-emerald-400 tabular-nums shrink-0 ml-2">
                        {formatCountdown(qrRemainingSec)}
                      </span>
                    </div>

                    {qrStatus === 'scanned' ? (
                      <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-300 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>
                          {qrUnknownNotice
                            ? 'Đã quét trên thiết bị khác · chờ xác thực 5s...'
                            : 'Đã quét mã · xác nhận trên điện thoại'}
                        </span>
                      </div>
                    ) : qrStatus === 'pending' ? (
                      <p className="text-xs text-[var(--tami-text-muted)]">
                        Quét bằng camera điện thoại hoặc trong Tami Chat
                      </p>
                    ) : null}

                    {qrError && <AuthAlert tone="error" text={qrError} />}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Google & GitHub */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleGoogle}
                    className="min-h-[44px] rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2 transition active:scale-[0.98] shadow-sm disabled:opacity-50"
                  >
                    <GoogleColorIcon />
                    <span>Google</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleGithub}
                    className="min-h-[44px] rounded-2xl bg-[#161b22] hover:bg-[#21262d] border border-white/18 text-white font-bold text-xs flex items-center justify-center gap-2 transition active:scale-[0.98] shadow-sm disabled:opacity-50"
                  >
                    <Github className="w-4 h-4 shrink-0" />
                    <span>GitHub</span>
                  </button>
                </div>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[var(--tami-divider)]" />
                  <span className="shrink mx-3 text-[11px] font-semibold text-[var(--tami-text-muted)]">
                    hoặc Tami ID
                  </span>
                  <div className="flex-grow border-t border-[var(--tami-divider)]" />
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-3" noValidate>
                  <input
                    id="tamiLoginEmail"
                    type="email"
                    aria-label={dict.auth.emailLabel}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={dict.auth.emailPlaceholder}
                    className={inputClass}
                  />

                  <div className="relative">
                    <input
                      id="tamiLoginPassword"
                      type={showPassword ? 'text' : 'password'}
                      aria-label={dict.auth.passwordLabel}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={dict.auth.passwordPlaceholder}
                      className={`${inputClass} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label="Hiện hoặc ẩn mật khẩu"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[var(--tami-text-muted)] hover:text-emerald-400"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <TermsCheckbox
                      checked={termsAccepted}
                      onChange={setTermsAccepted}
                      onOpenTerms={(tab) => {
                        setPolicyTab(tab);
                        setTermsModalOpen(true);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                        setStatusMessage('');
                      }}
                      className="text-emerald-400 hover:underline font-bold shrink-0"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>

                  {error && <AuthAlert tone="error" text={error} />}
                  {statusMessage && <AuthAlert tone="success" text={statusMessage} />}

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#16A34A] via-[#22C55E] to-[#DC2626] hover:brightness-110 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 transition active:scale-[0.99] disabled:opacity-50"
                  >
                    {dict.auth.loginBtn}
                  </button>
                </form>
              </>
            )}

            <div className="pt-3 border-t border-[var(--tami-divider)] text-center text-xs text-[var(--tami-text-secondary)]">
              {dict.auth.noAccount}{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setStatusMessage('');
                }}
                className="text-emerald-400 hover:text-emerald-300 font-extrabold underline ml-1"
              >
                {dict.auth.switchToRegister}
              </button>
            </div>
          </div>
        )}

        {/* REGISTER VIEW */}
        {mode === 'register' && (
          <div className="space-y-3.5">
            <form onSubmit={handleRegisterSubmit} className="space-y-3" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  id="tamiRegName"
                  type="text"
                  aria-label={dict.auth.nameLabel}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={dict.auth.namePlaceholder}
                  className={inputClass}
                />
                <input
                  id="tamiRegUsername"
                  type="text"
                  aria-label={dict.auth.usernameLabel}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={dict.auth.usernamePlaceholder}
                  className={inputClass}
                />
              </div>

              <input
                id="tamiRegEmail"
                type="email"
                aria-label={dict.auth.emailLabel}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={dict.auth.emailPlaceholder}
                className={inputClass}
              />

              <div className="relative">
                <input
                  id="tamiRegPassword"
                  type={showPassword ? 'text' : 'password'}
                  aria-label={dict.auth.passwordLabel}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={dict.auth.passwordPlaceholder}
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label="Hiện hoặc ẩn mật khẩu"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[var(--tami-text-muted)] hover:text-emerald-400"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <input
                id="tamiRegConfirmPassword"
                type={showPassword ? 'text' : 'password'}
                aria-label={dict.auth.confirmPasswordLabel}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={dict.auth.confirmPasswordLabel}
                className={inputClass}
              />

              <TermsCheckbox
                checked={termsAccepted}
                onChange={setTermsAccepted}
                onOpenTerms={(tab) => {
                  setPolicyTab(tab);
                  setTermsModalOpen(true);
                }}
              />

              {error && <AuthAlert tone="error" text={error} />}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#16A34A] via-[#22C55E] to-[#DC2626] hover:brightness-110 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 transition active:scale-[0.99] disabled:opacity-50"
              >
                {dict.auth.registerBtn}
              </button>
            </form>

            <div className="pt-3 border-t border-[var(--tami-divider)] text-center text-xs text-[var(--tami-text-secondary)]">
              {dict.auth.hasAccount}{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setStatusMessage('');
                }}
                className="text-emerald-400 hover:text-emerald-300 font-extrabold underline ml-1"
              >
                {dict.auth.switchToLogin}
              </button>
            </div>
          </div>
        )}

        {/* FORGOT PASSWORD VIEW */}
        {mode === 'forgot' && (
          <div className="space-y-4">
            <form onSubmit={handleForgotSubmit} className="space-y-3" noValidate>
              <input
                id="tamiForgotEmail"
                type="email"
                aria-label="Email tài khoản"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@cuaban.com"
                className={inputClass}
              />

              {error && <AuthAlert tone="error" text={error} />}
              {statusMessage && <AuthAlert tone="success" text={statusMessage} />}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-[#16A34A] via-[#22C55E] to-[#DC2626] hover:brightness-110 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 transition"
              >
                Gửi liên kết đặt lại mật khẩu
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setStatusMessage('');
              }}
              className="w-full min-h-[40px] rounded-2xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại đăng nhập</span>
            </button>
          </div>
        )}
      </motion.div>

      <PolicyModal
        open={termsModalOpen}
        initialTab={policyTab}
        onClose={() => setTermsModalOpen(false)}
        onAccept={() => setTermsAccepted(true)}
      />
    </div>
  );
}

function TermsCheckbox({
  checked,
  onChange,
  onOpenTerms,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  onOpenTerms: (tab: PolicyDocumentId) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label="Đồng ý Điều khoản và Bảo mật"
        onClick={() => onChange(!checked)}
        className={`relative w-8 h-[18px] rounded-full transition-all shrink-0 border ${
          checked
            ? 'bg-gradient-to-r from-[#16A34A] to-[#DC2626] border-emerald-300/70'
            : 'bg-black/50 border-white/20'
        }`}
      >
        <span
          className={`block w-3 h-3 rounded-full transition-transform ${
            checked ? 'translate-x-[15px] bg-white' : 'translate-x-[2px] bg-slate-400'
          }`}
        />
      </button>
      <span className="text-[11px] text-[var(--tami-text-muted)]">
        Đồng ý{' '}
        <button
          type="button"
          onClick={() => onOpenTerms('terms')}
          className="text-emerald-400 font-bold hover:underline"
        >
          Điều khoản
        </button>
        {' & '}
        <button
          type="button"
          onClick={() => onOpenTerms('privacy')}
          className="text-emerald-400 font-bold hover:underline"
        >
          Bảo mật
        </button>
      </span>
    </div>
  );
}

function AuthAlert({ tone, text }: { tone: 'error' | 'success'; text: string }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`text-xs font-bold px-3.5 py-2.5 rounded-2xl border text-center ${
        tone === 'error'
          ? 'text-red-300 bg-red-500/15 border-red-500/40'
          : 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40'
      }`}
    >
      {text}
    </p>
  );
}

export function LoginPage() {
  return <TamiIdPortal initialMode="login" />;
}

export function RegisterPage() {
  return <TamiIdPortal initialMode="register" />;
}
