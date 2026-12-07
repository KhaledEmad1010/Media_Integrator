import { describe, expect, it } from 'vitest';
import { adapters, getAdapter } from '../src/adapters';
import { PLATFORMS } from '../src/types/post';

describe('adapter registry', () => {
  it('has exactly one adapter per platform, each labelled with its own platform', () => {
    expect(Object.keys(adapters).sort()).toEqual([...PLATFORMS].sort());
    for (const platform of PLATFORMS) {
      expect(getAdapter(platform).platform).toBe(platform);
    }
  });

  it('wires Bluesky token refresh (Bluesky access tokens expire; Mastodon ones do not)', () => {
    expect(getAdapter('bluesky').refreshAuth).toBeTypeOf('function');
    expect(getAdapter('mastodon').refreshAuth).toBeUndefined();
  });
});
