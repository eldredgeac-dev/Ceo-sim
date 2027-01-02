/**
 * End markets and priority bets (design doc §5.4). Every unit sells into a few of ten markets. Each has
 * a trend, its own answer to the economy and to interest rates, luck of its own and the odd shock, the
 * same for you and your rivals. Once a year you may bet on up to three: R&D, sales and capex shift
 * toward them, you win share there, and what the market does reaches you harder, both ways.
 *
 * What is already visible when a quarter opens is in everyone's forecasts. The rest is a surprise, to
 * the CFO and the Street alike. Deterministic: every draw is fixed by the seed.
 */
import { open } from './size';
import { MARKETS, MIX, type MarketDef, type MarketId } from '../data/markets';
import { SPLITS, TARGET_BY_ID } from '../data/targets';
import { industrialCompany as COMPANY } from '../data/industrial';
import { clamp } from '../engine/metrics';
import type { CompanyState, Decisions, MacroRegime, QuarterShocks } from '../engine/types';
import { hasTrait, normalOf, seat, uniformOf, type Exec } from './execs';
import { errorAt, skillOf } from './reads';
import type { Policy, Session } from './session';

export { MARKETS, type MarketDef, type MarketId };
export const MAX_BETS = 3;
const DEFS = Object.fromEntries(MARKETS.map((m) => [m.id, m])) as Record<MarketId, MarketDef>;
export const marketDef = (id: MarketId) => DEFS[id];

type Mix = Partial<Record<MarketId, number>>;
export interface MarketPoint {
  quarter: number;
  /** Each market's growth that quarter, a year's rate. */
  growth: Record<MarketId, number>;
}
export interface MarketBook {
  /** How far each push has got, 0 to 1. */
  tilt: Mix;
  /** Where each unit's sales go now. */
  mix: Record<string, Mix>;
  past: MarketPoint[];
}

/** How much of a market's surprise reaches a company that hasn't bet on it. */
const PULL = 0.3;
/** What a full push adds: this much more of the market's growth, up or down. */
const BET = 0.6;
/** What a full push costs everything else: a year's growth, company-wide, for attention and money moved away. */
const DRAG = 0.0035;
/** How far one bet, two or three can each be pushed. */
const PUSH = [1, 0.75, 0.6];
const RAMP_UP = 0.17;
const RAMP_DOWN = 0.1;
/** How hard the budgets follow the bets. */
const SHIFT = 0.35;
/** Memory of a market's own luck from quarter to quarter. */
const MEMORY = 0.7;
const SHOCK_ODDS = 0.03;
const SHOCK_FADE = 0.7;
const LOOK_BACK = 14;

// ------------------------------------------------------------------ the markets

interface News {
  noise: number;
  shock: number;
}
interface Tape {
  phase: number;
  /** By quarter, from LOOK_BACK quarters before you start. */
  news: News[];
  /** What `luckOf` has worked out, by quarter and by the last news known. Every forecast asks again. */
  luck: Map<number, number>;
}
const tapes = new Map<number, Record<MarketId, Tape>>();
/** Every market's own news for a world: its luck each quarter, and now and then a shock. */
function tapeOf(seed: number, m: MarketDef): Tape {
  let all = tapes.get(seed);
  if (!all) {
    if (tapes.size > 50) tapes.clear();
    all = Object.fromEntries(MARKETS.map((d) => [d.id, { phase: uniformOf(`${seed}|${d.id}|phase`), news: [], luck: new Map() }])) as unknown as Record<MarketId, Tape>;
    tapes.set(seed, all);
  }
  return all[m.id];
}
function newsOf(seed: number, m: MarketDef, q: number): News {
  const { news } = tapeOf(seed, m);
  while (news.length <= q + LOOK_BACK) {
    const at = news.length - LOOK_BACK;
    const key = `${seed}|market|${m.id}|${at}`;
    const hit = at >= 0 && uniformOf(`${key}|hit`) < SHOCK_ODDS;
    const size = 0.04 + m.vol * (0.8 + uniformOf(`${key}|size`));
    news.push({ noise: m.vol * Math.sqrt(1 - MEMORY ** 2) * normalOf(key), shock: hit ? (uniformOf(`${key}|sign`) < 0.5 ? -size : size) : 0 });
  }
  return news[q + LOOK_BACK]!;
}

