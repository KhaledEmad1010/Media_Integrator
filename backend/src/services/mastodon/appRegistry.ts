import { env } from '../../config/env';
import { decrypt, encrypt } from '../../lib/crypto';
import { prisma } from '../../lib/prisma';
import { registerApp, type MastodonAppCreds } from './client';

export const mastodonRedirectUri = () => `${env.BACKEND_PUBLIC_URL}/api/connect/mastodon/callback`;

// Mastodon needs one app registration PER INSTANCE. We register on first use and
// cache the credentials (secret encrypted), shared by all users of that instance.
export async function getOrRegisterApp(instanceUrl: string): Promise<MastodonAppCreds> {
  const redirectUri = mastodonRedirectUri();
  const existing = await prisma.mastodonApp.findUnique({ where: { instanceUrl } });

  // Reuse only if it was registered with the redirect URI we use now
  // (it changes if BACKEND_PUBLIC_URL changes, e.g. dev -> production).
  if (existing && existing.redirectUri === redirectUri) {
    return { clientId: existing.clientId, clientSecret: decrypt(existing.clientSecretEnc), redirectUri };
  }

  const { clientId, clientSecret } = await registerApp(instanceUrl, redirectUri);
  const data = { clientId, clientSecretEnc: encrypt(clientSecret), redirectUri };
  await prisma.mastodonApp.upsert({ where: { instanceUrl }, create: { instanceUrl, ...data }, update: data });
  return { clientId, clientSecret, redirectUri };
}

// Read-only lookup, used at callback time and when unlinking.
export async function getStoredApp(instanceUrl: string): Promise<MastodonAppCreds | null> {
  const row = await prisma.mastodonApp.findUnique({ where: { instanceUrl } });
  if (!row) return null;
  return { clientId: row.clientId, clientSecret: decrypt(row.clientSecretEnc), redirectUri: row.redirectUri };
}
