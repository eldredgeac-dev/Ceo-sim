/**
 * One playable tenure on top of the engine: the session the UI drives and saves.
 * Pure TypeScript, no DOM. Everything is deterministic from the seed and the player's choices.
 */
import { TENURE_QUARTERS } from '../data/industrial';
import { applyLaunch } from './launch';
import { lengthOf } from './length';
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { operateQuarter } from '../engine/accounting';
import { generateShockPath, zeroShocks } from '../engine/macro';
import { clamp, netDebt, restatedEps, ttmEbitda } from '../engine/metrics';
import { DEFAULT_SANDBAG, createCompany, launchEffect, playQuarter, quarterGuidance, reportQuarter } from '../engine/sim';
import { formConsensus, guideRead } from '../engine/street';
import { Rng } from '../engine/rng';
import type { CompanyState, Decisions, PeriodPoint, QuarterRecord, QuarterShocks } from '../engine/types';
import { callInput, defaultCall, guideDef, type CallLog, type CallState, type GuideOption } from './call';
import { bringBack } from './expected';
import { applyCardPolicy, applyCardQuarter, choiceLabel, cardView, drawCards, isCore, unitKey } from './cards';
import { CONSEQUENCES } from './consequences';
import { add, newFx, type Cause, type Fx, type Note, type Pending } from './fx';
import { transact } from '../engine/portfolio';
import { integrationDrag, type Deal } from './integration';
import { applyDeal, dealOutcome, digestDeals, offerFor, pickText, type DealOutcome, type DealPick, type Offer } from './mna';
import { applyExits, exitsNow, type ExitPlans } from './exits';
import { ACTIVIST_QUARTERS, announce, canReset, cfoPicks, dayOpen, dayTurns, emptyDayBook, restateDay, settle, type DayBook, type DayPick } from './investorday';
import { advanceInitiatives, applyInitiatives, emptyOrders, running, withOrders, type Initiative, type Orders } from './initiatives';
import { readyVenture, trialToSet } from './ventures';
import { kpiSnapshot, type Kpi } from './kpis';
import { ANALYSTS } from './people';
import { quarterTag as quarterTagOf } from './format';
import { closeBench, develop, inheritedBench } from './bench';
import { SKILL_KEYS, craft } from './skills';
import { closePresidents, inheritedPresidents, lifts, presidentPosture } from './presidents';
import { settlePlan, stepRivalry, withRivalry, type Rivalry } from './rivalceos';
import type { RivalSnap } from './bosses';
import { teamAhead, type Target } from './raids';
import { applyBook, bookNow, isReviewQuarter, newBook, openBook, posturesOf, withPostures, type BuBook, type Postures } from './bu';
import type { CashMove } from './treasury';
import { MOST, NO_AUTH, SALE_MOST, adopt, closeAuth, coverFor, planRoom, type AuthAsk, type BuybackAuth } from './authorization';
import { NOTHING_USED, ON_PLAN, applyCapital, cashPath, cfoPlan, fit, isCapitalQuarter, marketCap, movedPath, planPart, usedAfter, withFlex, type CapitalCheck, type CapitalPlan, type CapitalUsed, type Flows } from './allocation';
import { planNeeds, defaultPlan, newWorkforce, workforceQuarter, type AnnualPlan, type QuarterResult, type Workforce, type WorkforceStats } from './workforce';
import { momentum, stockYear } from './stock';
import { spunShare } from './spins';
import { addMarkets, betsText, closeBets, cmoBets, isBetQuarter, newMarkets, stepMarkets, withBets, withMarkets, MAX_BETS, type MarketBook, type MarketId, type MarketStep, openMix, splitMix } from './markets';
import { applyStrategy, playStrategy, strategyNow, type StrategyBook, type StrategyId } from './strategy';
import { WARNING, luckNow, silentTrouble, troubleKey } from './surprises';
import { booked } from './margins';
import { scatter } from './scatter';
import { presidentForecasts, type UnitForecast } from './unitplan';
import type { Career } from './career';
import { turnNews, type Origin } from './origins';
import { applyNews, industryNotes } from './industries';
import { applyCustomer, followed, renewed, type Customer } from './customer';
import { STEPS, open, salesOf, stepsAt } from './size';
import { happened, choiceNews, choiceNewsIsYours, choiceTrust, newsTitle, returnNews, returnNewsIsYours } from './newsnames';
import { ROLES, closeTeam, emptyTeamOrders, hasTeamOrders, ordersText, execEffects, inheritedTeam, newsLabel, oldDeal, orderEffects, presetTeam, seatIncoming, stepClash, type Rec, type Role, type Team, type TeamOrders } from './execs';
import { OPENING_BONDS } from './capital';
import { pointsNow } from '../engine/restate';
import { averageOf, performance, standingParts } from '../engine/standing';
import { boardMeets, goalDraft, moveGoals, moveProbation, newBoard, type Ask, type BoardState, type Goal, type GoalId } from './board';
import { cover, type Coverage } from './analysts';
import { addedBy } from './added';
import { levers, streetFor, type Ceo, type CeoFile } from './ceo';
import { grow } from './lessons';
import { campCard, closeCampaign, openCampaign, pledgedExit, type CampCard, type CampEvent, type CampPast, type Campaign, type Refusal, type Sale } from './campaign';
import { dealShift, guideNow, judgeGuide, sayGuide, type GuideResult, type YearGuide, type YearPick } from './yearguide';
import { delegate, metricValues, quarterForecasts, type QuarterForecast } from './forecasts';
import { addPressure, mainUnit, newRivals, peerSurprise, peerTsr, performanceOf, reactToPrices, rivalInitiatives, rivalUnitRevenue, stepRivals, type RivalMove, type RivalState } from './rivals';

export const SAVE_VERSION = 22;
/** The oldest save format whose tenure review still opens. */
const OLDEST_REVIEW = 8;
export { TENURE_QUARTERS, lengthOf };
export const ENGINE = defaultEngineParams;
export const STREET = defaultStreetParams;
export const COMPANY = industrialCompany;

/** Standing orders the autopilot follows until the player changes them. */
export interface Policy {
  /** Per BU: R&D, capex and sales spend as multiples of baseline. */
  rd: Record<string, number>;
  capex: Record<string, number>;
  sales: Record<string, number>;
  /** The share of earnings the CFO walks the dividend toward. */
  payout: number;
  /** The quarter of the last dividend cut. */
  cutAt?: number;
  /** A cut a card orders for this quarter (0.5 = halved). */
  dividendCut?: number;
  /** Guidance shading: 0.04 = guide 4% below the internal forecast. Set by your last call's guide. */
  sandbag: number;
  /** A tax structure in force: points off the effective rate through a quarter. */
  taxCut?: { until: number; rate: number };
}

export interface CardState {
  id: string;
  /** A core lever (cards.ts) or a situation (events.ts, consequences.ts). */
  kind: string;
  unitId?: string;
  /** The rival the card is about, if any. */
  rivalId?: string;
  /** Who runs that rival and where you stood with them when it was dealt (rivalceos.ts), and whether it was a planned move. */
  rival?: RivalSnap;
  planned?: true;
  /** Dollar amount the card is about ($M), where it has one. */
  amount?: number;
  /** Card-specific detail (which customer, a target, a delay). */
  data?: number;
  /** Pre-drawn luck for outcomes decided when the quarter closes. */
  roll?: number;
  /** Who brought you an early warning (surprises.ts), by id. */
  teller?: string;
  /** The leader a rival is after (raids.ts). */
  person?: Target;
  /** For a consequence card: the earlier decision it came from. */
  cause?: Cause;
  /** Chosen option id; 'pass' takes the default; null = not decided yet (the lead exec decides it on autopilot). */
  choice: string | null;
  /** Only in a forecast: a step added to how the answer turns out, to measure what one is worth (angles.ts). */
  nudge?: number;
  /** What your team would choose on it, recorded when the quarter is reported. */
  team?: string;
  /** The execs' recommendations, recorded when the quarter is reported (for loyalty). */
  recs?: Rec[];
  /** Decided by this exec on autopilot, not by you. */
  by?: Role;
  /** The same, when the unit's president decided it: their name. */
  byName?: string;
  /** What the unit's president would do, recorded with the execs' recommendations. */
  gpRec?: { id: string; choice: string };
  /** An activist campaign or a bid (campaign.ts), as it stood when the card was dealt. */
  camp?: CampCard;
}

export interface OwnNews {
  v: number;
  name?: string;
  otherName?: string;
}

