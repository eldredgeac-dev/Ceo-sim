/**
 * Three named rivals in the same industrial sector. Each is a full engine company playing in the
 * same world as the player (same macro cycle and market moves, its own company luck), run by a
 * CEO with a style (data/rivals.ts, rivalceos.ts) that sets its budgets, debt and deals: it reacts to the
 * player's price moves, plans moves against the player, and bids for the same deals. Together they are the
 * peer group the player's TSR is measured against.
 */
import { smallness } from '../engine/accounting';
import { isBetQuarter, newMarkets, rivalBets, stepMarkets, withBets, withMarkets, type MarketBook, type MarketId } from './markets';
import { STYLES, type BossStyle } from '../data/rivals';
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { generateShockPath } from '../engine/macro';
import { pointsNow } from '../engine/restate';
import { averageOf, performance, standingParts, type Performance } from '../engine/standing';
import { splitPrice } from '../engine/attribution';
import { clamp, mean, minOperatingCash, netDebt, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';
import { DEFAULT_SANDBAG, createCompany, playQuarter, reportQuarter } from '../engine/sim';
import { Rng } from '../engine/rng';
import type { CompanyConfig, CompanyState, Decisions, EventKind, MacroRegime, QuarterShocks, UnitShock } from '../engine/types';

export type RivalStyle = 'matcher' | 'undercutter' | 'opportunist';

export interface RivalSpec {
  id: string;
  name: string;
  /** Name used in running text. */
  short: string;
  ticker: string;
  /** How it answers your prices with nobody in particular in charge (games from before rivals had CEOs). Else `habitOf`. */
  style: RivalStyle;
  /** Annual revenue by unit id. */
  revenue: Record<string, number>;
  marginShift: number;
  /** Debt as a multiple of the player's, scaled by size. Also the net debt it keeps, in turns of EBITDA. */
  leverage: number;
  blurb: string;
  /** Their color on the Street tab. */
  color: string;
}

export const RIVAL_SPECS: RivalSpec[] = [
  {
    id: 'vantrell',
    name: 'Vantrell Industries',
    short: 'Vantrell',
    ticker: 'VTRL',
    style: 'matcher',
    revenue: { industrial: 6000, electronics: 2200, consumer: 1800 },
    marginShift: -0.01,
    leverage: 0.9,
    blurb: 'The biggest industrial supplier.',
    color: '#8FB3E8',
  },
  {
    id: 'ostrander',
    name: 'Ostrander Materials',
    short: 'Ostrander',
    ticker: 'OSTR',
    style: 'opportunist',
    revenue: { industrial: 1000, electronics: 4900, consumer: 500 },
    marginShift: 0.01,
    leverage: 0.7,
    blurb: 'Electronics materials, with rich margins.',
    color: '#C9A2E6',
  },
  {
    id: 'bramwell',
    name: 'Bramwell Adhesives',
    short: 'Bramwell',
    ticker: 'BRWL',
    style: 'undercutter',
    revenue: { industrial: 2400, electronics: 400, consumer: 1500 },
    marginShift: -0.02,
    leverage: 1.5,
    blurb: 'Industrial and consumer tapes, with a lot of debt.',
    color: '#7FCFC4',
  },
];

/** The companies a career can start at, by the id each has as a rival once you have left it. The first is the standard one. */
export const HOMES: { id: string; name: string; short: string; ticker: string }[] = [
  { id: 'mcax', name: industrialCompany.name, short: 'Minnesota', ticker: industrialCompany.ticker },
  { id: 'hallmoor', name: 'Hallmoor Industries', short: 'Hallmoor', ticker: 'HLMR' },
  { id: 'corvane', name: 'Corvane Group', short: 'Corvane', ticker: 'CRVN' },
  { id: 'solvane', name: 'Solvane Materials', short: 'Solvane', ticker: 'SLVN' },
  { id: 'castrel', name: 'Castrel Holdings', short: 'Castrel', ticker: 'CSTL' },
  { id: 'fenwarrow', name: 'Fenwarrow & Sons', short: 'Fenwarrow', ticker: 'FNWR' },
  { id: 'ravensgate', name: 'Ravensgate Manufacturing', short: 'Ravensgate', ticker: 'RVGT' },
  { id: 'averholt', name: 'Averholt Corporation', short: 'Averholt', ticker: 'AVHC' },
  { id: 'lakemont', name: 'Lakemont Products', short: 'Lakemont', ticker: 'LKMP' },
  { id: 'brightwell', name: 'Brightwell Technologies', short: 'Brightwell', ticker: 'BWTX' },
];
const HOME_IDS = new Map(HOMES.map((h) => [h.id, h]));

/** The company your career starts at, as a rival once you have left it. */
const OLD_COMPANY: RivalSpec = {
  id: 'mcax',
  name: industrialCompany.name,
  short: 'Minnesota',
  ticker: industrialCompany.ticker,
  style: 'matcher',
  revenue: { industrial: 4500, electronics: 3500, consumer: 2000 },
  marginShift: 0,
  leverage: 1,
  blurb: 'Your first company. Whoever followed you runs what you built.',
  color: '#E8B04B',
};
export const rivalSpec = (id: string): RivalSpec => {
  const home = HOME_IDS.get(id);
  return home ? { ...OLD_COMPANY, ...home } : RIVAL_SPECS.find((r) => r.id === id)!;
};
/** How a rival answers price moves: its CEO's habit. */
export const habitOf = (r: Pick<RivalState, 'id' | 'boss'>): RivalStyle => (r.boss ? STYLES[r.boss.style].habit : rivalSpec(r.id).style);
/** The business that brings in most of a rival's sales. */
export const mainUnit = (r: RivalState): string => [...r.state.units].sort((a, b) => b.quarterlyRevenue - a.quarterlyRevenue)[0]!.id;

/** The rivals' CEOs are not new: no honeymoon. */
const RIVAL_STREET = { ...defaultStreetParams, honeymoonQuarters: 0 };

/**
 * What the rivals' own improvement programs add each quarter, per unit: gross margin (into margin
 * drift, which decays 10% a quarter) and annual growth (into the trend, which decays 5%). A player who
 * runs no programs of their own falls behind; one who runs them well pulls ahead.
 */
export const RIVAL_PROGRESS = { margin: 0.0002, trend: 0.0001 };

/**
 * What their progress costs you: as they get better, your customers ask for more. Each of your units
 * loses this much gross margin a quarter (into margin drift, so it levels off at about ten times this).
 * Standing still loses ground; good programs and good calls more than make it up.
 */
export const RIVAL_PRESSURE = 0.00285;
/** Competition squeezes the rivals too: what each of their units loses a quarter. Less than you, as they set much of the pace. */
export const RIVAL_SQUEEZE = 0.0008;
/** Where that settles: the gross margin a business has lost for good once it has been yours for a few years. */
export const PRESSURE_SETTLED = 10 * RIVAL_PRESSURE;

/** A market leader sets the pace and loses less of it; a follower is squeezed harder. */
const PRESSURE_ON = { leader: 0.7, contender: 1, follower: 1.25 };

/** In jobs begun before 2027-01-02 a small company loses this much more, and less as it grows. It hid what its leaders' pay was hiding (execs.ts): both are gone now. */
export const SMALL_PRESSURE = 0.9;

/** Add that pressure to your quarter. Everyone sees it coming, so next quarter's plan carries it too. */
export function addPressure(d: Decisions, state: CompanyState, old = false): void {
  const x = ((d.extras ??= {}).units ??= {});
  d.extras.pressure = {};
  for (const u of state.units) {
    if (u.gone) continue;
    const c = state.config.units.find((x) => x.id === u.id);
    // The thinner the margin, the less there is to squeeze.
    const rich = !old ? 0 : c ? Math.min(1, Math.max(0.2, (c.grossMargin - c.sgaRatio - c.rdRatio) / 0.18)) : 1;
    const p = (1 + SMALL_PRESSURE * smallness(state) ** 2 * rich) * RIVAL_PRESSURE * PRESSURE_ON[state.config.units.find((c) => c.id === u.id)?.position ?? 'contender'];
    (x[u.id] ??= {}).margin = (x[u.id]!.margin ?? 0) - p;
    d.extras.pressure[u.id] = p;
  }
}

export type RivalMoveKind =
  | 'matched' // matched the player's price rise
  | 'held' // held price while the player raised
  | 'undercut' // cut price under the player's raise
  | 'followedCut' // matched the player's price cut
  | 'priceCut' // started a price cut on its own
  | 'courting' // courting one of the player's customers
  | 'poachTalent' // hiring away the player's engineers
  | 'acquired' // bought a business the player passed on or lost
  | 'wonBusiness' // won business the player gave up
  | 'lostBusiness' // lost business to the player
  | 'launched' // launched a product aimed at the player
  | 'entered' // opened up in one of the player's markets
  | 'sold'; // sold the player a business

export interface RivalMove {
  /** Quarter (0-based) in which the move happened. */
  quarter: number;
  kind: RivalMoveKind;
  unitId?: string;
  /** Size of the move (price change, $M of revenue). */
  size?: number;
}

/** The person who runs a rival (rivalceos.ts). */
export interface Boss {
  id: string;
  name: string;
  age: number;
  style: BossStyle;
  /** How good they are at the job, 0 to 100: a weak one's plans flop more often. */
  skill: number;
  /** The quarter they took over (below zero: before you came). */
  since: number;
  /** How they feel about you, −100 to 100. */
  mind: number;
  /** Where they ran things before, if you would know it. */
  from?: string;
}
/** Something between you and a rival. */
export interface Between {
  quarter: number;
  text: string;
  v: number;
}

export interface RivalState {
  id: string;
  /** Who runs it. Missing in quarters played before rivals had CEOs. */
  boss?: Boss;
  /** What has happened between you, newest last. */
  past?: Between[];
  state: CompanyState;
  /** Quarter-end prices, index 0 = opening price. */
  prices: number[];
  /** Buy-and-hold units with dividends reinvested, index 0 = 1. */
  tsrUnits: number[];
  /** Shares outstanding (millions), index 0 = when your tenure began (missing in older saves until investors.ts fills it in). */
  shares?: number[];
  /** Recent moves, newest last. */
  moves: RivalMove[];
  /** Last played quarter at a glance. */
  last?: {
    priceReturn: number;
    surprise: number;
    events: EventKind[];
    revenueGrowth: number;
    /** The parts of `priceReturn` from its own EPS, and from the market and rates in its P/E (missing in older saves). */
    fromEps?: number;
    fromMarket?: number;
  };
  /**
   * A company you ran and left worth less than you found it: the share of its value that was left, below 1 (`leftOf` in career.ts).
   * It counts for that much in every average of the rivals' stocks (`countsFor`), so its rebound can't swamp them. Missing: it counts in full.
   */
  weight?: number;
  /** Trailing EPS when your tenure began (missing in older saves). */
  startEps?: number;
  /** Its bets on end markets this year, and how far they have got (none until its first quarter against you). */
  bets?: MarketId[];
  markets?: MarketBook;
}

/** Effects the player's choices have on a rival this quarter. */
export interface RivalEffect {
  rivalId: string;
  unitId: string;
  /** Revenue moved to (+) or from (-) the rival, $M a year. */
  revenue?: number;
  acquisition?: { price: number; annualRevenue: number };
  move?: RivalMoveKind;
  /** A change of its own price in the unit. */
  price?: number;
  /** What the move costs it, $M. */
  cost?: number;
  /** A business it sold you: the price it got, and the annual revenue that left. */
  sold?: { price: number; annualRevenue: number };
}

/** How big the rivals are against the company you start at, when it isn't a large one. The next step up is never far, and the giant is. */
const AGAINST: Record<'small' | 'mid', Record<string, number>> = { small: { bramwell: 1.1, ostrander: 2.5, vantrell: 6 }, mid: { bramwell: 0.9, ostrander: 1.5, vantrell: 3 } };

function rivalConfig(spec: RivalSpec, beside?: Beside): CompanyConfig {
  const base = industrialCompany;
  const usual = Object.values(spec.revenue).reduce((a, b) => a + b, 0);
  const total = beside ? beside.sales * AGAINST[beside.size][spec.id]! : usual;
  const baseTotal = base.units.reduce((a, u) => a + u.annualRevenue, 0);
  const k = total / baseTotal;
  return {
    ...base,
    name: spec.name,
    ticker: spec.ticker,
    units: base.units.map((u) => ({ ...u, annualRevenue: ((spec.revenue[u.id] ?? 0) * total) / usual, grossMargin: u.grossMargin + spec.marginShift })),
    sharesOutstanding: base.sharesOutstanding * k,
    cash: base.cash * k,
    debt: base.debt * k * spec.leverage,
    goodwill: base.goodwill * k,
    paidInCapital: base.paidInCapital * k,
    ...(beside ? { sized: beside.size } : {}),
  };
}

const shockCache = new Map<string, QuarterShocks[]>();
/** A rival's world: the player's macro and market draws, its own company luck. */
function rivalShocks(seed: number, index: number, quarters: number, player: (q: number) => QuarterShocks, q: number): QuarterShocks {
  const key = `${seed}:${index}`;
  let path = shockCache.get(key);
  if (!path) {
    path = generateShockPath(seed * 7 + 1009 * (index + 1), quarters, industrialCompany.units.length).shocks;
    shockCache.set(key, path);
  }
  const own = path[q]!;
  const p = player(q);
  return { ...own, regimeDraw: p.regimeDraw, market: p.market };
}

/** The company the rivals are sized against, when a career starts at a smaller one. */
export interface Beside {
  size: 'small' | 'mid';
  sales: number;
}
export function newRivals(startRegime: MacroRegime, beside?: Beside): RivalState[] {
  return RIVAL_SPECS.map((spec) => {
    const state = createCompany(rivalConfig(spec, beside), defaultEngineParams, defaultStreetParams, startRegime);
    return { id: spec.id, state, prices: [state.street.price], tsrUnits: [1], shares: [state.sharesOutstanding], moves: [], startEps: ttmAdjustedEps(state) };
  });
}

/** Annual revenue of a rival's unit. */
export const rivalUnitRevenue = (r: RivalState, unitId: string) =>
  4 * (r.state.units.find((u) => u.id === unitId)?.quarterlyRevenue ?? 0);

/** The rival with the most revenue in a unit (the one that competes hardest there). */
export function mainRival(rivals: RivalState[], unitId: string, rng?: Rng): RivalState {
  const ranked = [...rivals].sort((a, b) => rivalUnitRevenue(b, unitId) - rivalUnitRevenue(a, unitId));
  if (rng && rng.next() < 0.35) return ranked[1] ?? ranked[0]!;
  return ranked[0]!;
}

export interface PriceReaction {
  /** Player's extra share loss (+) or regained share (-) by unit, from rivals' responses. */
  playerShare: Record<string, number>;
  /** Each rival's price change by unit this quarter. */
  rivalPrice: Record<string, Record<string, number>>;
  moves: { rivalId: string; move: RivalMove }[];
}

/**
 * How the rivals answer the player's price moves this quarter. A rival that matches a raise takes
 * back much of the share the player would have lost; one that undercuts takes more of it.
 */
export function reactToPrices(
  rivals: RivalState[],
  playerPrice: Record<string, number>,
  quarter: number,
  rng: Rng,
  longMinusShort: number,
): PriceReaction {
  const out: PriceReaction = { playerShare: {}, rivalPrice: {}, moves: [] };
  for (const [unitId, x] of Object.entries(playerPrice)) {
    if (Math.abs(x) < 0.005) continue;
    const total = rivals.reduce((a, r) => a + rivalUnitRevenue(r, unitId), 0);
    for (const r of rivals) {
      const w = total > 0 ? rivalUnitRevenue(r, unitId) / total : 0;
      if (w < 0.08) continue;
      const style = habitOf(r);
      const roll = rng.next();
      let kind: RivalMoveKind;
      let price = 0;
      if (x > 0) {
        const matchOdds = style === 'matcher' ? 0.8 : style === 'opportunist' ? 0.35 : 0.2;
        const undercutOdds = style === 'undercutter' ? 0.5 : 0.08;
        if (roll < matchOdds) {
          kind = 'matched';
          price = x;
          out.playerShare[unitId] = (out.playerShare[unitId] ?? 0) - 0.6 * w * longMinusShort * x;
        } else if (roll < matchOdds + undercutOdds) {
          kind = 'undercut';
          price = -0.015;
          out.playerShare[unitId] = (out.playerShare[unitId] ?? 0) + 0.4 * w * longMinusShort * x;
        } else {
          kind = 'held';
        }
      } else {
        const followOdds = style === 'undercutter' ? 0.9 : style === 'matcher' ? 0.65 : 0.3;
        if (roll < followOdds) {
          kind = 'followedCut';
          price = x;
          out.playerShare[unitId] = (out.playerShare[unitId] ?? 0) - 0.6 * w * longMinusShort * x;
        } else {
          kind = 'held';
        }
      }
      if (price !== 0) (out.rivalPrice[r.id] ??= {})[unitId] = price;
      out.moves.push({ rivalId: r.id, move: { quarter, kind, unitId, size: x } });
    }
  }
  return out;
}

/** The unit whose customers a rival goes after. */
const courted = (rng: Rng) => {
  const x = rng.next();
  return x < 0.45 ? 'industrial' : x < 0.8 ? 'electronics' : 'consumer';
};

/** In quarters from before rivals had CEOs: moves a rival starts on its own this quarter (they show up as the player's cards next quarter). */
export function rivalInitiatives(rivals: RivalState[], regime: MacroRegime, quarter: number, rng: Rng, morale = 65): { rivalId: string; move: RivalMove }[] {
  const out: { rivalId: string; move: RivalMove }[] = [];
  for (const r of rivals) {
    const style = habitOf(r);
    const focus = mainUnit(r);
    const hard = regime === 'recession' || regime === 'late';
    const roll = rng.next();
    // A rival already priced well below where it started can't afford another cut.
    const cheap = (r.state.units.find((u) => u.id === focus)?.priceIndex ?? 1) < 0.97;
    const cut = cheap ? 0 : style === 'undercutter' ? (hard ? 0.2 : 0.09) : style === 'matcher' ? 0.03 : 0.02;
    const court = style === 'opportunist' ? 0.1 : 0.04;
    // Headhunters go where people are unhappy.
    const poach = (style === 'opportunist' ? 0.13 : 0.08) * clamp(1 + 0.025 * (65 - morale), 0.6, 1.9);
    if (roll < cut) out.push({ rivalId: r.id, move: { quarter, kind: 'priceCut', unitId: focus, size: -0.03 } });
    else if (roll < cut + court) out.push({ rivalId: r.id, move: { quarter, kind: 'courting', unitId: courted(rng) } });
    else if (roll < cut + court + poach) out.push({ rivalId: r.id, move: { quarter, kind: 'poachTalent', unitId: rng.next() < 0.6 ? 'electronics' : 'industrial' } });
  }
  return out;
}

/** The industrial norm for stock comp (BENCHMARKS.md): the rivals' managements pay it every year. */
const RIVAL_SBC = 0.009;
const RIVAL_DILUTION = 0.008;

/** A rival whose margins have collapsed cuts costs until they are back above this: nobody runs a company into the ground for ten years. */
const RESCUE_MARGIN = 0.1;
const repairs = (state: CompanyState): number => {
  const revenue = state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);
  return clamp(0.2 * (RESCUE_MARGIN - ttmEbitda(state) / Math.max(1, revenue)), 0, 0.012);
};
/**
 * A rival keeps a normal amount of debt, in turns of EBITDA (its `leverage`), and buys back stock with what it doesn't need: a
 * quarter of the gap each quarter, never more than 3% of the company. A rival that only paid debt down would hardly feel a slump.
 */
