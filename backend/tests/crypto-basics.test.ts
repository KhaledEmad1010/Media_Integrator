import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signSession, verifySession } from '../src/lib/jwt';
import { hashPassword, verifyPassword } from '../src/lib/password';

describe('password hashing', () => {
  it('uses argon2id with a random salt and verifies correctly', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    expect(a).toMatch(/^\$argon2id\$/);
    expect(a).not.toBe(b); // different salts
    expect(await verifyPassword(a, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(a, 'wrong')).toBe(false);
  });

  it('treats a malformed stored hash as a failed login, not a crash', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});

describe('session tokens', () => {
  it('round-trips the user id', () => {
    expect(verifySession(signSession('user_42'))).toBe('user_42');
  });

  it('rejects a token signed with another secret', () => {
    const forged = jwt.sign({}, 'x'.repeat(40), { subject: 'user_42' });
    expect(verifySession(forged)).toBeNull();
  });

  it('rejects an unsigned "alg: none" token', () => {
    const none = jwt.sign({}, '', { algorithm: 'none', subject: 'user_42' });
    expect(verifySession(none)).toBeNull();
  });
});
