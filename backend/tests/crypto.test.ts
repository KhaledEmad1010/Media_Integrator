import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../src/lib/crypto';

describe('AES-256-GCM token encryption', () => {
  it('round-trips and never stores plaintext', () => {
    const stored = encrypt('super-secret-token');
    expect(stored).toMatch(/^v1:/);
    expect(stored).not.toContain('super-secret-token');
    expect(decrypt(stored)).toBe('super-secret-token');
  });

  it('uses a fresh random IV every time', () => {
    expect(encrypt('same')).not.toBe(encrypt('same'));
  });

  it('detects tampering instead of returning garbage', () => {
    const [v, iv, tag, data] = encrypt('super-secret-token').split(':') as [string, string, string, string];
    const flipped = Buffer.from(data, 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(() => decrypt([v, iv, tag, flipped.toString('base64')].join(':'))).toThrow();
  });

  it('rejects values in an unknown format', () => {
    expect(() => decrypt('plain-text')).toThrow();
  });
});
