import type { CompanyState, MacroRegime, PartValue, StreetParams, StreetState, TrailingPoint, ValuationInputs } from './types';
import { clamp } from './metrics';

/**
 * Consensus (design doc §10): anchors on management guidance, weighted by credibility;
 * the rest is the analysts' own run-rate model.
 */
export function formConsensus(state: CompanyState, guidance: number, investment = 0): { consensus: number; analystModel: number } {
  const last = state.trailing[state.trailing.length - 1]!;
  // Announced program spend is known: analysts take last quarter's out and this quarter's in.
  const perShare = (x: number) => (x * (1 - state.config.taxRate)) / state.sharesOutstanding;
  const analystModel = (last.adjEps + perShare(state.street.lastInvestment ?? 0)) * (1 + state.street.expectedGrowth / 4) - perShare(investment);
  const c = state.street.credibility;
  return { consensus: c * guidance + (1 - c) * analystModel, analystModel };
}

/**
 * The Street's view of next quarter going into the call: its own run-rate model, shaded by the beat
 * it has learned to expect from you (a habitual sandbagger's guide is read against a lower bar, so
 * guiding at your usual discount reads as "held", not "cut").
 */
export function preCallView(next: CompanyState, investment: number, forecast?: number): number {
  const { analystModel } = formConsensus(next, 0, investment);
  const habit = clamp(next.street.guideBeat ?? DEFAULT_GUIDE_BEAT, 0, 0.08);
  // Analysts see most of what management sees (orders, backlog, announced plans), so their view
  // leans toward the company's own forecast. A guide only reads as a raise or a cut when it moves
  // away from your usual cushion or when the business turned in ways their model missed.
  const model = forecast === undefined ? analystModel : VIEW_FORECAST_WEIGHT * forecast + (1 - VIEW_FORECAST_WEIGHT) * analystModel;
  return model * (1 - habit);
}

/** How much of management's own forecast the Street's pre-call view already contains. */
export const VIEW_FORECAST_WEIGHT = 0.85;

/** The beat over guidance the Street expects before it has seen any (a typical 3% cushion). */
export const DEFAULT_GUIDE_BEAT = 0.03;

/** Update the Street's learned beat over guidance. */
export function nextGuideBeat(prev: number | undefined, actual: number, guidance: number): number {
  const beat = clamp(epsSurprise(actual, guidance), -0.2, 0.2);
  return 0.75 * (prev ?? DEFAULT_GUIDE_BEAT) + 0.25 * beat;
}

/** Next quarter's guide vs the Street's pre-call view: +0.03 = a 3% raise. */
export function guideChange(guide: number, view: number): number {
  return (guide - view) / Math.max(Math.abs(view), 0.02);
}

export type GuideRead = 'raise' | 'hold' | 'cut';
export function guideRead(change: number, sp: StreetParams): GuideRead {
  return change > sp.guidanceHoldBand ? 'raise' : change < -sp.guidanceHoldBand ? 'cut' : 'hold';
}

/** Log-return reaction to the guide: weighted 2–3x the EPS surprise, more when management is trusted. */
export function guidanceReaction(change: number, credibility: number, sp: StreetParams): number {
  const x = clamp(change, -sp.guidanceClip, sp.guidanceClip);
  const trust = 0.4 + credibility;
  return sp.guidanceSensitivity * trust * x * (x < 0 ? sp.guidanceCutMultiplier : 1);
}

/** Log-return reaction to the EPS surprise: misses cost more than beats earn. */
export function surpriseReaction(surprise: number, sp: StreetParams): number {
  const x = clamp(surprise, -sp.surpriseClip, sp.surpriseClip);
  return sp.surpriseSensitivity * x * (x < 0 ? sp.missMultiplier : 1);
}

export function epsSurprise(actual: number, consensus: number): number {
  return (actual - consensus) / Math.max(Math.abs(consensus), 0.02);
}

