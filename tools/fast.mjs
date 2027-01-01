// Runs a bot script bundled into one file first. Same results as tsx, about 40% faster: tsx adds work to every small function.
//   node tools/fast.mjs bots/units-run.ts 40 0
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';

const [script, ...args] = process.argv.slice(2);
// Next to the script, so that what it looks for through import.meta.url (the repo, and itself when it starts helpers) is still there.
// One file per run, so two runs side by side never share one.
const outfile = resolve(join(dirname(script), `.fast-${basename(script, '.ts')}-${process.pid}.mjs`));
await build({ entryPoints: [script], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error', packages: 'external' });
process.on('SIGINT', () => {});
const r = spawnSync(process.execPath, [outfile, ...args], { stdio: 'inherit' });
rmSync(outfile, { force: true });
process.exit(r.status ?? 1);
