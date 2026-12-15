import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChartNoAxesCombined } from 'lucide-react';
import { money } from '../utils/trading.js';
import { isNseHoliday } from '../utils/nseMarketCalendar.js';
import './dashboard-overview.css';

const dayLabel = date => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric' }).format(new Date(date + 'T12:00:00+05:30'));

export function DashboardOverview({ rows, date, holidays = [], onOpenCalendar, showLaptopPanels = false }) {
  const [metric, setMetric] = useState('pnl');
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null);
  useEffect(() => {
    if (!selectedCalendarDay) return undefined;
    const closeOnEscape = event => { if (event.key === 'Escape') setSelectedCalendarDay(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedCalendarDay]);
  const chart = useMemo(() => {
    const grouped = new Map();
    for (const row of rows) {
      if (!row.date) continue;
      const item = grouped.get(row.date) || { date: row.date, pnl: 0, wins: 0, losses: 0, trades: 0 };
      if (Number.isFinite(row.pnl)) { item.pnl += Number(row.pnl); if (row.outcome !== 'No Trade') item.trades += 1; }
      if (row.outcome === 'Win') item.wins += 1;
      if (row.outcome === 'Loss') item.losses += 1;
      grouped.set(row.date, item);
    }
    let cumulative = 0;
    return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-15).map(item => {
      cumulative += item.pnl;
      return { ...item, value: metric === 'pnl' ? cumulative : metric === 'win-rate' ? (item.wins + item.losses ? item.wins / (item.wins + item.losses) * 100 : 0) : item.trades };
    });
  }, [rows, metric]);

  const width = 620, height = 210, left = 44, right = 12, top = 12, bottom = 26;
  const values = chart.map(item => item.value);
  const min = Math.min(0, ...values), max = Math.max(0, ...values), spread = max - min || 1;
  const points = chart.map((item, index) => ({
    ...item,
    x: left + (chart.length < 2 ? .5 : index / (chart.length - 1)) * (width - left - right),
    y: top + (max - item.value) / spread * (height - top - bottom)
  }));
  const path = points.map((point, index) => (index ? 'L ' : 'M ') + point.x + ' ' + point.y).join(' ');
  const area = points.length ? path + ' L ' + points.at(-1).x + ' ' + (height - bottom) + ' L ' + points[0].x + ' ' + (height - bottom) + ' Z' : '';
  const valueLabel = value => metric === 'pnl' ? money(value) : metric === 'win-rate' ? value.toFixed(0) + '%' : String(value);

  const tradeDistribution = useMemo(() => {
    const closed = rows.filter(row => ['Win', 'Loss', 'Neutral'].includes(row.outcome));
    return { wins: closed.filter(row => row.outcome === 'Win').length, losses: closed.filter(row => row.outcome === 'Loss').length, breakeven: closed.filter(row => row.outcome === 'Neutral').length, total: closed.length };
  }, [rows]);
  const monthlyPnl = useMemo(() => {
    const [year, month] = date.split('-').map(Number);
    return Array.from({ length: 6 }, (_, offset) => {
      const value = new Date(Date.UTC(year, month - 1 - (5 - offset), 1));
      const key = `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}`;
      const total = rows.filter(row => row.date?.startsWith(key) && Number.isFinite(Number(row.pnl)) && row.outcome !== 'No Trade').reduce((sum, row) => sum + Number(row.pnl), 0);
      return { key, label: new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(value), total };
    });
  }, [rows, date]);
  const monthlyScale = Math.max(1, ...monthlyPnl.map(item => Math.abs(item.total)));

  const [year, month] = date.split('-').map(Number);
  const firstOffset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
  const monthPrefix = date.slice(0, 7) + '-';
  const holidaysByDate = new Map(holidays.map(day => [day.date, day]));
  const calendarDays = new Map();
  const calendarRecords = new Map();
  for (const row of rows) {
    if (!row.date?.startsWith(monthPrefix) || row.outcome === 'No Trade' || row.pnl === null || row.pnl === undefined || !Number.isFinite(Number(row.pnl))) continue;
    const item = calendarDays.get(row.date) || { pnl: 0, count: 0 };
    item.pnl += Number(row.pnl);
    item.count += 1;
    calendarDays.set(row.date, item);
    calendarRecords.set(row.date, [...(calendarRecords.get(row.date) || []), row]);
  }
  const detailedRows = selectedCalendarDay ? calendarRecords.get(selectedCalendarDay.date) || [] : [];
  const dayProfit = detailedRows.reduce((sum, row) => sum + Math.max(0, Number(row.pnl) || 0), 0);
  const dayLoss = detailedRows.reduce((sum, row) => sum + Math.max(0, -(Number(row.pnl) || 0)), 0);
  const dayNet = dayProfit - dayLoss;
  const selectedDateLabel = selectedCalendarDay ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(selectedCalendarDay.date + 'T12:00:00+05:30')) : '';

  return <section className="dashboard-overview-grid" aria-label="Trading performance and calendar">
    <article className="panel dashboard-performance-panel">
      <header className="dashboard-widget-head"><div><span className="eyebrow">PERFORMANCE OVERVIEW</span><h2>{metric === 'pnl' ? 'Cumulative realized P&L' : metric === 'win-rate' ? 'Daily win rate' : 'Completed trades per day'}</h2></div><div className="dashboard-chart-tabs" role="tablist" aria-label="Performance chart metric">{[['pnl', 'P&L'], ['win-rate', 'Win rate'], ['trades', 'Trades']].map(([key, label]) => <button type="button" role="tab" aria-selected={metric === key} className={metric === key ? 'active' : ''} key={key} onClick={() => setMetric(key)}>{label}</button>)}</div></header>
      {points.length ? <div className="dashboard-chart-wrap"><div className="dashboard-chart-legend"><span>{points.length} trading dates</span><b>{valueLabel(points.at(-1).value)}</b></div><svg className="dashboard-performance-chart" viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none" role="img" aria-label={'Performance trend for latest ' + points.length + ' trading dates'}><defs><linearGradient id="dashboard-performance-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity=".25"/><stop offset="100%" stopColor="var(--green)" stopOpacity="0"/></linearGradient></defs>{Array.from({ length: 5 }, (_, index) => { const y = top + index * (height - top - bottom) / 4; return <line key={index} x1={left} x2={width - right} y1={y} y2={y} className="dashboard-chart-gridline"/>; })}<path d={area} fill="url(#dashboard-performance-fill)"/><path d={path} className="dashboard-chart-path"/><circle cx={points.at(-1).x} cy={points.at(-1).y} r="4" className="dashboard-chart-point"/></svg><div className="dashboard-chart-dates"><span>{dayLabel(points[0].date)}</span><span>{dayLabel(points.at(-1).date)}</span></div></div> : <div className="dashboard-chart-empty"><ChartNoAxesCombined size={22}/><b>Performance chart will appear here</b><span>Recorded results build your daily overview.</span></div>}
    </article>
    {showLaptopPanels && <article className="panel dashboard-trade-distribution"><header className="dashboard-widget-head"><div><span className="eyebrow">TRADE DISTRIBUTION</span><h2>Results mix</h2></div></header><div className="dashboard-distribution-body"><div className="dashboard-trade-donut" style={{'--win-share': `${tradeDistribution.total ? tradeDistribution.wins / tradeDistribution.total * 100 : 0}%`, '--loss-share': `${tradeDistribution.total ? (tradeDistribution.wins + tradeDistribution.losses) / tradeDistribution.total * 100 : 0}%`}}><div><b>{tradeDistribution.total}</b><span>Total trades</span></div></div><div className="dashboard-distribution-legend"><span><i className="win"/>Profitable <b>{tradeDistribution.wins}</b><strong>{tradeDistribution.total ? (tradeDistribution.wins / tradeDistribution.total * 100).toFixed(1) : '0.0'}%</strong></span><span><i className="loss"/>Losses <b>{tradeDistribution.losses}</b><strong>{tradeDistribution.total ? (tradeDistribution.losses / tradeDistribution.total * 100).toFixed(1) : '0.0'}%</strong></span><span><i className="even"/>Breakeven <b>{tradeDistribution.breakeven}</b><strong>{tradeDistribution.total ? (tradeDistribution.breakeven / tradeDistribution.total * 100).toFixed(1) : '0.0'}%</strong></span></div></div></article>}
    {showLaptopPanels && <article className="panel dashboard-monthly-performance"><header className="dashboard-widget-head"><div><span className="eyebrow">REALIZED PERFORMANCE</span><h2>Monthly P&amp;L</h2></div><b>{money(monthlyPnl.reduce((sum, item) => sum + item.total, 0))}</b></header><div className="dashboard-monthly-bars">{monthlyPnl.map(item => <div key={item.key} title={`${item.label}: ${money(item.total)}`}><strong className={item.total >= 0 ? 'positive' : 'negative'}>{Math.abs(item.total) >= 1000 ? `${item.total < 0 ? '−' : ''}${(Math.abs(item.total) / 1000).toFixed(1)}k` : money(item.total)}</strong><span className={item.total < 0 ? 'loss' : 'profit'} style={{height: `${Math.max(5, Math.abs(item.total) / monthlyScale * 100)}%`}}/><small>{item.label}</small></div>)}</div></article>}
    <article className="panel dashboard-calendar-preview"><header className="dashboard-widget-head"><div><span className="eyebrow">TRADING CALENDAR</span><h2>{monthLabel}</h2></div><button type="button" className="dashboard-calendar-open" onClick={onOpenCalendar} aria-label="Open full trading calendar"><ArrowUpRight size={17}/></button></header><div className="dashboard-month-grid"><div className="dashboard-weekdays">{'Mon Tue Wed Thu Fri Sat Sun'.split(' ').map(day => <span key={day}>{day}</span>)}</div><div className="dashboard-days">{Array.from({ length: firstOffset }, (_, index) => <i key={'blank-' + index} aria-hidden="true"/>)}{Array.from({ length: daysInMonth }, (_, index) => { const day = index + 1; const key = monthPrefix + String(day).padStart(2, '0'); const stats = calendarDays.get(key); const records = calendarRecords.get(key) || []; const profit = records.reduce((sum, row) => sum + Math.max(0, Number(row.pnl) || 0), 0); const loss = records.reduce((sum, row) => sum + Math.max(0, -(Number(row.pnl) || 0)), 0); const holiday = isNseHoliday(key, holidaysByDate.has(key) ? holidays : []); const weekday = new Date(`${key}T12:00:00.000Z`).getUTCDay(); const weekend = weekday === 0 || weekday === 6; const nonTrading = Boolean(holiday || weekend); const noTradeReason = holiday ? holiday.note || 'Market holiday · NSE closed' : weekend ? 'Weekend · NSE closed' : 'No completed result recorded'; const noTradeLabel = holiday || weekend ? 'No trading profit' : 'No profit recorded'; const label = stats ? `${dayLabel(key)} · Profit ${money(profit)} · Loss ${money(loss)} · Net ${money(profit-loss)} · ${stats.count} realized records. Click for details.` : `${dayLabel(key)} · ${noTradeLabel} · ${noTradeReason}`; const dayClass = stats ? stats.pnl > 0 ? 'profit' : stats.pnl < 0 ? 'loss' : 'neutral' : ''; return <button type="button" key={key} className={`dashboard-calendar-day ${dayClass}${nonTrading ? ' holiday' : ''}${key === date ? ' today' : ''}`} title={label} onClick={() => stats && setSelectedCalendarDay({ date: key, stats })} aria-label={label} aria-haspopup={stats ? 'dialog' : undefined} aria-disabled={!stats}>{day}{stats && <i/>}<span className="dashboard-day-tooltip" role="tooltip"><b>{dayLabel(key)}</b>{stats ? <><span>Profit <strong className="profit-text">{money(profit)}</strong></span><span>Loss <strong className="loss-text">{money(loss)}</strong></span><span>Net <strong className={profit-loss>=0?'profit-text':'loss-text'}>{money(profit-loss)}</strong></span><small>Click for {stats.count} details</small></> : <><span className={holiday || weekend ? 'holiday-tooltip-label' : ''}>{noTradeLabel}</span><small>{noTradeReason}</small></>}</span></button>; })}</div></div><div className="dashboard-calendar-legend"><span><i className="profit"/>Profit</span><span><i className="loss"/>Loss</span><span><i className="holiday"/>Holiday / weekend</span><b>{calendarDays.size} active dates · All sources</b></div></article>
    {selectedCalendarDay&&<div className="dashboard-calendar-dialog-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setSelectedCalendarDay(null);}}><section className="dashboard-calendar-dialog" role="dialog" aria-modal="true" aria-labelledby="dashboard-calendar-dialog-title"><header><div><span className="eyebrow">STOCKS &amp; SHEETS</span><h2 id="dashboard-calendar-dialog-title">{selectedDateLabel}</h2></div><button type="button" className="dashboard-calendar-open" onClick={()=>setSelectedCalendarDay(null)} aria-label="Close daily details">×</button></header><div className="dashboard-calendar-totals"><div><span>Profit</span><b className="profit-text">{money(dayProfit)}</b></div><div><span>Loss</span><b className="loss-text">{money(dayLoss)}</b></div><div><span>Net P&amp;L</span><b className={dayNet>=0?'profit-text':'loss-text'}>{money(dayNet)}</b></div></div><div className="dashboard-calendar-records">{detailedRows.map((row,index)=><article key={`${row.source}-${row.symbol}-${index}`}><div><b>{row.name||row.symbol}</b><small>{row.source} · {row.outcome||'Recorded'}</small></div><div><strong className={row.pnl>=0?'profit-text':'loss-text'}>{money(row.pnl)}</strong><small>Entry {row.entry>0?money(row.entry):'—'} · Exit {row.exit>0?money(row.exit):'—'} · Qty {row.quantity||'—'}</small></div></article>)}</div></section></div>}
  </section>;
}
