import React from 'react';
import { money } from '../utils/trading.js';
import './live-price.css';

export default function LivePrice({ quote, compact = false }) {
  if (!quote || !Number.isFinite(Number(quote.price))) return null;
  const change = Number(quote.change || 0);
  return <small className={`live-price${compact ? ' compact' : ''} ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`} title="Latest FYERS traded price; refreshes about every 10 seconds while this page is open">
    <span className="live-price-dot"/>LTP {money(quote.price)}
  </small>;
}
