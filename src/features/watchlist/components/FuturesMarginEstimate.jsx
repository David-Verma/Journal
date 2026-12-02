import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../../services/api.js';
import './futures-margin-estimate.css';

export default function FuturesMarginEstimate({ symbol }) {
  const [side, setSide] = useState('Buy');
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function check() {
    setLoading(true);
    setError('');
    setEstimate(null);
    try {
      const result = await api('/fyers/futures-margin-estimate', { method: 'POST', body: JSON.stringify({ symbol, side }) });
      setEstimate(result);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not get the FYERS margin estimate.');
    } finally {
      setLoading(false);
    }
  }

  return <div className="future-margin-estimate">
    <div className="future-margin-controls"><span>Futures margin / 1 lot</span><select value={side} onChange={event => { setSide(event.target.value); setEstimate(null); }} aria-label={`Futures direction for ${symbol}`}><option>Buy</option><option>Sell</option></select><button type="button" onClick={check} disabled={loading}>{loading ? <><RefreshCw size={13} className="spin"/> Checking…</> : estimate ? 'Refresh' : 'Check FYERS margin'}</button></div>
    {estimate && <p className="future-margin-result"><b>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(estimate.marginPerLot)}</b> required · {Number(estimate.lotSize).toLocaleString('en-IN')} units · {estimate.contractSymbol} · future price {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(estimate.futurePrice)} · as of {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(new Date(estimate.asOf))} IST</p>}
    {error && <p className="future-margin-error" role="status">{error}</p>}
  </div>;
}
