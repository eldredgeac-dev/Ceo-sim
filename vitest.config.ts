import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { prebuilt } from './tools/prebuilt';

// The files that take longest, slowest first. A fresh machine has no timings, so vitest would start the
// biggest files first and could leave a long one to run alone at the end. Out of date, this only costs time.
const SLOWEST = ['guidance-bots', 'allocation', 'workforce-bots', 'bu', 'core-pass', 'playtest', 'known-issues', 'mna', 'core2', 'guidance', 'choices'];
const rank = (f: TestSpecification) => {
  const i = SLOWEST.findIndex((name) => f.moduleId.endsWith(`/${name}.test.ts`));
  return i < 0 ? SLOWEST.length : i;
};
class SlowestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    return (await super.sort(files)).sort((a, b) => rank(a) - rank(b));
  }
}

// Unit tests only; the Playwright phone tests live in e2e/ and run with `npm run e2e`.
export default defineConfig({
  plugins: process.argv.includes('run') && !process.argv.includes('--changed') ? [prebuilt()] : [],
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/breathe.ts'],
    // Generous on purpose: GitHub's machine is a few times slower than a session's, and a test that runs out
    // of time there stops the live site from updating. Set a long test's own limit to several times what it takes here.
    testTimeout: 30_000,
    hookTimeout: 180_000,
    maxWorkers: '100%', // vitest keeps one core back for itself, but it has almost nothing to do
    sequence: { sequencer: SlowestFirst },
  },
});
