import type { ApiErrorBody } from '../types';

// Error type thrown for any non-2xx response, carrying the backend's typed code.
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Called when the session is gone (401) so the app can return to the login page.
// AuthProvider registers it; the auth endpoints themselves are excluded because
// a 401 there is a normal answer ("wrong password", "not signed in yet").
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

// Thin fetch wrapper: JSON in/out, cookies included, errors normalized.
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Is the backend running?');
  }

  if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized?.();

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      body?.error.code ?? 'UNKNOWN_ERROR',
      body?.error.message ?? `Request failed (${res.status})`,
    );
  }
  if (res.status === 204) return undefined as T; // e.g. logout: success with no body
  return (await res.json()) as T;
}
