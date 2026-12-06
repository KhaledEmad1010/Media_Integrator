import { AppError } from '../lib/errors';
import { hashPassword, verifyPassword } from '../lib/password';
import { prisma } from '../lib/prisma';
import type { LoginInput, RegisterInput } from '../schemas/auth';

export type AuthUser = { id: string; email: string };

// Computed once, lazily. Used so a login for an unknown email still spends the
// same time hashing as a real one (prevents telling which emails are registered).
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword('timing-equalisation-only'));

export async function registerUser({ email, password }: RegisterInput): Promise<AuthUser> {
  const passwordHash = await hashPassword(password);
  try {
    const user = await prisma.user.create({ data: { email, passwordHash } });
    return { id: user.id, email: user.email };
  } catch (err) {
    // P2002 = unique constraint violation. Checking the DB error (instead of
    // "find then create") avoids a race between two simultaneous sign-ups.
    if ((err as { code?: string }).code === 'P2002') {
      throw AppError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
    }
    throw err;
  }
}

export async function loginUser({ email, password }: LoginInput): Promise<AuthUser> {
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);

  // Same message and status for "no such user" and "wrong password".
  if (!user || !ok) {
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }
  return { id: user.id, email: user.email };
}
