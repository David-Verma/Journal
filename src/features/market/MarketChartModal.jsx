import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, RefreshCw, X, MousePointer2, TrendingUp, Minus, Pencil, Undo2, Trash2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, CrosshairMode } from 'lightweight-charts';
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
  const host = useRef(null), chartRef = useRef(null), candleRef = useRef(null), activeToolRef = useRef(activeTool), onDrawRef = useRef(onDraw), pendingPoints = useRef([]);
  const [visibleRange, setVisibleRange] = useState(null);
  const data = useMemo(() => candles.map((row, index) => ({
    time: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) || 0,
    emaOpen: ema(candles, index, 1), emaClose: ema(candles, index, 4)
  })), [candles]);
  useEffect(() => { activeToolRef.current = activeTool; if (activeTool === 'cursor' && pendingPoints.current.length > 1) onDrawRef.current({ type: 'freehand', points: pendingPoints.current }); if (activeTool === 'cursor') pendingPoints.current = []; }, [activeTool]);
  useEffect(() => { onDrawRef.current = onDraw; }, [onDraw]);

  useEffect(() => {
    if (!host.current || !data.length) return undefined;
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { color: '#0b1119' }, textColor: '#aab7c6', fontFamily: 'Inter, Arial, sans-serif', attributionLogo: true },
      grid: { vertLines: { color: '#202b37' }, horzLines: { color: '#202b37' } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: '#8b9bb0', width: 1, style: 3, labelBackgroundColor: '#25364a' }, horzLine: { color: '#8b9bb0', width: 1, style: 3, labelBackgroundColor: '#25364a' } },
      rightPriceScale: { borderColor: '#334252', scaleMargins: { top: 0.08, bottom: 0.22 }, autoScale: true },
      timeScale: { borderColor: '#334252', timeVisible: interval !== 'D', secondsVisible: false, rightOffset: 5, barSpacing: 9, minBarSpacing: 2, fixLeftEdge: false, fixRightEdge: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      kineticScroll: { mouse: true, touch: true }
    });
    chartRef.current = chart;
    const candleSeries = chart.addSeries(CandlestickSeries, { upColor: '#089981', downColor: '#f23645', borderVisible: false, wickUpColor: '#089981', wickDownColor: '#f23645', priceLineVisible: true, lastValueVisible: true });
    candleRef.current = candleSeries;
    candleSeries.setData(data.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    const closeLine = chart.addSeries(LineSeries, { color: '#00c853', lineWidth: 2, title: 'EMA 44 Close', priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false });
    closeLine.setData(data.map(item => ({ time: item.time, value: item.emaClose })));
    const openLine = chart.addSeries(LineSeries, { color: '#f23645', lineWidth: 2, title: 'EMA 44 Open', priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false });
    openLine.setData(data.map(item => ({ time: item.time, value: item.emaOpen })));
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'volume', lastValueVisible: false, priceLineVisible: false, base: 0 });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(data.map(item => ({ time: item.time, value: item.volume, color: item.close >= item.open ? 'rgba(8,153,129,.55)' : 'rgba(242,54,69,.55)' })));
    chart.timeScale().fitContent();
    chart.timeScale().subscribeVisibleLogicalRangeChange(setVisibleRange);
    chart.subscribeClick(param => {
      const tool = activeToolRef.current;
      if (!tool || tool === 'cursor' || !param.time || !param.point || !candleRef.current) return;
      const price = candleRef.current.coordinateToPrice(param.point.y);
      if (price === null) return;
      const point = { time: param.time, price };
      if (tool === 'horizontal') { onDrawRef.current({ type: tool, points: [point] }); return; }
      if (tool === 'freehand') { pendingPoints.current = [...pendingPoints.current, point]; return; }
      pendingPoints.current = pendingPoints.current.length ? [...pendingPoints.current, point] : [point];
      if (pendingPoints.current.length === 2) { onDrawRef.current({ type: 'trend', points: pendingPoints.current }); pendingPoints.current = []; }
    });
    return () => { chart.timeScale().unsubscribeVisibleLogicalRangeChange(setVisibleRange); chart.remove(); chartRef.current = null; candleRef.current = null; };
  }, [data, interval]);

  useEffect(() => {
    const chart = chartRef.current, series = candleRef.current;
    if (!chart || !series) return;
    const removeSeries = [];
    const removePrices = [];
    for (const drawing of drawings) {
      if (drawing.type === 'horizontal') removePrices.push(series.createPriceLine({ price: drawing.points[0].price, color: '#f6bd5a', lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: 'Level' }));
      else {
        const line = chart.addSeries(LineSeries, { color: '#f6bd5a', lineWidth: 2, lineStyle: drawing.type === 'freehand' ? 0 : 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, pointMarkersVisible: false });
        line.setData(drawing.points.map(point => ({ time: point.time, value: point.price })).sort((a, b) => Number(a.time) - Number(b.time)));
        removeSeries.push(line);
      }
    }
    return () => { removeSeries.forEach(line => { try { chart.removeSeries(line); } catch {} }); removePrices.forEach(priceLine => { try { series.removePriceLine(priceLine); } catch {} }); };
  }, [drawings, data, interval]);

  const zoom = factor => {
    const chart = chartRef.current, range = chart?.timeScale().getVisibleLogicalRange();
    if (!chart || !range) return;
    const middle = (range.from + range.to) / 2, half = Math.max(6, (range.to - range.from) * factor / 2);
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, middle - half), to: Math.min(data.length, middle + half) });
  };
  const resetZoom = () => chartRef.current?.timeScale().fitContent();
  return <div className="market-chart-canvas"><div ref={host} className="market-chart-engine" aria-label="Interactive TradingView candlestick chart"/><div className="market-chart-zoom" aria-label="Chart zoom controls"><button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(.72)}><ZoomIn size={16}/></button><button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1.35)}><ZoomOut size={16}/></button><button type="button" aria-label="Reset chart zoom" title="Reset zoom" onClick={resetZoom}><RotateCcw size={15}/></button></div>{activeTool === 'freehand' && <small className="market-chart-draw-hint">Tap/click chart points; select cursor to finish</small>}{visibleRange && <span className="market-chart-range-live" aria-hidden="true"/>}</div>;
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
