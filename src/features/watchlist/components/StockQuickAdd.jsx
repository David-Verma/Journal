import React, { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import StockAutocomplete from '../../../components/StockAutocomplete.jsx';
import InvestmentQuantityInput from '../../../components/InvestmentQuantityInput.jsx';
import { fetchFyersQuote } from '../../../services/fyers.js';

export default function StockQuickAdd({ onAdd, busy }) {
  const [symbol, setSymbol] = useState('');
  const [stockName, setStockName] = useState('');
  const [entry, setEntry] = useState('');
  const [quantity, setQuantity] = useState('');
  const [quantityMode, setQuantityMode] = useState('quantity');
  const [investmentAmount, setInvestmentAmount] = useState('');
  const symbolRef = useRef(null);
  const selectedQuoteSymbol = useRef('');

  async function submit(event) {
    event.preventDefault();
    const enteredValue = symbol.trim();
    if (!enteredValue || busy) return;
    const hasName = enteredValue.includes(' ');
    const added = await onAdd({
      symbol: (hasName ? enteredValue.split(/\s+/)[0] : enteredValue).toUpperCase(),
      stockName: stockName || (hasName ? enteredValue : ''),
      entry,
      quantity,
      investmentAmount: quantityMode === 'investment' ? Number(investmentAmount) : null
    });
    if (added) {
      setSymbol('');
      selectedQuoteSymbol.current = '';
      setStockName('');
      setEntry('');
      setQuantity('');
      setQuantityMode('quantity');
      setInvestmentAmount('');
      symbolRef.current?.focus();
    }
  }

  function applySizing(patch) {
    if (Object.hasOwn(patch, 'quantityMode')) setQuantityMode(patch.quantityMode);
    if (Object.hasOwn(patch, 'quantity')) setQuantity(patch.quantity);
    if (Object.hasOwn(patch, 'investmentAmount')) setInvestmentAmount(patch.investmentAmount);
  }

  const sizingValid = quantityMode !== 'investment' || (
    Number(entry) > 0 && Number(investmentAmount) > 0 && Number.isInteger(Number(quantity)) && Number(quantity) > 0
  );

  return (
    <form className="stock-quick-add" onSubmit={submit}>
      <label className="quick-add-symbol">
        <span>Stock Symbol / Name</span>
        <StockAutocomplete
          ref={symbolRef}
          autoFocus
          value={symbol}
          onChange={event => { setSymbol(event.target.value); setStockName(''); selectedQuoteSymbol.current = ''; setEntry(''); }}
          onSelect={stock => {
            const changedSymbol = selectedQuoteSymbol.current && selectedQuoteSymbol.current !== stock.symbol;
            setSymbol(stock.symbol);
            selectedQuoteSymbol.current = stock.symbol;
            if (changedSymbol) setEntry('');
            setStockName(stock.name);
            setQuantity(stock.lotSize ? String(stock.lotSize) : '');
            setQuantityMode('quantity');
            setInvestmentAmount('');
            fetchFyersQuote(stock.symbol).then(quote => { if (selectedQuoteSymbol.current === stock.symbol) setEntry(current => current || String(quote.price)); }).catch(() => {});
          }}
          placeholder="Type a symbol or name, then press Enter"
          autoComplete="off"
        />
      </label>
      <details className="quick-add-sizing">
        <summary>Set entry price and position size (optional)</summary>
        <div>
          <label>
            Planned entry price
            <input type="number" min="0.01" step="0.05" value={entry} onChange={event => setEntry(event.target.value)} placeholder="Price per share"/>
          </label>
          <InvestmentQuantityInput
            quantity={quantity}
            investmentAmount={investmentAmount}
            quantityMode={quantityMode}
            price={entry}
            onChange={applySizing}
          />
        </div>
      </details>
      <button className="btn primary" type="submit" disabled={!symbol.trim() || busy || !sizingValid || (quantity && (!Number.isInteger(Number(quantity)) || Number(quantity) < 1))}>
        <Plus size={16}/>{busy ? 'Adding...' : 'Add stock'}
      </button>
    </form>
  );
}
