import type {
  BusinessUnitState,
  CompanyConfig,
  CompanyState,
  Decisions,
  EngineParams,
  MacroRegime,
  QuarterRecord,
  QuarterShocks,
  StreetParams,
} from './types';
import { operateQuarter } from './accounting';
import { REGIME_DEMAND, REGIME_RISK_FREE, generateShockPath, zeroShocks } from './macro';
import { clamp, minOperatingCash, netDebtToEbitda } from './metrics';
import {
  epsSurprise,
  expectedGrowth,
  formConsensus,
  fairValuePerShare,
  nextMarketFactor,
  nextSentiment,
  smoothBaseMultiple,
  updateCredibility,
} from './street';

export type Policy = (state: CompanyState) => Decisions;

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
    guidanceSandbag: 0.02,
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
    riskFreeRate: REGIME_RISK_FREE[startRegime],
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
      lastConsensus: 0,
      lastGuidance: 0,
      lastSurprise: 0,
      evMultiple: 0,
      fairValuePerShare: 0,
    },
    trailing: [0, 1, 2, 3].map(() => ({
      revenue: qRevenue,
      adjEps: 0,
      adjEbitda: roughQEbitda,
    })),
    tsrUnits: 1,
    initialPrice: 1,
  };

  // Warm-up: one no-surprise quarter (not committed) gives a consistent trailing year for the Street.
  const warm = operateQuarter(state, baselineDecisions(state), zeroShocks(units.length), p);
  const gq = startGrowth + REGIME_DEMAND[startRegime];
  state.trailing = [4, 3, 2, 1].map((k) => {
    const f = Math.pow(1 + gq, -k / 4);
    return {
      revenue: warm.income.revenue * f,
      adjEps: warm.income.adjustedEps * f,
      adjEbitda: warm.income.adjustedEbitda * f,
    };
  });
  const ttm = state.trailing.reduce((s, t) => s + t.adjEbitda, 0);
  const lev = netDebtToEbitda(config.debt, config.cash, ttm);
  const { perShare, multiple } = fairValuePerShare(
    {
      regime: startRegime,
      baseMultiple: sp.regimeMultiple[startRegime],
      ttmEbitda: ttm,
      lastQuarterEbitda: state.trailing[3]!.adjEbitda,
      debt: config.debt,
      cash: config.cash,
      minCash: minOperatingCash(state),
      shares: config.sharesOutstanding,
      expectedGrowth: startGrowth,
      leverage: lev,
      avgSurprise: 0,
      marketFactor: 0,
      credibility: 0.6,
      excessRd: 0,
    },
    sp,
  );
  state.street.price = perShare;
  state.street.fairValuePerShare = perShare;
  state.street.evMultiple = multiple;
  state.initialPrice = perShare;
  return state;
}

/**
 * Play one quarter: management forecasts and guides, the Street sets consensus,
 * the quarter happens, results are reported and the stock reacts.
 */
export function playQuarter(
  state: CompanyState,
  decisions: Decisions,
  shocks: QuarterShocks,
  p: EngineParams,
  sp: StreetParams,
): { state: CompanyState; record: QuarterRecord } {
  // 1. Guidance: management's own no-surprise forecast of this quarter, shaded by its sandbag.
  const forecast = operateQuarter(state, decisions, zeroShocks(state.units.length), p);
  const guidance = forecast.income.adjustedEps * (1 - clamp(decisions.guidanceSandbag, -0.2, 0.5));
  const { consensus } = formConsensus(state, guidance);

  // 2. The quarter actually happens.
  const r = operateQuarter(state, decisions, shocks, p);

  // 3. The Street reacts.
  const surprise = epsSurprise(r.income.adjustedEps, consensus);
  const credibility = updateCredibility(state.street.credibility, surprise);
  const avgSurprise = 0.8 * state.street.avgSurprise + 0.2 * surprise;
  const trailing = [
    ...state.trailing,
    { revenue: r.income.revenue, adjEps: r.income.adjustedEps, adjEbitda: r.income.adjustedEbitda },
  ].slice(-8);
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
  const minCash = state.config.minCashRatio * r.income.revenue * 4;
  const { perShare, multiple } = fairValuePerShare(
    {
      regime: r.regime,
      baseMultiple,
      ttmEbitda: r.ttmEbitda,
      lastQuarterEbitda: r.income.adjustedEbitda,
      debt: r.balance.debt,
      cash: r.balance.cash,
      minCash,
      shares: r.sharesOutstanding,
      expectedGrowth: expected,
      leverage: r.leverage,
      avgSurprise,
      marketFactor,
      credibility,
      excessRd: r.excessRd,
    },
    sp,
  );
  const sentiment = nextSentiment(state.street.sentiment, surprise, shocks.sentiment, sp);
  const price = perShare * Math.exp(sentiment);
  const dps = Math.max(0, decisions.dividendPerShare);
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
    sharesOutstanding: r.sharesOutstanding,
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
      expectedGrowth: expected,
      pipelineCredit,
      lastConsensus: consensus,
      lastGuidance: guidance,
      lastSurprise: surprise,
      evMultiple: multiple,
      fairValuePerShare: perShare,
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
    netDebtToEbitda: r.leverage,
    evMultiple: multiple,
    credibility,
    buybackExecuted: r.buybackExecuted,
    fairValuePerShare: perShare,
    expectedGrowth: expected,
    dividendPerShare: dps,
    health: healthWeighted,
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

export function runGame(
  config: CompanyConfig,
  policy: Policy,
  seed: number,
  quarters: number,
  p: EngineParams,
  sp: StreetParams,
): GameResult {
  const world = generateShockPath(seed, quarters, config.units.length);
  let state = createCompany(config, p, sp, world.startRegime);
  const records: QuarterRecord[] = [];
  for (let q = 0; q < quarters; q++) {
    const out = playQuarter(state, policy(state), world.shocks[q]!, p, sp);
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
