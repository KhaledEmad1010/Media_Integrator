import { Router } from 'express';
import { adapters, type AdapterRegistry } from '../adapters';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { syncUser } from '../services/syncService';
import type { SyncResponse } from '../types/api';

// POST /api/sync: the frontend's "Refresh" button.
// Always 200 with one result per account: partial failure is a normal outcome
// (e.g. Mastodon ok, Bluesky token expired), not a server error.
// The registry is a parameter so tests can plug in fake adapters.
export function createSyncRouter(registry: AdapterRegistry = adapters) {
  const router = Router();

  router.post('/', requireAuth, async (req, res) => {
    const body: SyncResponse = { results: await syncUser(currentUser(req).id, registry) };
    res.json(body);
  });

  return router;
}
