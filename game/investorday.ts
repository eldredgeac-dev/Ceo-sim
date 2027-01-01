/**
 * Investor Day (design doc §10): in Year 2 Q1, and every three years after, you tell the Street where
 * the company will be in three years. It pays for the targets it believes at once, tracks them, and at
 * the end each one you hit earns a lasting premium, each one you miss costs you.
 *
 * The three levels are what companies like this one usually manage, not a forecast of yours: whether
 * your plan gets there is the CFO's read, and the reason to pick one measure over another.
 */
import { open } from './size';
import { freeCash, restatedEps, ttmEbitda } from '../engine/metrics';
import type { CompanyState, PeriodPoint, QuarterRecord } from '../engine/types';
import { operatingProfit } from '../engine/bridge';
import { pointsSoFar } from './restated';
import { zeroShocks } from '../engine/macro';
import { firstName, hasTrait, normalOf, uniformOf, seat, type Role } from './execs';
import { leanOf, skillOf } from './forecasts';
import { dollars, multiple, pct } from './format';
import { phi } from './odds';
import { withOrders } from './initiatives';
import { lengthOf } from './length';
import { COMPANY, forecast, type Session } from './session';

export type DayMetric = 'revenue' | 'margin' | 'eps' | 'leverage' | 'fcf' | 'roic';
export type DayLevel = 'conservative' | 'base' | 'stretch';
export const DAY_METRICS: DayMetric[] = ['revenue', 'margin', 'eps', 'leverage', 'fcf', 'roic'];
export const DAY_LEVELS: DayLevel[] = ['conservative', 'base', 'stretch'];
export const LEVEL_LABEL: Record<DayLevel, string> = { conservative: 'Conservative', base: 'Base', stretch: 'Stretch' };
export const MAX_TARGETS = 3;

/** One target as announced. */
export interface DayPick {
  metric: DayMetric;
  level: DayLevel;
  /** Where you say you will be in three years. */
  aim: number;
  /** What you are judged on: the aim, or the way there if your tenure ends first. */
  goal: number;
}
export interface DayTarget extends DayPick {
  /** Turns of EV/EBITDA the Street added when you announced it. */
  turns: number;
}
export interface InvestorDay {
  quarter: number;
  /** The last quarter that counts: judged with its results. */
  due: number;
  /** Share of the usual reward and penalty at stake (a third when you are judged a year in). */
  stake: number;
  /** Each measure when you announced (last four quarters). */
  start: Record<DayMetric, number>;
  targets: DayTarget[];
  resetAt?: number;
}
export interface DayResult {
  quarter: number;
  held: number;
  targets: (DayTarget & { actual: number; hit: boolean })[];
  /** Turns gained or lost, and the change in credibility. */
  turns: number;
  credibility: number;
}
/** Everything the game remembers about Investor Days. */
export interface DayBook {
  now: InvestorDay | null;
  /** Lasting turns from targets hit and missed. */
  earned: number;
  results: DayResult[];
}
export const emptyDayBook = (): DayBook => ({ now: null, earned: 0, results: [] });

export const FIRST_DAY = 4;
export const DAY_QUARTERS = 12;
/** The Street's trust at which the announcement is worth its listed turns. */
const FULL_TRUST = 0.6;
/** What each level is worth: on the day, when hit (on top, for good), and when missed (the day's turns go too). */
export const STAKES: Record<DayLevel, { announce: number; hit: number; miss: number; trust: number; distrust: number }> = {
  conservative: { announce: 0.02, hit: 0.03, miss: 0.2, trust: 0.01, distrust: 0.05 },
  base: { announce: 0.1, hit: 0.25, miss: 0.4, trust: 0.04, distrust: 0.06 },
  stretch: { announce: 0.2, hit: 0.4, miss: 0.75, trust: 0.06, distrust: 0.09 },
};
/** A reset: what it costs in credibility, and the share of the announcement the Street still pays for. */
export const RESET_COST = 0.1;
export const RESET_WORTH = 0.5;
/** Quarters an activist is likelier to turn up after a missed target. */
export const ACTIVIST_QUARTERS = 6;

interface MetricDef {
  label: string;
  /** Three-year change at each level: a rate a year for growth measures, a difference for the rest. */
  steps: Record<DayLevel, number>;
  /** Growth measures compound; the rest are levels. */
  growth?: boolean;
  /** Lower is better. */
  low?: boolean;
  round: number;
  /** The CFO's model: usual drift, how much of the plan comes through, what each program adds, and the error (three years). */
  model: { drift: number; plan: number; program: number; sd: number };
  about: string;
}
/**
 * Steps and models are measured on bot games from Year 2 to Year 4 (careful play and autopilot, 240
 * games): what companies in this game reach, and how far a plan made in Year 2 lands from the result.
 */