/** Beats build credibility slowly, misses destroy it fast. */
export function updateCredibility(credibility: number, surprise: number): number {
  if (surprise >= -0.01) return clamp(credibility + 0.06 * (1 - credibility), 0.1, 0.95);
  return clamp(credibility - Math.min(0.3, 2.5 * -surprise), 0.1, 0.95);
}

function yoy(now: number, then: number): number {
  if (Math.abs(then) < 1e-9) return 0;
  return now / then - 1;
}

/** Street's long-run growth view: trailing volume + EPS growth, plus partial credit for the visible R&D pipeline. */
export function expectedGrowth(
  prevExpected: number,
  trailing: TrailingPoint[],
  pipelineSignal: number,
  credibility: number,
  sp: StreetParams,
  prevPipelineCredit: number,
): { expected: number; pipelineCredit: number } {
  const n = trailing.length;
  const now = trailing[n - 1]!;
  const yearAgo = trailing[n - 5] ?? trailing[0]!;
  // Growth the Street believes in is volume: a price raise shows up as margin, not as growth.
  const revG = clamp(yoy(now.volume ?? now.revenue, yearAgo.volume ?? yearAgo.revenue), -0.15, 0.2);
  const epsG = clamp(yoy(now.adjEps, yearAgo.adjEps), -0.2, 0.25);
  const historical = 0.9 * revG + 0.1 * epsG;
  const pipelineCredit = sp.pipelineCreditWeight * credibility * pipelineSignal;
  const prevHistorical = prevExpected - prevPipelineCredit;
  const smoothed = 0.75 * prevHistorical + 0.25 * historical;
  return { expected: smoothed + pipelineCredit, pipelineCredit };
}


export function smoothBaseMultiple(prev: number, regime: MacroRegime, sp: StreetParams): number {
  return prev + sp.multipleSmoothing * (sp.regimeMultiple[regime] - prev);
}

export function evMultiple(v: ValuationInputs, sp: StreetParams): number {
  const g = clamp(v.expectedGrowth, -0.03, 0.1);
  let m = v.baseMultiple + sp.multipleGrowthSlope * (g - sp.referenceGrowth);
  // Credit fear builds and fades with the (smoothed) market multiple, not the regime label.
  const top = sp.regimeMultiple.expansion;
  const bottom = sp.regimeMultiple.recession;
  const stress = clamp((top - v.baseMultiple) / (top - bottom), 0, 1);
  const fear = 1 + (sp.recessionLeverageMultiplier - 1) * stress;
  m -= fear * sp.leveragePenaltySlope * Math.max(0, v.leverage - sp.leveragePenaltyStart);
  m -= fear * sp.distressSlope * Math.max(0, v.leverage - sp.distressStart);
  m -= sp.sandbagPenalty * Math.max(0, v.avgSurprise - sp.sandbagTolerance);
  m -= sp.credibilityDiscountSlope * Math.max(0, sp.credibilityDiscountStart - v.credibility);
  // The parts: a dollar of EBITDA earned in a faster-growing, richer-margin unit is worth more turns.
  m += v.mix;
  // Growth that came from buybacks, tax or one-timers doesn't earn a growth multiple.
  m -= sp.qualitySlope * v.lowQuality;
  return clamp(m, sp.minMultiple, sp.maxMultiple) * Math.exp(v.marketFactor);
}

/**
 * Sum of the parts: each unit is worth the company multiple plus a spread for its own growth (vs the
 * company's) and its own margin (vs an ordinary industrial segment). Weighted by EBITDA, the spreads
 * give the turns the portfolio's mix adds. `prev` holds last quarter's growth views (none = the start);
 * `outlook` is growth an announced strategy should still add or cost.
 */