/** What a market's own luck and shocks do to quarter `q`, going by the news up to `known`. */
function luckOf(seed: number, m: MarketDef, q: number, known: number): number {
  const { luck } = tapeOf(seed, m);
  const last = Math.min(q, known);
  const key = 1000 * (q + LOOK_BACK) + last + LOOK_BACK;
  const had = luck.get(key);
  if (had !== undefined) return had;
  let sum = 0;
  for (let j = q - LOOK_BACK; j <= last; j++) {
    const x = newsOf(seed, m, j);
    sum += MEMORY ** (q - j) * x.noise + SHOCK_FADE ** (q - j) * x.shock;
  }
  luck.set(key, sum);
  return sum;
}

type World = Pick<CompanyState, 'regime' | 'slump' | 'riskFreeRate'>;

/** What the economy adds to a market's growth now: a deep recession takes more than a mild one. */
const cycleNow = (m: MarketDef, w: Pick<World, 'regime' | 'slump'>): number => m.cycle[w.regime] * (w.regime === 'recession' ? (w.slump ?? 1) : 1);

/** What interest rates and a market's own long cycle add. */
function swing(seed: number, m: MarketDef, q: number, w: World): number {
  const long = m.long ? m.long.height * Math.sin(2 * Math.PI * (q / m.long.quarters + tapeOf(seed, m).phase)) : 0;
  return long - m.rates * (w.riskFreeRate - 0.04);
}

/** A market's growth in quarter `q`, a year's rate, as far as the news up to `known` tells. */
export function growthOf(seed: number, id: MarketId, q: number, w: World, known = q): number {
  const m = DEFS[id];
  return clamp(m.trend + cycleNow(m, w) + swing(seed, m, q, w) + luckOf(seed, m, q, known), -0.45, 0.6);
}

/** The order books as the briefing shows them: most of what the coming quarter holds, through a fog. */
export function ordersOf(s: Pick<Session, 'seed' | 'quarter' | 'state'>, id: MarketId): number {
  const m = DEFS[id];
  const seen = growthOf(s.seed, id, s.quarter, s.state, s.quarter - 1);
  const real = growthOf(s.seed, id, s.quarter, s.state);
  return seen + 0.75 * (real - seen) + 0.3 * m.vol * normalOf(`${s.seed}|orders|${id}|${s.quarter}`);
}

// ------------------------------------------------------------------ your book

export const newMarkets = (state: CompanyState): MarketBook => ({ tilt: {}, mix: Object.fromEntries(state.config.units.map((u) => [u.id, mixOf(u.id)])), past: [] });
const SPLIT_MIX = Object.fromEntries(SPLITS.map((x) => [x.id, x.mix]));
const mixOf = (unitId: string): Mix => MIX[unitId] ?? TARGET_BY_ID[unitId]?.mix ?? SPLIT_MIX[unitId] ?? { general: 1 };
/** A place in the book for a unit that has just joined, so its first results can say where it sells. */
export const openMix = (book: MarketBook, state: CompanyState): MarketBook => (state.units.every((u) => book.mix[u.id]) ? book : { ...book, mix: { ...Object.fromEntries(state.units.map((u) => [u.id, mixOf(u.id)])), ...book.mix } });
/** Where a unit's sales go once part of it has become a unit of its own. */
export function splitMix(book: MarketBook, unitId: string, part: { id: string; share: number }): MarketBook {
  const [all, two] = [book.mix[unitId] ?? mixOf(unitId), mixOf(part.id)];
  const left = Object.fromEntries(ids(all).map((id) => [id, Math.max(0, all[id]! - part.share * (two[id] ?? 0))]).filter(([, x]) => (x as number) > 0.005)) as Mix;
  const sum = ids(left).reduce((a, id) => a + left[id]!, 0) || 1;
  return { ...book, mix: { ...book.mix, [part.id]: two, [unitId]: Object.fromEntries(ids(left).map((id) => [id, left[id]! / sum])) } };
}
const ids = (m: Mix) => Object.keys(m) as MarketId[];

/** The pushes a quarter on, under this year's bets. */
function pushed(tilt: Mix, bets: MarketId[]): Mix {
  const goal = PUSH[bets.length - 1] ?? 0;
  const out: Mix = {};
  for (const m of MARKETS) {
    const now = tilt[m.id] ?? 0;
    const to = bets.includes(m.id) ? goal : 0;
    const next = now < to ? Math.min(to, now + RAMP_UP) : Math.max(to, now - RAMP_DOWN);
    if (next > 0) out[m.id] = next;
  }
  return out;
}

