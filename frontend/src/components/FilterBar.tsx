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

// Today as YYYY-MM-DD in the user's own time zone (what a date input shows).
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// No dates in the future: there are no posts there yet. The picker already greys
// those days out (max); this also catches a future date typed in by hand.
// (YYYY-MM-DD strings compare correctly as text.)
const notAfterToday = (value: string) => (value > today() ? today() : value);

// While a year is being typed, the browser reports every digit as a full date
// ("0002", "0020", "0203", "2030"). Only a finished year is passed on.
const isComplete = (value: string) => Number(value.slice(0, 4)) >= 1970;

// One date box. It keeps what is being typed locally and reports a date to the
// filters only when it is complete; a future date becomes today.
function DateInput({ id, value, min, max, onCommit }: {
  id: string;
  value?: string;
  min?: string;
  max: string;
  onCommit: (value: string | undefined) => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  // Filters changed from outside ("Clear all", Back button): show the new value.
  useEffect(() => setDraft(value ?? ''), [value]);

  return (
    <input
      id={id}
      className="input"
      type="date"
      value={draft}
      min={min}
      max={max}
      onChange={(e) => {
        const next = e.target.value;
        if (next === '') {
          setDraft('');
          onCommit(undefined);
        } else if (isComplete(next)) {
          const safe = notAfterToday(next);
          setDraft(safe);
          if (safe !== value) onCommit(safe);
        } else {
          setDraft(next); // still typing the year
        }
      }}
    />
  );
}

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
  const maxDate = today();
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
            <DateInput
              id="filter-from"
              value={filters.from}
              max={filters.to && filters.to < maxDate ? filters.to : maxDate}
              onCommit={(from) => onChange({ from })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="filter-to">To</label>
            <DateInput id="filter-to" value={filters.to} min={filters.from} max={maxDate} onCommit={(to) => onChange({ to })} />
          </div>
        </div>
      )}
    </section>
  );
}
