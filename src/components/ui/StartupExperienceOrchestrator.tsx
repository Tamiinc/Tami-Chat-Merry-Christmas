import React, { useCallback, useEffect, useState } from 'react';
import { useAppState } from '@/src/context/AppStateContext';
import { TamiGlobalLoader } from '@/src/components/ui/TamiGlobalLoader';
import { NewYear2027ChatOverlay } from '@/src/components/effects/NewYear2027ChatOverlay';

// Run each startup sequence only once per app launch (never replay when switching tabs/routes).
let hasShownIntroThisLaunch = false;
let hasShown2027ThisLaunch = false;

export function StartupExperienceOrchestrator() {
  const { isAuthenticated, isAuthLoading, route } = useAppState();

  const [introDone, setIntroDone] = useState<boolean>(() => hasShownIntroThisLaunch);
  const [introFading, setIntroFading] = useState<boolean>(() => hasShownIntroThisLaunch);
  const [show2027, setShow2027] = useState(false);

  const handleIntroFadeStart = useCallback(() => {
    setIntroFading(true);
  }, []);

  const handleIntroComplete = useCallback(() => {
    hasShownIntroThisLaunch = true;
    setIntroFading(true);
    setIntroDone(true);
  }, []);

  // Trigger transparent 2027 fireworks & liquid-glass overlay directly on top of the live Chat screen
  // once the Tami Intelligence intro starts fading out and the user is actually inside Chat.
  useEffect(() => {
    if (hasShown2027ThisLaunch || show2027) return;
    const isInChat = isAuthenticated && !isAuthLoading && route === 'chat';
    if (!isInChat) return;
    if (!introFading && !introDone) return;

    hasShown2027ThisLaunch = true;
    setShow2027(true);
  }, [introDone, introFading, isAuthLoading, isAuthenticated, route, show2027]);

  const handle2027Complete = useCallback(() => {
    setShow2027(false);
  }, []);

  return (
    <>
      {show2027 && <NewYear2027ChatOverlay onComplete={handle2027Complete} />}
      {!introDone && (
        <TamiGlobalLoader
          onFadeStart={handleIntroFadeStart}
          onComplete={handleIntroComplete}
        />
      )}
    </>
  );
}
