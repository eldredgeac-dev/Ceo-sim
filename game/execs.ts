/**
 * The executive team (design doc §9, milestone M4). Six seats: CFO, COO, CTO, CMO, General Counsel
 * and CHRO. Each exec has seven skills and one overall rating for the seat (skills.ts), an age and a
 * potential (growth.ts), two traits and sometimes a third about honesty, a pay package and a loyalty score. You start with an inherited team of mixed quality and
 * can replace anyone from a hiring market of three candidates per opening; a hire joins the quarter
 * after you pick them. Firing costs severance and moves the stock (a CFO exit most).
 *
 * What the team does lives in three places: forecasts.ts (the information quality of every forecast
 * you see, recommendations, hidden risks, delegation), this module (hiring, pay, loyalty,
 * poaching, clashes, direct effects on the business) and workforce.ts (the effects land there).
 * Deterministic: every draw comes from the seed.
 */
import { levers } from './ceo';
import { money } from './format';
import { momentum, stockCandidates } from './stock';
import { Rng } from '../engine/rng';
import { clamp } from '../engine/metrics';
import { PEOPLE } from './people';
import { BENCH_ID, benchInsiders, type Prospect } from './bench';
import { COACH_COST } from './growth';
import { JOB, blocked, craft, craftIn, jobOf, ovr, ovrIn, skillsFor, type Field, type Job, type SkillKey, type Skills } from './skills';
import { HOLD_QUARTERS, asExec, insiders, namesOf, presidentOrders, presidentsCost, presidentsText, type Presidents } from './presidents';
import { LEAD_MORALE, PAR, leadershipOf, presidentExit, quitFactor, type Leader } from './leaders';
import { MATCH_RAISE, raidOutcome } from './raids';
import { rivalSpec } from './rivals';
import { shortOf } from './units';
import type { Session } from './session';

export type Role = 'cfo' | 'coo' | 'cto' | 'cmo' | 'gc' | 'chro';
export const ROLES: Role[] = ['cfo', 'coo', 'cto', 'cmo', 'gc', 'chro'];

export const ROLE_INFO: Record<Role, { title: string; long: string; area: string; pay: number; color: string }> = {
  cfo: { title: 'CFO', long: 'Chief Financial Officer', area: 'Finance and capital cards, EPS forecasts, deals', pay: 1.2, color: '#0E5A43' },
  coo: { title: 'COO', long: 'Chief Operating Officer', area: 'Plants, supply chain, capex and the strategy slot on autopilot', pay: 1.1, color: '#2E4237' },
  cto: { title: 'CTO', long: 'Chief Technology Officer', area: 'R&D budgets, product and the pipeline', pay: 1, color: '#3B5446' },
  cmo: { title: 'CMO', long: 'Chief Marketing Officer', area: 'Pricing, sales, customers and demand', pay: 0.95, color: '#137A3F' },
  gc: { title: 'General Counsel', long: 'General Counsel', area: 'Legal cards and the hidden risks in deals', pay: 0.9, color: '#9A5B00' },
  chro: { title: 'CHRO', long: 'Chief Human Resources Officer', area: 'The annual people plan, recruiting, assessing candidates', pay: 0.8, color: '#55645B' },
};

export type Trait = 'costCutter' | 'empireBuilder' | 'streetDarling' | 'visionary' | 'riskAverse' | 'poachable' | 'loyal' | 'straightShooter' | 'spinsBadNews';
export const TRAITS: Record<Trait, { label: string; blurb: string }> = {
  costCutter: { label: 'Cost Cutter', blurb: 'Sees savings everywhere. Overstates what cuts earn and understates what they cost in sales.' },
  empireBuilder: { label: 'Empire Builder', blurb: 'Wants a bigger remit. Overstates growth bets and understates their cost; takes being overruled badly.' },
  streetDarling: { label: 'Street Darling', blurb: 'Analysts like them: hiring them lifts the stock, losing them hurts. Overstates how the Street will cheer.' },
  visionary: { label: 'Visionary', blurb: 'Sees the long game. Overstates what new products and R&D bring in.' },
  riskAverse: { label: 'Risk Averse', blurb: 'Sees the downside first. Shades every forecast down and overstates risks.' },
  poachable: { label: 'Poachable', blurb: 'Headhunters call weekly. Twice as likely to leave when unhappy.' },
  loyal: { label: 'Loyal', blurb: 'Stays through bad patches. Shrugs off being overruled and rarely takes a call from a rival.' },
  straightShooter: { label: 'Straight Shooter', blurb: 'Brings you trouble two quarters early, nearly every time, while it is cheap to fix. Their other traits bend their forecasts less.' },
  spinsBadNews: { label: 'Spins Bad News', blurb: 'Hides trouble about 7 times in 10, so you find out when it hits. Their other traits bend their forecasts more.' },
};
/** Honesty is a trait of its own: some people have it, some have its opposite, and most are ordinary. */
export const HONESTY: Trait[] = ['straightShooter', 'spinsBadNews'];
/** The traits people are dealt two of. */
export const TRAIT_IDS = (Object.keys(TRAITS) as Trait[]).filter((t) => !HONESTY.includes(t));

/** Trait pairs that clash when both sit on the team (design doc §9: drama). */
export const CLASH_PAIRS: [Trait, Trait][] = [
  ['costCutter', 'empireBuilder'],
  ['visionary', 'riskAverse'],
  ['streetDarling', 'riskAverse'],
];

export interface Exec extends Leader {
  role: Role;
  initials: string;
  color: string;
  /** Pay a year ($M): cash salary and equity grants. */
  salary: number;
  equity: number;
  /** The rival a candidate works for now: hiring them costs a signing payment, and the rival remembers. */
  from?: string;
  /** One of your own presidents, up for a top seat: the unit they run now. */
  unitId?: string;
  /** One of your up-and-comers, up for a top seat. */
  bench?: boolean;
  /** One of your own executives, up for another top seat: the one they hold now. */
  seat?: Role;
  /** A retention grant holds them until this quarter. */
  held?: number;
  /** Recommendations of theirs you followed and overruled. */
  followed: number;
  ignored: number;
}

export interface Departure {
  exec: Exec;
  quarter: number;
  why: 'fired' | 'poached';
  /** The rival that hired them away. */
  rival?: string;
}

/** News about the team that moves the stock this quarter (shown in "What moved the stock"). */
export interface TeamNews {
  quarter: number;
  role: Role;
  kind: 'poached' | 'fired' | 'hired' | 'stayed';
  /** For a group president: their unit. */
  unitId?: string;
  /** Someone from the bench. */
  bench?: boolean;
  text: string;
  /** Log move in the stock. */
  move: number;
  /** Change in the Street's trust in management. */
  credibility: number;
}

