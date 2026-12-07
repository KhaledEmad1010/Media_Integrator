import { Link } from 'react-router';
import { accountHealth, HEALTH_LABEL, PLATFORM_NAME, shortHandle } from '../lib/format';
import type { PublicAccount } from '../types';
import { Avatar } from './Avatar';
import { BlueskyMark, MastodonMark, PlusIcon } from './Icons';

type Props = {
  accounts: PublicAccount[];
  selected?: string; // account id from the URL, if filtering by one account
  onSelect: (accountId: string | undefined) => void;
};

// The "stories" row: one bubble per linked account. Tapping a bubble filters the
// feed to that account (the `account` filter); "All" clears it.
export function AccountRail({ accounts, selected, onSelect }: Props) {
  return (
    <nav className="rail" aria-label="Filter by account">
      <button
        type="button"
        className={`rail-item${!selected ? ' is-active' : ''}`}
        onClick={() => onSelect(undefined)}
        aria-pressed={!selected}
      >
        <span className="rail-all" aria-hidden="true">
          <MastodonMark size={16} />
          <BlueskyMark size={16} />
        </span>
        <span className="rail-label">All</span>
      </button>

      {accounts.map((a) => {
        const name = a.displayName || shortHandle(a.handle);
        const health = accountHealth(a.syncError);
        return (
          <button
            key={a.id}
            type="button"
            className={`rail-item${selected === a.id ? ' is-active' : ''}`}
            onClick={() => onSelect(selected === a.id ? undefined : a.id)}
            aria-pressed={selected === a.id}
            title={`${a.handle} (${PLATFORM_NAME[a.platform]}) · ${HEALTH_LABEL[health]}`}
          >
            <span className="rail-avatar">
              <Avatar name={name} src={a.avatarUrl ?? undefined} size={60} platform={a.platform} />
              {/* Corner mark: tells two accounts with the same name apart at a glance. */}
              <span className={`rail-platform rail-platform-${a.platform}`} aria-hidden="true">
                {a.platform === 'mastodon' ? <MastodonMark size={11} /> : <BlueskyMark size={11} />}
              </span>
              {health !== 'connected' && <span className="rail-warning" aria-label={HEALTH_LABEL[health]} />}
            </span>
            <span className="rail-label">{name}</span>
          </button>
        );
      })}

      <Link to="/connect" className="rail-item">
        <span className="rail-add" aria-hidden="true">
          <PlusIcon size={22} />
        </span>
        <span className="rail-label">Add</span>
      </Link>
    </nav>
  );
}
