import type { Platform, Post } from './post';

// Server-side view of a linked account, handed to adapters.
// Tokens here are DECRYPTED and live only in memory for the duration of a call.
// Never log this object and never serialize it into an API response.
export type LinkedAccount = {
  id: string;
  userId: string;
  platform: Platform;
  handle: string;
  instanceUrl?: string; // Mastodon
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  did?: string; // Bluesky
  lastSyncedAt?: Date;
};

export type FetchPostsOptions = { limit: number; cursor?: string };
export type FetchPostsResult = { posts: Post[]; nextCursor?: string };

// One adapter per platform. Adding a platform means adding one class that
// implements this interface; nothing else in the app changes.
//
// Contract used by the sync service (services/syncService.ts):
//  - fetchPosts returns posts already normalized to `Post` (accountId = account.id,
//    `media` filled, createdAt as ISO 8601 UTC). It does NOT touch the database.
//  - On an upstream 401 (token rejected) throw
//    new AppError(401, 'TOKEN_EXPIRED', '<platform> session expired, please reconnect').
//    If the adapter has refreshAuth, sync then refreshes once and retries.
//  - Any other failure: throw (preferably an AppError). Sync isolates each
//    account, so one failing platform never breaks the others.
//  - refreshAuth returns the account with NEW tokens; sync persists them.
export interface PlatformAdapter {
  platform: Platform;
  fetchPosts(account: LinkedAccount, opts: FetchPostsOptions): Promise<FetchPostsResult>;
  refreshAuth?(account: LinkedAccount): Promise<LinkedAccount>;
}