export interface Team {
  seats: Record<Role, Exec>;
  /** Hires picked this quarter or earlier that join at the next briefing. */
  incoming: Partial<Record<Role, Exec>>;
  /** Clashes you settled, by key, and the quarter the settlement lasts until. */
  settled: Record<string, number>;
  /** The one clash on the boil, and the quarter it started. Other feuds stay quiet until it is over. */
  clash?: { key: string; since: number };
  /** No new clash starts before this quarter. */
  calmUntil?: number;
  /** Clashes your execs settled for you, announced at the briefing of `quarter`. */
  peace?: { quarter: number; text: string };
  /** Departures you didn't order (poaching), announced at the briefing of `quarter`. */
  news: TeamNews[];
  alumni: Departure[];
  /** Who runs each business (presidents.ts), by unit. */
  presidents?: Presidents;
  /** Your up-and-comers (bench.ts). */
  bench?: Prospect[];
  /** Your own people an outsider was just hired over, by id: read by the end of the quarter, then forgotten. */
  sore?: string[];
  /** Who you are coaching, by id. It carries on until you change it. */
  coaching?: string[];
  /** What people are paid here, against a $10B company (missing: the same). */
  pay?: number;
  /** What an ordinary team at a company this size is paid, on the same scale. Missing in a large company, and in jobs begun before 2027-01-02. */
  usual?: number;
  /** Trouble a leader knew about and kept from you (surprises.ts), and the quarter it comes out. */
  hidden?: { id: string; name: string; quarter: number; out: number }[];
}

/** What the player asked for this quarter on the Team tab. Applied when the quarter is reported. */
export interface TeamOrders {
  /** Fire without a successor (an acting exec covers until you hire). */
  fire: Role[];
  /** Hire a candidate from this quarter's market (replaces whoever holds the seat). */
  hire: Partial<Record<Role, string>>;
  /** A retention grant: costs a year's pay, restores loyalty. */
  retain: Role[];
  /** Settle a clash: back one side, or split their turf. */
  settle: { key: string; pick: 'a' | 'b' | 'split'; /** Settled by this exec on autopilot, not by you. */ by?: Role }[];
  /** A new group president for a unit, from this quarter's market. */
  gp?: Record<string, string>;
  /** Retention grants for group presidents, by unit. */
  keep?: string[];
  /** Who you coach from now on, by id (none: as before). */
  coach?: string[];
}

export const emptyTeamOrders = (): TeamOrders => ({ fire: [], hire: {}, retain: [], settle: [] });
export const hasTeamOrders = (o: TeamOrders) => o.fire.length + Object.keys(o.hire).length + o.retain.length + o.settle.length + Object.keys(o.gp ?? {}).length + (o.keep?.length ?? 0) + (o.coach ? 1 : 0) > 0;

// ------------------------------------------------------------------ randomness

