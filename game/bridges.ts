/**
 * The growth bridges on the quarter recap: which two quarters to compare, and the rows as shown.
 * The maths is engine/bridge.ts. Here the bars are rounded so that what you read also adds up.
 */
import { unitDef } from './units';
import { epsBridge, revenueBridge, type EpsBarId, type SourceKind } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { COMPANY, type Session } from './session';
import { quarterTag } from './format';

export type BridgePeriod = 'quarter' | 'year' | 'tenure';
export const PERIODS: { id: BridgePeriod; label: string }[] = [
  { id: 'quarter', label: 'vs last quarter' },
  { id: 'year', label: 'vs last year' },
  { id: 'tenure', label: 'Tenure to date' },
];

/** A quarter by index; the four before you took over are −4 to −1. */
const pointAt = (s: Session, q: number): PeriodPoint => (q >= 0 ? s.records[q]!.point : s.before.at(q)!);
const pointLabel = (q: number) => (q >= 0 ? quarterTag(q) : `Q${q + 5} before you`);

export interface BridgeEnds {
  from: PeriodPoint;
  to: PeriodPoint;
  fromLabel: string;
  toLabel: string;
}

/** The two quarters compared: the latest one, against the last, the same one a year ago, or the one before your first. */
export function bridgeEnds(s: Session, period: BridgePeriod): BridgeEnds {
  const q = s.records.length - 1;
  const from = period === 'quarter' ? q - 1 : period === 'year' ? q - 4 : -1;
  return { from: pointAt(s, from), to: pointAt(s, q), fromLabel: pointLabel(from), toLabel: pointLabel(q) };
}

/** Round values to `unit` so they add up exactly to the rounded total (largest remainders take the difference). */
export function roundToSum(values: number[], total: number, unit: number): number[] {
  const goal = Math.round(total / unit);
  const out = values.map((v) => Math.round(v / unit));
  let gap = goal - out.reduce((a, x) => a + x, 0);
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
}

export interface Bridge {
  from: number;
  to: number;
  fromLabel: string;
  toLabel: string;
  rows: BridgeRow[];
}

const EPS_LABEL: Record<EpsBarId, string> = {
  volume: 'Volume',
  acquisitions: 'Acquisitions',
  price: 'Price',
  grossMargin: 'Gross margin',
  sga: 'SG&A',
  rd: 'R&D',
  interest: 'Interest',
  tax: 'Tax rate',
  shares: 'Share count',
  oneTime: 'One-time items',
};

export interface EpsView extends Bridge {
  /** Totals as shown, by kind of source. */
  quality: number;
  engineering: number;
  other: number;
  buybacks: number;
  dilution: number;
  /** Adjusted EPS at the end, for the note on what reported EPS includes. */
  adjusted: number;
  /** One sentence on where the change came from. */
  story: string;
}

const cents = (x: number) => Math.round(x * 100) / 100;
const usd = (x: number) => `$${Math.abs(x).toFixed(2)}`;

export function epsView(s: Session, period: BridgePeriod): EpsView {
  const e = bridgeEnds(s, period);
  const b = epsBridge(e.from, e.to);
  const from = cents(b.from);
  const to = cents(b.to);
  const shown = roundToSum(b.bars.map((x) => x.value), to - from, 0.01);
  const rows: BridgeRow[] = b.bars
    .map((x, i) => ({ id: x.id, label: EPS_LABEL[x.id], value: shown[i]!, kind: x.kind }))
    .filter((r) => r.id !== 'acquisitions' || r.value !== 0);
  const total = (k: SourceKind) => cents(rows.filter((r) => r.kind === k).reduce((a, r) => a + r.value, 0));
  const quality = total('quality');
  const engineering = total('engineering');
  const other = total('neutral');
  return {
    from,
    to,
    fromLabel: e.fromLabel,
    toLabel: e.toLabel,
    rows,
    quality,
    engineering,
    other,
    // The two parts add up to the bar as shown.
    buybacks: cents((rows.find((r) => r.id === 'shares')?.value ?? 0) - cents(b.dilution)),
    dilution: cents(b.dilution),
    adjusted: e.to.adjustedEps,
    story: epsStory(cents(to - from), quality, engineering, rows),
  };
}

