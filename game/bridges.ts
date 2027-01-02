/**
 * The growth bridges on the quarter recap: which two quarters to compare, and the rows as shown.
 * The maths is engine/bridge.ts. Here the bars are rounded so that what you read also adds up.
 */
import { businesses, type Whose, whoseDeals, yourStrategy } from './whose';
import { unitDef } from './units';
import { epsBridge, grossProfit, revenueBridge, specialItems, type EpsBarId, type RevenueBridge, type SourceKind, type SpecialId } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { pointAt } from './restated';
import { COMPANY, type Session } from './session';
import { grossCauses } from './margins';
import { cent, centUnit, dollars, money, moneyDelta, moneyUnit, nearest, pct, pctDelta, quarterTag } from './format';

export type BridgePeriod = 'quarter' | 'year' | 'tenure';
export const PERIODS: { id: BridgePeriod; label: string }[] = [
  { id: 'quarter', label: 'vs last quarter' },
  { id: 'year', label: 'vs last year' },
  { id: 'tenure', label: 'Tenure to date' },
];

export { pointAt };
export const pointLabel = (q: number) => (q >= 0 ? quarterTag(q) : `Q${q + 5} before you`);

export interface BridgeEnds {
  from: PeriodPoint;
  to: PeriodPoint;
  fromLabel: string;
  toLabel: string;
  /** Whose deals are in between, and whether you have had a main strategy of your own. */
  whose: Whose;
  strategy: boolean;
}

/** The two quarters compared, like for like: the latest one, against the last, the same one a year ago, or the one before your first. */
export function bridgeEnds(s: Session, period: BridgePeriod): BridgeEnds {
  const q = s.records.length - 1;
  const from = period === 'quarter' ? q - 1 : period === 'year' ? q - 4 : -1;
  return { from: pointAt(s, from), to: pointAt(s, q), fromLabel: pointLabel(from), toLabel: pointLabel(q), whose: whoseDeals(s, from), strategy: yourStrategy(s) };
}

/** Round values to `unit` so they add up exactly to the rounded total (largest remainders take the difference). */
export function roundToSum(values: number[], total: number, unit: number): number[] {
  const goal = Math.round(total / unit);
  const out = values.map((v) => Math.round(v / unit));
  let gap = goal - out.reduce((a, x) => a + x, 0);
  // Nothing to share out: a missing number would never close the gap.
  if (!Number.isFinite(gap) || !values.length) return values.map((v) => (Number.isFinite(v) ? Math.round(v / unit) * unit + 0 : 0));
  // A gap far past rounding (the parts don't belong to the total): share out the bulk evenly, or the loop below runs for ages.
  if (Math.abs(gap) > 100 * values.length) {
    const each = Math.trunc(gap / values.length);
    for (let i = 0; i < out.length; i++) out[i]! += each;
    gap = goal - out.reduce((a, x) => a + x, 0);
    if (Math.abs(gap) > values.length) return out.map((x) => x * unit + 0); // past what a number can hold exactly
  }
  const order = values.map((v, i) => ({ i, rest: v / unit - out[i]! }));
  while (gap !== 0) {
    const dir = Math.sign(gap);
    order.sort((a, b) => dir * (b.rest - a.rest));
    out[order[0]!.i]! += dir;
    order[0]!.rest -= dir;
    gap -= dir;
  }
  return out.map((x) => x * unit + 0); // + 0: no negative zeros
}

export interface BridgeRow {
  id: string;
  label: string;
  value: number;
  kind?: SourceKind;
  /** What was behind the bar, in a line. */
  note?: string;
}

export interface Bridge {
  from: number;
  to: number;
  fromLabel: string;
  toLabel: string;
  rows: BridgeRow[];
}

const EPS_LABEL: Record<EpsBarId | 'bought' | 'issued', string> = {
  bought: 'Buybacks',
  issued: 'New shares',
  volume: 'Volume',
  acquisitions: 'Deals and exits',
  price: 'Price',
  grossMargin: 'Gross margin',
  sga: 'SG&A',
  rd: 'R&D',
  interest: 'Interest',
  tax: 'Tax rate',
  shares: 'Share count',
  oneTime: 'One-off costs',
};