/** A stable hash of a string (FNV-1a). */
export function hashOf(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) {
    h ^= x.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** A standard normal fixed by a key. */
export function normalOf(key: string): number {
  const r = new Rng(hashOf(key));
  r.next();
  return r.normal();
}
export function uniformOf(key: string): number {
  const r = new Rng(hashOf(key));
  r.next();
  return r.next();
}

// ------------------------------------------------------------------ pay

/** The inherited team's pay a year ($M): the baseline cost structure already pays this much. */
export const BASE_TEAM_COST = 27;
/** Severance: a year and a half of pay, booked as a one-off charge. */
export const SEVERANCE_YEARS = 1.5;
/** A retention grant costs a year of the exec's pay. */
export const RETENTION_YEARS = 1;
/** Splitting two execs' turf to end a clash: a reorganization ($M). */
export const SPLIT_COST = 4;
export const splitCost = (t: Team) => Math.round(10 * SPLIT_COST * (t.pay ?? 1)) / 10;

/** Everyone wants a star on the open market, so a hire costs extra for each point of OVR from here ($M a year). Your own people don't know their price. */
export const STAR_FROM = 68;
export const STAR_PREMIUM = 0.45;
export const starPremium = (rating: number) => STAR_PREMIUM * Math.max(0, rating - STAR_FROM);

/** What the market thinks someone with this OVR is worth a year ($M), before their own ask. */
export function marketPay(role: Role, rating: number): number {
  return (1.5 + 9 * Math.pow(clamp((0.9 * rating + 6) / 100, 0, 1), 2.2)) * ROLE_INFO[role].pay;
}

/**
 * The pay scale of the ordinary team that yours is measured against: one at a company your size. Jobs that began before 2027-01-02 keep
 * the rule they were balanced with: from the second quarter a smaller company was measured against a $10B company's payroll, so its
 * normal salaries counted as savings, and rivals squeezed it harder (rivals.ts).
 */
export const usualPay = (t: Pick<Team, 'pay' | 'usual'>, quarter: number): number => t.usual ?? (quarter === 0 ? (t.pay ?? 1) : 1);
/** Is this a job from before then, still on the old rules? */
export const oldDeal = (t: Pick<Team, 'pay' | 'usual'>): boolean => t.pay !== undefined && t.usual === undefined;

export const payOf = (e: Exec) => e.salary + e.equity;
export function teamCost(t: Team): number {
  return ROLES.reduce((a, r) => a + payOf(t.seats[r]), 0);
}

// ------------------------------------------------------------------ people

const FIRST = ['Amara', 'Ben', 'Carmen', 'Deepak', 'Elise', 'Farid', 'Greta', 'Hiro', 'Ines', 'Jonah', 'Kemi', 'Lars', 'Mei', 'Nikolai', 'Olivia', 'Pavel', 'Quinn', 'Rosa', 'Sanjay', 'Tessa', 'Umar', 'Vera', 'Wes', 'Yara', 'Zoe', 'Abel', 'Bianca', 'Callum'];
const LAST = ['Adeyemi', 'Bergstrom', 'Castillo', 'Dubois', 'Eklund', 'Fischer', 'Gallo', 'Hayashi', 'Iverson', 'Jaramillo', 'Kaur', 'Lindqvist', 'Moreau', 'Nakamura', 'Osei', 'Petrov', 'Quintero', 'Rahman', 'Sorensen', 'Tanaka', 'Underwood', 'Varga', 'Whitlock', 'Xu', 'Yilmaz', 'Zimmer'];
const COLORS = ['#0E5A43', '#2E4237', '#3B5446', '#137A3F', '#9A5B00', '#55645B', '#1D3229', '#6B4E16', '#2F5D50', '#4A5A3C'];

/** The names a list of people uses up: each one's full, first and last name. */
export const usedNames = (names: string[]): Set<string> => new Set(names.flatMap((n) => [n, n.split(' ')[0]!, lastName(n)]));
const lastName = (name: string) => name.split(' ').slice(1).join(' ');

/**
 * A name for someone new, added to `taken`: never a first name already there (screens call people by it), and
 * a last name nobody has while there are any left. A long career can use them all up; then a last name comes round again.
 */
function drawName(rng: Rng, taken: Set<string>): string {
  const draw = (list: string[], among: string[]): string => {
    const x = Math.floor(rng.next() * 1e6);
    const pool = among.length ? among : list;
    return pool[x % pool.length]!;
  };
  const first = draw(FIRST, FIRST.filter((n) => !taken.has(n)));
  const last = draw(LAST, LAST.filter((n) => !taken.has(n)));
  const name = `${first} ${last}`;
  taken.add(name).add(first).add(last);
  return name;
}
/** That name, with initials and a color. */
export function freshName(rng: Rng, taken: Set<string>): { name: string; initials: string; color: string } {
  const name = drawName(rng, taken);
  return { name, initials: name.split(' ').map((p) => p[0]).join(''), color: COLORS[Math.floor(rng.next() * COLORS.length)]! };
}
/** Everyone who holds or held a seat. */
export const inTeam = (t: Pick<Team, 'seats' | 'alumni'>): string[] => [...ROLES.map((r) => t.seats[r].name), ...t.alumni.map((a) => a.exec.name)];

/** The team you inherit: the names from the opening, their quality drawn per world. */
const INHERITED: Record<Role, keyof typeof PEOPLE> = { cfo: 'cfo', coo: 'coo', cto: 'cto', cmo: 'cmo', gc: 'gc', chro: 'chro' };

/** Traits one person can't have at once: every pair that clashes between two people, and the plain opposites. */
export const CONTRADICTIONS: [Trait, Trait][] = [...CLASH_PAIRS, ['costCutter', 'visionary'], ['empireBuilder', 'riskAverse'], ['loyal', 'poachable']];
export const contradicts = (a: Trait, b: Trait) => CONTRADICTIONS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** How well investors know someone, 0 to 100: good people get noticed, and a Street Darling more than anyone. */
export const DARLING_FAME = 78;
export const fame = (e: Pick<Leader, 'skills' | 'traits' | 'role'>) => Math.max(e.role ? ovr(e) - 4 : 48 + 0.15 * (ovr(e) - 60), hasTrait(e, 'streetDarling') ? DARLING_FAME : 0);

export function pickTraits(rng: Rng, n = 2, never: Trait[] = []): Trait[] {
  const out: Trait[] = [];
  while (out.length < n) {
    const t = TRAIT_IDS[Math.floor(rng.next() * TRAIT_IDS.length)]!;
    if (out.includes(t) || never.includes(t) || out.some((x) => contradicts(x, t))) continue;
    out.push(t);
  }
  return out;
}

/** Someone's honesty, if it is anything to remark on. */
export function honestyTrait(rng: Rng): Trait[] {
  const x = rng.next();
  return x < 0.28 ? ['straightShooter'] : x < 0.52 ? ['spinsBadNews'] : [];
}

/** What someone built their career in: the field the seat needs, and for some a second one. */
const SECOND: Record<Role, Field[]> = { cfo: ['operations', 'legal'], coo: ['commercial', 'finance'], cto: ['operations', 'commercial'], cmo: ['operations', 'technology'], gc: ['finance', 'people'], chro: ['legal', 'operations'] };
const backgroundFor = (role: Role, rng: Rng): Field[] => {
  const [second, which] = [rng.next() < 0.3, rng.next() < 0.5 ? 0 : 1];
  return [JOB[role].needs[0]!, ...(second ? [SECOND[role][which]!] : [])];
};

/** An OVR someone could reach: the younger they are, the more of it may be ahead of them. */
export const potentialFor = (rating: number, age: number, rng: Rng, raw = 1) => Math.round(clamp(rating + Math.max(0, 56 - age) * raw * 1.9 * rng.next(), rating, 97));
export const ageFor = (rng: Rng, mean: number, sd: number, lo = 34, hi = 60) => Math.round(clamp(mean + sd * rng.normal(), lo, hi));
/** The errors in a first look at someone, in units of its half-width: fixed for good. */
export const firstLook = (rng: Rng): Skills => Object.fromEntries((['finance', 'operations', 'technology', 'commercial', 'people', 'legal', 'leadership'] as SkillKey[]).map((k) => [k, rng.normal()])) as Skills;

const rating = (rng: Rng, mean: number, sd: number) => Math.round(clamp(mean + sd * rng.normal(), 15, 97));

/** An assessment's half-width (rating points): a strong CHRO reads people better. */
export function assessWidth(chro: number): number {
  return 6 + 22 * (1 - chro / 100);
}

function makeExec(opts: { id: string; role: Role; name: string; color: string; craft: number; leadership: number; age: number; raw?: number; traits: Trait[]; since: number; assess: number; rng: Rng; loyalty: number; priced?: 'seen' | 'true'; pay?: number }): Exec {
  const { rng } = opts;
  const background = backgroundFor(opts.role, rng);
  const skills = skillsFor(rng, opts.role, opts.craft, opts.leadership, background);
  const seen = firstLook(rng);
  // How good someone is at their own job, one look gets wrong as a whole.
  for (const f of Object.keys(JOB[opts.role].craft) as Field[]) seen[f] = seen[JOB[opts.role].needs[0]!];
  const now = ovr({ skills, role: opts.role });
  const e: Exec = {
    id: opts.id,
    role: opts.role,
    name: opts.name,
    initials: opts.name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2),
    color: opts.color,
    skills,
    seen,
    assess: opts.assess,
    background,
    age: opts.age,
    potential: potentialFor(now, opts.age, rng, opts.raw),
    seenPotential: rng.normal(),
    traits: [...opts.traits, ...honestyTrait(rng)],
    salary: 0,
    equity: 0,
    loyalty: opts.loyalty,
    since: opts.since,
    followed: 0,
    ignored: 0,
  };
  // The market prices what it can see: a candidate's résumé (the first look), plus their own ask.
  const basis = opts.priced === 'true' ? now : shownOvr({ quarter: e.since }, e).mid;
  const ask = 0.9 + 0.25 * rng.next();
  const trait = (e.traits.includes('streetDarling') ? 1.15 : 1) * (e.traits.includes('loyal') ? 0.95 : 1) * (e.traits.includes('poachable') ? 1.05 : 1);
  const total = (marketPay(e.role, basis) + (opts.priced === 'true' ? 0 : starPremium(basis) * ROLE_INFO[e.role].pay)) * ask * trait * (opts.pay ?? 1);
  e.salary = Math.round(total * 0.45 * 10) / 10;
  e.equity = Math.round(total * 0.55 * 10) / 10;
  return e;
}

