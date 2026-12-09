import { defineConfig } from 'vitest/config';

// ADR-008: suites use dedicated loopback Postgres databases.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/support/global-setup.ts'],
    // Suites rebuild shared schemas, so files run sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
