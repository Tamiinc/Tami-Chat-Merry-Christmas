import React, { useCallback, useState } from 'react';
import { TamiGlobalLoader } from '@/src/components/ui/TamiGlobalLoader';
import { LiquidGlassHelloStage } from '@/src/components/ui/LiquidGlassHelloStage';

export function StartupExperienceOrchestrator() {
  const [introDone, setIntroDone] = useState(false);
  const [helloDismissed, setHelloDismissed] = useState(false);
  const [showHello, setShowHello] = useState(false);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const launchHello = useCallback(() => {
    if (reducedMotion || helloDismissed) return;
    setShowHello(true);
  }, [reducedMotion, helloDismissed]);

  const handleIntroFadeStart = useCallback(() => {
    launchHello();
  }, [launchHello]);

  const handleIntroComplete = useCallback(() => {
    setIntroDone(true);
    launchHello();
  }, [launchHello]);

  const handleHelloComplete = useCallback(() => {
    setHelloDismissed(true);
    setShowHello(false);
  }, []);

  return (
    <>
      {showHello && !helloDismissed && (
        <LiquidGlassHelloStage onComplete={handleHelloComplete} />
      )}
      {!introDone && (
        <TamiGlobalLoader
          onFadeStart={handleIntroFadeStart}
          onComplete={handleIntroComplete}
        />
      )}
    </>
  );
}
