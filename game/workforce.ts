/**
 * Workforce, morale and retention (design doc §6, milestone M3). No individual employees: seven
 * divisions, each with headcount, morale and talent quality, plus one company morale score.
 *
 * The engine's cost structure (COGS, SG&A and R&D ratios) already pays a fully staffed company at
 * market pay, with normal attrition and the usual equity grants. This module works out the
 * differences each quarter (payroll above or below plan, recruiting, bonuses, culture spend, grants)
 * and the productivity of the people (staffing, talent, morale, systems), and hands them to the
 * engine as `Decisions.workforce` plus unit growth shocks. Deterministic: no random draws.
 *
 * Sales and R&D headcount are the engine's sales and R&D spend (the autopilot's standing orders):
 * the plan sets those, and this module adds what talent and morale do to their productivity.
 */
import { stockMorale, stockRecruiting } from './stock';
import { Rng } from '../engine/rng';
import { industrialCompany as COMPANY } from '../data/industrial';
import { clamp } from '../engine/metrics';
import type { CompanyState, MacroRegime, UnitShock, WorkforceInput } from '../engine/types';
import { NEUTRAL_EFFECTS, type ExecEffects } from './execs';

export type DivId = 'sales' | 'support' | 'rnd' | 'ops' | 'it' | 'marketing' | 'ga';

export interface DivisionDef {
  id: DivId;
  name: string;
  short: string;
  drives: string;
  /** Headcount at the start, at full staffing. Revenue per employee ≈ $470K (BENCHMARKS.md: $450K [300–750]). */
  base: number;
  /** Fully loaded annual cost per head ($K). */
  cost: number;
  /** Voluntary attrition a year at normal morale and market pay (research §2: ~12% blended). */
  attrition: number;
  /** Cost to replace one leaver, as a share of a year's pay (research §2: ~40% frontline, ~80% engineers). */
  replace: number;
  /** How much equity matters to retention here (0..1). */
  equity: number;
}

export const DIVISIONS: DivisionDef[] = [
  { id: 'sales', name: 'Sales', short: 'Sales', drives: 'Revenue growth, share', base: 2400, cost: 160, attrition: 0.14, replace: 0.8, equity: 0.6 },
  { id: 'support', name: 'Customer support', short: 'Support', drives: 'Churn, pricing power', base: 1300, cost: 90, attrition: 0.15, replace: 0.4, equity: 0.3 },
  { id: 'rnd', name: 'R&D / engineering', short: 'R&D', drives: 'Pipeline, new products', base: 2000, cost: 170, attrition: 0.09, replace: 0.8, equity: 1 },
  { id: 'ops', name: 'Manufacturing / ops', short: 'Ops', drives: 'Gross margin, quality', base: 13000, cost: 85, attrition: 0.13, replace: 0.4, equity: 0.15 },
  { id: 'it', name: 'IT', short: 'IT', drives: 'Productivity everywhere, cyber risk', base: 650, cost: 150, attrition: 0.11, replace: 0.8, equity: 0.7 },
  { id: 'marketing', name: 'Marketing', short: 'Marketing', drives: 'Demand, brand', base: 550, cost: 140, attrition: 0.12, replace: 0.8, equity: 0.5 },
  { id: 'ga', name: 'G&A (finance, HR, legal)', short: 'G&A', drives: 'Controls, recruiting', base: 1500, cost: 130, attrition: 0.09, replace: 0.8, equity: 0.5 },
];
export const DIV_IDS = DIVISIONS.map((d) => d.id);
export const divDef = (id: DivId) => DIVISIONS.find((d) => d.id === id)!;

/** Merit raises the market pays, by phase of the cycle (research §2: 3.5% normal, 1.3% recession trough). */
export const MARKET_RAISE: Record<MacroRegime, number> = { expansion: 0.038, late: 0.04, recession: 0.015, recovery: 0.028 };
/** How hot the labor market runs: attrition multiplier. */
const LABOR_MARKET: Record<MacroRegime, number> = { expansion: 1.1, late: 1.15, recession: 0.7, recovery: 0.9 };

/** Industrial SBC is about 0.9% of revenue and gross dilution about 0.8% a year (BENCHMARKS.md, research §3). */
export const SBC_BENCHMARK = 0.009;
export const DILUTION_BENCHMARK = 0.008;
/** Grants vest evenly over 12 quarters. */
export const VEST_QUARTERS = 12;
/**
 * Shares per $ of grant value, relative to the share price (a mix of options and RSUs: options carry
 * less value per share). Calibrated so the standard 0.9%-of-revenue grant dilutes about 0.8% a year
 * at the starting valuation.
 */
