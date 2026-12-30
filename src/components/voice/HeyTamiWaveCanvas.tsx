import React, { useEffect, useRef } from 'react';

interface HeyTamiWaveCanvasProps {
  boostRef: React.MutableRefObject<number>;
  className?: string;
  active?: boolean;
  onClick?: () => void;
}

/**
 * Exact glowing red-orange-yellow wave line + soft bottom reflection from tami-voice reference HTML.
 */
export function HeyTamiWaveCanvas({
  boostRef,
  className = '',
  active = true,
  onClick,
}: HeyTamiWaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const calm =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    let rafId = 0;
    let level = 0;

    const draw = (ms = 0) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        if (canvas.width !== w * 2 || canvas.height !== h * 2) {
          canvas.width = w * 2;
          canvas.height = h * 2;
        }
        const t = calm ? 0 : ms / 1000;
        boostRef.current *= 0.96;
        level += (boostRef.current - level) * 0.08;

        ctx.setTransform(2, 0, 0, 2, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, w, h);

        const amp = h * (0.045 + level * 0.085);
        const Y = (p: number) => {
          const u = p / w;
          return (
            h * 0.66 +
            amp *
              (Math.sin(u * 7 - t * 2.2) * 0.8 + Math.sin(u * 3.5 + t * 1.4) * 0.6) *
              (0.4 + 0.6 * Math.sin(Math.PI * u))
          );
        };

        const col = (p: number, top: number, bot: number, extra: number, stops: number[]) => {
          const g = ctx.createLinearGradient(0, top, 0, bot);
          stops.forEach((a, i) => g.addColorStop(i / (stops.length - 1), `rgba(0,0,0,${a})`));
          ctx.fillStyle = g;
          ctx.fillRect(p, top, 2, bot - top + extra);
        };

        for (let p = 0; p < w; p += 2) {
          const y = Y(p + 1);
          col(p, y - h * 0.5, y, 12, [0, 0.14, 0.48, 1]);
        }

        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let p = 0; p <= w + 2; p += 2) {
          ctx.lineTo(p, Y(p));
        }
        ctx.lineTo(w, h);
        ctx.fillStyle = '#000';
        ctx.fill();

        ctx.globalCompositeOperation = 'source-over';
        for (let p = 0; p < w; p += 2) {
          const y = Y(p + 1);
          col(p, y, y + h * 0.28, 0, [0, 0.24, 0.1, 0]);
        }

        ctx.globalCompositeOperation = 'source-in';
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        ['#e5202e', '#ff6a00', '#ffc81f', '#ff8a1f', '#e5202e'].forEach((k, i) =>
          grad.addColorStop(i / 4, k)
        );
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, boostRef]);

  return (
    <canvas
      ref={canvasRef}
      onClick={onClick}
      className={className}
      aria-hidden="true"
    />
  );
}
