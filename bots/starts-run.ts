/**
 * How the companies a career can start at play out (design doc §4.1): npm run starts [-- --each 40].
 * Prints how often each set of postures is the best one, then how careful play and autopilot do on every story over the first contract.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { STORIES } from '../data/stories';
import { originFor } from '../game/origins';
import { playContract, readStart, setTable, type ContractResult, type StartRead } from './starts';
import { autopilot, deliberate } from './players';

const arg = (name: string, d: string) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1]! : d);
const each = Number(arg('each', '40'));
interface Part {
  reads: StartRead[];
  careful: ContractResult[];
  auto: ContractResult[];
}

/** The same number of starts for every story, dealt from one list of seeds. */
function seedsByStory(): number[] {
  const left = new Map(STORIES.map((s) => [s.id, each]));
  const out: number[] = [];
  for (let seed = 20001; out.length < each * STORIES.length; seed++) {
    const { story } = originFor(seed).origin;
    if (!left.get(story)) continue;
    left.set(story, left.get(story)! - 1);
    out.push(seed);
  }
  return out;
}

if (process.argv.includes('--part')) {
  const seeds = arg('part', '').split(',').map(Number);
  const part: Part = { reads: seeds.filter((_, i) => i % 2 === 0).map((s) => readStart(s)), careful: seeds.map((s) => playContract(s, deliberate())), auto: seeds.map((s) => playContract(s, autopilot)) };
  process.send!(part, () => process.exit(0));
} else {
  const all = seedsByStory();
  const n = availableParallelism();
  const parts = await Promise.all(
    Array.from({ length: n }, (_, i) =>
      new Promise<Part>((ok, fail) => {
        const child = fork(fileURLToPath(import.meta.url), ['--part', all.filter((_, k) => k % n === i).join(',')]);
        let got = false;
        child.on('message', (m) => { got = true; ok(m as Part); });
        child.on('exit', (code) => { if (!got) fail(new Error(`Worker exited with ${code}`)); });
      }),
    ),
  );
  const t = setTable(parts.flatMap((p) => p.reads));
  console.log(`Best set of postures, ${parts.reduce((a, p) => a + p.reads.length, 0)} starts (Industrial/Electronics/Consumer): ${t.wins.slice(0, 4).map((w) => `${w.set} ${Math.round(100 * w.share)}%`).join(', ')}`);
  console.log(`Points a year: the right set each time ${t.best.toFixed(1)}, the team's advice ${t.advised.toFixed(1)}, the best single plan (${t.always.set}) ${t.always.mean.toFixed(1)}\n`);
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const row = (name: string, fits: (r: ContractResult) => boolean) => {
    const [c, a] = [parts.flatMap((p) => p.careful).filter(fits), parts.flatMap((p) => p.auto).filter(fits)];
    const f = (x: number) => x.toFixed(1);
    const share = (rs: ContractResult[]) => `${Math.round(100 * mean(rs.map((r) => Number(r.fired))))}%`;
    console.log(`| ${name} | ${f(mean(c.map((r) => r.raw)))} | ${f(mean(c.map((r) => r.par)))} | ${f(mean(c.map((r) => r.edge)))} | ${share(c)} | ${f(mean(a.map((r) => r.edge)))} | ${share(a)} |`);
  };
  console.log('| Story | Careful: edge over rivals | Of that, the company | Careful: judged edge | Fired | Autopilot: judged edge | Fired |\n|---|---|---|---|---|---|---|');
  for (const s of STORIES) row(s.name, (r) => r.story === s.id);
  row('All', () => true);
  // Is it the player or the company? The same companies, both players.
  const [c, a] = [parts.flatMap((p) => p.careful), parts.flatMap((p) => p.auto)];
  const other = new Map(a.map((r) => [r.seed, r]));
  /** How alike the two players' results are on the same companies: 1 = the company decides everything. */
  const alike = (f: (r: ContractResult) => number) => {
    const pairs = c.map((r) => [f(r), f(other.get(r.seed)!)] as const);
    const [mc, ma] = [mean(pairs.map((p) => p[0])), mean(pairs.map((p) => p[1]))];
    const cov = (i: 0 | 1, j: 0 | 1) => mean(pairs.map((p) => (p[i] - (i ? ma : mc)) * (p[j] - (j ? ma : mc))));
    return (cov(0, 1) / Math.sqrt(cov(0, 0) * cov(1, 1))).toFixed(2);
  };
  const high = (rs: ContractResult[]) => `${Math.round(100 * mean(rs.map((r) => Number(r.confidence >= 95))))}%`;
  console.log(`\nCorrelation of careful play's and autopilot's edges over the rivals: ${alike((r) => r.raw)}, and of their returns, market swings and all: ${alike((r) => r.total)}. Confidence of 95 or more at the end: ${high(c)} and ${high(a)}.`);
}
