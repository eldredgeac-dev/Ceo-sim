/**
 * For a full test run: the game's code built once and loaded by Node directly, instead of piece by piece through the test
 * runner, which makes every call between files slower. The code and the tests are the same. `--changed` needs to see which
 * file uses which, so it doesn't use this.
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildSync } from 'esbuild';
import type { Plugin } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const DIRS = ['engine', 'data', 'game', 'bots'];

export function prebuilt(): Plugin {
  // Inside node_modules, so the test runner leaves it alone and Node finds the packages.
  const out = mkdtempSync(join(ROOT, 'node_modules/.prebuilt-'));
  process.on('exit', () => rmSync(out, { recursive: true, force: true }));
  // Scripts that start playing as soon as they are loaded stay out.
  const files = DIRS.flatMap((d) => readdirSync(join(ROOT, d), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !/run\.ts$/.test(f)).map((f) => join(d, f)));
  // Shared pieces are split out, so each file is still loaded once and keeps one state.
  buildSync({ entryPoints: files.map((f) => join(ROOT, f)), outdir: out, outbase: ROOT, bundle: true, splitting: true, format: 'esm', platform: 'node', packages: 'external', sourcemap: 'inline', outExtension: { '.js': '.mjs' }, logLevel: 'error' });
  const built = new Set(files);
  return {
    name: 'prebuilt-game',
    enforce: 'pre',
    resolveId(id, from) {
      if (!from || !id.startsWith('.')) return null;
      const f = resolve(from, '..', id).slice(ROOT.length + 1).replace(/(\.ts)?$/, '.ts');
      return built.has(f) ? { id: join(out, f.replace(/\.ts$/, '.mjs')), external: true } : null;
    },
  };
}
