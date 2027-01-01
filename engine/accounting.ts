import type {
  Bond,
  CompanyEvent,
  BalanceSheet,
  BusinessUnitState,
  CashFlowStatement,
  CompanyState,
  Decisions,
  EngineParams,
  IncomeStatement,
  MacroRegime,
  PeriodPoint,
  QuarterShocks,
} from './types';
import { demandNow, nextEconomy, nextPolicyRate, type Economy } from './macro';
import { clamp, lifecycleGrowth, netDebtToEbitda, ttmEbitda } from './metrics';
import { addIntangibles, coreUnits, quarterInterest, transact, type Portfolio } from './portfolio';

const DAYS_PER_QUARTER = 91.25;

export interface OperateResult {
  regime: MacroRegime;
  cycle: Economy;
  riskFreeRate: number;
  units: BusinessUnitState[];
  income: IncomeStatement;
  cashFlow: CashFlowStatement;
  balance: BalanceSheet;
  bonds?: Bond[];
  sharesOutstanding: number;
  buybackExecuted: number;
  sharesRepurchased: number;
  /** New shares sold for cash (millions). */
  sharesSold: number;
  /** Net debt / TTM adjusted EBITDA after this quarter. */
  leverage: number;
  ttmEbitda: number;
  /** Revenue-weighted annual growth boost the R&D capability stock implies. */
  pipelineGrowthSignal: number;
  /** R&D spent above each unit's baseline this quarter. */
  excessRd: number;
  events: CompanyEvent[];
  /** Orders taken this quarter, at next quarter's expected run-rate (leading indicator). */
  bookings: number;
  /** Risk-adjusted value of R&D programs in development (leading indicator). */
  pipelineValue: number;
  /** Cumulative average-share effects of buybacks and grants after this quarter. */
  sharesBought: number;
  sharesIssued: number;
  /** The quarter, compact, for the growth bridges. */
  point: PeriodPoint;
  /** The quarter's deals and exits, and the company right after them. */
  portfolio: Portfolio;
}

const money = (x: number) => '$' + x.toFixed(0) + 'M';
const share = (x: number) => (x * 100).toFixed(0) + '%';

/**
 * Roll the rare company-specific events for this quarter. Each type has its own pre-drawn
 * uniform, so every strategy faces the same luck; odds and severity then depend on the
 * company's own state (a run-down org has more recalls; more R&D bets mean more failures).
 */
export function rollEvents(state: CompanyState, shocks: QuarterShocks, p: EngineParams): CompanyEvent[] {
  const cfg = state.config;
  const events: CompanyEvent[] = [];
  // A new unit is too small to make the news, so the same luck hits the same unit with or without it.
  const core = coreUnits(state);
  const held = state.units.map((x, i) => ({ x, i })).filter(({ x }) => core.includes(x));
  const n = held.length;
  const idx = held[Math.min(n - 1, Math.floor(shocks.eventUnitDraw * n))]!.i;
  const u = state.units[idx]!;
  const uc = cfg.units[idx]!;
  const z = shocks.eventSeverity;
  const annualRevenue = state.units.reduce((s, x) => s + x.quarterlyRevenue, 0) * 4;

  if (shocks.litigationDraw < p.litigationProb) {
    const portion = Math.min(1.0, p.litigationMedian * Math.exp(p.litigationTail * z));
    const charge = portion * annualRevenue;
    // Severe cases also force the hit unit out of a product line.
    const exit = portion > p.litigationExitThreshold ? Math.min(0.35, 0.5 * portion) : 0;
    events.push({
      kind: 'litigation',
      unitId: exit > 0 ? uc.id : null,
      charge,
      impairment: 0,
      revenueHit: exit,
      description:
        'Litigation reserve of ' + money(charge) + ' (' + share(portion) + ' of revenue)' +
        (exit > 0 ? '; ' + uc.name + ' exits a product line (' + share(exit) + ' of volume)' : ''),
    });
  }
  if (shocks.recallDraw < p.recallProb * (1 + p.recallHealthSensitivity * (1 - u.health))) {
    const hit = clamp(p.recallRevenueHit * Math.exp(0.5 * z), 0.02, 0.35);
    const charge = p.recallCost * Math.exp(0.5 * z) * u.quarterlyRevenue * 4;
    events.push({
      kind: 'recall',
      unitId: uc.id,
      charge,
      impairment: 0,
      revenueHit: hit,
      description: uc.name + ' product recall: ' + share(hit) + ' of volume lost, ' + money(charge) + ' cost',
    });
  }
  if (shocks.failureDraw < p.programFailureProb * (u.capability / uc.rdRatio)) {
    const impairment = Math.min(
      state.balance.goodwill,
      state.balance.goodwill * p.programFailureImpairment * Math.exp(0.5 * z),
    );
    const lost = clamp(p.programFailureRevenueHit * Math.exp(0.5 * z), 0, 0.3);
    events.push({
      kind: 'programFailure',
      unitId: uc.id,
      charge: 0,
      impairment,
      revenueHit: lost,
      description:
        uc.name + ' flagship program failed: ' + money(impairment) + ' impairment, next product generation lost (' + share(lost) + ' of volume over time)',
    });
  }
  return events;
}