const spareCash = (r: RivalState): number => {
  const s = r.state;
  return clamp(0.25 * (Math.max(0.3, rivalSpec(r.id).leverage + (r.boss ? STYLES[r.boss.style].leverage : 0)) * Math.max(0, ttmEbitda(s)) - netDebt(s)), 0, 0.03 * s.street.price * s.sharesOutstanding);
};
/**
 * The plant a rival still has to build this quarter to keep up with its orders ($M). Without it, it ran short in good years and
 * lost margin, and a slump that took the orders away gave that margin back: it hardly felt the slump.
 */
const buildsPlant = (s: CompanyState): number => {
  const sum = (f: (u: CompanyState['units'][number], c: CompanyConfig['units'][number]) => number) => s.units.reduce((a, u, i) => a + f(u, s.config.units[i]!), 0);
  const needs = sum((u, c) => 4 * c.capitalIntensity * u.quarterlyRevenue);
  const planned = sum((u, c) => c.capexRatio * u.quarterlyRevenue);
  return Math.max(0, needs - s.balance.ppe * (1 - defaultEngineParams.quarterlyDepreciationRate) - planned);
};
/** How good a rival's CEO is, from −1 to 1 (0 = ordinary). */
const edge = (b: Boss): number => clamp((b.skill - 60) / 25, -1, 1);
/** What a good CEO's improvement programs add on top of the usual each quarter, at the very best (a weak one's take it away). */
const BOSS_PROGRESS = { margin: 0.00025, trend: 0.0002 };
/** The quarter of the year in which a small business is bought. */
const BOSS_MOVES_IN = 2;
/** What a dealmaker buys this quarter: a business of 2 to 5% of its sales, at the going price for one, dearer for a poor buyer. */
function bossBuys(seed: number, r: RivalState, quarter: number): { unitId: string; price: number; annualRevenue: number; saves: number } | null {
  const b = r.boss;
  if (!b || quarter % 4 !== BOSS_MOVES_IN) return null;
  const rng = new Rng(seed * 311 + quarter * 1747 + r.id.length * 97 + r.id.charCodeAt(0));
  rng.next();
  const ebitda = ttmEbitda(r.state);
  if (rng.next() >= STYLES[b.style].buys || ebitda <= 0 || netDebt(r.state) > 3 * ebitda) return null;
  const sales = r.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  const revenue = (0.02 + 0.03 * rng.next()) * sales;
  let x = rng.next() * sales;
  const u = r.state.units.find((y) => (x -= 4 * y.quarterlyRevenue) <= 0) ?? r.state.units[0]!;
  const worth = (revenue / sales) * (r.state.street.price * r.state.sharesOutstanding + netDebt(r.state));
  return { unitId: u.id, annualRevenue: revenue, price: worth * (1.1 - 0.14 * edge(b)), saves: 0.025 * revenue * (1 + 0.6 * edge(b)) };
}
/** What a rival borrows for its buybacks: only what its cash can't cover. */
const borrows = (s: CompanyState, buyback: number): number => Math.max(0, buyback - Math.max(0, s.balance.cash - minOperatingCash(s)));

