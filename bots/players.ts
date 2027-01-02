/**
 * Game-level players: bots that play full Quick Play tenures through the same session API the app
 * uses (cards, the strategy slot, the earnings call). They answer the playtest questions the engine
 * bots can't: does careful play beat the rivals, and does any fixed position or simple rule
 * ("always the first option", "always spin", "always sandbag") play as well as careful play?
 */
import type { BackgroundId, PerkId } from '../data/ceo';
import { perkOffers, perkOpen, setPerk } from '../game/ceo';
import { originFor } from '../game/origins';
import type { Size } from '../game/size';
import { ownedUnits } from '../game/units';
import { MARKETS, bestBets, isBetQuarter, lastYear, outlookOf, salesIn, type MarketId } from '../game/markets';
import { setBets } from '../game/session';
import { setStrategy, type StrategyId } from '../game/strategy';
import { Rng } from '../engine/rng';
import { mean, percentile } from '../engine/metrics';
import { defaultStreetParams } from '../data/industrial';
import { sentimentShare, splitPoint, varianceShares, type SplitPoint, type VarianceShares } from './harness';
import { cardView } from '../game/cards';
import { guideChoices, setGuide, type YearPick } from '../game/yearguide';
import { ideasNow, isVenture, readyVenture, trialToSet, type TrialTime } from '../game/ventures';
import { ctoTrial, oddsShown, trialCase } from '../game/launch';
import { type LaunchHow, INITIATIVES, cannotStart, freeSlots, freshness, initiativeDef, running, type Orders } from '../game/initiatives';
import { DAY_LEVELS, dayMetrics, MAX_TARGETS, canReset, cfoOdds, dayOpen, pickAt, setDayPicks, worth, type DayLevel, type DayMetric } from '../game/investorday';
import { MARKET_RAISE, SBC_BENCHMARK, nearest, RAISE_STEPS, type AnnualPlan } from '../game/workforce';
import { askBoard, authLeft, planRoom } from '../game/authorization';
import { STEP, cashRead, flexLimit, isCapitalQuarter, limits, marketCap, stockValue, type FlexTo, type CapitalCheck, type CapitalPlan } from '../game/allocation';
import { START_CONFIDENCE, setAsk, type Ask, type GoalId } from '../game/board';
import { openingLeverageOf } from '../engine/accounting';
import { DEBT_FIRST } from '../game/treasury';
import { ratePath } from '../game/news';
import { programCase } from '../game/payback';
import { rivalTsr } from '../game/rivals';
import { ROLES, candidates, emptyTeamOrders, fame, market, poachChance, shownOvr, shownPotential, clashes, payOf, teamCost, type Exec, type Role, type TeamOrders } from '../game/execs';
import { COACH_SLOTS } from '../game/growth';
import { presidentMarket, type President } from '../game/presidents';
import { POSTURES, buAdvice, isReviewQuarter, stageNow, type Postures } from '../game/bu';
import { cardRead, programRead, scoreOption, LONG_WEIGHT, NEUTRAL_AGENDA, PICK_BAR } from '../game/forecasts';
import {
  lengthOf,
  isPlanQuarter,
  setPlan,
  setCapital,
  setCheck,
  setPosture,
  setTeamOrders,
  setAutoStrategy,
  type SessionOptions,
  choose,
  report,
  newSession,
  previewOption,
  setOrders,
  startNextQuarter,
  tenureTsr,
  type Session,
} from '../game/session';
import { careerMoment, careerReturn, careerView, finishCareer, newCareer, retire, stay, takeJob, type CareerView } from '../game/career';
import { COMPANY } from '../game/session';
import { BIDS, cfoPick, dealOutcome, diligence, fitPick, overpayOdds, payLimits, priceOf, setDealPick, type BidId, type DealPick } from '../game/mna';
import { gone, setExit, type ExitPlan, type ExitRoute } from '../game/exits';
import { capacity, loadAt, overBy, wholeLoad } from '../game/integration';

/** One decision a player makes, with its options in the order the screen shows them. */
export interface Player {
  name: string;
  /** Choice id for a card, from the options as shown (or 'pass'); null leaves it to the lead exec. */
  card(s: Session, cardId: string, options: string[], rng: Rng): string | null;
  /** The annual business-unit review: a posture for each unit (default: keep last year's). */
  postures?(s: Session, rng: Rng): Postures;
  /** Up to three end markets to bet on, each first quarter (default: the CMO's draft). */
  bets?(s: Session, rng: Rng): MarketId[];
  /** The main strategy, each first quarter (default: keep what it is, which is none until one is picked). */
  strategy?(s: Session, rng: Rng): StrategyId;
  /** The strategy slot: programs to start, scale or kill this quarter. */
  orders(s: Session, rng: Rng): Orders;
  /** The full-year guide: a level in the first quarter, then keep, raise or cut (default: the CFO's cautious one, kept). */
  guide?(s: Session, rng: Rng): YearPick;
  /** Goals to ask the board to ease or raise, each first quarter (default: agree to all four). */
  asks?(s: Session): Partial<Record<GoalId, Ask>>;
  /** The annual plan, each first quarter (default: the CHRO's plan). */
  plan?(s: Session, rng: Rng): AnnualPlan;
  /** The capital plan, each first quarter (default: the CFO's draft), and a change of pace any quarter. */
  capital?(s: Session, rng: Rng): CapitalPlan;
  check?(s: Session, rng: Rng): CapitalCheck;
  /** Team orders each quarter: hires, firings, retention, clashes (default: none). */
  team?(s: Session, rng: Rng): TeamOrders;
  /** The perk to take when one is on offer (default: none), and the background a career starts with (null: an ordinary CEO without skills). */
  perk?(s: Session, rng: Rng): PerkId | undefined;
  background?: BackgroundId | null;
  /** Start with a preset team (bot checks of delegation). */
  start?: SessionOptions;
  /** Investor Day targets, when one is held (default: the CFO's single safe one). */
  day?(s: Session): { metric: DayMetric; level: DayLevel }[];
  /** Midway, new targets in place of the old ones (null keeps them). */
  reset?(s: Session): { metric: DayMetric; level: DayLevel }[] | null;
  /** A bid for the company on offer (default: pass). */
  deal?(s: Session): DealPick | undefined;
  /** Units to leave at the annual review, and how (default: none). */
  exits?(s: Session): Record<string, ExitPlan>;
  /** Looks at the finished game (tests and probes). */
  onEnd?(s: Session): void;
  /** Whether the COO fills free strategy slots (default: on, as in the app). */
  autoStrategy?: boolean;
  /** Quarters in which the player stops the COO from filling them. */
  holdPrograms?(s: Session): boolean;
}

export interface PlayResult {
  seed: number;
  /** Annualized tenure TSR, the player's and the rivals' average. */
  player: number;
  peers: number;
  /** Player minus peers, pts a year. */
  edge: number;
  credibility: number;
  /** Workforce over the tenure: average morale and attrition, SBC as a share of revenue, gross dilution a year. */
  morale: number;
  attrition: number;
  sbcPct: number;
  dilution: number;
  /** Net share count change a year (issued less bought back). */
  netShares: number;
  /** The team: average pay a year ($M), hires made, execs poached away, cards the execs decided. */
  teamPay: number;
  hires: number;
  poached: number;
  delegated: number;
  /** Quarters served when the board let you go (null: it never did), and warnings and probations on the way. The game plays on, so edges stay comparable. */
  firedAt: number | null;
  warned: number;
  probations: number;
  /** Let go because the holders voted for an activist (campaign.ts), which can come without a probation. */
  votedOut: boolean;
  /** Where the board's confidence ended, and years guided and hit. */
  confidence: number;
  guides: number;
  guidesHit: number;
  /** The world: each rival's annualized TSR, a slowdown or recession at some point, Fed hikes and cuts. */
  rivalTsrs: number[];
  slowdown: boolean;
  hikes: number;
  cuts: number;
  /** Each quarter's price move as EPS x P/E. */
  splits: SplitPoint[];
}

/** Play one full tenure. */
/** The bot's Investor Day, or its reset. */
export function playDay(s: Session, p: Player): Session {
  if (p.day && dayOpen(s)) return setDayPicks(s, p.day(s));
  const again = p.reset && canReset(s) ? p.reset(s) : null;
  return again ? setDayPicks(s, again) : s;
}

/** The bot's exits at the annual review, and its bid for a company on offer. */
export function playPortfolio(s: Session, p: Player): Session {
  if (p.exits && isReviewQuarter(s.quarter)) for (const [id, x] of Object.entries(p.exits(s))) s = setExit(setPosture(s, id, 'exit'), id, x);
  return p.deal && s.offer ? setDealPick(s, p.deal(s)) : s;
}

