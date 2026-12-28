/**
 * What each group president says about their own unit (design doc §9.2): its sales next quarter, as a range,
 * and how their past forecasts turned out. Tight from a strong one, wide and bent by their traits from a
 * weak one, like an executive's.
 */
import { operateQuarter } from '../engine/accounting';
import { zeroShocks } from '../engine/macro';
import type { CompanyState, Decisions } from '../engine/types';
import { normalOf } from './execs';
import { traitPull, leanOf, skillOf } from './reads';
import type { President } from './presidents';
import { ENGINE, resolveCards, type Session } from './session';

export interface UnitForecast {
  unitId: string;
  id: string;
  name: string;
  lo: number;
  mid: number;
  hi: number;
  actual: number;
  hit: boolean;
}

/** What luck alone moves a unit's sales in a quarter, and what a weak president adds (s.d., as a share). */
const LUCK = 0.022;
const ERROR = 0.07;

function read(s: Session, p: President, plan: number): { lo: number; mid: number; hi: number } {
  const err = ERROR * skillOf(p);
  const mid = plan * (1 + leanOf(p) * traitPull(p) * ERROR + err * normalOf(`${s.seed}|uf|${s.quarter}|${p.unitId}|${p.id}`));
  const half = 1.28 * plan * Math.hypot(LUCK, err);
  return { lo: mid - half, mid, hi: mid + half };
}

const planned = (s: Session, d: Decisions): Record<string, number> => {
  const out = operateQuarter(s.state, d, zeroShocks(s.state.units.length), ENGINE);
  return Object.fromEntries(out.units.map((u) => [u.id, u.quarterlyRevenue]));
};

/** Every president's forecast for the quarter just played, against what happened. */
export function presidentForecasts(s: Session, d: Decisions, after: CompanyState): UnitForecast[] {
  const plan = planned(s, d);
  return Object.values(s.team.presidents ?? {}).flatMap((p) => {
    const actual = after.units.find((u) => u.id === p.unitId && !u.gone)?.quarterlyRevenue;
    if (!actual || !plan[p.unitId]) return [];
    const r = read(s, p, plan[p.unitId]!);
    return [{ unitId: p.unitId, id: p.id, name: p.name, ...r, actual, hit: actual >= r.lo && actual <= r.hi }];
  });
}

/** What a president expects their unit to sell this quarter, on the decisions as they stand. */
const cache = new WeakMap<Session, Record<string, number>>();
export function unitOutlook(s: Session, p: President): { lo: number; mid: number; hi: number } | null {
  let plan = cache.get(s);
  if (!plan) cache.set(s, (plan = planned(s, resolveCards(s, s.cards, true).decisions)));
  return plan[p.unitId] ? read(s, p, plan[p.unitId]!) : null;
}

/** A president's record: forecasts inside the range. */
export function unitRecord(s: Pick<Session, 'history'>, id: string): { n: number; hits: number } {
  const all = s.history.flatMap((h) => h.unitForecasts ?? []).filter((f) => f.id === id);
  return { n: all.length, hits: all.filter((f) => f.hit).length };
}
