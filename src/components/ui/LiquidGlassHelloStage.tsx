import React, { useEffect, useRef, useState } from 'react';

interface WordEntry {
  w: number;
  paths: string[];
}

const WORDS_SPEC: WordEntry[] = [
  {
    w: 450,
    paths: [
      'M20.0 170.0C50.0 150.0 90.0 90.0 90.0 60.0C90.0 35.0 69.6 34.9 66.0 65.0C60.7 109.9 56.7 155.0 52.0 200.0C60.0 160.0 80.0 130.1 100.0 132.0C122.0 134.1 104.9 175.0 108.0 190.0C110.9 204.0 127.5 199.4 142.0 188.0C159.4 174.3 189.9 160.0 188.0 143.0C185.9 125.0 154.7 129.9 150.0 160.0C144.6 194.9 170.2 210.3 200.0 188.0C230.2 165.3 271.0 89.8 265.0 55.0C260.7 29.9 238.2 50.0 232.0 110.0C224.2 185.0 225.0 201.8 245.0 200.0C258.0 198.9 267.8 191.8 278.0 180.0C304.4 149.5 340.5 84.9 335.0 55.0C330.4 29.9 308.2 50.0 302.0 110.0C294.2 185.0 297.0 201.8 317.0 200.0C330.0 198.9 342.0 190.9 348.0 175.0C358.8 146.2 372.0 130.0 388.0 132.0C412.0 135.0 412.2 196.3 378.0 201.0C348.1 205.1 345.0 150.0 378.0 135.0C385.0 150.0 405.0 160.0 430.0 150.0',
    ],
  },
  {
    w: 690,
    paths: [
      'M20.0 150.0C30.0 130.0 48.9 128.4 58.0 150.0C63.1 161.9 69.7 173.2 75.0 185.0C82.5 201.8 98.3 202.2 112.0 185.0C122.2 172.2 130.0 155.0 137.0 135.0C130.0 165.0 122.0 200.0 142.0 200.0C152.0 200.0 162.3 188.1 170.0 170.0C176.3 155.1 180.0 145.0 186.0 134.0C182.3 156.0 178.7 178.0 175.0 200.0C185.0 160.0 205.1 129.6 222.0 133.0C240.1 136.6 218.0 200.0 238.0 200.0C248.0 200.0 258.0 190.0 265.0 178.0',
      'M112.0 132.0C90.0 140.0 55.0 195.0 25.0 200.0',
      'M145 105L146 107',
      'M378.0 148.0C375.0 125.0 334.4 129.8 325.0 165.0C314.3 204.8 356.2 211.3 385.0 185.0C411.1 161.2 450.2 90.0 448.0 60.0C446.2 35.0 426.0 40.0 422.0 70.0C416.3 113.3 410.7 156.7 405.0 200.0C413.0 165.0 432.0 131.6 452.0 133.0C474.0 134.6 455.0 200.0 478.0 200.0C492.0 200.0 500.3 185.1 505.0 170.0C515.8 135.2 555.0 120.0 560.0 148.0C550.0 120.0 505.0 140.0 505.0 178.0C505.0 210.0 545.0 205.0 560.0 148.0C552.0 180.0 548.0 200.0 565.0 200.0C575.0 200.0 586.5 190.8 592.0 178.0C603.4 151.2 615.0 131.1 632.0 132.0C660.1 133.5 655.0 200.0 622.0 200.0C592.0 200.0 595.0 145.0 625.0 134.0C632.0 150.0 650.0 158.0 672.0 148.0',
      'M522 90L542 110',
    ],
  },
  {
    w: 655,
    paths: [
      'M20 170C50 150 90 90 90 60C90 35 68 38 64 70L50 188C60 150 85 132 100 138C122 148 108 200 78 200C58 200 68 165 100 167C122 168 135 157 145 145C155 132 165 130 175 132C200 135 200 200 165 201C135 204 135 150 165 135C175 150 195 160 215 150C225 143 232 132 238 135L228 200C238 165 262 130 278 133C296 137 270 200 292 200C310 200 335 160 345 133L325 230C318 265 290 260 295 238C302 215 350 200 378 170C388 150 400 132 420 132C448 135 445 200 410 201C380 204 380 150 410 135C420 150 440 160 458 148C465 142 470 135 472 132C465 160 455 200 478 200C498 200 515 160 522 132C515 165 505 200 525 200C545 200 562 155 568 132C570 145 590 135 602 142C598 165 585 200 605 200C615 200 625 192 635 180',
      'M352 105L353 107',
    ],
  },
  {
    w: 420,
    paths: [
      'M20 170C50 150 90 90 90 60C90 35 70 35 66 65L52 200C60 160 80 130 100 132C122 134 105 175 108 190C111 204 128 200 142 188C150 170 160 132 185 132C213 135 210 200 175 201C145 204 145 150 175 135C185 150 208 160 228 145C250 125 290 80 285 55C280 30 258 50 252 110C244 185 245 202 265 200C285 199 298 165 310 150C325 128 355 128 368 145C350 120 310 140 310 175C310 210 350 205 368 145C360 180 355 200 372 200C382 200 392 192 400 180',
    ],
  },
  {
    w: 365,
    paths: [
      'M90 148C85 125 45 130 35 165C25 205 65 210 95 185C110 170 120 150 127 133C120 165 112 200 132 200C148 200 160 170 175 150C190 128 220 128 232 145C215 120 170 140 170 175C170 210 215 205 232 145C225 180 220 200 237 200C252 200 265 175 275 158C282 142 292 132 307 132C335 135 332 200 297 201C267 204 267 150 297 135C307 150 325 158 345 148',
      'M135 105L136 107',
    ],
  },
];