/** An acting exec covering a vacant seat: good enough to keep the lights on. */
export function interimExec(role: Role, quarter: number, pay = 1): Exec {
  return {
    id: `interim-${role}-${quarter}`,
    role,
    name: `Acting ${ROLE_INFO[role].title}`,
    initials: 'AC',
    color: '#8A988F',
    skills: { finance: 40, operations: 40, technology: 40, commercial: 40, people: 40, legal: 40, leadership: 45 },
    seen: { finance: 0, operations: 0, technology: 0, commercial: 0, people: 0, legal: 0, leadership: 0 },
    assess: 0,
    background: [JOB[role].needs[0]!],
    age: 50,
    potential: 41,
    seenPotential: 0,
    traits: [],
    salary: Math.round(6 * pay) / 10,
    equity: Math.round(4 * pay) / 10,
    loyalty: 70,
    since: quarter,
    interim: true,
    followed: 0,
    ignored: 0,
  };
}

/** How good the inherited team is at its jobs: two strong, two middling, two weak, dealt to roles per world. */
const INHERITED_TIERS = [82, 74, 61, 54, 43, 35];

export function inheritedTeam(seed: number, fresh = false, pay?: number): Team {
  const rng = new Rng(seed * 6151 + 29);
  rng.next();
  const tiers = [...INHERITED_TIERS];
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [tiers[i], tiers[j]] = [tiers[j]!, tiers[i]!];
  }
  const seats = {} as Record<Role, Exec>;
  ROLES.forEach((role, i) => {
    const p = PEOPLE[INHERITED[role]];
    seats[role] = makeExec({ id: `inh-${role}`, role, name: p.name, color: p.color, craft: clamp(tiers[i]! + 3 * rng.normal(), 20, 95), leadership: rating(rng, 60, 14), age: ageFor(rng, 46, 7), traits: pickTraits(rng), since: -8, assess: assessWidth(60), rng, loyalty: Math.round(60 + 12 * rng.next()), priced: 'true', pay });
  });
  // At a company you move to, nobody has the names from the opening.
  if (fresh) {
    const names = new Rng(hashOf(`${seed}|names`));
    names.next();
    const taken = new Set<string>();
    for (const role of ROLES) seats[role] = { ...seats[role], ...freshName(names, taken) };
  }
  // A team that has worked together for years has made peace with all but one of its feuds.
  const t: Team = { seats, incoming: {}, settled: {}, news: [], alumni: [], ...(pay ? { pay, usual: pay } : {}) };
  for (const c of feuds(t, 0).slice(1)) t.settled[c.key] = 999;
  // The last one stays quiet through your first quarter.
  t.calmUntil = 1;
  return t;
}

/** A whole team at one level (bot checks of delegation: a strong team's autopilot vs a weak one's). */
export function presetTeam(seed: number, level: 'strong' | 'weak'): Team {
  const t = inheritedTeam(seed);
  const rng = new Rng(seed * 7717 + (level === 'strong' ? 3 : 5));
  for (const role of ROLES) {
    const e = t.seats[role];
    const c = level === 'strong' ? 86 : 32;
    const traits: Trait[] = level === 'strong' ? ['loyal', (['visionary', 'costCutter', 'streetDarling'] as Trait[])[Math.floor(rng.next() * 3)]!] : pickTraits(rng, 2, ['loyal', 'streetDarling']);
    t.seats[role] = makeExec({ id: `${level}-${role}`, role, name: e.name, color: e.color, craft: c + 3 * rng.normal(), leadership: level === 'strong' ? 78 : 45, age: 52, raw: 0.3, traits, since: -8, assess: assessWidth(60), rng, loyalty: 70, priced: 'true' });
  }
  return t;
}

/** Candidate archetypes per opening: a star, a solid pick and a bargain, each with its own surprises. */
const ARCHETYPES = [
  { craft: 80, sd: 9, age: 54, raw: 0.8 },
  { craft: 66, sd: 10, age: 49, raw: 1 },
  // Unpolished: younger, cheaper, and some of them grow into it.
  { craft: 50, sd: 11, age: 42, raw: 1.6 },
];

/** Odds, each quarter, that someone doing the job at a rival would listen. */
const RIVAL_CANDIDATE = 0.5;
/** Hiring someone out of a rival: a signing payment, in years of pay. */
export const EXEC_SIGNING_YEARS = 1;
export const execSigning = (e: Exec) => (e.from ? EXEC_SIGNING_YEARS * payOf(e) : 0);

/** Someone who does the job at a rival now: better than most, dearer, and the rival won't forget. */
function rivalCandidate(s: Session, role: Role, taken: Set<string>, assess: number): Exec | null {
  const rng = new Rng(hashOf(`${s.seed}|rival-exec|${s.quarter}|${role}`));
  rng.next();
  if (!s.rivals.length || rng.next() >= RIVAL_CANDIDATE) return null;
  const from = s.rivals[Math.floor(rng.next() * s.rivals.length)]!.id;
  const { name, color } = freshName(rng, taken);
  const e = makeExec({ id: `${s.quarter}-${role}-r`, role, name, color, craft: rating(rng, 80, 7), leadership: rating(rng, 64, 14), age: ageFor(rng, 52, 5), traits: pickTraits(rng, 2, ['loyal']), since: s.quarter + 1, assess, rng, loyalty: 68, pay: s.team.pay });
  return { ...e, salary: Math.round(e.salary * 12) / 10, equity: Math.round(e.equity * 12) / 10, from };
}

