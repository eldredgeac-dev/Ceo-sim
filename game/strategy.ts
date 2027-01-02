/**
 * The main strategy (design doc §5.5): one pick a year, and how well everything else you run fits it. Programs, unit
 * postures, leaders, R&D, prices and the capital plan each work with the strategy or against it. The fit is an aim;
 * what the company really has is built toward it a little each quarter, and shows up in volume and gross margin. Changing
 * strategy keeps only a quarter of what was built. A company that is all in is hit when its strategy's bad part of the
 * cycle comes round. With no single strategy, none of this does anything: that is the game as it was before.
 *
 * Deterministic: it reads only the session, so replays without the strategy measure exactly what it added or cost.
 */
import { clamp } from '../engine/metrics';
import type { CompanyState, MacroRegime } from '../engine/types';
import { CAPEX_STEPS, marketCap, type CapitalPlan } from './allocation';
import { bookNow, isReviewQuarter, postureDef, withPostures, type BuBook, type Posture, type Stage } from './bu';
import { ROLES, ROLE_INFO, firstName, type Trait } from './execs';
import { add, shock, type Fx } from './fx';
import { pct, pctDelta } from './format';
import { INITIATIVES, initiativeDef, initiativeTitle, running, withOrders, type Initiative } from './initiatives';
import { STYLE, type Style } from './presidents';
import { applyCardPolicy } from './cards';
import { withBets } from './markets';
import { pointAt } from './restated';
import type { CardState, Policy, Session } from './session';
import { shortOf } from './units';
import { isVenture } from './ventures';

export type StrategyId = 'mixed' | 'innovation' | 'lowCost' | 'premium' | 'acquirer' | 'cash';
export type Group = 'programs' | 'units' | 'leaders' | 'rd' | 'prices' | 'capital';
export const GROUPS: { id: Group; label: string }[] = [
  { id: 'programs', label: 'Programs' },
  { id: 'units', label: 'Units' },
  { id: 'leaders', label: 'Leaders' },
  { id: 'capital', label: 'Capital' },
  { id: 'prices', label: 'Prices' },
  { id: 'rd', label: 'R&D' },
];

export interface StrategyDef {
  id: StrategyId;
  label: string;
  /** What it is, in a line. */
  blurb: string;
  /** What good fit does for you. */
  pays: string;
  /** What lines up with it. */
  wants: string;
  /** When being all in hurts, and why. */
  risk: string;
  /** What two pieces that fit do together, after "both". */
  engine: string;
  /** How much each kind of piece counts. They add up to 1. */
  weight: Record<Group, number>;
  /** Volume and gross margin it adds, fully built, at a company it suits. */
  gain: { volume: number; margin: number };
  /** The parts of the cycle that hurt it, and what they take from a company that is all in. */
  exposed: MacroRegime[];
  hit: { volume: number; margin: number };
}

const NONE = { programs: 0, units: 0, leaders: 0, rd: 0, prices: 0, capital: 0 };
export const STRATEGIES: StrategyDef[] = [
  {
    id: 'mixed',
    label: 'No single strategy',
    blurb: 'Judge each choice on its own. Nothing to gain from fit, and nothing to lose.',
    pays: 'Every program, unit and plan earns what it earns by itself.',
    wants: 'Nothing in particular.',
    risk: 'No extra risk when the market turns.',
    engine: '',
    weight: NONE,
    gain: { volume: 0, margin: 0 },
    exposed: [],
    hit: { volume: 0, margin: 0 },
  },
  {
    id: 'innovation',
    label: 'Innovation leader',
    blurb: 'Win with better products than anyone else.',
    pays: 'Mostly more sales',
    wants: 'R&D above normal, product programs, growing units on Invest, growers and visionaries',
    risk: 'In a recession, customers put off buying what’s new.',
    engine: 'get better products to customers sooner',
    weight: { programs: 0.25, units: 0.2, leaders: 0.15, rd: 0.25, prices: 0.05, capital: 0.1 },
    gain: { volume: 0.042, margin: 0.006 },
    exposed: ['recession'],
    hit: { volume: -0.026, margin: -0.002 },
  },
  {
    id: 'lowCost',
    label: 'Low-cost producer',
    blurb: 'Make it cheaper than anyone, and win on price.',
    pays: 'Mostly better margins',
    wants: 'Cost and plant programs, units on Fix, steady prices, lean R&D, modern plants',
    risk: 'Late in a boom, materials and wages jump, and your prices leave no cushion.',
    engine: 'take cost out of everything you make',
    weight: { programs: 0.3, units: 0.2, leaders: 0.15, rd: 0.1, prices: 0.1, capital: 0.15 },
    gain: { volume: 0.012, margin: 0.0105 },
    exposed: ['late'],
    hit: { volume: 0, margin: -0.01 },
  },
  {
    id: 'premium',
    label: 'Premium brand',
    blurb: 'Be the one customers pay more for.',
    pays: 'Better margins',
    wants: 'Customer and pricing programs, higher prices, steady R&D, no harvesting',
    risk: 'In a recession, customers trade down to something cheaper.',
    engine: 'give customers a reason to pay more',
    weight: { programs: 0.3, units: 0.15, leaders: 0.15, rd: 0.15, prices: 0.15, capital: 0.1 },
    gain: { volume: 0.004, margin: 0.0135 },
    exposed: ['recession'],
    hit: { volume: -0.02, margin: -0.004 },
  },
  {
    id: 'acquirer',
    label: 'Growth by acquisition',
    blurb: 'Buy companies, and run them better than their owners did.',
    pays: 'Sales and margins, as what you buy works together',
    wants: 'Cash kept for deals, deals done, systems programs, empire builders and fixers',
    risk: 'In a recession, what you bought sells less and its costs stay.',
    engine: 'let you buy more and fold it in faster',
    weight: { programs: 0.2, units: 0.1, leaders: 0.2, rd: 0.05, prices: 0.05, capital: 0.4 },
    gain: { volume: 0.013, margin: 0.004 },
    exposed: ['recession'],
    hit: { volume: -0.022, margin: -0.006 },
  },
  {
    id: 'cash',
    label: 'Cash machine',
    blurb: 'Run steady businesses tightly, and hand the cash to shareholders.',
    pays: 'Better margins',
    wants: 'Units on Maintain or Harvest, lean R&D and plants, buybacks and dividends, operators',
    risk: 'When the economy recovers, rivals that kept investing take your customers.',
    engine: 'keep more of every dollar you sell',
    weight: { programs: 0.2, units: 0.2, leaders: 0.15, rd: 0.1, prices: 0.05, capital: 0.3 },
    gain: { volume: -0.004, margin: 0.0105 },
    exposed: ['recovery'],
    hit: { volume: -0.03, margin: 0 },
  },
];
export const strategyDef = (id: StrategyId): StrategyDef => STRATEGIES.find((x) => x.id === id) ?? STRATEGIES[0]!;
export const isStrategy = (id: unknown): id is StrategyId => STRATEGIES.some((x) => x.id === id);

