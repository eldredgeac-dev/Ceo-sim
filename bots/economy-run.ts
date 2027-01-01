// How long the economy's phases last, and what a recession does to a company: `npm run economy [careers]`.
// Checked against history in BENCHMARKS.md, "The economy".
import { Rng } from '../engine/rng';
import { generateShockPath, nextEconomy, type Economy } from '../engine/macro';
import { newCareer } from '../game/career';
import { startNextQuarter } from '../game/session';
import { autopilot, deliberate, playOne } from './players';

const N = Number(process.argv[2] ?? 60);
const QUARTERS = 20;
const sorted = (x: number[]) => [...x].sort((a, b) => a - b);
const at = (x: number[], p: number) => sorted(x)[Math.min(x.length - 1, Math.floor(x.length * p))] ?? NaN;
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
const pc = (x: number) => `${(100 * x).toFixed(1)}%`;
const spread = (x: number[]) => `${pc(at(x, 0.1))} / ${pc(at(x, 0.5))} / ${pc(at(x, 0.9))}`;

// The cycle alone, over many ten-year careers.
const recessions: number[] = [];
const growths: number[] = [];
let inRecession = 0;
let total = 0;
const perCareer: number[] = [];
for (let seed = 1; seed <= 4000; seed++) {
  const w = generateShockPath(seed, 160, 1);
  let e: Economy = { regime: w.startRegime };
  let run = 0;
  let good = -1e9;
  let count = 0;
  w.shocks.forEach((x, q) => {
    const was = e.regime;
    e = nextEconomy(e, x.regimeDraw);
    total++;
    if (e.regime === 'recession') {
      inRecession++;
      if (was !== 'recession') {
        if (good > 0) growths.push(good);
        if (q < 40) count++;
        run = 0;
      }
      run++;
    } else {
      if (was === 'recession') {
        if (run) recessions.push(run);
        good = 0;
      }
      good++;
    }
  });
  perCareer.push(count);
}
console.log(`Recessions: ${mean(recessions).toFixed(1)} quarters on average, longest ${Math.max(...recessions)}; over 4 quarters ${pc(mean(recessions.map((x) => +(x > 4))))}, over 6 ${pc(mean(recessions.map((x) => +(x > 6))))}`);
console.log(`Growth between them: ${(mean(growths) / 4).toFixed(1)} years on average, p10/p50/p90 ${[0.1, 0.5, 0.9].map((p) => (at(growths, p) / 4).toFixed(1)).join(' / ')}`);
console.log(`Time in recession ${pc(inRecession / total)}. In a ten-year career: none ${pc(mean(perCareer.map((x) => +(x === 0))))}, one ${pc(mean(perCareer.map((x) => +(x === 1))))}, two or more ${pc(mean(perCareer.map((x) => +(x > 1))))}`);

// What one does to you, from the quarter before it to the worst quarter, up to three quarters after it ends.
for (const [name, player] of [['Careful', deliberate()], ['Autopilot', autopilot]] as const) {
  const hit: Record<string, number[]> = { sales: [], eps: [], price: [], rivals: [], back: [] };
  let loss = 0;
  let fired = 0;
  for (let i = 0; i < N; i++) {
    const seed = 52001 + i;
    let s = newCareer(seed);
    const rng = new Rng(seed);
    const rows: { r: string; sales: number; eps: number; price: number; rivals: number }[] = [];
    for (let q = 0; q < QUARTERS; q++) {
      s = playOne(s, player, rng);
      const x = s.records.at(-1)!;
      rows.push({ r: x.regime, sales: x.income.revenue, eps: x.point.adjustedEps, price: s.state.street.price * s.state.tsrUnits, rivals: mean(s.rivals.map((v) => v.state.street.price * v.state.tsrUnits)) });
      if (q < QUARTERS - 1) s = startNextQuarter(s);
    }
    if (s.board?.stage === 'fired') fired++;
    for (let q = 1; q < rows.length; q++) {
      if (rows[q]!.r !== 'recession' || rows[q - 1]!.r === 'recession') continue;
      let end = q;
      while (end < rows.length && rows[end]!.r === 'recession') end++;
      if (end + 3 > rows.length) continue;
      const before = rows[q - 1]!;
      const during = rows.slice(q, end + 3);
      const worst = (f: (x: (typeof rows)[number]) => number) => Math.min(...during.map(f)) / f(before) - 1;
      hit.sales!.push(worst((x) => x.sales));
      if (before.eps > 0.05) hit.eps!.push(Math.max(-3, worst((x) => x.eps)));
      hit.price!.push(worst((x) => x.price));
      hit.rivals!.push(worst((x) => x.rivals));
      if (during.some((x) => x.eps < 0)) loss++;
      const back = rows.slice(end).findIndex((x) => x.eps >= before.eps);
      hit.back!.push(back < 0 ? 9 : back);
    }
  }
  console.log(`\n${name}, ${hit.sales!.length} recessions in ${N} careers (p10 / p50 / p90)`);
  console.log(`  quarterly sales ${spread(hit.sales!)}\n  quarterly EPS ${spread(hit.eps!)}\n  your stock ${spread(hit.price!)}\n  rivals' stock ${spread(hit.rivals!)}`);
  console.log(`  a losing quarter in ${pc(loss / Math.max(1, hit.sales!.length))}; EPS back to its old level within a year of the end ${pc(mean(hit.back!.map((x) => +(x < 4))))}; fired ${fired} of ${N}`);
}
