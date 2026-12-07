// Remote servers send us URLs for link cards and quoted posts. The browser will
// use them as link targets and image sources, so only http(s) is accepted:
// "javascript:" or "data:" URLs from a hostile server are dropped.
export function webUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
