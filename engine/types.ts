/** All money is in $ millions. Rates are annual decimals unless noted. One step = one quarter. */

export type MacroRegime = 'expansion' | 'late' | 'recession' | 'recovery';

/** Static configuration of a business unit (from /data). */
import type { GuideCall } from './street';

export interface BusinessUnitConfig {
  id: string;
  name: string;
  /** Name used in running text and on small screens. */
  short: string;
  /** Starting annual revenue. */
  annualRevenue: number;
  /** Long-run organic growth once mature. */
  matureGrowth: number;
  /** Extra growth at start that fades as the BU matures (lifecycle). */
  lifecycleGrowthPremium: number;
  /** Quarters for the lifecycle premium to decay by 1/e. */
  lifecycleDecayQuarters: number;
  /** Sensitivity of demand to the macro cycle. */
  macroBeta: number;
  grossMargin: number;
  /** SG&A as % of revenue at baseline. */
  sgaRatio: number;
  /** Leanest sustainable SG&A ratio: cuts below it are not possible. */
  sgaFloor: number;
  /** Baseline R&D as % of revenue (the level that holds growth steady). */
  rdRatio: number;
  /** Baseline capex as % of revenue. */
  capexRatio: number;
  /** PP&E needed per $ of annual revenue. */
  capitalIntensity: number;
  /** Quarterly idiosyncratic revenue shock s.d. */
  revenueVol: number;
  /** A unit grown from your own R&D: the quarter it opened. Its growth fades from then on, not from the start of the game. */
  launched?: number;
  /** Bought whole and kept as its own unit, or split off another: the quarter it joined the list. Its growth fades from then on. */
  joined?: { quarter: number; how: 'bought' | 'split' };
  /** The unit it came from, or the one it has most in common with: whose news and rivals it shares. */
  kin?: string;
  /** Turns of EBITDA its own industry trades at, over (or under) an ordinary industrial's. */
  peers?: number;
  /** A change of strength still to come (or past): from quarter `at`, growth moves by `by` a year over the next six quarters. */
  turns?: { at: number; by: number }[];
  /** How much of a weak margin a turnaround can win back (missing: an ordinary share). */
  fixable?: number;
  /** How much of Invest's growth this unit can use (missing: all of it). Above 1, a market with room to run. */
  appetite?: number;
  /** How much of the growth Harvest gives up this unit really had to lose (missing: all of it). Low where growth was going anyway, above 1 where it would have lasted. */
  atStake?: number;
  /** Where it stands in its market: a leader gives up less margin to rivals as they improve, a follower more. */
  position?: 'leader' | 'contender' | 'follower';
  /** The state its organization is in on day one (missing: 1, healthy), and its R&D programs in progress against an ordinary book. */
  openingHealth?: number;
  openingPipeline?: number;
}

/** A new unit opened this quarter, out of the company's own R&D. */
export interface LaunchOrder {
  unit: BusinessUnitConfig;
  /** Fixed selling and admin costs on day one, as a multiple of what its opening sales would normally carry. */
  overhead: number;
}

export interface CompanyConfig {
  name: string;
  ticker: string;
  units: BusinessUnitConfig[];
  sharesOutstanding: number; // millions
  cash: number;
  debt: number;
  goodwill: number;
  paidInCapital: number;
  /** Corporate overhead as % of revenue (half fixed, half variable). */
  corporateCostRatio: number;
  taxRate: number;
  /** Starting quarterly dividend per share. */
  dividendPerShare: number;
  /** Minimum operating cash as % of annual revenue. */
  minCashRatio: number;
  /** Started out small or mid-size: lenders charge it more until it has grown (missing: a large company). */
  sized?: 'small' | 'mid';
}

/** Engine tuning knobs. Kept in one place so balance passes are easy. */
export interface EngineParams {
  quarterlyDepreciationRate: number;
  /** Share of a deal's price above its plant and working capital that is customer lists, patents and brands, written down over `intangibleQuarters`. The rest is goodwill. */
  intangibleShare: number;
  intangibleQuarters: number;
  arDays: number;
  inventoryDays: number;
  apDays: number;
  /** Share of SG&A that is fixed in the short run (operating leverage). */
  sgaFixedShare: number;
  /** How fast the fixed cost base catches up with revenue (per quarter). */
  fixedCostCatchUp: number;
  inflation: number;
  // R&D -> growth
  rdSmoothing: number; // per-quarter weight of new R&D intensity in the capability stock
  rdGrowthElasticity: number; // annual growth per unit of ln(capability / baseline)
  rdPipelineVol: number; // s.d. of annual pipeline luck multiplier
  trendVol: number; // annual s.d. of each BU's secular demand drift
  trendPersistence: number; // annual persistence of that drift
  trendLimit: number; // cap on |drift|
  marginVol: number; // annual s.d. of each BU's gross-margin drift (input costs, pricing)
  marginPersistence: number;
  marginLimit: number;
  // Cost cuts and organizational health
  costCutDamage: number; // health lost per unit of "fat" cut (fraction of fat)
  costCutLeanDamage: number; // extra damage when cutting close to the floor
  restructuringCostMultiple: number; // one-off charge as multiple of annual savings
  healthRecovery: number; // per quarter, toward 1
  healthGrowthPenalty: number; // annual growth lost at health 0
  healthMarginPenalty: number; // gross margin lost at health 0
  costCreep: number; // per quarter, fraction of SG&A savings that creeps back
  costCutExecutionVol: number; // s.d. of how well a cost program executes (savings up, damage down)
  // Fast levers: pricing and sales capacity
  priceElasticityShort: number; // volume lost at once per unit of price increase
  priceElasticityLong: number; // total volume lost once competitors respond
  shareShiftSpeed: number; // per quarter, fraction of the pending share shift that lands
  maxPriceChange: number; // per quarter, absolute
  salesShareOfSga: number; // part of a unit's SG&A that is the sales force
  salesSmoothing: number; // per quarter, how fast new reps become productive
  salesVolumeElasticity: number; // volume ~ salesCapacity ^ elasticity
  // R&D pipeline (leading indicator)
  pipelineDecay: number; // per quarter, programs launching or lapsing out of the pipeline
  pipelineValueMultiple: number; // risk-adjusted value per $ of R&D in the pipeline
  // Company-specific shock events (rare). Probabilities are per quarter.
  litigationProb: number;
  litigationMedian: number; // charge as share of annual revenue, median
  litigationTail: number; // lognormal sigma of that charge
  litigationExitThreshold: number; // charge (share of revenue) above which a product line is exited
  recallProb: number;
  recallHealthSensitivity: number; // recall odds x (1 + this x (1 - unit health))
  recallRevenueHit: number; // median share of the unit's volume lost at once
  recallRecoverable: number; // share of that loss that comes back over the next year
  recallCost: number; // charge as share of the unit's annual revenue, median
  programFailureProb: number; // scaled by the unit's R&D capability vs baseline
  programFailureImpairment: number; // goodwill written off, median share
  programFailureDrift: number; // annual growth lost by the unit, median
  programFailureRevenueHit: number; // share of unit volume lost over the next year, median
  legalReservePayout: number; // per quarter, share of the reserve paid in cash
  // Capacity
  capacityMarginPenalty: number; // gross margin lost per unit of capacity shortfall
  // Tax
  taxRateVol: number; // s.d. of one quarter's effective tax rate (discrete items)
  // Finance
  baseSpread: number;
  /** What a 10-year bond costs over a bank loan today. */
  bondTermPremium: number;
  /** Net debt / EBITDA where a company loses investment grade, and what that adds to a new bond's rate. */
  junkStart: number;
  junkSpread: number;
  /** Net debt / EBITDA above which rivals with cash out-invest a company in the calm years. */
  /** Shared booms and slumps in demand (`economySwing`): the size of a quarter's surprise, and how strongly orders follow the market's mood. */
  economyVol: number;
  economyTrend: number;
  debtDragStart: number;
  debtDrag: number; // annual volume growth lost per turn of leverage above the start
  maxLeverageForBuybacks: number; // net debt / EBITDA covenant on buybacks
  cashYieldDiscount: number; // cash earns risk-free minus this
}

