/**
 * The choice ledger: what every decision of the tenure has done to each quarter's results so far.
 * Each choice is measured like "Your decisions at work" (recap.ts), by replaying the seeded game
 * without it. Two more replays split the rest: the company with every choice taken back, and the same
 * with none of its own luck, which leaves only the market and the economy. So any change in EPS is
 * the market, plus luck, plus your choices, and the parts add up exactly.
 *
 * EPS here is adjusted EPS, the number the Street quotes and prices.
 */
import { dayFrom } from './investorday';
import { epsBridge, grossProfit, operatingProfit, revenueBridge, type EpsBarId } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { cashChange, causeText, draftedBy, measure, playLogged, stockCause, quarterTargets, recapTargets, strategyTargets, type Mutation, type RecapItem, type Target } from './recap';
import { initiativeTitle } from './initiatives';
import type { Kpi } from './kpis';
import { programRead } from './forecasts';
import { programCase, type ProgramCase } from './payback';
import { ventureCase } from './launch';
import { isVenture } from './ventures';
import { ROLE_INFO } from './execs';
import { postureDef } from './bu';
import { shareValue, type TenureEffect } from './review';
import { lengthOf } from './length';
import { COMPANY, dayOne, startNextQuarter, type QuarterLog, type Session } from './session';

/** The ways a choice reaches EPS, in the order of the growth bridges. */
export const PARTS: EpsBarId[] = ['volume', 'acquisitions', 'price', 'grossMargin', 'sga', 'rd', 'interest', 'tax', 'shares', 'oneTime'];

/** One quarter's effect: EPS by part ($ a share), then dollars ($M): revenue, its volume, price and acquired parts, gross profit and operating profit. */
export type Effect = number[];
const DOLLARS = ['revenue', 'volumeRevenue', 'priceRevenue', 'acquiredRevenue', 'grossProfit', 'operatingProfit'] as const;
export type DollarKey = (typeof DOLLARS)[number];
export const EFFECT_SIZE = PARTS.length + DOLLARS.length;
export const partOf = (e: Effect, id: EpsBarId): number => e[PARTS.indexOf(id)]!;
export const dollarsOf = (e: Effect, k: DollarKey): number => e[PARTS.length + DOLLARS.indexOf(k)]!;
/** The whole EPS effect. */
export const epsOf = (e: Effect): number => e.slice(0, PARTS.length).reduce((a, x) => a + x, 0);
export const noEffect = (): Effect => Array.from({ length: EFFECT_SIZE }, () => 0);
export const plus = (a: Effect, b: Effect, sign = 1): Effect => a.map((x, i) => x + sign * b[i]!);

export { grossProfit, operatingProfit };

/** From one quarter's results to another's: EPS by part, and the dollars. */
export function effectBetween(from: PeriodPoint, to: PeriodPoint): Effect {
  const bars = epsBridge(from, to, 'adjusted').bars;
  const rev = revenueBridge(from, to);
  return [...PARTS.map((id) => bars.find((b) => b.id === id)!.value), to.revenue - from.revenue, rev.volume, rev.price, rev.acquisitions, grossProfit(to) - grossProfit(from), operatingProfit(to) - operatingProfit(from)];
}

export interface LedgerItem {
  id: string;
  /** Quarter the choice was made (0-based). */
  quarter: number;
  kind: RecapItem['kind'];
  title: string;
  /** An exec's call on autopilot (their title), not yours. */
  by?: string;
  unitId?: string;
  status?: string;
  /** Its effect on each quarter from `quarter` on: actual results less the replay without it. */
  effects: Effect[];
}

export interface Ledger {
  /** Quarters measured. */
  quarters: number;
  items: LedgerItem[];
  /** The company on its default plan with none of its own luck, each quarter. */
  world: PeriodPoint[];
  /** What the company's own luck did to that, each quarter. */
  luck: Effect[];
  /** What all your choices did together, each quarter. */
  choices: Effect[];
  /** The latest quarter of the company with every choice taken back: what "your effect" is measured against (missing in older saves). */
  base?: { point: PeriodPoint; kpi: Kpi; cash?: number };
}

/** EPS a quarter ($) that keeps an older choice on the decisions screen. */
const OLD_BUT_STRONG = 0.015;

