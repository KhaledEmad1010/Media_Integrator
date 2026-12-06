import type { Request, RequestHandler } from 'express';
import { SESSION_COOKIE, clearSessionCookie } from '../lib/cookies';
import { AppError } from '../lib/errors';
import { verifySession } from '../lib/jwt';
import { prisma } from '../lib/prisma';

// Protects a route. On success `req.user` is set; otherwise a 401 is thrown.
// Every handler behind this middleware must scope its queries by req.user.id.
export const requireAuth: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  const userId = typeof token === 'string' ? verifySession(token) : null;
  if (!userId) throw AppError.unauthorized();

  // Re-check the database so a deleted user's old cookie stops working immediately.
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    clearSessionCookie(res);
    throw AppError.unauthorized();
  }

  req.user = { id: user.id, email: user.email };
  next();
};

// For handlers behind requireAuth: returns req.user without a `!` assertion.
export function currentUser(req: Request): { id: string; email: string } {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
}
