import { lookup } from 'node:dns/promises';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { decrypt } from '../src/lib/crypto';
import { prisma } from '../src/lib/prisma';
import type { FakePrisma } from './helpers/fakePrisma';
import { fakeJwt, mockFetch } from './helpers/mockFetch';

// Every host resolves to a public address unless a test says otherwise.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]),
}));

const db = () => (prisma as unknown as FakePrisma)._dump();
const FRONTEND = 'http://localhost:5173';
const APP_PASSWORD = 'abcd-efgh-ijkl-mnop';

let app: ReturnType<typeof createApp>;
let n = 0;

beforeEach(() => {
  app = createApp();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// A signed-in "browser" (keeps the session cookie).
async function signedInAgent() {
  const agent = request.agent(app);
  const user = { email: `u${++n}@example.com`, password: 'a-long-password-1' };
  expect((await agent.post('/api/auth/register').send(user)).status).toBe(201);
  expect((await agent.post('/api/auth/login').send(user)).status).toBe(200);
  return agent;
}

const mastodonRoutes = (acct = 'jane') => [
  { method: 'POST', url: 'https://mastodon.social/api/v1/apps', reply: () => ({ json: { client_id: 'CID', client_secret: 'CLIENT-SECRET' } }) },
  { method: 'POST', url: 'https://mastodon.social/oauth/token', reply: () => ({ json: { access_token: 'MASTO-ACCESS-TOKEN' } }) },
  { method: 'GET', url: 'https://mastodon.social/api/v1/accounts/verify_credentials', reply: () => ({ json: { acct, display_name: 'Jane Doe', avatar: 'https://files.mastodon.social/jane.png' } }) },
  { method: 'POST', url: 'https://mastodon.social/oauth/revoke', reply: () => ({ json: {} }) },
];

async function startMastodon(agent: ReturnType<typeof request.agent>) {
  const res = await agent.get('/api/connect/mastodon/start?instance=mastodon.social');
  expect(res.status).toBe(200);
  const url = new URL(res.body.authorizeUrl as string);
  return { res, url, state: url.searchParams.get('state') as string };
}

describe('Mastodon OAuth: start', () => {
  it('returns a correct authorize URL with a random state, and registers the app only once', async () => {
    const { calls } = mockFetch(mastodonRoutes());
    const agent = await signedInAgent();

    const { url, state } = await startMastodon(agent);
    expect(url.origin + url.pathname).toBe('https://mastodon.social/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: 'CID',
      redirect_uri: 'http://localhost:4000/api/connect/mastodon/callback',
      scope: 'read',
    });
    expect(state).toMatch(/^[0-9a-f]{64}$/);

    await startMastodon(agent); // second start reuses the cached registration
    expect(calls.filter((c) => c.url.endsWith('/api/v1/apps'))).toHaveLength(1);

    // The client secret is encrypted at rest.
    const stored = db().mastodonApps[0] as { clientSecretEnc: string };
    expect(stored.clientSecretEnc).not.toContain('CLIENT-SECRET');
    expect(decrypt(stored.clientSecretEnc)).toBe('CLIENT-SECRET');
  });

  it('defaults to mastodon.social when no instance is given', async () => {
    mockFetch(mastodonRoutes());
    const agent = await signedInAgent();
    const res = await agent.get('/api/connect/mastodon/start');
    expect(new URL(res.body.authorizeUrl).host).toBe('mastodon.social');
  });

  it('refuses unsafe instances without making any outgoing request', async () => {
    const { calls } = mockFetch([]);
    const agent = await signedInAgent();
    for (const instance of ['localhost', '127.0.0.1', 'evil.example.com/path', 'foo.local']) {
      const res = await agent.get('/api/connect/mastodon/start').query({ instance });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_INSTANCE');
    }

    vi.mocked(lookup as never as () => Promise<unknown>).mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }] as never);
    const internal = await agent.get('/api/connect/mastodon/start').query({ instance: 'internal-lookalike.example.com' });
    expect(internal.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('requires a signed-in user', async () => {
    mockFetch([]);
    const res = await request(app).get('/api/connect/mastodon/start');
    expect(res.status).toBe(401);
  });
});

describe('Mastodon OAuth: callback', () => {
  it('links the account, stores encrypted tokens, and never exposes them', async () => {
    mockFetch(mastodonRoutes());
    const agent = await signedInAgent();
    const { state } = await startMastodon(agent);

    const cb = await agent.get('/api/connect/mastodon/callback').query({ code: 'AUTH-CODE', state });
    expect(cb.status).toBe(302);
    expect(cb.headers.location).toBe(`${FRONTEND}/connect?linked=mastodon`);

    const list = await agent.get('/api/accounts');
    expect(list.status).toBe(200);
    expect(list.body.accounts).toEqual([
      {
        id: expect.any(String),
        platform: 'mastodon',
        handle: '@jane@mastodon.social',
        instanceUrl: 'https://mastodon.social',
        lastSyncedAt: null,
        displayName: 'Jane Doe', // from verify_credentials
        avatarUrl: 'https://files.mastodon.social/jane.png',
        syncError: null,
      },
    ]);
    expect(JSON.stringify(list.body)).not.toMatch(/token|MASTO-ACCESS|Enc/i);

    const stored = db().linkedAccounts[0] as { accessTokenEnc: string };
    expect(stored.accessTokenEnc).not.toContain('MASTO-ACCESS-TOKEN');
    expect(decrypt(stored.accessTokenEnc)).toBe('MASTO-ACCESS-TOKEN');
  });

  it('keeps remote handles as they are ("jane@other.social")', async () => {
    mockFetch(mastodonRoutes('jane@other.social'));
    const agent = await signedInAgent();
    const { state } = await startMastodon(agent);
    await agent.get('/api/connect/mastodon/callback').query({ code: 'c', state });
    expect((await agent.get('/api/accounts')).body.accounts[0].handle).toBe('@jane@other.social');
  });

  it('rejects unknown, replayed and foreign state values', async () => {
    mockFetch(mastodonRoutes());
    const agent = await signedInAgent();
    const { state } = await startMastodon(agent);
    const invalid = `${FRONTEND}/connect?error=INVALID_STATE`;

    const unknown = await agent.get('/api/connect/mastodon/callback').query({ code: 'c', state: 'f'.repeat(64) });
    expect(unknown.headers.location).toBe(invalid);

    // Another user cannot finish a flow that was started by this one (CSRF / login CSRF).
    const attacker = await signedInAgent();
    const foreign = await attacker.get('/api/connect/mastodon/callback').query({ code: 'c', state });
    expect(foreign.headers.location).toBe(invalid);

    // The real owner succeeds once, and a replay fails.
    const ok = await agent.get('/api/connect/mastodon/callback').query({ code: 'c', state });
    expect(ok.headers.location).toContain('linked=mastodon');
    const replay = await agent.get('/api/connect/mastodon/callback').query({ code: 'c', state });
    expect(replay.headers.location).toBe(invalid);
  });

  it('rejects an expired state', async () => {
    mockFetch(mastodonRoutes());
    const agent = await signedInAgent();
    const { state } = await startMastodon(agent);
    (db().oAuthStates[0] as { expiresAt: Date }).expiresAt = new Date(Date.now() - 1000);

    const res = await agent.get('/api/connect/mastodon/callback').query({ code: 'c', state });
    expect(res.headers.location).toBe(`${FRONTEND}/connect?error=INVALID_STATE`);
    expect(db().linkedAccounts).toHaveLength(0);
  });

  it('redirects with a code when the user denies access, or when signed out', async () => {
    mockFetch(mastodonRoutes());
    const agent = await signedInAgent();
    const denied = await agent.get('/api/connect/mastodon/callback').query({ error: 'access_denied' });
    expect(denied.headers.location).toBe(`${FRONTEND}/connect?error=MASTODON_ACCESS_DENIED`);

    const signedOut = await request(app).get('/api/connect/mastodon/callback').query({ code: 'c', state: 's' });
    expect(signedOut.headers.location).toBe(`${FRONTEND}/connect?error=UNAUTHORIZED`);
  });
});

describe('Bluesky login', () => {
  const sessionReply = () => ({
    json: { accessJwt: fakeJwt(2_000_000_000), refreshJwt: 'REFRESH-JWT', did: 'did:plc:abc', handle: 'jane.bsky.social' },
  });
  const url = 'https://bsky.social/xrpc/com.atproto.server.createSession';

  it('links the account and stores only encrypted JWTs, never the app password', async () => {
    const { calls } = mockFetch([{ method: 'POST', url, reply: sessionReply }]);
    const agent = await signedInAgent();

    const res = await agent.post('/api/connect/bluesky').send({ identifier: '@jane.bsky.social', appPassword: APP_PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.account).toMatchObject({ platform: 'bluesky', handle: '@jane.bsky.social', instanceUrl: null });
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ identifier: 'jane.bsky.social', password: APP_PASSWORD });

    const stored = db().linkedAccounts[0] as { accessTokenEnc: string; refreshTokenEnc: string; did: string; tokenExpiresAt: Date };
    expect(decrypt(stored.refreshTokenEnc)).toBe('REFRESH-JWT');
    expect(stored.did).toBe('did:plc:abc');
    expect(stored.tokenExpiresAt.getTime()).toBe(2_000_000_000 * 1000);
    expect(JSON.stringify(db())).not.toContain(APP_PASSWORD);
    expect(JSON.stringify(res.body)).not.toContain('REFRESH-JWT');
  });

  it('also saves the display name and avatar from the Bluesky profile', async () => {
    mockFetch([
      { method: 'POST', url, reply: sessionReply },
      {
        method: 'GET',
        url: /app\.bsky\.actor\.getProfile\?actor=did%3Aplc%3Aabc$/,
        reply: () => ({ json: { did: 'did:plc:abc', displayName: 'Jane B', avatar: 'https://cdn.bsky.app/jane.jpg' } }),
      },
    ]);
    const agent = await signedInAgent();
    const res = await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.account).toMatchObject({ displayName: 'Jane B', avatarUrl: 'https://cdn.bsky.app/jane.jpg', syncError: null });
  });

  it('refuses anything that is not shaped like an app password, before contacting Bluesky', async () => {
    const { calls } = mockFetch([]);
    const agent = await signedInAgent();
    const res = await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: 'my-real-main-password' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/app password/i);
    expect(calls).toHaveLength(0);
  });

  it('maps a Bluesky rejection to BLUESKY_AUTH_FAILED (400, so the app does not log the user out)', async () => {
    mockFetch([{ method: 'POST', url, reply: () => ({ status: 401, json: { error: 'AuthenticationRequired' } }) }]);
    const agent = await signedInAgent();
    const res = await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BLUESKY_AUTH_FAILED');
  });

  it('reports 502 when Bluesky is unreachable', async () => {
    const { calls } = mockFetch([{ method: 'POST', url, reply: () => 'network-error' }]);
    const agent = await signedInAgent();
    const res = await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('UPSTREAM_UNREACHABLE');
    expect(calls).toHaveLength(1); // a POST (sign-in) is never retried
  });

  it('reconnecting the same account updates it instead of creating a duplicate', async () => {
    mockFetch([{ method: 'POST', url, reply: sessionReply }]);
    const agent = await signedInAgent();
    await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });
    await agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });
    expect((await agent.get('/api/accounts')).body.accounts).toHaveLength(1);
  });
});

