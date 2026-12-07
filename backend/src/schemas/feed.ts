import { z } from 'zod';
import { PLATFORMS } from '../types/post';

export const FEED_DEFAULT_LIMIT = 20;
export const FEED_MAX_LIMIT = 50;

// Query-string values arrive as strings; an empty one (`?author=`) means "no filter".
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

// A date bound accepts a calendar day ("2026-12-07", what an <input type="date">
// sends) or a full ISO 8601 timestamp. Bounds are INCLUSIVE: a day-only `from`
// starts at 00:00:00.000 UTC and a day-only `to` ends at 23:59:59.999 UTC, so
// from=2026-12-07&to=2026-12-07 means "all of 7 December".
function dateBound(edge: 'start' | 'end') {
  const time = edge === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z';
  return z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .transform((v) => new Date(v.length === 10 ? `${v}${time}` : v));
}

// GET /api/feed?from=&to=&author=&account=&platform=&cursor=&limit=
// Every filter is optional; the ones given are combined with AND.
export const feedQuery = z
  .object({
    from: z.preprocess(blankToUndefined, dateBound('start').optional()),
    to: z.preprocess(blankToUndefined, dateBound('end').optional()),
    author: z.preprocess(blankToUndefined, z.string().trim().max(100).optional()),
    account: z.preprocess(blankToUndefined, z.string().max(64).optional()),
    platform: z.preprocess(blankToUndefined, z.enum(PLATFORMS).optional()),
    cursor: z.preprocess(blankToUndefined, z.string().max(512).optional()),
    limit: z.preprocess(
      blankToUndefined,
      z.coerce.number().int().min(1).max(FEED_MAX_LIMIT).default(FEED_DEFAULT_LIMIT),
    ),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" must not be after "to"',
    path: ['from'],
  });

export type FeedQuery = z.infer<typeof feedQuery>;
