/**
 * "Your decisions at work" (design doc §3c). Every active decision and initiative is measured by
 * re-running the seeded game without it, not estimated: same world, same cards, same everything
 * else, just that one choice taken back. The difference is its effect so far.
 */
import { initiativeId, initiativeTitle, type Orders } from './initiatives';
import { quarterShort } from './format';
import { closeQuarter, newSession, startNextQuarter, type QuarterLog, type Session } from './session';

/** One choice to take back in a counterfactual run. */
export type Mutation = { cardId: string } | { initiativeId: string };

function mutateOrders(orders: Orders, quarter: number, m?: Mutation): Orders {
  if (!m || !('initiativeId' in m)) return orders;
  const id = m.initiativeId;
  return {
    start: orders.start.filter((o) => initiativeId(quarter, o.defId, o.unitId) !== id),
    scale: orders.scale.filter((x) => x !== id),
    kill: orders.kill.filter((x) => x !== id),
  };
}

/**
 * Play a logged session forward from a briefing (`from`) to the results of quarter `upTo`,
 * with the logged cards, choices and orders, optionally taking one choice back.
 * Calls `onBriefing` with each briefing reached (before its orders are set).
 */
export function replayFrom(from: Session, history: QuarterLog[], upTo: number, m?: Mutation, onBriefing?: (s: Session) => void): Session {
  let s = from;
  for (;;) {
    onBriefing?.(s);
    const log = history[s.quarter]!;
    let cards = s.cards;
    if (m && 'cardId' in m) cards = cards.map((c) => (c.id === m.cardId ? { ...c, choice: 'pass' } : c));
    s = closeQuarter({ ...s, cards, orders: mutateOrders(log.orders, s.quarter, m) });
    if (s.quarter >= upTo) return s;
    s = startNextQuarter(s, history[s.quarter]!.cards);
  }
}

/** Replay a whole session from its seed and log through quarter `upTo` (default: all of it). */
export function replay(seed: number, history: QuarterLog[], upTo = history.length, m?: Mutation): Session {
  return replayFrom(newSession(seed, history[0]!.cards), history, upTo, m);
}

export interface RecapItem {
  id: string;
  /** Quarter the choice was made (0-based). */
  quarter: number;
  kind: 'initiative' | 'card';
  title: string;
  /** For initiatives: running, done, failed or killed. */
  status?: string;
  unitId?: string;
  /** Effects so far vs the run without it: revenue summed ($M), adjusted EPS summed ($/share). */
  revenue: number;
  eps: number;
  /** EBITDA margin difference in the latest quarter (0.003 = +0.3 pt). */
  margin: number;
  /** Unit (or company) volume difference in the latest quarter (0.01 = +1%): share won or lost. */
  volume: number;
  /** Stock price difference now (0.02 = +2%). */
  price: number;
  /** Quarters measured. */
  quarters: number;
}

/** What to measure: initiatives still in play, and non-default choices from the last 4 quarters. */
export function recapTargets(s: Session): { id: string; quarter: number; kind: RecapItem['kind']; title: string; status?: string; unitId?: string; m: Mutation }[] {
  const out: ReturnType<typeof recapTargets> = [];
  for (const a of s.initiatives) {
    if (a.status === 'killed' && (a.ended ?? 0) < s.quarter - 4) continue;
    const t = { id: a.id, quarter: a.start, kind: 'initiative' as const, title: initiativeTitle(a), status: a.status, m: { initiativeId: a.id } };
    out.push(a.unitId ? { ...t, unitId: a.unitId } : t);
  }
  for (const log of s.history) {
    if (log.quarter < s.quarter - 4) continue;
    for (const c of log.cards) {
      if (!c.choice || c.choice === 'pass') continue;
      const ch = log.choices.find((x) => x.kind === c.kind && x.unitId === c.unitId);
      const t = { id: c.id, quarter: log.quarter, kind: 'card' as const, title: `${ch?.title ?? c.kind}: ${ch?.label ?? c.choice}`, m: { cardId: c.id } };
      out.push(c.unitId ? { ...t, unitId: c.unitId } : t);
    }
  }
  return out;
}

const volumeOf = (s: Session, unitId?: string) => s.state.units.filter((u) => !unitId || u.id === unitId).reduce((a, u) => a + u.volume, 0);
const ebitdaMargin = (s: Session) => {
  const r = s.records.at(-1)!;
  return r.income.adjustedEbitda / r.income.revenue;
};

/** The effect of one choice: actual minus the counterfactual, over the quarters since it was made. */
export function measure(actual: Session, cf: Session, since: number, unitId?: string): Pick<RecapItem, 'revenue' | 'eps' | 'margin' | 'volume' | 'price' | 'quarters'> {
  let revenue = 0;
  let eps = 0;
  for (let q = since; q < actual.quarter; q++) {
    revenue += actual.records[q]!.income.revenue - cf.records[q]!.income.revenue;
    eps += actual.records[q]!.income.adjustedEps - cf.records[q]!.income.adjustedEps;
  }
  return {
    revenue,
    eps,
    margin: ebitdaMargin(actual) - ebitdaMargin(cf),
    volume: volumeOf(actual, unitId) / volumeOf(cf, unitId) - 1,
    price: actual.state.street.price / cf.state.street.price - 1,
    quarters: actual.quarter - since,
  };
}

/** Measure every active decision and initiative for the quarter just played. */
export function recap(s: Session): RecapItem[] {
  if (s.phase !== 'results' || s.history.length === 0) return [];
  const targets = recapTargets(s);
  if (targets.length === 0) return [];
  // One baseline replay, keeping each briefing, so each counterfactual starts where its choice was made.
  const briefings: Session[] = [];
  replayFrom(newSession(s.seed, s.history[0]!.cards), s.history, s.quarter, undefined, (b) => briefings.push(b));
  return targets.map((t) => {
    const cf = replayFrom(briefings[t.quarter]!, s.history, s.quarter, t.m);
    const item: RecapItem = { id: t.id, quarter: t.quarter, kind: t.kind, title: t.title, ...measure(s, cf, t.quarter, t.unitId) };
    if (t.status) item.status = t.status;
    if (t.unitId) item.unitId = t.unitId;
    return item;
  });
}

/** The session with this quarter's recap measured (done once, when the quarter closes). */
export function withRecap(s: Session): Session {
  return { ...s, recap: recap(s) };
}

export const recapWhen = (q: number) => quarterShort(q);
