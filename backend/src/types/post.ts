// The unified model. Aggregation, filtering and the UI only ever see `Post`,
// never raw Mastodon or Bluesky payloads.

export const PLATFORMS = ['mastodon', 'bluesky'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const MEDIA_TYPES = ['image', 'video', 'gif'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

// One photo / video / GIF attached to a post (guideline 5: media support).
//  - url:        the full-size file. For Bluesky videos this is an HLS playlist
//                (.m3u8), which the frontend plays with hls.js.
//  - previewUrl: a thumbnail or poster image, shown before a video loads.
//  - alt:        the author's alt text, used for accessibility.
export type MediaItem = {
  type: MediaType;
  url: string;
  previewUrl?: string;
  alt?: string;
};

// Read-only engagement counts as reported by the platform at the last sync.
export type PostStats = { replies: number; reposts: number; likes: number };

// A link preview card: an article or page the post links to.
// Bluesky calls it an "external" embed; Mastodon calls it a "card".
export type LinkCard = {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
};

// A post quoted inside another post (shown as a small nested card).
export type QuotedPost = {
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string;
  text: string;
  postUrl: string;
  media: MediaItem[];
};

export type Post = {
  id: string; // namespaced, e.g. "mastodon:1098765" or "bluesky:at://did.../app.bsky.feed.post/3k..."
  platform: Platform;
  accountId: string; // this app's LinkedAccount id
  authorName: string;
  authorHandle: string; // "@jane@mastodon.social" or "@jane.bsky.social"
  authorAvatarUrl?: string;
  text: string; // plain text, HTML stripped
  media: MediaItem[]; // empty array for text-only posts
  createdAt: string; // ISO 8601 UTC
  postUrl: string; // link to the original post
  isRepost: boolean;
  repostedBy?: string;
  contentWarning?: string; // Mastodon spoiler text: the UI hides the body behind it
  sensitive?: boolean; // true = blur media until the user chooses to show it
  stats?: PostStats;
  link?: LinkCard; // link preview card
  quote?: QuotedPost; // the post this one quotes
};
