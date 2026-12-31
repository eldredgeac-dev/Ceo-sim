/**
 * How each main strategy does by starting company (design doc §5.5): npm run main-strategy [-- --each 10].
 * The same companies, economies and luck for every player. Points a year against the rivals over the first contract,
 * with the company's own head start or handicap taken off.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { STORIES } from '../data/stories';
import { originFor } from '../game/origins';
import { deliberate, type Player } from './players';
import { playContract, type ContractResult } from './starts';
import { PICKS, committed, labelOf, suited } from './main-strategy';

const arg = (name: string, d: string) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1]! : d);
const each = Number(arg('each', '10'));
export const PLAYERS: { key: string; name: string; p: Player }[] = [
  { key: 'mixed', name: 'No single strategy', p: deliberate() },
  ...PICKS.map((id) => ({ key: id, name: labelOf(id), p: committed(labelOf(id), () => id) })),
  { key: 'suited', name: 'What suits the company', p: committed('Suited', suited) },
  { key: 'switcher', name: 'A new one every year', p: committed('Switcher', (s) => PICKS[(s.seed + s.quarter / 4) % PICKS.length]!) },
];
interface Row extends ContractResult { key: string; built: number }

function seedsByStory(): number[] {
  const left = new Map(STORIES.map((s) => [s.id, each]));
  const out: number[] = [];
  for (let seed = Number(arg('from', '20001')); out.length < each * STORIES.length; seed++) {
    const { story } = originFor(seed).origin;
    if (!left.get(story)) continue;
    left.set(story, left.get(story)! - 1);
    out.push(seed);
  }
  return out;
}

if (process.argv.includes('--part')) {
  const rows = arg('part', '').split(',').map(Number).flatMap((seed) =>
    PLAYERS.map(({ key, p }): Row => {
      let built = 0;
      const watch: Player = { ...p, orders: (s, rng) => { built = s.strategy?.built ?? 0; return p.orders(s, rng); } };
      return { key, ...playContract(seed, watch), built };
    }),
  );
  process.send!(rows, () => process.exit(0));
} else {
  const all = seedsByStory();
  const n = availableParallelism();
  const rows = (await Promise.all(
    Array.from({ length: n }, (_, i) => new Promise<Row[]>((ok, fail) => {
      const child = fork(fileURLToPath(import.meta.url), ['--part', all.filter((_, k) => k % n === i).join(',')]);
      let got = false;
      child.on('message', (m) => { got = true; ok(m as Row[]); });
      child.on('exit', (code) => { if (!got) fail(new Error(`Worker exited with ${code}`)); });
    })),
  )).flat();
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
  const f = (x: number) => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(1);
  const pick = (key: string, story?: string) => rows.filter((r) => r.key === key && (!story || r.story === story));
  const lines = [`Points a year against the rivals over the first contract, the company's own head start taken off. ${each} starts of each company, the same for every player.`, '', `| Company | ${PLAYERS.map((p) => p.name).join(' | ')} | Best |`, `|---|${PLAYERS.map(() => '---').join('|')}|---|`];
  for (const st of STORIES) {
    const best = [...PICKS].sort((a, b) => mean(pick(b, st.id).map((r) => r.edge)) - mean(pick(a, st.id).map((r) => r.edge)))[0]!;
    lines.push(`| ${st.name} | ${PLAYERS.map((p) => f(mean(pick(p.key, st.id).map((r) => r.edge)))).join(' | ')} | ${labelOf(best)} |`);
  }
  lines.push(`| **All** | ${PLAYERS.map((p) => f(mean(pick(p.key).map((r) => r.edge)))).join(' | ')} | |`);
  const share = (key: string, g: (r: Row) => boolean) => `${Math.round(100 * mean(pick(key).map((r) => Number(g(r)))))}%`;
  lines.push(`| Beat the rivals | ${PLAYERS.map((p) => share(p.key, (r) => r.edge > 0)).join(' | ')} | |`);
  lines.push(`| Fired | ${PLAYERS.map((p) => share(p.key, (r) => r.fired)).join(' | ')} | |`);
  lines.push(`| Fit in the last quarter | ${PLAYERS.map((p) => `${Math.round(100 * mean(pick(p.key).map((r) => r.built)))}%`).join(' | ')} | |`);
  const seeds = [...new Set(rows.map((r) => r.seed))];
  const at = (seed: number, key: string) => rows.find((r) => r.seed === seed && r.key === key)!.edge;
  const wins = Object.fromEntries(['mixed', ...PICKS].map((k) => [k, seeds.filter((x) => ['mixed', ...PICKS].every((o) => o === k || at(x, k) > at(x, o))).length]));
  lines.push('', `Best of the six on the same company: ${Object.entries(wins).map(([k, x]) => `${PLAYERS.find((p) => p.key === k)!.name} ${Math.round((100 * x) / seeds.length)}%`).join(', ')}.`);
  console.log(lines.join('\n'));
  if (arg('out', '')) writeFileSync(arg('out', ''), `${lines.join('\n')}\n`);
}