export interface QuarterLog {
  quarter: number;
  choices: { kind: string; unitId?: string; choice: string; label: string; title: string }[];
  /** The biggest piece of news beyond the numbers this quarter, by name (newsnames.ts), for "What moved the stock". */
  newsName?: string;
  /** The part of that news your choices caused: its log move, its biggest name, and the name of the rest. */
  newsOwn?: OwnNews;
  /** What you did or what came back that moved credibility, by name, before the squeeze near the top or bottom (credibility.ts). */
  trust?: { name: string; v: number }[];
  /** The cards as dealt and decided, and the strategy orders: enough to replay the quarter exactly. */
  cards: CardState[];
  orders: Orders;
  /** The earnings call that closed the quarter: guidance, tone and answers. */
  call?: CallLog;
  /** The annual plan committed this quarter (first quarters only), and the CHRO's default it was set against. */
  plan?: AnnualPlan;
  planDefault?: AnnualPlan;
  /** The capital plan committed this quarter (first quarters only), and the CFO's draft. */
  capital?: CapitalPlan;
  capitalDefault?: CapitalPlan;
  /** A change of pace this quarter, and what was then bought back ($M). */
  check?: CapitalCheck;
  checkBuyback?: number;
  /** What you asked the board to authorize this quarter and what it said, and what the CFO asked for with the plan (missing before authorizations existed). */
  asks?: AuthAsk[];
  authCover?: AuthAsk;
  /** The postures set at the annual business-unit review (first quarters only). */
  postures?: Postures;
  /** What each unit's president drafted for that review. */
  drafts?: Record<string, { posture: Postures[string]; name: string }>;
  /** The markets bet on this year, and the CMO's draft (first quarters only). */
  bets?: MarketId[];
  betsDefault?: MarketId[];
  /** The main strategy for the year (first quarters only; missing: none, and none before it). */
  strategy?: StrategyId;
  /** Each president's forecast of their unit's sales, and what happened. */
  unitForecasts?: UnitForecast[];
  /** Team orders given this quarter (hires, firings, retention grants, settled clashes). */
  team?: TeamOrders;
  /** Your skills, perks and reputation as you played it (missing: an ordinary CEO). */
  ceo?: Ceo;
  /** The rivals had CEOs that quarter (missing: it was played before they did, and replays that way). */
  bosses?: true;
  /** Each exec's forecast of their number for the quarter, and what happened (the track record). */
  forecasts?: QuarterForecast[];
  /** The team news that moved the stock this quarter, as "What moved the stock" labels it. */
  execNews?: string;
  /** What the CFO did with spare cash on autopilot. */
  cash?: CashMove;
  /** The team orders in words. */
  teamText?: string;
  /** Investor Day targets announced this quarter (or reset to), and who set them. */
  dayPicks?: DayPick[];
  dayBy?: Role;
  /** The company that was for sale, your bid for it (none: you passed), and how it ended. */
  offer?: Offer;
  dealPick?: DealPick;
  dealOutcome?: DealOutcome;
  /** Units that left this quarter, and how (first quarters only). */
  exits?: ExitPlans;
  /** Leftover overhead from earlier exits cut this quarter. */
  cutLeftover?: boolean;
  /** What you said about the full year: the number that stood after this quarter, and what it would have been by default. */
  guide?: { pick: YearPick; eps: number; base: number };
}

/** briefing -> results -> next briefing. ('call' is the parked earnings call: see CALL_QA in call.ts.) */
export type Phase = 'briefing' | 'call' | 'results' | 'ended';

export interface Session {
  version: number;
  seed: number;
  /** Quarters completed. */
  quarter: number;
  phase: Phase;
  state: CompanyState;
  records: QuarterRecord[];
  policy: Policy;
  cards: CardState[];
  /** The Street's revenue estimate for each played quarter. */
  revenueEstimates: number[];
  /** The peer group: three named rivals playing in the same world. */
  rivals: RivalState[];
  /** Their CEOs' plans, and CEOs between jobs (rivalceos.ts). Missing only in quarters from before they had CEOs. */
  rivalry?: Rivalry;
  /** Consequences of past choices still waiting to come back. */
  pending: Pending[];
  /** Consequences that came back as headlines, newest last (the current quarter's show on the briefing). */
  notes: Note[];
  /** Quarter each card kind was last dealt (no repeats within EVENT_COOLDOWN quarters). Below zero: in your last job. */
  dealt: Record<string, number>;
  /** Lasting state from past choices (e.g. a hiring freeze in force until a quarter). */
  flags: Record<string, number>;
  history: QuarterLog[];
  /** Strategic initiatives started so far (running, done, failed or killed). */
  initiatives: Initiative[];
  /** Every business bought so far (integration.ts). */
  deals: Deal[];
  /** A company for sale this quarter (mna.ts), and your bid for it. */
  offer?: Offer;
  dealPick?: DealPick;
  /** In a replay: how this quarter's bid really ended. A replay has no board, so it can't hold the vote again. Never kept. */
  dealTold?: DealOutcome;
  /** You have looked at it and decided, bid or not. */
  dealSeen?: boolean;
  /** How each unit on Exit is to leave (exits.ts), for this quarter's review. */
  exits: ExitPlans;
  /** Cut the overhead earlier exits left behind. */
  cutLeftover?: boolean;
  /** Investor Day: the standing targets, and how past ones ended (investorday.ts). */
  day: DayBook;
  /** Targets to announce (or reset to) this quarter. */
  dayPicks: DayPick[];
  /** Set by the CFO on autopilot. */
  dayBy?: Role;
  /** Start, scale-up and kill orders for this quarter (the strategy slot). */
  orders: Orders;
  /** The operating scoreboard, one snapshot per played quarter. */
  kpis: Kpi[];
  /** "Your decisions at work" for the quarter just played (recap.ts), once measured. */
  recap?: import('./recap').RecapItem[];
  /** During the earnings call: the briefing to re-close from, and the guidance options. */
  call?: CallState;
  /** Morale, pay, talent, grants (M3). */
  workforce: Workforce;
  /** This year's plan as drafted (committed when a first quarter is reported). */
  plan: AnnualPlan;
  /** The CHRO's default for this year's plan. */
  planDefault: AnnualPlan;
  /** The year's capital plan (allocation.ts), the CFO's draft of it, this quarter's change of pace, and what it has used so far this year. */
  capital: CapitalPlan;
  capitalDefault: CapitalPlan;
  capitalCheck: CapitalCheck;
  capitalUsed: CapitalUsed;
  /** What the board lets you buy back (authorization.ts). Missing in a game from before it, until loaded. */
  auth?: BuybackAuth;
  /** Your requests this quarter. */
  asks?: AuthAsk[];
  /** In a first quarter: what the CFO will ask for if the plan needs more than is left. */
  authCover?: AuthAsk;
  /** What the plan expected the business to have brought in by the end of each quarter this year, $M. */
  cashPlan?: number[];
  /** Workforce snapshot, one per played quarter. */
  people: WorkforceStats[];
  /** Each business unit's posture and what it has done to growth and margin so far (bu.ts). */
  book: BuBook;
  /** The postures as drafted for this year's review (they take effect when a first quarter is reported). */
  postures: Postures;
  /** What each unit's president would do with it this year. */
  drafts?: QuarterLog['drafts'];
  /** End markets: this year's bets, the CMO's draft of them, and what they have done so far (markets.ts). */
  bets: MarketId[];
  betsDefault: MarketId[];
  /** You set this year's bets yourself. */
  betsSet?: boolean;
  markets: MarketBook;
  /** The main strategy and how far the company has lined up behind it (strategy.ts). Missing: no single strategy. */
  strategy?: StrategyBook;
  /** This year's pick, when it changes the strategy. */
  strategyPick?: StrategyId;
  /** The four quarters before you took over, for the growth bridges. */
  before: PeriodPoint[];
  /** The executive team (M4). */
  team: Team;
  /** Hires, firings, retention grants and settled clashes ordered this quarter. */
  teamOrders: TeamOrders;
  /** Let the COO fill free strategy slots on autopilot (default on). */
  autoStrategy?: boolean;
  /** Off: spare cash waits for you. On (default): the CFO acts on it past a line (game/treasury.ts). */
  autoCash?: boolean;
  /** The CFO's move with spare cash this quarter, set when the quarter is reported. */
  cash?: CashMove;
  /** Recap counterfactual only: an average team at baseline pay in place of yours. */
  neutralTeam?: boolean;
  /** Counterfactual only: the company's own luck taken out of every quarter. */
  calm?: boolean;
  /** What every choice has done to each quarter so far (ledger.ts), once measured. */
  ledger?: import('./ledger').Ledger;
  /** The slides of every quarter reported so far, past jobs included (deck.ts). */
  decks?: import('./deck').DeckData[];
  /** What every choice did to the whole tenure (review.ts), measured once with the last quarter's results. */
  review?: import('./review').TenureEffect[];
  /** This year's guide to the Street, what you say about it this quarter, and how past years ended (yearguide.ts). */
  guide?: YearGuide;
  guidePick?: { pick: YearPick; eps?: number; base?: number };
  guideResults: GuideResult[];
  /** The board: goals, confidence and where you stand (board.ts). Replays run without one. */
  board?: BoardState;
  /** What your choices added each quarter against leaving it to your team, as a share of the company's value (added.ts). */
  added?: number[];
  /** What you asked to change in this year's goals. */
  goalAsks?: Partial<Record<GoalId, Ask>>;
  /** The goals as you agreed them, while the quarter is being reported. */
  goalsAgreed?: Goal[];
  /** Ratings and price targets (analysts.ts). */
  analysts?: Coverage;
  /** Stock splits made here, and when you last turned one down (splits.ts). */
  splits?: import('./splits').StockSplit[];
  splitNo?: number;
  /** Quarters in this job (missing: a single five-year tenure). */
  length?: number;
  /** Your career across companies (career.ts), when this game is one. */
  career?: Career;
  /** The company as you found it, when you moved to it from another job. */
  start?: StartState;
  /** The activist or buyer at the door now (campaign.ts), those before them in this job, and the last thing that happened with them. */
  camp?: Campaign;
  campLog?: CampPast[];
  campNews?: CampEvent;
  /** Board seats a fund holds, and until when. */
  seats?: { n: number; until: number };
  /** The last bid you turned down. */
  turned?: Refusal;
  /** The company has been sold. */
  sold?: Sale;
  /** How many steps of growth are behind you (size.ts). Missing: a large company, with everything open. */
  steps?: number;
  /** The one big customer of a small company (customer.ts). */
  customer?: Customer;
  /** You: skills, perks and labels (ceo.ts), and where they came from. Missing: an ordinary CEO. */
  ceo?: Ceo;
  ceoFile?: CeoFile;
}