export interface StreetParams {
  /** EV / NTM EBITDA multiple by regime. */
  regimeMultiple: Record<MacroRegime, number>;
  /** Extra turns every stock opens with. They fade as the market settles, so returns come from the business, not a cheap start. */
  openingPremium: number;
  /** Weight of the latest quarter (annualized) in run-rate EBITDA; the trailing year has the rest. */
  latestQuarterWeight: number;
  /** How fast the Street's growth views follow the trailing year (share of the gap closed a quarter). */
  growthSmoothing: number;
  multipleGrowthSlope: number; // multiple turns per 1.00 of expected growth
  referenceGrowth: number;
  leveragePenaltyStart: number;
  leveragePenaltySlope: number; // multiple turns lost per turn of leverage above start
  distressStart: number;
  distressSlope: number;
  /** Leverage penalties are multiplied by this in a recession (credit fear). */
  recessionLeverageMultiplier: number;
  /**
   * Per-quarter rate at which the Street forgives past leverage: the market prices the
   * balance-sheet policy it has seen, not one quarter's ratio.
   */
  leverageForgiveness: number;
  /** Per-quarter rate at which the Street prices in new leverage, up to `leverageAlarm`: much of a levered CEO's bill lands on the next one. */
  leverageNotice: number;
  /** Net debt / EBITDA past which nobody misses it: anything above is priced at once. */
  leverageAlarm: number;
  idleCashHaircut: number; // value lost on cash above operating needs
  rdAddBackWeight: number; // share of above-baseline R&D the Street treats as investment (x credibility)
  multipleSmoothing: number; // per-quarter weight of the regime multiple (market anticipates slowly)
  minMultiple: number;
  maxMultiple: number;
  pipelineCreditWeight: number; // share of R&D-implied growth the Street prices (x credibility)
  surpriseSensitivity: number; // log-return per unit EPS surprise (beats)
  /** Misses are punished harder than beats are rewarded (research §7): multiplier on negative surprises. */
  missMultiplier: number;
  surpriseClip: number;
  /**
   * Log-return per unit change in next-quarter guidance vs the Street's pre-call view (research §7:
   * weighted 2–3x the EPS surprise). Scaled by credibility: a guide from a trusted team moves more.
   */
  guidanceSensitivity: number;
  /** Cuts are punished harder than raises are rewarded. */
  guidanceCutMultiplier: number;
  /** How much of an earnings call's tone and answers, and of executive changes, reaches the stock. */
  callSensitivity: number;
  execSensitivity: number;
  guidanceClip: number;
  /** Guide changes smaller than this (either way) read as "held". */
  guidanceHoldBand: number;
  /** How far your plan can fall short of the analysts' model before the shortfall reads as a cut. */
  guidanceSlack: number;
  /** How fast the Street learns a new guidance habit (EWMA weight on the latest call). */
  guidanceHabitRate: number;
  /** A new CEO's first quarters: a miss or a company event costs `honeymoonMissShare` of the usual credibility. */
  honeymoonQuarters: number;
  honeymoonMissShare: number;
  /** Above this, credibility gains count for `credibilityHighGain` and `credibilityUpkeep` of the excess fades each quarter. */
  credibilityHigh: number;
  credibilityHighGain: number;
  credibilityUpkeep: number;
  sentimentPersistence: number;
  /** Share of a re-rating by a big move (a dividend change, a rating change) still there a quarter later. */
  ratingPersistence: number;
  idioVol: number; // quarterly idiosyncratic sentiment s.d.
  /** In a market slump: turns of EV/EBITDA lost for each turn of debt above `slumpFearStart`, per 100% the market is under its usual level. */
  slumpFear: number;
  slumpFearStart: number;
  marketVol: number; // quarterly market-wide multiple s.d. (log)
  marketPersistence: number;
  sandbagTolerance: number; // average beat above which the Street discounts the multiple
  sandbagPenalty: number; // multiple turns per unit of average beat above tolerance
  /** Soft caps on one quarter's log price move (tanh squash); the excess carries into sentiment. */
  maxLogDrop: number;
  maxLogGain: number;
  /** Extra sentiment hit per $ of event charge relative to market cap (overreaction). */
  eventOverreaction: number;
  eventBaseHit: Record<EventKind, number>;
  /** Credibility each surprise event costs management. */
  eventCredibilityHit: number;
  /** Below this credibility the Street derates the multiple ("show-me story"). */
  /** Credibility won by a beat, as a share of what is left to win. */
  credibilityBeat: number;
  /** Below `credibilityLowStart`, a beat earns more: up to `credibilityLowBoost` more (as a share) at zero. */
  credibilityLowStart: number;
  credibilityLowBoost: number;
  /** A beat up to this size counts in full; a bigger one earns this share. */
  credibilityNear: number;
  credibilityLowball: number;
  /** A guide that moved off your habit and was right (a raise you delivered, a warning that came true): share of what is left to win. */
  credibilityGoodCall: number;
  /** A guide cut before a quarter that was fine: share of your credibility lost. */
  credibilityFalseAlarm: number;
  /** Credibility lost per unit of EPS miss, and the most one miss can cost. */
  credibilityMissRate: number;
  credibilityMissMax: number;
  /** The least of a miss's cost you pay, however much of it hit the whole sector. */
  credibilityMissFloor: number;
  /** The least a share of the business is worth to equity, however much debt sits above it, as a share of EV. */
  distressFloor: number;
  /** Turns of multiple per 1.00 of growth, margin or return on capital above the rivals, the most they add up to, and how fast a change is priced. */
  standingGrowthSlope: number;
  standingMarginSlope: number;
  standingReturnSlope: number;
  standingMax: number;
  standingNotice: number;
  credibilityDiscountStart: number;
  credibilityDiscountSlope: number; // multiple turns per unit of credibility below the start
  /** Share of the gap between the trust you have and the trust in the price that closes each quarter. */
  credibilityNotice: number;
  /** Sum of the parts: multiple turns per 1.00 of a unit's expected growth above the company's. */
  partsGrowthSlope: number;
  /** Sum of the parts: multiple turns per 1.00 of a unit's EBITDA margin above `partsReferenceMargin`. */
  partsMarginSlope: number;
  partsReferenceMargin: number;
  /** Most a unit's own multiple can sit above or below the company's (turns). */
  partsMaxSpread: number;
  /** Share of a unit's promised growth the Street pays for ahead of time, at full credibility (run-down units are marked in full). */
  partsOutlookCredit: number;
  /** Growth about to be lost counts this many times over, right away. */
  partsOutlookFear: number;
  /**
   * EPS quality: multiple turns lost per 1.00 of year-over-year EPS growth that came from share count,
   * tax or one-timers. Phases in as their share of the growth goes from `qualityShareStart` to `qualityShareFull`.
   */
  qualitySlope: number;
  qualityShareStart: number;
  qualityShareFull: number;
  /** EPS growth beyond this adds no further discount. */
  qualityGrowthClip: number;
  /** What a company of several businesses gives up on its multiple in good times (0.07 = 7%); already in the base multiples. */
  conglomerateDiscount: number;
  /** How much smaller that discount is in a recession, when a mix of businesses is worth having. */
  conglomerateRecession: number;
  /** Share of the discount that listing part of one unit brings back. */
  listingUnlock: number;
  /** How much of a unit's weight in the discount one you bought, or one you split off, carries. */
  boughtUnitComplexity: number;
  splitUnitComplexity: number;
  /** Share of a deal's announced savings the Street pays for before it sees them, at full credibility. */
  promisedCredit: number;
  /** What the Street pays for a young unit, in turns of its yearly sales, at full credibility. */
  youngTurns: number;
  /** Quarters after its launch when that starts to fade, and when a unit is worth only what it earns. */
  youngFade: [number, number];
}

