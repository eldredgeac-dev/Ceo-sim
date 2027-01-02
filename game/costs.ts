/**
 * "Where the money goes" (design doc §5.2): last quarter's income statement as a player reads it. Each line in dollars and as a
 * share of sales, against another quarter or the rivals, and behind each line what is in it, what moved it and which choices
 * reach it. Built from the same figures as the slides and rounded the same way, so the two always agree. Pure.
 */
import { businesses, whoseDeals, yourStrategy } from './whose';
import { quarterInterest } from '../engine/portfolio';
import { mean } from '../engine/metrics';
import type { CostDetail, InterestBill, PeriodPoint } from '../engine/types';
import { defaultEngineParams as ENGINE } from '../data/industrial';
import { earnsInterest, epsView, gaapView, pointAt, pointLabel, revenueView, roundToSum, SPECIAL } from './bridges';
import type { SpecialId } from '../engine/bridge';
import { dollarsOf, epsOf, grossProfit, operatingProfit, partOf, noEffect, type Effect } from './ledger';
import { grossCauses } from './margins';
import { capitalize, cent, centUnit, money, moneyUnit, nearest, pct, ptsDelta, quarterTag } from './format';
import { lengthOf } from './length';
import { peerView, type PeerRow } from './peers';
import { rivalSpec } from './rivals';
import { unitDef } from './units';
import type { Session } from './session';

export type Against = 'quarter' | 'year' | 'rivals';
export const AGAINST: { id: Against; label: string }[] = [
  { id: 'quarter', label: 'vs last quarter' },
  { id: 'year', label: 'vs last year' },
  { id: 'rivals', label: 'vs rivals' },
];

export type LineId = 'sales' | 'cogs' | 'gross' | 'sga' | 'rd' | 'depreciation' | 'operating' | 'special' | 'gain' | 'interest' | 'tax' | 'minority' | 'profit';
/** Lines that are a result, not a cost: more is better. */
const RESULTS: LineId[] = ['sales', 'gross', 'operating', 'profit'];
const LABEL: Record<LineId, string> = {
  sales: 'Sales',
  cogs: 'Cost of goods',
  gross: 'Gross profit',
  sga: 'SG&A',
  rd: 'R&D',
  depreciation: 'Depreciation',
  operating: 'Operating profit',
  special: 'Special items',
  gain: 'Gain on a sale',
  interest: 'Interest',
  tax: 'Taxes',
  minority: 'Outside owners’ share',
  profit: 'Profit',
};
/** What a line is, for someone who has never read one. */
export const MEANING: Record<LineId, string> = {
  sales: 'What customers paid you.',
  cogs: 'Making what you sold: materials, energy and factory pay.',
  gross: 'What is left after making the products.',
  sga: 'Selling, general and administrative: salespeople, offices, head office and most of what your decisions cost.',
  rd: 'Developing new products.',
  depreciation: 'Plants and machines wearing out. No cash goes out.',
  operating: 'What the business itself earns, before special items, interest and tax. The slides call its share of sales the adjusted operating margin.',
  special: 'Costs outside the normal business. The Street leaves them out of adjusted EPS.',
  gain: 'What a business you sold brought in above its value on the books, after tax. It happens once, so adjusted EPS leaves it out.',
  interest: 'What your debt costs, less what your cash earns.',
  tax: 'Taxes on the profit that is left.',
  minority: 'The part of a listed group’s profit that belongs to its outside shareholders.',
  profit: 'What is left for shareholders.',
};
/** Where to go to change a line. */
export const LEVERS: Record<LineId, string> = {
  sales: 'Prices, new products, the sales force, deals, and which groups you invest in.',
  cogs: 'Efficiency and automation programs, plant upkeep, and morale. Higher prices cut it too: you sell fewer units, so you make fewer.',
  gross: 'Everything that moves sales or the cost of goods.',
  sga: 'Cost cuts, the sales force, pay and hiring, and the price of programs and cards.',
  rd: 'The R&D budget of each group, and putting a group on “Invest” or “Harvest”.',
  depreciation: 'Capital spending. More plant means more of this for years, and less means it shrinks slowly.',
  operating: 'Every line above it.',
  special: 'Restructuring, deals, exits, and how you settle claims.',
  gain: 'Selling a business for more than its value on the books.',
  interest: 'Borrowing or repaying, bonds or bank loans when debt comes due, and keeping your credit rating. Buybacks and deals paid with debt raise it.',
  tax: 'Mostly not yours to move. It follows profit, and the rate wobbles a little each quarter.',
  minority: 'Listing part of a group, or buying it back.',
  profit: 'Every line above it.',
};

/** What the statement needs of a quarter: every line signed so that sales less the costs is the profit. */
type Lines = Record<LineId, number>;
function linesOf(p: PeriodPoint): Lines {
  const operating = operatingProfit(p);
  const special = p.charges + p.impairment + (p.amortization ?? 0);
  // What a sold business made over its books, after its own tax: signed like the costs, so a gain is below zero.
  const gain = 0 - (p.gain ?? 0);
  const tax = taxable(p) * p.taxRate;
  const minority = (p.minority ?? 0) * (1 - p.taxRate);
  return {
    sales: p.revenue, cogs: p.cogs, gross: grossProfit(p), sga: p.sga + p.oneOffOpex, rd: p.rd, depreciation: p.depreciation, operating,
    special, gain, interest: p.interest, tax, minority, profit: operating - special - gain - p.interest - tax - minority,
  };
}
/** What the usual tax rate applies to: write-offs of goodwill don't count, and a gain is taxed on its own. */
const taxable = (p: PeriodPoint) => operatingProfit(p) - p.charges - (p.amortization ?? 0) - p.interest;

