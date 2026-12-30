import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from '@/src/context/ThemeContext';

const SPLASH_EVENT = 'tami-splash-done';
const PLAY_DURATION_MS = 9800;
const FALLBACK_TIMEOUT_MS = 12000;
const FADE_DURATION_MS = 400;

function forwardDoneToNativeBridge(): void {
  if (typeof window === 'undefined') return;
  const win = window as Window & {
    ReactNativeWebView?: { postMessage?: (msg: string) => void };
    webkit?: { messageHandlers?: { tamiSplashDone?: { postMessage?: (msg: string) => void } } };
    Android?: { onTamiSplashDone?: () => void };
  };
  try {
    win.ReactNativeWebView?.postMessage?.(SPLASH_EVENT);
  } catch {
    // Ignore bridge errors
  }
  try {
    win.webkit?.messageHandlers?.tamiSplashDone?.postMessage?.(SPLASH_EVENT);
  } catch {
    // Ignore bridge errors
  }
  try {
    win.Android?.onTamiSplashDone?.();
  } catch {
    // Ignore bridge errors
  }
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const o = document.createElement('canvas');
  o.width = w;
  o.height = h;
  return o;
}

// Create dome height map for thick curved liquid-glass digits and stars
function buildDome(
  draw: (g: CanvasRenderingContext2D) => void,
  n = 360,
  R = 30,
  N = 14
): HTMLCanvasElement {
  const o = makeCanvas(n, n);
  const g = o.getContext('2d');
  if (!g) return o;
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineJoin = g.lineCap = 'round';
  draw(g);
  const im = g.getImageData(0, 0, n, n);
  const p = im.data;
  const d = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    d[i] = p[i * 4 + 3] > 127 ? 999 : 0;
  }
  const run = (a: number, b: number, s: number) => {
    for (let i = a; i !== b; i += s) {
      if (!d[i]) continue;
      d[i] = Math.min(
        d[i],
        d[i - s] + 1,
        d[i - s * n] + 1,
        d[i - s * (n - 1)] + 1.41,
        d[i - s * (n + 1)] + 1.41
      );
    }
  };
  run(n + 1, n * n - n - 1, 1);
  run(n * n - n - 2, n, -1);
  let z = d.map((v) => {
    const k = 1 - Math.min(v / R, 1);
    return Math.sqrt(1 - k * k);
  });
  for (let r = 0; r < N; r++) {
    const s = z.slice();
    for (let i = n * 2; i < n * n - n * 2; i++) {
      z[i] = (s[i] + s[i - 2] + s[i + 2] + s[i - 2 * n] + s[i + 2 * n]) / 5;
    }
  }
  for (let i = 0; i < n * n; i++) {
    p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = z[i] * 255;
  }
  g.putImageData(im, 0, 0);
  return o;
}

