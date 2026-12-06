import { lookup } from 'node:dns/promises';
import { AppError } from './errors';

// The user types a Mastodon domain and OUR SERVER then calls it. Without checks
// an attacker could enter "localhost" or "169.254.169.254" and make the server
// call internal services (SSRF). Two layers: validate the name, then check what
// it resolves to.

export const DEFAULT_INSTANCE = 'mastodon.social';

const HOST_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const BLOCKED_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.arpa', '.corp', '.intranet'];

const invalid = (message: string) => AppError.badRequest(message, 'INVALID_INSTANCE');

// "Mastodon.Social", "https://mastodon.social/" -> "https://mastodon.social".
// Only a bare domain survives: no ports, paths, credentials or IP addresses
// (the pattern requires a letters-only top-level domain, which IPs do not have).
export function normalizeInstance(input: string): string {
  const host = input.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '');
  if (!HOST_PATTERN.test(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw invalid('Enter a valid Mastodon instance domain, for example mastodon.social');
  }
  return `https://${host}`;
}

export function isPrivateIp(ip: string): boolean {
  const addr = ip.toLowerCase();

  // IPv4-mapped IPv6 such as ::ffff:127.0.0.1 or ::ffff:7f00:1 -> check the IPv4 part.
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
  if (dotted?.[1]) return isPrivateIp(dotted[1]);
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(addr);
  if (hex?.[1] && hex[2]) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }

  if (addr.includes(':')) {
    return (
      addr === '::' ||
      addr === '::1' ||
      /^f[cd]/.test(addr) || // fc00::/7 unique local
      /^fe[89ab]/.test(addr) || // fe80::/10 link-local
      /^ff/.test(addr) || // multicast
      addr.startsWith('64:ff9b:') || // NAT64
      addr.startsWith('2001:db8') // documentation range
    );
  }

  const parts = addr.split('.').map(Number);
  const [a, b] = parts;
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n)) || a === undefined || b === undefined) {
    return true; // anything we cannot parse is treated as unsafe
  }
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, includes cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast and reserved
  );
}

// Resolve the name and refuse it if ANY address is private.
// Limitation (documented in Phase 8): DNS can change between this check and the
// actual request ("DNS rebinding"); a production system would pin the resolved IP.
export async function assertPublicHost(host: string): Promise<void> {
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw invalid('Could not find that instance. Check the domain and try again.');
  }
  if (addresses.length === 0 || addresses.some((a) => isPrivateIp(a.address))) {
    throw invalid('That instance address is not allowed');
  }
}
