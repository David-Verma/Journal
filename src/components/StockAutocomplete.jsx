import React, { forwardRef, useMemo, useRef, useState } from 'react';
import directory from '../data/nseStocks.json';
import futuresDirectory from '../data/nseFuturesLots.json';
import './stock-autocomplete.css';

const stocks = directory.stocks || [];
const futuresLots = new Map((futuresDirectory.stocks || []).map(stock => [stock.symbol, stock.lotSize]));

const StockAutocomplete = forwardRef(function StockAutocomplete({ value = '', onChange, onSelect, onKeyDown, ...inputProps }, forwardedRef) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const blurTimer = useRef(null);
  const query = String(value || '').trim().toLocaleLowerCase();
  const suggestions = useMemo(() => {
    if (!query) return [];
    const matches = stocks.filter(stock => stock.symbol.toLocaleLowerCase().includes(query) || stock.name.toLocaleLowerCase().includes(query));
    matches.sort((a, b) => {
      const score = stock => stock.symbol.toLocaleLowerCase().startsWith(query) ? 0 : stock.name.toLocaleLowerCase().startsWith(query) ? 1 : 2;
      return score(a) - score(b) || a.name.localeCompare(b.name);
    });
    return matches.slice(0, 8);
  }, [query]);

  function choose(stock) {
    onChange?.({ target: { value: stock.symbol } });
    onSelect?.({ ...stock, lotSize: futuresLots.get(stock.symbol) || null });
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
        <strong>{stock.symbol}</strong><span>{stock.name}</span>{futuresLots.has(stock.symbol) && <small>F&amp;O lot {futuresLots.get(stock.symbol).toLocaleString('en-IN')}</small>}
      </button>)}
      <div className="stock-autocomplete-foot">F&amp;O quantity uses the NSE Dec-26 lot and stays editable. Custom symbols are allowed.</div>
    </div>}
  </div>;
});

export default StockAutocomplete;
