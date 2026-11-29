import { api } from '../services/api.js';
import directory from '../data/nseFuturesLots.json';

const cacheKey = 'record-live-futures-lots';
const normalize = value => String(value || '').trim().toUpperCase().replace(/^NSE:/, '').replace(/-EQ$/, '').replace(/[^A-Z0-9]/g, '');
const staticLots = new Map((directory.stocks || []).map(stock => [normalize(stock.symbol), stock.lotSize]));
let liveLots = readCache();
let loading = null;

function readCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(cacheKey) || '[]');
    return new Map(parsed.filter(item => item?.symbol && Number.isInteger(Number(item.lotSize)) && Number(item.lotSize) > 0).map(item => [normalize(item.symbol), Number(item.lotSize)]));
  } catch { return new Map(); }
}

export function getLiveFuturesLots() {
  return new Map(liveLots);
}

export function resolveFuturesLot(symbol, overrides = {}, apiLots = liveLots) {
  const key = String(symbol || '').trim().toUpperCase();
  const override = overrides?.[key];
  const custom = typeof override === 'number' ? override : override?.lotSize;
  if (Number.isInteger(Number(custom)) && Number(custom) > 0) return Number(custom);
  return apiLots.get(normalize(key)) || staticLots.get(normalize(key)) || null;
}

export function resolveDefaultFuturesLot(symbol, apiLots = liveLots) {
  return apiLots.get(normalize(symbol)) || staticLots.get(normalize(symbol)) || null;
}

export async function refreshFuturesLots() {
  if (loading) return loading;
  loading = api('/fyers/lots').then(result => {
    const rows = (result.lots || []).filter(item => item?.symbol && Number.isInteger(Number(item.lotSize)) && Number(item.lotSize) > 0);
    liveLots = new Map(rows.map(item => [normalize(item.symbol), Number(item.lotSize)]));
    try { localStorage.setItem(cacheKey, JSON.stringify(rows)); } catch { /* Keep the in-memory cache for this session. */ }
    window.dispatchEvent(new CustomEvent('record:live-futures-lots', { detail: getLiveFuturesLots() }));
    return getLiveFuturesLots();
  }).catch(() => getLiveFuturesLots()).finally(() => { loading = null; });
  return loading;
}
