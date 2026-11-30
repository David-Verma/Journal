import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

export default function useLiveQuotes(symbols, enabled = true, instrument = 'auto') {
  const key = [...new Set((symbols || []).map(value => String(value || '').trim().toUpperCase()).filter(Boolean))].sort().join(',');
  const [quotes, setQuotes] = useState({});

  useEffect(() => {
    if (!enabled || !key) { setQuotes({}); return undefined; }
    let active = true;
    const load = async () => {
      try {
        const requested = key.split(',');
        const batches = [];
        for (let index = 0; index < requested.length; index += 50) batches.push(requested.slice(index, index + 50));
        const results = await Promise.all(batches.map(batch => api(`/fyers/quotes?symbols=${encodeURIComponent(batch.join(','))}&instrument=${encodeURIComponent(instrument)}`)));
        if (active) setQuotes(Object.assign({}, ...results.map(result => result.quotes || {})));
      } catch {
        if (active) setQuotes(current => current);
      }
    };
    load();
    const timer = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [enabled, key, instrument]);

  return quotes;
}
