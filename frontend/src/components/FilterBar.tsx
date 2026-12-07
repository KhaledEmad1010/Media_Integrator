import { useEffect, useState } from 'react';
import type { FeedFilters } from '../lib/endpoints';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import type { Platform } from '../types';
import { BlueskyMark, CalendarIcon, CloseIcon, MastodonMark, SearchIcon } from './Icons';

type Props = {
  filters: FeedFilters;
  onChange: (patch: Partial<FeedFilters>, opts?: { replace?: boolean }) => void;
  onClear: () => void;
  disabled?: boolean; // no accounts linked yet: show the controls, but inactive
};

const PLATFORM_CHIPS: { value: Platform | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'mastodon', label: 'Mastodon' },
  { value: 'bluesky', label: 'Bluesky' },
];

// Search + filters. The values live in the URL (?author=&from=&to=&platform=),
// so a refresh or a shared link keeps them; the feed page reads them from there.
export function FilterBar({ filters, onChange, onClear, disabled = false }: Props) {
  const [author, setAuthor] = useState(filters.author ?? '');
  const debounced = useDebouncedValue(author.trim(), 350);
  const [datesOpen, setDatesOpen] = useState(Boolean(filters.from || filters.to));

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

  const dateCount = [filters.from, filters.to].filter(Boolean).length;
  const anyActive = Boolean(filters.from || filters.to || filters.platform || filters.account || filters.author);

  return (
    <section className={`card filter-card${disabled ? ' is-disabled' : ''}`} aria-label="Search and filters">
      <div className="filter-row">
        <label className="search-field">
          <SearchIcon size={18} />
          <span className="sr-only">Search by author name or handle</span>
          <input
            type="search"
            placeholder="Search authors or handles…"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={100}
            disabled={disabled}
          />
        </label>
        <button
          type="button"
          className={`button button-ghost filter-toggle${datesOpen ? ' is-active' : ''}`}
          aria-expanded={datesOpen}
          aria-controls="filter-dates"
          onClick={() => setDatesOpen((v) => !v)}
          disabled={disabled}
        >
          <CalendarIcon size={18} />
          <span className="filter-toggle-label">Dates</span>
          {dateCount > 0 && <span className="count-badge" aria-label={`${dateCount} date filters active`}>{dateCount}</span>}
        </button>
      </div>

      <div className="filter-chips" role="radiogroup" aria-label="Platform">
        {PLATFORM_CHIPS.map((o) => {
          const active = filters.platform === o.value;
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={active}
              className={`chip${active ? ' is-active' : ''}${o.value ? ` chip-${o.value}` : ''}`}
              // Choosing a platform clears a single-account filter (they would conflict).
              onClick={() => onChange({ platform: o.value, account: undefined })}
              disabled={disabled}
            >
              {o.value === 'mastodon' && <MastodonMark size={14} />}
              {o.value === 'bluesky' && <BlueskyMark size={14} />}
              {o.label}
            </button>
          );
        })}
        {anyActive && !disabled && (
          <button
            type="button"
            className="chip chip-clear"
            onClick={() => {
              setAuthor('');
              onClear();
            }}
          >
            <CloseIcon size={14} /> Clear all
          </button>
        )}
      </div>

      {datesOpen && (
        <div id="filter-dates" className="filter-dates">
          <div className="form-field">
            <label htmlFor="filter-from">From</label>
            <input
              id="filter-from"
              className="input"
              type="date"
              value={filters.from ?? ''}
              max={filters.to}
              onChange={(e) => onChange({ from: e.target.value || undefined })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="filter-to">To</label>
            <input
              id="filter-to"
              className="input"
              type="date"
              value={filters.to ?? ''}
              min={filters.from}
              onChange={(e) => onChange({ to: e.target.value || undefined })}
            />
          </div>
        </div>
      )}
    </section>
  );
}
