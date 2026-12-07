import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { NEEDS_RECONNECT, PLATFORM_NAME } from '../lib/format';
import type { SyncResult } from '../types';
import { AlertIcon, CheckIcon, CloseIcon } from './Icons';
import { PlatformBadge } from './PlatformBadge';

// Grey placeholder cards with a shimmer, shown while the feed loads.
export function PostSkeleton() {
  return (
    <div className="card post skeleton" aria-hidden="true">
      <div className="post-head">
        <span className="sk sk-circle" />
        <div className="post-who">
          <span className="sk sk-line" style={{ width: '40%' }} />
          <span className="sk sk-line" style={{ width: '25%' }} />
        </div>
      </div>
      <span className="sk sk-line" style={{ width: '92%' }} />
      <span className="sk sk-line" style={{ width: '70%' }} />
      <span className="sk sk-media" />
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="card empty">
      <div className="empty-art" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h2 className="serif">{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Notice({
  tone,
  children,
  onClose,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {tone === 'success' ? <CheckIcon size={18} /> : <AlertIcon size={18} />}
      <div className="notice-body">{children}</div>
      {onClose && (
        <button type="button" className="notice-close" onClick={onClose} aria-label="Dismiss">
          <CloseIcon size={16} />
        </button>
      )}
    </div>
  );
}

// What happened to each account after "Refresh". One failing platform is shown
// here, next to the accounts that worked; it never blanks the whole feed.
export function SyncSummary({ results, onClose }: { results: SyncResult[]; onClose: () => void }) {
  if (results.length === 0) return null;
  return (
    <div className="card sync-summary" role="status">
      <div className="sync-head">
        <strong>Refresh results</strong>
        <button type="button" className="notice-close" onClick={onClose} aria-label="Dismiss">
          <CloseIcon size={16} />
        </button>
      </div>
      <ul>
        {results.map((r) => (
          <li key={r.accountId} className={`sync-row sync-${r.status}`}>
            <PlatformBadge platform={r.platform} compact />
            <span className="sync-handle">{r.handle}</span>
            <span className="sync-status">
              {r.status === 'ok' && `${r.fetched} post${r.fetched === 1 ? '' : 's'} updated`}
              {r.status === 'skipped' && 'Up to date (synced under a minute ago)'}
              {r.status === 'error' &&
                (r.error && NEEDS_RECONNECT.has(r.error.code) ? (
                  <>
                    {PLATFORM_NAME[r.platform]} session expired, please{' '}
                    <Link to="/connect">reconnect</Link>
                  </>
                ) : (
                  (r.error?.message ?? 'Could not refresh this account')
                ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
