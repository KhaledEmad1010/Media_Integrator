import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdapterRegistry } from '../../src/adapters';
import { createApp } from '../../src/app';
import { decrypt } from '../../src/lib/crypto';
import { AppError } from '../../src/lib/errors';
import { prisma } from '../../src/lib/prisma';
import { upsertLinkedAccount } from '../../src/services/accountService';
import type { FetchPostsResult, LinkedAccount, PlatformAdapter } from '../../src/types/adapter';
import type { SyncResult } from '../../src/types/api';
import type { Platform, Post } from '../../src/types/post';

// End-to-end flow on a REAL SQLite database (prisma/test.db, created from the
// committed migrations by globalSetup.ts):
//   HTTP -> sync service -> adapters -> DB -> feed query -> HTTP.
// Only the platform adapters are faked, so no network access or real accounts are needed.

beforeEach(async () => {
  // Children first (posts reference accounts and users).
  await prisma.post.deleteMany();
  await prisma.linkedAccount.deleteMany();
  await prisma.oAuthState.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ----------------------------------------------------------------- helpers

let seq = 0;
function makePost(platform: Platform, createdAt: string, overrides: Partial<Post> = {}): Post {
  seq += 1;
  return {
    id: `${platform}:${seq}`,
    platform,
    accountId: 'set-by-sync',
    authorName: `Author ${seq}`,
    authorHandle: platform === 'mastodon' ? `@author${seq}@mastodon.social` : `@author${seq}.bsky.social`,
    text: `post ${seq}`,
    media: [],
    createdAt,
    postUrl: `https://example.com/${seq}`,
    isRepost: false,
    ...overrides,
  };
}

type FetchImpl = (account: LinkedAccount) => Promise<FetchPostsResult>;

function fakeAdapter(platform: Platform, fetch: FetchImpl, refreshAuth?: PlatformAdapter['refreshAuth']) {
  return { platform, fetchPosts: vi.fn(fetch), ...(refreshAuth && { refreshAuth: vi.fn(refreshAuth) }) };
}

const returns = (posts: Post[]): FetchImpl => async () => ({ posts });

function registry(mastodon: PlatformAdapter, bluesky: PlatformAdapter): AdapterRegistry {
  return { mastodon, bluesky };
}

let n = 0;
// A signed-in "browser" plus its user id.
async function signIn(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const user = { email: `it${++n}@example.com`, password: 'a-long-password-1' };
  const reg = await agent.post('/api/auth/register').send(user);
  expect(reg.status).toBe(201);
  expect((await agent.post('/api/auth/login').send(user)).status).toBe(200); // registering does not sign in
  return { agent, userId: reg.body.user.id as string };
}

function linkMastodon(userId: string) {
  return upsertLinkedAccount({
    userId, platform: 'mastodon', handle: '@me@mastodon.social', instanceUrl: 'https://mastodon.social', accessToken: 'masto-token',
  });
}

function linkBluesky(userId: string, tokenExpiresAt = new Date(Date.now() + 3_600_000)) {
  return upsertLinkedAccount({
    userId, platform: 'bluesky', handle: '@me.bsky.social', did: 'did:plc:me',
    accessToken: 'old-access', refreshToken: 'old-refresh', tokenExpiresAt,
  });
}

// Pretend the last sync was long ago so the 25-second cooldown does not apply.
const expireCooldown = () =>
  prisma.linkedAccount.updateMany({ data: { lastSyncedAt: new Date(Date.now() - 120_000) } });

const byStatus = (results: SyncResult[]) => Object.fromEntries(results.map((r) => [r.platform, r]));

// ----------------------------------------------------------------- tests

describe('sync -> feed (integration)', () => {
  it('fetches both platforms, stores the posts, and serves ONE merged feed newest first', async () => {
    const mastodon = fakeAdapter('mastodon', returns([
      makePost('mastodon', '2026-12-07T10:00:00.000Z', {
        media: [{ type: 'image', url: 'https://files.example/cat.jpg', alt: 'a cat' }],
      }),
      makePost('mastodon', '2026-12-05T10:00:00.000Z'),
    ]));
    const bluesky = fakeAdapter('bluesky', returns([
      makePost('bluesky', '2026-12-06T10:00:00.000Z', {
        media: [{ type: 'video', url: 'https://video.bsky.app/x/playlist.m3u8', previewUrl: 'https://video.bsky.app/x/thumb.jpg' }],
        isRepost: true,
        repostedBy: '@friend.bsky.social',
      }),
    ]));
    const app = createApp({ adapters: registry(mastodon, bluesky) });
    const { agent, userId } = await signIn(app);
    const m = await linkMastodon(userId);
    const b = await linkBluesky(userId);

    const sync = await agent.post('/api/sync');
    expect(sync.status).toBe(200);
    expect(sync.body.results).toEqual([
      { accountId: m.id, platform: 'mastodon', handle: '@me@mastodon.social', status: 'ok', fetched: 2 },
      { accountId: b.id, platform: 'bluesky', handle: '@me.bsky.social', status: 'ok', fetched: 1 },
    ]);
    // Adapters receive DECRYPTED tokens and the page size.
    expect(mastodon.fetchPosts).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'masto-token' }), { limit: 40 });

    const feed = await agent.get('/api/feed');
    expect(feed.status).toBe(200);
    expect(feed.body.nextCursor).toBeNull();
    expect(feed.body.posts.map((p: Post) => [p.platform, p.createdAt])).toEqual([
      ['mastodon', '2026-12-07T10:00:00.000Z'],
      ['bluesky', '2026-12-06T10:00:00.000Z'],
      ['mastodon', '2026-12-05T10:00:00.000Z'],
    ]);
    // Media survive the JSON round trip through the database, and posts carry OUR account ids.
    expect(feed.body.posts[0]).toMatchObject({ accountId: m.id, media: [{ type: 'image', url: 'https://files.example/cat.jpg', alt: 'a cat' }] });
    expect(feed.body.posts[1]).toMatchObject({
      accountId: b.id, isRepost: true, repostedBy: '@friend.bsky.social',
      media: [{ type: 'video', url: 'https://video.bsky.app/x/playlist.m3u8', previewUrl: 'https://video.bsky.app/x/thumb.jpg' }],
    });
    // Internal columns never reach the browser.
    expect(Object.keys(feed.body.posts[0])).not.toEqual(expect.arrayContaining(['pk', 'userId', 'fetchedAt']));

    const accounts = await agent.get('/api/accounts');
    expect(accounts.body.accounts.every((a: { lastSyncedAt: string | null }) => a.lastSyncedAt !== null)).toBe(true);
  });

  it('never creates duplicates: syncing the same posts again updates them in place', async () => {
    const original = makePost('mastodon', '2026-12-07T10:00:00.000Z', { text: 'first version' });
    let page = [original];
    const mastodon = fakeAdapter('mastodon', async () => ({ posts: page }));
    const app = createApp({ adapters: registry(mastodon, fakeAdapter('bluesky', returns([]))) });
    const { agent, userId } = await signIn(app);
    await linkMastodon(userId);

    await agent.post('/api/sync');
    await expireCooldown();
    page = [{ ...original, text: 'edited version' }, makePost('mastodon', '2026-12-07T11:00:00.000Z')];
    await agent.post('/api/sync');

    expect(await prisma.post.count()).toBe(2); // not 3
    const feed = await agent.get('/api/feed');
    expect(feed.body.posts.find((p: Post) => p.id === original.id).text).toBe('edited version');
  });

  it('skips accounts synced less than 25 seconds ago (rate-limit protection)', async () => {
    const mastodon = fakeAdapter('mastodon', returns([makePost('mastodon', '2026-12-07T10:00:00.000Z')]));
    const app = createApp({ adapters: registry(mastodon, fakeAdapter('bluesky', returns([]))) });
    const { agent, userId } = await signIn(app);
    await linkMastodon(userId);

    await agent.post('/api/sync');
    const second = await agent.post('/api/sync');

    expect(second.body.results[0]).toMatchObject({ status: 'skipped', fetched: 0 });
    expect(mastodon.fetchPosts).toHaveBeenCalledTimes(1);
  });

  it('isolates failures: one platform failing does not stop the other', async () => {
    const mastodon = fakeAdapter('mastodon', returns([makePost('mastodon', '2026-12-07T10:00:00.000Z')]));
    const bluesky = fakeAdapter('bluesky', async () => {
      throw new AppError(502, 'UPSTREAM_UNREACHABLE', 'Could not reach the social platform. Try again later.');
    });
    const app = createApp({ adapters: registry(mastodon, bluesky) });
    const { agent, userId } = await signIn(app);
    await linkMastodon(userId);
    await linkBluesky(userId);

    const sync = await agent.post('/api/sync');
    expect(sync.status).toBe(200);
    const r = byStatus(sync.body.results);
    expect(r.mastodon).toMatchObject({ status: 'ok', fetched: 1 });
    expect(r.bluesky).toMatchObject({ status: 'error', fetched: 0, error: { code: 'UPSTREAM_UNREACHABLE' } });
    expect((await agent.get('/api/feed')).body.posts).toHaveLength(1);
  });

  it('hides unexpected internal errors behind a generic message', async () => {
    const mastodon = fakeAdapter('mastodon', async () => {
      throw new Error('SQL detail with secret-token-123');
    });
    const app = createApp({ adapters: registry(mastodon, fakeAdapter('bluesky', returns([]))) });
    const { agent, userId } = await signIn(app);
    await linkMastodon(userId);

    const { results } = (await agent.post('/api/sync')).body;
    expect(results[0]).toMatchObject({ status: 'error', error: { code: 'SYNC_FAILED' } });
    expect(JSON.stringify(results)).not.toContain('secret-token-123');
  });

  it('refreshes an expired Bluesky token BEFORE fetching, and saves the rotated tokens encrypted', async () => {
    const refreshAuth = async (a: LinkedAccount) => ({
      ...a, accessToken: 'new-access', refreshToken: 'new-refresh', tokenExpiresAt: new Date(Date.now() + 3_600_000),
    });
    const bluesky = fakeAdapter('bluesky', async (account) => {
      expect(account.accessToken).toBe('new-access');
      return { posts: [makePost('bluesky', '2026-12-07T10:00:00.000Z')] };
    }, refreshAuth);
    const app = createApp({ adapters: registry(fakeAdapter('mastodon', returns([])), bluesky) });
    const { agent, userId } = await signIn(app);
    await linkBluesky(userId, new Date(0)); // already expired

    const { results } = (await agent.post('/api/sync')).body;
    expect(results[0]).toMatchObject({ status: 'ok', fetched: 1 });
    expect(bluesky.refreshAuth).toHaveBeenCalledTimes(1);

    const row = await prisma.linkedAccount.findFirstOrThrow({ where: { platform: 'bluesky' } });
    expect(row.accessTokenEnc).not.toContain('new-access'); // stored encrypted...
    expect(decrypt(row.accessTokenEnc)).toBe('new-access'); // ...and decrypts to the new token
    expect(decrypt(row.refreshTokenEnc ?? '')).toBe('new-refresh');
  });

  it('refreshes ONCE and retries when the platform rejects the token (TOKEN_EXPIRED)', async () => {
    let calls = 0;
    const bluesky = fakeAdapter('bluesky', async (account) => {
      calls += 1;
      if (account.accessToken === 'old-access') throw new AppError(401, 'TOKEN_EXPIRED', 'Bluesky session expired, please reconnect');
      return { posts: [makePost('bluesky', '2026-12-07T10:00:00.000Z')] };
    }, async (a) => ({ ...a, accessToken: 'new-access', refreshToken: 'new-refresh' }));
    const app = createApp({ adapters: registry(fakeAdapter('mastodon', returns([])), bluesky) });
    const { agent, userId } = await signIn(app);
    await linkBluesky(userId);

    const { results } = (await agent.post('/api/sync')).body;
    expect(results[0]).toMatchObject({ status: 'ok', fetched: 1 });
    expect(calls).toBe(2);
  });

  it('reports RECONNECT_REQUIRED when the refresh token itself is no longer valid', async () => {
    const bluesky = fakeAdapter('bluesky', returns([]), async () => {
      throw new AppError(409, 'RECONNECT_REQUIRED', 'Bluesky session expired, please reconnect');
    });
    const app = createApp({ adapters: registry(fakeAdapter('mastodon', returns([])), bluesky) });
    const { agent, userId } = await signIn(app);
    await linkBluesky(userId, new Date(0));

    const { results } = (await agent.post('/api/sync')).body;
    expect(results[0]).toMatchObject({ status: 'error', error: { code: 'RECONNECT_REQUIRED', message: 'Bluesky session expired, please reconnect' } });
    expect(bluesky.fetchPosts).not.toHaveBeenCalled();
  });

  it('remembers a failed sync on the account (for the Accounts page) and clears it once it works again', async () => {
    let failing = true;
    const bluesky = fakeAdapter('bluesky', async () => {
      if (failing) throw new AppError(409, 'RECONNECT_REQUIRED', 'Bluesky session expired, please reconnect');
      return { posts: [] };
    });
    const app = createApp({ adapters: registry(fakeAdapter('mastodon', returns([])), bluesky) });
    const { agent, userId } = await signIn(app);
    await linkBluesky(userId);

    await agent.post('/api/sync');
    expect((await agent.get('/api/accounts')).body.accounts[0]).toMatchObject({ syncError: 'RECONNECT_REQUIRED' });

    failing = false;
    await expireCooldown();
    await agent.post('/api/sync');
    expect((await agent.get('/api/accounts')).body.accounts[0]).toMatchObject({ syncError: null });
  });

  it('stores and returns content warnings, sensitive flags, read-only stats, link cards and quotes', async () => {
    const link = { url: 'https://news.example/a', title: 'Big news', imageUrl: 'https://news.example/a.jpg' };
    const quote = {
      authorName: 'Sara', authorHandle: '@sara@fosstodon.org', text: 'The original', postUrl: 'https://fosstodon.org/@sara/9', media: [],
    };
    const mastodon = fakeAdapter('mastodon', returns([
      makePost('mastodon', '2026-12-07T10:00:00.000Z', {
        contentWarning: 'Spoilers', sensitive: true, stats: { replies: 1, reposts: 2, likes: 3 }, link, quote,
      }),
      makePost('mastodon', '2026-12-06T10:00:00.000Z'),
    ]));
    const app = createApp({ adapters: registry(mastodon, fakeAdapter('bluesky', returns([])) ) });
    const { agent, userId } = await signIn(app);
    await linkMastodon(userId);
    await agent.post('/api/sync');

    const { posts } = (await agent.get('/api/feed')).body;
    expect(posts[0]).toMatchObject({ contentWarning: 'Spoilers', sensitive: true, stats: { replies: 1, reposts: 2, likes: 3 }, link, quote });
    // Absent values are omitted, not null, so the frontend can test `if (post.stats)`.
    expect(posts[1]).not.toHaveProperty('contentWarning');
    expect(posts[1]).not.toHaveProperty('sensitive');
    expect(posts[1]).not.toHaveProperty('stats');
    expect(posts[1]).not.toHaveProperty('link');
    expect(posts[1]).not.toHaveProperty('quote');
  });

  it('requires a session', async () => {
    const app = createApp();
    expect((await request(app).post('/api/sync')).status).toBe(401);
    expect((await request(app).get('/api/feed')).status).toBe(401);
  });
});

