import type { CompanyState, MacroRegime, StreetParams, StreetState, TrailingPoint } from './types';
import { clamp } from './metrics';

/**
 * Consensus (design doc §10): anchors on management guidance, weighted by credibility;
 * the rest is the analysts' own run-rate model.
 */
export function formConsensus(state: CompanyState, guidance: number): { consensus: number; analystModel: number } {
  const last = state.trailing[state.trailing.length - 1]!;
  const analystModel = last.adjEps * (1 + state.street.expectedGrowth / 4);
  const c = state.street.credibility;
  return { consensus: c * guidance + (1 - c) * analystModel, analystModel };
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

/** Street's long-run growth view: trailing revenue + EPS growth, plus partial credit for the visible R&D pipeline. */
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
  const revG = clamp(yoy(now.revenue, yearAgo.revenue), -0.15, 0.2);
  const epsG = clamp(yoy(now.adjEps, yearAgo.adjEps), -0.2, 0.25);
  const historical = 0.9 * revG + 0.1 * epsG;
  const pipelineCredit = sp.pipelineCreditWeight * credibility * pipelineSignal;
  const prevHistorical = prevExpected - prevPipelineCredit;
  const smoothed = 0.75 * prevHistorical + 0.25 * historical;
  return { expected: smoothed + pipelineCredit, pipelineCredit };
}

export interface ValuationInputs {
  regime: MacroRegime;
  /** Smoothed regime base multiple (see smoothBaseMultiple). */
  baseMultiple: number;
  ttmEbitda: number;
  lastQuarterEbitda: number;
  debt: number;
  cash: number;
  minCash: number;
  /** Debt-like liabilities the Street deducts (litigation and recall reserves). */
  otherLiabilities: number;
  shares: number;
  expectedGrowth: number;
  leverage: number;
  avgSurprise: number;
  marketFactor: number;
  credibility: number;
  /** Quarterly R&D above baseline; partly treated as investment rather than expense. */
  excessRd: number;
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
  return clamp(m, sp.minMultiple, sp.maxMultiple) * Math.exp(v.marketFactor);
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
  const perShare = Math.max(equity, 0.02 * ev) / v.shares;
  return { perShare, multiple };
}

/** Sentiment: mean-reverting log deviation from fair value, kicked by EPS surprises and noise. */
export function nextSentiment(prev: number, surprise: number, z: number, sp: StreetParams): number {
  return (
    sp.sentimentPersistence * prev +
    sp.surpriseSensitivity * clamp(surprise, -sp.surpriseClip, sp.surpriseClip) +
    sp.idioVol * z
  );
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

export type { StreetState };
