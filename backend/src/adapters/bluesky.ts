import { z } from 'zod';
import { AppError } from '../lib/errors';
import { requestJson, upstreamError } from '../lib/http';
import { webUrl } from '../lib/url';
import { BSKY_SERVICE, refreshBlueskyAccount } from '../services/bluesky/session';
import type { FetchPostsOptions, FetchPostsResult, LinkedAccount, PlatformAdapter } from '../types/adapter';
import type { LinkCard, MediaItem, Post, QuotedPost } from '../types/post';

// Bluesky adapter: GET /xrpc/app.bsky.feed.getTimeline -> unified Post[].
// It only talks HTTP and converts JSON; it never touches the database.

export const BLUESKY_MAX_LIMIT = 100; // Bluesky's own maximum for this endpoint

// --- The parts of Bluesky's JSON we use, validated with Zod -------------------

const profileSchema = z.object({
  did: z.string(),
  handle: z.string(),
  displayName: z.string().nullish(),
  avatar: z.string().nullish(),
});

// Embeds come in several kinds, told apart by `$type`. We keep them loose here
// (z.looseObject keeps unknown fields) and read them in toMedia().
const embedSchema = z.looseObject({ $type: z.string() });

const postViewSchema = z.object({
  uri: z.string().startsWith('at://'), // at://did:plc:xyz/app.bsky.feed.post/3kabc
  author: profileSchema,
  record: z.looseObject({ text: z.string().default(''), createdAt: z.string().optional() }),
  embed: embedSchema.optional(),
  replyCount: z.number().int().nonnegative().optional(),
  repostCount: z.number().int().nonnegative().optional(),
  likeCount: z.number().int().nonnegative().optional(),
  labels: z.array(z.looseObject({ val: z.string() })).optional(), // moderation labels
  // When Bluesky's servers saw the post (trusted clock). Must be a valid date:
  // it is the fallback when the author's createdAt is not.
  indexedAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'invalid date'),
});

const feedItemSchema = z.object({
  post: postViewSchema,
  // Present when the item is in our timeline because someone we follow reposted it.
  reason: z.looseObject({ $type: z.string(), by: profileSchema.optional() }).optional(),
});

const timelineSchema = z.object({
  feed: z.array(z.unknown()),
  cursor: z.string().optional(),
});

export type BlueskyFeedItem = z.infer<typeof feedItemSchema>;

// --- Media --------------------------------------------------------------------

const imagesView = z.object({
  images: z.array(z.object({ fullsize: z.string(), thumb: z.string().optional(), alt: z.string().optional() })),
});
const videoView = z.object({
  playlist: z.string(), // HLS playlist (.m3u8): the browser plays it with hls.js
  thumbnail: z.string().optional(),
  alt: z.string().optional(),
});
const externalView = z.object({
  external: z.object({
    uri: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    thumb: z.string().optional(),
  }),
});
// A quoted post as Bluesky shows it (app.bsky.embed.record#viewRecord).
const viewRecord = z.object({
  $type: z.literal('app.bsky.embed.record#viewRecord'),
  uri: z.string().startsWith('at://'),
  author: profileSchema,
  value: z.looseObject({ text: z.string().default('') }),
  embeds: z.array(embedSchema).optional(), // the quoted post's own media
});

// GIFs picked in the Bluesky app are Tenor links shown as an "external" embed.
function isTenorGif(uri: string): boolean {
  try {
    const url = new URL(uri);
    return url.hostname === 'media.tenor.com' && url.pathname.endsWith('.gif');
  } catch {
    return false;
  }
}

