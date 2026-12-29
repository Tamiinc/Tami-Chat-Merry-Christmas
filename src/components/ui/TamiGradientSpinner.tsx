import React, { useEffect, useRef } from 'react';

// Exact 180-frame arc spinner data from spinner-trang_968d176c.html
const GOC = [
  204.44, 213.63, 222.39, 230.8, 238.94, 246.89, 254.69, 262.4, 270.05, 277.66, 285.24, 292.82,
  300.38, 307.94, 315.49, 323.05, 330.61, 338.17, 345.75, 353.35, 360.98, 368.68, 376.47, 384.39,
  392.51, 400.89, 409.62, 418.77, 428.44, 438.7, 449.6, 461.17, 473.4, 486.23, 499.54, 513.21,
  527.06, 540.9, 554.54, 567.83, 580.6, 592.77, 604.28, 615.12, 625.32, 634.93, 644.04, 652.72,
  661.07, 669.16, 677.06, 684.83, 692.51, 700.12, 707.69, 715.23, 722.75, 730.25, 737.74, 745.22,
  752.7, 760.18, 767.66, 775.15, 782.66, 790.2, 797.8, 805.47, 813.24, 821.16, 829.26, 837.59,
  846.2, 855.14, 864.44, 874.1, 884.11, 894.4, 904.89, 915.45, 925.92, 936.12, 945.87, 955.02,
  963.41, 970.95, 977.59, 983.33, 988.23, 992.38, 995.9, 998.92, 1001.6, 1004.06, 1006.42, 1008.77,
  1011.19, 1013.72, 1016.41, 1019.26, 1022.28, 1025.47, 1028.83, 1032.34, 1035.99, 1039.78, 1043.69, 1047.72,
  1051.86, 1056.11, 1060.49, 1065.0, 1069.66, 1074.52, 1079.62, 1085.03, 1090.82, 1097.07, 1103.86, 1111.28,
  1119.39, 1128.21, 1137.73, 1147.92, 1158.67, 1169.85, 1181.29, 1192.81, 1204.21, 1215.32, 1226.0, 1236.12,
  1245.62, 1254.48, 1262.72, 1270.38, 1277.54, 1284.29, 1290.7, 1296.87, 1302.85, 1308.71, 1314.5, 1320.24,
  1325.95, 1331.67, 1337.39, 1343.11, 1348.85, 1354.61, 1360.39, 1366.19, 1372.01, 1377.86, 1383.75, 1389.69,
  1395.72, 1401.85, 1408.14, 1414.66, 1421.48, 1428.68, 1436.38, 1444.67, 1453.65, 1463.38, 1473.9, 1485.21,
  1497.26, 1509.95, 1523.13, 1536.61, 1550.21, 1563.71, 1576.92, 1589.7, 1601.92, 1613.51, 1624.44, 1634.74,
];

const DAI = [
  77.74, 80.84, 83.94, 87.04, 90.15, 93.26, 96.37, 99.48, 102.58, 105.68, 108.78, 111.87,
  114.95, 118.03, 121.1, 124.17, 127.23, 130.3, 133.37, 136.44, 139.52, 142.6, 145.69, 148.78,
  151.87, 154.97, 158.06, 161.15, 164.25, 167.34, 170.43, 173.52, 176.61, 179.69, 182.78, 185.86,
  188.95, 192.03, 195.11, 198.19, 201.27, 204.35, 207.43, 210.51, 213.6, 216.69, 219.78, 222.88,
  225.98, 229.09, 232.19, 235.29, 238.38, 241.46, 244.54, 247.61, 250.67, 253.72, 256.76, 259.8,
  262.83, 265.85, 268.88, 271.9, 274.92, 277.93, 280.92, 283.87, 286.78, 289.59, 292.27, 294.77,
  297.01, 298.92, 300.41, 301.39, 301.75, 301.41, 300.26, 298.24, 295.29, 291.38, 286.5, 280.69,
  274.01, 266.56, 258.45, 249.83, 240.85, 231.66, 222.42, 213.26, 204.28, 195.59, 187.25, 179.28,
  171.73, 164.58, 157.83, 151.47, 145.48, 139.83, 134.5, 129.48, 124.73, 120.25, 116.01, 111.99,
  108.19, 104.57, 101.14, 97.87, 94.76, 91.8, 88.98, 86.28, 83.72, 81.26, 78.93, 76.69,
  74.56, 72.52, 70.57, 68.71, 66.92, 65.22, 63.58, 62.01, 60.51, 59.06, 57.68, 56.36,
  55.08, 53.87, 52.7, 51.59, 50.53, 49.53, 48.58, 47.67, 46.82, 46.01, 45.24, 44.52,
  43.82, 43.17, 42.54, 41.95, 41.39, 40.86, 40.36, 39.9, 39.47, 39.09, 38.75, 38.45,
  38.2, 38.02, 37.9, 37.86, 37.93, 38.11, 38.45, 38.97, 39.69, 40.64, 41.84, 43.29,
  45.0, 46.96, 49.14, 51.53, 54.09, 56.8, 59.62, 62.53, 65.51, 68.53, 71.58, 74.66,
];

