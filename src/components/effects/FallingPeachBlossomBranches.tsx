import React, { useEffect, useRef, useState } from 'react';

export const PEACH_PETALS_STORAGE_KEY = 'tami_peach_petals_enabled';
export const PEACH_PETALS_EVENT = 'tami-peach-petals-changed';

export function getPeachPetalsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(PEACH_PETALS_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setPeachPetalsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PEACH_PETALS_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
  window.dispatchEvent(new CustomEvent(PEACH_PETALS_EVENT, { detail: { enabled } }));
}

interface PetalParticle {
  x: number;
  y: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  rot: number;
  vRot: number;
  flutterPhase: number;
  flutterSpeed: number;
  rollPhase: number;
  rollSpeed: number;
  scale: number;
  alpha: number;
  spriteIdx: number;
}

interface TapBurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface BranchFlowerNode {
  x: number; // Relative to branch root (0 at right edge, negative moving left)
  y: number;
  radius: number;
  angle: number;
  isBud: boolean; // True for "một cái nụ", false for "hoa đang núm lại"
  bloomOrder: number;
}

interface RightBranchSequence {
  active: boolean;
  anchorY: number;
  elapsed: number;
  reachX: number;
  nodes: BranchFlowerNode[];
}

interface PetalStyle {
  size: number;
  widthRatio: number;
  asym: number;
  notchDepth: number;
  baseColor: string;
  midColor: string;
  tipColor: string;
  veinColor: string;
}

const PETAL_STYLES: PetalStyle[] = [
  {
    size: 20,
    widthRatio: 0.84,
    asym: 0.08,
    notchDepth: 0.14,
    baseColor: '#F472B6',
    midColor: '#FBCFE8',
    tipColor: '#FFF1F7',
    veinColor: 'rgba(244, 114, 182, 0.28)',
  },
  {
    size: 18,
    widthRatio: 0.72,
    asym: -0.16,
    notchDepth: 0.12,
    baseColor: '#FB7185',
    midColor: '#F9B8DA',
    tipColor: '#FDF2F8',
    veinColor: 'rgba(251, 113, 133, 0.24)',
  },
  {
    size: 22,
    widthRatio: 0.92,
    asym: 0.04,
    notchDepth: 0.16,
    baseColor: '#F9A8D4',
    midColor: '#FCE7F3',
    tipColor: '#FFF5FA',
    veinColor: 'rgba(244, 114, 182, 0.22)',
  },
  {
    size: 17,
    widthRatio: 0.58,
    asym: 0.22,
    notchDepth: 0.1,
    baseColor: '#F472B6',
    midColor: '#FBCFE8',
    tipColor: '#FFF0F6',
    veinColor: 'rgba(244, 114, 182, 0.25)',
  },
  {
    size: 19,
    widthRatio: 0.8,
    asym: -0.1,
    notchDepth: 0.15,
    baseColor: '#EC4899',
    midColor: '#F9A8D4',
    tipColor: '#FCE7F3',
    veinColor: 'rgba(236, 72, 153, 0.22)',
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function createPetalSprites(dpr: number): HTMLCanvasElement[] {
  return PETAL_STYLES.map((style) => {
    const canvasSize = 48;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(canvasSize * dpr);
    canvas.height = Math.round(canvasSize * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    ctx.shadowColor = 'rgba(244, 114, 182, 0.24)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.translate(canvasSize / 2, canvasSize / 2);

    const h = style.size;
    const w = h * style.widthRatio;
    const asym = w * style.asym;
    const baseY = h * 0.52;
    const tipY = -h * 0.52;
    const notchY = tipY + h * style.notchDepth;

    const grad = ctx.createRadialGradient(0, baseY * 0.72, 1, 0, -h * 0.08, h * 0.95);
    grad.addColorStop(0, style.baseColor);
    grad.addColorStop(0.36, style.midColor);
    grad.addColorStop(0.84, style.tipColor);
    grad.addColorStop(1, '#FFFFFF');

    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.bezierCurveTo(
      -w * 0.78 + asym,
      baseY * 0.25,
      -w * 0.76 + asym,
      tipY * 0.96,
      -w * 0.14 + asym * 0.4,
      tipY
    );
    ctx.quadraticCurveTo(asym * 0.2, notchY, w * 0.14 + asym * 0.4, tipY);
    ctx.bezierCurveTo(
      w * 0.76 + asym,
      tipY * 0.96,
      w * 0.78 + asym,
      baseY * 0.25,
      0,
      baseY
    );
    ctx.closePath();

    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 0.65;
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.30)';
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = style.veinColor;

    ctx.beginPath();
    ctx.moveTo(0, baseY * 0.78);
    ctx.quadraticCurveTo(asym * 0.4, 0, asym * 0.3, tipY * 0.56);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, baseY * 0.72);
    ctx.quadraticCurveTo(-w * 0.24 + asym * 0.3, 0, -w * 0.26 + asym * 0.3, tipY * 0.42);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, baseY * 0.72);
    ctx.quadraticCurveTo(w * 0.24 + asym * 0.3, 0, w * 0.26 + asym * 0.3, tipY * 0.42);
    ctx.stroke();

    return canvas;
  });
}

