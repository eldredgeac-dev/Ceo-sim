/**
 * Business units and their strategy (design doc §5, light version). Each first quarter you review the
 * units and set each one's posture: Invest, Maintain, Harvest, Fix or Exit. A posture moves the unit's
 * R&D, capex and marketing budgets at once, and its growth and margin slowly, through the same engine
 * levers as everything else. Exit only flags the unit for sale: divestitures come with a later milestone.
 */
import { pointsNow } from '../engine/restate';
import { unitGoodwill } from '../engine/portfolio';
import { evMultiple, youngValue } from '../engine/street';
import { industrialCompany as COMPANY, defaultEngineParams as ENGINE, defaultStreetParams as STREET } from '../data/industrial';
import { rdGrowthBoost } from '../engine/accounting';
import { clamp, lifecycleGrowth } from '../engine/metrics';
import type { CompanyState, Decisions, UnitPoint } from '../engine/types';
import type { Role } from './execs';
import { shortOf } from './units';
import type { Policy, Session } from './session';
import { believed, isHidden, readBy, type UnitRead } from './unitread';

export type Stage = 'emerging' | 'growth' | 'mature' | 'declining';
export type Posture = 'invest' | 'maintain' | 'harvest' | 'fix' | 'exit';
export type Postures = Record<string, Posture>;

export const STAGE_LABEL: Record<Stage, string> = { emerging: 'Emerging', growth: 'Growth', mature: 'Mature', declining: 'Declining' };

/** Underlying growth a year (without the cycle) that puts a unit in each stage. */
export const STAGE_BARS = { emerging: 0.055, growth: 0.035, mature: 0.0075 };
/** An emerging unit is also still small: under this share of company revenue. */
export const EMERGING_MAX_SHARE = 0.25;

export interface PostureDef {
  id: Posture;
  label: string;
  /** What it does, in a line. */
  blurb: string;
  /** Budgets as multiples of the standing orders. */
  rd: number;
  capex: number;
  marketing: number;
  /** Annual growth it adds once it has fully worked, by the unit's stage when it was set. */
  trend: Record<Stage, number>;
  /** Gross margin it adds once it has fully worked, by stage (Fix adds more the further the unit is behind). */
  margin: Record<Stage, number>;
}

const flat = (x: number): Record<Stage, number> => ({ emerging: x, growth: x, mature: x, declining: x });

export const POSTURES: PostureDef[] = [
  {
    id: 'invest',
    label: 'Invest',
    blurb: 'More R&D, capex and marketing. Costs margin now; growth builds over two years.',
    rd: 1.25,
    capex: 1.2,
    marketing: 1.1,
    trend: { emerging: 0.04, growth: 0.032, mature: 0.002, declining: -0.004 },
    margin: { emerging: 0, growth: 0, mature: -0.006, declining: -0.01 },
  },
  { id: 'maintain', label: 'Maintain', blurb: 'Budgets at the standing orders. Holds growth and margin where they are.', rd: 1, capex: 1, marketing: 1, trend: flat(0), margin: flat(0) },
  {
    id: 'harvest',
    label: 'Harvest',
    blurb: 'Cuts R&D, capex and marketing and runs for cash. The Street marks the unit down at once for the growth it will lose.',
    rd: 0.72,
    capex: 0.76,
    marketing: 0.88,
    trend: { emerging: -0.06, growth: -0.05, mature: -0.03, declining: -0.012 },
    margin: { emerging: -0.015, growth: -0.013, mature: -0.002, declining: 0.005 },
  },
  {
    id: 'fix',
    label: 'Fix',
    blurb: 'A turnaround: a charge now and a year of program costs, then better margins. Worth most where margins are weakest. Little more to gain after two years.',
    rd: 1,
    capex: 1,
    marketing: 1,
    trend: flat(-0.006),
    margin: flat(0.003),
  },
  { id: 'exit', label: 'Exit', blurb: 'Sell it, spin it off, list part of it, or split it in two.', rd: 1, capex: 1, marketing: 1, trend: flat(0), margin: flat(0) },
];
export const postureDef = (id: Posture) => POSTURES.find((p) => p.id === id)!;

