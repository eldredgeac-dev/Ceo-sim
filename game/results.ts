/**
 * The last two results screens (design doc §3b), after "What drove growth" (bridges.ts): "How the business did", then "Are your decisions paying
 * off?". Fundamentals first; the stock is what follows. Everything here is measured: against a year
 * ago, and against the same game replayed on the default plan or without one choice (ledger.ts).
 */
import { whoseDeals, yourStrategy } from './whose';
import { unitDef } from './units';
import { organicGrowth, revenueBridge } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { roundToSum } from './bridges';
import { cent, centUnit, creditRating, dollars, epsDelta, exact, exactDelta, halfCent, money, moneyDelta, moneyUnit, nearest, pct, pctDelta, points, ptsDelta, quarterTag } from './format';
import type { Kpi } from './kpis';
import { dollarsOf, epsOf, grossProfit, operatingProfit } from './ledger';
import { ALL_IN, planFit, strategyDef } from './strategy';
import type { Posture } from './bu';
import { causesText, marginCauses } from './margins';
import { cashChange, type Marks, type RecapItem } from './recap';
import { kpisSoFar, pointAt } from './restated';
import { COMPANY, type Session } from './session';

export type Tone = 'gain' | 'loss' | 'muted';

/** A change as shown: what reads as zero is muted. `raw` is the unrounded number. */
export interface Delta {
  raw: number;
  text: string;
  tone: Tone;
}
const delta = (raw: number, fmt: (x: number) => string): Delta => {
  const text = fmt(raw);
  return { raw, text, tone: !/[1-9]/.test(text) ? 'muted' : raw > 0 ? 'gain' : 'loss' };
};

export interface BusinessRow {
  id: string;
  label: string;
  /** A part of the row above it. */
  part?: boolean;
  now?: string;
  /** Change on a year ago; null when there is nothing to compare with yet. */
  year: Delta | null;
  /** The part of today's number that is your doing: actual less the default plan. Null in older saves. */
  you: Delta | null;
}

export interface UnitRow {
  id: string;
  label: string;
  /** Open less than a year: nothing to compare with yet. */
  isNew?: boolean;
  sales: string;
  growth: Delta;
  volume: Delta;
  price: Delta;
  margin: string;
  marginChange: Delta;
}

export interface BusinessView {
  story: string;
  rows: BusinessRow[];
  next: BusinessRow[];
  units: UnitRow[];
  /** Each unit whose margin moved a lot in a year: what did it, in dollars, and how much of it is you. Then a change of credit rating. */
  watch: { text: string; good: boolean }[];
  /** Pipelines and morale compare with your first quarter until there is a year of them. */
  sinceFirst: boolean;
}

const ratio = (x: number) => `${epsDelta(x).replace('$', '')}x`;
const whole = (x: number) => `${Math.round(x) > 0 ? '+' : Math.round(x) < 0 ? '−' : ''}${Math.abs(Math.round(x))}`;

/** What a group was set to do, as the reason its margin moved. */
const RUN_AS: Partial<Record<Posture, string>> = { fix: 'its turnaround (Fix)', harvest: 'running it for cash (Harvest)', maintain: 'how its president runs it', invest: 'building ahead of growth (Invest)' };

/** A year's move in a unit's margin that needs explaining. */
export const BIG_MOVE = 0.02;

