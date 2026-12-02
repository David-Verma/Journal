import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDailyPerformance,
  calculateRecordedStockPnl,
  calculateSheetRealizedPnl,
  shiftCalendarMonth,
  summarizeMonth,
  summarizeWeek,
  weekStartForDate
} from './calendarPerformance.js';

const today = '2026-11-30';
const plansFor = outcomes => outcomes.map((outcome, index) => ({
  _id: `item-${index}`,
  symbol: `STOCK${index}`,
  outcome
}));

test('fallback result colors follow recorded wins, losses, ties, and no-trade outcomes', () => {
  assert.equal(calculateDailyPerformance('2026-11-02', {
    today, plannedStocks: plansFor(['Win', 'Win'])
  }).result, 'green');
  assert.equal(calculateDailyPerformance('2026-11-03', {
    today, plannedStocks: plansFor(['Loss', 'Loss'])
  }).result, 'red');
  assert.equal(calculateDailyPerformance('2026-11-04', {
    today, plannedStocks: plansFor(['Win', 'Win', 'Loss'])
  }).result, 'green');
  assert.equal(calculateDailyPerformance('2026-11-05', {
    today, plannedStocks: plansFor(['Win', 'Loss'])
  }).result, 'neutral');
  const noTrade = calculateDailyPerformance('2026-11-06', {
    today, plannedStocks: plansFor(['No Trade', 'No Trade'])
  });
  assert.equal(noTrade.result, 'no-trade');
  assert.equal(noTrade.noTrades, 2);
  assert.equal(noTrade.losses, 0);
});

test('pending plans and future dates do not receive performance results', () => {
  const pending = calculateDailyPerformance('2026-11-07', {
    today, plannedStocks: plansFor(['Pending', ''])
  });
  assert.equal(pending.result, 'empty');
  assert.equal(pending.hasRecordedResult, false);

  const future = calculateDailyPerformance('2026-12-01', {
    today, plannedStocks: plansFor(['Win'])
  });
  assert.equal(future.result, 'empty');
  assert.equal(future.future, true);
  assert.equal(future.wins, 0);
  assert.equal(future.plannedStocks.length, 1);
  assert.equal(future.stockRecords[0].outcome, '');
});

test('actual trade P&L is net of charges and takes precedence over linked outcomes', () => {
  const day = calculateDailyPerformance('2026-11-09', {
    today,
    plannedStocks: [{ _id: 'item-1', watchlistId: 'list-1', symbol: 'AAA', outcome: 'Loss', actualEntry: 10, actualExit: 5, actualQuantity: 5, actualDirection: 'Buy', actualCharges: 0 }],
    trades: [
      { id: 'trade-1', watchlistId: 'list-1', watchlistItemId: 'item-1', symbol: 'AAA', date: '2026-11-09', exitDate: '2026-11-09', status: 'Closed', direction: 'Long', entry: 100, exit: 120, quantity: 2, charges: 2 },
      { id: 'trade-2', symbol: 'BBB', date: '2026-11-09', exitDate: '2026-11-09', status: 'Closed', direction: 'Short', entry: 100, exit: 90, quantity: 1, charges: 1 },
      { id: 'trade-3', symbol: 'CCC', date: '2026-11-09', exitDate: '2026-11-09', status: 'Closed', direction: 'Long', entry: 100, exit: 80, quantity: 1, charges: 2 }
    ]
  });

  assert.equal(day.grossProfit, 50);
  assert.equal(day.grossLoss, 20);
  assert.equal(day.charges, 5);
  assert.equal(day.netPnl, 25);
  assert.equal(day.wins, 2);
  assert.equal(day.losses, 1);
  assert.equal(day.result, 'green');
});

test('charges can turn gross profit into a red day and zero net P&L is neutral', () => {
  const chargedLoss = calculateDailyPerformance('2026-11-10', {
    today,
    trades: [{ id: 'charged', date: '2026-11-10', exitDate: '2026-11-10', status: 'Closed', direction: 'Long', entry: 100, exit: 110, quantity: 1, charges: 12 }]
  });
  assert.equal(chargedLoss.grossProfit, 10);
  assert.equal(chargedLoss.netPnl, -2);
  assert.equal(chargedLoss.result, 'red');

  const breakeven = calculateDailyPerformance('2026-11-11', {
    today,
    trades: [{ id: 'flat', date: '2026-11-11', exitDate: '2026-11-11', status: 'Closed', direction: 'Long', entry: 100, exit: 110, quantity: 1, charges: 10 }]
  });
  assert.equal(breakeven.netPnl, 0);
  assert.equal(breakeven.result, 'neutral');
});