/** One quarter of a bot's play, from the briefing to the results. */
export function playOne(s: Session, p: Player, rng: Rng): Session {
  if (p.perk && perkOpen(s)) {
    const id = p.perk(s, rng);
    if (id) s = setPerk(s, id);
  }
  if (p.strategy && isReviewQuarter(s.quarter)) s = setStrategy(s, p.strategy(s, rng));
  if (p.team) s = setTeamOrders(s, p.team(s, rng));
  if (p.plan && isPlanQuarter(s.quarter)) s = setPlan(s, p.plan(s, rng));
  if (p.capital && isCapitalQuarter(s.quarter)) {
    const want = p.capital(s, rng);
    // More than the board has authorized: ask first, as a player would.
    if (want.buyback > planRoom(s) + STEP) s = askBoard(s, want.buyback - authLeft(s.auth));
    s = setCapital(s, want);
  }
  if (p.check) s = setCheck(s, p.check(s, rng));
  if (p.postures && isReviewQuarter(s.quarter)) for (const [id, x] of Object.entries(p.postures(s, rng))) s = setPosture(s, id, x);
  if (p.bets && isBetQuarter(s.quarter)) s = setBets(s, p.bets(s, rng));
  s = playPortfolio(s, p);
  if (p.holdPrograms && p.autoStrategy !== false) s = setAutoStrategy(s, !p.holdPrograms(s));
  s = setOrders(s, p.orders(s, rng));
  s = playDay(s, p);
  for (const c of s.cards) {
    const v = cardView(s, c);
    const pick = p.card(s, c.id, v.options.map((o) => o.id), rng);
    if (pick !== null) s = choose(s, c.id, pick);
  }
  if (p.guide) s = setGuide(s, p.guide(s, rng));
  if (p.asks && isPlanQuarter(s.quarter)) for (const [id, x] of Object.entries(p.asks(s))) s = setAsk(s, id as GoalId, x);
  return report(s);
}

/** Whether a career bot takes a job when one is offered (it always does when it has been let go). */
export type Mover = 'stay' | 'move';
export interface CareerResult {
  seed: number;
  /** Points a year ahead of the rivals over the ten years, across companies. */
  edge: number;
  score: number;
  jobs: number;
  renewed: number;
  fired: number;
  /** Each job's points a year against its rivals, and its length. */
  each: { edge: number; quarters: number }[];
  view: CareerView;
}

/** Play a ten-year career. */
export function playCareer(seed: number, p: Player, mover: Mover, size: Size = 'large', watch?: (s: Session) => void, ahead: (s: Session) => Session = (s) => s): CareerResult {
  const rng = new Rng(seed * 7919 + 101);
  let s = newCareer(seed, originFor(seed, size), p.background);
  if (p.autoStrategy !== undefined) s = setAutoStrategy(s, p.autoStrategy);
  while (s.phase !== 'ended') {
    s = playOne(ahead(s), p, rng);
    watch?.(s);
    if (s.quarter >= lengthOf(s)) {
      s = finishCareer(s);
      break;
    }
    const m = careerMoment(s);
    if (m?.offers.length && (mover === 'move' || (m.due && !m.board.renews))) s = takeJob(s, m.offers[0]!.rivalId);
    // Let go with nobody calling: too late in a career for a new job, so retire.
    else if (m?.due && !m.board.renews) s = retire(s);
    else s = m ? stay(s) : startNextQuarter(s);
  }
  const view = careerView(s);
  const c = s.career!;
  const each = view.jobs.map((j) => ({ edge: 100 * (Math.pow(j.you, 4 / j.quarters) - Math.pow(j.peers, 4 / j.quarters)), quarters: j.quarters }));
  return { seed, edge: careerReturn(s).edge, score: view.score, jobs: view.jobs.length, renewed: c.renewed, fired: c.fired, each, view };
}

export function playGame(seed: number, p: Player): PlayResult {
  const rng = new Rng(seed * 7919 + 101);
  let s = newSession(seed, undefined, p.start);
  if (p.autoStrategy !== undefined) s = setAutoStrategy(s, p.autoStrategy);
  let warned = 0;
  let probations = 0;
  let pay = 0;
  let delegated = 0;
  while (s.phase !== 'ended') {
    pay += teamCost(s.team);
    s = playOne(s, p, rng);
    const met = s.board!.log.at(-1)!;
    if (met.quarter === s.quarter - 1 && met.stage !== met.was) {
      if (met.stage === 'warned') warned++;
      if (met.stage === 'probation') probations++;
    }
    delegated += s.history.at(-1)!.cards.filter((c) => c.by).length;
    s = startNextQuarter(s);
  }
  p.onEnd?.(s);
  const t = tenureTsr(s);
  const rates = ratePath(s);
  const moves = rates.slice(1).map((x, i) => x - rates[i]!);
  const k = s.kpis;
  const avg = (f: (x: (typeof k)[number]) => number) => k.reduce((a, x) => a + f(x), 0) / k.length;
  const revenue = k.reduce((a, x) => a + x.revenue, 0);
  return {
    seed,
    player: t.player,
    peers: t.peers,
    edge: t.player - t.peers,
    credibility: s.state.street.credibility,
    morale: avg((x) => x.morale ?? 0),
    attrition: avg((x) => x.attrition ?? 0),
    sbcPct: k.reduce((a, x) => a + (x.sbcPct ?? 0) * x.revenue, 0) / revenue,
    dilution: 4 * avg((x) => x.dilution ?? 0),
    netShares: Math.pow(s.state.sharesOutstanding / COMPANY.sharesOutstanding, 4 / k.length) - 1,
    teamPay: pay / s.quarter,
    hires: s.history.reduce((a, h) => a + Object.keys(h.team?.hire ?? {}).length, 0),
    poached: s.team.alumni.filter((x) => x.why === 'poached').length,
    delegated,
    firedAt: s.board!.firedAt === undefined ? null : s.board!.firedAt + 1,
    warned,
    probations,
    votedOut: s.board!.firedAt !== undefined && !!s.campLog?.some((c) => c.end === 'lost' && c.until === s.board!.firedAt),
    confidence: s.board!.confidence,
    guides: s.guideResults.length,
    guidesHit: s.guideResults.filter((g) => g.hit >= 0).length,
    rivalTsrs: s.rivals.map((r) => Math.pow(rivalTsr(r, s.quarter), 4 / s.quarter) - 1),
    slowdown: s.records.some((r) => r.regime === 'late' || r.regime === 'recession'),
    hikes: moves.filter((x) => x > 0).length,
    cuts: moves.filter((x) => x < 0).length,
    splits: s.records.map((r) => splitPoint(r, defaultStreetParams)),
  };
}

// ------------------------------------------------------------------ simple players

const none = (): Orders => ({ start: [], scale: [], kill: [] });

/** Every program on the menu, as the strategy screen lists it (unit programs once per unit). */
function menu(s: Session): { defId: string; unitId?: string }[] {
  return INITIATIVES.flatMap((d) => (d.scope === 'unit' ? ownedUnits(s.state).map((u) => ({ defId: d.id, unitId: u.id })) : [{ defId: d.id }]));
}

/** Start programs from a ranked list while there is bandwidth. */
function fill(s: Session, ranked: { defId: string; unitId?: string }[]): Orders {
  const o = none();
  for (const m of ranked) {
    const cur = setOrders(s, o);
    if (freeSlots(cur) <= 0) break;
    if (cannotStart(cur, m.defId, m.unitId)) continue;
    o.start.push(m);
  }
  return o;
}

/**
 * Full autopilot: decides nothing. Every card goes to the exec whose area it is, the COO fills the
 * strategy slots, the CHRO's plan runs, and the CFO's cautious full-year guide stands (M4).
 */
export const autopilot: Player = {
  name: 'Autopilot',
  card: () => null,
  orders: none,
};

/** Picks at random everywhere: any option or pass, any program, any guide. */
export const random: Player = {
  name: 'Random',
  card: (_s, _id, options, rng) => {
    const all = [...options, 'pass'];
    return all[Math.floor(rng.next() * all.length)]!;
  },
  orders: (s, rng) => (rng.next() < 0.5 ? fill(s, shuffled(menu(s), rng)) : none()),
  perk: (s, rng) => perkOffers(s)[Math.floor(rng.next() * 3)]?.perk.id,
  guide: (s, rng) => {
    const all = guideChoices(s);
    return all[Math.floor(rng.next() * all.length)]!.id;
  },
  postures: (s, rng) => Object.fromEntries(ownedUnits(s.state).map((u) => [u.id, POSTURES[Math.floor(rng.next() * POSTURES.length)]!.id])),
};

function shuffled<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Always the option at one screen position (0 = first, -1 = last) everywhere it is asked. */
export function positional(pos: number, name: string): Player {
  const at = <T>(xs: T[]) => xs[pos >= 0 ? Math.min(pos, xs.length - 1) : Math.max(0, xs.length + pos)]!;
  return {
    name,
    card: (_s, _id, options) => at(options),
    orders: (s) => fill(s, pos >= 0 ? menu(s) : [...menu(s)].reverse()),
    guide: (s) => at(guideChoices(s)).id,
    postures: (s) => Object.fromEntries(ownedUnits(s.state).map((u) => [u.id, at(POSTURES).id])),
  };
}

