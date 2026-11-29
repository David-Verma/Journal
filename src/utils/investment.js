export function wholeSharesForBudget(budget, unitPrice) {
  const amount = Number(budget);
  const price = Number(unitPrice);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(price) || price <= 0) return '';
  return Math.floor(amount / price + 1e-10);
}

export function amountUsedForShares(quantity, unitPrice) {
  const shares = Number(quantity);
  const price = Number(unitPrice);
  if (!Number.isInteger(shares) || shares < 0 || !Number.isFinite(price) || price <= 0) return 0;
  return shares * price;
}

export const formatINR = value => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2
}).format(Number(value) || 0);