const UNKNOWN_FIT: Partial<Record<Posture, string>> = {
  invest: 'Pays if its market has years of growth left. If growth is about to fade, the money goes with it.',
  harvest: 'Pays if growth is going anyway. If it isn’t, you give up sales you won’t get back.',
  fix: 'Pays if the thin margin comes from high costs you can cut. If customers simply won’t pay more, you pay the charge for little.',
};
/** What Invest or Harvest does in a unit at this stage: the same posture pays in one unit and costs in another. `won` is the margin earlier postures added. */
export function postureFit(id: Posture, stage: Stage, won = 0, known = true): { good?: boolean; text: string } | null {
  // Nobody knows how a unit you have only just met will take it: say what the posture does, not whether it is right.
  if (!known) return UNKNOWN_FIT[id] ? { text: UNKNOWN_FIT[id] } : null;
  if (id !== 'invest' && id !== 'harvest') return null;
  const def = postureDef(id);
  const pt = (x: number) => { const n = Number(Math.abs(x * 100).toFixed(1)); return `${n} ${n === 1 ? 'pt' : 'pts'}`; };
  const growing = stage === 'growth' || stage === 'emerging';
  if (id === 'invest')
    return growing
      ? { good: true, text: `Fits here: the unit is growing, and the money builds about ${pt(def.trend[stage])} more growth a year.` }
      : { good: false, text: `Poor fit: the unit is ${stage}, so there’s little growth to win, and spare capacity costs about ${pt(def.margin[stage])} of gross margin.` };
  if (stage === 'declining' && won > def.margin.declining) return { good: true, text: 'Fits here: growth has gone, so there’s little to lose, and the unit keeps the margin the fix won.' };
  if (stage === 'declining') return { good: true, text: `Fits here: growth has gone, so there’s little to lose, and gross margin rises about ${pt(def.margin[stage])}.` };
  return { good: false, text: `Poor fit: the unit still grows, and this costs about ${pt(def.trend[stage])} of growth a year${def.margin[stage] ? ` and ${pt(def.margin[stage])} of gross margin` : ''}.` };
}

/** Fix: the charge up front and the program cost each quarter of its first year, as shares of unit revenue. */
export const FIX_CHARGE = 0.028;
export const FIX_COST = 0.016;
/** Fix closes this share of the gap between the unit's EBITDA margin and a good segment's. */
export const FIX_GAP_SHARE = 0.3;
export const FIX_TARGET_MARGIN = 0.23;
/** A fix has won most of what it will after two years. */
export const FIX_QUARTERS = 8;
/** How fast growth builds or fades toward the posture's level, and margin likewise, per quarter. */
const TREND_SPEED = 0.12;
const MARGIN_SPEED = 0.25;
/** Margin won by Harvest or Fix wears off slowly once you stop; a posture in the wrong unit costs margin as fast as a good one adds it. */
const MARGIN_FADE = 0.05;

export type BudgetKey = 'rd' | 'capex' | 'marketing';
export const BUDGET_KEYS: BudgetKey[] = ['rd', 'capex', 'marketing'];
/** Share of the way budgets move to the posture's level each quarter (teams are hired, not switched on). */
const BUDGET_SPEED = 0.4;

export interface BuState {
  posture: Posture;
  /** Quarter this posture was set (-1 = inherited). */
  since: number;
  /** Lifecycle stage at the last review. */
  stage: Stage;
  /** Budgets now, as multiples of the standing orders: they move to the posture's level over about a year. */
  budget: Record<BudgetKey, number>;
  /** Growth (a year) and gross margin the postures so far have added. */
  trend: number;
  margin: number;
  /** The quarter you opened it, for a unit grown from your own R&D. */
  opened?: number;
}
/** What a group president adds to a unit (presidents.ts): growth a year and gross margin. */
export interface Lift {
  trend: number;
  margin: number;
}

