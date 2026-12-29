/**
 * Does any one set of postures win wherever a career starts (design doc §4.1, §15)? Every set of
 * Maintain, Fix, Harvest and Invest across the three groups, held for a contract, at many seeded
 * companies in the same few economies with no luck. The best set should change with the company.
 */
import { cycleOf, originFor, PAR_QUARTERS } from '../game/origins';
import { forecast, newSession, setPosture, type Session } from '../game/session';
import { buAdvice, type Posture } from '../game/bu';
import { FIRST_CONTRACT, careerReturn, newCareer } from '../game/career';
import { setAutoStrategy, startNextQuarter } from '../game/session';
import type { StoryId } from '../data/stories';
import { Rng } from '../engine/rng';
import { playOne, type Player } from './players';

export const CHOICES: Posture[] = ['maintain', 'fix', 'harvest', 'invest'];
export const SETS: Posture[][] = CHOICES.flatMap((a) => CHOICES.flatMap((b) => CHOICES.map((c) => [a, b, c])));

export interface StartRead {
  seed: number;
  story: string;
  /** Points a year each set returns, in the order of SETS. */
  scores: number[];
  best: number;
  /** The set the review's advice gives on day one. */
  advised: number;
}

/** Points a year from holding `set` for one contract. */
export function setReturn(s: Session, set: Posture[], cycles: number): number {
  const chosen = s.state.config.units.reduce((x, u, i) => setPosture(x, u.id, set[i]!), s);
  const cards = chosen.cards.map((c) => ({ ...c, choice: 'pass' }));
  let log = 0;
  for (let i = 0; i < cycles; i++) forecast(chosen, cards, { quarters: PAR_QUARTERS, world: cycleOf(3, i), each: (r) => (log += Math.log(Math.max(0.01, 1 + r.totalReturn))) });
  return (400 * log) / cycles / PAR_QUARTERS;
}

export function readStart(seed: number, cycles = 1): StartRead {
  const start = originFor(seed);
  const s = newSession(seed, undefined, { start });
  const scores = SETS.map((set) => setReturn(s, set, cycles));
  const best = scores.indexOf(Math.max(...scores));
  const advised = SETS.findIndex((set) => set.every((p, i) => p === buAdvice(s, s.state.config.units[i]!.id).posture));
  return { seed, story: start.origin.story, scores, best, advised };
}

/** How often each set is the best one, most first, and the best "one plan everywhere" by average return. */
export function setTable(reads: StartRead[]): { wins: { set: string; share: number }[]; always: { set: string; mean: number }; best: number; advised: number } {
  const name = (i: number) => SETS[i]!.join('/');
  const count = new Map<number, number>();
  for (const r of reads) count.set(r.best, (count.get(r.best) ?? 0) + 1);
  const mean = (f: (r: StartRead) => number) => reads.reduce((a, r) => a + f(r), 0) / reads.length;
  const plans = SETS.map((_, i) => mean((r) => r.scores[i]!));
  const top = plans.indexOf(Math.max(...plans));
  return {
    wins: [...count].sort((a, b) => b[1] - a[1]).map(([i, n]) => ({ set: name(i), share: n / reads.length })),
    always: { set: name(top), mean: plans[top]! },
    best: mean((r) => r.scores[r.best]!),
    advised: mean((r) => r.scores[r.advised] ?? NaN),
  };
}

// ------------------------------------------------------------------ whole first contracts

export interface ContractResult {
  seed: number;
  story: StoryId | 'classic';
  /** Points a year against the rivals over the first contract, and the same with the company's own head start or handicap taken off. */
  raw: number;
  edge: number;
  par: number;
  /** The return itself, points a year. */
  total: number;
  confidence: number;
  warned: boolean;
  /** Let go before the contract was up. */
  fired: boolean;
}

/** Play the first contract of a career. A firing is noted, and the game plays on, so returns stay comparable. */
export function playContract(seed: number, p: Player, begin = newCareer(seed)): ContractResult {
  const rng = new Rng(seed * 7919 + 101);
  let s = p.autoStrategy === undefined ? begin : setAutoStrategy(begin, p.autoStrategy);
  let warned = false;
  while (true) {
    s = playOne(s, p, rng);
    warned ||= s.board!.stage !== 'fine';
    if (s.quarter >= FIRST_CONTRACT) break;
    s = startNextQuarter(s);
  }
  const r = careerReturn(s);
  return { seed, story: begin.start?.origin?.story ?? 'classic', total: 100 * (Math.exp(s.records.reduce((x, q) => x + Math.log(Math.max(0.01, 1 + q.totalReturn)), 0) / (s.records.length / 4)) - 1), raw: r.edge + r.allowed, edge: r.edge, par: r.allowed, confidence: s.board!.confidence, warned, fired: s.board!.stage === 'fired' };
}
