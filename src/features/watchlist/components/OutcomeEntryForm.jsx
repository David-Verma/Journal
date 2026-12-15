import React from 'react';
import { exitPriceFromPnl } from '../../../utils/watchlistTradeMath.js';

export default function OutcomeEntryForm({ entry, saving, onChange, onCancel, onSubmit }) {
  const actualEntry = Number(entry.actualEntry);
  const actualQuantity = Number(entry.actualQuantity);
  const actualCharges = Number(entry.actualCharges || 0);
  const pending = entry.outcome === 'Pending';
  const savedQuantity = Number(entry.item?.actualQuantity) || Number(entry.item?.quantity) || 0;
  const quantityFromSavedLot = !pending && savedQuantity > 0 && Number(entry.actualQuantity) === savedQuantity;
  const priorFills = Array.isArray(entry.item.actualExitFills) ? entry.item.actualExitFills : [];
  const alreadyExited = priorFills.reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
  const remaining = Math.max(0, actualQuantity - alreadyExited);
  const partialQuantity = Number(entry.partialExitQuantity);
  const partialPrice = Number(entry.partialExitPrice);
  const partialProvided = Boolean(entry.partialExitQuantity || entry.partialExitPrice);
  const calculatedExit = pending ? null : exitPriceFromPnl(entry);
  const validBase = Number.isFinite(actualEntry) && actualEntry > 0
    && Number.isInteger(actualQuantity) && actualQuantity >= 1 && actualQuantity >= alreadyExited
    && Number.isFinite(actualCharges) && actualCharges >= 0;
  const valid = validBase && (pending || Number(entry.actualPnlAmount) > 0 && calculatedExit > 0)
    && (!partialProvided || (pending && Number.isInteger(partialQuantity) && partialQuantity > 0 && partialQuantity <= remaining && partialPrice > 0));
  const direction = entry.actualDirection === 'Sell' ? -1 : 1;
  const priorGross = priorFills.reduce((sum, fill) => sum + (Number(fill.price) - actualEntry) * Number(fill.quantity) * direction, 0);
  const partialGross = partialProvided && partialPrice > 0 ? (partialPrice - actualEntry) * partialQuantity * direction : 0;
  const finalGross = priorGross + (calculatedExit > 0 ? (calculatedExit - actualEntry) * remaining * direction : 0);
  const net = (pending ? priorGross + partialGross : finalGross) - actualCharges;
  const hasRecordedExit = pending ? partialProvided : valid;
  const formattedPnl = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(valid ? net : 0);

  return <form className="outcome-entry-form" onSubmit={onSubmit}>
    <div><b>{pending ? `Edit pending trade - ${entry.item.symbol}` : `Record trade - ${entry.item.symbol}`}</b><small>{pending ? 'Save pending trade details or record a partial exit. You can edit the trade until its result is final.' : 'Enter the desired profit or loss. The exit price is calculated from your remaining quantity.'}</small>{entry.recordedTradeMatch && <small className="outcome-trade-match">Filled from a matching closed trade already saved in your account. Review it, then save the result.</small>}</div>
    <div className="form-grid">
      {!quantityFromSavedLot && <label>Trade direction<select value={entry.actualDirection} onChange={event => onChange('actualDirection', event.target.value)}><option value="Buy">Buy</option><option value="Sell">Sell</option></select></label>}
      <label>Entry price (INR)<input type="number" min="0.01" step="any" required value={entry.actualEntry} onChange={event => onChange('actualEntry', event.target.value)}/></label>
      {quantityFromSavedLot ? <div className="outcome-lot-size-note"><small>Saved FYERS lot / quantity</small><b>{actualQuantity.toLocaleString('en-IN')} shares</b></div> : <label>Total shares / quantity<input type="number" min="1" step="1" required value={entry.actualQuantity} onChange={event => onChange('actualQuantity', event.target.value)}/></label>}
      {!quantityFromSavedLot && <label>Charges (INR)<input type="number" min="0" step="any" value={entry.actualCharges} onChange={event => onChange('actualCharges', event.target.value)}/></label>}
      {!pending && <><label>{entry.outcome === 'Win' ? 'Profit amount (₹)' : 'Loss amount (₹)'}<input type="number" min="0.01" step="any" required value={entry.actualPnlAmount || ''} onChange={event => onChange('actualPnlAmount', event.target.value)} placeholder="Enter total amount"/></label><label>Calculated exit price (INR)<input type="number" readOnly value={calculatedExit ? calculatedExit.toFixed(2) : ''} placeholder="Enter amount and quantity"/></label></>}
      {pending && <><label>Partial exit shares (optional)<input type="number" min="1" step="1" max={remaining} value={entry.partialExitQuantity} onChange={event => onChange('partialExitQuantity', event.target.value)} placeholder={`Up to ${remaining} remaining`}/></label><label>Partial exit price (INR)<input type="number" min="0.01" step="any" value={entry.partialExitPrice} onChange={event => onChange('partialExitPrice', event.target.value)} placeholder="Leave blank to keep Pending"/></label><label>Partial exit date<input type="date" value={entry.partialExitDate || ''} onChange={event => onChange('partialExitDate', event.target.value)}/></label></>}
    </div>
    {!pending && <small className="outcome-exit-calculation">Calculation: {Number(entry.actualPnlAmount) > 0 && remaining > 0 ? `${entry.outcome === 'Loss' ? '−' : '+'}₹${Number(entry.actualPnlAmount).toLocaleString('en-IN')} net ÷ ${remaining.toLocaleString('en-IN')} remaining shares, adjusted for charges and prior exits.` : `Enter your ${entry.outcome === 'Win' ? 'profit' : 'loss'} amount to calculate the exit.`}</small>}
    <div className={`outcome-pnl-preview ${valid ? net > 0 ? 'positive' : net < 0 ? 'negative' : 'neutral' : ''}`} aria-live="polite"><span>{!valid ? 'Enter valid trade details and the result amount' : !hasRecordedExit ? 'Enter a partial exit to show realized P&L' : pending ? 'Realized P&L; any remaining shares stay Pending' : net > 0 ? 'Calculated profit' : net < 0 ? 'Calculated loss' : 'Break-even'}</span>{valid && hasRecordedExit && <b>{formattedPnl}</b>}</div>
    <div className="outcome-entry-actions"><button className="btn subtle" type="button" onClick={onCancel}>Cancel</button><button className="btn primary" type="submit" disabled={!valid || saving}>{saving ? 'Saving...' : pending ? 'Save pending trade' : `Save ${entry.outcome}`}</button></div>
  </form>;
}
