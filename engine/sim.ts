import type {
  BusinessUnitState,
  CallInput,
  CredibilityPart,
  CompanyConfig,
  CompanyState,
  Decisions,
  EngineParams,
  MacroRegime,
  QuarterRecord,
  QuarterShocks,
  StreetParams,
  ValuationInputs,
} from './types';
import { operateQuarter } from './accounting';
import { REGIME_DEMAND, START_RATE, generateShockPath, zeroShocks } from './macro';
import { epsQuality, scalePoint } from './bridge';
import { clamp, minOperatingCash, netDebtToEbitda, ttmAdjustedEps } from './metrics';
import {
  DEFAULT_CUSHION,
  addCredibility,
  epsSurprise,
  expectedGrowth,
  fadedCredibility,
  honeymoonShare,
  missShare,
  formConsensus,
  fairValuePerShare,
  nextMarketFactor,
  nextPricedLeverage,
  nextSentiment,
  capMove,
  guidanceReaction,
  guideCall,
  guideCallCredibility,
  guideChange,
  nextCushion,
  nextGuideBeat,
  preCallView,
  shade,
  smoothBaseMultiple,
  sumOfParts,
  surpriseReaction,
  updateCredibility,
} from './street';

export type Policy = (state: CompanyState) => Decisions;

/** Default guidance cushion: guide this far below the internal forecast (research §7: ~76% of companies beat). */
export const DEFAULT_SANDBAG = DEFAULT_CUSHION;

/** Default management: baseline spend, no programs, no buybacks, keep the current dividend. */
export function baselineDecisions(state: CompanyState): Decisions {
  const units: Decisions['units'] = {};
  for (const u of state.config.units) units[u.id] = { rdMultiplier: 1, capexMultiplier: 1 };
  return {
    units,
    costCutProgram: 0,
    buyback: 0,
    debtChange: 0,
    dividendPerShare: state.dividendPerShare,
    guidanceSandbag: DEFAULT_SANDBAG,
  };
}

