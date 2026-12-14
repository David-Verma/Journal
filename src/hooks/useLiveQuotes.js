import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { isNseHoliday } from '../utils/nseMarketCalendar.js';

// One shared quote poller for the whole RECORD workspace.
// Route changes only change subscriptions; cached prices remain available.
const quoteCache = new Map();
const PERSIST_KEY = 'record-live-quote-cache-v1';
try {
  const saved = JSON.parse(localStorage.getItem(PERSIST_KEY) || '{}');
  for (const [key, quote] of Object.entries(saved)) {
    const stamp = Number(quote?.timestamp || 0);
    if (quote && Number(quote.price) > 0 && stamp > 0 && Date.now() - stamp * 1000 < 24 * 60 * 60 * 1000) quoteCache.set(key, quote);
  }
} catch { /* Ignore unavailable or invalid local quote cache. */ }
function persistQuoteCache() {
  try { localStorage.setItem(PERSIST_KEY, JSON.stringify(Object.fromEntries(quoteCache))); } catch { /* Storage may be full or disabled. */ }
}
const subscribers = new Set();
let pollTimer = null;
let polling = false;
let lastPollAt = 0;
let visibilityHandlerAttached = false;
let appFocused = typeof document === 'undefined' ? true : !document.hidden;
function publishPollStatus(state, message = '') { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('record:fyers-poll-status', { detail: { state, message, at: Date.now() } })); }
const isNseMarketHours = () => { const now = new Date(); const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now); const values = Object.fromEntries(parts.map(part => [part.type, part.value])); const minutes = Number(values.hour) * 60 + Number(values.minute); const date = `${values.year}-${values.month}-${values.day}`; return !['Sat', 'Sun'].includes(values.weekday) && !isNseHoliday(date) && minutes >= 555 && minutes < 930; };

const cacheKey = (instrument, symbol) => `${instrument}::${symbol}`;

function snapshotFor(symbols, instrument) {
  const result = {};
  for (const symbol of symbols) {
    const quote = quoteCache.get(cacheKey(instrument, symbol));
    if (quote) result[symbol] = quote;
  }
  return result;
}

function notifySubscribers() {
  for (const subscriber of subscribers) {
    subscriber.onChange(snapshotFor(subscriber.symbols, subscriber.instrument));
  }
}

async function refreshQuotes() {
  if (polling || !appFocused || (typeof document !== 'undefined' && document.hidden) || !isNseMarketHours()) return false;
  const groups = new Map();
  for (const subscriber of subscribers) {
    if (!subscriber.enabled) continue;
    if (!groups.has(subscriber.instrument)) groups.set(subscriber.instrument, new Set());
    for (const symbol of subscriber.symbols) groups.get(subscriber.instrument).add(symbol);
  }
  if (!groups.size) return false;

  polling = true;
  try {
    const jobs = [];
    const failures = [];
    let successfulBatches = 0;
    for (const [instrument, symbolSet] of groups) {
      const symbols = [...symbolSet];
      for (let index = 0; index < symbols.length; index += 50) {
        const batch = symbols.slice(index, index + 50);
        jobs.push(api(`/fyers/quotes?symbols=${encodeURIComponent(batch.join(','))}&instrument=${encodeURIComponent(instrument)}`)
          .then(result => {
            const entries = Object.entries(result.quotes || {});
            if (!entries.length) { failures.push('FYERS returned no quote data.'); return; }
            for (const [symbol, quote] of entries) quoteCache.set(cacheKey(instrument, symbol), { ...quote, receivedAt: Date.now() });
            successfulBatches += 1;
          }).catch(error => { failures.push(error?.message || 'FYERS quote request failed.'); }));
      }
    }
    await Promise.all(jobs);
    if (successfulBatches) {
      persistQuoteCache();
      lastPollAt = Date.now();
      notifySubscribers();
      publishPollStatus(failures.length ? 'partial' : 'ok', failures[0] || '');
      return true;
    } else {
      publishPollStatus('error', failures[0] || 'FYERS did not return quote data.');
      return false;
    }
  } catch {
    // Keep the last successful quote snapshot visible during brief API/network outages.
  } finally {
    polling = false;
  }
}

export async function refreshLiveQuotesNow() {
  return refreshQuotes();
}

function startSharedPoller() {
  if (!pollTimer) pollTimer = window.setInterval(refreshQuotes, 10000);
  if (!visibilityHandlerAttached) {
    document.addEventListener('visibilitychange', () => { appFocused = !document.hidden; if (appFocused && Date.now() - lastPollAt > 9500) refreshQuotes(); });
    window.addEventListener('focus', () => { if (!document.hidden) { appFocused = true; if (Date.now() - lastPollAt > 9500) refreshQuotes(); } });
    window.addEventListener('pagehide', () => { appFocused = false; });
    window.addEventListener('pageshow', () => { appFocused = !document.hidden; if (appFocused) refreshQuotes(); });
    visibilityHandlerAttached = true;
  }
}

export default function useLiveQuotes(symbols, enabled = true, instrument = 'auto') {
  const key = [...new Set((symbols || []).map(value => String(value || '').trim().toUpperCase()).filter(Boolean))].sort().join(',');
  const normalizedSymbols = key ? key.split(',') : [];
  const [quotes, setQuotes] = useState(() => snapshotFor(normalizedSymbols, instrument));

  useEffect(() => {
    if (!enabled || !normalizedSymbols.length) {
      setQuotes({});
      return undefined;
    }
    const subscriber = { symbols: normalizedSymbols, instrument, enabled, onChange: setQuotes };
    subscribers.add(subscriber);
    setQuotes(snapshotFor(normalizedSymbols, instrument));
    startSharedPoller();
    if (Date.now() - lastPollAt > 9500) refreshQuotes();
    return () => { subscribers.delete(subscriber); if (!subscribers.size && pollTimer) { window.clearInterval(pollTimer); pollTimer = null; } };
  }, [enabled, key, instrument]);

  return quotes;
}
