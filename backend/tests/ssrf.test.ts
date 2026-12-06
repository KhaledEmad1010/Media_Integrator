import { lookup } from 'node:dns/promises';
import { describe, expect, it, vi } from 'vitest';
import { assertPublicHost, isPrivateIp, normalizeInstance } from '../src/lib/ssrf';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));

describe('normalizeInstance', () => {
  it('accepts plain domains in several spellings', () => {
    expect(normalizeInstance('mastodon.social')).toBe('https://mastodon.social');
    expect(normalizeInstance('  Fosstodon.ORG ')).toBe('https://fosstodon.org');
    expect(normalizeInstance('https://hachyderm.io/')).toBe('https://hachyderm.io');
  });

  it.each([
    'localhost',
    '127.0.0.1',
    '169.254.169.254',
    '[::1]',
    'http://mastodon.social',
    'mastodon.social:8080',
    'mastodon.social/path',
    'user@mastodon.social',
    'printer.local',
    'db.internal',
    'no-dot',
    '',
  ])('rejects %j', (input) => {
    expect(() => normalizeInstance(input)).toThrow(/valid Mastodon instance/);
  });
});

describe('isPrivateIp', () => {
  it.each(['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.5', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])(
    '%s is private',
    (ip) => expect(isPrivateIp(ip)).toBe(true),
  );
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111'])('%s is public', (ip) =>
    expect(isPrivateIp(ip)).toBe(false),
  );
});

describe('assertPublicHost', () => {
  const mockedLookup = vi.mocked(lookup) as unknown as ReturnType<typeof vi.fn>;

  it('allows a public address', async () => {
    mockedLookup.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]);
    await expect(assertPublicHost('example.org')).resolves.toBeUndefined();
  });

  it('refuses a name that resolves to a private address, even if only one of several does', async () => {
    mockedLookup.mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    await expect(assertPublicHost('sneaky.example.org')).rejects.toMatchObject({ code: 'INVALID_INSTANCE' });
  });

  it('refuses a name that does not resolve', async () => {
    mockedLookup.mockRejectedValueOnce(new Error('ENOTFOUND'));
    await expect(assertPublicHost('nope.example.org')).rejects.toMatchObject({ code: 'INVALID_INSTANCE' });
  });
});