const VS = `
attribute vec2 p;
varying vec2 u;
void main() {
  u = vec2(p.x + 1.0, 1.0 - p.y) * 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// Fully transparent glass shader: NO purple or dark background anywhere.
// Outputs premultiplied RGBA so the live Chat screen shows through cleanly.
const FS = `
precision highp float;
varying vec2 u;
uniform sampler2D M;
uniform float time;
uniform float isLight;
uniform vec4 fit;
void main() {
  vec2 q = (u - fit.xy) / fit.zw;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec2 e = vec2(4.0 / 436.0, 4.0 / 960.0);
  vec4 s = texture2D(M, q);
  float a = s.a;
  if (a <= 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 g = vec2(
    texture2D(M, q + vec2(e.x, 0.0)).r - texture2D(M, q - vec2(e.x, 0.0)).r,
    texture2D(M, q + vec2(0.0, e.y)).r - texture2D(M, q - vec2(0.0, e.y)).r
  );
  vec3 N = normalize(vec3(-g * 1.45, 0.62));

  float rim = pow(1.0 - N.z, 1.55);
  float edge = smoothstep(0.0, 0.28, a) * (1.0 - smoothstep(0.58, 1.0, a));
  float spec = pow(max(dot(N, normalize(vec3(-0.5, -0.7, 0.52))), 0.0), 22.0);
  float back = pow(max(dot(N, normalize(vec3(0.5, 0.7, 0.5))), 0.0), 16.0);
  float sw = fract((q.x + q.y) * 1.5 - time * 0.45);
  float sheen = smoothstep(0.085, 0.0, abs(sw - 0.5)) * 0.42;

  // Subtle rainbow chromatic dispersion along the thick glass rim
  vec3 disp = vec3(
    pow(max(0.0, rim + N.x * 0.14), 1.3),
    pow(max(0.0, rim), 1.25),
    pow(max(0.0, rim - N.x * 0.14), 1.3)
  );

  vec3 glassDark = vec3(0.95, 0.96, 1.0) * (0.14 + rim * 0.68 + edge * 0.42 + spec * 0.95 + back * 0.42 + sheen)
                 + disp * vec3(0.32, 0.20, 0.38) * 0.45;
  vec3 glassLight = vec3(0.18, 0.16, 0.22) * (rim * 0.34 + edge * 0.28)
                  + vec3(1.0, 0.99, 0.97) * (spec * 0.92 + back * 0.38 + sheen * 0.95)
                  + vec3(1.0, 0.46, 0.12) * rim * 0.22;

  vec3 col = mix(glassDark, glassLight, isLight);
  float glassAlpha = clamp(
    a * (mix(0.24, 0.30, isLight) + rim * 0.62 + edge * 0.42 + spec * 0.72 + back * 0.28 + sheen * 0.52),
    0.0,
    0.96
  );

  gl_FragColor = vec4(col * glassAlpha, glassAlpha);
}
`;

const POS: Array<[number, number, number]> = [
  [206, 900, -0.08],
  [356, 870, 0.03],
  [512, 900, -0.05],
  [668, 875, 0.07],
];

const FIREWORK_COLORS = [
  '#ff2d55',
  '#ff8a00',
  '#ffd60a',
  '#32ff6a',
  '#19e3ff',
  '#3d7bff',
  '#b15cff',
  '#ff5ad1',
];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutBack = (v: number) => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface FireworkRocket {
  x: number;
  y: number;
  ty: number;
  c: string;
}

interface FireworkBit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  fade: number;
  w: number;
  c: string;
  life: number;
}

export function NewYear2027ChatOverlay({ onComplete }: { onComplete: () => void }) {
  const { theme } = useTheme();
  const isLightTheme = theme === 'light';
  const isLightRef = useRef(isLightTheme);
  isLightRef.current = isLightTheme;

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const petalsCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [fading, setFading] = useState(false);
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const fadeTimerRef = useRef<number | null>(null);
  const autoDoneTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  const triggerDone = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    if (autoDoneTimerRef.current !== null) {
      window.clearTimeout(autoDoneTimerRef.current);
      autoDoneTimerRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    window.dispatchEvent(new Event(SPLASH_EVENT));
    forwardDoneToNativeBridge();
    setFading(true);

    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      onCompleteRef.current();
    }, FADE_DURATION_MS);
  }, []);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      triggerDone();
      return;
    }

    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    const petalsCanvas = petalsCanvasRef.current;
    if (!glCanvas || !fxCanvas || !petalsCanvas) {
      triggerDone();
      return;
    }

    const gl = glCanvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
    });
    const fxCtx = fxCanvas.getContext('2d');
    const petalsCtx = petalsCanvas.getContext('2d');
    if (!gl || !fxCtx || !petalsCtx) {
      triggerDone();
      return;
    }

    let rafId = 0;
    let disposed = false;

    const mask = makeCanvas(654, 1440);
    const maskCtx = mask.getContext('2d');
    if (!maskCtx) {
      triggerDone();
      return;
    }

    // Compile WebGL program
    const program = gl.createProgram();
    if (!program) {
      triggerDone();
      return;
    }
    const createdShaders: WebGLShader[] = [];
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, FS],
    ] as const) {
      const sh = gl.createShader(type);
      if (!sh) {
        triggerDone();
        return;
      }
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(program, sh);
      createdShaders.push(sh);
    }
    gl.linkProgram(program);
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const maskTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'M'), 0);

    const fitU = gl.getUniformLocation(program, 'fit');
    const timeU = gl.getUniformLocation(program, 'time');
    const isLightU = gl.getUniformLocation(program, 'isLight');

    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const sprites: Record<string, HTMLCanvasElement> = {};
    const buildSprites = () => {
      for (const ch of ['2', '0', '7']) {
        sprites[ch] = buildDome((g) => {
          g.font = '600 280px Fredoka, "Arial Rounded MT Bold", sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineWidth = 28;
          g.strokeText(ch, 180, 190);
          g.fillText(ch, 180, 190);
        });
      }
      sprites.s = buildDome((g) => {
        g.beginPath();
        g.moveTo(180, 10);
        (
          [
            [300, 180],
            [180, 350],
            [60, 180],
            [180, 10],
          ] as Array<[number, number]>
        ).forEach((pt) => g.quadraticCurveTo(180, 180, pt[0], pt[1]));
        g.fill();
      });
    };

    const petals = Array.from({ length: 12 }, (_, i) => ({
      x: (i * 263 + 60) % 872,
      y: i * 173,
      r: 18 + Math.random() * 10,
      v: 70 + Math.random() * 50,
      p: Math.random() * 7,
    }));

    let W = 0;
    let H = 0;
    let k0 = 1;
    let ox = 0;
    let oy = 0;
    let t0 = performance.now();
    let last = t0;
    let nextRocketTime = 0;
    let rockets: FireworkRocket[] = [];
    let bits: FireworkBit[] = [];

    const fitScreen = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2.5);
      W = glCanvas.width = fxCanvas.width = petalsCanvas.width = Math.max(1, Math.floor(window.innerWidth * d));
      H = glCanvas.height = fxCanvas.height = petalsCanvas.height = Math.max(1, Math.floor(window.innerHeight * d));
      gl.viewport(0, 0, W, H);
      k0 = Math.min(W / 872, H / 1920);
      ox = (W - 872 * k0) / 2;
      oy = (H - 1920 * k0) / 2;
      gl.uniform4f(fitU, ox / W, oy / H, (872 * k0) / W, (1920 * k0) / H);
    };

    const putSprite = (img: HTMLCanvasElement, px: number, py: number, s: number, rot: number) => {
      if (s <= 0) return;
      maskCtx.save();
      maskCtx.translate(px * 0.75, py * 0.75);
      maskCtx.rotate(rot);
      maskCtx.drawImage(img, -s * 0.375, -s * 0.375, s * 0.75, s * 0.75);
      maskCtx.restore();
    };

    const spawnRocket = () => {
      rockets.push({
        x: rand(100, 770),
        y: 1920,
        ty: rand(260, 920),
        c: FIREWORK_COLORS[rand(0, FIREWORK_COLORS.length) | 0],
      });
    };

    const explodeRocket = (r: FireworkRocket) => {
      const type = rand(0, 3) | 0;
      const c2 = FIREWORK_COLORS[rand(0, FIREWORK_COLORS.length) | 0];
      const R = rand(20, 30);
      for (let i = 0; i < 210; i++) {
        const a = rand(0, Math.PI * 2);
        let v = R * Math.sqrt(Math.random());
        let c = i < 105 ? c2 : r.c;
        const g = 0.22;
        let fade = rand(0.01, 0.017);
        if (type === 1) {
          v = (i % 3 ? R : R * 0.55) * rand(0.94, 1.04);
          c = i % 3 ? r.c : c2;
        }
        if (type === 2) {
          v *= 0.8;
          c = i % 5 ? '#ffc54d' : r.c;
          fade = rand(0.009, 0.015);
        }
        bits.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          g,
          fade,
          w: rand(3, 7),
          c: i % 11 ? c : isLightRef.current ? '#ff7a18' : '#ffffff',
          life: 1,
        });
      }
    };

    const renderPetals = (t: number) => {
      petalsCtx.setTransform(1, 0, 0, 1, 0, 0);
      petalsCtx.clearRect(0, 0, W, H);
      petalsCtx.setTransform(k0, 0, 0, k0, ox, oy);
      petals.forEach((o) => {
        const r = o.r * 1.1;
        petalsCtx.save();
        petalsCtx.translate(
          o.x + Math.sin(t * 0.9 + o.p) * 35,
          ((o.y + t * o.v) % 2080) - 80
        );
        petalsCtx.rotate(o.p + Math.sin(t * 0.7 + o.p) * 0.3);
        petalsCtx.scale(0.75, 1.1);
        const grad = petalsCtx.createLinearGradient(0, r, 0, -r);
        grad.addColorStop(0, '#f0558a');
        grad.addColorStop(0.5, '#ff9dbd');
        grad.addColorStop(1, '#ffdce8');
        petalsCtx.fillStyle = grad;
        petalsCtx.beginPath();
        petalsCtx.moveTo(0, r);
        petalsCtx.bezierCurveTo(-r * 1.05, r * 0.2, -r * 0.85, -r * 1.1, -r * 0.18, -r * 0.9);
        petalsCtx.lineTo(0, -r * 0.7);
        petalsCtx.lineTo(r * 0.18, -r * 0.9);
        petalsCtx.bezierCurveTo(r * 0.85, -r * 1.1, r * 1.05, r * 0.2, 0, r);
        petalsCtx.fill();
        petalsCtx.restore();
      });
    };

    const frame = (now: number) => {
      if (disposed) return;
      const t = (now - t0) / 1000;
      const dt = Math.min(3, (now - last) / 16.7 || 1);
      last = now;

      maskCtx.clearRect(0, 0, 654, 1440);
      POS.forEach(([px, py, rot], i) => {
        const p = clamp01((t - 0.3 - i * 0.38) / 0.5);
        if (!p) return;
        const ch = '2027'[i];
        const img = sprites[ch];
        if (!img) return;
        putSprite(
          img,
          px,
          py + Math.sin(t * 3 + i * 1.3) * 9,
          375 * easeOutBack(p),
          rot + (1 - p) * (i - 1.5) * 0.6
        );
      });

      const s = easeOutBack(clamp01((t - 1.85) / 0.4));
      const q = Math.sin(t * 6) * 0.12;
      if (sprites.s && s > 0) {
        putSprite(sprites.s, 120, 975, 200 * s * (1 + q), t * 0.5);
        putSprite(sprites.s, 590, 750, 170 * s * (1 - q), -t * 0.6);
        putSprite(sprites.s, 755, 990, 150 * s * (1 + q), t * 0.7);
      }

      if (t > 1.8 && t < 8.4 && t > nextRocketTime) {
        spawnRocket();
        if (Math.random() < 0.45) spawnRocket();
        nextRocketTime = t + 0.35;
      }

      // Render transparent liquid-glass 2027 digits
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(timeU, t);
      gl.uniform1f(isLightU, isLightRef.current ? 1.0 : 0.0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Fade previous firework trails cleanly while staying 100% transparent
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.globalCompositeOperation = 'destination-out';
      fxCtx.fillStyle = 'rgba(0,0,0,0.24)';
      fxCtx.fillRect(0, 0, W, H);
      fxCtx.setTransform(k0, 0, 0, k0, ox, oy);
      fxCtx.globalCompositeOperation = isLightRef.current ? 'source-over' : 'lighter';
      fxCtx.lineCap = 'round';

      const drawTrail = (
        o: { x: number; y: number; vx?: number; vy?: number },
        len: number,
        col: string,
        w: number,
        al: number
      ) => {
        fxCtx.globalAlpha = al;
        fxCtx.strokeStyle = col;
        fxCtx.lineWidth = w;
        fxCtx.beginPath();
        fxCtx.moveTo(o.x, o.y);
        fxCtx.lineTo(o.x - (o.vx || 0) * len, o.y - (o.vy ?? -26) * len);
        fxCtx.stroke();
      };

      rockets = rockets.filter((r) => {
        r.y -= 38 * dt;
        drawTrail(r, 4, r.c, 9, 1);
        if (r.y > r.ty) return true;
        explodeRocket(r);
        return false;
      });

      bits = bits.filter((b) => {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= 0.93 ** dt;
        b.vy = b.vy * 0.93 ** dt + b.g * dt * 0.4;
        b.life -= b.fade * dt;
        if (b.life <= 0) return false;
        const al = clamp01(b.life * 1.5) * (b.life < 0.4 && Math.random() < 0.4 ? 0.18 : 1);
        drawTrail(b, 1.6, b.c, b.w * 3, al * (isLightRef.current ? 0.1 : 0.16));
        drawTrail(b, 1.6, b.c, b.w * (0.4 + b.life * 0.6), al);
        return true;
      });

      // Gentle sparkle dust
      fxCtx.fillStyle = isLightRef.current ? '#ff9f1c' : '#fff';
      for (let i = 0; i < 32; i++) {
        fxCtx.globalAlpha = Math.max(0, Math.sin(t * 3 + i * 2)) * 0.72;
        fxCtx.beginPath();
        fxCtx.arc((i * 211) % 872, (i * 397 + t * 60) % 1920, 2 + (i % 3), 0, Math.PI * 2);
        fxCtx.fill();
      }

      // Carve behind the liquid-glass 2027 digits so they stay crisp over fireworks
      fxCtx.globalCompositeOperation = 'destination-out';
      fxCtx.globalAlpha = 1;
      fxCtx.drawImage(mask, 0, 0, 872, 1920);
      fxCtx.globalCompositeOperation = 'source-over';

      renderPetals(t);
      rafId = requestAnimationFrame(frame);
    };

    const startAnimation = () => {
      if (disposed) return;
      buildSprites();
      fitScreen();
      t0 = last = performance.now();
      rafId = requestAnimationFrame(frame);
      autoDoneTimerRef.current = window.setTimeout(triggerDone, PLAY_DURATION_MS);
    };

    const onResize = () => {
      if (!disposed) fitScreen();
    };
    window.addEventListener('resize', onResize);

    // Safety fallback so overlay can never linger
    fallbackTimerRef.current = window.setTimeout(triggerDone, FALLBACK_TIMEOUT_MS);

    const fontLoad = document.fonts?.load
      ? Promise.race([
          document.fonts.load('600 280px Fredoka'),
          new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
        ])
      : Promise.resolve();

    void fontLoad.then(startAnimation, startAnimation);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      if (autoDoneTimerRef.current !== null) {
        window.clearTimeout(autoDoneTimerRef.current);
        autoDoneTimerRef.current = null;
      }
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      try {
        if (maskTex) gl.deleteTexture(maskTex);
        if (buf) gl.deleteBuffer(buf);
        createdShaders.forEach((s) => gl.deleteShader(s));
        gl.deleteProgram(program);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [triggerDone]);

  return (
    <div
      className={`fixed inset-0 z-[2147482000] bg-transparent transition-opacity duration-[400ms] ease-out cursor-pointer touch-manipulation ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      onClick={triggerDone}
      role="button"
      tabIndex={0}
      aria-label="Hiệu ứng 2027 kính lỏng và pháo hoa, chạm để bỏ qua"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          e.preventDefault();
          triggerDone();
        }
      }}
    >
      <canvas
        ref={fxCanvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />
      <canvas
        ref={glCanvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />
      <canvas
        ref={petalsCanvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
}
