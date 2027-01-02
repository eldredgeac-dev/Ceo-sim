/**
 * A CEO's career (design doc §4). Ten years, one contract at a time. The board (board.ts) can let you go in
 * any quarter, and when a contract runs out its confidence in you decides whether you get another. Rivals can hire you: you take over their company as it stands, and the one
 * you left becomes a rival, still carrying everything you did to it.
 *
 * Each job is a game of its own (session.ts), started from a real company instead of the opening one, so
 * every replay and measure works in any job. The career only strings the jobs together: contracts, pay,
 * and one return that follows you from company to company.
 */
import { STEPS, payScale, stepsAt, } from './size';
import { type BackgroundId, type LabelId } from '../data/ceo';
import { arrives, newCeo, usualBackground } from './ceo';
import { moveOn, needsRescue } from './lessons';
import { smallness } from '../engine/accounting';
import { BID } from '../data/campaigns';
import { industrialCompany as COMPANY } from '../data/industrial';
import { clamp, ttmAdjustedEps } from '../engine/metrics';
import { settled } from '../engine/restate';
import type { Bond, CompanyState } from '../engine/types';
import { OPENING_BONDS } from './capital';
import { hashOf, inheritedTeam, oldDeal, ROLES, type Exec, type Role, type Team } from './execs';
import { money, pct, pctDelta, span } from './format';
import { marginOf } from './industry';
import type { Stage } from './board';
import { builtSince } from './investors';
import { lengthOf } from './length';
import { originFor, parLeft, type Origin } from './origins';
import { inheritedPresidents } from './presidents';
import { rivalMean, rivalTsr, type RivalState } from './rivals';
import { bossesAfterMove } from './rivalceos';
import { DAY_GAP, FIRST_DAY, dayFrom, isDayQuarter } from './investorday';
import { newSession, startNextQuarter, type Session, type StartState } from './session';

/** Ten years. */
export const CAREER_QUARTERS = 40;
/** Your first contract, and the ones after it (the last one runs to the end of the career). */
export const FIRST_CONTRACT = 16;
export const NEXT_CONTRACT = 12;

export interface Contract {
  /** The quarters it covers in this job: the first, and the one after the last. */
  from: number;
  until: number;
  /** Salary and bonus, $M a year. */
  cash: number;
  /** Stock that vests when the contract ends: millions of shares, and the price when it was granted. */
  shares: number;
  price: number;
}

export type JobEnd = 'moved' | 'quit' | 'fired' | 'retired' | 'finished' | 'sold';

/** A job you have left. */
export interface Job {
  company: string;
  ticker: string;
  quarters: number;
  /** What $1 with you became, and with the rivals. */
  you: number;
  peers: number;
  /** The same for market cap growth, with stock issued, buybacks and spin-offs set aside (missing in jobs finished before it was kept). */
  built?: { you: number; peers: number };
  /** Points a year the company itself was expected to add (the first job only). */
  par?: number;
  end: JobEnd;
  /** Your best and worst decision there. */
  /** At a company that started smaller: the steps of growth you took it past. */
  climbed?: number;
  best?: { title: string; value: number };
  worst?: { title: string; value: number };
}

export interface Career {
  /** Quarters worked before this job. */
  before: number;
  /** Which company you run, by the id it would have as a rival. */
  companyId: string;
  contract: Contract;
  /** What was left of this company when you last left it, if you are back at one you wrecked (`RivalState.weight`). */
  weight?: number;
  jobs: Job[];
  /** $M paid out so far: cash, vested stock and signing payments. */
  earned: number;
  renewed: number;
  fired: number;
  /** Contracts you walked out on. */
  quit: number;
  /** Investor Day targets hit and missed in earlier jobs. */
  hits: number;
  misses: number;
  /** The executive who came with you to this job. */
  with?: Role;
  /** How it ended, once it has. */
  end?: JobEnd;
}

// ------------------------------------------------------------------ pay

const revenueOf = (state: CompanyState) => 4 * state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
const r1 = (x: number) => Math.round(10 * x) / 10;

/** The going rate for running a company this size: cash a year, and stock a year. Your name moves it. */
function package_(state: CompanyState, from: number, until: number, standing: number): Contract {
  const size = Math.pow(revenueOf(state) / 10000, 0.4);
  const name = 0.75 + standing / 200;
  const price = state.street.price;
  return { from, until, cash: r1(3 * size * name), shares: (9 * size * name * ((until - from) / 4)) / price, price };
}

