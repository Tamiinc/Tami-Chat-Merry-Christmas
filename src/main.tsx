import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from '@/src/components/ui/ErrorBoundary';
import './index.css';

const CHUNK_RELOAD_KEY = 'tami_chunk_reload_once';

async function recoverFromStaleChunk() {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1') return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // Non-fatal
  }
  window.location.reload();
}

if (typeof window !== 'undefined') {
  // Clear single-shot chunk reload guard once app boots stably so future updates can recover
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // Ignore storage access errors
    }
  }, 5000);

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void recoverFromStaleChunk();
  });

  window.addEventListener('error', (event) => {
    const msg = String(event?.message || '');
    if (msg.includes('ResizeObserver loop')) {
      event.preventDefault();
      return;
    }
    if (
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk')
    ) {
      void recoverFromStaleChunk();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg = typeof reason === 'string' ? reason : String(reason?.message || '');
    const name = typeof reason === 'object' && reason ? String(reason.name || '') : '';
    if (
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk')
    ) {
      event.preventDefault();
      void recoverFromStaleChunk();
      return;
    }
    if (name === 'AbortError' || msg.includes('ResizeObserver loop')) {
      event.preventDefault();
    }
  });
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  );
}
