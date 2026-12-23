import { defineConfig } from 'vitest/config';

// Unit tests only; the Playwright phone tests live in e2e/ and run with `npm run e2e`.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/breathe.ts'],
    hookTimeout: 60_000,
  },
});