/** Build the opening state. The balance sheet balances by construction (retained earnings is the plug at t0 only). */
export function createCompany(
  config: CompanyConfig,
  p: EngineParams,
  sp: StreetParams,
  startRegime: MacroRegime = 'expansion',
): CompanyState {
  const units: BusinessUnitState[] = config.units.map((uc) => {
    const q = uc.annualRevenue / 4;
    return {
      id: uc.id,
      name: uc.name,
      quarterlyRevenue: q,
      volume: q,
      priceIndex: 1,
      pendingShareShift: 0,
      salesCapacity: 1,
      pipeline: (uc.rdRatio * q) / p.pipelineDecay,
      recallRecovery: 0,
      capability: uc.rdRatio,
      sgaRatio: uc.sgaRatio,
      fixedSga: uc.sgaRatio * p.sgaFixedShare * q,
      health: 1,
      pipelineLuck: 1,
      trendDrift: 0,
      marginDrift: 0,
    };
  });
  const qRevenue = units.reduce((s, u) => s + u.quarterlyRevenue, 0);
  const qCogs = config.units.reduce((s, uc) => s + (uc.annualRevenue / 4) * (1 - uc.grossMargin), 0);
  const ppe = config.units.reduce((s, uc) => s + uc.capitalIntensity * uc.annualRevenue, 0);
  const receivables = (qRevenue * p.arDays) / 91.25;
  const inventory = (qCogs * p.inventoryDays) / 91.25;
  const payables = (qCogs * p.apDays) / 91.25;
  const totalAssets = config.cash + receivables + inventory + ppe + config.goodwill;
  const totalLiabilities = payables + config.debt;
  const retainedEarnings = totalAssets - totalLiabilities - config.paidInCapital;

  // Rough steady-state EBITDA to seed the trailing year before the warm-up quarter.
  const roughQEbitda =
    config.units.reduce((s, uc) => s + (uc.annualRevenue / 4) * (uc.grossMargin - uc.sgaRatio - uc.rdRatio), 0) -
    config.corporateCostRatio * qRevenue;
  const startGrowth =
    config.units.reduce((s, uc) => s + uc.annualRevenue * (uc.matureGrowth + uc.lifecycleGrowthPremium), 0) /
    config.units.reduce((s, uc) => s + uc.annualRevenue, 0);

  const state: CompanyState = {
    config,
    quarter: 0,
    regime: startRegime,
    riskFreeRate: START_RATE[startRegime],
    units,
    balance: {
      cash: config.cash,
      receivables,
      inventory,
      ppe,
      goodwill: config.goodwill,
      totalAssets,
      payables,
      restructuringReserve: 0,
      legalReserve: 0,
      debt: config.debt,
      totalLiabilities,
      paidInCapital: config.paidInCapital,
      retainedEarnings,
      treasuryStock: 0,
      totalEquity: config.paidInCapital + retainedEarnings,
    },
    sharesOutstanding: config.sharesOutstanding,
    dividendPerShare: config.dividendPerShare,
    street: {
      price: 1,
      sentiment: 0,
      marketFactor: 0,
      baseMultiple: sp.regimeMultiple[startRegime],
      credibility: 0.6,
      avgSurprise: 0,
      expectedGrowth: startGrowth,
      pipelineCredit: 0,
      pricedLeverage: 0,
      lastConsensus: 0,
      lastGuidance: 0,
      lastSurprise: 0,
      evMultiple: 0,
      fairValuePerShare: 0,
      parts: [],
      valuation: {} as ValuationInputs, // set below, once the opening valuation is known
    },
    trailing: [0, 1, 2, 3].map(() => ({
      revenue: qRevenue,
      adjEps: 0,
      adjEbitda: roughQEbitda,
      point: undefined as never, // replaced below, once the warm-up quarter is known
    })),
    tsrUnits: 1,
    initialPrice: 1,
  };

  // Warm-up: one no-surprise quarter (not committed) gives a consistent trailing year for the Street.
  const warm = operateQuarter(state, baselineDecisions(state), zeroShocks(units.length), p);
  // The year before you took over: each unit back-cast at its own growth.
  const unitGrowth = config.units.map((uc) => uc.matureGrowth + uc.lifecycleGrowthPremium + uc.macroBeta * REGIME_DEMAND[startRegime]);
  state.trailing = [4, 3, 2, 1].map((k) => {
    const point = scalePoint(warm.point, unitGrowth.map((g) => Math.pow(1 + g, -k / 4)));
    return {
      revenue: point.revenue,
      volume: point.revenue,
      adjEps: point.adjustedEps,
      adjEbitda: (warm.income.adjustedEbitda * point.revenue) / warm.point.revenue,
      point,
    };
  });
  const ttm = state.trailing.reduce((s, t) => s + t.adjEbitda, 0);
  const lev = netDebtToEbitda(config.debt, config.cash, ttm);
  // The Street starts from each unit's long-run growth (its lifecycle), as it does for the company.
  const parts0 = config.units.map((uc) => ({ id: uc.id, growth: uc.matureGrowth + uc.lifecycleGrowthPremium, margin: 0, weight: 0, spread: 0 }));
  const sotp = sumOfParts(parts0, state.trailing, sp);
  state.street.parts = sotp.parts;
  const valuation0: ValuationInputs = {
      regime: startRegime,
      baseMultiple: sp.regimeMultiple[startRegime],
      ttmEbitda: ttm,
      lastQuarterEbitda: state.trailing[3]!.adjEbitda,
      debt: config.debt,
      cash: config.cash,
      minCash: minOperatingCash(state),
      otherLiabilities: 0,
      shares: config.sharesOutstanding,
      expectedGrowth: startGrowth,
      leverage: lev,
      avgSurprise: 0,
      marketFactor: 0,
      credibility: 0.6,
      excessRd: 0,
      mix: sotp.mix,
      lowQuality: 0,
  };
  const { perShare, multiple } = fairValuePerShare(valuation0, sp);
  state.street.valuation = valuation0;
  state.street.price = perShare;
  state.street.fairValuePerShare = perShare;
  state.street.evMultiple = multiple;
  state.street.pricedLeverage = lev;
  state.initialPrice = perShare;
  return state;
}

/** Next quarter's plan as management forecasts it on the call: this quarter's carried forward, minus one-offs. */
export function carryForward(d: Decisions): Decisions {
  const units: Decisions['units'] = {};
  for (const [id, u] of Object.entries(d.units)) units[id] = { ...u, priceChange: 0 };
  const out: Decisions = {
    units,
    costCutProgram: 0,
    buyback: 0,
    debtChange: 0,
    dividendPerShare: d.dividendPerShare,
    guidanceSandbag: d.guidanceSandbag,
  };
  // Announced programs keep running: their spend is in the plan.
  const investment = d.extras?.investment ?? 0;
  if (investment > 0) out.extras = { investment };
  // Payroll, grants vesting and productivity carry on; severance is a one-off.
  if (d.workforce) {
    const { severance: _severance, ...recurring } = d.workforce;
    out.workforce = recurring;
  }
  return out;
}