/** A company you take over part-way through a career, on your first day. */
export interface StartState {
  state: CompanyState;
  rivals: RivalState[];
  /** What the rivals' CEOs bring with them, when you came from another job. */
  rivalry?: Rivalry;
  team: Team;
  /** The people you find there (missing: an ordinary workforce, a little better or worse). */
  people?: { morale: number; talent: number };
  /** The story behind the company your career started at (origins.ts). Missing: you were hired away to it. */
  origin?: Origin;
  /** The cards you saw in your last job, by quarter counted back from the first day here: they stay away as long as they would have there. */
  seen?: Record<string, number>;
  /** For a smaller company: the steps of growth it has behind it, and its one big customer. */
  steps?: number;
  customer?: Customer;
  /** Your first Investor Day here, when the last one was too recent for the usual quarter. */
  dayFrom?: number;
}

/** Worlds are drawn this far ahead. A longer world starts exactly like a shorter one. */
export const WORLD_QUARTERS = 40;

const GUIDE_IDS = ['stretch', 'plan', 'conservative', 'sandbag'] as const;
const ANALYST_NAMES = Object.fromEntries(Object.entries(ANALYSTS).map(([k, v]) => [k, v.name])) as Record<string, string>;

const shockCache = new Map<number, QuarterShocks[]>();
export function shocksFor(seed: number, quarter: number): QuarterShocks {
  let path = shockCache.get(seed);
  if (!path) {
    path = generateShockPath(seed, WORLD_QUARTERS, COMPANY.units.length).shocks;
    shockCache.set(seed, path);
  }
  return path[quarter]!;
}

export function defaultPolicy(units: { id: string }[] = COMPANY.units): Policy {
  const ones = Object.fromEntries(units.map((u) => [u.id, 1]));
  return { rd: { ...ones }, capex: { ...ones }, sales: { ...ones }, payout: 0.4, sandbag: DEFAULT_SANDBAG };
}

/** Options for bots and tests: start with a whole strong or weak team instead of the inherited one. */
export interface SessionOptions {
  team?: 'strong' | 'weak';
  /** False replays a game saved before there were bonds (M5): all its debt floats. */
  bonds?: boolean;
  /** Quarters in the job. */
  length?: number;
  /** Take over this company instead of the opening one. */
  start?: StartState;
  /** Who you are. */
  ceo?: Ceo;
  /** False replays a game from before the rivals had CEOs. */
  bosses?: boolean;
}

const withBench = (seed: number, team: Team): Team => (team.bench ? team : { ...team, bench: inheritedBench(seed, team) });

export function newSession(seed: number, forced?: CardState[], opts: SessionOptions = {}): Session {
  const world = generateShockPath(seed, WORLD_QUARTERS, COMPANY.units.length);
  const start = opts.start;
  const state = start ? start.state : createCompany(COMPANY, ENGINE, STREET, world.startRegime);
  if (!start && opts.bonds !== false) state.bonds = OPENING_BONDS.map((b) => ({ ...b }));
  const units = state.units.filter((u) => !u.gone).map((u) => u.id);
  const team = start ? start.team : opts.team ? presetTeam(seed, opts.team) : inheritedTeam(seed);
  const s: Session = {
    version: SAVE_VERSION,
    seed,
    quarter: 0,
    phase: 'briefing',
    state,
    records: [],
    policy: defaultPolicy(state.config.units),
    cards: [],
    revenueEstimates: [],
    rivals: start ? start.rivals : newRivals(world.startRegime),
    pending: [],
    notes: [],
    dealt: { ...start?.seen },
    flags: {},
    history: [],
    initiatives: [],
    deals: [],
    exits: {},
    day: emptyDayBook(),
    dayPicks: [],
    orders: emptyOrders(),
    kpis: [],
    workforce: newWorkforce(state, seed, start?.people),
    plan: undefined as unknown as AnnualPlan,
    planDefault: undefined as unknown as AnnualPlan,
    capital: undefined as unknown as CapitalPlan,
    capitalDefault: undefined as unknown as CapitalPlan,
    capitalCheck: ON_PLAN,
    capitalUsed: NOTHING_USED,
    auth: NO_AUTH,
    asks: [],
    people: [],
    book: newBook(state),
    postures: posturesOf(newBook(state)),
    bets: [],
    betsDefault: [],
    markets: newMarkets(state),
    before: state.trailing.slice(-4).map((t) => t.point),
    team: withBench(seed, team.presidents ? team : { ...team, presidents: inheritedPresidents(seed, units, team) }),
    teamOrders: emptyTeamOrders(),
    guideResults: [],
    board: newBoard(start?.origin?.story),
    ...(opts.length ? { length: opts.length } : {}),
    ...(start ? { start } : {}),
    ...(start?.steps !== undefined ? { steps: start.steps } : {}),
    ...(start?.customer ? { customer: start.customer } : {}),
    ...(opts.ceo ? { ceo: opts.ceo } : {}),
  };
  s.planDefault = defaultPlan(s.workforce, state, 0, craft(s.team.seats.chro));
  s.plan = s.planDefault;
  const request = coverFor(s);
  if (request) s.authCover = request;
  s.capitalDefault = cfoPlan(s);
  s.capital = s.capitalDefault;
  s.betsDefault = cmoBets(s);
  s.bets = s.betsDefault;
  s.analysts = cover(s);
  const began = start?.rivalry ? { ...s, rivalry: start.rivalry } : opts.bosses === false ? s : withRivalry(s);
  return settlePlan(deal(began, [], forced));
}

/** Day one of this same game, for a replay: the same company, team, bonds and length of job. */
export const dayOne = (s: Session): Session => newSession(s.seed, s.history[0]!.cards, { bonds: !!s.state.bonds, bosses: !!s.history[0]!.bosses, ...(s.length ? { length: s.length } : {}), ...(s.start ? { start: s.start } : {}), ...(s.history[0]!.ceo ? { ceo: s.history[0]!.ceo } : {}) });

/**
 * The cards of a replayed quarter: the logged situations and levers with their logged choices,
 * and the replay's own consequence cards in place of the logged ones (a counterfactual can change
 * which consequences come due).
 */
function forcedDeal(due: CardState[], forced: CardState[]): CardState[] {
  const left = [...due];
  const cards: CardState[] = [];
  for (const f of forced) {
    if (!f.cause) {
      cards.push({ ...f });
      continue;
    }
    const i = left.findIndex((c) => c.kind === f.kind);
    if (i < 0) continue;
    const c: CardState = { ...left.splice(i, 1)[0]!, choice: f.choice };
    if (f.recs) c.recs = f.recs;
    if (f.by) c.by = f.by;
    if (f.byName) c.byName = f.byName;
    cards.push(c);
  }
  return [...cards, ...left];
}

/** Deal a quarter's cards and remember what was dealt. `forced` replays a logged quarter. */
function deal(s: Session, due: CardState[], forced?: CardState[]): Session {
  const cards = forced ? forcedDeal(due, forced) : drawCards(s, due);
  const dealt = { ...s.dealt };
  for (const c of cards) {
    dealt[c.kind] = s.quarter;
    if (c.unitId && isCore(c.kind)) dealt[unitKey(c.kind, c.unitId)] = s.quarter;
    if (c.kind === WARNING) dealt[troubleKey(c.data)] = s.quarter;
  }
  return { ...s, cards, dealt };
}

/** What the autopilot does under a policy, before any one-off card choices. */
export function autopilotDecisions(state: CompanyState, policy: Policy): Decisions {
  const units: Decisions['units'] = {};
  for (const u of state.config.units) {
    units[u.id] = {
      rdMultiplier: policy.rd[u.id] ?? 1,
      capexMultiplier: policy.capex[u.id] ?? 1,
      salesMultiplier: policy.sales[u.id] ?? 1,
      priceChange: 0,
    };
  }
  const tax = policy.taxCut && state.quarter < policy.taxCut.until ? policy.taxCut.rate : 0;
  return {
    units,
    ...(tax ? { extras: { taxRate: -tax } } : {}),
    costCutProgram: 0,
    buyback: 0,
    debtChange: 0,
    dividendPerShare: state.dividendPerShare,
    guidanceSandbag: policy.sandbag,
  };
}

export interface Resolved {
  decisions: Decisions;
  /** Standing orders after this quarter's cards. */
  policy: Policy;
  /** The business units' postures once this quarter has been played. */
  book: BuBook;
  fx: Fx;
  /** The workforce through this quarter, before the engine plays it. */
  people: QuarterResult;
  /** What the capital plan did this quarter. */
  flows: Flows;
  /** What the end markets do this quarter. */
  markets: MarketStep;
  /** The main strategy after this quarter. */
  strategy?: StrategyBook;
}

/** An annual plan is set in each first quarter. */
export const isPlanQuarter = (q: number) => q % 4 === 0;

const addBought = (u: CapitalUsed, x: number): CapitalUsed => (x ? { ...u, bought: u.bought + x } : u);

/** Milestones hit minus gates failed and programs killed last quarter. */
function initiativeNews(s: Session): number {
  let n = 0;
  for (const a of s.initiatives) for (const e of a.log) if (e.quarter === s.quarter - 1) n += e.tone === 'good' ? 1 : e.tone === 'bad' ? -1 : 0;
  return n;
}

const withYou = <T extends { morale: number }>(s: Session, x: T): T => (levers(s).morale ? { ...x, morale: x.morale + levers(s).morale } : x);

