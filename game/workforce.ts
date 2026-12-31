/**
 * Workforce, morale and retention (design doc §6): one company, one people plan. No divisions and no
 * headcount to set: the business hires what its volume needs, and you decide how well you pay, reward and
 * develop people. What comes back is morale, attrition and talent quality.
 *
 * The engine's cost structure (COGS, SG&A and R&D ratios) already pays a company at market pay, with
 * normal attrition and the usual equity grants. This module works out the differences each quarter
 * (pay above or below market, recruiting, bonuses, culture spend, grants) and the productivity of the
 * people (talent and morale), and hands them to the engine as `Decisions.workforce` plus unit growth
 * shocks. Deterministic: no random draws.
 */
import { stockMorale, stockRecruiting } from './stock';
import { Rng } from '../engine/rng';
import { industrialCompany as COMPANY } from '../data/industrial';
import { clamp } from '../engine/metrics';
import type { CompanyState, MacroRegime, UnitShock, WorkforceInput } from '../engine/types';
import { NEUTRAL_EFFECTS, type ExecEffects } from './execs';

/** Headcount at the start. Revenue per employee ≈ $470K (BENCHMARKS.md: $450K [300–750]). */
export const BASE_HEADCOUNT = 21400;
/** Fully loaded annual cost per head ($K), blended over plants, labs, sales and offices. */
const COST_PER_HEAD = 102;
/** The share of payroll in the plants (cost of goods); the rest is in SG&A and R&D. */
const PLANT_SHARE = 0.51;
/** Voluntary attrition a year at normal morale and market pay (research §2: ~12% blended). */
export const NORMAL_ATTRITION = 0.125;
/** Cost to replace one leaver, as a share of a year's pay (research §2: ~40% frontline, ~80% engineers). */
const REPLACE_COST = 0.55;
/** How much equity matters to retention, blended (0..1). */
const EQUITY_PULL = 0.6;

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
export const CULTURE_SPEND = 0.011;

export const RAISE_STEPS = [0, 0.01, 0.02, 0.03, 0.035, 0.04, 0.05, 0.06, 0.07];
export const BONUS_STEPS = [0.5, 0.75, 1, 1.25, 1.5];
export const EQUITY_STEPS = [0, 0.005, 0.009, 0.015, 0.025];
export const CULTURE_STEPS = [-1, 0, 1] as const;
export const CULTURE_LABEL: Record<number, string> = { [-1]: 'Lean', 0: 'Standard', 1: 'Invest' };
/** The annual plan (design doc §6.3): set each first quarter. */
export interface AnnualPlan {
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

export interface Workforce {
  /** Talent quality vs the market (1 = average for an industrial; 0.6–1.25). */
  quality: number;
  /** Where talent settles when pay, culture and recruiting are average: what you inherited. */
  base: number;
  /** Attrition last quarter, annualized. */
  attrition: number;
  /** Company morale, 0–100. */
  morale: number;
  /** Pay vs the market (1 = at market). */
  payIndex: number;
  /** Layoffs still on people's minds (morale points, fading). */
  layoffMemory: number;
  /** The plan in force this year. */
  plan: AnnualPlan;
  grants: Grant[];
  /** Morale points added by one-off events this quarter (cards, results), for the record. */
  lastShock: number;
  /** Volume level the people's productivity has added so far (1 = none). */
  volumeLevel?: number;
}

/** What the workforce did in a quarter (for the scoreboard and the recap). */
export interface WorkforceStats {
  quarter: number;
  morale: number;
  /** Voluntary attrition, annualized. */
  attrition: number;
  headcount: number;
  quality: number;
  sbc: number;
  /** Shares issued this quarter (millions). */
  sharesIssued: number;
  /** Share of unvested grant value that is underwater. */
  underwater: number;
  /** Retention value of unvested equity vs a normal year's (1 = normal). */
  equityHold: number;
  payIndex: number;
  /** Payroll and people costs vs the baseline cost structure ($M this quarter, cash). */
  costDelta: number;
  leavers: number;
  /** What moved talent this quarter, in quality (0.01 = 1 point). */
  talent?: TalentMoves;
}

/** The parts of a quarter's change in talent. */
export interface TalentMoves {
  pay: number;
  culture: number;
  /** Experienced people walking out, beyond what is normal. */
  quitting: number;
  recruiting: number;
  /** People learning, or losing their edge, back toward what this company is used to. */
  drift: number;
  deals: number;
  /** Cards, programs and an overloaded team. */
  events: number;
}

/** Morale effects of this quarter's choices and news, collected while resolving cards. */
export interface WorkforceFx {
  /** Company morale points now. */
  morale?: number;
  /** Pay vs market change (0.01 = 1% raise on top of the plan). */
  pay?: number;
  /** Talent quality change (0.01 = 1 point). */
  quality?: number;
  /** Off-cycle grant ($M of grant value at today's price). */
  grant?: number;
}

// ------------------------------------------------------------------ helpers

const startVolume = COMPANY.units.reduce((a, u) => a + u.annualRevenue / 4, 0);
const volumeOf = (state: CompanyState) => state.units.reduce((a, u) => a + u.volume, 0);
const revenueOf = (state: CompanyState) => state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);