function spawnPetal(
  viewportW: number,
  viewportH: number,
  initialScatter: boolean
): PetalParticle {
  return {
    x: Math.random() * (viewportW + 60) - 30,
    y: initialScatter
      ? -40 + Math.random() * (viewportH * 0.92)
      : -40 - Math.random() * 110,
    vy: 30 + Math.random() * 34,
    vx: -12 + Math.random() * 26,
    swayAmp: 14 + Math.random() * 26,
    swayFreq: 0.8 + Math.random() * 1.1,
    swayPhase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 1.25,
    flutterPhase: Math.random() * Math.PI * 2,
    flutterSpeed: 1.4 + Math.random() * 1.5,
    rollPhase: Math.random() * Math.PI * 2,
    rollSpeed: 1.1 + Math.random() * 1.4,
    scale: 0.68 + Math.random() * 0.52,
    alpha: 0.74 + Math.random() * 0.24,
    spriteIdx: Math.floor(Math.random() * PETAL_STYLES.length),
  };
}

function drawTaperedBranchStroke(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  baseWidth: number
) {
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const t = i / Math.max(1, pts.length - 1);
    const w = Math.max(1.5, baseWidth * (1 - t * 0.66));

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = w;
    ctx.strokeStyle = '#6B3B2B';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x1, y1 - w * 0.16);
    ctx.lineTo(x2, y2 - w * 0.16);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.7, w * 0.32);
    ctx.strokeStyle = 'rgba(182, 118, 94, 0.52)';
    ctx.stroke();
  }
}

