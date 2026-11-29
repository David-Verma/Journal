export const DEVICE_LOCK_KEY = 'record-device-lock';
export const DEVICE_LOCK_EVENT = 'record:device-lock-change';

export function readDeviceLock() {
  try { return JSON.parse(localStorage.getItem(DEVICE_LOCK_KEY) || 'null'); }
  catch { return null; }
}

function toBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function derivePinHash(pin, salt) {
  if (!globalThis.crypto?.subtle) throw new Error('App lock requires a secure connection (HTTPS).');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 180000, hash: 'SHA-256' }, material, 256);
  return toBase64(new Uint8Array(bits));
}

export async function createDeviceLock(pin, timeoutMinutes = 5) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { enabled: true, salt: toBase64(salt), hash: await derivePinHash(pin, salt), timeoutMinutes: Number(timeoutMinutes) || 5 };
}

export async function verifyDevicePin(pin, config) {
  if (!config?.salt || !config?.hash) return false;
  const salt = Uint8Array.from(atob(config.salt), character => character.charCodeAt(0));
  const candidate = await derivePinHash(pin, salt);
  if (candidate.length !== config.hash.length) return false;
  let mismatch = 0;
  for (let index = 0; index < candidate.length; index += 1) mismatch |= candidate.charCodeAt(index) ^ config.hash.charCodeAt(index);
  return mismatch === 0;
}

export function saveDeviceLock(config) {
  localStorage.setItem(DEVICE_LOCK_KEY, JSON.stringify(config));
  window.dispatchEvent(new CustomEvent(DEVICE_LOCK_EVENT, { detail: config }));
}
