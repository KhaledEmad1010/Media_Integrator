import type { PlatformAdapter } from '../types/adapter';
import type { Platform } from '../types/post';
import { blueskyAdapter } from './bluesky';
import { mastodonAdapter } from './mastodon';

// The adapter registry: the ONLY place that knows which adapter serves which
// platform. Sync code asks the registry for an adapter and never imports a
// platform module directly (adapter pattern).
//
// `Record<Platform, ...>` makes the compiler reject a missing entry: adding a
// platform to PLATFORMS without registering an adapter is a type error.
export type AdapterRegistry = Record<Platform, PlatformAdapter>;

export const adapters: AdapterRegistry = {
  mastodon: mastodonAdapter,
  bluesky: blueskyAdapter,
};

export function getAdapter(platform: Platform, registry: AdapterRegistry = adapters): PlatformAdapter {
  return registry[platform];
}