export const DAY: Record<DayMetric, MetricDef> = {
  revenue: { label: 'Revenue growth', steps: { conservative: 0, base: 0.02, stretch: 0.045 }, growth: true, round: 0.005, model: { drift: -0.014, plan: 0.68, program: 0, sd: 0.051 }, about: 'a year on average, deals included' },
  margin: { label: 'Operating margin', steps: { conservative: 0.01, base: 0.035, stretch: 0.065 }, round: 0.005, model: { drift: 0.015, plan: 0.72, program: 0.012, sd: 0.037 }, about: 'before one-time charges' },
  eps: { label: 'Adjusted EPS', steps: { conservative: 0.03, base: 0.09, stretch: 0.16 }, growth: true, round: 0.05, model: { drift: 0.038, plan: 0.6, program: 0.025, sd: 0.117 }, about: 'over four quarters' },
  leverage: { label: 'Net debt / EBITDA', steps: { conservative: 0.1, base: -0.25, stretch: -0.6 }, low: true, round: 0.1, model: { drift: 0.66, plan: 0.74, program: -0.158, sd: 0.39 }, about: 'or lower' },
  fcf: { label: 'Cash conversion', steps: { conservative: -0.12, base: 0.05, stretch: 0.22 }, round: 0.05, model: { drift: 0.015, plan: 0.92, program: 0.028, sd: 0.22 }, about: 'free cash flow over adjusted net income' },
  roic: { label: 'ROIC', steps: { conservative: 0.005, base: 0.025, stretch: 0.055 }, round: 0.005, model: { drift: 0.012, plan: 0.79, program: 0.01, sd: 0.053 }, about: 'after-tax return on debt and equity' },
};
/** Cash conversion swings with working capital, so its level starts from halfway to what is normal. */
const NORMAL_FCF = 0.92;

const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);
/** The six measures over a year of results. */
export function readMetrics(year: QuarterRecord[]): Record<DayMetric, number> {
  const last = year.at(-1)!;
  const b = last.balance;
  const revenue = sum(year, (r) => r.income.revenue);
  const op = sum(year, (r) => r.income.ebit + r.income.restructuring + r.income.specialCharges + r.income.impairment);
  const earned = sum(year, (r) => r.income.adjustedEps * r.income.avgShares);
  return {
    revenue,
    margin: op / Math.max(1, revenue),
    eps: sum(year, (r) => r.income.adjustedEps),
    leverage: last.netDebtToEbitda,
    fcf: sum(year, freeCash) / Math.max(1, earned),
    roic: (op * (1 - COMPANY.taxRate)) / Math.max(1, b.debt + b.totalEquity - b.cash),
  };
}
/** The same over the last year, with businesses bought or sold since counted as if they always (or never) were part of it. */
export function metricsNow(s: Session): Record<DayMetric, number> {
  const m = readMetrics(s.records.slice(-4));
  const raw = s.records.slice(-4).map((r) => r.point);
  const like = pointsSoFar(s).slice(-4);
  if (like.every((p, i) => p === raw[i])) return m;
  const moved = (f: (p: PeriodPoint) => number) => like.reduce((a, p) => a + f(p), 0) - raw.reduce((a, p) => a + f(p), 0);
  const revenue = m.revenue + moved((p) => p.revenue);
  const op = m.margin * m.revenue + moved(operatingProfit);
  return { ...m, revenue, margin: op / Math.max(1, revenue), eps: m.eps + moved((p) => p.adjustedEps), roic: (m.roic * op) / Math.max(1, m.margin * m.revenue) };
}

/**
 * A deal or an exit changes what your targets describe, so the Street restates them: growth, margin, EPS
 * and ROIC move by what the business bought or sold does to the last year's numbers. Debt is your own
 * choice, so the leverage target stands. A change late in the last year only counts for the quarters left.
 */