export function sumOfParts(prev: PartValue[], trailing: TrailingPoint[], sp: StreetParams, outlook: Record<string, number> = {}, credibility = 0.6): { parts: PartValue[]; mix: number } {
  const now = trailing[trailing.length - 1]!.point;
  const then = (trailing[trailing.length - 5] ?? trailing[0]!).point;
  const ttm = trailing.slice(-4);
  const sum = (id: string, k: 'revenue' | 'ebitda') => ttm.reduce((a, t) => a + (t.point.units.find((u) => u.id === id)?.[k] ?? 0), 0);
  const rows = now.units.map((u) => {
    const before = then.units.find((x) => x.id === u.id);
    const g = clamp(yoy(u.volume, before?.volume ?? u.volume), -0.15, 0.2);
    const was = prev.find((x) => x.id === u.id)?.growth;
    const revenue = sum(u.id, 'revenue');
    return { id: u.id, growth: was === undefined ? g : 0.75 * was + 0.25 * g, revenue, ebitda: Math.max(0, sum(u.id, 'ebitda')) };
  });
  const revenue = rows.reduce((a, r) => a + r.revenue, 0);
  const ebitda = rows.reduce((a, r) => a + r.ebitda, 0);
  const growth = rows.reduce((a, r) => a + r.growth * r.revenue, 0) / Math.max(1e-9, revenue);
  const parts = rows.map((r) => {
    const margin = r.ebitda / Math.max(1e-9, r.revenue);
    const ahead = outlook[r.id] ?? 0;
    const view = ahead < 0 ? ahead * sp.partsOutlookFear : ahead * sp.partsOutlookCredit * credibility;
    const spread = sp.partsGrowthSlope * (r.growth - growth + view) + sp.partsMarginSlope * (margin - sp.partsReferenceMargin);
    return { id: r.id, growth: r.growth, margin, weight: ebitda > 0 ? r.ebitda / ebitda : 0, spread: clamp(spread, -sp.partsMaxSpread, sp.partsMaxSpread) };
  });
  return { parts, mix: parts.reduce((a, x) => a + x.weight * x.spread, 0) };
}

/** Fundamental value per share: EV on forward EBITDA, less debt, plus cash (idle cash at a haircut). */
export function fairValuePerShare(v: ValuationInputs, sp: StreetParams): { perShare: number; multiple: number } {
  const multiple = evMultiple(v, sp);
  const addBack = sp.rdAddBackWeight * v.credibility * v.excessRd * 4;
  // Run-rate leans on the trailing year; the latest quarter adds some weight.
  const runRate = 0.75 * v.ttmEbitda + 0.25 * v.lastQuarterEbitda * 4 + addBack;
  const ntmEbitda = Math.max(0, runRate * (1 + clamp(v.expectedGrowth, -0.1, 0.15)));
  const ev = multiple * ntmEbitda;
  const operatingCash = Math.min(v.cash, v.minCash);
  const excessCash = Math.max(0, v.cash - v.minCash);
  const equity = ev - v.debt - v.otherLiabilities + operatingCash + (1 - sp.idleCashHaircut) * excessCash;
  // A distressed equity still has option value: floor at a small fraction of book-free value.
  // Never quite zero: a penny a share keeps log returns finite for a wiped-out equity.
  const perShare = Math.max(equity, 0.02 * ev, 0.01 * v.shares) / v.shares;
  return { perShare, multiple };
}

/** Sentiment: mean-reverting log deviation from fair value, kicked by EPS surprises and noise. */
export function nextSentiment(prev: number, surprise: number, z: number, sp: StreetParams): number {
  return sp.sentimentPersistence * prev + surpriseReaction(surprise, sp) + sp.idioVol * z;
}

/**
 * Soft cap on one quarter's log price move: tanh squash toward the caps. Keeps the worst and
 * best quarters in a believable band; the squeezed-out part stays in sentiment, so the price
 * still converges toward fair value over the next quarters.
 */
export function capMove(logMove: number, sp: StreetParams): number {
  const cap = logMove < 0 ? sp.maxLogDrop : sp.maxLogGain;
  return cap * Math.tanh(logMove / cap);
}

export function nextMarketFactor(prev: number, z: number, sp: StreetParams): number {
  return sp.marketPersistence * prev + sp.marketVol * z;
}

export type { StreetState, ValuationInputs };
