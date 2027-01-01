/**
 * "How your choices built EPS" and the company scoreboard: the choice ledger (ledger.ts) as shown.
 * Between any two quarters, the change in EPS is the market and the economy, the company's own luck
 * and each of your choices. Shown values are rounded so that what you read also adds up.
 */
import type { EpsBarId } from '../engine/bridge';
import type { PeriodPoint, PortfolioChange } from '../engine/types';
import { bridgeEnds, roundToSum, type Bridge, type BridgePeriod } from './bridges';
import { dollarsOf, effectBetween, epsOf, grossProfit, noEffect, operatingProfit, partOf, plus, type Effect, type Ledger, type LedgerItem } from './ledger';
import { pointAt } from './restated';
import { COMPANY, type Session } from './session';

/** On the stock screen the market bar comes in two: `sector` (what it did to the rivals' stocks too) and `onlyYou` (the rest). `smaller` folds the choices too small for a bar of their own; `overlap` is what choices do together beyond each alone. */
export type ChoiceKind = 'choice' | 'smaller' | 'overlap' | 'market' | 'luck' | 'sector' | 'onlyYou';

export interface ChoiceRow {
  id: string;
  kind: ChoiceKind;
  label: string;
  /** As shown ($ a share, or points of return on the stock screen). */
  value: number;
  /** The change in its effect from one quarter to the other. */
  effect: Effect;
  /** For a choice: when it was made, and the exec who made it on autopilot. */
  quarter?: number;
  by?: string;
  /** Behind the bar, in words, when there is no path to show. */
  note?: string;
  /** For `smaller`: the choices inside. */
  inside?: ChoiceRow[];
}

/** Causes that are not the player's doing. */
export const notYou = (k: ChoiceKind) => k === 'market' || k === 'luck' || k === 'sector' || k === 'onlyYou';

const LABEL = { overlap: 'Where your choices overlap', market: 'Market and economy', luck: 'Luck' } as const;

/** The most choices with a bar of their own. */
export const MAX_CHOICES = 8;

const effectAt = (i: LedgerItem, q: number): Effect => (q >= i.quarter ? i.effects[q - i.quarter]! : noEffect());
const at = (x: Effect[], q: number): Effect => (q >= 0 ? x[q]! : noEffect());
const worldAt = (s: Session, l: Ledger, q: number): PeriodPoint => (q >= 0 ? l.world[q]! : s.before.at(q)!);

/** What restating a past quarter for each later deal or exit did to it, one at a time: together they are the whole difference. */
function restatedBy(s: Session, q: number): { change: PortfolioChange; effect: Effect }[] {
  const all = s.state.changes ?? [];
  return all.flatMap((change, i) => (q < change.quarter ? [{ change, effect: effectBetween(pointAt(s, q, all.slice(0, i)), pointAt(s, q, all.slice(0, i + 1))) }] : []));
}

/** Everything behind the change from quarter `from` to quarter `to` (−4 to −1 = the year before you). The effects add up exactly. */
export function changeParts(s: Session, from: number, to: number): Omit<ChoiceRow, 'value'>[] {
  const l = s.ledger!;
  const items = l.items
    .filter((i) => i.quarter <= to)
    .map((i) => ({ id: i.id, kind: 'choice' as const, label: i.title, quarter: i.quarter, effect: plus(effectAt(i, to), effectAt(i, from), -1), ...(i.by ? { by: i.by } : {}) }));
  const all = plus(at(l.choices, to), at(l.choices, from), -1);
  const overlap = items.reduce((left, i) => plus(left, i.effect, -1), all);
  // Last year is restated for a deal, so what the deal changed there isn't a change any more: it comes off the deal's own bar.
  for (const { change, effect } of restatedBy(s, from)) {
    const own = items.find((i) => i.quarter === change.quarter && (i.id === `exit-${change.unitId}-${change.quarter}` || (change.kind === 'buy' && i.id === `deal-${change.quarter}`)));
    if (own) own.effect = plus(own.effect, effect, -1);
    else items.push({ id: `restated-${change.unitId}-${change.quarter}`, kind: 'choice', label: `${change.name}: counted in last year too`, quarter: change.quarter, effect: plus(noEffect(), effect, -1) });
  }
  return [
    ...items,
    { id: 'overlap', kind: 'overlap', label: LABEL.overlap, effect: overlap },
    { id: 'market', kind: 'market', label: LABEL.market, effect: effectBetween(worldAt(s, l, from), worldAt(s, l, to)) },
    { id: 'luck', kind: 'luck', label: LABEL.luck, effect: plus(at(l.luck, to), at(l.luck, from), -1) },
  ];
}

