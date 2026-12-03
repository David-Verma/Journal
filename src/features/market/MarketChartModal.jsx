import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, RefreshCw, X, MousePointer2, TrendingUp, Minus, Pencil, Undo2, Trash2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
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

function ChartCanvas({ candles, interval, activeTool, drawings, onDraw }) {
  const width = 1100, height = 590, left = 74, right = 72, top = 28, bottom = 68;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const daily = interval === 'D';
  const fullData = useMemo(() => candles.map((row, index) => ({
    time: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) || 0,
    emaOpen: ema(candles, index, 1), emaClose: ema(candles, index, 4)
  })), [candles]);
  const [visibleCount, setVisibleCount] = useState(Math.min(70, fullData.length));
  const [endIndex, setEndIndex] = useState(fullData.length);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  useEffect(() => { setVisibleCount(Math.min(70, fullData.length)); setEndIndex(fullData.length); }, [fullData.length, interval]);
  const data = fullData.slice(Math.max(0, endIndex - visibleCount), endIndex);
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
  const position = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width * width, y: (event.clientY - rect.top) / rect.height * height };
  };
  const beginDraw = event => {
    if (!activeTool || activeTool === 'cursor') return;
    event.preventDefault();
    const first = position(event);
    if (activeTool === 'horizontal') { onDraw({ type: activeTool, points: [first] }); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.drawing = JSON.stringify([first]);
  };
  const moveDraw = event => {
    if (!event.currentTarget.dataset.drawing) return;
    const points = JSON.parse(event.currentTarget.dataset.drawing);
    const next = position(event);
    if (activeTool === 'freehand') points.push(next); else points[1] = next;
    event.currentTarget.dataset.drawing = JSON.stringify(points);
  };
  const endDraw = event => {
    if (!event.currentTarget.dataset.drawing) return;
    const points = JSON.parse(event.currentTarget.dataset.drawing);
    delete event.currentTarget.dataset.drawing;
    if (points.length > 1 && (Math.abs(points[0].x - points[1].x) > 2 || Math.abs(points[0].y - points[1].y) > 2)) onDraw({ type: activeTool, points });
  };
  const handleWheel = event => {
    event.preventDefault();
    setVisibleCount(value => Math.max(12, Math.min(fullData.length, Math.round(value * (event.deltaY < 0 ? 0.82 : 1.22)))));
  };
  const beginGesture = event => {
    if (activeTool !== 'cursor') return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { type: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), count: visibleCount };
    } else gesture.current = { type: 'pan', x: event.clientX, end: endIndex, width: rect.width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveGesture = event => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && gesture.current?.type === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      setVisibleCount(Math.max(12, Math.min(fullData.length, Math.round(gesture.current.count * gesture.current.distance / distance))));
    } else if (gesture.current?.type === 'pan') {
      setEndIndex(Math.max(1, Math.min(fullData.length, gesture.current.end - Math.round((event.clientX - gesture.current.x) / gesture.current.width * visibleCount))));
    }
  };
  const endGesture = event => { pointers.current.delete(event.pointerId); gesture.current = null; };
  return <div className="market-chart-canvas"><svg className="market-chart-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${daily ? 'Daily' : '10 minute'} candlestick chart with EMA 44 of open and close`} onWheel={handleWheel} onPointerDown={beginGesture} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture}>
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
    <g className="market-chart-drawings" pointerEvents="none">{drawings.map((drawing, index) => <g key={index}>
      {drawing.type === 'horizontal' ? <line x1={left} x2={width - right} y1={drawing.points[0].y} y2={drawing.points[0].y} stroke="#f6bd5a" strokeWidth="2" strokeDasharray="7 5"/> : drawing.type === 'freehand' ? <polyline points={drawing.points.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#f6bd5a" strokeWidth="2"/> : <line x1={drawing.points[0].x} y1={drawing.points[0].y} x2={drawing.points[1]?.x ?? drawing.points[0].x} y2={drawing.points[1]?.y ?? drawing.points[0].y} stroke="#f6bd5a" strokeWidth="2"/>}
    </g>)}</g>
    {activeTool && activeTool !== 'cursor' && <rect className="market-chart-draw-capture" x={left} y={top} width={plotWidth} height={plotHeight} onPointerDown={beginDraw} onPointerMove={moveDraw} onPointerUp={endDraw} onPointerCancel={endDraw}/>}
    <text x={left} y={height - 14} className="market-chart-volume-label">VOLUME</text>
  </svg><div className="market-chart-zoom" aria-label="Chart zoom controls"><button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => setVisibleCount(value => Math.max(12, Math.round(value * .75)))}><ZoomIn size={16}/></button><button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => setVisibleCount(value => Math.min(fullData.length, Math.round(value * 1.3)))}><ZoomOut size={16}/></button><button type="button" aria-label="Reset chart zoom" title="Reset zoom" onClick={() => { setVisibleCount(Math.min(70, fullData.length)); setEndIndex(fullData.length); }}><RotateCcw size={15}/></button></div></div>;
}

export default function MarketChartModal({ item, onClose }) {
  const [interval, setInterval] = useState('10');
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTool, setActiveTool] = useState('cursor');
  const [drawings, setDrawings] = useState([]);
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
      <div className="market-chart-workspace"><nav className="market-chart-tools" aria-label="Chart drawing tools">
        {[['cursor', MousePointer2, 'Cursor'], ['trend', TrendingUp, 'Trend line'], ['horizontal', Minus, 'Horizontal line'], ['freehand', Pencil, 'Freehand drawing']].map(([tool, Icon, label]) => <button type="button" key={tool} title={label} aria-label={label} aria-pressed={activeTool === tool} className={activeTool === tool ? 'active' : ''} onClick={() => setActiveTool(tool)}><Icon size={18}/></button>)}
        <span className="market-chart-tool-separator"/><button type="button" title="Undo drawing" aria-label="Undo drawing" disabled={!drawings.length} onClick={() => setDrawings(value => value.slice(0, -1))}><Undo2 size={18}/></button><button type="button" title="Clear drawings" aria-label="Clear drawings" disabled={!drawings.length} onClick={() => setDrawings([])}><Trash2 size={18}/></button>
      </nav><div className={`market-chart-body ${activeTool !== 'cursor' ? 'drawing-mode' : ''}`}>{loading ? <div className="market-chart-state"><RefreshCw className="spin" size={21}/> Loading {interval === 'D' ? 'daily' : '10 minute'} candles…</div> : error ? <div className="market-chart-state error">{error}</div> : <ChartCanvas candles={candles} interval={interval} activeTool={activeTool} drawings={drawings} onDraw={drawing => setDrawings(value => [...value, drawing])}/>}</div></div>
      <footer className="market-chart-footer"><span>{candles.length} candles · EMA period 44</span><span>Times shown in IST · Chart data from FYERS</span></footer>
    </section>
  </div>;
}
