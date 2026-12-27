import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { DOCK_FRAGMENT_SHADER, DOCK_VERTEX_SHADER } from '@/src/lib/liquidGlass/dockShader';
import {
  captureBottomDockStrip,
  captureElementBackdropStrip,
  getLatestCapturedStrip,
  requestStripCapture,
  resetBottomDockStripCanvas,
  subscribeBackdropStrip,
  type CapturedStrip,
} from '@/src/lib/liquidGlass/backdropStripCapture';

export interface DockOpticsUniforms {
  lensCenterX: number;
  lensWidth: number;
  lensHeight: number;
  lensActive: number;
  restX: number;
  restWidth: number;
  restHeight: number;
  showRest: boolean;
  velocity: number;
}

export interface DockWebGLSurfaceHandle {
  syncOptics: (optics: DockOpticsUniforms) => void;
}

interface DockWebGLSurfaceProps {
  isDark: boolean;
  paddingPx?: number;
  triggerKey?: string;
  captureMode?: 'bottom-dock' | 'element';
  excludeSelector?: string;
  onWebGLReadyChange?: (ready: boolean) => void;
  className?: string;
}

interface GlResources {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  texture: WebGLTexture;
  uniforms: {
    uBgTex: WebGLUniformLocation | null;
    uCanvasSize: WebGLUniformLocation | null;
    uCanvasViewport: WebGLUniformLocation | null;
    uStripRect: WebGLUniformLocation | null;
    uDockRect: WebGLUniformLocation | null;
    uLensCenter: WebGLUniformLocation | null;
    uLensSize: WebGLUniformLocation | null;
    uLensActive: WebGLUniformLocation | null;
    uRestX: WebGLUniformLocation | null;
    uRestSize: WebGLUniformLocation | null;
    uShowRest: WebGLUniformLocation | null;
    uVelocity: WebGLUniformLocation | null;
    uLightMode: WebGLUniformLocation | null;
    uElevation: WebGLUniformLocation | null;
    uRefraction: WebGLUniformLocation | null;
    uBlur: WebGLUniformLocation | null;
    uTransparency: WebGLUniformLocation | null;
  };
}