/** The hiring market for a role this quarter: three candidates, and some quarters a fourth from a rival (the same all quarter, and in a replay). */
export function market(s: Session, role: Role): Exec[] {
  const rng = new Rng(s.seed * 104723 + s.quarter * 6007 + ROLES.indexOf(role) * 389 + 11);
  rng.next();
  // Nobody shares a first name with someone you know: screens call people by it.
  const taken = namesOf(s.team);
  const assess = assessWidth(craft(seat(s, 'chro')));
  // Good people join companies whose stock is going somewhere.
  const pull = stockCandidates(momentum(s)) + levers(s).recruits;
  const ask = levers(s).hirePay === 1 ? s.team.pay : (s.team.pay ?? 1) * levers(s).hirePay;
  const out: Exec[] = [];
  for (let i = 0; i < ARCHETYPES.length; i++) {
    const a = ARCHETYPES[i]!;
    const name = drawName(rng, taken);
    out.push(
      makeExec({
        id: `${s.quarter}-${role}-${i}`,
        role,
        name,
        color: COLORS[Math.floor(rng.next() * COLORS.length)]!,
        craft: rating(rng, a.craft + pull, a.sd),
        leadership: rating(rng, 60, 15),
        age: ageFor(rng, a.age, 4),
        raw: a.raw,
        traits: pickTraits(rng),
        since: s.quarter + 1,
        assess,
        rng,
        loyalty: 75,
        pay: ask,
      }),
    );
  }
  // Show them in a per-quarter order, not star first.
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  const theirs = rivalCandidate(s, role, taken, assess);
  return theirs ? [...out, theirs] : out;
}

/** Everyone you could put in a seat this quarter: the market, and your own people with the background for it. */
export const candidates = (s: Session, role: Role): Exec[] => [...market(s, role), ...insiders(s, role), ...benchInsiders(s, role)];
const MOVED = 'seat-';
/** The top seat an executive is moving to this quarter, if any. */
export const movedTo = (s: Pick<Session, 'teamOrders'>, role: Role): Role | undefined => ROLES.find((r) => s.teamOrders.hire[r] === MOVED + role);
/** Your other executives with the background for a top seat, as candidates. */
export const movers = (s: Session, role: Role): Exec[] =>
  ROLES.map((r) => s.team.seats[r])
    .filter((e) => e.role !== role && !e.interim && !blocked(e, role) && [undefined, role].includes(movedTo(s, e.role)))
    .map((e) => ({ ...asExec({ ...e, pay: payOf(e) }, role, s.team.pay), id: MOVED + e.role, loyalty: clamp(e.loyalty + 12, 0, 100), seat: e.role }));
/** Everyone you could put in a seat, your other executives included. */
export const everyone = (s: Session, role: Role): Exec[] => [...candidates(s, role), ...movers(s, role)];
const picked = (s: Session, role: Role, id: string): Exec | undefined => everyone(s, role).find((x) => x.id === id);
/** Already works for you. */
export const isYours = (e: Exec) => !!e.unitId || !!e.bench || !!e.seat;

// ------------------------------------------------------------------ what you can see

/** The exec in a seat now (an acting exec if it is vacant). */
export const seat = (s: Pick<Session, 'team'>, role: Role) => s.team.seats[role];

/** Quarters you have watched them work. */
export const observed = (s: Pick<Session, 'quarter'>, e: Leader) => Math.max(0, s.quarter - (e.known ?? e.since));

/** Half-width of what you know about someone now. */
const blur = (s: Pick<Session, 'quarter'>, e: Leader) => (e.interim ? 0 : e.assess / Math.sqrt(1 + observed(s, e) / 2));
export interface Seen {
  lo: number;
  mid: number;
  hi: number;
}
const span = (mid: number, w: number): Seen => ({ lo: Math.round(clamp(mid - w, 0, 99)), mid: Math.round(clamp(mid, 0, 99)), hi: Math.round(clamp(mid + w, 0, 99)) });

/** A skill as you can see it: a range around the truth that narrows the longer they work for you. */
export function shownSkill(s: Pick<Session, 'quarter'>, e: Leader, k: SkillKey): Seen {
  const w = blur(s, e);
  return span(e.skills[k] + (e.seen[k] * w) / 1.28, w);
}
/** Everything you see of them, as if it were the truth. */
const guess = (s: Pick<Session, 'quarter'>, e: Leader): { skills: Skills } => {
  const w = blur(s, e);
  return { skills: Object.fromEntries((Object.keys(e.skills) as SkillKey[]).map((k) => [k, clamp(e.skills[k] + (e.seen[k] * w) / 1.28, 0, 99)])) as Skills };
};
/** OVR in a job, as you can see it. */
export const shownOvr = (s: Pick<Session, 'quarter'>, e: Leader, job: Job = jobOf(e)): Seen => span(ovrIn(guess(s, e), job), 0.75 * blur(s, e));
/** That range in words, such as "51–61", or one number once you know them well. */
export const rangeText = (x: Seen) => (x.lo === x.hi ? `${x.mid}` : `${x.lo}–${x.hi}`);
/** The job's own skills, leadership aside, as you can see them. */
export const shownCraft = (s: Pick<Session, 'quarter'>, e: Leader, job: Job = jobOf(e)): Seen => span(craftIn(guess(s, e), job), blur(s, e));
/** Potential as you can see it: a guess at first that gets clearer as you watch them, and never below what they already are. */
export function shownPotential(s: Pick<Session, 'quarter'>, e: Leader): Seen {
  const w = e.interim ? 0 : ((e.age < 45 ? 14 : 10) * (e.known !== undefined || e.since < s.quarter ? 1 : 1.2)) / Math.sqrt(1 + observed(s, e) / 3);
  const now = shownOvr(s, e);
  const mid = Math.max(now.mid, e.potential + (e.seenPotential * w) / 1.6);
  return { lo: Math.max(now.lo, Math.round(mid - w)), mid: Math.round(mid), hi: Math.round(clamp(mid + w, now.mid, 97)) };
}

export const hasTrait = (e: Pick<Exec, 'traits'>, t: Trait) => e.traits.includes(t);
export const fullTitle = (e: Exec) => (e.interim ? e.name : `${e.name}, ${ROLE_INFO[e.role].title}`);
export const firstName = (e: Pick<Exec, 'name' | 'interim'>) => (e.interim ? e.name : e.name.split(' ')[0]!);
/** A first name for card text ("Lena wants more"), or the title when the seat has an acting exec. */
export const nameIn = (s: Pick<Session, 'team'>, role: Role) => firstName(seat(s, role));
/** “Lena’s”, or “the acting CTO’s”. */
export const possessive = (name: string) => `${name.startsWith('Acting') ? `The acting${name.slice(6)}` : name}’s`;

// ------------------------------------------------------------------ drama

export interface Clash {
  key: string;
  a: Exec;
  b: Exec;
  traits: [Trait, Trait];
}

/** A clash you leave alone is settled for you by the CHRO (or another exec) after this many quarters. */
export const CLASH_STALE = 2;
/** Quiet quarters after a clash ends, before another can start. */
export const CLASH_GAP = 2;