export const grantValue = (c: Contract) => c.shares * c.price;
const contractEnd = (from: number, length: number) => (length - from <= FIRST_CONTRACT ? length : from + NEXT_CONTRACT);

// ------------------------------------------------------------------ returns

/** What $1 became in your stock from one quarter to another, dividends included. */
const yours = (s: Session, from: number, to = s.quarter) => s.records.slice(from, to).reduce((a, r) => a * (1 + r.totalReturn), 1);
/** The same with equal money in each rival at the start of the stretch (less in one you wrecked and left). */
const theirs = (s: Session, from: number, to = s.quarter) => rivalMean(s.rivals, (r) => rivalTsr(r, Math.min(to, r.prices.length - 1)) / rivalTsr(r, Math.min(from, r.prices.length - 1)));
/** Points a year between two returns over a stretch (short ones count as a year). */
const edgeOf = (you: number, peers: number, quarters: number) => {
  const y = Math.max(4, quarters) / 4;
  return 100 * (Math.pow(Math.max(you, 1e-6), 1 / y) - Math.pow(Math.max(peers, 1e-6), 1 / y));
};

/** A sale's price over the last close, as far as it counts on your record: most of a bid's premium is what any seller would have got. */
const premiumKept = (s: Session): number => (s.sold ? 1 + BID.credit * (s.sold.price / s.sold.close - 1) : 1);

/** What comes off for the size of the company, points a year: fewer things go wrong at a small one, and one good call moves all of it. */
const EASE = 2;
/** Jobs begun while small companies still had a hidden profit boost (execs.ts). */
const OLD_EASE = 5;
const easeOf = (s: Session): number => (s.steps === undefined ? 0 : (oldDeal(s.team) ? OLD_EASE : EASE) * smallness({ ...s.state, config: { ...s.state.config, sized: 'small' }, units: [{ quarterlyRevenue: s.before.slice(-4).reduce((a, p) => a + p.revenue, 0) / 4 }] } as CompanyState) ** 2);

/** The whole career as one investment: $1 that followed you from job to job, and $1 in the rivals. */
export function careerReturn(s: Session): { you: number; peers: number; edge: number; quarters: number; allowed: number } {
  const jobs = s.career?.jobs ?? [];
  const you = jobs.reduce((a, j) => a * j.you, 1) * yours(s, 0) * premiumKept(s);
  const peers = jobs.reduce((a, j) => a * j.peers, 1) * theirs(s, 0);
  const quarters = (s.career?.before ?? 0) + s.quarter;
  // The head start or handicap of the company you began at comes off, spread over the whole career.
  const here = 100 * parLeft(s.start?.origin, 0, s.quarter) + easeOf(s);
  const allowed = (jobs.reduce((a, j) => a + (j.par ?? 0) * j.quarters, 0) + here * Math.max(4, s.quarter)) / Math.max(4, quarters);
  return { you, peers, edge: edgeOf(you, peers, quarters) - allowed, quarters, allowed };
}

/**
 * How fast market cap grew against the rivals over the whole career, points a year. Only growth counts, so a big company earns nothing;
 * stock issued, buybacks and spin-offs are set aside (investors.ts), and the starting company's allowance comes off as it does above.
 */
export function careerGrowth(s: Session): { you: number; peers: number; edge: number } {
  // A job finished before growth was kept counts at its return: the two differ only by dividends.
  const jobs = (s.career?.jobs ?? []).map((j) => j.built ?? j);
  const here = builtSince(s);
  const you = jobs.reduce((a, j) => a * j.you, 1) * here.you * premiumKept(s);
  const peers = jobs.reduce((a, j) => a * j.peers, 1) * here.peers;
  const { quarters, allowed } = careerReturn(s);
  return { you, peers, edge: edgeOf(you, peers, quarters) - allowed };
}

/** What other boards think of you, 0 to 100. */
export function standing(s: Session): number {
  const c = s.career;
  if (!c) return 50;
  return Math.round(clamp(50 + 2.5 * careerReturn(s).edge + 0.25 * (100 * s.state.street.credibility - 60) - 12 * c.fired - 6 * c.quit, 0, 100));
}

// ------------------------------------------------------------------ the board