const SVG_NS = 'http://www.w3.org/2000/svg';

const VS_SOURCE = 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}';
const FS_SOURCE = `precision highp float;
uniform vec2 R,C;uniform float T,A,L;uniform sampler2D M;
uniform sampler2D B;uniform vec2 F;
vec3 bg(vec2 p){return texture2D(B,(p/R-.5)*F+.5).rgb;}
float m(vec2 p){return texture2D(M,p/R).a;}
void main(){
 vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);
 float k=m(p),h=0.,sh=0.;vec2 g=vec2(0);
 for(int i=0;i<16;i++){float a=float(i)*.3927;vec2 v=vec2(cos(a),sin(a));
  float s1=m(p+v*L*.35),s2=m(p+v*L*.7),s3=m(p+v*L);
  h+=s1+s2+s3;g-=v*(s1+s2+s3);
  sh+=m(p+v*L-vec2(0,L*.8));}
 h=(h/48.);g/=16.;
 vec3 col=bg(p)*(1.-.3*A*sh/16.*(1.-k));
 if(k>0.){
  float edge=pow(1.-smoothstep(.35,1.,h),1.3);
  vec2 n=g/(length(g)+1e-4);
  vec2 off=-n*edge*L*3.2+(p-C)*-.04;
  vec3 gc=vec3(bg(p+off*1.18).r,bg(p+off).g,bg(p+off*.82).b);
  gc=mix(gc,vec3(1),.12+.1*edge);
  float l=dot(n,normalize(vec2(-.6,-.8)));
  gc+=pow(edge,1.5)*(.15+.75*pow(abs(l),3.));
  gc-=edge*(1.-abs(l))*.12;
  col=mix(col,gc,k*A);
 }
 gl_FragColor=vec4(col,1);}`;

function buildSunsetMountainCanvas(): HTMLCanvasElement {
  const o = document.createElement('canvas');
  o.width = 1000;
  o.height = 1600;
  const y = o.getContext('2d')!;
  const g = y.createLinearGradient(0, 0, 0, 1600);
  ['#1b2a6b', '#7a4fa3', '#ff7e79', '#ffd27a'].forEach((v, n) => g.addColorStop(n / 3, v));
  y.fillStyle = g;
  y.fillRect(0, 0, 1000, 1600);

  y.fillStyle = '#fff3c4';
  y.beginPath();
  y.arc(640, 870, 170, 0, Math.PI * 2);
  y.fill();

  ['#8c4a86', '#5a2f6e', '#321d52', '#160f30'].forEach((v, n) => {
    y.fillStyle = v;
    y.beginPath();
    y.moveTo(0, 1600);
    for (let a = 0; a <= 1000; a += 20) {
      y.lineTo(
        a,
        1000 + n * 140 + Math.sin(a / (110 + n * 25) + n * 2) * 75 + Math.sin(a / 47 + n) * 18
      );
    }
    y.lineTo(1000, 1600);
    y.fill();
  });
  return o;
}