function drawLeafAccent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, '#5F844D');
  grad.addColorStop(1, '#A3CC87');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -len * 0.28, len, 0);
  ctx.quadraticCurveTo(len * 0.45, len * 0.26, 0, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a flower transitioning smoothly from:
 * - tight closed bud / cupped flower ("hoa đang núm lại" / "cái nụ") at bloom = 0
 * - half-cupped unfurling blossom at bloom = 0.5
 * - full 5-petal pastel pink peach blossom with stamens at bloom = 1
 */
function drawBloomingPeachNode(
  ctx: CanvasRenderingContext2D,
  node: BranchFlowerNode,
  rawBloom: number
) {
  const bloom = clamp(rawBloom, 0, 1);
  const eased = easeOutBack(bloom);
  const r = node.radius;

  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.rotate(node.angle);

  if (node.isBud && bloom < 0.22) {
    // Tight pointed unopened peach bud ("một cái nụ")
    const budGrow = 1 + bloom * 0.55;
    ctx.scale(budGrow, budGrow);

    // Calyx base
    ctx.beginPath();
    ctx.ellipse(0, r * 0.14, r * 0.24, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#6B3B2B';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.2, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#73955C';
    ctx.fill();

    // Plump pointed pastel pink bud
    const budGrad = ctx.createLinearGradient(0, r * 0.12, 0, -r * 0.68);
    budGrad.addColorStop(0, '#EC4899');
    budGrad.addColorStop(0.45, '#F472B6');
    budGrad.addColorStop(0.85, '#FBCFE8');
    budGrad.addColorStop(1, '#FFF1F7');

    ctx.beginPath();
    ctx.moveTo(0, -r * 0.68);
    ctx.bezierCurveTo(r * 0.34, -r * 0.25, r * 0.28, r * 0.12, 0, r * 0.12);
    ctx.bezierCurveTo(-r * 0.28, r * 0.12, -r * 0.34, -r * 0.25, 0, -r * 0.68);
    ctx.closePath();
    ctx.fillStyle = budGrad;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Calyx behind cupped / opening flower
  const calyxScale = 1 - bloom * 0.35;
  if (calyxScale > 0.2) {
    ctx.save();
    ctx.scale(calyxScale, calyxScale);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.16, r * 0.26, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#6B3B2B';
    ctx.fill();
    ctx.restore();
  }

  // Soft blossom aura pulse while blooming
  if (bloom > 0.1 && bloom < 0.98) {
    const aura = Math.sin(bloom * Math.PI);
    const auraGrad = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.45);
    auraGrad.addColorStop(0, `rgba(251, 207, 232, ${(0.34 * aura).toFixed(3)})`);
    auraGrad.addColorStop(1, 'rgba(251, 207, 232, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5 petals unfurling from cupped ("núm lại") to flat open star
  // When bloom = 0: petals cluster upward into a tight cupped tulip/dome (angles -0.65..+0.65 rad)
  // When bloom = 1: petals spread symmetrically across full 360° circle
  const closedCupFactor = 1 - clamp(eased, 0, 1.04);
  const effectiveScale = node.isBud
    ? 0.58 + clamp(eased, 0, 1) * 0.42
    : 0.62 + clamp(eased, 0, 1) * 0.38;

  for (let i = 0; i < 5; i += 1) {
    const fullAngle = (i * Math.PI * 2) / 5;
    // Fold angle toward upward cluster (-0.4..+0.4) when closed ("núm lại")
    const cupFanOffset = ((i - 2) * 0.24);
    // Shortest angular interpolation from cupFanOffset -> fullAngle
    let delta = fullAngle - cupFanOffset;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const petalAngle = cupFanOffset + delta * clamp(eased, 0, 1.02);

    const petalLen = r * effectiveScale * (0.86 + 0.14 * clamp(eased, 0, 1));
    const petalWidth = petalLen * (0.42 + 0.22 * clamp(eased, 0, 1));

    ctx.save();
    ctx.rotate(petalAngle);
    // Slight inward squeeze when tightly cupped
    ctx.translate(0, closedCupFactor * r * 0.12);

    const pGrad = ctx.createRadialGradient(
      0,
      -petalLen * 0.15,
      petalLen * 0.06,
      0,
      -petalLen * 0.55,
      petalLen
    );
    pGrad.addColorStop(0, closedCupFactor > 0.5 ? '#EC4899' : '#F472B6');
    pGrad.addColorStop(0.34, '#FBCFE8');
    pGrad.addColorStop(0.8, '#FCE7F3');
    pGrad.addColorStop(1, '#FFF5FA');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      -petalWidth,
      -petalLen * 0.28,
      -petalWidth * 0.96,
      -petalLen * 0.94,
      -petalWidth * 0.18,
      -petalLen * 0.98
    );
    ctx.quadraticCurveTo(0, -petalLen * 0.89, petalWidth * 0.18, -petalLen * 0.98);
    ctx.bezierCurveTo(
      petalWidth * 0.96,
      -petalLen * 0.94,
      petalWidth,
      -petalLen * 0.28,
      0,
      0
    );
    ctx.closePath();

    ctx.fillStyle = pGrad;
    ctx.fill();

    ctx.lineWidth = Math.max(0.6, r * 0.036);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.32)';
    ctx.stroke();

    ctx.restore();
  }

  // Inner blush center + golden stamens unfurl smoothly as flower opens
  const stamenProgress = clamp((bloom - 0.18) / 0.82, 0, 1);
  if (stamenProgress > 0.01) {
    const cGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.3);
    cGrad.addColorStop(0, '#BE185D');
    cGrad.addColorStop(0.5, '#F472B6');
    cGrad.addColorStop(1, 'rgba(249, 168, 212, 0)');
    ctx.fillStyle = cGrad;
    ctx.globalAlpha = stamenProgress;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();

    const stamenCount = 8;
    for (let s = 0; s < stamenCount; s += 1) {
      const a = (s * Math.PI * 2) / stamenCount + 0.18;
      const len = r * (0.24 + (s % 2) * 0.08) * stamenProgress;
      const sx = Math.cos(a) * len;
      const sy = Math.sin(a) * len;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(sx, sy);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
      ctx.lineWidth = Math.max(0.55, r * 0.038);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, r * 0.062), 0, Math.PI * 2);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
    }
  }

  ctx.restore();
}