function toMedia(embed: z.infer<typeof embedSchema> | undefined): MediaItem[] {
  if (!embed) return [];
  const type = embed.$type;

  if (type === 'app.bsky.embed.images#view') {
    const parsed = imagesView.safeParse(embed);
    if (!parsed.success) return [];
    return parsed.data.images.map((img) => ({
      type: 'image' as const,
      url: img.fullsize,
      ...(img.thumb && { previewUrl: img.thumb }),
      ...(img.alt && { alt: img.alt }),
    }));
  }
  if (type === 'app.bsky.embed.video#view') {
    const parsed = videoView.safeParse(embed);
    if (!parsed.success) return [];
    const v = parsed.data;
    return [{ type: 'video', url: v.playlist, ...(v.thumbnail && { previewUrl: v.thumbnail }), ...(v.alt && { alt: v.alt }) }];
  }
  if (type === 'app.bsky.embed.external#view') {
    const parsed = externalView.safeParse(embed);
    if (!parsed.success || !isTenorGif(parsed.data.external.uri)) return []; // ordinary link cards: no media
    const e = parsed.data.external;
    return [{ type: 'gif', url: e.uri, ...(e.thumb && { previewUrl: e.thumb }), ...(e.description && { alt: e.description }) }];
  }
  if (type === 'app.bsky.embed.recordWithMedia#view') {
    // A quote post WITH its own media: the media sits in `media`.
    const inner = embedSchema.safeParse((embed as { media?: unknown }).media);
    return inner.success ? toMedia(inner.data) : [];
  }
  return []; // plain quote posts and unknown embed types: no media
}

// An ordinary link card (not a Tenor GIF, which toMedia already shows).
function toLink(embed: z.infer<typeof embedSchema> | undefined): LinkCard | undefined {
  if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') {
    const inner = embedSchema.safeParse((embed as { media?: unknown }).media);
    return inner.success ? toLink(inner.data) : undefined;
  }
  if (embed?.$type !== 'app.bsky.embed.external#view') return undefined;
  const parsed = externalView.safeParse(embed);
  if (!parsed.success || isTenorGif(parsed.data.external.uri)) return undefined;
  const e = parsed.data.external;
  const url = webUrl(e.uri);
  if (!url) return undefined;
  const imageUrl = webUrl(e.thumb);
  return {
    url,
    title: e.title?.trim() || new URL(url).hostname,
    ...(e.description?.trim() && { description: e.description.trim() }),
    ...(imageUrl && { imageUrl }),
  };
}

// The post being quoted. A plain quote has it in `record`; a quote WITH media
// has it one level deeper, in `record.record`. Deleted or blocked quoted posts
// (viewNotFound / viewBlocked) and quoted feeds or lists are not shown.
function toQuote(embed: z.infer<typeof embedSchema> | undefined): QuotedPost | undefined {
  let record: unknown;
  if (embed?.$type === 'app.bsky.embed.record#view') record = (embed as { record?: unknown }).record;
  else if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') {
    record = (embed as { record?: { record?: unknown } }).record?.record;
  } else return undefined;

  const parsed = viewRecord.safeParse(record);
  if (!parsed.success || !parsed.data.uri.includes('/app.bsky.feed.post/')) return undefined;
  const q = parsed.data;
  const author = profileId(q.author);
  const avatar = webUrl(q.author.avatar);
  return {
    authorName: q.author.displayName || q.author.handle,
    authorHandle: `@${author}`,
    ...(avatar && { authorAvatarUrl: avatar }),
    text: q.value.text,
    postUrl: `https://bsky.app/profile/${author}/post/${q.uri.split('/').pop() ?? ''}`,
    media: toMedia(q.embeds?.[0]),
  };
}

// --- Mapping ------------------------------------------------------------------

// Bluesky moderation labels for adult or graphic content: the UI blurs such posts.
const SENSITIVE_LABELS = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);
const isSensitive = (post: BlueskyFeedItem['post']) => post.labels?.some((l) => SENSITIVE_LABELS.has(l.val)) ?? false;

function stats(post: BlueskyFeedItem['post']): Post['stats'] {
  const { replyCount: replies, repostCount: reposts, likeCount: likes } = post;
  return replies !== undefined && reposts !== undefined && likes !== undefined ? { replies, reposts, likes } : undefined;
}