/** Every choice worth a bar: initiatives, unit postures, the team as a whole, and each quarter's cards, plans, guides and calls. */
export function ledgerTargets(s: Session): Target[] {
  const out: Target[] = s.initiatives.map((a) => ({
    id: a.id,
    quarter: a.start,
    kind: 'initiative',
    title: initiativeTitle(a),
    status: a.status,
    m: { initiativeId: a.id },
    ...(a.by ? { by: ROLE_INFO[a.by].title } : {}),
    ...(a.unitId ? { unitId: a.unitId } : {}),
  }));
  // Each posture a unit was put on, for as long as it lasted.
  for (const u of s.state.config.units) {
    const reviews = s.history.flatMap((log) => (log.postures?.[u.id] ? [{ quarter: log.quarter, posture: log.postures[u.id]! }] : []));
    const changes = reviews.filter((r, i) => r.posture !== reviews[i - 1]?.posture);
    changes.forEach(({ quarter, posture }, i) => {
      if (posture === 'maintain' || posture === 'exit') return;
      const to = changes[i + 1]?.quarter;
      out.push({ id: `bu-${u.id}-${quarter}`, quarter, kind: 'bu', title: `${u.short}: ${postureDef(posture).label} posture`, unitId: u.id, m: { buUnit: u.id, from: quarter, ...(to !== undefined ? { to } : {}) }, ...draftedBy(s.history.find((h) => h.quarter === quarter), u.id) });
    });
  }
  out.push(...strategyTargets(s.history).map(({ to: _to, ...t }) => t));
  // Hires, pay and what the team does to the business belong together: one bar for the team.
  out.push({ id: 'team-effect', quarter: 0, kind: 'team', title: 'Your executive team', m: { teamAll: true } });
  for (const log of s.history) out.push(...quarterTargets(log, dayFrom(s)).filter((t) => t.kind !== 'team'));
  return out;
}

// ------------------------------------------------------------------ the replays

interface Runs {
  seed: number;
  history: QuarterLog[];
  /** The game as played: each quarter's briefing. */
  briefings: Session[];
  actual: Session;
  /** Each counterfactual so far, at the results of the last quarter measured. */
  by: Map<string, Session>;
  /** Each program's case as its owner saw it when it started. */
  plans: Map<string, ProgramCase>;
}

/** The last game's replays, kept so that each new quarter only plays one more quarter of each. */
let runs: Runs | null = null;

const sameStart = (r: Runs, s: Session) => r.seed === s.seed && r.history.length <= s.history.length && r.history.every((h, i) => h === s.history[i]);

/** Bring a counterfactual (starting at quarter `from`) up to date. */
function advance(r: Runs, s: Session, key: string, from: number, m: Mutation): Session {
  let run = r.by.get(key);
  if (!run) run = playLogged(r.briefings[from]!, s.history[from]!, m);
  while (run.quarter < s.quarter) run = playLogged(startNextQuarter(run, s.history[run.quarter]!), s.history[run.quarter]!, m);
  r.by.set(key, run);
  return run;
}

/** Bring the replays up to the quarter just played. */
function runsFor(s: Session): Runs {
  const r: Runs = runs && sameStart(runs, s) ? { ...runs, by: new Map(runs.by), plans: new Map(runs.plans), briefings: [...runs.briefings] } : { seed: s.seed, history: [], briefings: [], actual: undefined as unknown as Session, by: new Map(), plans: new Map() };
  for (let q = r.history.length; q < s.quarter; q++) {
    const b = q === 0 ? dayOne(s) : startNextQuarter(r.actual, s.history[q]!);
    r.briefings.push(b);
    r.actual = playLogged(b, s.history[q]!);
  }
  r.history = s.history;
  return r;
}

/** What a program was expected to have done by now, from its owner's forecast on the day it started. */
function planOf(r: Runs, s: Session, id: string): NonNullable<RecapItem['plan']> {
  const a = s.initiatives.find((x) => x.id === id)!;
  // A venture's plan is what its card promised, for the way it was launched. The CTO's hunch about the market isn't on the card.
  const how = isVenture(a.defId) ? (a.launch?.how ?? 'own') : undefined;
  const key = how ? `${id}|${how}` : id;
  let c = r.plans.get(key);
  if (!c) {
    const b = r.briefings[a.start]!;
    c = how ? ventureCase(b, a.defId, how) : programCase(b, a.defId, a.unitId, programRead(b, a.defId, a.unitId).payoff.mid);
    r.plans.set(key, c);
  }
  return { byNow: c.effects.slice(0, s.quarter - a.start).reduce((x, y) => x + y, 0), payback: c.payback };
}

