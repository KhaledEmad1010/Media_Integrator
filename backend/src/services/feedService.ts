import type { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import type { FeedQuery } from '../schemas/feed';
import type { FeedResponse } from '../types/api';
import { toPost, type PostRow } from './postStore';

// ---------------------------------------------------------------------------
// Cursor pagination
// ---------------------------------------------------------------------------
// The feed is ordered by (createdAt DESC, id DESC). A cursor is the position of
// the LAST post of a page; the next page is "everything strictly after it".
// Why not page numbers (?page=3 -> OFFSET 40)? New posts arrive at the top after
// a sync; with offsets every later page shifts down and the user sees duplicates
// or misses posts. A cursor points at a fixed post, so pages stay stable.
// `id` breaks ties when two posts have the same timestamp.

export type FeedCursor = { createdAt: Date; id: string };

// Opaque to the client: base64url(JSON). The browser just sends it back.
export function encodeCursor(cursor: FeedCursor): string {
  return Buffer.from(JSON.stringify({ t: cursor.createdAt.toISOString(), id: cursor.id })).toString('base64url');
}

export function decodeCursor(raw: string): FeedCursor {
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (typeof value === 'object' && value !== null && 't' in value && 'id' in value) {
      const { t, id } = value;
      const createdAt = typeof t === 'string' ? new Date(t) : new Date(NaN);
      if (typeof id === 'string' && id.length > 0 && !Number.isNaN(createdAt.getTime())) return { createdAt, id };
    }
  } catch {
    // fall through: malformed base64 or JSON
  }
  throw AppError.badRequest('Invalid pagination cursor', 'INVALID_CURSOR');
}

// ---------------------------------------------------------------------------
// Filters -> one Prisma WHERE clause (filtering happens IN the database)
// ---------------------------------------------------------------------------

// Case-insensitive author search. SQLite's LIKE (used by Prisma `contains`) is
// already case-insensitive for ASCII letters and does not support `mode`;
// PostgreSQL is case-sensitive and needs mode: 'insensitive'.
const IS_POSTGRES = /^postgres(ql)?:/.test(env.DATABASE_URL);

function textContains(value: string, insensitive: boolean): Prisma.StringFilter {
  // The cast is needed because the generated SQLite types have no `mode` field.
  return (insensitive ? { contains: value, mode: 'insensitive' } : { contains: value }) as Prisma.StringFilter;
}

// Pure function (no DB access), so it is unit-tested on its own.
export function buildFeedWhere(
  userId: string,
  query: Omit<FeedQuery, 'cursor' | 'limit'>,
  cursor?: FeedCursor,
  insensitive: boolean = IS_POSTGRES,
): Prisma.PostWhereInput {
  const and: Prisma.PostWhereInput[] = [];

  if (query.from || query.to) {
    and.push({ createdAt: { ...(query.from && { gte: query.from }), ...(query.to && { lte: query.to }) } });
  }
  if (query.author) {
    // Partial match on the display name OR the handle ("jane", "@jane.bsky").
    const match = textContains(query.author, insensitive);
    and.push({ OR: [{ authorName: match }, { authorHandle: match }] });
  }
  if (query.account) and.push({ accountId: query.account });
  if (query.platform) and.push({ platform: query.platform });
  if (cursor) {
    // "After the cursor" in (createdAt DESC, id DESC) order.
    and.push({
      OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }],
    });
  }

  // userId is ALWAYS part of the query: a user can only ever see their own posts,
  // even if they pass someone else's account id.
  return { userId, AND: and };
}

// GET /api/feed: one page of the merged, newest-first feed.
export async function getFeed(userId: string, query: FeedQuery): Promise<FeedResponse> {
  const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;

  // Ask for ONE extra row: if it exists there is another page. This avoids a
  // separate COUNT query.
  const rows: PostRow[] = await prisma.post.findMany({
    where: buildFeedWhere(userId, query, cursor),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  });

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  const hasMore = rows.length > query.limit;

  return {
    posts: page.map(toPost),
    nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}
