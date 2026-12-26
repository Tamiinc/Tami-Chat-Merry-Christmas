import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';

interface RenderTetQrOptions {
  value: string;
  size: number;
  logoImg?: HTMLImageElement | null;
}

function drawSquircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function isInsideFinderZone(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function drawFinderPattern(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  cell: number
) {
  const size = cell * 7;

  // Outer vermilion-to-gold ring
  const ringGrad = ctx.createLinearGradient(ox, oy, ox + size, oy + size);
  ringGrad.addColorStop(0, '#991B1B');
  ringGrad.addColorStop(0.55, '#DC2626');
  ringGrad.addColorStop(1, '#D97706');

  drawSquircle(ctx, ox, oy, size, size, cell * 2.15);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Warm ivory cutout ring
  drawSquircle(ctx, ox + cell, oy + cell, cell * 5, cell * 5, cell * 1.45);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();

  // Inner dark crimson core jewel
  const coreGrad = ctx.createLinearGradient(
    ox + cell * 2,
    oy + cell * 2,
    ox + cell * 5,
    oy + cell * 5
  );
  coreGrad.addColorStop(0, '#7F1D1D');
  coreGrad.addColorStop(1, '#B91C1C');

  drawSquircle(ctx, ox + cell * 2, oy + cell * 2, cell * 3, cell * 3, cell * 0.95);
  ctx.fillStyle = coreGrad;
  ctx.fill();
}

export async function renderStyledTetQrToCanvas(
  canvas: HTMLCanvasElement,
  { value, size, logoImg }: RenderTetQrOptions
): Promise<void> {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const count = qr.modules.size;
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 2, 3) : 2;
  const targetPx = Math.round(size * dpr);

  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  // 1. Warm Ivory Silk Backdrop with subtle festive edge glow
  const bgGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.45,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  bgGrad.addColorStop(0, '#FFFFFF');
  bgGrad.addColorStop(0.75, '#FFFDF8');
  bgGrad.addColorStop(1, '#FEF7E8');

  drawSquircle(ctx, 0, 0, size, size, size * 0.08);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // 2. Crisp quiet zone & cell metrics
  const marginModules = 2;
  const cell = size / (count + marginModules * 2);
  const offset = marginModules * cell;

  // Center safe medallion radius (~13.5% of matrix width -> < 12% module occlusion, well inside 'H' 30% ECC)
  const centerIdx = (count - 1) / 2;
  const safeRadiusModules = Math.max(2.6, count * 0.145);

  // Rich crimson-ink gradient for data modules (ultra-high scan contrast)
  const modGrad = ctx.createLinearGradient(0, 0, size, size);
  modGrad.addColorStop(0, '#2A080C');
  modGrad.addColorStop(0.5, '#190B0E');
  modGrad.addColorStop(1, '#58111A');

  const isDarkModule = (r: number, c: number) => {
    if (r < 0 || c < 0 || r >= count || c >= count) return false;
    if (isInsideFinderZone(r, c, count)) return false;
    const dist = Math.hypot(r - centerIdx, c - centerIdx);
    if (dist <= safeRadiusModules) return false;
    return Boolean(qr.modules.get(r, c));
  };

  // 3. Draw smooth pill-connected & circular data modules
  ctx.fillStyle = modGrad;
  const dotRadius = cell * 0.42;

  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (!isDarkModule(r, c)) continue;
      const cx = offset + (c + 0.5) * cell;
      const cy = offset + (r + 0.5) * cell;

      const right = isDarkModule(r, c + 1);
      const down = isDarkModule(r + 1, c);

      ctx.beginPath();
      ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
      ctx.fill();

      // Connect horizontally adjacent modules cleanly into rounded capsules
      if (right) {
        ctx.fillRect(cx, cy - dotRadius, cell, dotRadius * 2);
      }
      // Connect vertically adjacent modules cleanly
      if (down) {
        ctx.fillRect(cx - dotRadius, cy, dotRadius * 2, cell);
      }
    }
  }

  // 4. Draw styled Tết 2027 corner finder eyes
  drawFinderPattern(ctx, offset, offset, cell);
  drawFinderPattern(ctx, offset + (count - 7) * cell, offset, cell);
  drawFinderPattern(ctx, offset, offset + (count - 7) * cell, cell);

  // 5. Gold filigree corner L-accents along quiet zone perimeter
  const bPad = cell * 0.85;
  const bLen = cell * 3.1;
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.52)';
  ctx.lineWidth = Math.max(1.5, cell * 0.34);
  ctx.lineCap = 'round';
  const corners: [number, number, number, number][] = [
    [bPad, bPad, 1, 1],
    [size - bPad, bPad, -1, 1],
    [bPad, size - bPad, 1, -1],
    [size - bPad, size - bPad, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * bLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * bLen);
    ctx.stroke();
  }

  // 6. Centered Tết 2027 Emblem Medallion (no Messenger speech-bubble!)
  const medR = safeRadiusModules * cell * 0.92;
  const center = size / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(center, center, medR, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();

  const medBorderGrad = ctx.createLinearGradient(
    center - medR,
    center - medR,
    center + medR,
    center + medR
  );
  medBorderGrad.addColorStop(0, '#DC2626');
  medBorderGrad.addColorStop(0.5, '#F59E0B');
  medBorderGrad.addColorStop(1, '#B91C1C');
  ctx.lineWidth = Math.max(1.6, cell * 0.42);
  ctx.strokeStyle = medBorderGrad;
  ctx.stroke();

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const innerR = medR * 0.84;
    ctx.beginPath();
    ctx.arc(center, center, innerR, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      logoImg,
      center - innerR,
      center - innerR,
      innerR * 2,
      innerR * 2
    );
  }
  ctx.restore();
}

interface StyledTetQrCanvasProps {
  value: string;
  size?: number;
  ariaLabel?: string;
  className?: string;
}

export function StyledTetQrCanvas({
  value,
  size = 204,
  ariaLabel = 'Mã QR Tami Chat Tết 2027',
  className = '',
}: StyledTetQrCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const draw = (loadedImg: HTMLImageElement | null) => {
      if (cancelled || !canvasRef.current) return;
      void renderStyledTetQrToCanvas(canvasRef.current, {
        value,
        size,
        logoImg: loadedImg,
      }).catch(() => {});
    };

    img.onload = () => draw(img);
    img.onerror = () => draw(null);
    img.src = TAMI_OFFICIAL_LOGO_URL;

    // Paint crisp QR immediately even before emblem image finishes decoding
    draw(null);

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={ariaLabel}
      style={{ width: size, height: size }}
      className={`block rounded-[18px] ${className}`}
    />
  );
}
