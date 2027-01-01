import type { CompanyState, MacroRegime, PartValue, StreetParams, StreetState, TrailingPoint, ValuationInputs } from './types';
import { clamp } from './metrics';
import { standingTotal } from './standing';

/** How far analysts follow a guide that is below their own model, even from a CEO they doubt. */
export const GUIDE_DOWN_WEIGHT = 0.7;

/**
 * Consensus (design doc §10): anchors on management guidance, weighted by credibility;
 * the rest is the analysts' own run-rate model. A guide below their model is followed nearly all the
 * way down whoever gives it: nobody stays above a company that says it will earn less.
 * `launch` is what opening a new unit does to this quarter's EPS, announced with the plan.
 */
export function formConsensus(state: CompanyState, guidance: number, investment = 0, launch = 0): { consensus: number; analystModel: number } {
  const last = state.trailing[state.trailing.length - 1]!;
  // Announced program spend is known: analysts take last quarter's out and this quarter's in.
  const perShare = (x: number) => (x * (1 - state.config.taxRate)) / state.sharesOutstanding;
  const analystModel = (last.adjEps + (last.pf?.eps ?? 0) + perShare(state.street.lastInvestment ?? 0)) * (1 + state.street.expectedGrowth / 4) - perShare(investment) + launch;
  const c = guidance < analystModel ? Math.max(state.street.credibility, GUIDE_DOWN_WEIGHT) : state.street.credibility;
  return { consensus: c * guidance + (1 - c) * analystModel, analystModel };
}

/** A guide: the plan less a cushion of `sandbag` (a stretch if negative), whatever the sign of the plan. */
export function shade(plan: number, sandbag: number): number {
  return plan - Math.abs(plan) * clamp(sandbag, -0.2, 0.5);
}

/** The guidance cushion the Street assumes before it has seen one (the industry's usual). */
export const DEFAULT_CUSHION = 0.036;

/**
 * The guide the Street expects from you on this call. It knows your habit (`street.cushion`), so it
 * expects your plan less your usual cushion: a guide at your habit is a hold, and only a guide above
 * your habit is a raise. If the plan itself has fallen well short of the analysts' model (more than
 * `guidanceSlack`), the shortfall is news, and the same guide reads as a cut.
 */
export function preCallView(next: CompanyState, investment: number, plan: number, sp: StreetParams): number {
  const { analystModel } = formConsensus(next, 0, investment);
  const slack = sp.guidanceSlack * Math.abs(analystModel);
  return shade(Math.max(plan, analystModel - slack), next.street.cushion ?? DEFAULT_CUSHION);
}

/** The habit after one more call. A one-off stretch or sandbag moves it, but the Street forgives extremes. */
export function nextCushion(prev: number | undefined, sandbag: number, sp: StreetParams): number {
  const was = prev ?? DEFAULT_CUSHION;
  return was + sp.guidanceHabitRate * (clamp(sandbag, -0.05, 0.12) - was);
}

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

/**
 * How the last guide turned out, when it moved off your habit. A raise you then delivered and a cut
 * that came before a weak quarter told the Street something true; a cut before a fine quarter was a
 * false alarm. A guide at your habit says nothing new, so it is never a call either way (null). A
 * raise you missed is an ordinary miss, which already costs trust.
 *   `view` is what the Street expected of the quarter before that guide.
 */
export type GuideCall = 'delivered' | 'warned' | 'falseAlarm';
export function guideCall(change: number | undefined, guide: number, view: number | undefined, actual: number, sp: StreetParams): GuideCall | null {
  if (change === undefined || view === undefined) return null;
  const read = guideRead(change, sp);
  if (read === 'raise') return versus(actual, guide) >= 0 ? 'delivered' : null;
  if (read === 'cut') return versus(actual, view) < 0 ? 'warned' : 'falseAlarm';
  return null;
}

