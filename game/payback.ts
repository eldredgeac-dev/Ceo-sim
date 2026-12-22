/**
 * What a strategic program should earn back, and what it has. The forecast plays the rest of the tenure
 * with and without the program, no surprises, at the payoff its owner expects and if it clears its
 * gate. The record comes from the choice ledger (the game replayed without the program).
 */
import { zeroShocks } from '../engine/macro';
import { playQuarter } from '../engine/sim';
import { bookNow, withPostures } from './bu';
import type { Fx } from './fx';
import { applyInitiatives, initiativeDef, repeatFactor, timesDone, type Initiative } from './initiatives';
import { epsOf } from './ledger';
import { ENGINE, STREET, TENURE_QUARTERS, autopilotDecisions, type Session } from './session';

export interface ProgramCase {
  /** Quarter its EPS effect, added up, turns positive for good; null if not within your tenure. */
  payback: number | null;
  /** Adjusted EPS added by the end of your tenure, costs included. */
  total: number;
  /** Adjusted EPS it adds in the last four quarters of your tenure. */
  lastYear: number;
}

/** The first index from which a running total stays above zero, or null. */
export function paidBackAt(effects: number[]): number | null {
  let sum = 0;
  let at: number | null = null;
  effects.forEach((x, i) => {
    sum += x;
    if (sum <= 1e-9) at = null;
    else at ??= i;
  });
  return at;
}

/** The plan for a program started now. `payoff` is its owner's expected multiple of the plan. */
export function programCase(s: Session, defId: string, unitId?: string, payoff = 1): ProgramCase {
  const def = initiativeDef(defId);
  const program: Initiative = { id: 'case', defId, start: s.quarter, scale: 1, status: 'running', roll: 1, luck: payoff, log: [], repeat: timesDone(s.initiatives, defId, unitId), ...(unitId ? { unitId } : {}) };
  const policy = withPostures(s.policy, bookNow(s));
  const run = (on: boolean) => {
    let state = s.state;
    const eps: number[] = [];
    for (let q = s.quarter; q < TENURE_QUARTERS; q++) {
      const d = autopilotDecisions(state, policy);
      const fx: Fx = { s: { ...s, state, quarter: q }, d, policy, preview: true, later: [], rivals: [], flags: {}, news: [], wf: {} };
      if (on) applyInitiatives(fx, [q - s.quarter >= def.duration ? { ...program, status: 'done' } : program]);
      const out = playQuarter(state, d, zeroShocks(state.units.length), ENGINE, STREET);
      eps.push(out.record.income.adjustedEps);
      state = out.state;
    }
    return eps;
  };
  const without = run(false);
  const effects = run(true).map((x, i) => x - without[i]!);
  const at = paidBackAt(effects);
  const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
  return { payback: at === null ? null : s.quarter + at, total: sum(effects), lastYear: sum(effects.slice(-4)) };
}

/** What a program you ran has added to EPS so far, and the quarter it paid back, from the ledger. */
export function programToDate(s: Session, id: string): { eps: number; paidBack: number | null } | null {
  const item = s.ledger?.items.find((x) => x.id === id);
  if (!item?.effects.length) return null;
  const effects = item.effects.map(epsOf);
  const at = paidBackAt(effects);
  return { eps: effects.reduce((a, x) => a + x, 0), paidBack: at === null ? null : item.quarter + at };
}

/** How much a repeat of this program still finds here, as a share of the first time (1 = never done). */
export const repeatShare = (s: Session, defId: string, unitId?: string) => repeatFactor(timesDone(s.initiatives, defId, unitId));
