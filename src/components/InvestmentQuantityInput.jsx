import React, { useEffect } from 'react';
import { amountUsedForShares, formatINR, wholeSharesForBudget } from '../utils/investment.js';
import './investment-quantity-input.css';

export default function InvestmentQuantityInput({
  quantity = '',
  investmentAmount = '',
  quantityMode = 'quantity',
  price = '',
  onChange,
  quantityLabel = 'Share quantity',
  quantityHint = 'Whole shares only. F&O lot defaults stay editable.',
  budgetLabel = 'Investment budget (INR)',
  showNextShareTip = false
}) {
  const unitPrice = Number(price);
  const shares = wholeSharesForBudget(investmentAmount, unitPrice);
  const used = amountUsedForShares(shares || 0, unitPrice);
  const budget = Number(investmentAmount || 0);
  const leftover = Math.max(0, budget - used);
  const nextShareTopUp = Math.max(0, ((Number(shares) || 0) + 1) * unitPrice - budget);

  useEffect(() => {
    if (quantityMode !== 'investment' || shares === '' || String(shares) === String(quantity)) return;
    onChange({ quantity: String(shares) });
  }, [quantityMode, investmentAmount, price, quantity, shares, onChange]);

  function changeMode(mode) {
    if (mode === quantityMode) return;
    const next = { quantityMode: mode };
    if (mode === 'investment' && !investmentAmount && Number(quantity) > 0 && unitPrice > 0) {
      next.investmentAmount = String(amountUsedForShares(quantity, unitPrice));
    }
    onChange(next);
  }

  function changeAmount(value) {
    const nextShares = wholeSharesForBudget(value, unitPrice);
    onChange({ investmentAmount: value, quantity: nextShares === '' ? '' : String(nextShares) });
  }

  return (
    <div className="investment-quantity-field">
      <div className="investment-mode-toggle" role="group" aria-label="Position size input mode">
        <button type="button" aria-pressed={quantityMode !== 'investment'} className={quantityMode !== 'investment' ? 'selected' : ''} onClick={() => changeMode('quantity')}>Shares / lots</button>
        <button type="button" aria-pressed={quantityMode === 'investment'} className={quantityMode === 'investment' ? 'selected' : ''} onClick={() => changeMode('investment')}>Investment amount</button>
      </div>
      {quantityMode === 'investment' ? <>
        <label>{budgetLabel}<input type="number" min="0.01" step="0.01" inputMode="decimal" value={investmentAmount} onChange={event => changeAmount(event.target.value)} placeholder="e.g. 100000"/></label>
        {unitPrice > 0 ? <div className="investment-share-preview" aria-live="polite">
          <b>{shares === '' ? '0' : Number(shares).toLocaleString('en-IN')} {Number(shares) === 1 ? 'share' : 'shares'}</b>
          <span>{shares === '' || Number(shares) < 1 ? 'Budget is below one share at this entry price.' : `${formatINR(used)} used; ${formatINR(leftover)} left over`}</span>
          {showNextShareTip && Number(investmentAmount) > 0 && Number.isFinite(nextShareTopUp) && <small className="investment-next-share-tip">{nextShareTopUp > 0 ? `Add ${formatINR(nextShareTopUp)} more to afford 1 extra share.` : 'Your remaining budget can cover 1 extra share.'}</small>}
        </div> : <small className="investment-price-hint">Enter the entry price first to calculate whole shares.</small>}
      </> : <label>{quantityLabel}<input type="number" min="1" step="1" inputMode="numeric" value={quantity} onChange={event => onChange({ quantity: event.target.value, investmentAmount: '' })} placeholder="Shares"/><small>{quantityHint}</small></label>}
    </div>
  );
}
