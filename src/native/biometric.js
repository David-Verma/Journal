import { registerPlugin } from '@capacitor/core';
import { Capacitor } from '@capacitor/core';

const NativeBiometric = registerPlugin('RecordBiometric');

export function isNativeBiometricSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function checkRecordBiometric() {
  if (!isNativeBiometricSupported()) return { available: false, reason: 'This feature is available in the Android app.' };
  return NativeBiometric.checkAvailability();
}

export async function authenticateRecordBiometric() {
  if (!isNativeBiometricSupported()) throw new Error('Fingerprint unlock is available in the Android app only.');
  return NativeBiometric.authenticate();
}
