import React from 'react';

export default function OutcomeEntryForm({ entry, saving, onChange, onCancel, onSubmit }) {
  const actualEntry = Number(entry.actualEntry);
  const actualExit = Number(entry.actualExit);
  const actualQuantity = Number(entry.actualQuantity);
  const actualCharges = Number(entry.actualCharges || 0);
  const pending = entry.outcome === 'Pending';
  const priorFills = Array.isArray(entry.item.actualExitFills) ? entry.item.actualExitFills : [];
  const alreadyExited = priorFills.reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
  const remaining = Math.max(0, actualQuantity - alreadyExited);
  const partialQuantity = Number(entry.partialExitQuantity);
  const partialPrice = Number(entry.partialExitPrice);
  const partialProvided = Boolean(entry.partialExitQuantity || entry.partialExitPrice);
  const valid = Number.isFinite(actualEntry) && actualEntry > 0
    && (pending || Number.isFinite(actualExit) && actualExit > 0)
    && Number.isInteger(actualQuantity) && actualQuantity >= 1 && actualQuantity >= alreadyExited
    && Number.isFinite(actualCharges) && actualCharges >= 0
    && (!partialProvided || (pending && Number.isInteger(partialQuantity) && partialQuantity > 0 && partialQuantity <= remaining && partialPrice > 0));
  const priorGross = priorFills.reduce((sum, fill) => sum + (entry.actualDirection === 'Sell'
    ? actualEntry - Number(fill.price) : Number(fill.price) - actualEntry) * Number(fill.quantity), 0);
  const gross = pending
    ? priorGross + (partialProvided && partialPrice > 0 ? (entry.actualDirection === 'Sell' ? actualEntry - partialPrice : partialPrice - actualEntry) * partialQuantity : 0)
    : priorFills.length && remaining > 0
      ? priorGross + (entry.actualDirection === 'Sell' ? actualEntry - actualExit : actualExit - actualEntry) * remaining
      : priorFills.length ? priorGross
        : (entry.actualDirection === 'Sell' ? actualEntry - actualExit : actualExit - actualEntry) * actualQuantity;
  const net = gross - actualCharges;
  const hasRecordedExit = priorFills.length > 0 || partialProvided || !pending;
  const formattedPnl = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  }).format(valid ? net : 0);

  return <form className="outcome-entry-form" onSubmit={onSubmit}>
    <div><b>{pending ? `Edit pending trade - ${entry.item.symbol}` : `Record trade - ${entry.item.symbol}`}</b><small>{pending ? 'Save trade details while this stock is Pending, or record a partial exit. You can continue editing until you choose a final result.' : 'Net P&L includes any prior partial exits and determines whether this is saved as a Win or Loss.'}</small>{entry.recordedTradeMatch && <small className="outcome-trade-match">Filled from the matching closed trade already saved in your account. Review it, then save the result.</small>}</div>
    <div className="form-grid">
      <label>Trade direction<select value={entry.actualDirection} onChange={event => onChange('actualDirection', event.target.value)}><option value="Buy">Buy</option><option value="Sell">Sell</option></select></label>
      <label>Entry time (IST)<input type="time" required value={entry.actualEntryTime || ''} onChange={event => onChange('actualEntryTime', event.target.value)}/></label>
      <label>Entry price (INR)<input type="number" min="0.01" step="any" required value={entry.actualEntry} onChange={event => onChange('actualEntry', event.target.value)}/></label>
      <label>Total shares<input type="number" min="1" step="1" required value={entry.actualQuantity} onChange={event => onChange('actualQuantity', event.target.value)}/></label>
      <label>Charges (INR)<input type="number" min="0" step="any" value={entry.actualCharges} onChange={event => onChange('actualCharges', event.target.value)}/></label>
      {!pending && <><label>Final exit time (IST)<input type="time" required value={entry.actualExitTime || ''} onChange={event => onChange('actualExitTime', event.target.value)}/></label><label>Final exit price (INR)<input type="number" min="0.01" step="any" required value={entry.actualExit} onChange={event => onChange('actualExit', event.target.value)}/></label></>}
      {pending && <><label>Partial exit shares (optional)<input type="number" min="1" step="1" max={remaining} value={entry.partialExitQuantity} onChange={event => onChange('partialExitQuantity', event.target.value)} placeholder={`Up to ${remaining} remaining`}/></label><label>Partial exit price (INR)<input type="number" min="0.01" step="any" value={entry.partialExitPrice} onChange={event => onChange('partialExitPrice', event.target.value)} placeholder="Leave blank to keep Pending"/></label><label>Partial exit date<input type="date" value={entry.partialExitDate || ''} onChange={event => onChange('partialExitDate', event.target.value)}/></label><label>Partial exit time (IST)<input type="time" value={entry.partialExitTime || ''} onChange={event => onChange('partialExitTime', event.target.value)}/></label></>}
    </div>
    <div className={`outcome-pnl-preview ${valid ? net > 0 ? 'positive' : net < 0 ? 'negative' : 'neutral' : ''}`} aria-live="polite">
      <span>{!valid ? 'Enter valid trade details and partial exit quantity / price' : !hasRecordedExit ? 'Enter a partial exit to show realized P&L' : pending ? 'Realized P&L; any remaining shares stay Pending' : net > 0 ? 'Calculated profit' : net < 0 ? 'Calculated loss' : 'Break-even'}</span>
      {valid && hasRecordedExit && <b>{formattedPnl}</b>}
    </div>
    <div className="outcome-entry-actions">
      <button className="btn subtle" type="button" onClick={onCancel}>Cancel</button>
      <button className="btn primary" type="submit" disabled={!valid || saving}>{saving ? 'Saving...' : pending ? 'Save pending trade' : `Save ${entry.outcome}`}</button>
    </div>
  </form>;
}
