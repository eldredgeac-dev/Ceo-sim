/**
 * The industry's year so far, read from the rivals (design doc §4): how far their sales, margins and EPS
 * have fallen short of an ordinary year, or run ahead of it. The board, and the Street when it checks your full-year
 * guide, take a shortfall off what they asked of you. The board adds a boom to its yearly goals the same way: a good
 * year everyone had is not your doing either. A boom raises no guide and no probation target.
 */
import { operatingProfit, organicGrowth } from '../engine/bridge';
import { clamp, mean } from '../engine/metrics';
import type { PeriodPoint } from '../engine/types';
import type { RivalState } from './rivals';

/** An ordinary year for a rival: organic growth, EPS growth and the change in margin. */
export const NORMAL = { growth: 0.045, eps: 0.07, margin: 0 };

export interface Shortfall {
  /** Points of growth and margin, and share of EPS, the rivals fell short of an ordinary year. */
  growth: number;
  margin: number;
  eps: number;
  /** What the rivals did, on average. */
  rivals: { growth: number; margin: number; eps: number };
}

const sum = (xs: PeriodPoint[], f: (p: PeriodPoint) => number) => xs.reduce((a, p) => a + f(p), 0);
export const marginOf = (ps: PeriodPoint[]) => sum(ps, operatingProfit) / Math.max(1, sum(ps, (p) => p.revenue));
export const growthOf = (now: PeriodPoint[], ago: PeriodPoint[]) => mean(now.map((p, i) => organicGrowth(ago[i]!, p).organic));
export const epsOf = (ps: PeriodPoint[]) => sum(ps, (p) => p.adjustedEps);

/** The last `n` quarters (up to four) against the same ones a year earlier. Below 0 where the rivals ran ahead of an ordinary year. */
export function industryYear(rivals: RivalState[], n: number): Shortfall {
  const xs = rivals.flatMap((r) => {
    const p = r.state.trailing.map((t) => t.point);
    const [now, ago] = [p.slice(-n), p.slice(-n - 4, -4)];
    return now.length === n && ago.length === n ? [{ now, ago }] : [];
  });
  if (!xs.length) return { growth: 0, margin: 0, eps: 0, rivals: { ...NORMAL } };
  const was = mean(xs.map((x) => epsOf(x.ago)));
  const did = {
    growth: mean(xs.map((x) => growthOf(x.now, x.ago))),
    margin: mean(xs.map((x) => marginOf(x.now) - marginOf(x.ago))),
    // The average EPS, then and now, so one rival near zero can't swamp the rest.
    eps: was > 0.1 * n ? mean(xs.map((x) => epsOf(x.now))) / was - 1 : NORMAL.eps,
  };
  return {
    growth: NORMAL.growth - did.growth,
    margin: NORMAL.margin - did.margin,
    eps: clamp(NORMAL.eps - did.eps, -0.3, 0.7),
    rivals: did,
  };
}

/** Only the bad part of the industry's year. */
export function shortfall(rivals: RivalState[], n: number): Shortfall {
  const x = industryYear(rivals, n);
  return { ...x, growth: Math.max(0, x.growth), margin: Math.max(0, x.margin), eps: Math.max(0, x.eps) };
}
