import React from 'react';
import { CalendarDays, ChevronRight, Clock3, Trash2 } from 'lucide-react';
import { displayDate } from '../constants.js';
import { indiaDate } from '../../../utils/trading.js';

export default function WatchlistCard({ watchlist, pro, onOpen, onStatus, onDelete }) {
  const displayName = watchlist.tradingDate === indiaDate() && ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"].includes(watchlist.name)
    ? "Today's Stocks"
    : watchlist.tradingDate > indiaDate() && ["Tomorrow's Stocks", "Next Trading Day's Stocks"].includes(watchlist.name)
      ? "Next Trading Day's Stocks"
      : watchlist.name;
  return (
    <article className="watchlist-workspace-card">
      <button className="watchlist-card-main" type="button" onClick={() => onOpen(watchlist)}>
        <div className="watchlist-card-heading">
          <div className="watchlist-date-icon"><CalendarDays size={17}/></div>
          <div><h3>{displayName}</h3><span>{displayDate(watchlist.tradingDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
          <ChevronRight className="watchlist-card-arrow" size={19}/>
        </div>
        {watchlist.description && <p className="watchlist-card-description">{watchlist.description}</p>}
        <div className="watchlist-card-meta">
          <span className="type-pill">{watchlist.tradingType}</span>
          <span><b>{watchlist.stockCount || 0}</b> stocks</span>
          <span><Clock3 size={13}/> Created {new Date(watchlist.createdAt).toLocaleDateString('en-IN')}</span>
        </div>
      </button>
      <div className="watchlist-card-controls">
        <label><span className="sr-only">Watchlist status</span><select value={watchlist.status} onChange={event => onStatus(watchlist, event.target.value)} aria-label={`Status for ${watchlist.name}`}><option>Active</option><option>Completed</option><option>Archived</option></select></label>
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