/** Lines rounded so the column adds up as read. The results match the slides, so the small differences land in costs. */
function rounded(x: Lines, unit: number): Lines {
  const r = (v: number) => Math.round(v / unit);
  const n = { ...x };
  for (const k of ['sales', 'gross', 'sga', 'rd', 'operating', 'special', 'gain', 'interest', 'minority', 'profit'] as const) n[k] = r(x[k]);
  n.cogs = n.sales - n.gross;
  n.depreciation = n.gross - n.sga - n.rd - n.operating;
  n.tax = n.operating - n.special - n.gain - n.interest - n.minority - n.profit;
  for (const k of Object.keys(n) as LineId[]) n[k] = unit < 1 ? Math.round(n[k] * unit * 1e6) / 1e6 + 0 : n[k] * unit + 0;
  return n;
}
const shares = (x: Lines): Lines => Object.fromEntries((Object.keys(x) as LineId[]).map((k) => [k, x[k] / x.sales])) as Lines;

export interface Cell {
  /** $M, as shown. Missing for the rivals' average, which is only a share. */
  dollars?: number;
  /** Share of sales, to a tenth of a point. */
  share: number;
}
export type Tone = 'gain' | 'loss' | 'muted';
export interface CostLine {
  id: LineId;
  label: string;
  /** A result (sales, a profit) or a cost. */
  result: boolean;
  now: Required<Cell>;
  then: Cell;
  /** Against the other quarter in $M and points, or against the rivals in points only. */
  change: Cell;
  tone: Tone;
  /** A gain on a sale, or interest when more comes in than goes out: read it as income, with its sign turned round. */
  income?: boolean;
}

export interface Slice {
  id: LineId;
  label: string;
  cents: number;
}

export interface CostView {
  quarter: number;
  against: Against;
  /** The other column's name. */
  thenLabel: string;
  lines: CostLine[];
  /** Reported EPS and the slides' adjusted EPS, in $. */
  eps: { reported: number; adjusted: number; then?: { reported: number; adjusted: number } };
  /** Growth in EPS and in sales against the rivals' (only against them). */
  growth?: PeerRow[];
  /** Each $1 of sales, in cents. The last slice is what you kept (or below zero, lost). */
  dollar: Slice[];
  headline: string;
  /** A gain or loss on a sold business, which the picture and the words leave out. */
  apart?: string;
  story: string;
}

const tenth = (x: number) => Math.round(x * 1000) / 1000 + 0;

/** R&D is a choice, not a waste; depreciation follows old choices and taxes follow profit. None is good or bad by itself. */
function toneFor(id: LineId, share: number, dollars: number | undefined): Tone {
  if (id === 'rd' || id === 'depreciation' || id === 'tax') return 'muted';
  const x = id === 'sales' ? (dollars ?? 0) : share;
  if (Math.abs(x) < 0.0005) return 'muted';
  return x > 0 === RESULTS.includes(id) ? 'gain' : 'loss';
}

const rivalPoints = (s: Session) => s.rivals.flatMap((r) => (r.state.trailing.at(-1) ? [{ name: rivalSpec(r.id).short, point: r.state.trailing.at(-1)!.point }] : []));
/** The quarter to compare with, by index (−4 to −1 are the year before you). */
const back = (s: Session, a: 'quarter' | 'year') => s.records.length - (a === 'quarter' ? 2 : 5);

