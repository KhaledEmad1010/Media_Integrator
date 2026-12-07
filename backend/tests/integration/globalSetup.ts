import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';

// Runs ONCE in the main Vitest process, before any integration test worker starts:
// creates a fresh prisma/test.db from the committed migrations. Doing this here
// (not inside a test file) means the migration history itself is tested too.
export const TEST_DATABASE_URL = 'file:./test.db'; // relative to prisma/schema.prisma

export default function setup() {
  const backendDir = path.resolve(__dirname, '../..');
  for (const f of ['test.db', 'test.db-journal']) rmSync(path.join(backendDir, 'prisma', f), { force: true });
  execSync('npx prisma migrate deploy', {
    cwd: backendDir,
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