export function businessView(s: Session): BusinessView {
  const q = s.records.length - 1;
  const now = s.records[q]!.point;
  const ago = pointAt(s, q - 4);
  const base = s.ledger?.base;
  const compare = (f: (a: PeriodPoint, b: PeriodPoint) => number, fmt: (x: number) => string) => ({
    year: delta(f(ago, now), fmt),
    you: base ? delta(f(base.point, now), fmt) : null,
  });
  /** Sales by volume, price, deals and units that weren't there before, rounded so that they add up to the sales line. */
  const sales = (from: PeriodPoint) => {
    const b = revenueBridge(from, now);
    const total = nearest(now.revenue - from.revenue);
    const isNew = (id: string) => !((from.units.find((u) => u.id === id)?.revenue ?? 0) > 0);
    const fresh = b.units.filter((u) => isNew(u.id)).reduce((a, u) => a + u.volume, 0);
    const [volume, price, acquired, opened] = roundToSum([b.volume - fresh, b.price, b.acquisitions, fresh], total, moneyUnit()) as [number, number, number, number];
    return { total, volume, price, acquired, opened };
  };
  const year = sales(ago);
  const you = base ? sales(base.point) : null;
  const salesRow = (id: keyof typeof year, label: string, part = true): BusinessRow => ({
    id,
    label,
    ...(part ? { part } : { now: exact(now.revenue) }),
    year: delta(year[id], exactDelta),
    you: you ? delta(you[id], exactDelta) : null,
  });
  const gross = (p: PeriodPoint) => grossProfit(p) / p.revenue;
  const oper = (p: PeriodPoint) => operatingProfit(p) / p.revenue;
  const rows: BusinessRow[] = [
    salesRow('total', 'Sales', false),
    salesRow('volume', 'from volume'),
    salesRow('price', 'from price'),
    ...(year.acquired || you?.acquired ? [salesRow('acquired', 'from deals and exits')] : []),
    ...(year.opened || you?.opened ? [salesRow('opened', 'from new units')] : []),
    { id: 'gross', label: 'Gross margin', now: pct(gross(now), 1), ...compare((a, b) => gross(b) - gross(a), ptsDelta) },
    { id: 'operating', label: 'Operating margin', now: pct(oper(now), 1), ...compare((a, b) => oper(b) - oper(a), ptsDelta) },
    { id: 'eps', label: 'Adjusted EPS', now: dollars(now.adjustedEps), ...compare((a, b) => cent(b.adjustedEps) - cent(a.adjustedEps), epsDelta) },
  ];

  const k = s.kpis[q]!;
  const kpis = kpisSoFar(s);
  const lastYear = kpis[q - 4];
  rows.push({ id: 'cash', label: 'Free cash flow', now: money(k.fcf), year: lastYear ? delta(k.fcf - lastYear.fcf, moneyDelta) : null, you: base ? delta(k.fcf - base.kpi.fcf, moneyDelta) : null });
  const then = q >= 4 ? kpis[q - 4] : q > 0 ? kpis[0] : undefined;
  const ahead = (id: string, label: string, get: (x: Kpi) => number | undefined, show: (x: number) => string, fmt: (x: number) => string, relative = false): BusinessRow[] => {
    const v = get(k);
    if (v === undefined) return [];
    const against = (o: Kpi | undefined) => {
      const w = o && get(o);
      return w === undefined ? null : delta(relative ? v / w - 1 : v - w, fmt);
    };
    return [{ id, label, now: show(v), year: against(then), you: against(base?.kpi) }];
  };
  const next = [
    ...ahead('orders', 'Orders vs sales', (x) => x.bookToBill, (x) => `${x.toFixed(2)}x`, ratio),
    ...ahead('salesPipeline', 'Sales pipeline', (x) => x.salesPipeline, money, pctDelta, true),
    ...ahead('rdPipeline', 'R&D pipeline', (x) => x.rdPipeline, money, pctDelta, true),
    ...ahead('morale', 'Morale, of 100', (x) => x.morale, (x) => `${Math.round(x)}`, whole),
  ];

  const drivers = revenueBridge(ago, now).units;
  // Volume and price: what a deal added isn't growth.
  const organic = (id: string) => { const d = drivers.find((x) => x.id === id)!; return d.from > 0 ? (d.volume + d.price) / d.from : 0; };
  // A unit that was sold or spun off has no sales left to show.
  const units = now.units.filter((u) => u.revenue > 0).map((u): UnitRow => {
    // A unit that has just opened has no year ago: it is measured on itself.
    const then = ago.units.find((x) => x.id === u.id);
    const isNew = !then || then.revenue <= 0;
    const a = isNew ? u : then;
    const margin = (x: typeof u) => x.ebit / x.revenue;
    return {
      id: u.id,
      ...(isNew ? { isNew } : {}),
      label: unitDef(u.id)?.short ?? u.id,
      sales: money(u.revenue),
      growth: delta(organic(u.id), pctDelta),
      volume: delta(u.volume / a.volume - 1, pctDelta),
      price: delta(u.price / a.price - 1, pctDelta),
      margin: pct(margin(u), 1),
      marginChange: delta(margin(u) - margin(a), ptsDelta),
    };
  });
  const watch = units
    .filter((u) => !u.isNew && Math.abs(u.marginChange.raw) >= BIG_MOVE)
    .sort((a, b) => a.marginChange.raw - b.marginChange.raw)
    .map((u) => {
      const [mine, none] = [now, base?.point].map((p) => p?.units.find((x) => x.id === u.id));
      const you = none && mine ? delta(mine.ebit / mine.revenue - none.ebit / none.revenue, ptsDelta) : null;
      const posture = s.book[u.id]?.posture;
      const causes = marginCauses(ago.units.find((x) => x.id === u.id)!, mine!, whoseDeals(s, q - 4), yourStrategy(s))?.map((c) => (c.id === 'by:posture' && posture && RUN_AS[posture] ? { ...c, text: RUN_AS[posture] } : c));
      const up = u.marginChange.raw > 0;
      const names = causes?.length ? causesText(causes, u.marginChange.raw * mine!.revenue) : '';
      const why = names ? ` That ${up ? 'adds' : 'costs'} ${money(Math.abs(u.marginChange.raw * mine!.revenue))} of profit this quarter: ${names}` : '';
      return { good: up, text: `${u.label} margin ${up ? 'rose' : 'fell'} ${u.marginChange.text.slice(1)} in a year, to ${u.margin}.${why}${you ? (you.tone === 'muted' ? ' None of it comes from your choices.' : ` Your choices account for ${you.text}.`) : ''}` };
    });
  const [was, is] = [s.records[q - 1], s.records[q]!].map((r) => r && creditRating(r.netDebtToEbitda));
  if (was && is && was !== is) {
    const down = s.records[q]!.netDebtToEbitda > s.records[q - 1]!.netDebtToEbitda;
    watch.push({ good: !down, text: `Your credit rating ${down ? 'fell' : 'rose'} from ${was} to ${is}. New debt costs ${down ? 'more' : 'less'}.` });
  }
  return { story: businessStory(rows, now.revenue / ago.revenue - 1, organicGrowth(ago, now).organic), rows, next, units, watch, sinceFirst: q > 0 && q < 4 };
}

