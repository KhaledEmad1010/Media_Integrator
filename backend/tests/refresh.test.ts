import { afterEach, describe, expect, it, vi } from 'vitest';
import { decrypt } from '../src/lib/crypto';
import { prisma } from '../src/lib/prisma';
import { needsRefresh, persistTokens, toDomainAccount, upsertLinkedAccount, type AccountRow } from '../src/services/accountService';
import { refreshBlueskyAccount } from '../src/services/bluesky/session';
import type { LinkedAccount } from '../src/types/adapter';
import type { FakePrisma } from './helpers/fakePrisma';
import { fakeJwt, mockFetch } from './helpers/mockFetch';

afterEach(() => vi.unstubAllGlobals());

const REFRESH_URL = 'https://bsky.social/xrpc/com.atproto.server.refreshSession';
const base: LinkedAccount = { id: 'a1', userId: 'u1', platform: 'bluesky', handle: '@j.bsky.social', accessToken: 'old', refreshToken: 'old-r' };

describe('needsRefresh', () => {
  const now = 1_000_000_000_000;
  it('is true when the access token is expired or about to expire', () => {
    expect(needsRefresh({ ...base, tokenExpiresAt: new Date(now - 1) }, now)).toBe(true);
    expect(needsRefresh({ ...base, tokenExpiresAt: new Date(now + 30_000) }, now)).toBe(true); // inside the 60s margin
  });
  it('is false for a fresh token, an unknown expiry, or Mastodon', () => {
    expect(needsRefresh({ ...base, tokenExpiresAt: new Date(now + 600_000) }, now)).toBe(false);
    expect(needsRefresh(base, now)).toBe(false);
    expect(needsRefresh({ ...base, platform: 'mastodon', tokenExpiresAt: new Date(now - 1) }, now)).toBe(false);
  });
});

describe('Bluesky token refresh', () => {
  it('uses the refresh token as Bearer, and the rotated tokens are persisted encrypted', async () => {
    const { calls } = mockFetch([
      {
        method: 'POST',
        url: REFRESH_URL,
        reply: () => ({ json: { accessJwt: fakeJwt(2_000_000_000), refreshJwt: 'NEW-REFRESH', did: 'did:plc:abc', handle: 'j.bsky.social' } }),
      },
    ]);

    const link = await upsertLinkedAccount({
      userId: 'u1', platform: 'bluesky', handle: '@j.bsky.social', did: 'did:plc:abc',
      accessToken: 'old', refreshToken: 'old-r', tokenExpiresAt: new Date(0),
    });
    const row = (prisma as unknown as FakePrisma)._dump().linkedAccounts[0] as AccountRow;
    expect(link.id).toBe(row.id);

    const refreshed = await refreshBlueskyAccount(toDomainAccount(row));
    expect(calls[0]?.headers.Authorization).toBe('Bearer old-r');
    expect(refreshed.refreshToken).toBe('NEW-REFRESH');
    expect(refreshed.tokenExpiresAt?.getTime()).toBe(2_000_000_000 * 1000);

    await persistTokens(refreshed);
    const saved = (prisma as unknown as FakePrisma)._dump().linkedAccounts[0] as AccountRow;
    expect(decrypt(saved.refreshTokenEnc ?? '')).toBe('NEW-REFRESH'); // the old one no longer works
    expect(decrypt(saved.accessTokenEnc)).toBe(refreshed.accessToken);
  });

  it('asks the user to reconnect when the refresh token is rejected', async () => {
    mockFetch([{ method: 'POST', url: REFRESH_URL, reply: () => ({ status: 400, json: { error: 'ExpiredToken' } }) }]);
    await expect(refreshBlueskyAccount(base)).rejects.toMatchObject({ status: 409, code: 'RECONNECT_REQUIRED' });
  });

  it('asks the user to reconnect when there is no refresh token at all', async () => {
    mockFetch([]);
    await expect(refreshBlueskyAccount({ ...base, refreshToken: undefined })).rejects.toMatchObject({ code: 'RECONNECT_REQUIRED' });
  });
});
