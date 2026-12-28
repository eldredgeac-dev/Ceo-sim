/**
 * The executive team (design doc §9, milestone M4). Six seats: CFO, COO, CTO, CMO, General Counsel
 * and CHRO. Each exec has four ratings (competence, leadership, integrity, Street credibility), two
 * traits, a pay package and a loyalty score. You start with an inherited team of mixed quality and
 * can replace anyone from a hiring market of three candidates per opening; a hire joins the quarter
 * after you pick them. Firing costs severance and moves the stock (a CFO exit most).
 *
 * What the team does lives in three places: forecasts.ts (the information quality of every forecast
 * you see, recommendations, hidden risks, delegation), this module (ratings, hiring, pay, loyalty,
 * poaching, clashes, direct effects on the business) and workforce.ts (the effects land there).
 * Deterministic: every draw comes from the seed.
 */
import { momentum, stockCandidates } from './stock';
import { Rng } from '../engine/rng';
import { clamp } from '../engine/metrics';
import { PEOPLE } from './people';
import { HOLD_QUARTERS, insiders, presidentOrders, presidentsCost, presidentsText, type Presidents } from './presidents';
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

export type Trait = 'costCutter' | 'empireBuilder' | 'streetDarling' | 'visionary' | 'riskAverse' | 'poachable' | 'loyal';
export const TRAITS: Record<Trait, { label: string; blurb: string }> = {
  costCutter: { label: 'Cost Cutter', blurb: 'Sees savings everywhere. Overstates what cuts earn and understates what they cost in sales.' },
  empireBuilder: { label: 'Empire Builder', blurb: 'Wants a bigger remit. Overstates growth bets and understates their cost; takes being overruled badly.' },
  streetDarling: { label: 'Street Darling', blurb: 'Analysts like them: hiring them lifts the stock, losing them hurts. Overstates how the Street will cheer.' },
  visionary: { label: 'Visionary', blurb: 'Sees the long game. Overstates what new products and R&D bring in.' },
  riskAverse: { label: 'Risk Averse', blurb: 'Sees the downside first. Shades every forecast down and overstates risks.' },
  poachable: { label: 'Poachable', blurb: 'Headhunters call weekly. Twice as likely to leave when unhappy.' },
  loyal: { label: 'Loyal', blurb: 'Stays through bad patches. Shrugs off being overruled and rarely takes a call from a rival.' },
};
export const TRAIT_IDS = Object.keys(TRAITS) as Trait[];

/** Trait pairs that clash when both sit on the team (design doc §9: drama). */
export const CLASH_PAIRS: [Trait, Trait][] = [
  ['costCutter', 'empireBuilder'],
  ['visionary', 'riskAverse'],
  ['streetDarling', 'riskAverse'],
];

export interface Ratings {
  competence: number;
  leadership: number;
  integrity: number;
  street: number;
}
export type RatingKey = keyof Ratings;
export const RATING_KEYS: RatingKey[] = ['competence', 'leadership', 'integrity', 'street'];
export const RATING_LABEL: Record<RatingKey, string> = { competence: 'Competence', leadership: 'Leadership', integrity: 'Integrity', street: 'Street cred' };

export interface Exec {
  id: string;
  role: Role;
  name: string;
  initials: string;
  color: string;
  /** True ratings, 0–100. You see them as ranges that narrow the longer they work for you. */
  ratings: Ratings;
  /** Where the assessment put each rating, in units of its half-width (fixed per exec). */
  seen: Ratings;
  /** Half-width of the assessment when they were assessed (rating points), set by the CHRO then. */
  assess: number;
  traits: Trait[];
  /** Pay a year ($M): cash salary and equity grants. */
  salary: number;
  equity: number;
  /** 0–100: falls when you overrule them, rises when you back them. Unhappy high performers get poached. */
  loyalty: number;
  /** Quarter they joined (negative: before your tenure). */
  since: number;
  /** An acting exec covering a vacant seat. */
  interim?: boolean;
  /** The rival a candidate works for now: hiring them costs a signing payment, and the rival remembers. */
  from?: string;
  /** One of your own presidents, up for a top seat: the unit they run now. */
  unitId?: string;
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
}

export const emptyTeamOrders = (): TeamOrders => ({ fire: [], hire: {}, retain: [], settle: [] });
export const hasTeamOrders = (o: TeamOrders) => o.fire.length + Object.keys(o.hire).length + o.retain.length + o.settle.length + Object.keys(o.gp ?? {}).length + (o.keep?.length ?? 0) > 0;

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

