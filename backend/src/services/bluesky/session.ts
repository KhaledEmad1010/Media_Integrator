import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requestJson, upstreamError } from '../../lib/http';
import type { LinkedAccount } from '../../types/adapter';

// Phase 3 supports a single host. Users on a self-hosted PDS are a known limitation.
export const BSKY_SERVICE = 'https://bsky.social';

const sessionSchema = z.object({
  accessJwt: z.string().min(1),
  refreshJwt: z.string().min(1),
  did: z.string().min(1),
  handle: z.string().min(1),
});
export type BlueskySession = z.infer<typeof sessionSchema>;

// Reads the `exp` claim so we know when to refresh. We only DECODE here: Bluesky
// signed the token, and we never trust it for our own authorization decisions.
export function jwtExpiry(token: string): Date | undefined {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' ? new Date(payload.exp * 1000) : undefined;
  } catch {
    return undefined;
  }
}

// Login with handle + app password. The password exists only inside this call:
// it is never stored, logged or put in an error message.
export async function createBlueskySession(identifier: string, appPassword: string): Promise<BlueskySession> {
  const { status, body } = await requestJson(`${BSKY_SERVICE}/xrpc/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: appPassword }),
  });
  if (status === 400 || status === 401) {
    throw AppError.badRequest('Bluesky rejected the handle or app password', 'BLUESKY_AUTH_FAILED');
  }
  if (status === 429) throw new AppError(429, 'RATE_LIMITED', 'Bluesky is rate limiting logins. Try again later.');
  const parsed = sessionSchema.safeParse(body);
  if (status !== 200 || !parsed.success) throw upstreamError('Bluesky (login)');
  return parsed.data;
}

// The access token lives only minutes. The refresh token gets a NEW access token,
// and ALSO a new refresh token: the old one stops working, so callers must save
// the returned account (accountService.persistTokens) or the user gets locked out.
export async function refreshBlueskyAccount(account: LinkedAccount): Promise<LinkedAccount> {
  if (!account.refreshToken) {
    throw new AppError(409, 'RECONNECT_REQUIRED', 'Bluesky session expired, please reconnect');
  }
  const { status, body } = await requestJson(`${BSKY_SERVICE}/xrpc/com.atproto.server.refreshSession`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${account.refreshToken}` },
  });
  if (status === 400 || status === 401) {
    // Refresh token expired or revoked: only the user can fix it, by reconnecting.
    throw new AppError(409, 'RECONNECT_REQUIRED', 'Bluesky session expired, please reconnect');
  }
  const parsed = sessionSchema.safeParse(body);
  if (status !== 200 || !parsed.success) throw upstreamError('Bluesky (token refresh)');

  return {
    ...account,
    accessToken: parsed.data.accessJwt,
    refreshToken: parsed.data.refreshJwt,
    tokenExpiresAt: jwtExpiry(parsed.data.accessJwt),
  };
}

// Best effort when unlinking: ends the session on Bluesky's side too.
export async function deleteBlueskySession(refreshJwt: string): Promise<void> {
  await requestJson(`${BSKY_SERVICE}/xrpc/com.atproto.server.deleteSession`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${refreshJwt}` },
    timeoutMs: 5_000,
  });
}

const profileSchema = z.object({ displayName: z.string().nullish(), avatar: z.string().nullish() });

// Display name + avatar for the Accounts page. Purely cosmetic, so it never fails
// the connection: any problem (network, odd response) just returns {}.
export async function getBlueskyProfile(accessJwt: string, did: string): Promise<{ displayName?: string; avatarUrl?: string }> {
  try {
    const url = new URL('/xrpc/app.bsky.actor.getProfile', BSKY_SERVICE);
    url.searchParams.set('actor', did);
    const { status, body } = await requestJson(url.toString(), {
      headers: { Authorization: `Bearer ${accessJwt}` },
      timeoutMs: 5_000,
    });
    const parsed = profileSchema.safeParse(body);
    if (status !== 200 || !parsed.success) return {};
    const { displayName, avatar } = parsed.data;
    return { ...(displayName && { displayName }), ...(avatar && { avatarUrl: avatar }) };
  } catch {
    return {};
  }
}
