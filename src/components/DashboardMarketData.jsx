import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Building2, ChartNoAxesCombined, TrendingUp, Briefcase, Trophy, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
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
const time = value => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(Number(value))) : '';
const isFresh = quote => Number(quote?.receivedAt) > 0 && Date.now() - Number(quote.receivedAt) < 25000;
const exchangeTime = quote => { const value = Number(quote?.timestamp); return value > 0 ? time(value < 1e12 ? value * 1000 : value) : ''; };
const quoteTimeLabel = quote => { const stamp = Number(quote?.receivedAt) || (Number(quote?.timestamp) > 0 ? Number(quote.timestamp) * (Number(quote.timestamp) < 1e12 ? 1000 : 1) : 0); if (!stamp) return 'Waiting for FYERS'; const age = Math.max(0, Math.floor((Date.now() - stamp) / 1000)); const freshness = isFresh(quote) ? 'Updated' : 'Last refresh'; const clock = time(stamp); const ageText = age < 60 ? `${age}s ago` : age < 3600 ? `${Math.floor(age / 60)}m ago` : `${Math.floor(age / 3600)}h ${Math.floor(age % 3600 / 60)}m ago`; return `${freshness} · ${clock} IST · ${ageText}`; };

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

export default function DashboardMarketData({ onOpenSettings, onOpenChart, onOpenTrades, onOpenWinRate, nativePremium = false, desktopCompact = false, openTradesCount = 0, winRate = 0, children }) {
  const symbols = useMemo(() => indexCards.map(item => item.symbol), []);
  const quotes = useLiveQuotes(symbols);
  const [history, setHistory] = useState({});
  const [, setQuoteClock] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setQuoteClock(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const [connection, setConnection] = useState({state:'checking'});
  const [quotePollStatus, setQuotePollStatus] = useState({state:'waiting',message:''});
  useEffect(() => { const onStatus = event => setQuotePollStatus(event.detail || {state:'waiting',message:''}); window.addEventListener('record:fyers-poll-status', onStatus); return () => window.removeEventListener('record:fyers-poll-status', onStatus); }, []);
  const feedConnected = Boolean(quotes.NIFTY50 || quotes.BANKNIFTY);
  useEffect(() => {
    let active=true, checking=false;
    const check=async()=>{if(checking)return;checking=true;try{const result=await api('/fyers/status');if(active)setConnection({...result,state:result.connected&&result.reachable?'connected':'error'});}catch(error){if(active)setConnection({state:'error',message:error.message||'FYERS connection check failed'});}finally{checking=false;}};
    check();const timer=window.setInterval(check,10000);const onVisible=()=>{if(!document.hidden)check();};document.addEventListener('visibilitychange',onVisible);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[]);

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

  if (desktopCompact) return <>
    {indexCards.map(item => {
      const quote=quotes[item.symbol],positive=Number(quote?.changePercent||0)>=0;
      return <button type="button" key={item.symbol} className="panel laptop-demo-tile laptop-demo-market-tile" onClick={() => onOpenChart?.({symbol:item.symbol,name:item.title})} aria-label={`Open ${item.title} live chart`}>
        <span>{item.title}</span><strong>{quote?number(quote.price):'—'}</strong>
        <small className={quote?(positive?'positive':'negative'):''}>{quote?`${positive?'▲':'▼'} ${signed(quote.changePercent)}% · ${quoteTimeLabel(quote)}`:'Connect FYERS to load live market data'}</small>
      </button>;
    })}
  </>;

  return <section className="dashboard-market-section" aria-label="Live market data">
    {nativePremium&&<div className="premium-market-stats" aria-label="Market and account statistics">
      <button type="button" className="premium-market-stat stat-nifty" onClick={() => onOpenChart?.({ symbol: 'NIFTY50', name: 'NIFTY 50' })} aria-label="Open NIFTY 50 live chart"><TrendingUp size={22}/><b>{quotes.NIFTY50?((Number(quotes.NIFTY50.changePercent)>=0?'+':'')+Number(quotes.NIFTY50.changePercent).toFixed(2)+'%'):'—'}</b><span>NIFTY 50</span></button>
      <button type="button" className="premium-market-stat stat-bank" onClick={() => onOpenChart?.({ symbol: 'BANKNIFTY', name: 'BANK NIFTY' })} aria-label="Open Bank NIFTY live chart"><Building2 size={22}/><b>{quotes.BANKNIFTY?((Number(quotes.BANKNIFTY.changePercent)>=0?'+':'')+Number(quotes.BANKNIFTY.changePercent).toFixed(2)+'%'):'—'}</b><span>BANK NIFTY</span></button>
      <button type="button" className="premium-market-stat stat-open" onClick={onOpenTrades} aria-label={`Open trades tab, ${openTradesCount} open positions`}><Briefcase size={22}/><b>{openTradesCount}</b><span>Open Trades</span></button>
      <button type="button" className="premium-market-stat stat-win" onClick={onOpenWinRate} aria-label={`Open win rate details, ${Number(winRate).toFixed(0)} percent`}><Trophy size={22}/><b>{Number(winRate).toFixed(0)}%</b><span>Win Rate</span></button>
    </div>}
    {nativePremium&&children}
    <div className="dashboard-market-heading"><div><span className="eyebrow">LIVE MARKET</span><h2>Market overview</h2><p>NIFTY 50 and Bank NIFTY, refreshed while this page is open.</p></div><button type="button" className={`market-feed-status connection-${quotePollStatus.state==='error'?'error':connection.state}`} onClick={onOpenSettings} aria-label="Open FYERS connection settings"><i/>{quotePollStatus.state==='error'?<><AlertCircle size={14}/> Data feed error</>:connection.state==='checking'?<><RefreshCw size={13}/> Connecting</>:connection.state==='connected'?<><CheckCircle2 size={14}/> Connected</>:<><AlertCircle size={14}/> Connection error</>}</button></div>
    <div className="dashboard-index-grid">{indexCards.map(item => {
      const quote = quotes[item.symbol];
      const positive = Number(quote?.change || 0) >= 0;
      const Icon = item.icon;
      return <button type="button" key={item.symbol} className={`dashboard-index-card ${quote ? (positive ? 'up' : 'down') : 'waiting'}`} onClick={() => onOpenChart?.({ symbol: item.symbol, name: item.title })} aria-label={`Open full chart for ${item.title}`}>
        <div className="dashboard-index-top"><span className="dashboard-index-icon"><Icon size={18}/></span><span className="dashboard-index-title"><b>{item.title}</b><small>{item.subtitle}</small></span><span className="dashboard-index-change">{quote ? `${positive ? '▲' : '▼'} ${signed(quote.changePercent)}%` : '—'}</span></div>
        <div className="dashboard-index-middle"><strong>{quote ? number(quote.price) : '—'}</strong><Sparkline quote={quote} candles={history[item.symbol]}/></div>
        <div className="dashboard-index-bottom"><span>O <b>{quote?.open ? number(quote.open) : '—'}</b></span><span>H <b>{quote?.high ? number(quote.high) : '—'}</b></span><span>L <b>{quote?.low ? number(quote.low) : '—'}</b></span><small title={exchangeTime(quote) ? `FYERS exchange tick: ${exchangeTime(quote)} IST` : 'Time this app last fetched the FYERS quote'}>{quote?.receivedAt ? <><i/>{quoteTimeLabel(quote)}</> : 'Waiting for FYERS'}<ArrowUpRight size={13}/></small></div>
      </button>;
    })}</div>

    {quotePollStatus.state==='error' && <p className="dashboard-feed-help" role="status">FYERS quote refresh failed: {quotePollStatus.message || 'No fresh quote received.'} Cached prices are shown until the next successful update.</p>}
    {quotePollStatus.state==='partial' && <p className="dashboard-feed-help" role="status">Some FYERS quotes could not refresh: {quotePollStatus.message}</p>}
    {!quotes.NIFTY50 && !quotes.BANKNIFTY && <p className="dashboard-feed-help">FYERS connection: {connection.state==='checking'?'checking…':connection.state==='connected'?'connected':'not connected'}. <button type="button" onClick={onOpenSettings}>Open connection settings</button>.</p>}
  </section>;
}