export interface EpsView extends Bridge {
  /** The share count as one bar, for naming what did most: the two parts of it often cancel out. */
  net: BridgeRow[];
  /** Totals as shown, by kind of source. */
  quality: number;
  engineering: number;
  other: number;
  /** One sentence on where the change came from. */
  story: string;
}


const listUnits = (rows: { label: string; x: number }[], fmt: (x: number) => string) => rows.map((r) => `${r.label} ${fmt(r.x)}`).join(', ');

/** What moved the gross margin, by name and in dollars. */
function grossNote({ from: a, to: b, whose, strategy }: BridgeEnds, was: string, is: string): string {
  const causes = grossCauses(a, b, whose, strategy).slice(0, 3);
  const head = `Gross margin went from ${was} to ${is}, price included.`;
  return causes.length ? `${head} Besides price: ${causes.map((c) => `${c.text} (${moneyDelta(c.dollars)})`).join(', ')}.` : head;
}

/** More earned on cash than the debt costs: that is income, not a negative cost. */
export const earnsInterest = (x: number) => nearest(x) < 0;
/** "Net interest: $30M, up from $24M", or "Interest income: $24M, up from $23M" when money comes in. */
export function interestText(was: number, now: number): string {
  const [a, b] = [earnsInterest(was), earnsInterest(now)];
  if (a !== b && nearest(was)) return b ? `Interest income: ${money(-now)}, where it cost ${money(was)} before` : `Net interest: ${money(now)}, where it brought in ${money(-was)} before`;
  const [x, y] = b || a ? [-was, -now] : [was, now];
  return `${b || a ? 'Interest income' : 'Net interest'}: ${money(y)}, ${nearest(x) === nearest(y) ? 'about the same' : `${y > x ? 'up' : 'down'} from ${money(x)}`}`;
}

/** What drove each bar, from the two quarters themselves. */
function epsNotes(e: BridgeEnds, rev: RevenueBridge): Record<EpsBarId | 'bought' | 'issued', string> {
  const { from: a, to: b } = e;
  const unit = (id: string, p: PeriodPoint) => p.units.find((u) => u.id === id);
  // The units that moved most, in the direction of the whole and against it.
  const movers = (of: (u: RevenueBridge['units'][number]) => number) =>
    rev.units
      .filter((u) => u.from > 0 && u.to > 0)
      .map((u) => ({ label: unitShort(u.id), x: of(u) / u.from }))
      .filter((r) => Math.abs(r.x) >= 0.0005)
      .sort((x, y) => Math.abs(y.x) - Math.abs(x.x))
      .slice(0, 3);
  const opened = b.units.filter((u) => u.revenue > 0 && !(unit(u.id, a)?.revenue ?? 0)).map((u) => unitShort(u.id));
  const [v, p] = [movers((u) => u.volume), movers((u) => u.price)];
  const bought = rev.units.filter((u) => u.acquisitions > 0.5);
  const left = rev.units.filter((u) => u.acquisitions < -0.5);
  const gm = (x: PeriodPoint) => pct(grossProfit(x) / x.revenue, 1);
  const spend = (x: number, y: number) => `${money(y)}, ${nearest(x) === nearest(y) ? 'about the same' : `${y > x ? 'up' : 'down'} from ${money(x)}`}`;
  const ofCount = (x: number) => `${pct(Math.abs(x) / a.shares, 1)} of all shares`;
  const [retired, issued] = [b.bought - a.bought, b.issued - a.issued];
  const withDeals = bought.length ? ` That includes ${businesses(e.whose)}, which the Deals bar counts.` : '';
  return {
    volume: `Units sold${v.length ? `: ${listUnits(v, (x) => pctDelta(x))}` : ' held level'}.${opened.length ? ` ${opened.join(' and ')} opened.` : ''}`,
    price: p.length ? `${listUnits(p, (x) => pctDelta(x))}.` : 'Prices held.',
    acquisitions: [...bought.map((u) => `${unitShort(u.id)} bought ${moneyDelta(u.acquisitions).slice(1)} of sales`), ...left.map((u) => `${unitShort(u.id)} took ${money(-u.acquisitions)} of sales with it`)].join('. ') + (bought.length + left.length ? '. This is what those sales earn, before interest.' : ''),
    grossMargin: grossNote(e, gm(a), gm(b)),
    sga: `Selling and overhead: ${spend(a.sga, b.sga)}.${withDeals}`,
    rd: `${spend(a.rd, b.rd)}.${withDeals}${b.rd > a.rd && !withDeals ? ' It cuts EPS now and pays off later.' : ''}`,
    interest: `${interestText(a.interest, b.interest)}.${b.interest > a.interest && b.interest > 0 && bought.length ? ` Some of it pays for ${businesses(e.whose)}.` : ''}`,
    tax: pct(a.taxRate, 1) === pct(b.taxRate, 1) ? `Still ${pct(b.taxRate, 1)}.` : `From ${pct(a.taxRate, 1)} to ${pct(b.taxRate, 1)}.`,
    shares: '',
    bought: retired < 0.0005 * a.shares ? 'Next to nothing was bought back.' : `Buybacks retired ${ofCount(retired)}. What they cost in interest is in the Interest bar.`,
    issued: issued < 0.0005 * a.shares ? 'Hardly any new shares.' : `Issued to employees, or sold for cash: ${ofCount(issued)}.`,
    oneTime: 'Costs of this quarter’s choices that shouldn’t repeat.',
  };
}

