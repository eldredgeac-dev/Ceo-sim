import type { CompanyConfig, EngineParams, StreetParams } from '../engine/types';
import { runGame, type GameResult, type Policy } from '../engine/sim';
import { mean, percentile, stdev } from '../engine/metrics';
import { PE_CAUSES, splitPrice, type PeCause } from '../engine/attribution';
import { defaultStreetParams } from '../data/industrial';
import type { Strategy } from './strategies';

export interface BatchOptions {
  games: number;
  /** CEO tenure in quarters (TSR and all tenure stats are measured over this). */
  quarters: number;
  /** Quarters the successor runs after the CEO exits (0 = no legacy tracking). */
  legacyQuarters?: number;
  /** Successor policy during the legacy window. */
  successor?: Policy;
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
  bookings: number[];
  pipelineValue: number[];
  /** EV / run-rate NTM EBITDA the Street applied each quarter. */
  evMultiple: number[];
  events: { litigation: number; recall: number; programFailure: number };
  /** Org health at the CEO's exit. */
  exitHealth: number;
  /** Highest net debt / EBITDA in any recession quarter (0 if none). */
  maxRecessionLeverage: number;
  legacy: LegacyStats | null;
  /** Each tenure quarter's earnings print: EPS surprise, guide change and the earnings-day reaction. */
  earnings: EarningsPrint[];
  /** Each tenure quarter's price move as EPS x P/E (logs). */
  splits: SplitPoint[];
}

/** One quarter's log price move: the EPS part and the P/E part by cause. */
export type SplitPoint = { total: number; eps: number } & Record<PeCause, number>;

export function splitPoint(r: GameResult['records'][number], street: StreetParams): SplitPoint {
  const x = splitPrice(r, street);
  return { total: x.total, eps: x.eps, ...x.causes };
}

/** Quarters in the window the fundamentals checks look over. */
export const SPLIT_WINDOW = 4;

export type VarianceShares = Record<'eps' | PeCause, number> & { sd: number; sentimentOwn: number };

/** The sentiment check: the worse of its share of the price's variance and its own variance against the price's. */
export const sentimentShare = (v: VarianceShares): number => Math.max(v.sentiment, v.sentimentOwn);

/**
 * What drives the stock over 4-quarter windows: each part's covariance with the price move as a share
 * of the price move's variance. The parts add up exactly to the move, so the shares add up to 1. A part
 * that moves against the price has a negative share.
 * `sentimentOwn` is sentiment's own variance over the price's: noise that cancels out can't hide there.
 */
export function varianceShares(games: SplitPoint[][], window = SPLIT_WINDOW): VarianceShares {
  const keys = ['total', 'eps', ...PE_CAUSES] as const;
  const sums = Object.fromEntries(keys.map((k) => [k, [] as number[]])) as Record<(typeof keys)[number], number[]>;
  for (const g of games)
    for (let q = window; q <= g.length; q++)
      for (const k of keys) {
        let x = 0;
        for (let i = q - window; i < q; i++) x += g[i]![k];
        sums[k].push(x);
      }
  const mt = mean(sums.total);
  const n = sums.total.length;
  const cov = (k: (typeof keys)[number], j: (typeof keys)[number] = 'total') => {
    const m = mean(sums[k]);
    const mj = j === 'total' ? mt : mean(sums[j]);
    let s = 0;
    for (let i = 0; i < n; i++) s += (sums[k][i]! - m) * (sums[j][i]! - mj);
    return s / n;
  };
  const v = cov('total');
  return { sd: Math.sqrt(v), sentimentOwn: cov('sentiment', 'sentiment') / v, ...(Object.fromEntries((['eps', ...PE_CAUSES] as const).map((k) => [k, cov(k) / v])) as Record<'eps' | PeCause, number>) };
}

/**
 * One earnings release. `reaction` is the earnings-day move: the EPS-surprise, guidance and call lines
 * of "What moved the stock" (the sentiment kicks the release itself causes), as a price return. The
 * slow re-rating of run-rate earnings, the market and trading noise over the quarter are left out,
 * as an event study's short window leaves them out.
 */
export interface EarningsPrint {
  surprise: number;
  guideChange: number;
  reaction: number;
}

export function earningsPrint(r: GameResult['records'][number]): EarningsPrint {
  const m = r.sentimentMove;
  return { surprise: r.surprise, guideChange: r.guideChange, reaction: Math.exp(m.surprise + (m.guidance ?? 0) + (m.call ?? 0)) - 1 };
}

