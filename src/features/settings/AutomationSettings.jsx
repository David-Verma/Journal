import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, Check, Download, FileUp, Maximize2, Minimize2, RefreshCw, RotateCcw, Search, Smartphone } from 'lucide-react';
import directory from '../../data/nseStocks.json';
import futuresDirectory from '../../data/nseFuturesLots.json';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import { api } from '../../services/api.js';
import { getLiveFuturesLots, refreshFuturesLots, resolveDefaultFuturesLot, resolveFuturesLot } from '../../utils/futuresLots.js';
import './automation-settings.css';

const stocks = directory.stocks || [];
const stockSymbols = new Set(stocks.map(stock => stock.symbol));
const initialPermission = () => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
const effectiveLot = (symbol, overrides, apiLots) => resolveFuturesLot(symbol, overrides, apiLots) || '';

function parsePdfLotRows(text) {
  const found = new Map();
  const known = [...stocks].sort((a, b) => b.symbol.length - a.symbol.length);
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    for (const stock of known) {
      const escaped = stock.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`(?:^|[^A-Z0-9])(${escaped})(?=$|[^A-Z0-9])`, 'i').exec(line);
      if (!match) continue;
      const afterSymbol = line.slice(match.index + match[0].length);
      const numbers = [...afterSymbol.matchAll(/\b(\d{1,3}(?:,\d{3})*|\d{1,6})\b/g)].map(value => Number(value[1].replaceAll(',', ''))).filter(value => Number.isInteger(value) && value > 0 && value <= 100000);
      if (numbers.length) found.set(stock.symbol, { symbol: stock.symbol, name: stock.name, lotSize: numbers[0] });
      break;
    }
  }
  return [...found.values()];
}