export type EventKind = 'litigation' | 'recall' | 'programFailure';

export interface CompanyEvent {
  kind: EventKind;
  unitId: string | null;
  /** Cash-settled charge (litigation, recall costs), $M. */
  charge: number;
  /** Non-cash goodwill impairment, $M. */
  impairment: number;
  /** Share of unit volume lost at once (recalls). */
  revenueHit: number;
  description: string;
}

export interface BusinessUnitState {
  id: string;
  name: string;
  /** Revenue this quarter = volume x priceIndex. */
  quarterlyRevenue: number;
  /** Quarterly volume, in $ at starting prices. Costs follow volume. */
  volume: number;
  /** Cumulative price level vs start (1 = starting prices). */
  priceIndex: number;
  /** Market share still to be lost (+) or won (-) from past price moves, as a share of volume. */
  pendingShareShift: number;
  /** Productive sales capacity vs baseline (1 = baseline sales force). */
  salesCapacity: number;
  /** R&D programs in development, $ (a stock fed by R&D spend). */
  pipeline: number;
  /** Share of recall-lost volume still to come back. */
  recallRecovery: number;
  /** Smoothed R&D intensity actually spent (capability stock proxy). */
  capability: number;
  /** Current SG&A ratio after cuts and creep. */
  sgaRatio: number;
  /** Fixed part of SG&A per quarter (sticky in the short run). */
  fixedSga: number;
  /** Organizational health 0..1: drained by cost cuts, recovers slowly. Hidden from the Street. */
  health: number;
  /** Annual pipeline luck multiplier on R&D-driven growth. */
  pipelineLuck: number;
  /** Secular demand drift (annual growth), a persistent random walk redrawn each Q1. */
  trendDrift: number;
  /** Gross-margin drift (input costs / pricing power), redrawn each Q1. */
  marginDrift: number;
  /** Lasting gross-margin gains from finished programs. Unlike the drift, they don't fade. */
  marginGain?: number;
  /** Where the drift and the lasting gains came from, by cause: what is left of each. The rest of the drift is the cost of materials. */
  marginBy?: Record<string, [drift: number, gain: number]>;
  /** What moved its volume so far, by cause, in volume (cumulative). With `acquired` it adds up to the change in `volume`. Only for explaining (game/volume.ts). */
  volumeBy?: Record<string, number>;
  /** The named causes inside what still works on volume: the growth drift, share still to move, and volume still to come back. */
  trendBy?: Record<string, number>;
  shareBy?: Record<string, number>;
  returnBy?: Record<string, number>;
  /** Lasting change in the SG&A ratio from finished programs: costs creep back to this level, not the old one. */
  sgaGain?: number;
  /** Quarterly volume bought through acquisitions so far (cumulative, at starting prices). */
  acquired?: number;
  /** Goodwill and intangibles from what was bought into this unit, still on the books ($M): they leave with the unit. */
  goodwill?: number;
  /** The bought customer lists, patents and brands inside `goodwill`: what is left of them, and what is written down a quarter ($M). */
  intangibles?: { left: number; perQuarter: number };
  /** Sold or spun off. The unit keeps its place in the list, with nothing in it. */
  gone?: 'sold' | 'spun';
}