export type BuBook = Record<string, BuState>;

/** The review comes with each first quarter, like the people plan. */
export const isReviewQuarter = (q: number) => q % 4 === 0;

// ------------------------------------------------------------------ the units as they stand

/** A unit's growth a year with the cycle taken out: lifecycle, drift, R&D and organizational health. */
export function underlyingGrowth(state: CompanyState, id: string): number {
  const i = state.config.units.findIndex((u) => u.id === id);
  const uc = state.config.units[i]!;
  const u = state.units[i]!;
  const lifecycle = lifecycleGrowth(uc, state.quarter);
  // One good or bad year doesn't make a stage: only half of the current drift counts.
  return lifecycle + 0.5 * u.trendDrift + rdGrowthBoost(u.capability, uc.rdRatio, ENGINE) - ENGINE.healthGrowthPenalty * (1 - u.health);
}

export function stageOf(state: CompanyState, id: string): Stage {
  const g = underlyingGrowth(state, id);
  const total = state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
  const share = (state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0) / Math.max(1e-9, total);
  if (g >= STAGE_BARS.emerging && share < EMERGING_MAX_SHARE) return 'emerging';
  if (g >= STAGE_BARS.growth) return 'growth';
  return g >= STAGE_BARS.mature ? 'mature' : 'declining';
}

const ttmUnit = (state: CompanyState, id: string, k: 'revenue' | 'ebitda' | 'ebit', back = 0): number => {
  const t = pointsNow(state).slice(-4 - back, back ? -back : undefined);
  return t.reduce((a, p) => a + (p.units.find((u) => u.id === id)?.[k] ?? 0), 0);
};

export interface BuStats {
  id: string;
  name: string;
  stage: Stage;
  /** Last four quarters. */
  revenue: number;
  share: number;
  /** Latest quarter vs the same quarter last year (null: it wasn't open yet). */
  growth: number | null;
  /** After D&A, before corporate costs. */
  operatingMargin: number;
  ebitdaMargin: number;
  /** After-tax operating profit on the unit's plant, working capital and share of goodwill. */
  roic: number;
  /** Plant per $1 of annual sales. */
  capitalIntensity: number;
  /** The Street's sum of the parts: the unit's own multiple and value. */
  multiple: number;
  value: number;
  /** The part of its value the Street gives a young unit for its sales, not its earnings. */
  young: number;
}

/** Each unit's numbers, for the cards, the review and the sum of the parts. */
export function buStats(state: CompanyState): BuStats[] {
  const points = pointsNow(state);
  const now = points.at(-1)!;
  const then = points.at(-5) ?? points[0]!;
  const b = state.balance;
  const plantNeed = state.units.map((u, i) => state.config.units[i]!.capitalIntensity * u.quarterlyRevenue);
  const plantTotal = plantNeed.reduce((a, x) => a + x, 0);
  const total = state.units.reduce((a, u) => a + ttmUnit(state, u.id, 'revenue'), 0);
  const young = youngValue(state, state.street.credibility, state.street.baseMultiple, STREET);
  const working = b.receivables + b.inventory - b.payables;
  const ebitdaTotal = state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0);
  const at = (p: { units: UnitPoint[] }, id: string) => p.units.find((u) => u.id === id)!;
  return state.units.flatMap((u, i) => {
    if (u.gone) return [];
    const revenue = ttmUnit(state, u.id, 'revenue');
    const share = revenue / Math.max(1e-9, total);
    const plant = (b.ppe * plantNeed[i]!) / Math.max(1e-9, plantTotal);
    const capital = plant + working * share + unitGoodwill(state, u.id, share);
    const ebit = ttmUnit(state, u.id, 'ebit');
    const part = state.street.parts.find((x) => x.id === u.id);
    const multiple = companyMultiple(state) + (part?.spread ?? 0) - state.street.valuation.mix;
    return {
      id: u.id,
      name: state.config.units[i]!.name,
      stage: stageOf(state, u.id),
      revenue,
      share,
      growth: at(then, u.id)?.revenue ? at(now, u.id).revenue / at(then, u.id).revenue - 1 : null,
      operatingMargin: ebit / Math.max(1e-9, revenue),
      ebitdaMargin: ttmUnit(state, u.id, 'ebitda') / Math.max(1e-9, revenue),
      roic: (ebit * (1 - COMPANY.taxRate)) / Math.max(1e-9, capital),
      capitalIntensity: plant / Math.max(1e-9, revenue),
      multiple,
      // Corporate costs are shared out by profit, so the parts add up to the company's value.
      value: multiple * (part?.weight ?? 0) * ebitdaTotal + (young[u.id] ?? 0),
      young: young[u.id] ?? 0,
    };
  });
}

