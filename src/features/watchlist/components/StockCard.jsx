import React, { useRef, useState } from 'react';
import { Check, Pencil, Trash2, TrendingUp } from 'lucide-react';
import BookmarkPicker from './BookmarkPicker.jsx';
import StockAutocomplete from '../../../components/StockAutocomplete.jsx';
import InvestmentQuantityInput from '../../../components/InvestmentQuantityInput.jsx';
import { STOCK_LABELS, STOCK_STATUSES } from '../constants.js';
import { fetchFyersQuote } from '../../../services/fyers.js';
import LivePrice from '../../../components/LivePrice.jsx';

const editableFields = [
  ['entry', 'Planned entry', 'number'],
  ['stopLoss', 'Stop loss', 'number'],
  ['target', 'Target', 'number'],
  ['strategy', 'Strategy', 'text'],
  ['reason', 'Reason for selection', 'text'],
  ['notes', 'Personal notes', 'textarea']
];

export default function StockCard({ item, pro, strategies, quote, onUpdate, onDelete, onRecordTrade }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item);
  const [busy, setBusy] = useState(false);
  const selectedSymbol = useRef(item.symbol || '');
  const labels = Array.isArray(item.labels) ? item.labels : [];

  async function save() {
    if (draft.quantity && (!Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1)) return;
    if (draft.quantityMode === 'investment' && !(Number(draft.entry) > 0 && Number(draft.investmentAmount) > 0 && Number(draft.quantity) > 0)) return;
    setBusy(true);
    const saved = await onUpdate(item, {
      symbol: draft.symbol.trim().toUpperCase(),
      stockName: draft.stockName.trim(),
      ...(pro ? {
        entry: draft.entry || '',
        stopLoss: draft.stopLoss || '',
        target: draft.target || '',
        quantity: draft.quantity || '',
        investmentAmount: draft.quantityMode === 'investment' ? Number(draft.investmentAmount) : null,
        strategy: draft.strategy || '',
        reason: draft.reason || '',
        notes: draft.notes || ''
      } : { notes: draft.notes || '' })
    });
    setBusy(false);
    if (saved) setEditing(false);
  }

  function toggleLabel(label) {
    const next = labels.includes(label) ? labels.filter(value => value !== label) : [...labels, label];
    onUpdate(item, { labels: next });
  }

  return (
    <article className="stock-workspace-card">
      <div className="stock-card-main">
        <BookmarkPicker value={item.marker} compact onChange={marker => onUpdate(item, { marker })} />
        <div className="stock-card-identity"><strong>{item.symbol}</strong>{item.stockName && <span>{item.stockName}</span>}{!['Skipped','Cancelled'].includes(item.status) && <LivePrice compact quote={quote}/>}</div>
        <label className={`stock-status status-${item.status.toLowerCase().replaceAll(' ', '-')}`}>
          <span className="sr-only">Stock status</span>
          <select value={item.status} onChange={event => onUpdate(item, { status: event.target.value })} aria-label={`Status for ${item.symbol}`}>
            {STOCK_STATUSES.map(status => <option key={status}>{status}</option>)}
          </select>
        </label>
        <div className="stock-card-actions">
          {item.status !== 'Trade Taken' && <button className="mini-action success" type="button" onClick={() => onRecordTrade(item)} title="Record an actual trade"><TrendingUp size={15}/><span>Trade</span></button>}
          <button className="mini-action" type="button" onClick={() => { setDraft({ ...item, quantityMode: item.investmentAmount ? 'investment' : 'quantity' }); setEditing(value => !value); }} aria-label={`Edit ${item.symbol}`}><Pencil size={15}/></button>
          <button className="mini-action danger" type="button" onClick={() => onDelete(item)} aria-label={`Delete ${item.symbol}`}><Trash2 size={15}/></button>
        </div>
      </div>
      {pro && labels.length > 0 && <div className="stock-label-list">{labels.map(label => <span className="stock-label" key={label}>{label}</span>)}</div>}
      {pro && [item.entry, item.stopLoss, item.target, item.quantity, item.investmentAmount, item.strategy, item.reason, item.notes].some(Boolean) && (
        <div className="stock-planned-details">
          {item.entry && <span><small>ENTRY</small><b>{item.entry}</b></span>}
          {item.stopLoss && <span><small>STOP</small><b>{item.stopLoss}</b></span>}
          {item.target && <span><small>TARGET</small><b>{item.target}</b></span>}
          {item.quantity && <span><small>QTY</small><b>{item.quantity}</b></span>}
          {item.investmentAmount && <span><small>BUDGET</small><b>{Number(item.investmentAmount).toLocaleString('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 })}</b></span>}
          {item.strategy && <span><small>STRATEGY</small><b>{item.strategy}</b></span>}
          {item.reason && <p>{item.reason}</p>}
          {item.notes && <p>{item.notes}</p>}
        </div>
      )}
      {editing && (
        <div className="stock-edit-panel">
          <div className="form-grid">
            <label>Symbol<StockAutocomplete value={draft.symbol || ''} onChange={event => setDraft(value => ({ ...value, symbol: event.target.value }))} onSelect={stock => { const changedSymbol = selectedSymbol.current && selectedSymbol.current !== stock.symbol; selectedSymbol.current = stock.symbol; setDraft(value => ({ ...value, symbol: stock.symbol, stockName: stock.name, entry: changedSymbol ? '' : value.entry, quantity: stock.lotSize ? String(stock.lotSize) : '', quantityMode: 'quantity', investmentAmount: '' })); fetchFyersQuote(stock.symbol).then(quote => setDraft(value => value.symbol === stock.symbol && !value.entry ? { ...value, entry: String(quote.price) } : value)).catch(() => {}); }} /></label>
            <label>Stock name<input value={draft.stockName || ''} onChange={event => setDraft(value => ({ ...value, stockName: event.target.value }))} /></label>
            {pro && editableFields.map(([key, label, type]) => (
              <label key={key}>{label}
                {key === 'strategy' ? (
                  <select value={draft.strategy || ''} onChange={event => setDraft(value => ({ ...value, strategy: event.target.value }))}>
                    <option value="">No strategy</option>
                    {strategies.map(strategy => <option key={strategy}>{strategy}</option>)}
                    {draft.strategy && !strategies.includes(draft.strategy) && <option>{draft.strategy}</option>}
                  </select>
                ) : type === 'textarea' ? (
                  <textarea rows="2" value={draft[key] || ''} onChange={event => setDraft(value => ({ ...value, [key]: event.target.value }))}/>
                ) : (
                  <input type={type} min={type === 'number' ? (key === 'quantity' ? '1' : '0') : undefined} step={type === 'number' ? 'any' : undefined} value={draft[key] ?? ''} onChange={event => setDraft(value => ({ ...value, [key]: event.target.value }))}/>
                )}
              </label>
            ))}
            {pro && <InvestmentQuantityInput quantity={draft.quantity} investmentAmount={draft.investmentAmount} quantityMode={draft.quantityMode || (draft.investmentAmount ? 'investment' : 'quantity')} price={draft.entry} onChange={patch => setDraft(value => ({ ...value, ...patch }))} quantityLabel="Share quantity · F&O lot auto-fills"/>}
            {!pro && <label>Personal notes<textarea rows="2" value={draft.notes || ''} onChange={event => setDraft(value => ({ ...value, notes: event.target.value }))}/></label>}
          </div>
          {pro && <div className="stock-edit-labels"><b>Labels</b>{STOCK_LABELS.map(label => <button key={label} type="button" className={`stock-label-toggle${labels.includes(label) ? ' selected' : ''}`} onClick={() => toggleLabel(label)}>{labels.includes(label) ? '✓ ' : '+ '}{label}</button>)}</div>}
          {pro && <div className="stock-edit-bookmark"><span>Bookmark</span><BookmarkPicker value={item.marker} onChange={marker => onUpdate(item, { marker })}/></div>}
          <div className="stock-edit-actions"><button className="btn subtle" type="button" onClick={() => setEditing(false)}>Cancel</button><button className="btn primary" type="button" onClick={save} disabled={busy || !draft.symbol.trim() || Boolean(draft.quantity && (!Number.isInteger(Number(draft.quantity))||Number(draft.quantity)<1)) || (draft.quantityMode==='investment'&&!(Number(draft.entry)>0&&Number(draft.investmentAmount)>0&&Number(draft.quantity)>0))}><Check size={15}/>{busy ? 'Saving…' : 'Save details'}</button></div>
        </div>
      )}
    </article>
  );
}