export function LiquidGlassHelloStage({ onComplete }: { onComplete: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      onCompleteRef.current();
      return;
    }

    const words = WORDS_SPEC.map(({ w, paths }) => {
      const strokes = paths.map((d) => {
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', d);
        return { path: new Path2D(d), len: p.getTotalLength() };
      });
      const total = strokes.reduce((acc, s) => acc + s.len, 0);
      return { w, strokes, total, draw: 850 + w * 2.5 };
    });

    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d');
    if (!maskCtx) {
      onCompleteRef.current();
      return;
    }

    const bgCanvas = buildSunsetMountainCanvas();
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true });
    const ctx2d = gl ? null : canvas.getContext('2d');

    let rafId = 0;
    let finished = false;
    let fadeTimer: number | null = null;

    const triggerFinish = () => {
      if (finished) return;
      finished = true;
      setFadingOut(true);
      fadeTimer = window.setTimeout(() => {
        onCompleteRef.current();
      }, 480);
    };

    let S = 1;
    let wordIdx = 0;
    let t0: number | null = null;
    let downPt: [number, number] | null = null;

    // WebGL setup
    let glProgram: WebGLProgram | null = null;
    let glBuffer: WebGLBuffer | null = null;
    let maskTex: WebGLTexture | null = null;
    let bgTex: WebGLTexture | null = null;
    const uniforms: Record<string, WebGLUniformLocation | null> = {};

    const syncFit = () => {
      if (!gl || !glProgram) return;
      const a = canvas.width / Math.max(1, canvas.height);
      const b = bgCanvas.width / Math.max(1, bgCanvas.height);
      gl.uniform2f(uniforms.F, Math.min(1, a / b), Math.min(1, b / a));
    };

    if (gl) {
      glProgram = gl.createProgram();
      if (glProgram) {
        const compiledShaders: WebGLShader[] = [];
        for (const [type, src] of [
          [gl.VERTEX_SHADER, VS_SOURCE],
          [gl.FRAGMENT_SHADER, FS_SOURCE],
        ] as const) {
          const sh = gl.createShader(type);
          if (!sh) continue;
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          gl.attachShader(glProgram, sh);
          compiledShaders.push(sh);
        }
        gl.linkProgram(glProgram);
        gl.useProgram(glProgram);
        compiledShaders.forEach((sh) => gl.deleteShader(sh));

        glBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, glBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        maskTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

        bgTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, bgTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgCanvas);

        for (const name of ['R', 'C', 'T', 'A', 'L', 'B', 'F', 'M']) {
          uniforms[name] = gl.getUniformLocation(glProgram, name);
        }
        gl.uniform1i(uniforms.M, 0);
        gl.uniform1i(uniforms.B, 1);
        gl.activeTexture(gl.TEXTURE0);
      }
    }

    const handleResize = () => {
      S = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = maskCanvas.width = Math.max(1, Math.round(window.innerWidth * S));
      canvas.height = maskCanvas.height = Math.max(1, Math.round(window.innerHeight * S));
      if (gl) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        syncFit();
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    const onPointerDown = (e: PointerEvent) => {
      if (finished) return;
      downPt = [e.clientX, e.clientY];
    };

    const onPointerUp = (e: PointerEvent) => {
      if (finished) return;
      if (downPt && Math.hypot(e.clientX - downPt[0], e.clientY - downPt[1]) < 12) {
        if (wordIdx >= words.length - 1) {
          triggerFinish();
        } else {
          wordIdx += 1;
          t0 = null;
        }
      }
      downPt = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const HOLD_FADE_MS = 1850;

    const frame = (now: number) => {
      if (t0 === null) t0 = now;
      let w = words[wordIdx];
      let t = now - t0;

      if (t > w.draw + HOLD_FADE_MS) {
        if (wordIdx >= words.length - 1) {
          triggerFinish();
          return;
        }
        wordIdx += 1;
        w = words[wordIdx];
        t0 = now;
        t = 0;
      }

      const sc = Math.min((canvas.width * 0.9) / w.w, (canvas.height * 0.3) / 240, 1.3 * S);
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const k = Math.min(1, t / w.draw);
      let done = (k * 0.55 + (0.5 - Math.cos(Math.PI * k) / 2) * 0.45) * w.total;

      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
      maskCtx.setTransform(sc, 0, 0, sc, cx - (w.w * sc) / 2, cy - 140 * sc);
      maskCtx.lineWidth = 24;
      maskCtx.lineCap = 'round';
      maskCtx.lineJoin = 'round';
      maskCtx.strokeStyle = '#fff';
      for (const s of w.strokes) {
        if (done > 0) {
          maskCtx.setLineDash([Math.min(done, s.len), s.len + 40]);
          maskCtx.stroke(s.path);
        }
        done -= s.len;
      }

      const f = Math.max(0, Math.min(1, (t - w.draw - (HOLD_FADE_MS - 700)) / 700));
      const alpha = 1 - f * f * (3 - 2 * f);

      if (gl && glProgram) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
        gl.uniform2f(uniforms.R, canvas.width, canvas.height);
        gl.uniform2f(uniforms.C, cx, cy);
        gl.uniform1f(uniforms.T, now / 1000);
        gl.uniform1f(uniforms.L, 12 * sc);
        gl.uniform1f(uniforms.A, alpha);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (ctx2d) {
        // 2D fallback if WebGL is unavailable
        const scale = Math.max(
          canvas.width / bgCanvas.width,
          canvas.height / bgCanvas.height
        );
        const dw = bgCanvas.width * scale;
        const dh = bgCanvas.height * scale;
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        ctx2d.drawImage(bgCanvas, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        ctx2d.save();
        ctx2d.globalAlpha = Math.max(0, Math.min(1, alpha * 0.88));
        ctx2d.shadowColor = 'rgba(255,255,255,0.6)';
        ctx2d.shadowBlur = 12;
        ctx2d.drawImage(maskCanvas, 0, 0);
        ctx2d.restore();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      if (gl) {
        if (maskTex) gl.deleteTexture(maskTex);
        if (bgTex) gl.deleteTexture(bgTex);
        if (glBuffer) gl.deleteBuffer(glBuffer);
        if (glProgram) gl.deleteProgram(glProgram);
      }
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[99997] bg-[#123] select-none transition-opacity duration-500 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="hello, xin chào, bonjour, hola, ciao"
        className="block w-full h-full touch-none"
      />
    </div>
  );
}
