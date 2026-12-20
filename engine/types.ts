/** All money is in $ millions. Rates are annual decimals unless noted. One step = one quarter. */

export type MacroRegime = 'expansion' | 'late' | 'recession' | 'recovery';

/** Static configuration of a business unit (from /data). */
export interface BusinessUnitConfig {
  id: string;
  name: string;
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
}

/** Engine tuning knobs. Kept in one place so balance passes are easy. */
export interface EngineParams {
  quarterlyDepreciationRate: number;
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
  // Capacity
  capacityMarginPenalty: number; // gross margin lost per unit of capacity shortfall
  // Finance
  baseSpread: number;
  maxLeverageForBuybacks: number; // net debt / EBITDA covenant on buybacks
  cashYieldDiscount: number; // cash earns risk-free minus this
}

export interface StreetParams {
  /** EV / NTM EBITDA multiple by regime. */
  regimeMultiple: Record<MacroRegime, number>;
  multipleGrowthSlope: number; // multiple turns per 1.00 of expected growth
  referenceGrowth: number;
  leveragePenaltyStart: number;
  leveragePenaltySlope: number; // multiple turns lost per turn of leverage above start
  distressStart: number;
  distressSlope: number;
  /** Leverage penalties are multiplied by this in a recession (credit fear). */
  recessionLeverageMultiplier: number;
  idleCashHaircut: number; // value lost on cash above operating needs
  rdAddBackWeight: number; // share of above-baseline R&D the Street treats as investment (x credibility)
  multipleSmoothing: number; // per-quarter weight of the regime multiple (market anticipates slowly)
  minMultiple: number;
  maxMultiple: number;
  pipelineCreditWeight: number; // share of R&D-implied growth the Street prices (x credibility)
  surpriseSensitivity: number; // log-return per unit EPS surprise
  surpriseClip: number;
  sentimentPersistence: number;
  idioVol: number; // quarterly idiosyncratic sentiment s.d.
  marketVol: number; // quarterly market-wide multiple s.d. (log)
  marketPersistence: number;
  sandbagTolerance: number; // average beat above which the Street discounts the multiple
  sandbagPenalty: number; // multiple turns per unit of average beat above tolerance
}

export interface BusinessUnitState {
  id: string;
  name: string;
  quarterlyRevenue: number;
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
}

export interface TrailingPoint {
  revenue: number;
  adjEps: number;
  adjEbitda: number;
}

export interface BalanceSheet {
  cash: number;
  receivables: number;
  inventory: number;
  ppe: number;
  goodwill: number;
  totalAssets: number;
  payables: number;
  restructuringReserve: number;
  debt: number;
  totalLiabilities: number;
  paidInCapital: number;
  retainedEarnings: number;
  treasuryStock: number; // negative number
  totalEquity: number;
}

export interface IncomeStatement {
  revenue: number;
  cogs: number;
  grossProfit: number;
  rd: number;
  sga: number;
  restructuring: number;
  depreciation: number;
  ebit: number;
  interestExpense: number;
  interestIncome: number;
  pretaxIncome: number;
  tax: number;
  netIncome: number;
  avgShares: number;
  eps: number;
  /** EPS excluding restructuring (what the Street models). */
  adjustedEps: number;
  adjustedEbitda: number;
  byUnit: { id: string; revenue: number; ebit: number }[];
}

export interface CashFlowStatement {
  netIncome: number;
  depreciation: number;
  changeReceivables: number; // cash effect (negative when AR grows)
  changeInventory: number;
  changePayables: number;
  changeRestructuringReserve: number;
  cashFromOperations: number;
  capex: number; // negative
  cashFromInvesting: number;
  debtIssued: number;
  debtRepaid: number; // negative
  buybacks: number; // negative
  dividends: number; // negative
  cashFromFinancing: number;
  netChangeInCash: number;
  beginningCash: number;
  endingCash: number;
}

export interface StreetState {
  price: number;
  /** Mean-reverting log sentiment around fundamental value. */
  sentiment: number;
  /** Market-wide log multiple shock (shared by everyone in the same world). */
  marketFactor: number;
  /** Smoothed regime-driven base EV/EBITDA multiple. */
  baseMultiple: number;
  credibility: number; // 0..1
  /** EWMA of recent EPS surprises (sandbagging detector). */
  avgSurprise: number;
  /** Street's expected long-run growth (historical trend + pipeline credit). */
  expectedGrowth: number;
  /** Part of expectedGrowth that is credit for the visible R&D pipeline. */
  pipelineCredit: number;
  lastConsensus: number;
  lastGuidance: number;
  lastSurprise: number;
  evMultiple: number;
  fairValuePerShare: number;
}

export interface CompanyState {
  config: CompanyConfig;
  quarter: number; // number of quarters completed
  regime: MacroRegime;
  riskFreeRate: number;
  units: BusinessUnitState[];
  balance: BalanceSheet;
  sharesOutstanding: number;
  dividendPerShare: number;
  street: StreetState;
  /** Street-visible trailing results, newest last (seeded with a synthetic prior year). */
  trailing: TrailingPoint[];
  /** Units of stock held by a buy-and-hold investor who started with 1 share (dividends reinvested). */
  tsrUnits: number;
  initialPrice: number;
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
  netDebtToEbitda: number;
  evMultiple: number;
  credibility: number;
  /** Buyback actually executed after engine caps. */
  buybackExecuted: number;
  fairValuePerShare: number;
  expectedGrowth: number;
  dividendPerShare: number;
  /** Revenue-weighted organizational health (hidden from the Street). */
  health: number;
}

export interface UnitDecision {
  /** R&D as a multiple of the unit's baseline R&D ratio. */
  rdMultiplier: number;
  /** Capex as a multiple of the unit's baseline capex ratio. */
  capexMultiplier: number;
}

export interface Decisions {
  units: Record<string, UnitDecision>;
  /** 0..1: fraction of each BU's SG&A "fat" (above its floor) to cut this quarter. */
  costCutProgram: number;
  /** $ of stock to repurchase this quarter (engine caps it). */
  buyback: number;
  /** $ of new debt (positive) or repayment (negative). */
  debtChange: number;
  /** Quarterly dividend per share. */
  dividendPerShare: number;
  /** Guidance issued = internal forecast x (1 - sandbag). */
  guidanceSandbag: number;
}

/** All randomness for one quarter, pre-drawn so every strategy faces the same world. */
export interface QuarterShocks {
  regimeDraw: number; // uniform
  unitRevenue: number[]; // standard normals, one per BU
  pipelineLuck: number[]; // standard normals, used in Q1 of each year
  unitTrend: number[]; // standard normals, used in Q1 of each year
  unitMargin: number[]; // standard normals, used in Q1 of each year
  execution: number; // standard normal: how well this quarter's programs execute
  sentiment: number; // standard normal (company-specific)
  market: number; // standard normal (market-wide)
}