/**
 * The bars: each part in units of `unit` (value = EPS effect × `scale`), rounded to add up to `total`.
 * The biggest choices get their own bars, best first; the rest fold into one. The market and luck always show.
 */
export function choiceRows(parts: Omit<ChoiceRow, 'value'>[], total: number, unit: number, scale = 1, max = MAX_CHOICES): ChoiceRow[] {
  const size = (p: { effect: Effect }) => epsOf(p.effect) * scale;
  const choices = parts.filter((p) => p.kind === 'choice').sort((a, b) => Math.abs(size(b)) - Math.abs(size(a)));
  const big = choices.slice(0, max).filter((p) => Math.abs(size(p)) >= unit / 2);
  const rest = choices.slice(big.length);
  const small = { id: 'smaller', kind: 'smaller' as const, label: rest.length === 1 ? '1 smaller choice' : `${rest.length} smaller choices`, effect: rest.reduce((a, p) => plus(a, p.effect), noEffect()) };
  const rows: Omit<ChoiceRow, 'value'>[] = [
    ...parts.filter((p) => notYou(p.kind)),
    ...big.sort((a, b) => size(b) - size(a)),
    ...(rest.length ? [small] : []),
    ...parts.filter((p) => p.kind === 'overlap' && Math.abs(size(p)) >= unit / 2),
  ];
  const shown = roundToSum(rows.map(size), total, unit);
  const out: ChoiceRow[] = rows.map((p, i) => ({ ...p, value: shown[i]! }));
  const fold = out.find((r) => r.kind === 'smaller');
  if (fold) {
    const values = roundToSum(rest.map(size), fold.value, unit);
    fold.inside = rest.map((p, i) => ({ ...p, value: values[i]! }));
  }
  return out;
}

export interface ChoicesView extends Omit<Bridge, 'rows'> {
  rows: ChoiceRow[];
  /** Your choices together, as shown, and what was not you. */
  you: number;
  outside: number;
  story: string;
}

const usd = (x: number) => `$${Math.abs(x).toFixed(2)}`;
const cents = (x: number) => Math.round(x * 100) / 100;

/** "How your choices built EPS": adjusted EPS between the same two quarters as the growth bridges. */
export function choicesView(s: Session, period: BridgePeriod): ChoicesView {
  const e = bridgeEnds(s, period);
  const to = s.records.length - 1;
  const from = period === 'quarter' ? to - 1 : period === 'year' ? to - 4 : -1;
  const a = cents(e.from.adjustedEps);
  const b = cents(e.to.adjustedEps);
  const rows = choiceRows(changeParts(s, from, to), cents(b - a), 0.01);
  const outside = cents(rows.filter((r) => notYou(r.kind)).reduce((x, r) => x + r.value, 0));
  const you = cents(b - a - outside);
  return { from: a, to: b, fromLabel: e.fromLabel, toLabel: e.toLabel, rows, you, outside, story: story(cents(b - a), you, outside, rows) };
}

function story(change: number, you: number, outside: number, rows: ChoiceRow[]): string {
  const head = change === 0 ? 'EPS is flat.' : `EPS is ${change > 0 ? 'up' : 'down'} ${usd(change)}.`;
  const mine = you === 0 ? 'Your choices netted to nothing' : `Your choices ${you > 0 ? 'added' : 'cost'} ${usd(you)}`;
  const rest = outside === 0 ? 'the market and luck cancelled out' : `the market and luck ${outside > 0 ? 'added' : 'took'} ${usd(outside)}`;
  const best = rows.filter((r) => r.kind === 'choice').sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  const top = best && best.value !== 0 ? ` Your biggest: ${best.label} (${best.value > 0 ? '+' : '−'}${usd(best.value)}).` : '';
  return `${head} ${mine}; ${rest}.${top}`;
}

// ------------------------------------------------------------------ how a bar got there

export interface PathLine {
  id: string;
  label: string;
  value: number;
}