test('recorded stock executions calculate Buy and Sell P&L with charges', () => {
  const day = calculateDailyPerformance('2026-11-12', {
    today,
    plannedStocks: [
      { symbol: 'BUY', outcome: 'Win', actualEntry: 100, actualExit: 110, actualQuantity: 3, actualDirection: 'Buy', actualCharges: 2 },
      { symbol: 'SELL', outcome: 'Win', actualEntry: 100, actualExit: 90, actualQuantity: 2, actualDirection: 'Sell', actualCharges: 1 }
    ]
  });
  assert.equal(day.grossProfit, 50);
  assert.equal(day.charges, 3);
  assert.equal(day.netPnl, 47);
  assert.equal(day.wins, 2);
  assert.equal(day.tradesTaken, 2);
  assert.equal(day.result, 'green');
});

test('monthly and weekly summaries use daily results and local calendar dates', () => {
  const records = [
    calculateDailyPerformance('2026-11-02', { today, plannedStocks: plansFor(['Win', 'Win']) }),
    calculateDailyPerformance('2026-11-03', { today, plannedStocks: plansFor(['Loss']) }),
    calculateDailyPerformance('2026-11-04', { today, plannedStocks: plansFor(['No Trade']) }),
    calculateDailyPerformance('2026-11-05', {
      today,
      trades: [{ id: 'closed', date: '2026-11-05', exitDate: '2026-11-05', status: 'Closed', direction: 'Long', entry: 10, exit: 15, quantity: 2, charges: 1 }]
    })
  ];
  const monthly = summarizeMonth('2026-11', records);
  assert.equal(monthly.totalTradingDays, 4);
  assert.equal(monthly.greenDays, 2);
  assert.equal(monthly.redDays, 1);
  assert.equal(monthly.noTradeDays, 1);
  assert.equal(monthly.wins, 3);
  assert.equal(monthly.losses, 1);
  assert.equal(monthly.noTrades, 1);
  assert.equal(monthly.netPnl, 9);
  assert.equal(monthly.winRate, 75);

  const weekly = summarizeWeek('2026-11-02', records);
  assert.equal(weekly.endDate, '2026-11-08');
  assert.equal(weekly.netPnl, 9);
  assert.equal(weekly.winningDays, 2);
  assert.equal(weekly.losingDays, 1);
  assert.equal(weekly.neutralDays, 0);
  assert.equal(weekly.wins, 3);
  assert.equal(weekly.losses, 1);
  assert.equal(weekly.noTrades, 1);
  assert.equal(weekly.winRate, 75);
});

test('month and week navigation preserve local date keys', () => {
  assert.equal(shiftCalendarMonth('2026-01', -1), '2025-12');
  assert.equal(shiftCalendarMonth('2026-12', 1), '2027-01');
  assert.equal(weekStartForDate('2026-11-21'), '2026-11-16');
});

test('Sheet realized P&L uses actual partial exit fills and the remaining TP/SL quantity', () => {
  const completed = {
    result: 'TP Hit', entry: 100, quantity: 10, tp: 110, remainingQuantity: 0,
    exitFills: [{ quantity: 4, price: 107 }, { quantity: 6, price: 110 }]
  };
  assert.equal(calculateSheetRealizedPnl(completed), 88);
  assert.equal(calculateSheetRealizedPnl({
    result: 'Pending', entry: 100, quantity: 10, remainingQuantity: 6,
    exitFills: [{ quantity: 4, price: 107 }]
  }), 28);
});

test('Pending Watchlist partial exits contribute only their recorded realized P&L', () => {
  const stock = {
    outcome: 'Pending', actualEntry: 100, actualQuantity: 10, actualDirection: 'Buy', actualCharges: 3,
    actualExitFills: [{ quantity: 4, price: 107 }, { quantity: 2, price: 97 }]
  };
  assert.equal(calculateRecordedStockPnl(stock), 19);
  const day = calculateDailyPerformance('2026-11-12', { today, plannedStocks: [{ symbol: 'PARTIAL', ...stock }] });
  assert.equal(day.netPnl, 19);
  assert.equal(day.wins, 1);
  assert.equal(day.result, 'green');
});
