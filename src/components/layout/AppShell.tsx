import React, { Suspense, lazy, useRef } from 'react';
import { LiquidGlassDock } from '@/src/components/navigation/LiquidGlassDock';
import { useAppState } from '@/src/context/AppStateContext';
import type { RouteId } from '@/src/types/tami';

const CallModal = lazy(() =>
  import('@/src/components/call/CallModal').then((m) => ({ default: m.CallModal }))
);

const tabOrder: RouteId[] = ['chat', 'ai', 'calls', 'settings'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    navigate,
    activeCall,
    endCall,
    isChatThreadOpen,
    isAuthenticated,
    isAuthLoading,
  } = useAppState();

  const touchStartX = useRef<number>(0);
  const touchEndX = useRef<number>(0);
  const touchInDockRef = useRef<boolean>(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isAuthenticated || route === 'ai' || (route === 'chat' && isChatThreadOpen)) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('#bottomDockContainer') || target?.closest?.('[data-swipe-ignore]')) {
      touchInDockRef.current = true;
      return;
    }
    const touch = e.targetTouches?.[0];
    if (!touch) return;
    touchInDockRef.current = false;
    touchStartX.current = touch.clientX;
    touchEndX.current = touch.clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isAuthenticated || route === 'ai' || touchInDockRef.current || (route === 'chat' && isChatThreadOpen)) return;
    const touch = e.targetTouches?.[0];
    if (!touch) return;
    touchEndX.current = touch.clientX;
  };

  const handleTouchEnd = () => {
    if (!isAuthenticated || route === 'ai' || (route === 'chat' && isChatThreadOpen)) return;
    if (touchInDockRef.current) {
      touchInDockRef.current = false;
      return;
    }
    const diff = touchStartX.current - touchEndX.current;
    const threshold = 70;
    if (Math.abs(diff) > threshold) {
      const currentTabId = tabOrder.includes(route) ? route : 'chat';
      const currentIndex = tabOrder.indexOf(currentTabId);
      if (diff > 0 && currentIndex !== -1 && currentIndex < tabOrder.length - 1) {
        navigate(tabOrder[currentIndex + 1]);
      } else if (diff < 0 && currentIndex > 0) {
        navigate(tabOrder[currentIndex - 1]);
      }
    }
  };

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

  return (
    <div
      className={`${
        isFullscreenRoute
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none'
          : 'min-h-screen'
      } flex flex-col pt-[env(safe-area-inset-top,0px)]`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Main Content Area with True Fullscreen Mode for Chat & Tami AI and Safe Bottom Padding for Other Tabs */}
      <main
        className={`flex-1 min-h-0 min-w-0 ${
          isFullscreenRoute
            ? 'w-full p-0 overflow-hidden relative flex flex-col'
            : 'pb-32 sm:pb-36'
        }`}
      >
        {isFullscreenRoute ? (
          <div className="w-full h-full flex-1 min-h-0 flex flex-col">{children}</div>
        ) : (
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-1.5 pb-6 sm:pt-3 sm:pb-8">
            {children}
          </div>
        )}
      </main>

      {/* Single Unified Liquid Glass Bottom Dock (hidden inside immersive Tami AI view) */}
      {route !== 'ai' && <LiquidGlassDock />}

      {/* Real-time LiveKit Voice/Video Call Modal */}
      {activeCall && (
        <Suspense fallback={null}>
          <CallModal call={activeCall} onClose={endCall} />
        </Suspense>
      )}
    </div>
  );
}
