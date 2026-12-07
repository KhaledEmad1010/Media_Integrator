import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { NEEDS_RECONNECT, PLATFORM_NAME } from '../lib/format';
import type { Platform, SyncResult } from '../types';
import { AlertIcon, CheckIcon, CloseIcon } from './Icons';
import { PlatformBadge } from './PlatformBadge';

// Grey placeholder card with a shimmer, shown while the feed loads.
// With `platform` it also shows that platform's badge (used in the empty-state preview).
export function PostSkeleton({ platform, still = false }: { platform?: Platform; still?: boolean }) {
  return (
    <div className={`card post skeleton${still ? ' skeleton-still' : ''}`} aria-hidden="true">
      <div className="post-head">
        <span className="sk sk-circle" />
        <div className="post-who">
          <span className="sk sk-line" style={{ width: '42%' }} />
          <span className="sk sk-line" style={{ width: '28%' }} />
        </div>
        {platform && <PlatformBadge platform={platform} compact />}
      </div>
      <span className="sk sk-line" style={{ width: '94%' }} />
      <span className="sk sk-line" style={{ width: '72%' }} />
      <span className="sk sk-media" />
    </div>
  );
}

// Friendly "nothing here" block. `preview` adds faded sample cards underneath,
// so a new user can see what the feed will look like once accounts are linked.
export function EmptyState({
  title,
  children,
  action,
  preview = false,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  preview?: boolean;
}) {
  return (
    <div className={`empty-wrap${preview ? ' empty-wrap-preview' : ''}`}>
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
      {preview && (
        <div className="empty-preview" aria-hidden="true">
          <PostSkeleton platform="mastodon" still />
          <PostSkeleton platform="bluesky" still />
        </div>
      )}
    </div>
  );
}

export function Notice({
  tone,
  children,
  onClose,
}: {
  tone: 'error' | 'success' | 'info' | 'warning';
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

// One small banner per platform that failed during a refresh. The other
// platform's posts stay visible underneath: one failure never blanks the feed.
export function PlatformErrors({
  results,
  onRetry,
  onDismiss,
  retrying,
}: {
  results: SyncResult[];
  onRetry: () => void;
  onDismiss: (accountId: string) => void;
  retrying: boolean;
}) {
  const failed = results.filter((r) => r.status === 'error');
  if (failed.length === 0) return null;
  return (
    <div className="platform-errors">
      {failed.map((r) => {
        const reconnect = r.error !== undefined && NEEDS_RECONNECT.has(r.error.code);
        return (
          <div key={r.accountId} className={`platform-error platform-error-${r.platform}`} role="alert">
            <PlatformBadge platform={r.platform} compact />
            <p>
              {reconnect ? (
                <>
                  <strong>{PLATFORM_NAME[r.platform]} session expired</strong> for {r.handle}.
                </>
              ) : (
                <>
                  <strong>Couldn’t reach {PLATFORM_NAME[r.platform]}</strong>
                  {r.error?.message ? ` — ${r.error.message}` : '.'}
                </>
              )}
            </p>
            {reconnect ? (
              <Link to="/connect" className="button button-small button-ghost">Reconnect</Link>
            ) : (
              <button type="button" className="button button-small button-ghost" onClick={onRetry} disabled={retrying}>
                Retry
              </button>
            )}
            <button type="button" className="notice-close" onClick={() => onDismiss(r.accountId)} aria-label="Dismiss">
              <CloseIcon size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
