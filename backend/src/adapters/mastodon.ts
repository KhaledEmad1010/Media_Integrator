import { z } from 'zod';
import { htmlToText } from '../lib/html';
import { AppError } from '../lib/errors';
import { requestJson, upstreamError } from '../lib/http';
import { assertPublicHost } from '../lib/ssrf';
import { webUrl } from '../lib/url';
import type { FetchPostsOptions, FetchPostsResult, LinkedAccount, PlatformAdapter } from '../types/adapter';
import type { LinkCard, MediaItem, Post, QuotedPost } from '../types/post';

// Mastodon adapter: GET {instance}/api/v1/timelines/home -> unified Post[].
// It only talks HTTP and converts JSON; it never touches the database.

export const MASTODON_MAX_LIMIT = 40; // Mastodon's own maximum for this endpoint

// --- The parts of Mastodon's JSON we use, validated with Zod -----------------
// We never trust a remote server's shape. Fields we do not list are dropped.

const accountSchema = z.object({
  acct: z.string().min(1), // "jane" (same instance) or "jane@other.social"
  display_name: z.string().nullish(),
  username: z.string().nullish(),
  avatar: z.string().nullish(),
});

const attachmentSchema = z.object({
  type: z.string(), // image | video | gifv | audio | unknown
  url: z.string().nullish(),
  remote_url: z.string().nullish(),
  preview_url: z.string().nullish(),
  description: z.string().nullish(), // alt text
});

// Link preview card Mastodon builds for the first link in a post.
const cardSchema = z.object({
  url: z.string(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  image: z.string().nullish(),
});

// The content-bearing part of a status (shared by a status, its reblog and a quoted status).
const contentSchema = z.object({
  id: z.string().min(1),
  created_at: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'invalid date'),
  content: z.string(),
  spoiler_text: z.string().nullish(), // content warning
  sensitive: z.boolean().nullish(), // media marked sensitive by the author
  replies_count: z.number().int().nonnegative().nullish(),
  reblogs_count: z.number().int().nonnegative().nullish(),
  favourites_count: z.number().int().nonnegative().nullish(),
  url: z.string().nullish(),
  uri: z.string(),
  account: accountSchema,
  media_attachments: z.array(attachmentSchema).default([]),
  card: cardSchema.nullish(),
});

// Quote posts (Mastodon 4.5+): shown only when the quoted author accepted the quote.
const quoteSchema = z.object({ state: z.string(), quoted_status: contentSchema.nullish() });

const statusCoreSchema = contentSchema.extend({ quote: quoteSchema.nullish() });
const statusSchema = statusCoreSchema.extend({ reblog: statusCoreSchema.nullish() });

export type MastodonStatus = z.infer<typeof statusSchema>;
type StatusCore = z.infer<typeof statusCoreSchema>;

// --- Mapping helpers ---------------------------------------------------------

// "jane" -> "@jane@mastodon.social"; "jane@other.social" -> "@jane@other.social".
function fullHandle(acct: string, instanceHost: string): string {
  return `@${acct.includes('@') ? acct : `${acct}@${instanceHost}`}`;
}

// Mastodon's "gifv" is a short looping MP4 without sound: shown as a gif.
const MEDIA_TYPE: Record<string, MediaItem['type'] | undefined> = { image: 'image', video: 'video', gifv: 'gif' };

function toMedia(attachments: StatusCore['media_attachments']): MediaItem[] {
  const media: MediaItem[] = [];
  for (const a of attachments) {
    const type = MEDIA_TYPE[a.type];
    const url = a.url ?? a.remote_url; // url is null while a remote file is not cached yet
    if (!type || !url) continue; // audio / unknown attachments are not shown
    media.push({
      type,
      url,
      ...(a.preview_url && { previewUrl: a.preview_url }),
      ...(a.description && { alt: a.description }),
    });
  }
  return media;
}

function toLink(card: StatusCore['card']): LinkCard | undefined {
  const url = webUrl(card?.url);
  if (!card || !url) return undefined;
  const imageUrl = webUrl(card.image);
  return {
    url,
    title: card.title?.trim() || new URL(url).hostname,
    ...(card.description?.trim() && { description: card.description.trim() }),
    ...(imageUrl && { imageUrl }),
  };
}