/** Running to one strategy costs this share of sales: training, systems and work that gets redone. */
export const FOCUS_COST = 0.002;
/** A fit this good counts as all of it. Nobody lines everything up. */
const FULL = 0.72;
/** Each piece that fits adds more than the last one did. */
const TOGETHER = 1.2;
/** How far fit is built, or comes apart, in a quarter. */
export const BUILD = 0.11;
export const UNDO = 0.18;
/** What is left of it after a change of strategy. */
export const KEPT = 0.25;
/** Built past this, the company is all in: it is exposed when its bad part of the cycle comes. */
export const ALL_IN = 0.5;
/** How fast sales and margins follow. */
const FOLLOW = 0.5;

/** What the company has built so far. Missing: no strategy, and none of its effects left. */
export interface StrategyBook {
  id: StrategyId;
  /** The quarter it was picked. */
  since: number;
  /** How far the pieces pull together (1) or apart (-1) now, and where they are heading. */
  built: number;
  aim: number;
  /** How much of the usual gain this company can get from it. */
  suit: number;
  /** What it adds to each unit's volume and gross margin now. */
  on: Record<string, { volume: number; margin: number }>;
}

// ------------------------------------------------------------------ what works with what

export interface Read {
  /** -1 (works against it) to 1 (works with it). */
  score: number;
  /** Finishes "Works with Premium brand: ". */
  why: string;
}
type By<T extends string> = Partial<Record<T, Partial<Record<StrategyId, [score: number, why: string]>>>>;
const readOf = <T extends string>(t: By<T>, key: T, id: StrategyId): Read | null => {
  const x = t[key]?.[id];
  return x ? { score: x[0], why: x[1] } : null;
};

const PROGRAM: By<string> = {
  pricing: { innovation: [0.5, 'better products can charge for it'], lowCost: [-0.7, 'it chases higher prices, and your edge is being the cheapest'], premium: [1, 'it gets you paid for being better'], cash: [0.8, 'more cash from the same sales'] },
  lean: { innovation: [-0.4, 'it cuts products while you are trying to launch them'], lowCost: [1, 'it takes cost out of the plants'], premium: [0.3, 'fewer, better products'], acquirer: [0.4, 'it makes room to fold in what you buy'], cash: [0.8, 'it drops the sales that earn nothing'] },
  product: { innovation: [1, 'it takes your best new idea to market'], lowCost: [-0.6, 'new products bring cost and small runs'], premium: [0.6, 'fresh products keep the brand worth paying for'], acquirer: [-0.3, 'it builds what you mean to buy'], cash: [-0.7, 'it spends cash now for sales later'] },
  region: { innovation: [0.4, 'more customers for each new product'], lowCost: [0.5, 'bigger volumes and a cheaper plant'], premium: [-0.4, 'it chases volume in price-driven markets'], acquirer: [-0.3, 'it builds abroad what you could buy'], cash: [-0.8, 'it spends years of cash on growth'] },
  sales: { innovation: [0.4, 'more people to sell what’s new'], lowCost: [-0.4, 'it adds selling cost'], premium: [0.4, 'big customers get their own people'], cash: [-0.5, 'it adds cost to chase growth'] },
  digital: { innovation: [0.3, 'faster from idea to order'], lowCost: [0.8, 'one system does the work of many'], premium: [0.3, 'orders arrive right the first time'], acquirer: [1, 'one system that every company you buy can join'], cash: [0.5, 'it lowers running costs'] },
  costReset: { innovation: [-0.8, 'it takes people and nerve away from new ideas'], lowCost: [1, 'it takes cost out of the head office'], premium: [-0.8, 'service gets thinner, and customers notice'], acquirer: [0.5, 'it clears doubled-up jobs after deals'], cash: [1, 'less overhead, more cash'] },
  workingCapital: { innovation: [-0.2, 'less stock on hand for launches'], lowCost: [0.6, 'less money stuck in stock'], premium: [-0.3, 'less stock means slower delivery'], acquirer: [0.5, 'it frees cash for deals'], cash: [1, 'it turns stock and unpaid bills into cash'] },
  boltOn: { innovation: [-0.4, 'it takes attention from your own ideas'], lowCost: [0.2, 'more volume through the same plants'], premium: [-0.4, 'makers you buy blur the brand'], acquirer: [1, 'it is the strategy: buy and fold in'], cash: [-0.7, 'it spends the cash you mean to hand back'] },
  platform: { innovation: [1, 'it is the big technology bet the strategy needs'], lowCost: [-0.8, 'years of cost before anything comes back'], premium: [0.4, 'it keeps the products ahead'], acquirer: [-0.5, 'it builds what you mean to buy'], cash: [-1, 'years of spending with nothing to hand back'] },
  automation: { innovation: [0.2, 'new products need new lines'], lowCost: [1, 'it makes every unit cheaper to build'], premium: [0.5, 'steadier quality'], cash: [0.2, 'lower costs, after a big bill'] },
  customer: { innovation: [0.4, 'you hear first what customers want next'], lowCost: [-0.5, 'extra service is extra cost'], premium: [1, 'service is what they pay more for'], cash: [0.3, 'customers stay without a discount'] },
  salesExecution: { innovation: [0.3, 'new products reach every customer'], lowCost: [0.3, 'more sales from the same people'], premium: [0.6, 'one team selling on value'], acquirer: [0.7, 'what you buy sells through one team'], cash: [0.6, 'more sales without more spending'] },
  investPeople: { innovation: [0.8, 'good people are where new ideas come from'], lowCost: [-0.4, 'it adds cost up front'], premium: [0.7, 'better people give better service'], acquirer: [0.3, 'managers ready to run what you buy'], cash: [-0.5, 'it spends now for later'] },
  productWave: { innovation: [1, 'every unit launches its best idea'], lowCost: [-0.8, 'new products bring cost and small runs'], premium: [0.4, 'fresh products across the brand'], acquirer: [-0.4, 'launches and deals fight for the same people'], cash: [-0.8, 'it spends cash now for sales later'] },
  international: { innovation: [0.4, 'more customers for each new product'], lowCost: [0.4, 'bigger volumes spread the fixed costs'], premium: [0.2, 'the brand travels'], acquirer: [-0.4, 'it stretches the team you need for deals'], cash: [-0.9, 'it spends years of cash on growth'] },
};
const VENTURE: Partial<Record<StrategyId, [number, string]>> = { innovation: [1, 'a new business from your own research'], lowCost: [-0.6, 'it loses money for years before it earns'], premium: [0.2, 'something new for the brand'], acquirer: [-0.4, 'it builds what you mean to buy'], cash: [-0.9, 'it needs cash for years'] };

