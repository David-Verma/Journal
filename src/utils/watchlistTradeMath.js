export function exitPriceFromPnl(trade) {
  const entry = Number(trade?.actualEntry);
  const totalQuantity = Number(trade?.actualQuantity);
  const charges = Number(trade?.actualCharges || 0);
  const amount = Number(trade?.actualPnlAmount);
  const direction = trade?.actualDirection === 'Sell' ? -1 : 1;
  const outcomeSign = trade?.outcome === 'Loss' ? -1 : trade?.outcome === 'Win' ? 1 : 0;
  if (!(entry > 0) || !Number.isInteger(totalQuantity) || totalQuantity < 1 || !(amount > 0)
    || !Number.isFinite(charges) || charges < 0 || !outcomeSign) return null;

  const fills = Array.isArray(trade?.item?.actualExitFills) ? trade.item.actualExitFills : [];
  const exitedQuantity = fills.reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
  const remaining = totalQuantity - exitedQuantity;
  if (remaining <= 0) return Number(trade.actualExit) > 0 ? Number(trade.actualExit) : null;
  const priorGross = fills.reduce((sum, fill) => sum + (Number(fill.price) - entry) * Number(fill.quantity || 0) * direction, 0);
  // The amount is the desired net result after charges. Convert that target to
  // the price needed on the still-open shares, accounting for earlier fills.
  const remainingGross = outcomeSign * amount + charges - priorGross;
  const price = entry + remainingGross / remaining / direction;
  return Number.isFinite(price) && price > 0 ? Number(price.toFixed(2)) : null;
}
