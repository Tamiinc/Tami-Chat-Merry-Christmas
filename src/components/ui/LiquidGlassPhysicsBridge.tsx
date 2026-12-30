import { useEffect } from 'react';
import { useLiquidGlass } from '@/src/context/LiquidGlassContext';

const SVG_NS = 'http://www.w3.org/2000/svg';

function isChromiumEngine(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Firefox|FxiOS|iPhone|iPad|iPod|CriOS|EdgiOS/i.test(ua)) return false;
  const navWithData = navigator as Navigator & { userAgentData?: { brands?: unknown[] } };
  if (navWithData.userAgentData) return true;
  return (
    Boolean((window as unknown as { chrome?: unknown }).chrome) ||
    /Chrome|Chromium|Edg|OPR|SamsungBrowser/i.test(ua)
  );
}

function isReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isLowPowerActive(): boolean {
  try {
    return window.localStorage.getItem('tami_low_power_mode') === 'true';
  } catch {
    return false;
  }
}

const STRETCH_SELECTOR =
  '.tami-glass-btn:not(.tami-still):not([data-no-stretch]), .tami-glass-round:not(.tami-still):not([data-no-stretch]), .tami-lg-stretch:not(.tami-still):not([data-no-stretch]), #tami-liquid-find';

const mapUrlCache = new Map<string, string>();

function getRefractMapUrl(w: number, h: number, br: number): string {
  const rw = Math.max(16, Math.min(440, Math.round(w)));
  const rh = Math.max(16, Math.min(260, Math.round(h)));
  const rbr = Math.round(br);
  const key = `${rw}x${rh}x${rbr}`;
  const cached = mapUrlCache.get(key);
  if (cached) return cached;

  const cv = document.createElement('canvas');
  cv.width = rw;
  cv.height = rh;
  const g = cv.getContext('2d');
  if (!g) return '';

  const img = g.createImageData(rw, rh);
  const data = img.data;
  const r = Math.min(rbr, rw / 2, rh / 2);
  const bz = Math.min(28, rh / 2);

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const px = x + 0.5 - rw / 2;
      const py = y + 0.5 - rh / 2;
      const qx = Math.abs(px) - (rw / 2 - r);
      const qy = Math.abs(py) - (rh / 2 - r);
      let nx = 0;
      let ny = 0;
      let d: number;
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(qx, qy) || 1;
        nx = qx / l;
        ny = qy / l;
        d = r - l;
      } else if (qx > qy) {
        nx = 1;
        d = r - qx;
      } else {
        ny = 1;
        d = r - qy;
      }
      const m = Math.pow(1 - Math.max(0, Math.min(d / bz, 1)), 2);
      const i = (y * rw + x) * 4;
      data[i] = Math.round(128 - Math.sign(px) * nx * m * 127);
      data[i + 1] = Math.round(128 - Math.sign(py) * ny * m * 127);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }

  g.putImageData(img, 0, 0);
  const url = cv.toDataURL('image/png');
  if (mapUrlCache.size > 40) {
    const firstKey = mapUrlCache.keys().next().value;
    if (firstKey) mapUrlCache.delete(firstKey);
  }
  mapUrlCache.set(key, url);
  return url;
}

