import { vi } from 'vitest';

export type MockCall = { method: string; url: string; headers: Record<string, string>; body: string };
type Reply = { status?: number; json?: unknown } | 'network-error';
type Route = { method: string; url: string | RegExp; reply: (call: MockCall) => Reply };

// Replaces global fetch for one test: matches outgoing requests against `routes`
// and records every call. (supertest uses node:http, so it is unaffected.)
export function mockFetch(routes: Route[]) {
  const calls: MockCall[] = [];

  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? String(init.body) : '';
    const call: MockCall = {
      method: init?.method ?? 'GET',
      url,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body,
    };
    calls.push(call);

    const route = routes.find(
      (r) => r.method === call.method && (typeof r.url === 'string' ? r.url === url : r.url.test(url)),
    );
    if (!route) throw new Error(`mockFetch: unexpected request ${call.method} ${url}`);

    const reply = route.reply(call);
    if (reply === 'network-error') throw new TypeError('fetch failed');
    const status = reply.status ?? 200;
    return new Response(reply.json === undefined ? null : JSON.stringify(reply.json), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });

  vi.stubGlobal('fetch', fn);
  return { calls };
}

// A fake (unsigned) JWT whose payload carries `exp`, enough for jwtExpiry().
export function fakeJwt(expSeconds: number): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'none' })}.${part({ exp: expSeconds })}.sig`;
}