/** The clash on the boil now, if any: at most one at a time. */
export function clashes(t: Team, quarter: number): Clash[] {
  if (!t.clash) return [];
  return feuds(t, quarter).filter((c) => c.key === t.clash!.key);
}

/** At each briefing: a clash that is over makes way for the next feud, after a quiet spell. */
export function stepClash(t: Team, quarter: number): Team {
  if (clashes(t, quarter).length) return t;
  const { clash: ended, ...rest } = t;
  const calmUntil = ended ? quarter + CLASH_GAP : (t.calmUntil ?? 0);
  if (calmUntil > quarter) return { ...rest, calmUntil };
  const next = feuds(t, quarter)[0];
  return next ? { ...rest, calmUntil, clash: { key: next.key, since: quarter } } : { ...rest, calmUntil };
}

/** The clash line for the news, the quarter it starts. */
export function clashNews(t: Team, quarter: number): string | null {
  const c = clashes(t, quarter)[0];
  if (!c) return null;
  if (quarter !== t.clash!.since) return null;
  const by = peacemaker(t, c);
  return `${firstName(c.a)} and ${firstName(c.b)} are clashing. Settle it on the Team tab${by ? `, or ${firstName(by)} will split their turf in ${CLASH_STALE} quarters` : ''}.`;
}

/** Who steps in on a stale clash: the CHRO, unless they are part of it or only acting; then the best leader outside it. */
export function peacemaker(t: Team, c: Clash): Exec | null {
  const free = ROLES.map((r) => t.seats[r]).filter((e) => !e.interim && e.id !== c.a.id && e.id !== c.b.id);
  return free.find((e) => e.role === 'chro') ?? free.sort((x, y) => y.skills.leadership - x.skills.leadership)[0] ?? null;
}

/** On autopilot: as the clash's CLASH_STALE-th quarter is reported, the turf gets split, unless you already ruled on it. */
export function settleStale(t: Team, quarter: number, orders: TeamOrders): TeamOrders['settle'] {
  const c = clashes(t, quarter)[0];
  if (!c || quarter - t.clash!.since < CLASH_STALE - 1 || orders.settle.some((x) => x.key === c.key)) return orders.settle;
  if ([c.a.role, c.b.role].some((r) => orders.fire.includes(r) || orders.hire[r])) return orders.settle; // one of them is leaving
  const by = peacemaker(t, c);
  return by ? [...orders.settle, { key: c.key, pick: 'split', by: by.role }] : orders.settle;
}

/** Every pair whose traits clash and who have not settled it, on the boil or not. */
export function feuds(t: Team, quarter: number): Clash[] {
  const out: Clash[] = [];
  const execs = ROLES.map((r) => t.seats[r]).filter((e) => !e.interim);
  for (const [x, y] of CLASH_PAIRS) {
    for (const a of execs) {
      if (!hasTrait(a, x)) continue;
      for (const b of execs) {
        if (a === b || !hasTrait(b, y)) continue;
        const key = `${a.id}|${b.id}`;
        if ((t.settled[key] ?? -1) >= quarter) continue;
        if (out.some((c) => c.key === key || c.key === `${b.id}|${a.id}`)) continue;
        out.push({ key, a, b, traits: [x, y] });
      }
    }
  }
  return out;
}

/** Morale points each open clash costs a quarter's target. */
export const CLASH_MORALE = 3;

/** How much an unhappy high performer adds to the odds that a rival makes an offer (raids.ts). Zero for everyone else. */
export function poachChance(e: Exec): number {
  if (e.interim || ovr(e) < 60 || e.loyalty >= 50) return 0;
  const base = 0.05 + 0.008 * (50 - e.loyalty);
  const trait = hasTrait(e, 'poachable') ? 2 : hasTrait(e, 'loyal') ? 0.25 : 1;
  return clamp(base * trait * (ovr(e) >= 80 ? 1.4 : 1), 0, 0.6);
}

/** Loyalty below this and the exec's name is on rival shortlists (shown on the Team tab). */
export const UNHAPPY = 50;

// ------------------------------------------------------------------ effects on the business

/** What the team does to the business each quarter, beyond the forecasts and the autopilot. */
export interface ExecEffects {
  /** Volume level multiplier (CMO: demand generation). */
  volume: number;
  /** Gross-margin level (COO: plant execution). */
  grossMargin: number;
  /** R&D productivity multiplier (CTO). */
  rd: number;
  /** Recruiting efficiency and attrition multipliers (CHRO). */
  recruiting: number;
  attrition: number;
  /** Points on the morale target (leadership across the team, open clashes). */
  morale: number;
  /** Team pay above (+) or below (−) the baseline, $M this quarter, in SG&A. */
  opex: number;
}

/** How strongly exec quality moves the business directly (tuned with the bots: decisions and information do most of the work). */
export const EFFECT_SCALE = 0.2;

export const NEUTRAL_EFFECTS: ExecEffects = { volume: 1, grossMargin: 0, rd: 1, recruiting: 1, attrition: 1, morale: 0, opex: 0 };

/** The team's effects this quarter. `neutral` stands in an average team at baseline pay (for the recap's counterfactual). */
export function execEffects(t: Team, quarter: number, neutral = false): ExecEffects {
  if (neutral) return NEUTRAL_EFFECTS;
  const c = (r: Role) => craft(t.seats[r]) / 100;
  const usual = usualPay(t, quarter);
  const lead = leadershipOf(t);
  const k = EFFECT_SCALE;
  return {
    volume: 1 + k * 0.015 * (c('cmo') - 0.6),
    grossMargin: k * 0.005 * (c('coo') - 0.6),
    rd: 1 + k * 0.3 * (c('cto') - 0.6),
    recruiting: 1 + k * 0.25 * (c('chro') - 0.6),
    attrition: (1 - k * 0.2 * (c('chro') - 0.6)) * quitFactor(lead),
    morale: LEAD_MORALE * (lead - PAR) - CLASH_MORALE * clashes(t, quarter).length,
    opex: (teamCost(t) - usual * BASE_TEAM_COST + presidentsCost(t, usual)) / 4,
  };
}

// ------------------------------------------------------------------ the team's quarter

/** Stock reaction to a departure (log move): a sudden CFO exit hurts most; a named successor softens it. */
export function departureMove(e: Exec, successor: boolean): number {
  if (e.interim) return 0;
  const base = e.role === 'cfo' ? -0.045 : -0.012;
  return base * (0.5 + fame(e) / 100) * (successor ? 0.6 : 1);
}