/** Null before the first quarter is played. */
export function costView(s: Session, against: Against): CostView | null {
  const q = s.records.length - 1;
  if (q < 0) return null;
  const me = s.records[q]!.point;
  const [now, nowShare] = [rounded(linesOf(me), moneyUnit()), rounded(shares(linesOf(me)), 0.001)];
  const rivals = against === 'rivals' ? rivalPoints(s).map((r) => shares(linesOf(r.point))) : [];
  const other = against === 'rivals' ? null : pointAt(s, back(s, against));
  const then = other && rounded(linesOf(other), moneyUnit());
  const thenShare = other ? rounded(shares(linesOf(other)), 0.001) : rounded(Object.fromEntries((Object.keys(LABEL) as LineId[]).map((k) => [k, rivals.length ? mean(rivals.map((r) => r[k])) : 0])) as Lines, 0.001);
  const lines = (Object.keys(LABEL) as LineId[])
    .filter((id) => !['special', 'gain', 'minority'].includes(id) || now[id] !== 0 || (then ? then[id] !== 0 : Math.abs(thenShare[id]) >= 0.0005))
    .map((id): CostLine => {
      const share = tenth(nowShare[id] - thenShare[id]);
      const dollars = then ? nearest(now[id] - then[id]) : undefined;
      const gained = (now[id] || thenShare[id]) <= 0;
      return {
        id, label: id === 'interest' && earnsInterest(now[id]) ? 'Interest income' : id === 'gain' && !gained ? 'Loss on a sale' : LABEL[id], result: RESULTS.includes(id), ...((id === 'interest' && earnsInterest(now[id])) || (id === 'gain' && gained) ? { income: true } : {}),
        now: { dollars: now[id], share: nowShare[id] },
        then: { ...(then ? { dollars: then[id] } : {}), share: thenShare[id] },
        change: { ...(dollars !== undefined ? { dollars } : {}), share },
        tone: toneFor(id, share, dollars),
      };
    });
  // What a sold business made over its books isn't kept out of a quarter's sales: the picture and the words leave it out.
  const gain = [me, ...(other ? [other] : [])].some((p) => p.gain);
  const plain = (p: PeriodPoint): PeriodPoint => ({ ...p, gain: 0 });
  const told = !gain ? lines : lines.map((l) => {
    const [a, b] = [rounded(shares(linesOf(plain(me))), 0.001)[l.id], other ? rounded(shares(linesOf(plain(other))), 0.001)[l.id] : l.then.share];
    return { ...l, now: { dollars: rounded(linesOf(plain(me)), moneyUnit())[l.id], share: a }, then: { ...l.then, share: b }, change: { ...l.change, share: tenth(a - b) } };
  });
  // Each $1 of sales: a line that earned money (interest on cash, a tax refund) isn't a slice.
  const paid = told.filter((l) => !l.result && l.now.dollars > 0);
  const kept = Math.round((100 * linesOf(plain(me)).profit) / me.revenue) + 0;
  const each = roundToSum(paid.map((l) => (100 * l.now.dollars) / now.sales), kept >= 0 ? 100 - kept : paid.reduce((a, l) => a + (100 * l.now.dollars) / now.sales, 0), 1);
  const dollar: Slice[] = [...paid.map((l, i) => ({ id: l.id, label: l.label, cents: each[i]! })), { id: 'profit' as const, label: kept >= 0 ? 'Yours to keep' : 'Lost', cents: kept }];
  const peers = against === 'rivals' ? (peerView(s)?.rows.filter((r) => r.id === 'eps' || r.id === 'sales') ?? []) : [];
  return {
    quarter: q,
    against,
    thenLabel: other ? pointLabel(back(s, against as 'quarter')) : 'Rivals',
    lines,
    eps: { reported: cent(me.eps), adjusted: cent(me.adjustedEps), ...(other ? { then: { reported: cent(other.eps), adjusted: cent(other.adjustedEps) } } : {}) },
    ...(peers.length ? { growth: peers } : {}),
    dollar,
    ...(me.gain ? { apart: `Not counted here: the ${money(Math.abs(me.gain))} ${me.gain > 0 ? 'you made' : 'you lost'} on the business you sold, after tax. It has its own line below and is part of the profit.` } : {}),
    headline: kept > 0 ? `You kept ${kept}¢ of every $1 of sales` : kept < 0 ? `You lost ${-kept}¢ on every $1 of sales` : 'You broke even',
    story: story(told, against, against === 'quarter' ? 'last quarter' : 'a year ago'),
  };
}

/** Each $1 of sales over the last quarters (to 0.1¢), as the slides draw it: the same shares of sales the page shows. */
export function costColumns(s: Session, n = 5): { q: number; shares: Record<'cogs' | 'sga' | 'rd' | 'depreciation' | 'operating', number> }[] {
  const last = s.records.length - 1;
  return Array.from({ length: n }, (_, i) => last - n + 1 + i).filter((q) => q >= -4).map((q) => {
    const x = rounded(shares(linesOf(pointAt(s, q))), 0.001);
    return { q, shares: { cogs: x.cogs, sga: x.sga, rd: x.rd, depreciation: x.depreciation, operating: x.operating } };
  });
}

/** What changed most as a share of sales, for the worse and for the better. */
function story(lines: CostLine[], against: Against, when: string): string {
  const costs = lines.filter((l) => !l.result && l.id !== 'tax' && l.id !== 'gain' && Math.abs(l.change.share) >= 0.0015).sort((a, b) => Math.abs(b.change.share) - Math.abs(a.change.share));
  const profit = lines.find((l) => l.id === 'profit')!.change.share;
  const by = (x: number) => ptsDelta(Math.abs(x)).slice(1);
  const share = (x: number) => `${x < 0 ? 'lose' : 'keep'} ${pct(Math.abs(x), 1)}`;
  const heavy = costs.find((l) => l.change.share > 0);
  const light = costs.find((l) => l.change.share < 0);
  const name = (l: CostLine) => (/^(SG|R&)/.test(l.label) ? l.label : l.label.toLowerCase());
  if (against === 'rivals') {
    const head = Math.abs(profit) < 0.0005 ? 'You keep as much of each $1 as your rivals do.' : `You ${share(lines.find((l) => l.id === 'profit')!.now.share)} of sales. Your rivals ${share(lines.find((l) => l.id === 'profit')!.then.share)}.`;
    return [head, heavy?.income ? `You earn less interest than they do (${by(heavy.change.share)} of sales).` : heavy ? `You spend more on ${name(heavy)} (${by(heavy.change.share)} of sales).` : '', light?.income ? `You earn more interest than they do (${by(light.change.share)} of sales).` : light ? `You spend less on ${name(light)} (${by(light.change.share)} of sales).` : ''].filter(Boolean).join(' ');
  }
  const [now, then] = (['now', 'then'] as const).map((k) => lines.find((l) => l.id === 'profit')![k].share) as [number, number];
  const head = Math.abs(profit) < 0.0005 ? `You ${now < 0 ? 'lost' : 'kept'} the same share of sales as ${when}.`
    : now >= 0 && then >= 0 ? `You kept ${pct(now, 1)} of sales, ${profit > 0 ? 'up' : 'down'} from ${pct(then, 1)} ${when}.`
      : `You ${now < 0 ? 'lost' : 'kept'} ${pct(Math.abs(now), 1)} of sales, after ${then < 0 ? 'losing' : 'keeping'} ${pct(Math.abs(then), 1)} ${when}.`;
  const parts = [heavy?.income ? `interest income shrank (${ptsDelta(-heavy.change.share)})` : heavy ? `${name(heavy)} took more (${ptsDelta(heavy.change.share)})` : '', light?.income ? `interest income grew (${ptsDelta(-light.change.share)})` : light ? `${name(light)} took less (${ptsDelta(light.change.share)})` : ''].filter(Boolean);
  return parts.length ? `${head} ${capitalize(parts.join(', and '))}.` : head;
}