export function LiquidGlassPhysicsBridge() {
  const { settings } = useLiquidGlass();

  // 1. Global Touch Spotlight (--x, --y) + Elastic Drag-Stretch on buttons
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let activeEl: HTMLElement | null = null;
    let activePointerId = -1;
    let startX = 0;
    let startY = 0;
    let moved = false;
    const backTimers = new WeakMap<HTMLElement, number>();

    const onGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('button, [role="button"], .tami-glass-btn') as HTMLElement | null;
      if (btn) {
        const rect = btn.getBoundingClientRect();
        btn.style.setProperty('--x', `${(e.clientX - rect.left).toFixed(1)}px`);
        btn.style.setProperty('--y', `${(e.clientY - rect.top).toFixed(1)}px`);
      }

      if (isReducedMotion()) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const stretchEl = target?.closest?.(STRETCH_SELECTOR) as HTMLElement | null;
      if (!stretchEl) return;
      if (
        stretchEl.hasAttribute('disabled') ||
        stretchEl.getAttribute('aria-disabled') === 'true' ||
        stretchEl.closest('.tami-still, .dock-tabs-row, .tami-lg-switch')
      ) {
        return;
      }

      const prevTimer = backTimers.get(stretchEl);
      if (prevTimer) {
        window.clearTimeout(prevTimer);
        backTimers.delete(stretchEl);
      }

      activeEl = stretchEl;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      moved = false;
      stretchEl.removeAttribute('data-lg-moved');
      stretchEl.classList.remove('tami-lg-back');
      stretchEl.classList.add('tami-lg-pressed');

      if (stretchEl.id === 'tami-liquid-find' || stretchEl.classList.contains('tami-lg-capture')) {
        try {
          stretchEl.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures
        }
      }
    };

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (!activeEl || e.pointerId !== activePointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (dist > 6) {
        moved = true;
        activeEl.setAttribute('data-lg-moved', 'true');
      }

      // On standard buttons inside vertical feeds, release stretch gracefully if user is scrolling
      if (
        dist > 28 &&
        activeEl.id !== 'tami-liquid-find' &&
        !activeEl.classList.contains('tami-lg-capture')
      ) {
        finishStretch();
        return;
      }

      const k = 0.25 / (1 + dist / 80);
      const st = Math.min(dist / 900, 0.15);
      const angle = Math.atan2(dy, dx);
      activeEl.style.transform = `translate(${(dx * k).toFixed(2)}px, ${(dy * k).toFixed(
        2
      )}px) rotate(${angle.toFixed(4)}rad) scale(${(1 + st).toFixed(4)}, ${(1 - st * 0.4).toFixed(
        4
      )}) rotate(${(-angle).toFixed(4)}rad)`;
    };

    const finishStretch = () => {
      if (!activeEl) return;
      const el = activeEl;
      const wasMoved = moved;
      activeEl = null;
      activePointerId = -1;

      el.classList.remove('tami-lg-pressed');
      el.classList.add('tami-lg-back');
      el.style.transform = '';

      const tid = window.setTimeout(() => {
        el.classList.remove('tami-lg-back');
        if (wasMoved) {
          el.removeAttribute('data-lg-moved');
        }
        backTimers.delete(el);
      }, 560);
      backTimers.set(el, tid);
    };

    const onGlobalPointerUp = (e: PointerEvent) => {
      if (!activeEl || e.pointerId !== activePointerId) return;
      finishStretch();
    };

    window.addEventListener('pointerdown', onGlobalPointerDown, { capture: true, passive: true });
    window.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
    window.addEventListener('pointerup', onGlobalPointerUp, { passive: true });
    window.addEventListener('pointercancel', onGlobalPointerUp, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onGlobalPointerDown, true);
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
    };
  }, []);

  // 2. Dynamic Chromium Per-Element sRGB Edge Refraction for `.tami-lg-refract`
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const svgId = 'tami-lg-refract-svg';
    let svgEl = document.getElementById(svgId) as SVGSVGElement | null;

    const cleanup = () => {
      document.querySelectorAll<HTMLElement>('.tami-lg-refract').forEach((el) => {
        if (el.dataset.lgRefractApplied === '1') {
          el.style.backdropFilter = '';
          (el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = '';
          delete el.dataset.lgRefractApplied;
        }
      });
      if (svgEl) {
        svgEl.innerHTML = '';
      }
    };

    if (!isChromiumEngine() || isReducedMotion() || isLowPowerActive()) {
      cleanup();
      return;
    }

    if (!svgEl) {
      svgEl = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
      svgEl.id = svgId;
      svgEl.setAttribute('width', '0');
      svgEl.setAttribute('height', '0');
      svgEl.setAttribute('aria-hidden', 'true');
      svgEl.style.position = 'fixed';
      svgEl.style.pointerEvents = 'none';
      svgEl.style.overflow = 'hidden';
      document.body.appendChild(svgEl);
    }

    const refRatio = Math.max(0.25, Math.min(1.4, settings.system.refraction / 62));
    const blurBase = Math.max(2, Math.round(settings.system.blur * 0.4));
    let seq = 0;

    const refractElement = (el: HTMLElement) => {
      if (!svgEl || !el.isConnected) return;
      const isNoti = el.id === 'tami-noti';
      if (isNoti) el.classList.add('tami-noti-measure');
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const br = parseFloat(getComputedStyle(el).borderRadius || '24') || 24;
      if (isNoti) el.classList.remove('tami-noti-measure');
      if (w < 12 || h < 12) return;

      const dataUrl = getRefractMapUrl(w, h, br);
      if (!dataUrl) return;

      const filterId = `tami-lg-r-${seq++}`;
      const isDock =
        el.id === 'tami-liquid-dock' ||
        el.id === 'dock' ||
        el.classList.contains('tami-lg-dock');
      const isSmallThumb = el.matches('b, em');
      const isHighDisp = isNoti || isDock;
      const scaleVal = Math.round((isHighDisp ? 100 : isSmallThumb ? 60 * 0.4 : 60) * refRatio);
      const blurPx = isNoti ? 3 : isDock || isSmallThumb ? 0 : blurBase;

      const filter = document.createElementNS(SVG_NS, 'filter');
      filter.setAttribute('id', filterId);
      filter.setAttribute('x', '0');
      filter.setAttribute('y', '0');
      filter.setAttribute('width', '100%');
      filter.setAttribute('height', '100%');
      filter.setAttribute('color-interpolation-filters', 'sRGB');

      const feImg = document.createElementNS(SVG_NS, 'feImage');
      feImg.setAttribute('href', dataUrl);
      feImg.setAttribute('width', String(w));
      feImg.setAttribute('height', String(h));
      feImg.setAttribute('preserveAspectRatio', 'none');
      feImg.setAttribute('result', 'm');

      const feDisp = document.createElementNS(SVG_NS, 'feDisplacementMap');
      feDisp.setAttribute('in', 'SourceGraphic');
      feDisp.setAttribute('in2', 'm');
      feDisp.setAttribute('scale', String(scaleVal));
      feDisp.setAttribute('xChannelSelector', 'R');
      feDisp.setAttribute('yChannelSelector', 'G');

      filter.appendChild(feImg);
      filter.appendChild(feDisp);
      svgEl.appendChild(filter);

      const bf = `url(#${filterId}) blur(${blurPx}px) saturate(1.6)`;
      el.style.backdropFilter = bf;
      (el.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = bf;
      el.dataset.lgRefractApplied = '1';
    };

    const rebuildAll = () => {
      if (!svgEl || isLowPowerActive() || isReducedMotion()) {
        cleanup();
        return;
      }
      svgEl.innerHTML = '';
      seq = 0;
      document.querySelectorAll<HTMLElement>('.tami-lg-refract').forEach(refractElement);
    };

    let timer: number | null = null;
    const scheduleRebuild = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        rebuildAll();
      }, 140);
    };

    rebuildAll();
    window.addEventListener('resize', scheduleRebuild, { passive: true });
    window.addEventListener('tami:low-power-mode-change', scheduleRebuild);

    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const node of Array.from(m.addedNodes)) {
            if (
              node instanceof HTMLElement &&
              (node.classList.contains('tami-lg-refract') ||
                Boolean(node.querySelector?.('.tami-lg-refract')))
            ) {
              scheduleRebuild();
              return;
            }
          }
        } else if (
          m.type === 'attributes' &&
          m.target instanceof HTMLElement &&
          m.target.classList.contains('tami-lg-refract')
        ) {
          scheduleRebuild();
          return;
        }
      }
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'data-lg-refract-key'],
    });

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('resize', scheduleRebuild);
      window.removeEventListener('tami:low-power-mode-change', scheduleRebuild);
      mo.disconnect();
      cleanup();
    };
  }, [settings.system.refraction, settings.system.blur]);

  return null;
}
