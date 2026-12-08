import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AccountRail } from '../components/AccountRail';
import { FilterBar } from '../components/FilterBar';
import { ArrowUpIcon, RefreshIcon, ShieldIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { EmptyState, Notice, PlatformErrors, PostSkeleton } from '../components/States';
import { useToast } from '../components/Toast';
import { accountsApi, feedApi, type FeedFilters } from '../lib/endpoints';
import { accountHealth, friendlyError, HEALTH_LABEL, PLATFORM_NAME, relativeTime, shortHandle } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { useNow } from '../lib/useNow';
import type { Post, PublicAccount, SyncResult } from '../types';

const FILTER_KEYS = ['from', 'to', 'author', 'account', 'platform'] as const;
const BACKGROUND_CHECK_MS = 30_000; // look for new posts every 30 seconds while the tab is open

// Smooth scroll to the newest post, or an instant jump when the system asks for reduced motion.
function scrollToTop() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}
const NEAR_TOP_PX = 160; // closer to the top than this: new posts are shown immediately

// The URL is the single source of truth for filters: /feed?author=jane&platform=bluesky
function readFilters(params: URLSearchParams): FeedFilters {
  const platform = params.get('platform');
  return {
    from: params.get('from') || undefined,
    to: params.get('to') || undefined,
    author: params.get('author') || undefined,
    account: params.get('account') || undefined,
    platform: platform === 'mastodon' || platform === 'bluesky' ? platform : undefined,
  };
}

// Newest successful sync over all accounts: "Updated 2 min ago".
function lastUpdated(accounts: PublicAccount[] | null): string | null {
  const times = (accounts ?? []).map((a) => a.lastSyncedAt).filter((t): t is string => t !== null);
  return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null;
}

type Status = 'loading' | 'ready' | 'error';

