import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AccountRail } from '../components/AccountRail';
import { FilterBar } from '../components/FilterBar';
import { RefreshIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { PostCard } from '../components/PostCard';
import { EmptyState, Notice, PostSkeleton, SyncSummary } from '../components/States';
import { accountsApi, feedApi, type FeedFilters } from '../lib/endpoints';
import { friendlyError } from '../lib/format';
import type { Post, PublicAccount, SyncResult } from '../types';

const FILTER_KEYS = ['from', 'to', 'author', 'account', 'platform'] as const;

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

type Status = 'loading' | 'ready' | 'error';

export function FeedPage() {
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
  const [syncResults, setSyncResults] = useState<SyncResult[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const autoSynced = useRef(false);
  const latestKey = useRef(filterKey);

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

  // --- First page: whenever the filters change (or after a sync) ---------------
  useEffect(() => {
    latestKey.current = filterKey;
    let cancelled = false; // ignore answers for filters the user already changed
    setStatus('loading');
    setError(null);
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
  async function loadMore() {
    if (!cursor || loadingMore) return;
    const key = filterKey;
    setLoadingMore(true);
    try {
      const res = await feedApi.page(filters, cursor);
      if (latestKey.current !== key) return; // filters changed meanwhile: drop this page
      setPosts((prev) => [...prev, ...res.posts]);
      setCursor(res.nextCursor);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoadingMore(false);
    }
  }

  // --- Refresh = sync with the platforms, then reload from our database ----------
  // A manual refresh always shows the per-account results; the automatic one on
  // page load stays quiet unless an account failed.
  const refresh = useCallback(async (manual = false) => {
    setSyncing(true);
    setError(null);
    try {
      const { results } = await feedApi.sync();
      if (manual || results.some((r) => r.status === 'error')) setSyncResults(results);
      setReloadToken((t) => t + 1);
      setAccounts(await accountsApi.list()); // updates "last synced"
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSyncing(false);
    }
  }, []);

  // Accounts for the rail; then one automatic refresh per visit so the feed opens fresh.
  // (The backend skips accounts synced in the last 60 s, so this is cheap.)
  useEffect(() => {
    accountsApi
      .list()
      .then((list) => {
        setAccounts(list);
        if (list.length > 0 && !autoSynced.current) {
          autoSynced.current = true;
          void refresh();
        }
      })
      .catch((err) => setError(friendlyError(err)));
  }, [refresh]);

  const noAccounts = accounts !== null && accounts.length === 0;

  return (
    <div className="page">
      <PageHeader
        title="Feed"
        actions={
          <button
            type="button"
            className={`icon-button icon-button-lg${syncing ? ' is-spinning' : ''}`}
            onClick={() => void refresh(true)}
            disabled={syncing || noAccounts}
            title="Refresh: fetch the latest posts"
            aria-label="Refresh feed"
          >
            <RefreshIcon />
          </button>
        }
      />

      <div className="stack">
        {accounts && accounts.length > 0 && (
          <AccountRail
            accounts={accounts}
            selected={filters.account}
            onSelect={(id) => updateFilters({ account: id, platform: undefined })}
          />
        )}

        {!noAccounts && <FilterBar filters={filters} onChange={updateFilters} onClear={clearFilters} />}

        {syncResults.length > 0 && (
          <SyncSummary results={syncResults} onClose={() => setSyncResults([])} />
        )}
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
            title="Your feed is waiting"
            action={<Link to="/connect" className="button button-primary">Connect an account</Link>}
          >
            Connect a Mastodon or Bluesky account and their latest posts will appear here, in one timeline.
          </EmptyState>
        ) : status === 'loading' ? (
          <>
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </>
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
              title="No posts yet"
              action={
                <button type="button" className="button button-primary" onClick={() => void refresh(true)} disabled={syncing}>
                  Refresh now
                </button>
              }
            >
              {syncing ? 'Fetching the latest posts…' : 'Press refresh to fetch the latest posts from your accounts.'}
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
          <button type="button" className="button button-ghost load-more" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore && <span className="spinner" aria-hidden="true" />}
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        )}
        {status === 'ready' && !cursor && posts.length > 0 && <p className="feed-end">You're all caught up ✦</p>}
      </div>
    </div>
  );
}