const pointOf = (s: Session, q: number) => s.records[q]!.point;

/** Measure every choice of the tenure for the quarter just played: the ledger, and "Your decisions at work" from the same replays. */
export function withLedger(s: Session): Session {
  if (s.phase !== 'results' || s.history.length === 0) return s;
  const r = runsFor(s);
  const key = (m: Mutation) => JSON.stringify('to' in m ? { ...m, to: undefined } : m);
  const run = (from: number, m: Mutation) => advance(r, s, key(m), from, m);
  const quarters = Array.from({ length: s.quarter }, (_, q) => q);
  // A quarter played before an update can replay differently under today's rules. Then every choice is measured inside
  // the replay, so none is blamed for what the update did: that goes with luck, and the parts still add up.
  const drift = quarters.some((q) => Math.abs(pointOf(r.actual, q).adjustedEps - pointOf(s, q).adjustedEps) > 1e-6 || Math.abs(pointOf(r.actual, q).revenue - pointOf(s, q).revenue) > 1e-3);
  const me = drift ? r.actual : s;
  const nothing = run(0, { everything: true });
  const world = run(0, { worldOnly: true });
  const review: TenureEffect[] = [];
  // At the end, and at every year-end of a career: the board may be deciding.
  const judged = s.quarter >= lengthOf(s) || (!!s.career && s.quarter % 4 === 0);
  const items = ledgerTargets(s).map((t): LedgerItem => {
    const cf = run(t.quarter, t.m);
    const { m: _m, title, ...rest } = t;
    // Card titles are often questions: "Cut overhead?: Cut 25%".
    const item = { ...rest, title: title.replace('?: ', ': '), effects: quarters.slice(t.quarter).map((q) => effectBetween(pointOf(cf, q), pointOf(me, q))) };
    // Only the review shows the reason, and it is only measured there.
    const why = judged ? stockCause(me, cf) : undefined;
    review.push({ id: t.id, quarter: t.quarter, kind: t.kind, title: item.title, ...(t.by ? { by: t.by } : {}), eps: item.effects.reduce((a, e) => a + epsOf(e), 0), value: shareValue(me) - shareValue(cf), ...(why ? { why: causeText(why, 'through') } : {}) });
    return item;
  });
  // An old choice that still moves EPS a lot keeps its place beside the recent ones.
  const recent = recapTargets(s);
  const known = new Set(recent.map((t) => t.id));
  const strong = items
    .filter((i) => !known.has(i.id) && !['guidance', 'call', 'day'].includes(i.kind) && Math.abs(epsOf(i.effects.at(-1)!)) >= OLD_BUT_STRONG)
    .sort((a, b) => Math.abs(epsOf(b.effects.at(-1)!)) - Math.abs(epsOf(a.effects.at(-1)!)))
    .slice(0, 2)
    .map((i) => i.id);
  const recap = [...recent, ...ledgerTargets(s).filter((t) => strong.includes(t.id))].map((t): RecapItem => {
    const { m, ...rest } = t;
    return { ...rest, ...measure(me, run(t.quarter, m), t.quarter, t.unitId), ...(t.kind === 'initiative' ? { plan: planOf(r, s, t.id) } : {}) };
  });
  runs = r;
  return {
    ...s,
    recap,
    ...(judged ? { review } : {}),
    ledger: {
      quarters: s.quarter,
      items,
      world: quarters.map((q) => pointOf(world, q)),
      luck: quarters.map((q) => plus(effectBetween(pointOf(world, q), pointOf(nothing, q)), drift ? effectBetween(pointOf(me, q), pointOf(s, q)) : noEffect())),
      choices: quarters.map((q) => effectBetween(pointOf(nothing, q), pointOf(me, q))),
      ...(drift ? {} : { base: { point: pointOf(nothing, s.quarter - 1), kpi: nothing.kpis.at(-1)!, cash: cashChange(nothing) } }),
    },
  };
}
