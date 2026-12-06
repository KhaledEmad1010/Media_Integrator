import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { env } from '../config/env';
import type { ApiErrorBody } from '../types/api';

// Runs when no route matched.
export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ApiErrorBody = {
    error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` },
  };
  res.status(404).json(body);
};

// Single place where every thrown error becomes a typed JSON response.
// Express 5 forwards errors from async handlers here automatically.
// Express requires the 4-argument signature, so `_next` must stay.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = { error: { code: err.code, message: err.message } };
    res.status(err.status).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    const body: ApiErrorBody = { error: { code: 'VALIDATION_ERROR', message } };
    res.status(400).json(body);
    return;
  }

  // Malformed JSON bodies are raised by express.json() with status 400.
  const status = (err as { status?: number }).status;
  if (status === 400) {
    const body: ApiErrorBody = { error: { code: 'BAD_REQUEST', message: 'Malformed request body' } };
    res.status(400).json(body);
    return;
  }

  // Unknown failure: log details server-side, return a generic message so
  // internals (stack traces, SQL, tokens) never leak to the client.
  if (env.NODE_ENV !== 'test') console.error(err);
  const body: ApiErrorBody = {
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side' },
  };
  res.status(500).json(body);
};
