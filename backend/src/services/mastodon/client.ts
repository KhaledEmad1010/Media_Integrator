import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../lib/errors';
import { requestJson, upstreamError } from '../../lib/http';

// Thin wrappers over the Mastodon HTTP API. No database access in this file.
// Upstream JSON is validated with Zod: we never trust a remote server's shape.

export const MASTODON_SCOPE = 'read'; // read-only: the app never posts, likes or follows

export type MastodonAppCreds = { clientId: string; clientSecret: string; redirectUri: string };

const appSchema = z.object({ client_id: z.string().min(1), client_secret: z.string().min(1) });
const tokenSchema = z.object({ access_token: z.string().min(1) });
const credentialsSchema = z.object({
  acct: z.string().min(1),
  display_name: z.string().nullish(),
  avatar: z.string().nullish(),
});
export type MastodonProfile = { acct: string; displayName?: string; avatarUrl?: string };

// POST /api/v1/apps: registers this application on one instance.
export async function registerApp(instanceUrl: string, redirectUri: string) {
  const { status, body } = await requestJson(`${instanceUrl}/api/v1/apps`, {
    method: 'POST',
    body: new URLSearchParams({
      client_name: 'Media Integrator',
      redirect_uris: redirectUri,
      scopes: MASTODON_SCOPE,
      website: env.FRONTEND_ORIGIN,
    }),
  });
  const parsed = appSchema.safeParse(body);
  if (status !== 200 || !parsed.success) throw upstreamError('the Mastodon instance (app registration)');
  return { clientId: parsed.data.client_id, clientSecret: parsed.data.client_secret };
}

// POST /oauth/token: trades the one-time authorization code for an access token.
export async function exchangeCode(instanceUrl: string, app: MastodonAppCreds, code: string): Promise<string> {
  const { status, body } = await requestJson(`${instanceUrl}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: app.redirectUri,
      scope: MASTODON_SCOPE,
    }),
  });
  const parsed = tokenSchema.safeParse(body);
  if (status !== 200 || !parsed.success) {
    throw new AppError(400, 'MASTODON_TOKEN_EXCHANGE_FAILED', 'Mastodon rejected the login. Please try connecting again.');
  }
  return parsed.data.access_token;
}

// GET /api/v1/accounts/verify_credentials: tells us WHO just authorized us.
// Returns `acct` ("jane" for local users, "jane@other.social" for remote ones)
// plus the display name and avatar shown on the Accounts page.
export async function verifyCredentials(instanceUrl: string, accessToken: string): Promise<MastodonProfile> {
  const { status, body } = await requestJson(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const parsed = credentialsSchema.safeParse(body);
  if (status !== 200 || !parsed.success) {
    throw new AppError(502, 'MASTODON_VERIFY_FAILED', 'Could not read your Mastodon profile');
  }
  const { acct, display_name, avatar } = parsed.data;
  return { acct, ...(display_name && { displayName: display_name }), ...(avatar && { avatarUrl: avatar }) };
}

// POST /oauth/revoke: best effort when unlinking. Never throws on a non-2xx.
export async function revokeToken(instanceUrl: string, app: MastodonAppCreds, token: string): Promise<void> {
  await requestJson(`${instanceUrl}/oauth/revoke`, {
    method: 'POST',
    timeoutMs: 5_000,
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, token }),
  });
}