/** What the market thinks someone with these ratings is worth a year ($M), before their own ask. */
export function marketPay(role: Role, r: Ratings): number {
  const v = (0.55 * r.competence + 0.15 * r.leadership + 0.1 * r.integrity + 0.2 * r.street) / 100;
  return (1.5 + 9 * Math.pow(clamp(v, 0, 1), 2.2)) * ROLE_INFO[role].pay;
}

export const execPay = marketPay;
export const payOf = (e: Exec) => e.salary + e.equity;
export function teamCost(t: Team): number {
  return ROLES.reduce((a, r) => a + payOf(t.seats[r]), 0);
}

// ------------------------------------------------------------------ people

const FIRST = ['Amara', 'Ben', 'Carmen', 'Deepak', 'Elise', 'Farid', 'Greta', 'Hiro', 'Ines', 'Jonah', 'Kemi', 'Lars', 'Mei', 'Nikolai', 'Olivia', 'Pavel', 'Quinn', 'Rosa', 'Sanjay', 'Tessa', 'Umar', 'Vera', 'Wes', 'Yara', 'Zoe', 'Abel', 'Bianca', 'Callum'];
const LAST = ['Adeyemi', 'Bergstrom', 'Castillo', 'Dubois', 'Eklund', 'Fischer', 'Gallo', 'Hayashi', 'Iverson', 'Jaramillo', 'Kaur', 'Lindqvist', 'Moreau', 'Nakamura', 'Osei', 'Petrov', 'Quintero', 'Rahman', 'Sorensen', 'Tanaka', 'Underwood', 'Varga', 'Whitlock', 'Xu', 'Yilmaz', 'Zimmer'];
const COLORS = ['#0E5A43', '#2E4237', '#3B5446', '#137A3F', '#9A5B00', '#55645B', '#1D3229', '#6B4E16', '#2F5D50', '#4A5A3C'];

/** A name nobody in `taken` has, with initials and a color. */
export function freshName(rng: Rng, taken: Set<string>): { name: string; initials: string; color: string } {
  let name = '';
  for (let k = 0; k < 40 && (!name || taken.has(name) || taken.has(name.split(' ')[0]!)); k++) name = `${FIRST[Math.floor(rng.next() * FIRST.length)]} ${LAST[Math.floor(rng.next() * LAST.length)]}`;
  taken.add(name);
  return { name, initials: name.split(' ').map((p) => p[0]).join(''), color: COLORS[Math.floor(rng.next() * COLORS.length)]! };
}
/** Everyone who holds or held a seat. */
export const inTeam = (t: Pick<Team, 'seats' | 'alumni'>): string[] => [...ROLES.map((r) => t.seats[r].name), ...t.alumni.map((a) => a.exec.name)];

/** The team you inherit: the names from the opening, their quality drawn per world. */
const INHERITED: Record<Role, keyof typeof PEOPLE> = { cfo: 'cfo', coo: 'coo', cto: 'cto', cmo: 'cmo', gc: 'gc', chro: 'chro' };

/** Traits one person can't have at once: every pair that clashes between two people, and the plain opposites. */
export const CONTRADICTIONS: [Trait, Trait][] = [...CLASH_PAIRS, ['costCutter', 'visionary'], ['empireBuilder', 'riskAverse'], ['loyal', 'poachable']];
export const contradicts = (a: Trait, b: Trait) => CONTRADICTIONS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** The Street cred a Street Darling has at least. Analysts can't love someone they don't rate. */
export const DARLING_STREET = 70;

function pickTraits(rng: Rng, n = 2, never: Trait[] = []): Trait[] {
  const out: Trait[] = [];
  while (out.length < n) {
    const t = TRAIT_IDS[Math.floor(rng.next() * TRAIT_IDS.length)]!;
    if (out.includes(t) || never.includes(t) || out.some((x) => contradicts(x, t))) continue;
    out.push(t);
  }
  return out;
}

const rating = (rng: Rng, mean: number, sd: number) => Math.round(clamp(mean + sd * rng.normal(), 15, 97));

/** An assessment's half-width (rating points): a strong CHRO reads people better. */
export function assessWidth(chroCompetence: number): number {
  return 6 + 22 * (1 - chroCompetence / 100);
}