/** Bars in words, as what pulled EPS down and what lifted it. */
const EPS_WORDS: Record<EpsBarId, [down: string, up: string]> = {
  volume: ['lower volume', 'higher volume'],
  acquisitions: ['acquisitions', 'acquisitions'],
  price: ['lower prices', 'higher prices'],
  grossMargin: ['gross margin', 'gross margin'],
  sga: ['SG&A', 'lower SG&A'],
  rd: ['R&D', 'lower R&D'],
  interest: ['interest', 'lower interest'],
  tax: ['a higher tax rate', 'a lower tax rate'],
  shares: ['a higher share count', 'a lower share count'],
  oneTime: ['one-time items', 'one-time items'],
};

/** The largest bars in one direction, with their size as shown: one, or two if the second is at least half the first. */
function biggest(rows: BridgeRow[], sign: 1 | -1): string {
  const [a, b] = rows.filter((r) => r.value * sign > 0).sort((x, y) => sign * (y.value - x.value));
  const name = (r: BridgeRow) => `${EPS_WORDS[r.id as EpsBarId][sign < 0 ? 0 : 1]} (${sign < 0 ? '−' : '+'}${usd(r.value)})`;
  if (!a) return '';
  return b && Math.abs(b.value) >= Math.abs(a.value) / 2 ? `${name(a)} and ${name(b)}` : name(a);
}

/** One sentence on the change, naming the bars that actually did it. */
export function epsStory(change: number, quality: number, engineering: number, rows: BridgeRow[]): string {
  if (change === 0) return 'EPS is flat.';
  const moved = `EPS is ${change > 0 ? 'up' : 'down'} ${usd(change)}.`;
  if (change > 0) {
    const lead = `Biggest lift: ${biggest(rows, 1)}.`;
    if (engineering >= change * 0.5 && engineering > quality) return `${moved} Most of it is financial engineering, not the business. ${lead} The Street won’t pay much for that.`;
    if (quality >= change * 0.5) return `${moved} Most of it came from the business itself. ${lead}`;
    return `${moved} ${lead}`;
  }
  return `${moved} Biggest drag: ${biggest(rows, -1)}.${engineering > 0 && quality < 0 ? ' Financial engineering hid some of it.' : ''}`;
}

const unitShort = (id: string) => unitDef(id)?.short ?? id;

export interface RevenueView {
  byUnit: Bridge;
  byDriver: Bridge;
  /** Each unit's change by driver ($M). Rows and columns add up. */
  table: { id: string; label: string; volume: number; price: number; acquisitions: number; total: number }[];
}

/** Revenue from one quarter to another: by business unit, by driver, and both at once ($M). */
export function revenueView(s: Session, period: BridgePeriod): RevenueView {
  const e = bridgeEnds(s, period);
  const b = revenueBridge(e.from, e.to);
  const from = Math.round(b.from);
  const to = Math.round(b.to);
  const cells = roundToSum(b.units.flatMap((u) => [u.volume, u.price, u.acquisitions]), to - from, 1);
  const table = b.units.map((u, i) => {
    const [volume, price, acquisitions] = cells.slice(3 * i, 3 * i + 3) as [number, number, number];
    return { id: u.id, label: unitShort(u.id), volume, price, acquisitions, total: volume + price + acquisitions };
  });
  const sum = (k: 'volume' | 'price' | 'acquisitions') => table.reduce((a, r) => a + r[k], 0);
  const ends = { from, to, fromLabel: e.fromLabel, toLabel: e.toLabel };
  return {
    byUnit: { ...ends, rows: table.map((r) => ({ id: r.id, label: r.label, value: r.total })) },
    byDriver: {
      ...ends,
      rows: [
        { id: 'volume', label: 'Volume', value: sum('volume') },
        { id: 'price', label: 'Price', value: sum('price') },
        { id: 'acquisitions', label: 'Acquisitions', value: sum('acquisitions') },
      ],
    },
    table,
  };
}