/** The company's multiple before the market-wide swing. */
const companyMultiple = (state: CompanyState) => evMultiple(state.street.valuation, STREET);

// ------------------------------------------------------------------ the review

export function newBook(state: CompanyState): BuBook {
  return Object.fromEntries(state.units.map((u) => [u.id, { posture: 'maintain' as const, since: -1, stage: stageOf(state, u.id), budget: { rd: 1, capex: 1, marketing: 1 }, trend: 0, margin: 0 }]));
}

/** The book with a page for each unit that has just opened: on Maintain, at the start of its life. */
export function openBook(book: BuBook, state: CompanyState, quarter: number): BuBook {
  const fresh = state.units.filter((u) => !(u.id in book));
  if (!fresh.length) return book;
  return { ...book, ...Object.fromEntries(fresh.map((u) => [u.id, { posture: 'maintain' as const, since: -1, stage: state.config.units.find((x) => x.id === u.id)?.joined ? stageOf(state, u.id) : ('emerging' as const), budget: { rd: 1, capex: 1, marketing: 1 }, trend: 0, margin: 0, opened: quarter }])) };
}

export const posturesOf = (book: BuBook): Postures => Object.fromEntries(Object.entries(book).map(([id, b]) => [id, b.posture]));

const STAGES: Stage[] = ['declining', 'mature', 'growth', 'emerging'];
/** A unit's stage at a review: re-read from its growth, moving at most one step a year. */
function reviewStage(state: CompanyState, id: string, was: Stage): Stage {
  const from = STAGES.indexOf(was);
  return STAGES[clamp(STAGES.indexOf(stageOf(state, id)), from - 1, from + 1)]!;
}

/** Each unit's stage as of the latest review (this quarter's, in a first quarter). */
export const stageNow = (s: Session, id: string): Stage => bookNow(s)[id]!.stage;

/** The book as it runs this quarter: in a review quarter, with the postures you set and the stages re-read. */
export function bookNow(s: Pick<Session, 'book' | 'postures' | 'quarter' | 'state'>): BuBook {
  if (!isReviewQuarter(s.quarter)) return s.book;
  return Object.fromEntries(
    Object.entries(s.book).map(([id, b]) => {
      const posture = s.postures[id] ?? b.posture;
      return [id, { ...b, posture, since: posture === b.posture ? b.since : s.quarter, stage: reviewStage(s.state, id, b.stage) }];
    }),
  );
}

/** A unit's budgets this quarter, a step closer to its posture's. */
function budgetStepOf(b: BuState, k: BudgetKey): number {
  const goal = postureDef(b.posture)[k];
  return Math.abs(goal - b.budget[k]) < 0.005 ? goal : b.budget[k] + BUDGET_SPEED * (goal - b.budget[k]);
}
const budgetStep = (b: BuState) => Object.fromEntries(BUDGET_KEYS.map((k) => [k, budgetStepOf(b, k)])) as Record<BudgetKey, number>;

