import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { AdapterRegistry } from './adapters';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { accountsRouter } from './routes/accounts';
import { createAuthRouter } from './routes/auth';
import { createConnectRouter } from './routes/connect';
import { feedRouter } from './routes/feed';
import { healthRouter } from './routes/health';
import { createSyncRouter } from './routes/sync';

export type AppOptions = {
  // Tests pass fake adapters; the real app uses the registry in adapters/index.ts.
  adapters?: AdapterRegistry;
};

// Built as a function (not started here) so tests can import the app
// without opening a network port.
export function createApp(options: AppOptions = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  // Only the frontend origin may call the API, and only it may send cookies.
  app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api', healthRouter);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/accounts', accountsRouter);
  app.use('/api/connect', createConnectRouter());
  app.use('/api/sync', createSyncRouter(options.adapters));
  app.use('/api/feed', feedRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