// ------------------------------------------------------------------ behind a line

/** A part of a line, in $M (or $ a share when the detail is about EPS). */
export interface Piece {
  label: string;
  value: number;
  /** Its change from the other quarter, when both were recorded. */
  change?: number;
  note?: string;
}
export interface Mark {
  id: string;
  label: string;
  /** What it did to this line in the quarter, $M (or $ a share). */
  value: number;
  quarter?: number;
  by?: string;
}
export interface DebtRow {
  label: string;
  amount: number;
  rate: number;
  floating: boolean;
  /** "Y3 Q2", or in words. */
  due: string;
  /** What it cost this quarter, $M to a tenth. Missing for debt taken on since. */
  cost?: number;
}
export interface LineDetail {
  id: LineId | 'eps';
  unit: 'money' | 'eps';
  meaning: string;
  inside: Piece[];
  /** Why the line moved from the other quarter. They add up to the change shown. Empty against the rivals. */
  moved: Piece[];
  total: number;
  change: number;
  /** Each choice's effect on the line in the quarter, against never having made it, biggest first. */
  choices: Mark[];
  together: number;
  lever: string;
  debt?: { rows: DebtRow[]; earned: Piece | null; next: string };
  rivals: { name: string; dollars: number; share: number }[];
  /** Interest that comes in, or a gain on a sale: every number here counts income up and cost down. */
  income?: boolean;
  note?: string;
}

const short = (id: string) => unitDef(id)?.short ?? id;
/** Rounded so they add up to the line as shown; parts that round to nothing are left out. */
function fit(xs: Piece[], total: number, unit: number): Piece[] {
  const v = roundToSum(xs.map((x) => x.value), total, unit);
  return xs.map((x, i) => ({ ...x, value: v[i]! })).filter((x) => Math.abs(x.value) >= unit / 2);
}

interface Raw {
  p: PeriodPoint;
  d?: CostDetail | undefined;
  sbc: number;
  special?: Partial<Record<SpecialId, number>>;
  /** Running the company to one main strategy cost something that quarter. */
  focus?: boolean;
}
function rawAt(s: Session, q: number): Raw {
  if (q < 0) return { p: pointAt(s, q), sbc: 0 };
  const r = s.records[q]!;
  const i = r.income;
  const c = i.dealCharges ?? {};
  const [deal, integration, exit] = [c.deal ?? 0, c.integration ?? 0, c.exit ?? 0];
  const picked = s.history.slice(0, q + 1).filter((h) => h.strategy).at(-1)?.strategy;
  return { p: r.point, d: i.detail, focus: !!picked && picked !== 'mixed', sbc: i.sbc ?? 0, special: { restructuring: i.restructuring, deal, integration, exit, legal: i.specialCharges - deal - integration - exit, impairment: i.impairment, amortization: i.amortization ?? 0 } };
}

const ownSga = (u: PeriodPoint['units'][number]) => (u.gross ?? 0) - (u.rd ?? 0) - u.ebitda;
const known = (p: PeriodPoint) => p.units.every((u) => u.gross !== undefined || u.revenue <= 0);

