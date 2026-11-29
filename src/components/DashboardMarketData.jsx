import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, Building2, ChartNoAxesCombined, Clock3 } from 'lucide-react';
import Modal from './Modal.jsx';
import useLiveQuotes from '../hooks/useLiveQuotes.js';
import { api } from '../services/api.js';
import './dashboard-market-data.css';

const indexCards = [
  { symbol: 'NIFTY50', title: 'NIFTY 50', subtitle: 'NSE · NIFTY', icon: ChartNoAxesCombined },
  { symbol: 'BANKNIFTY', title: 'BANK NIFTY', subtitle: 'NSE · BANKNIFTY', icon: Building2 }
];
const number = value => Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = value => `₹${number(value)}`;
const signed = value => `${Number(value) > 0 ? '+' : Number(value) < 0 ? '−' : ''}${number(Math.abs(Number(value) || 0))}`;
const time = value => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(Number(value) * 1000)) : '';

function makeLine(quote, candles, width, height) {
  const values = (candles || []).slice(-80).map(candle => Number(candle?.[4])).filter(Number.isFinite);
  if (Number.isFinite(Number(quote?.price))) values.push(Number(quote.price));
  if (values.length < 2) return null;
  const minimum = Math.min(...values), maximum = Math.max(...values), spread = maximum - minimum || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * width},${height - 3 - ((value - minimum) / spread) * (height - 8)}`);
  return { polyline: points.join(' '), area: `0,${height} ${points.join(' ')} ${width},${height}`, direction: values.at(-1) >= values[0] ? 'up' : 'down' };
}

function Sparkline({ quote, candles, large = false }) {
  const width = large ? 720 : 300, height = large ? 220 : 74;
  const line = useMemo(() => makeLine(quote, candles, width, height), [quote?.price, candles, width, height]);
  if (!line) return <div className={`market-chart-empty${large ? ' large' : ''}`}>{quote ? 'Chart data will appear after FYERS loads market candles.' : 'Connect FYERS to view live market data.'}</div>;
  return <svg className={`market-sparkline ${large ? 'large' : ''} ${line.direction}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${large ? 'Intraday' : 'Recent'} ${line.direction === 'up' ? 'rising' : 'falling'} price chart`}>
    <defs><linearGradient id={`market-fill-${large ? 'large' : 'small'}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".22"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
    <polygon points={line.area} fill={`url(#market-fill-${large ? 'large' : 'small'})`}/>
    <polyline points={line.polyline} fill="none" stroke="currentColor" strokeWidth={large ? 3 : 2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

function IndexDetail({ item, quote, candles, onClose }) {
  const positive = Number(quote?.change || 0) >= 0;
  return <Modal title={item.title} subtitle="NSE index · Live market data from FYERS" onClose={onClose}>
    <div className="market-detail">
      <div className={`market-detail-price ${positive ? 'up' : 'down'}`}><strong>{quote ? number(quote.price) : '—'}</strong><span>{quote ? `${signed(quote.change)} (${signed(quote.changePercent)}%)` : 'Waiting for live quote'}</span></div>
      <div className="market-detail-chart"><Sparkline quote={quote} candles={candles} large/></div>
      <div className="market-detail-stats">
        {[['Open', quote?.open], ['High', quote?.high], ['Low', quote?.low], ['Previous close', quote?.previousClose], ['Volume', quote?.volume ? Number(quote.volume).toLocaleString('en-IN') : null]].map(([label, value]) => <div key={label}><span>{label}</span><b>{value === null || value === undefined ? '—' : label === 'Volume' ? value : number(value)}</b></div>)}
      </div>
      {quote?.timestamp && <small className="market-detail-time"><Clock3 size={13}/> Latest quote {time(quote.timestamp)} IST · Chart uses five-minute candles</small>}
    </div>
  </Modal>;
}

export default function DashboardMarketData({ stocks = [], onOpenWatchlists, onOpenSettings }) {
  const symbols = useMemo(() => [...indexCards.map(item => item.symbol), ...stocks.map(item => item.symbol)], [stocks]);
  const quotes = useLiveQuotes(symbols);
  const [history, setHistory] = useState({});
  const [selected, setSelected] = useState(null);
  const feedConnected = Boolean(quotes.NIFTY50 || quotes.BANKNIFTY);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const results = await Promise.all(indexCards.map(async item => {
        try { return [item.symbol, await api(`/fyers/index-history?symbol=${item.symbol}`)]; }
        catch { return [item.symbol, null]; }
      }));
      if (active) setHistory(current => Object.fromEntries([...Object.entries(current), ...results.filter(([, value]) => value).map(([key, value]) => [key, value.candles || []])]));
    };
    load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return <section className="dashboard-market-section" aria-label="Live market data">
    <div className="dashboard-market-heading"><div><span className="eyebrow">LIVE MARKET</span><h2>Market overview</h2><p>NSE index prices and your active watchlist, refreshed while this page is open.</p></div><span className={`market-feed-status${feedConnected ? ' connected' : ''}`}><i/>{feedConnected ? 'Live · FYERS' : 'FYERS waiting'}</span></div>
    <div className="dashboard-index-grid">{indexCards.map(item => {
      const quote = quotes[item.symbol];
      const positive = Number(quote?.change || 0) >= 0;
      const Icon = item.icon;
      return <button type="button" key={item.symbol} className={`dashboard-index-card ${quote ? (positive ? 'up' : 'down') : 'waiting'}`} onClick={() => setSelected(item)} aria-label={`More ${item.title} market details`}>
        <div className="dashboard-index-top"><span className="dashboard-index-icon"><Icon size={18}/></span><span className="dashboard-index-title"><b>{item.title}</b><small>{item.subtitle}</small></span><span className="dashboard-index-change">{quote ? `${positive ? '▲' : '▼'} ${signed(quote.changePercent)}%` : '—'}</span></div>
        <div className="dashboard-index-middle"><strong>{quote ? number(quote.price) : '—'}</strong><Sparkline quote={quote} candles={history[item.symbol]}/></div>
        <div className="dashboard-index-bottom"><span>O <b>{quote?.open ? number(quote.open) : '—'}</b></span><span>H <b>{quote?.high ? number(quote.high) : '—'}</b></span><span>L <b>{quote?.low ? number(quote.low) : '—'}</b></span><small>{quote?.timestamp ? <><i/>Live · {time(quote.timestamp)} IST</> : 'Connect FYERS in Settings'}<ArrowUpRight size={13}/></small></div>
      </button>;
    })}</div>

    <section className="dashboard-live-watch panel" aria-label="Your active live watchlist">
      <div className="dashboard-live-watch-head"><div><span className="eyebrow"><Activity size={13}/> YOUR WORKSPACE</span><h3>Live watchlist</h3><p>{stocks.length} active stocks from your named Watchlists.</p></div><button type="button" className="btn subtle" onClick={onOpenWatchlists}>Manage watchlists <ArrowUpRight size={15}/></button></div>
      {stocks.length ? <div className="dashboard-live-table-wrap"><table className="dashboard-live-table"><thead><tr><th>Stock</th><th>Watchlist</th><th>Price</th><th>Change</th><th>Open</th><th>High / low</th></tr></thead><tbody>{stocks.map((stock, index) => {
        const quote = quotes[String(stock.symbol || '').toUpperCase()];
        const positive = Number(quote?.change || 0) >= 0;
        return <tr key={`${stock.symbol}-${stock.watchlistName}-${index}`}><td data-label="Stock"><b>{stock.symbol}</b><small>{stock.stockName || stock.name || ''}</small></td><td data-label="Watchlist">{stock.watchlistName || 'Watchlist'}</td><td data-label="Price" className="market-table-price">{quote ? `₹${number(quote.price)}` : '—'}{quote?.instrumentType === 'Futures' && <small className="market-fut-tag">FUT</small>}</td><td data-label="Change" className={quote ? (positive ? 'up' : 'down') : ''}>{quote ? `${signed(quote.change)} (${signed(quote.changePercent)}%)` : '—'}</td><td data-label="Open">{quote?.open ? `₹${number(quote.open)}` : '—'}</td><td data-label="High / low">{quote?.high ? `₹${number(quote.high)} / ₹${number(quote.low)}` : '—'}</td></tr>;
      })}</tbody></table></div> : <div className="dashboard-live-empty"><span>No active stocks in your Watchlists yet.</span><button type="button" className="text-btn" onClick={onOpenWatchlists}>Add stocks to a named Watchlist <ArrowUpRight size={14}/></button></div>}
      {!quotes.NIFTY50 && !quotes.BANKNIFTY && <p className="dashboard-feed-help">Live quotes need an active FYERS session. <button type="button" onClick={onOpenSettings}>Open Settings</button> to reconnect if needed.</p>}
    </section>
    {selected && <IndexDetail item={selected} quote={quotes[selected.symbol]} candles={history[selected.symbol]} onClose={() => setSelected(null)}/>}
  </section>;
}