/** Standing orders with the postures' budgets on top. */
export function withPostures(policy: Policy, book: BuBook): Policy {
  const mul = (m: Record<string, number>, k: BudgetKey) =>
    Object.fromEntries(Object.entries(m).map(([id, x]) => [id, x * (book[id] ? budgetStepOf(book[id]!, k) : 1)]));
  return { ...policy, rd: mul(policy.rd, 'rd'), capex: mul(policy.capex, 'capex'), sales: mul(policy.sales, 'marketing') };
}

/** Where a posture takes a unit's margin once it has worked. */
export function marginGoal(state: CompanyState, id: string, posture: Posture, stage: Stage): number {
  const def = postureDef(posture);
  if (posture !== 'fix') return def.margin[stage];
  const margin = ttmUnit(state, id, 'ebitda') / Math.max(1e-9, ttmUnit(state, id, 'revenue'));
  return def.margin[stage] + (state.config.units.find((u) => u.id === id)?.fixable ?? FIX_GAP_SHARE) * clamp(FIX_TARGET_MARGIN - margin, 0, 0.1);
}

/**
 * One quarter of the postures: adds each unit's growth and margin steps and any turnaround costs to the
 * quarter's decisions, and returns the book after it. Growth and margin move toward the posture's
 * level a bit each quarter, so a change takes a year or two to show and as long to undo. `lifts` is what
 * each unit's president adds on top of the posture.
 */
export function applyBook(book: BuBook, state: CompanyState, d: Decisions, quarter: number, lifts: Record<string, Lift> = {}): BuBook {
  const next: BuBook = {};
  for (const u of state.units) {
    const b = book[u.id];
    if (!b) continue;
    if (u.gone) {
      next[u.id] = b;
      continue;
    }
    const def = postureDef(b.posture);
    const lift = lifts[u.id] ?? { trend: 0, margin: 0 };
    const uc = state.config.units.find((x) => x.id === u.id);
    const uses = b.posture === 'invest' ? (uc?.appetite ?? 1) : b.posture === 'harvest' ? (uc?.atStake ?? 1) : 1;
    const trendGoal = uses * def.trend[b.stage] + lift.trend;
    const trend = b.trend + TREND_SPEED * (trendGoal - b.trend);
    const goal = marginGoal(state, u.id, b.posture, b.stage) + lift.margin;
    // A fix aims at what is still left to fix, so it never gives back what it has won.
    // Nor does running a declining unit for cash: nobody rebuilds the costs a fix took out.
    const keeps = b.posture === 'fix' || (b.posture === 'harvest' && b.stage === 'declining');
    // Nor does a fix go on winning margin once it has run its course: what slips after that is a new problem.
    const spent = b.posture === 'fix' && b.since >= 0 && quarter - b.since >= FIX_QUARTERS;
    const target = spent ? b.margin : keeps ? Math.max(b.margin, goal) : goal;
    const margin = b.margin + (target > b.margin || target < 0 ? MARGIN_SPEED : MARGIN_FADE) * (target - b.margin);
    next[u.id] = { ...b, budget: budgetStep(b), trend, margin };
    const age = quarter - b.since;
    const starting = age === 0 && b.since >= 0;
    if (!trend && !b.trend && !margin && !b.margin && b.posture !== 'fix') continue;
    const e = (d.extras ??= {});
    const x = ((e.units ??= {})[u.id] ??= {});
    // The engine lets drift fade a little each first quarter; top it up, so the posture's part stays as booked.
    const fades = quarter % 4 === 0;
    // What the posture should still do to growth, for the Street to price ahead of time.
    (e.outlook ??= {})[u.id] = trendGoal - trend;
    x.trend = (x.trend ?? 0) + trend - (fades ? ENGINE.trendPersistence : 1) * b.trend;
    x.margin = (x.margin ?? 0) + margin - (fades ? ENGINE.marginPersistence : 1) * b.margin;
    if (starting && (b.posture === 'fix' || b.posture === 'harvest')) x.health = (x.health ?? 0) - (b.posture === 'fix' ? 0.04 : 0.02);
    if (b.posture === 'fix' && age < 4) {
      if (starting) e.charge = (e.charge ?? 0) + FIX_CHARGE * 4 * u.quarterlyRevenue;
      // A year of program costs, not a worse business: the Street reads it like any other program.
      e.investment = (e.investment ?? 0) + FIX_COST * u.quarterlyRevenue;
    }
  }
  return next;
}

