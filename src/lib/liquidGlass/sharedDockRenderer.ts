import { DOCK_FRAGMENT_SHADER, DOCK_VERTEX_SHADER } from '@/src/lib/liquidGlass/dockShader';
import type { StripMetrics } from '@/src/lib/liquidGlass/backdropStripCapture';

export interface DockRenderParams {
  textureKey: object;
  bgCanvas: HTMLCanvasElement;
  bgVersion: number;
  forceUpload?: boolean;
  cssW: number;
  cssH: number;
  targetW: number;
  targetH: number;
  viewportRect: { left: number; top: number; width: number; height: number };
  stripRect: StripMetrics;
  pad: number;
  lensCenterX: number;
  lensWidth: number;
  lensHeight: number;
  lensActive: number;
  restX: number;
  restWidth: number;
  restHeight: number;
  showRest: boolean;
  velocity: number;
  isDark: boolean;
}

const OPTICAL_PRESET = {
  elevation: 0.68,
  refraction: 0.92,
  blur: 0.34,
  transparency: 0.80,
};

interface SharedGlState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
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
  textures: WeakMap<object, { texture: WebGLTexture; version: number; hasData: boolean }>;
  generation: number;
}

let sharedState: SharedGlState | null = null;
let sharedUnavailable = false;
let currentGeneration = 0;
const readyListeners = new Set<(ready: boolean) => void>();

function notifyReady(ready: boolean) {
  readyListeners.forEach((fn) => fn(ready));
}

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
    console.error('[TAMI Shared Dock WebGL] Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function ensureSharedState(): SharedGlState | null {
  if (typeof document === 'undefined') return null;

  if (sharedState && !sharedState.gl.isContextLost()) {
    return sharedState;
  }

  if (sharedUnavailable) {
    return null;
  }

  // Re-create only once per loss event; if browser truly has no WebGL, fall back cleanly
  const canvas = sharedState?.canvas ?? document.createElement('canvas');
  if (!sharedState) {
    canvas.width = 512;
    canvas.height = 192;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      sharedState = null;
      notifyReady(false);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      sharedUnavailable = false;
      sharedState = null;
      if (ensureSharedState()) {
        notifyReady(true);
      }
    });
  }

  try {
    const gl = (canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    }) ||
      canvas.getContext('experimental-webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
      })) as WebGLRenderingContext | null;

    if (!gl || gl.isContextLost()) {
      sharedUnavailable = true;
      notifyReady(false);
      return null;
    }

    const vShader = compileShader(gl, gl.VERTEX_SHADER, DOCK_VERTEX_SHADER);
    const fShader = compileShader(gl, gl.FRAGMENT_SHADER, DOCK_FRAGMENT_SHADER);
    if (!vShader || !fShader) {
      sharedUnavailable = true;
      notifyReady(false);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      sharedUnavailable = true;
      notifyReady(false);
      return null;
    }

    gl.attachShader(program, vShader);
    gl.attachShader(program, fShader);
    gl.linkProgram(program);
    gl.deleteShader(vShader);
    gl.deleteShader(fShader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('[TAMI Shared Dock WebGL] Program link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      sharedUnavailable = true;
      notifyReady(false);
      return null;
    }

    const buffer = gl.createBuffer();
    if (!buffer) {
      gl.deleteProgram(program);
      sharedUnavailable = true;
      notifyReady(false);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.SCISSOR_TEST);

    currentGeneration += 1;
    sharedState = {
      canvas,
      gl,
      program,
      buffer,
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
      textures: new WeakMap(),
      generation: currentGeneration,
    };

    return sharedState;
  } catch {
    sharedUnavailable = true;
    notifyReady(false);
    return null;
  }
}

export function isSharedWebGLAvailable(): boolean {
  return ensureSharedState() !== null;
}

