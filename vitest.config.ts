import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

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
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/breathe.ts'],
    // Whole-game tests take about 5 s when every core is busy. This only catches a test that hangs.
    testTimeout: 20_000,
    hookTimeout: 60_000,
    maxWorkers: '100%', // vitest keeps one core back for itself, but it has almost nothing to do
    sequence: { sequencer: SlowestFirst },
  },
});
