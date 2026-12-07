import type { Platform } from '../types';
import { ApiError } from './api';

// --- Time -----------------------------------------------------------------

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

// "5 min. ago", "yesterday", "2 wk. ago". Shown on cards; the full date is the tooltip.
export function relativeTime(iso: string, now = Date.now()): string {
  // min(0, ...): a time slightly in the future (clock skew) reads as "just now".
  const seconds = Math.min(0, Math.round((new Date(iso).getTime() - now) / 1000));
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

// Compact time for post cards: "now", "3m", "5h", "2d", then "Dec 3" / "Dec 3, 2025".
const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const monthDayYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export function shortTime(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
  if (seconds < 60) return 'now';
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d`;
  return (date.getFullYear() === new Date(now).getFullYear() ? monthDay : monthDayYear).format(date);
}

// 1234 -> "1.2K" for the read-only post stats.
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
export const compactNumber = (n: number): string => compact.format(n);

// "Monday, 7 December 2026 at 10:00" in the viewer's own language and time zone.
export const fullDate = (iso: string): string => full.format(new Date(iso));

// --- Platforms ------------------------------------------------------------

export const PLATFORM_NAME: Record<Platform, string> = { mastodon: 'Mastodon', bluesky: 'Bluesky' };

// "J" for "Jane Doe", "@jane.bsky.social" -> "J". Used when there is no avatar.
export function initials(name: string): string {
  const letters = name.replace(/^@/, '').trim().split(/\s+/).map((w) => w[0] ?? '');
  return (letters.slice(0, 2).join('') || '?').toUpperCase();
}

// --- Errors -----------------------------------------------------------------

// Backend error codes -> sentences a user understands. Unknown codes fall back to
// the backend's own message, which is always written for users.
const FRIENDLY: Record<string, string> = {
  NETWORK_ERROR: "Can't reach the server. Check your connection or that the backend is running.",
  INVALID_CREDENTIALS: 'That email and password do not match.',
  EMAIL_TAKEN: 'An account with this email already exists. Try signing in.',
  RATE_LIMITED: 'Too many attempts. Please wait a minute and try again.',
  INVALID_INSTANCE: 'That Mastodon server address is not valid. Try something like mastodon.social.',
  BLUESKY_AUTH_FAILED: 'Bluesky did not accept that handle or app password.',
  INVALID_STATE: 'The Mastodon sign-in expired or was interrupted. Please try connecting again.',
  INVALID_CALLBACK: 'Mastodon sent back an incomplete answer. Please try connecting again.',
  MASTODON_ACCESS_DENIED: 'You cancelled the Mastodon sign-in.',
  MASTODON_TOKEN_EXCHANGE_FAILED: 'Mastodon rejected the sign-in. Please try connecting again.',
  MASTODON_VERIFY_FAILED: 'Could not read your Mastodon profile. Please try again.',
  UPSTREAM_UNREACHABLE: 'The social platform is not responding right now. Try again later.',
};

export function friendlyCode(code: string, fallback?: string): string {
  return FRIENDLY[code] ?? fallback ?? 'Something went wrong. Please try again.';
}

export function friendlyError(err: unknown): string {
  if (err instanceof ApiError) return friendlyCode(err.code, err.message);
  return 'Something went wrong. Please try again.';
}

// Sync/feed codes that mean "only reconnecting this account will fix it".
export const NEEDS_RECONNECT = new Set(['RECONNECT_REQUIRED', 'TOKEN_EXPIRED']);

// Account health shown on the Accounts page and in the feed's side panel.
export type AccountHealth = 'connected' | 'expired' | 'failing';
export function accountHealth(syncError: string | null): AccountHealth {
  if (!syncError) return 'connected';
  return NEEDS_RECONNECT.has(syncError) ? 'expired' : 'failing';
}
export const HEALTH_LABEL: Record<AccountHealth, string> = {
  connected: 'Connected',
  expired: 'Session expired',
  failing: 'Sync failed',
};

// "jane@mastodon.social" / "@jane.bsky.social" -> "jane": a short label for avatars.
export const shortHandle = (handle: string): string => handle.replace(/^@/, '').split(/[@.]/)[0] || handle;
