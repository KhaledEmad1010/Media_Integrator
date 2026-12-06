import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Fixed, non-secret values so tests never depend on a developer's .env file.
    env: {
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: 'file:./test.db',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      BACKEND_PUBLIC_URL: 'http://localhost:4000',
      JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-chars',
      TOKEN_ENCRYPTION_KEY: '0000000000000000000000000000000000000000000000000000000000000000',
    },
  },
});
