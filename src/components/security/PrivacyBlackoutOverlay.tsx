import React, { useEffect, useState } from 'react';
import { useAppState } from '@/src/context/AppStateContext';

/**
 * When profile media protection is ON, blacks out the entire screen
 * as soon as the user switches away / leaves the app, and restores it cleanly upon return.
 */
export function PrivacyBlackoutOverlay() {
  const { currentUser } = useAppState();
  const [blackout, setBlackout] = useState(false);

  const isProtectionEnabled = (() => {
    if (typeof currentUser.protectProfileMedia === 'boolean') {
      return currentUser.protectProfileMedia;
    }
    try {
      return localStorage.getItem('tami_avatar_protection') !== 'false';
    } catch {
      return true;
    }
  })();

  useEffect(() => {
    if (!isProtectionEnabled) {
      setBlackout(false);
      return;
    }

    const hide = () => setBlackout(true);
    const show = () => {
      if (!document.hidden) {
        setBlackout(false);
      }
    };

    const onVisibility = () => {
      if (document.hidden) hide();
      else show();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', hide);
    window.addEventListener('focus', show);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', show);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [isProtectionEnabled]);

  if (!blackout || !isProtectionEnabled) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[999999] bg-black"
    />
  );
}