/** Stock reaction to naming a new exec: the Street likes names it knows. */
export function hireMove(e: Exec): number {
  const k = e.role === 'cfo' ? 1.5 : 1;
  return k * (0.02 * (fame(e) - 55) / 100 + (hasTrait(e, 'streetDarling') ? 0.01 : 0));
}

/** This quarter's one-off costs and stock news from the team orders and any departure announced at the briefing. */
export function orderEffects(s: Session): { charge: number; opex: number; news: TeamNews[]; from: { rivalId: string; unitId?: string }[] } {
  const o = s.teamOrders;
  const t = s.team;
  const gp = presidentOrders(s);
  let charge = gp.charge;
  let opex = gp.opex + (COACH_COST / 4) * (o.coach ?? t.coaching ?? []).length;
  // The rivals whose people you hired this quarter.
  const from: { rivalId: string; unitId?: string }[] = [...gp.from];
  const news: TeamNews[] = t.news.filter((n) => n.quarter === s.quarter);
  const departing = new Set<Role>([...o.fire, ...(Object.keys(o.hire) as Role[])]);
  for (const role of departing) {
    const e = t.seats[role];
    // Someone who takes another seat hasn't left.
    if (e.interim || movedTo(s, role)) continue;
    charge += SEVERANCE_YEARS * payOf(e);
    const successor = !!o.hire[role];
    news.push({
      quarter: s.quarter,
      role,
      kind: 'fired',
      text: `${ROLE_INFO[role].title} ${e.name} out${successor ? '' : ', no successor named'}`,
      move: departureMove(e, successor),
      credibility: role === 'cfo' ? -0.02 : 0,
    });
  }
  for (const [role, id] of Object.entries(o.hire) as [Role, string][]) {
    const e = picked(s, role, id);
    if (!e) continue;
    opex += execSigning(e);
    if (e.from) from.push({ rivalId: e.from });
    news.push({ quarter: s.quarter, role, kind: 'hired', text: `New ${ROLE_INFO[role].title}: ${e.name}`, move: hireMove(e), credibility: (role === 'cfo' ? 0.04 : 0.01) * (fame(e) / 100 - 0.6) });
  }
  for (const role of o.retain) if (!departing.has(role)) opex += RETENTION_YEARS * payOf(t.seats[role]);
  if (o.settle.some((x) => x.pick === 'split')) opex += splitCost(t);
  return { charge, opex, news, from };
}

/** The team orders in a line: who was hired, fired, retained, and which clash was settled. */
export function ordersText(s: Session): string {
  const o = s.teamOrders;
  const t = s.team;
  const parts: string[] = [];
  for (const [role, id] of Object.entries(o.hire) as [Role, string][]) {
    const e = picked(s, role, id);
    const old = t.seats[role];
    if (e && isYours(e)) parts.push(`${e.seat ? 'moved' : 'promoted'} ${e.name} to ${ROLE_INFO[role].title}${old.interim ? '' : ` in place of ${old.name}`}`);
    else parts.push(old.interim ? `hired ${e?.name ?? 'a new'} as ${ROLE_INFO[role].title}` : `replaced ${ROLE_INFO[role].title} ${old.name} with ${e?.name ?? 'a new hire'}`);
  }
  for (const role of o.fire) parts.push(`fired ${ROLE_INFO[role].title} ${t.seats[role].name}`);
  for (const role of o.retain) parts.push(`retention grant for ${t.seats[role].name}`);
  for (const x of o.settle) {
    const c = clashes(t, s.quarter).find((k) => k.key === x.key);
    if (!c) continue;
    if (x.by) parts.push(`${nameIn(s, x.by)} split ${firstName(c.a)}’s and ${firstName(c.b)}’s turf`);
    else parts.push(x.pick === 'split' ? `split ${firstName(c.a)}’s and ${firstName(c.b)}’s turf` : `backed ${firstName(x.pick === 'a' ? c.a : c.b)} over ${firstName(x.pick === 'a' ? c.b : c.a)}`);
  }
  if (o.coach) {
    const names = o.coach.flatMap((id) => findLeader(s.team, id)?.name ?? []);
    parts.push(names.length ? `coaching ${names.join(' and ')}` : 'stopped coaching');
  }
  parts.push(...presidentsText(s));
  return parts.join('; ');
}

/** Loyalty lost by someone ready for a job that went to an outsider. */
export const PASSED_OVER = 12;
/** How good at a job your own people have to be before they expect to be asked. */
export const EXPECTS = 64;
/** Your presidents and up-and-comers who expected the seat: they have the background and are good enough at it. */
export const expecting = (t: Pick<Team, 'presidents' | 'bench'>, role: Role): Leader[] => [...Object.values(t.presidents ?? {}), ...(t.bench ?? [])].filter((e) => !blocked(e, role) && ovrIn(e, role) >= EXPECTS);
/** Those an outsider was hired over this quarter. */
export function passedOver(s: Session): Leader[] {
  const out = new Map<string, Leader>();
  for (const [role, id] of Object.entries(s.teamOrders.hire) as [Role, string][]) {
    const e = picked(s, role, id);
    if (e && !isYours(e)) for (const x of expecting(s.team, role)) out.set(x.id, x);
  }
  return [...out.values()];
}

/** Anyone who works for you, by id. */
export function findLeader(t: Team, id: string): Leader | undefined {
  return [...ROLES.map((r) => t.seats[r]), ...Object.values(t.presidents ?? {}), ...(t.bench ?? [])].find((e) => e.id === id);
}

/** A label for this quarter's team news in "What moved the stock". */
export function newsLabel(all: TeamNews[]): string | undefined {
  const news = all.filter((n) => n.move !== 0);
  if (!news.length) return undefined;
  const top = [...news].sort((a, b) => Math.abs(b.move) - Math.abs(a.move))[0]!;
  if (news.length > 1) return top.kind === 'hired' ? 'Executive changes' : `${ROLE_INFO[top.role].title} exit and other changes`;
  return top.kind === 'hired' ? `New ${ROLE_INFO[top.role].title}` : top.kind === 'poached' ? `${ROLE_INFO[top.role].title} poached` : `${ROLE_INFO[top.role].title} exit`;
}

/** A recommendation an exec made on a card, for loyalty: were they followed or overruled? */
export interface Rec {
  role: Role;
  execId: string;
  choice: string;
}

/**
 * The end of the quarter for the team: the orders take effect (departures, hires waiting to join,
 * retention grants, settled clashes), loyalty moves with whether you followed each exec's advice,
 * and the leader a rival came for stays or goes (raids.ts; announced at the next briefing).
 */