export interface BoardLine {
  label: string;
  /** What happened, in numbers. */
  text: string;
  points: number;
}
export interface BoardView {
  /** Their confidence in you, 0–100: at the end of a contract they renew at RENEW_BAR or better, unless you are on probation. */
  confidence: number;
  stage: Stage;
  renews: boolean;
  /** Let go mid-contract. */
  fired: boolean;
  /** The company has been sold: there is no job left here. */
  sold: boolean;
  /** Quarters left on the contract. */
  left: number;
}
export const RENEW_BAR = 40;

/** Your contract and where you stand with your board. */
export function boardView(s: Session): BoardView | null {
  const c = s.career?.contract;
  if (!c || !s.board) return null;
  const { confidence, stage } = s.board;
  const fired = stage === 'fired';
  const sold = !!s.sold;
  return { confidence, stage, fired, sold, renews: confidence >= RENEW_BAR && stage !== 'probation' && !fired && !sold, left: c.until - s.quarter };
}

// ------------------------------------------------------------------ offers

export interface JobOffer {
  rivalId: string;
  /** Why they are calling you. */
  why: string;
  contract: Contract;
  /** Cash for joining: part of what you would leave behind ($M). */
  signing: number;
  /** Their sales over the last year ($M). */
  revenue: number;
  /** Return a year since your job began, theirs and yours. */
  theirs: number;
  leverage: number;
  /** Adjusted EPS growth over the last year. */
  growth: number | null;
}

/** Nobody calls a CEO in their first two years, or in their last two. */
const FIRST_CALL = 8;
const LAST_CALL = 8;
/** A company this many times the size of yours only calls a CEO with a name this good. */
export const BIG_LEAP = 3;
export const BIG_NAME = 60;

/** Quarters left in the career once you are free to start: a new job begins with a new year, so losing yours mid-year means waiting for it. */
const nextStart = (s: Session) => 4 * Math.ceil(s.quarter / 4);

/** How much a label makes the phone ring, next to one without it. */
const CALLS: Partial<Record<LabelId, number>> = { builder: 1.25, overpromiser: 0.7, overpayer: 0.75, bruiser: 0.85, hopper: 0.6, ousted: 0.7 };
const WANTED: Partial<Record<LabelId, string>> = {
  turnaround: 'They are in trouble, and you are known for turning companies around.',
  cutter: 'Their margins are thin, and you are known for taking out cost.',
  innovator: 'They have stopped growing, and you are known for new things that work.',
  empire: 'They are bigger than you, and you are known for building companies.',
  word: 'They are doing well, and you are known for keeping your word.',
};