export const SHARES_PER_VALUE = 1.75;
/** Target bonus as a share of payroll (paid at 100% of target in the baseline cost structure). */
export const TARGET_BONUS = 0.05;
/** Culture and training spend a year at standard, as a share of revenue (in the baseline). */
export const CULTURE_SPEND = 0.004;

export const RAISE_STEPS = [0, 0.01, 0.02, 0.03, 0.035, 0.04, 0.05, 0.06, 0.07];
export const BONUS_STEPS = [0.5, 0.75, 1, 1.25, 1.5];
export const EQUITY_STEPS = [0, 0.005, 0.009, 0.015, 0.025];
export const CULTURE_STEPS = [-1, 0, 1] as const;
export const CULTURE_LABEL: Record<number, string> = { [-1]: 'Lean', 0: 'Standard', 1: 'Invest' };
/** Staffing targets a plan can set, as a share of what the business needs. */
export const STAFF_MIN = 0.7;
export const STAFF_MAX = 1.3;

/** The annual plan (design doc §6.3): set each first quarter. */
export interface AnnualPlan {
  /** Staffing target per division, as a share of need (1 = fully staffed). */
  staffing: Record<DivId, number>;
  /** Merit raise this year. */
  raise: number;
  /** Bonus pool as a share of target (1 = 100%). */
  bonus: number;
  /** New equity grants this year, as a share of revenue. */
  equity: number;
  /** A refresh grant on top: restores the retention value of underwater grants (more SBC, more dilution). */
  refresh: boolean;
  /** Culture and training: −1 lean, 0 standard, +1 invest. */
  culture: number;
}

export interface Grant {
  /** Quarter granted (0-based; negative = before the tenure). */
  quarter: number;
  /** Grant-date value ($M): expensed evenly over the vesting period. */
  value: number;
  /** Share price at grant (the strike, for the option part). */
  strike: number;
  /** Shares it will issue in all (millions). */
  shares: number;
  refresh?: boolean;
}

export interface DivisionState {
  /** Headcount at the end of the last quarter. */
  headcount: number;
  /** Talent quality vs the market (1 = average for an industrial; 0.6–1.25). */
  quality: number;
  /** Where this division's talent settles when pay, culture and recruiting are average (1 if unset). */
  base?: number;
  /** Division morale relative to the company's (points). */
  mod: number;
  /** Attrition last quarter, annualized. */
  attrition: number;
  /** Headcount the business needed last quarter (growth hiring is part of the baseline). */
  needLast?: number;
}

export interface Workforce {
  divisions: Record<DivId, DivisionState>;
  /** Company morale, 0–100. */
  morale: number;
  /** Pay vs the market (1 = at market). */
  payIndex: number;
  /** Layoffs still on people's minds (morale points, fading). */
  layoffMemory: number;
  /** IT systems health (1 = current): runs down slowly when IT is cut. */
  systems: number;
  /** Control quality (1 = sound): runs down slowly when G&A is cut. */
  controls: number;
  /** The plan in force this year. */
  plan: AnnualPlan;
  grants: Grant[];
  /** Morale points added by one-off events this quarter (cards, results), for the record. */
  lastShock: number;
  /** Volume level the sales, support and marketing teams' productivity has added so far (1 = none). */
  volumeLevel?: number;
}

/** What the workforce did in a quarter (for the scoreboard and the recap). */
export interface WorkforceStats {
  quarter: number;
  morale: number;
  /** Headcount-weighted attrition, annualized. */
  attrition: number;
  headcount: number;
  /** Headcount-weighted staffing vs need. */
  staffing: number;
  quality: number;
  sbc: number;
  /** Shares issued this quarter (millions). */
  sharesIssued: number;
  /** Share of unvested grant value that is underwater. */
  underwater: number;
  /** Retention value of unvested equity vs a normal year's (1 = normal). */
  equityHold: number;
  payIndex: number;
  systems: number;
  controls: number;
  /** Payroll and people costs vs the baseline cost structure ($M this quarter, cash). */
  costDelta: number;
  layoffs: number;
  hires: number;
  leavers: number;
}

/** Morale effects of this quarter's choices and news, collected while resolving cards. */
export interface WorkforceFx {
  /** Company morale points now. */
  morale?: number;
  /** Division morale points now. */
  div?: Partial<Record<DivId, number>>;
  /** Pay vs market change (0.01 = 1% raise on top of the plan). */
  pay?: number;
  /** Talent quality change by division. */
  quality?: Partial<Record<DivId, number>>;
  /** Off-cycle grant ($M of grant value at today's price). */
  grant?: number;
  /** Systems or controls change. */
  systems?: number;
  controls?: number;
}

// ------------------------------------------------------------------ helpers

