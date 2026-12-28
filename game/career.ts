/**
 * A CEO's career (design doc §4). Ten years, one contract at a time. When a contract runs out the board
 * looks at what holders earned against the rivals, the Street's trust and the promises you kept, and
 * renews you or lets you go. Rivals can hire you: you take over their company as it stands, and the one
 * you left becomes a rival, still carrying everything you did to it.
 *
 * Each job is a game of its own (session.ts), started from a real company instead of the opening one, so
 * every replay and measure works in any job. The career only strings the jobs together: contracts, pay,
 * and one return that follows you from company to company.
 */
import { industrialCompany as COMPANY } from '../data/industrial';
import { clamp, ttmAdjustedEps } from '../engine/metrics';
import type { Bond, CompanyState } from '../engine/types';
import { OPENING_BONDS } from './capital';
import { hashOf, inheritedTeam, ROLES, type Exec, type Role, type Team } from './execs';
import { money, pct, pctDelta } from './format';
import { lengthOf } from './length';
import { inheritedPresidents } from './presidents';
import { rivalTsr, type RivalState } from './rivals';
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

export type JobEnd = 'moved' | 'quit' | 'fired' | 'retired' | 'finished';

/** A job you have left. */
export interface Job {
  company: string;
  ticker: string;
  quarters: number;
  /** What $1 with you became, and with the rivals. */
  you: number;
  peers: number;
  end: JobEnd;
  /** Your best and worst decision there. */
  best?: { title: string; value: number };
  worst?: { title: string; value: number };
}

