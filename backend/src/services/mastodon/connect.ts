import { randomBytes } from 'node:crypto';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { assertPublicHost, normalizeInstance } from '../../lib/ssrf';
import type { PublicAccount } from '../../types/api';
import { upsertLinkedAccount } from '../accountService';
import { MASTODON_SCOPE, exchangeCode, verifyCredentials } from './client';
import { getOrRegisterApp, getStoredApp } from './appRegistry';

const STATE_TTL_MS = 10 * 60 * 1000; // the user has 10 minutes to approve

// One message for every state problem (unknown, expired, replayed, someone else's)
// so the response does not help an attacker tell them apart.
const invalidState = () =>
  new AppError(400, 'INVALID_STATE', 'Your login session expired or was invalid. Please try connecting again.');

// Step 1: validate the instance, make sure we are registered there, remember a
// random `state` for this user, and return the URL to send the browser to.
export async function startMastodonConnect(userId: string, instanceInput: string): Promise<string> {
  const instanceUrl = normalizeInstance(instanceInput);
  await assertPublicHost(new URL(instanceUrl).hostname);
  const app = await getOrRegisterApp(instanceUrl);

  const now = new Date();
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } }); // housekeeping

  // 256 random bits: unguessable. Stored server-side and tied to THIS user, so a
  // forged callback (CSRF) cannot attach someone else's Mastodon account to ours.
  const state = randomBytes(32).toString('hex');
  await prisma.oAuthState.create({
    data: { state, userId, instanceUrl, expiresAt: new Date(now.getTime() + STATE_TTL_MS) },
  });

  const url = new URL('/oauth/authorize', instanceUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    scope: MASTODON_SCOPE,
    state,
  }).toString();
  return url.toString();
}

// Step 2: the browser comes back with ?code=...&state=...
export async function completeMastodonConnect(userId: string, code: string, state: string): Promise<PublicAccount> {
  const row = await prisma.oAuthState.findUnique({ where: { state } });
  if (!row || row.userId !== userId || row.expiresAt < new Date()) throw invalidState();

  // Single use: deleting first means a replayed callback finds nothing.
  const consumed = await prisma.oAuthState.deleteMany({ where: { state } });
  if (consumed.count !== 1) throw invalidState();

  const instanceUrl: string = row.instanceUrl;
  const host = new URL(instanceUrl).hostname;
  await assertPublicHost(host); // check again: DNS may have changed since step 1

  const app = await getStoredApp(instanceUrl);
  if (!app) throw invalidState();

  const accessToken = await exchangeCode(instanceUrl, app, code);
  const { acct, displayName, avatarUrl } = await verifyCredentials(instanceUrl, accessToken);
  // Local users come back as "jane"; we always store "@jane@instance".
  const handle = `@${acct.includes('@') ? acct : `${acct}@${host}`}`;

  return upsertLinkedAccount({ userId, platform: 'mastodon', handle, instanceUrl, accessToken, displayName, avatarUrl });
}
