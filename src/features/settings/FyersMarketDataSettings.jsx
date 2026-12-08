import React, { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, Link2, Unplug, Gauge } from 'lucide-react';
import { api } from '../../services/api.js';
import './fyers-market-data-settings.css';

export default function FyersMarketDataSettings() {
  const [status, setStatus] = useState({ configured: false, connected: false, expiresAt: null });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadStatus = useCallback(async () => {
    try { setStatus(await api('/fyers/status')); }
    catch (loadError) { setError(loadError.message || 'Could not check FYERS connection.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('fyers') === 'connected') setMessage('FYERS connected. Live prices are now enabled.');
    const callbackError = url.searchParams.get('fyers_error');
    if (callbackError) setError(callbackError);
    if (url.searchParams.has('fyers') || url.searchParams.has('fyers_error')) {
      url.searchParams.delete('fyers'); url.searchParams.delete('fyers_error');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    loadStatus();
  }, [loadStatus]);

  async function connect() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api('/fyers/connect', { method: 'POST', body: JSON.stringify({}) });
      window.location.assign(result.url);
    } catch (connectError) {
      setError(connectError.message || 'Could not start the FYERS login.');
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true); setError(''); setMessage('');
    try {
      await api('/fyers/disconnect', { method: 'DELETE' });
      await loadStatus();
      setMessage('FYERS disconnected.');
    } catch (disconnectError) { setError(disconnectError.message || 'Could not disconnect FYERS.'); }
    finally { setBusy(false); }
  }

  const expires = status.expiresAt ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(status.expiresAt)) : '';

  return <section className="panel settings-card fyers-market-settings">
    <div className="settings-card-heading"><div><span className="eyebrow">LIVE MARKET DATA</span><h2>FYERS connection</h2><p>Show the latest price inline for today’s pending stocks, open trades, and pending Sheets rows.</p></div><span className="settings-security-icon"><Activity size={19}/></span></div>
    <div className={`fyers-connection-status ${status.connected ? 'connected' : ''}`}><span>{status.connected ? <CheckCircle2 size={17}/> : <Activity size={17}/>}</span><div><b>{loading ? 'Checking connection...' : status.connected ? 'FYERS connected' : status.configured ? 'FYERS ready to connect' : 'Backend setup required'}</b><small>{status.connected ? `Daily session expires at ${expires} IST; reconnect after expiry.` : status.configured ? 'Connect your FYERS account to start receiving live quotes.' : 'Add the FYERS app settings to the backend environment, then reconnect to check.'}</small></div></div>
    {error && <p className="fyers-settings-message error" role="alert">{error}</p>}{message && <p className="fyers-settings-message" role="status">{message}</p>}
    <div className="fyers-settings-actions"><button className="btn primary" type="button" onClick={connect} disabled={loading || busy || !status.configured}><Link2 size={16}/>{busy ? 'Connecting...' : status.connected ? 'Reconnect FYERS' : 'Connect FYERS'}</button>{status.connected && <button className="btn subtle" type="button" onClick={disconnect} disabled={busy}><Unplug size={16}/> Disconnect</button>}</div>
    <div className="fyers-api-usage"><div className="fyers-api-usage-heading"><span><Gauge size={17}/></span><div><b>FYERS API request limits</b><small>Published Standard plan · Data APIs</small></div></div><div className="fyers-api-usage-grid"><div><b>5</b><span>Requests / second</span></div><div><b>50</b><span>Requests / minute</span></div><div><b>5,000</b><span>Requests / day</span></div></div><p>FYERS does not expose an API for exact used or remaining account-wide requests. RECORD cannot read usage from other apps, so it will not display a guessed balance.</p></div><small className="fyers-settings-footnote">RECORD only reads quote data. It does not place or modify orders.</small>
  </section>;
}