/** The guidance this quarter is measured against (see playQuarter, step 1). */
export function quarterGuidance(state: CompanyState, decisions: Decisions, investment: number, p: EngineParams): number {
  const issued = state.street.nextGuidance;
  if (issued !== undefined) {
    const perShare = (x: number) => (x * (1 - state.config.taxRate)) / state.sharesOutstanding;
    return issued - perShare(investment - (state.street.guidedInvestment ?? 0));
  }
  const forecast = operateQuarter(state, decisions, zeroShocks(state.units.length), p);
  return shade(forecast.income.adjustedEps, decisions.guidanceSandbag);
}

/** A quarter's numbers before the Street reacts to them. */
export interface Reported {
  investment: number;
  guidance: number;
  consensus: number;
  result: ReturnType<typeof operateQuarter>;
  /** EPS against consensus. */
  surprise: number;
}

/** Steps 1 and 2 of a quarter: the Street sets consensus on the standing guide, and the quarter happens. */
export function reportQuarter(state: CompanyState, decisions: Decisions, shocks: QuarterShocks, p: EngineParams): Reported {
  // Announced program spend the guide did not include (or included but stopped) is known to the Street.
  // The first quarter guides off the forecast.
  const investment = Math.max(0, decisions.extras?.investment ?? 0);
  const guidance = quarterGuidance(state, decisions, investment, p);
  const { consensus } = formConsensus(state, guidance, investment);
  const result = operateQuarter(state, decisions, shocks, p);
  return { investment, guidance, consensus, result, surprise: epsSurprise(result.income.adjustedEps, consensus) };
}

/**
 * Play one quarter: the Street sets consensus on the guidance from the last call,
 * the quarter happens, results are reported, management guides the next quarter on the call
 * and the stock reacts to all of it. `peers.surprise` is the rivals' average EPS surprise this quarter: a
 * miss they shared costs less credibility. `peers.reported` is this quarter's reportQuarter, if already run.
 */
