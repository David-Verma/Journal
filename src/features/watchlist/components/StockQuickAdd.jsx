import React, { useRef, useState } from 'react';
import { Plus } from 'lucide-react';

export default function StockQuickAdd({ onAdd, busy }) {
  const [symbol, setSymbol] = useState('');
  const symbolRef = useRef(null);

  async function submit(event) {
    event.preventDefault();
    const enteredValue = symbol.trim();
    if (!enteredValue || busy) return;
    const stockName = enteredValue.includes(' ') ? enteredValue : '';
    const cleanSymbol = (enteredValue.includes(' ') ? enteredValue.split(/\s+/)[0] : enteredValue).toUpperCase();
    const added = await onAdd({
      symbol: cleanSymbol,
      stockName
    });
    if (added) {
      setSymbol('');
      symbolRef.current?.focus();
    }
  }

  return (
    <form className="stock-quick-add" onSubmit={submit}>
      <label className="quick-add-symbol">
        <span>Stock Symbol / Name</span>
        <input ref={symbolRef} autoFocus value={symbol} onChange={event => setSymbol(event.target.value)} placeholder="Type a symbol or name, then press Enter" autoComplete="off" />
      </label>
      <button className="btn primary" type="submit" disabled={!symbol.trim() || busy}><Plus size={16}/>{busy ? 'Adding…' : 'Add stock'}</button>
    </form>
  );
}