function makeExec(opts: { id: string; role: Role; name: string; color: string; ratings: Ratings; traits: Trait[]; since: number; assess: number; rng: Rng; loyalty: number; priced?: 'seen' | 'true' }): Exec {
  const { rng } = opts;
  const seen = { competence: rng.normal(), leadership: rng.normal(), integrity: rng.normal(), street: rng.normal() };
  // A Street Darling's standing is public: high, and no assessment puts it below what it is.
  const darling = opts.traits.includes('streetDarling');
  const ratings = darling ? { ...opts.ratings, street: Math.max(DARLING_STREET, opts.ratings.street) } : opts.ratings;
  if (darling) seen.street = Math.abs(seen.street);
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
    ratings,
    seen,
    assess: opts.assess,
    traits: opts.traits,
    salary: 0,
    equity: 0,
    loyalty: opts.loyalty,
    since: opts.since,
    followed: 0,
    ignored: 0,
  };
  // The market prices what it can see: a candidate's résumé (the assessed ratings), plus their own ask.
  const basis = opts.priced === 'true' ? e.ratings : assessedRatings(e);
  const ask = 0.9 + 0.25 * rng.next();
  const trait = (e.traits.includes('streetDarling') ? 1.15 : 1) * (e.traits.includes('loyal') ? 0.95 : 1) * (e.traits.includes('poachable') ? 1.05 : 1);
  const total = marketPay(e.role, basis) * ask * trait;
  e.salary = Math.round(total * 0.45 * 10) / 10;
  e.equity = Math.round(total * 0.55 * 10) / 10;
  return e;
}

/** The ratings as the assessment first put them (the résumé the market prices). */
function assessedRatings(e: Exec): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = clamp(e.ratings[k] + (e.seen[k] * e.assess) / 1.28, 0, 100);
  return out;
}

/** An acting exec covering a vacant seat: competent enough to keep the lights on. */
export function interimExec(role: Role, quarter: number): Exec {
  return {
    id: `interim-${role}-${quarter}`,
    role,
    name: `Acting ${ROLE_INFO[role].title}`,
    initials: 'AC',
    color: '#8A988F',
    ratings: { competence: 40, leadership: 45, integrity: 60, street: 40 },
    seen: { competence: 0, leadership: 0, integrity: 0, street: 0 },
    assess: 0,
    traits: [],
    salary: 0.6,
    equity: 0.4,
    loyalty: 70,
    since: quarter,
    interim: true,
    followed: 0,
    ignored: 0,
  };
}

/** Competence tiers of the inherited team: two strong, two middling, two weak, dealt to roles per world. */
const INHERITED_TIERS = [82, 74, 61, 54, 43, 35];

export function inheritedTeam(seed: number, fresh = false): Team {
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
    const ratings = { competence: Math.round(clamp(tiers[i]! + 3 * rng.normal(), 20, 95)), leadership: rating(rng, 60, 14), integrity: rating(rng, 66, 14), street: rating(rng, 58, 15) };
    seats[role] = makeExec({ id: `inh-${role}`, role, name: p.name, color: p.color, ratings, traits: pickTraits(rng), since: -8, assess: assessWidth(60), rng, loyalty: Math.round(60 + 12 * rng.next()), priced: 'true' });
  });
  // At a company you move to, nobody has the names from the opening.
  if (fresh) {
    const names = new Rng(hashOf(`${seed}|names`));
    names.next();
    const taken = new Set<string>();
    for (const role of ROLES) seats[role] = { ...seats[role], ...freshName(names, taken) };
  }
  // A team that has worked together for years has made peace with all but one of its feuds.
  const t: Team = { seats, incoming: {}, settled: {}, news: [], alumni: [] };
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
    const ratings = { competence: c + Math.round(3 * rng.normal()), leadership: level === 'strong' ? 78 : 45, integrity: level === 'strong' ? 80 : 50, street: level === 'strong' ? 75 : 42 };
    t.seats[role] = makeExec({ id: `${level}-${role}`, role, name: e.name, color: e.color, ratings, traits, since: -8, assess: assessWidth(60), rng, loyalty: 70, priced: 'true' });
  }
  return t;
}

/** Candidate archetypes per opening: a star, a solid pick and a bargain, each with its own surprises. */
const ARCHETYPES = [
  { competence: 80, sd: 9 },
  { competence: 66, sd: 10 },
  { competence: 50, sd: 11 },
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
  const ratings = { competence: rating(rng, 80, 7), leadership: rating(rng, 64, 14), integrity: rating(rng, 64, 15), street: rating(rng, 70, 12) };
  const e = makeExec({ id: `${s.quarter}-${role}-r`, role, name, color, ratings, traits: pickTraits(rng, 2, ['loyal']), since: s.quarter + 1, assess, rng, loyalty: 68 });
  return { ...e, salary: Math.round(e.salary * 12) / 10, equity: Math.round(e.equity * 12) / 10, from };
}