describe('account list and unlink', () => {
  const blueskyRoutes = (extra: Parameters<typeof mockFetch>[0] = []) => [
    {
      method: 'POST',
      url: 'https://bsky.social/xrpc/com.atproto.server.createSession',
      reply: () => ({ json: { accessJwt: fakeJwt(2_000_000_000), refreshJwt: 'R', did: 'did:plc:abc', handle: 'jane.bsky.social' } }),
    },
    ...extra,
  ];
  const link = (agent: ReturnType<typeof request.agent>) =>
    agent.post('/api/connect/bluesky').send({ identifier: 'jane.bsky.social', appPassword: APP_PASSWORD });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/accounts')).status).toBe(401);
    expect((await request(app).delete('/api/accounts/x')).status).toBe(401);
  });

  it('unlinks an account and ends the remote session', async () => {
    const { calls } = mockFetch(
      blueskyRoutes([{ method: 'POST', url: 'https://bsky.social/xrpc/com.atproto.server.deleteSession', reply: () => ({}) }]),
    );
    const agent = await signedInAgent();
    const id = (await link(agent)).body.account.id as string;

    expect((await agent.delete(`/api/accounts/${id}`)).status).toBe(204);
    expect((await agent.get('/api/accounts')).body.accounts).toEqual([]);
    const revoke = calls.find((c) => c.url.endsWith('deleteSession'));
    expect(revoke?.headers.Authorization).toBe('Bearer R');
  });

  it('still unlinks when the remote revoke fails', async () => {
    mockFetch(blueskyRoutes([{ method: 'POST', url: 'https://bsky.social/xrpc/com.atproto.server.deleteSession', reply: () => 'network-error' }]));
    const agent = await signedInAgent();
    const id = (await link(agent)).body.account.id as string;
    expect((await agent.delete(`/api/accounts/${id}`)).status).toBe(204);
    expect(db().linkedAccounts).toHaveLength(0);
  });

  it("cannot see or delete another user's account (404, and it survives)", async () => {
    mockFetch(blueskyRoutes());
    const owner = await signedInAgent();
    const id = (await link(owner)).body.account.id as string;

    const other = await signedInAgent();
    expect((await other.get('/api/accounts')).body.accounts).toEqual([]);
    const res = await other.delete(`/api/accounts/${id}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ACCOUNT_NOT_FOUND');
    expect((await owner.get('/api/accounts')).body.accounts).toHaveLength(1);
  });
});