/** How a program fits a strategy (null: it makes no difference, or there is no strategy). */
export function programFit(id: StrategyId, defId: string): Read | null {
  if (isVenture(defId)) return VENTURE[id] ? { score: VENTURE[id][0], why: VENTURE[id][1] } : null;
  return readOf(PROGRAM, defId, id);
}

const POSTURE: By<Posture> = {
  invest: { innovation: [1, 'the money goes into its next products'], lowCost: [-0.5, 'bigger budgets raise its costs'], premium: [0.7, 'it keeps the products worth more'], acquirer: [-0.2, 'it builds growth you mean to buy'], cash: [-0.9, 'it spends the cash you mean to hand back'] },
  maintain: { lowCost: [0.2, 'steady volumes keep plants full'], premium: [0.4, 'budgets hold, so quality does'], acquirer: [0.4, 'a steady unit can take in what you buy'], cash: [0.7, 'steady profits and no new spending'] },
  harvest: { innovation: [-1, 'it starves the unit of R&D'], lowCost: [-0.2, 'old plants cost more to run'], premium: [-1, 'customers see the corners being cut'], cash: [1, 'it is run for cash'] },
  fix: { innovation: [-0.3, 'a turnaround has no time for new ideas'], lowCost: [1, 'it takes cost out for good'], premium: [-0.2, 'cuts can show in the service'], acquirer: [0.8, 'you are learning to turn businesses around'], cash: [0.4, 'better margins mean more cash'] },
  exit: { acquirer: [0.4, 'the money can buy something better'], cash: [0.6, 'the money goes back to shareholders'] },
};
/** How a posture fits. Investing in a unit with no growth left does nothing for a leader in innovation. */
export function postureStrategyFit(id: StrategyId, posture: Posture, stage: Stage): Read | null {
  if (id === 'innovation' && posture === 'invest' && (stage === 'mature' || stage === 'declining')) return { score: 0.3, why: 'it funds new products, though its market has little growth left' };
  if (id === 'innovation' && posture === 'harvest' && stage === 'declining') return { score: -0.2, why: 'it does no research, but it had little left to invent' };
  return readOf(POSTURE, posture, id);
}

