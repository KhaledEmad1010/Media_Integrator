import type { Platform, Post } from './post';

// Shape of every error response: { error: { code, message } }
export type ApiErrorBody = {
  error: { code: string; message: string };
};

export type FeedResponse = {
  posts: Post[];
  nextCursor: string | null;
};

// A linked account as the browser sees it. Deliberately has NO token fields.
export type PublicAccount = {
  id: string;
  platform: Platform;
  handle: string;
  instanceUrl: string | null;
  lastSyncedAt: string | null; // ISO 8601
};
