/**
 * Your board (design doc §4). Each first quarter you agree four goals for the year. Every quarter the board
 * reads the year so far against them, your stock against the rivals and your record with the Street, and its
 * confidence in you moves. Low confidence brings a warning, then two quarters of probation with one number to
 * hit, then the sack, whatever your contract says. Bad times the whole industry shares come off the goals.
 *
 * The board watches; it never changes the business. So replays leave it out, and what a choice "did" is the same with or without it.
 */
import { DEALS_DUE, perkOf } from '../data/ceo';
import { expected, levers } from './ceo';
import { grain } from './size';
import { clamp, mean } from '../engine/metrics';
import { SEAT_WEIGHT } from '../data/campaigns';
import type { StoryId } from '../data/stories';
import type { PeriodPoint, PortfolioChange, QuarterRecord } from '../engine/types';
import { ebitdaOf } from '../engine/restate';
import { freeCash } from '../engine/metrics';
import { dollars, halfCent, money, pct, pctDelta, quarterShort } from './format';
import { storyOf, parLeft } from './origins';
import { epsOf, growthOf, industryYear, marginOf, shortfall, type Shortfall } from './industry';
import { rivalMean, rivalTsr, type RivalState } from './rivals';
import { seatsNow, type CampClose } from './campaign';
import { pointsSoFar } from './restated';
import { FRESH_START, rescuedAt } from './rescue';
import { forecast, startNextQuarter, type Session } from './session';
import { restOfYear, type GuideResult } from './yearguide';

export type GoalId = 'sales' | 'margin' | 'eps' | 'debt' | 'cash';
export type Ask = 'less' | 'agree' | 'more';

export interface Goal {
  id: GoalId;
  /** The full year: growth or margin as a share, EPS in dollars, net debt in turns of EBITDA, free cash flow in $M. */
  aim: number;
  /** Where the year to date should stand after each quarter on the way there. */
  pace: number[];
  ask: Ask;
  /** What the board hired you for: it counts for more this year. */
  focus?: true;
  /** Higher than it would be, because last year went well. */
  raised?: true;
  /** What the goal was before this year's deals and exits moved it. */
  before?: number;
}

export type Stage = 'fine' | 'warned' | 'probation' | 'fired';

export interface BoardNote {
  label: string;
  text: string;
  points: number;
  /** The same reason as half a sentence, to follow "because" (missing in older saves). */
  why?: string;
}

/** One quarter in the boardroom. */
export interface BoardEntry {
  quarter: number;
  from: number;
  to: number;
  /** They add up to `to - from`. */
  lines: BoardNote[];
  stage: Stage;
  was: Stage;
  /** The probation test, in the quarter it was decided: what you did against the number. */
  test?: { text: string; now: string; needed: string; met: boolean };
  /** What the board has to say when something changed. */
  note?: string;
}

/** One number to hit by a date, or you are out. */
export interface Probation {
  id: GoalId;
  /** First and last quarter it is measured over. */
  from: number;
  until: number;
  aim: number;
}

export interface BoardState {
  confidence: number;
  stage: Stage;
  /** This year's goals, once agreed (with the first quarter's report). */
  goals: Goal[];
  probation?: Probation;
  log: BoardEntry[];
  /** Probations so far: each one after the first asks for more. */
  probations?: number;
  /** The quarter in which they fired you. */
  firedAt?: number;
}

export const START_CONFIDENCE = 60;
/** Under this they warn you, and under it again they put you on probation. */
export const WARN_BAR = 35;
/** Back over this, a warning or a probation is lifted. */
export const CLEAR_BAR = 45;
/** Where confidence restarts, at least, once you have met a probation target. */
const KEPT_LEVEL = 38;
export const PROBATION_QUARTERS = 2;
/** A new year: the old one counts for this much less. */
const FRESH = 0.2;
const STOCK_QUARTERS = 8;
/** In your first year you are still running someone else's plan: everything counts for half. */
export const HONEYMOON = { quarters: 4, share: 0.5 };
const FRESH_LEVEL = 55;
/** Cutting your full-year guide breaks a promise once. Cutting it again that year costs less, so owning up never costs more than a miss (yearguide.ts). */
export const CUT_POINTS = { first: 2, again: 1 };

/**
 * What your choices added (added.ts), over your last four quarters, against leaving the company to your team. The board pays a
 * CEO to add at least this much of its value a year; each point more or less moves confidence a point a quarter, within limits.
 */
export const ADDED = { due: 0.02, points: 100, low: -4, high: 2.5 };
/** Your stock against the rivals: it counts, but much of it is the company you were dealt and luck. */
const STOCK = { points: 12, low: -2.5, high: 2 };
/** A stock that has collapsed is no longer luck: each point a year behind the rivals beyond this counts as well. */
export const COLLAPSE = { from: 0.35, points: 12 };
/** A board that has come to trust you asks for more: how much each goal rises, once confidence is this high at the start of a year, up to its full size at 100. */
export const RAISED = { from: 60, sales: 0.01, margin: 0.006, eps: 0.08, debt: 0.2, cash: 0.1 };

export const newBoard = (story?: StoryId): BoardState => ({ confidence: (story && storyOf(story).strict?.confidence) ?? START_CONFIDENCE, stage: 'fine', goals: [], log: [] });