const TRAIT: By<Trait> = {
  costCutter: { innovation: [-1, 'will cut the research first'], lowCost: [1, 'finds savings everywhere'], premium: [-1, 'will trim the service customers pay for'], acquirer: [0.4, 'takes out the doubled-up costs'], cash: [1, 'keeps every budget tight'] },
  empireBuilder: { lowCost: [-0.6, 'likes a bigger team, not a cheaper one'], acquirer: [1, 'wants the next deal, and pushes it through'], cash: [-1, 'wants to spend the cash'] },
  visionary: { innovation: [1, 'sees the next product before the customer does'], lowCost: [-0.6, 'bored by costs'], premium: [0.7, 'keeps the products ahead'], cash: [-0.7, 'always has something new to spend on'] },
  riskAverse: { innovation: [-0.8, 'says no to bets that might not work'], lowCost: [0.3, 'likes what is proven'], acquirer: [-0.8, 'slows every deal down'], cash: [0.8, 'likes sure cash more than big bets'] },
  streetDarling: { premium: [0.3, 'good at telling the story'], acquirer: [0.4, 'investors trust them with deals'], cash: [0.3, 'investors like hearing about payouts'] },
};
export const traitFit = (id: StrategyId, t: Trait): Read | null => readOf(TRAIT, t, id);
const STYLES: By<Style> = {
  grower: { innovation: [1, 'knows how to grow a new product'], lowCost: [-0.6, 'chases sales, not savings'], premium: [0.7, 'builds the business, not just this quarter'], cash: [-0.8, 'wants to invest, not collect'] },
  operator: { innovation: [-0.2, 'happier running than inventing'], lowCost: [0.8, 'keeps the plants full and cheap'], premium: [0.5, 'delivers the same quality every time'], acquirer: [0.2, 'can take on more to run'], cash: [1, 'gets steady cash out of a business'] },
  fixer: { innovation: [-0.7, 'cuts before planting'], lowCost: [1, 'takes cost out for good'], premium: [-0.6, 'cuts where customers can see'], acquirer: [1, 'turns around what you buy'], cash: [0.4, 'lifts margins'] },
};
export const styleFit = (id: StrategyId, x: Style): Read | null => readOf(STYLES, x, id);

/** What someone's traits do for the strategy, as one read: the strongest leads. */
export function leaderFit(id: StrategyId, traits: Trait[], style?: Style): Read | null {
  const reads = [...(style ? [styleFit(id, style)] : []), ...traits.map((t) => traitFit(id, t))].filter((x): x is Read => !!x);
  if (!reads.length) return null;
  const score = clamp(reads.reduce((a, x) => a + x.score, 0), -1, 1);
  const lead = reads.filter((x) => x.score * score > 0).sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0];
  return lead && Math.abs(score) >= 0.15 ? { score, why: lead.why } : null;
}

/** R&D against the usual budget (1.1 = a tenth more). */
export function rdFit(id: StrategyId, x: number): Read | null {
  const at = (score: number, why: string): Read | null => (Math.abs(score) < 0.1 ? null : { score: clamp(score, -1, 1), why });
  if (id === 'innovation') return x >= 1 ? at((x - 1) / 0.12, 'more research means more to launch') : at((x - 1) / 0.1, 'less research means less to launch');
  if (id === 'lowCost') return x > 1 ? at((1.02 - x) / 0.15, 'research is a cost your prices have to carry') : at((1 - x) / 0.12, 'lean research keeps prices low');
  if (id === 'premium') return x >= 0.97 ? at(0.4 + (x - 1) / 0.15, 'research keeps the products worth more') : at((x - 1) / 0.12, 'products fall behind, and then so do prices');
  if (id === 'acquirer') return x > 1.05 ? at((1.02 - x) / 0.15, 'it builds what you mean to buy') : null;
  if (id === 'cash') return x > 1 ? at((1.01 - x) / 0.12, 'it spends cash you mean to hand back') : at((1 - x) / 0.12, 'less spending, more cash');
  return null;
}

/** Prices against a year ago (0.02 = 2% up). */
export function priceFit(id: StrategyId, x: number): Read | null {
  const up = x >= 0.004;
  const down = x <= -0.004;
  const flat = !up && !down;
  if (id === 'innovation') return up ? { score: clamp(x / 0.02, 0.2, 0.7), why: 'new products can charge more' } : null;
  if (id === 'lowCost') return flat ? { score: 0.6, why: 'you hold prices while others raise them' } : down ? { score: 1, why: 'you win on price' } : { score: -clamp(x / 0.02, 0.3, 1), why: 'customers came to you for low prices' };
  if (id === 'premium') return up ? { score: clamp(x / 0.02, 0.3, 1), why: 'customers pay more for the better one' } : down ? { score: -1, why: 'a discount tells customers it isn’t special' } : null;
  if (id === 'cash') return up ? { score: clamp(x / 0.02, 0.2, 0.7), why: 'more cash from the same sales' } : down ? { score: -0.6, why: 'a discount gives cash away' } : null;
  return null;
}

export type CapitalPart = 'capex' | 'payout' | 'deals';
/** How each part of a capital plan fits. `done`: companies bought in the last two years. */
export function capitalFit(id: StrategyId, p: Pick<CapitalPlan, 'capex' | 'buyback' | 'dividend' | 'deals'>, state: CompanyState, done = 0): Partial<Record<CapitalPart, Read>> {
  const out: Partial<Record<CapitalPart, Read>> = {};
  const capex = CAPEX_STEPS.reduce((a, x) => (Math.abs(x - p.capex) < Math.abs(a - p.capex) ? x : a), 1 as number);
  const back = p.buyback / Math.max(1, marketCap(state));
  const reserve = p.deals / Math.max(1, marketCap(state));
  const put = (k: CapitalPart, score: number, why: string) => (out[k] = { score, why });
  if (id === 'innovation') {
    if (capex > 1) put('capex', 0.6, 'new products need new lines');
    if (capex < 1) put('capex', -0.6, 'new products get stuck waiting for old plants');
    if (back > 0.04) put('payout', -0.5, 'cash that could have paid for research');
  }
  if (id === 'lowCost') {
    if (capex > 1) put('capex', 1, 'modern plants make it cheaper');
    if (capex < 1) put('capex', -1, 'old plants cost more to run');
  }
  if (id === 'premium') {
    if (capex > 1) put('capex', 0.6, 'modern plants, better quality');
    if (capex < 1) put('capex', -0.8, 'quality slips in tired plants');
    if (reserve > 0.02) put('deals', -0.3, 'makers you buy blur the brand');
  }
  if (id === 'acquirer') {
    if (done) put('deals', 1, `you bought ${done === 1 ? 'a company' : `${done} companies`} in the last two years`);
    else if (reserve >= 0.01) put('deals', clamp(reserve / 0.03, 0.4, 0.7), 'cash is ready when the right company comes up');
    else put('deals', -0.6, 'no deals done, and no cash kept for one');
    if (back > 0.025) put('payout', -0.7, 'buybacks spend the money for deals');
  }
  if (id === 'cash') {
    if (back >= 0.01 || p.dividend > 0) put('payout', clamp(back / 0.03 + (p.dividend > 0 ? 0.3 : 0), 0.3, 1), 'the cash goes back to shareholders');
    else put('payout', -0.5, 'the cash isn’t reaching shareholders');
    if (p.dividend < 0) put('payout', -1, 'a dividend cut breaks the promise');
    if (capex > 1) put('capex', -0.8, 'extra plants eat the cash');
    if (capex < 1) put('capex', 0.7, 'less spending on plants, more cash');
    if (reserve > 0.02) put('deals', -0.5, 'deals spend the cash you mean to hand back');
  }
  return out;
}

