import type {
  BalanceSheet,
  BusinessUnitState,
  CashFlowStatement,
  CompanyState,
  Decisions,
  EngineParams,
  IncomeStatement,
  MacroRegime,
  QuarterShocks,
} from './types';
import { REGIME_DEMAND, REGIME_RISK_FREE, nextRegime } from './macro';
import { clamp, netDebtToEbitda, ttmEbitda } from './metrics';

const DAYS_PER_QUARTER = 91.25;

export interface OperateResult {
  regime: MacroRegime;
  riskFreeRate: number;
  units: BusinessUnitState[];
  income: IncomeStatement;
  cashFlow: CashFlowStatement;
  balance: BalanceSheet;
  sharesOutstanding: number;
  buybackExecuted: number;
  sharesRepurchased: number;
  /** Net debt / TTM adjusted EBITDA after this quarter. */
  leverage: number;
  ttmEbitda: number;
  /** Revenue-weighted annual growth boost the R&D capability stock implies. */
  pipelineGrowthSignal: number;
  /** R&D spent above each unit's baseline this quarter. */
  excessRd: number;
}

/** Credit spread over the risk-free rate, rising with leverage. */
export function creditSpread(leverage: number, p: EngineParams, regime: MacroRegime = 'expansion'): number {
  const tight = regime === 'recession' ? 2 : 1; // credit markets tighten in recessions
  const spread = p.baseSpread + tight * (0.01 * Math.max(0, leverage - 2) + 0.03 * Math.max(0, leverage - 3.5));
  return Math.min(spread, 0.15); // distressed-debt ceiling
}

/** Annual growth boost from R&D capability relative to the unit's baseline. */
export function rdGrowthBoost(capability: number, baselineRd: number, p: EngineParams): number {
  return p.rdGrowthElasticity * Math.log(clamp(capability / baselineRd, 0.3, 3));
}

/**
 * Run one quarter of operations and accounting. Pure: returns new values, never mutates `state`.
 * Order: macro -> units (revenue, costs) -> income statement -> working capital -> cash flow
 * -> financing (dividends, debt, buybacks, revolver) -> balance sheet.
 */