/** Rivals offering you their top job at this year-end, or on the day your board lets you go. The same whenever you look. */
export function jobOffers(s: Session): JobOffer[] {
  const c = s.career;
  const board = boardView(s);
  if (!c || !board || s.phase !== 'results' || (s.quarter % 4 !== 0 && !board.fired && !board.sold)) return [];
  const length = lengthOf(s);
  if (length - nextStart(s) < LAST_CALL || !s.rivals.length) return [];
  const due = board.left <= 0 || board.fired || board.sold;
  // Without a job, somebody always calls. Selling well costs you no name.
  const out = due && !board.renews;
  if (s.quarter < FIRST_CALL && !due) return [];
  const name = standing(s);
  const worth = (r: RivalState) => rivalTsr(r, s.quarter);
  // The one doing worst needs someone most.
  const ranked = s.rivals.filter((r) => r.id !== s.sold?.buyer).sort((a, b) => worth(a) - worth(b));
  const roll = (key: string) => (hashOf(`${s.seed}|job|${s.quarter}|${key}`) % 10000) / 10000;
  const mine = revenueOf(s.state);
  const bigger = (r: RivalState) => revenueOf(r.state) / Math.max(1, mine);
  // Someone who ran a small company and lost it starts again at the one nearest in size.
  const last = s.steps === undefined ? 0 : ranked.reduce((a, r, i) => (Math.abs(Math.log(bigger(r))) < Math.abs(Math.log(bigger(ranked[a]!))) ? i : a), 0);
  // What you are known for decides who calls.
  const known = (id: LabelId) => !!s.ceo?.labels.includes(id);
  const quiet = (s.ceo?.labels ?? []).reduce((a, l) => a * (CALLS[l] ?? 1), 1);
  const last4 = (r: RivalState) => r.state.trailing.slice(-4);
  const thin = [...ranked].sort((a, b) => marginOf(last4(a).map((t) => t.point)) - marginOf(last4(b).map((t) => t.point)))[0];
  const grown = (r: RivalState) => last4(r).reduce((a, t) => a + t.revenue, 0) / Math.max(1, r.state.trailing.slice(-8, -4).reduce((a, t) => a + t.revenue, 0));
  const slow = [...ranked].sort((a, b) => grown(a) - grown(b))[0];
  /** What they want you for, when it is what you are known for. */
  const wants = (r: RivalState, i: number): LabelId | null => (i === 0 && known('turnaround') ? 'turnaround' : r === thin && known('cutter') ? 'cutter' : r === slow && known('innovator') ? 'innovator' : bigger(r) > 1.5 && known('empire') ? 'empire' : i === ranked.length - 1 && known('word') ? 'word' : null);
  const odds = (r: RivalState, i: number) => {
    // A company several times yours wants a CEO with a name.
    if (s.steps !== undefined && bigger(r) > BIG_LEAP && name < BIG_NAME - (known('empire') ? 10 : 0)) return 0;
    // A company that is winning only wants a CEO with a name.
    if (i === ranked.length - 1 && name < (known('word') ? 55 : 65)) return 0;
    const base = due ? 0.4 : 0.14;
    return name < 30 ? 0 : base * (0.5 + name / 100) * (i === 0 ? 1.3 : 1) * quiet * (wants(r, i) ? 1.7 : 1);
  };
  const calling = ranked.filter((r, i) => (out && i === last) || roll(r.id) < odds(r, i)).slice(0, 2);
  const years = s.quarter / 4;
  const lost = due ? 0 : unvested(s);
  return calling.map((r) => {
    const i = ranked.indexOf(r);
    const eps = r.state.trailing.map((t) => t.adjEps);
    const [now, then] = [eps.slice(-4).reduce((a, x) => a + x, 0), eps.slice(-8, -4).reduce((a, x) => a + x, 0)];
    const left = length - nextStart(s);
    return {
      rivalId: r.id,
      why: !out && !board.sold && !c.jobs.some((j) => j.ticker === r.state.config.ticker) && wants(r, i) ? WANTED[wants(r, i)!]! : c.jobs.some((j) => j.ticker === r.state.config.ticker) ? 'You ran it once. They want you back.' : board.sold && i === 0 ? 'They watched you sell a company well. They want a turnaround.' : out ? 'The pay is lower, but they will give you a second chance.' : i === 0 ? 'Holders have run out of patience. They want a turnaround.' : i === ranked.length - 1 ? 'Their CEO is retiring, and they want a safe pair of hands.' : 'They think you’d do for them what you did here.',
      contract: package_(r.state, 0, contractEnd(0, left), board.sold ? name + 5 : out ? Math.min(name, 40) : name + 15),
      signing: Math.round(0.5 * lost),
      revenue: r.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0),
      theirs: Math.pow(worth(r), 1 / years) - 1,
      leverage: (r.state.balance.debt - r.state.balance.cash) / Math.max(1, r.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0)),
      growth: eps.length >= 8 && then > 0 ? now / then - 1 : null,
    };
  });
}

/** What a quarter's end asks of you: the board has let you go, a contract is up, or there are offers to weigh. Null: nothing. */
export function careerMoment(s: Session): { due: boolean; board: BoardView; offers: JobOffer[] } | null {
  if (!s.career || s.phase !== 'results' || s.quarter >= lengthOf(s)) return null;
  const board = boardView(s);
  if (!board) return null;
  const offers = jobOffers(s);
  const due = board.left <= 0 || board.fired || board.sold;
  return due || offers.length ? { due, board, offers } : null;
}

/** The deal the board puts in front of you when it renews. */
export const renewal = (s: Session): Contract => package_(s.state, s.quarter, contractEnd(s.quarter, lengthOf(s)), standing(s));

// ------------------------------------------------------------------ what you do about it

