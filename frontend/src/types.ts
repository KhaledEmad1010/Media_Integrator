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
};

export type FeedResponse = { posts: Post[]; nextCursor: string | null };
export type ApiErrorBody = { error: { code: string; message: string } };

export type PublicAccount = {
  id: string;
  platform: Platform;
  handle: string;
  instanceUrl: string | null;
  lastSyncedAt: string | null;
};