export function epsView(s: Session, period: BridgePeriod): EpsView {
  const e = bridgeEnds(s, period);
  const b = epsBridge(e.from, e.to, 'adjusted');
  const notes = epsNotes(e, revenueBridge(e.from, e.to));
  const from = cent(b.from);
  const to = cent(b.to);
  // The share count in its two parts: what you bought back, and everything issued.
  const parts = b.bars.flatMap((x): { id: EpsBarId | 'bought' | 'issued'; value: number; kind: SourceKind }[] => (x.id === 'shares' ? [{ ...x, id: 'bought', value: b.buybacks }, { ...x, id: 'issued', value: x.value - b.buybacks }] : [x]));
  const shown = roundToSum(parts.map((x) => x.value), to - from, centUnit());
  const rows: BridgeRow[] = parts
    .map((x, i) => ({ id: x.id, label: EPS_LABEL[x.id], value: shown[i]!, kind: x.kind, note: notes[x.id] }))
    .filter((r) => (r.id !== 'acquisitions' && r.id !== 'oneTime') || r.value !== 0);
  const net = rows.flatMap((r): BridgeRow[] => (r.id === 'issued' ? [] : r.id === 'bought' ? [{ ...r, id: 'shares', label: EPS_LABEL.shares, value: cent(r.value + rows.find((x) => x.id === 'issued')!.value) }] : [r]));
  const total = (k: SourceKind) => cent(rows.filter((r) => r.kind === k).reduce((a, r) => a + r.value, 0));
  const quality = total('quality');
  const engineering = total('engineering');
  const other = total('neutral');
  return {
    from,
    to,
    fromLabel: e.fromLabel,
    toLabel: e.toLabel,
    rows,
    net,
    quality,
    engineering,
    other,
    story: epsStory(cent(to - from), quality, engineering, net, { interest: interestWords(e), acquisitions: [businesses(e.whose, 'bought or left'), businesses(e.whose, 'bought or left')] }),
  };
}

/** Bars in words, as what pulled EPS down and what lifted it. */
const EPS_WORDS: Record<EpsBarId, [down: string, up: string]> = {
  volume: ['lower volume', 'higher volume'],
  acquisitions: ['the businesses you bought or left', 'the businesses you bought or left'],
  price: ['lower prices', 'higher prices'],
  grossMargin: ['gross margin', 'gross margin'],
  sga: ['SG&A', 'lower SG&A'],
  rd: ['R&D', 'lower R&D'],
  interest: ['higher interest', 'lower interest'],
  tax: ['a higher tax rate', 'a lower tax rate'],
  shares: ['a higher share count', 'a lower share count'],
  oneTime: ['one-off costs', 'fewer one-off costs'],
};

type Said = Partial<Record<EpsBarId, [down: string, up: string]>>;
const interestWords = (e: BridgeEnds): [string, string] => (earnsInterest(e.to.interest) || earnsInterest(e.from.interest) ? ['less interest income', 'more interest income'] : EPS_WORDS.interest);