/** How the company does for the successor after the CEO leaves (design: tenure scored at exit). */
export interface LegacyStats {
  /** Annualized TSR over the legacy window, dividends reinvested, from the exit-day price. */
  tsr: number;
  revenueCagr: number;
  /** Change in TTM adjusted EBITDA margin, exit to end of window (pts, decimal). */
  marginChange: number;
  recalls: number;
  events: number;
}

function ttmMargin(recs: GameResult['records'], end: number): number {
  const w = recs.slice(Math.max(0, end - 4), end);
  const rev = w.reduce((s, r) => s + r.income.revenue, 0);
  return w.reduce((s, r) => s + r.income.adjustedEbitda, 0) / rev;
}

function legacyStats(g: GameResult, exit: number): LegacyStats | null {
  const recs = g.records;
  if (recs.length <= exit) return null;
  const start = recs[exit - 1]!;
  let units = 1;
  for (let i = exit; i < recs.length; i++) units *= 1 + recs[i]!.dividendPerShare / recs[i]!.price;
  const end = recs[recs.length - 1]!;
  const years = (recs.length - exit) / 4;
  const tail = recs.slice(exit);
  return {
    tsr: Math.pow((units * end.price) / start.price, 1 / years) - 1,
    revenueCagr: Math.pow(end.income.revenue / start.income.revenue, 1 / years) - 1,
    marginChange: ttmMargin(recs, recs.length) - ttmMargin(recs, exit),
    recalls: tail.reduce((s, r) => s + r.events.filter((e) => e.kind === 'recall').length, 0),
    events: tail.reduce((s, r) => s + r.events.length, 0),
  };
}

/** Summarize a game; tenure stats use the first `tenure` quarters, the rest is legacy. */
export function summarize(g: GameResult, tenure = g.records.length, street: StreetParams = defaultStreetParams): GameSummary {
  const recs = g.records.slice(0, tenure);
  const last = recs[recs.length - 1]!;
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
  const tsrMultiple = (units * last.price) / g.initialPrice;
  const count = (k: 'litigation' | 'recall' | 'programFailure') =>
    recs.reduce((s, r) => s + r.events.filter((e) => e.kind === k).length, 0);
  return {
    seed: g.seed,
    annualizedTsr: Math.pow(Math.max(tsrMultiple, 1e-6), 4 / tenure) - 1,
    tsrMultiple,
    tsrByYear,
    quarterlyReturns: recs.map((r) => r.totalReturn),
    maxDrawdown: maxDd,
    revenue: recs.map((r) => r.income.revenue),
    adjEps: recs.map((r) => r.income.adjustedEps),
    price: recs.map((r) => r.price),
    maxLeverage: Math.max(...recs.map((r) => r.netDebtToEbitda)),
    finalLeverage: last.netDebtToEbitda,
    beatRate: recs.filter((r) => r.surprise > 0).length / recs.length,
    finalCredibility: last.credibility,
    finalHealth: last.health,
    sharesRetired: 1 - last.sharesOutstanding / g.final.config.sharesOutstanding,
    bookings: recs.map((r) => r.bookings),
    pipelineValue: recs.map((r) => r.pipelineValue),
    evMultiple: recs.map((r) => r.evMultiple),
    events: { litigation: count('litigation'), recall: count('recall'), programFailure: count('programFailure') },
    exitHealth: last.health,
    maxRecessionLeverage: Math.max(0, ...recs.filter((r) => r.regime === 'recession').map((r) => r.netDebtToEbitda)),
    legacy: legacyStats(g, tenure),
    earnings: recs.map(earningsPrint),
    splits: recs.map((r) => splitPoint(r, street)),
  };
}