/** Step the workforce for a quarter about to be played and add its effects to the decisions. */
function applyPeople(s: Session, decisions: Decisions, fx: Fx, wf: Workforce, quarter: number, ctx: { plan?: AnnualPlan; running: number }): QuarterResult {
  const ex = decisions.extras;
  const units = ex?.units ? Object.values(ex.units) : [];
  const healthShock = units.length ? units.reduce((a, u) => a + (u.health ?? 0), 0) / s.state.units.length : 0;
  const lastSurprise = quarter === s.quarter ? s.records.at(-1)?.surprise : 0;
  const people = workforceQuarter(wf, {
    state: s.state,
    quarter,
    newPlan: ctx.plan,
    fx: fx.wf,
    healthShock,
    costCut: decisions.costCutProgram,
    lastSurprise,
    stockYear: quarter === s.quarter ? stockYear(s) : 0,
    momentum: quarter === s.quarter ? momentum(s) : 0,
    acquired: ([...(ex?.acquisitions ?? []), ...(ex?.deals ?? [])].reduce((a, x) => a + x.annualRevenue, 0) / 4 - (ex?.exits ?? []).reduce((a, x) => a + (x.route === 'ipo' ? 0 : (s.state.units.find((u) => u.id === x.unitId)?.quarterlyRevenue ?? 0)), 0)) / Math.max(1, s.state.units.reduce((a, u) => a + u.volume * u.priceIndex, 0)),
    initiativesRunning: ctx.running,
    initiativeNews: quarter === s.quarter ? initiativeNews(s) : 0,
    exec: withYou(s, execEffects(s.team, quarter, s.neutralTeam)),
  });
  decisions.workforce = people.input;
  const e = (decisions.extras ??= {});
  const ux = (e.units ??= {});
  for (const [id, sh] of Object.entries(people.units)) {
    const u = (ux[id] ??= {});
    u.volume = (u.volume ?? 0) + (sh.volume ?? 0);
    if (sh.volume) u.volumeBy = { ...u.volumeBy, people: { volume: sh.volume } };
  }
  return people;
}

/** The name of the biggest news on the side the stock moved. */
function topNews(news: { name?: string; v: number }[]): string | undefined {
  const side = Math.sign(news.reduce((a, n) => a + n.v, 0)) || 1;
  return [...news].sort((a, b) => side * (b.v - a.v))[0]?.name;
}

function ownNews(news: { name?: string; v: number; yours: boolean }[]): { newsOwn?: OwnNews } {
  const own = news.filter((n) => n.yours);
  if (!own.length) return {};
  return { newsOwn: { v: own.reduce((a, n) => a + n.v, 0), name: topNews(own), otherName: topNews(news.filter((n) => !n.yours)) } };
}

/**
 * Resolve a quarter: standing orders change the policy, the autopilot builds the quarter from it,
 * then cards and consequences due this quarter add their one-off effects.
 */
export function resolveCards(s0: Session, cards: CardState[] = s0.cards, preview = false): Resolved {
  const s = withFlex(s0);
  const policy: Policy = { ...s.policy, rd: { ...s.policy.rd }, capex: { ...s.policy.capex }, sales: { ...s.policy.sales } };
  for (const c of cards) applyCardPolicy(s, c, policy);
  // Each unit's posture scales the budgets for the year, on top of the standing orders.
  const bus = bookNow(s);
  // Bets on end markets move money toward the units that sell into them.
  const budgets = withCapex(withBets(withPostures(policy, bus), s.state, s.markets, s.bets), s.capital.capex);
  const decisions = autopilotDecisions(s.state, budgets);
  const markets = stepMarkets(s.seed, s.state, s.markets, s.bets, s.quarter);
  addMarkets(decisions, markets);
  booked(decisions, 'rivals', () => addPressure(decisions, s.state, oldDeal(s.team)));
  let book = bus;
  booked(decisions, 'posture', () => (book = applyBook(bus, s.state, decisions, s.quarter, s.neutralTeam ? {} : lifts(s.team, (id) => bus[id]?.posture, s.quarter))));
  const fx = newFx(s, decisions, policy, preview);
  const sentiment = () => fx.d.extras?.sentiment ?? 0;
  const trust = () => fx.d.extras?.credibility ?? 0;
  for (const n of s.notes) {
    if (n.quarter !== s.quarter) continue;
    const s0 = sentiment();
    const t0 = trust();
    booked(decisions, happened(n), () => (CONSEQUENCES[n.kind]?.apply ? CONSEQUENCES[n.kind]!.apply!(fx, n) : n.kind.startsWith('cust') ? applyCustomer(fx, n) : applyNews(fx, n)));
    if (trust() !== t0) fx.trust.push({ name: newsTitle(returnNews(n) ?? n.cause.title), v: trust() - t0 });
    if (sentiment() !== s0) fx.news.push({ name: returnNews(n), v: sentiment() - s0, yours: returnNewsIsYours(n) });
  }
  applyInitiatives(fx, withOrders(s));
  applyLaunch(fx);
  // The team: severance, retention grants and the Street's read of departures and hires (M4).
  const team = orderEffects(s);
  if (team.charge) add(fx, 'charge', team.charge);
  if (team.opex) add(fx, 'opex', team.opex);
  // A rival you hire from loses some business with them, and comes for your people in return.
  for (const x of team.from) {
    const r = s.rivals.find((y) => y.id === x.rivalId);
    const unitId = x.unitId ?? (r && mainUnit(r));
    if (r && unitId) fx.rivals.push({ rivalId: r.id, unitId, revenue: -(x.unitId ? 0.015 : 0.005) * rivalUnitRevenue(r, unitId) });
    fx.flags.raidedUntil = s.quarter + 6;
  }
  for (const n of team.news) {
    add(fx, 'exec', n.move);
    if (n.credibility) {
      add(fx, 'credibility', n.credibility);
      fx.trust.push({ name: n.text, v: n.credibility });
    }
  }
  for (const c of cards) {
    const before = fx.later.length;
    const s0 = sentiment();
    const t0 = trust();
    // Nothing goes exactly to plan: the real quarter lands a little better or worse than any forecast.
    booked(decisions, choiceName(s, c), () => scatter(fx, c, () => applyCardQuarter(fx, c)));
    if (trust() !== t0) fx.trust.push({ name: choiceTrust(c, cardView(s, c).title, choiceLabel(s, c)), v: trust() - t0 });
    if (sentiment() !== s0) fx.news.push({ name: choiceNews(c), v: sentiment() - s0, yours: choiceNewsIsYours(c) });
    // Tag what this card scheduled with the decision that caused it.
    for (let i = before; i < fx.later.length; i++) (fx.later[i] as Pending).cause = { quarter: s.quarter, title: cardView(s, c).title, choice: choiceLabel(s, c) };
  }
  booked(decisions, 'deals', () => integrationDrag(fx));
  const mark = (from: number, title: string, choice: string) => {
    for (let i = from; i < fx.later.length; i++) (fx.later[i] as Pending).cause ??= { quarter: s.quarter, title, choice };
  };
  const n0 = fx.later.length;
  booked(decisions, 'deals', () => applyDeal(fx));
  if (s.offer && s.dealPick) mark(n0, `Buying ${s.offer.name}`, `Bought ${s.offer.name} for ${pickText(s.offer, s.dealPick).replace(': ', ', ')}`);
  booked(decisions, 'deals', () => digestDeals(fx));
  const n1 = fx.later.length;
  applyExits(fx);
  // A unit can sell for more than the whole company is priced at, so the board stops at half the company.
  if (s.auth) decisions.buyback = Math.min(decisions.buyback, SALE_MOST * marketCap(s.state));
  const agreed = decisions.buyback;
  mark(n1, 'Unit review', 'Exit');
  let flows!: Flows;
  booked(decisions, 'upkeep', () => (flows = applyCapital(fx)));
  if (s.cash?.action === 'buyback') decisions.buyback += s.cash.amount;
  if (s.auth) {
    // Spare cash buys stock only as far as the board has authorized it. What a settlement or a sale is for was approved with it.
    const extra = s.cash?.action === 'buyback' ? s.cash.amount : 0;
    const kept = Math.max(0, extra - Math.max(0, planRoom(s) - flows.buyback));
    decisions.buyback -= kept;
    flows.approved = agreed;
    flows.outside = agreed + extra - kept;
  }
  if (s.cash?.action === 'paydown') decisions.debtChange -= s.cash.amount;
  let strategy: StrategyBook | undefined;
  booked(decisions, 'strategy', () => (strategy = playStrategy(fx, cards)));
  const people = applyPeople(s, decisions, fx, s.workforce, s.quarter, {
    plan: isPlanQuarter(s.quarter) ? s.plan : undefined,
    running: running(withOrders(s)).length,
  });
  return { decisions, policy, book, fx, people, flows, markets, ...(strategy ? { strategy } : {}) };
}

/** A card and what was chosen on it, as a cause: "Raise prices?: Raise 3%" reads "Raise prices: Raise 3%". */
const choiceName = (s: Session, c: CardState): string => (c.choice && c.choice !== 'pass' ? `${cardView(s, c).title.replace(/\?$/, '')}: ${choiceLabel(s, c)}` : cardView(s, c).title);

/** The year's capital spending on top of each unit's budget. */
function withCapex(policy: Policy, x: number): Policy {
  return x === 1 ? policy : { ...policy, capex: Object.fromEntries(Object.entries(policy.capex).map(([id, v]) => [id, v * x])) };
}

/** The Street's setup for the coming quarter, as the briefing shows it: guidance from the last call. */
export function streetSetup(state: CompanyState, decisions: Decisions) {
  const forecast = operateQuarter(state, decisions, zeroShocks(state.units.length), ENGINE);
  const investment = Math.max(0, decisions.extras?.investment ?? 0);
  const guidance = quarterGuidance(state, decisions, investment, ENGINE);
  const { consensus } = formConsensus(transact(state, decisions.extras, ENGINE).state, guidance, investment, launchEffect(state, decisions, ENGINE));
  return { guidance, consensus, revenueEstimate: forecast.income.revenue };
}

