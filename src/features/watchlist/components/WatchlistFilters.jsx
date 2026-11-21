import React from 'react';
import { BOOKMARKS, TRADING_TYPES, WATCHLIST_STATUSES } from '../constants.js';

export default function WatchlistFilters({ filters, onChange, pro, onReset }) {
  const set = (key, value) => onChange(current => ({ ...current, [key]: value }));
  return (
    <div className="watchlist-filters">
      <input type="search" value={filters.search} onChange={event => set('search', event.target.value)} placeholder="Search watchlists or symbols…" aria-label="Search watchlists or symbols" />
      <select value={filters.type} onChange={event => set('type', event.target.value)} aria-label="Trading type">
        <option value="">All trading types</option>
        {TRADING_TYPES.map(type => <option key={type}>{type}</option>)}
      </select>
      {!pro ? (
        <input type="date" value={filters.date} onChange={event => set('date', event.target.value)} aria-label="Trading date" />
      ) : (
        <>
          <label className="filter-date">From <input type="date" value={filters.from} onChange={event => set('from', event.target.value)} /></label>
          <label className="filter-date">To <input type="date" value={filters.to} onChange={event => set('to', event.target.value)} /></label>
          <select value={filters.marker} onChange={event => set('marker', event.target.value)} aria-label="Bookmark colour">
            <option value="">All bookmark colours</option>
            {BOOKMARKS.map(color => <option key={color.value} value={color.value}>{color.label}</option>)}
          </select>
          <select value={filters.status} onChange={event => set('status', event.target.value)} aria-label="Watchlist status">
            <option value="">All statuses</option>
            {WATCHLIST_STATUSES.map(status => <option key={status}>{status}</option>)}
          </select>
          <select value={filters.sort} onChange={event => set('sort', event.target.value)} aria-label="Sort watchlists">
            <option value="date-desc">Newest trading date</option>
            <option value="date-asc">Oldest trading date</option>
            <option value="created-desc">Recently created</option>
            <option value="stocks-desc">Most stocks</option>
          </select>
        </>
      )}
      <button className="btn subtle" type="button" onClick={onReset}>Clear</button>
    </div>
  );
}