export function operateQuarter(
  state: CompanyState,
  decisions: Decisions,
  shocks: QuarterShocks,
  p: EngineParams,
): OperateResult {
  const cfg = state.config;
  const regime = nextRegime(state.regime, shocks.regimeDraw);
  const riskFreeRate = REGIME_RISK_FREE[regime];
  const quarter = state.quarter; // 0-based index of the quarter being played
  const isFirstQuarterOfYear = quarter % 4 === 0;
  const bal0 = state.balance;

  // Company-level capacity: PP&E on hand vs what current revenue needs.
  const requiredPpe = state.units.reduce((s, u, i) => s + cfg.units[i]!.capitalIntensity * u.quarterlyRevenue * 4, 0);
  const capacityRatio = requiredPpe > 0 ? bal0.ppe / requiredPpe : 1;
  const capacityPenalty = p.capacityMarginPenalty * Math.max(0, 1 - capacityRatio);

  let revenue = 0;
  let cogs = 0;
  let rd = 0;
  let sga = 0;
  let restructuring = 0;
  let capexTotal = 0;
  let pipelineWeighted = 0;
  let excessRd = 0;
  const unitResults: { id: string; revenue: number; preDaEbit: number }[] = [];

  const units: BusinessUnitState[] = state.units.map((u0, i) => {
    const uc = cfg.units[i]!;
    const d = decisions.units[uc.id] ?? { rdMultiplier: 1, capexMultiplier: 1 };
    const u: BusinessUnitState = { ...u0 };

    if (isFirstQuarterOfYear) {
      u.pipelineLuck = Math.max(0, 1 + p.rdPipelineVol * (shocks.pipelineLuck[i] ?? 0));
      u.trendDrift = clamp(p.trendPersistence * u.trendDrift + p.trendVol * (shocks.unitTrend[i] ?? 0), -p.trendLimit, p.trendLimit);
      u.marginDrift = clamp(p.marginPersistence * u.marginDrift + p.marginVol * (shocks.unitMargin[i] ?? 0), -p.marginLimit, p.marginLimit);
    }

    // Growth uses last quarter's capability (R&D pays off with a lag).
    const lifecycle = uc.matureGrowth + uc.lifecycleGrowthPremium * Math.exp(-quarter / uc.lifecycleDecayQuarters);
    let rdBoost = rdGrowthBoost(u.capability, uc.rdRatio, p);
    if (rdBoost > 0) rdBoost *= u.pipelineLuck;
    const healthDrag = -p.healthGrowthPenalty * (1 - u.health);
    const annualGrowth = lifecycle + u.trendDrift + uc.macroBeta * REGIME_DEMAND[regime] + rdBoost + healthDrag;
    u.quarterlyRevenue = u0.quarterlyRevenue * Math.max(0.5, 1 + annualGrowth / 4 + uc.revenueVol * (shocks.unitRevenue[i] ?? 0));
    const rev = u.quarterlyRevenue;

    // Cost creep: past SG&A savings drift back toward the unit's natural level.
    const crept = u.sgaRatio + p.costCreep * (uc.sgaRatio - u.sgaRatio);
    u.fixedSga *= crept / u.sgaRatio;
    u.sgaRatio = crept;

    // Cost-cut program: cut a share of the "fat" above the floor. Costs a restructuring charge and health.
    const program = clamp(decisions.costCutProgram, 0, 1);
    if (program > 0) {
      const baseFat = uc.sgaRatio - uc.sgaFloor;
      const fat = Math.max(0, u.sgaRatio - uc.sgaFloor);
      // Execution luck: a well-run program saves more and does less damage.
      const exec = p.costCutExecutionVol * shocks.execution;
      const planned = fat * program;
      const cut = Math.min(fat, planned * clamp(1 + exec, 0.3, 1.8));
      if (cut > 0) {
        const leanness = 1 - fat / baseFat; // 0 when fat is untouched, ->1 when lean
        const damage = p.costCutDamage * (planned / baseFat) * (1 + p.costCutLeanDamage * leanness) * clamp(1 - exec, 0.3, 1.8);
        u.health = clamp(u.health - damage, 0, 1);
        restructuring += p.restructuringCostMultiple * planned * rev * 4;
        u.fixedSga *= (u.sgaRatio - cut) / u.sgaRatio; // layoffs hit the fixed base at once
        u.sgaRatio -= cut;
      }
    } else {
      u.health = Math.min(1, u.health + p.healthRecovery);
    }

    // SG&A: variable part moves with revenue, fixed part lags (operating leverage).
    const fixedTarget = u.sgaRatio * p.sgaFixedShare * rev;
    u.fixedSga += p.fixedCostCatchUp * (fixedTarget - u.fixedSga);
    const unitSga = u.sgaRatio * (1 - p.sgaFixedShare) * rev + u.fixedSga;

    const gm = uc.grossMargin + u.marginDrift - p.healthMarginPenalty * (1 - u.health) - capacityPenalty;
    const unitCogs = rev * (1 - gm);
    const rdIntensity = uc.rdRatio * Math.max(0, d.rdMultiplier);
    const unitRd = rdIntensity * rev;
    u.capability += p.rdSmoothing * (rdIntensity - u.capability);
    const unitCapex = uc.capexRatio * Math.max(0, d.capexMultiplier) * rev;

    revenue += rev;
    cogs += unitCogs;
    rd += unitRd;
    excessRd += Math.max(0, unitRd - uc.rdRatio * rev);
    sga += unitSga;
    capexTotal += unitCapex;
    pipelineWeighted += rdGrowthBoost(u.capability, uc.rdRatio, p) * rev;
    unitResults.push({ id: uc.id, revenue: rev, preDaEbit: rev - unitCogs - unitRd - unitSga });
    return u;
  });

  const corporate = cfg.corporateCostRatio * revenue;
  sga += corporate;
  const depreciation = bal0.ppe * p.quarterlyDepreciationRate;
  const grossProfit = revenue - cogs;
  const ebit = grossProfit - rd - sga - restructuring - depreciation;

  // Interest on opening balances (avoids circularity with this quarter's financing).
  const openingLeverage = netDebtToEbitda(bal0.debt, bal0.cash, ttmEbitda(state));
  const interestExpense = (bal0.debt * (riskFreeRate + creditSpread(openingLeverage, p, regime))) / 4;
  const interestIncome = (bal0.cash * Math.max(0, riskFreeRate - p.cashYieldDiscount)) / 4;
  const pretaxIncome = ebit - interestExpense + interestIncome;
  const tax = pretaxIncome * cfg.taxRate; // symmetric: losses earn a tax refund
  const netIncome = pretaxIncome - tax;
  const adjustedEbitda = ebit + restructuring + depreciation;

  // Working capital and restructuring reserve.
  const receivables = (revenue * p.arDays) / DAYS_PER_QUARTER;
  const inventory = (cogs * p.inventoryDays) / DAYS_PER_QUARTER;
  const payables = (cogs * p.apDays) / DAYS_PER_QUARTER;
  const restructuringReserve = 0.5 * restructuring; // half paid this quarter, rest next quarter

  const changeReceivables = -(receivables - bal0.receivables);
  const changeInventory = -(inventory - bal0.inventory);
  const changePayables = payables - bal0.payables;
  const changeRestructuringReserve = restructuringReserve - bal0.restructuringReserve;
  const cashFromOperations =
    netIncome + depreciation + changeReceivables + changeInventory + changePayables + changeRestructuringReserve;
  const capex = -capexTotal;
  const cashFromInvesting = capex;

  // Financing.
  const ttm = state.trailing.slice(-3).reduce((s, t) => s + t.adjEbitda, 0) + adjustedEbitda;
  const minCash = cfg.minCashRatio * revenue * 4;
  const dividends = -Math.max(0, decisions.dividendPerShare) * state.sharesOutstanding;
  let debtIssued = Math.max(0, decisions.debtChange);
  const debtRepaid = -Math.min(Math.max(0, -decisions.debtChange), bal0.debt);
  const preBuybackCash = bal0.cash + cashFromOperations + cashFromInvesting + dividends + debtIssued + debtRepaid;
  const debtBeforeRevolver = bal0.debt + debtIssued + debtRepaid;

  const price = state.street.price;
  const byCash = Math.max(0, preBuybackCash - minCash);
  const byCovenant = Math.max(0, p.maxLeverageForBuybacks * ttm - (debtBeforeRevolver - preBuybackCash));
  const buybackExecuted = ttm > 0 ? clamp(decisions.buyback, 0, Math.min(byCash, byCovenant)) : 0;
  const sharesRepurchased = price > 0 ? buybackExecuted / price : 0;
  const buybacks = -buybackExecuted;

  let cash = preBuybackCash + buybacks;
  if (cash < minCash) {
    const draw = minCash - cash; // revolver keeps operating cash at the minimum
    debtIssued += draw;
    cash += draw;
  }
  const debt = bal0.debt + debtIssued + debtRepaid;
  const cashFromFinancing = debtIssued + debtRepaid + buybacks + dividends;
  const netChangeInCash = cashFromOperations + cashFromInvesting + cashFromFinancing;

  const sharesOutstanding = state.sharesOutstanding - sharesRepurchased;
  const avgShares = state.sharesOutstanding - sharesRepurchased / 2;

  const ppe = bal0.ppe + capexTotal - depreciation;
  const totalAssets = cash + receivables + inventory + ppe + bal0.goodwill;
  const totalLiabilities = payables + restructuringReserve + debt;
  const retainedEarnings = bal0.retainedEarnings + netIncome + dividends;
  const treasuryStock = bal0.treasuryStock + buybacks;
  const totalEquity = bal0.paidInCapital + retainedEarnings + treasuryStock;

  const balance: BalanceSheet = {
    cash,
    receivables,
    inventory,
    ppe,
    goodwill: bal0.goodwill,
    totalAssets,
    payables,
    restructuringReserve,
    debt,
    totalLiabilities,
    paidInCapital: bal0.paidInCapital,
    retainedEarnings,
    treasuryStock,
    totalEquity,
  };

  // Allocate D&A to units by revenue for segment reporting.
  const byUnit = unitResults.map((r) => ({
    id: r.id,
    revenue: r.revenue,
    ebit: r.preDaEbit - (revenue > 0 ? (depreciation * r.revenue) / revenue : 0),
  }));

  const income: IncomeStatement = {
    revenue,
    cogs,
    grossProfit,
    rd,
    sga,
    restructuring,
    depreciation,
    ebit,
    interestExpense,
    interestIncome,
    pretaxIncome,
    tax,
    netIncome,
    avgShares,
    eps: netIncome / avgShares,
    adjustedEps: (netIncome + restructuring * (1 - cfg.taxRate)) / avgShares,
    adjustedEbitda,
    byUnit,
  };

  const cashFlow: CashFlowStatement = {
    netIncome,
    depreciation,
    changeReceivables,
    changeInventory,
    changePayables,
    changeRestructuringReserve,
    cashFromOperations,
    capex,
    cashFromInvesting,
    debtIssued,
    debtRepaid,
    buybacks,
    dividends,
    cashFromFinancing,
    netChangeInCash,
    beginningCash: bal0.cash,
    endingCash: cash,
  };

  return {
    regime,
    riskFreeRate,
    units,
    income,
    cashFlow,
    balance,
    sharesOutstanding,
    buybackExecuted,
    sharesRepurchased,
    leverage: netDebtToEbitda(debt, cash, ttm),
    ttmEbitda: ttm,
    pipelineGrowthSignal: revenue > 0 ? pipelineWeighted / revenue : 0,
    excessRd,
  };
}
