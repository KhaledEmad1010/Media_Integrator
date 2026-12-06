import { argon2id, hash, verify } from 'argon2';

// argon2id with the OWASP-recommended minimum parameters (19 MiB, 2 passes).
// The salt is random per hash and stored inside the returned string.
const OPTIONS = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // A malformed stored hash must behave like a wrong password, not a 500.
    return false;
  }
}
