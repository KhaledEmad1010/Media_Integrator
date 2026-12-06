import { Router } from 'express';
import { currentUser, requireAuth } from '../middleware/requireAuth';
import { accountIdParam } from '../schemas/connect';
import { listAccounts, unlinkAccount } from '../services/accountService';

export const accountsRouter = Router();

accountsRouter.get('/', requireAuth, async (req, res) => {
  res.json({ accounts: await listAccounts(currentUser(req).id) });
});

accountsRouter.delete('/:id', requireAuth, async (req, res) => {
  const { id } = accountIdParam.parse(req.params);
  await unlinkAccount(currentUser(req).id, id);
  res.status(204).end();
});