/** How much of the contract you have served, 0 to 1. */
export const served = (s: Session): number => {
  const c = s.career!.contract;
  return clamp((s.quarter - c.from) / Math.max(1, c.until - c.from), 0, 1);
};
/** What a contract has paid by now: cash for the time served, and the stock you earned by serving it (none if you walk out). */
export function paidOut(s: Session, vests: boolean): number {
  const c = s.career!.contract;
  const cash = (c.cash * (Math.min(s.quarter, c.until) - c.from)) / 4;
  if (s.sold) return cash + salePay(s, s.sold.price, s.sold.close, s.sold.willing);
  return cash + (vests ? served(s) * unvested(s) : 0);
}

/** What the stock you'd forfeit by leaving today is worth ($M). */
export const unvested = (s: Session): number => grantValue(s.career!.contract) * yours(s, s.career!.contract.from);

/** What a sale pays you: all your stock at the price, and years of pay in cash. One you agreed to pays more. `now` is today's stock price. */
export function salePay(s: Session, price: number, now: number, willing: boolean): number {
  if (!s.career) return 0;
  return (unvested(s) * price) / now + (willing ? 2 : 1) * s.career.contract.cash;
}

/** Start a career: ten years, beginning at the company this seed deals you (origins.ts), with the background you picked (null: an ordinary CEO, for comparing). */
export function newCareer(seed: number, start: StartState & { origin: Origin } = originFor(seed), background: BackgroundId | null = usualBackground(seed)): Session {
  const you = background && newCeo(background);
  const s0 = newSession(seed, undefined, { length: CAREER_QUARTERS, start, ...(you ? { ceo: you.ceo } : {}) });
  const s = you ? { ...s0, ceoFile: { ...you.ceoFile, ...(needsRescue(s0) ? { rescue: true } : {}) } } : s0;
  return { ...s, career: { before: 0, companyId: start.origin.home, contract: package_(s.state, 0, FIRST_CONTRACT, 40), jobs: [], earned: 0, renewed: 0, fired: 0, quit: 0, hits: 0, misses: 0 } };
}

/** Stay: sign the new contract if the old one is up, and get on with the job. */
export function stay(s: Session): Session {
  const m = careerMoment(s);
  if (!m || !s.career || (m.due && !m.board.renews)) return s;
  const career = m.due ? { ...s.career, earned: s.career.earned + paidOut(s, true), contract: renewal(s), renewed: s.career.renewed + 1 } : s.career;
  return startNextQuarter({ ...s, career });
}

const judgedOf = (s: Session) => s.day.results.flatMap((r) => r.targets);

function jobOf(s: Session, end: JobEnd): Job {
  const own = (s.review ?? []).filter((x) => x.kind !== 'team');
  const top = [...own].sort((a, b) => b.value - a.value);
  const [best, worst] = [top[0], top.at(-1)];
  return {
    company: s.state.config.name,
    ticker: s.state.config.ticker,
    quarters: s.quarter,
    you: yours(s, 0) * premiumKept(s),
    peers: theirs(s, 0),
    built: ((b) => ({ ...b, you: b.you * premiumKept(s) }))(builtSince(s)),
    ...(s.start?.origin || easeOf(s) ? { par: 100 * parLeft(s.start?.origin, 0, s.quarter) + easeOf(s) } : {}),
    ...(s.steps !== undefined ? { climbed: s.steps - (s.start?.steps ?? s.steps) } : {}),
    end,
    ...(best && best.value > 0.005 ? { best: { title: best.title, value: best.value } } : {}),
    ...(worst && worst.value < -0.005 ? { worst: { title: worst.title, value: worst.value } } : {}),
  };
}

/** Close the career: the last contract pays out and the résumé is final. */
function finish(s: Session, end: JobEnd): Session {
  const c = s.career!;
  return { ...s, phase: 'ended', cards: [], career: { ...c, earned: c.earned + paidOut(s, true), fired: c.fired + (end === 'fired' ? 1 : 0), end } };
}

/** Retire when a contract is up or the board has let you go. */
export function retire(s: Session): Session {
  const m = careerMoment(s);
  return m?.due ? finish(s, m.board.sold ? 'sold' : m.board.renews ? 'retired' : 'fired') : s;
}

/** The last quarter of the career has been reported. (Let go in that very quarter counts as let go.) */
export const finishCareer = (s: Session): Session => (s.career && !s.career.end && s.phase === 'results' && s.quarter >= lengthOf(s) ? finish(s, s.sold ? 'sold' : boardView(s)?.fired ? 'fired' : 'finished') : s);

