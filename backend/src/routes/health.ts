import { Router } from 'express';

export const healthRouter = Router();

// Used by the frontend to verify the API is reachable, and later by Docker healthchecks.
healthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});
