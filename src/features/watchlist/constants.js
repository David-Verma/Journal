export const TRADING_TYPES = ['Intraday', 'Swing', 'Positional'];
export const WATCHLIST_STATUSES = ['Active', 'Completed', 'Archived'];
export const STOCK_STATUSES = ['Watching', 'Ready', 'Triggered', 'Trade Taken', 'Skipped', 'Cancelled'];
export const BOOKMARKS = [
  { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'blue', label: 'Blue' },
  { value: 'purple', label: 'Purple' }
];
export const STOCK_LABELS = ['High Priority', 'Breakout', 'Breakdown', 'Support', 'Resistance', 'News', 'Watch Only'];

import { indiaDate } from '../../utils/trading.js';

export function localDate() {
  return indiaDate();
}

export function dayForDate(value) {
  if (!value) return '';
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

export function displayDate(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });
}

export function displayCreatedDate(value) {
  if (!value) return 'Creation date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'Creation date unavailable';
  return date.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