export function FeedPage() {
  useDocumentTitle('Feed');
  const toast = useToast();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const filterKey = FILTER_KEYS.map((k) => filters[k] ?? '').join('|'); // changes only when a filter changes
  const hasFilters = filterKey.replace(/\|/g, '') !== '';

  const [accounts, setAccounts] = useState<PublicAccount[] | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [failures, setFailures] = useState<SyncResult[]>([]);
  const [pending, setPending] = useState<Post[]>([]); // new posts waiting behind the "New posts" pill
  const [reloadToken, setReloadToken] = useState(0);
  const autoSynced = useRef(false);
  const latestKey = useRef(filterKey);
  // Latest values for callbacks that run later (timers, observers).
  const live = useRef({ posts, filters, status, syncing, cursor, loadingMore });
  live.current = { posts, filters, status, syncing, cursor, loadingMore };

  // --- Filters -> URL ----------------------------------------------------------
  const updateFilters = useCallback(
    (patch: Partial<FeedFilters>, opts?: { replace?: boolean }) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: opts?.replace },
      );
    },
    [setParams],
  );
  const clearFilters = useCallback(() => setParams({}), [setParams]);

  // --- First page: whenever the filters change (or after a manual refresh) -------
  useEffect(() => {
    latestKey.current = filterKey;
    let cancelled = false; // ignore answers for filters the user already changed
    setStatus('loading');
    setError(null);
    setPending([]);
    feedApi
      .page(filters)
      .then((res) => {
        if (cancelled) return;
        setPosts(res.posts);
        setCursor(res.nextCursor);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(friendlyError(err));
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // Deliberately keyed on `filterKey` (not `filters`): same filters = no refetch.
  }, [filterKey, reloadToken]);

  // --- Next page (cursor pagination) --------------------------------------------
  const loadMore = useCallback(async () => {
    const { cursor: c, loadingMore: busy, filters: f } = live.current;
    if (!c || busy) return;
    const key = latestKey.current;
    setLoadingMore(true);
    try {
      const res = await feedApi.page(f, c);
      if (latestKey.current !== key) return; // filters changed meanwhile: drop this page
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.posts.filter((p) => !seen.has(p.id))];
      });
      setCursor(res.nextCursor);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoadingMore(false);
    }
  }, []);

  // Infinite scroll: load the next page when the sentinel below the list comes
  // near the screen. The "Load more" button stays as a fallback.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && live.current.status === 'ready') void loadMore();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, status, cursor]);

  const reloadAccounts = useCallback(() => accountsApi.list().then(setAccounts), []);

  // --- Refresh = sync with the platforms, then reload from our database ----------
  // A manual refresh also goes back to the top, where the newest posts appear.
  const refresh = useCallback(
    async (manual: boolean) => {
      if (manual) scrollToTop();
      setSyncing(true);
      setError(null);
      try {
        const { results } = await feedApi.sync();
        setFailures(results.filter((r) => r.status === 'error'));
        if (manual) {
          const fetched = results.reduce((n, r) => n + r.fetched, 0);
          const ok = results.filter((r) => r.status === 'ok').length;
          if (ok > 0) toast(`Feed updated · ${fetched} post${fetched === 1 ? '' : 's'} checked`);
          else if (results.every((r) => r.status === 'skipped')) toast('Already up to date (refreshed a few seconds ago)', 'info');
        }
        setReloadToken((t) => t + 1);
        await reloadAccounts(); // updates "Updated … ago"
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setSyncing(false);
      }
    },
    [reloadAccounts, toast],
  );

  // --- Background check: sync quietly and surface NEW posts without moving the
  // list the user is reading. Near the top they are added at once; further down
  // they wait behind a "New posts" pill.
  const checkForNew = useCallback(async () => {
    const { status: s, syncing: busy, posts: current, filters: f } = live.current;
    if (s !== 'ready' || busy || document.visibilityState !== 'visible') return;
    try {
      const { results } = await feedApi.sync();
      setFailures(results.filter((r) => r.status === 'error'));
      if (!results.some((r) => r.status === 'ok' && r.fetched > 0)) return;
      const res = await feedApi.page(f);
      const newest = current[0]?.createdAt ?? '';
      const known = new Set(current.map((p) => p.id));
      const fresh = res.posts.filter((p) => p.createdAt > newest && !known.has(p.id));
      void reloadAccounts();
      if (fresh.length === 0) return;
      if (window.scrollY < NEAR_TOP_PX) setPosts((prev) => [...fresh, ...prev]);
      else setPending((prev) => [...fresh.filter((p) => !prev.some((q) => q.id === p.id)), ...prev]);
    } catch {
      // Silent: the next check or a manual refresh will report problems.
    }
  }, [reloadAccounts]);

  useEffect(() => {
    const id = window.setInterval(() => void checkForNew(), BACKGROUND_CHECK_MS);
    return () => window.clearInterval(id);
  }, [checkForNew]);

  function showPending() {
    setPosts((prev) => {
      const known = new Set(prev.map((p) => p.id));
      return [...pending.filter((p) => !known.has(p.id)), ...prev];
    });
    setPending([]);
    scrollToTop();
  }

  // Accounts for the rail; then one automatic refresh per visit so the feed opens fresh.
  // (The backend skips accounts synced in the last 25 s, so this is cheap.)
  useEffect(() => {
    accountsApi
      .list()
      .then((list) => {
        setAccounts(list);
        if (list.length > 0 && !autoSynced.current) {
          autoSynced.current = true;
          void refresh(false);
        }
      })
      .catch((err) => setError(friendlyError(err)));
  }, [refresh]);

  const noAccounts = accounts !== null && accounts.length === 0;
  const updated = lastUpdated(accounts);

  const refreshButton = (
    <>
      <span className="updated-label" aria-live="polite">
        {syncing ? 'Updating…' : updated ? `Updated ${relativeTime(updated, now)}` : ''}
      </span>
      <button
        type="button"
        className={`icon-button icon-button-lg${syncing ? ' is-spinning' : ''}`}
        onClick={() => void refresh(true)}
        disabled={syncing || noAccounts}
        aria-label="Refresh feed"
        data-tip={noAccounts ? 'Connect an account first' : 'Refresh feed'}
      >
        <RefreshIcon />
      </button>
    </>
  );

  return (
    <div className="page page-feed">
      <PageHeader title="Feed" actions={refreshButton} />

      <div className="feed-layout">
        <div className="feed-column stack">
          {accounts && accounts.length > 0 && (
            <AccountRail
              accounts={accounts}
              selected={filters.account}
              onSelect={(id) => updateFilters({ account: id, platform: undefined })}
            />
          )}

          <FilterBar filters={filters} onChange={updateFilters} onClear={clearFilters} disabled={noAccounts} />

          <PlatformErrors
            results={failures}
            retrying={syncing}
            onRetry={() => void refresh(true)}
            onDismiss={(id) => setFailures((list) => list.filter((r) => r.accountId !== id))}
          />
          {error && (
            <Notice tone="error" onClose={() => setError(null)}>
              {error}{' '}
              <button type="button" className="link-button" onClick={() => setReloadToken((t) => t + 1)}>
                Try again
              </button>
            </Notice>
          )}

          {noAccounts ? (
            <EmptyState
              preview
              title="Your feed is waiting"
              action={<Link to="/connect" className="button button-primary">Connect an account</Link>}
            >
              Connect a Mastodon or Bluesky account and their latest posts will appear here, in one timeline.
            </EmptyState>
          ) : status === 'loading' ? (
            <div className="feed" aria-busy="true" aria-label="Loading posts">
              <PostSkeleton />
              <PostSkeleton />
              <PostSkeleton />
            </div>
          ) : status === 'ready' && posts.length === 0 ? (
            hasFilters ? (
              <EmptyState
                title="Nothing matches"
                action={<button type="button" className="button button-ghost" onClick={clearFilters}>Clear filters</button>}
              >
                No posts match these filters. Try a wider date range or another author.
              </EmptyState>
            ) : (
              <EmptyState
                preview
                title="No posts yet"
                action={
                  <button type="button" className="button button-primary" onClick={() => void refresh(true)} disabled={syncing}>
                    {syncing && <span className="spinner" aria-hidden="true" />}
                    Refresh now
                  </button>
                }
              >
                {syncing
                  ? 'Fetching the latest posts…'
                  : 'Nothing here yet. If you just joined, follow a few people on Mastodon or Bluesky, then refresh.'}
              </EmptyState>
            )
          ) : (
            <div className="feed" aria-busy={loadingMore}>
              {posts.map((post, i) => (
                <PostCard key={post.id} post={post} index={i} />
              ))}
            </div>
          )}

          {status === 'ready' && cursor && (
            <>
              <div ref={sentinel} aria-hidden="true" />
              <button type="button" className="button button-ghost load-more" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore && <span className="spinner" aria-hidden="true" />}
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </>
          )}
          {status === 'ready' && !cursor && posts.length > 0 && <p className="feed-end">You're all caught up ✦</p>}
        </div>

        <FeedAside accounts={accounts} updated={updated} now={now} />
      </div>

      {pending.length > 0 && (
        <button type="button" className="new-posts-pill" onClick={showPending}>
          <ArrowUpIcon size={16} />
          {pending.length} new post{pending.length === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}

// Right-hand panel on wide screens (>= 1280px): account health and how the feed works.
function FeedAside({ accounts, updated, now }: { accounts: PublicAccount[] | null; updated: string | null; now: number }) {
  return (
    <aside className="feed-aside" aria-label="Feed details">
      <section className="card aside-card">
        <div className="aside-head">
          <h2>Your accounts</h2>
          <Link to="/connect" className="aside-link">Manage</Link>
        </div>
        {accounts === null ? (
          <p className="muted">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="muted">No accounts connected yet.</p>
        ) : (
          <ul className="aside-accounts">
            {accounts.map((a) => {
              const health = accountHealth(a.syncError);
              return (
                <li key={a.id}>
                  <Avatar name={a.displayName || shortHandle(a.handle)} src={a.avatarUrl ?? undefined} size={36} platform={a.platform} />
                  <span className="aside-account-text">
                    <strong>{a.displayName || shortHandle(a.handle)}</strong>
                    <span>{PLATFORM_NAME[a.platform]} · {a.lastSyncedAt ? relativeTime(a.lastSyncedAt, now) : 'not synced yet'}</span>
                  </span>
                  <span className={`health-dot health-${health}`} title={HEALTH_LABEL[health]}>
                    <span className="sr-only">{HEALTH_LABEL[health]}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card aside-card">
        <h2>How this feed works</h2>
        <ul className="aside-facts">
          <li><strong>Latest first.</strong> Posts are ordered by the time they were published, not by popularity.</li>
          <li><strong>Refreshes itself</strong> every 30 seconds while open.{updated && ` Last update ${relativeTime(updated, now)}.`}</li>
          <li className="aside-trust"><ShieldIcon size={16} /> Read-only: nothing is ever posted for you.</li>
        </ul>
      </section>
    </aside>
  );
}