/** A company with its clock set back to day one, for a new job or a new place among your rivals. */
export function handOver(was: CompanyState): CompanyState {
  const state = settled(was);
  const q = state.quarter;
  return {
    ...state,
    quarter: 0,
    tsrUnits: 1,
    initialPrice: state.street.price,
    sharesBought: 0,
    sharesIssued: 0,
    // The quarters before you count from zero too, or the old boss's buybacks would look like yours.
    trailing: state.trailing.map((t) => ({ ...t, point: { ...t.point, bought: t.point.bought - (state.sharesBought ?? 0), issued: t.point.issued - (state.sharesIssued ?? 0) } })),
    // What the last management won or lost in margin is simply how the company runs now.
    units: state.units.map(({ marginBy: _by, trendBy: _trend, ...u }) => ({ ...u, marginDrift: 0 })),
    config: {
      ...state.config,
      units: state.config.units.map((u, i) => ({ ...u, ...(u.turns ? { turns: u.turns.map((t) => ({ ...t, at: t.at - q })) } : {}), grossMargin: u.grossMargin + state.units[i]!.marginDrift, ...(u.launched !== undefined ? { launched: u.launched - q } : { lifecycleGrowthPremium: u.lifecycleGrowthPremium * Math.exp(-q / u.lifecycleDecayQuarters) }) })),
    },
  };
}

/** A share of a company's value as kept: nothing once it is whole again. */
const share = (x: number): { weight?: number } => (x < 0.995 ? { weight: x } : {});
/** How much of the company you run is left, against what you found (or what was left the last time): what you lost beyond what the rivals lost. */
function leftOf(s: Session): number {
  const b = builtSince(s);
  return (s.career?.weight ?? 1) * (b.you / Math.min(1, b.peers));
}
/** A wreck earns its place back as its price recovers. */
const healed = (r: RivalState): number => (r.weight ?? Infinity) * (r.prices.at(-1)! / r.prices[0]!);

const asRival = (id: string, state0: CompanyState, left: number, last?: RivalState['last']): RivalState => {
  // A rival's debt all floats (rivals.ts), so its bonds go into the pile.
  const { bonds: _bonds, ...state } = handOver(state0);
  return { id, state, prices: [state.street.price], tsrUnits: [1], shares: [state.sharesOutstanding], moves: [], ...share(left), ...(last ? { last } : {}), startEps: ttmAdjustedEps(state) };
};

/** Someone who would leave with you: your most loyal executive, if anyone is. */
export function follower(s: Session): Exec | null {
  const e = ROLES.map((r) => s.team.seats[r]).filter((x) => !x.interim).sort((a, b) => b.loyalty - a.loyalty)[0];
  return e && e.loyalty >= 72 ? e : null;
}

