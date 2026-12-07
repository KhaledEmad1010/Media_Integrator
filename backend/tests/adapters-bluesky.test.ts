import { afterEach, describe, expect, it, vi } from 'vitest';
import { blueskyAdapter } from '../src/adapters/bluesky';
import { refreshBlueskyAccount } from '../src/services/bluesky/session';
import type { LinkedAccount } from '../src/types/adapter';
import timeline from './fixtures/bluesky-timeline.json';
import { mockFetch } from './helpers/mockFetch';

afterEach(() => vi.unstubAllGlobals());

const account: LinkedAccount = {
  id: 'acc-b', userId: 'u1', platform: 'bluesky', handle: '@me.bsky.social', did: 'did:plc:me',
  accessToken: 'ACCESS-JWT', refreshToken: 'REFRESH-JWT',
};
const TIMELINE = /^https:\/\/bsky\.social\/xrpc\/app\.bsky\.feed\.getTimeline\?/;

describe('Bluesky adapter: mapping (sample payload)', () => {
  it('turns the timeline into unified posts', async () => {
    mockFetch([{ method: 'GET', url: TIMELINE, reply: () => ({ json: timeline }) }]);
    const { posts, nextCursor } = await blueskyAdapter.fetchPosts(account, { limit: 40 });

    expect(posts).toHaveLength(9); // the 10th item is malformed and skipped
    expect(nextCursor).toBe('2026-12-07T08:00:00.000Z::bafycursor');
    const [images, video, gif, link, quote, ghost, plainQuote, deletedQuote, badLink] = posts;

    // 1) Images: full-size url + thumbnail, empty alt text omitted. Text stays as typed (no HTML on Bluesky).
    expect(images).toEqual({
      id: 'bluesky:at://did:plc:jane/app.bsky.feed.post/3kimg111',
      platform: 'bluesky',
      accountId: 'acc-b',
      authorName: 'Jane B',
      authorHandle: '@jane.bsky.social',
      authorAvatarUrl: 'https://cdn.bsky.app/img/avatar/jane.jpg',
      text: 'Two photos <b>not html</b>',
      media: [
        { type: 'image', url: 'https://cdn.bsky.app/img/feed_fullsize/a.jpg', previewUrl: 'https://cdn.bsky.app/img/feed_thumbnail/a.jpg', alt: 'Sunset' },
        { type: 'image', url: 'https://cdn.bsky.app/img/feed_fullsize/b.jpg', previewUrl: 'https://cdn.bsky.app/img/feed_thumbnail/b.jpg' },
      ],
      createdAt: '2026-12-07T10:00:00.000Z',
      postUrl: 'https://bsky.app/profile/jane.bsky.social/post/3kimg111', // last segment of the at:// URI
      isRepost: false,
      stats: { replies: 1, reposts: 3, likes: 7 },
    });

    // 2) Repost of a video: HLS playlist + thumbnail, original author, who reposted it.
    expect(video).toMatchObject({
      authorName: 'sara.bsky.social', // empty displayName falls back to the handle
      media: [{
        type: 'video',
        url: 'https://video.bsky.app/watch/did%3Aplc%3Asara/bafyvid/playlist.m3u8',
        previewUrl: 'https://video.bsky.app/watch/did%3Aplc%3Asara/bafyvid/thumbnail.jpg',
        alt: 'A dog running',
      }],
      createdAt: '2026-12-06T12:00:00.000Z', // the ORIGINAL post's time
      isRepost: true,
      repostedBy: '@omar.bsky.social',
      sensitive: true, // "graphic-media" moderation label -> blurred in the UI
    });
    expect(video).not.toHaveProperty('authorAvatarUrl');

    // 3) Tenor GIF (an "external" embed) becomes a gif, not a link card;
    // 4) an ordinary link card has no media but a link preview (empty description omitted).
    expect(gif?.media).toEqual([{
      type: 'gif',
      url: 'https://media.tenor.com/abc123/dance.gif?hh=200&ww=300',
      previewUrl: 'https://cdn.bsky.app/img/feed_thumbnail/gif.jpg',
      alt: 'Alt: dancing cat',
    }]);
    expect(gif).not.toHaveProperty('link');
    expect(link?.media).toEqual([]);
    expect(link?.link).toEqual({
      url: 'https://example.com/article',
      title: 'Article',
      imageUrl: 'https://cdn.bsky.app/img/feed_thumbnail/link.jpg',
    });

    // 5) Quote post with its own photo: media read from recordWithMedia.media,
    //    the quoted post read from recordWithMedia.record.record.
    expect(quote?.media).toEqual([{ type: 'image', url: 'https://cdn.bsky.app/img/feed_fullsize/q.jpg', previewUrl: 'https://cdn.bsky.app/img/feed_thumbnail/q.jpg', alt: 'Quote photo' }]);
    expect(quote?.quote).toEqual({
      authorName: 'Sara',
      authorHandle: '@sara.bsky.social',
      authorAvatarUrl: 'https://cdn.bsky.app/img/avatar/sara.jpg',
      text: 'My video',
      postUrl: 'https://bsky.app/profile/sara.bsky.social/post/3kvid222',
      media: [],
    });

    // 6) Unverified handle -> DID is used; a bogus createdAt falls back to indexedAt.
    expect(ghost).toMatchObject({
      authorHandle: '@did:plc:ghost',
      postUrl: 'https://bsky.app/profile/did:plc:ghost/post/3kbad666',
      createdAt: '2026-12-07T08:00:00.000Z',
    });

    // 7) A quote with no text of its own (these looked empty before): the quoted
    //    post, with its own photo, becomes the quote card.
    expect(plainQuote).toMatchObject({
      authorName: 'GameSpot',
      text: '',
      quote: {
        authorName: 'lee.bsky.social',
        authorHandle: '@lee.bsky.social',
        text: 'Read this article',
        postUrl: 'https://bsky.app/profile/lee.bsky.social/post/3klink444',
        media: [{ type: 'image', url: 'https://cdn.bsky.app/img/feed_fullsize/qq.jpg', previewUrl: 'https://cdn.bsky.app/img/feed_thumbnail/qq.jpg' }],
      },
    });
    expect(plainQuote?.quote).not.toHaveProperty('authorAvatarUrl');

    // 8) Quoting a deleted post: no quote card. 9) A javascript: link card is dropped.
    expect(deletedQuote).not.toHaveProperty('quote');
    expect(badLink).not.toHaveProperty('link');
  });
});

