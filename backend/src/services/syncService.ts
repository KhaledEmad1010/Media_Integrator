import { adapters, getAdapter, type AdapterRegistry } from '../adapters';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import type { LinkedAccount, PlatformAdapter } from '../types/adapter';
import type { SyncResult } from '../types/api';
import type { Platform } from '../types/post';
import { needsRefresh, persistTokens, toDomainAccount, toPublicAccount, type AccountRow } from './accountService';
import { upsertPosts } from './postStore';

// An account synced less than this long ago is skipped, so pressing Refresh
// repeatedly cannot get us rate-limited (or banned) by Mastodon or Bluesky.
// 25 s sits just under the feed page's 30-second background check.
export const SYNC_COOLDOWN_MS = 25_000;
// One page of the newest posts per account (we show LATEST posts, see README).
export const SYNC_PAGE_SIZE = 40;

// POST /api/sync: refresh every linked account of one user.
// Promise.allSettled (not Promise.all) waits for ALL accounts and never fails
// as a whole: if Bluesky is down, the Mastodon posts are still saved, and the
// response says exactly which account failed and why.
export async function syncUser(
  userId: string,
  registry: AdapterRegistry = adapters,
  now: Date = new Date(),
): Promise<SyncResult[]> {
  const rows: AccountRow[] = await prisma.linkedAccount.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });

  const settled = await Promise.allSettled(rows.map((row) => syncAccount(row, registry, now)));

  // `settled` has the same order as `rows`, so index i belongs to rows[i].
  const results = rows.map((row, i) => {
    const outcome = settled[i];
    return outcome?.status === 'fulfilled' ? outcome.value : errorResult(row, outcome?.reason);
  });

  // Remember failures on the account, so the Accounts page can say "Session expired"
  // even later. (A successful sync clears it in syncAccount; reconnecting clears it too.)
  await Promise.all(
    results
      .filter((r) => r.status === 'error')
      .map((r) =>
        prisma.linkedAccount
          .update({ where: { id: r.accountId }, data: { syncError: r.error?.code ?? 'SYNC_FAILED' } })
          .catch(() => undefined), // the account may have been unlinked meanwhile
      ),
  );
  return results;
}

// Sync ONE account: cooldown check -> refresh token if needed -> fetch -> save.
async function syncAccount(row: AccountRow, registry: AdapterRegistry, now: Date): Promise<SyncResult> {
  const { id: accountId, platform, handle } = toPublicAccount(row);

  if (row.lastSyncedAt && now.getTime() - row.lastSyncedAt.getTime() < SYNC_COOLDOWN_MS) {
    return { accountId, platform, handle, status: 'skipped', fetched: 0 };
  }

  const adapter = getAdapter(platform, registry);
  let account = toDomainAccount(row); // decrypts the tokens, in memory only

  // Proactive refresh: the stored expiry says the access token is (nearly) expired.
  if (needsRefresh(account, now.getTime())) {
    account = await refreshAndSave(adapter, account);
  }

  let result;
  try {
    result = await adapter.fetchPosts(account, { limit: SYNC_PAGE_SIZE });
  } catch (err) {
    // Reactive refresh: the platform rejected the token anyway (e.g. revoked
    // early). Refresh ONCE and retry; a second failure is reported as an error.
    if (!isTokenExpired(err) || !adapter.refreshAuth) throw err;
    account = await refreshAndSave(adapter, account);
    result = await adapter.fetchPosts(account, { limit: SYNC_PAGE_SIZE });
  }

  // Trust our own ids over whatever the adapter set, so a post can never be
  // stored under another account or platform.
  const posts = result.posts.map((post) => ({ ...post, accountId: account.id, platform: account.platform }));
  const fetched = await upsertPosts(account.userId, posts);

  await prisma.linkedAccount.update({ where: { id: account.id }, data: { lastSyncedAt: now, syncError: null } });
  return { accountId, platform, handle, status: 'ok', fetched };
}

// Bluesky rotates BOTH tokens on refresh; the old refresh token stops working,
// so the new ones must be saved immediately (encrypted) or the user is locked out.
async function refreshAndSave(adapter: PlatformAdapter, account: LinkedAccount): Promise<LinkedAccount> {
  if (!adapter.refreshAuth) return account; // platform tokens do not expire (Mastodon)
  const refreshed = await adapter.refreshAuth(account);
  await persistTokens(refreshed);
  return refreshed;
}

function isTokenExpired(err: unknown): boolean {
  return err instanceof AppError && err.code === 'TOKEN_EXPIRED';
}

// Turns a failure into a per-account result. Our own AppErrors carry a safe,
// user-facing message; anything else is logged and replaced by a generic one so
// internals (stack traces, tokens) never reach the browser.
function errorResult(row: AccountRow, err: unknown): SyncResult {
  // platform was validated with Zod when the row was written (accountService).
  const base = { accountId: row.id, platform: row.platform as Platform, handle: row.handle };
  if (err instanceof AppError) {
    return { ...base, status: 'error', fetched: 0, error: { code: err.code, message: err.message } };
  }
  if (env.NODE_ENV !== 'test') console.error(`Sync failed for account ${row.id}:`, err);
  return {
    ...base,
    status: 'error',
    fetched: 0,
    error: { code: 'SYNC_FAILED', message: `Could not sync ${row.handle}. Try again later.` },
  };
}