/** Take a rival's top job. Their company becomes yours as it stands, and yours joins the rivals. */
export function takeJob(s: Session, rivalId: string): Session {
  const m = careerMoment(s);
  const offer = m?.offers.find((o) => o.rivalId === rivalId);
  const c = s.career;
  if (!m || !offer || !c) return s;
  const i = s.rivals.findIndex((r) => r.id === rivalId);
  const seed = 1 + (hashOf(`${s.seed}|move|${s.quarter}|${rivalId}`) % 2 ** 30);
  const theirsNow = handOver(s.rivals[i]!.state);
  const end: JobEnd = !m.due ? 'quit' : m.board.sold ? 'sold' : m.board.renews ? 'moved' : 'fired';
  // In trouble: the one that did worst for its holders, or is losing ground to debt.
  const worst = [...s.rivals].sort((a, b) => rivalTsr(a, s.quarter) - rivalTsr(b, s.quarter))[0]!;
  const you = moveOn(s, end === 'quit' ? 'quit' : end === 'fired' ? 'fired' : 'other', c.before + nextStart(s), worst.id === rivalId || offer.leverage > 3.5);
  const meets = arrives(you.ceo);
  const debt = theirsNow.balance.debt;
  // Bonds in the same proportions as anyone's: three, spread over the next years.
  const sales = revenueOf(theirsNow);
  const steps = s.steps === undefined ? undefined : stepsAt(sales);
  const bonds: Bond[] = steps === 0 ? [] : OPENING_BONDS.map((b) => ({ ...b, amount: Math.round(((b.amount * debt) / COMPANY.debt) / 5) * 5 })).filter((b) => b.amount > 0);
  const state: CompanyState = {
    ...theirsNow,
    bonds,
    // The Street half trusts the company and half trusts you.
    street: { ...theirsNow.street, credibility: clamp(0.5 * theirsNow.street.credibility + 0.5 * s.state.street.credibility + meets.trust, 0.05, 0.98) },
  };
  const rivals = s.rivals.map((r, k) => (k === i ? asRival(c.companyId, s.state, leftOf(s)) : asRival(r.id, r.state, healed(r), r.last)));
  const met = bossesAfterMove(s, seed, rivalId, rivals, c.companyId, nextStart(s));
  const start: StartState = { state, rivals: met.rivals, ...(met.rivalry ? { rivalry: met.rivalry } : {}), team: teamThere(seed, state, s, steps === undefined ? undefined : payScale(sales)), ...(steps === undefined ? {} : { steps }), ...carried(s) };
  const next = newSession(seed, undefined, { length: lengthOf(s) - nextStart(s), start, ...(you.ceo ? { ceo: you.ceo } : {}) });
  const judged = judgedOf(s);
  const hits = judged.filter((t) => t.hit).length;
  const friend = follower(s);
  return {
    ...next,
    ...(you.ceoFile ? { ceoFile: you.ceoFile } : {}),
    // What you are known for reaches the boardroom before you do.
    board: { ...next.board!, confidence: clamp(next.board!.confidence + meets.confidence, 45, 100) },
    ...(s.autoStrategy !== undefined ? { autoStrategy: s.autoStrategy } : {}),
    ...(s.autoCash !== undefined ? { autoCash: s.autoCash } : {}),
    ...(s.decks ? { decks: s.decks } : {}),
    career: {
      before: c.before + nextStart(s),
      companyId: rivalId,
      contract: offer.contract,
      ...share(healed(s.rivals[i]!)),
      jobs: [...c.jobs, jobOf(s, end)],
      earned: c.earned + paidOut(s, m.due) + offer.signing,
      renewed: c.renewed,
      fired: c.fired + (end === 'fired' ? 1 : 0),
      quit: c.quit + (end === 'quit' ? 1 : 0),
      hits: c.hits + hits,
      misses: c.misses + judged.length - hits,
      ...(friend ? { with: friend.role } : {}),
    },
  };
}

/** What you take with you besides your name: the cards you have seen, and when you last held an Investor Day. */
function carried(s: Session): Pick<StartState, 'seen' | 'dayFrom'> {
  const back = nextStart(s);
  const seen = Object.fromEntries(Object.entries(s.dealt).filter(([k]) => k !== 'rdOpening').map(([k, q]) => [k, q - back]));
  const days = Array.from({ length: s.quarter + 1 }, (_, q) => q).filter((q) => isDayQuarter(q, dayFrom(s)));
  // Always at the start of a year.
  const first = days.length ? 4 * Math.ceil((days.at(-1)! - back + DAY_GAP) / 4) : FIRST_DAY;
  return { seen, ...(first > FIRST_DAY ? { dayFrom: first } : {}) };
}

/** The team at the company you join, with whoever comes along with you in their old seat. */
function teamThere(seed: number, state: CompanyState, from: Session, pay?: number): Team {
  const team = inheritedTeam(seed, true, pay);
  const e = follower(from);
  if (e) team.seats[e.role] = { ...e, since: Math.min(e.since - from.quarter, -1), loyalty: Math.min(95, e.loyalty + 5) };
  // Feuds between people who never met don't carry over.
  const presidents = inheritedPresidents(seed, state.units.filter((u) => !u.gone).map((u) => u.id), team);
  return { ...team, presidents };
}

// ------------------------------------------------------------------ the score

export interface CareerView {
  score: number;
  title: string;
  /** One sentence on how it went. */
  verdict: string;
  lines: BoardLine[];
  jobs: Job[];
  /** What $100 following you became, and $100 in the rivals. */
  you: number;
  peers: number;
  years: number;
  earned: number;
}

/** Points for each step of growth you take a company past. */
const CLIMB = 2;
const signedTenths = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

const TITLES: [number, string][] = [
  [90, 'A legend on the Street'],
  [75, 'One of the best of your time'],
  [60, 'A CEO boards remember'],
  [45, 'A solid professional'],
  [30, 'An also-ran'],
  [0, 'A cautionary tale'],
];