// ------------------------------------------------------------------ the deliberate player

/**
 * How a careful player reads a card: the forecast panel the decision screen shows (EPS and revenue
 * over the next 4 quarters, leverage, the likely Street reaction) for each option against passing.
 * It weighs the Street reaction most, then a year of EPS and revenue, and steers clear of leverage
 * above 3x. It passes unless an option clearly helps.
 */
export function readCard(s: Session, cardId: string, options: string[]): string {
  // A forecast can't see a vote: on an activist or a bid, careful play goes by the CFO, unless the General Counsel and the president agree on something else.
  if (s.cards.find((c) => c.id === cardId)!.camp) {
    const r = cardRead(s, cardId);
    return r.second && r.second.pick === r.president?.pick ? r.second.pick : r.lead.pick;
  }
  // The screen shows the lead exec's ranges (M4): a careful reader goes by their midpoints and the risks they flag.
  const r = cardRead(s, cardId);
  let best = 'pass';
  let bestScore = PICK_BAR;
  for (const id of options) {
    const score = scoreOption(r.lead.options[id]!, r.baseEps4, pressedAgenda(s));
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/** Warned or on probation: the next few quarters decide whether there is a long run to plan for. */
const underPressure = (s: Session): boolean => s.board?.stage === 'warned' || s.board?.stage === 'probation';
/** Under pressure, a careful player leans toward the number the board is watching: sales if that is the test, otherwise profit. */
const pressedAgenda = (s: Session): typeof NEUTRAL_AGENDA => {
  if (!underPressure(s)) return NEUTRAL_AGENDA;
  return s.board!.probation?.id === 'sales' ? { ...NEUTRAL_AGENDA, revenue: 3, long: 0.5 } : { ...NEUTRAL_AGENDA, eps: 3, long: 0.5 };
};

/** The old reader with perfect information (the true no-surprise forecast), for comparison. */
export function readCardExact(s: Session, cardId: string, options: string[]): string {
  let best = 'pass';
  let bestScore = PICK_BAR;
  for (const id of options) {
    const p = previewOption(s, cardId, id);
    const w = p.with;
    const o = p.without;
    const reaction = Math.log(w.valueAfterQuarter / o.valueAfterQuarter) + (w.news - o.news);
    const eps = o.eps4 !== 0 ? (w.eps4 - o.eps4) / Math.abs(o.eps4) : 0;
    const rev = w.revenue4 / o.revenue4 - 1;
    const levPenalty = Math.max(0, w.leverageAfter - Math.max(3, o.leverageAfter)) * 0.05;
    const morale = 0.001 * (w.morale4 - o.morale4);
    const long = LONG_WEIGHT * (w.valueY3 / o.valueY3 - 1);
    const score = reaction + 0.4 * eps + 0.4 * rev + long - levPenalty + morale;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/** The programs a careful player looks at, each in the units it suits. The rules that run one program at a time take the first eight in this order. */
export const PROGRAM_PREFERENCE: { defId: string; unitId?: string }[] = [
  { defId: 'pricing', unitId: 'industrial' },
  { defId: 'lean', unitId: 'industrial' },
  { defId: 'costReset' },
  { defId: 'digital' },
  { defId: 'pricing', unitId: 'electronics' },
  { defId: 'lean', unitId: 'electronics' },
  { defId: 'pricing', unitId: 'consumer' },
  { defId: 'lean', unitId: 'consumer' },
  { defId: 'automation', unitId: 'electronics' },
  { defId: 'boltOn', unitId: 'industrial' },
  { defId: 'automation', unitId: 'industrial' },
  { defId: 'workingCapital' },
  { defId: 'customer', unitId: 'industrial' },
  { defId: 'region', unitId: 'industrial' },
  { defId: 'sales', unitId: 'industrial' },
  { defId: 'product', unitId: 'electronics' },
  { defId: 'platform', unitId: 'electronics' },
  { defId: 'salesExecution' },
  { defId: 'productWave' },
  { defId: 'international' },
  { defId: 'investPeople' },
];

/** Quarters of payoff a careful player wants before the tenure ends. */
export const PAYBACK_ROOM = 5;

/**
 * What a program is worth on the numbers its row in the list shows: the payoff by the end of the tenure at the odds its
 * owner gives it (or the usual odds, if they can't judge), for each quarter it holds a slot. Zero if it won't pay back in time.
 */
export function programWorth(s: Session, defId: string, unitId?: string): number {
  const r = programRead(s, defId, unitId);
  const c = programCase(s, defId, unitId, r.payoff.mid);
  const def = initiativeDef(defId);
  return c.payback === null ? 0 : (c.total * (1 - (r.risk?.mid ?? def.risk))) / def.duration;
}

/** Keeps the slots busy with the programs the list says are worth most, and leaves out any that won't pay back in time. */
export function deliberateOrders(s: Session, programs = PROGRAM_PREFERENCE): Orders {
  if (freeSlots(s) <= 0) return none();
  // It needs about a year of payoff before the tenure ends.
  const left = lengthOf(s) - s.quarter - PAYBACK_ROOM;
  const ranked = programs
    .filter((m) => initiativeDef(m.defId).duration <= left && cannotStart(s, m.defId, m.unitId) === null)
    .map((m) => ({ m, worth: programWorth(s, m.defId, m.unitId) }))
    .filter((x) => x.worth > 0)
    .sort((a, b) => b.worth - a.worth);
  return fill(s, ranked.map((x) => x.m));
}

/** Guide by the CFO's odds: the highest level that is still likely in the first quarter; later, cut only a guide that is probably lost and raise one that is safe. */
export function readGuide(s: Session): YearPick {
  const all = guideChoices(s);
  const odds = (id: YearPick) => all.find((x) => x.id === id)?.odds ?? 0;
  if (all[0]!.id === 'cautious') return odds('ambitious') > 0.65 ? 'ambitious' : odds('plan') > 0.65 ? 'plan' : 'cautious';
  if (odds('keep') < 0.3) return 'cut';
  return odds('raise') > 0.85 ? 'raise' : 'keep';
}
/** One level every first quarter, never moved. */
export const fixedGuide = (level: YearPick) => (s: Session): YearPick => (isPlanQuarter(s.quarter) ? level : 'keep');

// ------------------------------------------------------------------ strategy depth: Investor Day, repeats, deals

const oddsAt = (s: Session, metric: DayMetric, level: DayLevel) => cfoOdds(s, pickAt(s, metric, level)).odds;
/** Three targets at one level, whatever the CFO thinks of the odds (but the likeliest three). */
export const fixedDay = (level: DayLevel) => (s: Session) =>
  dayMetrics(s).map((metric) => ({ metric, level, odds: oddsAt(s, metric, level) }))
    .sort((a, b) => b.odds - a.odds)
    .slice(0, MAX_TARGETS)
    .map(({ metric, level }) => ({ metric, level }));
/** Realistic targets: for each measure the level that is worth most on the CFO's odds, and only the ones likelier hit than missed. */
export function realisticDay(s: Session): { metric: DayMetric; level: DayLevel }[] {
  const best = dayMetrics(s).map((metric) =>
    DAY_LEVELS.map((level) => ({ metric, level, odds: oddsAt(s, metric, level) }))
      .map((x) => ({ ...x, worth: worth(s, x.level, x.odds) }))
      .sort((a, b) => b.worth - a.worth)[0]!,
  ).sort((a, b) => b.worth - a.worth);
  const picks = best.filter((x) => x.worth > 0 && x.odds >= (x.level === 'stretch' ? 0.65 : 0.55)).slice(0, MAX_TARGETS);
  return (picks.length ? picks : best.slice(0, 1)).map(({ metric, level }) => ({ metric, level }));
}

/** One program at a time, for the whole tenure: the same one again and again, or a different one each time. */
export function onePlayer(name: string, rotate: boolean): Player {
  const programs = PROGRAM_PREFERENCE.slice(0, 8);
  return {
    ...deliberate({ name }),
    autoStrategy: false,
    orders: (s) => {
      const none: Orders = { start: [], scale: [], kill: [] };
      if (running(s.initiatives).length) return none;
      const first = s.seed % programs.length;
      const order = rotate ? programs.map((_, i) => programs[(first + s.initiatives.length + i) % programs.length]!) : [programs[first]!];
      const next = order.find((m) => cannotStart(s, m.defId, m.unitId) === null && initiativeDef(m.defId).duration <= lengthOf(s) - s.quarter);
      return next ? { ...none, start: [next] } : none;
    },
  };
}

export type TrialRule = TrialTime | 'cto' | 'read';

/** The way to time a trial that looks worth most on the odds and the values the screen shows. */
export function readTrial(s: Session): TrialTime | undefined {
  const a = trialToSet(s)!;
  const worth = (when?: TrialTime) => {
    const c = trialCase(s, a, when);
    const p = (c.odds.lo + c.odds.hi) / 2;
    return c.blocked ? -Infinity : p * c.win + (1 - p) * c.lose;
  };
  return ([undefined, 'early', 'late'] as const).map((when) => ({ when, v: worth(when) })).sort((x, y) => y.v - x.v)[0]!.when;
}

/**
 * Deliberate play that also develops new businesses, from quarter `from` on: the likeliest idea on offer,
 * if its trial looks at least `odds` likely to work. The CTO launches what works, or `how` says.
 * `trial` times its trial: always one way, the CTO's way, on what each way looks worth (`read`), or as planned.
 * `most` stops it after that many ventures.
 */
export function venturePlayer(name: string, opts: { from?: number; odds?: number; how?: LaunchHow; start?: Player['start']; trial?: TrialRule; most?: number } = {}): Player {
  const base = deliberate({ name });
  return {
    ...base,
    ...(opts.start ? { start: opts.start } : {}),
    orders: (s, rng) => {
      const launch = readyVenture(s) && opts.how ? { launch: { id: readyVenture(s)!.id, how: opts.how } } : {};
      const due = opts.trial ? trialToSet(s) : undefined;
      const when = due && (opts.trial === 'read' ? readTrial(s) : opts.trial === 'cto' ? ctoTrial(s, due).when : opts.trial);
      const trial = due && when ? { trial: { id: due.id, when } } : {};
      const mid = (id: string) => { const o = oddsShown(s, id); return (o.lo + o.hi) / 2; };
      const best = s.quarter >= (opts.from ?? 0) && s.initiatives.filter((a) => isVenture(a.defId)).length < (opts.most ?? Infinity) ? ideasNow(s).map((v) => v.id).sort((a, b) => mid(b) - mid(a))[0] : undefined;
      const first = best && mid(best) >= (opts.odds ?? 0) && s.quarter + initiativeDef(best).duration < lengthOf(s) && !cannotStart(s, best) ? [{ defId: best }] : [];
      const rest = base.orders(first.length ? setOrders(s, { start: first, scale: [], kill: [] }) : s, rng);
      return { ...rest, start: [...first, ...rest.start.slice(0, Math.max(0, freeSlots(s) - first.length))], ...launch, ...trial };
    },
  };
}

/** Deals only: none, about one a year (one bolt-on program at a time, and deals that fit), or as many as it can. */
export function dealPlayer(name: string, pace: 'none' | 'steady' | 'stack'): Player {
  return {
    ...deliberate({ name }),
    ...(pace === 'stack' ? { deal: buyAll('ask') } : {}),
    autoStrategy: false,
    orders: (s) => {
      const none: Orders = { start: [], scale: [], kill: [] };
      if (pace === 'none' || lengthOf(s) - s.quarter < 10 || (pace === 'steady' && running(s.initiatives).length)) return none;
      const units = ownedUnits(s.state).map((u) => u.id);
      const from = s.initiatives.length % units.length;
      const open = units.map((_, i) => units[(from + i) % units.length]!).filter((u) => cannotStart(s, 'boltOn', u) === null);
      return { ...none, start: open.slice(0, pace === 'stack' ? freeSlots(s) : 1).map((unitId) => ({ defId: 'boltOn', unitId })) };
    },
  };
}

// ------------------------------------------------------------------ whole companies and exits (M7)

/** Bids for every company that comes up, at a fixed level, paid the CFO's way or all in stock. */
export const buyAll = (bid: BidId, stock = false) => (s: Session): DealPick => (stock ? fitPick(s, s.offer!, { bid, cash: 0, stock: 1, earnout: 0 }) : cfoPick(s, s.offer!, bid));

/** Buys on the read: the highest bid the execs' ranges still support, if the team can carry it. */
export function buyOnRead(s: Session): DealPick | undefined {
  const o = s.offer!;
  const load = wholeLoad(s, o.size === 'tuckIn', o.revenue);
  if (overBy(loadAt([...s.deals, { quarter: s.quarter, unitId: '', price: 0, revenue: 0, load }], s.quarter), capacity(s)) > 0.45) return undefined;
  const d = diligence(s, o);
  const bid = (['top', 'ask', 'low'] as BidId[]).find((b) => overpayOdds(d, priceOf(o, b)) < 0.4);
  return bid && cfoPick(s, o, bid);
}

/** Leaves one unit one way in a given year. */
export const leaveUnit = (unit: (s: Session) => string, route: ExitRoute, cut: boolean, quarter = 4) => (s: Session): Record<string, ExitPlan> => {
  const id = unit(s);
  return s.quarter === quarter && !gone(s, id) ? { [id]: { route, cut, use: 'buyback' } } : {};
};

/** With the board already uneasy, a careful player asks for an easier profit goal: it costs 2 points now and is easier to live with all year. */
export const easeWhenShaky = (s: Session): Partial<Record<GoalId, Ask>> => ((s.board?.confidence ?? START_CONFIDENCE) < 50 ? { eps: 'less' } : {});

export function deliberate(opts: { day?: Player['day']; name?: string; guide?: Player['guide']; cards?: (s: Session, cardId: string, options: string[], rng: Rng) => string; plan?: PlanRule | null; capital?: CapitalRule | null; check?: ((s: Session) => CapitalCheck) | null; team?: TeamRule; bets?: BetRule; postures?: PostureRule } = {}): Player {
  return {
    name: opts.name ?? 'Deliberate',
    card: opts.cards ?? ((s, id, options) => readCard(s, id, options)),
    // New programs cost profit now and pay later, so none start while the board is counting quarters.
    orders: (s) => (underPressure(s) ? none() : deliberateOrders(s)),
    holdPrograms: underPressure,
    guide: opts.guide ?? readGuide,
    ...(opts.plan !== null ? { plan: (s: Session) => (opts.plan ?? deliberatePlan)(s, s.plan) } : {}),
    ...(opts.capital !== null ? { capital: (s: Session) => (opts.capital ?? deliberateCapital)(s, s.capital) } : {}),
    ...(opts.check !== null ? { check: opts.check ?? deliberateCheck } : {}),
    asks: easeWhenShaky,
    // The one that fits the record best.
    perk: (s) => perkOffers(s)[0]?.perk.id,
    day: opts.day ?? realisticDay,
    team: (s) => (opts.team ?? keepTeam)(s),
    postures: (s) => (opts.postures ?? textbookPostures)(s),
    bets: (s) => (opts.bets ?? readBets)(s),
  };
}

// ------------------------------------------------------------------ priority markets

/** A rule for the year's bets on end markets. */
export type BetRule = (s: Session) => MarketId[];
/** The careful player's bets: the open numbers (an ordinary year, and today's order books), and the units that sell there. */
export const readBets: BetRule = (s) => bestBets(s, (id) => outlookOf(s, id));
/** Fixed bets a player might make every year, whatever the numbers say. */
export const BET_RULES: Record<string, BetRule> = {
  'No bets': () => [],
  'Chase the boom': () => ['dataCenters', 'semis', 'auto'],
  'Play it safe': () => ['safety', 'energy', 'consumer'],
  'Where you are biggest': (s) => MARKETS.map((m) => m.id).sort((a, b) => salesIn(s, b) - salesIn(s, a)).slice(0, 3),
  'Last year’s winners': (s) => MARKETS.map((m) => m.id).sort((a, b) => (lastYear(s, b) ?? 0) - (lastYear(s, a) ?? 0)).slice(0, 3),
};
export const betPlayer = (name: string, rule: BetRule): Player => deliberate({ name, bets: rule });

// ------------------------------------------------------------------ business-unit postures

/** A posture rule: what each unit's posture should be at the annual review. */
export type PostureRule = (s: Session) => Postures;

const everyUnit = (f: (id: string, s: Session) => Postures[string]): PostureRule => (s) => Object.fromEntries(ownedUnits(s.state).map((u) => [u.id, f(u.id, s)]));

/** The careful player's review: each unit by its own stage and margin, as the exec on its card advises. */
export const textbookPostures: PostureRule = everyUnit((id, s) => buAdvice(s, id).posture);

/** Fixed posture patterns a player might adopt, held every year. */
export const POSTURE_RULES: Record<string, PostureRule> = {
  'Always Maintain': everyUnit(() => 'maintain'),
  'Always Invest': everyUnit(() => 'invest'),
  'Always Harvest': everyUnit(() => 'harvest'),
  'Always Fix': everyUnit(() => 'fix'),
  'Feed growth, harvest the rest': everyUnit((id, s) => (['emerging', 'growth'].includes(stageNow(s, id)) ? 'invest' : 'harvest')),
  'Invest, then harvest the last two years': everyUnit((_id, s) => (s.quarter < lengthOf(s) - 8 ? 'invest' : 'harvest')),
  'Feed growth, fix the rest': everyUnit((id, s) => (['emerging', 'growth'].includes(stageNow(s, id)) ? 'invest' : 'fix')),
};

// ------------------------------------------------------------------ hiring (M4)

/** A hiring rule: who to hire for an opening, and whom to replace. */
export type TeamRule = (s: Session) => TeamOrders;

const shown = (s: Session, e: Exec | President) => shownOvr(s, e).mid;

/** Pick a candidate for a seat by a score. */
function pickBy(s: Session, role: Role, score: (e: Exec) => number): Exec {
  return [...market(s, role)].sort((a, b) => score(b) - score(a))[0]!;
}

/**
 * The careful player's housekeeping, whatever their hiring rule: fill a vacancy with the candidate
 * who looks best, give a retention grant to a strong exec rivals are circling, and settle
 * a clash by backing the better side.
 */
function housekeeping(s: Session, o: TeamOrders, fill: (role: Role) => Exec): TeamOrders {
  for (const role of ROLES) {
    const e = s.team.seats[role];
    if (e.interim && !s.team.incoming[role] && !o.hire[role]) o.hire[role] = fill(role).id;
    else if (!e.interim && !o.hire[role] && poachChance(e) > 0 && shown(s, e) >= 65 && s.quarter < lengthOf(s) - 2) o.retain.push(role);
  }
  for (const c of clashes(s.team, s.quarter)) {
    if (o.hire[c.a.role] || o.hire[c.b.role]) continue;
    o.settle.push({ key: c.key, pick: shown(s, c.a) >= shown(s, c.b) ? 'a' : 'b' });
  }
  return o;
}

const best = (s: Session) => (role: Role) => pickBy(s, role, (e) => shown(s, e));

/** Keeps the inherited team; only fills vacancies (with the candidate who looks best). */
export const keepTeam: TeamRule = (s) => housekeeping(s, emptyTeamOrders(), best(s));

/** In the first quarter, replaces each exec who looks below average with the best-looking candidate. */
export const upgradeTeam: TeamRule = (s) => {
  const o = emptyTeamOrders();
  if (s.quarter === 0)
    for (const role of ROLES) {
      const e = s.team.seats[role];
      const c = best(s)(role);
      if (shown(s, e) < 55 && shown(s, c) > shown(s, e) + 10) o.hire[role] = c.id;
    }
  return housekeeping(s, o, best(s));
};

/** Fixed hiring rules a player might adopt: replace the team in the first quarter by one rule. */
export const TEAM_RULES: Record<string, TeamRule> = {
  'Always hire the most expensive': (s) => {
    const o = emptyTeamOrders();
    const pick = (role: Role) => pickBy(s, role, (e) => payOf(e));
    if (s.quarter === 0) for (const role of ROLES) if (payOf(pick(role)) > payOf(s.team.seats[role])) o.hire[role] = pick(role).id;
    return housekeeping(s, o, pick);
  },
  'Always hire the cheapest': (s) => {
    const o = emptyTeamOrders();
    const pick = (role: Role) => pickBy(s, role, (e) => -payOf(e));
    if (s.quarter === 0) for (const role of ROLES) if (payOf(pick(role)) < payOf(s.team.seats[role])) o.hire[role] = pick(role).id;
    return housekeeping(s, o, pick);
  },
  'Hire for Street cred': (s) => {
    const o = emptyTeamOrders();
    const pick = (role: Role) => pickBy(s, role, (e) => fame(e));
    if (s.quarter === 0) for (const role of ROLES) if (fame(pick(role)) > fame(s.team.seats[role]) + 10) o.hire[role] = pick(role).id;
    return housekeeping(s, o, pick);
  },
  'Best value': (s) => {
    const o = emptyTeamOrders();
    const pick = (role: Role) => pickBy(s, role, (e) => shown(s, e) / payOf(e));
    if (s.quarter === 0)
      for (const role of ROLES) {
        const e = s.team.seats[role];
        if (shown(s, pick(role)) / payOf(pick(role)) > (1.25 * shown(s, e)) / payOf(e)) o.hire[role] = pick(role).id;
      }
    return housekeeping(s, o, pick);
  },
  'Replace the whole team': (s) => {
    const o = emptyTeamOrders();
    if (s.quarter === 0) for (const role of ROLES) o.hire[role] = best(s)(role).id;
    return housekeeping(s, o, best(s));
  },
};

/** The two people with the most room to grow and the years to do it. */
export function coachPicks(s: Session, bench = true): string[] {
  const all = [...ROLES.map((r) => s.team.seats[r]), ...Object.values(s.team.presidents ?? {}), ...(bench ? (s.team.bench ?? []) : [])];
  return all
    .filter((e) => !e.interim && e.age < 51)
    .map((e) => ({ id: e.id, w: (shownPotential(s, e).mid - shownOvr(s, e).mid) * (e.age < 46 ? 1 : 0.6) * (e.track ? 0.7 : 1) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, COACH_SLOTS)
    .map((x) => x.id);
}
const coached = (s: Session, o: TeamOrders, bench = true): TeamOrders => (s.quarter % 4 === 0 ? { ...o, coach: coachPicks(s, bench) } : o);
const firstQuarter = (s: Session) => s.quarter % 4 === 0 && s.quarter < lengthOf(s) - 4;

/** Once a year, look at every job and change whoever `better` finds a better person for, `max` changes at most. */
function reshuffle(s: Session, max: number, score: (e: Exec | President) => number, gain: number, bar: number): TeamOrders {
  const o = emptyTeamOrders();
  if (!firstQuarter(s)) return o;
  const taken = new Set<string>();
  const moves = [
    ...ROLES.map((role) => ({ role, unitId: undefined as string | undefined, now: s.team.seats[role] as Exec | President, list: candidates(s, role) as (Exec | President)[] })),
    ...Object.values(s.team.presidents ?? {}).map((p) => ({ role: undefined as Role | undefined, unitId: p.unitId as string | undefined, now: p as Exec | President, list: presidentMarket(s, p.unitId) as (Exec | President)[] })),
  ]
    .filter((x) => shown(s, x.now) < bar)
    .map((x) => ({ ...x, best: [...x.list].sort((a, b) => score(b) - score(a))[0] }))
    .filter((x) => x.best && score(x.best) > shown(s, x.now) + gain)
    .sort((a, b) => score(b.best!) - shown(s, b.now) - (score(a.best!) - shown(s, a.now)));
  for (const m of moves) {
    if (taken.size >= max || taken.has(m.best!.id) || (m.role && taken.has(`unit-${(m.best as Exec).unitId}`)) || (m.unitId && taken.has(`gone-${m.unitId}`))) continue;
    if (m.role) o.hire[m.role] = m.best!.id;
    else o.gp = { ...o.gp, [m.unitId!]: m.best!.id };
    taken.add(m.best!.id);
    if (m.role && (m.best as Exec).unitId) taken.add(`gone-${(m.best as Exec).unitId}`);
  }
  return o;
}
const isYours = (e: Exec | President) => !!(e as Exec).bench || (!!(e as Exec).unitId && 'role' in e) || ['deputy', 'bench'].includes(e.from ?? '');

/** How a player might build a team over the years (design doc §9.2): only people differ, everything else is deliberate play. */
export const BUILD_RULES: Record<string, TeamRule> = {
  'Coach the people you have': (s) => coached(s, housekeeping(s, emptyTeamOrders(), best(s)), false),
  'Develop and hire': (s) => coached(s, housekeeping(s, reshuffle(s, 3, (e) => shown(s, e) + (isYours(e) ? 8 : 0), 10, 64), best(s))),
  'Always hire stars': (s) => housekeeping(s, reshuffle(s, 9, (e) => (isYours(e) ? 0 : shown(s, e)), 5, 80), best(s)),
  'Always promote from within': (s) => coached(s, housekeeping(s, reshuffle(s, 9, (e) => (isYours(e) ? shown(s, e) : 0), 0, 99), (role) => candidates(s, role).filter(isYours).sort((a, b) => shown(s, b) - shown(s, a))[0] ?? best(s)(role))),
};

/** Deliberate play with a hiring rule. */
export function teamPlayer(name: string, rule: TeamRule): Player {
  return deliberate({ name, team: rule });
}

// ------------------------------------------------------------------ workforce plans

/** A plan rule: changes to the CHRO's default plan each year. */
export type PlanRule = (s: Session, plan: AnnualPlan) => AnnualPlan;

/** Fixed workforce rules a player might adopt, each applied every year. */
export const PLAN_RULES: Record<string, PlanRule> = {
  'Always max equity': (_s, p) => ({ ...p, equity: 0.025, refresh: true }),
  'Never grant equity': (_s, p) => ({ ...p, equity: 0, refresh: false }),
  'Always cut': (_s, p) => ({ ...p, raise: 0.01, bonus: 0.5, equity: 0, refresh: false, culture: -1 }),
  'Always invest in people': (_s, p) => ({ ...p, culture: 1 }),
  'Pay top of market': (s, p) => ({ ...p, raise: nearest(RAISE_STEPS, MARKET_RAISE[s.state.regime] + 0.03), bonus: 1.5, culture: 1 }),
  'Lean and mean': (_s, p) => ({ ...p, bonus: 0.75, culture: -1 }),
};

/**
 * How a careful player sets the plan: starts from the CHRO's, pays to fix weak morale, trims the
 * bonus when morale has room, and holds back new grants when the stock has run up (existing
 * grants already hold people) but refreshes them when they are underwater.
 */
export const deliberatePlan: PlanRule = (s, p) => {
  const m = s.workforce.morale;
  const k = s.kpis.at(-1);
  const plan = { ...p };
  if (m < 58) {
    plan.raise = nearest(RAISE_STEPS, p.raise + 0.01);
    plan.culture = 1;
  } else if (m > 72) plan.bonus = 0.75;
  if ((k?.equityHold ?? 1) > 1.4) plan.equity = 0.005;
  else plan.equity = SBC_BENCHMARK;
  return plan;
};

/** Deliberate play with a workforce rule every year. */
export function planPlayer(name: string, rule: PlanRule): Player {
  return { ...deliberate({ name, plan: null }), plan: (s) => rule(s, s.plan) };
}

// ------------------------------------------------------------------ capital strategies

/** A capital rule: changes to the CFO's draft each year. */
export type CapitalRule = (s: Session, draft: CapitalPlan) => CapitalPlan;

const floorStep = (x: number) => Math.floor(Math.max(0, x) / STEP) * STEP;
/** What the CFO's draft puts to buybacks or debt: the year's free cash after the dividend. */
const freeCash = (p: CapitalPlan) => p.buyback + Math.max(0, -p.debt);

/** Fixed capital strategies a player might adopt, each applied every year (Alex's list, playtest 2026-12-28). */
export const CAPITAL_RULES: Record<string, CapitalRule> = {
  'Always buy back': (_s, p) => ({ ...p, debt: 0, buyback: freeCash(p) }),
  'Never borrow': (s, p) => {
    const repay = Math.min(freeCash(p), limits(s.state, 'A').repay);
    return { ...p, rating: 'A', debt: -repay, buyback: freeCash(p) - repay };
  },
  'Max leverage': (s, p) => {
    const debt = limits(s.state, 'none').borrow;
    return { ...p, rating: 'none', debt, buyback: Math.max(0, freeCash(p)) + debt };
  },
  'Always raise equity': (s, p) => {
    const equity = floorStep(0.05 * marketCap(s.state));
    return { ...p, equity, deals: equity };
  },
  'Always raise the dividend': (_s, p) => ({ ...p, dividend: 0.2, buyback: Math.max(0, p.buyback - 100) }),
};

/**
 * How a careful player allocates: buys more when the stock is cheap for its growth and less when it is dear,
 * keeps debt near 1.5x EBITDA (above 2x all spare cash repays it), spends more on plants while demand is growing, and never sells stock it
 * doesn't need to.
 */
export const deliberateCapital: CapitalRule = (s, p) => {
  const free = freeCash(p);
  const v = stockValue(s);
  const calm = s.state.regime === 'expansion' || s.state.regime === 'recovery';
  const plan: CapitalPlan = { ...p, capex: calm ? 1.2 : 1 };
  const spend = Math.max(0, free - (calm ? 100 : 0));
  // Well over the target, lenders come first, as the CFO's draft and the board both say.
  if (openingLeverageOf(s.state) > DEBT_FIRST) return { ...plan, debt: -floorStep(spend), buyback: 0 };
  if (v.read === 'dear') return { ...plan, debt: -floorStep(0.5 * spend), buyback: floorStep(0.5 * spend) };
  // Cheap stock and room under the A line: borrow a little to buy more.
  const extra = v.read === 'cheap' && calm ? Math.min(400, limits(s.state, 'A').borrow) : 0;
  return { ...plan, debt: extra, buyback: floorStep(spend) + extra };
};
/** Put all the cash the plan has no use for into one thing, as far as it goes. */
const putAll = (s: Session, to: FlexTo): Pick<CapitalCheck, 'flex'> => {
  const amount = floorStep(Math.min(cashRead(s).free, flexLimit(s, to).add));
  return amount >= STEP ? { flex: { to, amount } } : {};
};
/** The quarterly check: double up when the stock is cheap, wait when it is dear. Extra cash buys cheap stock, and otherwise repays debt or waits for the next plan. */
export const deliberateCheck = (s: Session): CapitalCheck => {
  const { premium } = stockValue(s);
  const pace = { buyback: premium < -0.02 ? 'double' : premium > 0.15 ? 'skip' : 'plan' } as const;
  if (isCapitalQuarter(s.quarter)) return pace;
  const lev = openingLeverageOf(s.state);
  return { ...pace, ...(premium < 0 && lev < 1.6 ? putAll(s, 'buyback') : lev > 1.6 ? putAll(s, 'debt') : {}) };
};
/** Extra cash during the year goes to the same place every quarter, whatever the price or the debt. */
export const flexPlayer = (name: string, to: FlexTo): Player => deliberate({ name, capital: null, check: (s) => ({ buyback: 'plan', ...(isCapitalQuarter(s.quarter) ? {} : putAll(s, to)) }) });
export const FLEX_RULES: Record<string, FlexTo> = { 'Extra cash to buybacks': 'buyback', 'Extra cash to debt': 'debt', 'Extra cash to plants': 'capex' };

/** The CFO's yearly plan, with each quarter's buyback timed on the stock's price against fair value: with it, or against it. */
export function timingPlayer(name: string, against: boolean): Player {
  const flip = { plan: 'plan', double: 'skip', skip: 'double' } as const;
  return deliberate({
    name,
    capital: null,
    check: (s) => {
      const { flex: _flex, ...c } = deliberateCheck(s);
      return against ? { ...c, buyback: flip[c.buyback] } : c;
    },
  });
}

/** Deliberate play with a capital rule every year, at the plan's pace. */
export function capitalPlayer(name: string, rule: CapitalRule | null): Player {
  return deliberate({ name, capital: rule, check: null });
}

// ------------------------------------------------------------------ batches

export interface PlayStats {
  name: string;
  games: number;
  meanEdge: number;
  medianEdge: number;
  p10Edge: number;
  p90Edge: number;
  /** Share of games the player's TSR beats the rivals' average. */
  winShare: number;
  /** Share of games the player beats the rivals by at least 2 pts a year. */
  beat2Share: number;
  meanTsr: number;
  credibility: number;
  /** Share let go by the board within one four-year contract, and within the whole game; share ever warned or on probation. */
  firedContract: number;
  firedEver: number;
  /** Fired by the board on its own account, with no lost vote behind it. */
  firedByBoard: number;
  warnedEver: number;
  probationEver: number;
  confidence: number;
  morale: number;
  attrition: number;
  sbcPct: number;
  dilution: number;
  netShares: number;
  teamPay: number;
  hires: number;
  poached: number;
}

/** Fired rates count over one four-year contract. */
export const CONTRACT_QUARTERS = 16;

export function runPlayer(p: Player, seeds: number[]): PlayResult[] {
  return seeds.map((seed) => playGame(seed, p));
}

export function playStats(name: string, rs: PlayResult[]): PlayStats {
  const e = rs.map((r) => r.edge);
  const share = (f: (r: PlayResult) => boolean) => rs.filter(f).length / rs.length;
  return {
    name,
    games: rs.length,
    meanEdge: mean(e),
    medianEdge: percentile(e, 0.5),
    p10Edge: percentile(e, 0.1),
    p90Edge: percentile(e, 0.9),
    winShare: e.filter((x) => x > 0).length / e.length,
    beat2Share: e.filter((x) => x >= 0.02).length / e.length,
    meanTsr: mean(rs.map((r) => r.player)),
    credibility: mean(rs.map((r) => r.credibility)),
    firedContract: share((r) => r.firedAt !== null && r.firedAt <= CONTRACT_QUARTERS),
    firedEver: share((r) => r.firedAt !== null),
    firedByBoard: share((r) => r.firedAt !== null && !r.votedOut),
    warnedEver: share((r) => r.warned > 0),
    probationEver: share((r) => r.probations > 0),
    confidence: mean(rs.map((r) => r.confidence)),
    morale: mean(rs.map((r) => r.morale)),
    attrition: mean(rs.map((r) => r.attrition)),
    sbcPct: mean(rs.map((r) => r.sbcPct)),
    dilution: mean(rs.map((r) => r.dilution)),
    netShares: mean(rs.map((r) => r.netShares)),
    teamPay: mean(rs.map((r) => r.teamPay)),
    hires: mean(rs.map((r) => r.hires)),
    poached: mean(rs.map((r) => r.poached)),
  };
}

/** Share of same-seed games where `a` ends with the higher TSR than `b`. */
export function headToHead(a: PlayResult[], b: PlayResult[]): number {
  let w = 0;
  for (let i = 0; i < a.length; i++) w += a[i]!.player > b[i]!.player ? 1 : 0;
  return w / a.length;
}


// ------------------------------------------------------------------ the report

/** A strategy dominates a set if it has the best mean, median and p10 edge and wins >= 60% head to head against every other. */
export function dominantOf(set: { name: string; rs: PlayResult[] }[]): string | null {
  const st = set.map((x) => ({ ...x, s: playStats(x.name, x.rs) }));
  for (const a of st) {
    const others = st.filter((b) => b !== a);
    const best = others.every((b) => a.s.meanEdge > b.s.meanEdge && a.s.medianEdge > b.s.medianEdge && a.s.p10Edge > b.s.p10Edge);
    if (best && others.every((b) => headToHead(a.rs, b.rs) >= 0.6)) return a.name;
  }
  return null;
}

/** The opening R&D card answered one way every time; everything else played deliberately. */
export function openingPlayer(choice: string, name: string): Player {
  const d = deliberate({ name });
  return { ...d, card: (s, id, options) => (s.cards.find((c) => c.id === id)!.kind === 'rdOpening' ? choice : readCard(s, id, options)) };
}

export interface PlayerReport {
  games: number;
  /** Careful play and autopilot over every game played, for their edges over the rivals. */
  edges: PlayStats[];
  rows: { stats: PlayStats; h2h: number; group: 'reference' | 'baseline' | 'rule' }[];
  /** What the board makes of each kind of play. */
  board: { rows: PlayStats[] };
  /** The opening R&D card answered one fixed way, with any dominant answer. */
  opening: { rows: { stats: PlayStats; h2hKeep: number }[]; dominant: string | null };
  /** Workforce plans: the careful plan, the CHRO's default and fixed rules, with any dominant rule. */
  workforce: { rows: { stats: PlayStats; h2h: number; h2hDefault: number }[]; dominant: string | null };
  /** Capital plans: the careful plan, the CFO's draft, fixed rules and buyback timing, with any dominant rule. */
  capital: { rows: { stats: PlayStats; h2h: number; h2hDefault: number }[]; dominant: string | null };
  /** The executive team (M4): autopilot by team strength, and hiring strategies with any dominant one. */
  team: { autopilot: PlayStats[]; rows: { stats: PlayStats; h2hKeep: number }[]; dominant: string | null; upgradeWin: number };
  /** Business-unit postures: each fixed pattern and the unit-by-unit review, with any dominant pattern. */
  posture: { rows: { stats: PlayStats; h2h: number; h2hMaintain: number }[]; dominant: string | null };
  /** Strategy depth: repeats, deals and Investor Days, each against its yardstick (the first row). */
  depth: { title: string; rows: { stats: PlayStats; h2h: number }[] }[];
  /** What drives the stock over 4-quarter windows in deliberate games. */
  drivers: VarianceShares;
  values: Record<string, number>;
}

/** The players whose edge over the rivals is judged on its own, not game by game against another player. */
export const autoTeam = (team: 'strong' | 'weak'): Player => ({ ...autopilot, name: `Autopilot, ${team} team`, start: { team } });
const edgePlayers = (): Player[] => [deliberate(), autopilot, autoTeam('strong'), autoTeam('weak')];

/**
 * More games for the edges over the rivals. One game's edge swings by about 11 pts a year, so over 300
 * games the average is only good to about 0.6; comparisons on the same seeds are far steadier.
 */
export const edgeRuns = (seeds: number[]): Map<string, PlayResult[]> => new Map(edgePlayers().map((p) => [p.name, runPlayer(p, seeds)]));

/** A weak team without ventures, with them as planned, and with each trial timed on what the screen shows (which should bring ventures back to about even). */
const weakVenturePlayers = (): Player[] => [
  { ...deliberate({ name: 'No ventures, weak team' }), start: { team: 'weak' } },
  venturePlayer('New ventures, weak team', { start: { team: 'weak' } }),
  venturePlayer('New ventures, weak team, trials timed well', { start: { team: 'weak' }, trial: 'read' }),
];

/** More games for the weak-team venture checks, which sit too close to their targets for a quick run's few games. */
export const weakVentureRuns = (seeds: number[]): Map<string, PlayResult[]> => new Map(weakVenturePlayers().map((p) => [p.name, runPlayer(p, seeds)]));

/** Poor play, besides random play and always the last option: no thought and nobody good to fall back on. */
export const POOR: Player[] = [
  { ...random, name: 'Random, with a weak team', start: { team: 'weak' } },
];

/**
 * Every player over the same seeds: the numbers behind the Quick Play checks in BENCHMARKS.md. `done` holds games already played (by player
 * name, in seed order) and collects the rest, so a run can be split across processes. `more` adds games for the edges over the rivals and the weak-team ventures.
 */
export function playerReport(games: number, seedBase: number, done: Map<string, PlayResult[]> = new Map(), more: Map<string, PlayResult[]> = new Map()): PlayerReport {
  const seeds = Array.from({ length: games }, (_, i) => seedBase + i);
  const run = (p: Player) => {
    const rs = done.get(p.name) ?? runPlayer(p, seeds);
    done.set(p.name, rs);
    return { name: p.name, rs };
  };
  const ref = run(deliberate());
  const baselines = [run(autopilot), run(random)];
  const rules = [
    run(positional(0, 'First option everywhere')),
    run(positional(1, 'Second option everywhere')),
    run(positional(-1, 'Last option everywhere')),
  ];
  const guides = [
    run(deliberate({ guide: fixedGuide('cautious'), name: 'Always guide cautiously' })),
    run(deliberate({ guide: fixedGuide('plan'), name: 'Always guide on plan' })),
    run(deliberate({ guide: fixedGuide('ambitious'), name: 'Always guide ambitiously' })),
  ];
  const openings = [
    run(openingPlayer('pass', 'Keep the bet')),
    run(openingPlayer('trim', 'Trim')),
    run(openingPlayer('refocus', 'Refocus')),
    run(openingPlayer('double', 'Double down')),
  ];
  const chro = run(deliberate({ name: 'CHRO default plan', plan: null }));
  const planRules = Object.entries(PLAN_RULES).map(([name, rule]) => run(planPlayer(name, rule)));
  const wfSet = [chro, ...planRules];
  const cfoPlan = run(capitalPlayer('CFO’s capital plan', null));
  const capitalSet = [cfoPlan, ...Object.entries(CAPITAL_RULES).map(([name, rule]) => run(capitalPlayer(name, rule)))];
  const buysCheap = run(timingPlayer('CFO’s plan, buying when cheap', false));
  const buysDear = run(timingPlayer('CFO’s plan, buying when dear', true));
  const postureSet = Object.entries(POSTURE_RULES).map(([name, rule]) => run(deliberate({ name, postures: rule })));
  const maintain = postureSet[0]!.rs;
  const autoTeams = [run(autoTeam('strong')), run(autoTeam('weak'))];
  const upgrade = run(teamPlayer('Upgrade the weak seats', upgradeTeam));
  const hiring = Object.entries(TEAM_RULES).map(([name, rule]) => run(teamPlayer(name, rule)));
  const building = Object.entries(BUILD_RULES).map(([name, rule]) => run(teamPlayer(name, rule)));
  const built = (name: string) => playStats('', building.find((x) => x.name === name)!.rs).meanEdge;
  const teamSet = [{ name: 'Keep the team', rs: ref.rs }, upgrade, ...hiring, ...building];
  const row = (x: { name: string; rs: PlayResult[] }, group: PlayerReport['rows'][number]['group']) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), group });
  const rows = [row(ref, 'reference'), ...baselines.map((x) => row(x, 'baseline')), ...rules.map((x) => row(x, 'rule'))];
  const stat = (name: string) => rows.find((r) => r.stats.name === name)!.stats;
  const dayRules = [run(deliberate({ name: 'Investor Day: always stretch', day: fixedDay('stretch') })), run(deliberate({ name: 'Investor Day: always conservative', day: fixedDay('conservative') }))];
  const daySet = [{ name: 'Investor Day: realistic', rs: ref.rs }, ...dayRules];
  const repeat = run(onePlayer('Same program again and again', false));
  const rotate = run(onePlayer('A different program each time', true));
  const deals = [run(dealPlayer('No deals', 'none')), run(dealPlayer('About one deal a year', 'steady')), run(dealPlayer('Stacking deals', 'stack'))];
  const readDeals = run({ ...deliberate({ name: 'Buy on the read' }), deal: buyOnRead });
  const allDeals = run({ ...deliberate({ name: 'Buy everything' }), deal: buyAll('ask') });
  const wholeSet = [{ name: 'Never buy', rs: ref.rs }, readDeals, allDeals];
  const exitSet = [{ name: 'Keep every unit', rs: ref.rs }, ...(['sell', 'spin', 'ipo'] as const).map((r) => run({ ...deliberate({ name: `Consumer in Year 2: ${r}` }), exits: leaveUnit(() => 'consumer', r, true) }))];
  const strongSet = [run({ ...deliberate({ name: 'No ventures, strong team' }), start: { team: 'strong' } }), run(venturePlayer('New ventures, strong team', { start: { team: 'strong' } }))];
  const weakSet = weakVenturePlayers().map(run).map((x) => ({ ...x, rs: [...x.rs, ...(more.get(x.name) ?? [])] }));
  const ventureSet = [{ name: 'No ventures', rs: ref.rs }, run(venturePlayer('Ventures at even odds or better', { odds: 0.5 })), run(venturePlayer('Every venture it can', {}))];
  // Timing the trial: the same ventures, always tested early, always as planned, always a quarter late.
  const trialSet = [{ name: 'Trial as planned', rs: ventureSet[2]!.rs }, ...(['early', 'late'] as const).map((trial) => run(venturePlayer(trial === 'early' ? 'Trial always early' : 'Trial always a quarter late', { trial })))];
  const ventureEdge = (set: { rs: PlayResult[] }[]) => playStats('', set[1]!.rs).meanEdge - playStats('', set[0]!.rs).meanEdge;
  // None at all: the COO doesn't fill the slots either.
  const noPrograms = run({ ...deliberate({ name: 'No programs' }), autoStrategy: false, orders: none });
  const keep = openings[0]!.rs;
  const share = (rs: PlayResult[], f: (r: PlayResult) => boolean) => rs.filter(f).length / rs.length;
  const drivers = varianceShares(ref.rs.map((r) => r.splits));
  const edges = edgePlayers().map((p) => playStats(p.name, [...done.get(p.name)!, ...(more.get(p.name) ?? [])]));
  const edge = (name: string) => edges.find((x) => x.name === name)!;
  // Poor play: no thought at all, or a policy that runs the company down.
  const poor = [stat('Random'), stat('Last option everywhere'), ...POOR.map((p) => playStats(p.name, run(p).rs))];
  const values = {
    playEpsVarShare: drivers.eps,
    playSentimentVarShare: sentimentShare(drivers),
    guideRuleGap: Math.max(...guides.map((x) => Math.abs(playStats('', x.rs).meanEdge - playStats('', ref.rs).meanEdge))),
    firedCareful: edge('Deliberate').firedContract,
    firedAutopilot: edge('Autopilot').firedContract,
    firedPoor: mean(poor.map((x) => x.firedContract)),
    slowdownShare: share(ref.rs, (r) => r.slowdown),
    fedBothWays: share(ref.rs, (r) => r.hikes > 0 && r.cuts > 0),
    rivalTsr: percentile(ref.rs.flatMap((r) => r.rivalTsrs), 0.5),
    deliberateEdge: edge('Deliberate').medianEdge,
    deliberateWin: edge('Deliberate').winShare,
    autopilotEdge: edge('Autopilot').medianEdge,
    autopilotWin: edge('Autopilot').winShare,
    randomEdge: stat('Random').medianEdge,
    randomWin: stat('Random').winShare,
    ruleH2hMin: Math.min(...rows.filter((r) => r.group === 'rule').map((r) => r.h2h)),
    programsWin: headToHead(ref.rs, noPrograms.rs),
    rotateWin: headToHead(rotate.rs, repeat.rs),
    steadyDealsEdge: playStats('', deals[1]!.rs).meanEdge - playStats('', deals[0]!.rs).meanEdge,
    stackDealsWin: headToHead(deals[2]!.rs, deals[1]!.rs),
    stackDealsEdge: playStats('', deals[2]!.rs).meanEdge - playStats('', deals[0]!.rs).meanEdge,
    readDealsEdge: playStats('', readDeals.rs).meanEdge - playStats('', ref.rs).meanEdge,
    allDealsWin: headToHead(allDeals.rs, ref.rs),
    venturesStrongEdge: ventureEdge(strongSet),
    venturesWeakEdge: ventureEdge(weakSet),
    venturesWeakTimedEdge: ventureEdge([weakSet[0]!, weakSet[2]!]),
    trialDominant: dominantOf(trialSet) ? 1 : 0,
    exitDominant: dominantOf(exitSet) ? 1 : 0,
    dayStretchEdge: playStats('', ref.rs).meanEdge - playStats('', dayRules[0]!.rs).meanEdge,
    dayConservativeEdge: playStats('', ref.rs).meanEdge - playStats('', dayRules[1]!.rs).meanEdge,
    // Only a fixed rule counts: setting targets on the odds is meant to be the best way.
    dayDominant: dayRules.some((x) => x.name === dominantOf(daySet)) ? 1 : 0,
    openingDominant: dominantOf(openings) ? 1 : 0,
    // Only a fixed rule counts as dominant; the careful plan (which adapts) may be the best way to plan.
    workforceDominant: dominantOf(wfSet) ? 1 : 0,
    capitalDominant: dominantOf(capitalSet) ? 1 : 0,
    timingEdge: playStats('', buysCheap.rs).meanEdge - playStats('', buysDear.rs).meanEdge,
    workforceH2hMin: Math.min(...planRules.map((x) => headToHead(ref.rs, x.rs))),
    // Only a fixed pattern counts as dominant; the unit-by-unit review (which adapts) may be the best way to run it.
    postureDominant: dominantOf(postureSet) ? 1 : 0,
    postureH2hMin: Math.min(...postureSet.map((x) => headToHead(ref.rs, x.rs))),
    autopilotStrongEdge: edge('Autopilot, strong team').meanEdge,
    autopilotWeakEdge: edge('Autopilot, weak team').meanEdge,
    hiringDominant: dominantOf(teamSet) ? 1 : 0,
    upgradeWin: headToHead(upgrade.rs, ref.rs),
    developEdge: built('Develop and hire') - playStats('', ref.rs).meanEdge,
    starsOverDevelop: built('Always hire stars') - built('Develop and hire'),
    promoteOverDevelop: built('Always promote from within') - built('Develop and hire'),
    morale: stat('Deliberate').morale,
    attrition: stat('Deliberate').attrition,
    sbcPct: stat('Deliberate').sbcPct,
    dilution: stat('Deliberate').dilution,
  };
  return {
    games,
    edges,
    rows,
    board: { rows: [edge('Deliberate'), edge('Autopilot, strong team'), edge('Autopilot'), edge('Autopilot, weak team'), ...poor.filter((x) => x.name !== 'Autopilot, weak team')] },
    opening: { rows: openings.map((x) => ({ stats: playStats(x.name, x.rs), h2hKeep: headToHead(x.rs, keep) })), dominant: dominantOf(openings) },
    workforce: {
      rows: [ref, ...wfSet].map((x) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), h2hDefault: headToHead(x.rs, chro.rs) })),
      dominant: dominantOf(wfSet),
    },
    capital: {
      rows: [ref, ...capitalSet, buysCheap, buysDear].map((x) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), h2hDefault: headToHead(x.rs, cfoPlan.rs) })),
      dominant: dominantOf(capitalSet),
    },
    team: {
      autopilot: [playStats('Autopilot, inherited team', baselines[0]!.rs), ...autoTeams.map((x) => playStats(x.name, x.rs))],
      rows: teamSet.map((x) => ({ stats: playStats(x.name, x.rs), h2hKeep: headToHead(x.rs, ref.rs) })),
      dominant: dominantOf(teamSet),
      upgradeWin: headToHead(upgrade.rs, ref.rs),
    },
    posture: {
      rows: [{ name: 'Unit by unit', rs: ref.rs }, ...postureSet].map((x) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), h2hMaintain: headToHead(x.rs, maintain) })),
      dominant: dominantOf(postureSet),
    },
    depth: [
      { title: 'Programs one at a time', rows: [repeat, rotate] },
      { title: 'Acquisitions', rows: deals },
      { title: 'Whole companies', rows: wholeSet },
      { title: 'Leaving a unit', rows: exitSet },
      { title: 'New ventures', rows: ventureSet },
      { title: 'New ventures with a strong team', rows: strongSet },
      { title: 'New ventures with a weak team', rows: weakSet },
      { title: 'Timing a venture’s trial', rows: trialSet },
      { title: 'Investor Day', rows: daySet },
    ].map((x) => ({ title: x.title, rows: x.rows.map((y) => ({ stats: playStats(y.name, y.rs), h2h: headToHead(y.rs, x.rows[0]!.rs) })) })),
    drivers,
    values,
  };
}