/** Investor Day's part of a quarter's decisions. */
function withDay(d: Decisions, day: DayBook, credibility: number): Decisions {
  return { ...d, extras: { ...d.extras, investorDay: dayTurns(day), credibility: (d.extras?.credibility ?? 0) + credibility } };
}

/**
 * Everything about closing a quarter that happens before the earnings call, so it can't depend on what is
 * said there. The call screen closes the quarter once per guide: this part is worked out once for all of them.
 */
function playedBeforeCall(s: Session) {
  const resolved = resolveCards(s);
  const { decisions, fx } = resolved;
  const { revenueEstimate } = streetSetup(s.state, decisions);
  const rng = new Rng(s.seed * 4099 + s.quarter * 7333 + 17);

  // Rivals answer the player's price moves, then make moves of their own.
  const playerPrice = Object.fromEntries(Object.entries(decisions.units).map(([id, u]) => [id, u.priceChange ?? 0]));
  const reaction = reactToPrices(s.rivals, playerPrice, s.quarter, rng, ENGINE.priceElasticityLong - ENGINE.priceElasticityShort);
  for (const [unitId, x] of Object.entries(reaction.playerShare)) {
    const ex = (decisions.extras ??= {});
    const u = ((ex.units ??= {})[unitId] ??= {});
    u.shareLoss = (u.shareLoss ?? 0) + x;
    if (x) u.volumeBy = { ...u.volumeBy, answers: { shareLoss: x } };
  }
  for (const e of fx.rivals) if (e.price) (reaction.rivalPrice[e.rivalId] ??= {})[e.unitId] = (reaction.rivalPrice[e.rivalId]![e.unitId] ?? 0) + e.price;
  // Rivals with a CEO plan their moves, and they come as cards (rivalceos.ts).
  const initiatives = s.rivalry ? [] : rivalInitiatives(s.rivals, s.state.regime, s.quarter, rng, s.workforce.morale);
  const rivalPrices = reaction.rivalPrice;
  for (const { rivalId, move } of initiatives) if (move.kind === 'priceCut') (rivalPrices[rivalId] ??= {})[move.unitId!] = move.size!;

  const shocks = withMarkets(s.calm ? calmShocks(shocksFor(s.seed, s.quarter)) : shocksFor(s.seed, s.quarter), s.state, resolved.markets);
  // The rivals report too: how much of a miss hit everyone decides what it costs you.
  const rivals = stepRivals(s.rivals, s.seed, WORLD_QUARTERS, s.quarter, (q) => shocksFor(s.seed, q), rivalPrices, fx.rivals, [
    ...reaction.moves,
    ...initiatives,
  ]);
  const sector = peerSurprise(rivals);
  // Investor Day: the Street re-rates on the announcement, and settles up with the last quarter's results.
  const said = announce(s);
  const ex = decisions.extras;
  const told = { ...said, day: ex?.deals?.length || ex?.exits?.length ? restateDay(said.day, s.state, transact(s.state, ex, ENGINE).state, s.quarter) : said.day };
  // The quarter's own results: the Street reacts to the call only after them.
  const reported = reportQuarter(s.state, withDay(decisions, told.day, told.credibility), shocks, ENGINE);
  return { resolved, revenueEstimate, rivals, sector, shocks, told, reported };
}
type Played = ReturnType<typeof playedBeforeCall>;
/** Kept from opening the call to closing it. A loaded save has none, and works it out again. */
const playedAtCall = new WeakMap<Session, Played>();

/**
 * Play the quarter with the player's choices; everything else on autopilot. The rivals play too.
 * `call` is the earnings call that closes it (guidance, tone, answers); without one, the autopilot
 * guides at the standing cushion and sticks to the prepared remarks.
 */
