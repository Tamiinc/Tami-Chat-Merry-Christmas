import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Ban,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Download,
  ImageUp,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import {
  resolvePlanEntitlements,
  TAMI_AI_MODES,
  TAMI_AI_PAID_PLAN_IDS,
  TAMI_AI_PLANS,
  type TamiAiEntitlements,
} from '@/lib/shared/tamiAiConfig';
import {
  createAiPlanQrAdmin,
  extractAiPlanPayloadFromText,
  fetchAiPlansStatus,
  listAiPlanQrAdmin,
  redeemAiPlanQr,
  revokeAiPlanQrAdmin,
  type AiPlanQrCodeItem,
  type TamiAiPaidPlanId,
} from '@/src/lib/ai/tamiAiClient';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { GradientButton } from '@/src/components/ui/GradientButton';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';
import { useAppState } from '@/src/context/AppStateContext';
import { auth } from '@/src/lib/firebase/config';

function formatDateTimeVi(ms?: number | null): string {
  if (!ms || ms <= 0) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (decoded?.data) return decoded.data;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const DetectorCtor = (window as any).BarcodeDetector;
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const found = await detector.detect(canvas);
        if (Array.isArray(found) && found[0]?.rawValue) {
          return String(found[0].rawValue);
        }
      } catch {
        // Fallback already checked
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export function AiPackageSubscriptionSection() {
  const { isAuthenticated, navigate, pushToast } = useAppState();

  const [loading, setLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [entitlements, setEntitlements] = useState<TamiAiEntitlements>(() =>
    resolvePlanEntitlements('free', false)
  );
  const [showEnterpriseContact, setShowEnterpriseContact] = useState(false);

  // User QR / Code Activation State
  const [codeIdInput, setCodeIdInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [signatureInput, setSignatureInput] = useState('');
  const [rawPayloadInput, setRawPayloadInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState('');
  const [redeemSuccess, setRedeemSuccess] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);

  // Admin QR Generator State
  const [selectedAdminPlan, setSelectedAdminPlan] = useState<TamiAiPaidPlanId>('plus');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [creatingQr, setCreatingQr] = useState(false);
  const [issuedQr, setIssuedQr] = useState<{ code: AiPlanQrCodeItem; qrDataUrl: string } | null>(
    null
  );
  const [adminCodes, setAdminCodes] = useState<AiPlanQrCodeItem[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const sectionRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const qrImageInputRef = useRef<HTMLInputElement | null>(null);

  const refreshPlanState = useCallback(async () => {
    if (!isAuthenticated || !auth.currentUser) return;
    setLoading(true);
    const res = await fetchAiPlansStatus();
    if (res.ok) {
      setIsAdmin(res.data.isAdmin);
      setEntitlements(res.data.entitlements);
      if (res.data.isAdmin) {
        const listRes = await listAiPlanQrAdmin();
        if (listRes.ok) {
          setAdminCodes(listRes.codes);
        }
      }
    }
    setLoading(false);
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void refreshPlanState();
    } else {
      setIsAdmin(false);
      setEntitlements(resolvePlanEntitlements('free', false));
      setAdminCodes([]);
      setIssuedQr(null);
    }
  }, [isAuthenticated, refreshPlanState]);

  // Auto-fill from QR deep link (#/settings?activateAiPlan=1&cid=...&code=...&sig=...)
  useEffect(() => {
    const syncFromHash = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash || '';
      const qIdx = hash.indexOf('?');
      if (qIdx < 0) return;
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      if (params.get('activateAiPlan') !== '1' && !params.get('cid') && !params.get('sig')) return;
      const cid = params.get('cid') || params.get('codeId');
      const code = params.get('code') || params.get('activationCode');
      const sig = params.get('sig') || params.get('signature');
      if (cid) setCodeIdInput(cid.trim());
      if (code) setCodeInput(code.trim().toUpperCase());
      if (sig) setSignatureInput(sig.trim());
      if (sectionRef.current) {
        window.setTimeout(() => {
          sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 250);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const stopScanner = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  const applyScannedPayload = useCallback(
    (rawText: string) => {
      const parsed = extractAiPlanPayloadFromText(rawText);
      if (parsed.codeId) setCodeIdInput(parsed.codeId);
      if (parsed.code) setCodeInput(parsed.code);
      if (parsed.signature) setSignatureInput(parsed.signature);
      setRawPayloadInput(parsed.qrPayload);
      setRedeemError('');
      setRedeemSuccess('');
      pushToast('Đã đọc mã QR kích hoạt gói Tami AI. Nhấn Kích hoạt ngay để hoàn tất.', 'success');
    },
    [pushToast]
  );

  useEffect(() => {
    if (!scannerOpen) return;
    let cancelled = false;
    let timerId = 0;

    async function startScan() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const DetectorCtor = typeof window !== 'undefined' ? (window as any).BarcodeDetector : null;
        const detector = DetectorCtor ? new DetectorCtor({ formats: ['qr_code'] }) : null;

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;
          try {
            if (detector) {
              const found = await detector.detect(video);
              if (Array.isArray(found) && found.length > 0 && found[0]?.rawValue) {
                applyScannedPayload(String(found[0].rawValue));
                stopScanner();
                return;
              }
            }
            if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
              const canvas = scanCanvasRef.current || document.createElement('canvas');
              scanCanvasRef.current = canvas;
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (decoded?.data) {
                  applyScannedPayload(decoded.data);
                  stopScanner();
                  return;
                }
              }
            }
          } catch {
            // Continue scanning next frame
          }
          timerId = window.setTimeout(() => void tick(), 260) as unknown as number;
        };
        void tick();
      } catch {
        pushToast('Không thể mở camera quét QR. Hãy tải ảnh QR lên hoặc dán mã kích hoạt.', 'warning');
        stopScanner();
      }
    }

    void startScan();
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [scannerOpen, applyScannedPayload, pushToast, stopScanner]);

  const handleUploadQrImage = async (file: File | null) => {
    if (!file) return;
    setDecodingImage(true);
    setRedeemError('');
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        throw new Error('Không đọc được mã QR từ ảnh đã chọn. Hãy chọn ảnh rõ nét hơn.');
      }
      applyScannedPayload(decoded);
    } catch (err: any) {
      const msg = err?.message || 'Không thể giải mã ảnh QR.';
      setRedeemError(msg);
      pushToast(msg, 'error');
    } finally {
      setDecodingImage(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setRedeemError('');
    setRedeemSuccess('');

    const combined = rawPayloadInput.trim() || codeInput.trim();
    if (!combined && !codeIdInput.trim()) {
      setRedeemError('Vui lòng quét mã QR hoặc nhập mã kích hoạt gói AI trước khi gửi.');
      return;
    }

    const parsed = extractAiPlanPayloadFromText(combined);
    setRedeeming(true);
    const res = await redeemAiPlanQr({
      codeId: codeIdInput.trim() || parsed.codeId,
      code: codeInput.trim() || parsed.code,
      signature: signatureInput.trim() || parsed.signature,
      qrPayload: rawPayloadInput.trim() || parsed.qrPayload,
    });
    setRedeeming(false);

    if (!res.ok) {
      setRedeemError(res.error);
      pushToast(res.error, 'error');
      return;
    }

    setEntitlements(res.entitlements);
    setIsAdmin(res.entitlements.isAdmin);
    setCodeIdInput('');
    setCodeInput('');
    setSignatureInput('');
    setRawPayloadInput('');
    setRedeemSuccess(res.message);
    pushToast(res.message, 'success');
    await refreshPlanState();
  };

  const handleAdminCreateQr = async () => {
    setCreatingQr(true);
    const res = await createAiPlanQrAdmin({
      planId: selectedAdminPlan,
      note: adminNoteInput.trim() || undefined,
    });
    setCreatingQr(false);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    setIssuedQr({ code: res.code, qrDataUrl: res.qrDataUrl });
    setAdminNoteInput('');
    setAdminCodes((prev) => [res.code, ...prev]);
    pushToast(`Đã tạo mã QR kích hoạt gói ${res.code.planName}.`, 'success');
  };

  const handleRevokeQr = async (codeId: string) => {
    setRevokingId(codeId);
    const res = await revokeAiPlanQrAdmin(codeId);
    setRevokingId(null);
    if (!res.ok) {
      pushToast(res.error, 'error');
      return;
    }
    setAdminCodes((prev) =>
      prev.map((c) => (c.codeId === codeId ? { ...c, status: 'REVOKED', revokedAtMs: Date.now() } : c))
    );
    if (issuedQr?.code.codeId === codeId) {
      setIssuedQr(null);
    }
    pushToast('Đã thu hồi mã QR kích hoạt gói AI.', 'info');
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => pushToast(`Đã sao chép ${label}.`, 'success'))
      .catch(() => pushToast(`Không thể sao chép ${label}.`, 'error'));
  };

  const downloadQrPng = () => {
    if (!issuedQr?.qrDataUrl) return;
    const link = document.createElement('a');
    link.href = issuedQr.qrDataUrl;
    link.download = `tami-ai-${issuedQr.code.planId}-${issuedQr.code.codeId}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    pushToast('Đã tải xuống ảnh mã QR gói Tami AI.', 'success');
  };

  return (
    <div ref={sectionRef}>
      <GlassCard padding="md" className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--tami-divider)] pb-3">
          <div>
            <h2 className="text-base font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
              <Crown className="w-4 h-4 text-[var(--tami-accent-text)]" />
              <span>Gói Tami AI &amp; Kích hoạt QR</span>
            </h2>
            <p className="text-xs sm:text-sm text-[var(--tami-text-secondary)] mt-0.5 leading-relaxed">
              Quản lý quyền mở khóa mô hình Hydrogen, Helium, Neon, Carbon, Titanium và kích hoạt gói bằng mã QR.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('ai')}
              className="min-h-[36px] px-3.5 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
              <span>Mở Tami AI</span>
            </button>
            {isAuthenticated && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void refreshPlanState()}
                aria-label="Làm mới trạng thái gói AI"
                className="w-9 h-9 rounded-full tami-glass-subtle hover:bg-[var(--tami-glass)] flex items-center justify-center text-[var(--tami-text-secondary)]"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {!isAuthenticated ? (
          <div className="p-4 rounded-2xl tami-glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[var(--tami-text-secondary)]">
              Đăng nhập tài khoản để xem quyền lợi gói Tami AI và kích hoạt bằng mã QR.
            </p>
            <GradientButton size="sm" onClick={() => navigate('login')}>
              Đăng nhập ngay
            </GradientButton>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Entitlements Summary */}
            <div className="p-4 rounded-3xl bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--tami-text-muted)]">
                    Gói AI đang sử dụng
                  </p>
                  <p className="text-base font-bold text-[var(--tami-text-primary)] mt-0.5 flex items-center gap-2">
                    <span>{entitlements.planName}</span>
                    {entitlements.unlimited && (
                      <span className="text-xs font-semibold text-emerald-400">
                        · Không giới hạn lượt hỏi
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-xs text-[var(--tami-text-secondary)] space-y-0.5 text-right">
                  {entitlements.unlimitedImageUploads && (
                    <p className="font-semibold text-emerald-400">Tải ảnh không giới hạn</p>
                  )}
                  {entitlements.freeCloudGb > 0 && (
                    <p className="inline-flex items-center gap-1 font-semibold text-sky-400">
                      <Cloud className="w-3.5 h-3.5" />
                      <span>Cloud miễn phí {entitlements.freeCloudGb} GB</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                <div className="px-3 py-2 rounded-2xl tami-glass border border-emerald-500/35 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
                    Tự động
                  </span>
                </div>
                {TAMI_AI_MODES.map((m) => {
                  const unlocked = entitlements.isAdmin || entitlements.unlockedModes.includes(m.id);
                  return (
                    <div
                      key={m.id}
                      className={`px-3 py-2 rounded-2xl border flex items-center justify-between gap-1.5 ${
                        unlocked
                          ? 'tami-glass border-emerald-500/35 text-[var(--tami-text-primary)]'
                          : 'tami-glass-subtle border-[var(--tami-glass-border)] text-[var(--tami-text-muted)] opacity-75'
                      }`}
                    >
                      <span className="text-xs font-semibold truncate">{m.shortName}</span>
                      {unlocked ? (
                        <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4 Paid Plans Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TAMI_AI_PAID_PLAN_IDS.map((pid) => {
                const plan = TAMI_AI_PLANS[pid];
                const isCurrent = entitlements.planId === pid;
                return (
                  <div
                    key={pid}
                    className={`p-4 rounded-3xl border space-y-2.5 transition-colors ${
                      isCurrent
                        ? 'bg-[var(--tami-canvas-elevated)] border-emerald-500/50 shadow-sm'
                        : 'tami-glass-subtle border-[var(--tami-glass-border)]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--tami-text-primary)] flex items-center gap-1.5">
                        {pid === 'business' && (
                          <Building2 className="w-4 h-4 text-[var(--tami-accent-text)]" />
                        )}
                        <span>{plan.name}</span>
                      </h3>
                      <span className="font-mono text-sm font-extrabold text-[var(--tami-accent-text)] tabular-nums">
                        {plan.priceLabel}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--tami-text-muted)]">{plan.tagline}</p>

                    <ul className="space-y-1.5 text-xs text-[var(--tami-text-secondary)]">
                      {plan.benefits.map((b) => (
                        <li key={b} className="flex items-start gap-2 leading-snug">
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>

                    {plan.enterpriseContactOnly && (
                      <div className="pt-1 space-y-2">
                        <button
                          type="button"
                          onClick={() => setShowEnterpriseContact((v) => !v)}
                          className="w-full min-h-[38px] px-3.5 rounded-2xl tami-glass hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center justify-center gap-2"
                        >
                          <Mail className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                          <span>Liên hệ bộ phận bán hàng</span>
                        </button>
                        {showEnterpriseContact && (
                          <div className="p-3 rounded-2xl bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] text-xs text-[var(--tami-text-secondary)] space-y-1">
                            <p className="font-semibold text-[var(--tami-text-primary)]">
                              Tư vấn doanh nghiệp Tami Business:
                            </p>
                            <p>
                              Liên hệ quản trị viên hệ thống hoặc email{' '}
                              <button
                                type="button"
                                onClick={() => copyText('sales@tami.chat', 'email bán hàng')}
                                className="font-bold text-[var(--tami-accent-text)] hover:underline"
                              >
                                sales@tami.chat
                              </button>{' '}
                              để nhận mã QR kích hoạt dành riêng cho doanh nghiệp.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* User QR / Code Activation Form */}
            <form
              onSubmit={(e) => void handleRedeem(e)}
              className="p-4 rounded-3xl tami-glass-subtle border border-[var(--tami-glass-border)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[var(--tami-accent-text)]" />
                    <span>Kích hoạt gói Tami AI bằng mã QR</span>
                  </h3>
                  <p className="text-xs text-[var(--tami-text-muted)] mt-0.5">
                    Quét mã QR do Quản trị viên cung cấp (bằng camera, tải ảnh QR hoặc dán mã) để mở khóa gói ngay lập tức.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScannerOpen((v) => !v)}
                    className="min-h-[38px] px-3.5 rounded-2xl tami-glass hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5"
                  >
                    {scannerOpen ? (
                      <>
                        <X className="w-3.5 h-3.5 text-red-400" />
                        <span>Đóng camera</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                        <span>Quét QR bằng Camera</span>
                      </>
                    )}
                  </button>

                  <input
                    ref={qrImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadQrImage(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={decodingImage}
                    onClick={() => qrImageInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-2xl tami-glass hover:bg-[var(--tami-glass)] border border-[var(--tami-glass-border)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {decodingImage ? (
                      <TamiGradientSpinner size={14} />
                    ) : (
                      <ImageUp className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Tải ảnh QR</span>
                  </button>
                </div>
              </div>

              {scannerOpen && (
                <div className="rounded-2xl overflow-hidden bg-black border border-[var(--tami-glass-border)] max-w-sm mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full aspect-square object-cover" />
                  <p className="text-center text-[11px] text-white/80 py-2">
                    Đưa mã QR gói Tami AI vào khung hình camera
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--tami-text-secondary)]">
                    Mã kích hoạt / QR Payload *
                  </label>
                  <input
                    type="text"
                    value={rawPayloadInput || codeInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawPayloadInput(val);
                      const parsed = extractAiPlanPayloadFromText(val);
                      if (parsed.codeId) setCodeIdInput(parsed.codeId);
                      if (parsed.code) setCodeInput(parsed.code);
                      if (parsed.signature) setSignatureInput(parsed.signature);
                    }}
                    placeholder="Dán mã TAMI-PLUS-... / TAMI-PRO-... hoặc nội dung quét từ QR"
                    className="w-full min-h-[42px] px-3.5 rounded-2xl tami-glass border border-[var(--tami-glass-border)] text-xs sm:text-sm text-[var(--tami-text-primary)] focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--tami-text-secondary)]">
                    Mã định danh QR (nếu có)
                  </label>
                  <input
                    type="text"
                    value={codeIdInput}
                    onChange={(e) => setCodeIdInput(e.target.value)}
                    placeholder="Tự động điền khi quét QR"
                    className="w-full min-h-[42px] px-3.5 rounded-2xl tami-glass border border-[var(--tami-glass-border)] text-xs sm:text-sm text-[var(--tami-text-primary)] focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
                  />
                </div>
              </div>

              {redeemError && (
                <div className="p-3 rounded-2xl bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-400">
                  {redeemError}
                </div>
              )}
              {redeemSuccess && (
                <div className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-semibold text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{redeemSuccess}</span>
                </div>
              )}

              <div className="flex justify-end">
                <GradientButton type="submit" disabled={redeeming} size="sm">
                  {redeeming ? (
                    <span className="inline-flex items-center gap-2">
                      <TamiGradientSpinner size={14} />
                      <span>Đang kích hoạt...</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Kích hoạt gói ngay</span>
                    </span>
                  )}
                </GradientButton>
              </div>
            </form>

            {/* ADMIN ONLY: QR Generator ("Bộ tạo mã QR kích hoạt gói AI") */}
            {isAdmin && (
              <div className="p-4 rounded-3xl bg-gradient-to-br from-red-500/10 via-orange-500/8 to-amber-400/10 border border-red-500/30 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--tami-text-primary)] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-red-400" />
                      <span>Bộ tạo mã QR kích hoạt gói AI (Quản trị viên)</span>
                    </h3>
                    <p className="text-xs text-[var(--tami-text-muted)] mt-0.5 leading-relaxed">
                      Chọn gói Plus, Pro, Max hoặc Tami Business để phát hành mã QR đơn dụng đã ký HMAC. Người nhận chỉ cần quét QR để tự động kích hoạt đúng gói đó.
                    </p>
                  </div>
                </div>

                {/* Plan Picker for QR Issuance */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TAMI_AI_PAID_PLAN_IDS.map((pid) => {
                    const p = TAMI_AI_PLANS[pid];
                    const selected = selectedAdminPlan === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setSelectedAdminPlan(pid)}
                        className={`min-h-[54px] px-3 py-2 rounded-2xl border text-left transition-all ${
                          selected
                            ? 'bg-gradient-to-r from-red-600/20 via-orange-500/20 to-amber-400/15 border-red-400 text-[var(--tami-text-primary)] shadow-sm'
                            : 'tami-glass-subtle border-[var(--tami-glass-border)] text-[var(--tami-text-secondary)] hover:bg-[var(--tami-glass)]'
                        }`}
                      >
                        <p className="text-xs font-bold truncate">{p.name}</p>
                        <p className="font-mono text-[11px] text-[var(--tami-accent-text)] tabular-nums">
                          {p.priceLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={adminNoteInput}
                    onChange={(e) => setAdminNoteInput(e.target.value)}
                    maxLength={140}
                    placeholder="Ghi chú người nhận / công ty (tùy chọn)..."
                    className="flex-1 min-h-[42px] px-3.5 rounded-2xl tami-glass border border-[var(--tami-glass-border)] text-xs sm:text-sm text-[var(--tami-text-primary)] focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <button
                    type="button"
                    disabled={creatingQr}
                    onClick={() => void handleAdminCreateQr()}
                    className="min-h-[42px] px-4 rounded-2xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-md hover:brightness-105 disabled:opacity-50 shrink-0"
                  >
                    {creatingQr ? (
                      <TamiGradientSpinner size={14} />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>Tạo mã QR {TAMI_AI_PLANS[selectedAdminPlan].name}</span>
                  </button>
                </div>

                {/* Issued QR Preview Card */}
                {issuedQr && (
                  <div className="p-4 rounded-3xl bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2.5 rounded-2xl bg-white shadow-md shrink-0">
                      <img
                        src={issuedQr.qrDataUrl}
                        alt={`QR kích hoạt ${issuedQr.code.planName}`}
                        className="w-40 h-40 object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2 w-full">
                      <div>
                        <p className="text-xs font-semibold text-emerald-400">
                          Đã phát hành mã QR đơn dụng
                        </p>
                        <p className="text-sm font-bold text-[var(--tami-text-primary)]">
                          {issuedQr.code.planName} ·{' '}
                          <span className="font-mono tabular-nums">{issuedQr.code.priceLabel}</span>
                        </p>
                        {issuedQr.code.note && (
                          <p className="text-xs text-[var(--tami-text-muted)]">
                            Ghi chú: {issuedQr.code.note}
                          </p>
                        )}
                      </div>

                      {issuedQr.code.activationCode && (
                        <div className="px-3 py-2 rounded-xl tami-glass border border-[var(--tami-glass-border)] flex items-center justify-between gap-2">
                          <code className="text-xs font-mono font-bold text-[var(--tami-text-primary)] truncate">
                            {issuedQr.code.activationCode}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(issuedQr.code.activationCode || '', 'mã kích hoạt')
                            }
                            className="min-h-[30px] px-2.5 rounded-xl tami-glass-subtle text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Chép mã</span>
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={downloadQrPng}
                          className="min-h-[36px] px-3.5 rounded-xl tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Tải ảnh QR (PNG)</span>
                        </button>
                        {issuedQr.code.activationUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              copyText(issuedQr.code.activationUrl || '', 'liên kết kích hoạt QR')
                            }
                            className="min-h-[36px] px-3.5 rounded-xl tami-glass-subtle hover:bg-[var(--tami-glass)] text-xs font-bold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5 text-[var(--tami-accent-text)]" />
                            <span>Chép link kích hoạt</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Issued QR Codes History */}
                {adminCodes.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-bold text-[var(--tami-text-secondary)]">
                      Mã QR đã phát hành ({adminCodes.length})
                    </p>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {adminCodes.map((item) => (
                        <div
                          key={item.codeId}
                          className="px-3.5 py-2.5 rounded-2xl tami-glass border border-[var(--tami-glass-border)] flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[var(--tami-text-primary)]">
                              {item.planName}{' '}
                              <span className="font-mono text-[11px] text-[var(--tami-text-muted)]">
                                ({item.codeId})
                              </span>
                            </p>
                            <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
                              {item.note ? `${item.note} · ` : ''}
                              Tạo lúc {formatDateTimeVi(item.issuedAtMs)}
                              {item.status === 'ACTIVATED' && item.redeemedByEmail
                                ? ` · Kích hoạt bởi ${item.redeemedByEmail}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[11px] font-bold ${
                                item.status === 'ACTIVATED'
                                  ? 'text-emerald-400'
                                  : item.status === 'REVOKED'
                                    ? 'text-orange-400'
                                    : item.status === 'EXPIRED'
                                      ? 'text-red-400'
                                      : 'text-sky-400'
                              }`}
                            >
                              {item.status === 'ACTIVATED'
                                ? 'Đã kích hoạt'
                                : item.status === 'REVOKED'
                                  ? 'Đã thu hồi'
                                  : item.status === 'EXPIRED'
                                    ? 'Hết hạn'
                                    : 'Chờ sử dụng'}
                            </span>
                            {item.status === 'PENDING' && (
                              <button
                                type="button"
                                disabled={revokingId === item.codeId}
                                onClick={() => void handleRevokeQr(item.codeId)}
                                className="min-h-[30px] px-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Thu hồi</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
