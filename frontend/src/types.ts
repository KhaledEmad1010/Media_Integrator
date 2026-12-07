// Mirrors backend/src/types/post.ts and api.ts. If you change one, change both.

export type Platform = 'mastodon' | 'bluesky';

export type MediaType = 'image' | 'video' | 'gif';

// For Bluesky videos `url` is an HLS playlist (.m3u8): play it with hls.js.
export type MediaItem = {
  type: MediaType;
  url: string;
  previewUrl?: string;
  alt?: string;
};

// Read-only engagement counts reported by the platform at the last sync.
export type PostStats = { replies: number; reposts: number; likes: number };

export type Post = {
  id: string;
  platform: Platform;
  accountId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string;
  text: string;
  media: MediaItem[];
  createdAt: string; // ISO 8601 UTC
  postUrl: string;
  isRepost: boolean;
  repostedBy?: string;
  contentWarning?: string; // Mastodon spoiler text: hide the body until "Show"
  sensitive?: boolean; // blur media until the user chooses to see it
  stats?: PostStats;
};

export type FeedResponse = { posts: Post[]; nextCursor: string | null };

// POST /api/sync response: one entry per linked account.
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
export type ApiErrorBody = { error: { code: string; message: string } };

export type PublicAccount = {
  id: string;
  platform: Platform;
  handle: string;
  instanceUrl: string | null;
  lastSyncedAt: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  syncError: string | null; // code of the last failed sync, null when healthy
};
