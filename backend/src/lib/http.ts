import { AppError } from './errors';

export type HttpResult = { status: number; body: unknown };
type RequestOptions = {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string | URLSearchParams;
  timeoutMs?: number;
};

// One place for all outbound calls to Mastodon/Bluesky:
//  - a timeout, so a slow server cannot hang our request
//  - redirects are refused, so a server cannot bounce us to an internal address
//  - non-2xx is NOT thrown here; callers decide what each status means
export async function requestJson(url: string, opts: RequestOptions = {}): Promise<HttpResult> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: { Accept: 'application/json', ...opts.headers },
      body: opts.body,
      redirect: 'error',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch {
    throw new AppError(502, 'UPSTREAM_UNREACHABLE', 'Could not reach the social platform. Try again later.');
  }

  const text = await res.text().catch(() => '');
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null; // an HTML error page, for example
  }
  return { status: res.status, body };
}

export function upstreamError(what: string): AppError {
  return new AppError(502, 'UPSTREAM_ERROR', `Unexpected response from ${what}`);
}
