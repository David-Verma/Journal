import { useCallback, useEffect, useRef, useState } from 'react';

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export function usePwa() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const updateRequested = useRef(false);

  useEffect(() => {
    const install = event => { event.preventDefault(); setInstallPrompt(event); };
    const appInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);
    const updateHandler = () => setUpdateAvailable(true);
    const controllerHandler = () => { if (updateRequested.current) window.location.reload(); };
    window.addEventListener('beforeinstallprompt', install);
    window.addEventListener('appinstalled', appInstalled);
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);
    window.addEventListener('record:pwa-update', updateHandler);
    window.addEventListener('record:pwa-controller-change', controllerHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', install);
      window.removeEventListener('appinstalled', appInstalled);
      window.removeEventListener('online', onlineHandler);
      window.removeEventListener('offline', offlineHandler);
      window.removeEventListener('record:pwa-update', updateHandler);
      window.removeEventListener('record:pwa-controller-change', controllerHandler);
    };
  }, []);

  const install = useCallback(async () => {
    if (!installPrompt) return false;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    return choice?.outcome === 'accepted';
  }, [installPrompt]);

  const applyUpdate = useCallback(async () => {
    updateRequested.current = true;
    const registration = await navigator.serviceWorker?.getRegistration('/');
    if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    else window.location.reload();
  }, []);

  return { installable: Boolean(installPrompt), installed, updateAvailable, online, install, applyUpdate };
}