/** How thin the back office runs, 0 to about 1.5: a lean culture and training budget, and cuts people still remember. */
export const strain = (wf: Workforce): number => (wf.plan.culture < 0 ? 0.5 : 0) + wf.layoffMemory / 10;

/** Headcount the business needs now (it scales with volume, not price). */
export const headcountOf = (state: CompanyState): number => BASE_HEADCOUNT * (volumeOf(state) / startVolume);
/** The headcount to show: the last reported quarter's, as on the scoreboard. */
export const headcountNow = (s: { state: CompanyState; people: readonly { headcount: number }[] }): number => s.people.at(-1)?.headcount ?? headcountOf(s.state);

/** How much of a change in productivity shows up in volume, and in gross margin. */
const VOLUME_PULL = 0.41;
const MARGIN_PULL = 0.12;

/** How fast talent moves toward the level pay, culture and recruiting support, a quarter. */
const SETTLE = 0.05;

const moraleFactor = (m: number) => clamp(1 + 0.004 * (m - 65), 0.85, 1.1);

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

/** How far pay can slip behind the market before a weak CHRO notices and catches it up. */
const LATE_NOTICE = 0.02;

/**
 * The CHRO's plan: what the autopilot runs, and what the planning screen opens on. `chro` is the
 * CHRO's job skill (0–100; M4): a strong CHRO also fixes weak morale and trims the bonus when
 * morale has room; a weak one lets pay slip behind the market and misses an underwater grant book.
 */