export interface MarketStep {
  book: MarketBook;
  /** What the markets do to each unit's volume this quarter: the part everyone can see coming, and the surprise. */
  units: Record<string, { seen: number; surprise: number; by: Record<string, { seen: number; surprise: number }> }>;
}

/** One quarter of the markets for a set of units. `known`: the last quarter whose news is out. */
export function stepMarkets(seed: number, state: CompanyState, book: MarketBook, bets: MarketId[], q: number, known = q - 1): MarketStep {
  const tilt = pushed(book.tilt, bets);
  const total = ids(tilt).reduce((a, id) => a + tilt[id]!, 0);
  // Every forecast plays this many times over, so it is written as plain loops.
  const at = {} as Record<MarketId, { seen: number; real: number; usual: number }>;
  const growth = {} as Record<MarketId, number>;
  for (const m of MARKETS) {
    const real = growthOf(seed, m.id, q, state);
    at[m.id] = { seen: growthOf(seed, m.id, q, state, known), real, usual: m.trend + cycleNow(m, state) };
    growth[m.id] = real;
  }
  const units: MarketStep['units'] = {};
  const mix: MarketBook['mix'] = {};
  state.units.forEach((u) => {
    const now = book.mix[u.id] ?? mixOf(u.id);
    if (u.gone) {
      mix[u.id] = now;
      return;
    }
    let seen = 0;
    let real = 0;
    // The same, market by market: what the market did to you anyway, and what your bet on it added.
    const by: Record<string, { seen: number; surprise: number }> = {};
    // The mix moves toward what grows, faster where you push.
    const grown: Mix = {};
    let sum = 0;
    for (const id of ids(now)) {
      const share = now[id]!;
      const x = at[id];
      const push = tilt[id] ?? 0;
      const { win } = DEFS[id];
      seen += share * (PULL * (x.seen - x.usual) + push * (BET * x.seen + win));
      real += share * (PULL * (x.real - x.usual) + push * (BET * x.real + win));
      by[`market:${id}`] = { seen: (share * PULL * (x.seen - x.usual)) / 4, surprise: (share * PULL * (x.real - x.seen)) / 4 };
      if (push) by[`bet:${id}`] = { seen: (share * push * (BET * x.seen + win)) / 4, surprise: (share * push * BET * (x.real - x.seen)) / 4 };
      sum += grown[id] = share * (1 + (x.real * (PULL + BET * push) + win * push) / 4);
    }
    seen -= DRAG * total;
    real -= DRAG * total;
    if (total) by.focus = { seen: (-DRAG * total) / 4, surprise: 0 };
    units[u.id] = { seen: seen / 4, surprise: (real - seen) / 4, by };
    for (const id of ids(grown)) grown[id]! /= sum;
    mix[u.id] = grown;
  });
  const point: MarketPoint = { quarter: q, growth };
  return { book: { tilt, mix, past: [...book.past, point] }, units };
}

/** Add the visible part of a step to the quarter's decisions. */
export function addMarkets(d: Decisions, step: MarketStep): void {
  const x = ((d.extras ??= {}).units ??= {});
  for (const [id, u] of Object.entries(step.units)) {
    const at = (x[id] ??= {});
    at.volume = (at.volume ?? 0) + u.seen;
    at.volumeBy = { ...at.volumeBy, ...Object.fromEntries(Object.entries(u.by).map(([k, v]) => [k, { volume: v.seen }])) };
  }
}

/** The quarter's luck with the markets' surprises in it. */
export function withMarkets(shocks: QuarterShocks, state: CompanyState, step: Pick<MarketStep, 'units'>): QuarterShocks {
  const unitRevenueBy = state.config.units.map((u) => Object.fromEntries(Object.entries(step.units[u.id]?.by ?? {}).map(([k, v]) => [k, v.surprise])));
  return { ...shocks, unitRevenueBy, unitRevenue: state.config.units.map((u, i) => (shocks.unitRevenue[i] ?? (u.joined && shocks.unitRevenue[0] ? normalOf(`${u.id}|${state.quarter}|${Math.round(1e6 * (shocks.unitRevenue[0] ?? 0))}`) : 0)) + (step.units[u.id]?.surprise ?? 0) / Math.max(1e-6, u.revenueVol)) };
}

const revenueOf = (state: CompanyState, id: string) => 4 * (state.units.find((u) => u.id === id && !u.gone)?.quarterlyRevenue ?? 0);

