import React, { useRef, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { indiaDate, indiaTime, money, pnl, shiftDateOnly } from '../../utils/trading.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import InvestmentQuantityInput from '../../components/InvestmentQuantityInput.jsx';
import { fetchFyersQuote } from '../../services/fyers.js';

const today = () => indiaDate();
const isWeekendDate = value => value && [0, 6].includes(new Date(`${value}T12:00:00.000Z`).getUTCDay());
const previousWeekday = value => { let date = value; while (isWeekendDate(date)) date = shiftDateOnly(date, -1); return date; };

export default function TradeModal({ onClose, onSave, initial, strategies }) {
  const initialValues = initial?.prefill ? { ...initial, ...initial.prefill } : (initial || {});
  const initialStatus = initialValues.status === 'Planned' ? 'Open' : (initialValues.status || 'Open');
  const selectedSymbol = useRef(initialValues.symbol || '');
  const [values, setValues] = useState(() => ({
    date: today(),
    symbol: '',
    tradeType: 'Intraday',
    direction: 'Long',
    entry: '',
    sl: '',
    target: '',
    quantity: '',
    quantityMode: 'quantity',
    investmentAmount: '',
    charges: '0',
    exit: '',
    exitDate: today(),
    exitReason: '',
    strategy: strategies[0] || '',
    notes: '',
    ...initialValues,
    entryTime: initialValues.entryTime || (initialValues.entryAt || initialValues.createdAt ? indiaTime(new Date(initialValues.entryAt || initialValues.createdAt)) : indiaTime()),
    exitTime: initialValues.exitTime || '',
    status: initialStatus
  }));
  const set = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const weekendExit = values.status === 'Closed' && isWeekendDate(values.exitDate);
  const valid = values.symbol?.trim() && Number(values.entry) > 0 && Number.isInteger(Number(values.quantity)) && Number(values.quantity) > 0 && (values.status === 'Open' || (Number(values.exit) > 0 && values.exitDate && !weekendExit));

  return (
    <Modal title={initial ? 'Edit / close trade' : 'Record actual trade'} subtitle="Enter what actually happened, not just the original plan." onClose={onClose}>
      <div className="form-grid">
        <label>Stock name<input value={values.stockName || ''} onChange={event => set('stockName', event.target.value)}/></label>
        <label>Stock / Symbol *<StockAutocomplete autoFocus value={values.symbol || ''} onChange={event => { set('symbol', event.target.value.toUpperCase()); set('stockName', ''); }} onSelect={stock => { const changedSymbol = selectedSymbol.current && selectedSymbol.current !== stock.symbol; selectedSymbol.current = stock.symbol; setValues(current => ({ ...current, symbol: stock.symbol, stockName: stock.name, entry: changedSymbol ? '' : current.entry, quantity: stock.lotSize ? String(stock.lotSize) : '', quantityMode: 'quantity', investmentAmount: '' })); fetchFyersQuote(stock.symbol).then(quote => setValues(current => current.symbol === stock.symbol && !current.entry ? { ...current, entry: String(quote.price) } : current)).catch(() => {}); }} placeholder="Type a company name or symbol"/></label>
        <label>Trade date *<input type="date" value={values.date || today()} onChange={event => set('date', event.target.value)}/></label>
        <label>Entry time (IST)<input type="time" value={values.entryTime || ''} onChange={event => set('entryTime', event.target.value)}/></label>
        <label>Trade type<select value={values.tradeType || 'Intraday'} onChange={event => set('tradeType', event.target.value)}><option>Intraday</option><option>Swing</option><option>Positional</option></select></label>
        <label>Direction<select value={values.direction || 'Long'} onChange={event => set('direction', event.target.value)}><option>Long</option><option>Short</option></select></label>
        <label>Actual entry *<input type="number" step="any" value={values.entry || ''} onChange={event => set('entry', event.target.value)}/></label>
        <label>Stop loss<input type="number" step="any" value={values.sl || ''} onChange={event => set('sl', event.target.value)}/></label>
        <label>Target<input type="number" step="any" value={values.target || ''} onChange={event => set('target', event.target.value)}/></label>
        <InvestmentQuantityInput quantity={values.quantity} investmentAmount={values.investmentAmount} quantityMode={values.quantityMode} price={values.entry} onChange={patch => setValues(current => ({ ...current, ...patch }))} quantityLabel="Share quantity · F&O lot auto-fills"/>
        <label>Strategy<select value={values.strategy || ''} onChange={event => set('strategy', event.target.value)}>{strategies.map(strategy => <option key={strategy}>{strategy}</option>)}</select></label>
        <label>Charges (₹)<input type="number" min="0" step="any" value={values.charges ?? '0'} onChange={event => set('charges', event.target.value)}/></label>
        <label>Trade status<select value={values.status || 'Open'} onChange={event => { const status = event.target.value; setValues(current => ({ ...current, status, ...(status === 'Closed' && current.status !== 'Closed' ? { exitDate: previousWeekday(today()), exitTime: indiaTime() } : {}) })); }}><option>Open</option><option>Closed</option></select></label>
        {values.status === 'Closed' && <>
          <label>Exit price *<input type="number" step="any" value={values.exit || ''} onChange={event => set('exit', event.target.value)}/></label>
          <label>Exit date<input type="date" value={values.exitDate || previousWeekday(today())} onChange={event => set('exitDate', event.target.value)}/></label>
          <label>Exit time (IST)<input type="time" value={values.exitTime || ''} onChange={event => set('exitTime', event.target.value)}/></label>
          <label>Exit reason<select value={values.exitReason || ''} onChange={event => set('exitReason', event.target.value)}><option value="">Select reason</option><option>Target hit</option><option>Stop loss hit</option><option>Manual exit</option><option>Time-based exit</option><option>Other</option></select></label>
        </>}
      </div>
      <label>Notes<textarea rows="2" value={values.notes || ''} onChange={event => set('notes', event.target.value)} placeholder="Trade rationale, execution quality, lessons..."/></label>
      {weekendExit && <p className="form-error" role="alert">Saturday and Sunday are not NSE trading days. Please select the actual trading-day exit date (for example, Friday).</p>}
      {values.status === 'Closed' && Number(values.entry) > 0 && Number(values.exit) > 0 && <div className="pnl-preview"><span>Estimated net P&amp;L</span><b className={pnl(values) >= 0 ? 'positive' : 'negative'}>{money(pnl(values))}</b></div>}
      <div className="modal-actions"><button type="button" className="btn subtle" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={!valid} onClick={() => onSave({ ...values, quantity: Number(values.quantity), investmentAmount: values.quantityMode === 'investment' ? Number(values.investmentAmount) : null, status: values.status || 'Open' })}>Save trade</button></div>
    </Modal>
  );
}
