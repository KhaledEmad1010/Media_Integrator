import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

// The token carries only the user id (`sub`). Everything else is read from the
// database on each request, so deleting a user or changing data takes effect at once.
export function signSession(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: SESSION_TTL_SECONDS,
  });
}

// Returns the user id, or null for anything invalid (bad signature, expired, wrong algorithm).
export function verifySession(token: string): string | null {
  try {
    // Pinning the algorithm blocks "alg: none" and algorithm-confusion attacks.
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'object' && typeof payload.sub === 'string') return payload.sub;
    return null;
  } catch {
    return null;
  }
}
