import { z } from 'zod';
import { decrypt, encrypt } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { PLATFORMS, type Platform } from '../types/post';
import type { PublicAccount } from '../types/api';
import type { LinkedAccount } from '../types/adapter';
import { deleteBlueskySession } from './bluesky/session';
import { revokeToken } from './mastodon/client';
import { getStoredApp } from './mastodon/appRegistry';

// Shape of a LinkedAccount database row. Declared here (not imported from the
// generated Prisma client) so this module compiles before `prisma generate` runs.
export type AccountRow = {
  id: string;
  userId: string;
  platform: string;
  handle: string;
  instanceUrl: string | null;
  accessTokenEnc: string;
  refreshTokenEnc: string | null;
  tokenExpiresAt: Date | null;
  did: string | null;
  createdAt: Date;
  lastSyncedAt: Date | null;
  displayName: string | null;
  avatarUrl: string | null;
  syncError: string | null;
};

const platformSchema = z.enum(PLATFORMS);

// Safe to send to the browser: contains NO token fields. Built field by field
// (never by spreading the row) so a future column cannot leak by accident.
export function toPublicAccount(row: AccountRow): PublicAccount {
  return {
    id: row.id,
    platform: platformSchema.parse(row.platform),
    handle: row.handle,
    instanceUrl: row.instanceUrl ?? null,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    displayName: row.displayName ?? null,
    avatarUrl: row.avatarUrl ?? null,
    syncError: row.syncError ?? null,
  };
}

// Server-only: decrypts tokens into memory for an adapter to use.
export function toDomainAccount(row: AccountRow): LinkedAccount {
  return {
    id: row.id,
    userId: row.userId,
    platform: platformSchema.parse(row.platform),
    handle: row.handle,
    instanceUrl: row.instanceUrl ?? undefined,
    accessToken: decrypt(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? decrypt(row.refreshTokenEnc) : undefined,
    tokenExpiresAt: row.tokenExpiresAt ?? undefined,
    did: row.did ?? undefined,
    lastSyncedAt: row.lastSyncedAt ?? undefined,
  };
}

// Only Bluesky tokens expire (Mastodon access tokens are long-lived).
// `skewMs` refreshes a little early so a token cannot expire mid-request.
export function needsRefresh(account: LinkedAccount, now = Date.now(), skewMs = 60_000): boolean {
  return (
    account.platform === 'bluesky' &&
    account.tokenExpiresAt !== undefined &&
    account.tokenExpiresAt.getTime() - skewMs <= now
  );
}

type LinkInput = {
  userId: string;
  platform: Platform;
  handle: string;
  instanceUrl?: string;
  did?: string;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  displayName?: string;
  avatarUrl?: string;
};

// Create the link, or refresh its tokens if this user already linked this exact
// account (reconnecting must not create a duplicate).
export async function upsertLinkedAccount(input: LinkInput): Promise<PublicAccount> {
  const data = {
    instanceUrl: input.instanceUrl ?? null,
    did: input.did ?? null,
    accessTokenEnc: encrypt(input.accessToken),
    refreshTokenEnc: input.refreshToken ? encrypt(input.refreshToken) : null,
    tokenExpiresAt: input.tokenExpiresAt ?? null,
    displayName: input.displayName ?? null,
    avatarUrl: input.avatarUrl ?? null,
    syncError: null, // (re)connecting fixes a "please reconnect" state
  };
  const { userId, platform, handle } = input;
  const row: AccountRow = await prisma.linkedAccount.upsert({
    where: { userId_platform_handle: { userId, platform, handle } },
    create: { userId, platform, handle, ...data },
    update: data,
  });
  return toPublicAccount(row);
}

// Saves tokens after a refresh. Bluesky rotates the refresh token on every refresh,
// so skipping this call would lock the user out.
export async function persistTokens(account: LinkedAccount): Promise<void> {
  await prisma.linkedAccount.update({
    where: { id: account.id },
    data: {
      accessTokenEnc: encrypt(account.accessToken),
      refreshTokenEnc: account.refreshToken ? encrypt(account.refreshToken) : null,
      tokenExpiresAt: account.tokenExpiresAt ?? null,
    },
  });
}

export async function listAccounts(userId: string): Promise<PublicAccount[]> {
  const rows: AccountRow[] = await prisma.linkedAccount.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(toPublicAccount);
}

// Ends the session on the platform's side as well. Failures are ignored on purpose:
// the user's intent is "remove it here", which must work even if the platform is down.
async function revokeRemote(row: AccountRow): Promise<void> {
  const account = toDomainAccount(row);
  if (account.platform === 'mastodon' && account.instanceUrl) {
    const app = await getStoredApp(account.instanceUrl);
    if (app) await revokeToken(account.instanceUrl, app, account.accessToken);
  } else if (account.platform === 'bluesky' && account.refreshToken) {
    await deleteBlueskySession(account.refreshToken);
  }
}

export async function unlinkAccount(userId: string, accountId: string): Promise<void> {
  // Scoped by userId: someone else's account id looks exactly like a missing one (404).
  const row: AccountRow | null = await prisma.linkedAccount.findFirst({ where: { id: accountId, userId } });
  if (!row) throw AppError.notFound('Account not found', 'ACCOUNT_NOT_FOUND');

  await revokeRemote(row).catch(() => undefined);
  // The schema cascades: deleting the account also deletes its stored posts.
  await prisma.linkedAccount.deleteMany({ where: { id: accountId, userId } });
}
