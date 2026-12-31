/**
 * Activists and bids across many careers (design doc §10): how often they come, and how each answer does.
 * Every campaign a careful player meets is replayed once for each answer, from the same quarter to the end of
 * the career, so the answers are compared on the same company with the same luck.
 *
 *   npm run campaigns -- [careers] [first seed]
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { Rng } from '../engine/rng';
import { careerMoment, careerReturn, careerView, finishCareer, newCareer, retire, stay, takeJob } from '../game/career';
import { exposure } from '../game/exposure';
import { lengthOf, setAutoStrategy, startNextQuarter, type Session } from '../game/session';
import { autopilot, deliberate, playOne, type Player } from './players';

/** An answer held through one campaign. Null: leave it to the player. */
type Rule = (step: string, s: Session, cardId: string) => string | null;
export const ANSWERS: Record<'activist' | 'bid', Record<string, Rule>> = {
  activist: {
    'Always settle': (t) => (t === 'vote' ? 'deal' : 'settle'),
    'Always offer part': (t) => (t === 'vote' ? 'rally' : 'part'),
    'Always fight': (t) => (t === 'vote' ? 'rally' : 'fight'),
    'Never answer': () => 'pass',
    'Judge each one': () => null,
  },
  bid: {
    'Always sell': () => 'accept',
    'Ask for more, then sell': (t) => (t === 'offer' ? 'negotiate' : 'accept'),
    'Find another, then sell': (t) => (t === 'offer' ? 'knight' : 'accept'),
    'Always say no': (t) => (t === 'vote' ? 'rally' : 'pass'),
    'Judge each one': () => null,
  },
};

const CAREFUL = deliberate();
function withRule(rule: Rule | null, only: string | null): Player {
  return {
    ...CAREFUL,
    card: (s, id, options, rng) => {
      const c = s.cards.find((x) => x.id === id)!;
      const say = rule && c.camp && `${s.career!.jobs.length}|${c.camp.id}` === only ? rule(c.camp.step, s, id) : null;
      return say && (say === 'pass' || options.includes(say)) ? say : CAREFUL.card(s, id, options, rng);
    },
  };
}

interface Seen {
  seed: number;
  side: 'activist' | 'bid';
  who: string;
  score: number;
  at: Session;
  only: string;
}
interface End {
  score: number;
  edge: number;
  fired: number;
  years: number;
}
const endOf = (s: Session): End => ({ score: careerView(s).score, edge: careerReturn(s).edge, fired: s.career!.fired, years: careerReturn(s).quarters / 4 });

/** Play a career from wherever it is to its end. */
function playOut(s0: Session, p: Player, watch?: (s: Session) => void, ended?: (s: Session) => void): Session {
  let s = s0;
  while (s.phase !== 'ended') {
    watch?.(s);
    s = playOne(s, p, new Rng(s.seed * 7919 + s.quarter));
    ended?.(s);
    if (s.quarter >= lengthOf(s)) return finishCareer(s);
    const m = careerMoment(s);
    const out = m?.due && !m.board.renews;
    s = out ? (m!.offers.length ? takeJob(s, m!.offers[0]!.rivalId) : retire(s)) : m ? stay(s) : startNextQuarter(s);
  }
  return s;
}

export interface Row {
  seed: number;
  /** Campaigns met in the careful career, and in one left alone. */
  careful: End & { camps: { side: string; who: string; end?: string }[]; exposed: number };
  auto: End & { camps: { side: string; who: string; end?: string }[]; exposed: number };
  forks: { side: 'activist' | 'bid'; who: string; exposed: number; ends: Record<string, End & { camp?: string }> }[];
}

function follow(seed: number, p: Player): { end: End; seen: Seen[]; camps: { side: string; who: string; end?: string }[]; exposed: number } {
  const seen: Seen[] = [];
  const camps: { side: string; who: string; end?: string }[] = [];
  let sum = 0;
  let n = 0;
  const watch = (s: Session) => {
    sum += exposure(s).score;
    n++;
    const c = s.cards.find((x) => x.camp)?.camp;
    if (c && c.since === s.quarter) {
      camps.push({ side: c.side, who: c.who });
      seen.push({ seed, side: c.side, who: c.who, score: exposure(s).score, at: s, only: `${s.career!.jobs.length}|${c.id}` });
    }
  };
  const ended = (s: Session) => {
    if (s.campNews?.end && s.campNews.quarter === s.quarter - 1) camps.at(-1)!.end = s.campNews.end;
    else if (s.camp && s.board!.stage === 'fired') camps.at(-1)!.end = 'fired first';
  };
  let s = newCareer(seed);
  if (p.autoStrategy !== undefined) s = setAutoStrategy(s, p.autoStrategy);
  s = playOut(s, p, watch, ended);
  return { end: endOf(s), seen, camps, exposed: sum / n };
}