const startVolume = COMPANY.units.reduce((a, u) => a + u.annualRevenue / 4, 0);
const volumeOf = (state: CompanyState) => state.units.reduce((a, u) => a + u.volume, 0);
const revenueOf = (state: CompanyState) => state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);

/** Headcount the business needs now, at full staffing (scales with volume, not price). */
export function need(state: CompanyState, id: DivId): number {
  return divDef(id).base * (volumeOf(state) / startVolume);
}

/** Staffing productivity: diminishing returns both ways (under-staffing hurts more and more; over-staffing adds less and less). */
export function staffCurve(s: number): number {
  const k = 2.2;
  return (1 - Math.exp(-k * Math.max(0, s))) / (1 - Math.exp(-k));
}

/** Sales and R&D staffing: the engine's sales and R&D spend vs baseline, revenue-weighted. */
export function policyStaffing(state: CompanyState, policy: { sales: Record<string, number>; rd: Record<string, number> }, id: 'sales' | 'rnd'): number {
  const rev = revenueOf(state);
  const m = id === 'sales' ? policy.sales : policy.rd;
  return state.units.reduce((a, u) => a + (m[u.id] ?? 1) * u.quarterlyRevenue, 0) / Math.max(1, rev);
}

const moraleFactor = (m: number) => clamp(1 + 0.004 * (m - 65), 0.85, 1.1);
const itFactor = (systems: number) => 0.7 + 0.3 * systems;

/** Retention power of a grant at today's price, per $ of unvested value: underwater grants hold little. */
export function holdWeight(price: number, strike: number): number {
  // Half restricted stock (keeps most of its value), half options (worthless once well underwater).
  return 0.45 + 0.55 * clamp((price / strike - 0.7) / 0.5, 0, 1.6);
}

function unvested(g: Grant, quarter: number): number {
  const age = quarter - g.quarter;
  return clamp((VEST_QUARTERS - age) / VEST_QUARTERS, 0, 1);
}

/** Unvested equity: its retention value vs a normal year's, and the share that is underwater. */
export function equityPosition(wf: Workforce, state: CompanyState, quarter: number): { hold: number; underwater: number; underwaterValue: number } {
  const price = state.street.price;
  let held = 0;
  let total = 0;
  let under = 0;
  for (const g of wf.grants) {
    const v = g.value * unvested(g, quarter);
    if (v <= 0) continue;
    total += v;
    held += v * holdWeight(price, g.strike);
    if (price < g.strike) under += v;
  }
  // A normal book: about 1.5 years of standard grants unvested, a little in the money.
  const normal = 1.5 * SBC_BENCHMARK * revenueOf(state) * 4 * holdWeight(1.1, 1);
  return { hold: normal > 0 ? held / normal : 1, underwater: total > 0 ? under / total : 0, underwaterValue: under };
}

/** The value of a refresh grant: enough to restore most of what the underwater grants were meant to hold. */
export function refreshValue(wf: Workforce, state: CompanyState, quarter: number): number {
  return 0.6 * equityPosition(wf, state, quarter).underwaterValue;
}

export function makeGrant(quarter: number, value: number, price: number, refresh = false): Grant {
  const g: Grant = { quarter, value, strike: price, shares: (value / price) * SHARES_PER_VALUE };
  if (refresh) g.refresh = true;
  return g;
}

// ------------------------------------------------------------------ the plan

/**
 * The CHRO's plan: what the autopilot runs, and what the planning screen opens on. `chro` is the
 * CHRO's competence (0–100; M4): a strong CHRO also fixes weak morale and trims the bonus when
 * morale has room; a weak one lets pay slip behind the market and misses an underwater grant book.
 */
export function defaultPlan(wf: Workforce | undefined, state: CompanyState, quarter: number, policy?: QuarterContext['policy'], chro = 60): AnnualPlan {
  const market = MARKET_RAISE[state.regime];
  const morale = wf?.morale ?? 65;
  // Catch pay up to market when it has fallen behind, and a little more when morale is weak.
  const behind = wf ? Math.max(0, 1 - wf.payIndex) : 0;
  const weak = chro < 45;
  const strong = chro >= 75;
  const raise = nearest(RAISE_STEPS, market + (weak ? -0.01 : behind) + (morale < 52 ? 0.01 : 0) + (strong && morale < 58 ? 0.01 : 0));
  const staffing = Object.fromEntries(DIV_IDS.map((id) => [id, 1])) as Record<DivId, number>;
  // Sales and R&D stay where the standing orders have them (the R&D bet, a bigger sales team).
  if (policy) for (const id of ['sales', 'rnd'] as const) staffing[id] = Math.round(policyStaffing(state, policy, id) * 100) / 100;
  const under = wf ? equityPosition(wf, state, quarter).underwater : 0;
  return {
    staffing,
    raise,
    bonus: strong && morale > 72 ? 0.75 : 1,
    equity: SBC_BENCHMARK,
    refresh: !weak && under > 0.5,
    culture: morale < (strong ? 58 : 50) && !weak ? 1 : 0,
  };
}

