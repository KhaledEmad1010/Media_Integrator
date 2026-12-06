import { z } from 'zod';
import { DEFAULT_INSTANCE } from '../lib/ssrf';

// Empty or missing ?instance= falls back to mastodon.social.
export const mastodonStartQuery = z.object({
  instance: z
    .string()
    .trim()
    .max(253)
    .optional()
    .transform((v) => v || DEFAULT_INSTANCE),
});

// Mastodon redirects the browser here with either code+state or error.
export const mastodonCallbackQuery = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(256).optional(),
  error: z.string().max(100).optional(),
});

// Bluesky app passwords look like abcd-efgh-ijkl-mnop. Requiring that shape means
// a user's MAIN password is refused before it ever leaves their browser.
const APP_PASSWORD = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i;

export const blueskyConnectBody = z.object({
  identifier: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .transform((v) => v.replace(/^@/, '')),
  appPassword: z
    .string()
    .regex(APP_PASSWORD, 'Use a Bluesky app password (format xxxx-xxxx-xxxx-xxxx), not your main password'),
});

export const accountIdParam = z.object({ id: z.string().min(1).max(64) });
