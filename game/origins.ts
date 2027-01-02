/**
 * A different company at the start of every career (design doc §4.1). The seed picks a story
 * (data/stories.ts), deals the roles to the three groups, and draws their numbers, the company's
 * condition and its leaders. Some of it nobody tells you: whether an engine's growth is about to fade,
 * whether a weak margin can be fixed, and which group will change its strength later. The numbers hold
 * clues, and your team has an opinion, which can be wrong (game/unitread.ts).
 *
 * `par` is what this company could reasonably do against the standard one, run the same sensible way. The board and the career
 * score take it off, so you are judged on what you added. Deterministic from the seed.
 */
import { industrialCompany as BASE, defaultEngineParams as ENGINE, defaultStreetParams as STREET } from '../data/industrial';
import { ROLES as SHAPES, SMALL_STORIES, STORIES, type Cast, type GroupRole, type Story, type StoryId } from '../data/stories';
import { initialRegime, zeroShocks } from '../engine/macro';
import { clamp, lifecycleGrowth, mean, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';
import { Rng } from '../engine/rng';
import { createCompany } from '../engine/sim';
import { averageOf, standingParts } from '../engine/standing';
import { fairValuePerShare } from '../engine/street';
import type { BusinessUnitConfig, CompanyConfig, CompanyState, MacroRegime, QuarterShocks } from '../engine/types';
import { buAdvice, buStats } from './bu';
import { OPENING_BONDS } from './capital';
import { ROLES, hashOf, inheritedTeam, interimExec, type Role, type Team } from './execs';
import type { Note } from './fx';
import { pct } from './format';
import { BUYERS } from './customer';
import { inheritedPresidents } from './presidents';
import { payScale, stepsAt, type Size } from './size';
import { HOMES, newRivals, performanceOf, type RivalState } from './rivals';
import { forecast, newSession, setPosture, type Session, type StartState } from './session';
import { ovr, shift } from './skills';
import { growthAtStake, unitTruth } from './unitread';

/** What the game remembers about where you started. */
export interface Origin {
  story: StoryId;
  /** The company, by the id it has as a rival (rivals.ts). */
  home: string;
  /** Points a year (0.01 = 1 point) this company would run ahead of the standard one, run the same sensible way. */
  par: number;
  /** Its sales growth a year run that way, against the standard company's: what the board takes for a normal year. */
  growth: number;
  /** The size of company you chose (missing: large). */
  size?: 'small' | 'mid';
}

/** How long the head start or handicap you were given lasts: one contract. */
export const PAR_QUARTERS = 16;

export const storyOf = (id: StoryId): Story => [...STORIES, ...SMALL_STORIES].find((x) => x.id === id)!;

const between = (rng: Rng, [lo, hi]: readonly [number, number]) => lo + (hi - lo) * rng.next();
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng.next() * xs.length)]!;
function shuffle<T>(rng: Rng, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
const r3 = (x: number) => Math.round(1000 * x) / 1000;

/** Smaller companies sell in smaller markets, which grow faster: this much a year on top of a group's own growth. */
export const NICHE: Record<Size, number> = { small: 0.012, mid: 0.003, large: 0 };

/** One group in a role. Its own trade (plant needed, selling costs, how it takes a recession) stays; the rest is drawn. */
function group(rng: Rng, base: BusinessUnitConfig, role: GroupRole, story: Story, revenue: number, niche: number): BusinessUnitConfig {
  const shape = SHAPES[role];
  const growth = between(rng, shape.growth) + niche;
  const margin = between(rng, shape.margin) + story.margin;
  const rdRatio = r3(between(rng, shape.rd));
  const x = rng.next();
  const position = role === 'turnaround' ? (x < 0.5 ? 'follower' : x < 0.85 ? 'contender' : 'leader') : x < 0.45 ? 'leader' : x < 0.8 ? 'contender' : 'follower';

  // Growth that fades, and growth that lasts, look the same today. A thin pipeline is the clue, right about four times in five.
  const engine = role === 'engine';
  const fades = engine && rng.next() < story.fades;
  // An ordinary group sometimes finds a second wind, or runs out of road, in the middle of a career.
  const turns = rng.next() < 0.5 ? [{ at: 8 + Math.floor(20 * rng.next()), by: r3((engine ? (fades ? 1 : -1) : rng.next() < 0.7 ? 1 : -1) * (0.016 + 0.018 * rng.next())) }] : [];
  const hint = fades ? 0.6 : (turns[0]?.by ?? 0) > 0 || engine ? 1.35 : 0.95;
  const told = rng.next() < 0.8;
  const pipeline = clamp((told ? hint : fades ? 1.2 : 0.75) * (0.88 + 0.24 * rng.next()) * story.pipeline, 0.25, 1.9);

  // A weak margin comes from running costs, which can be fixed, or from prices, which mostly can't. The accounts show which, most of the time.
  const weak = role === 'turnaround';
  const fixable = rng.next() < (weak ? story.fixable : 0.2) ? 0.55 + 0.2 * rng.next() : 0.02 + 0.08 * rng.next();
  const bloated = rng.next() < 0.85 ? fixable > 0.3 : weak && fixable <= 0.3;
  const lean = base.sgaRatio + 0.02 * (rng.next() - 0.5);
  const sgaRatio = r3(lean + (bloated ? (weak ? 0.05 : 0.03) + 0.025 * rng.next() : 0));

  const premium = engine ? (fades ? growth - 0.004 - 0.008 * rng.next() : 0.45 * growth) : 0;
  const decay = engine ? (fades ? 5 + Math.round(4 * rng.next()) : 36) : 1;
  const unit: BusinessUnitConfig = {
    ...base,
    annualRevenue: revenue,
    matureGrowth: growth - premium,
    lifecycleGrowthPremium: premium,
    lifecycleDecayQuarters: decay,
    grossMargin: r3(margin + sgaRatio + rdRatio),
    sgaRatio,
    sgaFloor: r3(0.727 * lean),
    rdRatio,
    capexRatio: r3(base.capitalIntensity * (0.1 + Math.max(0, growth)) + 0.009),
    ...(turns.length ? { turns } : {}),
    fixable: r3(fixable),
    ...(engine ? { appetite: r3(fades ? 0.3 + 0.3 * rng.next() : 1.7 + 0.5 * rng.next()) } : {}),
    position,
    openingHealth: r3(between(rng, story.health)),
    openingPipeline: r3(pipeline),
  };
  return { ...unit, atStake: growthAtStake(unitTruth(unit, 0).growth, growth) };
}

function companyOf(rng: Rng, story: Story, home: (typeof HOMES)[number], size: Size): { config: CompanyConfig; roles: GroupRole[] } {
  const roles = shuffle(rng, pick(rng, story.roles));
  const total = size === 'large' ? 6000 + 7500 * rng.next() : size === 'mid' ? 2000 + 1700 * rng.next() : 350 + (roles.length > 1 ? 800 : 550) * rng.next();
  // A small company is in one or two of the trades.
  const trades = roles.length === BASE.units.length ? BASE.units : shuffle(rng, BASE.units).slice(0, roles.length);
  const step = size === 'large' ? 50 : size === 'mid' ? 25 : 5;
  const overhead = size === 'small' ? 0.022 : size === 'mid' ? 0.5 * (0.022 + BASE.corporateCostRatio) : BASE.corporateCostRatio;
  const weights = roles.map((r, i) => between(rng, SHAPES[r].weight) * [1.15, 1.05, 0.85][i]!);
  const sum = weights.reduce((a, x) => a + x, 0);
  const units = trades.map((u, i) => group(rng, u, roles[i]!, story, step * Math.round((total * weights[i]!) / sum / step), NICHE[size]));
  const revenue = units.reduce((a, u) => a + u.annualRevenue, 0);
  const ebitda = units.reduce((a, u) => a + u.annualRevenue * (u.grossMargin - u.sgaRatio - u.rdRatio), 0) - overhead * revenue;
  const k = revenue / 10000;
  const cash = 5 * Math.round((between(rng, story.cash) * revenue) / 5);
  const debt = 5 * Math.round((between(rng, story.debt) * ebitda + cash) / 5);
  const config: CompanyConfig = {
    ...BASE,
    name: home.name,
    ticker: home.ticker,
    units,
    sharesOutstanding: Math.round(BASE.sharesOutstanding * k * (0.6 + 0.8 * rng.next())),
    cash,
    debt,
    goodwill: Math.round(BASE.goodwill * k * (story.id === 'bigDeal' ? 2 : 0.6 + 0.6 * rng.next())),
    paidInCapital: Math.round(BASE.paidInCapital * k),
    dividendPerShare: 0,
    ...(size === 'large' ? {} : { sized: size, corporateCostRatio: overhead }),
  };
  return { config, roles };
}

/** The Street's view on day one: its trust, any hype or doubt, and what it already pays for being ahead of or behind the rivals. */
function priced(state: CompanyState, trust: number, hype: number, against: RivalState[]): CompanyState {
  const rivals = averageOf(against.map((r) => performanceOf(r.state)));
  const standing = standingParts(performanceOf(state), rivals, STREET);
  const valuation = { ...state.street.valuation, credibility: trust, standing };
  const { perShare, multiple } = fairValuePerShare(valuation, STREET);
  const price = perShare * Math.exp(hype);
  return {
    ...state,
    initialPrice: price,
    street: { ...state.street, credibility: trust, rerate: hype, valuation, price, fairValuePerShare: perShare, evMultiple: multiple },
  };
}

/**
 * How far what a company can be expected to add moves its price on day one: this much for each point a year, up to a limit.
 * It wears off over a few years, like any hype or doubt, so about half of a head start or a handicap is gone by the end of
 * your first contract. The company you are dealt matters less, and what you do with it more.
 */
const PRICED_IN = 3.5;
const PRICED_MOST = 0.14;
function repriced(state: CompanyState, by: number): CompanyState {
  const price = state.street.price * Math.exp(by);
  return { ...state, initialPrice: price, street: { ...state.street, rerate: (state.street.rerate ?? 0) + by, price } };
}

/** The leaders you inherit: an ordinary mixed team, all of it a notch better or worse. */
function leadersOf(seed: number, points: number, ids: string[], pay?: number): Team {
  const team = inheritedTeam(seed, true, pay);
  const presidents = inheritedPresidents(seed, ids, team);
  for (const role of ROLES) {
    const e = team.seats[role];
    const skills = shift(e.skills, role, Math.round(points));
    team.seats[role] = { ...e, skills, potential: Math.max(e.potential, Math.round(ovr({ ...e, skills }))) };
  }
  for (const [id, p] of Object.entries(presidents)) {
    const skills = shift(p.skills, 'president', Math.round(0.7 * points));
    presidents[id] = { ...p, skills, potential: Math.max(p.potential, Math.round(ovr({ ...p, skills }))) };
  }
  return { ...team, presidents };
}

/** The economies a company is measured in: the same few for every company, none of them the one you will play. */
const CYCLES = 4;
export const cycleOf = (units: number, i: number) => {
  const draw = new Rng(7001 + 97 * i);
  const draws = Array.from({ length: PAR_QUARTERS + 4 }, () => draw.next());
  return (q: number): QuarterShocks => ({ ...zeroShocks(units), regimeDraw: draws[q]! });
};

/**
 * What a company can reasonably do: no luck, every group on the posture that suits what it really is, and nothing
 * else decided. Its return and its sales growth a year.
 */
function plainRun(s0: Session): { rate: number; growth: number } {
  const s = s0.state.config.units.reduce((x, u) => setPosture(x, u.id, buAdvice(s0, u.id, unitTruth(u, 0)).posture), s0);
  const cards = s.cards.map((c) => ({ ...c, choice: 'pass' }));
  const runs = Array.from({ length: CYCLES }, (_, i) => {
    let log = 0;
    let sales = 0;
    forecast(s, cards, {
      quarters: PAR_QUARTERS,
      world: cycleOf(s.state.units.length, i),
      each: (r) => {
        log += Math.log(1 + r.totalReturn);
        sales = r.income.revenue;
      },
    });
    return { rate: (4 * log) / PAR_QUARTERS, growth: Math.pow(sales / s.state.trailing.at(-1)!.point.revenue, 4 / PAR_QUARTERS) - 1 };
  });
  return { rate: mean(runs.map((r) => r.rate)), growth: mean(runs.map((r) => r.growth)) };
}

/** The standard company's plain run, once for each state of the economy. */
const usual = new Map<MacroRegime, { rate: number; growth: number }>();
function usualRun(regime: MacroRegime): { rate: number; growth: number } {
  if (!usual.has(regime)) {
    let seed = 1;
    while (initialRegime(new Rng(seed).next()) !== regime) seed++;
    usual.set(regime, plainRun(newSession(seed)));
  }
  return usual.get(regime)!;
}

/** The story and the name a seed draws, and the luck for the rest. */
function openingOf(seed: number, size: Size): { story: Story; home: (typeof HOMES)[number]; rng: Rng } {
  const rng = new Rng(hashOf(`${seed}|origin`));
  rng.next();
  return { story: pick(rng, size === 'small' ? SMALL_STORIES : STORIES), home: pick(rng, HOMES), rng };
}

/** The seats nobody has filled at a small company. */
const THIN: Role[] = ['chro', 'cmo', 'cto', 'gc'];

/** The company a seed starts you at, in the size you chose. */
export function originFor(seed: number, size: Size = 'large'): StartState & { origin: Origin } {
  const { story, home, rng } = openingOf(seed, size);
  const regime = initialRegime(new Rng(seed).next());
  const { config } = companyOf(rng, story, home, size);
  const sales = config.units.reduce((a, u) => a + u.annualRevenue, 0);
  const rivals = newRivals(regime, size === 'large' ? undefined : { size, sales });
  const steps = size === 'large' ? undefined : stepsAt(sales);
  let state = priced(createCompany(config, ENGINE, STREET, regime), between(rng, story.trust), between(rng, story.hype), rivals);
  const payout = 0.25 + 0.2 * rng.next();
  const dividend = Math.max(0.01, Math.round((100 * payout * ttmAdjustedEps(state)) / 4) / 100);
  const floating = 0.2 + 0.25 * rng.next();
  const bondTotal = OPENING_BONDS.reduce((a, b) => a + b.amount, 0);
  state = {
    ...state,
    dividendPerShare: dividend,
    config: { ...state.config, dividendPerShare: dividend },
    bonds: steps === 0 ? [] : OPENING_BONDS.map((b) => ({ ...b, amount: 5 * Math.round(((b.amount / bondTotal) * (1 - floating) * config.debt) / 5) })).filter((b) => b.amount > 0),
  };
  const people = { morale: Math.round(between(rng, story.morale)), talent: 1 + between(rng, story.talent) };
  const team = leadersOf(seed, between(rng, story.leaders), config.units.map((u) => u.id), steps === undefined ? undefined : payScale(sales));
  const origin: Origin = { story: story.id, home: home.id, par: 0, growth: 0, ...(size === 'large' ? {} : { size }) };
  let start: StartState & { origin: Origin } = { state, rivals, team, people, origin, ...(steps === undefined ? {} : { steps }) };
  if (size === 'small') {
    const role = pick(rng, THIN);
    team.seats[role] = interimExec(role, 0, team.pay);
    const main = [...config.units].sort((a, b) => b.annualRevenue - a.annualRevenue)[0]!;
    const share = story.id === 'bigFish' ? 0.38 + 0.07 * rng.next() : 0.22 + 0.12 * rng.next();
    start.customer = { name: pick(rng, BUYERS[main.id]!), unitId: main.id, sales: Math.round(share * main.annualRevenue) };
  }
  const run = () => plainRun(newSession(seed, undefined, { start }));
  const typical = usualRun(regime);
  // The Street sees some of it too: a company set to do well costs more on day one, and a weak one less.
  const seen = clamp(PRICED_IN * (run().rate - typical.rate), -PRICED_MOST, PRICED_MOST);
  start = { ...start, state: repriced(state, seen) };
  const mine = run();
  return { ...start, origin: { ...origin, par: r3(mine.rate - typical.rate), growth: r3(mine.growth - typical.growth) } };
}

/** What the company itself was expected to add over a stretch: points a year (short stretches count as they are). It ends with the first contract. */
export function parLeft(o: Origin | undefined, from: number, to: number): number {
  if (!o || to <= from) return 0;
  const counted = Math.max(0, Math.min(to, PAR_QUARTERS) - from);
  return (o.par * counted) / Math.max(4, to - from);
}

/** What the trade press says when a group's strength shifts, by group: [for the better, for the worse]. */
const TURNS: Record<string, [string, string]> = {
  industrial: ['New safety rules are pushing factories toward Industrial’s newest products. Orders are picking up.', 'A cheaper rival material is winning over Industrial’s factory customers. New orders are slowing.'],
  electronics: ['Two big carmakers have designed Electronics’ materials into their next models. Sales should build for years.', 'Carmakers are designing around Electronics’ best-selling material. New orders are slowing.'],
  consumer: ['A new Consumer line is selling out at the big retailers, and they want more of it.', 'Store brands are taking shelf space from Consumer. Sales growth is slipping.'],
};
/** The quarter a group's strength starts to shift, as news. */
export function turnNews(s: Pick<Session, 'state' | 'quarter'>): Note[] {
  return s.state.config.units.flatMap((u, i) =>
    s.state.units[i]!.gone ? [] : (u.turns ?? []).flatMap((t) => (t.at === s.quarter && TURNS[u.id] ? [{ kind: 'turn', quarter: s.quarter, text: TURNS[u.id]![t.by > 0 ? 0 : 1], tone: t.by > 0 ? ('good' as const) : ('bad' as const), fired: true, unitId: u.id, cause: { quarter: s.quarter, title: 'The market moved', choice: 'Nobody planned it' } }] : [])),
  );
}

// ------------------------------------------------------------------ the opening screen

/** The facts a story's sentences draw on. */
export function castOf(s: Pick<Session, 'state' | 'team' | 'workforce' | 'customer'>): Cast {
  const units = buStats(s.state);
  const short = (id: string) => s.state.config.units.find((u) => u.id === id)!.short;
  const by = (f: (u: (typeof units)[number]) => number) => [...units].sort((a, b) => f(b) - f(a));
  // Its own growth, with the economy taken out: a recession doesn't change which group is the grower.
  const own = (u: (typeof units)[number]) => lifecycleGrowth(s.state.config.units.find((x) => x.id === u.id)!, 0);
  const fast = by(own)[0]!;
  const [rich, thin] = [by((u) => u.operatingMargin)[0]!, by((u) => u.operatingMargin).at(-1)!];
  const revenue = units.reduce((a, u) => a + u.revenue, 0);
  const year = s.state.trailing.slice(-4).map((t) => t.point);
  const op = year.reduce((a, p) => a + p.revenue - p.cogs - p.rd - p.sga - p.depreciation, 0) / year.reduce((a, p) => a + p.revenue, 0);
  const leaders = Math.round(mean(ROLES.map((r) => ovr(s.team.seats[r]))));
  return {
    fast: short(fast.id),
    rich: short(rich.id),
    thin: short(thin.id),
    debt: ((s.state.balance.debt - s.state.balance.cash) / ttmEbitda(s.state)).toFixed(1),
    margin: pct(op, 1),
    thinMargin: pct(thin.operatingMargin, 1),
    growth: pct(s.state.config.units.reduce((a, u) => a + u.annualRevenue * lifecycleGrowth(u, 0), 0) / revenue, 1),
    morale: String(Math.round(s.workforce.morale)),
    pe: (s.state.street.price / Math.max(0.01, ttmAdjustedEps(s.state))).toFixed(0),
    leaders: String(leaders),
    customer: s.customer?.name ?? 'Your biggest customer',
    customerShare: pct((s.customer?.sales ?? 0) / revenue),
  };
}

/** The next company on offer after you turn one down: never the same story twice running, and always the same one after the same offer. */
export function nextOffer(seed: number, size: Size = 'large'): number {
  const { story, home } = openingOf(seed, size);
  let next = seed;
  let o: { story: Story; home: (typeof HOMES)[number] } = { story, home };
  while (o.story === story || o.home === home) {
    next = 1 + (hashOf(`${next}|another`) % 2 ** 30);
    o = openingOf(next, size);
  }
  return next;
}

/** How the board puts it before you sign: what it expects of this company against an ordinary one. */
export function expectation(o: Origin): string {
  const n = Math.round(Math.abs(100 * o.par));
  if (!n) return 'You are judged on what this company can reasonably do: about what an average one can.';
  return `You are judged on what this company can reasonably do. They expect its stock to ${o.par > 0 ? 'beat' : 'trail'} an average company’s by about ${n} point${n === 1 ? '' : 's'} a year in your first contract.`;
}