/** What a line is made of, by a key that is the same in every quarter. */
function piecesOf(id: LineId, r: Raw): { key: string; label: string; value: number; note?: string }[] {
  const { p, d } = r;
  const us = p.units.filter((u) => u.revenue > 0);
  const by = (f: (u: PeriodPoint['units'][number]) => number) => us.map((u) => ({ key: u.id, label: short(u.id), value: f(u), note: `${pct(f(u) / u.revenue, 1)} of its sales` }));
  const sumOf = (f: (u: PeriodPoint['units'][number]) => number) => us.reduce((a, u) => a + f(u), 0);
  const x = linesOf(p);
  const whole = [{ key: 'all', label: LABEL[id], value: x[id] }];
  switch (id) {
    case 'sales':
      return us.map((u) => ({ key: u.id, label: short(u.id), value: u.revenue, note: `${pct(u.revenue / p.revenue)} of the total` }));
    case 'cogs': {
      if (!known(p)) return whole;
      const own = (u: PeriodPoint['units'][number]) => u.revenue - u.gross!;
      return [...by(own), { key: 'pay', label: p.cogs >= sumOf(own) ? 'Factory pay above the market' : 'Factory pay below the market', value: p.cogs - sumOf(own) }];
    }
    case 'sga': {
      if (!known(p)) return whole;
      const rest = x.sga - sumOf(ownSga);
      const own = by(ownSga).map((u) => ({ ...u, label: `Selling and overhead, ${u.label}` }));
      if (!d) return [...own, { key: 'company', label: 'Head office and company-wide', value: rest }];
      return [
        ...own,
        { key: 'corporate', label: 'Head office', value: d.corporate },
        { key: 'people', label: d.people + r.sbc >= 0 ? 'Pay and stock awards above the market' : 'Pay and stock awards below the market', value: d.people + r.sbc },
        { key: 'programs', label: r.focus ? 'Programs, and running your main strategy' : 'Programs under way', value: d.programs },
        { key: 'leftover', label: 'Overhead left by businesses you sold', value: d.leftover },
        { key: 'cards', label: p.oneOffOpex >= 0 ? 'What your decisions cost once' : 'What your decisions saved once', value: p.oneOffOpex },
        { key: 'other', label: 'Everything else', value: rest - d.corporate - d.people - r.sbc - d.programs - d.leftover - p.oneOffOpex },
      ];
    }
    case 'rd':
      return us.every((u) => u.rd !== undefined) ? by((u) => u.rd!) : whole;
    case 'depreciation':
      return by((u) => u.ebitda - u.ebit);
    case 'special':
      return r.special ? (Object.entries(r.special) as [SpecialId, number][]).map(([k, value]) => ({ key: k, label: SPECIAL[k][0], value, note: SPECIAL[k][1] })) : whole;
    case 'interest': {
      const b = d?.interest;
      if (!b) return whole;
      return [
        { key: 'bonds', label: 'Bonds', value: b.bonds.reduce((a, y) => a + y.amount * y.rate, 0) / 4 },
        { key: 'loans', label: 'Bank loans', value: (b.loans.amount * b.loans.rate) / 4 },
        { key: 'cash', label: 'Earned on your cash', value: -(b.cash.amount * b.cash.rate) / 4 },
      ];
    }
    case 'tax': {
      const usual = d?.usualTax;
      if (usual === undefined) return [{ key: 'usual', label: `${pct(p.taxRate, 1)} of the profit before tax`, value: x.tax }];
      return [
        { key: 'usual', label: `The usual rate, ${pct(usual, 1)}`, value: taxable(p) * usual },
        { key: 'rate', label: `${p.taxRate >= usual ? 'Extra' : 'Less'}, because this quarter’s rate was ${pct(p.taxRate, 1)}`, value: taxable(p) * (p.taxRate - usual) },
      ];
    }
    default:
      return whole;
  }
}

/** A result is other lines of the statement, taken as shown. */
const FROM: Partial<Record<LineId, [start: LineId, less: LineId[]]>> = {
  gross: ['sales', ['cogs']],
  operating: ['gross', ['sga', 'rd', 'depreciation']],
  profit: ['operating', ['special', 'gain', 'interest', 'tax', 'minority']],
};