/** One unit in one quarter, as the growth bridges and the sum of the parts read it. */
export interface UnitPoint {
  id: string;
  revenue: number;
  volume: number;
  price: number;
  /** Cumulative acquired quarterly volume (see BusinessUnitState.acquired). */
  acquired: number;
  /** Cumulative volume by cause (see BusinessUnitState.volumeBy). Missing in older saves and before your first quarter. */
  volumeBy?: Record<string, number>;
  /** Before D&A and corporate costs. */
  ebitda: number;
  /** Gross profit before depreciation, and R&D (missing in older saves). */
  gross?: number;
  rd?: number;
  /** After D&A, before corporate costs. */
  ebit: number;
  /** What its margin is made of, by cause, as shares of its sales: the changes in these add up to the change in margin (margins.ts). Missing in older saves. */
  parts?: Record<string, number>;
}

/** One quarter's results, compact: everything an EPS or revenue bridge needs from either end. */
export interface PeriodPoint {
  revenue: number;
  cogs: number;
  depreciation: number;
  rd: number;
  /** SG&A without one-off operating items. */
  sga: number;
  /** Interest expense less interest income. */
  interest: number;
  /** Effective tax rate on income before impairments. */
  taxRate: number;
  /** One-off operating items (inside adjusted EPS), restructuring and special charges, pre-tax; negative = a gain. */
  oneOffOpex: number;
  charges: number;
  /** Goodwill impairment (not deductible). */
  impairment: number;
  /** Write-down of bought intangibles, pre-tax. */
  amortization?: number;
  shares: number;
  /** Cumulative effect on average shares of buybacks (positive = retired) and of grants vesting. */
  bought: number;
  issued: number;
  eps: number;
  adjustedEps: number;
  units: UnitPoint[];
  /** The public's share of a listed unit's profit, pre-tax. */
  minority?: number;
  /** Gain on a business sold, after tax. */
  gain?: number;
}

export interface TrailingPoint {
  revenue: number;
  /** Revenue at starting prices (volume): the Street's growth view looks through price moves. */
  volume?: number;
  adjEps: number;
  adjEbitda: number;
  point: PeriodPoint;
  /**
   * Restated for businesses bought or left since: the change in adjusted EPS, and what a bought business
   * added to each unit. `revenue`, `volume` and `adjEbitda` above already include it; `adjEps` and `point` are as reported.
   */
  pf?: { eps: number; units: Record<string, { revenue: number; volume: number; ebitda: number }>; /** The change in the company's EBITDA. */ ebitda?: number };
}

/**
 * A business bought, left, part-listed or split: all that is needed to restate the quarters before it (restate.ts), and the
 * money it took or brought in. Kept for good: a chart of ten years needs them all.
 */
export interface PortfolioChange {
  /** The quarter it closed in. Quarters from here on have it in them. */
  quarter: number;
  kind: 'buy' | 'leave' | 'list' | 'split';
  unitId: string;
  /** What it was called: the company bought, or the unit as it left. */
  name: string;
  route?: 'sell' | 'spin' | 'ipo';
  /** Bought: what it adds to its unit in a quarter, $M. */
  lines?: { revenue: number; volume: number; price: number; gross: number; rd: number; ebitda: number; ebit: number };
  /** Corporate costs each dollar of its sales carries. */
  corporate: number;
  /** Overhead a year that stayed behind. */
  stranded?: number;
  /** A quarter's net interest it adds (or saves, if negative), $M, and the shares it adds (millions). */
  interest: number;
  shares: number;
  /** The public's share of a listed unit: sold now, or gone with the unit. */
  share?: number;
  /** The unit's bought volume after it left. */
  acquired?: number;
  /** Split: the new unit, and the share of each line that went with it. */
  into?: string;
  parts?: { revenue: number; gross: number; rd: number; ebitda: number; ebit: number };
  /** What it does to a quarter's sales and adjusted EPS, going by the last quarter before it. */
  sales: number;
  eps: number;
  /** Cash that came in (+) or went out (−) before tax, the tax on a gain, and debt taken on (+) or sent away (−), $M. */
  cash: number;
  tax: number;
  debt: number;
  /** Gain on a sale over its book value, before tax. */
  gain?: number;
}

export interface BalanceSheet {
  cash: number;
  receivables: number;
  inventory: number;
  ppe: number;
  /** Goodwill and the intangibles bought with it. */
  goodwill: number;
  totalAssets: number;
  payables: number;
  restructuringReserve: number;
  /** Accrued litigation and recall liabilities, paid out over time. */
  legalReserve: number;
  debt: number;
  totalLiabilities: number;
  paidInCapital: number;
  retainedEarnings: number;
  treasuryStock: number; // negative number
  /** The public's stake in a listed unit (part of total equity). */
  minority?: number;
  totalEquity: number;
}

/** What buying and leaving businesses cost ($M, pre-tax): bankers and settling what was found, folding a business in, and splitting one off. */
export interface DealCharges {
  deal?: number;
  integration?: number;
  exit?: number;
}

/** What a quarter's interest was charged and earned on: opening balances, at annual rates. */
export interface InterestBill {
  bonds: Bond[];
  loans: { amount: number; rate: number };
  cash: { amount: number; rate: number };
}