function businessStory(rows: BusinessRow[], growth: number, organic: number): string {
  const row = (id: string) => rows.find((r) => r.id === id)!;
  const flat = !/[1-9]/.test(pctDelta(growth));
  const head = flat ? 'Sales are level with a year ago' : `Sales are ${growth > 0 ? 'up' : 'down'} ${pctDelta(Math.abs(growth)).slice(1)} on a year ago`;
  const parts = (['volume', 'price', 'acquired', 'opened'] as const).flatMap((id) => {
    const y = rows.find((r) => r.id === id)?.year;
    if (!y || y.tone === 'muted') return [];
    const what = id === 'volume' ? (y.raw > 0 ? 'more volume' : 'less volume') : id === 'price' ? (y.raw > 0 ? 'higher prices' : 'lower prices') : id === 'acquired' ? 'deals' : 'your new business';
    return [{ what, y }];
  });
  parts.sort((a, b) => (growth < 0 ? a.y.raw - b.y.raw : b.y.raw - a.y.raw));
  const why = parts.length ? `: ${parts.map((p) => `${p.what} (${p.y.text.replace('−', '−\u2060')})`).join(', ')}` : '';
  const m = row('operating').year!;
  const margin = m.tone === 'muted' ? 'Operating margin held.' : `Operating margin is ${m.raw > 0 ? 'up' : 'down'} ${m.text.slice(1)}.`;
  const you = row('total').you;
  const eps = row('eps').you;
  const did = (d: Delta, of: string) => (d.tone === 'muted' ? null : { up: d.raw > 0, text: `${d.raw > 0 ? 'added' : 'cost'} ${d.text.slice(1)} of ${of}` });
  const [a, b] = [you && did(you, 'sales'), eps && did(eps, 'EPS')];
  const mine = !you ? '' : a && b ? ` Your choices ${a.text} ${a.up === b.up ? `and ${b.text.replace(/^\w+ /, '')}` : `but ${b.text}`}.` : a || b ? ` Your choices ${(a ?? b)!.text}.` : ' Your choices made no difference to sales or EPS.';
  const own = rows.some((r) => r.id === 'acquired') && pctDelta(organic) !== pctDelta(growth) ? ` Without deals and exits they are ${/[1-9]/.test(pctDelta(organic)) ? `${organic > 0 ? 'up' : 'down'} ${pctDelta(Math.abs(organic)).slice(1)}` : 'level'}.` : '';
  return `${head}${why}.${own} ${margin}${mine}`;
}