/** Causes of a change in a line, unrounded. Whatever they leave out is added as "Everything else". */
function movesOf(s: Session, id: LineId, a: Raw, b: Raw, against: 'quarter' | 'year'): Piece[] {
  const [A, B] = [a.p, b.p];
  const [x, y] = [linesOf(A), linesOf(B)];
  const whose = whoseDeals(s, back(s, against));
  const left = capitalize(businesses(whose, 'bought or left').replace('the ', ''));
  const pairs = B.units.map((u) => ({ u, o: A.units.find((o) => o.id === u.id) }));
  switch (id) {
    case 'sales': {
      const t = revenueView(s, against).table;
      const sum = (k: 'volume' | 'price' | 'acquisitions') => t.reduce((m, r) => m + r[k], 0);
      const lead = (k: 'volume' | 'price') => {
        const top = [...t].sort((m, n) => Math.sign(sum(k)) * (n[k] - m[k]))[0];
        return top && sum(k) !== 0 && top[k] * sum(k) > 0 ? { note: `${top.label} most: ${signed(top[k])}` } : {};
      };
      return [
        { label: sum('volume') >= 0 ? 'More units sold' : 'Fewer units sold', value: sum('volume'), ...lead('volume') },
        { label: sum('price') >= 0 ? 'Higher prices' : 'Lower prices', value: sum('price'), ...lead('price') },
        { label: left, value: sum('acquisitions') },
      ];
    }
    case 'cogs': {
      const t = revenueView(s, against).table;
      const [volume, deals] = [t.reduce((m, r) => m + r.volume, 0), t.reduce((m, r) => m + r.acquisitions, 0)];
      const rate = A.cogs / A.revenue;
      return [
        { label: volume >= 0 ? 'Making more units' : 'Making fewer units', value: volume * rate },
        { label: left, value: deals * rate },
        ...grossCauses(A, B, whose, yourStrategy(s)).filter((c) => c.id !== 'plant').map((c) => ({ label: capitalize(c.text), value: -c.dollars })),
      ];
    }
    case 'sga': {
      const sums = { sales: 0, left: 0, overhead: 0, scale: 0, salesForce: 0 };
      for (const { u, o } of pairs) {
        if (u.revenue <= 0 || !o || o.revenue <= 0) sums.left += (u.revenue > 0 ? ownSga(u) : 0) - (o && o.revenue > 0 ? ownSga(o) : 0);
        else if (u.parts && o.parts) {
          sums.sales += (u.revenue - o.revenue) * (ownSga(o) / o.revenue);
          for (const k of ['overhead', 'scale', 'salesForce'] as const) sums[k] -= u.revenue * ((u.parts[k] ?? 0) - (o.parts[k] ?? 0));
        }
      }
      const two = (v: number, up: string, down: string): Piece => ({ label: v >= 0 ? up : down, value: v });
      const out = [
        two(sums.sales, 'Selling costs that grow with sales', 'Selling costs that shrink with sales'),
        two(sums.overhead, 'Overhead creeping back up', 'Leaner overhead'),
        two(sums.scale, 'Fixed overhead that grew faster than sales', 'Fixed overhead that grew slower than sales'),
        two(sums.salesForce, 'A bigger sales force', 'A smaller sales force'),
        two(sums.left, 'Groups that opened', 'Groups you left'),
      ];
      if (a.d && b.d) {
        out.push(two(b.d.corporate - a.d.corporate, 'Head office', 'Head office'), two(b.d.people + b.sbc - a.d.people - a.sbc, 'Pay and stock awards', 'Pay and stock awards'), two(b.d.programs - a.d.programs, 'More spent on programs', 'Less spent on programs'), two(b.d.leftover - a.d.leftover, 'Overhead left by businesses you sold', 'Clearing overhead left by businesses you sold'));
        out.push(two(B.oneOffOpex - A.oneOffOpex, 'One-time costs of your decisions', 'Fewer one-time costs of your decisions'));
      }
      return out;
    }
    case 'rd': {
      const sums = { sales: 0, rate: 0, left: 0 };
      for (const { u, o } of pairs) {
        if (u.rd === undefined || (o && o.rd === undefined)) continue;
        if (u.revenue <= 0 || !o || o.revenue <= 0) sums.left += u.rd - (o?.rd ?? 0);
        else {
          sums.sales += (u.revenue - o.revenue) * (o.rd! / o.revenue);
          sums.rate += u.revenue * (u.rd / u.revenue - o.rd! / o.revenue);
        }
      }
      return [
        { label: sums.sales >= 0 ? 'Budgets that grow with sales' : 'Budgets that shrink with sales', value: sums.sales },
        { label: sums.rate >= 0 ? 'Bigger budgets for each $1 of sales' : 'Smaller budgets for each $1 of sales', value: sums.rate },
        { label: 'Groups that opened or left', value: sums.left },
      ];
    }
    case 'depreciation':
      return [{ label: y.depreciation >= x.depreciation ? 'More plant and machines than before' : 'Fewer plants and machines than before', value: y.depreciation - x.depreciation }];
    case 'interest': {
      const [m, n] = [a.d?.interest, b.d?.interest];
      if (!m || !n) return [{ label: y.interest >= x.interest ? 'More debt, higher rates or less cash' : 'Less debt, lower rates or more cash', value: y.interest - x.interest }];
      const coupons = (z: InterestBill) => z.bonds.reduce((t, c) => t + c.amount * c.rate, 0) / 4;
      const [bonds, loans, rate, cash] = [coupons(n) - coupons(m), ((n.loans.amount - m.loans.amount) * m.loans.rate) / 4, (n.loans.amount * (n.loans.rate - m.loans.rate)) / 4, -(n.cash.amount * n.cash.rate - m.cash.amount * m.cash.rate) / 4];
      return [
        { label: bonds >= 0 ? 'More bonds, or dearer ones' : 'Bonds repaid', value: bonds },
        { label: loans >= 0 ? 'Bigger bank loans' : 'Smaller bank loans', value: loans },
        { label: rate >= 0 ? 'A higher rate on bank loans' : 'A lower rate on bank loans', value: rate, note: `${pct(m.loans.rate, 1)} to ${pct(n.loans.rate, 1)}` },
        { label: cash >= 0 ? 'Less earned on cash' : 'More earned on cash', value: cash },
      ];
    }
    case 'tax': {
      const more = taxable(B) - taxable(A);
      return [
        { label: more >= 0 ? 'More profit to tax' : 'Less profit to tax', value: more * A.taxRate },
        { label: B.taxRate >= A.taxRate ? 'A higher rate' : 'A lower rate', value: (B.taxRate - A.taxRate) * taxable(B), note: `${pct(A.taxRate, 1)} to ${pct(B.taxRate, 1)}` },
      ];
    }
    case 'special': {
      if (!a.special || !b.special) return [{ label: 'Special items', value: y.special - x.special }];
      return (Object.keys(b.special) as SpecialId[]).map((k) => ({ label: SPECIAL[k][0], value: (b.special![k] ?? 0) - (a.special![k] ?? 0) }));
    }
    case 'gain':
      return [{ label: y.gain < x.gain ? 'What you sold' : 'A sale that was in the other quarter', value: y.gain - x.gain }];
    case 'minority':
      return [{ label: 'The listed group’s profit', value: y.minority - x.minority }];
    default:
      return [];
  }
}
const signed = (x: number) => `${x < 0 ? '−' : '+'}${money(Math.abs(x))}`;

