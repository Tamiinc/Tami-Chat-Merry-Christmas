import React, { Suspense, lazy } from 'react';
import { LiquidGlassDock } from '@/src/components/navigation/LiquidGlassDock';
import { FloatingLiquidSearch } from '@/src/components/navigation/FloatingLiquidSearch';
import { useAppState } from '@/src/context/AppStateContext';

const CallModal = lazy(() =>
  import('@/src/components/call/CallModal').then((m) => ({ default: m.CallModal }))
);

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    activeCall,
    acceptedCallId,
    currentUser,
    endCall,
    isAuthenticated,
    isAuthLoading,
  } = useAppState();

  const isAuthView = isAuthLoading || !isAuthenticated || route === 'login' || route === 'register';

  if (isAuthView) {
    return (
      <div className="min-h-screen flex flex-col pt-[env(safe-area-inset-top,0px)]">
        <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
          {children}
        </main>
      </div>
    );
  }

  const isFullscreenRoute = route === 'chat' || route === 'ai';
  const isProfileRoute = route === 'profile';
  const isIncomingRingingInBanner = Boolean(
    activeCall &&
      currentUser.id &&
      activeCall.callerId !== currentUser.id &&
      activeCall.status === 'ringing' &&
      acceptedCallId !== activeCall.id
  );

  return (
    <div
      className={`${
        isFullscreenRoute
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none'
          : isProfileRoute
            ? 'dark min-h-screen w-full bg-black text-white [color-scheme:dark] relative z-[1]'
            : 'min-h-screen'
      } flex flex-col pt-[env(safe-area-inset-top,0px)]`}
    >
      {/* Main Content Area with True Fullscreen Mode for Chat & Tami AI and Safe Bottom Padding for Other Tabs */}
      <main
        className={`flex-1 min-h-0 min-w-0 ${
          isFullscreenRoute
            ? 'w-full p-0 overflow-hidden relative flex flex-col'
            : isProfileRoute
              ? 'w-full pb-32 sm:pb-36 bg-black'
              : 'pb-32 sm:pb-36'
        }`}
      >
        {isFullscreenRoute ? (
          <div className="w-full h-full flex-1 min-h-0 flex flex-col">{children}</div>
        ) : isProfileRoute ? (
          <div className="w-full max-w-[720px] mx-auto px-0">{children}</div>
        ) : (
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-1.5 pb-6 sm:pt-3 sm:pb-8">
            {children}
          </div>
        )}
      </main>

      {/* Single Unified Liquid Glass Bottom Dock & Stretchy Search FAB */}
      {route !== 'ai' && <LiquidGlassDock />}
      {route !== 'ai' && <FloatingLiquidSearch />}

      {/* Real-time LiveKit Voice/Video Call Modal (waits for banner Accept on incoming ringing calls) */}
      {activeCall && !isIncomingRingingInBanner && (
        <Suspense fallback={null}>
          <CallModal call={activeCall} onClose={endCall} />
        </Suspense>
      )}
    </div>
  );
}