/** Run every strategy on the same set of seeded worlds (common random numbers). */
export function runBatch(strategies: Strategy[], opts: BatchOptions): Map<string, GameSummary[]> {
  const out = new Map<string, GameSummary[]>();
  for (const s of strategies) {
    const games: GameSummary[] = [];
    for (let i = 0; i < opts.games; i++) {
      const legacy = opts.legacyQuarters ?? 0;
      const succession = legacy > 0 && opts.successor ? { exitQuarter: opts.quarters, successor: opts.successor } : undefined;
      const g = runGame(opts.config, s.decide, opts.seedBase + i, opts.quarters + legacy, opts.engine, opts.street, succession);
      games.push(summarize(g, opts.quarters, opts.street));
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
  pctAnyEvent: number;
  per100: { litigation: number; recall: number; programFailure: number };
  pctRecessionLeverageAbove35: number;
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
    pctAnyEvent: games.filter((g) => g.events.litigation + g.events.recall + g.events.programFailure > 0).length / games.length,
    per100: {
      litigation: (100 * games.reduce((s, g) => s + g.events.litigation, 0)) / games.length,
      recall: (100 * games.reduce((s, g) => s + g.events.recall, 0)) / games.length,
      programFailure: (100 * games.reduce((s, g) => s + g.events.programFailure, 0)) / games.length,
    },
    pctRecessionLeverageAbove35: games.filter((g) => g.maxRecessionLeverage > 3.5).length / games.length,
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
  field: 'revenue' | 'adjEps' | 'price' | 'bookings' | 'pipelineValue',
): number[] {
  const quarters = a[0]![field].length;
  const out: number[] = [];
  for (let q = 0; q < quarters; q++) {
    out.push(mean(a.map((g, i) => g[field][q]! / ref[i]![field][q]! - 1)));
  }
  return out;
}

export interface EarningsReactions {
  /** Mean earnings-day move on every EPS beat. */
  beat: number;
  /** Beat with a guidance raise. */
  beatRaise: number;
  /** Miss with a guidance cut. */
  missCut: number;
  /** OLS slope ratio: reaction per unit guide change / reaction per unit EPS surprise. */
  guidanceWeight: number;
  /** Shares of quarters in each bucket. */
  shares: { beatRaise: number; beatHold: number; beatCut: number; missRaise: number; missHold: number; missCut: number };
  /** Mean move in each bucket. */
  means: { beatRaise: number; beatHold: number; beatCut: number; missRaise: number; missHold: number; missCut: number };
}

/**
 * Earnings-reaction stats over a set of prints (M2 targets, research §7). The guidance weight is the
 * OLS slope ratio with both regressors winsorized at the Street's clips: a surprise of 300% on a
 * near-zero consensus moves the stock no more than one of 10%, and would otherwise flatten the slope.
 */
export function earningsReactions(prints: EarningsPrint[], holdBand: number, clips = { surprise: 0.1, guide: 0.12 }): EarningsReactions {
  const read = (c: number) => (c > holdBand ? 'Raise' : c < -holdBand ? 'Cut' : 'Hold');
  const buckets: Record<string, number[]> = {};
  for (const p of prints) (buckets[`${p.surprise > 0 ? 'beat' : p.surprise < 0 ? 'miss' : 'inline'}${read(p.guideChange)}`] ??= []).push(p.reaction);
  const keys = ['beatRaise', 'beatHold', 'beatCut', 'missRaise', 'missHold', 'missCut'] as const;
  const means = Object.fromEntries(keys.map((k) => [k, buckets[k]?.length ? mean(buckets[k]!) : NaN])) as EarningsReactions['means'];
  const shares = Object.fromEntries(keys.map((k) => [k, (buckets[k]?.length ?? 0) / prints.length])) as EarningsReactions['shares'];
  const beats = prints.filter((p) => p.surprise > 0).map((p) => p.reaction);
  // OLS of reaction on surprise and guide change (with an intercept), via the 2x2 normal equations on centered data.
  const n = prints.length;
  const win = (v: number, c: number) => Math.max(-c, Math.min(c, v));
  const xs = prints.map((p) => win(p.surprise, clips.surprise));
  const zs = prints.map((p) => win(p.guideChange, clips.guide));
  const mx = mean(xs);
  const mz = mean(zs);
  const my = mean(prints.map((p) => p.reaction));
  let sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0;
  for (let i = 0; i < prints.length; i++) {
    const x = xs[i]! - mx, z = zs[i]! - mz, y = prints[i]!.reaction - my;
    sxx += x * x; szz += z * z; sxz += x * z; sxy += x * y; szy += z * y;
  }
  const det = sxx * szz - sxz * sxz;
  const bx = (szz * sxy - sxz * szy) / det;
  const bz = (sxx * szy - sxz * sxy) / det;
  void n;
  return { beat: mean(beats), beatRaise: means.beatRaise, missCut: means.missCut, guidanceWeight: bz / bx, shares, means };
}
