import type { EpsQuality, IncomeStatement, PeriodPoint, StreetParams } from './types';
import { clamp } from './metrics';

/**
 * Growth attribution: where the change in EPS and revenue between two quarters came from. Pure
 * arithmetic on two compact quarters (PeriodPoint), so any pair works: last quarter, the same quarter
 * last year, or the quarter before you took over. The bars add up exactly to the change.
 */

/** Quality: more volume, better margins. Engineering: the same business, divided or taxed differently. */
export type SourceKind = 'quality' | 'engineering' | 'neutral';

export type EpsBarId = 'volume' | 'acquisitions' | 'price' | 'grossMargin' | 'sga' | 'rd' | 'interest' | 'tax' | 'shares' | 'oneTime';

export const EPS_BAR_KIND: Record<EpsBarId, SourceKind> = {
  volume: 'quality',
  acquisitions: 'neutral',
  price: 'quality',
  grossMargin: 'quality',
  sga: 'quality',
  rd: 'neutral',
  interest: 'neutral',
  tax: 'engineering',
  shares: 'engineering',
  oneTime: 'engineering',
};

export const grossProfit = (p: PeriodPoint) => p.revenue - p.cogs;
/** Profit from running the business: before special items, interest and tax. */
export const operatingProfit = (p: PeriodPoint) => grossProfit(p) - p.depreciation - p.rd - p.sga - p.oneOffOpex;

/** Growth without businesses bought or left: volume and price. New units you opened yourself count. */
export function organicGrowth(a: PeriodPoint, b: PeriodPoint): { organic: number; deals: number; total: number } {
  const r = revenueBridge(a, b);
  const of = (x: number) => (r.from > 0 ? x / r.from : 0);
  return { organic: of(r.volume + r.price), deals: of(r.acquisitions), total: of(r.to - r.from) };
}

export type SpecialId = 'restructuring' | 'deal' | 'integration' | 'exit' | 'legal' | 'impairment' | 'amortization' | 'gain';
/**
 * From EPS as reported under GAAP to adjusted EPS: what each special item cost a share, after tax, added
 * back (a gain is taken out). They add up exactly to the difference.
 */
export function specialItems(i: IncomeStatement, p: PeriodPoint): { id: SpecialId; perShare: number }[] {
  const d = i.dealCharges ?? {};
  const [deal, integration, exit] = [d.deal ?? 0, d.integration ?? 0, d.exit ?? 0];
  const afterTax = (x: number) => (x * (1 - p.taxRate)) / p.shares;
  const items: [SpecialId, number][] = [
    ['deal', afterTax(deal)],
    ['integration', afterTax(integration)],
    ['exit', afterTax(exit)],
    ['amortization', afterTax(i.amortization ?? 0)],
    ['gain', -(p.gain ?? 0) / p.shares],
    ['restructuring', afterTax(i.restructuring)],
    ['legal', afterTax(i.specialCharges - deal - integration - exit)],
    ['impairment', i.impairment / p.shares],
  ];
  return items.filter(([, x]) => Math.abs(x) > 1e-9).map(([id, perShare]) => ({ id, perShare }));
}

/** Adjusted EPS, the number the Street quotes, or EPS as reported under GAAP. */
export type EpsBasis = 'adjusted' | 'reported';

export interface EpsBar {
  id: EpsBarId;
  kind: SourceKind;
  /** $ per share. */
  value: number;
}

export interface EpsBridge {
  /** EPS at each end: adjusted, or as reported. */
  from: number;
  to: number;
  bars: EpsBar[];
  /** The share-count bar in its two parts: buybacks (up) and stock-comp dilution (down). */
  buybacks: number;
  dilution: number;
  /** Totals by kind of source. */
  quality: number;
  engineering: number;
}

/** After-tax cost per share of one-off items. Adjusted EPS has only the small operating ones in it; reported EPS has the special items too. */
const oneTimePerShare = (p: PeriodPoint, basis: EpsBasis) =>
  (basis === 'adjusted' ? p.oneOffOpex * (1 - p.taxRate) : (p.charges + p.oneOffOpex + (p.amortization ?? 0)) * (1 - p.taxRate) + p.impairment - (p.gain ?? 0)) / p.shares;
/** Interest, and a listed unit's profit that goes to the public: both are paid out before you. */
const interestOf = (p: PeriodPoint) => p.interest + (p.minority ?? 0);
/** Pre-tax income without one-off items. */
const corePretax = (p: PeriodPoint) => p.revenue - p.cogs - p.depreciation - p.rd - p.sga - interestOf(p);

export interface UnitDrivers {
  id: string;
  from: number;
  to: number;
  /** Organic volume at the old prices. */
  volume: number;
  price: number;
  /** Bought revenue, at the size it had when it was bought. */
  acquisitions: number;
}

export interface RevenueBridge {
  from: number;
  to: number;
  units: UnitDrivers[];
  volume: number;
  price: number;
  acquisitions: number;
}

/** Revenue change by business unit and by driver (volume, price, acquisitions). */
export function revenueBridge(a: PeriodPoint, b: PeriodPoint): RevenueBridge {
  const units = b.units.map((u) => {
    const x = a.units.find((y) => y.id === u.id) ?? { revenue: 0, volume: 0, price: u.price, acquired: 0 };
    const acquisitions = (u.acquired - x.acquired) * x.price;
    return {
      id: u.id,
      from: x.revenue,
      to: u.revenue,
      volume: (u.volume - x.volume) * x.price - acquisitions,
      price: (u.price - x.price) * u.volume,
      acquisitions,
    };
  });
  const sum = (k: 'volume' | 'price' | 'acquisitions') => units.reduce((s, u) => s + u[k], 0);
  return { from: a.revenue, to: b.revenue, units, volume: sum('volume'), price: sum('price'), acquisitions: sum('acquisitions') };
}

