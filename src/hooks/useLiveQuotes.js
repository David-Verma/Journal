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
let lastClosePollKey = '';
let visibilityHandlerAttached = false;
let appFocused = typeof document === 'undefined' ? true : !document.hidden;
function publishPollStatus(state, message = '') { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('record:fyers-poll-status', { detail: { state, message, at: Date.now() } })); }
const isNseMarketHours = () => { const now = new Date(); const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now); const values = Object.fromEntries(parts.map(part => [part.type, part.value])); const minutes = Number(values.hour) * 60 + Number(values.minute); const date = `${values.year}-${values.month}-${values.day}`; return !['Sat', 'Sun'].includes(values.weekday) && !isNseHoliday(date) && minutes >= 555 && minutes < 930; };
const indiaDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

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

async function refreshQuotes({ force = false, symbols = null, symbolGroups = null, instrument: requestedInstrument = 'auto' } = {}) {
  if (polling || (!force && (!appFocused || (typeof document !== 'undefined' && document.hidden)))) return false;
  const marketOpen = isNseMarketHours();
  const closeDate = indiaDate();
  const groups = new Map();
  if (symbolGroups) {
    for (const [instrument, values] of Object.entries(symbolGroups)) {
      const unique = [...new Set((values || []).map(value => String(value || '').trim().toUpperCase()).filter(Boolean))];
      if (unique.length) groups.set(instrument, new Set(unique));
    }
  } else if (symbols) {
    const unique = [...new Set(symbols.map(value => String(value || '').trim().toUpperCase()).filter(Boolean))];
    if (unique.length) groups.set(requestedInstrument, new Set(unique));
  } else {
    for (const subscriber of subscribers) {
      if (!subscriber.enabled) continue;
      if (!groups.has(subscriber.instrument)) groups.set(subscriber.instrument, new Set());
      for (const symbol of subscriber.symbols) groups.get(subscriber.instrument).add(symbol);
    }
  }
  if (!groups.size) return false;
  const closePollKey = `${closeDate}:${[...groups].map(([instrument, names]) => `${instrument}:${[...names].sort().join(',')}`).sort().join('|')}`;
  if (!marketOpen && !force && lastClosePollKey === closePollKey) return false;

  polling = true;
  try {
    const jobs = [];
    const failures = [];
    let successfulBatches = 0;
    let cacheChanged = false;
    const closingBasis = !marketOpen;
    for (const [instrument, symbolSet] of groups) {
      const symbols = [...symbolSet];
      for (let index = 0; index < symbols.length; index += 50) {
        const batch = symbols.slice(index, index + 50);
        jobs.push(api(`/fyers/quotes?symbols=${encodeURIComponent(batch.join(','))}&instrument=${encodeURIComponent(instrument)}${closingBasis ? '&basis=close' : ''}`)
          .then(result => {
            const entries = Object.entries(result.quotes || {});
            const received = new Set(entries.map(([symbol]) => symbol));
            if (received.size < batch.length) failures.push('FYERS did not return a price for every requested symbol.');
            for (const symbol of batch) {
              if (closingBasis && !received.has(symbol)) cacheChanged = quoteCache.delete(cacheKey(instrument, symbol)) || cacheChanged;
            }
            for (const [symbol, quote] of entries) { quoteCache.set(cacheKey(instrument, symbol), { ...quote, receivedAt: Date.now() }); cacheChanged = true; }
            if (!entries.length) return;
            successfulBatches += 1;
          }).catch(error => { failures.push(error?.message || 'FYERS quote request failed.'); }));
      }
    }
    await Promise.all(jobs);
    if (closingBasis) lastClosePollKey = closePollKey;
    if (successfulBatches || cacheChanged) {
      persistQuoteCache();
      lastPollAt = Date.now();
      notifySubscribers();
    }
    if (successfulBatches) {
      publishPollStatus(failures.length ? 'partial' : 'ok', failures[0] || '');
      return failures.length === 0;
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
  return refreshQuotes({ force: true });
}

export async function refreshSymbolsQuotesNow(symbols, instrument = 'auto') {
  return refreshQuotes({ force: true, symbols, instrument });
}

export async function refreshQuoteGroupsNow(symbolGroups) {
  for (let attempt = 0; polling && attempt < 120; attempt += 1) await new Promise(resolve => setTimeout(resolve, 100));
  return refreshQuotes({ force: true, symbolGroups });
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