export function defaultPlan(wf: Workforce | undefined, state: CompanyState, quarter: number, chro = 60): AnnualPlan {
  const market = MARKET_RAISE[state.regime];
  const morale = wf?.morale ?? 65;
  // Catch pay up to market when it has fallen behind, and a little more when morale is weak.
  const behind = wf ? Math.max(0, 1 - wf.payIndex) : 0;
  const weak = chro < 45;
  const strong = chro >= 75;
  const raise = nearest(RAISE_STEPS, market + (weak && behind < LATE_NOTICE ? -0.01 : behind) + (morale < 52 ? 0.01 : 0) + (strong && morale < 58 ? 0.01 : 0));
  const under = wf ? equityPosition(wf, state, quarter).underwater : 0;
  return {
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
 * Why this year's people plan deserves your own look, or none: the CHRO's draft keeps
 * pay at market, which is right in an ordinary year. In an ordinary year it just runs.
 */
export function planNeeds(wf: Workforce, state: CompanyState, quarter: number, last?: WorkforceStats): string[] {
  const out: string[] = [];
  if (wf.morale < 58) out.push(`Morale is down to ${Math.round(wf.morale)}`);
  if (last && last.attrition > 0.155) out.push(`${Math.round(last.attrition * 100)}% of people are leaving a year`);
  const eq = equityPosition(wf, state, quarter);
  // Underwater grants only cost you people when they are already restless.
  if (eq.underwater > 0.4 && (wf.morale < 63 || (last && last.attrition > 0.155))) out.push(`${Math.round(eq.underwater * 100)}% of unvested grants are underwater`);
  if (wf.payIndex < 0.98) out.push(`Pay is ${((1 - wf.payIndex) * 100).toFixed(1)}% below market`);
  return out;
}

export function samePlan(a: AnnualPlan, b: AnnualPlan): boolean {
  return (
    Math.abs(a.raise - b.raise) < 1e-6 &&
    Math.abs(a.bonus - b.bonus) < 1e-6 &&
    Math.abs(a.equity - b.equity) < 1e-6 &&
    a.refresh === b.refresh &&
    a.culture === b.culture
  );
}

/** How far the talent you inherit can sit from average (0.03 = up to 3 points either side). */
export const TALENT_SPREAD = 0.03;

/** The opening workforce: at market pay, with three years of standard grants outstanding. */
export function newWorkforce(state: CompanyState, seed?: number, found?: { morale: number; talent: number }): Workforce {
  const rng = new Rng((seed ?? 0) * 3571 + 17);
  rng.next();
  const base = found ? found.talent : seed === undefined ? 1 : 1 + TALENT_SPREAD * (2 * rng.next() - 1);
  const annual = SBC_BENCHMARK * revenueOf(state) * 4;
  const price = state.street.price;
  // Granted at the start of each of the last three years, as the stock rose to today's price.
  const grants = [-4, -8].map((q, i) => makeGrant(q, annual * Math.pow(0.97, i + 1), price / Math.pow(1.06, i + 1)));
  const wf: Workforce = {
    quality: base,
    base,
    attrition: NORMAL_ATTRITION,
    morale: found?.morale ?? 65,
    payIndex: 1,
    layoffMemory: 0,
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
  /** Volume bought this quarter, as a share of volume: an acquisition's people come with it. */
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
 * Step the workforce through one quarter, before the engine plays it: commit a new plan (raise, grants),
 * lose and hire people, update talent, move morale toward where pay, equity, culture, workload and results
 * put it, and work out what it all does to costs and productivity this quarter.
 */
export function workforceQuarter(wf0: Workforce, ctx: QuarterContext): QuarterResult {
  const { state, quarter } = ctx;
  const fx = ctx.fx ?? {};
  const ex = ctx.exec ?? NEUTRAL_EFFECTS;
  const regime = state.regime;
  const price = state.street.price;
  const revenue = revenueOf(state);
  const wf: Workforce = { ...wf0 };

  // 1. A new plan: the year's raise lands and grants are made.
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

  // 2. Attrition: morale, pay vs market, the equity people would walk away from, and the job market.
  const eq = equityPosition(wf, state, quarter);
  const recruiting = clamp((1 + 0.006 * (wf.morale - 65)) * ex.recruiting * stockRecruiting(ctx.momentum ?? 0), 0.45, 1.3);
  const normal = NORMAL_ATTRITION * LABOR_MARKET[regime];
  const eqFactor = clamp(1 - EQUITY_PULL * 0.25 * (eq.hold - 1), 0.8, 1.3);
  const rate = clamp(normal * Math.exp(-0.028 * (wf.morale - 65)) * Math.exp(-3 * (wf.payIndex - 1)) * eqFactor * ex.attrition, 0.02, 0.6);
  const headcount = headcountOf(state);
  const leavers = (headcount * rate) / 4;
  wf.attrition = rate;

  // Talent: people learn and the culture develops them toward a level; attrition above normal takes the
  // experienced ones; new hires come in at what pay and the recruiting machine can attract.
  const settles = wf.base + 0.03 * plan.culture + 0.25 * (wf.payIndex - 1) + 0.1 * (recruiting - 1);
  const moves: TalentMoves = {
    pay: SETTLE * 0.25 * (wf.payIndex - 1),
    culture: SETTLE * 0.03 * plan.culture,
    quitting: -0.4 * (Math.max(0, rate - normal) / 4),
    recruiting: SETTLE * 0.1 * (recruiting - 1),
    drift: SETTLE * (wf.base - wf.quality),
    deals: 0,
    events: fx.quality ?? 0,
  };
  wf.quality = clamp(wf.quality + SETTLE * (settles - wf.quality) + moves.quitting + moves.events, 0.6, 1.25);

  // 3. Costs vs the baseline cost structure: pay vs market, bonus vs target, recruiting beyond normal
  //    backfill, and culture and training spend vs standard.
  const payroll = (headcount * COST_PER_HEAD) / 1000 / 4;
  const replace = (n: number) => n * (COST_PER_HEAD / 1000) * REPLACE_COST;
  const people = payroll * (wf.payIndex - 1) + payroll * wf.payIndex * TARGET_BONUS * (plan.bonus - 1) + replace(leavers) / recruiting - replace((headcount * normal) / 4);
  const culture = plan.culture * CULTURE_SPEND * revenue * (plan.culture > 0 ? 1 : 0.5);

  // 4. What the people get done: talent and morale. Gains above a normal company come slower than losses
  //    below one: a great team is only so much better.
  const raw = wf.quality * moraleFactor(wf.morale);
  const out = raw > 1 ? 1 + 0.5 * (raw - 1) : raw;

  // 5. Morale moves toward where everything puts it, plus this quarter's events.
  const stock = stockMorale(ctx.stockYear ?? 0);
  const workload = -1.5 * Math.max(0, (ctx.initiativesRunning ?? 0) - 2);
  const target =
    65 +
    clamp(150 * (wf.payIndex - 1), -15, 12) +
    10 * (plan.bonus - 1) +
    clamp(5 * (eq.hold - 1), -4, 2) +
    4 * plan.culture +
    stock +
    ex.morale +
    workload -
    wf.layoffMemory +
    (regime === 'recession' ? -3 : regime === 'expansion' ? 1 : 0);
  const costCut = clamp(ctx.costCut ?? 0, 0, 1);
  wf.layoffMemory = 0.75 * wf.layoffMemory + 20 * costCut;
  const surprise = ctx.lastSurprise ?? 0;
  let shock = surprise > 0.01 ? 0.5 : surprise < -0.01 ? -1 : 0;
  shock += 1.5 * (ctx.initiativeNews ?? 0) + 60 * (ctx.healthShock ?? 0) + (fx.morale ?? 0) - 8 * costCut;
  wf.morale = clamp(wf.morale + 0.35 * (target - wf.morale) + shock, 0, 100);
  wf.lastShock = shock;

  // An acquisition brings its own people, at its own talent level (a little below yours).
  const acq = Math.max(0, ctx.acquired ?? 0);
  if (acq > 0) {
    const was = wf.quality;
    wf.quality = (wf.quality + acq * 0.95) / (1 + acq);
    moves.deals = wf.quality - was;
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

  // 7. What that does to results: productivity moves volume like sales capacity does, and gross margin by
  //    plant payroll's share of revenue. Levels, not growth rates: a better team sells more, it doesn't
  //    compound forever.
  const level = (1 + VOLUME_PULL * (out - 1)) * ex.volume;
  const shift = level / (wf0.volumeLevel ?? 1) - 1;
  wf.volumeLevel = level;
  const units: Record<string, UnitShock> = {};
  for (const u of state.units) units[u.id] = { volume: shift };
  const input: WorkforceInput = {
    // The standard grant is in the baseline cost structure as cash pay; with equity it is paid in stock.
    opex: (1 - PLANT_SHARE) * people + culture - SBC_BENCHMARK * revenue + ex.opex,
    cogs: PLANT_SHARE * people,
    sbc,
    sharesIssued,
    grossMargin: MARGIN_PULL * (out - 1) + ex.grossMargin,
    rdEfficiency: clamp(out * ex.rd, 0.5, 1.4),
  };

  const eqAfter = equityPosition(wf, state, quarter);
  const stats: WorkforceStats = {
    quarter,
    morale: wf.morale,
    attrition: rate,
    headcount: headcount * (1 + Math.max(-0.95, ctx.acquired ?? 0)),
    quality: wf.quality,
    sbc,
    sharesIssued,
    underwater: eqAfter.underwater,
    equityHold: eqAfter.hold,
    payIndex: wf.payIndex,
    costDelta: people + culture,
    leavers,
    talent: moves,
  };
  return { wf, input, units, stats };
}

/** The plan's cost vs the CHRO's default, $M a year (cash), and its equity: for the planning screen. */
export function planCost(wf: Workforce, state: CompanyState, quarter: number, plan: AnnualPlan): {
  payroll: number;
  bonus: number;
  culture: number;
  grants: number;
  refresh: number;
  dilution: number;
} {
  const revenue = revenueOf(state) * 4;
  const price = state.street.price;
  const base = (headcountOf(state) * COST_PER_HEAD) / 1000;
  const pay = wf.payIndex * ((1 + plan.raise) / (1 + MARKET_RAISE[state.regime]));
  const grants = plan.equity * revenue;
  const refresh = plan.refresh ? refreshValue(wf, state, quarter) : 0;
  const shares = ((grants + refresh) / price) * SHARES_PER_VALUE;
  return {
    payroll: base * (pay - 1),
    bonus: base * pay * TARGET_BONUS * (plan.bonus - 1),
    culture: plan.culture * CULTURE_SPEND * revenue * (plan.culture > 0 ? 1 : 0.5),
    grants,
    refresh,
    dilution: shares / state.sharesOutstanding,
  };
}

/** Where morale and attrition would be in a year on a plan, with no surprises: the plan screen's outlook. */
export function planOutlook(wf: Workforce, state: CompanyState, quarter: number, plan: AnnualPlan, exec?: ExecEffects): { morale: number; attrition: number; quality: number } {
  let r = workforceQuarter(wf, { state, quarter, newPlan: plan, exec });
  for (let q = 1; q < 4; q++) r = workforceQuarter(r.wf, { state, quarter: quarter + q, exec });
  return { morale: r.stats.morale, attrition: r.stats.attrition, quality: r.stats.quality };
}

const pct1 = (x: number) => `${+(x * 100).toFixed(1)}%`;

/** The plan in a line: only what departs from the CHRO's default (or all of it, with no default). */
export function planSummary(plan: AnnualPlan, base?: AnnualPlan): string {
  const parts: string[] = [];
  if (!base || plan.raise !== base.raise) parts.push(`${pct1(plan.raise)} raise`);
  if (!base || plan.bonus !== base.bonus) parts.push(`bonus at ${Math.round(plan.bonus * 100)}%`);
  if (!base || plan.equity !== base.equity) parts.push(plan.equity > 0 ? `grants ${pct1(plan.equity)} of revenue` : 'no grants');
  if (!base || plan.refresh !== base.refresh) parts.push(plan.refresh ? 'refresh grant' : 'no refresh');
  if (!base || plan.culture !== base.culture) parts.push(`${CULTURE_LABEL[plan.culture]!.toLowerCase()} culture spend`);
  return parts.length ? parts.join(', ') : 'the CHRO’s plan';
}

// ------------------------------------------------------------------ what people are worth

/** What talent and morale do to results now, against an ordinary company: a share of sales, and gross margin. */
export function peopleWorth(quality: number, morale: number): { sales: number; margin: number } {
  const raw = quality * moraleFactor(morale);
  const out = raw > 1 ? 1 + 0.5 * (raw - 1) : raw;
  return { sales: VOLUME_PULL * (out - 1), margin: MARGIN_PULL * (out - 1) };
}

/** What one more point of talent is worth to this company: half as much once it is better than most. */
export function pointWorth(wf: Pick<Workforce, 'quality' | 'morale'>): { sales: number; margin: number } {
  const [a, b] = [peopleWorth(wf.quality, wf.morale), peopleWorth(wf.quality + 0.01, wf.morale)];
  return { sales: b.sales - a.sales, margin: b.margin - a.margin };
}

const MOVER: Record<keyof TalentMoves, [up: string, down: string]> = {
  pay: ['pay above the market', 'pay below the market'],
  culture: ['culture and training', 'thin culture spending'],
  quitting: ['', 'good people quitting'],
  recruiting: ['strong recruiting', 'weak recruiting'],
  drift: ['people learning on the job', 'newer gains wearing off'],
  deals: ['the businesses you bought', 'the businesses you bought'],
  events: ['your people programs and choices', 'recent events and choices'],
};

/** Talent on the 100 = average scale: the last eight quarters, and what has moved it over the last year. */
export function talentView(s: { workforce: Workforce; people: WorkforceStats[] }): { now: number; past: number[]; change: number; moving: string; worth: { sales: number; margin: number } } {
  const past = s.people.slice(-8).map((p) => 100 * p.quality);
  const year = s.people.slice(-4);
  const now = 100 * s.workforce.quality;
  const first = s.people.at(-5) ?? s.people[0];
  const change = first ? now - 100 * first.quality : 0;
  const sums = (Object.keys(MOVER) as (keyof TalentMoves)[]).map((k) => ({ k, v: 100 * year.reduce((a, p) => a + (p.talent?.[k] ?? 0), 0) })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const say = (x: { k: keyof TalentMoves; v: number }) => `${MOVER[x.k][x.v > 0 ? 0 : 1]} (${x.v > 0 ? '+' : '−'}${Math.abs(x.v).toFixed(1)})`;
  const top = sums.filter((x) => Math.abs(x.v) >= 0.1).slice(0, 2);
  const moving = !s.people.length ? 'You’ll see what moves it after your first quarter.' : top.length ? `What’s moving it: ${top.map(say).join(', then ')}.` : 'Holding steady: pay is near the market and few people are quitting.';
  return { now, past, change, moving, worth: pointWorth(s.workforce) };
}