/** The hiring market for a role this quarter: three candidates, and some quarters a fourth from a rival (the same all quarter, and in a replay). */
export function market(s: Session, role: Role): Exec[] {
  const rng = new Rng(s.seed * 104723 + s.quarter * 6007 + ROLES.indexOf(role) * 389 + 11);
  rng.next();
  const taken = new Set([...ROLES.map((r) => s.team.seats[r].name), ...s.team.alumni.map((a) => a.exec.name)]);
  const assess = assessWidth(seat(s, 'chro').ratings.competence);
  // Good people join companies whose stock is going somewhere.
  const pull = stockCandidates(momentum(s));
  const out: Exec[] = [];
  for (let i = 0; i < ARCHETYPES.length; i++) {
    const a = ARCHETYPES[i]!;
    let name = '';
    for (let k = 0; k < 20 && (!name || taken.has(name)); k++) name = `${FIRST[Math.floor(rng.next() * FIRST.length)]} ${LAST[Math.floor(rng.next() * LAST.length)]}`;
    taken.add(name);
    const ratings = { competence: rating(rng, a.competence + pull, a.sd), leadership: rating(rng, 60, 15), integrity: rating(rng, 64, 15), street: rating(rng, a.competence - 6, 14) };
    out.push(
      makeExec({
        id: `${s.quarter}-${role}-${i}`,
        role,
        name,
        color: COLORS[Math.floor(rng.next() * COLORS.length)]!,
        ratings,
        traits: pickTraits(rng),
        since: s.quarter + 1,
        assess,
        rng,
        loyalty: 75,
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

/** Everyone you could put in a seat this quarter: the market, and your own presidents. */
export const candidates = (s: Session, role: Role): Exec[] => [...market(s, role), ...insiders(s, role)];
const picked = (s: Session, role: Role, id: string): Exec | undefined => candidates(s, role).find((x) => x.id === id);

// ------------------------------------------------------------------ what you can see

/** The exec in a seat now (an acting exec if it is vacant). */
export const seat = (s: Pick<Session, 'team'>, role: Role) => s.team.seats[role];

/** Quarters you have watched them work. */
export const observed = (s: Pick<Session, 'quarter'>, e: Leader) => Math.max(0, s.quarter - e.since);

/** A rating as you can see it: a range around the truth that narrows the longer they work for you. */
export function shownRating(s: Pick<Session, 'quarter'>, e: Leader, k: RatingKey): { lo: number; mid: number; hi: number } {
  if (e.interim) return { lo: e.ratings[k], mid: e.ratings[k], hi: e.ratings[k] };
  const w = e.assess / Math.sqrt(1 + observed(s, e) / 2);
  const mid = clamp(e.ratings[k] + (e.seen[k] * w) / 1.28, 0, 100);
  return { lo: Math.round(clamp(mid - w, 0, 100)), mid: Math.round(mid), hi: Math.round(clamp(mid + w, 0, 100)) };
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
  return free.find((e) => e.role === 'chro') ?? free.sort((x, y) => y.ratings.leadership - x.ratings.leadership)[0] ?? null;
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
  if (e.interim || e.ratings.competence < 60 || e.loyalty >= 50) return 0;
  const base = 0.05 + 0.008 * (50 - e.loyalty);
  const trait = hasTrait(e, 'poachable') ? 2 : hasTrait(e, 'loyal') ? 0.25 : 1;
  return clamp(base * trait * (e.ratings.competence >= 80 ? 1.4 : 1), 0, 0.6);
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
  const c = (r: Role) => t.seats[r].ratings.competence / 100;
  const lead = leadershipOf(t);
  const k = EFFECT_SCALE;
  return {
    volume: 1 + k * 0.015 * (c('cmo') - 0.6),
    grossMargin: k * 0.005 * (c('coo') - 0.6),
    rd: 1 + k * 0.3 * (c('cto') - 0.6),
    recruiting: 1 + k * 0.25 * (c('chro') - 0.6),
    attrition: (1 - k * 0.2 * (c('chro') - 0.6)) * quitFactor(lead),
    morale: LEAD_MORALE * (lead - PAR) - CLASH_MORALE * clashes(t, quarter).length,
    opex: (teamCost(t) - BASE_TEAM_COST + presidentsCost(t)) / 4,
  };
}

// ------------------------------------------------------------------ the team's quarter

/** Stock reaction to a departure (log move): a sudden CFO exit hurts most; a named successor softens it. */
export function departureMove(e: Exec, successor: boolean): number {
  if (e.interim) return 0;
  const base = e.role === 'cfo' ? -0.045 : -0.012;
  return base * (0.5 + e.ratings.street / 100) * (successor ? 0.6 : 1);
}

/** Stock reaction to naming a new exec: the Street likes names it knows. */
export function hireMove(e: Exec): number {
  const k = e.role === 'cfo' ? 1.5 : 1;
  return k * (0.02 * (e.ratings.street - 55) / 100 + (hasTrait(e, 'streetDarling') ? 0.01 : 0));
}

/** This quarter's one-off costs and stock news from the team orders and any departure announced at the briefing. */
export function orderEffects(s: Session): { charge: number; opex: number; news: TeamNews[]; from: { rivalId: string; unitId?: string }[] } {
  const o = s.teamOrders;
  const t = s.team;
  const gp = presidentOrders(s);
  let charge = gp.charge;
  let opex = gp.opex;
  // The rivals whose people you hired this quarter.
  const from: { rivalId: string; unitId?: string }[] = [...gp.from];
  const news: TeamNews[] = t.news.filter((n) => n.quarter === s.quarter);
  const departing = new Set<Role>([...o.fire, ...(Object.keys(o.hire) as Role[])]);
  for (const role of departing) {
    const e = t.seats[role];
    if (e.interim) continue;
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
    news.push({ quarter: s.quarter, role, kind: 'hired', text: `New ${ROLE_INFO[role].title}: ${e.name}`, move: hireMove(e), credibility: (role === 'cfo' ? 0.04 : 0.01) * (e.ratings.street / 100 - 0.6) });
  }
  for (const role of o.retain) if (!departing.has(role)) opex += RETENTION_YEARS * payOf(t.seats[role]);
  if (o.settle.some((x) => x.pick === 'split')) opex += SPLIT_COST;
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
    if (e?.unitId) parts.push(`promoted ${e.name} to ${ROLE_INFO[role].title}${old.interim ? '' : ` in place of ${old.name}`}`);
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
  parts.push(...presidentsText(s));
  return parts.join('; ');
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
  const t: Team = { seats, incoming: { ...s.team.incoming }, settled: { ...s.team.settled }, ...(s.team.hidden ? { hidden: s.team.hidden } : {}), news: s.team.news.filter((n) => n.quarter > q), alumni: [...s.team.alumni] };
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
    if (x.by) t.peace = { quarter: q + 1, text: `${nameIn(s, x.by)} settled it between ${firstName(c.a)} and ${firstName(c.b)}: their turf is split. Cost: $${SPLIT_COST}M and a little goodwill.` };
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
  for (const r of ROLES) bump(seats[r], 0.05 * (65 - seats[r].loyalty));

  // Departures you ordered, and hires who join next quarter.
  const leave = (role: Role, why: Departure['why'], rival?: string) => {
    const e = seats[role];
    if (!e.interim) t.alumni.push(rival ? { exec: e, quarter: q, why, rival } : { exec: e, quarter: q, why });
    seats[role] = interimExec(role, q + 1);
  };
  for (const role of o.fire) leave(role, 'fired');
  for (const [role, id] of Object.entries(o.hire) as [Role, string][]) {
    const e = picked(s, role, id);
    if (!e) continue;
    leave(role, 'fired');
    // A promoted president keeps their history with you: you know them as well as you did.
    const { unitId, ...person } = e;
    t.incoming[role] = unitId ? { ...person, id: s.team.presidents![unitId]!.id } : { ...e, since: q + 1 };
  }

  // The leader a rival came for: kept at a price, talked round, or gone.
  const raid = raidOutcome(s);
  if (raid) {
    const e = raid.exec;
    const to = rivalSpec(raid.card.rivalId!).short;
    const name = raid.card.person!.name;
    const what = e ? `your ${ROLE_INFO[e.role].title}` : `who runs ${shortOf(raid.card.unitId!)}`;
    if (raid.how === 'left') {
      t.news.push({ quarter: q + 1, role: e?.role ?? 'coo', kind: 'poached', ...(e ? {} : { unitId: raid.card.unitId! }), text: `${name}, ${what}, left for ${to}`, move: e ? departureMove(e, false) : presidentExit(raid.president!.ratings.street), credibility: e?.role === 'cfo' ? -0.03 : 0 });
      if (e) leave(e.role, 'poached', raid.card.rivalId);
    } else {
      t.news.push({ quarter: q + 1, role: e?.role ?? 'coo', kind: 'stayed', text: `${name}, ${what}, turned ${to} down`, move: 0, credibility: 0 });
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