// ------------------------------------------------------------------ are your decisions paying off?

export type Verdict = 'paying' | 'early' | 'flat' | 'costing';
export const VERDICTS: { id: Verdict; label: string; note: string }[] = [
  { id: 'paying', label: 'Paying off', note: 'Added more EPS than they have cost so far.' },
  { id: 'early', label: 'Not paid back yet', note: 'Cost EPS so far, but still being built or now adding to it.' },
  { id: 'costing', label: 'Costing you', note: 'Less EPS so far than without them.' },
  { id: 'flat', label: 'Little effect on EPS', note: '' },
];

/** What the measured numbers say about one choice. */
export function verdict(i: Pick<RecapItem, 'eps' | 'epsNow' | 'status' | 'plan'>, now: number): Verdict {
  // Below half a cent a share, a choice hasn't moved EPS.
  if (i.eps >= halfCent()) return 'paying';
  if ((i.epsNow ?? 0) >= halfCent()) return 'early';
  if (i.status === 'running') return 'early';
  if (i.eps <= -halfCent()) return i.status === 'done' && i.plan?.payback != null && i.plan.payback > now ? 'early' : 'costing';
  return 'flat';
}

/** One choice's marks on the business as shown, in the order of the columns. */
export interface MarkRow {
  label: string;
  cells: Delta[];
}
export const MARK_HEADS = ['Sales', 'Gross m.', 'Op. m.', 'EPS', 'Cash'];
const markRow = (label: string, m: Marks): MarkRow => ({ label, cells: [delta(m.sales, moneyDelta), delta(m.grossMargin, points), delta(m.operatingMargin, points), delta(m.eps, epsDelta), delta(m.cash, moneyDelta)] });

export interface DecisionRow {
  item: RecapItem;
  verdict: Verdict;
  soFar: Delta;
  now: Delta | null;
  /** Sales, margins, EPS and cash: this quarter, and since it was made if that was earlier. */
  marks: MarkRow[];
  /** It paid off, but nearly all of it came in earlier quarters. */
  faded: boolean;
  /** What else it is doing to the business this quarter: the biggest few. */
  effects: Delta[];
  /** Why it moved credibility a lot, while that is still news: a year later it is off the screen. */
  trust?: string;
  /** For programs: the plan against what happened. */
  plan?: { text: string; read?: 'ahead' | 'on' | 'behind' };
}

/** What else a choice moved, beside sales, margins, EPS and cash. How big a change in each number has to be to matter about as much as the others. */
const EFFECTS: { get: (i: RecapItem) => number | undefined; size: number; text: (x: number, i: RecapItem) => string; neutral?: boolean }[] = [
  { get: (i) => i.volume, size: 0.01, text: (x, i) => `${pctDelta(x)} ${i.unitId ? 'unit ' : ''}volume` },
  { get: (i) => i.morale, size: 2, text: (x) => `${whole(x)} morale` },
  { get: (i) => i.rdPipeline, size: 0.03, text: (x) => `${pctDelta(x)} R&D pipeline` },
  { get: (i) => i.shares, size: 0.01, text: (x) => `${pctDelta(Math.abs(x)).slice(1)} ${x < 0 ? 'fewer' : 'more'} shares`, neutral: true },
];
const EFFECTS_SHOWN = 3;
/** As shown, so a change is the difference of the two figures the player sees. */
/** A gain too small to show in cents still says it is there. */
const centsNow = (x: number) => (x >= halfCent() / 5 && x < halfCent() ? 'under $0.01' : epsDelta(x));

export function planLine(i: RecapItem, now: number): DecisionRow['plan'] {
  if (!i.plan) return undefined;
  if (i.status === 'failed') return { text: 'It failed, so there is nothing left to pay this back.' };
  const gap = i.eps - i.plan.byNow;
  const read = gap > halfCent() ? 'ahead' : gap < -halfCent() ? 'behind' : 'on';
  // One that should have paid from its first quarter has no date to be late for.
  if (i.plan.payback !== null && i.plan.payback <= Math.max(0, i.quarter)) return { read, text: `Plan: ${epsDelta(i.plan.byNow)} by now.` };
  const when = i.plan.payback === null ? 'no payback in your tenure' : `payback ${i.plan.payback > now ? 'due' : 'was due'} ${quarterTag(i.plan.payback)}`;
  return { read, text: `Plan: ${epsDelta(i.plan.byNow)} by now, ${when}.` };
}

