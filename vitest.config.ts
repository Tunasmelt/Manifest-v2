import { defineConfig } from 'vitest/config';

// Root test suite (ADR-005). Every test runs against the local Firebase
// emulators started by tests/support/global-setup.ts, project demo-manifest.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/support/global-setup.ts'],
    // Tests share one emulator; run files one at a time so clean-ups don't race.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
