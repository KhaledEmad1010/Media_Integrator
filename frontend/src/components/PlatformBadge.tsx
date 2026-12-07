import { PLATFORM_NAME } from '../lib/format';
import type { Platform } from '../types';
import { BlueskyMark, MastodonMark } from './Icons';

// Colour-coded badge that tells the two platforms apart at a glance
// (guideline 1: "a clear distinction between them"). `compact` = icon only,
// with the name kept for screen readers and as a tooltip.
export function PlatformBadge({ platform, compact = false }: { platform: Platform; compact?: boolean }) {
  const Mark = platform === 'mastodon' ? MastodonMark : BlueskyMark;
  return (
    <span className={`badge badge-${platform}${compact ? ' badge-compact' : ''}`} title={PLATFORM_NAME[platform]}>
      <Mark size={compact ? 14 : 13} />
      <span className={compact ? 'sr-only' : undefined}>{PLATFORM_NAME[platform]}</span>
    </span>
  );
}
