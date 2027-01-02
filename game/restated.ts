/**
 * Past quarters like for like (design doc §5.3, engine/restate.ts), for every screen that compares one quarter with another.
 * Read a past quarter here, not from `s.records`: the records hold what was reported, which a sale or a deal makes a bad yardstick.
 */
import { restatePoint } from '../engine/restate';
import { operatingProfit } from '../engine/bridge';
import type { CompanyState, PeriodPoint, PortfolioChange, UnitPoint } from '../engine/types';
import { money, pctDelta } from './format';
import type { Kpi } from './kpis';
import { unitDef } from './units';
import type { Session } from './session';

/** A quarter as it was reported; the four before you took over are −4 to −1. */
export const reportedAt = (s: Pick<Session, 'records' | 'before'>, q: number): PeriodPoint => (q >= 0 ? s.records[q]!.point : ownCount(s, s.before.at(q)!));

/**
 * Jobs begun before the count of shares bought and issued started again at zero (career.ts handOver): the last boss's are still in
 * the quarters before you. Take them out. The two counts always differ by the change in shares, and half of his last quarter's
 * buyback, which only the next quarter would have shown in full, is taken from his usual pace.
 */
function ownCount(s: Pick<Session, 'records' | 'before'>, p: PeriodPoint): PeriodPoint {
  const [first, last, prev] = [s.records[0]?.point, s.before.at(-1)!, s.before.at(-2)];
  if (!first || last.bought <= first.bought) return p;
  const bought = last.bought + (prev ? Math.max(0, last.bought - prev.bought) / 2 : 0);
  const issued = bought + last.issued - last.bought + (first.shares - last.shares) + first.bought - first.issued;
  return { ...p, bought: p.bought - bought, issued: p.issued - issued };
}
/** The same quarter as if everything bought, left or split since had always been that way. The same object when nothing was. */
export const pointAt = (s: Pick<Session, 'records' | 'before' | 'state'>, q: number, changes: PortfolioChange[] | undefined = s.state.changes): PeriodPoint => restatePoint(reportedAt(s, q), q, changes);
/** All of them, the year before you first. */
export const pointsSoFar = (s: Pick<Session, 'records' | 'before' | 'state'>, changes?: PortfolioChange[]): PeriodPoint[] => Array.from({ length: s.before.length + s.records.length }, (_, i) => pointAt(s, i - s.before.length, changes ?? s.state.changes));

/** Sales over the four quarters up to one ($M). */
export const yearSales = (s: Pick<Session, 'records' | 'before' | 'state'>, q: number): number => [0, 1, 2, 3].reduce((a, i) => a + (q - i >= -s.before.length ? pointAt(s, q - i).revenue : 0), 0);

/**
 * The scoreboard's past quarters, like for like. Orders, pipelines and spending go with the sales that came or went, and free
 * cash flow with the profit.
 */
export function kpisSoFar(s: Session): Kpi[] {
  if (!s.state.changes?.length) return s.kpis;
  return s.kpis.map((k, q) => {
    const [was, now] = [reportedAt(s, q), pointAt(s, q)];
    // The quarter a deal closes in needs no restating itself, but the one it is compared with does.
    if (was === now && !(q && changesIn(s.state, q - 1, q).length)) return k;
    const f = was.revenue > 0 ? now.revenue / was.revenue : 1;
    const earned = (operatingProfit(now) - operatingProfit(was)) * (1 - was.taxRate) - (now.interest - was.interest) * (1 - was.taxRate);
    const sga = now.sga + now.oneOffOpex;
    const before = q ? pointAt(s, q - 1) : undefined;
    return {
      ...k,
      revenue: now.revenue, orders: k.orders * f, backlog: k.backlog * f, salesPipeline: k.salesPipeline * f, rdPipeline: k.rdPipeline * f, capex: k.capex * f,
      grossMargin: k.grossMargin + (now.revenue - now.cogs - now.depreciation) / now.revenue - (was.revenue - was.cogs - was.depreciation) / was.revenue,
      sgaPct: sga / now.revenue, rdPct: now.rd / now.revenue,
      ...(before ? { sgaGrowth: sga / (before.sga + before.oneOffOpex) - 1, revenueGrowth: now.revenue / before.revenue - 1 } : {}),
      fcf: k.fcf + earned,
    };
  });
}

/** One unit's lines over past quarters, the latest last. */
export const unitAt = (p: PeriodPoint, id: string): UnitPoint | undefined => p.units.find((u) => u.id === id);

const verb = (x: number) => (Math.abs(x) < 0.005 ? 'held level' : x > 0 ? `grew ${pctDelta(x, 0).slice(1)}` : `fell ${pctDelta(x, 0).slice(1)}`);
const nameOf = (c: PortfolioChange) => (c.kind === 'buy' ? c.name : (unitDef(c.unitId)?.short ?? c.name));
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? ''));

/** What was bought or left between two quarters, so that what was reported and what the slides compare differ. A split or a listing changes no sales. */
export const changesIn = (state: Pick<CompanyState, 'changes'>, from: number, to: number): PortfolioChange[] => (state.changes ?? []).filter((c) => from < c.quarter && c.quarter <= to);

/** "Reported sales fell 18% because you sold Consumer. Without it, they grew 3%." Null when nothing was bought or left since. */
export function reportedLine(s: Session, from: number): string | null {
  const to = s.records.length - 1;
  const changes = changesIn(s.state, from, to).filter((c) => c.kind === 'buy' || c.kind === 'leave');
  if (!changes.length) return null;
  const [then, now] = [reportedAt(s, from), reportedAt(s, to)];
  const [told, like] = [now.revenue / then.revenue - 1, now.revenue / pointAt(s, from).revenue - 1];
  const did = (['sell', 'spin'] as const).flatMap((route) => {
    const xs = changes.filter((c) => c.kind === 'leave' && c.route === route).map(nameOf);
    return xs.length ? [`${route === 'sell' ? 'sold' : 'spun off'} ${and(xs)}`] : [];
  });
  const bought = changes.filter((c) => c.kind === 'buy').map(nameOf);
  const what = and([...did, ...(bought.length ? [`bought ${and(bought)}`] : [])]);
  const without = `${changes.length === 1 ? 'Without it' : 'Without that'}, they ${verb(like)}.`;
  // "Fell 1% because you bought X" when X was what held them up: say it in two sentences.
  return Math.abs(told) >= 0.005 && told * (told - like) < 0 ? `Reported sales ${verb(told)}. You ${what}. ${without}` : `Reported sales ${verb(told)} ${Math.abs(told) < 0.005 ? 'after' : 'because'} you ${what}. ${without}`;
}

/** The past quarters taken out of (or put into) the numbers, in a few words, for a screen that only has room for a note. */
export const likeForLike = (s: Session, from: number): string | null => (changesIn(s.state, from, s.records.length - 1).length ? 'Past quarters are restated for the businesses you bought, sold or split, so the two compare.' : null);

export const salesWords = (c: PortfolioChange) => `${money(Math.abs(4 * c.sales))} a year`;
