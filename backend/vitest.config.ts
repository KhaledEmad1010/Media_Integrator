import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // ONE reused worker process. With several parallel workers, Vitest on Windows
    // (Node 26) intermittently aborted with "Channel closed" while a worker shut
    // down - also on the original Phase 3 code (2 of 20 runs). One worker: 20/20.
    // It also means integration test files never share the test database at once.
    pool: 'forks',
    maxWorkers: 1,
    minWorkers: 1,
    // Fixed, non-secret values so tests never depend on a developer's .env file.
    env: {
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: 'file:./test.db', // prisma/test.db, used only by integration tests
      FRONTEND_ORIGIN: 'http://localhost:5173',
      BACKEND_PUBLIC_URL: 'http://localhost:4000',
      JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-chars',
      TOKEN_ENCRYPTION_KEY: '0000000000000000000000000000000000000000000000000000000000000000',
    },
    projects: [
      {
        // Fast tests on an in-memory fake Prisma client (tests/setup.ts).
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'tests/integration/**'],
          setupFiles: ['tests/setup.ts'],
        },
      },
      {
        // Real SQLite database built from the committed migrations: checks the
        // actual SQL (filters, ordering, pagination, unique constraints).
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/integration/globalSetup.ts'],
        },
      },
    ],
  },
});