// Exact optical preset tuned in the Liquid Glass Dock prototype
const OPTICAL_PRESET = {
  elevation: 0.68,
  refraction: 0.90,
  blur: 0.35,
  transparency: 0.80,
};

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('[TAMI Dock WebGL] Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const DockWebGLSurface = forwardRef<DockWebGLSurfaceHandle, DockWebGLSurfaceProps>(
  function DockWebGLSurface(
    {
      isDark,
      paddingPx = 44,
      triggerKey,
      captureMode = 'bottom-dock',
      excludeSelector = '.tami-webgl-switcher-shell',
      onWebGLReadyChange,
      className = '',
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const glResRef = useRef<GlResources | null>(null);
    const localCaptureCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const lastElementCaptureRef = useRef<{ ts: number; strip: CapturedStrip | null }>({
      ts: 0,
      strip: null,
    });
    const uploadedVersionRef = useRef<number>(-1);
    const hasConfirmedDrawRef = useRef(false);
    const renderScheduledRef = useRef(false);

    const opticsRef = useRef<DockOpticsUniforms>({
      lensCenterX: 48,
      lensWidth: 84,
      lensHeight: 48,
      lensActive: 0,
      restX: 48,
      restWidth: 84,
      restHeight: 48,
      showRest: true,
      velocity: 0,
    });

    const propsRef = useRef({ isDark, paddingPx, captureMode, excludeSelector });
    propsRef.current = { isDark, paddingPx, captureMode, excludeSelector };

    const onReadyRef = useRef(onWebGLReadyChange);
    onReadyRef.current = onWebGLReadyChange;

    const drawFrame = useCallback((overrideOptics?: DockOpticsUniforms) => {
      try {
        const canvas = canvasRef.current;
        const res = glResRef.current;
        if (!canvas || !res || document.visibilityState === 'hidden') return;

        const { gl, program, texture, uniforms } = res;
        if (gl.isContextLost()) {
          glResRef.current = null;
          onReadyRef.current?.(false);
          return;
        }

        const rect = canvas.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return;

        const cssW = Math.max(4, canvas.offsetWidth || rect.width);
        const cssH = Math.max(4, canvas.offsetHeight || rect.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const targetW = Math.max(4, Math.round(cssW * dpr));
        const targetH = Math.max(4, Math.round(cssH * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          gl.viewport(0, 0, targetW, targetH);
        }

        const {
          isDark: darkMode,
          paddingPx: pad,
          captureMode: mode,
          excludeSelector: exclSel,
        } = propsRef.current;

        let captured: CapturedStrip | null = null;
        if (mode === 'element') {
          const now = performance.now();
          const cached = lastElementCaptureRef.current;
          if (cached.strip && now - cached.ts < 140) {
            captured = cached.strip;
          } else {
            const shellEl =
              (canvas.closest(exclSel) as HTMLElement | null) ??
              canvas.parentElement?.parentElement ??
              canvas;
            if (!localCaptureCanvasRef.current) {
              localCaptureCanvasRef.current = document.createElement('canvas');
            }
            captured = captureElementBackdropStrip(shellEl, localCaptureCanvasRef.current, exclSel);
            if (captured) {
              lastElementCaptureRef.current = { ts: now, strip: captured };
            }
          }
        } else {
          captured = getLatestCapturedStrip() ?? captureBottomDockStrip();
        }

        if (!captured || captured.canvas.width < 2 || captured.canvas.height < 2) {
          requestStripCapture(0);
          return;
        }

        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);

        if (mode === 'element' || uploadedVersionRef.current !== captured.version) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            captured.canvas
          );
          uploadedVersionRef.current = captured.version;
        }

        const o = overrideOptics ?? opticsRef.current;
        const dockW = Math.max(40, cssW - pad * 2);
        const dockH = Math.max(24, cssH - pad * 2);
        const strip = captured.rect;

        gl.uniform1i(uniforms.uBgTex, 0);
        gl.uniform2f(uniforms.uCanvasSize, cssW, cssH);
        gl.uniform4f(uniforms.uCanvasViewport, rect.left, rect.top, rect.width, rect.height);
        gl.uniform4f(uniforms.uStripRect, strip.left, strip.top, strip.width, strip.height);
        gl.uniform4f(uniforms.uDockRect, pad, pad, dockW, dockH);

        gl.uniform2f(uniforms.uLensCenter, pad + o.lensCenterX, pad + dockH * 0.5);
        gl.uniform2f(uniforms.uLensSize, Math.max(12, o.lensWidth), Math.max(12, o.lensHeight));
        gl.uniform1f(uniforms.uLensActive, o.lensActive);
        gl.uniform1f(uniforms.uRestX, pad + o.restX);
        gl.uniform2f(uniforms.uRestSize, Math.max(12, o.restWidth), Math.max(12, o.restHeight));
        gl.uniform1f(uniforms.uShowRest, o.showRest ? 1.0 : 0.0);
        gl.uniform1f(uniforms.uVelocity, o.velocity);

        gl.uniform1f(uniforms.uLightMode, darkMode ? 0.0 : 1.0);
        gl.uniform1f(uniforms.uElevation, OPTICAL_PRESET.elevation);
        gl.uniform1f(uniforms.uRefraction, OPTICAL_PRESET.refraction);
        gl.uniform1f(uniforms.uBlur, OPTICAL_PRESET.blur);
        gl.uniform1f(uniforms.uTransparency, OPTICAL_PRESET.transparency);

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        if (!hasConfirmedDrawRef.current) {
          if (gl.isContextLost()) {
            glResRef.current = null;
            onReadyRef.current?.(false);
            return;
          }
          const errCode = gl.getError();
          if (errCode !== gl.NO_ERROR) {
            console.error('[TAMI Dock WebGL] Initial GL error:', errCode);
            glResRef.current = null;
            onReadyRef.current?.(false);
            return;
          }
          hasConfirmedDrawRef.current = true;
          onReadyRef.current?.(true);
        }
      } catch (err) {
        console.error('[TAMI Dock WebGL] drawFrame error:', err);
        if (propsRef.current.captureMode === 'element') {
          localCaptureCanvasRef.current = null;
          lastElementCaptureRef.current = { ts: 0, strip: null };
        } else {
          resetBottomDockStripCanvas();
        }
        uploadedVersionRef.current = -1;
        hasConfirmedDrawRef.current = false;
        glResRef.current = null;
        onReadyRef.current?.(false);
      }
    }, []);

    const scheduleDraw = useCallback(() => {
      if (renderScheduledRef.current || document.visibilityState === 'hidden') return;
      renderScheduledRef.current = true;
      window.requestAnimationFrame(() => {
        renderScheduledRef.current = false;
        drawFrame();
      });
    }, [drawFrame]);

    useImperativeHandle(
      ref,
      () => ({
        syncOptics(nextOptics: DockOpticsUniforms) {
          opticsRef.current = nextOptics;
          drawFrame(nextOptics);
        },
      }),
      [drawFrame]
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const initWebGL = () => {
        try {
          const gl = (canvas.getContext('webgl', {
            alpha: true,
            antialias: true,
            premultipliedAlpha: true,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: true,
          }) ||
            canvas.getContext('experimental-webgl', {
              alpha: true,
              antialias: true,
              premultipliedAlpha: true,
              preserveDrawingBuffer: true,
            })) as WebGLRenderingContext | null;

          if (!gl) {
            onReadyRef.current?.(false);
            return false;
          }

          const vShader = compileShader(gl, gl.VERTEX_SHADER, DOCK_VERTEX_SHADER);
          const fShader = compileShader(gl, gl.FRAGMENT_SHADER, DOCK_FRAGMENT_SHADER);
          if (!vShader || !fShader) {
            onReadyRef.current?.(false);
            return false;
          }

          const program = gl.createProgram();
          if (!program) {
            onReadyRef.current?.(false);
            return false;
          }
          gl.attachShader(program, vShader);
          gl.attachShader(program, fShader);
          gl.linkProgram(program);

          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('[TAMI Dock WebGL] Program link error:', gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            onReadyRef.current?.(false);
            return false;
          }

          const quadBuffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW
          );

          const posLoc = gl.getAttribLocation(program, 'aPosition');
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

          const texture = gl.createTexture();
          if (!texture) {
            onReadyRef.current?.(false);
            return false;
          }
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

          glResRef.current = {
            gl,
            program,
            texture,
            uniforms: {
              uBgTex: gl.getUniformLocation(program, 'uBgTex'),
              uCanvasSize: gl.getUniformLocation(program, 'uCanvasSize'),
              uCanvasViewport: gl.getUniformLocation(program, 'uCanvasViewport'),
              uStripRect: gl.getUniformLocation(program, 'uStripRect'),
              uDockRect: gl.getUniformLocation(program, 'uDockRect'),
              uLensCenter: gl.getUniformLocation(program, 'uLensCenter'),
              uLensSize: gl.getUniformLocation(program, 'uLensSize'),
              uLensActive: gl.getUniformLocation(program, 'uLensActive'),
              uRestX: gl.getUniformLocation(program, 'uRestX'),
              uRestSize: gl.getUniformLocation(program, 'uRestSize'),
              uShowRest: gl.getUniformLocation(program, 'uShowRest'),
              uVelocity: gl.getUniformLocation(program, 'uVelocity'),
              uLightMode: gl.getUniformLocation(program, 'uLightMode'),
              uElevation: gl.getUniformLocation(program, 'uElevation'),
              uRefraction: gl.getUniformLocation(program, 'uRefraction'),
              uBlur: gl.getUniformLocation(program, 'uBlur'),
              uTransparency: gl.getUniformLocation(program, 'uTransparency'),
            },
          };

          uploadedVersionRef.current = -1;
          hasConfirmedDrawRef.current = false;
          return true;
        } catch {
          glResRef.current = null;
          hasConfirmedDrawRef.current = false;
          onReadyRef.current?.(false);
          return false;
        }
      };

      const ok = initWebGL();
      if (!ok) return;

      const unsubscribe =
        captureMode === 'bottom-dock'
          ? subscribeBackdropStrip(() => {
              scheduleDraw();
            })
          : () => {};

      const resizeObserver = new ResizeObserver(() => {
        if (propsRef.current.captureMode === 'bottom-dock') {
          requestStripCapture(16);
        }
        drawFrame();
      });
      resizeObserver.observe(canvas);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        glResRef.current = null;
        hasConfirmedDrawRef.current = false;
        onReadyRef.current?.(false);
      };

      const handleContextRestored = () => {
        if (initWebGL()) {
          if (propsRef.current.captureMode === 'bottom-dock') {
            requestStripCapture(0);
          }
          scheduleDraw();
        }
      };

      canvas.addEventListener('webglcontextlost', handleContextLost);
      canvas.addEventListener('webglcontextrestored', handleContextRestored);

      scheduleDraw();

      return () => {
        unsubscribe();
        resizeObserver.disconnect();
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);
        if (glResRef.current) {
          const { gl, program, texture } = glResRef.current;
          try {
            if (!gl.isContextLost()) {
              gl.deleteTexture(texture);
              gl.deleteProgram(program);
            }
          } catch {
            // Ignore WebGL cleanup errors
          }
          glResRef.current = null;
        }
      };
    }, [captureMode, drawFrame, scheduleDraw]);

    useEffect(() => {
      requestStripCapture(0);
      scheduleDraw();
    }, [isDark, triggerKey, paddingPx, scheduleDraw]);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`dock-webgl-canvas ${className}`}
      />
    );
  }
);
