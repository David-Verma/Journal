function dateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function numericValue(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function realizedDate(trade) {
  return trade.status === 'Closed' ? (trade.exitDate || trade.date) : trade.date;
}

function tradeGrossPnl(trade) {
  const entry = numericValue(trade.entry);
  const exit = numericValue(trade.exit);
  const quantity = numericValue(trade.quantity);
  if (entry === null || exit === null || quantity === null || entry <= 0 || exit <= 0 || quantity <= 0) return null;
  return (trade.direction === 'Short' ? entry - exit : exit - entry) * quantity;
}

function tradeCharges(trade) {
  return Math.max(0, numericValue(trade.charges) ?? 0);
}

export function calculateRecordedStockPnl(stock) {
  const entry = numericValue(stock.actualEntry);
  const exit = numericValue(stock.actualExit);
  const quantity = numericValue(stock.actualQuantity);
  if (entry === null || entry <= 0) return null;
  const fills = Array.isArray(stock.actualExitFills) ? stock.actualExitFills : [];
  const gross = fills.length
    ? fills.reduce((sum, fill) => {
      const fillPrice = numericValue(fill.price), fillQuantity = numericValue(fill.quantity);
      if (fillPrice === null || fillQuantity === null || fillPrice <= 0 || fillQuantity <= 0) return sum;
      return sum + (stock.actualDirection === 'Sell' ? entry - fillPrice : fillPrice - entry) * fillQuantity;
    }, 0)
    : exit !== null && quantity !== null && exit > 0 && quantity > 0
      ? (stock.actualDirection === 'Sell' ? entry - exit : exit - entry) * quantity
      : null;
  if (gross === null) return null;
  return gross - Math.max(0, numericValue(stock.actualCharges) ?? 0);
}

export function calculateSheetRealizedPnl(entry) {
  const fills = Array.isArray(entry.exitFills) ? entry.exitFills : [];
  const fillQuantity = fills.reduce((total, fill) => total + Number(fill.quantity || 0), 0);
  const remaining = entry.remainingQuantity === null || entry.remainingQuantity === undefined
    ? Math.max(0, Number(entry.quantity) - fillQuantity)
    : Math.max(0, Number(entry.remainingQuantity));
  const terminalExit = entry.result === 'TP Hit' || entry.result === 'Win' ? Number(entry.tp)
    : entry.result === 'SL Hit' || entry.result === 'Loss' ? Number(entry.sl) : 0;
  const remainingExit = terminalExit > 0 ? terminalExit
      : entry.result === 'Exit' ? Number(entry.exitPrice) : 0;
  if (fills.length) {
    // A terminal TP/SL fill closes whatever remained. If an older or stale
    // update stored the opposing level on that final fill, use the selected
    // terminal result as the source of truth while preserving earlier exits.
    const terminalFillIndex = terminalExit > 0 && remaining === 0 ? fills.length - 1 : -1;
    const fillPnl = fills.reduce((total, fill, index) => {
      const exit = index === terminalFillIndex ? terminalExit : Number(fill.price);
      return total + (exit - Number(entry.entry)) * Number(fill.quantity);
    }, 0);
    return fillPnl + (remainingExit > 0 && remaining > 0 ? (remainingExit - Number(entry.entry)) * remaining : 0);
  }
  const exit = entry.result === 'Exit' ? Number(entry.averageExitPrice) || Number(entry.exitPrice)
    : entry.result === 'TP Hit' || entry.result === 'Win' ? Number(entry.tp)
      : entry.result === 'SL Hit' || entry.result === 'Loss' ? Number(entry.sl) : 0;
  const quantity = Number(entry.quantity);
  return exit > 0 && Number(entry.entry) > 0 && Number.isInteger(quantity) && quantity > 0
    ? (exit - Number(entry.entry)) * quantity
    : null;
}

export function calculateSheetAverageExitPrice(entry) {
  const fills = Array.isArray(entry.exitFills) ? entry.exitFills : [];
  if (fills.length) {
    const quantity = fills.reduce((total, fill) => total + Number(fill.quantity || 0), 0);
    if (quantity <= 0) return null;
    const terminalExit = entry.result === 'TP Hit' || entry.result === 'Win' ? Number(entry.tp)
      : entry.result === 'SL Hit' || entry.result === 'Loss' ? Number(entry.sl) : 0;
    const terminalFillIndex = terminalExit > 0 && Number(entry.remainingQuantity ?? 0) === 0 ? fills.length - 1 : -1;
    const total = fills.reduce((sum, fill, index) => sum + (index === terminalFillIndex ? terminalExit : Number(fill.price)) * Number(fill.quantity), 0);
    return total / quantity;
  }
  return Number(entry.averageExitPrice) > 0 ? Number(entry.averageExitPrice)
    : Number(entry.exitPrice) > 0 ? Number(entry.exitPrice) : null;
}

function recordedStockGrossPnl(stock) {
  const net = calculateRecordedStockPnl(stock);
  return net === null ? null : net + Math.max(0, numericValue(stock.actualCharges) ?? 0);
}

function matchesTrade(plan, trade) {
  if (plan._id && trade.watchlistItemId && String(plan._id) === String(trade.watchlistItemId)) return true;
  const sameSymbol = String(plan.symbol || '').toUpperCase() === String(trade.symbol || '').toUpperCase();
  if (!sameSymbol) return false;
  if (plan.watchlistId && trade.watchlistId && String(plan.watchlistId) !== String(trade.watchlistId)) return false;
  return !plan.date || trade.date === plan.date || trade.exitDate === plan.date;
}

function resultFromOutcome(outcome) {
  const normalized = String(outcome || '').toLowerCase();
  if (normalized === 'win') return 'win';
  if (normalized === 'loss') return 'loss';
  if (normalized === 'no trade') return 'noTrade';
  return '';
}

function emptyDay(date, future = false) {
  return {
    date, future, plannedStocks: [], trades: [], stockRecords: [], standaloneTrades: [],
    wins: 0, losses: 0, noTrades: 0, grossProfit: 0, grossLoss: 0,
    charges: 0, netPnl: 0, tradesTaken: 0, pnlAvailable: false, hasActivity: false,
    hasRecordedResult: false, result: 'empty'
  };
}

export function calculateDailyPerformance(date, { trades = [], plannedStocks = [], today } = {}) {
  const currentDate = today || dateKey(new Date());
  if (!dateValue(date)) return emptyDay(date);
  if (date > currentDate) {
    const future = emptyDay(date, true);
    future.plannedStocks = plannedStocks;
    future.stockRecords = plannedStocks.map(({ outcome, ...plan }) => ({
      ...plan,
      outcome: '',
      matchedTrades: []
    }));
    return future;
  }

  const dayTrades = trades.filter(trade => trade.date === date || (trade.status === 'Closed' && realizedDate(trade) === date));
  const closedTrades = trades.filter(trade => trade.status === 'Closed' && realizedDate(trade) === date);
  const pricedTrades = closedTrades
    .map(trade => ({ trade, gross: tradeGrossPnl(trade) }))
    .filter(row => row.gross !== null);
  const pricedStocks = plannedStocks
    .map(stock => ({ stock, gross: recordedStockGrossPnl(stock) }))
    .filter(row => row.gross !== null);
  const realizedStocks = pricedStocks.filter(({ stock }) =>
    !pricedTrades.some(({ trade }) => matchesTrade(stock, trade))
  );
  const pnlRecords = [
    ...pricedTrades.map(row => ({ gross: row.gross })),
    ...realizedStocks.map(({ gross }) => ({ gross }))
  ];
  const pnlAvailable = pnlRecords.length > 0;
  const grossProfit = pnlRecords.reduce((total, row) => total + Math.max(0, row.gross), 0);
  const grossLoss = pnlRecords.reduce((total, row) => total + Math.max(0, -row.gross), 0);
  const unmatchedUnpricedTrades = closedTrades.filter(trade =>
    tradeGrossPnl(trade) === null && !realizedStocks.some(({ stock }) => matchesTrade(stock, trade))
  );
  const charges = pricedTrades.reduce((total, { trade }) => total + tradeCharges(trade), 0)
    + unmatchedUnpricedTrades.reduce((total, trade) => total + tradeCharges(trade), 0)
    + realizedStocks.reduce((total, { stock }) => total + Math.max(0, numericValue(stock.actualCharges) ?? 0), 0);
  const netPnl = grossProfit - grossLoss - charges;
  let wins = 0;
  let losses = 0;
  let noTrades = 0;

  for (const { trade, gross } of pricedTrades) {
    const net = gross - tradeCharges(trade);
    if (net > 0) wins += 1;
    else if (net < 0) losses += 1;
  }

  for (const { stock } of realizedStocks) {
    const net = calculateRecordedStockPnl(stock);
    if (net > 0) wins += 1;
    else if (net < 0) losses += 1;
  }

  for (const plan of plannedStocks) {
    const matchingPricedTrade = pricedTrades.some(({ trade }) => matchesTrade(plan, trade));
    const matchingActualStock = realizedStocks.some(({ stock }) => stock === plan);
    if (matchingPricedTrade || matchingActualStock) continue;
    const outcome = resultFromOutcome(plan.outcome);
    if (outcome === 'win') wins += 1;
    else if (outcome === 'loss') losses += 1;
    else if (outcome === 'noTrade') noTrades += 1;
  }

  const resultRecords = wins + losses + noTrades;
  const hasRecordedResult = pnlAvailable || resultRecords > 0;
  let result = 'empty';
  if (pnlAvailable) {
    result = netPnl > 0 ? 'green' : netPnl < 0 ? 'red' : 'neutral';
  } else if (wins || losses) {
    result = wins > losses ? 'green' : losses > wins ? 'red' : 'neutral';
  } else if (noTrades > 0) {
    result = 'no-trade';
  }

  const stockRecords = plannedStocks.map(plan => ({
    ...plan,
    matchedTrades: trades.filter(trade => matchesTrade(plan, trade))
  }));
  const standaloneTrades = dayTrades.filter(trade =>
    !plannedStocks.some(plan => matchesTrade(plan, trade))
  );
  const actualPlanTrades = realizedStocks.filter(({ stock }) =>
    !trades.some(trade => trade.date === date && matchesTrade(stock, trade))
  ).length;
  return {
    date, future: false, plannedStocks, trades: dayTrades, stockRecords,
    standaloneTrades, wins, losses, noTrades, grossProfit, grossLoss,
    tradesTaken: trades.filter(trade => trade.date === date).length + actualPlanTrades,
    charges, netPnl, pnlAvailable,
    hasActivity: dayTrades.length > 0 || resultRecords > 0,
    hasRecordedResult, result
  };
}

export function summarizeMonth(month, dailyRecords) {
  const days = dailyRecords.filter(day => day.date.startsWith(`${month}-`) && !day.future);
  const tradingDays = days.filter(day => day.hasActivity);
  const resultDays = tradingDays.filter(day => day.hasRecordedResult);
  const pnlDays = days.filter(day => day.pnlAvailable);
  const sortedByPerformance = (left, right) => {
    if (left.pnlAvailable && right.pnlAvailable) return right.netPnl - left.netPnl;
    return (right.wins - right.losses) - (left.wins - left.losses);
  };
  const performanceDays = tradingDays.filter(day => day.pnlAvailable).sort(sortedByPerformance);
  const fallbackDays = tradingDays.filter(day => !day.pnlAvailable).sort(sortedByPerformance);
  const bestDay = performanceDays[0] || fallbackDays[0] || null;
  const worstDay = performanceDays[performanceDays.length - 1] || fallbackDays[fallbackDays.length - 1] || null;

  return {
    totalTradingDays: tradingDays.length,
    greenDays: resultDays.filter(day => day.result === 'green').length,
    redDays: resultDays.filter(day => day.result === 'red').length,
    neutralDays: resultDays.filter(day => day.result === 'neutral').length,
    noTradeDays: resultDays.filter(day => day.result === 'no-trade').length,
    wins: days.reduce((total, day) => total + day.wins, 0),
    losses: days.reduce((total, day) => total + day.losses, 0),
    noTrades: days.reduce((total, day) => total + day.noTrades, 0),
    netPnl: pnlDays.reduce((total, day) => total + day.netPnl, 0),
    pnlAvailable: pnlDays.length > 0,
    winRate: resultDays.length === 0
      ? 0
      : (days.reduce((total, day) => total + day.wins, 0)
        / Math.max(1, days.reduce((total, day) => total + day.wins + day.losses, 0))) * 100,
    bestDay,
    worstDay
  };
}

export function weekStartForDate(value) {
  const date = dateValue(value);
  if (!date) return '';
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateKey(date);
}

export function shiftCalendarMonth(value, amount) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function summarizeWeek(startDate, dailyRecords) {
  const start = dateValue(startDate);
  if (!start) return null;
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    return dateKey(date);
  });
  const days = dates.map(date => dailyRecords.find(day => day.date === date))
    .filter(day => day && !day.future);
  const tradingDays = days.filter(day => day.hasActivity);
  const resultDays = tradingDays.filter(day => day.hasRecordedResult);
  const wins = days.reduce((total, day) => total + day.wins, 0);
  const losses = days.reduce((total, day) => total + day.losses, 0);
  const pnlDays = days.filter(day => day.pnlAvailable);
  return {
    startDate,
    endDate: dates[6],
    netPnl: pnlDays.reduce((total, day) => total + day.netPnl, 0),
    pnlAvailable: pnlDays.length > 0,
    winningDays: resultDays.filter(day => day.result === 'green').length,
    losingDays: resultDays.filter(day => day.result === 'red').length,
    neutralDays: resultDays.filter(day => day.result === 'neutral').length,
    wins,
    losses,
    noTrades: days.reduce((total, day) => total + day.noTrades, 0),
    winRate: wins + losses ? wins / (wins + losses) * 100 : 0
  };
}