export type Mood = 'thrilled' | 'pleased' | 'uneasy' | 'done';
export const MOOD: Record<Mood, string> = { thrilled: 'The board is thrilled', pleased: 'The board is satisfied', uneasy: 'The board is uneasy', done: 'The board is losing patience' };
export const moodOf = (confidence: number): Mood => (confidence >= 72 ? 'thrilled' : confidence >= CLEAR_BAR ? 'pleased' : confidence >= WARN_BAR ? 'uneasy' : 'done');
export const boardLine = (b: BoardState): string => (b.stage === 'probation' ? 'You are on probation' : b.stage === 'warned' ? 'You have been warned' : b.stage === 'fired' ? 'The board has let you go' : MOOD[moodOf(b.confidence)]);

// ------------------------------------------------------------------ measuring a year

type Read = Record<GoalId, number>;
const cashOf = (rs: QuarterRecord[]) => rs.reduce((a, r) => a + freeCash(r), 0);

/** The points of the quarters you ran, with the four before you took over in front. */
const history = pointsSoFar;

/** The last quarters of a run, against the same ones a year earlier, like for like. EPS and cash are what each quarter really brought in. */
function read(now: PeriodPoint[], ago: PeriodPoint[], rs: QuarterRecord[]): Read {
  return { sales: growthOf(now, ago), margin: marginOf(now), eps: rs.reduce((a, r) => a + r.point.adjustedEps, 0), debt: Math.max(0, rs.at(-1)!.netDebtToEbitda), cash: cashOf(rs) };
}
/** Your last `n` quarters. */
function yours(s: Session, n: number): Read {
  const all = history(s);
  return read(all.slice(-n), all.slice(all.length - n - 4, all.length - 4), s.records.slice(-n));
}

// ------------------------------------------------------------------ the goals

export const GOAL_LABEL: Record<GoalId, string> = { sales: 'Sales growth', margin: 'Operating margin', eps: 'Earnings per share', debt: 'Debt to EBITDA', cash: 'Free cash flow' };
export const goalText = (id: GoalId, x: number): string => {
  switch (id) {
    case 'sales':
      return pctDelta(x);
    case 'margin':
      return pct(x, 1);
    case 'eps':
      return dollars(x);
    case 'debt':
      return `${x.toFixed(1)}x`;
    case 'cash':
      return money(x);
  }
};
export const goalAbout: Record<GoalId, string> = {
  sales: 'over last year, without deals',
  margin: 'over the year, before one-time charges',
  eps: 'adjusted, over the year',
  debt: 'net debt over EBITDA, or less at year-end',
  cash: 'over the year, after investment',
};
/** A goal at the start of a sentence. */
const MEASURE: Record<GoalId, string> = { sales: 'Sales growth', margin: 'The margin', eps: 'Earnings', debt: 'Debt to EBITDA', cash: 'Free cash flow' };
const GOAL_WORRY: Record<GoalId, string> = { sales: 'sales', margin: 'your margin', eps: 'profit', debt: 'debt', cash: 'cash' };
const LOWER = (id: GoalId) => id === 'debt';

/** What an ordinary good year looks like: the other half of what the board asks for, besides your own plan. */
const BAR = { sales: 0.035, margin: 0.002, eps: 1.06 };
/** What asking for less, or offering more, changes, and what the board makes of it now. */
export const ASK: Record<Ask, { step: number; points: number }> = { less: { step: -1, points: -2 }, agree: { step: 0, points: 0 }, more: { step: 1, points: 2 } };
const step = (id: GoalId, aim: number): number => (id === 'sales' ? 0.01 : id === 'margin' ? 0.005 : id === 'debt' ? -0.2 : 0.05 * Math.max(id === 'eps' ? 0.5 : 100, Math.abs(aim)));
const ROUND: Record<GoalId, number> = { sales: 0.005, margin: 0.001, eps: 0.01, debt: 0.1, cash: 5 };
const tidy = (id: GoalId, x: number) => Math.round(x / ROUND[id]) * ROUND[id];

/** Whether the board asks about debt or about cash this year. */
const moneyGoal = (s: Session): GoalId => (hiredFor(s) ? storyOf(s.start!.origin!.story).money : (s.records.at(-1)?.netDebtToEbitda ?? s.state.street.valuation.leverage) > 1.3 ? 'debt' : 'cash');

/** How long the board puts what it hired you for first, in quarters. Debt takes longer to repay than one year. */
const HIRED_FOR = { debt: 8, other: 4 };
/** The goal the board hired you for, at the company your career starts at. */
export const hiredFor = (s: Session): GoalId | null => {
  if (!s.start?.origin) return null;
  const { focus } = storyOf(s.start.origin.story);
  return s.quarter < (focus === 'debt' ? HIRED_FOR.debt : HIRED_FOR.other) ? focus : null;
};

/** What a board with little patience asks for, at the company your career starts at (data/stories.ts). */
const strictOf = (s: Session) => (s.start?.origin ? storyOf(s.start.origin.story).strict : undefined);