export function closeQuarter(s: Session, call?: CallLog, played?: Played): Session {
  if (s.phase !== 'briefing') return s;
  const { resolved, revenueEstimate, rivals, sector, shocks, told, reported } = played ?? playedBeforeCall(s);
  const { book, fx, people, flows } = resolved;
  const changed = reported.result.portfolio.state.changes?.slice(s.state.changes?.length ?? 0);
  const said = sayGuide(s, dealShift(changed, s.quarter));
  // Cards have been played by now, so the plan as changed this quarter is the plan.
  const { capital, capitalCheck } = withFlex(s);
  const callLog: CallLog = { ...(call ?? defaultCall(resolved.policy.sandbag)), year: { sentiment: said.sentiment, credibility: said.credibility } };
  // Copies: `played` is shared by every guide the call offers.
  const decisions: Decisions = { ...resolved.decisions, call: callInput(callLog) };
  const policy: Policy = { ...resolved.policy, sandbag: guideDef(callLog.guide).sandbag };
  const now = reported.result;
  const standing = rivals.length ? standingParts(performance([...pointsNow(now.portfolio.state), now.point], now.balance, s.state.config.taxRate), averageOf(rivals.map((r) => performanceOf(r.state))), STREET) : undefined;
  const street = (day: DayBook, credibility: number) => {
    return playQuarter(s.state, withDay(decisions, day, credibility), shocks, ENGINE, streetFor(s, STREET), { surprise: sector, reported, ...(standing ? { standing } : {}) });
  };
  let out = street(told.day, told.credibility);
  const day = settle(told.day, [...s.records, out.record].slice(-4), s.quarter);
  const settled = day !== told.day ? day.results.at(-1)! : null;
  // The year is in: the Street checks it against your full-year guide.
  const judged = judgeGuide(said.guide, s.quarter, [...s.records, out.record].slice(-4), rivals);
  if (judged) {
    callLog.year = { sentiment: said.sentiment + judged.sentiment, credibility: said.credibility + judged.credibility };
    decisions.call = callInput(callLog);
  }
  if (settled || judged) out = street(day, told.credibility + (settled?.credibility ?? 0));
  const missed: Record<string, number> = settled?.targets.some((t) => !t.hit) ? { activistUntil: s.quarter + ACTIVIST_QUARTERS } : {};
  const { dayBy: _dayBy, offer, dealPick, dealTold: _told, dealSeen: _seen, cutLeftover, guidePick: _said, goalAsks: _asks, goalsAgreed, asks, authCover, cashPlan: _path, strategy: _strategy, strategyPick: _pick, ...kept } = s;
  const trust = [
    ...fx.trust,
    ...(told.credibility ? [{ name: 'Investor Day reset', v: told.credibility }] : []),
    ...(settled?.credibility ? [{ name: `Investor Day targets ${settled.targets.every((t) => t.hit) ? 'hit' : settled.targets.some((t) => t.hit) ? 'judged, some missed' : 'missed'}`, v: settled.credibility }] : []),
  ];
  const r = out.record;
  const bought = r.buybackExecuted;
  const { auth, cover: cfoAsk } = closeAuth({ ...s, capital, capitalCheck }, flows, bought);
  // Stock bought outside the plan raises the year's target with it, so the target and what was bought still read together.
  const beside = auth ? bought - planPart(flows, bought) : 0;
  const cashPlan = !s.board || s.quarter % 4 === 3 ? undefined : isCapitalQuarter(s.quarter) ? cashPath(s) : movedPath(s);
  const forecasts = quarterForecasts(s, decisions, metricValues(r, people.stats.attrition));
  const unitForecasts = presidentForecasts(s, decisions, out.state);
  // Trouble somebody knows about and hasn't told you.
  const silent = silentTrouble(s);
  const { who, ...trouble } = silent ?? { who: null };
  const execNews = newsLabel(orderEffects(s).news);
  callLog.nextGuidance = r.nextGuidance;
  callLog.guideChange = r.guideChange;
  callLog.read = guideRead(r.guideChange, STREET);
  const pending: Pending[] = [
    ...s.pending,
    ...(silent ? [trouble as Pending] : []),
    ...fx.later.map((p, i) => ({ ...p, cause: (p as Pending).cause, roll: new Rng(s.seed * 92821 + s.quarter * 613 + i * 37 + 5).next() })),
    // Promises and spin from the call come due later.
    ...callLog.answers.flatMap((a) => {
      if (!a.later) return [];
      const p: Pending = {
        kind: a.later.kind,
        fireAt: a.later.fireAt,
        chance: 1,
        roll: 0,
        cause: { quarter: s.quarter, title: `${quarterTagOf(s.quarter)} call, ${ANALYST_NAMES[a.analyst]}`, choice: a.label },
      };
      if (a.later.data !== undefined) p.data = a.later.data;
      if (a.later.unitId) p.unitId = a.later.unitId;
      return [p];
    }),
  ];

  // Nothing left to sell into a market you bet on: the bet ends with the unit that served it.
  const market = closeBets(s.bets, (changed ?? []).filter((c) => c.kind === 'split').reduce((b, c) => splitMix(b, c.unitId, { id: c.into!, share: c.parts!.revenue }), openMix(resolved.markets.book, out.state)), out.state);
  const over: Note[] = market.ended.length ? [{ kind: 'betOver', quarter: s.quarter + 1, text: `Your bet on ${betsText(market.ended)} is over: you no longer own a business that sells there.`, tone: 'neutral', fired: true, cause: { quarter: s.quarter, title: 'End markets', choice: 'Bet closed' } }] : [];

  const outcome = offer && dealPick ? dealOutcome(s, offer, dealPick) : undefined;
  const closed: Session = stepRivalry(s, {
    ...kept,
    bets: market.bets,
    notes: [...s.notes, ...over],
    guide: said.guide,
    guideResults: judged ? [...s.guideResults, judged.result] : s.guideResults,
    day,
    dayPicks: [],
    quarter: s.quarter + 1,
    phase: 'results',
    state: out.state,
    records: [...s.records, out.record],
    policy: openPolicy(policy, out.state),
    revenueEstimates: [...s.revenueEstimates, revenueEstimate],
    rivals,
    pending,
    flags: { ...s.flags, ...fx.flags, ...missed },
    initiatives: leaveWithUnits(advanceInitiatives(s, withOrders(s)), out.state, s.quarter),
    deals: [...s.deals.map((d, i) => (fx.savings[i] ? { ...d, whole: { ...d.whole!, got: d.whole!.got + fx.savings[i]! } } : d)), ...fx.deals],
    exits: {},
    orders: emptyOrders(),
    kpis: [...s.kpis, kpiSnapshot(s.kpis.at(-1), out.record, out.state, people.stats)],
    // Stock grants are redrawn for a spin-off, as in life: their holders lose nothing by it.
    workforce: out.record.spinValue ? { ...people.wf, grants: people.wf.grants.map((g) => ({ ...g, strike: g.strike * spunShare(out.record), shares: g.shares / spunShare(out.record) })) } : people.wf,
    people: [...s.people, people.stats],
    book: openBook(book, out.state, s.quarter),
    markets: market.markets,
    ...(resolved.strategy ? { strategy: resolved.strategy } : {}),
    team: develop(s, { ...closeTeam(s, s.cards), ...(who && !who.interim ? { hidden: [...(s.team.hidden ?? []), { id: who.id, name: who.name, quarter: s.quarter, out: silent!.fireAt }] } : {}), presidents: closePresidents(s, out.state, (id) => book[id]?.posture), bench: closeBench(s) }, out.state, rivals),
    teamOrders: emptyTeamOrders(),
    capital: beside ? { ...capital, buyback: capital.buyback + beside } : capital,
    capitalDefault: beside ? { ...s.capitalDefault, buyback: s.capitalDefault.buyback + beside } : s.capitalDefault,
    capitalUsed: addBought(usedAfter(s, flows, bought), s.quarter % 4 === 3 ? 0 : beside),
    ...(auth ? { auth, asks: [] } : {}),
    ...(cashPlan ? { cashPlan } : {}),
    capitalCheck: ON_PLAN,
    cash: undefined,
    recap: undefined,
    history: [
      ...s.history,
      {
        quarter: s.quarter,
        choices: s.cards.map((c) => ({
          kind: c.kind,
          unitId: c.unitId,
          choice: c.choice ?? 'pass',
          label: choiceLabel(s, c),
          title: cardView(s, c).title,
        })),
        newsName: topNews(fx.news),
        ...ownNews(fx.news),
        ...(trust.length ? { trust } : {}),
        cards: s.cards.map((c) => ({ ...c })),
        orders: s.orders,
        call: callLog,
        ...(isPlanQuarter(s.quarter) ? { plan: s.plan, planDefault: s.planDefault, capital: s.capital, capitalDefault: s.capitalDefault } : {}),
        ...(s.capitalCheck.buyback !== 'plan' || s.capitalCheck.pause || s.capitalCheck.flex ? { check: s.capitalCheck, checkBuyback: flows.buyback } : {}),
        ...(auth ? { asks: asks ?? [], ...(cfoAsk ? { authCover: cfoAsk } : {}) } : {}),
        ...(isReviewQuarter(s.quarter) ? { postures: s.postures, ...(s.drafts ? { drafts: s.drafts } : {}) } : {}),
        ...(isBetQuarter(s.quarter) ? { bets: s.bets, betsDefault: s.betsDefault } : {}),
        ...(isReviewQuarter(s.quarter) && (s.strategy || strategyNow(s) !== 'mixed') ? { strategy: strategyNow(s) } : {}),
        unitForecasts,
        team: s.teamOrders,
        ...(s.ceo ? { ceo: s.ceo } : {}),
        ...(s.rivalry ? { bosses: true as const } : {}),
        ...(hasTeamOrders(s.teamOrders) ? { teamText: ordersText(s) } : {}),
        forecasts,
        ...(execNews ? { execNews } : {}),
        ...(s.cash ? { cash: s.cash } : {}),
        ...(offer ? { offer } : {}),
        ...(offer && dealPick ? { dealPick, dealOutcome: outcome! } : {}),
        ...(exitsNow(s).length ? { exits: Object.fromEntries(exitsNow(s)) } : {}),
        ...(cutLeftover ? { cutLeftover } : {}),
        guide: { pick: said.pick, eps: said.guide.eps, base: said.base },
        ...(s.dayPicks.length ? { dayPicks: s.dayPicks, ...(s.dayBy ? { dayBy: s.dayBy } : {}) } : {}),
      },
    ],
    cards: s.cards,
  }, outcome);
  // The board and the analysts only watch, so a replay (which has no board) skips them.
  if (!s.board) return closed;
  // Goals agreed this quarter had its deals in the plan; older ones move by what they did.
  const agreed = goalsAgreed ?? (isPlanQuarter(s.quarter) || !s.board.goals.length ? goalDraft(s) : moveGoals(closed, s.board.goals));
  const c = closeCampaign(s, closed);
  const { camp: _camp, seats: _seats, turned: _turned, campNews: _news, ...rest } = closed;
  const after: Session = {
    ...rest,
    ...(c.camp ? { camp: c.camp } : {}),
    ...(c.campLog ? { campLog: c.campLog } : {}),
    ...(c.campNews ? { campNews: c.campNews } : {}),
    ...(c.seats ? { seats: c.seats } : {}),
    ...(c.turned ? { turned: c.turned } : {}),
    ...(c.sold ? { sold: c.sold } : {}),
    ...(c.flags ? { flags: { ...closed.flags, ...c.flags } } : {}),
  };
  return { ...after, board: boardMeets(moveProbation(after), agreed, judged?.result, c), analysts: cover(after), ...grow(after) };
}

/** Standing orders for a unit that has just opened. */
function openPolicy(policy: Policy, state: CompanyState): Policy {
  const fresh = state.units.filter((u) => !(u.id in policy.rd));
  if (!fresh.length) return policy;
  const ones = Object.fromEntries(fresh.map((u) => [u.id, 1]));
  return { ...policy, rd: { ...ones, ...policy.rd }, capex: { ...ones, ...policy.capex }, sales: { ...ones, ...policy.sales } };
}

/** Programs in a unit that left stop there. */
function leaveWithUnits(list: Initiative[], state: CompanyState, quarter: number): Initiative[] {
  const left = new Set(state.units.filter((u) => u.gone).map((u) => u.id));
  if (!left.size) return list;
  return list.map((a) => (a.status === 'running' && a.unitId && left.has(a.unitId) ? { ...a, status: 'killed' as const, ended: quarter, log: [...a.log, { quarter, text: 'Left with the unit', tone: 'neutral' as const }] } : a));
}

/**
 * Parked with the analysts' questions (CALL_QA in call.ts): the app closes a quarter with `report`.
 * Report the results and open the earnings call. The quarter is closed provisionally (autopilot
 * call) so the call can show the numbers; each guidance option is read by playing the quarter with
 * it. The choices made on the call re-close the quarter from the same briefing (finishCall).
 */
export function openCall(s0: Session): Session {
  if (s0.phase !== 'briefing') return s0;
  // Undecided cards go to the lead exec; free strategy slots to the COO (if allowed).
  const s = delegate(s0);
  const played = playedBeforeCall(s);
  playedAtCall.set(s, played);
  const options: GuideOption[] = GUIDE_IDS.map((id) => {
    const r = closeQuarter(s, { ...defaultCall(0), guide: id }, played).records.at(-1)!;
    return {
      id,
      sandbag: guideDef(id).sandbag,
      nextGuidance: r.nextGuidance,
      view: r.preCallView,
      change: r.guideChange,
      read: guideRead(r.guideChange, STREET),
      move: r.sentimentMove.guidance ?? 0,
    };
  });
  const provisional = closeQuarter(s, undefined, played);
  return { ...provisional, phase: 'call', call: { from: s, options } };
}

/** Report the quarter: undecided cards go to the lead exec, free strategy slots to the COO, and the results are in. */
export function report(s: Session): Session {
  if (s.phase !== 'briefing') return s;
  // The guide and the goals are the ones on your screen, whatever the execs then decide.
  const goals = s.board && isPlanQuarter(s.quarter) ? { goalsAgreed: goalDraft(s) } : {};
  const played = delegate(s);
  const added = s.board ? { added: [...(s.added ?? []), addedBy(s, played)] } : {};
  return closeQuarter({ ...played, guidePick: guideNow(s), ...goals, ...added });
}

/** Close the call with the player's guidance, tone and answers. */
export function finishCall(s: Session, call: CallLog): Session {
  if (s.phase !== 'call' || !s.call) return s;
  return closeQuarter(s.call.from, call, playedAtCall.get(s.call.from));
}

/** Quarters before the same follow-up card can come back. */
const RETURN_COOLDOWN = 8;

