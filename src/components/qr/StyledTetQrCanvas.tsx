import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { TAMI_OFFICIAL_LOGO_URL } from '@/src/components/ui/TamiLogo';

interface RenderTetQrOptions {
  value: string;
  size: number;
  logoImg?: HTMLImageElement | null;
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null;

function loadOfficialLogo(): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (cachedLogoPromise) return cachedLogoPromise;
  cachedLogoPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Ignore decode warning
      }
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = TAMI_OFFICIAL_LOGO_URL;
  });
  return cachedLogoPromise;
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

  const ringGrad = ctx.createLinearGradient(ox, oy, ox + size, oy + size);
  ringGrad.addColorStop(0, '#991B1B');
  ringGrad.addColorStop(0.55, '#DC2626');
  ringGrad.addColorStop(1, '#EA580C');

  drawSquircle(ctx, ox, oy, size, size, cell * 1.35);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  drawSquircle(ctx, ox + cell, oy + cell, cell * 5, cell * 5, cell * 0.85);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const coreGrad = ctx.createLinearGradient(
    ox + cell * 2,
    oy + cell * 2,
    ox + cell * 5,
    oy + cell * 5
  );
  coreGrad.addColorStop(0, '#7F1D1D');
  coreGrad.addColorStop(1, '#B91C1C');

  drawSquircle(ctx, ox + cell * 2, oy + cell * 2, cell * 3, cell * 3, cell * 0.55);
  ctx.fillStyle = coreGrad;
  ctx.fill();
}

export async function renderStyledTetQrToCanvas(
  canvas: HTMLCanvasElement,
  { value, size, logoImg }: RenderTetQrOptions
): Promise<void> {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const count = qr.modules.size;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2;
  const targetPx = Math.min(Math.max(Math.round(size * Math.max(dpr, 4)), 960), 1600);
  const scale = targetPx / size;

  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, size, size);

  // 1. Pure, crisp white surface for razor-sharp QR contrast
  drawSquircle(ctx, 0, 0, size, size, size * 0.075);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // 2. Crisp quiet zone & grid metrics
  const marginModules = 2;
  const cell = size / (count + marginModules * 2);
  const offset = marginModules * cell;

  // Center square safe cutout (~13% of matrix width -> < 8% area, well within 'H' 30% ECC)
  const centerIdx = (count - 1) / 2;
  const safeHalfModules = Math.max(2.6, count * 0.132);

  const modGrad = ctx.createLinearGradient(0, 0, size, size);
  modGrad.addColorStop(0, '#140608');
  modGrad.addColorStop(0.55, '#1F080C');
  modGrad.addColorStop(1, '#450A12');

  const isDarkModule = (r: number, c: number) => {
    if (r < 0 || c < 0 || r >= count || c >= count) return false;
    if (isInsideFinderZone(r, c, count)) return false;
    if (
      Math.abs(r - centerIdx) <= safeHalfModules &&
      Math.abs(c - centerIdx) <= safeHalfModules
    ) {
      return false;
    }
    return Boolean(qr.modules.get(r, c));
  };

  // 3. Draw razor-sharp precision rounded-square modules & clean adjacent bridges
  ctx.fillStyle = modGrad;
  const inset = cell * 0.045;
  const modSize = cell - inset * 2;
  const modRadius = cell * 0.22;

  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (!isDarkModule(r, c)) continue;
      const x = offset + c * cell + inset;
      const y = offset + r * cell + inset;

      const right = isDarkModule(r, c + 1);
      const down = isDarkModule(r + 1, c);

      drawSquircle(ctx, x, y, modSize, modSize, modRadius);
      ctx.fill();

      if (right) {
        ctx.fillRect(x + modSize * 0.45, y, cell - modSize * 0.45 + modSize * 0.55, modSize);
      }
      if (down) {
        ctx.fillRect(x, y + modSize * 0.45, modSize, cell - modSize * 0.45 + modSize * 0.55);
      }
    }
  }

  // 4. Crisp corner finder patterns
  drawFinderPattern(ctx, offset, offset, cell);
  drawFinderPattern(ctx, offset + (count - 7) * cell, offset, cell);
  drawFinderPattern(ctx, offset, offset + (count - 7) * cell, cell);

  // 5. Crisp center logo directly embedded with NO circular ring around it
  const safeBoxHalf = safeHalfModules * cell;
  const center = size / 2;

  drawSquircle(
    ctx,
    center - safeBoxHalf,
    center - safeBoxHalf,
    safeBoxHalf * 2,
    safeBoxHalf * 2,
    safeBoxHalf * 0.44
  );
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const resolvedLogo = logoImg ?? (await loadOfficialLogo());
  if (resolvedLogo && resolvedLogo.complete && resolvedLogo.naturalWidth > 0) {
    const logoHalf = safeBoxHalf * 0.9;
    ctx.save();
    drawSquircle(
      ctx,
      center - logoHalf,
      center - logoHalf,
      logoHalf * 2,
      logoHalf * 2,
      logoHalf * 0.42
    );
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      resolvedLogo,
      center - logoHalf,
      center - logoHalf,
      logoHalf * 2,
      logoHalf * 2
    );
    ctx.restore();
  }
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
  ariaLabel = 'Mã QR Tami Chat',
  className = '',
}: StyledTetQrCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    let cancelled = false;
    // Paint crisp QR matrix immediately, then overlay decoded emblem
    void renderStyledTetQrToCanvas(canvas, {
      value,
      size,
      logoImg: null,
    }).catch(() => {});

    void loadOfficialLogo()
      .then((loadedImg) => {
        if (cancelled || !canvasRef.current || !loadedImg) return;
        return renderStyledTetQrToCanvas(canvasRef.current, {
          value,
          size,
          logoImg: loadedImg,
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={ariaLabel}
      style={{ width: size, height: size, imageRendering: 'auto' }}
      className={`block rounded-[18px] ${className}`}
    />
  );
}