export function closeTeam(s: Session, cards: { recs?: Rec[]; choice: string | null; by?: Role }[]): Team {
  const o = s.teamOrders;
  const q = s.quarter;
  const seats = Object.fromEntries(ROLES.map((r) => [r, { ...s.team.seats[r] }])) as Record<Role, Exec>;
  const t: Team = { seats, incoming: { ...s.team.incoming }, settled: { ...s.team.settled }, ...(s.team.hidden ? { hidden: s.team.hidden } : {}), ...(s.team.pay !== undefined ? { pay: s.team.pay } : {}), ...(s.team.usual !== undefined ? { usual: s.team.usual } : {}), coaching: o.coach ?? s.team.coaching ?? [], news: s.team.news.filter((n) => n.quarter > q), alumni: [...s.team.alumni] };
  if (s.team.clash) t.clash = s.team.clash;
  if (s.team.calmUntil !== undefined) t.calmUntil = s.team.calmUntil;
  const bump = (e: Exec, x: number) => {
    if (!e.interim) e.loyalty = clamp(e.loyalty + x, 0, 100);
  };

  // Loyalty: backing an exec's call builds it; overruling them costs it (Loyal execs shrug, Empire Builders don't).
  for (const c of cards) {
    if (!c.recs || c.choice === null || c.by) continue;
    for (const r of c.recs) {
      const e = seats[r.role];
      if (e.id !== r.execId) continue;
      if (r.choice === c.choice) {
        bump(e, 3);
        e.followed++;
      } else {
        bump(e, hasTrait(e, 'loyal') ? -3 : hasTrait(e, 'empireBuilder') ? -9 : -7);
        e.ignored++;
      }
    }
  }
  // Open clashes wear on both sides.
  for (const c of clashes(s.team, q)) {
    bump(seats[c.a.role], -2);
    bump(seats[c.b.role], -2);
  }
  for (const x of o.settle) {
    const c = clashes(s.team, q).find((k) => k.key === x.key);
    if (!c) continue;
    t.settled[c.key] = q + 8;
    if (x.by) t.peace = { quarter: q + 1, text: `${nameIn(s, x.by)} settled it between ${firstName(c.a)} and ${firstName(c.b)}: their turf is split. Cost: ${money(splitCost(s.team))} and a little goodwill.` };
    if (x.pick === 'split') {
      bump(seats[c.a.role], -5);
      bump(seats[c.b.role], -5);
    } else {
      const [win, lose] = x.pick === 'a' ? [c.a, c.b] : [c.b, c.a];
      bump(seats[win.role], 8);
      bump(seats[lose.role], -20);
    }
  }
  for (const role of o.retain) {
    bump(seats[role], 25);
    if (!seats[role].interim) seats[role].held = q + HOLD_QUARTERS;
  }
  // Loyalty drifts back toward ordinary over time.
  for (const r of ROLES) {
    const e = seats[r];
    bump(e, 0.05 * (65 + levers(s).loyalty - e.loyalty));
    if (e.interim || e.loyalty >= UNHAPPY) delete e.sour;
    else e.sour ??= q + 1;
  }

  // Departures you ordered, and hires who join next quarter.
  const leave = (role: Role, why: Departure['why'], rival?: string) => {
    const e = seats[role];
    if (!e.interim && !movedTo(s, role)) t.alumni.push(rival ? { exec: e, quarter: q, why, rival } : { exec: e, quarter: q, why });
    seats[role] = interimExec(role, q + 1);
  };
  for (const role of o.fire) leave(role, 'fired');
  for (const [role, id] of Object.entries(o.hire) as [Role, string][]) {
    const e = picked(s, role, id);
    if (!e) continue;
    leave(role, 'fired');
    // Someone promoted keeps their history with you: you know them as well as you did. The bigger job stretches them.
    const { unitId, bench, seat: from, track: _track, ...person } = e;
    t.incoming[role] = isYours(e) ? { ...person, id: unitId ? s.team.presidents![unitId]!.id : from ? s.team.seats[from].id : e.id.slice(BENCH_ID.length), known: e.known ?? e.since, since: q + 1, stretchFrom: q + 1 } : { ...e, since: q + 1 };
  }

  // A seat someone moved out of, with nobody named for it yet.
  for (const role of ROLES) if (movedTo(s, role)) leave(role, 'fired');

  // An outsider in a job one of your own could have had: they take it hard.
  t.sore = passedOver(s).map((e) => e.id);

  // The leader a rival came for: kept at a price, talked round, or gone.
  const raid = raidOutcome(s);
  if (raid) {
    const e = raid.exec;
    const to = rivalSpec(raid.card.rivalId!).short;
    const name = raid.card.person!.name;
    const young = raid.prospect;
    const what = e ? `your ${ROLE_INFO[e.role].title}` : young ? 'one of your up-and-comers' : `who runs ${shortOf(raid.card.unitId!)}`;
    const about = { quarter: q + 1, role: e?.role ?? ('coo' as Role), ...(e ? {} : young ? { bench: true } : { unitId: raid.card.unitId! }) };
    if (raid.how === 'left') {
      t.news.push({ ...about, kind: 'poached', text: `${name}, ${what}, left for ${to}`, move: e ? departureMove(e, false) : young ? 0 : presidentExit(raid.president!), credibility: e?.role === 'cfo' ? -0.03 : 0 });
      if (e) leave(e.role, 'poached', raid.card.rivalId);
    } else {
      t.news.push({ ...about, kind: 'stayed', text: `${name}, ${what}, turned ${to} down`, move: 0, credibility: 0 });
      if (e && raid.how === 'matched') seats[e.role] = { ...seats[e.role], salary: Math.round(10 * e.salary * (1 + MATCH_RAISE)) / 10, equity: Math.round(10 * e.equity * (1 + MATCH_RAISE)) / 10 };
      if (e) bump(seats[e.role], raid.how === 'matched' ? 20 : 5);
      // Everyone else hears what it took.
      if (raid.how === 'matched') for (const r of ROLES) if (r !== e?.role) bump(seats[r], -2);
    }
  }
  return t;
}

/** At the next briefing: hires waiting to join take their seats. */
export function seatIncoming(t: Team, _quarter?: number): Team {
  const seats = { ...t.seats };
  const incoming = { ...t.incoming };
  for (const role of ROLES) {
    const e = incoming[role];
    if (!e) continue;
    seats[role] = { ...e };
    delete incoming[role];
  }
  return { ...t, seats, incoming };
}