/** The largest bars in one direction, with their size as shown: one, or two if the second is at least half the first. */
function biggest(rows: BridgeRow[], sign: 1 | -1, said: Said): string {
  const [a, b] = rows.filter((r) => r.value * sign > 0).sort((x, y) => sign * (y.value - x.value));
  const name = (r: BridgeRow) => `${(said[r.id as EpsBarId] ?? EPS_WORDS[r.id as EpsBarId])[sign < 0 ? 0 : 1]} (${sign < 0 ? '−' : '+'}${dollars(Math.abs(r.value))})`;
  if (!a) return '';
  return b && Math.abs(b.value) >= Math.abs(a.value) / 2 ? `${name(a)} and ${name(b)}` : name(a);
}

/** One sentence on the change, naming the bars that actually did it. */
export function epsStory(change: number, quality: number, engineering: number, rows: BridgeRow[], said: Said = {}): string {
  if (change === 0) return 'EPS is flat.';
  const moved = `EPS is ${change > 0 ? 'up' : 'down'} ${dollars(Math.abs(change))}.`;
  if (change > 0) {
    const lead = `Biggest lift: ${biggest(rows, 1, said)}.`;
    if (engineering >= change * 0.5 && engineering > quality) return `${moved} Most of it is financial engineering, not the business. ${lead} The Street won’t pay much for that.`;
    if (quality >= change * 0.5) return `${moved} Most of it came from the business itself. ${lead}`;
    return `${moved} ${lead}`;
  }
  return `${moved} Biggest drag: ${biggest(rows, -1, said)}.${engineering > 0 && quality < 0 ? ' Financial engineering hid some of it.' : ''}`;
}

const unitShort = (id: string) => unitDef(id)?.short ?? id;

export interface RevenueView {
  byUnit: Bridge;
  byDriver: Bridge;
  /** Each unit's change by driver ($M). Rows and columns add up. */
  table: { id: string; label: string; volume: number; price: number; acquisitions: number; total: number }[];
  /** Growth in %, the way 3M reports it: organic (volume and price), then deals and exits, then the total. The last row is the company. */
  growth: GrowthRow[];
  /** Whether a business was bought or left in between. */
  deals: boolean;
  story: string;
}

export interface GrowthRow {
  id: string;
  label: string;
  volume: number;
  price: number;
  organic: number;
  deals: number;
  total: number;
  /** Opened or left in between: a growth rate says nothing. */
  note?: 'New' | 'Left';
}

/** A row's rates in % to a tenth, so that volume + price = organic, and organic + deals = total, as shown. */
function growthRow(id: string, label: string, from: number, to: number, volume: number, price: number, deals: number): GrowthRow {
  if (from <= 0) return { id, label, volume: 0, price: 0, organic: 0, deals: 0, total: 0, note: 'New' };
  const [v, p, d] = roundToSum([volume / from, price / from, deals / from], (to - from) / from, 0.001) as [number, number, number];
  return { id, label, volume: v, price: p, organic: v + p, deals: d, total: v + p + d, ...(to <= 0 ? { note: 'Left' as const } : {}) };
}

function salesStory(all: GrowthRow, rows: GrowthRow[], deals: boolean, whose: Whose): string {
  const live = rows.filter((r) => !r.note).sort((a, b) => b.organic - a.organic);
  const [top, last] = [live[0], live.at(-1)];
  const flat = Math.abs(all.organic) < 0.0005;
  const verb = (x: number) => (x > 0 ? 'grew' : 'shrank');
  const head = deals
    ? `Sales ${Math.abs(all.total) < 0.0005 ? 'were flat' : `${verb(all.total)} ${pctDelta(Math.abs(all.total)).slice(1)}`}. Without ${businesses(whose, 'bought or left')}, they ${flat ? 'were flat' : `${verb(all.organic)} ${pctDelta(Math.abs(all.organic)).slice(1)}`}: that is organic growth.`
    : `Sales ${flat ? 'were flat' : `${verb(all.organic)} ${pctDelta(Math.abs(all.organic)).slice(1)}`}, all of it organic: ${pctDelta(all.volume)} from volume and ${pctDelta(all.price)} from price.`;
  if (!top || !last || top === last) return head;
  return `${head} ${top.label} did best (${pctDelta(top.organic)}), ${last.label} worst (${pctDelta(last.organic)}).`;
}

