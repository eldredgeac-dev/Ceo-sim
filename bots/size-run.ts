/**
 * Whole careers from each starting size (design doc §4.4). A small company should be a different game, not an easy big score.
 *   node tools/fast.mjs bots/size-run.ts [careers] [small,mid,large] [players, 0 to 7] [first seed]
 */
import { thinkCard } from './cards';
import { salesOf, type Size } from '../game/size';
import { autopilot, buyOnRead, deliberate, playCareer, random, type Mover, type Player } from './players';

const games = Number(process.argv[2] ?? 20);
const sizes = (process.argv[3] ?? 'small,mid,large').split(',') as Size[];
const BASE = Number(process.argv[5] ?? 3000);
const only = process.argv[4]?.split(',').map(Number);
const plain = (name: string, more: Partial<Player> = {}): Player => ({ ...deliberate({ name }), ...more });
const sells: Player['card'] = (s, id, options, rng) => {
  const c = s.cards.find((x) => x.id === id)!;
  return c.camp && options.includes('accept') ? 'accept' : deliberate({ name: '' }).card(s, id, options, rng);
};
const PLAYERS: [Player, Mover][] = [
  [plain('Thinks it through, and stays'), 'stay'],
  [plain('Thinks it through, takes every better job'), 'move'],
  [plain('Thinks it through, buys at a fair price'), 'stay'],
  [plain('Sells the company when it can', { card: sells }), 'stay'],
  [autopilot, 'stay'],
  [random, 'stay'],
  // The same careful player, but for the cards: what thinking about them is worth.
  [plain('Careful, but guesses the cards', { card: random.card }), 'stay'],
  [plain('Careful, and reads the whole card', { card: (s, id) => thinkCard(s, s.cards.find((c) => c.id === id)!) }), 'stay'],
];
PLAYERS[2]![0].deal = buyOnRead;
const avg = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
const at = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;
for (const size of sizes)
  for (const [i, [p, mover]] of PLAYERS.entries()) {
    if (only && !only.includes(i)) continue;
    const rows = Array.from({ length: games }, (_, g) => {
      let [first, last, steps, decisions, n] = [0, 0, 0, 0, 0];
      const r = playCareer(BASE + g, p, mover, size, (s) => {
        if (!s.start) return;
        const sales = salesOf(s.state);
        if (!first) first = sales;
        last = sales;
        steps = s.steps ?? 5;
        n++;
        decisions += s.cards.length;
        const off = s.records.at(-1)!.balance;
        if (!Number.isFinite(s.state.street.price) || !Number.isFinite(off.debt)) throw new Error(`${size}, seed ${BASE + g}: numbers broke in quarter ${s.quarter}`);
      });
      return { ...r, first, last, steps, cards: decisions / Math.max(1, n) };
    });
    const k = (f: (r: (typeof rows)[number]) => number) => rows.map(f);
    console.log(
      JSON.stringify({
        size, name: p.name + (mover === 'move' ? ' *' : ''), score: +avg(k((r) => r.score)).toFixed(1), p10: at(k((r) => r.score), 0.1), p90: at(k((r) => r.score), 0.9), edge: +avg(k((r) => r.edge)).toFixed(1), fired: +avg(k((r) => r.fired)).toFixed(2), jobs: +avg(k((r) => r.jobs)).toFixed(2), sold: rows.filter((r) => r.view.jobs.some((j) => j.end === 'sold')).length, from: Math.round(avg(k((r) => r.first))), to: Math.round(avg(k((r) => r.last))), steps: +avg(k((r) => r.steps)).toFixed(1), cards: +avg(k((r) => r.cards)).toFixed(2),
      }),
    );
  }
