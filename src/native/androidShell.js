import { Capacitor, registerPlugin } from '@capacitor/core';

export const RecordAppUpdater = registerPlugin('RecordAppUpdater');
export const RecordFileShare = registerPlugin('RecordFileShare');
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export function isNativeAndroidApp() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function syncNativeStatusBar(theme) {
  if (!isNativeAndroidApp()) return;
  const backgroundColor = theme === 'black' ? '#050505' : theme === 'light' ? '#f3f7f6' : '#0b1117';
  const style = theme === 'light' ? Style.Light : Style.Dark;
  Promise.all([
    StatusBar.setOverlaysWebView({ overlay: false }),
    StatusBar.setBackgroundColor({ color: backgroundColor }),
    StatusBar.setStyle({ style })
  ]).catch(() => {});
}

export function hideNativeSplash() {
  if (!isNativeAndroidApp()) return;
  SplashScreen.hide({ fadeOutDuration: 180 }).catch(() => {});
}
