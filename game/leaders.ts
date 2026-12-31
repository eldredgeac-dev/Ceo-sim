/**
 * What leaders do to the people and programs under them, for executives, group presidents and the bench alike
 * (design doc §9.1). Skills and OVR are in skills.ts, growth in growth.ts.
 *   Job skills:  how good their forecasts, risk sight and autopilot calls are (forecasts.ts), and their area's results.
 *   Leadership:  their own people's morale and quitting, and the odds their programs pass the gate.
 *   Honesty:     a trait. Whether they tell you about trouble early or let you find out (surprises.ts).
 * Everything is measured from an ordinary leader at 60.
 */
import { clamp } from '../engine/metrics';
import { ROLES, fame, shownCraft, shownSkill, type Role, type Team, type Trait } from './execs';
import type { Year } from './growth';
import { RISK_SIGHT, confidenceAt } from './reads';
import type { Session } from './session';
import { JOB, JOBS, JOB_TITLE, jobOf, type Field, type Job, type SkillKey, type Skills } from './skills';

/** What an executive and a group president have in common. */
export interface Leader {
  id: string;
  name: string;
  /** Their seat, for an executive. */
  role?: Role;
  /** The job they are rated for, when it isn't the one they hold (the bench). */
  track?: Job;
  /** True skills, 0 to 100. You see them as ranges that narrow the longer they work for you. */
  skills: Skills;
  /** Where the first look put each skill, in units of its half-width (fixed per person). */
  seen: Skills;
  /** Half-width of the first look (points), set by the CHRO then. */
  assess: number;
  /** What they built their career in: it decides which jobs they can hold. */
  background: Field[];
  age: number;
  /** The OVR they could reach in a job that suits them, and how far off the first guess at it was. */
  potential: number;
  seenPotential: number;
  traits: Trait[];
  /** 0–100: falls when you overrule them, rises when you back them. Unhappy high performers get poached. */
  loyalty: number;
  /** The quarter they turned unhappy, while they still are. */
  sour?: number;
  /** Quarter they started in this job (negative: before your tenure). */
  since: number;
  /** Quarter you got to know them, if it was in an earlier job here. */
  known?: number;
  /** Quarter they were moved up into a bigger job. */
  stretchFrom?: number;
  /** Quarters you coached them this year. */
  coached?: number;
  /** How they changed in the last full year. */
  year?: Year;
  /** An acting exec covering a vacant seat. */
  interim?: boolean;
}

export const PAR = 60;
/** Morale points a leader's own people gain or lose for each point of leadership. */
export const LEAD_MORALE = 0.15;
/** How much less (or more) their people quit, for each point. */
export const LEAD_QUIT = 0.005;
/** How much the odds of failing a program's gate shrink or grow, for each point. */
export const LEAD_GATE = 0.01;
/** Gross margin a unit gains for each point of its president's leadership: happier plants. */
export const LEAD_MARGIN = 0.00004;

export const crewMorale = (leadership: number) => LEAD_MORALE * (leadership - PAR);
export const quitFactor = (leadership: number) => Math.exp(-LEAD_QUIT * (leadership - PAR));
export const gateFactor = (leadership: number) => clamp(1 - LEAD_GATE * (leadership - PAR), 0.6, 1.5);
/** Odds that a leader tells you about trouble before it hits. */
export const candor = (e: Pick<Leader, 'traits'>) => (e.traits.includes('straightShooter') ? 0.96 : e.traits.includes('spinsBadNews') ? 0.3 : 0.7);

/** The company's leadership, half from the six seats and half from the units' presidents. */
export function leadershipOf(t: Pick<Team, 'seats' | 'presidents'>): number {
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const top = mean(ROLES.map((r) => t.seats[r].skills.leadership));
  const units = Object.values(t.presidents ?? {}).map((p) => p.skills.leadership);
  return units.length ? (top + mean(units)) / 2 : top;
}

/** Who runs a program: the unit's president, or the executive it belongs to. */
export const programLeader = (t: Pick<Team, 'seats' | 'presidents'>, role: Role, unitId?: string): Leader => (unitId && t.presidents?.[unitId]) || t.seats[role];