/** Play one quarter for every rival. */
export function stepRivals(
  rivals: RivalState[],
  seed: number,
  quarters: number,
  quarter: number,
  playerShocks: (q: number) => QuarterShocks,
  prices: Record<string, Record<string, number>>,
  effects: RivalEffect[],
  moves: { rivalId: string; move: RivalMove }[],
): RivalState[] {
  // Everyone reports first, then the Street reacts: a miss the other rivals shared costs a rival less trust too.
  const quarterOf = rivals.map((r, i) => {
    // They sell into the same end markets as you, and bet on them once a year too.
    const book = r.markets ?? newMarkets(r.state);
    const bets = isBetQuarter(quarter) || !r.bets ? rivalBets(seed, r.id, r.state, book, quarter) : r.bets;
    const markets = stepMarkets(seed, r.state, book, bets, quarter);
    // Their CEO's style sets the budgets, on the same levers as yours.
    const style = r.boss && STYLES[r.boss.style];
    const all = (x: number) => Object.fromEntries(r.state.units.map((u) => [u.id, x]));
    const budgets = withBets({ rd: all(style?.rd ?? 1), capex: all(style?.capex ?? 1), sales: all(style?.sales ?? 1) }, r.state, book, bets);
    const units: Decisions['units'] = {};
    for (const u of r.state.units) {
      // After a price war, a rival works its prices back up toward where it started. It doesn't
      // drift up behind the player's raises: it only follows those by matching, which is a move
      // of its own (and a visible one).
      // A price fighter settles lower, and only comes down that far a little at a time.
      const gap = (style?.price ?? 1) / u.priceIndex - 1;
      const drift = gap > 0.005 ? Math.min(0.02, 0.4 * gap) : gap < -0.005 && style && style.price < 1 ? Math.max(-0.006, 0.4 * gap) : 0;
      units[u.id] = { rdMultiplier: budgets.rd[u.id]!, capexMultiplier: budgets.capex[u.id]!, salesMultiplier: budgets.sales[u.id]!, priceChange: prices[r.id]?.[u.id] ?? drift };
    }
    // The rivals' managements run improvement programs too: a steady inflow of margin and growth
    // that builds to a plateau (margin drift decays, so it settles near step / (1 - persistence)).
    const shocks: Record<string, UnitShock> = {};
    const repair = repairs(r.state);
    const good = r.boss ? edge(r.boss) : 0;
    for (const u of r.state.units) shocks[u.id] = { margin: RIVAL_PROGRESS.margin - RIVAL_SQUEEZE + repair + good * BOSS_PROGRESS.margin, trend: RIVAL_PROGRESS.trend + good * BOSS_PROGRESS.trend, volume: markets.units[u.id]?.seen ?? 0 };
    const acquisitions: { unitId: string; price: number; annualRevenue: number }[] = [];
    let debt = 0;
    let opex = 0;
    const buys = bossBuys(seed, r, quarter);
    if (buys) {
      acquisitions.push({ unitId: buys.unitId, price: buys.price, annualRevenue: buys.annualRevenue });
      debt += buys.price;
      shocks[buys.unitId]!.margin! += buys.saves / Math.max(1, rivalUnitRevenue(r, buys.unitId));
    }
    for (const e of effects) {
      if (e.rivalId !== r.id) continue;
      const rev = rivalUnitRevenue(r, e.unitId);
      if (e.revenue && rev > 0) {
        const sh = (shocks[e.unitId] ??= {});
        sh.volume = (sh.volume ?? 0) + e.revenue / rev;
      }
      if (e.acquisition) {
        acquisitions.push({ unitId: e.unitId, ...e.acquisition });
        debt += e.acquisition.price;
      }
      opex += e.cost ?? 0;
      if (e.sold && rev > 0) {
        const sh = (shocks[e.unitId] ??= {});
        sh.volume = (sh.volume ?? 0) - Math.min(0.6, e.sold.annualRevenue / rev);
        debt -= e.sold.price;
      }
    }
    const buyback = spareCash(r);
    const d: Decisions = {
      units,
      costCutProgram: 0,
      buyback,
      debtChange: Math.max(debt, -r.state.balance.debt) + borrows(r.state, buyback),
      dividendPerShare: r.state.dividendPerShare,
      guidanceSandbag: DEFAULT_SANDBAG,
      extras: { units: shocks, acquisitions, capex: buildsPlant(r.state), ...(opex ? { opex } : {}) },
      // Rivals pay the industrial norm in stock too: SBC about 0.9% of revenue, about 0.8% dilution a year.
      workforce: {
        sbc: RIVAL_SBC * r.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0),
        opex: -RIVAL_SBC * r.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0),
        sharesIssued: (RIVAL_DILUTION / 4) * r.state.sharesOutstanding,
      },
    };
    const shock = withMarkets(rivalShocks(seed, i, quarters, playerShocks, quarter), r.state, markets);
    return { buys, bets, markets: markets.book, d, shock, reported: reportQuarter(r.state, d, shock, defaultEngineParams) };
  });
  const perf = rivals.map((r, i) => performanceWith(r.state, quarterOf[i]!.reported));
  return rivals.map((r, i) => {
    const { buys, d, shock, reported, bets, markets } = quarterOf[i]!;
    const prevRevenue = r.state.trailing[r.state.trailing.length - 1]!.revenue;
    const others = quarterOf.filter((_, j) => j !== i).map((x) => x.reported.surprise);
    const out = playQuarter(r.state, d, shock, defaultEngineParams, RIVAL_STREET, { reported, ...(others.length ? { surprise: mean(others), standing: standingParts(perf[i]!, averageOf(perf.filter((_, j) => j !== i)), RIVAL_STREET) } : {}) });
    const rec = out.record;
    const split = splitPrice(rec, RIVAL_STREET);
    const points = Math.abs(split.total) > 1e-9 ? rec.priceReturn / split.total : 1;
    const own = moves.filter((m) => m.rivalId === r.id).map((m) => m.move);
    const fromEffects = effects
      .filter((e) => e.rivalId === r.id && e.move)
      .map((e) => ({ quarter, kind: e.move!, unitId: e.unitId, size: e.acquisition?.annualRevenue ?? e.sold?.annualRevenue ?? e.price ?? e.revenue }));
    if (buys) own.push({ quarter, kind: 'acquired', unitId: buys.unitId, size: buys.annualRevenue });
    return {
      ...r,
      bets,
      markets,
      state: out.state,
      prices: [...r.prices, rec.price],
      tsrUnits: [...r.tsrUnits, r.tsrUnits[r.tsrUnits.length - 1]! * (1 + rec.dividendPerShare / rec.price)],
      ...(r.shares ? { shares: [...r.shares, rec.sharesOutstanding] } : {}),
      moves: [...r.moves, ...own, ...fromEffects].slice(-10),
      last: {
        priceReturn: rec.priceReturn,
        surprise: rec.surprise,
        events: rec.events.map((e) => e.kind),
        revenueGrowth: rec.income.revenue / prevRevenue - 1,
        fromEps: split.eps * points,
        fromMarket: split.causes.market * points,
      },
    };
  });
}