describe('Bluesky adapter: request', () => {
  it('sends the access JWT, passes the cursor, and caps the page size at 100', async () => {
    const { calls } = mockFetch([{ method: 'GET', url: TIMELINE, reply: () => ({ json: { feed: [] } }) }]);
    const result = await blueskyAdapter.fetchPosts(account, { limit: 500, cursor: 'abc::def' });

    const url = new URL(calls[0]?.url ?? '');
    expect(url.searchParams.get('limit')).toBe('100');
    expect(url.searchParams.get('cursor')).toBe('abc::def');
    expect(calls[0]?.headers.Authorization).toBe('Bearer ACCESS-JWT');
    expect(result).toEqual({ posts: [] });
  });
});

describe('Bluesky adapter: errors (never crash, always a typed AppError)', () => {
  const cases: [string, Parameters<typeof mockFetch>[0][number]['reply'], object][] = [
    ['expired access token (400 ExpiredToken)', () => ({ status: 400, json: { error: 'ExpiredToken', message: 'Token has expired' } }), { status: 401, code: 'TOKEN_EXPIRED' }],
    ['invalid token (401)', () => ({ status: 401, json: { error: 'AuthenticationRequired' } }), { status: 401, code: 'TOKEN_EXPIRED' }],
    ['other bad request (400)', () => ({ status: 400, json: { error: 'InvalidRequest' } }), { status: 502, code: 'UPSTREAM_ERROR' }],
    ['rate limit (429)', () => ({ status: 429, json: {} }), { status: 429, code: 'RATE_LIMITED' }],
    ['unexpected body', () => ({ json: { posts: 'nope' } }), { status: 502, code: 'UPSTREAM_ERROR' }],
    ['network down', () => 'network-error', { status: 502, code: 'UPSTREAM_UNREACHABLE' }],
  ];
  it.each(cases)('%s', async (_name, reply, expected) => {
    mockFetch([{ method: 'GET', url: TIMELINE, reply }]);
    await expect(blueskyAdapter.fetchPosts(account, { limit: 40 })).rejects.toMatchObject(expected);
  });

  it('retries a timeline request once when the connection drops, then succeeds', async () => {
    let n = 0;
    const { calls } = mockFetch([{ method: 'GET', url: TIMELINE, reply: () => (++n === 1 ? 'network-error' : { json: { feed: [] } }) }]);
    await expect(blueskyAdapter.fetchPosts(account, { limit: 40 })).resolves.toEqual({ posts: [] });
    expect(calls).toHaveLength(2);
  });

  it('gives up after the second dropped connection', async () => {
    const { calls } = mockFetch([{ method: 'GET', url: TIMELINE, reply: () => 'network-error' }]);
    await expect(blueskyAdapter.fetchPosts(account, { limit: 40 })).rejects.toMatchObject({ code: 'UPSTREAM_UNREACHABLE' });
    expect(calls).toHaveLength(2);
  });

  it('uses the Phase 3 refresh helper as refreshAuth', () => {
    expect(blueskyAdapter.refreshAuth).toBe(refreshBlueskyAccount);
  });
});
