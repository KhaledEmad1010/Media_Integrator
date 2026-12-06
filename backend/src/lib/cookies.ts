import type { Response } from 'express';
import { isProduction } from '../config/env';
import { SESSION_TTL_SECONDS } from './jwt';

export const SESSION_COOKIE = 'session';

// httpOnly: JavaScript cannot read the cookie, so an XSS bug cannot steal the session.
// sameSite=lax: the browser does not attach it to cross-site POSTs (CSRF defence).
// secure: HTTPS only in production.
const baseOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProduction,
  path: '/',
};

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions, maxAge: SESSION_TTL_SECONDS * 1000 });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, baseOptions);
}
