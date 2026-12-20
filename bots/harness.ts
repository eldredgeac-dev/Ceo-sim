import type { CompanyConfig, EngineParams, StreetParams } from '../engine/types';
import { runGame, type GameResult } from '../engine/sim';
import { mean, percentile, stdev } from '../engine/metrics';
import type { Strategy } from './strategies';

export interface BatchOptions {
  games: number;
  quarters: number;
  seedBase: number;
  config: CompanyConfig;
  engine: EngineParams;
  street: StreetParams;
}

/** Compact per-game summary (full records are dropped to keep memory low). */
export interface GameSummary {
  seed: number;
  annualizedTsr: number;
  tsrMultiple: number;
  /** Cumulative TSR multiple at the end of each year (dividends reinvested). */
  tsrByYear: number[];
  quarterlyReturns: number[];
  maxDrawdown: number;
  revenue: number[];
  adjEps: number[];
  price: number[];
  maxLeverage: number;
  finalLeverage: number;
  beatRate: number;
  finalCredibility: number;
  finalHealth: number;
  sharesRetired: number;
}

export function summarize(g: GameResult): GameSummary {
  const recs = g.records;
  let units = 1;
  const tsrByYear: number[] = [];
  let peak = g.initialPrice;
  let maxDd = 0;
  recs.forEach((r, i) => {
    units *= 1 + r.dividendPerShare / r.price;
    if ((i + 1) % 4 === 0) tsrByYear.push((units * r.price) / g.initialPrice);
    const wealth = units * r.price;
    peak = Math.max(peak, wealth);
    maxDd = Math.max(maxDd, 1 - wealth / peak);
  });
  return {
    seed: g.seed,
    annualizedTsr: g.annualizedTsr,
    tsrMultiple: g.tsrMultiple,
    tsrByYear,
    quarterlyReturns: recs.map((r) => r.totalReturn),
    maxDrawdown: maxDd,
    revenue: recs.map((r) => r.income.revenue),
    adjEps: recs.map((r) => r.income.adjustedEps),
    price: recs.map((r) => r.price),
    maxLeverage: Math.max(...recs.map((r) => r.netDebtToEbitda)),
    finalLeverage: recs[recs.length - 1]!.netDebtToEbitda,
    beatRate: recs.filter((r) => r.surprise >= 0).length / recs.length,
    finalCredibility: recs[recs.length - 1]!.credibility,
    finalHealth: recs[recs.length - 1]!.health,
    sharesRetired: 1 - g.final.sharesOutstanding / g.final.config.sharesOutstanding,
  };
}

/** Run every strategy on the same set of seeded worlds (common random numbers). */
export function runBatch(strategies: Strategy[], opts: BatchOptions): Map<string, GameSummary[]> {
  const out = new Map<string, GameSummary[]>();
  for (const s of strategies) {
    const games: GameSummary[] = [];
    for (let i = 0; i < opts.games; i++) {
      const g = runGame(opts.config, s.decide, opts.seedBase + i, opts.quarters, opts.engine, opts.street);
      games.push(summarize(g));
    }
    out.set(s.id, games);
  }
  return out;
}

export interface StrategyStats {
  id: string;
  name: string;
  meanTsr: number;
  medianTsr: number;
  p10Tsr: number;
  p90Tsr: number;
  sdTsr: number;
  pctNegative: number;
  annualizedVol: number;
  pctBigMoves: number; // quarters with |total return| > 10%
  medianMaxDrawdown: number;
  medianTsrYear: Record<number, number>; // cumulative TSR multiple at year N
  medianFinalLeverage: number;
  pctLeverageAbove4: number;
  beatRate: number;
  finalCredibility: number;
  finalHealth: number;
  sharesRetired: number;
}