export function restateDay(b: DayBook, before: CompanyState, after: CompanyState, quarter: number): DayBook {
  const d = b.now;
  if (!d || before === after) return b;
  const read = (s: CompanyState) => {
    const t = s.trailing.slice(-4);
    const revenue = t.reduce((a, x) => a + x.revenue, 0);
    const op = t.reduce((a, x) => a + x.adjEbitda, 0) - 0.1 * s.balance.ppe;
    return { revenue, margin: op / Math.max(1, revenue), eps: restatedEps(s), roic: (op * (1 - COMPANY.taxRate)) / Math.max(1, s.balance.debt + s.balance.totalEquity - s.balance.cash) };
  };
  const [x, y] = [read(before), read(after)];
  const k = Math.min(1, (d.due - quarter + 1) / 4);
  const move = (m: DayMetric, v: number) => {
    if (m === 'leverage' || m === 'fcf') return v;
    return DAY[m].growth ? v * (1 + k * (y[m] / Math.max(0.01, x[m]) - 1)) : v + k * (y[m] - x[m]);
  };
  const start = Object.fromEntries(DAY_METRICS.map((m) => [m, move(m, d.start[m])])) as Record<DayMetric, number>;
  return { ...b, now: { ...d, start, targets: d.targets.map((t) => ({ ...t, aim: move(t.metric, t.aim), goal: move(t.metric, t.goal) })) } };
}

// ------------------------------------------------------------------ the calendar

export const isDayQuarter = (q: number, from = FIRST_DAY) => q >= from && (q - from) % DAY_QUARTERS === 0;
/** Your first Investor Day in this job: a year in, or later if you held one shortly before you changed jobs. */
export const dayFrom = (s: Pick<Session, 'start'>) => s.start?.dayFrom ?? FIRST_DAY;
/** Quarters you must have between two Investor Days, whoever you work for. */
export const DAY_GAP = 8;
/** Holding an Investor Day this quarter. */
export const dayOpen = (s: Session) => s.phase === 'briefing' && isDayQuarter(s.quarter, dayFrom(s)) && open(s, 'coverage');
/** Midway through, the targets can be reset once. */
export const resetFrom = (d: InvestorDay) => d.quarter + 4;
export const resetUntil = (d: InvestorDay) => d.due - 4;
export const canReset = (s: Session) => {
  const d = s.day.now;
  return s.phase === 'briefing' && !!d && d.resetAt === undefined && s.quarter >= resetFrom(d) && s.quarter <= resetUntil(d);
};
const dueOf = (q: number, length: number) => Math.min(q + DAY_QUARTERS, length) - 1;
const dueNow = (s: Session) => (isDayQuarter(s.quarter, dayFrom(s)) ? dueOf(s.quarter, lengthOf(s)) : s.day.now!.due);

// ------------------------------------------------------------------ the levels and the odds

const snap = (x: number, step: number) => Math.round(x / step) * step;

/** A target at a level, set now. On a reset the end date stays, so there is less time to get there. */
export function pickAt(s: Session, metric: DayMetric, level: DayLevel): DayPick {
  const d = DAY[metric];
  const now = metricsNow(s)[metric];
  const due = dueNow(s);
  const left = due - s.quarter + 1;
  const years = (isDayQuarter(s.quarter, dayFrom(s)) ? DAY_QUARTERS : left) / 4;
  const from = metric === 'fcf' ? 0.5 * (now + NORMAL_FCF) : now;
  const step = d.steps[level];
  let aim: number;
  if (metric === 'revenue') aim = now * Math.pow(1 + step, years);
  else if (d.growth) aim = snap(Math.max(0.2, now) * Math.pow(1 + step, years), d.round);
  else aim = snap(from + (step * years) / 3, d.round);
  // Nobody promises less debt than none.
  if (metric === 'leverage') aim = Math.max(0, aim);
  const share = Math.min(1, left / (4 * years));
  const goal = share >= 1 ? aim : d.growth ? Math.max(0.2, now) * Math.pow(aim / Math.max(0.2, now), share) : now + (aim - now) * share;
  return { metric, level, aim, goal };
}

/** Measures that mean something for this company today. */
export function dayMetrics(s: Session): DayMetric[] {
  const now = metricsNow(s);
  return DAY_METRICS.filter((m) => {
    // With next to no debt, or more cash than debt, there is none left to promise away.
    if (m === 'leverage') return now.leverage + DAY.leverage.steps.base > -1e-9;
    // Against tiny or no earnings, or next to no capital, these run to thousands of percent.
    if (m === 'fcf') return now.fcf > -0.5 && now.fcf < 2.5;
    if (m === 'roic') return now.roic < 1;
    return true;
  });
}
/** Why a measure isn't on offer, in words. */
export const NOT_OFFERED: Partial<Record<DayMetric, string>> = { leverage: 'You have little or no net debt, so there is no debt target to set.', fcf: 'Earnings are too small today to measure cash against them.', roic: 'You have too little capital in the business today to measure returns on it.' };