/** Credit spread over the risk-free rate, rising with leverage. */
export function creditSpread(leverage: number, p: EngineParams, regime: MacroRegime = 'expansion'): number {
  const tight = regime === 'recession' ? 2 : 1; // credit markets tighten in recessions
  // Below investment grade many lenders can't lend at all: the rest charge for it at once.
  const junk = leverage >= p.junkStart ? p.junkSpread : 0;
  const spread = p.baseSpread + tight * (junk + 0.01 * Math.max(0, leverage - 2) + 0.03 * Math.max(0, leverage - 3.5));
  return Math.min(spread, 0.15); // distressed-debt ceiling
}

/** Net debt / EBITDA as the quarter opens. */
export const openingLeverageOf = (s: CompanyState) => netDebtToEbitda(s.balance.debt, s.balance.cash, ttmEbitda(s));

/** How small a company still is: 1 up to $1B of sales, 0 from $6B, and for any company that was large to begin with. */
export function smallness(s: CompanyState): number {
  if (!s.config.sized) return 0;
  const sales = 4 * s.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
  return clamp(1 - Math.log(Math.max(sales, 1) / 1000) / Math.log(6), 0, 1);
}

/** What lenders add for a company too small to shrug off a bad year: most under $1B of sales, nothing from $6B. */
export const sizeSpread = (s: CompanyState): number => 0.018 * smallness(s);

/** What a bank loan costs today. It floats: every quarter it follows the Fed and your leverage. */
export const loanRate = (s: CompanyState, p: EngineParams) => s.riskFreeRate + creditSpread(openingLeverageOf(s), p, s.regime) + sizeSpread(s);

/** What a new 10-year bond costs today, fixed: a loan's rate and a premium for certainty. */
export const bondRate = (s: CompanyState, p: EngineParams) => loanRate(s, p) + p.bondTermPremium;

/** Ten years. */
export const BOND_QUARTERS = 40;

/**
 * The bonds after a quarter: those that came due are replaced at the rate quoted as it opened, or drop
 * into bank loans. Repayments beyond the loans retire bonds, the next to come due first.
 */
export function nextBonds(s: CompanyState, debt: number, how: { to: 'bond' | 'loan'; repay?: number; issue?: number }, p: EngineParams): Bond[] {
  const out = [...s.bonds!].sort((a, b) => a.due - b.due).filter((b) => b.due > s.quarter);
  const due = s.bonds!.filter((b) => b.due <= s.quarter).reduce((a, b) => a + b.amount, 0);
  const roll = Math.max(0, due - (how.repay ?? 0));
  if (how.to === 'bond' && roll > 0) out.push({ amount: roll, rate: bondRate(s, p), due: s.quarter + BOND_QUARTERS });
  if (how.issue && how.issue > 0) out.push({ amount: how.issue, rate: bondRate(s, p), due: s.quarter + BOND_QUARTERS });
  let over = out.reduce((a, b) => a + b.amount, 0) - debt;
  return out.flatMap((b) => {
    const cut = Math.min(b.amount, Math.max(0, over));
    over -= cut;
    return b.amount - cut > 1e-6 ? [{ ...b, amount: b.amount - cut }] : [];
  });
}

/**
 * Annual growth a heavily indebted company gives up in an expansion or a recovery: rivals with cash
 * out-invest it. In a slowdown or a recession everyone holds back, so nothing extra is lost.
 */
export function debtGrowthDrag(leverage: number, regime: MacroRegime, p: EngineParams): number {
  if (regime === 'late' || regime === 'recession') return 0;
  return -p.debtDrag * clamp(leverage - p.debtDragStart, 0, 1.5);
}

/**
 * A boom or a slump in the whole economy, as a share of a quarter's volume for a unit with a macro beta of 1. You and your
 * rivals get the same one. Some of it comes at once, with the market's move this quarter (`z`); the rest follows the mood the
 * market was already in, because stocks move first and orders come after.
 */
