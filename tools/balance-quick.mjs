// A small balance run (about 3 minutes; the full report takes far longer) that shows what this change did.
// It plays the same seeds as main's saved quick run, so a difference comes from the code, not from
// luck. The weak-team venture checks play 200 games, because 40 are mostly luck there; the
// rest play 40. It can't replace the full report for judging a number against its target.
//   npm run balance:quick
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FILE = 'reports/quick-baseline.json';
const out = join(mkdtempSync(join(tmpdir(), 'balance-')), 'quick.md');
const run = spawnSync(process.execPath, ['tools/fast.mjs', 'bots/run.ts', '--games', '150', '--players', '40', '--weak-games', '200', '--out', out], {
  stdio: ['ignore', 'ignore', 'inherit'],
});
if (run.status !== 0) process.exit(run.status ?? 1);

const now = {};
const report = readFileSync(out, 'utf8');
const start = report.indexOf('\n## Benchmarks');
for (const line of start < 0 ? [] : report.slice(start).split('\n')) {
  const c = line.split('|').map((x) => x.trim());
  if (c.length > 5 && /pass|MISS/.test(c[4])) now[c[1]] = { value: c[2], target: c[3], ok: !c[4].includes('MISS') };
}
const count = Object.keys(now).length;
if (!count) {
  console.error('No benchmark table in the report: bots/run.ts changed its format, so update tools/balance-quick.mjs.');
  process.exit(1);
}

let before = null;
try {
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  before = JSON.parse(execFileSync('git', ['show', `${base}:${FILE}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
} catch {
  // First run: main has no saved numbers yet.
}
writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');

if (!before) {
  console.log(`Saved the first quick baseline (${count} checks). Nothing to compare with yet.`);
  process.exit(0);
}
const moved = Object.keys(now).filter((k) => before[k]?.value !== now[k].value);
const gone = Object.keys(before).filter((k) => !now[k]);
const worse = moved.filter((k) => !now[k].ok && before[k]?.ok !== false);
console.log(`Quick balance: ${moved.length} of ${count} checks moved against main.`);
for (const k of moved) {
  const tag = worse.includes(k) ? '  <-- now outside its target' : '';
  console.log(`  ${k}: ${before[k]?.value ?? 'new'} -> ${now[k].value} (target ${now[k].target})${tag}`);
}
if (gone.length) console.log(`  No longer reported: ${gone.join('; ')}`);
console.log(
  worse.length
    ? 'Run the full report once (npm run balance): a check left its target.'
    : 'No check newly left its target. The full report is not needed unless this work is about balance.',
);