/** The goals on the table this year, with each one's ask. Half your own plan, half what a good year looks like. */
export function goalDraft(s: Session, asks: Partial<Record<GoalId, Ask>> = s.goalAsks ?? {}): Goal[] {
  const plan = restOfYear(s);
  // A deal or an exit this quarter is in the plan, so the year before counts it too.
  const all = history(s, [...(s.state.changes ?? []), ...(plan[0]?.changes ?? [])]);
  const ago = all.slice(-4);
  const at = plan.map((_, i) => read(plan.slice(0, i + 1).map((r) => r.point), ago.slice(0, i + 1), plan.slice(0, i + 1)));
  const end = at.at(-1)!;
  const half = (p: number, bar: number) => 0.5 * p + 0.5 * bar;
  const opening = s.records.at(-1)?.netDebtToEbitda ?? s.state.street.valuation.leverage;
  // They remember your best year here too: a company you ran down doesn't get easier goals for it.
  const years = Array.from({ length: Math.floor(all.length / 4) }, (_, i) => all.slice(4 * i, 4 * i + 4));
  const best = { margin: Math.max(...years.map(marginOf)), eps: Math.max(...years.map(epsOf)) };
  const last = { margin: 0.5 * (marginOf(ago) + best.margin), eps: 0.5 * (epsOf(ago) + best.eps) };
  const focus = hiredFor(s);
  const base: Read = {
    sales: clamp(half(end.sales, BAR.sales + (s.start?.origin?.growth ?? 0)), -0.06, 0.09),
    margin: half(end.margin, last.margin + BAR.margin),
    eps: Math.max(0.2, half(end.eps, BAR.eps * last.eps)),
    debt: Math.max(0.3, half(end.debt, Math.min(opening, 2.5) - (focus === 'debt' ? (strictOf(s)?.debt ?? 0) : 0))),
    cash: Math.max(50 * grain(s.state), half(end.cash, 0.85 * Math.max(0.2, last.eps) * s.state.sharesOutstanding)),
  };
  // A good year raises the bar for the next one.
  const lift = s.quarter ? clamp(((s.board?.confidence ?? 0) - RAISED.from) / (100 - RAISED.from), 0, 1) : 0;
  // So does your name: a board that hired somebody known asks for what they are known for.
  const name = expected(s);
  const up: Read = { sales: RAISED.sales * lift + name.sales, margin: RAISED.margin * lift + name.margin, eps: (RAISED.eps * lift + name.eps) * base.eps, debt: -RAISED.debt * lift, cash: RAISED.cash * lift * base.cash };
  return (['sales', 'margin', 'eps', moneyGoal(s)] as GoalId[]).map((id) => {
    const ask = asks[id] ?? 'agree';
    const usual = tidy(id, base[id]);
    const agreed = tidy(id, Math.max(id === 'debt' ? 0.3 : -Infinity, base[id] + up[id]));
    const aim = tidy(id, agreed + ASK[ask].step * step(id, agreed));
    // The way there follows the shape of the plan.
    const pace = at.map((x, i) => {
      const n = (i + 1) / 4;
      if (id === 'eps') return end.eps > 0.3 ? (x.eps * aim) / end.eps : x.eps + (aim - end.eps) * n;
      if (id === 'cash') return x.cash + (aim - end.cash) * n;
      if (id === 'debt') return x.debt + (aim - end.debt) * n;
      return x[id] + (aim - end[id]);
    });
    return { id, aim, pace, ask, ...(Math.abs(agreed - usual) > 1e-9 ? { raised: true as const } : {}), ...(id === focus ? { focus: true as const } : {}) };
  });
}
export function setAsk(s: Session, id: GoalId, ask: Ask): Session {
  if (s.phase !== 'briefing' || s.quarter % 4 !== 0) return s;
  return { ...s, goalAsks: { ...s.goalAsks, [id]: ask } };
}

/** The most debt, in turns, a deal can move a debt goal to: the board approves the deal, not a pile of debt. */
const DEBT_ROOM = 3;
/** What a quarter's deals and exits did to each measure of the year, going by `r`, the quarter they closed in. */
function dealtTo(s: Session, r: QuarterRecord, left: number): Read | null {
  const changes = r.changes;
  if (!changes?.length) return null;
  const old = (s.state.changes ?? []).slice(0, -changes.length);
  const [was, now] = [old, s.state.changes!].map((c) => pointsSoFar(s, c).slice(-5, -1)) as [PeriodPoint[], PeriodPoint[]];
  const sum = (f: (c: PortfolioChange) => number) => changes.reduce((a, c) => a + f(c), 0);
  const eps = left * sum((c) => c.eps);
  const fees = ((r.income.dealCharges?.deal ?? 0) + (r.income.dealCharges?.exit ?? 0)) * (1 - r.point.taxRate);
  const ebitda = (ps: PeriodPoint[]) => ps.reduce((a, p) => a + ebitdaOf(p), 0);
  const net = r.balance.debt - r.balance.cash;
  const before = net + sum((c) => c.cash - c.tax - c.debt);
  // Only up: cash from a sale is for you to use, so it doesn't make the debt goal harder.
  const debt = Math.max(0, net / Math.max(1, ebitda(now)) - before / Math.max(1, ebitda(was)));
  return { sales: 0, margin: marginOf(now) - marginOf(was), eps, debt, cash: eps * r.sharesOutstanding - fees };
}
const moveAim = (id: GoalId, aim: number, by: number) => tidy(id, id === 'debt' ? Math.max(aim, Math.min(DEBT_ROOM, aim + by)) : aim + by);