export const economySwing = (z: number, mood: number, p: EngineParams): number => p.economyVol * z + p.economyTrend * mood;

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
  opening: CompanyState,
  decisions: Decisions,
  shocks: QuarterShocks,
  p: EngineParams,
): OperateResult {
  // Deals and exits close first; the quarter runs on the company they leave.
  const portfolio = transact(opening, decisions.extras, p);
  const state = portfolio.state;
  const cfg = state.config;
  const cycle = nextEconomy(state, shocks.regimeDraw);
  const regime = cycle.regime;
  const demand = demandNow(cycle);
  const riskFreeRate = nextPolicyRate(state.riskFreeRate, regime);
  const quarter = state.quarter; // 0-based index of the quarter being played
  const isFirstQuarterOfYear = quarter % 4 === 0;
  const bal0 = state.balance;
  const openingLeverage = netDebtToEbitda(bal0.debt, bal0.cash, ttmEbitda(state));
  const debtDrag = debtGrowthDrag(openingLeverage, regime, p);
  const economy = economySwing(shocks.market, state.street.marketFactor, p);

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
  let bookings = 0;
  let pipelineStock = 0;
  const events = rollEvents(state, shocks, p);
  const extras = decisions.extras ?? {};
  const wf = decisions.workforce ?? {};
  const rdEfficiency = Math.max(0.3, wf.rdEfficiency ?? 1);
  const deals = extras.acquisitions ?? [];
  const specialCharges = events.reduce((s, e) => s + e.charge, 0) + (extras.charge ?? 0);
  const impairment = Math.min(Math.max(0, state.balance.goodwill), events.reduce((s, e) => s + e.impairment, 0) + Math.max(0, extras.impairment ?? 0));
  // Customer lists, patents and brands bought with businesses wear off in a straight line.
  let amortizable = Math.max(0, state.balance.goodwill - impairment);
  const amortized = state.units.map((u) => {
    const x = u.gone || !u.intangibles ? 0 : Math.min(u.intangibles.left, u.intangibles.perQuarter, amortizable);
    amortizable -= x;
    return x;
  });
  const amortization = amortized.reduce((a, x) => a + x, 0);
  let pipelineWeighted = 0;
  let excessRd = 0;
  const unitResults: { id: string; revenue: number; preDaEbit: number; plant: number; gross: number; rd: number; parts?: Record<string, number> }[] = [];

  const units: BusinessUnitState[] = state.units.map((u0, i) => {
    const uc = cfg.units[i]!;
    const d = decisions.units[uc.id] ?? { rdMultiplier: 1, capexMultiplier: 1 };
    const u: BusinessUnitState = { ...u0 };
    if (u.gone) {
      unitResults.push({ id: uc.id, revenue: 0, preDaEbit: 0, plant: 0, gross: 0, rd: 0 });
      return u;
    }

    if (isFirstQuarterOfYear) {
      u.pipelineLuck = Math.max(0, 1 + p.rdPipelineVol * (shocks.pipelineLuck[i] ?? 0));
      u.trendDrift = clamp(p.trendPersistence * u.trendDrift + p.trendVol * (shocks.unitTrend[i] ?? 0), -p.trendLimit, p.trendLimit);
      u.marginDrift = clamp(p.marginPersistence * u.marginDrift + p.marginVol * (shocks.unitMargin[i] ?? 0), -p.marginLimit, p.marginLimit);
      if (u.marginBy) {
        const by: NonNullable<BusinessUnitState['marginBy']> = {};
        for (const k in u.marginBy) by[k] = [p.marginPersistence * u.marginBy[k]![0], u.marginBy[k]![1]];
        u.marginBy = by;
      }
    }

    // What moves volume this quarter, booked under its cause. The booking only explains: no number below reads it.
    const plain = !!state.plain;
    const volumeBy: Record<string, number> = plain ? {} : { ...u0.volumeBy };
    const tally = (cause: string, v: number) => {
      if (v && !plain) volumeBy[cause] = (volumeBy[cause] ?? 0) + v;
    };
    const trendBy: Record<string, number> = plain ? {} : { ...u0.trendBy };
    const shareBy: Record<string, number> = plain ? {} : { ...u0.shareBy };
    const returnBy: Record<string, number> = plain ? {} : { ...u0.returnBy };
    if (isFirstQuarterOfYear) for (const k in trendBy) trendBy[k]! *= p.trendPersistence;

    // Situational decisions (game event cards) land at the start of the quarter.
    const x = extras.units?.[uc.id];
    if (!plain) for (const [k, by] of Object.entries(x?.volumeBy ?? {})) {
      if (by.trend) trendBy[k] = (trendBy[k] ?? 0) + by.trend;
      if (by.shareLoss) shareBy[k] = (shareBy[k] ?? 0) + by.shareLoss;
    }
    /** Book a change of `v` that came from several causes, each a share of `on`; what has no name is demand itself. */
    const split = (v: number, on: number, by: [string, number][]) => {
      let named = 0;
      for (const [k, share] of by) {
        tally(k, share * on);
        named += share * on;
      }
      tally('demand', v - named);
    };
    const called = (key: 'volume' | 'tempVolume', sign = 1): [string, number][] => plain ? [] : Object.entries(x?.volumeBy ?? {}).map(([k, by]) => [k, sign * (by[key] ?? 0)]);
    if (x) {
      if (x.margin) u.marginDrift += x.margin;
      if (x.marginGain) u.marginGain = (u.marginGain ?? 0) + x.marginGain;
      if (x.marginBy) {
        u.marginBy = { ...u.marginBy };
        for (const [k, [drift, gain]] of Object.entries(x.marginBy)) u.marginBy[k] = [(u.marginBy[k]?.[0] ?? 0) + drift, (u.marginBy[k]?.[1] ?? 0) + gain];
      }
      if (x.trend) u.trendDrift = clamp(u.trendDrift + x.trend, -p.trendLimit, p.trendLimit);
      if (x.health) u.health = clamp(u.health + x.health, 0, 1);
      if (x.pipeline) u.pipeline = Math.max(0, u.pipeline * (1 + x.pipeline));
      if (x.shareLoss) u.pendingShareShift += x.shareLoss;
      if (x.sgaGain) u.sgaGain = (u.sgaGain ?? 0) + x.sgaGain;
      const sga = (x.sga ?? 0) + (x.sgaGain ?? 0);
      if (sga) {
        const ratio = Math.max(uc.sgaFloor, u.sgaRatio + sga);
        u.fixedSga *= ratio / u.sgaRatio;
        u.sgaRatio = ratio;
      }
    }

    // Growth uses last quarter's capability (R&D pays off with a lag).
    const lifecycle = lifecycleGrowth(uc, quarter);
    let rdBoost = rdGrowthBoost(u.capability, uc.rdRatio, p);
    if (rdBoost > 0) rdBoost *= u.pipelineLuck;
    const healthDrag = -p.healthGrowthPenalty * (1 - u.health);
    const annualGrowth = lifecycle + u.trendDrift + uc.macroBeta * (demand + 4 * economy) + rdBoost + healthDrag + debtDrag;
    u.volume = u0.volume * Math.max(0.5, 1 + annualGrowth / 4 + uc.revenueVol * (shocks.unitRevenue[i] ?? 0));

    if (!plain) split(u.volume - u0.volume, u0.volume, [
      ...Object.entries(trendBy).map(([k, v]): [string, number] => [k, v / 4]),
      ...Object.entries(shocks.unitRevenueBy?.[i] ?? {}),
      ['economy', uc.macroBeta * (demand / 4 + economy)],
      ['products', rdBoost / 4],
      ['health', healthDrag / 4],
      ['debt', debtDrag / 4],
    ]);

    let was = u.volume;
    if (x?.volume) {
      u.volume *= Math.max(0.3, 1 + x.volume);
      split(u.volume - was, was, called('volume'));
    }
    if (x?.tempVolume) {
      was = u.volume;
      u.volume *= 1 - x.tempVolume;
      u.recallRecovery += x.tempVolume * 0.9;
      split(u.volume - was, was, called('tempVolume', -1));
      for (const [k, lost] of called('tempVolume')) returnBy[k] = (returnBy[k] ?? 0) + 0.9 * lost;
    }
    for (const deal of deals) {
      if (deal.unitId !== uc.id) continue;
      const bought = deal.annualRevenue / 4 / u.priceIndex;
      u.volume += bought;
      u.acquired = (u.acquired ?? 0) + bought;
    }

    // Events that hit this unit.
    for (const e of events) {
      if (e.unitId !== uc.id) continue;
      was = u.volume;
      if (e.kind === 'litigation') {
        u.volume *= 1 - e.revenueHit; // product-line exit: permanent
      } else if (e.kind === 'recall') {
        u.volume *= 1 - e.revenueHit;
        u.recallRecovery += e.revenueHit * p.recallRecoverable;
        returnBy[e.kind] = (returnBy[e.kind] ?? 0) + e.revenueHit * p.recallRecoverable;
        u.health = Math.max(0, u.health - 0.05);
      } else if (e.kind === 'programFailure') {
        const drift = u.trendDrift;
        u.trendDrift = Math.max(-p.trendLimit, u.trendDrift - p.programFailureDrift * Math.exp(0.3 * shocks.eventSeverity));
        trendBy[e.kind] = (trendBy[e.kind] ?? 0) + u.trendDrift - drift;
        returnBy[e.kind] = (returnBy[e.kind] ?? 0) - e.revenueHit;
        u.recallRecovery -= e.revenueHit; // negative recovery: the lost generation bleeds out over the next year
        u.pipeline *= 0.5;
        u.pipelineLuck = 0;
      }
      tally(e.kind, u.volume - was);
    }
    /** Causes whose effect works off a share at a time: book this quarter's part and leave the rest. */
    const workOff = (pool: Record<string, number>, part: number, sign: number): [string, number][] =>
      Object.keys(pool).map((k) => {
        const now = pool[k]! * part;
        pool[k]! -= now;
        return [k, sign * now];
      });
    // Recalled customers trickle back.
    const recovered = u.recallRecovery * 0.35;
    was = u.volume;
    u.volume *= 1 + recovered;
    u.recallRecovery -= recovered;
    split(u.volume - was, was, workOff(returnBy, 0.35, 1));

    // Fast lever 1: pricing. Most of the volume response comes later, as competitors react.
    const shift = u.pendingShareShift * p.shareShiftSpeed; // competitors respond to past moves
    was = u.volume;
    u.volume *= 1 - shift;
    u.pendingShareShift -= shift;
    split(u.volume - was, was, workOff(shareBy, p.shareShiftSpeed, -1));
    const priceChange = clamp(d.priceChange ?? 0, -p.maxPriceChange, p.maxPriceChange);
    u.priceIndex *= 1 + priceChange;
    was = u.volume;
    u.volume *= Math.max(0.5, 1 - p.priceElasticityShort * priceChange);
    tally('price', u.volume - was);
    u.pendingShareShift += (p.priceElasticityLong - p.priceElasticityShort) * priceChange;
    if (priceChange) shareBy.price = (shareBy.price ?? 0) + (p.priceElasticityLong - p.priceElasticityShort) * priceChange;

    // Fast lever 2: sales force. New reps ramp within a quarter or two; returns diminish.
    const salesMultiplier = Math.max(0, d.salesMultiplier ?? 1);
    const oldSales = u.salesCapacity;
    u.salesCapacity += p.salesSmoothing * (salesMultiplier - u.salesCapacity);
    const salesFactor = (s: number) => Math.pow(Math.max(0.05, s), p.salesVolumeElasticity);
    was = u.volume;
    u.volume *= salesFactor(u.salesCapacity) / salesFactor(oldSales);
    tally('salesForce', u.volume - was);
    if (!plain) Object.assign(u, { volumeBy, trendBy, shareBy, returnBy });

    u.quarterlyRevenue = u.volume * u.priceIndex;
    const rev = u.quarterlyRevenue;

    // Cost creep: past SG&A savings drift back toward the unit's natural level.
    const crept = u.sgaRatio + p.costCreep * (Math.max(uc.sgaFloor, uc.sgaRatio + (u.sgaGain ?? 0)) - u.sgaRatio);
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
    const extraSales = (salesMultiplier - 1) * p.salesShareOfSga * uc.sgaRatio * rev;
    const unitSga = u.sgaRatio * (1 - p.sgaFixedShare) * rev + u.fixedSga + extraSales;

    const gm = uc.grossMargin + u.marginDrift + (u.marginGain ?? 0) - p.healthMarginPenalty * (1 - u.health) - capacityPenalty + (wf.grossMargin ?? 0);
    // The same margin, cause by cause: they add up to it (depreciation comes later). Adding 0 keeps minus zeros out: a save would turn them into plain ones.
    const marginParts = (): Record<string, number> => {
      const parts: Record<string, number> = {
        base: uc.grossMargin,
        price: (1 - 1 / u.priceIndex) * (1 - uc.grossMargin),
        materials: 0,
        health: (-p.healthMarginPenalty * (1 - u.health)) / u.priceIndex + 0,
        capacity: -capacityPenalty / u.priceIndex + 0,
        people: (wf.grossMargin ?? 0) / u.priceIndex + 0,
        rd: -rdIntensity + 0,
        overhead: -u.sgaRatio,
        scale: u.sgaRatio * p.sgaFixedShare - u.fixedSga / rev,
        salesForce: -extraSales / rev + 0,
        plant: 0,
      };
      let known = 0;
      for (const k in u.marginBy) known += parts[`by:${k}`] = (u.marginBy[k]![0] + u.marginBy[k]![1]) / u.priceIndex + 0;
      parts.materials = (u.marginDrift + (u.marginGain ?? 0)) / u.priceIndex - known + 0;
      return parts;
    };
    const unitCogs = u.volume * (1 - gm); // costs follow volume, so price moves flow to margin
    const rdIntensity = uc.rdRatio * Math.max(0, d.rdMultiplier);
    const unitRd = rdIntensity * rev;
    // R&D productivity (talent, morale, tools) changes what each R&D dollar buys, not what it costs.
    u.capability += p.rdSmoothing * (rdIntensity * rdEfficiency - u.capability);
    u.pipeline = u.pipeline * (1 - p.pipelineDecay) + unitRd * rdEfficiency;
    pipelineStock += u.pipeline;

    // Bookings: this quarter's orders at the momentum the unit carries into next quarter.
    let leadBoost = rdGrowthBoost(u.capability, uc.rdRatio, p);
    if (leadBoost > 0) leadBoost *= u.pipelineLuck;
    const leadGrowth = lifecycle + u.trendDrift + uc.macroBeta * demand + leadBoost + healthDrag + debtDrag;
    const nextSales = u.salesCapacity + p.salesSmoothing * (salesMultiplier - u.salesCapacity);
    bookings +=
      rev *
      (1 + leadGrowth / 4) *
      (1 - u.pendingShareShift * p.shareShiftSpeed) *
      (1 + u.recallRecovery * 0.35) *
      (salesFactor(nextSales) / salesFactor(u.salesCapacity));
    const unitCapex = uc.capexRatio * Math.max(0, d.capexMultiplier) * rev;

    revenue += rev;
    cogs += unitCogs;
    rd += unitRd;
    excessRd += Math.max(0, unitRd - uc.rdRatio * rev);
    sga += unitSga;
    capexTotal += unitCapex;
    pipelineWeighted += rdGrowthBoost(u.capability, uc.rdRatio, p) * rev;
    unitResults.push({ id: uc.id, revenue: rev, preDaEbit: rev - unitCogs - unitRd - unitSga, plant: uc.capitalIntensity * rev, gross: rev - unitCogs, rd: unitRd, parts: marginParts() });
    return u;
  });

  const corporate = cfg.corporateCostRatio * revenue;
  const investment = Math.max(0, extras.investment ?? 0);
  const sbc = Math.max(0, wf.sbc ?? 0);
  sga += corporate + (state.stranded ?? 0) / 4 + (extras.opex ?? 0) + investment + (wf.opex ?? 0) + sbc;
  cogs += wf.cogs ?? 0;
  restructuring += Math.max(0, wf.severance ?? 0);
  excessRd += investment;
  capexTotal += Math.max(0, extras.capex ?? 0);
  // Acquired plant at the capital intensity the revenue needs; the rest of the price is goodwill.
  let dealPrice = 0;
  let dealPpe = 0;
  const dealGoodwill: Record<string, number> = {};
  for (const deal of deals) {
    const unit = cfg.units.find((u) => u.id === deal.unitId);
    if (!unit || state.units.find((u) => u.id === deal.unitId)?.gone) continue;
    dealPrice += Math.max(0, deal.price);
    const plant = Math.min(Math.max(0, deal.price), unit.capitalIntensity * deal.annualRevenue);
    dealPpe += plant;
    dealGoodwill[deal.unitId] = (dealGoodwill[deal.unitId] ?? 0) + Math.max(0, deal.price) - plant;
  }
  const depreciation = bal0.ppe * p.quarterlyDepreciationRate;
  const grossProfit = revenue - cogs;
  const ebit = grossProfit - rd - sga - restructuring - specialCharges - impairment - amortization - depreciation;

  // Interest on opening balances (avoids circularity with this quarter's financing).
  const owed = quarterInterest({ ...state, regime, riskFreeRate }, p);
  const interestExpense = owed.expense;
  const interestIncome = owed.income;
  const { gain, gainTax } = portfolio;
  const pretaxIncome = ebit - interestExpense + interestIncome + gain;
  // Symmetric (losses earn a refund); goodwill impairment is not deductible.
  const taxRate = clamp(cfg.taxRate + (extras.taxRate ?? 0) + p.taxRateVol * (shocks.tax ?? 0), 0.05, 0.4);
  const tax = (pretaxIncome - gain + impairment) * taxRate + gainTax;
  // Allocate D&A to units by the plant they need, for segment reporting.
  const plant = unitResults.reduce((s, r) => s + r.plant, 0);
  const byUnit = unitResults.map((r) => ({
    id: r.id,
    revenue: r.revenue,
    ebit: r.preDaEbit - (plant > 0 ? (depreciation * r.plant) / plant : 0),
    ebitda: r.preDaEbit,
  }));
  // The public's share of a listed unit's profit is not yours.
  const minorityPretax = state.minority ? state.minority.share * (byUnit.find((r) => r.id === state.minority!.unitId)?.ebit ?? 0) : 0;
  const minority = minorityPretax * (1 - taxRate);
  const netIncome = pretaxIncome - tax - minority;
  const adjustedEbitda = ebit + restructuring + specialCharges + impairment + amortization + depreciation;

  // Working capital and restructuring reserve.
  const wcCut = clamp(extras.wcDays ?? 0, 0, 40) / 2;
  const receivables = (revenue * (p.arDays - wcCut)) / DAYS_PER_QUARTER;
  const inventory = (cogs * (p.inventoryDays - wcCut)) / DAYS_PER_QUARTER;
  const payables = (cogs * p.apDays) / DAYS_PER_QUARTER;
  const restructuringReserve = 0.5 * restructuring; // half paid this quarter, rest next quarter

  const changeReceivables = -(receivables - bal0.receivables);
  const changeInventory = -(inventory - bal0.inventory);
  const changePayables = payables - bal0.payables;
  const changeRestructuringReserve = restructuringReserve - bal0.restructuringReserve;
  const legalReserve = bal0.legalReserve * (1 - p.legalReservePayout) + specialCharges;
  const changeLegalReserve = legalReserve - bal0.legalReserve;
  const cashFromOperations =
    netIncome +
    depreciation +
    impairment +
    amortization +
    sbc +
    changeReceivables +
    changeInventory +
    changePayables +
    changeRestructuringReserve +
    changeLegalReserve -
    gain +
    minority;
  const capex = -capexTotal;
  const acquisitions = -dealPrice - portfolio.acquisitions;
  const divestitures = portfolio.divestitures;
  const cashFromInvesting = capex + acquisitions + divestitures;
  // Money raised or spent before the quarter ran is already in the opening balance the financing works from.
  const settled = portfolio.divestitures - portfolio.acquisitions + portfolio.debtIssued + portfolio.minorityIssued;

  // Financing.
  const ttm = state.trailing.slice(-3).reduce((s, t) => s + t.adjEbitda, 0) + adjustedEbitda;
  const minCash = cfg.minCashRatio * revenue * 4;
  const dividends = -Math.max(0, decisions.dividendPerShare) * state.sharesOutstanding;
  let debtIssued = Math.max(0, decisions.debtChange);
  const swapped = Math.min(Math.max(0, extras.swap?.debt ?? 0), bal0.debt);
  const debtRepaid = -Math.min(Math.max(0, -decisions.debtChange) + swapped, bal0.debt);
  const price = state.street.price;
  const sale = decisions.stockSale;
  const sold = price > 0 ? Math.max(0, sale?.amount ?? 0) : 0;
  // Debt swapped for shares is booked as stock sold to the lenders for what they were owed.
  const stockIssued = sold + swapped;
  const sharesSold = (sold > 0 ? sold / (price * (1 - clamp(sale!.discount, 0, 0.5))) : 0) + (swapped > 0 ? Math.max(0, extras.swap!.shares) : 0);
  const preBuybackCash = bal0.cash + cashFromOperations + capex - dealPrice + dividends + debtIssued + debtRepaid + stockIssued;
  const debtBeforeRevolver = bal0.debt + debtIssued + debtRepaid;

  const byCash = Math.max(0, preBuybackCash - minCash);
  const byCovenant = Math.max(0, (decisions.buybackCeiling ?? p.maxLeverageForBuybacks) * ttm - (debtBeforeRevolver - preBuybackCash));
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
  debtIssued += portfolio.debtIssued;
  const cashFromFinancing = debtIssued + debtRepaid + buybacks + dividends + stockIssued + portfolio.minorityIssued;
  const netChangeInCash = cashFromOperations + cashFromInvesting + cashFromFinancing;

  const sharesIssued = Math.max(0, wf.sharesIssued ?? 0) + sharesSold;
  const sharesOutstanding = state.sharesOutstanding - sharesRepurchased + sharesIssued;
  const avgShares = state.sharesOutstanding - sharesRepurchased / 2 + sharesIssued / 2;

  const ppe = bal0.ppe + capexTotal - depreciation + dealPpe;
  const goodwill = bal0.goodwill - impairment - amortization + (dealPrice - dealPpe);
  // A write-off takes the same share of every unit's bought goodwill.
  const kept = impairment > 0 ? 1 - impairment / bal0.goodwill : 1;
  const totalAssets = cash + receivables + inventory + ppe + goodwill;
  const totalLiabilities = payables + restructuringReserve + legalReserve + debt;
  const retainedEarnings = bal0.retainedEarnings + netIncome + dividends;
  const treasuryStock = bal0.treasuryStock + buybacks;
  const paidInCapital = bal0.paidInCapital + sbc + stockIssued; // shares granted for service, and sold
  const minorityStake = bal0.minority === undefined ? undefined : bal0.minority + minority;
  const totalEquity = paidInCapital + retainedEarnings + treasuryStock + (minorityStake ?? 0);

  const balance: BalanceSheet = {
    cash,
    receivables,
    inventory,
    ppe,
    goodwill,
    totalAssets,
    payables,
    restructuringReserve,
    legalReserve,
    debt,
    totalLiabilities,
    paidInCapital,
    retainedEarnings,
    treasuryStock,
    ...(minorityStake !== undefined ? { minority: minorityStake } : {}),
    totalEquity,
  };

  const income: IncomeStatement = {
    revenue,
    cogs,
    grossProfit,
    rd,
    sga,
    restructuring,
    specialCharges,
    impairment,
    depreciation,
    ...(amortization ? { amortization } : {}),
    ...(extras.dealCharges ? { dealCharges: extras.dealCharges } : {}),
    sbc,
    oneOffOpex: extras.opex ?? 0,
    detail: { corporate, leftover: (state.stranded ?? 0) / 4, programs: investment, people: wf.opex ?? 0, plantPay: wf.cogs ?? 0, usualTax: cfg.taxRate, interest: owed.bill },
    taxRate,
    ebit,
    interestExpense,
    interestIncome,
    pretaxIncome,
    tax,
    netIncome,
    ...(gain ? { gain, gainTax } : {}),
    ...(state.minority ? { minority } : {}),
    avgShares,
    eps: netIncome / avgShares,
    adjustedEps: (netIncome - gain + gainTax + (restructuring + specialCharges + amortization) * (1 - taxRate) + impairment) / avgShares,
    adjustedEbitda,
    byUnit,
  };

  unitResults.forEach((r, i) => {
    if (r.parts) r.parts.plant = (byUnit[i]!.ebit - byUnit[i]!.ebitda) / r.revenue + 0;
  });

  // Cumulative share effects, on the average-share basis EPS uses: this quarter's flows count half now, half next quarter.
  const bought0 = state.sharesBought ?? 0;
  const issued0 = state.sharesIssued ?? 0;
  const point: PeriodPoint = {
    revenue,
    cogs,
    depreciation,
    rd,
    sga: sga - income.oneOffOpex,
    interest: interestExpense - interestIncome,
    taxRate,
    oneOffOpex: income.oneOffOpex,
    charges: restructuring + specialCharges,
    impairment,
    ...(amortization ? { amortization } : {}),
    shares: avgShares,
    bought: bought0 + sharesRepurchased / 2,
    issued: issued0 + sharesIssued / 2,
    eps: income.eps,
    adjustedEps: income.adjustedEps,
    ...(state.minority ? { minority: minorityPretax } : {}),
    ...(gain ? { gain: gain - gainTax } : {}),
    units: units.map((u, i) => ({
      id: u.id,
      revenue: u.quarterlyRevenue,
      volume: u.volume,
      price: u.priceIndex,
      acquired: u.acquired ?? 0,
      ...(u.volumeBy && !u.gone ? { volumeBy: u.volumeBy } : {}),
      ebitda: byUnit[i]!.ebitda,
      gross: unitResults[i]!.gross,
      rd: unitResults[i]!.rd,
      ebit: byUnit[i]!.ebit,
      ...(unitResults[i]!.parts ? { parts: unitResults[i]!.parts } : {}),
    })),
  };

  const cashFlow: CashFlowStatement = {
    netIncome,
    depreciation,
    impairment,
    ...(amortization ? { amortization } : {}),
    sbc,
    changeReceivables,
    changeInventory,
    changePayables,
    changeRestructuringReserve,
    changeLegalReserve,
    ...(gain ? { gainOnSale: -gain } : {}),
    ...(state.minority ? { minorityShare: minority } : {}),
    cashFromOperations,
    capex,
    acquisitions,
    ...(divestitures ? { divestitures } : {}),
    cashFromInvesting,
    debtIssued,
    debtRepaid,
    buybacks,
    dividends,
    ...(stockIssued ? { stockIssued } : {}),
    ...(portfolio.minorityIssued ? { minorityIssued: portfolio.minorityIssued } : {}),
    cashFromFinancing,
    netChangeInCash,
    beginningCash: bal0.cash - settled,
    endingCash: cash,
  };

  return {
    regime,
    cycle,
    riskFreeRate,
    units: units.map((u, i) => {
      const bought = dealGoodwill[u.id] ?? 0;
      if (!u.goodwill && !bought) return u;
      const x = u.intangibles;
      return {
        ...u,
        goodwill: Math.max(0, (u.goodwill ?? 0) * kept - amortized[i]!) + bought,
        ...(x || bought ? { intangibles: addIntangibles(x && { ...x, left: x.left - amortized[i]! }, bought, p) } : {}),
      };
    }),
    income,
    cashFlow,
    balance,
    ...(state.bonds ? { bonds: nextBonds(state, debt, extras.refinance ?? { to: 'bond' }, p) } : {}),
    sharesOutstanding,
    buybackExecuted,
    sharesRepurchased,
    sharesSold,
    leverage: netDebtToEbitda(debt, cash, ttm),
    ttmEbitda: ttm,
    pipelineGrowthSignal: revenue > 0 ? pipelineWeighted / revenue : 0,
    excessRd,
    events,
    bookings,
    pipelineValue: pipelineStock * p.pipelineValueMultiple,
    sharesBought: bought0 + sharesRepurchased,
    sharesIssued: issued0 + sharesIssued,
    point,
    portfolio,
  };
}
