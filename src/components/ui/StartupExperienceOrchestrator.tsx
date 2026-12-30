import React, { useCallback, useEffect, useRef, useState } from 'react';

const SPLASH_SRC = '/hieu-ung-2027.html';
const SPLASH_EVENT = 'tami-splash-done';
const SPLASH_FADE_MS = 400;
const SPLASH_FALLBACK_TIMEOUT_MS = 12000;

// Show only once per app launch; never replay on client-side route transitions.
let hasShownSplashThisLaunch = false;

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

export function StartupExperienceOrchestrator() {
  const [visible, setVisible] = useState<boolean>(() => !hasShownSplashThisLaunch);
  const [fading, setFading] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const dismissingRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  const dismissSplash = useCallback(() => {
    if (dismissingRef.current) return;
    dismissingRef.current = true;
    hasShownSplashThisLaunch = true;

    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    forwardDoneToNativeBridge();
    setFading(true);

    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setVisible(false);
    }, SPLASH_FADE_MS);
  }, []);

  useEffect(() => {
    if (!visible) return;

    const onWindowMessage = (event: MessageEvent) => {
      if (event.data !== SPLASH_EVENT) return;
      if (event.origin && event.origin !== window.location.origin) return;
      const frameWin = iframeRef.current?.contentWindow;
      if (frameWin && event.source && event.source !== frameWin) return;
      dismissSplash();
    };

    const onWindowSplashEvent = () => {
      dismissSplash();
    };

    window.addEventListener('message', onWindowMessage);
    window.addEventListener(SPLASH_EVENT, onWindowSplashEvent);

    // Safety fallback: skip splash automatically after 12 seconds if no signal arrives
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      dismissSplash();
    }, SPLASH_FALLBACK_TIMEOUT_MS);

    return () => {
      window.removeEventListener('message', onWindowMessage);
      window.removeEventListener(SPLASH_EVENT, onWindowSplashEvent);
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
    };
  }, [dismissSplash, visible]);

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[2147483000] bg-[#101012] transition-opacity duration-[400ms] ease-out ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="presentation"
      aria-label="Màn hình mở đầu Tami Chat 2027"
    >
      <iframe
        ref={iframeRef}
        src={SPLASH_SRC}
        title="Hiệu ứng 2027"
        className="w-full h-full border-0 block bg-[#101012]"
        allow="autoplay"
        onError={dismissSplash}
      />
    </div>
  );
}
