import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { accountsRouter } from './routes/accounts';
import { createAuthRouter } from './routes/auth';
import { createConnectRouter } from './routes/connect';
import { healthRouter } from './routes/health';

// Built as a function (not started here) so tests can import the app
// without opening a network port.
export function createApp() {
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
  // Phases 5-6 mount their routers here: sync, feed.

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