/** Consequences that come due this quarter: cards to deal, headlines to show, the rest kept waiting. */
function resolveDue(s: Session, taken = false): { due: CardState[]; notes: Note[]; pending: Pending[] } {
  const due: CardState[] = [];
  const notes: Note[] = [];
  const pending: Pending[] = [];
  for (const p of s.pending) {
    // What was coming for a unit went with it.
    if (p.unitId && p.kind !== 'spinVerdict' && s.state.units.find((u) => u.id === p.unitId)?.gone) continue;
    if (p.fireAt > s.quarter) {
      pending.push(p);
      continue;
    }
    const def = CONSEQUENCES[p.kind];
    const res = def?.resolve(s, p, p.roll < p.chance);
    if (!res) continue;
    if ('card' in res) {
      const last = s.dealt[res.card];
      const busy = taken || due.length >= 1 || due.some((c) => c.kind === res.card) || (last !== undefined && s.quarter - last <= RETURN_COOLDOWN);
      if (busy) {
        pending.push({ ...p, fireAt: s.quarter + 1 }); // comes back a quarter later
        continue;
      }
      const c: CardState = { id: `${s.quarter}-${res.card}`, kind: res.card, choice: null, cause: p.cause };
      if (p.unitId) c.unitId = p.unitId;
      if (p.rivalId) c.rivalId = p.rivalId;
      if (p.data !== undefined) c.data = p.data;
      due.push(c);
    } else {
      const n: Note = { kind: p.kind, quarter: s.quarter, text: res.text, tone: res.tone, fired: res.fired, cause: p.cause };
      if (p.unitId) n.unitId = p.unitId;
      if (p.rivalId) n.rivalId = p.rivalId;
      if (p.data !== undefined) n.data = p.data;
      notes.push(n);
    }
  }
  return { due, notes, pending };
}

/** After the results: deal the next quarter's cards, or end the tenure. */
export function startNextQuarter(s: Session, logged?: Pick<QuarterLog, 'cards' | 'offer' | 'ceo' | 'bosses'>): Session {
  if (s.phase !== 'results') return s;
  // A game from before the rivals had CEOs gets them now; a replay, in the quarter it did.
  if (!logged || logged.bosses) s = withRivalry(s);
  if (logged) {
    const { ceo: _ceo, ...rest } = s;
    s = { ...rest, ...(logged.ceo ? { ceo: logged.ceo } : {}) };
  }
  if (s.quarter >= lengthOf(s)) return { ...s, phase: 'ended', cards: [] };
  // While a campaign has a card this quarter, other matters wait for the next one.
  const taken = logged ? logged.cards.some((c) => c.camp) : !!s.camp && s.camp.step !== 'watch';
  const { due, notes, pending } = resolveDue(s, taken);
  const flags = { ...s.flags };
  for (const [k, v] of Object.entries(flags)) if (k.endsWith('Until') && v < s.quarter) delete flags[k];
  const team = stepClash(seatIncoming(s.team, s.quarter), s.quarter);
  const luck = luckNow(s);
  const { customer: _c, ...now } = s;
  const big = followed(s);
  const buyer = renewed({ ...now, ...(big ? { customer: big } : {}) });
  const steps = s.steps === undefined ? undefined : Math.max(s.steps, stepsAt(salesOf(s.state)));
  const grown: Note[] = STEPS.slice(s.steps ?? STEPS.length, steps ?? 0).map((x) => ({ kind: 'grown', quarter: s.quarter, text: x.news, tone: 'good', fired: true, cause: { quarter: s.quarter, title: 'You have grown', choice: x.name } }));
  const shifts = [...turnNews(s), ...industryNotes(s), ...buyer.notes, ...grown];
  const { betsSet: _set, customer: _was, ...rest } = s;
  const next: Session = { ...rest, ...(steps !== undefined ? { steps } : {}), ...(buyer.customer ? { customer: buyer.customer } : {}), phase: 'briefing' as const, cards: [], pending, notes: [...s.notes, ...notes, ...(luck ? [luck] : []), ...shifts].slice(-40), flags, team };
  if (isPlanQuarter(s.quarter)) {
    next.planDefault = defaultPlan(s.workforce, s.state, s.quarter, craft(team.seats.chro));
    next.plan = next.planDefault;
    const request = coverFor(next);
    if (request) next.authCover = request;
    next.capitalDefault = cfoPlan(next);
    next.capital = next.capitalDefault;
  }
  if (isBetQuarter(s.quarter)) {
    next.betsDefault = cmoBets(next);
    next.bets = next.betsDefault;
  }
  // Each president drafts their unit's year; it runs unless you change it.
  if (isReviewQuarter(s.quarter)) {
    next.postures = posturesOf(s.book);
    const drafts: NonNullable<QuarterLog['drafts']> = {};
    for (const [id, p] of Object.entries(next.postures)) if (p !== 'exit' && team.presidents?.[id]) drafts[id] = { posture: presidentPosture(next, id), name: team.presidents[id]!.name };
    next.drafts = drafts;
    next.postures = { ...next.postures, ...Object.fromEntries(Object.entries(drafts).map(([id, d]) => [id, d.posture])) };
  }
  // A replay gets the offer as it was made, whatever the company has become without the choice taken back.
  const offer = logged ? logged.offer : offerFor(next);
  if (offer) next.offer = offer;
  if (logged || !next.board) return settlePlan(deal(next, due, logged?.cards));
  // An activist or a buyer: one at a time, in the situation slot. News that is already on its way comes first.
  if (!next.camp && !due.length) {
    const camp = openCampaign(next);
    if (camp) next.camp = camp;
  }
  const card = next.camp ? campCard(next, next.camp) : null;
  return settlePlan(deal(pledgedExit(next), card ? [card] : due));
}

/** This quarter's consequence headlines. */
export const currentNotes = (s: Session) => s.notes.filter((n) => n.quarter === s.quarter);

/** Everything a rival did, newest first. */
export function rivalMoves(s: Session): { rival: RivalState; move: RivalMove }[] {
  return s.rivals.flatMap((r) => r.moves.map((move) => ({ rival: r, move }))).sort((a, b) => b.move.quarter - a.move.quarter);
}

/** Company-specific luck taken out of a quarter: demand, margins, execution, events and trading noise. */
export function calmShocks(x: QuarterShocks): QuarterShocks {
  return { ...zeroShocks(x.unitRevenue.length), regimeDraw: x.regimeDraw, market: x.market };
}

/** Set this year's plan (first quarters only, before the quarter is reported). */
export function setPlan(s: Session, plan: AnnualPlan): Session {
  if (s.phase !== 'briefing' || !isPlanQuarter(s.quarter)) return s;
  return { ...s, plan };
}

/** Set this year's capital plan (first quarters only, before the quarter is reported). */
export function setCapital(s: Session, plan: CapitalPlan): Session {
  if (s.phase !== 'briefing' || !isCapitalQuarter(s.quarter)) return s;
  return { ...s, capital: fit(s.state, plan, planRoom(s)) };
}

/** Change the pace of the plan for this quarter, or (after the first quarter) put cash to work or cut back. */
export function setCheck(s: Session, check: CapitalCheck): Session {
  if (s.phase !== 'briefing') return s;
  const { flex, ...rest } = check;
  return { ...s, capitalCheck: flex && flex.amount && !isCapitalQuarter(s.quarter) ? check : rest };
}

/** What makes this year's people plan a decision for you (none: the CHRO's plan simply runs). */
export const planCalls = (s: Session): string[] => (isPlanQuarter(s.quarter) ? planNeeds(s.workforce, s.state, s.quarter, s.people.at(-1)) : []);

/** Set a unit's posture at the annual review (first quarters only, before the quarter is reported). */
export function setPosture(s: Session, unitId: string, posture: Postures[string]): Session {
  if (s.phase !== 'briefing' || !isReviewQuarter(s.quarter) || !(unitId in s.book)) return s;
  return { ...s, postures: { ...s.postures, [unitId]: posture } };
}

/** Bet on up to three end markets for the year (first quarters only, before the quarter is reported). */
export function setBets(s: Session, bets: MarketId[]): Session {
  if (s.phase !== 'briefing' || !isBetQuarter(s.quarter)) return s;
  return { ...s, bets: [...new Set(bets)].slice(0, MAX_BETS), betsSet: true };
}

/** Set this quarter's team orders (the Team tab). */
export function setTeamOrders(s: Session, teamOrders: TeamOrders): Session {
  if (s.phase !== 'briefing') return s;
  return { ...s, teamOrders };
}

/**
 * Where a card sits among this quarter's decisions, counted as the briefing lists them: empty seats, the unit
 * review (in Q1), the capital plan, the people plan if it needs you, the strategy slot, then the cards.
 */
export function decisionPlace(s: Session, cardId: string): { n: number; of: number } {
  const before = emptySeats(s).length + (isReviewQuarter(s.quarter) ? 1 : 0) + (isBetQuarter(s.quarter) && open(s, 'coverage') ? 1 : 0) + (isCapitalQuarter(s.quarter) ? 1 : 0) + (planCalls(s).length ? 1 : 0) + (dayOpen(s) ? 1 : 0) + (s.offer ? 1 : 0) + (readyVenture(s) || trialToSet(s) ? 1 : 0) + 1;
  return { n: before + s.cards.findIndex((c) => c.id === cardId) + 1, of: before + s.cards.length };
}

/** Seats somebody is only minding: the briefing asks you to fill them. */
export const emptySeats = (s: Pick<Session, 'team'>): Role[] => ROLES.filter((r) => s.team.seats[r].interim);

/** Let the COO fill free strategy slots on autopilot, or not. */
export function setAutoStrategy(s: Session, on: boolean): Session {
  return { ...s, autoStrategy: on };
}

/** Let the CFO put spare cash to work on autopilot, or not. */
export function setAutoCash(s: Session, on: boolean): Session {
  return { ...s, autoCash: on };
}

/** Set this quarter's strategy orders (the strategy slot). */
export function setOrders(s: Session, orders: Orders): Session {
  return { ...s, orders };
}