export function strategyStats(id: string, name: string, games: GameSummary[]): StrategyStats {
  const tsr = games.map((g) => g.annualizedTsr);
  const allQ = games.flatMap((g) => g.quarterlyReturns);
  const years = games[0]!.tsrByYear.length;
  const medianTsrYear: Record<number, number> = {};
  for (const y of [1, 3, 5, years]) {
    if (y <= years) medianTsrYear[y] = percentile(games.map((g) => g.tsrByYear[y - 1]!), 0.5);
  }
  return {
    id,
    name,
    meanTsr: mean(tsr),
    medianTsr: percentile(tsr, 0.5),
    p10Tsr: percentile(tsr, 0.1),
    p90Tsr: percentile(tsr, 0.9),
    sdTsr: stdev(tsr),
    pctNegative: games.filter((g) => g.tsrMultiple < 1).length / games.length,
    annualizedVol: mean(games.map((g) => stdev(g.quarterlyReturns))) * 2,
    pctBigMoves: allQ.filter((r) => Math.abs(r) > 0.1).length / allQ.length,
    medianMaxDrawdown: percentile(games.map((g) => g.maxDrawdown), 0.5),
    medianTsrYear,
    medianFinalLeverage: percentile(games.map((g) => g.finalLeverage), 0.5),
    pctLeverageAbove4: games.filter((g) => g.maxLeverage > 4).length / games.length,
    beatRate: mean(games.map((g) => g.beatRate)),
    finalCredibility: mean(games.map((g) => g.finalCredibility)),
    finalHealth: mean(games.map((g) => g.finalHealth)),
    sharesRetired: mean(games.map((g) => g.sharesRetired)),
  };
}

/** Share of paired worlds (same seed) where A's 10-year TSR beats B's. */
export function pairedWinRate(a: GameSummary[], b: GameSummary[]): number {
  let wins = 0;
  for (let i = 0; i < a.length; i++) if (a[i]!.annualizedTsr > b[i]!.annualizedTsr) wins++;
  return wins / a.length;
}

/** Mean paired TSR difference and its standard error (annualized, decimal). */
export function pairedDiff(a: GameSummary[], b: GameSummary[]): { mean: number; se: number } {
  const d = a.map((g, i) => g.annualizedTsr - b[i]!.annualizedTsr);
  return { mean: mean(d), se: stdev(d) / Math.sqrt(d.length) };
}

/** First-order stochastic dominance on the TSR distribution (checked at every 5th percentile). */
export function stochasticallyDominates(a: GameSummary[], b: GameSummary[]): boolean {
  const ta = a.map((g) => g.annualizedTsr);
  const tb = b.map((g) => g.annualizedTsr);
  for (let q = 0.05; q <= 0.951; q += 0.05) if (percentile(ta, q) < percentile(tb, q)) return false;
  return true;
}

export interface DominanceVerdict {
  dominant: string | null;
  reasons: string[];
  stochasticDominance: [string, string][];
  dominated: string[];
}

/**
 * A strategy "dominates" if it has the best mean and median TSR, wins >= 60% of paired worlds
 * against every other strategy, and is not riskier at the bottom (p10 at least as good).
 * A strategy is "dominated" if some other strategy beats it in >= 60% of worlds with a
 * mean edge that is statistically clear (> 3 standard errors).
 */
export function dominanceVerdict(results: Map<string, GameSummary[]>, stats: StrategyStats[]): DominanceVerdict {
  const ids = [...results.keys()];
  const reasons: string[] = [];
  let dominant: string | null = null;
  for (const a of ids) {
    const sa = stats.find((s) => s.id === a)!;
    const others = stats.filter((s) => s.id !== a);
    const bestMean = others.every((o) => sa.meanTsr > o.meanTsr);
    const bestMedian = others.every((o) => sa.medianTsr > o.medianTsr);
    const notRiskier = others.every((o) => sa.p10Tsr >= o.p10Tsr);
    const winsAll = others.every((o) => pairedWinRate(results.get(a)!, results.get(o.id)!) >= 0.6);
    if (bestMean && bestMedian && notRiskier && winsAll) {
      dominant = a;
      reasons.push(`${sa.name} has the best mean and median TSR, the best p10, and wins >=60% of paired worlds vs every rival.`);
    }
  }
  const stochasticDominance: [string, string][] = [];
  const dominated = new Set<string>();
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      if (stochasticallyDominates(results.get(a)!, results.get(b)!)) stochasticDominance.push([a, b]);
      const wr = pairedWinRate(results.get(a)!, results.get(b)!);
      const d = pairedDiff(results.get(a)!, results.get(b)!);
      if (wr >= 0.6 && d.mean > 3 * d.se) dominated.add(b);
    }
  }
  return { dominant, reasons, stochasticDominance, dominated: [...dominated] };
}

/** Mean paired % difference vs a reference strategy, quarter by quarter. */
export function lagProfile(
  a: GameSummary[],
  ref: GameSummary[],
  field: 'revenue' | 'adjEps' | 'price',
): number[] {
  const quarters = a[0]![field].length;
  const out: number[] = [];
  for (let q = 0; q < quarters; q++) {
    out.push(mean(a.map((g, i) => g[field][q]! / ref[i]![field][q]! - 1)));
  }
  return out;
}
