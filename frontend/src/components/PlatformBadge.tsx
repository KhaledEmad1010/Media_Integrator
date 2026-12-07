import { PLATFORM_NAME } from '../lib/format';
import type { Platform } from '../types';
import { BlueskyMark, MastodonMark } from './Icons';

// Colour-coded badge that tells the two platforms apart at a glance
// (guideline 1: "a clear distinction between them"). `compact` = icon only,
// with the name kept for screen readers and as a tooltip. `large` = the
// bigger icon + name version used at the top of every post.
type Props = { platform: Platform; compact?: boolean; large?: boolean };

export function PlatformBadge({ platform, compact = false, large = false }: Props) {
  const Mark = platform === 'mastodon' ? MastodonMark : BlueskyMark;
  const size = large ? 18 : compact ? 14 : 13;
  return (
    <span className={`badge badge-${platform}${compact ? ' badge-compact' : ''}${large ? ' badge-large' : ''}`} title={PLATFORM_NAME[platform]}>
      <Mark size={size} />
      <span className={compact ? 'sr-only' : undefined}>{PLATFORM_NAME[platform]}</span>
    </span>
  );
}
