import { AppError } from '../lib/errors';
import type { PlatformAdapter } from '../types/adapter';

// STUB, to be replaced by the real Mastodon adapter (teammate 2, Phase 4).
// Keep the export name `mastodonAdapter` so adapters/index.ts needs no change.
export const mastodonAdapter: PlatformAdapter = {
  platform: 'mastodon',
  async fetchPosts() {
    throw new AppError(501, 'NOT_IMPLEMENTED', 'Mastodon adapter is not implemented yet');
  },
  // Mastodon access tokens do not expire, so no refreshAuth.
};
