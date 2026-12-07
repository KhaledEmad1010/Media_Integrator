import { lookup } from 'node:dns/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mastodonAdapter } from '../src/adapters/mastodon';
import type { LinkedAccount } from '../src/types/adapter';
import homeTimeline from './fixtures/mastodon-home.json';
import { mockFetch } from './helpers/mockFetch';

// Every host resolves to a public address unless a test says otherwise.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]),
}));

afterEach(() => vi.unstubAllGlobals());

const account: LinkedAccount = {
  id: 'acc-m', userId: 'u1', platform: 'mastodon', handle: '@me@mastodon.social',
  instanceUrl: 'https://mastodon.social', accessToken: 'MASTO-TOKEN',
};
const HOME = /^https:\/\/mastodon\.social\/api\/v1\/timelines\/home\?/;

describe('Mastodon adapter: mapping (sample payload)', () => {
  it('turns the home timeline into unified posts', async () => {
    mockFetch([{ method: 'GET', url: HOME, reply: () => ({ json: homeTimeline }) }]);
    const { posts, nextCursor } = await mastodonAdapter.fetchPosts(account, { limit: 40 });

    expect(posts).toHaveLength(3); // the 4th status is malformed and skipped
    expect(nextCursor).toBe('113500000000000001');

    // 1) Normal post: HTML stripped (script removed, entities decoded), image with alt text.
    expect(posts[0]).toEqual({
      id: 'mastodon:113500000000000003',
      platform: 'mastodon',
      accountId: 'acc-m',
      authorName: 'Jane Doe',
      authorHandle: '@jane@mastodon.social', // local "jane" gets the instance added
      authorAvatarUrl: 'https://files.mastodon.social/avatars/jane.png',
      text: 'Hello @bob & friends!\n\nSecond line\nthird line <not a tag> 😀',
      media: [{
        type: 'image',
        url: 'https://files.mastodon.social/media/cat.jpg',
        previewUrl: 'https://files.mastodon.social/media/small/cat.jpg',
        alt: 'A cat on a keyboard',
      }],
      createdAt: '2026-12-07T10:00:00.000Z',
      postUrl: 'https://mastodon.social/@jane/113500000000000003',
      isRepost: false,
      stats: { replies: 2, reposts: 5, likes: 11 }, // read-only counts
    });

    // 2) Boost: shows the ORIGINAL post (author, date, media) and who boosted it.
    expect(posts[1]).toEqual({
      id: 'mastodon:113400000000000777',
      platform: 'mastodon',
      accountId: 'acc-m',
      authorName: 'Sara',
      authorHandle: '@sara@fosstodon.org',
      authorAvatarUrl: 'https://files.mastodon.social/cache/sara.png',
      text: 'A video from another server',
      media: [{ type: 'video', url: 'https://cdn.fosstodon.org/clip.mp4', previewUrl: 'https://cdn.fosstodon.org/clip.jpg' }],
      createdAt: '2026-12-06T18:00:00.000Z',
      postUrl: 'https://fosstodon.org/@sara/113400000000000777',
      isRepost: true,
      repostedBy: '@omar@mastodon.social',
    });

    // 3) Content warning kept as its own field (the UI hides the body behind it),
    //    gifv -> gif, audio skipped, name falls back to username.
    expect(posts[2]).toMatchObject({
      authorName: 'lee',
      text: 'spoilers inside',
      contentWarning: 'Movie ending',
      sensitive: true,
      media: [{ type: 'gif', url: 'https://files.mastodon.social/media/dance.mp4', previewUrl: 'https://files.mastodon.social/media/small/dance.png' }],
    });
    expect(posts[2]).not.toHaveProperty('authorAvatarUrl');
    expect(posts[0]).not.toHaveProperty('contentWarning');
    expect(posts[2]).not.toHaveProperty('stats'); // counts missing -> no stats at all
  });
});

