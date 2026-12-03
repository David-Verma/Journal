import React, { useEffect, useMemo, useState } from 'react';
import { Maximize2, RefreshCw, X } from 'lucide-react';
import { api } from '../../services/api.js';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import './market-chart.css';

const money = value => Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatTime = (value, daily) => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', ...(daily ? { day: '2-digit', month: 'short' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}).format(new Date(Number(value) * 1000));

function ema(candles, index, field) {
  const alpha = 2 / 45;
  let value = Number(candles[0]?.[field]);
  for (let position = 1; position <= index; position += 1) value = Number(candles[position][field]) * alpha + value * (1 - alpha);
  return value;
}

function ChartCanvas({ candles, interval }) {
  const width = 1100, height = 590, left = 74, right = 72, top = 28, bottom = 68;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const daily = interval === 'D';
  const data = useMemo(() => candles.map((row, index) => ({
    time: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) || 0,
    emaOpen: ema(candles, index, 1), emaClose: ema(candles, index, 4)
  })), [candles]);
  if (!data.length) return null;
  const minimum = Math.min(...data.map(item => item.low), ...data.map(item => item.emaOpen), ...data.map(item => item.emaClose));
  const maximum = Math.max(...data.map(item => item.high), ...data.map(item => item.emaOpen), ...data.map(item => item.emaClose));
  const pad = (maximum - minimum || maximum * 0.02) * 0.08;
  const min = minimum - pad, max = maximum + pad;
  const y = value => top + (max - value) / (max - min) * plotHeight;
  const x = index => left + (index / Math.max(data.length - 1, 1)) * plotWidth;
  const candleWidth = Math.max(1, Math.min(9, plotWidth / data.length * 0.65));
  const line = key => data.map((item, index) => `${index ? 'L' : 'M'}${x(index).toFixed(2)},${y(item[key]).toFixed(2)}`).join(' ');
  const tickIndexes = Array.from({ length: 7 }, (_, index) => Math.round(index * (data.length - 1) / 6));
  const volumeMax = Math.max(1, ...data.map(item => item.volume));
  const volumeHeight = 48;
  return <svg className="market-chart-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${daily ? 'Daily' : '10 minute'} candlestick chart with EMA 44 of open and close`}>
    <rect x={left} y={top} width={plotWidth} height={plotHeight + bottom - 8} fill="transparent"/>
    {Array.from({ length: 6 }, (_, index) => {
      const value = max - (max - min) * index / 5;
      return <g key={`y${index}`}><line x1={left} x2={width - right} y1={y(value)} y2={y(value)} className="market-chart-gridline"/><text x={width - right + 10} y={y(value) + 4} className="market-chart-axis-label">{money(value)}</text></g>;
    })}
    {tickIndexes.map((position, index) => <g key={`x${index}`}><line x1={x(position)} x2={x(position)} y1={top} y2={top + plotHeight} className="market-chart-gridline vertical"/><text x={x(position)} y={height - 14} textAnchor="middle" className="market-chart-axis-label">{formatTime(data[position].time, daily)}</text></g>)}
    {data.map((item, index) => {
      const center = x(index), openY = y(item.open), closeY = y(item.close), up = item.close >= item.open;
      const color = up ? 'var(--chart-up)' : 'var(--chart-down)';
      const bodyY = Math.min(openY, closeY), bodyHeight = Math.max(1, Math.abs(openY - closeY));
      const volY = top + plotHeight + 9 + (volumeHeight - item.volume / volumeMax * volumeHeight);
      return <g key={item.time}>
        <title>{`${formatTime(item.time, daily)} · O ${money(item.open)} · H ${money(item.high)} · L ${money(item.low)} · C ${money(item.close)}`}</title>
        <line x1={center} x2={center} y1={y(item.high)} y2={y(item.low)} stroke={color} strokeWidth="1.2"/>
        <rect x={center - candleWidth / 2} y={bodyY} width={candleWidth} height={bodyHeight} fill={color}/>
        <rect x={center - candleWidth / 2} y={volY} width={candleWidth} height={Math.max(1, top + plotHeight + 9 + volumeHeight - volY)} fill={color} opacity=".38"/>
      </g>;
    })}
    <path d={line('emaClose')} fill="none" stroke="var(--chart-up)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    <path d={line('emaOpen')} fill="none" stroke="var(--chart-down)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    <text x={left} y={height - 14} className="market-chart-volume-label">VOLUME</text>
  </svg>;
}

export default function MarketChartModal({ item, onClose }) {
  const [interval, setInterval] = useState('10');
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const quoteKey = item?.symbol || '';
  const quotes = useLiveQuotes(quoteKey ? [quoteKey] : []);
  const quote = quotes[String(quoteKey).toUpperCase()];

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setCandles([]);
    const query = new URLSearchParams({ symbol: item.symbol, resolution: interval });
    if (item.expiry) query.set('expiry', item.expiry);
    api(`/fyers/chart-history?${query}`)
      .then(result => { if (active) setCandles(result.candles || []); })
      .catch(loadError => { if (active) setError(loadError.message || 'Could not load chart history.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [item.symbol, interval]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = event => { if (event.key === 'Escape') onClose(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', closeOnEscape); };
  }, [onClose]);

  const latest = candles.at(-1);
  return <div className="market-chart-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="market-chart-window" role="dialog" aria-modal="true" aria-label={`${item.name || item.symbol} price chart`}>
      <header className="market-chart-header"><div className="market-chart-title"><span className="market-chart-mark"><Maximize2 size={17}/></span><div><b>{item.name || item.symbol}</b><small>{item.symbol} · FYERS market candles</small></div></div><div className="market-chart-header-price">{quote?.price > 0 ? <><b>₹{money(quote.price)}</b><small>Live price</small></> : latest ? <><b>₹{money(latest[4])}</b><small>Latest candle</small></> : null}</div><button type="button" className="icon-btn" onClick={onClose} aria-label="Close chart"><X size={19}/></button></header>
      <div className="market-chart-toolbar"><div className="market-chart-intervals" role="group" aria-label="Chart interval"><button type="button" className={interval === '10' ? 'active' : ''} onClick={() => setInterval('10')}>10 min</button><button type="button" className={interval === 'D' ? 'active' : ''} onClick={() => setInterval('D')}>1 day</button></div><span className="market-chart-indicator"><i className="close-line"/> EMA 44 Close</span><span className="market-chart-indicator"><i className="open-line"/> EMA 44 Open</span><span className="market-chart-last">O {latest ? money(latest[1]) : '—'} · H {latest ? money(latest[2]) : '—'} · L {latest ? money(latest[3]) : '—'} · C {latest ? money(latest[4]) : '—'}</span></div>
      <div className="market-chart-body">{loading ? <div className="market-chart-state"><RefreshCw className="spin" size={21}/> Loading {interval === 'D' ? 'daily' : '10 minute'} candles…</div> : error ? <div className="market-chart-state error">{error}</div> : <ChartCanvas candles={candles} interval={interval}/>}</div>
      <footer className="market-chart-footer"><span>{candles.length} candles · EMA period 44</span><span>Times shown in IST · Chart data from FYERS</span></footer>
    </section>
  </div>;
}