export function playQuarter(
  state: CompanyState,
  decisions: Decisions,
  shocks: QuarterShocks,
  p: EngineParams,
  sp: StreetParams,
  peers: { surprise?: number; reported?: Reported } = {},
): { state: CompanyState; record: QuarterRecord } {
  // 1 and 2. Guidance and consensus were set on last quarter's call, and the quarter happens.
  const { investment, guidance, consensus, result: r, surprise } = peers.reported ?? reportQuarter(state, decisions, shocks, p);

  // 3. The Street reacts.
  // Bad news nobody saw coming costs management some credibility too.
  const extras = decisions.extras ?? {};
  const call: CallInput = decisions.call ?? { sandbag: decisions.guidanceSandbag };
  // Did last quarter's guide tell the Street something true? (Program spend moved the guide, so it moves the old view too.)
  const moved = guidance - (state.street.nextGuidance ?? guidance);
  const verdict = guideCall(state.street.nextChange, guidance, state.street.nextView === undefined ? undefined : state.street.nextView + moved, r.income.adjustedEps, sp);
  const callCredibility = guideCallCredibility(verdict, state.street.credibility, sp);
  const before = state.street.credibility;
  const faded = fadedCredibility(before, sp);
  const afterResult = updateCredibility(before, surprise, sp, state.quarter, peers.surprise);
  const afterGuide = addCredibility(afterResult, callCredibility, sp);
  const eventTrust = sp.eventCredibilityHit * honeymoonShare(state.quarter, sp);
  const rest = (extras.credibility ?? 0) - eventTrust * r.events.length + (call.credibility ?? 0);
  const credibility = addCredibility(afterGuide, rest, sp);
  // The last step can be squeezed (near the top or the bottom), so its causes share what was left of it.
  const kept = Math.abs(rest) > 1e-9 ? (credibility - afterGuide) / rest : 1;
  const credibilityParts = (
    [
      { cause: 'fade', v: faded - before },
      { cause: 'result', v: afterResult - faded },
      { cause: 'guide', v: afterGuide - afterResult },
      ...r.events.map((e): CredibilityPart => ({ cause: 'event', kind: e.kind, v: -eventTrust * kept })),
      { cause: 'extras', v: (extras.credibility ?? 0) * kept },
      { cause: 'call', v: (call.credibility ?? 0) * kept },
    ] as CredibilityPart[]
  ).filter((x) => Math.abs(x.v) > 1e-9);
  const avgSurprise = 0.8 * state.street.avgSurprise + 0.2 * surprise;
  const guideBeat = nextGuideBeat(state.street.guideBeat, r.income.adjustedEps, guidance);
  const trailing = [
    ...state.trailing,
    {
      revenue: r.income.revenue,
      volume: r.units.reduce((a, u) => a + u.quarterlyRevenue / Math.max(0.01, u.priceIndex), 0),
      adjEps: r.income.adjustedEps,
      adjEbitda: r.income.adjustedEbitda,
      point: r.point,
    },
  ].slice(-8);
  // How good is the EPS growth, and which units earn the EBITDA?
  const quality = epsQuality(trailing[trailing.length - 5]!.point, r.point, sp);
  const { parts, mix } = sumOfParts(state.street.parts, trailing, sp, decisions.extras?.outlook, state.street.credibility);
  const { expected, pipelineCredit } = expectedGrowth(
    state.street.expectedGrowth,
    trailing,
    r.pipelineGrowthSignal,
    credibility,
    sp,
    state.street.pipelineCredit,
  );
  const marketFactor = nextMarketFactor(state.street.marketFactor, shocks.market, sp);
  const baseMultiple = smoothBaseMultiple(state.street.baseMultiple, r.regime, sp);
  const pricedLeverage = nextPricedLeverage(state.street.pricedLeverage, r.leverage, sp);
  const minCash = state.config.minCashRatio * r.income.revenue * 4;
  const valuation: ValuationInputs = {
      regime: r.regime,
      baseMultiple,
      ttmEbitda: r.ttmEbitda,
      lastQuarterEbitda: r.income.adjustedEbitda,
      debt: r.balance.debt,
      cash: r.balance.cash,
      minCash,
      otherLiabilities: r.balance.legalReserve,
      shares: r.sharesOutstanding,
      expectedGrowth: expected,
      leverage: pricedLeverage,
      avgSurprise,
      marketFactor,
      credibility,
      excessRd: r.excessRd,
      mix,
      lowQuality: quality.discounted,
      investorDay: extras.investorDay ?? state.street.valuation.investorDay ?? 0,
  };
  const { perShare, multiple } = fairValuePerShare(valuation, sp);
  // Event shock: the Street overreacts to bad news beyond the reserve it deducts.
  const marketCap = state.street.price * state.sharesOutstanding;
  const eventHit = r.events.reduce(
    (s, e) => s + sp.eventBaseHit[e.kind] + (sp.eventOverreaction * (e.charge + 0.3 * e.impairment)) / Math.max(1, marketCap),
    0,
  );
  const eventDrag = Math.min(0.35, eventHit);
  const news = clamp(extras.sentiment ?? 0, -0.3, 0.3);
  const dps = Math.max(0, decisions.dividendPerShare);

  // 4. The earnings call: management guides next quarter off its own no-surprise forecast (this
  //    quarter's plan carried forward), and the Street compares the guide with its pre-call view.
  const nextBase: CompanyState = {
    ...state,
    quarter: state.quarter + 1,
    regime: r.regime,
    riskFreeRate: r.riskFreeRate,
    units: r.units,
    balance: r.balance,
    ...(r.bonds ? { bonds: r.bonds } : {}),
    sharesOutstanding: r.sharesOutstanding,
    sharesBought: r.sharesBought,
    sharesIssued: r.sharesIssued,
    dividendPerShare: dps,
    trailing,
    street: { ...state.street, avgSurprise, guideBeat, expectedGrowth: expected, credibility, lastInvestment: investment },
  };
  const nextForecast = operateQuarter(nextBase, carryForward(decisions), zeroShocks(state.units.length), p).income.adjustedEps;
  const nextGuidance = shade(nextForecast, call.sandbag);
  const view = preCallView(nextBase, investment, nextForecast, sp);
  const change = guideChange(nextGuidance, view);
  const guidanceMove = guidanceReaction(change, credibility, sp);
  const callMove = clamp(call.sentiment ?? 0, -0.15, 0.15);
  const execMove = clamp(extras.exec ?? 0, -0.15, 0.1);

  const rawSentiment =
    nextSentiment(state.street.sentiment, surprise, shocks.sentiment, sp) - eventDrag + news + guidanceMove + callMove + execMove;
  const sentimentMove = {
    reversion: (sp.sentimentPersistence - 1) * state.street.sentiment,
    surprise: surpriseReaction(surprise, sp),
    noise: sp.idioVol * shocks.sentiment,
    events: -eventDrag,
    news,
    guidance: guidanceMove,
    call: callMove,
    exec: execMove,
  };
  const rawPrice = perShare * Math.exp(rawSentiment);
  const rawLogMove = Math.log(rawPrice / state.street.price);
  const price = state.street.price * Math.exp(capMove(rawLogMove, sp));
  const sentiment = Math.log(price / perShare);
  const priceReturn = price / state.street.price - 1;
  const totalReturn = (price + dps) / state.street.price - 1;

  const healthWeighted =
    r.units.reduce((s, u) => s + u.health * u.quarterlyRevenue, 0) / Math.max(1e-9, r.income.revenue);

  const next: CompanyState = {
    ...state,
    quarter: state.quarter + 1,
    regime: r.regime,
    riskFreeRate: r.riskFreeRate,
    units: r.units,
    balance: r.balance,
    ...(r.bonds ? { bonds: r.bonds } : {}),
    sharesOutstanding: r.sharesOutstanding,
    sharesBought: r.sharesBought,
    sharesIssued: r.sharesIssued,
    dividendPerShare: dps,
    trailing,
    tsrUnits: state.tsrUnits * (1 + dps / price),
    street: {
      price,
      sentiment,
      marketFactor,
      baseMultiple,
      credibility,
      avgSurprise,
      guideBeat,
      cushion: nextCushion(state.street.cushion, call.sandbag, sp),
      expectedGrowth: expected,
      pipelineCredit,
      pricedLeverage,
      lastConsensus: consensus,
      lastGuidance: guidance,
      nextGuidance,
      nextView: view,
      nextChange: change,
      guidedInvestment: investment,
      lastInvestment: investment,
      lastSurprise: surprise,
      evMultiple: multiple,
      fairValuePerShare: perShare,
      valuation,
      parts,
    },
  };

  const record: QuarterRecord = {
    quarter: state.quarter + 1,
    regime: r.regime,
    income: r.income,
    cashFlow: r.cashFlow,
    balance: r.balance,
    sharesOutstanding: r.sharesOutstanding,
    price,
    priceReturn,
    totalReturn,
    guidance,
    consensus,
    surprise,
    nextGuidance,
    preCallView: view,
    guideChange: change,
    ...(verdict ? { guideCall: verdict, guideCallCredibility: callCredibility } : {}),
    credibilityParts,
    ...(surprise < -0.01 ? { missShare: missShare(surprise, peers.surprise, sp) } : {}),
    credibilityBefore: state.street.credibility,
    netDebtToEbitda: r.leverage,
    evMultiple: multiple,
    credibility,
    buybackExecuted: r.buybackExecuted,
    fairValuePerShare: perShare,
    expectedGrowth: expected,
    dividendPerShare: dps,
    health: healthWeighted,
    bookings: r.bookings,
    bookToBill: r.bookings / Math.max(1e-9, r.income.revenue),
    pipelineValue: r.pipelineValue,
    events: r.events,
    valuationBefore: state.street.valuation,
    valuation,
    sentimentBefore: state.street.sentiment,
    sentimentMove,
    rawLogMove,
    ttmEpsBefore: ttmAdjustedEps(state),
    ttmEps: ttmAdjustedEps(next),
    point: r.point,
    quality,
  };
  return { state: next, record };
}