/** The year's goals after the deals and exits of the quarter just closed: a deal alone is never a miss or a beat. */
export function moveGoals(s: Session, goals: Goal[]): Goal[] {
  const r = s.records.at(-1)!;
  const n = (s.quarter - 1) % 4;
  const d = dealtTo(s, r, 4 - n);
  if (!d) return goals;
  return goals.map((g) => {
    const aim = moveAim(g.id, g.aim, d[g.id]);
    if (Math.abs(aim - g.aim) < 1e-9) return g;
    const by = aim - g.aim;
    // EPS and cash come in over the quarters left. A margin or a debt level moves at once.
    const part = (i: number) => (i < n ? 0 : g.id === 'eps' || g.id === 'cash' ? (i - n + 1) / (4 - n) : 1);
    return { ...g, aim, before: g.before ?? g.aim, pace: g.pace.map((x, i) => x + by * part(i)) };
  });
}
/** The same for a probation target. */
export function moveProbation(s: Session): Session {
  const p = s.board?.probation;
  const d = p && dealtTo(s, s.records.at(-1)!, p.until - s.quarter + 2);
  return p && d ? { ...s, board: { ...s.board!, probation: { ...p, aim: moveAim(p.id, p.aim, d[p.id]) } } } : s;
}

/** A goal after what the industry lost comes off it, or what it gained goes on. */
export function forgiven(id: GoalId, bar: number, x: Shortfall): number {
  switch (id) {
    case 'sales':
      return bar - x.growth;
    case 'margin':
      return bar - x.margin;
    case 'eps':
      return bar - Math.abs(bar) * x.eps;
    case 'cash':
      return bar - Math.abs(bar) * x.eps;
    case 'debt':
      return bar * (1 + 0.6 * x.eps);
  }
}

export interface GoalRow {
  goal: Goal;
  /** The year so far, and where it should be by now. */
  now: number;
  bar: number;
  /** What was taken off for the industry's bad year, in words. */
  eased?: string;
  /** What was added for the industry's good year, in words. */
  boosted?: string;
  read: 'ahead' | 'on' | 'behind';
  /** How far ahead (+) or behind (−), from −1 to 1. */
  gap: number;
  points: number;
}

const SCALE: Record<GoalId, (bar: number) => number> = {
  sales: () => 0.045,
  margin: () => 0.018,
  eps: (b) => 0.14 * Math.max(0.3, Math.abs(b)),
  debt: () => 0.5,
  cash: (b) => Math.max(80, 0.4 * Math.abs(b)),
};
const WEIGHT: Record<GoalId, number> = { sales: 2.5, margin: 2.5, eps: 5, debt: 2, cash: 2 };
/** What they hired you for counts for this much more, while it comes first. */
const FOCUS = 1.6;

const rowOf = (g: Goal, bar0: number, now: number, x: Shortfall): GoalRow => {
  const bar = forgiven(g.id, bar0, x);
  const gap = clamp((LOWER(g.id) ? bar - now : now - bar) / SCALE[g.id](bar), -1, 1);
  const moved = Math.abs(bar - bar0) > (g.id === 'cash' ? 5 : g.id === 'debt' ? 0.05 : g.id === 'eps' ? 0.01 : 0.002);
  return { goal: g, now, bar, gap, points: (g.focus ? FOCUS : 1) * WEIGHT[g.id] * gap, read: gap > 0.15 ? 'ahead' : gap < -0.15 ? 'behind' : 'on', ...(!moved ? {} : LOWER(g.id) === bar > bar0 ? { eased: `eased from ${goalText(g.id, bar0)}` } : { boosted: `${LOWER(g.id) ? 'tightened' : 'raised'} from ${goalText(g.id, bar0)}: a good year for rivals too` }) };
};

/** This year's goals against the year so far. Call with the quarter closed. */
export function goalRows(s: Session, goals = s.board?.goals ?? []): GoalRow[] {
  const n = ((s.quarter - 1) % 4) + 1;
  if (!goals.length || s.records.length < n) return [];
  const mine = yours(s, n);
  const x = industryYear(s.rivals, n);
  return goals.map((g) => rowOf(g, g.pace[n - 1]!, mine[g.id], x));
}

// ------------------------------------------------------------------ probation

const span = (p: Pick<Probation, 'from' | 'until'>) => `${quarterShort(p.from)} and ${quarterShort(p.until)}`;
export const probationText = (p: Probation): string => {
  switch (p.id) {
    case 'eps':
      return p.aim <= -halfCent() ? `Lose no more than ${dollars(-p.aim)} a share across ${span(p)}` : `Earn at least ${dollars(Math.max(0, p.aim))} a share across ${span(p)}`;
    case 'sales':
      return p.aim < 0 ? `Lose no more than ${pct(-p.aim, 1)} of last year’s sales across ${span(p)}` : `Grow sales at least ${pct(p.aim, 1)} on a year ago across ${span(p)}`;
    case 'margin':
      return p.aim <= -0.0005 ? `Keep the operating loss under ${pct(-p.aim, 1)} of sales across ${span(p)}` : `Run an operating margin of at least ${pct(Math.max(0, p.aim), 1)} across ${span(p)}`;
    case 'debt':
      return `Get net debt down to ${p.aim.toFixed(1)} times EBITDA by the end of ${quarterShort(p.until)}`;
    case 'cash':
      return p.aim <= -0.5 ? `Spend no more than ${money(-p.aim)} beyond what the business brings in across ${span(p)}` : `Bring in at least ${money(Math.max(0, p.aim))} of free cash flow across ${span(p)}`;
  }
};

