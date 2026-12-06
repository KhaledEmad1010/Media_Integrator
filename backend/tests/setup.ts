import { beforeEach, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import type { FakePrisma } from './helpers/fakePrisma';

// Unit tests never touch a real database: every test file gets an in-memory fake
// (Phase 8 adds integration tests on a real SQLite file). vi.mock is hoisted above
// the import, so `prisma` here is the fake.
vi.mock('../src/lib/prisma', async () => {
  const { createFakePrisma } = await import('./helpers/fakePrisma.js');
  return { prisma: createFakePrisma() };
});

// ...and it starts empty before every single test.
beforeEach(() => {
  (prisma as unknown as FakePrisma)._reset();
});