export interface DecisionsView {
  /** This quarter's adjusted EPS, what the default plan would have made, and the difference: your choices. */
  eps: number;
  without: number;
  you: Delta;
  groups: { id: Verdict; label: string; note: string; rows: DecisionRow[] }[];
  /** This quarter's `you`, added up: the choices on this screen, older ones that left it, and what they do to each other. Empty when there is nothing to add up. */
  sum: SumLine[];
  /** The main strategy, when there is one. */
  strategy?: StrategyEffect;
  /** All your choices together this quarter, on the business (missing in older saves). */
  total?: MarkRow;
}

/** What the main strategy did to the quarter just played, its cost taken off: measured, like every other choice. */
export interface StrategyEffect {
  label: string;
  /** This quarter, and since it was picked. */
  eps: Delta;
  sales: Delta;
  soFar: Delta;
  good: boolean;
  /** "Good fit added $0.04 a share this quarter". */
  title: string;
  /** How far it is built, and what holds it back. */
  text: string;
}
/** What the main strategy did in each quarter since it was picked, $ a share. */
export function strategyPath(s: Session): { quarter: number; eps: number }[] {
  const item = s.strategy && s.ledger?.items.find((i) => i.id === `strategy-${s.strategy!.since}`);
  return item ? item.effects.map((e, i) => ({ quarter: item.quarter + i, eps: epsOf(e) })) : [];
}

export function strategyEffect(s: Session): StrategyEffect | null {
  const b = s.strategy;
  const item = b && s.ledger?.items.find((i) => i.id === `strategy-${b.since}`);
  if (!b || !item || b.id === 'mixed' || !item.effects.length) return null;
  const last = item.effects.at(-1)!;
  const eps = epsOf(last);
  const label = strategyDef(b.id).label;
  const fit = planFit(s);
  const hit = strategyDef(b.id).exposed.includes(s.records.at(-1)!.regime) && b.built > ALL_IN;
  const money2 = dollars(Math.abs(eps));
  const flat = Math.abs(eps) < halfCent();
  const up = eps > 0;
  const title = flat
    ? `${label}: the fit just covers its cost${b.aim > b.built + 0.02 ? ', and is still building' : ' this quarter'}`
    : up ? `${label}: good fit added ${money2} a share`
      : hit ? `${label}: being all in cost ${money2} a share in this market`
        : b.built < 0 ? `${label}: poor fit cost ${money2} a share`
          : b.aim < FAIR ? `${label}: weak fit cost ${money2} a share`
            : `${label}: getting started cost ${money2} a share`;
  const heading = b.built < -0.02 ? 'Your plan works against it.' : `${pct(Math.max(0, b.built))} built${b.aim > b.built + 0.02 ? `, heading for ${pct(b.aim)}` : b.aim < b.built - 0.02 ? `, ${Math.max(0, b.aim) < 0.005 ? 'and fading away' : `slipping to ${pct(b.aim)}`}` : ''}.`;
  const why = hit ? ` ${strategyDef(b.id).risk}` : fit.worst && fit.worst.points < -0.02 ? ` Holding it back: ${midLabel(fit.worst.label)}.` : fit.best ? ` Helping most: ${midLabel(fit.best.label)}.` : '';
  return { label, eps: delta(eps, epsDelta), sales: delta(dollarsOf(last, 'revenue'), moneyDelta), soFar: delta(item.effects.reduce((a, e) => a + epsOf(e), 0), epsDelta), good: eps >= 0, title, text: `${heading}${why}` };
}
/** Under this, there isn't enough lined up to pay for running to one strategy. */
const FAIR = 0.25;
const midLabel = (x: string) => (/^(R&D|EBITDA)/.test(x) ? x : /^(Prices|Buybacks|Payouts|Plant spending|Cash|Companies|No money|The dividend)/.test(x) ? x[0]!.toLowerCase() + x.slice(1) : x);

export interface SumLine {
  id: 'listed' | 'older' | 'overlap';
  label: string;
  note?: string;
  value: Delta;
}

