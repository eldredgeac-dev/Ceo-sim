// Picks the right tests for what changed, runs each once, and skips anything that already
// passed on this exact code.
//   npm run check            while working: only what the change touches
//   npm run check -- --final once, before the pull request
//   npm run check -- --plan  print what would run, without running it
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const final = process.argv.includes('--final');
const planOnly = process.argv.includes('--plan');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const lines = (s) => s.split('\n').filter(Boolean);

let base;
try {
  base = git('merge-base', 'HEAD', 'origin/main');
} catch {
  console.error('Cannot find origin/main. Run: git fetch origin main');
  process.exit(2);
}
const untracked = lines(git('ls-files', '--others', '--exclude-standard'));
const changed = [...new Set([...lines(git('diff', '--name-only', base)), ...untracked])];

const isSim = (f) => /^(engine|game|data|bots)\//.test(f);
const isUi = (f) => /^(app|e2e|design)\//.test(f) || /^(vite|playwright)\.config/.test(f);
const isDeps = (f) => /^(package(-lock)?\.json|tsconfig\.json|vitest\.config\.ts)$/.test(f);
const isTest = (f) => /^tests\//.test(f);
const sim = changed.some(isSim);
const ui = changed.some(isUi);
const deps = changed.some(isDeps);
const tests = changed.some(isTest);

const steps = [];
const add = (name, cmd, args) => steps.push({ name, cmd, args });
if (sim || ui || deps || tests) {
  add('typecheck', 'npm', ['run', '-s', 'typecheck']);
  if (final) add('all unit tests', 'npx', ['vitest', 'run']);
  else if (sim || tests || deps) add('unit tests for this change', 'npx', ['vitest', 'run', '--changed', base, '--passWithNoTests']);
  if (ui || final) add('phone tests', 'npm', ['run', '-s', 'e2e']);
  if (sim && final) add('quick balance', 'node', ['tools/balance-quick.mjs']);
}

console.log(`${changed.length} files changed since main.`);
if (!steps.length) {
  console.log('Docs or tooling only: no tests needed.');
  process.exit(0);
}
if (planOnly) {
  console.log('Would run: ' + steps.map((s) => s.name).join(', '));
  process.exit(0);
}

// One fingerprint for the code as it stands. Reports are outputs, so they don't count.
const h = createHash('sha256').update(base);
h.update(git('diff', base, '--', '.', ':(exclude)reports'));
for (const f of untracked.filter((f) => !f.startsWith('reports/'))) h.update(f).update(readFileSync(f));
const key = h.digest('hex');
const cacheFile = 'node_modules/.cache/check.json';
let cache = {};
if (existsSync(cacheFile)) {
  try {
    cache = JSON.parse(readFileSync(cacheFile, 'utf8'));
  } catch {
    cache = {};
  }
}
if (cache.key !== key) cache = { key, passed: [] };

for (const s of steps) {
  if (cache.passed.includes(s.name)) {
    console.log(`- ${s.name}: already passed on this exact code, skipped`);
    continue;
  }
  const t = Date.now();
  console.log(`- ${s.name}...`);
  const r = spawnSync(s.cmd, s.args, { stdio: 'inherit' });
  const secs = Math.round((Date.now() - t) / 1000);
  if (r.status !== 0) {
    console.error(`FAILED: ${s.name} (${secs}s). Fix it, then run the same command again.`);
    process.exit(1);
  }
  console.log(`  passed (${secs}s)`);
  cache.passed.push(s.name);
  mkdirSync('node_modules/.cache', { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(cache));
}
console.log(final ? 'Final check passed.' : 'Check passed.');