/** The career so far on one page: the résumé and one score out of 100. */
export function careerView(s: Session): CareerView {
  const c = s.career!;
  const r = careerReturn(s);
  const g = careerGrowth(s);
  const judged = judgedOf(s);
  const hits = c.hits + judged.filter((t) => t.hit).length;
  const misses = c.misses + judged.filter((t) => !t.hit).length;
  const trust = Math.round(100 * s.state.street.credibility);
  const pts = (x: number, lo: number, hi: number) => Math.round(clamp(x, lo, hi));
  const jobs = [...c.jobs, jobOf(s, c.end ?? 'finished')];
  const climbed = jobs.reduce((a, j) => a + (j.climbed ?? 0), 0);
  const lines: BoardLine[] = [
    { label: 'Total return against your rivals', text: `${signedTenths(r.edge)} points a year${Math.abs(r.allowed) >= 0.05 ? `, after ${r.allowed > 0 ? 'taking off' : 'adding back'} ${Math.abs(r.allowed).toFixed(1)} for the company you started at` : ''}`, points: pts(2 * r.edge, -32, 29) },
    { label: 'Market cap growth against your rivals', text: `${signedTenths(g.edge)} points a year, not counting stock issued, buybacks or spin-offs`, points: pts(0.5 * g.edge, -8, 7) },
    ...(s.steps !== undefined || climbed ? [{ label: 'Growing the company', text: climbed ? `Past ${climbed} of the ${STEPS.length} steps from small to large` : 'No step up in size yet', points: pts(CLIMB * climbed, 0, 10) }] : []),
    { label: 'Contracts', text: [c.renewed || !(c.fired || c.quit) ? `${c.renewed} renewed` : '', c.fired ? `let go ${times(c.fired)}` : '', c.quit ? `walked out ${times(c.quit)}` : ''].filter(Boolean).join(', '), points: pts(4 * c.renewed - 10 * c.fired - 3 * c.quit, -20, 8) },
    { label: 'Investor Day targets', text: hits + misses ? `${hits} of ${hits + misses} hit` : 'None judged', points: pts(2 * (hits - misses), -6, 6) },
    { label: 'The Street’s trust', text: `Credibility ${trust} of 100`, points: pts(0.2 * (trust - 60), -8, 8) },
  ];
  const score = Math.round(clamp(45 + lines.reduce((a, l) => a + l.points, 0), 0, 100));
  const years = r.quarters / 4;
  const companies = new Set(jobs.map((j) => j.ticker)).size;
  const where = companies === 1 ? `at ${jobs[0]!.ticker}` : `across ${companies} companies`;
  const raw = r.edge + r.allowed;
  const how = raw >= 0.05 ? `Your holders earned ${raw.toFixed(1)} points a year more than your rivals’` : raw <= -0.05 ? `Your holders earned ${(-raw).toFixed(1)} points a year less than your rivals’` : 'Your holders earned what your rivals’ did';
  return { score, title: TITLES.find(([bar]) => score >= bar)![1], verdict: `${how} over ${span(r.quarters)} ${where}.`, lines, jobs, you: 100 * r.you, peers: 100 * r.peers, years, earned: c.earned };
}

/** A line for the résumé: "+2.1 points a year against rivals". */
export const jobLine = (j: Job): string => {
  const e = edgeOf(j.you, j.peers, j.quarters);
  return `${e >= 0 ? '+' : '−'}${Math.abs(e).toFixed(1)} points a year against rivals`;
};
export const JOB_END: Record<JobEnd, string> = { moved: 'Left for a rival', quit: 'Broke the contract for a rival', fired: 'Let go', sold: 'Sold the company', retired: 'Retired', finished: 'Finished your career here' };

/** The company's record, in words, for an offer card. */
export const offerFacts = (o: JobOffer): string[] => [`${money(o.revenue)} in sales`, `holders earned ${pctDelta(o.theirs)} a year`, o.leverage > 0.05 ? `debt at ${o.leverage.toFixed(1)} times EBITDA` : 'more cash than debt', ...(o.growth !== null ? [`EPS ${o.growth >= 0 ? 'up' : 'down'} ${pct(Math.abs(o.growth), 0)} last year`] : [])];