/** What a quarter's costs were made of, $M. Only for explaining (game/costs.ts). */
export interface CostDetail {
  /** Inside SG&A, besides each unit's own: head office, overhead left by units sold, announced programs, and pay against the market. */
  corporate: number;
  leftover: number;
  programs: number;
  people: number;
  /** Plant pay against the market, inside cost of goods. */
  plantPay: number;
  /** The tax rate before this quarter's own ups and downs. */
  usualTax: number;
  interest: InterestBill;
}

export interface IncomeStatement {
  /** Missing in quarters played before it was recorded. */
  detail?: CostDetail;
  revenue: number;
  cogs: number;
  grossProfit: number;
  rd: number;
  sga: number;
  restructuring: number;
  /** Litigation settlements, recall costs, and what deals and exits cost to do. */
  specialCharges: number;
  /** The parts of `specialCharges` that come from buying and leaving businesses (missing when there are none). */
  dealCharges?: DealCharges;
  /** Non-cash goodwill impairment (not tax-deductible). */
  impairment: number;
  depreciation: number;
  /** Write-down of the intangibles bought with businesses (non-cash, outside adjusted EPS). */
  amortization?: number;
  /** Stock-based compensation inside SG&A (non-cash). */
  sbc?: number;
  /** One-off operating items inside SG&A (negative = a gain). */
  oneOffOpex: number;
  /** Effective tax rate on income before impairments. */
  taxRate: number;
  ebit: number;
  interestExpense: number;
  interestIncome: number;
  pretaxIncome: number;
  tax: number;
  netIncome: number;
  /** Pre-tax gain on a business sold (outside EBIT), and the tax on it. */
  gain?: number;
  gainTax?: number;
  /** After-tax profit that belongs to a listed unit's public holders, already out of net income. */
  minority?: number;
  avgShares: number;
  eps: number;
  /** EPS without special items: restructuring, special charges, impairment, amortization of bought intangibles, and gains on businesses sold (what the Street models). */
  adjustedEps: number;
  adjustedEbitda: number;
  byUnit: { id: string; revenue: number; ebit: number; ebitda: number }[];
}

export interface CashFlowStatement {
  netIncome: number;
  depreciation: number;
  impairment: number; // non-cash add-back
  amortization?: number; // non-cash add-back
  /** Stock-based compensation add-back (non-cash). */
  sbc?: number;
  changeReceivables: number; // cash effect (negative when AR grows)
  changeInventory: number;
  changePayables: number;
  changeRestructuringReserve: number;
  changeLegalReserve: number;
  /** A sale's gain is investing cash, and the public's share of profit stays in the company: both adjust net income. */
  gainOnSale?: number;
  minorityShare?: number;
  cashFromOperations: number;
  capex: number; // negative
  /** Cash paid for acquisitions (negative). */
  acquisitions: number;
  /** Cash from businesses sold. */
  divestitures?: number;
  cashFromInvesting: number;
  debtIssued: number;
  debtRepaid: number; // negative
  buybacks: number; // negative
  dividends: number; // negative
  /** Cash from listing part of a unit. */
  minorityIssued?: number;
  /** New shares sold for cash. */
  stockIssued?: number;
  cashFromFinancing: number;
  netChangeInCash: number;
  beginningCash: number;
  endingCash: number;
}

/** Everything the Street's valuation model reads (engine/street.ts fairValuePerShare). */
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
  /** Sum of the parts: turns added (or lost) because of which units earn the EBITDA. */
  mix: number;
  /** Low-quality EPS growth (share count, tax, one-timers) the Street won't pay for, as a growth rate. */
  lowQuality: number;
  /** Investor Day: turns the Street adds for targets it believes, or takes off for ones you missed. */
  investorDay?: number;
  /** The part of the conglomerate discount won back by being simpler (0.03 = a 3% higher multiple). */
  focus?: number;
  /** Turns for growing faster and earning more than the rivals, or taken off for falling behind them (standing.ts). */
  standing?: { growth: number; margin: number; returns: number };
  /** EBITDA a year from deal savings still to come that the Street already pays for ($M). */
  promised?: number;
  /** A listed unit's EBITDA that belongs to the public ($M a year), and that unit's turns against the company's. */
  minorityEbitda?: number;
  minoritySpread?: number;
  /** What the Street pays for new businesses beyond what they earn today: those in development and young units ($M). */
  ventures?: number;
}

/** What the Street makes of a deal or an exit, one step at a time: the valuation after each step. */
export interface PortfolioStep {
  cause: 'deal' | 'financing' | 'exit';
  valuation: ValuationInputs;
}

/** One unit in the Street's sum of the parts. */
export interface PartValue {
  id: string;
  /** The Street's expected growth for the unit. */
  growth: number;
  /** Trailing EBITDA margin before corporate costs. */
  margin: number;
  /** Share of the company's EBITDA. */
  weight: number;
  /** Turns above or below the company multiple. */
  spread: number;
}

/** The log sentiment move of one quarter, split by cause (before the soft cap). */
export interface SentimentMove {
  /** Mean reversion of last quarter's sentiment toward fair value. */
  reversion: number;
  /** Reaction to the EPS surprise. */
  surprise: number;
  /** Company-specific trading noise. */
  noise: number;
  /** Overreaction to adverse events (negative). */
  events: number;
  /** Big moves of your own and bids for the company, from Decisions.extras. They re-rate the stock for good, or nearly. */
  news: number;
  /** A change of credit rating. */
  credit?: number;
  /** Earlier re-ratings wearing off. */
  rerateFade?: number;
  /** Reaction to next quarter's guidance vs the Street's pre-call view (raise, hold, cut). */
  guidance?: number;
  /** The earnings call itself: tone and answers to the analysts. */
  call?: number;
  /** Executive departures and hires (M4). */
  exec?: number;
  /** The announcement of a deal or an exit, and of how a deal was paid for. */
  deal?: number;
  financing?: number;
}

