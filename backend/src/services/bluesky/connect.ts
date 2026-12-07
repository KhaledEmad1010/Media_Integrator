import type { PublicAccount } from '../../types/api';
import { upsertLinkedAccount } from '../accountService';
import { createBlueskySession, getBlueskyProfile, jwtExpiry } from './session';

// Logs in with an app password, then stores ONLY the tokens (encrypted).
export async function connectBluesky(userId: string, identifier: string, appPassword: string): Promise<PublicAccount> {
  const session = await createBlueskySession(identifier, appPassword);
  const profile = await getBlueskyProfile(session.accessJwt, session.did); // best effort: {} on failure
  return upsertLinkedAccount({
    ...profile,
    userId,
    platform: 'bluesky',
    handle: `@${session.handle}`,
    did: session.did,
    accessToken: session.accessJwt,
    refreshToken: session.refreshJwt,
    tokenExpiresAt: jwtExpiry(session.accessJwt),
  });
}