/** Revenue from one quarter to another: by business unit, by driver, and both at once ($M). */
export function revenueView(s: Session, period: BridgePeriod): RevenueView {
  const e = bridgeEnds(s, period);
  const b = revenueBridge(e.from, e.to);
  const from = nearest(b.from);
  const to = nearest(b.to);
  const cells = roundToSum(b.units.flatMap((u) => [u.volume, u.price, u.acquisitions]), to - from, moneyUnit());
  const table = b.units.map((u, i) => {
    const [volume, price, acquisitions] = cells.slice(3 * i, 3 * i + 3) as [number, number, number];
    return { id: u.id, label: unitShort(u.id), volume, price, acquisitions, total: nearest(volume + price + acquisitions) };
  });
  const sum = (k: 'volume' | 'price' | 'acquisitions') => nearest(table.reduce((a, r) => a + r[k], 0));
  const ends = { from, to, fromLabel: e.fromLabel, toLabel: e.toLabel };
  const growth = b.units.filter((u) => u.from > 0 || u.to > 0).map((u) => growthRow(u.id, unitShort(u.id), u.from, u.to, u.volume, u.price, u.acquisitions));
  const all = growthRow('all', 'Company', b.from, b.to, b.volume, b.price, b.acquisitions);
  const deals = b.units.some((u) => Math.abs(u.acquisitions) > 0.5);
  return {
    byUnit: { ...ends, rows: table.filter((_, i) => b.units[i]!.from > 0 || b.units[i]!.to > 0).map((r) => ({ id: r.id, label: r.label, value: r.total })) },
    byDriver: {
      ...ends,
      rows: [
        { id: 'volume', label: 'Volume', value: sum('volume') },
        { id: 'price', label: 'Price', value: sum('price') },
        ...(deals ? [{ id: 'acquisitions', label: 'Deals and exits', value: sum('acquisitions') }] : []),
      ],
    },
    table,
    growth: [...growth, all],
    deals,
    story: salesStory(all, growth, deals, e.whose),
  };
}

export const SPECIAL: Record<SpecialId, [label: string, note: string]> = {
  deal: ['Deal costs', 'Bankers, lawyers and claims that came with a business.'],
  integration: ['Integration costs', 'Folding in the businesses you bought.'],
  exit: ['Exit costs', 'Splitting off a business and cutting what it leaves behind.'],
  amortization: ['Amortization', 'Bought customer lists, patents and brands, written down over 10 years. No cash goes out.'],
  gain: ['Gain on a sale', 'What a business sold for above its value on the books. Taken out: it won’t repeat.'],
  restructuring: ['Restructuring', 'Severance and closing costs.'],
  legal: ['Legal and other charges', 'Settlements, recalls and other one-time charges.'],
  impairment: ['Goodwill write-off', 'A deal that isn’t worth what you paid. No cash goes out.'],
};

export interface GaapView extends Bridge {
  /** The same two numbers a year ago, when there are records of it. */
  ago?: { gaap: number; adjusted: number };
}

/** The latest quarter's EPS as reported under GAAP, and each special item on the way to adjusted EPS. */
export function gaapView(s: Session): GaapView {
  const r = s.records.at(-1)!;
  const [from, to] = [cent(r.point.eps), cent(r.point.adjustedEps)];
  const items = specialItems(r.income, r.point);
  const shown = roundToSum(items.map((x) => x.perShare), to - from, centUnit());
  const rows = items.map((x, i) => ({ id: x.id, label: SPECIAL[x.id][0], value: shown[i]!, note: SPECIAL[x.id][1] })).filter((x) => x.value !== 0);
  const then = s.records.length > 4 ? pointAt(s, s.records.length - 5) : undefined;
  return { from, to, fromLabel: 'Reported (GAAP)', toLabel: 'Adjusted', rows, ...(then ? { ago: { gaap: cent(then.eps), adjusted: cent(then.adjustedEps) } } : {}) };
}
