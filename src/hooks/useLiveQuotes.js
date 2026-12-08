import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

// One shared quote poller for the whole RECORD workspace.
// Route changes only change subscriptions; cached prices remain available.
const quoteCache = new Map();
const subscribers = new Set();
let pollTimer = null;
let polling = false;
let lastPollAt = 0;
let visibilityHandlerAttached = false;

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
  if (polling || (typeof document !== 'undefined' && document.hidden)) return;
  const groups = new Map();
  for (const subscriber of subscribers) {
    if (!subscriber.enabled) continue;
    if (!groups.has(subscriber.instrument)) groups.set(subscriber.instrument, new Set());
    for (const symbol of subscriber.symbols) groups.get(subscriber.instrument).add(symbol);
  }
  if (!groups.size) return;

  polling = true;
  try {
    const jobs = [];
    for (const [instrument, symbolSet] of groups) {
      const symbols = [...symbolSet];
      for (let index = 0; index < symbols.length; index += 50) {
        const batch = symbols.slice(index, index + 50);
        jobs.push(api(`/fyers/quotes?symbols=${encodeURIComponent(batch.join(','))}&instrument=${encodeURIComponent(instrument)}`)
          .then(result => {
            for (const [symbol, quote] of Object.entries(result.quotes || {})) {
              quoteCache.set(cacheKey(instrument, symbol), quote);
            }
          }).catch(() => {}));
      }
    }
    await Promise.all(jobs);
    lastPollAt = Date.now();
    notifySubscribers();
  } catch {
    // Keep the last successful quote snapshot visible during brief API/network outages.
  } finally {
    polling = false;
  }
}

function startSharedPoller() {
  if (!pollTimer) pollTimer = window.setInterval(refreshQuotes, 10000);
  if (!visibilityHandlerAttached) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - lastPollAt > 1500) refreshQuotes();
    });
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
    if (Date.now() - lastPollAt > 1500) refreshQuotes();
    return () => { subscribers.delete(subscriber); };
  }, [enabled, key, instrument]);

  return quotes;
}
