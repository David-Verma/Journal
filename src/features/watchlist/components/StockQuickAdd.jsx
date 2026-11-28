import React, { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import StockAutocomplete from '../../../components/StockAutocomplete.jsx';

export default function StockQuickAdd({ onAdd, busy }) {
  const [symbol, setSymbol] = useState('');
  const [stockName, setStockName] = useState('');
  const symbolRef = useRef(null);

  async function submit(event) {
    event.preventDefault();
    const enteredValue = symbol.trim();
    if (!enteredValue || busy) return;
    const resolvedName = stockName || (enteredValue.includes(' ') ? enteredValue : '');
    const cleanSymbol = (enteredValue.includes(' ') ? enteredValue.split(/\s+/)[0] : enteredValue).toUpperCase();
    const added = await onAdd({
      symbol: cleanSymbol,
      stockName: resolvedName
    });
    if (added) {
      setSymbol('');
      setStockName('');
      symbolRef.current?.focus();
    }
  }

  return (
    <form className="stock-quick-add" onSubmit={submit}>
      <label className="quick-add-symbol">
        <span>Stock Symbol / Name</span>
        <StockAutocomplete ref={symbolRef} autoFocus value={symbol} onChange={event => { setSymbol(event.target.value); setStockName(''); }} onSelect={stock => setStockName(stock.name)} placeholder="Type a symbol or name, then press Enter" autoComplete="off" />
      </label>
      <button className="btn primary" type="submit" disabled={!symbol.trim() || busy}><Plus size={16}/>{busy ? 'Adding…' : 'Add stock'}</button>
    </form>
  );
}