const PATH: { id: string; label: string; parts: EpsBarId[]; always?: boolean }[] = [
  { id: 'volume', label: 'Volume', parts: ['volume'], always: true },
  { id: 'price', label: 'Price', parts: ['price'], always: true },
  { id: 'grossMargin', label: 'Gross margin', parts: ['grossMargin'], always: true },
  { id: 'sga', label: 'SG&A', parts: ['sga'], always: true },
  { id: 'rd', label: 'R&D', parts: ['rd'], always: true },
  { id: 'interest', label: 'Interest', parts: ['interest'], always: true },
  { id: 'acquisitions', label: 'Acquisitions', parts: ['acquisitions'] },
  { id: 'shares', label: 'Share count', parts: ['shares'] },
  { id: 'other', label: 'Tax and one-off items', parts: ['tax', 'oneTime'] },
];

/** How a bar got to EPS: each line of the income statement, adding up to the bar as shown. */
export function pathOf(row: ChoiceRow, unit = 0.01, scale = 1): PathLine[] {
  const raw = PATH.map((p) => p.parts.reduce((a, id) => a + partOf(row.effect, id), 0) * scale);
  const shown = roundToSum(raw, row.value, unit);
  return PATH.map((p, i) => ({ id: p.id, label: p.label, value: shown[i]!, always: p.always })).filter((p) => p.always || p.value !== 0).map(({ id, label, value }) => ({ id, label, value }));
}

/** Its effect on the quarter's revenue ($M): in total, from volume, price and acquisitions. */
export const revenueOf = (e: Effect) => ({ total: dollarsOf(e, 'revenue'), volume: dollarsOf(e, 'volumeRevenue'), price: dollarsOf(e, 'priceRevenue'), acquired: dollarsOf(e, 'acquiredRevenue') });

// ------------------------------------------------------------------ the company scoreboard

export interface ScoreLine {
  id: string;
  label: string;
  quarter?: number;
  by?: string;
  status?: string;
  /** Totals since the choice was made: revenue ($M) and adjusted EPS ($ a share). */
  revenue: number;
  eps: number;
  /** Company margins over those quarters, against the same quarters without it (0.008 = +0.8 pt). */
  grossMargin: number;
  operatingMargin: number;
}

function score(s: Session, since: number, effects: Effect[]): Pick<ScoreLine, 'revenue' | 'eps' | 'grossMargin' | 'operatingMargin'> {
  const points = s.records.slice(since).map((r) => r.point);
  const sum = (f: (p: PeriodPoint) => number) => points.reduce((a, p) => a + f(p), 0);
  const d = effects.reduce((a, e) => plus(a, e), noEffect());
  const revenue = sum((p) => p.revenue);
  const without = revenue - dollarsOf(d, 'revenue');
  const margin = (profit: number, k: 'grossProfit' | 'operatingProfit') => profit / revenue - (profit - dollarsOf(d, k)) / without;
  return { revenue: dollarsOf(d, 'revenue'), eps: epsOf(d), grossMargin: margin(sum(grossProfit), 'grossProfit'), operatingMargin: margin(sum(operatingProfit), 'operatingProfit') };
}

export interface ScoreGroup {
  id: string;
  label: string;
  lines: ScoreLine[];
}

/** Each choice's mark on the company so far, by business unit, biggest EPS effect first; and all of them together. */
export function scoreboard(s: Session): { total: ScoreLine; groups: ScoreGroup[] } | null {
  const l = s.ledger;
  if (!l || !l.quarters) return null;
  const line = (i: LedgerItem): ScoreLine => ({ id: i.id, label: i.title, quarter: i.quarter, ...(i.by ? { by: i.by } : {}), ...(i.status ? { status: i.status } : {}), ...score(s, i.quarter, i.effects) });
  const group = (id: string, label: string, items: LedgerItem[]) => ({ id, label, lines: items.map(line).sort((a, b) => Math.abs(b.eps) - Math.abs(a.eps)) });
  const groups = [
    ...s.state.config.units.map((u) => group(u.id, u.short, l.items.filter((i) => i.unitId === u.id))),
    group('company', 'Company-wide', l.items.filter((i) => !i.unitId)),
  ].filter((g) => g.lines.length > 0);
  return { total: { id: 'all', label: 'All your choices together', ...score(s, 0, l.choices) }, groups };
}