export function subscribeSharedWebGLReady(listener: (ready: boolean) => void): () => void {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export function releaseSharedDockTexture(textureKey: object) {
  const state = sharedState;
  if (!state || state.gl.isContextLost()) return;
  const entry = state.textures.get(textureKey);
  if (entry) {
    try {
      state.gl.deleteTexture(entry.texture);
    } catch {
      // Ignore cleanup errors
    }
    state.textures.delete(textureKey);
  }
}

export function renderSharedDockToCanvas(
  targetCanvas: HTMLCanvasElement,
  params: DockRenderParams
): boolean {
  const state = ensureSharedState();
  if (!state) return false;

  const { gl, program, uniforms, canvas: sharedCanvas } = state;
  const { targetW, targetH } = params;
  if (targetW < 4 || targetH < 4) return true;

  // Grow shared offscreen surface only when needed (zero allocation thrash)
  const neededW = Math.max(sharedCanvas.width, targetW);
  const neededH = Math.max(sharedCanvas.height, targetH);
  if (sharedCanvas.width !== neededW || sharedCanvas.height !== neededH) {
    sharedCanvas.width = neededW;
    sharedCanvas.height = neededH;
  }

  if (targetCanvas.width !== targetW || targetCanvas.height !== targetH) {
    targetCanvas.width = targetW;
    targetCanvas.height = targetH;
  }

  const ctx2d = targetCanvas.getContext('2d', { alpha: true });
  if (!ctx2d) return false;

  try {
    let texEntry = state.textures.get(params.textureKey);
    if (!texEntry) {
      const texture = gl.createTexture();
      if (!texture) return false;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      texEntry = { texture, version: -1, hasData: false };
      state.textures.set(params.textureKey, texEntry);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, texEntry.texture);
    }

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texEntry.texture);

    if (!texEntry.hasData || params.forceUpload || texEntry.version !== params.bgVersion) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        params.bgCanvas
      );
      texEntry.version = params.bgVersion;
      texEntry.hasData = true;
    }

    const dockW = Math.max(40, params.cssW - params.pad * 2);
    const dockH = Math.max(24, params.cssH - params.pad * 2);

    gl.viewport(0, 0, targetW, targetH);
    gl.scissor(0, 0, targetW, targetH);

    gl.uniform1i(uniforms.uBgTex, 0);
    gl.uniform2f(uniforms.uCanvasSize, params.cssW, params.cssH);
    gl.uniform4f(
      uniforms.uCanvasViewport,
      params.viewportRect.left,
      params.viewportRect.top,
      params.viewportRect.width,
      params.viewportRect.height
    );
    gl.uniform4f(
      uniforms.uStripRect,
      params.stripRect.left,
      params.stripRect.top,
      params.stripRect.width,
      params.stripRect.height
    );
    gl.uniform4f(uniforms.uDockRect, params.pad, params.pad, dockW, dockH);

    gl.uniform2f(uniforms.uLensCenter, params.pad + params.lensCenterX, params.pad + dockH * 0.5);
    gl.uniform2f(
      uniforms.uLensSize,
      Math.max(12, params.lensWidth),
      Math.max(12, params.lensHeight)
    );
    gl.uniform1f(uniforms.uLensActive, params.lensActive);
    gl.uniform1f(uniforms.uRestX, params.pad + params.restX);
    gl.uniform2f(
      uniforms.uRestSize,
      Math.max(12, params.restWidth),
      Math.max(12, params.restHeight)
    );
    gl.uniform1f(uniforms.uShowRest, params.showRest ? 1.0 : 0.0);
    gl.uniform1f(uniforms.uVelocity, params.velocity);

    gl.uniform1f(uniforms.uLightMode, params.isDark ? 0.0 : 1.0);
    gl.uniform1f(uniforms.uElevation, OPTICAL_PRESET.elevation);
    gl.uniform1f(uniforms.uRefraction, OPTICAL_PRESET.refraction);
    gl.uniform1f(uniforms.uBlur, OPTICAL_PRESET.blur);
    gl.uniform1f(uniforms.uTransparency, OPTICAL_PRESET.transparency);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // WebGL viewport (0, 0) is bottom-left; Canvas 2D source origin is top-left
    const srcY = sharedCanvas.height - targetH;
    ctx2d.clearRect(0, 0, targetW, targetH);
    ctx2d.drawImage(sharedCanvas, 0, srcY, targetW, targetH, 0, 0, targetW, targetH);
    return true;
  } catch {
    // Do NOT permanently kill shared WebGL on a single transient draw error
    return !gl.isContextLost();
  }
}