const PATHS = 8;
const paths = new WeakMap<object, Map<string, Record<DayMetric, number>[]>>();
/**
 * Where the plan as it stands leads, quarter by quarter: programs under way (at the payoff they usually
 * reach), budgets and postures as set, averaged over ways the economy could turn. No surprises.
 */
function outlook(s: Session): Record<DayMetric, number>[] {
  const programs = withOrders(s).map((a) => (a.status === 'running' ? { ...a, roll: 1, luck: 0.85 } : a));
  const key = JSON.stringify([s.orders, s.postures, s.plan, s.capital, s.capitalCheck]);
  let by = paths.get(s.state);
  if (!by) paths.set(s.state, (by = new Map()));
  const hit = by.get(key);
  if (hit) return hit;
  const runs = Array.from({ length: PATHS }, (_, i) => {
    const rows = s.records.slice(-3);
    const out: Record<DayMetric, number>[] = [];
    forecast(s, [], {
      programs,
      world: (q) => ({ ...zeroShocks(s.state.units.length), regimeDraw: uniformOf(`cycle|${i}|${q}`) }),
      each: (r) => {
        rows.push(r);
        out.push(readMetrics(rows.slice(-4)));
      },
    });
    return out;
  });
  const mean = runs[0]!.map((_, q) => Object.fromEntries(DAY_METRICS.map((m) => [m, runs.reduce((a, r) => a + r[q]![m], 0) / PATHS])) as Record<DayMetric, number>);
  by.set(key, mean);
  return mean;
}

/** How comfortably the plan clears a target, in standard errors (0 = even odds). */
export function clearance(s: Session, t: Pick<DayPick, 'metric' | 'goal'>, due: number): number {
  const d = DAY[t.metric];
  const now = metricsNow(s)[t.metric];
  const left = Math.max(1, Math.min(DAY_QUARTERS, due - s.quarter + 1));
  const plan = outlook(s)[left - 1]![t.metric];
  const running = withOrders(s).filter((a) => a.status === 'running').length;
  const span = left / DAY_QUARTERS;
  // With under a year to go, part of the four quarters is already in.
  const known = Math.min(1, left / 4);
  const sd = d.model.sd * Math.sqrt(span * known);
  const tilt = (d.model.drift + d.model.program * running) * span;
  const up = d.growth ? Math.log(t.goal / Math.max(0.2, now)) / 3 : t.goal - now;
  const mid = d.model.plan * (d.growth ? Math.log(Math.max(0.05, plan) / Math.max(0.2, now)) / 3 : plan - now) + tilt;
  return ((mid - up) / sd) * (d.low ? -1 : 1);
}

export interface CfoOdds {
  odds: number;
  name: string;
}
/** The CFO's odds of hitting a target: better CFOs are closer to the truth, and some lean hopeful or careful. */
export function cfoOdds(s: Session, t: Pick<DayPick, 'metric' | 'goal'>, due = dueNow(s)): CfoOdds {
  const e = seat(s, 'cfo');
  let bias = 0;
  if (hasTrait(e, 'empireBuilder') || hasTrait(e, 'visionary') || hasTrait(e, 'streetDarling')) bias += 0.3;
  if (hasTrait(e, 'riskAverse')) bias -= 0.3;
  const off = 1.2 * skillOf(e) * normalOf(`${s.seed}|day|${s.quarter}|${e.id}|${t.metric}`) + bias * leanOf(e);
  return { odds: Math.min(0.95, Math.max(0.05, phi(clearance(s, t, due) + off))), name: firstName(e) };
}

/** Targets from a chief executive who leaves in a year are worth half as much on the day. */
export const LATE_WORTH = 0.5;
/** What a point of credibility (0 to 1) is worth in turns, for weighing one target against another. */
const TRUST_TURNS = 2;
/** Turns the Street adds on the day, at the trust you have. */
export const announceTurns = (s: Session, level: DayLevel) => STAKES[level].announce * (dueNow(s) - s.quarter + 1 < 8 && isDayQuarter(s.quarter, dayFrom(s)) ? LATE_WORTH : 1) * Math.min(1.5, Math.max(0.3, s.state.street.credibility / FULL_TRUST)) * (isDayQuarter(s.quarter, dayFrom(s)) ? 1 : RESET_WORTH);
/** What a target is worth on the CFO's odds, in turns: the day's re-rating kept or lost, the bonus or the penalty. */
export function worth(s: Session, level: DayLevel, odds: number): number {
  const k = STAKES[level];
  const stake = stakeOf(dueNow(s), isDayQuarter(s.quarter, dayFrom(s)) ? s.quarter : s.day.now!.quarter);
  return odds * (announceTurns(s, level) + stake * (k.hit + TRUST_TURNS * k.trust)) - (1 - odds) * stake * (k.miss + TRUST_TURNS * k.distrust);
}
const stakeOf = (due: number, held: number) => (due - held + 1) / DAY_QUARTERS;