/** Two quarters to turn round what is furthest behind. The bar sits above your plan, but within reach of a good response. */
function newProbation(s: Session, worst: GoalId): Probation {
  const next = startNextQuarter({ ...s, phase: 'results' });
  const plan: QuarterRecord[] = [];
  forecast(next, next.cards, { quarters: PROBATION_QUARTERS, each: (r) => plan.push(r) });
  const ago = history(s).slice(-4, -4 + PROBATION_QUARTERS);
  const p = read(plan.map((r) => r.point), ago, plan);
  const last = { margin: marginOf(ago), eps: epsOf(ago) };
  // Halfway from the plan to what they would like, but never far above the plan: hard for a company still sliding, fair for one that acts.
  const between = (plain: number, want: number, below: number, above: number) => clamp(0.5 * (plain + want), plain - below, plain + above);
  const hard = (s.board?.probations ?? 0) > 0 || !!strictOf(s);
  const k = hard ? { low: -0.5, high: 6 } : { low: 2.2, high: 0 };
  const size = Math.max(0.2, Math.abs(p.eps));
  const cash = Math.max(60, Math.abs(p.cash));
  const aim: Read = {
    sales: between(p.sales, 0.03, 0.005 * k.low, 0.01 * k.high),
    margin: between(p.margin, last.margin, 0.004 * k.low, 0.006 * k.high),
    eps: between(p.eps, last.eps, 0.04 * size * k.low, 0.03 * size * k.high),
    debt: between(p.debt, 2, 0.2 * k.high, 0.1 * k.low),
    cash: between(p.cash, 1.2 * p.cash, 0.04 * cash * k.low, 0.05 * cash * k.high),
  };
  return { id: worst, from: s.quarter, until: s.quarter + PROBATION_QUARTERS - 1, aim: tidy(worst, aim[worst]) };
}

/** How probation is going: the number so far, and the bar after the industry's share of the trouble. */
export function probationRow(s: Session, p = s.board?.probation): { now: number | null; bar: number; met: boolean; eased: boolean } | null {
  if (!p) return null;
  const n = s.quarter - p.from;
  if (n <= 0) return { now: null, bar: p.aim, met: false, eased: false };
  const now = yours(s, n)[p.id];
  const bar = tidy(p.id, forgiven(p.id, p.aim, shortfall(s.rivals, n)));
  const [a, b] = [tidy(p.id, now), bar];
  return { now, bar, met: LOWER(p.id) ? a <= b + 1e-9 : a >= b - 1e-9, eased: Math.abs(bar - p.aim) > 1e-6 };
}

// ------------------------------------------------------------------ the quarter in the boardroom

/** Your stock's last two years (or since you joined) against the rivals' average, dividends included, in points a year. One year is mostly luck. */
function stockGap(s: Session): { gap: number; quarters: number; allowed: number } {
  // Once the lenders have taken shares for debt, the board starts counting again from there (rescue.ts).
  const n = Math.min(STOCK_QUARTERS, s.quarter - (rescuedAt(s) ?? 0));
  const you = s.records.slice(-n).reduce((a, r) => a * (1 + r.totalReturn), 1);
  const them = rivalMean(s.rivals, (r) => rivalTsr(r, r.prices.length - 1) / rivalTsr(r, r.prices.length - 1 - n));
  const yearly = (x: number) => (n > 4 ? Math.pow(x, 4 / n) : x);
  const allowed = parLeft(s.start?.origin, s.quarter - n, s.quarter);
  return { gap: s.rivals.length ? yearly(you) - yearly(them) - allowed : 0, quarters: n, allowed };
}

function signedPts(x: number): string {
  const n = Math.round(Math.abs(100 * x));
  return n ? `${n} point${n === 1 ? '' : 's'} ${x >= 0 ? 'ahead of' : 'behind'} the rivals` : 'Level with the rivals';
}

const GOAL_WAS: Record<GoalId, string> = { sales: 'sales growth was', margin: 'operating margin was', eps: 'earnings per share were', debt: 'debt to EBITDA was', cash: 'free cash flow was' };
/** "earnings per share were $1.08 so far this year, short of the $1.23 the board wanted by now" */
function goalWhy(r: GoalRow, n: number): string {
  const id = r.goal.id;
  const [now, bar] = [goalText(id, r.now), goalText(id, r.bar)];
  if (id === 'debt') return `${GOAL_WAS.debt} ${now}, ${now === bar ? 'level with' : r.now > r.bar ? 'over' : 'under'} the ${bar} the board asked for`;
  return `${GOAL_WAS[id]} ${now} ${n === 4 ? 'for the year' : 'so far this year'}, ${now === bar ? 'level with' : r.now < r.bar ? 'short of' : r.bar < 0 ? 'better than' : 'ahead of'} the ${bar} the board ${r.bar < 0 ? 'would accept' : 'wanted'}${n < 4 ? ' by now' : ''}`;
}
/** "your stock trailed the rivals by 17 points a year over two years" */
function stockWhy(st: { gap: number; quarters: number; allowed: number }): string {
  const n = Math.round(100 * (st.gap + st.allowed));
  const due = Math.round(100 * st.allowed);
  const points = (x: number) => `${Math.abs(x)} point${Math.abs(x) === 1 ? '' : 's'}`;
  const time = st.quarters === 8 ? 'two years' : st.quarters === 4 ? 'a year' : st.quarters === 1 ? 'the quarter' : `${st.quarters} quarters`;
  return `your stock ${n ? `${n > 0 ? 'beat' : 'trailed'} the rivals by ${points(n)}${st.quarters > 4 ? ' a year' : ''}` : 'kept level with the rivals'} over ${time}${due ? `, when the board expected it to ${due > 0 ? 'beat' : 'trail'} them by ${points(due)}` : ''}`;
}

