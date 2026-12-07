import type { FeedResponse, Platform, PublicAccount, SyncResponse } from '../types';
import { api } from './api';

// One typed function per backend endpoint. Pages call these, never fetch() directly,
// so every URL and payload shape lives in this single file.

export type User = { id: string; email: string };
type Credentials = { email: string; password: string };

const json = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const authApi = {
  me: () => api<{ user: User }>('/auth/me').then((r) => r.user),
  login: (c: Credentials) => api<{ user: User }>('/auth/login', json(c)).then((r) => r.user),
  register: (c: Credentials) => api<{ user: User }>('/auth/register', json(c)).then((r) => r.user),
  logout: () => api<void>('/auth/logout', { method: 'POST' }),
};

export const accountsApi = {
  list: () => api<{ accounts: PublicAccount[] }>('/accounts').then((r) => r.accounts),
  unlink: (id: string) => api<void>(`/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  // Returns the Mastodon page to send the browser to (OAuth step 1).
  startMastodon: (instance: string) =>
    api<{ authorizeUrl: string }>(`/connect/mastodon/start?instance=${encodeURIComponent(instance)}`).then(
      (r) => r.authorizeUrl,
    ),
  connectBluesky: (identifier: string, appPassword: string) =>
    api<{ account: PublicAccount }>('/connect/bluesky', json({ identifier, appPassword })).then((r) => r.account),
};

export type FeedFilters = {
  from?: string; // YYYY-MM-DD
  to?: string;
  author?: string;
  account?: string;
  platform?: Platform;
};

export const feedApi = {
  sync: () => api<SyncResponse>('/sync', { method: 'POST' }),
  page: (filters: FeedFilters, cursor?: string, limit = 20) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    if (cursor) params.set('cursor', cursor);
    params.set('limit', String(limit));
    return api<FeedResponse>(`/feed?${params.toString()}`);
  },
};