function createRightBranchSequence(
  tapY: number,
  viewportW: number,
  viewportH: number
): RightBranchSequence {
  const reachX = clamp(viewportW * 0.3, 196, 330);
  const anchorY = clamp(tapY, 150, Math.max(170, viewportH - 150));

  // Nodes ordered along the branch: 4 cupped flowers ("hoa đang núm lại") + 1 bud ("một cái nụ")
  // They bloom sequentially one by one: 0 -> 1 -> 2 -> 3 -> 4 (the bud blooms too!)
  const nodes: BranchFlowerNode[] = [
    {
      x: -reachX * 0.25,
      y: -10,
      radius: 21,
      angle: 0.25,
      isBud: false,
      bloomOrder: 0,
    },
    {
      x: -reachX * 0.5,
      y: -26,
      radius: 23.5,
      angle: -0.2,
      isBud: false,
      bloomOrder: 1,
    },
    {
      x: -reachX * 0.56,
      y: -74,
      radius: 19.5,
      angle: -0.45,
      isBud: false,
      bloomOrder: 2,
    },
    {
      x: -reachX * 0.78,
      y: -42,
      radius: 21.5,
      angle: 0.15,
      isBud: false,
      bloomOrder: 3,
    },
    {
      // Tip flower bud ("một cái nụ") that blooms last!
      x: -reachX * 0.94,
      y: -58,
      radius: 18,
      angle: -0.58,
      isBud: true,
      bloomOrder: 4,
    },
  ];

  return {
    active: true,
    anchorY,
    elapsed: 0,
    reachX,
    nodes,
  };
}

function drawRightBranch(
  ctx: CanvasRenderingContext2D,
  seq: RightBranchSequence,
  viewportW: number,
  elapsedSec: number
) {
  // Timeline (seconds):
  // 0.00 -> 0.85 : Extend gracefully out from right screen edge (flowers cupped + 1 bud)
  // 0.85 -> 3.65 : Bloom one by one sequentially (5 blooms, 0.45s stagger, 0.72s each)
  // 3.65 -> 4.75 : Full bloom admire pause
  // 4.75 -> 5.65 : Smoothly retract all the way back off right edge ("thu về chỗ cũ hết")
  const T_EXTEND = 0.85;
  const BLOOM_STAGGER = 0.46;
  const BLOOM_DUR = 0.72;
  const T_ALL_BLOOMED = T_EXTEND + 4 * BLOOM_STAGGER + BLOOM_DUR; // ~3.41s
  const T_HOLD_END = T_ALL_BLOOMED + 1.15; // ~4.56s
  const T_RETRACT_END = T_HOLD_END + 0.88; // ~5.44s

  if (seq.elapsed >= T_RETRACT_END) {
    seq.active = false;
    return;
  }

  let extendRatio = 1;
  if (seq.elapsed < T_EXTEND) {
    extendRatio = easeOutCubic(seq.elapsed / T_EXTEND);
  } else if (seq.elapsed > T_HOLD_END) {
    extendRatio = 1 - easeInCubic((seq.elapsed - T_HOLD_END) / (T_RETRACT_END - T_HOLD_END));
  }

  const reach = seq.reachX;
  const slideOffsetX = (1 - extendRatio) * (reach + 56);
  const gentleBreezeAngle =
    Math.sin(elapsedSec * 1.45) * 0.016 * extendRatio + (1 - extendRatio) * 0.1;

  ctx.save();
  ctx.translate(viewportW + 18 + slideOffsetX, seq.anchorY);
  ctx.rotate(gentleBreezeAngle);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;

  // Main curved peach branch extending leftward from right edge
  drawTaperedBranchStroke(
    ctx,
    [
      [0, 14],
      [-reach * 0.24, -6],
      [-reach * 0.5, -24],
      [-reach * 0.76, -40],
      [-reach * 0.94, -56],
    ],
    6.4
  );

  // Upper sub-twig
  drawTaperedBranchStroke(
    ctx,
    [
      [-reach * 0.44, -20],
      [-reach * 0.5, -48],
      [-reach * 0.56, -72],
    ],
    3.8
  );

  // Lower dainty twig accent
  drawTaperedBranchStroke(
    ctx,
    [
      [-reach * 0.62, -31],
      [-reach * 0.7, -14],
    ],
    2.6
  );

  // Subtle young spring leaf tips
  drawLeafAccent(ctx, -reach * 0.34, -14, -2.55, 19);
  drawLeafAccent(ctx, -reach * 0.7, -14, 2.7, 15);
  drawLeafAccent(ctx, -reach * 0.85, -49, -2.2, 16);

  // Draw all 4 cupped flowers + 1 bud, blooming sequentially one by one
  for (let i = 0; i < seq.nodes.length; i += 1) {
    const node = seq.nodes[i];
    const startBloomAt = T_EXTEND + node.bloomOrder * BLOOM_STAGGER;
    const bloom = clamp((seq.elapsed - startBloomAt) / BLOOM_DUR, 0, 1);
    drawBloomingPeachNode(ctx, node, bloom);
  }

  ctx.restore();
}