/** A choice's effect on a line, $M. SG&A, R&D and interest are kept a share, after tax (ledger.ts): turned back into dollars. */
function reach(id: LineId | 'eps', p: PeriodPoint): ((e: Effect) => number) | null {
  const back = -p.shares / (1 - p.taxRate);
  switch (id) {
    case 'sales':
      return (e) => dollarsOf(e, 'revenue');
    case 'cogs':
      return (e) => dollarsOf(e, 'revenue') - dollarsOf(e, 'grossProfit');
    case 'gross':
      return (e) => dollarsOf(e, 'grossProfit');
    case 'operating':
      return (e) => dollarsOf(e, 'operatingProfit');
    case 'sga':
      return (e) => (partOf(e, 'sga') + partOf(e, 'oneTime')) * back;
    case 'rd':
      return (e) => partOf(e, 'rd') * back;
    case 'interest':
      return (e) => partOf(e, 'interest') * back;
    case 'profit':
      return (e) => dollarsOf(e, 'operatingProfit') * (1 - p.taxRate) + (partOf(e, 'interest') + partOf(e, 'tax')) * p.shares;
    case 'eps':
      return epsOf;
    default:
      return null;
  }
}

/** The most choices shown by name on a line. */
export const MAX_MARKS = 4;
function marksOf(s: Session, id: LineId | 'eps', unit: number): { choices: Mark[]; together: number } {
  const l = s.ledger;
  const f = l && l.quarters === s.records.length ? reach(id, s.records.at(-1)!.point) : null;
  if (!l || !f) return { choices: [], together: 0 };
  const all = f(l.choices.at(-1)!);
  const items = l.items.map((i) => ({ i, x: f(i.effects.at(-1) ?? noEffect()) })).filter(({ x }) => Math.abs(x) >= unit / 2).sort((a, b) => Math.abs(b.x) - Math.abs(a.x));
  const top = items.slice(0, MAX_MARKS);
  const together = Math.round(all / unit) * unit + 0;
  if (!top.length) return { choices: [], together };
  const rest = l.items.length - top.length;
  const left = all - top.reduce((a, t) => a + t.x, 0);
  const shown = roundToSum([...top.map((t) => t.x), left], together, unit);
  const choices: Mark[] = top.map(({ i }, k) => ({ id: i.id, label: i.title, value: shown[k]!, quarter: i.quarter, ...(i.by ? { by: i.by } : {}) }));
  if (Math.abs(shown.at(-1)!) >= unit / 2) choices.push({ id: 'rest', label: rest ? 'All the others, and where they overlap' : 'Where they overlap', value: shown.at(-1)! });
  return { choices, together };
}

/** Each bond and loan: what it cost this quarter, and what it will cost next. */
function debtOf(s: Session): NonNullable<LineDetail['debt']> {
  const was = s.records.at(-1)!.income.detail?.interest;
  const due = (q: number) => (q <= s.quarter ? 'Now' : q < lengthOf(s) ? quarterTag(q) : 'After your term');
  const next = quarterInterest(s.state, ENGINE);
  const sum = (b: InterestBill) => b.bonds.reduce((a, x) => a + x.amount, 0) + b.loans.amount;
  const bill = was ?? next.bill;
  const raw: DebtRow[] = [...bill.bonds].sort((a, b) => a.due - b.due).map((b) => ({ label: 'Bond', amount: b.amount, rate: b.rate, floating: false, due: (s.state.bonds ?? []).some((x) => x.due === b.due) ? due(b.due) : 'Repaid since', ...(was ? { cost: (b.amount * b.rate) / 4 } : {}) }));
  if (bill.loans.amount >= moneyUnit() / 2) raw.push({ label: 'Bank loans', amount: bill.loans.amount, rate: bill.loans.rate, floating: true, due: 'No set date', ...(was ? { cost: (bill.loans.amount * bill.loans.rate) / 4 } : {}) });
  let earned: Piece | null = null;
  if (was) {
    // To a tenth, so that small bonds still show, and adding up to the line in whole $M.
    const cash = -(was.cash.amount * was.cash.rate) / 4;
    const net = raw.reduce((a, r) => a + r.cost!, 0) + cash;
    const shown = roundToSum([...raw.map((r) => r.cost!), cash], net, 0.1);
    raw.forEach((r, i) => (r.cost = shown[i]!));
    earned = { label: `Earned on ${money(was.cash.amount)} of cash, at ${pct(was.cash.rate, 1)}`, value: shown.at(-1)! };
  }
  const gone = s.phase === 'results' ? '' : ' if nothing changes';
  const text = !was
    ? `${earnsInterest(next.expense - next.income) ? `Next quarter’s interest income: about ${money(next.income - next.expense)}, after what this debt costs` : `Next quarter’s interest on this debt: about ${money(next.expense - next.income)}, after what your cash earns`}${gone}. What each part cost is recorded from the next quarter on.`
    : `Your debt is now ${money(sum(next.bill))}${Math.abs(sum(next.bill) - sum(was)) >= moneyUnit() / 2 ? `, ${sum(next.bill) > sum(was) ? 'up' : 'down'} from the ${money(sum(was))} this quarter was charged on` : ''}. ${earnsInterest(next.expense - next.income) ? `Next quarter’s interest income: about ${money(next.income - next.expense)}` : `Next quarter’s interest: about ${money(next.expense - next.income)}`}${gone}.`;
  return { rows: raw, earned, next: text };
}