describe('feed pagination and filters (integration)', () => {
  // Seeds two accounts with a known set of posts, then queries the real DB.
  async function seeded() {
    const mPosts = [
      makePost('mastodon', '2026-12-07T12:00:00.000Z', { id: 'mastodon:a', authorName: 'Jane Doe', authorHandle: '@jane@mastodon.social' }),
      makePost('mastodon', '2026-12-05T08:00:00.000Z', { id: 'mastodon:b', authorName: 'Omar', authorHandle: '@omar@mastodon.social' }),
      makePost('mastodon', '2026-12-01T00:00:00.000Z', { id: 'mastodon:c', authorName: 'Jane Doe', authorHandle: '@jane@mastodon.social' }),
    ];
    const bPosts = [
      // Same timestamp as mastodon:a -> ordering must fall back to id.
      makePost('bluesky', '2026-12-07T12:00:00.000Z', { id: 'bluesky:a', authorName: 'Sara', authorHandle: '@sara.bsky.social' }),
      makePost('bluesky', '2026-12-06T23:59:59.999Z', { id: 'bluesky:b', authorName: 'JANE B', authorHandle: '@janeb.bsky.social' }),
      makePost('bluesky', '2026-11-30T23:59:59.999Z', { id: 'bluesky:c', authorName: 'Sara', authorHandle: '@sara.bsky.social' }),
    ];
    const app = createApp({ adapters: registry(fakeAdapter('mastodon', returns(mPosts)), fakeAdapter('bluesky', returns(bPosts))) });
    const { agent, userId } = await signIn(app);
    const m = await linkMastodon(userId);
    const b = await linkBluesky(userId);
    await agent.post('/api/sync');
    const ids = async (query: string) => {
      const res = await agent.get(`/api/feed${query}`);
      expect(res.status).toBe(200);
      return res.body.posts.map((p: Post) => p.id);
    };
    return { app, agent, m, b, ids };
  }

  it('pages through the whole feed with a cursor: no gaps, no overlaps, stable tie order', async () => {
    const { agent } = await seeded();
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs: string = cursor ? `?limit=2&cursor=${encodeURIComponent(cursor)}` : '?limit=2';
      const res = await agent.get(`/api/feed${qs}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.posts.map((p: Post) => p.id));
      cursor = res.body.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toEqual(['mastodon:a', 'bluesky:a', 'bluesky:b', 'mastodon:b', 'mastodon:c', 'bluesky:c']);
  });

  it('new posts arriving after page 1 do not shift page 2 (why we use cursors, not offsets)', async () => {
    const { agent, userId } = await (async () => {
      const s = await seeded();
      const me = await s.agent.get('/api/auth/me');
      return { agent: s.agent, userId: me.body.user.id as string };
    })();
    const page1 = await agent.get('/api/feed?limit=2');
    const account = await prisma.linkedAccount.findFirstOrThrow({ where: { userId, platform: 'mastodon' } });
    await prisma.post.create({
      data: {
        id: 'mastodon:newest', userId, accountId: account.id, platform: 'mastodon', authorName: 'New', authorHandle: '@new@m.s',
        text: 'just arrived', media: '[]', createdAt: new Date('2026-12-08T00:00:00.000Z'), postUrl: 'https://example.com/new',
      },
    });
    const page2 = await agent.get(`/api/feed?limit=2&cursor=${encodeURIComponent(page1.body.nextCursor)}`);
    expect(page2.body.posts.map((p: Post) => p.id)).toEqual(['bluesky:b', 'mastodon:b']);
  });

  it('filters by inclusive date range (whole days)', async () => {
    const { ids } = await seeded();
    expect(await ids('?from=2026-12-06&to=2026-12-07')).toEqual(['mastodon:a', 'bluesky:a', 'bluesky:b']);
    expect(await ids('?to=2026-11-30')).toEqual(['bluesky:c']);
    expect(await ids('?from=2026-12-01&to=2026-12-01')).toEqual(['mastodon:c']);
  });

  it('filters by author: case-insensitive partial match on name OR handle', async () => {
    const { ids } = await seeded();
    expect(await ids('?author=jane')).toEqual(['mastodon:a', 'bluesky:b', 'mastodon:c']); // "Jane Doe", "JANE B"
    expect(await ids('?author=%40OMAR')).toEqual(['mastodon:b']); // "@OMAR" matches the handle
    expect(await ids('?author=nobody')).toEqual([]);
  });

  it('filters by account and by platform (exact match)', async () => {
    const { ids, b } = await seeded();
    expect(await ids(`?account=${b.id}`)).toEqual(['bluesky:a', 'bluesky:b', 'bluesky:c']);
    expect(await ids('?platform=mastodon')).toEqual(['mastodon:a', 'mastodon:b', 'mastodon:c']);
  });

  it('combines filters with AND', async () => {
    const { ids } = await seeded();
    expect(await ids('?author=jane&platform=bluesky')).toEqual(['bluesky:b']);
    expect(await ids('?author=jane&from=2026-12-02')).toEqual(['mastodon:a', 'bluesky:b']);
  });

  it('keeps users apart: nobody sees another user\'s posts, even with their account id', async () => {
    const { m, app } = await seeded();
    const other = await signIn(app);
    expect((await other.agent.get('/api/feed')).body.posts).toEqual([]);
    expect((await other.agent.get(`/api/feed?account=${m.id}`)).body.posts).toEqual([]);
  });

  it('rejects invalid queries with typed 400 errors', async () => {
    const { agent } = await seeded();
    const badCursor = await agent.get('/api/feed?cursor=garbage');
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.error.code).toBe('INVALID_CURSOR');

    for (const qs of ['?platform=twitter', '?limit=500', '?from=2026-12-08&to=2026-12-01', '?from=tomorrow']) {
      const res = await agent.get(`/api/feed${qs}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});
