export function registerPwa() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator) || !window.isSecureContext) return;

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      const announceUpdate = () => window.dispatchEvent(new Event('record:pwa-update'));
      if (registration.waiting && navigator.serviceWorker.controller) announceUpdate();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) announceUpdate();
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => window.dispatchEvent(new Event('record:pwa-controller-change')));
      window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
    } catch (error) {
      console.warn('RECORD offline app setup was unavailable.', error);
    }
  });
}

export async function notifyRecord(title, body) {
  if (localStorage.getItem('record-notifications-enabled') !== 'true' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const mobile = window.matchMedia('(max-width: 767px) and (pointer: coarse)').matches;
  const installed = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || window.navigator.standalone === true;
  if (!mobile || !installed) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, { body, icon: '/record-icon-192.png', badge: '/record-icon-192.png', tag: `record-${Date.now()}` });
  } catch { /* Notifications remain optional if the browser blocks them. */ }
}