// "handle.invalid" means Bluesky could not verify the handle; the DID still works.
const profileId = (p: z.infer<typeof profileSchema>) => (p.handle === 'handle.invalid' ? p.did : p.handle);

// record.createdAt is set by the author's app and can be wrong (even in the
// future); fall back to indexedAt when it is not a valid date.
function postTime(post: BlueskyFeedItem['post']): string {
  const claimed = post.record.createdAt ? Date.parse(post.record.createdAt) : NaN;
  const time = Number.isNaN(claimed) ? Date.parse(post.indexedAt) : claimed;
  return new Date(time).toISOString();
}

// One feed item -> one Post. A repost shows the ORIGINAL post and records who
// reposted it; the id is the original's URI, so it is stored only once.
export function mapBlueskyItem(item: BlueskyFeedItem, account: LinkedAccount): Post {
  const { post, reason } = item;
  const author = profileId(post.author);
  const rkey = post.uri.split('/').pop() ?? ''; // last segment of the at:// URI
  const repostedBy = reason?.$type === 'app.bsky.feed.defs#reasonRepost' && reason.by ? `@${profileId(reason.by)}` : undefined;

  return {
    id: `bluesky:${post.uri}`,
    platform: 'bluesky',
    accountId: account.id,
    authorName: post.author.displayName || post.author.handle,
    authorHandle: `@${author}`,
    ...(post.author.avatar && { authorAvatarUrl: post.author.avatar }),
    text: post.record.text, // Bluesky text is already plain text (no HTML)
    media: toMedia(post.embed),
    createdAt: postTime(post),
    postUrl: `https://bsky.app/profile/${author}/post/${rkey}`,
    isRepost: repostedBy !== undefined,
    ...(repostedBy && { repostedBy }),
    ...(isSensitive(post) && { sensitive: true }),
    ...(stats(post) && { stats: stats(post) }),
    ...(toLink(post.embed) && { link: toLink(post.embed) }),
    ...(toQuote(post.embed) && { quote: toQuote(post.embed) }),
  };
}

// --- The adapter ----------------------------------------------------------------

// XRPC reports an expired access token as 400 { error: "ExpiredToken" } and a
// bad one as 401. Both mean "refresh and retry" to the sync service.
function isAuthFailure(status: number, body: unknown): boolean {
  if (status === 401) return true;
  const error = (body as { error?: unknown } | null)?.error;
  return status === 400 && (error === 'ExpiredToken' || error === 'InvalidToken');
}

async function fetchPosts(account: LinkedAccount, opts: FetchPostsOptions): Promise<FetchPostsResult> {
  const url = new URL('/xrpc/app.bsky.feed.getTimeline', BSKY_SERVICE);
  url.searchParams.set('limit', String(Math.min(opts.limit, BLUESKY_MAX_LIMIT)));
  if (opts.cursor) url.searchParams.set('cursor', opts.cursor);

  const { status, body } = await requestJson(url.toString(), {
    headers: { Authorization: `Bearer ${account.accessToken}` },
  });

  if (isAuthFailure(status, body)) {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Bluesky session expired, please reconnect');
  }
  if (status === 429) throw new AppError(429, 'RATE_LIMITED', 'Bluesky is rate limiting us. Try again later.');
  const timeline = timelineSchema.safeParse(body);
  if (status !== 200 || !timeline.success) throw upstreamError('Bluesky (timeline)');

  // Validate each item on its own: a malformed or deleted post is skipped
  // instead of failing the whole page (guideline 7: unavailable posts).
  const posts = timeline.data.feed.flatMap((raw) => {
    const parsed = feedItemSchema.safeParse(raw);
    return parsed.success ? [mapBlueskyItem(parsed.data, account)] : [];
  });

  return { posts, ...(timeline.data.cursor && { nextCursor: timeline.data.cursor }) };
}

export const blueskyAdapter: PlatformAdapter = {
  platform: 'bluesky',
  fetchPosts,
  // Bluesky access tokens expire after minutes: the Phase 3 helper gets new ones.
  refreshAuth: refreshBlueskyAccount,
};