// ------------------------------------------------------------------ the plan as it stands

export interface Piece {
  id: string;
  group: Group;
  /** "R&D 12% above normal". */
  label: string;
  score: number;
  why: string;
  /** What it adds to the fit, or takes from it: these add up to the whole. */
  points: number;
  /** For a piece that works against it: what to do. */
  fix?: string;
}

export interface FitRead {
  id: StrategyId;
  /** Every piece that makes a difference, the strongest first. */
  pieces: Piece[];
  /** Each kind of piece together, -1 to 1. */
  groups: Record<Group, number>;
  /** Where the fit is heading: 1 = everything pulls together, below 0 = more works against it than with it. */
  aim: number;
  best?: Piece;
  /** The next strongest, of another kind: the two boost each other. */
  second?: Piece;
  worst?: Piece;
}

type PlanState = Pick<Session, 'quarter' | 'state' | 'team' | 'capital' | 'deals' | 'records' | 'initiatives' | 'orders' | 'neutralTeam'> & { before?: Session['before'] };
export interface PlanParts {
  book: BuBook;
  /** The budgets that run this quarter, everything counted. */
  rd: Policy['rd'];
  programs: Initiative[];
  capital: CapitalPlan;
  /** Whole companies and bolt-ons bought in the last two years, this quarter's included. */
  deals: number;
}

/** Quarters a deal, or a program that worked, goes on counting. */
const DEAL_MEMORY = 8;
const PROGRAM_MEMORY = 4;

export const dealsLately = (list: { quarter: number }[], quarter: number) => list.filter((d) => quarter - d.quarter < DEAL_MEMORY).length;

/** R&D across the company against the usual budget. */
export function rdLevel(state: CompanyState, rd: Policy['rd']): number {
  let [now, usual] = [0, 0];
  state.units.forEach((u, i) => {
    if (u.gone) return;
    const base = state.config.units[i]!.rdRatio * u.quarterlyRevenue;
    now += base * (rd[u.id] ?? 1);
    usual += base;
  });
  return usual > 0 ? now / usual : 1;
}

/** Prices across the company against a year ago. */
export function priceMove(s: Pick<Session, 'records' | 'state'>): number {
  const now = s.records.at(-1)?.point;
  if (!now) return 0;
  // Like for like: half of a split group still has the whole group's prices of a year ago.
  const then = s.records.length >= 5 ? pointAt({ ...s, before: [] }, s.records.length - 5) : undefined;
  let [move, total] = [0, 0];
  for (const u of now.units) {
    if (u.revenue <= 0) continue;
    const was = then?.units.find((x) => x.id === u.id)?.price ?? 1;
    move += u.revenue * (u.price / (was > 0 ? was : 1) - 1);
    total += u.revenue;
  }
  return total > 0 ? move / total : 0;
}

