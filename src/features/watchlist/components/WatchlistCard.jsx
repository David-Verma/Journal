import React from 'react';
import { CalendarDays, ChevronRight, Clock3, Trash2 } from 'lucide-react';
import { displayCreatedDate, displayDate } from '../constants.js';
import { indiaDate } from '../../../utils/trading.js';

const calendarDaysBetween = (from, to) => {
  const parts = value => value.split('-').map(Number);
  const [fromYear, fromMonth, fromDay] = parts(from);
  const [toYear, toMonth, toDay] = parts(to);
  return Math.round((Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / 86400000);
};

export default function WatchlistCard({ watchlist, pro, onOpen, onStatus, onDelete }) {
  const createdOn = displayCreatedDate(watchlist.createdAt);
  const tradedOn = displayDate(watchlist.tradingDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const today = indiaDate();
  const daysLeft = calendarDaysBetween(today, watchlist.tradingDate);
  const shownStatus = watchlist.tradingDate < today ? 'Completed' : watchlist.tradingDate === today ? 'Active' : watchlist.status;
  const isStandardPlan = ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"].includes(watchlist.name);
  const resultSummary = watchlist.resultSummary || {};
  const hasResults = (resultSummary.wins || 0) + (resultSummary.losses || 0) + (resultSummary.noTrades || 0) > 0;
  const formattedPnl = Number(resultSummary.netPnl || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
  const displayName = isStandardPlan
    ? watchlist.tradingDate === indiaDate() ? "Today's Stocks" : watchlist.tradingDate > indiaDate() ? "Next Trading Day's Stocks" : 'Past Session Stocks'
    : watchlist.name;
  return (
    <article className="watchlist-workspace-card" onClick={() => onOpen(watchlist)}>
      <button className="watchlist-card-main" type="button" onClick={event => { event.stopPropagation(); onOpen(watchlist); }}>
        <div className="watchlist-card-heading">
          <div className="watchlist-date-icon"><CalendarDays size={17}/></div>
          <div><h3>{displayName}</h3><span className="watchlist-traded-date"><b>Traded on</b> {tradedOn}</span>{daysLeft > 0 && <small className="watchlist-countdown">{daysLeft} {daysLeft === 1 ? 'day' : 'days'} left until this trading session</small>}</div>
          <ChevronRight className="watchlist-card-arrow" size={19}/>
        </div>
        {watchlist.description && <p className="watchlist-card-description">{watchlist.description}</p>}
        <div className="watchlist-card-meta">
          <span className="type-pill">{watchlist.tradingType}</span>
          <span><b>{watchlist.stockCount || 0}</b> stocks</span>
          {watchlist.shareCount > 0 && <span><b>{watchlist.shareCount.toLocaleString('en-IN')}</b> shares</span>}
          {hasResults ? <span className={`watchlist-card-pnl ${!resultSummary.pnlAvailable ? 'neutral' : (resultSummary.netPnl || 0) > 0 ? 'positive' : (resultSummary.netPnl || 0) < 0 ? 'negative' : 'neutral'}`}><b>Net P&amp;L</b> {resultSummary.pnlAvailable ? formattedPnl : '—'}</span> : <span className="watchlist-card-pnl pending">{watchlist.tradingDate > today ? 'Not traded yet' : `${resultSummary.pending ?? watchlist.stockCount ?? 0} pending${resultSummary.traded ? ` · ${resultSummary.traded} traded` : ''}`}</span>}
          <span className="watchlist-created-date"><Clock3 size={13}/><span><b>Created on</b> {createdOn}</span></span>
        </div>
        {hasResults && <div className="watchlist-card-outcomes"><span className="positive">{resultSummary.wins || 0} wins</span><span className="negative">{resultSummary.losses || 0} losses</span><span className="neutral">{resultSummary.noTrades || 0} no trade</span>{resultSummary.traded > 0 && <span>{resultSummary.traded} traded</span>}</div>}
      </button>
      <div className="watchlist-card-controls" onClick={event => event.stopPropagation()}>
        <label><span className="sr-only">Watchlist status</span><select value={shownStatus} disabled={watchlist.tradingDate <= today} onChange={event => onStatus(watchlist, event.target.value)} aria-label={`Status for ${watchlist.name}`}><option>Active</option><option>Completed</option><option>Archived</option></select></label>
        <button className="mini-action danger" type="button" onClick={() => onDelete(watchlist)} aria-label={`Delete ${watchlist.name}`}><Trash2 size={15}/></button>
      </div>
      {pro && watchlist.markers?.length > 0 && (
        <div className="watchlist-card-markers" aria-label="Bookmark colours used">
          {watchlist.markers.filter(Boolean).map(marker => <span key={marker} className={`bookmark-swatch ${marker}`} title={marker}/>)}
        </div>
      )}
    </article>
  );
}