describe('Mastodon adapter: link cards and quote posts', () => {
  const base = {
    created_at: '2026-12-07T11:00:00.000Z',
    account: { acct: 'jane', display_name: 'Jane Doe' },
    media_attachments: [],
  };
  const quoted = {
    ...base,
    id: '900',
    content: '<p>The original thought</p>',
    url: 'https://fosstodon.org/@sara/900',
    uri: 'https://fosstodon.org/users/sara/statuses/900',
    account: { acct: 'sara@fosstodon.org', display_name: 'Sara', avatar: 'https://cdn.fosstodon.org/sara.png' },
    media_attachments: [{ type: 'image', url: 'https://cdn.fosstodon.org/q.jpg', preview_url: 'https://cdn.fosstodon.org/q-small.jpg' }],
  };

  async function map(statuses: object[]) {
    mockFetch([{ method: 'GET', url: HOME, reply: () => ({ json: statuses }) }]);
    return (await mastodonAdapter.fetchPosts(account, { limit: 40 })).posts;
  }

  it('keeps the link preview card (empty fields omitted, title falls back to the host)', async () => {
    const [withCard, untitled, evil] = await map([
      { ...base, id: '1', content: '<p>Read this</p>', uri: 'u1', card: { url: 'https://news.example/a', title: 'Big news', description: 'What happened', image: 'https://news.example/a.jpg' } },
      { ...base, id: '2', content: '<p>x</p>', uri: 'u2', card: { url: 'https://news.example/b', title: '', description: '', image: null } },
      { ...base, id: '3', content: '<p>x</p>', uri: 'u3', card: { url: 'javascript:alert(1)', title: 'Click' } },
    ]);
    expect(withCard?.link).toEqual({ url: 'https://news.example/a', title: 'Big news', description: 'What happened', imageUrl: 'https://news.example/a.jpg' });
    expect(untitled?.link).toEqual({ url: 'https://news.example/b', title: 'news.example' });
    expect(evil).not.toHaveProperty('link'); // only http(s) links reach the browser
  });

  it('shows an accepted quote as a quote card and drops the "RE:" fallback line', async () => {
    const [accepted, pending] = await map([
      {
        ...base, id: '4', uri: 'u4',
        content: '<p class="quote-inline">RE: <a href="https://fosstodon.org/@sara/900">fosstodon.org/@sara/900</a></p><p>So true</p>',
        quote: { state: 'accepted', quoted_status: quoted },
      },
      { ...base, id: '5', uri: 'u5', content: '<p>Waiting</p>', quote: { state: 'pending', quoted_status: null } },
    ]);
    expect(accepted?.text).toBe('So true');
    expect(accepted?.quote).toEqual({
      authorName: 'Sara',
      authorHandle: '@sara@fosstodon.org',
      authorAvatarUrl: 'https://cdn.fosstodon.org/sara.png',
      text: 'The original thought',
      postUrl: 'https://fosstodon.org/@sara/900',
      media: [{ type: 'image', url: 'https://cdn.fosstodon.org/q.jpg', previewUrl: 'https://cdn.fosstodon.org/q-small.jpg' }],
    });
    expect(pending).not.toHaveProperty('quote');
  });
});

describe('Mastodon adapter: request', () => {
  it('sends the token, caps the page size at 40, and pages with max_id', async () => {
    const { calls } = mockFetch([{ method: 'GET', url: HOME, reply: () => ({ json: [] }) }]);
    const result = await mastodonAdapter.fetchPosts(account, { limit: 100, cursor: '113500000000000001' });

    const url = new URL(calls[0]?.url ?? '');
    expect(url.searchParams.get('limit')).toBe('40');
    expect(url.searchParams.get('max_id')).toBe('113500000000000001');
    expect(calls[0]?.headers.Authorization).toBe('Bearer MASTO-TOKEN');
    expect(result).toEqual({ posts: [] }); // empty page: no next cursor
  });

  it('refuses an instance that now resolves to a private address (SSRF)', async () => {
    vi.mocked(lookup).mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }] as never);
    const { calls } = mockFetch([]);
    await expect(mastodonAdapter.fetchPosts(account, { limit: 40 })).rejects.toMatchObject({ code: 'INVALID_INSTANCE' });
    expect(calls).toHaveLength(0);
  });
});

describe('Mastodon adapter: errors (never crash, always a typed AppError)', () => {
  const cases: [string, Parameters<typeof mockFetch>[0][number]['reply'], object][] = [
    ['revoked token (401)', () => ({ status: 401, json: { error: 'The access token is invalid' } }), { status: 401, code: 'TOKEN_EXPIRED' }],
    ['rate limit (429)', () => ({ status: 429, json: {} }), { status: 429, code: 'RATE_LIMITED' }],
    ['server error (500)', () => ({ status: 500, json: {} }), { status: 502, code: 'UPSTREAM_ERROR' }],
    ['unexpected body', () => ({ json: { not: 'an array' } }), { status: 502, code: 'UPSTREAM_ERROR' }],
    ['network down', () => 'network-error', { status: 502, code: 'UPSTREAM_UNREACHABLE' }],
  ];
  it.each(cases)('%s', async (_name, reply, expected) => {
    mockFetch([{ method: 'GET', url: HOME, reply }]);
    await expect(mastodonAdapter.fetchPosts(account, { limit: 40 })).rejects.toMatchObject(expected);
  });

  it('has no refreshAuth (Mastodon tokens do not expire)', () => {
    expect(mastodonAdapter.refreshAuth).toBeUndefined();
  });
});