const signed = (x: number, digits = 0) => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(digits)}`;

/** What they are like to work with, in a line under the OVR: how far their forecasts can be trusted, and whether they see trouble. */
export function knowHow(s: Pick<Session, 'quarter'>, e: Leader): string {
  const x = shownCraft(s, e).mid;
  const c = confidenceAt(x);
  return `${c === 'high' ? 'Tight' : c === 'medium' ? 'Fair' : 'Loose'} forecasts, ${x >= RISK_SIGHT ? 'sees hidden risks' : 'misses hidden risks'}`;
}

/** What each skill does in a job, for the part that isn't the same everywhere. */
const DOES: Partial<Record<Job, Partial<Record<SkillKey, string>>>> = {
  cfo: { finance: 'Closer EPS and debt forecasts, and better calls on money cards you leave to them.', legal: 'Helps on deals and what the company can carry.', operations: 'Knowing the plants keeps the numbers honest.' },
  coo: { operations: 'Better gross margin, closer cost forecasts and stronger programs in the plants.', commercial: 'Knows what customers will put up with.', finance: 'Knows what a program really costs.' },
  cto: { technology: 'More from each R&D dollar, better odds on new ventures and closer product forecasts.', operations: 'Gets products from the lab to the plant.' },
  cmo: { commercial: 'More sales, and closer forecasts on pricing, customers and markets.', technology: 'Can sell the products that are hard to explain.' },
  gc: { legal: 'Sees the hidden risks in deals and legal cards.', finance: 'Knows what a settlement is worth.' },
  chro: { people: 'Faster hiring, fewer people quitting, and a truer read of every candidate.', legal: 'Keeps you out of court with your own people.' },
  president: { commercial: 'Moves the unit’s growth: 10 points are worth about 0.15 points a year.', operations: 'Moves the unit’s gross margin: 10 points are worth about 0.1 points.', finance: 'Helps them forecast their own sales.' },
};

/** A skill for this person in this job: how much it counts, and what it does. */
export function skillEffect(s: Pick<Session, 'quarter'>, e: Leader, k: SkillKey): { counts: number; long: string } {
  const job = jobOf(e);
  const counts = k === 'leadership' ? JOB[job].lead : (JOB[job].craft[k] ?? 0) * (1 - JOB[job].lead);
  if (k === 'leadership') {
    const x = shownSkill(s, e, k).mid;
    const [m, q, g] = [crewMorale(x), quitFactor(x) - 1, gateFactor(x) - 1];
    const who = e.interim ? 'They' : e.name.split(' ')[0]!;
    return {
      counts,
      long: `Moves the people under them. ${Math.abs(m) < 0.5 ? `${who}’s team feels about like any other.` : `${who}’s team has morale ${m < 0 ? '−' : '+'}${Math.abs(m).toFixed(0)} against an ordinary boss, and quits ${Math.abs(100 * q).toFixed(0)}% ${q < 0 ? 'less' : 'more'}.`} Programs they run are ${Math.abs(g) < 0.03 ? 'about as likely as usual' : `${Math.abs(100 * g).toFixed(0)}% ${g < 0 ? 'less' : 'more'} likely`} to fail at their big test. People on the bench under a strong leader learn faster.`,
    };
  }
  return { counts, long: DOES[job]?.[k] ?? `Doesn’t count as ${job === 'president' ? 'a group president' : job === 'gc' ? 'General Counsel' : JOB_TITLE[job]}. It would in ${JOBS.filter((j) => JOB[j].needs.includes(k as Field)).map((j) => (j === 'president' ? 'a group president’s job' : `the ${JOB_TITLE[j]} job`)).join(' or ')}.` };
}

/** The stock's move when a group president goes: small, and larger for a name investors know. */
export const presidentExit = (p: Leader) => -0.006 * (0.5 + fame(p) / 100);

/** What a leader's record says about their honesty so far: trouble they told you about, and trouble that came out later. */
export function candorRecord(s: Pick<Session, 'history' | 'team' | 'quarter'>, id: string): { told: number; hid: number } {
  return {
    told: s.history.reduce((a, h) => a + h.cards.filter((c) => c.teller === id).length, 0),
    hid: (s.team.hidden ?? []).filter((x) => x.id === id && x.out <= s.quarter).length,
  };
}