/** How far each unit's sales are in the markets you push, against the company's average. */
function focus(state: CompanyState, book: MarketBook, tilt: Mix): Record<string, number> {
  const f = Object.fromEntries(state.units.filter((u) => !u.gone).map((u) => [u.id, ids(tilt).reduce((a, id) => a + ((book.mix[u.id] ?? mixOf(u.id))[id] ?? 0) * tilt[id]!, 0)]));
  const total = Object.keys(f).reduce((a, id) => a + revenueOf(state, id), 0);
  const mean = Object.entries(f).reduce((a, [id, x]) => a + x * revenueOf(state, id), 0) / Math.max(1, total);
  return Object.fromEntries(Object.entries(f).map(([id, x]) => [id, x - mean]));
}

/** R&D, sales and capex move toward the units that sell into your bets, for about the same total. */
export function withBets<P extends Pick<Policy, 'rd' | 'capex' | 'sales'>>(policy: P, state: CompanyState, book: MarketBook, bets: MarketId[]): P {
  const tilt = pushed(book.tilt, bets);
  if (!ids(tilt).length) return policy;
  const f = focus(state, book, tilt);
  const mul = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([id, x]) => [id, x * (1 + SHIFT * (f[id] ?? 0))]));
  return { ...policy, rd: mul(policy.rd), capex: mul(policy.capex), sales: mul(policy.sales) };
}

// ------------------------------------------------------------------ choosing

/** Your sales in a market, $M a year. */
export const salesIn = (s: Pick<Session, 'state' | 'markets'>, id: MarketId): number => s.state.units.reduce((a, u) => a + (u.gone ? 0 : revenueOf(s.state, u.id) * ((s.markets.mix[u.id] ?? mixOf(u.id))[id] ?? 0)), 0);

/** The units that sell into a market, the most exposed first. */
export const unitsIn = (s: Pick<Session, 'state' | 'markets'>, id: MarketId): { unitId: string; share: number }[] =>
  s.state.units.filter((u) => !u.gone).map((u) => ({ unitId: u.id, share: (s.markets.mix[u.id] ?? mixOf(u.id))[id] ?? 0 })).filter((x) => x.share > 0.005).sort((a, b) => b.share * revenueOf(s.state, b.unitId) - a.share * revenueOf(s.state, a.unitId));

export const isBetQuarter = (q: number) => q % 4 === 0;

/** Once a unit has left: bets on markets that nothing you still own sells into. They end, and so does any push behind them. */
export function closeBets(bets: MarketId[], markets: MarketBook, state: CompanyState): { bets: MarketId[]; markets: MarketBook; ended: MarketId[] } {
  if (!state.units.some((u) => u.gone)) return { bets, markets, ended: [] };
  const sold = new Set(MARKETS.map((m) => m.id).filter((id) => !unitsIn({ state, markets }, id).length));
  const ended = bets.filter((id) => sold.has(id));
  if (!ended.length && !ids(markets.tilt).some((id) => sold.has(id))) return { bets, markets, ended };
  return { bets: bets.filter((id) => !sold.has(id)), markets: { ...markets, tilt: Object.fromEntries(Object.entries(markets.tilt).filter(([id]) => !sold.has(id as MarketId))) }, ended };
}

/** What a push would add to sales in a year at this growth, $M a year, once it is fully under way, as one of `n` bets. */
export function betWorth(s: Pick<Session, 'state' | 'markets'>, id: MarketId, growth: number, n = MAX_BETS): number {
  const total = s.state.units.reduce((a, u) => a + (u.gone ? 0 : 4 * u.quarterlyRevenue), 0);
  return PUSH[n - 1]! * (salesIn(s, id) * (BET * growth + DEFS[id].win) - DRAG * total);
}

/** What a bet is adding to sales now, $M a year: the push so far, at last quarter's growth. */
export function betNow(s: Pick<Session, 'state' | 'markets'>, id: MarketId): { push: number; worth: number } {
  const push = s.markets.tilt[id] ?? 0;
  const growth = s.markets.past.at(-1)?.growth[id] ?? DEFS[id].trend;
  return { push, worth: push * betWorth(s, id, growth, 1) };
}

/** Growth over the last year, or as many quarters as there are. */
export function lastYear(s: Pick<Session, 'markets'>, id: MarketId): number | null {
  const xs = s.markets.past.slice(-4).map((p) => p.growth[id] ?? DEFS[id].trend);
  return xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null;
}