/** What a posture changes in a unit's budgets, $M a year against Maintain (+ = spends more). */
export function budgetShift(state: CompanyState, policy: Policy, id: string, posture: Posture): { rd: number; capex: number; marketing: number; charge: number } {
  const i = state.config.units.findIndex((u) => u.id === id);
  const uc = state.config.units[i]!;
  const rev = 4 * state.units[i]!.quarterlyRevenue;
  const def = postureDef(posture);
  return {
    rd: (def.rd - 1) * (policy.rd[id] ?? 1) * uc.rdRatio * rev,
    capex: (def.capex - 1) * (policy.capex[id] ?? 1) * uc.capexRatio * rev,
    marketing: (def.marketing - 1) * (policy.sales[id] ?? 1) * ENGINE.salesShareOfSga * uc.sgaRatio * rev,
    charge: posture === 'fix' ? FIX_CHARGE * rev : 0,
  };
}

/** What the COO and the CTO make of a unit's margin and growth, right or wrong. */
export const teamRead = (s: Session, id: string): UnitRead => readBy(s.seed, s.state, s.state.config.units.find((u) => u.id === id)!, { growth: s.team.seats.cto, margin: s.team.seats.coo });
/** The session with the company as your team sees it, for forecasts that shouldn't give away what nobody knows. */
export const asRead = (s: Session): Session => ({ ...s, state: believed(s.state, (uc) => teamRead(s, uc.id)) });

const READS: Record<'badlyRun' | 'lasting' | 'fat' | 'fading' | 'rising' | 'stuck' | 'noGrowth' | 'steady', [string, string, string]> = {
  badlyRun: ['The margin is thin because we run it badly. That we can repair.', 'Too many layers, too many small plants. The thin margin is our own doing, so we can undo it.', 'It spends like a business twice its size. Clean that up and it earns a normal margin.'],
  lasting: ['This growth has years left in it. I’d put money behind it.', 'Customers keep coming back with bigger problems for us to solve. There’s a long road here.', 'We’ve barely started in this market. The growth will last.'],
  fat: ['The margin looks fine, but there is fat in the costs. I’d go after it.', 'It could earn more than it does. Nobody has looked hard at its costs in years.', 'Good business, sloppy spending. There’s money lying on the floor.'],
  fading: ['Enjoy the growth while it’s here. I don’t see what replaces it.', 'The easy customers are taken. I expect growth to slow, whatever we spend.', 'This is the top. The lab has nothing that keeps the growth going.'],
  rising: ['It looks tired, but something is moving here. Don’t starve it now.', 'The numbers look dull. The order talks don’t. Give it time.', 'I hear new interest from customers. I’d keep the lights on and see.'],
  stuck: ['Customers won’t pay more, and the costs are already lean. I can’t fix that.', 'I’ve been through the costs. There’s nothing left to cut, only low prices.', 'It’s a tough market with cheap rivals. A turnaround would cost a lot and change little.'],
  noGrowth: ['I don’t see growth coming back here. It earns good money, so I’d take it.', 'It’s a cash business now. More spending won’t make it anything else.', 'The market is full. Every dollar we put in comes back smaller.'],
  steady: ['It earns its keep and holds its place. I’d leave the budgets alone.', 'Nothing broken, nothing booming. Let it do its job.', 'Solid. I’d watch the margin and otherwise leave it be.'],
};
/** What someone who reads a unit this way would do with it, and why. */
function readAdvice(s: Session, id: string, r: UnitRead): { who: Role; posture: Posture; text: string } {
  const b = buStats(s.state).find((x) => x.id === id)!;
  const stage = stageNow(s, id);
  const thin = b.ebitdaMargin < STREET.partsReferenceMargin - 0.03;
  const growing = stage === 'growth' || stage === 'emerging';
  // Three ways to say each thing, so two groups never get the same line, and two companies rarely do.
  const nth = (s.state.config.units.findIndex((u) => u.id === id) + s.state.config.name.length) % 3;
  const say = (who: Role, posture: Posture, lines: [string, string, string]) => ({ who, posture, text: lines[nth]! });
  const fat = r.fixable && s.book[id]!.margin <= 0.01;
  if (fat && thin) return say('coo', 'fix', READS.badlyRun);
  if (growing && r.growth !== 'fading') return say('cto', 'invest', READS.lasting);
  if (fat) return say('coo', 'fix', READS.fat);
  if (growing) return say('cto', 'harvest', READS.fading);
  if (r.growth === 'rising') return say('cto', 'maintain', READS.rising);
  if (thin) return say('coo', 'harvest', READS.stuck);
  if (stage === 'declining' || r.growth === 'fading') return say('cfo', 'harvest', READS.noGrowth);
  return say('coo', 'maintain', READS.steady);
}