/** Read every piece of a plan against a strategy. */
export function readFit(s: PlanState, id: StrategyId, plan: PlanParts): FitRead {
  const def = strategyDef(id);
  const groups: Record<Group, number> = { ...NONE };
  const pieces: Piece[] = [];
  if (id === 'mixed') return { id, pieces, groups, aim: 0 };
  /** Add a group's pieces: `raw` is each one's share of the group's score, which stops at -1 and 1. */
  const put = (group: Group, list: { id: string; label: string; read: Read; raw: number; fix?: string }[]) => {
    const sum = list.reduce((a, x) => a + x.raw, 0);
    const score = clamp(sum, -1, 1);
    groups[group] = score;
    // Past the limit, more of the same adds nothing: every piece on that side counts for a little less.
    const [plus, minus] = [list.filter((x) => x.raw > 0).reduce((a, x) => a + x.raw, 0), list.filter((x) => x.raw < 0).reduce((a, x) => a + x.raw, 0)];
    const over = sum - score;
    for (const x of list) {
      const raw = over > 0 && x.raw > 0 ? x.raw * (1 - over / plus) : over < 0 && x.raw < 0 ? x.raw * (1 - over / minus) : x.raw;
      pieces.push({ id: x.id, group, label: x.label, score: x.read.score, why: x.read.why, points: def.weight[group] * raw, ...(x.raw < 0 && x.fix ? { fix: x.fix } : {}) });
    }
  };
  const live = s.state.units.filter((u) => !u.gone);
  const total = live.reduce((a, u) => a + u.quarterlyRevenue, 0);

  put('programs', plan.programs.filter((a) => a.status === 'running' || (a.status === 'done' && s.quarter - (a.ended ?? a.start) <= PROGRAM_MEMORY)).flatMap((a) => {
    const read = programFit(id, a.defId);
    const title = initiativeTitle(a);
    return read ? [{ id: a.id, label: title, read, raw: read.score / 2, fix: a.status === 'running' ? `Kill ${title}, or let it finish and follow it with ${idea(id, plan.programs)}.` : `It has finished, so this passes. Follow it with ${idea(id, plan.programs)}.` }] : [];
  }));

  put('units', live.flatMap((u) => {
    const b = plan.book[u.id];
    if (!b) return [];
    const read = postureStrategyFit(id, b.posture, b.stage);
    const to = (['invest', 'fix', 'harvest', 'maintain'] as Posture[]).map((p) => ({ p, v: postureStrategyFit(id, p, b.stage)?.score ?? 0 })).filter((x) => x.v > (read?.score ?? 0)).sort((x, y) => y.v - x.v);
    const best = to[0]?.v === to[1]?.v ? to.find((x) => x.p === 'maintain') ?? to[0] : to[0];
    const calm = to.find((x) => x.p === 'maintain');
    const say = best ? postureDef(best.p).label : 'Maintain';
    return read ? [{ id: `unit-${u.id}`, label: `${shortOf(u.id)} on ${postureDef(b.posture).label}`, read, raw: (1.25 * read.score * u.quarterlyRevenue) / Math.max(1, total), fix: `Move ${shortOf(u.id)} to ${say}${calm && best && best.p !== 'maintain' ? ' or Maintain' : ''}${isReviewQuarter(s.quarter) ? ' in this quarter’s unit review' : ' at the next unit review, in Q1'}.` }] : [];
  }));

  const people = s.neutralTeam ? [] : [
    ...ROLES.map((r) => ({ e: s.team.seats[r], label: `${firstName(s.team.seats[r])}, your ${ROLE_INFO[r].title}`, style: undefined as Style | undefined, id: r as string })),
    ...live.flatMap((u) => (s.team.presidents?.[u.id] ? [{ e: s.team.presidents[u.id]!, label: `${s.team.presidents[u.id]!.name.split(' ')[0]}, who runs ${shortOf(u.id)}`, style: s.team.presidents[u.id]!.style as Style | undefined, id: `gp-${u.id}` }] : [])),
  ];
  put('leaders', people.flatMap((p) => {
    if ('interim' in p.e && p.e.interim) return [];
    const read = leaderFit(id, p.e.traits, p.style);
    return read ? [{ id: p.id, label: p.label, read, raw: read.score / 3.5, fix: `Hire someone who fits when you next fill the job, on the Team tab. Until then, make up for it: start ${idea(id, plan.programs)}.` }] : [];
  }));

  const rd = rdLevel(s.state, plan.rd);
  const rdRead = rdFit(id, rd);
  const off = Math.round(100 * (rd - 1));
  if (rdRead)
    put('rd', [{
      id: 'rd', label: off ? `R&D ${Math.abs(off)}% ${off > 0 ? 'above' : 'below'} normal` : 'R&D at its normal level', read: rdRead, raw: rdRead.score,
      fix: id === 'innovation' || id === 'premium' ? 'Put a growing unit on Invest, or say yes when more R&D comes up as a decision.' : 'Take a unit off Invest, or trim R&D when it comes up as a decision.',
    }]);

  const move = priceMove(s);
  const priceRead = priceFit(id, move);
  if (priceRead)
    put('prices', [{
      id: 'prices', label: Math.abs(move) < 0.004 ? 'Prices steady for a year' : `Prices ${pctDelta(Math.abs(move)).slice(1)} ${move > 0 ? 'up' : 'down'} in a year`, read: priceRead, raw: priceRead.score,
      fix: id === 'lowCost' ? 'Turn down the next price rise. Customers forget a raise after a year.' : 'Take the next price rise when it comes up as a decision.',
    }]);

  const cap = capitalFit(id, plan.capital, s.state, plan.deals);
  const now = isReviewQuarter(s.quarter) ? ' in this quarter’s capital plan' : ' in the next capital plan, in Q1';
  const name: Record<CapitalPart, string> = {
    capex: plan.capital.capex > 1 ? `Plant spending ${pct(plan.capital.capex - 1)} above normal` : `Plant spending ${pct(1 - plan.capital.capex)} below normal`,
    payout: plan.capital.dividend < 0 ? 'The dividend cut' : plan.capital.buyback > 0 ? 'Buybacks' : 'Payouts to shareholders',
    deals: plan.deals ? 'Companies you bought' : plan.capital.deals > 0 ? 'Cash kept for deals' : 'No money for deals',
  };
  const mend: Record<CapitalPart, string> = {
    capex: `Set capital spending ${plan.capital.capex > 1 ? 'back to Normal' : 'to Normal or more'}${now}.`,
    payout: id === 'cash' ? `Set aside more for buybacks or the dividend${now}.` : `Buy back less${now}.`,
    deals: id === 'acquirer' ? `Keep cash for acquisitions${now}, or buy the next company that fits.` : `Keep less for acquisitions${now}.`,
  };
  put('capital', (Object.entries(cap) as [CapitalPart, Read][]).map(([k, read]) => ({ id: `capital-${k}`, label: name[k], read, raw: read.score * (k === 'capex' ? 0.6 : 0.7), fix: mend[k] })));

  pieces.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const sum = pieces.reduce((a, p) => a + p.points, 0);
  const aim = sum > 0 ? Math.min(1, sum / FULL) ** TOGETHER : Math.max(-1, sum / FULL);
  const good = pieces.filter((p) => p.points > 0);
  const bad = pieces.filter((p) => p.points < 0);
  const second = good.find((p) => p.group !== good[0]!.group);
  return { id, pieces, groups, aim, ...(good[0] ? { best: good[0] } : {}), ...(second ? { second } : {}), ...(bad[0] ? { worst: bad[0] } : {}) };
}

