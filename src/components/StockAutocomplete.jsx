import React, { forwardRef, useMemo, useRef, useState } from 'react';
import directory from '../data/nseStocks.json';
import { getLiveFuturesLots, refreshFuturesLots, resolveFuturesLot } from '../utils/futuresLots.js';
import './stock-autocomplete.css';

const stocks = directory.stocks || [];
const marketIndices = [
  { symbol: 'NIFTY50', name: 'NIFTY 50 Index', series: 'INDEX' },
  { symbol: 'BANKNIFTY', name: 'NIFTY Bank (Bank Nifty) Index', series: 'INDEX' },
  { symbol: 'FINNIFTY', name: 'NIFTY Financial Services Index', series: 'INDEX' },
  { symbol: 'MIDCPNIFTY', name: 'NIFTY Midcap Select Index', series: 'INDEX' },
  { symbol: 'NIFTYNXT50', name: 'NIFTY Next 50 Index', series: 'INDEX' },
  { symbol: 'SENSEX', name: 'BSE SENSEX Index', series: 'INDEX' },
  { symbol: 'BANKEX', name: 'BSE BANKEX Index', series: 'INDEX' }
];
const searchableStocks = [...marketIndices, ...stocks];
const stockSymbols = new Set(searchableStocks.map(stock => stock.symbol));
const readLotOverrides = () => { try { return JSON.parse(localStorage.getItem('record-lot-overrides') || '{}'); } catch { return {}; } };

const StockAutocomplete = forwardRef(function StockAutocomplete({ value = '', onChange, onSelect, onKeyDown, ...inputProps }, forwardedRef) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lotOverrides, setLotOverrides] = useState(readLotOverrides);
  const [apiLots, setApiLots] = useState(getLiveFuturesLots);
  const blurTimer = useRef(null);
  const query = String(value || '').trim().toLocaleLowerCase();
  const suggestions = useMemo(() => {
    if (!query) return [];
    const matches = searchableStocks.filter(stock => stock.symbol.toLocaleLowerCase().includes(query) || stock.name.toLocaleLowerCase().includes(query));
    for (const [symbol, value] of Object.entries(lotOverrides || {})) {
      if (stockSymbols.has(symbol)) continue;
      const extra = { symbol, name: typeof value === 'object' ? value.name || symbol : symbol, custom: true };
      if (extra.symbol.toLocaleLowerCase().includes(query) || extra.name.toLocaleLowerCase().includes(query)) matches.push(extra);
    }
    matches.sort((a, b) => {
      const score = stock => stock.symbol.toLocaleLowerCase().startsWith(query) ? 0 : stock.name.toLocaleLowerCase().startsWith(query) ? 1 : 2;
      return score(a) - score(b) || a.name.localeCompare(b.name);
    });
    return matches.slice(0, 8);
  }, [query, lotOverrides]);

  React.useEffect(() => {
    const update = event => setLotOverrides(event.detail || readLotOverrides());
    window.addEventListener('record:lot-overrides', update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener('record:lot-overrides', update); window.removeEventListener('storage', update); };
  }, []);

  React.useEffect(() => {
    const update = event => setApiLots(event.detail || getLiveFuturesLots());
    window.addEventListener('record:live-futures-lots', update);
    refreshFuturesLots();
    return () => window.removeEventListener('record:live-futures-lots', update);
  }, []);

  const lotFor = symbol => resolveFuturesLot(symbol, lotOverrides, apiLots);

  function choose(stock) {
    const rawOverride = lotOverrides?.[stock.symbol];
    const manualLotSize = Number(typeof rawOverride === 'object' ? rawOverride?.lotSize : rawOverride);
    onChange?.({ target: { value: stock.symbol } });
    onSelect?.({ ...stock, lotSize: lotFor(stock.symbol), manualLotSize: Number.isInteger(manualLotSize) && manualLotSize > 0 ? manualLotSize : null });
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (open && suggestions.length && event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => (index + 1) % suggestions.length);
      return;
    }
    if (open && suggestions.length && event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => (index - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (open && suggestions.length && event.key === 'Enter' && activeIndex < suggestions.length) {
      event.preventDefault();
      choose(suggestions[activeIndex]);
      return;
    }
    if (event.key === 'Escape') setOpen(false);
    onKeyDown?.(event);
  }

  return <div className="stock-autocomplete">
    <input {...inputProps} ref={forwardedRef} value={value} role="combobox" aria-autocomplete="list" aria-expanded={open && suggestions.length > 0} onChange={event => { onChange?.(event); setActiveIndex(0); setOpen(true); }} onFocus={() => { if (query) setOpen(true); }} onBlur={() => { blurTimer.current = window.setTimeout(() => setOpen(false), 140); }} onKeyDown={handleKeyDown} />
    {open && suggestions.length > 0 && <div className="stock-autocomplete-menu" role="listbox" aria-label="NSE stock suggestions">
      {suggestions.map((stock, index) => <button key={stock.symbol} type="button" role="option" aria-selected={index === activeIndex} className={`stock-autocomplete-option${index === activeIndex ? ' active' : ''}`} onMouseDown={event => event.preventDefault()} onClick={() => { window.clearTimeout(blurTimer.current); choose(stock); }}>
        <strong>{stock.symbol}</strong><span>{stock.name}</span>{lotFor(stock.symbol) && <small>F&amp;O lot {Number(lotFor(stock.symbol)).toLocaleString('en-IN')}</small>}
      </button>)}
      <div className="stock-autocomplete-foot">F&amp;O quantity uses the latest available contract lot and stays editable. Custom symbols are allowed.</div>
    </div>}
  </div>;
});

export default StockAutocomplete;