export interface StreetState {
  price: number;
  /** Mean-reverting log sentiment around fundamental value. */
  sentiment: number;
  /** What big moves have added to the P/E or taken off it (log), wearing off slowly. */
  rerate?: number;
  /** Market-wide log multiple shock (shared by everyone in the same world). */
  marketFactor: number;
  /** Smoothed regime-driven base EV/EBITDA multiple. */
  baseMultiple: number;
  credibility: number; // 0..1
  /** EWMA of recent EPS surprises (sandbagging detector). */
  avgSurprise: number;
  /**
   * EWMA of how far actual EPS beat your own guidance: the beat the Street has learned to expect, so it
   * reads a guide against a bar that low (default 0.03 before any history).
   */
  guideBeat?: number;
  /**
   * EWMA of the cushion you actually guide with (guide = plan x (1 - cushion)): your habit. A guide at
   * your habit reads as a hold (default 0.036, the usual cushion).
   */
  cushion?: number;
  /** Street's expected long-run growth (historical trend + pipeline credit). */
  expectedGrowth: number;
  /** Part of expectedGrowth that is credit for the visible R&D pipeline. */
  pipelineCredit: number;
  /** Leverage the Street prices: the worst recent leverage, forgiven slowly. */
  pricedLeverage: number;
  lastConsensus: number;
  lastGuidance: number;
  /** Guidance for the coming quarter, issued at the last earnings call (undefined before the first call). */
  nextGuidance?: number;
  /** What the Street expected of the coming quarter before that guide, and the guide's change against it. */
  nextView?: number;
  nextChange?: number;
  /** Announced program spend ($M) the coming quarter's guidance already includes. */
  guidedInvestment?: number;
  /** Announced strategic-program spend last quarter ($M), which analysts model explicitly. */
  lastInvestment?: number;
  lastSurprise: number;
  evMultiple: number;
  fairValuePerShare: number;
  /** Inputs of the last valuation (the baseline for explaining the next move). */
  valuation: ValuationInputs;
  /** The sum of the parts behind the last valuation. */
  parts: PartValue[];
}

/** A bond: fixed rate until it comes due. */
export interface Bond {
  /** $M. */
  amount: number;
  /** Annual rate, fixed. */
  rate: number;
  /** Quarter (0-based) in which it comes due. */
  due: number;
}

export interface CompanyState {
  /** A look ahead: skip the notes on why volume moved, which nothing in a forecast reads and no number depends on. Never saved. */
  plain?: true;
  config: CompanyConfig;
  /** How many of today's shares one share from before its stock splits became (game/splits.ts). For display only: every number here counts the shares from before. */
  split?: number;
  quarter: number; // number of quarters completed
  regime: MacroRegime;
  /** How long the phase has lasted and how deep a recession is (engine/macro.ts `Economy`). Missing in old saves. */
  regimeAge?: number;
  slump?: number;
  /** The phase the game opened in. Missing in old saves. */
  startRegime?: MacroRegime;
  riskFreeRate: number;
  units: BusinessUnitState[];
  balance: BalanceSheet;
  sharesOutstanding: number;
  dividendPerShare: number;
  /** Cumulative effect on average shares of buybacks and of employee grants (for the share-count bar). */
  sharesBought?: number;
  sharesIssued?: number;
  street: StreetState;
  /** Street-visible trailing results, newest last (seeded with a synthetic prior year). */
  trailing: TrailingPoint[];
  /** Units of stock held by a buy-and-hold investor who started with 1 share (dividends reinvested). */
  tsrUnits: number;
  initialPrice: number;
  /** Overhead left behind by businesses sold or spun off ($M a year), until it is cut. */
  stranded?: number;
  /** What the Street takes off the company for doing a bit of everything, as a share of its value (0.05 = 5%). */
  sprawl?: number;
  /** A unit with part of its stock sold to the public. */
  minority?: { unitId: string; share: number };
  /** Everything bought, left, listed or split so far, oldest first (restate.ts). */
  changes?: PortfolioChange[];
  /** Fixed-rate bonds, part of `balance.debt`; the rest is bank loans at the floating rate. Absent: all of it floats. */
  bonds?: Bond[];
}

/** How much of the year-over-year EPS growth the Street treats as financial engineering. */
export interface EpsQuality {
  /** Adjusted EPS growth over the same quarter last year. */
  growth: number;
  /** The part of it from share count, tax and one-off items. */
  financial: number;
  /** Their share of the growth, 0..1 (0 when EPS didn't grow). */
  share: number;
  /** Growth the Street won't pay for (0 when enough of it is operating). */
  discounted: number;
}

/** What moved credibility: the fade from the top, the EPS result, last quarter's guide, each company event, what management did (extras) and the call. */
export interface CredibilityPart {
  cause: 'fade' | 'result' | 'guide' | 'event' | 'extras' | 'call';
  /** For `event`. */
  kind?: EventKind;
  v: number;
}