/** What the open numbers say about the year ahead: an ordinary year, pulled toward today's order books. */
export const outlookOf = (s: Pick<Session, 'seed' | 'quarter' | 'state'>, id: MarketId): number => 0.4 * DEFS[id].trend + 0.6 * ordersOf(s, id);

/** The best bets on a view of each market. A push already under way is worth keeping. */
export function bestBets(s: Pick<Session, 'state' | 'markets'>, view: (id: MarketId) => number, n = MAX_BETS): MarketId[] {
  const total = s.state.units.reduce((a, u) => a + (u.gone ? 0 : 4 * u.quarterlyRevenue), 0);
  return MARKETS.map((m) => ({ id: m.id, v: betWorth(s, m.id, view(m.id)) + 0.0012 * total * (s.markets.tilt[m.id] ?? 0) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => x.id);
}

const DREAMS: MarketId[] = ['dataCenters', 'semis', 'auto'];
const SAFE: MarketId[] = ['safety', 'energy', 'consumer'];
/** The CMO's bets for the year: the open numbers, read as well as they read anything and leaning the way their traits do. */
export function cmoBets(s: Session): MarketId[] {
  if (!open(s, 'coverage')) return [];
  const e: Exec = seat(s, 'cmo');
  const err = 0.16 * skillOf(e);
  return bestBets(s, (id) => outlookOf(s, id) + err * normalOf(`${s.seed}|bets|${s.quarter}|${id}|${e.id}`) + (hasTrait(e, 'visionary') && DREAMS.includes(id) ? 0.03 : 0) + (hasTrait(e, 'riskAverse') ? (SAFE.includes(id) ? 0.02 : -0.01) : 0));
}

/** A rival's skill at reading the markets: ordinary, neither a star nor a fool. */
const RIVAL_READ = 55;
/** A rival's bets for the year: the same open numbers you see, for its own sales, with ordinary judgment. */
export function rivalBets(seed: number, id: string, state: CompanyState, markets: MarketBook, quarter: number): MarketId[] {
  const err = 0.16 * errorAt(RIVAL_READ);
  return bestBets({ state, markets }, (m) => outlookOf({ seed, quarter, state }, m) + err * normalOf(`${seed}|bets|${quarter}|${m}|${id}`));
}

export const betsText = (bets: MarketId[]) => (bets.length ? bets.map((id) => DEFS[id].short).join(', ') : 'none');

/** News from the markets this quarter: shocks that landed in the quarter just played, the biggest for you first. */
export function marketNews(s: Session): { id: MarketId; text: string; good: boolean; weight: number }[] {
  const q = s.quarter - 1;
  if (q < 0) return [];
  return MARKETS.flatMap((m) => {
    const x = newsOf(s.seed, m, q).shock;
    if (!x) return [];
    const texts = x > 0 ? m.good : m.bad;
    return [{ id: m.id, text: texts[q % texts.length]!, good: x > 0, weight: salesIn(s, m.id) * Math.abs(x) }];
  }).sort((a, b) => b.weight - a.weight);
}

/** Your sales by market, the biggest first, with growth and orders: the briefing's table. */
export function marketRows(s: Session): { def: MarketDef; sales: number; growth: number | null; orders: number; bet: boolean; push: number }[] {
  return MARKETS.map((def) => ({ def, sales: salesIn(s, def.id), growth: s.markets.past.at(-1)?.growth[def.id] ?? null, orders: ordersOf(s, def.id), bet: s.bets.includes(def.id), push: s.markets.tilt[def.id] ?? 0 })).filter((r) => r.bet || r.sales > 0).sort((a, b) => Number(b.bet) - Number(a.bet) || b.sales - a.sales);
}

/** What this year's bets move in budgets, $M a year by unit, at full push. */
export function betShift(s: Session, bets: MarketId[]): { unitId: string; amount: number }[] {
  if (!bets.length) return [];
  const f = focus(s.state, s.markets, Object.fromEntries(bets.map((id) => [id, PUSH[bets.length - 1]!])) as Mix);
  return Object.entries(f).map(([unitId, x]) => {
    const uc = s.state.config.units.find((u) => u.id === unitId) ?? COMPANY.units[0]!;
    return { unitId, amount: SHIFT * x * revenueOf(s.state, unitId) * (uc.rdRatio + uc.capexRatio + 0.35 * uc.sgaRatio) };
  }).sort((a, b) => b.amount - a.amount);
}
