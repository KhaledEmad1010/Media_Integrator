import { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { createLimiter } from '../middleware/rateLimit';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { blueskyConnectBody, mastodonCallbackQuery, mastodonStartQuery } from '../schemas/connect';
import { connectBluesky } from '../services/bluesky/connect';
import { completeMastodonConnect, startMastodonConnect } from '../services/mastodon/connect';

// The callback is a browser navigation, not an API call, so JSON errors would be
// shown as raw text. Redirect to the frontend with an error code instead
// (the Connect page turns codes into friendly messages in Phase 7).
const redirectErrorToFrontend: ErrorRequestHandler = (err, _req, res, next) => {
  let code: string | undefined;
  if (err instanceof AppError) code = err.code;
  else if (err instanceof ZodError) code = 'INVALID_CALLBACK';
  if (!code) {
    next(err);
    return;
  }
  res.redirect(`${env.FRONTEND_ORIGIN}/connect?error=${encodeURIComponent(code)}`);
};

const mastodonCallback: RequestHandler = async (req, res) => {
  const { code, state, error } = mastodonCallbackQuery.parse(req.query);
  if (error) {
    throw AppError.badRequest('You declined the Mastodon login', 'MASTODON_ACCESS_DENIED');
  }
  if (!code || !state) throw AppError.badRequest('Missing code or state', 'INVALID_CALLBACK');
  await completeMastodonConnect(currentUser(req).id, code, state);
  res.redirect(`${env.FRONTEND_ORIGIN}/connect?linked=mastodon`);
};

export function createConnectRouter() {
  const router = Router();

  // These routes make our server call other servers, so cap how often one IP can do it.
  router.use(createLimiter({ windowMs: 15 * 60 * 1000, limit: 30 }));

  // Returns the Mastodon authorize URL; the frontend then navigates the browser to it.
  router.get('/mastodon/start', requireAuth, async (req, res) => {
    const { instance } = mastodonStartQuery.parse(req.query);
    const authorizeUrl = await startMastodonConnect(currentUser(req).id, instance);
    res.json({ authorizeUrl });
  });

  router.get('/mastodon/callback', requireAuth, mastodonCallback, redirectErrorToFrontend);

  router.post('/bluesky', requireAuth, async (req, res) => {
    const { identifier, appPassword } = blueskyConnectBody.parse(req.body);
    const account = await connectBluesky(currentUser(req).id, identifier, appPassword);
    res.status(201).json({ account });
  });

  return router;
}
