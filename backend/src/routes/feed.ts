import { Router } from 'express';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { feedQuery } from '../schemas/feed';
import { getFeed } from '../services/feedService';

export const feedRouter = Router();

// GET /api/feed?from=&to=&author=&account=&platform=&cursor=&limit=
// -> { posts: Post[], nextCursor: string | null }
// Reads ONLY from our database (fast, works offline from the platforms);
// fresh posts get there through POST /api/sync.
feedRouter.get('/', requireAuth, async (req, res) => {
  const query = feedQuery.parse(req.query); // invalid input -> 400 VALIDATION_ERROR
  res.json(await getFeed(currentUser(req).id, query));
});