export interface GroupRead {
  /** Pieces that work with the strategy, and against it. */
  with: number;
  against: number;
  /** Which way they pull together. 'none' when nothing here counts, or the two sides cancel out. */
  kind: 'with' | 'against' | 'none';
  say: string;
}
/** One box of the picture. It counts the same pieces the cards tag, so a split never reads as a clean fit. */
export function groupRead(fit: FitRead, group: Group): GroupRead {
  const list = fit.pieces.filter((p) => p.group === group);
  const [good, bad] = [list.filter((p) => p.points > 0).length, list.filter((p) => p.points < 0).length];
  const v = fit.groups[group];
  if (good && bad) return { with: good, against: bad, kind: v > 0.08 ? 'with' : v < -0.08 ? 'against' : 'none', say: `${good} fit${good === 1 ? 's' : ''}, ${bad} against` };
  const say = good ? (v > 0.6 ? 'Strong fit' : 'Fits') : bad ? (v < -0.6 ? 'Works against' : 'Some conflict') : 'No effect';
  return { with: good, against: bad, kind: good ? 'with' : bad ? 'against' : 'none', say };
}

/** A program to try: the one that fits best and isn't running. */
function idea(id: StrategyId, list: Initiative[]): string {
  return `“${initiativeDef(bestProgram(id, list)).name}”`;
}
/** The program that would help the strategy most, of those not running. */
export function bestProgram(id: StrategyId, list: Initiative[]): string {
  const on = new Set(running(list).map((a) => a.defId));
  const top = INITIATIVES.filter((d) => !on.has(d.id)).sort((a, b) => (programFit(id, b.id)?.score ?? 0) - (programFit(id, a.id)?.score ?? 0))[0]!;
  return top.id;
}

// ------------------------------------------------------------------ does it suit the company

export interface Suit {
  /** Of the usual gain. */
  x: number;
  read: 'well' | 'fair' | 'poor';
  why: string;
}

/** How much of a strategy's gain this company can get, and the reason, from what anyone can see. */
export function suitOf(s: { state: CompanyState }, book: BuBook, id: StrategyId): Suit {
  if (id === 'mixed') return { x: 0, read: 'fair', why: 'It asks nothing of the company.' };
  const live = s.state.units.filter((u) => !u.gone);
  const total = Math.max(1, live.reduce((a, u) => a + u.quarterlyRevenue, 0));
  const growing = live.reduce((a, u) => a + (['growth', 'emerging'].includes(book[u.id]?.stage ?? 'mature') ? u.quarterlyRevenue : 0), 0) / total;
  const year = s.state.trailing.slice(-4);
  const revenue = Math.max(1, year.reduce((a, t) => a + t.revenue, 0));
  const ebitda = year.reduce((a, t) => a + t.adjEbitda, 0);
  const margin = ebitda / revenue;
  const debt = ebitda > 0 ? (s.state.balance.debt - s.state.balance.cash) / ebitda : 6;
  const g = pct(growing);
  const [x, why] = ({
    innovation: [0.55 + 1.05 * growing, `growing units bring in ${growing < 0.005 ? 'none' : g} of your sales`],
    lowCost: [0.85 + 5 * clamp(0.19 - margin, -0.07, 0.09) + 0.25 * (0.5 - growing), `EBITDA margin is ${pct(margin, 1)}, ${margin < 0.19 ? 'so there is cost to take out' : 'so much of the cost is out already'}`],
    premium: [0.85 + 6 * clamp(margin - 0.185, -0.07, 0.08) + 0.2 * (growing - 0.4), `EBITDA margin is ${pct(margin, 1)}, ${margin >= 0.185 ? 'so customers already pay well' : 'so customers don’t pay up today'}`],
    acquirer: [1.4 - 0.32 * clamp(debt, 0, 3.5), debt <= 0 ? 'you have more cash than debt' : `debt is ${debt.toFixed(1)}x EBITDA, ${debt < 1.6 ? 'which leaves room to buy' : 'which leaves little room to buy'}`],
    cash: [1.35 - 0.85 * growing, `steady units bring in ${pct(1 - growing)} of your sales`],
  } as Record<Exclude<StrategyId, 'mixed'>, [number, string]>)[id];
  const c = clamp(x, 0.45, 1.4);
  return { x: c, read: c >= 1.05 ? 'well' : c >= 0.8 ? 'fair' : 'poor', why };
}

// ------------------------------------------------------------------ what it does

/** What a strategy adds to volume and margin at a level of fit, before the cycle, and what the cycle takes. */
export function worthOfFit(id: StrategyId, built: number, suit: number, regime?: MacroRegime): { volume: number; margin: number } {
  const def = strategyDef(id);
  // Pieces that fight each other cost you at any company.
  const k = built > 0 ? built * suit : built;
  const all = regime && def.exposed.includes(regime) ? clamp((built - ALL_IN) / (1 - ALL_IN), 0, 1) : 0;
  const plus = built < 0 ? { volume: Math.abs(def.gain.volume), margin: def.gain.margin } : def.gain;
  return { volume: k * plus.volume + all * def.hit.volume, margin: k * plus.margin + all * def.hit.margin };
}

