import { AppError } from '../lib/errors';
import { refreshBlueskyAccount } from '../services/bluesky/session';
import type { PlatformAdapter } from '../types/adapter';

// STUB, to be replaced by the real Bluesky adapter (teammate 2, Phase 4).
// Keep the export name `blueskyAdapter` so adapters/index.ts needs no change.
export const blueskyAdapter: PlatformAdapter = {
  platform: 'bluesky',
  async fetchPosts() {
    throw new AppError(501, 'NOT_IMPLEMENTED', 'Bluesky adapter is not implemented yet');
  },
  // Already real: the Phase 3 refresh helper (rotates access + refresh JWTs).
  refreshAuth: refreshBlueskyAccount,
};
