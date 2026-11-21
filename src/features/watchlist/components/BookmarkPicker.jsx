import React from 'react';
import { BOOKMARKS } from '../constants.js';

export default function BookmarkPicker({ value = '', onChange, compact = false }) {
  return (
    <div className={`bookmark-picker${compact ? ' compact' : ''}`} role="group" aria-label="Bookmark colour">
      {BOOKMARKS.map(color => (
        <button
          key={color.value}
          type="button"
          className={`bookmark-swatch ${color.value}${value === color.value ? ' selected' : ''}`}
          title={`${color.label}${value === color.value ? ' bookmark selected' : ' bookmark'}`}
          aria-label={`${color.label} bookmark`}
          aria-pressed={value === color.value}
          onClick={() => onChange(value === color.value ? '' : color.value)}
        />
      ))}
    </div>
  );
}
