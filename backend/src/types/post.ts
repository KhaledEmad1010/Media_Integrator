// The unified model. Aggregation, filtering and the UI only ever see `Post`,
// never raw Mastodon or Bluesky payloads.

export const PLATFORMS = ['mastodon', 'bluesky'] as const;
export type Platform = (typeof PLATFORMS)[number];

export type Post = {
  id: string; // namespaced, e.g. "mastodon:1098765" or "bluesky:at://did.../app.bsky.feed.post/3k..."
  platform: Platform;
  accountId: string; // this app's LinkedAccount id
  authorName: string;
  authorHandle: string; // "@jane@mastodon.social" or "@jane.bsky.social"
  authorAvatarUrl?: string;
  text: string; // plain text, HTML stripped
  mediaUrls: string[];
  createdAt: string; // ISO 8601 UTC
  postUrl: string; // link to the original post
  isRepost: boolean;
  repostedBy?: string;
};
