/**
 * How obvious each card's answer is, and how often the team is right: npm run cards [-- --seeds 48].
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ALL_KINDS, samples, type Sample } from './cards';

const arg = (name: string, d: string) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1]! : d);
const QUARTERS = [1, 4, 6, 9, 12, 15, 18, 21];
const kinds = arg('kinds', '') ? arg('kinds', '').split(',') : ALL_KINDS;

if (process.argv.includes('--part')) {
  const rows = arg('part', '').split(',').map(Number).flatMap((seed) => samples(seed, kinds, QUARTERS));
  process.send!(rows, () => process.exit(0));
} else {
  const from = Number(arg('from', '501'));
  const all = Array.from({ length: Number(arg('seeds', '48')) }, (_, i) => from + i);
  const n = availableParallelism();
  const rows = (await Promise.all(
    Array.from({ length: n }, (_, i) => new Promise<Sample[]>((ok, fail) => {
      const child = fork(fileURLToPath(import.meta.url), ['--part', all.filter((_, k) => k % n === i).join(','), '--kinds', kinds.join(',')]);
      let got = false;
      child.on('message', (m) => { got = true; ok(m as Sample[]); });
      child.on('exit', (code) => { if (!got) fail(new Error(`Worker exited with ${code}`)); });
    })),
  )).flat();
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
  const pc = (x: number) => `${Math.round(100 * x)}%`;
  const lines: string[] = [];
  const say = (x: string) => { lines.push(x); console.log(x); };
  const share = (xs: Sample[], f: (x: Sample) => boolean) => mean(xs.map((x) => Number(f(x))));
  const table = kinds.map((kind) => {
    const xs = rows.filter((r) => r.kind === kind);
    const ids = [...new Set(xs.flatMap((x) => Object.keys(x.v)))];
    const by = ids.map((id) => {
      const vs = xs.filter((x) => id in x.v).map((x) => 100 * x.v[id]!);
      const m = mean(vs);
      return { id, best: share(xs, (x) => x.best === id), m, sd: Math.sqrt(mean(vs.map((v) => (v - m) ** 2))) };
    }).sort((a, b) => b.best - a.best);
    return { kind, n: xs.length, by, top: by[0]?.best ?? 0, team: share(xs, (x) => x.team === x.best), careful: share(xs, (x) => x.careful === x.best), thinker: share(xs, (x) => x.thinker === x.best), regret: 100 * mean(xs.map((x) => x.regret)), gap: 100 * mean(xs.map((x) => { const v = Object.values(x.v).sort((a, b) => b - a); return v[0]! - v[1]!; })) };
  }).sort((a, b) => b.top - a.top);
  say(`${rows.length} cards at ${all.length} companies. Value is a share in three years, in % against passing: mean (spread).`);
  say('| Card | Seen | Top answer | How often each answer is best, and its value | Team right | Careful right | Lead over the next best |');
  say('|---|---|---|---|---|---|---|');
  for (const t of table) say(`| ${t.kind} | ${t.n} | ${pc(t.top)} | ${t.by.map((b) => `${b.id} ${pc(b.best)} ${b.id === 'pass' ? '' : `${b.m.toFixed(2)} (${b.sd.toFixed(2)})`}`).join('; ')} | ${pc(t.team)} | ${pc(t.careful)} | ${t.gap.toFixed(2)} |`);
  const seen = table.filter((t) => t.n >= 10);
  const overall = (f: (t: (typeof table)[number]) => number) => mean(seen.map(f));
  say(`\nAcross ${seen.length} cards: the most common best answer is best ${pc(overall((t) => t.top))} of the time; the team is right ${pc(overall((t) => t.team))}, a careful reader of the numbers ${pc(overall((t) => t.careful))}, a guess ${pc(mean(rows.map((r) => 1 / Object.keys(r.v).length)))}.`);
  // In value: how much of what the best answer adds over an average one each player gets.
  const of = (x: Sample, pick: string) => { const v = Object.values(x.v); const m = mean(v); return [x.v[pick]! - m, Math.max(...v) - m] as const; };
  const got = (pick: (x: Sample) => string) => { const ps = rows.filter((r) => seen.some((t) => t.kind === r.kind)).map((x) => of(x, pick(x))); return ps.reduce((a, [g]) => a + g, 0) / ps.reduce((a, [, b]) => a + b, 0); };
  say(`Reading the whole card, with the facts the lead leaves out: right ${pc(overall((t) => t.thinker))} of the time.`);
  say(`Of the value the best answer adds over a guess: the team gets ${pc(got((x) => x.team))}, a careful reader of the numbers ${pc(got((x) => x.careful))}, someone who reads the whole card ${pc(got((x) => x.thinker))}.`);
  say(`Still obvious (one answer best more than 75% of the time): ${seen.filter((t) => t.top > 0.75).map((t) => `${t.kind} (${pc(t.top)})`).join(', ') || 'none'}.`);
  const both = rows.filter((r) => r.second !== undefined);
  say(`Lead and second adviser agree on ${pc(share(both, (r) => r.lead === r.second))} of cards.`);
  if (arg('out', '')) writeFileSync(arg('out', ''), lines.join('\n') + '\n');
}
