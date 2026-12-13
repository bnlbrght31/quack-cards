/**
 * Register the offline service worker (production builds only). When a newer version of the
 * game has been downloaded, `onUpdate` is called; the app reloads at a calm moment (the
 * player picker), never in the middle of a game.
 */
export function registerServiceWorker(onUpdate: () => void): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The very first install also "changes" the controller; only later changes are updates.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) onUpdate();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        // An installed app can stay open for days: check for a new version whenever it's reopened.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
        });
      })
      .catch(() => undefined);
  });
}