/** Everything that moves confidence this quarter, in unrounded points. */
function linesOf(s: Session, goals: Goal[], opening: number, guide: GuideResult | undefined): BoardNote[] {
  const n = ((s.quarter - 1) % 4) + 1;
  const out: BoardNote[] = [];
  if (n === 1 && s.quarter > 1) out.push({ label: 'A new year', text: 'Last year counts for less', points: FRESH * (FRESH_LEVEL - opening), why: 'a new year has started, and last year counts for less' });
  if (n === 1) {
    const asked = goals.reduce((a, g) => a + ASK[g.ask].points, 0);
    const which = goals.filter((g) => g.ask !== 'agree').map((g) => GOAL_LABEL[g.id]).join(', ');
    if (asked) out.push({ label: asked > 0 ? 'You offered more than they asked' : 'You asked for easier goals', text: which, points: asked, why: asked > 0 ? 'you offered more than the board asked for' : 'you asked for easier goals' });
  }
  for (const r of goalRows(s, goals)) {
    const so = n === 4 ? 'for the year' : r.goal.id === 'debt' ? 'now' : 'so far';
    out.push({ label: GOAL_LABEL[r.goal.id], text: `${goalText(r.goal.id, r.now)} ${so}, against ${goalText(r.goal.id, r.bar)}${r.eased ?? r.boosted ? ` (${r.eased ?? r.boosted})` : n < 4 && r.goal.id !== 'debt' ? ' by now' : ''}`, points: r.points, why: goalWhy(r, n) });
  }
  if (s.added?.length) {
    const recent = s.added.slice(-4);
    const sum = recent.reduce((a, x) => a + x, 0);
    const year = recent.length === 4 ? 'over the last year' : recent.length === 1 ? 'this quarter' : 'so far';
    const size = Math.abs(100 * sum).toFixed(Math.abs(sum) < 0.0995 ? 1 : 0);
    const points = clamp(ADDED.points * (sum - (ADDED.due * recent.length) / 4), ADDED.low, ADDED.high);
    const small = Math.abs(sum) < 0.0005;
    out.push({
      label: sum <= -0.0005 ? 'What your choices cost' : sum < 0.0005 ? 'Your choices changed little' : 'What your choices added',
      text: Math.abs(sum) < 0.0005 ? `your team would have got here without you ${year}` : `${size}% of the company’s value in three years, against what your team would have done ${year}`,
      points,
      // Adding a little can still cost confidence: they expect some from a CEO.
      why: `your choices ${year} leave the company worth ${small ? 'about the same' : `${points < 0 && sum > 0 ? 'only ' : ''}${size}% ${sum > 0 ? 'more' : 'less'}`} in three years ${small ? 'as' : 'than'} if your team had run it without you${points < 0 && sum > -0.0005 ? ', and the board expects more' : ''}`,
    });
  }
  if (levers(s).dealsDue) {
    const since = Math.max(0, ...s.deals.filter((d) => d.whole).map((d) => d.quarter + 1), (s.ceo!.perks.find((p) => perkOf(p.id).levers.dealsDue)?.at ?? 0) - (s.career?.before ?? 0));
    const quiet = s.quarter - since;
    if (quiet > DEALS_DUE.after) out.push({ label: 'No deal from a dealmaker', text: `${quiet} quarters without one`, points: DEALS_DUE.points, why: `you are known for deals and have gone ${quiet} quarters without one` });
  }
  const st = stockGap(s);
  // One quarter's stock says little about a CEO. Directors a fund put on the board (campaign.ts) mind a lagging one more.
  const weight = st.gap < 0 ? 1 + SEAT_WEIGHT * seatsNow({ ...s, quarter: s.quarter - 1 }) : 1;
  out.push({ label: 'Your stock', text: `${signedPts(st.gap + st.allowed)} ${st.quarters > 4 ? `a year, over ${st.quarters === 8 ? 'two years' : `${st.quarters} quarters`}` : `over ${st.quarters === 4 ? 'a year' : st.quarters === 1 ? 'the quarter' : `${st.quarters} quarters`}`}${Math.round(100 * st.allowed) ? `. They expected ${Math.abs(Math.round(100 * st.allowed))} point${Math.abs(Math.round(100 * st.allowed)) === 1 ? '' : 's'} ${st.allowed > 0 ? 'better' : 'worse'} from this company` : ''}`, points: (clamp(STOCK.points * st.gap * weight, STOCK.low * weight, STOCK.high) - COLLAPSE.points * Math.max(0, -st.gap - COLLAPSE.from)) * Math.min(1, (st.quarters + 1) / 8), why: stockWhy(st) });
  const r = s.records.at(-1)!;
  if (r.surprise < -0.01) {
    const misses = s.records.slice(-4).filter((x) => x.surprise < -0.01).length;
    const share = r.missShare ?? 1;
    out.push({ label: misses > 1 ? 'Missed the Street again' : 'Missed the Street', text: misses > 1 ? `${misses} misses in the last four quarters` : 'One miss is forgiven, a habit is not', points: -share * [0.5, 2, 3.5, 5][misses - 1]!, why: misses > 1 ? `you missed the Street’s forecast ${misses} times in the last four quarters` : 'you missed the Street’s forecast' });
  }
  const guideWhy = guide ? `full-year earnings of ${dollars(guide.actual)} a share ${guide.hit > 0 ? 'beat' : guide.hit < 0 ? 'missed' : 'met'} your guide of ${dollars(guide.guide)}` : '';
  if (guide) out.push(guide.hit >= 0 ? { label: 'Your full-year guide', text: `${dollars(guide.actual)} against ${dollars(guide.guide)}${guide.cut ? ', after a cut' : ''}`, points: guide.points, why: guideWhy } : { label: 'Missed your full-year guide', text: `${dollars(guide.actual)} against ${dollars(guide.guide)}`, points: guide.points, why: guideWhy });
  const said = s.guide?.moves.at(-1);
  if (said?.quarter === s.quarter - 1 && said.pick === 'cut') {
    const again = s.guide!.moves.filter((m) => m.pick === 'cut').length > 1;
    out.push({ label: 'You cut your guide', text: `To ${dollars(said.eps)}: ${again ? 'the promise was already broken, and an update beats a surprise' : 'better than a miss, but a promise broken'}`, points: -(again ? CUT_POINTS.again : CUT_POINTS.first), why: `you cut your full-year guide to ${dollars(said.eps)} a share` });
  }
  const day = s.day.results.at(-1);
  if (day && day.quarter === s.quarter - 1) {
    const hits = day.targets.filter((t) => t.hit).length;
    out.push({ label: 'Investor Day targets', text: `${hits} of ${day.targets.length} hit`, points: 2 * (2 * hits - day.targets.length), why: `you hit ${hits} of your ${day.targets.length} Investor Day targets` });
  }
  return s.quarter <= HONEYMOON.quarters ? out.map((l) => ({ ...l, points: HONEYMOON.share * l.points })) : out;
}

