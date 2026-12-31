/**
 * What a leader is good at (design doc §9): seven skills, and one overall rating (OVR) for the job they
 * are in. The same person rates differently in each job, and some jobs need a background they don't have.
 * Pure: it knows nothing about the team or the game around it.
 */
import { clamp } from '../engine/metrics';
import type { Rng } from '../engine/rng';

export type SkillKey = 'finance' | 'operations' | 'technology' | 'commercial' | 'people' | 'legal' | 'leadership';
export type Skills = Record<SkillKey, number>;
export type Field = Exclude<SkillKey, 'leadership'>;
export const FIELDS: Field[] = ['finance', 'operations', 'technology', 'commercial', 'people', 'legal'];
export const SKILL_KEYS: SkillKey[] = [...FIELDS, 'leadership'];
export const SKILL_LABEL: Record<SkillKey, string> = { finance: 'Finance', operations: 'Operations', technology: 'Technology', commercial: 'Commercial', people: 'People', legal: 'Legal and deals', leadership: 'Leadership' };

/** Who a rating is about. */
interface Rated {
  role?: string | undefined;
  track?: Job | undefined;
}

/** The six top seats, and running a business. */
export type Job = 'cfo' | 'coo' | 'cto' | 'cmo' | 'gc' | 'chro' | 'president';
export const JOBS: Job[] = ['cfo', 'coo', 'cto', 'cmo', 'gc', 'chro', 'president'];
export const JOB_TITLE: Record<Job, string> = { cfo: 'CFO', coo: 'COO', cto: 'CTO', cmo: 'CMO', gc: 'General Counsel', chro: 'CHRO', president: 'Group president' };

/** What each job is made of: the craft (its skills, adding to 1), the share of OVR that is leadership, and the backgrounds it takes (any one will do). */
export const JOB: Record<Job, { craft: Partial<Record<Field, number>>; lead: number; needs: Field[] }> = {
  cfo: { craft: { finance: 0.8, legal: 0.12, operations: 0.08 }, lead: 0.2, needs: ['finance'] },
  coo: { craft: { operations: 0.7, commercial: 0.15, finance: 0.15 }, lead: 0.3, needs: ['operations', 'commercial'] },
  cto: { craft: { technology: 0.85, operations: 0.15 }, lead: 0.2, needs: ['technology'] },
  cmo: { craft: { commercial: 0.85, technology: 0.15 }, lead: 0.2, needs: ['commercial'] },
  gc: { craft: { legal: 0.9, finance: 0.1 }, lead: 0.15, needs: ['legal'] },
  chro: { craft: { people: 0.85, legal: 0.15 }, lead: 0.3, needs: ['people'] },
  president: { craft: { commercial: 0.45, operations: 0.45, finance: 0.1 }, lead: 0.25, needs: ['operations', 'commercial'] },
};
export const keyField = (job: Job): Field => (Object.entries(JOB[job].craft) as [Field, number][]).sort((a, b) => b[1] - a[1])[0]![0];

const weigh = (skills: Skills, job: Job) => (Object.entries(JOB[job].craft) as [Field, number][]).reduce((a, [k, w]) => a + w * skills[k], 0);
/** How well they know the job itself, leadership aside: what their forecasts, risk sight and results rest on. */
export const craftIn = (e: { skills: Skills }, job: Job): number => weigh(e.skills, job);
/** The one number: craft and leadership, for this job. */
export const ovrIn = (e: { skills: Skills }, job: Job): number => (1 - JOB[job].lead) * weigh(e.skills, job) + JOB[job].lead * e.skills.leadership;

/** The job someone is rated for: the one they are groomed for, their seat, or running a unit. */
export const jobOf = (e: Rated): Job => e.track ?? (e.role as Job | undefined) ?? 'president';
export const craft = (e: { skills: Skills } & Rated): number => craftIn(e, jobOf(e));
export const ovr = (e: { skills: Skills } & Rated): number => ovrIn(e, jobOf(e));