function toQuote(quote: StatusCore['quote'], instanceHost: string): QuotedPost | undefined {
  const q = quote?.state === 'accepted' ? quote.quoted_status : undefined;
  const postUrl = webUrl(q?.url ?? q?.uri);
  if (!q || !postUrl) return undefined;
  const avatar = webUrl(q.account.avatar);
  return {
    authorName: q.account.display_name || q.account.username || q.account.acct,
    authorHandle: fullHandle(q.account.acct, instanceHost),
    ...(avatar && { authorAvatarUrl: avatar }),
    text: htmlToText(q.content),
    postUrl,
    media: toMedia(q.media_attachments),
  };
}

// A post that quotes another starts with a fallback line for older apps,
// <p class="quote-inline">RE: <a href=...>link</a></p>. We show the quote as a
// card instead, so that line is removed.
const QUOTE_INLINE = /<p\b[^>]*class="[^"]*\bquote-inline\b[^"]*"[^>]*>[\s\S]*?<\/p>/gi;

// Counts are read-only information; only set when Mastodon reported all three.
function stats(s: StatusCore): Post['stats'] {
  const { replies_count: replies, reblogs_count: reposts, favourites_count: likes } = s;
  return replies != null && reposts != null && likes != null ? { replies, reposts, likes } : undefined;
}

// One Mastodon status -> one Post.
// A boost (reblog) arrives as a wrapper status whose `reblog` field holds the
// original post. We show the ORIGINAL (its author, text, media, date) and record
// who boosted it. Using the original's id means the same post boosted by two
// people we follow is stored once, not twice.
export function mapMastodonStatus(status: MastodonStatus, account: LinkedAccount, instanceHost: string): Post {
  const original = status.reblog ?? status;
  const quote = toQuote(original.quote, instanceHost);
  const link = toLink(original.card);
  const body = htmlToText(quote ? original.content.replace(QUOTE_INLINE, '') : original.content);
  const warning = original.spoiler_text?.trim();

  return {
    id: `mastodon:${original.id}`,
    platform: 'mastodon',
    accountId: account.id,
    authorName: original.account.display_name || original.account.username || original.account.acct,
    authorHandle: fullHandle(original.account.acct, instanceHost),
    ...(original.account.avatar && { authorAvatarUrl: original.account.avatar }),
    text: body,
    // The UI shows the warning and hides the body until the user clicks "Show".
    ...(warning && { contentWarning: warning }),
    ...((original.sensitive || warning) && { sensitive: true }),
    ...(stats(original) && { stats: stats(original) }),
    media: toMedia(original.media_attachments),
    ...(link && { link }),
    ...(quote && { quote }),
    createdAt: new Date(original.created_at).toISOString(),
    postUrl: original.url ?? original.uri,
    isRepost: status.reblog != null,
    ...(status.reblog && { repostedBy: fullHandle(status.account.acct, instanceHost) }),
  };
}

// --- The adapter ---------------------------------------------------------------

async function fetchPosts(account: LinkedAccount, opts: FetchPostsOptions): Promise<FetchPostsResult> {
  if (!account.instanceUrl) throw upstreamError('Mastodon (account has no instance)');
  const instance = new URL(account.instanceUrl);
  await assertPublicHost(instance.hostname); // SSRF check again: DNS may have changed since linking

  const url = new URL('/api/v1/timelines/home', instance);
  url.searchParams.set('limit', String(Math.min(opts.limit, MASTODON_MAX_LIMIT)));
  if (opts.cursor) url.searchParams.set('max_id', opts.cursor); // older than this status

  const { status, body } = await requestJson(url.toString(), {
    headers: { Authorization: `Bearer ${account.accessToken}` },
  });

  if (status === 401) {
    // Mastodon tokens do not expire, so a 401 means the user revoked our access.
    throw new AppError(401, 'TOKEN_EXPIRED', 'Mastodon access was revoked, please reconnect');
  }
  if (status === 429) throw new AppError(429, 'RATE_LIMITED', 'Mastodon is rate limiting us. Try again later.');
  if (status !== 200 || !Array.isArray(body)) throw upstreamError('Mastodon (home timeline)');

  // Validate each status on its own: one malformed or deleted post is skipped
  // instead of failing the whole page (guideline 7: unavailable posts).
  const statuses = body.flatMap((raw) => {
    const parsed = statusSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });

  const posts = statuses.map((s) => mapMastodonStatus(s, account, instance.hostname));
  // The next (older) page starts below the last WRAPPER status we received.
  const last = statuses.at(-1);
  return { posts, ...(last && { nextCursor: last.id }) };
}

export const mastodonAdapter: PlatformAdapter = {
  platform: 'mastodon',
  fetchPosts,
  // No refreshAuth: Mastodon access tokens do not expire.
};