/** Whole points that add up to the whole change. */
function whole(lines: BoardNote[], total: number): BoardNote[] {
  const floor = lines.map((l) => Math.floor(l.points));
  let left = total - floor.reduce((a, x) => a + x, 0);
  const order = lines.map((l, i) => ({ i, part: l.points - floor[i]! })).sort((a, b) => b.part - a.part);
  for (const { i } of order) {
    if (left <= 0) break;
    floor[i]!++;
    left--;
  }
  return lines.map((l, i) => ({ ...l, points: floor[i]! + 0 }));
}

/** The board meets on a quarter's results (`s` is the session with the quarter closed, `opening` its state before). */
export function boardMeets(s: Session, goals: Goal[], guide?: GuideResult, camp?: Pick<CampClose, 'lines' | 'fire' | 'sold'>): BoardState {
  const b = s.board!;
  if (b.stage === 'fired') return b;
  const raw = [...linesOf(s, goals, b.confidence, guide), ...(camp?.lines ?? [])];
  const q = s.quarter - 1;
  const moved = Math.round(raw.reduce((a, l) => a + l.points, 0));
  let to = clamp(b.confidence + moved, 0, 100);
  const lines = whole(raw, moved);
  // Every reason keeps its points at the ends of the scale; the last line says what the scale swallowed.
  if (to !== b.confidence + moved) lines.push({ label: to === 0 ? 'Confidence can’t go below 0' : 'Confidence can’t go above 100', text: 'The rest changes nothing', points: to - b.confidence - moved });
  let stage: Stage = b.stage;
  let probation = b.probation;
  let note: string | undefined;
  let test: BoardEntry['test'];
  const why = blame(lines);
  // A deal with the lenders is a fresh start with the board too, or there would be no time to show it worked.
  const fresh = rescuedAt(s) === q;
  if (fresh) {
    if (to < FRESH_START) {
      lines.push({ label: 'A fresh start', text: 'The lenders took shares for debt', points: FRESH_START - to, why: 'the lenders took shares for debt, and the board starts again with you' });
      to = FRESH_START;
    }
    if (stage !== 'fine') note = 'The debt that was sinking us is off the table. We start again from here, and so do you.';
    stage = 'fine';
    probation = undefined;
  }
  if (stage === 'probation' && probation) {
    const row = probationRow(s, probation)!;
    if (q >= probation.until) {
      const got = goalText(probation.id, row.now!);
      const want = `${goalText(probation.id, row.bar)}${row.eased ? ', already eased for the industry’s bad patch' : ''}`;
      test = { text: `${GOAL_LABEL[probation.id]}, ${span(probation)}`, now: got, needed: `${goalText(probation.id, row.bar)}${row.eased ? ` (eased from ${goalText(probation.id, probation.aim)})` : ''}`, met: row.met };
      if (row.met) {
        stage = 'fine';
        if (to < KEPT_LEVEL) {
          lines.push({ label: 'You met your probation target', text: `${got} against ${want}`, points: KEPT_LEVEL - to, why: 'you met your probation target' });
          to = KEPT_LEVEL;
        }
        const fallen = 1 - s.state.street.price / s.state.initialPrice;
        note = `You did what we asked: ${got} against ${want}. The probation is over.${fallen > 0.5 ? ` But the stock is down ${pct(fallen)} since you took over, and we can’t be patient about that for long.` : ''}`;
      } else if (to >= WARN_BAR) {
        stage = 'warned';
        note = `You missed the number we set: ${got} against ${want}. But the rest is improving and our confidence is back to ${to}, so we give you more time. Slip under ${WARN_BAR} again and you are back on probation.`;
      } else {
        stage = 'fired';
        note = `We gave you two quarters and one number. ${MEASURE[probation.id]} came in at ${got} against ${want}. We are making a change.`;
      }
      probation = undefined;
    } else if (to >= CLEAR_BAR) {
      stage = 'fine';
      probation = undefined;
      note = 'You have turned it round faster than we asked. The probation is lifted.';
    }
  } else if (to < WARN_BAR) {
    const again = (b.probations ?? 0) > 0;
    // One warning a job: after a probation, trouble goes straight back to probation.
    if (stage === 'warned' || again) {
      stage = 'probation';
      probation = newProbation(s, worstGoal(s, goals));
      note = `${again ? 'We have been here before, so there is no second warning' : 'We warned you last quarter, and it hasn’t got better'}${why ? `: ${why}` : ''}. You are on probation${again ? ' again, and this time we ask for more' : ''}. We will judge you on ${GOAL_WORRY[probation.id]}. ${probationText(probation)} and you are safe. Miss it and we find someone else.`;
    } else {
      stage = 'warned';
      note = `We are losing confidence${why ? `: ${why}` : ''}. If it is still under ${WARN_BAR} next quarter, you are on probation.`;
    }
  } else if (stage === 'warned' && to >= CLEAR_BAR) {
    stage = 'fine';
    note = 'That is the improvement we wanted. We take back the warning.';
  }
  if (camp?.fire && to < camp.fire.under) {
    stage = 'fired';
    probation = undefined;
    note = camp.fire.note;
  }
  // You can't be fired from a company that was sold the same quarter.
  if (camp?.sold && stage === 'fired') {
    stage = b.stage;
    probation = undefined;
    note = undefined;
  }
  const entry: BoardEntry = { quarter: q, from: b.confidence, to, lines, stage, was: b.stage, ...(note ? { note } : {}), ...(test ? { test } : {}) };
  const probations = (b.probations ?? 0) + (stage === 'probation' && b.stage !== 'probation' ? 1 : 0);
  return { confidence: to, stage, goals, ...(probations ? { probations } : {}), ...(probation ? { probation } : {}), log: [...b.log, entry].slice(-12), ...(stage === 'fired' ? { firedAt: q } : {}) };
}

