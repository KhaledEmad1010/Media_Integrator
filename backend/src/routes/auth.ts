import { Router } from 'express';
import { clearSessionCookie, setSessionCookie } from '../lib/cookies';
import { signSession } from '../lib/jwt';
import { createLimiter } from '../middleware/rateLimit';
import { requireAuth } from '../middleware/requireAuth';
import { loginSchema, registerSchema } from '../schemas/auth';
import { loginUser, registerUser } from '../services/authService';

const MINUTE = 60 * 1000;

// A factory (not a module-level router) so each createApp() call, and therefore
// each test, gets fresh rate-limit counters.
export function createAuthRouter() {
  const router = Router();

  // Failed logins are limited (brute-force protection); successful ones are not counted.
  const loginLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 10, skipSuccessfulRequests: true });
  // Every sign-up counts, to slow down mass account creation.
  const registerLimiter = createLimiter({ windowMs: 60 * MINUTE, limit: 10 });

  router.post('/register', registerLimiter, async (req, res) => {
    const input = registerSchema.parse(req.body);
    // The account is created but NOT signed in: the user is sent to the login
    // page and signs in there with the new password (no session cookie here).
    const user = await registerUser(input);
    res.status(201).json({ user });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = await loginUser(input);
    setSessionCookie(res, signSession(user.id));
    res.json({ user });
  });

  // Logout only clears the cookie; the JWT is stateless and expires on its own.
  router.post('/logout', (_req, res) => {
    clearSessionCookie(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
