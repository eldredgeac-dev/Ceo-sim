import type { BusinessUnitConfig, CompanyState, QuarterRecord } from './types';

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** How long a change of strength takes to run its course. */
export const TURN_QUARTERS = 6;
/** A unit's own growth a year before the economy, drift and R&D: its lifecycle, and any change of strength under way. */
export function lifecycleGrowth(uc: BusinessUnitConfig, quarter: number): number {
  const turned = uc.turns ? uc.turns.reduce((a, t) => a + t.by * clamp((quarter - t.at) / TURN_QUARTERS, 0, 1), 0) : 0;
  return uc.matureGrowth + uc.lifecycleGrowthPremium * Math.exp(-(quarter - (uc.launched ?? uc.joined?.quarter ?? 0)) / uc.lifecycleDecayQuarters) + turned;
}

/** Annualized revenue from the most recent quarter. */
export function annualizedRevenue(state: CompanyState): number {
  return state.units.reduce((s, u) => s + u.quarterlyRevenue, 0) * 4;
}

export function minOperatingCash(state: CompanyState): number {
  return state.config.minCashRatio * annualizedRevenue(state);
}

/** Trailing-twelve-month adjusted EBITDA. */
export function ttmEbitda(state: CompanyState): number {
  return state.trailing.slice(-4).reduce((s, t) => s + t.adjEbitda, 0);
}

export function ttmAdjustedEps(state: CompanyState): number {
  return state.trailing.slice(-4).reduce((s, t) => s + t.adjEps, 0);
}

export function netDebt(state: CompanyState): number {
  return state.balance.debt - state.balance.cash;
}

export function netDebtToEbitda(debt: number, cash: number, ebitda: number): number {
  if (ebitda <= 0) return debt > cash ? 99 : 0;
  return (debt - cash) / ebitda;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function percentile(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const idx = clamp(p, 0, 1) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo]! + (s[hi]! - s[lo]!) * (idx - lo);
}

/** Trailing EPS restated for businesses bought or left since. */
export function restatedEps(state: CompanyState): number {
  return state.trailing.slice(-4).reduce((s, t) => s + t.adjEps + (t.pf?.eps ?? 0), 0);
}

/** Free cash flow in a quarter: what operations brought in less capital spending. The tax on a business sold goes with its price, which isn't in here either. */
export const freeCash = (r: Pick<QuarterRecord, 'cashFlow' | 'income'>): number => r.cashFlow.cashFromOperations + r.cashFlow.capex + (r.income.gainTax ?? 0);
