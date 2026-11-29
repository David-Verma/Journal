import { api } from './api.js';

export async function fetchFyersQuote(symbol) {
  const result = await api(`/fyers/quote?symbol=${encodeURIComponent(symbol)}`);
  return result.quote || null;
}