/** Your choices' EPS this quarter, in parts that add up to `total` as shown. */
function sumLines(s: Session, total: number): SumLine[] {
  const recap = (s.recap ?? []).filter((i) => !FOR_THE_STREET.has(i.kind));
  // Older saves didn't measure the latest quarter on its own.
  if (!s.ledger || !recap.length || recap.some((i) => i.epsNow === undefined)) return [];
  const listed = new Set(recap.map((i) => i.id));
  const older = s.ledger.items.filter((i) => !listed.has(i.id));
  const shown = recap.reduce((a, i) => a + i.epsNow!, 0);
  const past = older.reduce((a, i) => a + epsOf(i.effects.at(-1)!), 0);
  const [a, b, c] = roundToSum([shown, past, total - shown - past], total, centUnit()) as [number, number, number];
  // The biggest of the older ones by name, so a large sum never goes unexplained.
  const now = (i: (typeof older)[number]) => epsOf(i.effects.at(-1)!);
  const top = [...older].sort((x, y) => Math.abs(now(y)) - Math.abs(now(x)))[0];
  const named = top && Math.abs(now(top)) >= halfCent() ? `Biggest: ${top.title}, ${quarterTag(top.quarter)} (${epsDelta(now(top))}). ` : '';
  const lines: SumLine[] = [{ id: 'listed', label: 'Choices on this screen', value: delta(a, epsDelta) }];
  if (older.length) lines.push({ id: 'older', label: `${older.length} other choice${older.length === 1 ? '' : 's'}`, note: `${named}The Company tab lists each one.`, value: delta(b, epsDelta) });
  if (Math.abs(c) >= halfCent()) lines.push({ id: 'overlap', label: 'Where your choices overlap', note: 'Choices change each other, so together they do more or less than one at a time.', value: delta(c, epsDelta) });
  return lines.length > 1 ? lines : [];
}

/** Guidance, the call and Investor Day move how the Street sees you, not the business: they show in the P/E. */
const FOR_THE_STREET = new Set<RecapItem['kind']>(['guidance', 'call', 'day']);

export function decisionsView(s: Session): DecisionsView {
  const q = s.records.length - 1;
  const eps = cent(s.records[q]!.point.adjustedEps);
  const mine = s.ledger ? epsOf(s.ledger.choices[q]!) : 0;
  const without = cent(eps - cent(mine));
  const all = s.recap ?? [];
  const now = s.records[q]!.point;
  const base = s.ledger?.base;
  const share = (f: (p: PeriodPoint) => number) => f(now) / now.revenue - f(base!.point) / base!.point.revenue;
  const together = base && { sales: now.revenue - base.point.revenue, grossMargin: share(grossProfit), operatingMargin: share(operatingProfit), eps: now.adjustedEps - base.point.adjustedEps, cash: cashChange(s) - (base.cash ?? cashChange(s)) };
  const rows = all
    .filter((i) => !FOR_THE_STREET.has(i.kind))
    .map((i): DecisionRow => {
      const effects = EFFECTS.flatMap((e) => {
        const x = e.get(i) ?? 0;
        const d = delta(x, (v) => e.text(v, i));
        return d.tone === 'muted' ? [] : [{ ...d, ...(e.neutral ? { tone: 'muted' as const } : {}), size: Math.abs(x) / e.size }];
      })
        .sort((a, b) => b.size - a.size)
        .slice(0, EFFECTS_SHOWN);
      const plan = planLine(i, q);
      return { item: i, verdict: verdict(i, q), soFar: delta(i.eps, epsDelta), now: i.epsNow === undefined ? null : delta(i.epsNow, centsNow), faded: verdict(i, q) === 'paying' && i.quarters > 1 && i.epsNow !== undefined && i.epsNow < (0.3 * i.eps) / i.quarters, effects, marks: i.marks ? [markRow('This qtr', i.marks.now), ...(i.quarters > 1 ? [markRow('So far', i.marks.all)] : [])] : [], ...(i.credibilityWhy && q - (i.credibilityAt ?? q) < 4 ? { trust: i.credibilityWhy } : {}), ...(plan ? { plan } : {}) };
    })
    .sort((a, b) => Math.abs(b.item.eps) - Math.abs(a.item.eps));
  const strategy = strategyEffect(s);
  return {
    eps,
    without,
    ...(strategy ? { strategy } : {}),
    you: delta(cent(eps - without), epsDelta),
    groups: VERDICTS.map((v) => ({ ...v, rows: rows.filter((r) => r.verdict === v.id) })).filter((g) => g.rows.length > 0),
    sum: sumLines(s, cent(eps - without)),
    ...(together ? { total: markRow('All of them', together) } : {}),
  };
}

