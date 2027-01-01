/**
 * How leaders change (design doc §9.2): once a year, after the fourth quarter. The young close part of the
 * gap to their potential, faster with good results, your coaching and a job that stretches them. From the
 * mid-fifties they level off, then slip. Deterministic: every draw comes from the seed.
 */
import { organicGrowth } from '../engine/bridge';
import { pointsNow } from '../engine/restate';
import { clamp, mean } from '../engine/metrics';
import type { CompanyState, PeriodPoint } from '../engine/types';
import type { Leader } from './leaders';
import type { RivalState } from './rivals';
import { jobOf, ovrIn, shift, type Job } from './skills';

/** People you can coach at one time. Your hours are what is scarce. */
export const COACH_SLOTS = 2;
/** What a coaching year costs, all in ($M). */
export const COACH_COST = 1;
/** Faster growth with a full year of coaching, and in the first two years of a bigger job. */
export const COACH_BOOST = 1.5;
export const STRETCH_BOOST = 0.5;
export const STRETCH_QUARTERS = 8;
/** Nobody learns a job overnight: the most OVR anyone gains in a year, on their own and with a full year of your coaching. */
export const MAX_YEAR = 6;
export const MAX_COACHED = 10;
/** The reason shown when weak results held someone back. */
export const SLOWED = 'held back by results behind the rivals';

/** Share of the gap to their potential someone closes in an ordinary year, and what age takes back. */
export function pace(age: number): { grow: number; fade: number } {
  const grow = age < 40 ? 0.24 : age < 46 ? 0.2 : age < 51 ? 0.14 : age < 55 ? 0.05 : 0;
  return { grow, fade: age < 57 ? 0 : age < 61 ? 0.6 : 1.3 };
}
/** Where they are in a career, in a few words. */
export const stageOf = (age: number): { label: string; tone: 'good' | 'neutral' | 'bad' } =>
  age < 46 ? { label: 'Still growing', tone: 'good' } : age < 55 ? { label: 'Growing slowly', tone: 'neutral' } : age < 57 ? { label: 'At their peak', tone: 'neutral' } : { label: 'Past their peak', tone: 'bad' };

export interface Year {
  /** The quarter it was measured after. */
  quarter: number;
  from: number;
  to: number;
  why: string[];
  /** Points of it that came from your coaching. */
  coach?: number;
}

const at = (p: PeriodPoint, unitId?: string) => (unitId ? p.units.find((u) => u.id === unitId) : undefined);
/** A year's growth of the company, or of one unit's sales. */
function grew(state: CompanyState, unitId?: string): number | null {
  const ps = pointsNow(state);
  const [now, ago] = [ps.slice(-4), ps.slice(-8, -4)];
  if (now.length < 4 || ago.length < 4) return null;
  if (!unitId) return mean(now.map((p, i) => organicGrowth(ago[i]!, p).organic));
  const sum = (xs: PeriodPoint[]) => xs.reduce((a, p) => a + (at(p, unitId)?.revenue ?? 0), 0);
  return sum(ago) > 0 ? sum(now) / sum(ago) - 1 : null;
}

/** How the year went where they work, from −1 (far behind the rivals) to +1 (far ahead). */
export function resultsFor(state: CompanyState, rivals: RivalState[], unitId?: string): number {
  const mine = grew(state, unitId);
  const theirs = rivals.map((r) => grew(r.state, unitId)).filter((x): x is number => x !== null);
  if (mine === null || !theirs.length) return 0;
  const ahead = (mine - mean(theirs)) / 0.05;
  // A company with no valid sales growth taught nobody anything: NaN here would spoil every skill for good.
  return Number.isFinite(ahead) ? clamp(ahead, -1, 1) : 0;
}

export interface Growing {
  /** −1 to 1. */
  results: number;
  /** Quarters coached this year. */
  coached: number;
  /** In the first two years of a bigger job. */
  stretch: boolean;
  /** Their boss's leadership (the bench). */
  mentor?: number;
}

/** A year of growth or decline, in points of OVR, and why. */
export function yearOf(e: Pick<Leader, 'skills' | 'age' | 'potential'>, job: Job, g: Growing, luck: number): { points: number; coach: number; why: string[] } {
  const now = ovrIn(e, job);
  const { grow, fade } = pace(e.age);
  const gap = Math.max(0, e.potential - now);
  const why: string[] = [];
  let k = 1;
  k *= 1 + 0.4 * g.results;
  if (g.stretch) k *= 1 + STRETCH_BOOST;
  if (g.mentor !== undefined) k *= clamp(1 + (g.mentor - 60) / 80, 0.7, 1.4);
  const step = gap * grow * k * clamp(1 + 0.25 * luck, 0.4, 1.6);
  const alone = Math.min(gap, MAX_YEAR, step);
  const up = g.coached ? Math.min(gap, MAX_YEAR + ((MAX_COACHED - MAX_YEAR) * g.coached) / 4, step * (1 + (COACH_BOOST * g.coached) / 4)) : alone;
  if (up >= 0.5 && g.coached) why.push('your coaching');
  if (up >= 0.5 && g.stretch) why.push('a job that stretches them');
  if (up >= 0.5 && g.mentor !== undefined && g.mentor >= 70) why.push('a boss who teaches');
  if (up >= 0.5 && g.results > 0.25) why.push('results ahead of the rivals');
  if (up >= 0.5 && !why.length) why.push(gap >= 20 ? 'still far from their potential' : 'another year of experience');
  if (up >= 0.5 && g.results < -0.25) why.push(SLOWED);
  // Coaching keeps the old hands sharp, a little.
  const down = fade * (g.coached ? 1 - 0.1 * g.coached : 1);
  if (down) why.push('age');
  else if (up < 0.5) why.push(gap < 3 ? 'near their ceiling' : 'too settled to change much');
  return { points: up - down, coach: up - alone, why };
}

/** The same person a year on. */
export function aged<T extends Leader>(e: T, g: Omit<Growing, 'coached'>, quarter: number, luck: number): T {
  const job = jobOf(e);
  const { points, coach, why } = yearOf(e, job, { ...g, coached: e.coached ?? 0 }, luck);
  const skills = shift(e.skills, job, points);
  const { coached: _spent, ...rest } = e as T & { coached?: number };
  return { ...rest, skills, age: e.age + 1, year: { quarter, from: ovrIn(e, job), to: ovrIn({ skills }, job), why, ...(coach ? { coach } : {}) } } as unknown as T;
}