/** The goal furthest behind: what probation is about. */
function worstGoal(s: Session, goals: Goal[]): GoalId {
  return [...goalRows(s, goals)].sort((a, b) => a.points - b.points)[0]?.goal.id ?? 'eps';
}

const BLAME: Partial<Record<string, string>> = {
  [GOAL_LABEL.sales]: 'sales growth is behind the goal',
  [GOAL_LABEL.margin]: 'margins are behind the goal',
  [GOAL_LABEL.eps]: 'earnings are behind the goal',
  [GOAL_LABEL.debt]: 'debt is over the limit we agreed',
  [GOAL_LABEL.cash]: 'cash is short of the goal',
  'What your choices added': 'your own choices add too little',
  'Your choices changed little': 'your own choices add too little',
  'What your choices cost': 'your own choices cost the company value',
  'Your stock': 'the stock trails your rivals’',
  'Missed the Street again': 'you keep missing the Street',
  'Missed your full-year guide': 'you missed your full-year guide',
  'You cut your guide': 'you cut your guide',
  'The bid you turned down': 'the stock is below the bid you refused',
};
/** The two heaviest reasons, in words. */
function blame(lines: BoardNote[]): string {
  const bad = lines.filter((l) => l.points < 0 && BLAME[l.label]).sort((a, b) => a.points - b.points).slice(0, 2);
  return bad.map((l) => BLAME[l.label]!).join(', and ');
}

/** The one reason that moved the board most, for the briefing. */
export function boardCause(e: BoardEntry): string | null {
  const up = e.to >= e.from;
  const main = [...e.lines].filter((l) => (up ? l.points > 0 : l.points < 0)).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  return main ? `${up ? 'Mostly' : 'Mainly'} ${main.label.charAt(0).toLowerCase() + main.label.slice(1)}: ${main.text}.` : null;
}

/** The quarter's change and its biggest reason, as one plain sentence. */
export function boardStory(e: BoardEntry): string {
  const d = e.to - e.from;
  const dir = d >= 0 ? 1 : -1;
  const main = e.lines.filter((l) => dir * l.points > 0).sort((a, b) => dir * (b.points - a.points))[0];
  const head = d === 0 ? `Confidence stayed at ${e.to}` : `Confidence ${d > 0 ? 'rose' : 'fell'} ${Math.abs(d)} to ${e.to}`;
  if (!main) return `${head}.`;
  if (main.why && d) return `${head}, mainly because ${main.why}.`;
  const reason = main.why ?? `${main.label.charAt(0).toLowerCase() + main.label.slice(1)}. ${main.text}`;
  return `${head}. What ${d < 0 ? 'hurt' : 'helped'} most: ${reason}.`;
}