export const stakeNow = (s: Session) => stakeOf(dueNow(s), isDayQuarter(s.quarter, dayFrom(s)) ? s.quarter : s.day.now!.quarter);
/** Years a new target's aim runs over. */
export const yearsLeft = (s: Session) => (isDayQuarter(s.quarter, dayFrom(s)) ? DAY_QUARTERS : dueNow(s) - s.quarter + 1) / 4;
/** What a change in the multiple does to the stock. */
export const turnsToReturn = (s: Session, turns: number) => (turns * Math.max(0, ttmEbitda(s.state)) * Math.exp(s.state.street.marketFactor)) / s.state.sharesOutstanding / s.state.street.price;

// ------------------------------------------------------------------ setting and settling

/** Set (or change) this quarter's targets. */
export function setDayPicks(s: Session, picks: { metric: DayMetric; level: DayLevel }[]): Session {
  if (!dayOpen(s) && !canReset(s)) return s;
  const seen = new Set<DayMetric>();
  const on = new Set(dayMetrics(s));
  const ok = picks.filter((p) => on.has(p.metric) && !seen.has(p.metric) && seen.add(p.metric)).slice(0, MAX_TARGETS);
  const { dayBy: _by, ...rest } = s;
  return { ...rest, dayPicks: ok.map((p) => pickAt(s, p.metric, p.level)) };
}

/** Nobody set targets: the CFO gives the Street one safe one. */
export function cfoPicks(s: Session): Session {
  if (!dayOpen(s) || s.dayPicks.length) return s;
  const best = dayMetrics(s).map((m) => pickAt(s, m, 'conservative')).map((p) => ({ p, odds: cfoOdds(s, p).odds })).sort((a, b) => b.odds - a.odds)[0]!;
  return { ...s, dayPicks: [best.p], dayBy: 'cfo' as Role };
}

/** The book with this quarter's announcement or reset in it, and what a reset costs in credibility. */
export function announce(s: Session): { day: DayBook; credibility: number } {
  const picks = s.dayPicks;
  const old = s.day.now;
  // Also when a replay takes the announcement back: there is nothing left to reset.
  if (!picks.length || (!isDayQuarter(s.quarter, dayFrom(s)) && !canReset(s))) return { day: s.day, credibility: 0 };
  const targets = picks.map((p) => ({ ...p, turns: announceTurns(s, p.level) }));
  if (isDayQuarter(s.quarter, dayFrom(s))) {
    const due = dueOf(s.quarter, lengthOf(s));
    return { day: { ...s.day, now: { quarter: s.quarter, due, stake: stakeOf(due, s.quarter), start: metricsNow(s), targets } }, credibility: 0 };
  }
  return { day: { ...s.day, now: { ...old!, targets, resetAt: s.quarter } }, credibility: -RESET_COST };
}

/** Turns on the multiple from Investor Days: targets still standing, and what past ones earned. */
export const dayTurns = (b: DayBook) => b.earned + (b.now?.targets.reduce((a, t) => a + t.turns, 0) ?? 0);

export const hits = (t: Pick<DayPick, 'metric' | 'goal'>, actual: number) => {
  // As reported: a target met to the rounding shown is met.
  const eps = t.metric === 'revenue' ? 0.0015 * t.goal : t.metric === 'eps' ? 0.005 : t.metric === 'leverage' ? 0.05 : t.metric === 'fcf' ? 0.005 : 0.0005;
  return DAY[t.metric].low ? actual <= t.goal + eps : actual >= t.goal - eps;
};

