const defaultApi = import.meta.env.DEV
  ? 'http://localhost:4000/api'
  : 'https://record-lzdr.onrender.com/api';
const API = (import.meta.env.VITE_API_URL || defaultApi).trim().replace(/\/$/, '');

export async function api(path, options = {}) {
  const token = localStorage.getItem('record-token');
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(body.error || `Request failed (${response.status})`); error.status = response.status; throw error; }
  const method = String(options.method || 'GET').toUpperCase();
  const cleanPath = String(path).split('?')[0];
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
    && !cleanPath.startsWith('/auth/')
    && cleanPath !== '/fyers/margin-estimate'
    && cleanPath !== '/fyers/futures-margin-estimate'
    && cleanPath !== '/me/password'
    && cleanPath !== '/lot-sizes/parse-pdf') {
    const message = cleanPath.startsWith('/sheets') ? 'A Sheets change was saved to your account.'
      : cleanPath.startsWith('/watchlists') ? 'A Watchlists change was saved to your account.'
        : cleanPath.startsWith('/data') ? 'Your journal changes synced to your account.'
          : 'An account change was saved to RECORD.';
    window.dispatchEvent(new CustomEvent('record:change-saved', { detail: { message, path: cleanPath, method } }));
  }
  return body;
}
