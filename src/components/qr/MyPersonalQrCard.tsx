import React, { useState } from 'react';
import { Check, Copy, Download, ScanLine } from 'lucide-react';
import { Avatar } from '@/src/components/ui/Avatar';
import { VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';
import {
  StyledTetQrCanvas,
  renderStyledTetQrToCanvas,
} from '@/src/components/qr/StyledTetQrCanvas';
import type { UserProfile, UserVerificationSummary } from '@/src/types/tami';

interface MyPersonalQrCardProps {
  profile: UserProfile;
  displayName?: string;
  verification?: UserVerificationSummary;
  onOpenScanner?: () => void;
  onCopySuccess?: () => void;
}

export function buildPersonalProfileQrUrl(profileId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://tamichat.vn';
  return `${origin}/#/profile?uid=${encodeURIComponent(profileId)}`;
}

export function MyPersonalQrCard({
  profile,
  displayName,
  verification,
  onOpenScanner,
  onCopySuccess,
}: MyPersonalQrCardProps) {
  const resolvedName = (displayName || profile.name || 'Thành viên Tami').trim();
  const handle = (profile.username || profile.id.slice(0, 8)).replace(/^@/, '');
  const profileQrUrl = buildPersonalProfileQrUrl(profile.id);

  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleCopyLink = async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(profileQrUrl).catch(() => {});
    }
    setCopied(true);
    onCopySuccess?.();
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadQrCard = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const exportCanvas = document.createElement('canvas');
      const W = 900;
      const H = 1160;
      exportCanvas.width = W;
      exportCanvas.height = H;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return;

      // 1. Vibrant Tết 2027 Imperial Crimson - Orange - Gold backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#991B1B');
      bgGrad.addColorStop(0.35, '#DC2626');
      bgGrad.addColorStop(0.72, '#EA580C');
      bgGrad.addColorStop(1, '#FACC15');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const glowTop = ctx.createRadialGradient(180, 180, 20, 180, 180, 420);
      glowTop.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      glowTop.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = glowTop;
      ctx.fillRect(0, 0, W, H);

      const glowBottom = ctx.createRadialGradient(W - 140, H - 180, 20, W - 140, H - 180, 440);
      glowBottom.addColorStop(0, 'rgba(127, 29, 29, 0.55)');
      glowBottom.addColorStop(1, 'rgba(127, 29, 29, 0)');
      ctx.fillStyle = glowBottom;
      ctx.fillRect(0, 0, W, H);

      const cardX = 84;
      const cardY = 120;
      const cardW = W - cardX * 2;
      const cardH = H - 220;
      const radius = 54;

      const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      drawRoundedRect(cardX, cardY, cardW, cardH, radius);
      ctx.fillStyle = 'rgba(18, 8, 10, 0.36)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.stroke();

      const avSize = 152;
      const avX = W / 2;
      const avY = cardY + 124;

      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avSize / 2 + 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.32)';
      ctx.fill();
      ctx.restore();

      const loadImage = (src: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          if (!src) return resolve(null);
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });

      const [avImg, tetLogoImg] = await Promise.all([
        loadImage(profile.avatarUrl || ''),
        loadImage(TAMI_OFFICIAL_LOGO_URL),
      ]);

      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avSize / 2, 0, Math.PI * 2);
      ctx.clip();
      if (avImg) {
        const ratio = Math.max(avSize / avImg.width, avSize / avImg.height);
        const dw = avImg.width * ratio;
        const dh = avImg.height * ratio;
        ctx.drawImage(avImg, avX - dw / 2, avY - dh / 2, dw, dh);
      } else {
        ctx.fillStyle = '#18181B';
        ctx.fillRect(avX - avSize / 2, avY - avSize / 2, avSize, avSize);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 56px Quicksand, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((resolvedName[0] || 'T').toUpperCase(), avX, avY + 2);
      }
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 44px Quicksand, sans-serif';
      ctx.fillText(resolvedName.slice(0, 26), W / 2, avY + 132);

      ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.font = '600 28px Quicksand, sans-serif';
      ctx.fillText(`@${handle}`, W / 2, avY + 178);

      const qrBoxSize = 440;
      const qrX = (W - qrBoxSize) / 2;
      const qrY = avY + 225;
      drawRoundedRect(qrX, qrY, qrBoxSize, qrBoxSize, 36);
      ctx.fillStyle = '#FFFDF7';
      ctx.fill();

      const qrOffscreen = document.createElement('canvas');
      await renderStyledTetQrToCanvas(qrOffscreen, {
        value: profileQrUrl,
        size: 392,
        logoImg: tetLogoImg,
      });
      ctx.drawImage(qrOffscreen, qrX + 24, qrY + 24, 392, 392);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.font = '600 23px Quicksand, sans-serif';
      ctx.fillText('Quét bằng máy ảnh hoặc Tami Chat để kết bạn', W / 2, qrY + qrBoxSize + 58);

      const link = document.createElement('a');
      link.download = `tami-qr-${handle}.png`;
      link.href = exportCanvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Tết 2027 Imperial Crimson - Orange - Gold Backdrop */}
      <div
        className="relative overflow-hidden rounded-[28px] p-4 sm:p-5 shadow-2xl"
        style={{
          background:
            'linear-gradient(135deg, #991B1B 0%, #DC2626 36%, #EA580C 68%, #FACC15 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -left-14 w-52 h-52 rounded-full bg-[#FEF08A]/50 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-12 w-56 h-56 rounded-full bg-[#7F1D1D]/55 blur-2xl"
        />

        {/* Frosted Glassmorphism Card */}
        <div className="relative rounded-[24px] px-5 pt-6 pb-5 backdrop-blur-2xl bg-black/28 border border-[#FDE047]/35 shadow-[0_18px_46px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.4)] flex flex-col items-center text-center">
          <div className="p-1 rounded-full bg-[#FDE047]/30 backdrop-blur-md shadow-lg mb-3">
            <Avatar
              src={profile.avatarUrl}
              name={resolvedName}
              size="lg"
              className="w-[74px] h-[74px]"
            />
          </div>

          <div className="flex items-center justify-center gap-1.5 max-w-full">
            <h3 className="text-[18px] font-bold text-white tracking-tight truncate">
              {resolvedName}
            </h3>
            {verification?.verificationStatus === 'verified' && (
              <VerifiedGradientBadge
                type={verification.verificationType || 'personal'}
                size={16}
                businessName={verification.businessLegalName}
              />
            )}
          </div>

          {verification?.verificationStatus === 'verified' &&
            verification.verificationType === 'business' && (
              <p className="text-xs font-semibold text-[#FDE047] mt-0.5">
                Tài khoản OA
              </p>
            )}

          <p className="text-[13px] font-semibold text-amber-200/90 mt-0.5 truncate max-w-full">
            @{handle}
          </p>

          {/* Elevated Scannable Tết 2027 Styled QR Code */}
          <div className="mt-4 relative p-2.5 rounded-[22px] bg-[#FFFDF7] border border-[#FDE047]/50 shadow-[0_12px_32px_rgba(0,0,0,0.28)]">
            <StyledTetQrCanvas
              value={profileQrUrl}
              size={204}
              ariaLabel={`Mã QR trang cá nhân của ${resolvedName}`}
            />
          </div>

          <p className="mt-3 text-[11.5px] font-semibold text-white/85">
            Quét mã để xem trang cá nhân &amp; kết bạn nhanh
          </p>
        </div>
      </div>

      {/* Action Strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void handleDownloadQrCard()}
          disabled={downloading}
          className="min-h-[44px] px-3 rounded-full bg-[#181818] hover:bg-[#222222] border border-white/12 text-[11.5px] sm:text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60"
        >
          <Download className="w-4 h-4 text-[#FB923C] shrink-0" />
          <span>{downloading ? 'Đang tạo ảnh...' : 'Lưu ảnh QR'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="min-h-[44px] px-3 rounded-full bg-[#181818] hover:bg-[#222222] border border-white/12 text-[11.5px] sm:text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          {copied ? (
            <Check className="w-4 h-4 text-[#FACC15] shrink-0" />
          ) : (
            <Copy className="w-4 h-4 text-[#FB923C] shrink-0" />
          )}
          <span>{copied ? 'Đã sao chép' : 'Sao chép link'}</span>
        </button>
      </div>

      {onOpenScanner && (
        <button
          type="button"
          onClick={onOpenScanner}
          className="w-full min-h-[44px] px-4 rounded-full tami-fire-gradient text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-orange-600/25 hover:brightness-110 transition-all"
        >
          <ScanLine className="w-4 h-4 shrink-0" />
          <span>Mở trình quét mã QR</span>
        </button>
      )}
    </div>
  );
}