export interface Career {
  /** Quarters worked before this job. */
  before: number;
  /** Which company you run, by the id it would have as a rival. */
  companyId: string;
  contract: Contract;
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
/** The same with equal money in each rival at the start of the stretch. */
const theirs = (s: Session, from: number, to = s.quarter) => s.rivals.reduce((a, r) => a + rivalTsr(r, Math.min(to, r.prices.length - 1)) / rivalTsr(r, Math.min(from, r.prices.length - 1)), 0) / Math.max(1, s.rivals.length);
/** Points a year between two returns over a stretch (short ones count as a year). */
const edgeOf = (you: number, peers: number, quarters: number) => {
  const y = Math.max(4, quarters) / 4;
  return 100 * (Math.pow(Math.max(you, 1e-6), 1 / y) - Math.pow(Math.max(peers, 1e-6), 1 / y));
};

/** The whole career as one investment: $1 that followed you from job to job, and $1 in the rivals. */
export function careerReturn(s: Session): { you: number; peers: number; edge: number; quarters: number } {
  const jobs = s.career?.jobs ?? [];
  const you = jobs.reduce((a, j) => a * j.you, 1) * yours(s, 0);
  const peers = jobs.reduce((a, j) => a * j.peers, 1) * theirs(s, 0);
  const quarters = (s.career?.before ?? 0) + s.quarter;
  return { you, peers, edge: edgeOf(you, peers, quarters), quarters };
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
  lines: BoardLine[];
  /** 0–100: they renew at RENEW_BAR or better. */
  score: number;
  mood: 'thrilled' | 'pleased' | 'uneasy' | 'done';
  renews: boolean;
  /** Quarters left on the contract. */
  left: number;
}
export const RENEW_BAR = 30;
export const MOOD: Record<BoardView['mood'], string> = { thrilled: 'The board is thrilled', pleased: 'The board is satisfied', uneasy: 'The board is uneasy', done: 'The board wants someone else' };

/** How the board sees you on this contract so far. */
export function boardView(s: Session): BoardView | null {
  const c = s.career?.contract;
  if (!c) return null;
  const n = s.quarter - c.from;
  const edge = n > 0 ? edgeOf(yours(s, c.from), theirs(s, c.from), n) : 0;
  const trust = Math.round(100 * s.state.street.credibility);
  const judged = s.day.results.filter((r) => r.quarter >= c.from).flatMap((r) => r.targets);
  const hits = judged.filter((t) => t.hit).length;
  // An early lead or stumble counts for less than one that lasted.
  const weight = Math.min(1, n / 8);
  const round = (x: number) => Math.round(x);
  const lines: BoardLine[] = [
    { label: 'Return against your rivals', text: n ? `${edge >= 0 ? '+' : '−'}${Math.abs(edge).toFixed(1)} points a year` : 'Just starting', points: round(clamp(1.6 * edge * weight, -45, 35)) },
    { label: 'The Street’s trust', text: `Credibility ${trust} of 100`, points: round(clamp(0.3 * (trust - 60), -10, 10)) },
    ...(judged.length ? [{ label: 'Investor Day promises', text: `${hits} of ${judged.length} kept`, points: round(clamp(4 * (hits - (judged.length - hits)), -10, 10)) }] : []),
  ];
  const score = clamp(50 + lines.reduce((a, l) => a + l.points, 0), 0, 100);
  return { lines, score, mood: score >= 70 ? 'thrilled' : score >= 45 ? 'pleased' : score >= RENEW_BAR ? 'uneasy' : 'done', renews: score >= RENEW_BAR, left: c.until - s.quarter };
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

/** Rivals offering you their top job at this year-end. The same whenever you look. */
export function jobOffers(s: Session): JobOffer[] {
  const c = s.career;
  if (!c || s.phase !== 'results' || s.quarter % 4 !== 0) return [];
  const length = lengthOf(s);
  if (length - s.quarter < LAST_CALL || !s.rivals.length) return [];
  const board = boardView(s)!;
  const due = board.left <= 0;
  const out = due && !board.renews;
  if (s.quarter < FIRST_CALL && !due) return [];
  const name = standing(s);
  const worth = (r: RivalState) => rivalTsr(r, s.quarter);
  // The one doing worst needs someone most.
  const ranked = [...s.rivals].sort((a, b) => worth(a) - worth(b));
  const roll = (key: string) => (hashOf(`${s.seed}|job|${s.quarter}|${key}`) % 10000) / 10000;
  const odds = (r: RivalState, i: number) => {
    // A company that is winning only wants a CEO with a name.
    if (i === ranked.length - 1 && name < 65) return 0;
    const base = due ? 0.4 : 0.14;
    return name < 30 ? 0 : base * (0.5 + name / 100) * (i === 0 ? 1.3 : 1);
  };
  const calling = ranked.filter((r, i) => (out && i === 0) || roll(r.id) < odds(r, i)).slice(0, 2);
  const years = s.quarter / 4;
  const lost = due ? 0 : unvested(s);
  return calling.map((r) => {
    const i = ranked.indexOf(r);
    const eps = r.state.trailing.map((t) => t.adjEps);
    const [now, then] = [eps.slice(-4).reduce((a, x) => a + x, 0), eps.slice(-8, -4).reduce((a, x) => a + x, 0)];
    const left = length - s.quarter;
    return {
      rivalId: r.id,
      why: c.jobs.some((j) => j.ticker === r.state.config.ticker) ? 'You ran it once. They want you back.' : out ? 'The pay is lower, but they will give you a second chance.' : i === 0 ? 'Holders have run out of patience. They want a turnaround.' : i === ranked.length - 1 ? 'Their CEO is retiring, and they want a safe pair of hands.' : 'They think you’d do for them what you did here.',
      contract: package_(r.state, 0, contractEnd(0, left), out ? Math.min(name, 40) : name + 15),
      signing: Math.round(0.5 * lost),
      revenue: r.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0),
      theirs: Math.pow(worth(r), 1 / years) - 1,
      leverage: (r.state.balance.debt - r.state.balance.cash) / Math.max(1, r.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0)),
      growth: eps.length >= 8 && then > 0 ? now / then - 1 : null,
    };
  });
}

/** What a year-end asks of you: the board's verdict on a contract that is up, or offers to weigh. Null: nothing. */
export function careerMoment(s: Session): { due: boolean; board: BoardView; offers: JobOffer[] } | null {
  if (!s.career || s.phase !== 'results' || s.quarter >= lengthOf(s)) return null;
  const board = boardView(s)!;
  const offers = jobOffers(s);
  const due = board.left <= 0;
  return due || offers.length ? { due, board, offers } : null;
}