export default function AutomationSettings({ lotOverrides = {}, onLotOverridesChange, pwa }) {
  const [symbol, setSymbol] = useState('');
  const [stockName, setStockName] = useState('');
  const [lotSize, setLotSize] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfRows, setPdfRows] = useState([]);
  const [apiLots, setApiLots] = useState(getLiveFuturesLots);
  const [notificationPermission, setNotificationPermission] = useState(initialPermission);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => localStorage.getItem('record-notifications-enabled') === 'true');
  const [mobileInstalled, setMobileInstalled] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [resumeFullscreen, setResumeFullscreen] = useState(() => localStorage.getItem('record-mobile-fullscreen') === 'true');

  useEffect(() => {
    const update = event => setApiLots(event.detail || getLiveFuturesLots());
    window.addEventListener('record:live-futures-lots', update);
    refreshFuturesLots();
    return () => window.removeEventListener('record:live-futures-lots', update);
  }, []);

  const filteredStocks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const extras = Object.entries(lotOverrides || {}).filter(([symbol]) => !stockSymbols.has(symbol)).map(([symbol, value]) => ({ symbol, name: typeof value === 'object' ? value.name || symbol : symbol }));
    const universe = [...stocks, ...extras];
    if (!query) return universe.filter(stock => effectiveLot(stock.symbol, lotOverrides, apiLots)).slice(0, 12);
    return universe.filter(stock => `${stock.symbol} ${stock.name}`.toLocaleLowerCase().includes(query)).slice(0, 12);
  }, [search, lotOverrides, apiLots]);
  const selectedDefaultLot = resolveDefaultFuturesLot(symbol, apiLots) || '';
  const selectedEffectiveLot = effectiveLot(symbol, lotOverrides, apiLots);
  const customCount = Object.keys(lotOverrides || {}).length;

  useEffect(() => {
    const updateDevice = () => {
      const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      setMobileInstalled(Boolean(pwa.installed && standalone && window.matchMedia('(max-width: 767px)').matches && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)));
      setFullscreenSupported(Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen));
    };
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    updateDevice();
    window.addEventListener('resize', updateDevice);
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => { window.removeEventListener('resize', updateDevice); document.removeEventListener('fullscreenchange', updateFullscreen); };
  }, [pwa.installed]);

  function selectStock(stock) {
    setSymbol(stock.symbol);
    setStockName(stock.name || '');
    setLotSize(String(effectiveLot(stock.symbol, lotOverrides, apiLots) || stock.lotSize || ''));
    setNotice('');
    setError('');
  }

  function saveLot(event) {
    event.preventDefault();
    const key = symbol.trim().toUpperCase();
    const size = Number(lotSize);
    if (!key || !Number.isInteger(size) || size <= 0 || size > 1000000) {
      setError('Enter a stock symbol and a positive whole-number lot size.');
      return;
    }
    onLotOverridesChange({ ...lotOverrides, [key]: { lotSize: size, name: stockName.trim() } });
    setSymbol(key);
    setLotSize(String(size));
    setNotice(`${key} lot size saved. It will sync to your other signed-in devices.`);
    setError('');
  }

  function resetLot() {
    const key = symbol.trim().toUpperCase();
    if (!key) return;
    const next = { ...lotOverrides };
    delete next[key];
    onLotOverridesChange(next);
    setLotSize(String(resolveDefaultFuturesLot(key, apiLots) || ''));
    setNotice(resolveDefaultFuturesLot(key, apiLots) ? `${key} restored to the latest FYERS lot size.` : `${key} custom lot size removed.`);
    setError('');
  }

  async function enableNotifications() {
    setError('');
    if (!('Notification' in window)) { setNotificationPermission('unsupported'); return; }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    setNotificationPermission(permission);
    if (permission !== 'granted') { setNotificationsEnabled(false); localStorage.removeItem('record-notifications-enabled'); setError('Allow notifications in your browser settings to receive RECORD activity alerts.'); return; }
    localStorage.setItem('record-notifications-enabled', 'true');
    setNotificationsEnabled(true);
    try { const registration = await navigator.serviceWorker.ready; await registration.showNotification('RECORD notifications enabled', { body: 'Trade activity alerts will appear while you use RECORD.', icon: '/record-icon-192.png' }); } catch { /* The app can still use in-page alerts. */ }
  }

  function disableNotifications() {
    localStorage.removeItem('record-notifications-enabled');
    setNotificationsEnabled(false);
  }

  async function toggleFullscreen() {
    setError('');
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        localStorage.setItem('record-mobile-fullscreen', 'false');
        setResumeFullscreen(false);
      }
      else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        localStorage.setItem('record-mobile-fullscreen', 'true');
        setResumeFullscreen(true);
      }
      else throw new Error('This browser does not support immersive full screen.');
    } catch (fullscreenError) {
      setError(fullscreenError.message || 'Full screen could not be enabled. Check your browser permissions.');
    }
  }

  async function readPdf(file) {
    if (!file) return;
    setBusy(true); setError(''); setNotice(''); setPdfRows([]);
    try {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('Choose a PDF file.');
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a PDF smaller than 8 MB.');
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read that PDF.'));
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.readAsDataURL(file);
      });
      const result = await api('/lot-sizes/parse-pdf', { method: 'POST', body: JSON.stringify({ base64 }) });
      const parsed = parsePdfLotRows(result.text);
      if (!parsed.length) throw new Error('No stock lot sizes were recognized. Use a text-based PDF or enter the values manually.');
      setPdfRows(parsed);
      setNotice(`Review ${parsed.length} detected values before saving; PDF text extraction can need corrections.`);
    } catch (pdfError) { setError(pdfError.message || 'Could not read the PDF.'); }
    finally { setBusy(false); }
  }

  function savePdfRows() {
    if (pdfRows.some(row => !Number.isInteger(Number(row.lotSize)) || Number(row.lotSize) <= 0 || Number(row.lotSize) > 1000000)) {
      setError('Correct every detected lot size to a positive whole number before saving.');
      return;
    }
    const next = { ...lotOverrides };
    for (const row of pdfRows) {
      const size = Number(row.lotSize);
      if (row.symbol && Number.isInteger(size) && size > 0 && size <= 1000000) next[row.symbol] = { lotSize: size, name: row.name || '' };
    }
    onLotOverridesChange(next);
    setNotice(`${pdfRows.length} reviewed lot sizes saved and synced.`);
    setError('');
    setPdfRows([]);
  }

  return <section className="panel settings-card automation-settings">
    <div className="settings-card-heading"><div><span className="eyebrow">APP &amp; TRADING DATA</span><h2>App, notifications &amp; lot sizes</h2><p>Install RECORD, manage alerts, and maintain editable NSE lot sizes for your stock pickers.</p></div><span className="settings-security-icon"><Smartphone size={19}/></span></div>

    <div className="automation-pwa-row">
      <div className="automation-status-icon"><Smartphone size={19}/></div>
      <div className="automation-row-copy"><b>{pwa.installed ? 'RECORD is installed' : 'Install RECORD on this device'}</b><small>{pwa.online ? 'Online. Your journal syncs with your account.' : 'Offline. Cached journal data is available; reconnect before editing.'}</small></div>
      {pwa.installable && <button className="btn primary" type="button" onClick={pwa.install}><Download size={15}/> Install app</button>}
      {!pwa.installable && !pwa.installed && <span className="automation-inline-note">Use your browser menu and choose “Add to Home Screen” or “Install app”.</span>}
    </div>
    {pwa.updateAvailable && <div className="automation-update-row"><span>A RECORD update is ready.</span><button className="btn subtle" type="button" onClick={pwa.applyUpdate}><RefreshCw size={15}/> Update app</button></div>}

    <div className="automation-notification-row">
      <div className="automation-status-icon">{notificationsEnabled ? <Bell size={19}/> : <BellOff size={19}/>}</div>
      <div className="automation-row-copy"><b>Mobile change notifications</b><small>Get a phone alert after a change is saved to your account while the installed mobile app is open. Permission: {notificationPermission}.</small></div>
      {!mobileInstalled ? <span className="automation-inline-note">Available in the installed mobile app</span> : notificationsEnabled ? <button className="btn subtle" type="button" onClick={disableNotifications}>Turn off</button> : <button className="btn subtle" type="button" onClick={enableNotifications} disabled={notificationPermission === 'unsupported'}>Enable notifications</button>}
    </div>

    {mobileInstalled && <div className="automation-fullscreen-row">
      <div className="automation-status-icon">{fullscreen ? <Minimize2 size={19}/> : <Maximize2 size={19}/>}</div>
      <div className="automation-row-copy"><b>Mobile immersive full screen</b><small>{!fullscreenSupported ? 'This mobile browser does not allow apps to hide its system bars.' : fullscreen ? 'Full screen is on. Tap below to restore the phone status bar.' : resumeFullscreen ? 'Saved on. After relaunch, tap once to restore full screen.' : 'Hide the phone status bar while using the installed RECORD app. Your browser may show an exit hint.'}</small>{fullscreenSupported && <label className="automation-fullscreen-pref"><input type="checkbox" checked={resumeFullscreen} onChange={event => {const checked=event.target.checked;localStorage.setItem('record-mobile-fullscreen',String(checked));setResumeFullscreen(checked);}}/><span>Resume full screen on next launch</span></label>}</div>
      <button className="btn subtle" type="button" onClick={toggleFullscreen} disabled={!fullscreenSupported}>{fullscreen ? 'Exit full screen' : 'Enter full screen'}</button>
    </div>}

    <div className="automation-lots-heading"><div><h3>Stock futures lot sizes</h3><p>{stocks.length.toLocaleString('en-IN')} NSE stocks plus custom entries · {apiLots.size.toLocaleString('en-IN')} live FYERS lots · {futuresDirectory.stocks.length} offline defaults · {customCount} personal overrides.</p></div>
      <label className="automation-pdf-button"><FileUp size={15}/>{busy ? 'Reading PDF…' : 'Import PDF'}<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={event => { readPdf(event.target.files?.[0]); event.target.value = ''; }}/></label>
    </div>
    <p className="automation-lots-note">Choose a stock to prefill its current quantity. Personal changes sync with your account; all quantity fields remain editable. PDF values are shown for review before saving.</p>

    <form className="automation-lot-form" onSubmit={saveLot}>
      <label>Stock / symbol<StockAutocomplete value={symbol} onChange={event => { setSymbol(event.target.value.toUpperCase()); setStockName(''); setLotSize(effectiveLot(event.target.value, lotOverrides, apiLots) ? String(effectiveLot(event.target.value, lotOverrides, apiLots)) : ''); }} onSelect={selectStock} placeholder="Search the 1,501 stocks or type a symbol" autoComplete="off"/></label>
      <label>Stock name (optional)<input value={stockName} onChange={event => setStockName(event.target.value)} placeholder="Company name"/></label>
      <label>NSE Dec-26 lot<input value={selectedDefaultLot || 'Not in current F&O list'} readOnly/></label>
      <label>Current lot size<input type="number" min="1" max="1000000" step="1" value={lotSize} onChange={event => setLotSize(event.target.value)} placeholder="Enter whole-number quantity"/></label>
      <div className="automation-lot-actions"><button className="btn primary" type="submit"><Check size={15}/> Save lot size</button><button className="btn subtle" type="button" onClick={resetLot} disabled={!symbol || !lotOverrides[symbol.trim().toUpperCase()]}><RotateCcw size={15}/> Restore NSE default</button>{selectedEffectiveLot && <small>Applied quantity: {Number(selectedEffectiveLot).toLocaleString('en-IN')}</small>}</div>
    </form>
    {error && <p className="automation-feedback error" role="alert">{error}</p>}
    {notice && <p className="automation-feedback" role="status">{notice}</p>}

    {pdfRows.length > 0 && <div className="automation-pdf-review"><div className="automation-pdf-review-head"><div><b>Review detected lot sizes</b><small>Check every value against the source PDF before importing.</small></div><button className="btn primary" type="button" onClick={savePdfRows}><Check size={15}/> Save reviewed values</button></div><div className="automation-pdf-review-list">{pdfRows.map((row, index) => <label key={`${row.symbol}-${index}`}><span><b>{row.symbol}</b><small>{row.name}</small></span><input aria-label={`Lot size for ${row.symbol}`} type="number" min="1" step="1" value={row.lotSize} onChange={event => setPdfRows(current => current.map((item, rowIndex) => rowIndex === index ? { ...item, lotSize: event.target.value } : item))}/></label>)}</div></div>}

    <div className="automation-stock-directory"><div className="automation-directory-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a stock and inspect its current lot size" aria-label="Search stocks and lot sizes"/></div>
      <div className="automation-stock-list">{filteredStocks.map(stock => { const applied = effectiveLot(stock.symbol, lotOverrides, apiLots); return <button type="button" key={stock.symbol} onClick={() => selectStock({ ...stock, lotSize: applied })}><span><b>{stock.symbol}</b><small>{stock.name}</small></span><span className={applied ? 'has-lot' : 'no-lot'}>{applied ? `Qty ${Number(applied).toLocaleString('en-IN')}` : 'No F&O lot'}{lotOverrides[stock.symbol] && <i>Custom</i>}</span></button>; })}</div>
      {!filteredStocks.length && <p className="automation-feedback">No matching NSE stock. You can still type its symbol and enter a manual lot size above.</p>}
    </div>
  </section>;
}