export function choose(s: Session, cardId: string, choice: string): Session {
  // Your call now, not the exec's.
  return { ...s, cards: s.cards.map((c) => (c.id === cardId ? { ...c, choice, by: undefined, byName: undefined } : c)) };
}

// ------------------------------------------------------------------ previews

export interface Preview {
  /** Adjusted EPS over the next 4 quarters. */
  eps4: number;
  /** Revenue over the next 4 quarters. */
  revenue4: number;
  /** The 3-year view: revenue and adjusted EPS in year 3, and the Street's value per share by then plus the dividends paid on the way. */
  revenueY3: number;
  epsY3: number;
  valueY3: number;
  leverageNow: number;
  leverageAfter: number;
  /** Street value per share at the end of this quarter (no surprises, no noise). */
  valueAfterQuarter: number;
  /** Log move from news beyond the numbers this quarter (rumors, recalls, an investor day). */
  news: number;
  /** Company morale after the 4 quarters. */
  morale4: number;
  /** Delayed consequences this quarter's choices schedule (kind, quarters away, odds). */
  later: { kind: string; delay: number; chance: number }[];
}

/** How far the long view looks. */
export const LONG_QUARTERS = 12;

/**
 * Management's no-surprise forecast of the next 4 quarters, and of year 3, with a given set of card
 * choices: this quarter as chosen, the rest on autopilot under the resulting policy. `programs` also
 * plays those programs through the later quarters (the Investor Day outlook) in a given `world`; `each` sees every quarter.
 */
export function forecast(s0: Session, cards: CardState[], opts: { programs?: Initiative[]; each?: (r: QuarterRecord) => void; world?: (q: number) => QuarterShocks; quarters?: number; ahead?: boolean } = {}): Preview {
  const s = withFlex(s0);
  const resolved = resolveCards(s, cards, true);
  const mine = streetFor(s, STREET);
  let { decisions, people, book } = resolved;
  let markets = resolved.markets.book;
  let strategy = resolved.strategy;
  const span = opts.quarters ?? LONG_QUARTERS;
  let capital = s.capital;
  let used = s.capitalUsed;
  let flows = resolved.flows;
  // Past this year the CFO's drafts run with whatever the board has to approve for them.
  let auth = s.auth;
  let ahead: Session = s;
  const { policy, fx } = resolved;
  // Later quarters run with the team as this quarter's choices leave it.
  const team = teamAhead(s, cards);
  const news = decisions.extras?.sentiment ?? 0;
  const run = running(withOrders(s)).length;
  const deals = [...s.deals, ...fx.deals];
  let wf = people.wf;
  let state: CompanyState = opts.each ? s.state : { ...s.state, plain: true };
  let eps4 = 0;
  let revenue4 = 0;
  let valueAfterQuarter = 0;
  let revenueY3 = 0;
  let epsY3 = 0;
  let dividends = 0;
  let value = 0;
  let leverageAfter = 0;
  let morale4 = 0;
  const leverageNow = ttmEbitda(state) > 0 ? netDebt(state) / ttmEbitda(state) : 0;
  const quiet = zeroShocks(state.units.length);
  for (let q = 0; q < span; q++) {
    const out = playQuarter(state, decisions, opts.world?.(q) ?? quiet, ENGINE, mine);
    opts.each?.(out.record);
    used = usedAfter(ahead, flows, out.record.buybackExecuted);
    auth = auth && closeAuth(ahead, flows, out.record.buybackExecuted).auth;
    const { adjustedEps, revenue } = out.record.income;
    if (q < 4) {
      eps4 += adjustedEps;
      revenue4 += revenue;
    }
    if (q >= LONG_QUARTERS - 4) {
      epsY3 += adjustedEps;
      revenueY3 += revenue;
    }
    dividends += out.record.dividendPerShare + (out.record.spinValue ?? 0);
    value = out.record.fairValuePerShare;
    if (q === 0) valueAfterQuarter = out.record.fairValuePerShare;
    state = out.state;
    if (q === 3) {
      leverageAfter = ttmEbitda(state) > 0 ? netDebt(state) / ttmEbitda(state) : 0;
      morale4 = wf.morale;
    }
    if (q === span - 1) break;
    const quarter = s.quarter + q + 1;
    book = bookNow({ book, postures: {}, quarter, state });
    // This year's capital plan runs on; after it, whatever the CFO would draft.
    if (isCapitalQuarter(quarter)) {
      auth = undefined;
      capital = cfoPlan({ ...s, state, quarter, policy, book, auth, authCover: undefined });
      // A business just sold can leave more cash than the company is worth: no board would spend it all on stock.
      if (s.auth) capital = { ...capital, buyback: Math.min(capital.buyback, MOST * marketCap(state)) };
    }
    const budgets = withCapex(withBets(withPostures(policy, book), state, markets, s.bets), capital.capex);
    decisions = autopilotDecisions(state, budgets);
    const step = stepMarkets(s.seed, state, markets, s.bets, quarter, s.quarter - 1);
    markets = step.book;
    addMarkets(decisions, step);
    addPressure(decisions, state, oldDeal(s.team));
    const postures = book;
    book = applyBook(book, state, decisions, quarter, s.neutralTeam ? {} : lifts(team, (id) => postures[id]?.posture, quarter));
    ahead = { ...s, asks: [], authCover: undefined, auth, state, quarter, deals, capital, capitalUsed: used, capitalCheck: ON_PLAN, exits: {}, records: [] };
    // A team over its capacity keeps paying for it until the deals are integrated.
    const drag = newFx(ahead, decisions, policy, true);
    flows = applyCapital(drag);
    if (opts.programs) applyInitiatives(drag, opts.programs);
    integrationDrag(drag);
    digestDeals(drag);
    if (opts.ahead) bringBack(drag, fx.later);
    // The plan stays as it is, so the fit goes on toward where it is heading.
    strategy = applyStrategy(drag, strategy, state, strategy?.aim ?? 0, strategy?.suit ?? 0);
    const plan = isPlanQuarter(quarter) ? defaultPlan(wf, state, quarter, craft(s.team.seats.chro)) : undefined;
    wf = applyPeople({ ...s, state, team }, decisions, drag, wf, quarter, { plan, running: run }).wf;
  }
  return { eps4, revenue4, revenueY3, epsY3, valueY3: value + dividends, leverageNow, leverageAfter, valueAfterQuarter, news, morale4, later: fx.later.map((l) => ({ kind: l.kind, delay: l.fireAt - s.quarter, chance: l.chance })) };
}

/** Forecast of one card's option against passing on it (other cards as currently chosen). */
export function previewOption(s: Session, cardId: string, choice: string): { with: Preview; without: Preview } {
  const set = (c: string) => s.cards.map((x) => (x.id === cardId ? { ...x, choice: c } : x));
  return { with: forecast(s, set(choice)), without: forecast(s, set('pass')) };
}

// ------------------------------------------------------------------ scoring

/** Tenure TSR vs the peer group (the rivals' average): annualized once a year has passed, cumulative before. */
export function tenureTsr(s: Session): { player: number; peers: number; years: number; annualized: boolean } {
  const years = s.quarter / 4;
  if (s.quarter === 0) return { player: 0, peers: 0, years, annualized: false };
  const player = (s.state.tsrUnits * s.state.street.price) / s.state.initialPrice;
  const peers = peerTsr(s.rivals, s.quarter);
  if (years < 1) return { player: player - 1, peers: peers - 1, years, annualized: false };
  const ann = (m: number) => Math.pow(Math.max(m, 1e-6), 1 / years) - 1;
  return { player: ann(player), peers: ann(peers), years, annualized: true };
}

// ------------------------------------------------------------------ save format

export function serialize(s: Session): string {
  return JSON.stringify(s);
}

/** A finished game from before leaders had skills: its review shows the rating they had then. */
function oldLeaders(s: Session) {
  type Old = { skills?: unknown; ratings?: { competence: number } };
  const fix = (e: Old) => {
    if (e.skills) return;
    const x = Math.round(e.ratings?.competence ?? 50);
    Object.assign(e, { skills: Object.fromEntries(SKILL_KEYS.map((k) => [k, x])), background: [], age: 50, potential: x });
  };
  for (const t of [s.team, s.start?.team]) if (t) [...Object.values(t.seats), ...t.alumni.map((a) => a.exec)].forEach((e) => fix(e as Old));
}

export function deserialize(json: string): Session | null {
  try {
    return revive(JSON.parse(json) as Session);
  } catch {
    return null;
  }
}

/** A parsed save, brought up to date, or null when this version can't read it. saves.ts says why. */
export function revive(s: Session): Session | null {
  try {
    // A finished game is only read (the tenure review), so an older one still opens.
    const readable = s.version === SAVE_VERSION || (s.phase === 'ended' && s.version >= OLDEST_REVIEW);
    if (!readable || typeof s.seed !== 'number' || !s.state || !Array.isArray(s.rivals) || !Array.isArray(s.initiatives) || (s.version === SAVE_VERSION && (!Array.isArray(s.deals) || !s.day || !s.exits)) || !s.workforce || !s.plan || (s.version === SAVE_VERSION && (!s.board || !s.guideResults)) || (s.version === SAVE_VERSION && (!s.capital || !s.capitalUsed)) || !s.team || !s.teamOrders || (s.version === SAVE_VERSION && !s.markets) || !s.book || !s.postures || !Array.isArray(s.before)) return null;
    if (s.phase === 'call' && !s.call) return null;
    if (s.version < 21) oldLeaders(s);
    // Saved before the board had to authorize buybacks: it approved this year's plan.
    return s.version === SAVE_VERSION ? adopt(s) : s;
  } catch {
    return null;
  }
}