/** Judge the targets with the results of their last quarter. */
export function settle(b: DayBook, year: QuarterRecord[], quarter: number): DayBook {
  const d = b.now;
  if (!d || d.due !== quarter) return b;
  const actual = readMetrics(year);
  const targets = d.targets.map((t) => ({ ...t, actual: actual[t.metric], hit: hits(t, actual[t.metric]) }));
  const kept = targets.reduce((a, t) => a + (t.hit ? t.turns + d.stake * STAKES[t.level].hit : -d.stake * STAKES[t.level].miss), 0);
  const before = d.targets.reduce((a, t) => a + t.turns, 0);
  const credibility = targets.reduce((a, t) => a + d.stake * (t.hit ? STAKES[t.level].trust : -STAKES[t.level].distrust), 0);
  return { now: null, earned: b.earned + kept, results: [...b.results, { quarter, held: d.quarter, targets, turns: kept - before, credibility }] };
}

// ------------------------------------------------------------------ words

/** A measure's number as the Street quotes it. Revenue is quoted as growth from where it started. */
export function dayValue(metric: DayMetric, x: number, start: number, years: number): string {
  switch (metric) {
    case 'revenue':
      return `${pct(Math.pow(x / Math.max(1, start), 1 / Math.max(0.25, years)) - 1, 1)} a year`;
    case 'eps':
      return dollars(x);
    case 'leverage':
      return multiple(x);
    case 'fcf':
      return pct(x);
    default:
      return pct(x, 1);
  }
}
const goalSign = (m: DayMetric) => (DAY[m].low ? 'at most ' : '');
/** A target in a few words: "Operating margin 18.5%". */
export function goalText(p: DayPick, start: number, years: number, judged = false): string {
  return goalSign(p.metric) + dayValue(p.metric, judged ? p.goal : p.aim, start, years);
}

export type TrackTone = 'ahead' | 'close' | 'behind';
export interface TrackRow {
  metric: DayMetric;
  label: string;
  level: DayLevel;
  start: string;
  now: string;
  goal: string;
  odds: number;
  tone: TrackTone;
  status: string;
}
/** Where each standing target is, for the Company tab, the briefing and the Investor Day screen. */
export function track(s: Session): TrackRow[] {
  const d = s.day.now;
  if (!d || s.records.length < 4) return [];
  const now = metricsNow(s);
  const done = (s.quarter - d.quarter) / 4;
  const all = (d.due - d.quarter + 1) / 4;
  return d.targets.map((t) => {
    const { odds } = cfoOdds(s, t, d.due);
    const tone: TrackTone = odds >= 0.55 ? 'ahead' : odds >= 0.35 ? 'close' : 'behind';
    return {
      metric: t.metric,
      label: DAY[t.metric].label,
      level: t.level,
      start: t.metric === 'revenue' ? '' : dayValue(t.metric, d.start[t.metric], d.start[t.metric], 1),
      now: done <= 0 && t.metric === 'revenue' ? 'just set' : dayValue(t.metric, now[t.metric], d.start[t.metric], done),
      goal: goalText(t, d.start[t.metric], all, true),
      odds,
      tone,
      status: tone === 'ahead' ? 'On track' : tone === 'close' ? (t.metric !== 'revenue' && hits(t, now[t.metric]) ? 'Ahead, but may not last' : 'Could go either way') : 'Behind',
    };
  });
}

export const nextDay = (q: number, from = FIRST_DAY) => from + DAY_QUARTERS * Math.max(0, Math.ceil((q - from) / DAY_QUARTERS));
export const pickLabel = (picks: DayPick[]) => picks.map((p) => `${DAY[p.metric].label} (${LEVEL_LABEL[p.level].toLowerCase()})`).join(', ');
/** The result in a sentence, for the briefing. */
export function resultText(r: DayResult): string {
  const hit = r.targets.filter((t) => t.hit);
  const miss = r.targets.filter((t) => !t.hit);
  const names = (ts: typeof hit) => ts.map((t) => DAY[t.metric].label.replace(/^(?!EPS|ROIC)./, (c) => c.toLowerCase())).reduce((a, x, i, all) => a + (i === 0 ? '' : i === all.length - 1 ? ' and ' : ', ') + x, '');
  if (!miss.length) return `You hit ${hit.length === 1 ? 'your Investor Day target' : `all ${hit.length} Investor Day targets`}: ${names(hit)}. The Street pays more for your word.`;
  if (!hit.length) return `You missed ${miss.length === 1 ? 'your Investor Day target' : `all ${miss.length} Investor Day targets`}: ${names(miss)}. The multiple and your credibility take the hit, and activists take note.`;
  return `Investor Day targets: hit ${names(hit)}, missed ${names(miss)}. Activists take note of the miss.`;
}
