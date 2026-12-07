import { describe, expect, it } from 'vitest';
import { feedQuery } from '../src/schemas/feed';
import { buildFeedWhere, decodeCursor, encodeCursor } from '../src/services/feedService';
import { parseMedia } from '../src/services/postStore';

describe('feed query validation', () => {
  it('applies defaults and treats empty parameters as "no filter"', () => {
    expect(feedQuery.parse({ author: '', platform: '', from: '' })).toEqual({ limit: 20 });
  });

  it('turns calendar days into INCLUSIVE UTC bounds (whole first and last day)', () => {
    const q = feedQuery.parse({ from: '2026-12-01', to: '2026-12-07' });
    expect(q.from?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(q.to?.toISOString()).toBe('2026-12-07T23:59:59.999Z');
  });

  it('accepts full ISO timestamps with an offset', () => {
    expect(feedQuery.parse({ from: '2026-12-07T10:00:00+02:00' }).from?.toISOString()).toBe('2026-12-07T08:00:00.000Z');
  });

  it('rejects bad input', () => {
    expect(feedQuery.safeParse({ platform: 'twitter' }).success).toBe(false);
    expect(feedQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(feedQuery.safeParse({ limit: '51' }).success).toBe(false);
    expect(feedQuery.safeParse({ from: 'yesterday' }).success).toBe(false);
    expect(feedQuery.safeParse({ from: '2026-12-08', to: '2026-12-07' }).success).toBe(false); // from > to
  });
});

describe('cursor', () => {
  it('round-trips (createdAt, id)', () => {
    const cursor = { createdAt: new Date('2026-12-07T12:00:00.000Z'), id: 'mastodon:42' };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it('rejects tampered or garbage cursors with 400 INVALID_CURSOR', () => {
    for (const bad of ['not-base64!!', Buffer.from('{"t":"nope","id":"x"}').toString('base64url'), Buffer.from('[]').toString('base64url')]) {
      expect(() => decodeCursor(bad)).toThrow(expect.objectContaining({ status: 400, code: 'INVALID_CURSOR' }));
    }
  });
});

describe('buildFeedWhere', () => {
  it('always scopes by user, and adds nothing else without filters', () => {
    expect(buildFeedWhere('u1', {})).toEqual({ userId: 'u1', AND: [] });
  });

  it('combines every filter with AND', () => {
    const from = new Date('2026-12-01T00:00:00.000Z');
    const to = new Date('2026-12-07T23:59:59.999Z');
    const cursor = { createdAt: new Date('2026-12-05T00:00:00.000Z'), id: 'bluesky:x' };
    const where = buildFeedWhere('u1', { from, to, author: 'jane', account: 'acc1', platform: 'bluesky' }, cursor, false);
    expect(where).toEqual({
      userId: 'u1',
      AND: [
        { createdAt: { gte: from, lte: to } },
        { OR: [{ authorName: { contains: 'jane' } }, { authorHandle: { contains: 'jane' } }] },
        { accountId: 'acc1' },
        { platform: 'bluesky' },
        { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: 'bluesky:x' } }] },
      ],
    });
  });

  it('adds mode: insensitive for PostgreSQL', () => {
    const where = buildFeedWhere('u1', { author: 'Jane' }, undefined, true);
    expect(where.AND).toEqual([
      { OR: [{ authorName: { contains: 'Jane', mode: 'insensitive' } }, { authorHandle: { contains: 'Jane', mode: 'insensitive' } }] },
    ]);
  });
});

describe('parseMedia', () => {
  it('reads valid media JSON and falls back to [] for anything broken', () => {
    expect(parseMedia('[{"type":"image","url":"https://x/1.jpg","alt":"a cat"}]')).toEqual([
      { type: 'image', url: 'https://x/1.jpg', alt: 'a cat' },
    ]);
    expect(parseMedia('not json')).toEqual([]);
    expect(parseMedia('[{"type":"sound","url":"x"}]')).toEqual([]);
  });
});