// ------------------------------------------------------------------ position fit

const CAME_UP: Record<Field, string> = { finance: 'finance', operations: 'operations', technology: 'technology', commercial: 'sales', people: 'HR', legal: 'law' };
/** "operations and sales" */
export const cameUp = (bg: Field[]) => bg.map((f) => CAME_UP[f]).join(' and ');

/** Why a job is closed to them, or null if they could do it. A background is on the résumé, so there is nothing to guess. */
export function blocked(e: { background: Field[] }, job: Job): string | null {
  if (JOB[job].needs.some((f) => e.background.includes(f))) return null;
  return `Needs a ${JOB[job].needs.map((f) => CAME_UP[f]).join(' or ')} background. Theirs is ${cameUp(e.background)}.`;
}

// ------------------------------------------------------------------ making people

/** Skills that give about this much craft in a job, with weak ones outside it. */
export function skillsFor(rng: Rng, job: Job, target: number, leadership: number, background: Field[]): Skills {
  const out = { leadership: Math.round(clamp(leadership, 15, 97)) } as Skills;
  for (const f of FIELDS) out[f] = Math.round(clamp(33 + 8 * rng.normal(), 12, 58));
  const parts = Object.entries(JOB[job].craft) as [Field, number][];
  const main = parts.filter(([f]) => JOB[job].needs.includes(f));
  // A side skill of the job is ordinary for their level; a real second background is close to it.
  for (const [f] of parts) if (!main.some(([m]) => m === f)) out[f] = Math.round(clamp((background.includes(f) ? target - 6 : 0.7 * target + 2) + 5 * rng.normal(), 12, 95));
  for (const f of background) if (!parts.some(([p]) => p === f)) out[f] = Math.round(clamp(target - 8 + 5 * rng.normal(), 40, 92));
  // Two ways up (a president, a COO): stronger where they came from.
  const own = main.filter(([f]) => background.includes(f));
  const other = main.filter(([f]) => !background.includes(f));
  if (own.length) for (const [f] of other) out[f] = Math.round(clamp(target - 14 + 4 * rng.normal(), 12, 90));
  const set = own.length ? own : main;
  const rest = parts.filter(([f]) => !set.some(([m]) => m === f)).reduce((a, [f, w]) => a + w * out[f], 0);
  const each = (target - rest) / set.reduce((a, [, w]) => a + w, 0);
  for (const [f] of set) out[f] = Math.round(clamp(each, 12, 98));
  return out;
}

/** The same person lifted (or worn down) in what a job asks of them. */
export function shift(skills: Skills, job: Job, points: number): Skills {
  const out = { ...skills };
  for (const f of Object.keys(JOB[job].craft) as Field[]) out[f] = clamp(out[f] + points, 10, 99);
  out.leadership = clamp(out.leadership + points, 10, 99);
  return out;
}

/** The same person at a set level in their job (tests, and preset teams). */
export function atCraft<T extends { skills: Skills } & Rated>(e: T, level: number, leadership = e.skills.leadership): T {
  const skills = { ...e.skills, leadership };
  for (const f of Object.keys(JOB[jobOf(e)].craft) as Field[]) skills[f] = level;
  return { ...e, skills };
}

// ------------------------------------------------------------------ potential

export type Grade = 'A' | 'B' | 'C' | 'D';
/** Potential is the OVR they could reach in a job that suits them. */
export const GRADES: { grade: Grade; from: number; text: string }[] = [
  { grade: 'A', from: 85, text: 'could be a star (85 or better)' },
  { grade: 'B', from: 75, text: 'could be very good (75 to 84)' },
  { grade: 'C', from: 65, text: 'could be solid (65 to 74)' },
  { grade: 'D', from: 0, text: 'is likely to stay below 65' },
];
/** The lowest grade when nothing fits: a number that isn't one (NaN) must not end a career. */
export const gradeOf = (potential: number): Grade => (GRADES.find((g) => potential >= g.from) ?? GRADES.at(-1)!).grade;