/** The deal the board puts in front of you when it renews. */
export const renewal = (s: Session): Contract => package_(s.state, s.quarter, contractEnd(s.quarter, lengthOf(s)), standing(s));

// ------------------------------------------------------------------ what you do about it

/** What a contract has paid by now: cash for the time served, and the stock if you saw it through. */
export function paidOut(s: Session, vests: boolean): number {
  const c = s.career!.contract;
  const cash = (c.cash * (Math.min(s.quarter, c.until) - c.from)) / 4;
  return cash + (vests ? unvested(s) : 0);
}

/** What the stock you'd forfeit by leaving today is worth ($M). */
export const unvested = (s: Session): number => grantValue(s.career!.contract) * yours(s, s.career!.contract.from);

/** Start a career: ten years, beginning at the opening company. */
export function newCareer(seed: number): Session {
  const s = newSession(seed, undefined, { length: CAREER_QUARTERS });
  return { ...s, career: { before: 0, companyId: 'mcax', contract: package_(s.state, 0, FIRST_CONTRACT, 40), jobs: [], earned: 0, renewed: 0, fired: 0, quit: 0, hits: 0, misses: 0 } };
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
    you: yours(s, 0),
    peers: theirs(s, 0),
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

/** Retire when a contract is up, renewed or not. */
export function retire(s: Session): Session {
  const m = careerMoment(s);
  return m?.due ? finish(s, m.board.renews ? 'retired' : 'fired') : s;
}

/** The last quarter of the career has been reported. */
export const finishCareer = (s: Session): Session => (s.career && !s.career.end && s.phase === 'results' && s.quarter >= lengthOf(s) ? finish(s, 'finished') : s);

/** A company with its clock set back to day one, for a new job or a new place among your rivals. */
export function handOver(state: CompanyState): CompanyState {
  const q = state.quarter;
  return {
    ...state,
    quarter: 0,
    tsrUnits: 1,
    initialPrice: state.street.price,
    sharesBought: 0,
    sharesIssued: 0,
    // What the last management won or lost in margin is simply how the company runs now.
    units: state.units.map((u) => ({ ...u, marginDrift: 0 })),
    config: {
      ...state.config,
      units: state.config.units.map((u, i) => ({ ...u, grossMargin: u.grossMargin + state.units[i]!.marginDrift, ...(u.launched !== undefined ? { launched: u.launched - q } : { lifecycleGrowthPremium: u.lifecycleGrowthPremium * Math.exp(-q / u.lifecycleDecayQuarters) }) })),
    },
  };
}

const asRival = (id: string, state0: CompanyState, last?: RivalState['last']): RivalState => {
  // A rival's debt all floats (rivals.ts), so its bonds go into the pile.
  const { bonds: _bonds, ...state } = handOver(state0);
  return { id, state, prices: [state.street.price], tsrUnits: [1], moves: [], ...(last ? { last } : {}), startEps: ttmAdjustedEps(state) };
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
  const debt = theirsNow.balance.debt;
  // Bonds in the same proportions as anyone's: three, spread over the next years.
  const bonds: Bond[] = OPENING_BONDS.map((b) => ({ ...b, amount: Math.round(((b.amount * debt) / COMPANY.debt) / 5) * 5 })).filter((b) => b.amount > 0);
  const state: CompanyState = {
    ...theirsNow,
    bonds,
    // The Street half trusts the company and half trusts you.
    street: { ...theirsNow.street, credibility: 0.5 * theirsNow.street.credibility + 0.5 * s.state.street.credibility },
  };
  const rivals = s.rivals.map((r, k) => (k === i ? asRival(c.companyId, s.state) : asRival(r.id, r.state, r.last)));
  const start: StartState = { state, rivals, team: teamThere(seed, state, s) };
  const next = newSession(seed, undefined, { length: lengthOf(s) - s.quarter, start });
  const end: JobEnd = !m.due ? 'quit' : m.board.renews ? 'moved' : 'fired';
  const judged = judgedOf(s);
  const hits = judged.filter((t) => t.hit).length;
  const friend = follower(s);
  return {
    ...next,
    ...(s.autoStrategy !== undefined ? { autoStrategy: s.autoStrategy } : {}),
    ...(s.autoCash !== undefined ? { autoCash: s.autoCash } : {}),
    career: {
      before: c.before + s.quarter,
      companyId: rivalId,
      contract: offer.contract,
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

/** The team at the company you join, with whoever comes along with you in their old seat. */
function teamThere(seed: number, state: CompanyState, from: Session): Team {
  const team = inheritedTeam(seed, true);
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
  const judged = judgedOf(s);
  const hits = c.hits + judged.filter((t) => t.hit).length;
  const misses = c.misses + judged.filter((t) => !t.hit).length;
  const trust = Math.round(100 * s.state.street.credibility);
  const pts = (x: number, lo: number, hi: number) => Math.round(clamp(x, lo, hi));
  const lines: BoardLine[] = [
    { label: 'Return against your rivals', text: `${r.edge >= 0 ? '+' : '−'}${Math.abs(r.edge).toFixed(1)} points a year`, points: pts(2.5 * r.edge, -40, 36) },
    { label: 'Contracts', text: [c.renewed || !(c.fired || c.quit) ? `${c.renewed} renewed` : '', c.fired ? `let go ${times(c.fired)}` : '', c.quit ? `walked out ${times(c.quit)}` : ''].filter(Boolean).join(', '), points: pts(4 * c.renewed - 10 * c.fired - 3 * c.quit, -20, 8) },
    { label: 'Promises to investors', text: hits + misses ? `${hits} of ${hits + misses} kept` : 'None judged', points: pts(2 * (hits - misses), -6, 6) },
    { label: 'The Street’s trust', text: `Credibility ${trust} of 100`, points: pts(0.2 * (trust - 60), -8, 8) },
  ];
  const score = Math.round(clamp(45 + lines.reduce((a, l) => a + l.points, 0), 0, 100));
  const jobs = [...c.jobs, jobOf(s, c.end ?? 'finished')];
  const years = r.quarters / 4;
  const companies = new Set(jobs.map((j) => j.ticker)).size;
  const where = companies === 1 ? `at ${jobs[0]!.ticker}` : `across ${companies} companies`;
  const how = r.edge >= 0.05 ? `Your holders earned ${r.edge.toFixed(1)} points a year more than your rivals’` : r.edge <= -0.05 ? `Your holders earned ${(-r.edge).toFixed(1)} points a year less than your rivals’` : 'Your holders earned what your rivals’ did';
  return { score, title: TITLES.find(([bar]) => score >= bar)![1], verdict: `${how} over ${years} years ${where}.`, lines, jobs, you: 100 * r.you, peers: 100 * r.peers, years, earned: c.earned };
}

/** A line for the résumé: "+2.1 points a year against rivals". */
export const jobLine = (j: Job): string => {
  const e = edgeOf(j.you, j.peers, j.quarters);
  return `${e >= 0 ? '+' : '−'}${Math.abs(e).toFixed(1)} points a year against rivals`;
};
export const JOB_END: Record<JobEnd, string> = { moved: 'Left for a rival', quit: 'Broke the contract for a rival', fired: 'Let go', retired: 'Retired', finished: 'Finished your career here' };

/** The company's record, in words, for an offer card. */
export const offerFacts = (o: JobOffer): string[] => [`${money(o.revenue)} in sales`, `holders earned ${pctDelta(o.theirs)} a year`, o.leverage > 0.05 ? `debt at ${o.leverage.toFixed(1)} times EBITDA` : 'more cash than debt', ...(o.growth !== null ? [`EPS ${o.growth >= 0 ? 'up' : 'down'} ${pct(Math.abs(o.growth), 0)} last year`] : [])];