export function nearest(steps: readonly number[], x: number): number {
  return steps.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
}

/**
 * Why this year's people plan deserves your own look, or none: the CHRO's draft keeps teams at strength
 * and pay at market, which is right in an ordinary year. In an ordinary year it just runs.
 */
export function planNeeds(wf: Workforce, state: CompanyState, quarter: number, last?: WorkforceStats): string[] {
  const out: string[] = [];
  if (wf.morale < 58) out.push(`Morale is down to ${Math.round(wf.morale)}`);
  if (last && last.attrition > 0.155) out.push(`${Math.round(last.attrition * 100)}% of people are leaving a year`);
  const eq = equityPosition(wf, state, quarter);
  // Underwater grants only cost you people when they are already restless.
  if (eq.underwater > 0.4 && (wf.morale < 63 || (last && last.attrition > 0.155))) out.push(`${Math.round(eq.underwater * 100)}% of unvested grants are underwater`);
  if (wf.payIndex < 0.98) out.push(`Pay is ${((1 - wf.payIndex) * 100).toFixed(1)}% below market`);
  if (wf.systems < 0.85) out.push('IT systems are falling behind');
  if (wf.controls < 0.85) out.push('Finance controls are stretched');
  return out;
}

export function samePlan(a: AnnualPlan, b: AnnualPlan): boolean {
  return (
    DIV_IDS.every((id) => Math.abs(a.staffing[id] - b.staffing[id]) < 0.001) &&
    Math.abs(a.raise - b.raise) < 1e-6 &&
    Math.abs(a.bonus - b.bonus) < 1e-6 &&
    Math.abs(a.equity - b.equity) < 1e-6 &&
    a.refresh === b.refresh &&
    a.culture === b.culture
  );
}

/** The opening workforce: fully staffed at market pay, with three years of standard grants outstanding. */
/** How far apart the inherited divisions' talent runs (0.08 = up to 8 points either side of average). */
export const TALENT_SPREAD = 0.08;

/** Each division's inherited talent: strong and weak teams, average over the whole company. */
function inheritedTalent(state: CompanyState, seed: number): Record<DivId, number> {
  const rng = new Rng(seed * 3571 + 17);
  rng.next();
  const raw = DIVISIONS.map((d) => ({ id: d.id, x: TALENT_SPREAD * (2 * rng.next() - 1), hc: need(state, d.id) }));
  const mean = raw.reduce((a, r) => a + r.x * r.hc, 0) / raw.reduce((a, r) => a + r.hc, 0);
  return Object.fromEntries(raw.map((r) => [r.id, 1 + r.x - mean])) as Record<DivId, number>;
}

export function newWorkforce(state: CompanyState, seed?: number): Workforce {
  const talent = seed === undefined ? undefined : inheritedTalent(state, seed);
  const divisions = Object.fromEntries(
    DIVISIONS.map((d) => [d.id, { headcount: need(state, d.id), quality: talent?.[d.id] ?? 1, base: talent?.[d.id] ?? 1, mod: 0, attrition: d.attrition }]),
  ) as Record<DivId, DivisionState>;
  const annual = SBC_BENCHMARK * revenueOf(state) * 4;
  const price = state.street.price;
  // Granted at the start of each of the last three years, as the stock rose to today's price.
  const grants = [-4, -8].map((q, i) => makeGrant(q, annual * Math.pow(0.97, i + 1), price / Math.pow(1.06, i + 1)));
  const wf: Workforce = {
    divisions,
    morale: 65,
    payIndex: 1,
    layoffMemory: 0,
    systems: 1,
    controls: 1,
    plan: undefined as unknown as AnnualPlan,
    grants,
    lastShock: 0,
  };
  wf.plan = defaultPlan(wf, state, 0);
  return wf;
}

// ------------------------------------------------------------------ one quarter

