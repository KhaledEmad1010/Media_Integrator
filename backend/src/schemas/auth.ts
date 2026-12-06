import { z } from 'zod';

// Emails are trimmed and lower-cased before validation so "Jane@X.com" and
// "jane@x.com" are the same account.
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerSchema = z.object({
  email,
  // Upper bound stops someone from sending a huge string to burn CPU in the hash.
  password: z.string().min(10, 'Password must be at least 10 characters').max(128),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
