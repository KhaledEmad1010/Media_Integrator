import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { MEDIA_TYPES, PLATFORMS, type LinkCard, type MediaItem, type Post, type PostStats, type QuotedPost } from '../types/post';

// The only module that converts between the unified `Post` and a database row.
// Sync writes through it, the feed reads through it.

// Shape of a Post database row (see schema.prisma).
export type PostRow = {
  pk: string;
  id: string;
  userId: string;
  accountId: string;
  platform: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl: string | null;
  text: string;
  media: string; // JSON-encoded MediaItem[]
  createdAt: Date;
  postUrl: string;
  isRepost: boolean;
  repostedBy: string | null;
  contentWarning: string | null;
  sensitive: boolean;
  replyCount: number | null;
  repostCount: number | null;
  likeCount: number | null;
  link: string | null; // JSON-encoded LinkCard
  quote: string | null; // JSON-encoded QuotedPost
  fetchedAt: Date;
};

const platformSchema = z.enum(PLATFORMS);
const mediaItemSchema = z.object({
  type: z.enum(MEDIA_TYPES),
  url: z.string(),
  previewUrl: z.string().optional(),
  alt: z.string().optional(),
});
const mediaSchema = z.array(mediaItemSchema);
const linkSchema = z.object({
  url: z.string(),
  title: z.string(),
  description: z.string().optional(),
  imageUrl: z.string().optional(),
});
const quoteSchema = z.object({
  authorName: z.string(),
  authorHandle: z.string(),
  authorAvatarUrl: z.string().optional(),
  text: z.string(),
  postUrl: z.string(),
  media: mediaSchema,
});

// The column is text, so a broken value must not crash the whole feed:
// anything that is not a valid MediaItem[] is shown as "no media".
export function parseMedia(json: string): MediaItem[] {
  try {
    const parsed = mediaSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

// Same rule for the optional JSON columns: a broken value means "none".
function parseJson<T>(json: string | null, schema: z.ZodType<T>): T | undefined {
  if (!json) return undefined;
  try {
    const parsed = schema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
export const parseLink = (json: string | null): LinkCard | undefined => parseJson(json, linkSchema);
export const parseQuote = (json: string | null): QuotedPost | undefined => parseJson(json, quoteSchema);

// Three nullable count columns -> one optional object (all three or nothing).
function toStats(row: Pick<PostRow, 'replyCount' | 'repostCount' | 'likeCount'>): PostStats | undefined {
  const { replyCount, repostCount, likeCount } = row;
  if (replyCount === null || repostCount === null || likeCount === null) return undefined;
  return { replies: replyCount, reposts: repostCount, likes: likeCount };
}

// Database row -> Post (what the API returns). Built field by field, so
// internal columns (pk, userId, fetchedAt) never reach the browser.
export function toPost(row: PostRow): Post {
  return {
    id: row.id,
    platform: platformSchema.parse(row.platform),
    accountId: row.accountId,
    authorName: row.authorName,
    authorHandle: row.authorHandle,
    authorAvatarUrl: row.authorAvatarUrl ?? undefined,
    text: row.text,
    media: parseMedia(row.media),
    createdAt: row.createdAt.toISOString(),
    postUrl: row.postUrl,
    isRepost: row.isRepost,
    repostedBy: row.repostedBy ?? undefined,
    ...(row.contentWarning && { contentWarning: row.contentWarning }),
    ...(row.sensitive && { sensitive: true }),
    ...(toStats(row) && { stats: toStats(row) }),
    ...(parseLink(row.link) && { link: parseLink(row.link) }),
    ...(parseQuote(row.quote) && { quote: parseQuote(row.quote) }),
  };
}

// Post -> the columns that may change between syncs (an edited text, a new avatar...).
function mutableColumns(post: Post) {
  return {
    authorName: post.authorName,
    authorHandle: post.authorHandle,
    authorAvatarUrl: post.authorAvatarUrl ?? null,
    text: post.text,
    media: JSON.stringify(post.media),
    postUrl: post.postUrl,
    isRepost: post.isRepost,
    repostedBy: post.repostedBy ?? null,
    contentWarning: post.contentWarning ?? null,
    sensitive: post.sensitive ?? false,
    replyCount: post.stats?.replies ?? null,
    repostCount: post.stats?.reposts ?? null,
    likeCount: post.stats?.likes ?? null,
    link: post.link ? JSON.stringify(post.link) : null,
    quote: post.quote ? JSON.stringify(post.quote) : null,
  };
}

// Saves posts for one user WITHOUT duplicates (guideline 6). An upsert means
// "insert if new, otherwise update", keyed on the unique (userId, id) pair, so
// refreshing the feed any number of times leaves one row per post.
// All upserts run in one transaction: either the whole page is saved or none of it.
export async function upsertPosts(userId: string, posts: Post[]): Promise<number> {
  if (posts.length === 0) return 0;
  await prisma.$transaction(
    posts.map((post) =>
      prisma.post.upsert({
        where: { userId_id: { userId, id: post.id } },
        create: {
          id: post.id,
          userId,
          accountId: post.accountId,
          platform: post.platform,
          createdAt: new Date(post.createdAt),
          ...mutableColumns(post),
        },
        update: mutableColumns(post),
      }),
    ),
  );
  return posts.length;
}