export interface QuarterRecord {
  quarter: number;
  regime: MacroRegime;
  income: IncomeStatement;
  cashFlow: CashFlowStatement;
  balance: BalanceSheet;
  sharesOutstanding: number;
  price: number;
  priceReturn: number;
  totalReturn: number;
  guidance: number;
  consensus: number;
  surprise: number;
  /** Guidance for next quarter, issued on this quarter's call. */
  nextGuidance: number;
  /** The Street's view of next quarter going into the call (its run-rate model less your usual beat). */
  preCallView: number;
  /** Next quarter's guide vs the pre-call view (+0.03 = a 3% raise). */
  guideChange: number;
  /** How the guide for this quarter turned out, if it was a raise or a cut, and what that did to credibility. */
  guideCall?: GuideCall;
  guideCallCredibility?: number;
  /** The change in credibility by cause: adds up exactly to `credibility - credibilityBefore`. */
  credibilityParts?: CredibilityPart[];
  /** On a miss: the share of it that was yours, not the sector's (1 when the rivals did fine or are unknown). */
  missShare?: number;
  /** Credibility before this quarter. */
  credibilityBefore: number;
  netDebtToEbitda: number;
  evMultiple: number;
  credibility: number;
  /** New shares sold for cash this quarter (millions). */
  sharesSold?: number;
  /** Buyback actually executed after engine caps. */
  buybackExecuted: number;
  fairValuePerShare: number;
  expectedGrowth: number;
  dividendPerShare: number;
  /** Revenue-weighted organizational health (hidden from the Street). */
  health: number;
  /** Leading indicator: orders taken this quarter (next-quarter revenue run-rate). */
  bookings: number;
  bookToBill: number;
  /** Leading indicator: risk-adjusted value of R&D programs in development. */
  pipelineValue: number;
  events: CompanyEvent[];
  /** Valuation inputs before and after this quarter, for "What moved the stock". */
  valuationBefore: ValuationInputs;
  valuation: ValuationInputs;
  sentimentBefore: number;
  sentimentMove: SentimentMove;
  /** Log price move before the soft cap (the cap scales every cause alike). */
  rawLogMove: number;
  /** Adjusted EPS over the last four quarters, before and after this one (the E in the P/E). */
  ttmEpsBefore: number;
  ttmEps: number;
  /** The same two sums, restated for businesses bought or left (missing when nothing was). */
  ttmEpsRestated?: [before: number, after: number];
  /** What was bought, left, listed or split this quarter. */
  changes?: PortfolioChange[];
  /** A deal or an exit this quarter, as the Street took it in, and the spun-off stock handed to holders ($ a share). */
  portfolio?: PortfolioStep[];
  spinValue?: number;
  /** The quarter's results for the growth bridges, and how the Street read the quality of its EPS growth. */
  point: PeriodPoint;
  quality: EpsQuality;
}

export interface UnitDecision {
  /** R&D as a multiple of the unit's baseline R&D ratio. */
  rdMultiplier: number;
  /** Capex as a multiple of the unit's baseline capex ratio. */
  capexMultiplier: number;
  /** Fast lever: list-price change this quarter (0.03 = +3%). Default 0. */
  priceChange?: number;
  /** Fast lever: sales-force spend as a multiple of baseline. Default 1. */
  salesMultiplier?: number;
}

export interface Decisions {
  units: Record<string, UnitDecision>;
  /** 0..1: fraction of each BU's SG&A "fat" (above its floor) to cut this quarter. */
  costCutProgram: number;
  /** $ of stock to repurchase this quarter (engine caps it). */
  buyback: number;
  /** New shares sold for cash this quarter ($M raised), at the opening price less `discount` (fees and what buyers want off). */
  stockSale?: { amount: number; discount: number };
  /** Net debt / EBITDA above which buybacks stop, in place of the usual covenant: your target rating's line. */
  buybackCeiling?: number;
  /** $ of new debt (positive) or repayment (negative). */
  debtChange: number;
  /** Quarterly dividend per share. */
  dividendPerShare: number;
  /**
   * Guidance shading: guidance = management's no-surprise forecast x (1 - sandbag). Used for next
   * quarter's guide on this quarter's call (unless `call` says otherwise), and for this quarter's guide
   * when no call has issued one yet (the first quarter).
   */
  guidanceSandbag: number;
  /** One-off effects from situational decisions (the game's event cards). Bots leave this out. */
  extras?: DecisionExtras;
  /** The earnings call at the end of the quarter. Default: guide next quarter at `guidanceSandbag`, no Q&A. */
  call?: CallInput;
  /** Recurring effects of the workforce (M3): payroll vs the baseline cost structure, equity grants. */
  workforce?: WorkforceInput;
}

/**
 * The workforce's effect on one quarter (game/workforce.ts). The baseline cost structure (COGS, SG&A
 * and R&D ratios) already pays a fully staffed company at market pay; these are the differences.
 * Recurring, so management's forecast for next quarter carries them forward.
 */
export interface WorkforceInput {
  /** Payroll, bonus, recruiting and training above (+) or below (-) baseline in SG&A ($M). */
  opex?: number;
  /** Plant payroll above (+) or below (-) baseline in cost of goods ($M). */
  cogs?: number;
  /** Stock-based compensation expense ($M): in SG&A and adjusted EPS, non-cash, credited to paid-in capital. */
  sbc?: number;
  /** New shares issued as grants vest (millions). */
  sharesIssued?: number;
  /** Gross-margin level effect this quarter (0.003 = +0.3 pt): plant productivity. Not persisted. */
  grossMargin?: number;
  /** R&D productivity (1 = baseline): scales how much capability and pipeline each R&D dollar buys. */
  rdEfficiency?: number;
  /** Severance ($M): a restructuring charge, excluded from adjusted EPS. Not carried forward. */
  severance?: number;
}

/** What management does on the earnings call that closes the quarter. */
export interface CallInput {
  /** Shading of next quarter's guidance vs management's own forecast (0.03 = 3% below; negative = stretch). */
  sandbag: number;
  /** Log move in the stock from the call itself (tone and answers). */
  sentiment?: number;
  /** Change in credibility from the call (tone and answers). */
  credibility?: number;
}

/** The shocks that move volume, now or later. */
export type VolumeKey = 'volume' | 'tempVolume' | 'shareLoss' | 'trend';

/** Changes to one business unit at the start of the quarter. */
export interface UnitShock {
  /** Permanent volume change now (0.03 = +3%). */
  volume?: number;
  /** Volume lost now that comes back over the next year (outages, strikes, recalls). */
  tempVolume?: number;
  /** Share still to be lost (+) or won (-) over the next quarters, as a share of volume. */
  shareLoss?: number;
  /** Gross-margin change (0.005 = +0.5 pt); fades with the unit's margin drift. */
  margin?: number;
  /** Lasting gross-margin change: a structural gain that doesn't fade. */
  marginGain?: number;
  /** The causes of `margin` and `marginGain`, by name: they add up to them. Only for explaining, never for the numbers. */
  marginBy?: Record<string, [drift: number, gain: number]>;
  /** The causes of `volume`, `tempVolume`, `shareLoss` and `trend`, by name. Only for explaining, never for the numbers. */
  volumeBy?: Record<string, Partial<Record<VolumeKey, number>>>;
  /** Lasting SG&A ratio change (-0.004 = 0.4 pt of revenue saved for good). */
  sgaGain?: number;
  /** Organizational health change. */
  health?: number;
  /** Annual growth change (secular drift). */
  trend?: number;
  /** Share of the R&D pipeline added (+) or lost (-). */
  pipeline?: number;
  /** SG&A ratio change (-0.004 = 0.4 pt of revenue saved); creeps back like any cost cut. */
  sga?: number;
}