export function FallingPeachBlossomBranches() {
  const [enabled, setEnabled] = useState<boolean>(() => getPeachPetalsEnabled());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const syncEnabled = () => {
      setEnabled(getPeachPetalsEnabled());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === PEACH_PETALS_STORAGE_KEY) {
        syncEnabled();
      }
    };
    window.addEventListener(PEACH_PETALS_EVENT, syncEnabled);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PEACH_PETALS_EVENT, syncEnabled);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2);
    const sprites = createPetalSprites(dpr);

    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const targetCount = width < 640 ? 16 : 24;
    const particles: PetalParticle[] = Array.from({ length: targetCount }, () =>
      spawnPetal(width, height, true)
    );
    const tapBursts: TapBurstParticle[] = [];
    let branchSeq: RightBranchSequence | null = null;

    let pointerDownInfo: { id: number; x: number; y: number } | null = null;

    // Click/tap ONLY (hover / mousemove intentionally ignored per user request)
    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointerDownInfo = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const start = pointerDownInfo;
      pointerDownInfo = null;
      if (!start || start.id !== e.pointerId) return;

      const moveDist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (moveDist > 12) return; // Ignore scroll/drag gestures

      const targetEl = e.target as Element | null;
      if (
        targetEl?.closest?.(
          'button, a, input, textarea, select, [role="button"], [role="tab"], [role="switch"], [contenteditable="true"]'
        )
      ) {
        return; // Never interfere with interactive UI buttons/inputs
      }

      const hitRadius = e.pointerType === 'touch' ? 32 : 26;
      let hitIndex = -1;
      let bestDist = Infinity;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const dist = Math.hypot(p.x - e.clientX, p.y - e.clientY);
        if (dist <= hitRadius && dist < bestDist) {
          bestDist = dist;
          hitIndex = i;
        }
      }

      if (hitIndex === -1) return;

      const tappedPetal = particles[hitIndex];
      // Soft pink sparkle burst at tapped petal and respawn a new petal from sky
      for (let b = 0; b < 7; b += 1) {
        const a = (b * Math.PI * 2) / 7 + Math.random() * 0.4;
        const speed = 28 + Math.random() * 45;
        tapBursts.push({
          x: tappedPetal.x,
          y: tappedPetal.y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.16,
          size: 2.2 + Math.random() * 1.8,
        });
      }
      particles[hitIndex] = spawnPetal(width, height, false);

      branchSeq = createRightBranchSequence(tappedPetal.y, width, height);
    };

    let rafId = 0;
    let isRunning = false;
    let lastTime = performance.now();

    const frame = (now: number) => {
      if (document.visibilityState === 'hidden') {
        isRunning = false;
        rafId = 0;
        return;
      }

      const dt = Math.min(0.045, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      const elapsedSec = now / 1000;

      ctx.clearRect(0, 0, width, height);

      // 1. Falling pastel-pink peach blossom petals
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(elapsedSec * p.swayFreq + p.swayPhase) * p.swayAmp) * dt;
        p.rot += p.vRot * dt;
        p.flutterPhase += p.flutterSpeed * dt;
        p.rollPhase += p.rollSpeed * dt;

        const sprite = sprites[p.spriteIdx];
        const drawW = (sprite.width / dpr) * p.scale;
        const drawH = (sprite.height / dpr) * p.scale;

        if (p.y > height + drawH + 24) {
          particles[i] = spawnPetal(width, height, false);
          continue;
        }
        if (p.x < -drawW - 40) {
          p.x = width + drawW * 0.5;
        } else if (p.x > width + drawW + 40) {
          p.x = -drawW * 0.5;
        }

        const flipX = 0.72 + 0.28 * Math.cos(p.rollPhase);
        const tiltY = 0.76 + 0.24 * Math.sin(p.flutterPhase);

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(flipX, tiltY);
        ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      // 2. Subtle pink tap sparkles
      for (let i = tapBursts.length - 1; i >= 0; i -= 1) {
        const b = tapBursts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          tapBursts.splice(i, 1);
          continue;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const alpha = 1 - b.life / b.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FBCFE8';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.size * (0.6 + 0.4 * alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3. Interactive Right-Side Peach Branch Sequence (cupped flowers + 1 bud -> sequential bloom -> retract)
      if (branchSeq?.active) {
        branchSeq.elapsed += dt;
        drawRightBranch(ctx, branchSeq, width, elapsedSec);
        if (!branchSeq.active) {
          branchSeq = null;
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (isRunning || document.visibilityState === 'hidden') return;
      isRunning = true;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      isRunning = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startLoop();
      } else {
        stopLoop();
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    startLoop();

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-[9975]"
    />
  );
}