/** The strategy in force this quarter: this year's pick in a first quarter. */
export const strategyNow = (s: Pick<Session, 'strategy' | 'strategyPick' | 'quarter'>): StrategyId => (isReviewQuarter(s.quarter) ? s.strategyPick : undefined) ?? s.strategy?.id ?? 'mixed';

/** A new year's pick: most of what was built for the old strategy is lost. */
export function repick(book: StrategyBook | undefined, id: StrategyId, quarter: number): StrategyBook | undefined {
  if (book?.id === id) return book;
  if (!book && id === 'mixed') return undefined;
  return { id, since: quarter, built: id === 'mixed' ? 0 : KEPT * Math.max(0, book?.built ?? 0), aim: 0, suit: 0, on: book?.on ?? {} };
}

/** One quarter on: the fit moves toward its aim, and volume and margins follow. Adds the change to the quarter's decisions. */
export function applyStrategy(fx: Fx, book: StrategyBook | undefined, state: CompanyState, aim: number, suit: number): StrategyBook | undefined {
  if (!book) return undefined;
  const built = aim > book.built ? Math.min(aim, book.built + BUILD) : Math.max(aim, book.built - UNDO);
  const goal = worthOfFit(book.id, built, suit, state.regime);
  const on: StrategyBook['on'] = {};
  let left = false;
  let sales = 0;
  for (const u of state.units) {
    if (u.gone) continue;
    sales += u.quarterlyRevenue;
    const was = book.on[u.id] ?? { volume: 0, margin: 0 };
    const step = (a: number, b: number) => (Math.abs(b - a) < 2e-4 ? b : a + FOLLOW * (b - a));
    const now = { volume: step(was.volume, goal.volume), margin: step(was.margin, goal.margin) };
    const v = (1 + now.volume) / (1 + was.volume) - 1;
    if (v) shock(fx, u.id, 'volume', v);
    if (now.margin !== was.margin) shock(fx, u.id, 'marginGain', now.margin - was.margin);
    on[u.id] = now;
    left ||= now.volume !== 0 || now.margin !== 0;
  }
  if (book.id === 'mixed') return left ? { ...book, built: 0, aim: 0, suit: 0, on } : undefined;
  add(fx, 'investment', FOCUS_COST * sales);
  return { ...book, built, aim, suit, on };
}

/** Quarters until the fit gets where it is heading. */
export const quartersToBuild = (b: Pick<StrategyBook, 'built'>, aim: number): number => Math.ceil(Math.abs(aim - b.built) / (aim > b.built ? BUILD : UNDO) - 1e-9);

/** Everything lined up, in words: "64% lined up", or "pulling apart". */
export const fitText = (x: number): string => (x < -0.02 ? 'pulling apart' : `${pct(Math.max(0, x))} lined up`);

/** This quarter's plan as it would run, decisions so far included. */
function planParts(s: Session, cards: CardState[]): PlanParts {
  const book = bookNow(s);
  const policy: Policy = { ...s.policy, rd: { ...s.policy.rd }, capex: { ...s.policy.capex }, sales: { ...s.policy.sales } };
  for (const c of cards) applyCardPolicy(s, c, policy);
  const rd = withBets(withPostures(policy, book), s.state, s.markets, s.bets).rd;
  const buying = s.offer && s.dealPick ? 1 : 0;
  return { book, rd, programs: withOrders(s), capital: s.capital, deals: dealsLately(s.deals, s.quarter) + buying };
}

/** The plan read against a strategy (the one in force, unless another is asked about). */
export const planFit = (s: Session, id: StrategyId = strategyNow(s), cards: CardState[] = s.cards): FitRead => readFit(s, id, planParts(s, cards));

/** The strategy this quarter, stepped on: its effects are added to `fx`. */
export function playStrategy(fx: Fx, cards: CardState[]): StrategyBook | undefined {
  const { s } = fx;
  const id = strategyNow(s);
  const book = repick(s.strategy, id, s.quarter);
  if (!book) return undefined;
  return applyStrategy(fx, book, s.state, planFit(s, id, cards).aim, suitOf(s, bookNow(s), id).x);
}

/** What an answer to a pricing or R&D decision does to the fit, once it is in the numbers. Null for everything else. */
export function answerFit(s: Session, c: CardState, choice: string): Read | null {
  const id = strategyNow(s);
  if (id === 'mixed' || !['pricing', 'rdBudget', 'rdOpening'].includes(c.kind)) return null;
  const [on, off] = [choice, 'pass'].map((x) => planParts(s, [{ ...c, choice: x }]));
  if (c.kind !== 'pricing') {
    const [a, b] = [rdLevel(s.state, on!.rd), rdLevel(s.state, off!.rd)];
    if (Math.abs(a - b) < 1e-6) return rdFit(id, b);
    const [now, then] = [rdFit(id, a)?.score ?? 0, rdFit(id, b)?.score ?? 0];
    if (Math.abs(now - then) < 0.02) return null;
    const way = rdFit(id, now > then === a > b ? 1.2 : 0.8);
    return way && { score: now - then, why: way.why };
  }
  const raise = cardRaise(choice);
  if (!raise) return null;
  return priceFit(id, raise);
}
/** The price change an answer stands for ("x0.02"). */
const cardRaise = (choice: string): number => { const x = Number(choice.replace(/^[a-z]+/i, '')); return Number.isFinite(x) ? x : 0; };

/** Pick the year's strategy (first quarters only, before the quarter is reported). */
export function setStrategy(s: Session, id: StrategyId): Session {
  if (s.phase !== 'briefing' || !isReviewQuarter(s.quarter)) return s;
  const { strategyPick: _was, ...rest } = s;
  return id === (s.strategy?.id ?? 'mixed') ? rest : { ...rest, strategyPick: id };
}