/** A whole business bought and folded into a unit. The price is cash + debt + stock. */
export interface DealOrder {
  unitId: string;
  /** The company bought. */
  name?: string;
  /** Kept as a unit of its own, described here (`unitId` is its id). Missing: it joins a unit you have. */
  unit?: BusinessUnitConfig;
  annualRevenue: number;
  /** EBITDA margin the seller showed: what the Street models. */
  margin: number;
  /** Its growth a year against the unit it joins. */
  growth?: number;
  /** $M each. */
  cash: number;
  debt: number;
  stock: number;
  /** New shares handed over for the stock part (millions). */
  shares: number;
  /** The debt as a bond at this rate (absent: a bank loan). */
  bond?: { rate: number; quarters: number };
}

/** A unit leaving the company, or part-listed. */
/** One unit becomes two. Nothing changes hands. */
export interface SplitOrder {
  unitId: string;
  /** The new unit, and the share of the old one's sales it takes. */
  two: BusinessUnitConfig;
  share: number;
  /** What is left: what changes in its description. */
  one: Partial<BusinessUnitConfig>;
}
export interface ExitOrder {
  unitId: string;
  route: 'sell' | 'spin' | 'ipo';
  /** Cash in, after fees and before tax ($M): a sale or an IPO. */
  proceeds: number;
  /** Overhead a year that stays behind ($M). */
  stranded?: number;
  /** Spin-off: debt that goes with it ($M), and what its stock is worth for each of your shares ($). */
  debt?: number;
  value?: number;
  /** IPO: the share of the unit sold. */
  share?: number;
}

export interface DecisionExtras {
  /** Gross margin each unit is known to lose every quarter (already in `units`), so next quarter's plan allows for it. */
  pressure?: Record<string, number>;
  /** One-off operating cost this quarter, inside adjusted EPS ($M; negative = one-off income). */
  opex?: number;
  /** One-off charge excluded from adjusted EPS, accrued and paid out like a legal reserve ($M). */
  charge?: number;
  /** The parts of `charge` that come from deals and exits. */
  dealCharges?: DealCharges;
  /** Extra capital spending this quarter ($M). */
  capex?: number;
  /** Businesses bought this quarter, paid in cash (borrow separately via debtChange). */
  acquisitions?: { unitId: string; price: number; annualRevenue: number }[];
  /** Whole businesses bought this quarter (closing as it opens), with their own way of paying. */
  deals?: DealOrder[];
  /** Units sold, spun off or part-listed this quarter. */
  exits?: ExitOrder[];
  /** New units opened this quarter. */
  launches?: LaunchOrder[];
  /** Units split in two this quarter. */
  splits?: SplitOrder[];
  /** Announced new businesses still in development: what they would be worth to the Street at full credibility ($M). */
  ventures?: number;
  /** The Street's discount for doing a bit of everything, from now on. */
  sprawl?: number;
  /** Overhead left behind by earlier exits that is cut now ($M a year). */
  strandedCut?: number;
  /** Savings from deals still to come ($M a year). */
  promised?: number;
  /** Lenders give up debt ($M) for new shares (millions). No cash changes hands. */
  swap?: { debt: number; shares: number };
  /** Log move in the stock on the announcement: of a deal or an exit, and of how a deal is paid for. */
  reaction?: { deal?: number; financing?: number };
  /** Goodwill written off on a deal that went wrong ($M; excluded from adjusted EPS, no cash). */
  impairment?: number;
  units?: Record<string, UnitShock>;
  /** Log move in the stock from news beyond the numbers. */
  sentiment?: number;
  /** Log move in the stock from executive departures and hires (M4: its own line in "What moved the stock"). */
  exec?: number;
  /** Change in the Street's trust in management. */
  credibility?: number;
  /**
   * Spend on announced strategic programs ($M, inside adjusted EPS). The Street treats part of it
   * as investment, like R&D above baseline (more so when it trusts management).
   */
  investment?: number;
  /** What replaces the bonds that come due this quarter: a new bond (default) or a bank loan, less what is repaid ($M, also in debtChange). */
  refinance?: { to: 'bond' | 'loan'; repay?: number; /** New bonds on top ($M, also in debtChange). */ issue?: number };
  /** Change in this quarter's effective tax rate (-0.03 = 3 points lower). */
  taxRate?: number;
  /**
   * Growth (a year) each unit's announced strategy should still add or cost, before it shows in results.
   * The Street marks a run-down unit down at once; it pays for promised growth only partly.
   */
  outlook?: Record<string, number>;
  /** Investor Day turns on the multiple from now on (kept until it is set again). */
  investorDay?: number;
  /** Working-capital days taken out (half from receivables, half from inventory) while it is passed. */
  wcDays?: number;
}

/** All randomness for one quarter, pre-drawn so every strategy faces the same world. */
export interface QuarterShocks {
  regimeDraw: number; // uniform
  unitRevenue: number[]; // standard normals, one per BU
  /** The part of `unitRevenue` that came from named causes, as shares of volume, one per BU. Only for explaining. */
  unitRevenueBy?: Record<string, number>[];
  pipelineLuck: number[]; // standard normals, used in Q1 of each year
  unitTrend: number[]; // standard normals, used in Q1 of each year
  unitMargin: number[]; // standard normals, used in Q1 of each year
  execution: number; // standard normal: how well this quarter's programs execute
  /** Rare events: one uniform per event type (event fires when draw < its probability). */
  litigationDraw: number;
  recallDraw: number;
  failureDraw: number;
  eventUnitDraw: number; // uniform: which unit is hit
  eventSeverity: number; // standard normal
  sentiment: number; // standard normal (company-specific)
  market: number; // standard normal (market-wide)
  tax: number; // standard normal: discrete tax items
}
