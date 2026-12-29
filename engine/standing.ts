import { clamp, mean } from './metrics';
import { operatingProfit, organicGrowth } from './bridge';
import type { PeriodPoint, StreetParams, TrailingPoint } from './types';

/** How a company is doing, as the Street compares it with others: the measures a rival can't blame on the economy. */
export interface Performance {
  /** Organic growth on a year ago. */
  growth: number;
  /** Operating margin over four quarters. */
  margin: number;
  /** After-tax return on the money in the business, over four quarters. */
  returns: number;
}

export interface CapitalBase {
  debt: number;
  cash: number;
  totalEquity: number;
}

/** Read from the quarters so far, the latest last (it needs five for growth: fewer, and growth is unknown). */
export function performance(points: PeriodPoint[], b: CapitalBase, taxRate: number): Performance {
  const year = points.slice(-4);
  const op = year.reduce((a, p) => a + operatingProfit(p), 0);
  const ago = points.at(-5);
  return {
    growth: ago ? organicGrowth(ago, points.at(-1)!).organic : 0,
    margin: op / Math.max(1, year.reduce((a, p) => a + p.revenue, 0)),
    returns: (op * (1 - taxRate)) / Math.max(1, b.debt + b.totalEquity - b.cash),
  };
}

export const averageOf = (xs: Performance[]): Performance => ({ growth: mean(xs.map((x) => x.growth)), margin: mean(xs.map((x) => x.margin)), returns: mean(xs.map((x) => x.returns)) });

/** The turns each gap to the rivals is worth: growth, margin and returns, each capped so one odd number can't swamp the rest. */
export function standingParts(you: Performance, rivals: Performance, sp: StreetParams): Performance {
  const part = (gap: number, clip: number, slope: number) => slope * clamp(gap, -clip, clip);
  return {
    growth: part(you.growth - rivals.growth, 0.08, sp.standingGrowthSlope),
    margin: part(you.margin - rivals.margin, 0.08, sp.standingMarginSlope),
    returns: part(you.returns - rivals.returns, 0.1, sp.standingReturnSlope),
  };
}
/** All of it together, in turns. */
export const standingTotal = (p: Performance | undefined, sp: StreetParams): number => (p ? clamp(p.growth + p.margin + p.returns, -sp.standingMax, sp.standingMax) : 0);

/** The Street believes a lead or a lag bit by bit. Without rivals to compare with, it keeps the view it had. */
export function nextStanding(was: Performance | undefined, now: Performance | undefined, sp: StreetParams): Performance | undefined {
  if (!now) return was;
  const step = (a: number, b: number) => a + sp.standingNotice * (b - a);
  const w = was ?? { growth: 0, margin: 0, returns: 0 };
  return { growth: step(w.growth, now.growth), margin: step(w.margin, now.margin), returns: step(w.returns, now.returns) };
}

export const pointsOf = (trailing: TrailingPoint[]): PeriodPoint[] => trailing.map((t) => t.point);
