import { useEffect, useState } from 'react';
import type { FeedFilters } from '../lib/endpoints';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import type { Platform } from '../types';
import { CalendarIcon, CloseIcon, SearchIcon, SlidersIcon } from './Icons';

type Props = {
  filters: FeedFilters;
  onChange: (patch: Partial<FeedFilters>, opts?: { replace?: boolean }) => void;
  onClear: () => void;
};

const PLATFORM_OPTIONS: { value: Platform | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'mastodon', label: 'Mastodon' },
  { value: 'bluesky', label: 'Bluesky' },
];

// Search + filters. The values live in the URL (?author=&from=&to=&platform=),
// so a refresh or a shared link keeps them; the feed page reads them from there.
export function FilterBar({ filters, onChange, onClear }: Props) {
  const [author, setAuthor] = useState(filters.author ?? '');
  const debounced = useDebouncedValue(author.trim(), 350);
  const [open, setOpen] = useState(Boolean(filters.from || filters.to || filters.platform));

  // Typing -> URL, once the user pauses. `replace` keeps the browser history clean.
  useEffect(() => {
    if (debounced !== (filters.author ?? '')) onChange({ author: debounced || undefined }, { replace: true });
    // Deliberately runs only when the debounced text changes.
  }, [debounced]);

  // URL -> input, when it changes from outside (Back button, "Clear all").
  useEffect(() => {
    if ((filters.author ?? '') !== author.trim()) setAuthor(filters.author ?? '');
    // Deliberately runs only when the URL value changes.
  }, [filters.author]);

  const activeCount = [filters.from, filters.to, filters.platform, filters.account, filters.author].filter(Boolean).length;

  return (
    <section className="card filter-card" aria-label="Search and filters">
      <div className="filter-row">
        <label className="search-pill">
          <SearchIcon size={18} />
          <span className="sr-only">Search by author</span>
          <input
            type="search"
            placeholder="Search authors or handles…"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={100}
          />
        </label>
        <button
          type="button"
          className={`icon-button${open ? ' is-active' : ''}`}
          aria-expanded={open}
          aria-controls="filter-panel"
          onClick={() => setOpen((v) => !v)}
          title="Filters"
        >
          <SlidersIcon />
          {activeCount > 0 && <span className="dot-count">{activeCount}</span>}
        </button>
      </div>

      {open && (
        <div id="filter-panel" className="filter-panel">
          <div className="filter-dates">
            <label className="field-chip">
              <CalendarIcon size={16} />
              <span>From</span>
              <input
                type="date"
                value={filters.from ?? ''}
                max={filters.to}
                onChange={(e) => onChange({ from: e.target.value || undefined })}
              />
            </label>
            <label className="field-chip">
              <CalendarIcon size={16} />
              <span>To</span>
              <input
                type="date"
                value={filters.to ?? ''}
                min={filters.from}
                onChange={(e) => onChange({ to: e.target.value || undefined })}
              />
            </label>
          </div>

          <div className="segmented" role="radiogroup" aria-label="Platform">
            {PLATFORM_OPTIONS.map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={filters.platform === o.value}
                className={`segment${filters.platform === o.value ? ' is-active' : ''}${o.value ? ` segment-${o.value}` : ''}`}
                // Choosing a platform clears a single-account filter (they would conflict).
                onClick={() => onChange({ platform: o.value, account: undefined })}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeCount > 0 && (
        <button
          type="button"
          className="clear-button"
          onClick={() => {
            setAuthor('');
            onClear();
          }}
        >
          <CloseIcon size={14} /> Clear all filters
        </button>
      )}
    </section>
  );
}