/** How a company is doing once a quarter that has just been reported is in. */
export const performanceWith = (state: CompanyState, reported: ReturnType<typeof reportQuarter>): Performance => performance([...pointsNow(state), reported.result.point], reported.result.balance, state.config.taxRate);
/** The same as the company stands. */
export const performanceOf = (state: CompanyState): Performance => performance(pointsNow(state), state.balance, state.config.taxRate);

/** The rivals' average EPS surprise in the quarter just played: how much of a miss hit the whole sector. */
export const peerSurprise = (rivals: RivalState[]): number | undefined => {
  const xs = rivals.flatMap((r) => (r.last ? [r.last.surprise] : []));
  return xs.length ? mean(xs) : undefined;
};

/** Total return multiple of a rival since the tenure began. */
export function rivalTsr(r: RivalState, quarter: number): number {
  return (r.tsrUnits[quarter]! * r.prices[quarter]!) / r.prices[0]!;
}

/** The latest move of a kind, if it happened in the given quarter. */
export function moveIn(rivals: RivalState[], kind: RivalMoveKind, quarter: number): { rival: RivalState; move: RivalMove } | undefined {
  for (const r of rivals) {
    const m = [...r.moves].reverse().find((x) => x.kind === kind && x.quarter === quarter);
    if (m) return { rival: r, move: m };
  }
  return undefined;
}

/** Left with less than this share of its value, a company doesn't count: at pennies a share, any bounce or dividend is a return of thousands of percent. */
const WORTHLESS = 0.1;
/** How much a rival counts in the average of their stocks, 1 for most. */
export const countsFor = (r: RivalState): number => ((r.weight ?? 1) < WORTHLESS ? 0 : (r.weight ?? 1));

/** The rivals' average of something about their stocks: equal money in each, less in one you wrecked and left (`weight`). */
export function rivalMean(rivals: RivalState[], f: (r: RivalState, i: number) => number): number {
  // Next to nothing instead of nothing, so there is still an average if you have wrecked them all.
  const weigh = (r: RivalState) => countsFor(r) || 1e-9;
  const all = rivals.reduce((a, r) => a + weigh(r), 0);
  return all ? rivals.reduce((a, r, i) => a + weigh(r) * f(r, i), 0) / all : 0;
}

/** Average total-return multiple of the peer group since the tenure began. */
export function peerTsr(rivals: RivalState[], quarter: number): number {
  if (rivals.length === 0) return 1;
  return rivalMean(rivals, (r) => rivalTsr(r, Math.min(quarter, r.prices.length - 1)));
}
