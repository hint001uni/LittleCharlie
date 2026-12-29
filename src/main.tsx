import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { hasOpenOverlay, subscribeOverlayStackEmpty } from '@/app/backNav';
import './index.css';
import App from './App';

// On native Capacitor APK, unregister any leftover Service Worker/Cache Storage from older builds
if (Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) void reg.unregister();
  });
  if (typeof caches !== 'undefined') {
    void caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))));
  }
}

// Ensure iOS/web PWAs immediately switch to freshly deployed bundles instead of staying on stale Workbox caches.
// Never reload on initial first-visit SW claim, and defer reload while an overlay/modal is open.
if (!Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  let pendingReload = false;

  const tryReload = () => {
    if (reloading || hasOpenOverlay()) return;
    reloading = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (hasOpenOverlay()) {
      pendingReload = true;
      return;
    }
    tryReload();
  });
  subscribeOverlayStackEmpty(() => {
    if (pendingReload) tryReload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (pendingReload) {
        tryReload();
        return;
      }
      void navigator.serviceWorker.getRegistration().then((reg) => reg?.update());
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