const FPS = 30;
const N = GOC.length;
const TURN = 1440;
const TOC_DO = 1;
const RAD = Math.PI / 180;

interface TamiGradientSpinnerProps {
  size?: number;
  className?: string;
  /** Optional explicit stroke color; defaults to pure white (#FFFFFF) on dark mode or inherited currentColor. */
  color?: string;
}

/**
 * Pure transparent arc spinner (zero background, zero container box/card)
 * matching the exact 180-frame animation curve from spinner-trang_968d176c.html.
 */
export function TamiGradientSpinner({
  size = 20,
  className = '',
  color,
}: TamiGradientSpinnerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d', { alpha: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.max(24, Math.round(size * dpr));
    cv.width = px;
    cv.height = px;

    const cx = px / 2;
    const cy = px / 2;
    // Reference HTML draws R = 170, DO_DAY = 42 in 872px canvas, which leaves wide empty margin.
    // Fit the arc tightly to the component box while preserving the exact stroke-to-radius ratio (42 / 170).
    const strokeRatio = size <= 24 ? 0.30 : size <= 44 ? 0.26 : 42 / 170;
    const radius = (px / 2) * (size <= 24 ? 0.78 : 0.80);
    const lineWidth = Math.max(2 * dpr, radius * strokeRatio);

    const resolveStrokeColor = () => {
      if (color) return color;
      try {
        const computed = window.getComputedStyle(cv).color;
        if (computed && computed !== 'rgba(0, 0, 0, 0)' && computed !== 'transparent') {
          return computed;
        }
      } catch {
        // Fallback to white
      }
      return '#FFFFFF';
    };

    const draw = (tSec: number) => {
      const f = tSec * FPS * TOC_DO;
      const k = Math.floor(f);
      const u = f - k;
      const at = (arr: number[], i: number, step: number) =>
        arr[((i % N) + N) % N] + Math.floor(i / N) * step;
      const mid = at(GOC, k, TURN) * (1 - u) + at(GOC, k + 1, TURN) * u;
      const len = at(DAI, k, 0) * (1 - u) + at(DAI, k + 1, 0) * u;

      ctx.clearRect(0, 0, px, px);
      ctx.strokeStyle = resolveStrokeColor();
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, (mid - len / 2) * RAD, (mid + len / 2) * RAD);
      ctx.stroke();
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (prefersReduced) {
      draw(0.9);
      return;
    }

    let rafId: number | null = null;
    let t0: number | null = null;
    let isVisible = true;

    const stop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const start = () => {
      if (rafId !== null || !isVisible || document.hidden) return;
      const tick = (now: number) => {
        if (!isVisible || document.hidden) {
          rafId = null;
          return;
        }
        if (t0 === null) t0 = now;
        draw((now - t0) / 1000);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              isVisible = entry ? entry.isIntersecting : true;
              if (isVisible) start();
              else stop();
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(cv);

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener('visibilitychange', onVisibility);

    draw(0);
    start();

    return () => {
      stop();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [color, size]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`shrink-0 pointer-events-none select-none bg-transparent ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
