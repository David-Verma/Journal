import React from 'react';
export default function WatchlistFilters({ filters, onChange, pro, onReset }) {
  const set = (key, value) => onChange(current => ({ ...current, [key]: value }));
  return (
    <div className="watchlist-filters">
      <input type="search" value={filters.search} onChange={event => set('search', event.target.value)} placeholder="Search watchlists or symbols…" aria-label="Search watchlists or symbols" />
      {!pro ? (
        <input type="date" value={filters.date} onChange={event => set('date', event.target.value)} aria-label="Trading date" />
      ) : (
        <>
          <label className="filter-date">From <input type="date" value={filters.from} onChange={event => set('from', event.target.value)} /></label>
          <label className="filter-date">To <input type="date" value={filters.to} onChange={event => set('to', event.target.value)} /></label>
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