export interface QuarterContext {
  state: CompanyState;
  /** 0-based quarter being played. */
  quarter: number;
  /** The engine's sales and R&D spend multiples (the plan sets them). */
  policy: { sales: Record<string, number>; rd: Record<string, number> };
  /** The plan to commit this quarter (first quarters only); otherwise the one in force runs on. */
  newPlan?: AnnualPlan;
  /** One-off morale effects from cards and headlines. */
  fx?: WorkforceFx;
  /** Organizational health shocks from cards this quarter (average across units): read as morale. */
  healthShock?: number;
  /** Cost-cut program this quarter (0..1): layoffs. */
  costCut?: number;
  /** Last quarter's EPS surprise, if any. */
  lastSurprise?: number;
  /** Share price change over the last 4 quarters. */
  stockYear?: number;
  /** That, half against the rivals: what recruits go by (stock.ts). */
  momentum?: number;
  /** Volume bought this quarter, as a share of volume (an acquisition's people come with it). */
  /** Below zero: the share of the business that left. */
  acquired?: number;
  /** Initiatives running, and milestones done or failed last quarter. */
  initiativesRunning?: number;
  initiativeNews?: number;
  /** What the executive team does this quarter (M4): demand, plant margins, R&D, recruiting, morale, pay. */
  exec?: ExecEffects;
}

export interface QuarterResult {
  wf: Workforce;
  input: WorkforceInput;
  /** Growth from sales, support and marketing productivity, as unit volume shocks. */
  units: Record<string, UnitShock>;
  stats: WorkforceStats;
}

/**
 * Step the workforce through one quarter, before the engine plays it: commit a new plan (raises,
 * grants, layoffs), move morale toward where pay, equity, culture, workload and results put it,
 * lose and hire people, update talent, systems and controls, and work out what it all does to costs
 * and productivity this quarter.
 */