/** What the textbook says about a unit, and which exec says it. A starting point, not the answer. `read` gives someone else's view of it. */
export function buAdvice(s: Session, id: string, read?: UnitRead): { who: Role; posture: Posture; text: string } {
  const b = buStats(s.state).find((x) => x.id === id)!;
  const book = s.book[id]!;
  const stage = stageNow(s, id);
  // A fix is paid for in its first year and still adds margin in its second, so see it through.
  if (book.posture === 'fix' && book.since >= 0 && s.quarter - book.since < FIX_QUARTERS)
    return { who: 'coo', posture: 'fix', text: 'The turnaround is paid for and margins are still coming back. Give it its second year.' };
  // A unit you opened loses money at first because it is young, not because it is broken.
  const launched = s.state.config.units.find((u) => u.id === id)?.launched;
  if (launched !== undefined && s.quarter - launched < 12)
    return { who: 'cto', posture: 'invest', text: 'It loses money because it’s young, not because it’s broken. This is when a push counts most.' };
  if (isHidden(s.state.config.units.find((u) => u.id === id))) return readAdvice(s, id, read ?? teamRead(s, id));
  const fixed = book.margin > 0.01;
  if (b.ebitdaMargin < STREET.partsReferenceMargin - 0.03 && !fixed)
    return {
      who: 'coo',
      posture: 'fix',
      text: stage === 'declining' ? 'Growth has gone, but margins trail the other units, and that we can repair. Fix it first, then run it for cash.' : 'It still grows, but margins trail the other units. Fix it before we feed it.',
    };
  if (stage === 'emerging' || stage === 'growth')
    return { who: 'cto', posture: 'invest', text: 'This is where growth compounds, and the Street pays most for it. Fund it.' };
  if (stage === 'declining' && fixed)
    return { who: 'cfo', posture: 'harvest', text: 'The fix has done its work, and growth has gone. Run it for cash: Harvest keeps what the fix won.' };
  if (stage === 'declining')
    return { who: 'cfo', posture: 'harvest', text: 'Growth has gone. Every dollar we put in comes back smaller. Run it for cash.' };
  return { who: 'coo', posture: 'maintain', text: 'It earns its keep. I’d leave the budgets alone and watch the margin.' };
}

export const samePostures = (a: Postures, b: Postures) => Object.keys(b).every((id) => a[id] === b[id]);

/** Postures in a line: "Industrial maintain, Electronics invest". */
export const postureSummary = (p: Postures, held: string[] = COMPANY.units.map((u) => u.id)) => held.map((id) => `${shortOf(id)}: ${postureDef(p[id] ?? 'maintain').label.toLowerCase()}`).join(', ');
