import { Link } from 'react-router';
import { PLATFORM_NAME } from '../lib/format';
import type { PublicAccount } from '../types';
import { Avatar } from './Avatar';
import { BlueskyMark, MastodonMark, PlusIcon } from './Icons';

type Props = {
  accounts: PublicAccount[];
  selected?: string; // account id from the URL, if filtering by one account
  onSelect: (accountId: string | undefined) => void;
};

// "jane@mastodon.social" -> "jane", "jane.bsky.social" -> "jane".
const shortName = (handle: string) => handle.replace(/^@/, '').split(/[@.]/)[0] || handle;

// The "stories" row: one bubble per linked account. Tapping a bubble filters the
// feed to that account (the `account` filter); "All" clears it.
export function AccountRail({ accounts, selected, onSelect }: Props) {
  return (
    <nav className="rail" aria-label="Filter by account">
      <button type="button" className={`rail-item${!selected ? ' is-active' : ''}`} onClick={() => onSelect(undefined)}>
        <span className="rail-all" aria-hidden="true">
          <MastodonMark size={15} />
          <BlueskyMark size={15} />
        </span>
        <span className="rail-label">All</span>
      </button>

      {accounts.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`rail-item${selected === a.id ? ' is-active' : ''}`}
          onClick={() => onSelect(selected === a.id ? undefined : a.id)}
          aria-pressed={selected === a.id}
          title={`${a.handle} (${PLATFORM_NAME[a.platform]})`}
        >
          <span className="rail-avatar">
            <Avatar name={shortName(a.handle)} size={58} platform={a.platform} />
            {/* Corner mark: tells two accounts with the same name apart at a glance. */}
            <span className={`rail-platform rail-platform-${a.platform}`} aria-hidden="true">
              {a.platform === 'mastodon' ? <MastodonMark size={11} /> : <BlueskyMark size={11} />}
            </span>
          </span>
          <span className="rail-label">{shortName(a.handle)}</span>
        </button>
      ))}

      <Link to="/connect" className="rail-item">
        <span className="rail-add" aria-hidden="true">
          <PlusIcon size={22} />
        </span>
        <span className="rail-label">Add</span>
      </Link>
    </nav>
  );
}