export function workforceQuarter(wf0: Workforce, ctx: QuarterContext): QuarterResult {
  const { state, quarter } = ctx;
  const fx = ctx.fx ?? {};
  const ex = ctx.exec ?? NEUTRAL_EFFECTS;
  const regime = state.regime;
  const price = state.street.price;
  const revenue = revenueOf(state);
  const wf: Workforce = {
    ...wf0,
    divisions: Object.fromEntries(DIV_IDS.map((id) => [id, { ...wf0.divisions[id] }])) as Record<DivId, DivisionState>,
    grants: wf0.grants,
  };
  let shock = 0;
  let severance = 0;
  let layoffs = 0;

  // 1. A new plan: the year's raise lands, grants are made, layoffs happen at once.
  if (ctx.newPlan) {
    const plan = ctx.newPlan;
    wf.plan = plan;
    wf.payIndex *= (1 + plan.raise) / (1 + MARKET_RAISE[regime]);
    const grants = [...wf.grants.filter((g) => unvested(g, quarter) > 0)];
    if (plan.equity > 0) grants.push(makeGrant(quarter, plan.equity * revenue * 4, price));
    if (plan.refresh) {
      const v = refreshValue(wf, state, quarter);
      if (v > 0) grants.push(makeGrant(quarter, v, price, true));
    }
    wf.grants = grants;
  }
  if (fx.grant && fx.grant > 0) wf.grants = [...wf.grants, makeGrant(quarter, fx.grant, price, true)];
  if (fx.pay) wf.payIndex *= 1 + fx.pay;
  const plan = wf.plan;

  // 2. Staffing: sales and R&D follow the spend orders; the rest follow the plan, hiring at a pace.
  const eq = equityPosition(wf, state, quarter);
  const morale0 = wf.morale;
  const recruiting = clamp((0.7 + 0.3 * wf.controls + 0.006 * (morale0 - 65)) * ex.recruiting * stockRecruiting(ctx.momentum ?? 0), 0.45, 1.3);
  let hires = 0;
  let leavers = 0;
  let weighted = 0;
  let headcount = 0;
  let staffingW = 0;
  let qualityW = 0;
  const staffing: Record<DivId, number> = {} as Record<DivId, number>;
  const out: Record<DivId, number> = {} as Record<DivId, number>;
  let costDelta = 0;
  let cogsDelta = 0;
  for (const d of DIVISIONS) {
    const x = wf.divisions[d.id];
    const n = need(state, d.id);
    const m = clamp(wf.morale + x.mod, 0, 100);
    // Attrition: morale, pay vs market, the equity people would walk away from, and the job market.
    const eqFactor = clamp(1 - d.equity * 0.25 * (eq.hold - 1), 0.8, 1.3);
    const rate = clamp(d.attrition * Math.exp(-0.028 * (m - 65)) * Math.exp(-3 * (wf.payIndex - 1)) * eqFactor * LABOR_MARKET[regime] * ex.attrition, 0.02, 0.6);
    const left = (x.headcount * rate) / 4;
    let hc = x.headcount - left;
    let target: number;
    if (d.id === 'sales' || d.id === 'rnd') {
      target = n * policyStaffing(state, ctx.policy, d.id);
      // Spend orders move headcount at once (the engine ramps their productivity).
      if (target < hc) {
        const cut = hc - target;
        layoffs += cut;
        hc = target;
      } else hc = target;
    } else {
      target = n * plan.staffing[d.id];
      if (target < hc - 1) {
        const cut = hc - target;
        layoffs += cut;
        severance += cut * d.cost * 0.0003; // about 30% of a year's pay ($M)
        hc = target;
      } else {
        const room = Math.max(0, target - hc);
        const pace = x.headcount * 0.06 * recruiting;
        const h = Math.min(room, pace);
        hc += h;
        hires += h;
      }
    }
    if (d.id === 'sales' || d.id === 'rnd') hires += Math.max(0, hc - (x.headcount - left));
    leavers += left;
    // Layoffs in a division hit its own morale hardest.
    const cutShare = Math.max(0, (x.headcount - left - hc) / Math.max(1, x.headcount));
    // Talent: people learn and the culture develops them toward a level; attrition above normal takes
    // the experienced ones; new hires come in at what pay and the recruiting machine can attract.
    const qTarget = (x.base ?? 1) + 0.04 * plan.culture + 0.25 * (wf.payIndex - 1) + 0.1 * (recruiting - 1);
    const excess = Math.max(0, rate - d.attrition * LABOR_MARKET[regime]);
    let q = x.quality + 0.05 * (qTarget - x.quality) - 0.4 * (excess / 4) + (fx.quality?.[d.id] ?? 0);
    q = clamp(q, 0.6, 1.25);
    const s = hc / Math.max(1, n);
    staffing[d.id] = s;
    // Division morale: overwork when understaffed, a little slack when over, layoffs in the division.
    const overwork = -45 * Math.max(0, 1 - s) + 8 * Math.min(0.15, Math.max(0, s - 1));
    const mod = 0.65 * x.mod + 0.35 * overwork - 60 * cutShare + (fx.div?.[d.id] ?? 0);
    wf.divisions[d.id] = { headcount: hc, quality: q, base: x.base ?? 1, mod: clamp(mod, -40, 20), attrition: rate, needLast: n };

    // Costs vs the baseline cost structure: headcount vs need (plan divisions only), pay vs market,
    // bonus vs target, and recruiting beyond normal backfill.
    const pay = (d.cost / 1000) * wf.payIndex; // $M a year per head
    const recruitCost = (h: number) => (h * (d.cost / 1000) * d.replace) / recruiting;
    const normalBackfill = (n * d.attrition * LABOR_MARKET[regime]) / 4 + Math.max(0, n - (x.needLast ?? n));
    const hired = d.id === 'sales' || d.id === 'rnd' ? Math.max(0, hc - (x.headcount - left)) : Math.min(Math.max(0, target - (x.headcount - left)), x.headcount * 0.06 * recruiting);
    let delta = 0;
    if (d.id !== 'sales' && d.id !== 'rnd') delta += ((hc - n) * pay) / 4;
    delta += (n * (d.cost / 1000) * (wf.payIndex - 1)) / 4;
    delta += (hc * pay * TARGET_BONUS * (plan.bonus - 1)) / 4;
    delta += recruitCost(hired) - (normalBackfill * (d.cost / 1000) * d.replace);
    if (d.id === 'ops') cogsDelta += delta;
    else costDelta += delta;

    // Output: staffing (with diminishing returns), talent, morale and the tools they work with.
    const staffPart = d.id === 'sales' || d.id === 'rnd' ? 1 : staffCurve(s);
    // Gains above a normal team come slower than losses below one: a great team is only so much better.
    const raw = staffPart * q * moraleFactor(m) * itFactor(wf.systems);
    out[d.id] = raw > 1 ? 1 + 0.5 * (raw - 1) : raw;
    weighted += rate * hc;
    headcount += hc;
    staffingW += s * hc;
    qualityW += q * hc;
  }

  // 3. Culture and training spend vs standard.
  costDelta += (plan.culture * CULTURE_SPEND * revenue * (plan.culture > 0 ? 1 : 0.6)) ;

  // 4. Systems and controls run down slowly when IT and G&A are cut, and recover slowly.
  const itOut = staffCurve(staffing.it) * wf.divisions.it.quality;
  const gaOut = staffCurve(staffing.ga) * wf.divisions.ga.quality;
  wf.systems = clamp(wf.systems + 0.1 * (Math.pow(itOut, 3) - wf.systems) + (fx.systems ?? 0), 0.4, 1.15);
  wf.controls = clamp(wf.controls + 0.1 * (Math.pow(gaOut, 3) - wf.controls) + (fx.controls ?? 0), 0.4, 1.15);
  // Weak controls leak money: billing errors, procurement, compliance fixes.
  costDelta += Math.max(0, 1 - wf.controls) * 0.012 * revenue;

  // 5. Morale moves toward where everything puts it, plus this quarter's events.
  const stock = stockMorale(ctx.stockYear ?? 0);
  const workload = -1.5 * Math.max(0, (ctx.initiativesRunning ?? 0) - 2);
  const staffAvg = staffingW / Math.max(1, headcount);
  const target =
    65 +
    clamp(150 * (wf.payIndex - 1), -15, 12) +
    10 * (plan.bonus - 1) +
    clamp(5 * (eq.hold - 1), -4, 2) +
    5 * plan.culture +
    stock +
    workload -
    30 * Math.max(0, 1 - staffAvg) -
    wf.layoffMemory +
    (regime === 'recession' ? -3 : regime === 'expansion' ? 1 : 0);
  const totalLayoffShare = layoffs / Math.max(1, headcount + layoffs);
  wf.layoffMemory = 0.75 * wf.layoffMemory + 70 * totalLayoffShare + 20 * clamp(ctx.costCut ?? 0, 0, 1);
  const surprise = ctx.lastSurprise ?? 0;
  shock += surprise > 0.01 ? 0.5 : surprise < -0.01 ? -1 : 0;
  shock += 1.5 * (ctx.initiativeNews ?? 0);
  shock += 60 * (ctx.healthShock ?? 0);
  shock += fx.morale ?? 0;
  shock -= 50 * totalLayoffShare + 8 * clamp(ctx.costCut ?? 0, 0, 1);
  wf.morale = clamp(wf.morale + 0.35 * (target - wf.morale) + shock, 0, 100);
  wf.lastShock = shock;

  // An acquisition brings its own people, at its own talent level (a little below yours).
  const acq = Math.max(0, ctx.acquired ?? 0);
  if (acq > 0) {
    for (const id of DIV_IDS) {
      const x = wf.divisions[id];
      x.quality = (x.quality + acq * 0.95) / (1 + acq);
      x.headcount *= 1 + acq;
      x.needLast = (x.needLast ?? 0) * (1 + acq);
    }
  }

  // A unit sold or spun off takes its people with it: no severance, the same talent.
  const left = Math.max(-0.95, Math.min(0, ctx.acquired ?? 0));
  if (left < 0) {
    for (const id of DIV_IDS) {
      const x = wf.divisions[id];
      x.headcount *= 1 + left;
      x.needLast = (x.needLast ?? 0) * (1 + left);
    }
  }

  // 6. Equity: expense and vesting.
  let sbc = 0;
  let sharesIssued = 0;
  for (const g of wf.grants) {
    const age = quarter - g.quarter;
    if (age < 0 || age >= VEST_QUARTERS) continue;
    sbc += g.value / VEST_QUARTERS;
    sharesIssued += g.shares / VEST_QUARTERS;
  }
  // The standard grant is in the baseline cost structure as cash pay; with equity it is paid in stock.
  costDelta -= SBC_BENCHMARK * revenue;

  // 7. What the people do to results this quarter, sized by each division's weight in the business:
  //    sales productivity moves volume like sales capacity does (elasticity 0.25), support and
  //    marketing less; plant productivity moves gross margin by plant payroll's share of revenue.
  //    Levels, not growth rates: a better team sells more, it doesn't compound forever.
  const level = (1 + 0.25 * (out.sales - 1) + 0.08 * (out.support - 1) + 0.08 * (out.marketing - 1)) * ex.volume;
  const shift = level / (wf0.volumeLevel ?? 1) - 1;
  wf.volumeLevel = level;
  const units: Record<string, UnitShock> = {};
  for (const u of state.units) units[u.id] = { volume: shift };
  const input: WorkforceInput = {
    opex: costDelta + ex.opex,
    cogs: cogsDelta,
    sbc,
    sharesIssued,
    grossMargin: 0.11 * (out.ops - 1) + 0.01 * (out.support - 1) + ex.grossMargin,
    rdEfficiency: clamp(out.rnd * ex.rd, 0.5, 1.4),
  };
  if (severance > 0) input.severance = severance;

  const eqAfter = equityPosition(wf, state, quarter);
  const stats: WorkforceStats = {
    quarter,
    morale: wf.morale,
    attrition: weighted / Math.max(1, headcount),
    headcount,
    staffing: staffAvg,
    quality: qualityW / Math.max(1, headcount),
    sbc,
    sharesIssued,
    underwater: eqAfter.underwater,
    equityHold: eqAfter.hold,
    payIndex: wf.payIndex,
    systems: wf.systems,
    controls: wf.controls,
    costDelta: costDelta + cogsDelta + SBC_BENCHMARK * revenue,
    layoffs,
    hires,
    leavers,
  };
  return { wf, input, units, stats };
}

