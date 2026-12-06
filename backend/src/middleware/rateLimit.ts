import { rateLimit } from 'express-rate-limit';
import { AppError } from '../lib/errors';

type Options = { windowMs: number; limit: number; skipSuccessfulRequests?: boolean };

// Counts requests per IP. The handler forwards a typed AppError so the 429
// response has the same { error: { code, message } } shape as every other error.
export function createLimiter({ windowMs, limit, skipSuccessfulRequests = false }: Options) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts, please try again later')),
  });
}