export function rowFor(seed: number): Row {
  const a = follow(seed, CAREFUL);
  const b = follow(seed, autopilot);
  const forks = a.seen.map((x) => ({ side: x.side, who: x.who, exposed: x.score, ends: Object.fromEntries(Object.entries(ANSWERS[x.side]).map(([name, rule]) => [name, name === 'Judge each one' ? a.end : endOf(playOut(x.at, withRule(rule, x.only)))])) }));
  return { seed, careful: { ...a.end, camps: a.camps, exposed: a.exposed }, auto: { ...b.end, camps: b.camps, exposed: b.exposed }, forks };
}

// ------------------------------------------------------------------ the report

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
const f = (x: number, d = 1) => x.toFixed(d);

export function reportText(rows: Row[]): string {
  const out: string[] = [];
  const who = (name: string, pick: (r: Row) => Row['careful']) => {
    const xs = rows.map(pick);
    const camps = xs.map((x) => x.camps.length);
    const share = (test: (n: number) => boolean) => `${Math.round((100 * camps.filter(test).length) / xs.length)}%`;
    const perTen = (10 * camps.reduce((a, x) => a + x, 0)) / xs.reduce((a, x) => a + x.years, 0);
    out.push(`${name}: ${f(perTen, 2)} campaigns per ten years (none ${share((n) => n === 0)}, one ${share((n) => n === 1)}, two ${share((n) => n === 2)}, more ${share((n) => n > 2)}); bids ${xs.flatMap((x) => x.camps).filter((c) => c.side === 'bid').length} of ${xs.flatMap((x) => x.camps).length}; exposure ${f(mean(xs.map((x) => x.exposed)))}; career score ${f(mean(xs.map((x) => x.score)))}; edge ${f(mean(xs.map((x) => x.edge)), 2)}; fired ${f(mean(xs.map((x) => x.fired)), 2)} times a career`);
    for (const side of ['activist', 'bid']) {
      const ends: Record<string, number> = {};
      for (const c of xs.flatMap((x) => x.camps).filter((c) => c.side === side)) ends[c.end ?? 'open'] = (ends[c.end ?? 'open'] ?? 0) + 1;
      out.push(`  how ${side === 'bid' ? 'bids' : 'activists'} ended: ${Object.entries(ends).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    }
  };
  who('Careful', (r) => r.careful);
  who('Autopilot', (r) => r.auto);
  // Careers sorted by how they went: the well run ones should meet fewer.
  const by = [...rows.flatMap((r) => [r.careful, r.auto])].sort((a, b) => a.exposed - b.exposed);
  const third = Math.floor(by.length / 3);
  const rate = (xs: typeof by) => f((10 * xs.reduce((a, x) => a + x.camps.length, 0)) / xs.reduce((a, x) => a + x.years, 0), 2);
  out.push(`Campaigns per ten years by exposure: least exposed third ${rate(by.slice(0, third))}, middle ${rate(by.slice(third, -third))}, most ${rate(by.slice(-third))}`);
  for (const side of ['activist', 'bid'] as const) {
    const forks = rows.flatMap((r) => r.forks).filter((x) => x.side === side);
    out.push(`\n${side === 'activist' ? 'Activists' : 'Bids'}, ${forks.length} met by careful play, each answered every way:`);
    if (!forks.length) continue;
    for (const name of Object.keys(ANSWERS[side])) {
      const d = forks.map((x) => x.ends[name]!);
      const best = forks.filter((x) => x.ends[name]!.score >= Math.max(...Object.entries(x.ends).filter(([k]) => k !== 'Judge each one').map(([, e]) => e.score))).length;
      const vs = forks.map((x) => x.ends[name]!.score - x.ends['Judge each one']!.score);
      const sd = Math.sqrt(mean(vs.map((x) => (x - mean(vs)) ** 2)) / vs.length);
      out.push(`  ${name.padEnd(26)} score ${f(mean(d.map((e) => e.score)))} (${mean(vs) >= 0 ? '+' : ''}${f(mean(vs))} ± ${f(sd)} against judging)  edge ${f(mean(d.map((e) => e.edge)), 2)}  fired ${f(mean(d.map((e) => e.fired)), 2)}  best or tied ${Math.round((100 * best) / forks.length)}%`);
    }
  }
  return out.join('\n');
}

const [, file, ...args] = process.argv;
if (file?.endsWith('campaign-run.ts')) {
  if (args[0] === 'part') {
    for (let i = Number(args[1]); i < Number(args[2]); i += Number(args[3])) console.log(JSON.stringify(rowFor(i)));
  } else {
    const n = Number(args[0] ?? 60);
    const from = Number(args[1] ?? 1);
    const k = Math.max(1, Math.min(4, cpus().length));
    const parts = await Promise.all(
      Array.from({ length: k }, (_, i) =>
        new Promise<Row[]>((done, fail) => {
          const p = spawn('npx', ['tsx', file, 'part', String(from + i), String(from + n), String(k)], { stdio: ['ignore', 'pipe', 'inherit'] });
          let text = '';
          p.stdout.on('data', (x) => (text += x));
          p.on('close', (code) => (code ? fail(new Error(`part ${i} failed`)) : done(text.trim().split('\n').filter(Boolean).map((x) => JSON.parse(x) as Row))));
        }),
      ),
    );
    console.log(`${n} careers from seed ${from}\n${reportText(parts.flat())}`);
  }
}
