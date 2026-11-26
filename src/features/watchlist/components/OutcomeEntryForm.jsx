import React from 'react';

export default function OutcomeEntryForm({ entry, saving, onChange, onCancel, onSubmit }) {
  const actualEntry = Number(entry.actualEntry);
  const actualExit = Number(entry.actualExit);
  const actualQuantity = Number(entry.actualQuantity);
  const actualCharges = Number(entry.actualCharges || 0);
  const actualDurationMinutes = Math.max(0, Number(entry.actualDurationMinutes) || 0);
  const openHours = Math.floor(actualDurationMinutes / 60);
  const openMinutes = actualDurationMinutes % 60;
  const valid = Number.isFinite(actualEntry) && actualEntry > 0
    && Number.isFinite(actualExit) && actualExit > 0
    && Number.isInteger(actualQuantity) && actualQuantity >= 1
    && Number.isFinite(actualCharges) && actualCharges >= 0;
  const gross = entry.actualDirection === 'Sell'
    ? (actualEntry - actualExit) * actualQuantity
    : (actualExit - actualEntry) * actualQuantity;
  const net = gross - actualCharges;
  const formattedPnl = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  }).format(valid ? net : 0);

  return <form className="outcome-entry-form" onSubmit={onSubmit}>
    <div><b>Record trade — {entry.item.symbol}</b><small>Net P&amp;L determines whether this is saved as a Win or Loss.</small></div>
    <div className="form-grid">
      <label>Trade direction<select value={entry.actualDirection} onChange={event => onChange('actualDirection', event.target.value)}><option value="Buy">Buy</option><option value="Sell">Sell</option></select></label>
      <label>Entry time (IST)<input type="time" required value={entry.actualEntryTime || ''} onChange={event => onChange('actualEntryTime', event.target.value)}/></label>
      <label>Exit time (IST)<input type="time" required value={entry.actualExitTime || ''} onChange={event => onChange('actualExitTime', event.target.value)}/></label>
      <label>Time open (HH:MM)<span className="open-duration-input"><input aria-label="Hours open" type="number" min="0" step="1" value={openHours} onChange={event => onChange('actualDurationMinutes', Math.max(0, Number(event.target.value) || 0) * 60 + openMinutes)}/><i>:</i><input aria-label="Minutes open" type="number" min="0" max="59" step="1" value={String(openMinutes).padStart(2, '0')} onChange={event => onChange('actualDurationMinutes', openHours * 60 + Math.min(59, Math.max(0, Number(event.target.value) || 0)))}/></span></label>
      <label>Entry price (₹)<input type="number" min="0.01" step="0.01" required value={entry.actualEntry} onChange={event => onChange('actualEntry', event.target.value)}/></label>
      <label>Exit price (₹)<input type="number" min="0.01" step="0.01" required value={entry.actualExit} onChange={event => onChange('actualExit', event.target.value)}/></label>
      <label>Quantity / lot size<input type="number" min="1" step="1" required value={entry.actualQuantity} onChange={event => onChange('actualQuantity', event.target.value)}/></label>
      <label>Charges (₹)<input type="number" min="0" step="0.01" value={entry.actualCharges} onChange={event => onChange('actualCharges', event.target.value)}/></label>
    </div>
    <div className={`outcome-pnl-preview ${valid ? net > 0 ? 'positive' : net < 0 ? 'negative' : 'neutral' : ''}`} aria-live="polite">
      <span>{valid ? net > 0 ? 'Calculated profit' : net < 0 ? 'Calculated loss' : 'Break-even' : 'Enter prices and quantity to calculate P&L'}</span>
      {valid && <b>{formattedPnl}</b>}
    </div>
    <div className="outcome-entry-actions">
      <button className="btn subtle" type="button" onClick={onCancel}>Cancel</button>
      <button className="btn primary" type="submit" disabled={!valid || saving}>{saving ? 'Saving…' : `Save ${entry.outcome}`}</button>
    </div>
  </form>;
}