/**
 * EPS from `a` to `b`. Operating bars are pre-tax dollars at the old tax rate and share count;
 * volume earns the old gross margin and price drops straight through, so the gross-margin bar is what is
 * left (input costs, productivity, unit mix and plant depreciation). A business bought or left comes with
 * its own selling costs and R&D, so its bar is what it earns, and the other bars are the rest of the company.
 * Then the tax rate, the share count and one-off items.
 */
export function epsBridge(a: PeriodPoint, b: PeriodPoint, basis: EpsBasis = 'reported'): EpsBridge {
  const rev = revenueBridge(a, b);
  const grossA = a.revenue - a.cogs - a.depreciation;
  const grossB = b.revenue - b.cogs - b.depreciation;
  const gm = (a.revenue - a.cogs) / Math.max(1e-9, a.revenue);
  const k = (1 - a.taxRate) / a.shares; // pre-tax dollars to old EPS
  const coreB = corePretax(b);
  const netB = coreB * (1 - b.taxRate);
  const volume = rev.volume * gm;
  // What the bought and sold sales earned, at their unit's own margins.
  const deals = { gross: 0, sga: 0, rd: 0 };
  for (const x of rev.units) {
    if (!x.acquisitions) continue;
    const old = a.units.find((u) => u.id === x.id);
    const u = old && old.revenue > 0 ? old : b.units.find((y) => y.id === x.id)!;
    const share = u.gross === undefined || u.revenue <= 0 ? { gross: gm, rd: a.rd / a.revenue, ebitda: gm - (a.rd + a.sga) / a.revenue } : { gross: u.gross / u.revenue, rd: u.rd! / u.revenue, ebitda: u.ebitda / u.revenue };
    deals.gross += x.acquisitions * share.gross;
    deals.rd += x.acquisitions * share.rd;
    deals.sga += x.acquisitions * (share.gross - share.rd - share.ebitda);
  }
  const acquisitions = deals.gross - deals.rd - deals.sga;
  const price = rev.price;
  const perShare = netB / (a.shares * b.shares);
  const buybacks = perShare * (b.bought - a.bought);
  const dilution = -perShare * (b.issued - a.issued);
  const values: [EpsBarId, number][] = [
    ['volume', volume * k],
    ['acquisitions', acquisitions * k],
    ['price', price * k],
    ['grossMargin', (grossB - grossA - volume - deals.gross - price) * k],
    ['sga', (a.sga - b.sga + deals.sga) * k],
    ['rd', (a.rd - b.rd + deals.rd) * k],
    ['interest', (interestOf(a) - interestOf(b)) * k],
    ['tax', ((a.taxRate - b.taxRate) * coreB) / a.shares],
    ['shares', netB / b.shares - netB / a.shares],
    ['oneTime', oneTimePerShare(a, basis) - oneTimePerShare(b, basis)],
  ];
  const bars = values.map(([id, value]) => ({ id, value, kind: EPS_BAR_KIND[id] }));
  const total = (kind: SourceKind) => bars.filter((x) => x.kind === kind).reduce((s, x) => s + x.value, 0);
  return { from: basis === 'adjusted' ? a.adjustedEps : a.eps, to: basis === 'adjusted' ? b.adjustedEps : b.eps, bars, buybacks, dilution, quality: total('quality'), engineering: total('engineering') };
}

/**
 * How the Street reads year-over-year growth in adjusted EPS: the part from share count, the tax rate
 * and one-off operating items is financial engineering. When that is most of the growth, the Street
 * won't pay a growth multiple for it (engine/street.ts evMultiple).
 */
export function epsQuality(yearAgo: PeriodPoint, now: PeriodPoint, sp: StreetParams): EpsQuality {
  const change = now.adjustedEps - yearAgo.adjustedEps;
  const base = Math.max(Math.abs(yearAgo.adjustedEps), 0.05);
  const bars = epsBridge(yearAgo, now).bars;
  const bar = (id: EpsBarId) => bars.find((x) => x.id === id)!.value;
  const oneOff = (p: PeriodPoint) => (p.oneOffOpex * (1 - p.taxRate)) / p.shares;
  const financial = bar('tax') + bar('shares') + oneOff(yearAgo) - oneOff(now);
  if (change <= 0) return { growth: change / base, financial: financial / base, share: 0, discounted: 0 };
  const share = clamp(financial / change, 0, 1);
  const phase = clamp((share - sp.qualityShareStart) / (sp.qualityShareFull - sp.qualityShareStart), 0, 1);
  const discounted = phase * clamp(Math.min(financial, change) / base, 0, sp.qualityGrowthClip);
  return { growth: change / base, financial: financial / base, share, discounted };
}

/** A quarter scaled back in time, each unit by its own factor (the synthetic year before a tenure starts). */
export function scalePoint(p: PeriodPoint, factors: number[]): PeriodPoint {
  const units = p.units.map((u, i) => {
    const f = factors[i] ?? 1;
    return { ...u, revenue: u.revenue * f, volume: u.volume * f, ebitda: u.ebitda * f, ebit: u.ebit * f, ...(u.gross === undefined ? {} : { gross: u.gross * f, rd: u.rd! * f }) };
  });
  const revenue = units.reduce((s, u) => s + u.revenue, 0);
  const f = revenue / p.revenue;
  return {
    ...p,
    revenue,
    cogs: p.cogs * f,
    depreciation: p.depreciation * f,
    rd: p.rd * f,
    sga: p.sga * f,
    interest: p.interest * f,
    oneOffOpex: p.oneOffOpex * f,
    charges: p.charges * f,
    impairment: p.impairment * f,
    eps: p.eps * f,
    adjustedEps: p.adjustedEps * f,
    units,
  };
}
