import type { Platform, Post } from './post';

// Shape of every error response: { error: { code, message } }
export type ApiErrorBody = {
  error: { code: string; message: string };
};

export type FeedResponse = {
  posts: Post[];
  nextCursor: string | null;
};

// POST /api/sync reports every linked account separately, so one failing
// platform is shown as an error for that account instead of failing the request.
//  ok      -> posts fetched and saved (`fetched` = how many)
//  skipped -> synced less than 60 s ago (rate-limit protection), nothing fetched
//  error   -> this account failed; `error.code` tells the UI what to show
//             (e.g. RECONNECT_REQUIRED -> "please reconnect")
export type SyncStatus = 'ok' | 'skipped' | 'error';
export type SyncResult = {
  accountId: string;
  platform: Platform;
  handle: string;
  status: SyncStatus;
  fetched: number;
  error?: { code: string; message: string };
};
export type SyncResponse = { results: SyncResult[] };

// A linked account as the browser sees it. Deliberately has NO token fields.
export type PublicAccount = {
  id: string;
  platform: Platform;
  handle: string;
  instanceUrl: string | null;
  lastSyncedAt: string | null; // ISO 8601
  displayName: string | null;
  avatarUrl: string | null;
  // Error code of the last failed sync (e.g. RECONNECT_REQUIRED), null when healthy.
  syncError: string | null;
};