/** Everything behind one line of the statement. */
export function lineDetail(s: Session, id: LineId | 'eps', against: Against): LineDetail | null {
  const v = costView(s, against);
  if (!v) return null;
  const q = v.quarter;
  if (id === 'eps') {
    const g = gaapView(s);
    const m = against === 'rivals' ? null : epsView(s, against);
    return {
      id, unit: 'eps', meaning: 'Profit for each share. Reported EPS counts everything. Adjusted EPS leaves out the special items: it is the number on your slides, and the one the Street judges.',
      inside: [{ label: 'Reported EPS', value: g.from }, ...g.rows.map((r) => ({ label: r.id === 'gain' ? `${r.label}, taken out` : `${r.label}, added back`, value: r.value, ...(r.note ? { note: r.note } : {}) }))],
      moved: m ? m.rows.filter((r) => r.value !== 0).map((r) => ({ label: r.label, value: r.value, ...(r.note ? { note: r.note } : {}) })) : [],
      total: g.to, change: m ? cent(m.to - m.from) : 0,
      ...marksOf(s, 'eps', centUnit()),
      lever: 'Every line above it, and the number of shares: buybacks shrink it, stock awards and stock sales grow it.',
      rivals: [],
    };
  }
  const line = v.lines.find((l) => l.id === id);
  if (!line) return null;
  const now = rawAt(s, q);
  const pieces = piecesOf(id, now);
  let inside = fit(pieces, line.now.dollars, moneyUnit());
  let moved: Piece[] = [];
  const from = FROM[id];
  if (from) {
    const row = (k: LineId, sign: 1 | -1): Piece[] => {
      const l = v.lines.find((x) => x.id === k);
      return l ? [{ label: l.label, value: sign * l.now.dollars, ...(l.change.dollars !== undefined ? { change: sign * l.change.dollars + 0 } : {}) }] : [];
    };
    inside = [...row(from[0], 1), ...from[1].flatMap((k) => row(k, -1))];
  } else if (against !== 'rivals') {
    const was = rawAt(s, back(s, against));
    const old = piecesOf(id, was);
    const comparable = old.length === pieces.length && old.every((o, i) => o.key === pieces[i]!.key);
    if (comparable && pieces.length > 1) {
      // Both quarters rounded to their own line, so the changes add up too. A part that has gone still shows.
      const [x, y] = [roundToSum(old.map((o) => o.value), line.then.dollars!, moneyUnit()), roundToSum(pieces.map((o) => o.value), line.now.dollars, moneyUnit())];
      inside = pieces.map((p, i) => ({ label: p.label, value: y[i]!, change: nearest(y[i]! - x[i]!), ...(p.note && y[i] ? { note: p.note } : {}) })).filter((p) => p.value !== 0 || p.change !== 0);
    }
    const raw = movesOf(s, id, was, now, against);
    const real = linesOf(now.p)[id] - linesOf(was.p)[id];
    const left = real - raw.reduce((a, x) => a + x.value, 0);
    // After a deal the other quarter is shown as if it had already happened. The causes above come from what was really charged.
    const asIf = line.change.dollars! - real;
    const big = Math.abs(asIf) > 2 * moneyUnit();
    // Where the business that left has its own row, or sits in what is left over, the two cancel. Elsewhere the difference is named.
    const rolled = big && (id === 'sales' || id === 'cogs');
    const gone = big && !rolled ? raw.find((x) => /^(Groups|Businesses) /.test(x.label)) : undefined;
    if (gone) gone.value += asIf;
    const recast = big && !gone && !rolled ? [{ label: `${against === 'year' ? 'Last year' : 'Last quarter'}, if your deals were already done`, value: asIf }] : [];
    const all = [...raw, { label: 'Everything else', value: left + (rolled ? asIf : 0) }];
    // Many small causes: the biggest by name, the rest together.
    const named = [...all.slice(0, -1)].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const keep = named.slice(0, 5);
    const rest = named.slice(5).reduce((a, x) => a + x.value, 0) + all.at(-1)!.value;
    moved = fit([...keep, ...recast, { label: 'Everything else', value: rest }], line.change.dollars!, moneyUnit());
  }
  const detail: LineDetail = {
    id, unit: 'money', meaning: MEANING[id], inside, moved,
    total: line.now.dollars, change: line.change.dollars ?? 0,
    ...marksOf(s, id, moneyUnit()),
    lever: LEVERS[id],
    ...(id === 'interest' ? { debt: debtOf(s) } : {}),
    rivals: rivalPoints(s).map((r) => {
      const x = linesOf(r.point);
      return { name: r.name, dollars: nearest(x[id]), share: rounded(shares(x), 0.001)[id] };
    }),
  };
  return line.income ? asIncome(detail) : detail;
}

/** A line where more comes in than goes out: what came in counts up, and what it cost counts down. */
function asIncome(d: LineDetail): LineDetail {
  const turn = (x: number) => 0 - x;
  const piece = (p: Piece): Piece => ({ ...p, value: turn(p.value), ...(p.change !== undefined ? { change: turn(p.change) } : {}) });
  return {
    ...d, income: true, ...(d.id === 'interest' ? { meaning: 'What your cash earned, less what your debt cost. More came in than went out.' } : {}),
    inside: d.inside.map(piece), moved: d.moved.map(piece), total: turn(d.total), change: turn(d.change),
    choices: d.choices.map((c) => ({ ...c, value: turn(c.value) })), together: turn(d.together),
    rivals: d.rivals.map((r) => ({ ...r, dollars: turn(r.dollars), share: turn(r.share) })),
    ...(d.debt ? { debt: { ...d.debt, rows: d.debt.rows.map((r) => (r.cost !== undefined ? { ...r, cost: turn(r.cost) } : r)), earned: d.debt.earned && piece(d.debt.earned) } } : {}),
  };
}