/** What that does to credibility: a good call wins a share of what is left to win, a false alarm costs a share of what you have. */
export function guideCallCredibility(call: GuideCall | null, credibility: number, sp: StreetParams): number {
  if (call === null) return 0;
  return call === 'falseAlarm' ? -sp.credibilityFalseAlarm * credibility : sp.credibilityGoodCall * (1 - credibility);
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

/** EPS as reported and quoted: to the cent (the same rounding `dollars` shows). */
export const cents = (x: number): number => Number(x.toFixed(2));

/** EPS against a guide or the Street, judged on the cents everyone sees: 1 beat, 0 in line, -1 short. */
export const versus = (actual: number, bar: number): number => Math.sign(cents(actual) - cents(bar)) || 0;

/** EPS surprise as a share of consensus. The same number to the cent is in line: no surprise at all. */
export function epsSurprise(actual: number, consensus: number): number {
  if (versus(actual, consensus) === 0) return 0;
  return (actual - consensus) / Math.max(Math.abs(consensus), 0.02);
}

export const CREDIBILITY_MIN = 0.1;
export const CREDIBILITY_MAX = 0.95;

/** Add to (or take from) credibility. Gains above `credibilityHigh` count for less: near the top there is little left to prove. */
export function addCredibility(c: number, delta: number, sp: StreetParams): number {
  if (delta <= 0) return clamp(c + delta, CREDIBILITY_MIN, CREDIBILITY_MAX);
  const full = Math.min(delta, Math.max(0, sp.credibilityHigh - c));
  return clamp(c + full + sp.credibilityHighGain * (delta - full), CREDIBILITY_MIN, CREDIBILITY_MAX);
}

/** A new CEO's share of the usual cost of a miss or a company event. */
export const honeymoonShare = (quarter: number, sp: StreetParams): number => (quarter < sp.honeymoonQuarters ? sp.honeymoonMissShare : 1);

/**
 * How much of a miss was yours: your surprise less the rivals' average, over your surprise. A miss the
 * whole sector shared says little about management, but some of it always sticks. When the rivals did
 * fine, all of it is yours.
 */
export function missShare(surprise: number, peerSurprise: number | undefined, sp: StreetParams): number {
  if (surprise >= 0 || peerSurprise === undefined || peerSurprise >= 0) return 1;
  return clamp((surprise - peerSurprise) / surprise, sp.credibilityMissFloor, 1);
}

/** High credibility fades unless it is kept up. */
export const fadedCredibility = (credibility: number, sp: StreetParams): number => credibility - sp.credibilityUpkeep * Math.max(0, credibility - sp.credibilityHigh);

/**
 * Beats build credibility slowly (faster from a low level: there is more to win back), misses destroy it
 * fast. A miss costs only the part that was yours (`peerSurprise`: the rivals' average that quarter), and
 * half in a new CEO's first `honeymoonQuarters`.
 */
export function updateCredibility(credibility: number, surprise: number, sp: StreetParams, quarter = Infinity, peerSurprise?: number): number {
  const faded = fadedCredibility(credibility, sp);
  if (surprise >= -0.01) {
    // Landing near the guide earns trust; a blowout says the guide was a lowball and earns little.
    const low = 1 + sp.credibilityLowBoost * Math.max(0, 1 - faded / sp.credibilityLowStart);
    return addCredibility(faded, sp.credibilityBeat * low * (1 - faded) * (surprise <= sp.credibilityNear ? 1 : sp.credibilityLowball), sp);
  }
  const share = honeymoonShare(quarter, sp) * missShare(surprise, peerSurprise, sp);
  return addCredibility(faded, -share * Math.min(sp.credibilityMissMax, sp.credibilityMissRate * -surprise), sp);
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
  const epsG = clamp(yoy(now.adjEps + (now.pf?.eps ?? 0), yearAgo.adjEps + (yearAgo.pf?.eps ?? 0)), -0.2, 0.25);
  const historical = 0.9 * revG + 0.1 * epsG;
  const pipelineCredit = sp.pipelineCreditWeight * credibility * pipelineSignal;
  const prevHistorical = prevExpected - prevPipelineCredit;
  const smoothed = (1 - sp.growthSmoothing) * prevHistorical + sp.growthSmoothing * historical;
  return { expected: smoothed + pipelineCredit, pipelineCredit };
}


export function smoothBaseMultiple(prev: number, regime: MacroRegime, sp: StreetParams): number {
  return prev + sp.multipleSmoothing * (sp.regimeMultiple[regime] - prev);
}

/**
 * The leverage the Street prices in, against what the company reports. It is slow both ways: new debt
 * sinks in over years, and a deleveraging must last to be believed. Debt past the alarm level is
 * priced at once.
 */
export function nextPricedLeverage(prev: number, reported: number, sp: StreetParams): number {
  if (reported < prev) return prev + sp.leverageForgiveness * (reported - prev);
  const alarm = sp.leverageAlarm;
  const calm = Math.min(prev, alarm);
  const noticed = calm + sp.leverageNotice * (Math.min(reported, alarm) - calm);
  return Math.max(prev, noticed + Math.max(0, reported - alarm));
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
  // In a market slump investors run from debt first, and it comes back with the market.
  m -= sp.slumpFear * Math.max(0, -v.marketFactor) * Math.max(0, v.leverage - sp.slumpFearStart);
  m -= sp.sandbagPenalty * Math.max(0, v.avgSurprise - sp.sandbagTolerance);
  m -= sp.credibilityDiscountSlope * Math.max(0, sp.credibilityDiscountStart - v.credibility);
  // The parts: a dollar of EBITDA earned in a faster-growing, richer-margin unit is worth more turns.
  m += v.mix;
  // Growth that came from buybacks, tax or one-timers doesn't earn a growth multiple.
  m -= sp.qualitySlope * v.lowQuality;
  // Investor Day: what the Street believes of your three-year targets, and how the last ones ended.
  m += v.investorDay ?? 0;
  // Growth, margin and returns against the rivals: what the Street pays most for.
  m += standingTotal(v.standing, sp);
  // A simpler company loses less to the conglomerate discount.
  return clamp(m, sp.minMultiple, sp.maxMultiple) * (1 + (v.focus ?? 0));
}

/**
 * Sum of the parts: each unit is worth the company multiple plus a spread for its own growth (vs the
 * company's) and its own margin (vs an ordinary industrial segment). Weighted by EBITDA, the spreads
 * give the turns the portfolio's mix adds. `prev` holds last quarter's growth views (none = the start);
 * `peers` is what each unit's own industry trades at, over an ordinary industrial's.
 * `outlook` is growth an announced strategy should still add or cost.
 */
export function sumOfParts(prev: PartValue[], trailing: TrailingPoint[], sp: StreetParams, outlook: Record<string, number> = {}, credibility = 0.6, peers: Record<string, number> = {}): { parts: PartValue[]; mix: number } {
  const now = trailing[trailing.length - 1]!.point;
  const yearAgo = trailing[trailing.length - 5] ?? trailing[0]!;
  const then = yearAgo.point;
  const ttm = trailing.slice(-4);
  const sum = (id: string, k: 'revenue' | 'ebitda') => ttm.reduce((a, t) => a + (t.point.units.find((u) => u.id === id)?.[k] ?? 0) + (t.pf?.units[id]?.[k] ?? 0), 0);
  const rows = now.units.filter((u) => u.revenue > 0).map((u) => {
    const before = then.units.find((x) => x.id === u.id);
    const base = before ? before.volume + (yearAgo.pf?.units[u.id]?.volume ?? 0) : u.volume;
    // Nothing to compare a new unit with in its first year: it counts as growing as fast as the Street pays for.
    const g = base < 1e-9 ? 0.2 : clamp(yoy(u.volume, base), -0.15, 0.2);
    const was = prev.find((x) => x.id === u.id)?.growth;
    const revenue = sum(u.id, 'revenue');
    return { id: u.id, growth: was === undefined ? g : (1 - sp.growthSmoothing) * was + sp.growthSmoothing * g, revenue, ebitda: Math.max(0, sum(u.id, 'ebitda')) };
  });
  const revenue = rows.reduce((a, r) => a + r.revenue, 0);
  const ebitda = rows.reduce((a, r) => a + r.ebitda, 0);
  const growth = rows.reduce((a, r) => a + r.growth * r.revenue, 0) / Math.max(1e-9, revenue);
  const parts = rows.map((r) => {
    const margin = r.ebitda / Math.max(1e-9, r.revenue);
    const ahead = outlook[r.id] ?? 0;
    const view = ahead < 0 ? ahead * sp.partsOutlookFear : ahead * sp.partsOutlookCredit * credibility;
    const spread = sp.partsGrowthSlope * (r.growth - growth + view) + sp.partsMarginSlope * (margin - sp.partsReferenceMargin);
    return { id: r.id, growth: r.growth, margin, weight: ebitda > 0 ? r.ebitda / ebitda : 0, spread: clamp(spread, -sp.partsMaxSpread, sp.partsMaxSpread) + (peers[r.id] ?? 0) };
  });
  return { parts, mix: parts.reduce((a, x) => a + x.weight * x.spread, 0) };
}

/** Turns for the industries a company's units are in (data/industries.ts). */
export const peersOf = (config: CompanyState['config']): Record<string, number> => Object.fromEntries(config.units.filter((u) => u.peers).map((u) => [u.id, u.peers!]));

/** Fundamental value per share: EV on forward EBITDA, less debt, plus cash (idle cash at a haircut). */
export function fairValuePerShare(v: ValuationInputs, sp: StreetParams): { perShare: number; multiple: number } {
  const multiple = evMultiple(v, sp);
  const addBack = sp.rdAddBackWeight * v.credibility * v.excessRd * 4;
  // Run-rate leans on the trailing year; the latest quarter adds some weight.
  const w = sp.latestQuarterWeight;
  const runRate = (1 - w) * v.ttmEbitda + w * v.lastQuarterEbitda * 4 + addBack;
  const forward = 1 + clamp(v.expectedGrowth, -0.1, 0.15);
  const ntmEbitda = Math.max(0, runRate * forward + (v.promised ?? 0));
  // The public's slice of a listed unit, at that unit's own multiple, is not yours.
  const theirs = Math.max(0, v.minorityEbitda ?? 0) * forward * Math.max(0, multiple + (v.minoritySpread ?? 0));
  const ev = multiple * ntmEbitda - theirs + (v.ventures ?? 0);
  const operatingCash = Math.min(v.cash, v.minCash);
  const excessCash = Math.max(0, v.cash - v.minCash);
  const equity = ev - v.debt - v.otherLiabilities + operatingCash + (1 - sp.idleCashHaircut) * excessCash;
  // A distressed equity still has option value while the business earns: a floor as a share of its enterprise value.
  // Never quite zero: a penny a share keeps log returns finite for a wiped-out equity.
  const calm = Math.max(equity, sp.distressFloor * ev, 0.01 * v.shares);
  // The market's mood moves every stock by the same share, whatever the company owes: yours and the rivals' alike.
  const mood = Math.exp(v.marketFactor);
  const perShare = (calm * mood) / v.shares;
  return { perShare, multiple: ntmEbitda > 0 ? multiple + (calm * (mood - 1)) / ntmEbitda : multiple * mood };
}

/**
 * How much of the conglomerate discount a simpler company wins back. The Street's base multiples already
 * carry the discount for the company you took over; it shrinks in recessions, so there is less to win then.
 */
export function focusGain(state: CompanyState, baseMultiple: number, sp: StreetParams): number {
  // A unit you opened yourself was never part of that discount, so neither opening nor selling it counts. One you bought
  // makes the company harder to follow, and so, a little, does a split: the same business with two stories.
  const all = state.config.units.filter((u) => u.launched === undefined && u.joined === undefined).length;
  const held = state.units.reduce((a, u, i) => {
    const uc = state.config.units[i]!;
    return a + (u.gone || uc.launched !== undefined ? 0 : !uc.joined ? 1 : uc.joined.how === 'bought' ? sp.boughtUnitComplexity : sp.splitUnitComplexity);
  }, 0);
  const unlocked = clamp((all - held) / Math.max(1, all - 1) + (state.minority ? sp.listingUnlock : 0), -1, 1);
  return unlocked * conglomerateDiscount(baseMultiple, sp) - (state.sprawl ?? 0);
}

/**
 * What each young unit is worth to the Street beyond its earnings ($M): investors pay for its sales while
 * it grows, as far as they trust you, so its early losses don't sink the stock. That fades with age, and
 * a unit that earns well is simply worth its earnings.
 */
export function youngValue(state: Pick<CompanyState, 'config' | 'units' | 'trailing' | 'quarter' | 'minority'>, credibility: number, baseMultiple: number, sp: StreetParams): Record<string, number> {
  const out: Record<string, number> = {};
  const [from, to] = sp.youngFade;
  state.config.units.forEach((uc, i) => {
    if (uc.launched === undefined || state.units[i]!.gone) return;
    const age = state.quarter - uc.launched;
    const young = clamp((to - age) / (to - from), 0, 1);
    const sales = 4 * (state.trailing.at(-1)!.point.units.find((u) => u.id === uc.id)?.revenue ?? 0);
    const ebitda = state.trailing.slice(-4).reduce((a, t) => a + (t.point.units.find((u) => u.id === uc.id)?.ebitda ?? 0), 0);
    const mine = state.minority?.unitId === uc.id ? 1 - state.minority.share : 1;
    out[uc.id] = young * mine * Math.max(0, sp.youngTurns * credibility * sales - baseMultiple * ebitda);
  });
  return out;
}

/** The discount itself, today. */
export function conglomerateDiscount(baseMultiple: number, sp: StreetParams): number {
  const top = sp.regimeMultiple.expansion;
  const stress = clamp((top - baseMultiple) / (top - sp.regimeMultiple.recession), 0, 1);
  return sp.conglomerateDiscount * (1 - sp.conglomerateRecession * stress);
}

/** Sentiment: mean-reverting log deviation from fair value, kicked by EPS surprises and noise. */
export function nextSentiment(prev: number, surprise: number, z: number, sp: StreetParams): number {
  return sp.sentimentPersistence * prev + surpriseReaction(surprise, sp) + sp.idioVol * z;
}

/** The rating agencies' ladder, on net debt / EBITDA. */
export function creditRating(leverage: number): string {
  if (leverage < 0.5) return 'AA';
  if (leverage < 1.5) return 'A';
  if (leverage < 2.8) return 'BBB';
  if (leverage < 4) return 'BB';
  return 'B';
}
/** What each rating is worth to the P/E (log). Losing investment grade is the cliff: many funds may not own what is left. */
export const RATING_WORTH: Record<string, number> = { AA: 0.01, A: 0, BBB: -0.015, BB: -0.115, B: -0.185 };
/** The re-rating when the credit rating changes. */
export const creditMove = (before: number, after: number) => RATING_WORTH[creditRating(after)]! - RATING_WORTH[creditRating(before)]!;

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
