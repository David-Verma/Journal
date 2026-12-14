import React, { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import StockAutocomplete from '../../../components/StockAutocomplete.jsx';

export default function StockQuickAdd({ onAdd, busy }) {
  const [symbol, setSymbol] = useState('');
  const [queue, setQueue] = useState([]);
  const [message, setMessage] = useState('');
  const inputRef = useRef(null);

  function queueStock(stock) {
    const normalized = { symbol: String(stock.symbol).trim().toUpperCase(), stockName: stock.name || stock.stockName || '', quantity: Number(stock.manualLotSize) > 0 ? Number(stock.manualLotSize) : '' };
    if (!normalized.symbol) return;
    setQueue(current => current.some(item => item.symbol === normalized.symbol) ? current : [...current, normalized]);
    setSymbol('');
    setMessage('');
    inputRef.current?.focus();
  }

  function handleChange(event) {
    const value = event.target.value;
    setSymbol(value);
    if (value.includes(',') || value.includes('\n')) {
      const values = value.split(/[\n,;]+/).map(part => part.trim()).filter(Boolean);
      if (values.length > 1) {
        values.forEach(part => queueStock({ symbol: part.split(/\s+/)[0], name: part.includes(' ') ? part : '' }));
        setSymbol('');
      }
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const typed = symbol.trim();
    const entries = [...queue];
    if (typed) entries.push({ symbol: typed.split(/\s+/)[0], stockName: typed.includes(' ') ? typed : '', quantity: '' });
    const unique = [...new Map(entries.map(item => [item.symbol.toUpperCase(), { ...item, symbol: item.symbol.toUpperCase() }])).values()];
    if (!unique.length) return;
    const result = await onAdd(unique);
    if (result?.success) {
      setQueue([]);
      setSymbol('');
      setMessage(result.message || `${result.addedCount} stock${result.addedCount === 1 ? '' : 's'} added.`);
      inputRef.current?.focus();
    } else if (result?.message) setMessage(result.message);
  }

  return (
    <form className="stock-quick-add" onSubmit={submit}>
      <label className="quick-add-symbol">
        <span>Stock Symbol / Name</span>
        <StockAutocomplete
          ref={inputRef}
          autoFocus
          value={symbol}
          onChange={handleChange}
          onSelect={queueStock}
          placeholder="Search and select stocks to queue"
          autoComplete="off"
        />
      </label>
      {!!queue.length && <div className="watchlist-stock-queue">
        <div className="watchlist-stock-queue-head"><strong>Stocks to add</strong><span>{queue.length} selected</span></div>
        <div className="watchlist-stock-queue-list">{queue.map(stock => <span className="watchlist-stock-queue-chip" key={stock.symbol}>
          <strong>{stock.symbol}</strong>{stock.stockName && <small>{stock.stockName}</small>}
          <button type="button" aria-label={`Remove ${stock.symbol}`} onClick={() => setQueue(items => items.filter(item => item.symbol !== stock.symbol))}><X size={14}/></button>
        </span>)}</div>
      </div>}
      {message && <p className="watchlist-quick-add-message" role="status">{message}</p>}
      <p className="watchlist-quick-add-note">Select one or more stock names, then add them to this watchlist.</p>
      <button className="btn primary" type="submit" disabled={busy || (!symbol.trim() && !queue.length)}>
        <Plus size={16}/>{busy ? 'Adding…' : `Add ${queue.length > 1 ? `${queue.length} stocks` : 'stock'}`}
      </button>
    </form>
  );
}