export interface GameResult {
  seed: number;
  records: QuarterRecord[];
  initialPrice: number;
  finalPrice: number;
  /** Total shareholder return multiple (dividends reinvested), e.g. 1.8 = +80%. */
  tsrMultiple: number;
  annualizedTsr: number;
  final: CompanyState;
}

export interface SuccessionOptions {
  /** Quarter after which the CEO leaves (e.g. 40 = after year 10). */
  exitQuarter: number;
  /** Policy the successor runs from then on. */
  successor: Policy;
}

/**
 * Play a game. With `succession`, the CEO's policy runs until `exitQuarter`, then the
 * successor's runs for the remaining quarters: that tail is the CEO's "legacy".
 * Shock paths are generated quarter by quarter, so a longer game shares its first N
 * quarters with a shorter one on the same seed.
 */
export function runGame(
  config: CompanyConfig,
  policy: Policy,
  seed: number,
  quarters: number,
  p: EngineParams,
  sp: StreetParams,
  succession?: SuccessionOptions,
): GameResult {
  const world = generateShockPath(seed, quarters, config.units.length);
  let state = createCompany(config, p, sp, world.startRegime);
  const records: QuarterRecord[] = [];
  for (let q = 0; q < quarters; q++) {
    const active = succession && q >= succession.exitQuarter ? succession.successor : policy;
    const out = playQuarter(state, active(state), world.shocks[q]!, p, sp);
    state = out.state;
    records.push(out.record);
  }
  const tsrMultiple = (state.tsrUnits * state.street.price) / state.initialPrice;
  return {
    seed,
    records,
    initialPrice: state.initialPrice,
    finalPrice: state.street.price,
    tsrMultiple,
    annualizedTsr: Math.pow(Math.max(tsrMultiple, 1e-6), 4 / quarters) - 1,
    final: state,
  };
}