/** Division morale now. */
export const divisionMorale = (wf: Workforce, id: DivId) => clamp(wf.morale + wf.divisions[id].mod, 0, 100);

/** Company headcount now. */
export const totalHeadcount = (wf: Workforce) => DIV_IDS.reduce((a, id) => a + wf.divisions[id].headcount, 0);

/** The plan's cost vs the CHRO's default, $M a year (cash), and its equity: for the planning screen. */
export function planCost(wf: Workforce, state: CompanyState, quarter: number, plan: AnnualPlan): {
  payroll: number;
  bonus: number;
  culture: number;
  grants: number;
  refresh: number;
  dilution: number;
  severance: number;
  headcount: number;
} {
  const revenue = revenueOf(state) * 4;
  const price = state.street.price;
  let payroll = 0;
  let bonus = 0;
  let severance = 0;
  let headcount = 0;
  const raise = (1 + plan.raise) / (1 + MARKET_RAISE[state.regime]);
  for (const d of DIVISIONS) {
    const n = need(state, d.id);
    const hc = n * plan.staffing[d.id];
    headcount += hc;
    const pay = (d.cost / 1000) * wf.payIndex * raise;
    payroll += (hc - n) * pay + n * (d.cost / 1000) * (wf.payIndex * raise - 1);
    bonus += hc * pay * TARGET_BONUS * (plan.bonus - 1);
    if (d.id !== 'sales' && d.id !== 'rnd') severance += Math.max(0, wf.divisions[d.id].headcount - hc) * d.cost * 0.0003;
  }
  const grants = plan.equity * revenue;
  const refresh = plan.refresh ? refreshValue(wf, state, quarter) : 0;
  const shares = ((grants + refresh) / price) * SHARES_PER_VALUE;
  return {
    payroll,
    bonus,
    culture: plan.culture * CULTURE_SPEND * revenue * (plan.culture > 0 ? 1 : 0.6),
    grants,
    refresh,
    dilution: shares / state.sharesOutstanding,
    severance,
    headcount,
  };
}

