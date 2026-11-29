import React from 'react';
import { money } from '../utils/trading.js';
import './live-price.css';

export default function LivePrice({ quote, compact = false }) {
  if (!quote || !Number.isFinite(Number(quote.price))) return null;
  const change = Number(quote.change || 0);
  return <small className={`live-price${compact ? ' compact' : ''} ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`} title={`${quote.instrumentType === 'Futures' ? `Nearest futures contract${quote.expiry ? `, expires ${new Date(quote.expiry).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}` : ''}` : 'Equity quote'} · Latest FYERS traded price; refreshes about every 10 seconds while this page is open`}>
    <span className="live-price-dot"/>LTP {money(quote.price)}{quote.instrumentType === 'Futures' && <span className="live-price-source">FUT</span>}
  </small>;
}
