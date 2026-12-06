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
export interface PlatformAdapter {
  platform: Platform;
  fetchPosts(account: LinkedAccount, opts: FetchPostsOptions): Promise<FetchPostsResult>;
  refreshAuth?(account: LinkedAccount): Promise<LinkedAccount>;
}