/** Point the sales and R&D spend orders at the plan's staffing (keeping the split between units). */
export function applyPlanPolicy(state: CompanyState, plan: AnnualPlan, policy: QuarterContext['policy']): void {
  for (const id of ['sales', 'rnd'] as const) {
    const now = policyStaffing(state, policy, id);
    const f = plan.staffing[id] / Math.max(0.01, now);
    if (Math.abs(f - 1) < 0.005) continue;
    const m = id === 'sales' ? policy.sales : policy.rd;
    for (const u of state.units) m[u.id] = Math.round((m[u.id] ?? 1) * f * 1000) / 1000;
  }
}

const pts = (x: number) => `${x > 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
const pct1 = (x: number) => `${+(x * 100).toFixed(1)}%`;

/** The plan in a line: only what departs from the CHRO's default (or all of it, with no default). */
export function planSummary(plan: AnnualPlan, base?: AnnualPlan): string {
  const parts: string[] = [];
  const staff = DIVISIONS.filter((d) => !base || Math.abs(plan.staffing[d.id] - base.staffing[d.id]) > 0.001);
  if (staff.length === DIVISIONS.length && staff.every((d) => Math.abs(plan.staffing[d.id] - plan.staffing[staff[0]!.id]) < 0.001) && base)
    parts.push(`headcount ${pts(plan.staffing[staff[0]!.id] - base.staffing[staff[0]!.id])} everywhere`);
  else if (!base) {
    const off = DIVISIONS.filter((d) => d.id !== 'sales' && d.id !== 'rnd' && Math.abs(plan.staffing[d.id] - 1) > 0.001);
    parts.push(off.length ? off.map((d) => `${d.short} ${Math.round(plan.staffing[d.id] * 100)}% staffed`).join(', ') : 'every team at full strength');
  } else for (const d of staff) parts.push(`${d.short} ${pts(plan.staffing[d.id] - base.staffing[d.id])}`);
  if (!base || plan.raise !== base.raise) parts.push(`${pct1(plan.raise)} raise`);
  if (!base || plan.bonus !== base.bonus) parts.push(`bonus at ${Math.round(plan.bonus * 100)}%`);
  if (!base || plan.equity !== base.equity) parts.push(plan.equity > 0 ? `grants ${pct1(plan.equity)} of revenue` : 'no grants');
  if (!base || plan.refresh !== base.refresh) parts.push(plan.refresh ? 'refresh grant' : 'no refresh');
  if (!base || plan.culture !== base.culture) parts.push(`${CULTURE_LABEL[plan.culture]!.toLowerCase()} culture spend`);
  return parts.length ? parts.join(', ') : 'the CHRO’s plan';
}
