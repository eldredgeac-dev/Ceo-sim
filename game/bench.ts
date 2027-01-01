/**
 * The bench (design doc §9.3): up-and-comers under the top jobs. You can coach them, move them up, or
 * lose them to a rival. Four at a time; a new one is spotted each year for every place that opened.
 * It also closes the year for every leader: who grew, who slipped, and what it did to their pay.
 * Deterministic: every draw comes from the seed.
 */
import { clamp } from '../engine/metrics';
import { Rng } from '../engine/rng';
import type { CompanyState } from '../engine/types';
import { PASSED_OVER, ROLES, ageFor, assessWidth, firstLook, freshName, hashOf, honestyTrait, inTeam, marketPay, normalOf, pickTraits, type Exec, type Role, type Team } from './execs';
import { COACH_SLOTS, STRETCH_QUARTERS, aged, resultsFor } from './growth';
import type { Leader } from './leaders';
import { asExec, namesOf, presidentPay, styleFrom, type President, type Style } from './presidents';
import { MATCH_RAISE, raidOutcome } from './raids';
import type { RivalState } from './rivals';
import type { Session } from './session';
import { JOB, blocked, craft, ovr, skillsFor, type Field, type Job } from './skills';

export interface Prospect extends Leader {
  initials: string;
  color: string;
  /** The top job they are being groomed for: their OVR is for this one. */
  track: Job;
  /** $M a year. */
  pay: number;
}

export const BENCH_SIZE = 4;
/** A candidate from the bench carries this before their own id. */
export const BENCH_ID = 'bench-';
/** An OVR at which they start to want a bigger job, and grow restless without one. */
export const READY = 66;
/** People you move up ask less than the market pays: you gave them the chance. */
export const LOYAL_ASK = 0.85;

const TRACKS: Job[] = ['cfo', 'cto', 'cmo', 'gc', 'chro', 'coo'];
const EXTRA: Record<Job, Field[]> = { cfo: ['operations'], coo: ['commercial'], cto: ['operations'], cmo: ['operations'], gc: ['finance'], chro: ['legal'], president: ['operations', 'commercial', 'finance'] };

function spot(seed: number, key: string, track: Job, quarter: number, taken: Set<string>, chro: number, pay = 1): Prospect {
  const rng = new Rng(hashOf(`${seed}|bench|${key}`));
  rng.next();
  const who = freshName(rng, taken);
  const first: Field = track === 'president' ? (rng.next() < 0.5 ? 'operations' : 'commercial') : JOB[track].needs[0]!;
  const more = EXTRA[track].filter((f) => f !== first);
  const background: Field[] = [first, ...(rng.next() < (track === 'president' ? 0.7 : 0.35) ? [more[Math.floor(rng.next() * more.length)]!] : [])];
  const skills = skillsFor(rng, track, clamp(50 + 6 * rng.normal(), 38, 64), clamp(50 + 9 * rng.normal(), 30, 75), background);
  const now = ovr({ skills, role: track });
  return {
    id: `up-${key}`,
    ...who,
    track,
    skills,
    seen: firstLook(rng),
    assess: 0.7 * assessWidth(60),
    background,
    age: ageFor(rng, 36, 3, 30, 43),
    // A strong CHRO spots better people.
    potential: Math.round(clamp(75 + 0.08 * (chro - 60) + 9 * rng.normal(), now + 4, 96)),
    seenPotential: rng.normal(),
    traits: [...pickTraits(rng, 1), ...honestyTrait(rng)],
    loyalty: Math.round(62 + 10 * rng.next()),
    since: quarter,
    pay: Math.max(0.1, Math.round(10 * (0.5 + 0.4 * rng.next()) * pay) / 10),
  };
}

/** The bench you inherit: two who could run a business, and two in different corporate seats. */
export function inheritedBench(seed: number, team: Team): Prospect[] {
  const taken = namesOf(team);
  const rng = new Rng(hashOf(`${seed}|bench-tracks`));
  rng.next();
  const a = Math.floor(rng.next() * 5);
  const b = (a + 1 + Math.floor(rng.next() * 4)) % 5;
  return (['president', 'president', TRACKS[a]!, TRACKS[b]!] as Job[]).map((t, i) => spot(seed, `0-${i}`, t, -4, taken, 60, team.pay));
}

/** The place a bench candidate has been picked for this quarter, if any. */
export const movingTo = (s: Pick<Session, 'teamOrders'>, id: string): { role?: Role; unitId?: string } | null => {
  const role = ROLES.find((r) => s.teamOrders.hire[r] === BENCH_ID + id);
  if (role) return { role };
  const unitId = Object.keys(s.teamOrders.gp ?? {}).find((u) => s.teamOrders.gp![u] === BENCH_ID + id);
  return unitId ? { unitId } : null;
};

/** Up-and-comers with the background for a top seat, as candidates. */
export const benchInsiders = (s: Session, role: Role): Exec[] =>
  (s.team.bench ?? [])
    .filter((b) => !blocked(b, role) && [undefined, role].includes(movingTo(s, b.id)?.role) && !movingTo(s, b.id)?.unitId)
    .map((b) => ({ ...asExec(b, role, s.team.pay), id: BENCH_ID + b.id, bench: true, loyalty: clamp(b.loyalty + 15, 0, 100) }));

/** Up-and-comers who could run a unit. */
export const benchPresidents = (s: Session, unitId: string): President[] =>
  (s.team.bench ?? [])
    .filter((b) => {
      const to = movingTo(s, b.id);
      return !blocked(b, 'president') && (!to || to.unitId === unitId);
    })
    .map((b) => {
      const { track: _track, ...p } = b;
      return { ...p, id: BENCH_ID + b.id, unitId, style: styleFrom(b.background, b.id), from: 'bench', loyalty: clamp(b.loyalty + 15, 0, 100), pay: Math.round(10 * Math.max(LOYAL_ASK * (s.team.pay ?? 1) * presidentPay(craft(p)), 1.2 * b.pay)) / 10 };
    });

/** How they would run a business, now and after a move up: none for someone who can't run one. */
export const benchStyle = (b: Prospect): Style | null => (blocked(b, 'president') ? null : styleFrom(b.background, b.id));

/** Who is asking for a bigger job. */
export const restless = (b: Prospect) => ovr(b) >= READY;

/** The bench after a quarter: people move up, a rival's offer ends one way or the other, and the ones who wait too long sour. */
export function closeBench(s: Session): Prospect[] {
  const raid = raidOutcome(s);
  return (s.team.bench ?? []).flatMap((b) => {
    if (movingTo(s, b.id)) return [];
    let [loyalty, pay] = [b.loyalty, b.pay];
    if (raid?.prospect?.id === b.id) {
      if (raid.how === 'left') return [];
      loyalty += raid.how === 'matched' ? 20 : 5;
      if (raid.how === 'matched') pay = Math.round(10 * pay * (1 + MATCH_RAISE)) / 10;
    }
    loyalty += restless(b) ? -2.5 : 0.05 * (65 - loyalty);
    return [{ ...b, pay, loyalty: clamp(loyalty, 0, 100) }];
  });
}

/** Everyone a quarter older in your company: coaching counts up, and after the fourth quarter the year's growth lands. */
export function develop(s: Session, t: Team, after: CompanyState, rivals: RivalState[]): Team {
  const here = new Set([...ROLES.map((r) => t.seats[r].id), ...ROLES.flatMap((r) => t.incoming[r]?.id ?? []), ...Object.values(t.presidents ?? {}).map((p) => p.id), ...(t.bench ?? []).map((b) => b.id)]);
  const coaching = (t.coaching ?? []).filter((id) => here.has(id)).slice(0, COACH_SLOTS);
  const q = s.quarter;
  const yearEnd = q % 4 === 3;
  const coach = <T extends Leader>(x: T): T => {
    const e = t.sore?.includes(x.id) ? { ...x, loyalty: clamp(x.loyalty - PASSED_OVER, 0, 100) } : x;
    return coaching.includes(e.id) ? { ...e, coached: (e.coached ?? 0) + 1, loyalty: clamp(e.loyalty + 1.5, 0, 100) } : e;
  };
  const step = <T extends Leader>(e: T, results: number, mentor?: number): T => {
    const now = coach(e);
    if (!yearEnd || now.interim) return now;
    return aged(now, { results, stretch: now.stretchFrom !== undefined && q - now.stretchFrom < STRETCH_QUARTERS, ...(mentor !== undefined ? { mentor } : {}) }, q, normalOf(`${s.seed}|growth|${q}|${e.id}`));
  };
  const company = yearEnd ? resultsFor(after, rivals) : 0;
  // Someone who got better is worth more, and hears so from headhunters: half of it reaches their pay.
  const raise = (was: number, now: number) => (now > was ? 1 + 0.5 * (now / was - 1) : 1);
  const exec = (e: Exec): Exec => {
    const n = step(e, company);
    if (n === e || !yearEnd || e.interim) return n;
    const k = raise(marketPay(e.role, ovr(e)), marketPay(e.role, ovr(n)));
    return { ...n, salary: Math.round(10 * e.salary * k) / 10, equity: Math.round(10 * e.equity * k) / 10 };
  };
  const seats = Object.fromEntries(ROLES.map((r) => [r, exec(t.seats[r])])) as Team['seats'];
  // Someone on their way up from inside grew this year too. A hire from outside starts fresh.
  const incoming = Object.fromEntries(Object.entries(t.incoming).map(([r, e]) => [r, e!.known !== undefined ? exec(e!) : e!]));
  const presidents = Object.fromEntries(
    Object.entries(t.presidents ?? {}).map(([id, p]) => {
      const n = p.since > q ? coach(p) : step(p, yearEnd ? resultsFor(after, rivals, id) : 0);
      return [id, yearEnd ? { ...n, pay: Math.round(10 * p.pay * raise(presidentPay(craft(p)), presidentPay(craft(n)))) / 10 } : n];
    }),
  );
  const boss = (b: Prospect) => (b.track === 'president' ? t.seats.coo : t.seats[b.track]).skills.leadership;
  const bench = (t.bench ?? []).map((b) => step(b, company, boss(b)));
  const out: Team = { ...t, seats, incoming, presidents, bench, coaching };
  delete out.sore;
  if (yearEnd && bench.length < BENCH_SIZE) {
    const taken = namesOf(out);
    for (let i = 0; bench.length < BENCH_SIZE; i++) {
      // Fill the gap that matters most: someone who could run a business first, then a seat nobody is learning.
      const rng = new Rng(hashOf(`${s.seed}|bench-next|${q}|${i}`));
      rng.next();
      const open = TRACKS.filter((x) => !bench.some((b) => b.track === x));
      const track = bench.filter((b) => b.track === 'president').length < 2 ? 'president' : open[Math.floor(rng.next() * open.length)]!;
      bench.push(spot(s.seed, `${q + 1}-${i}`, track, q + 1, taken, craft(t.seats.chro), t.pay));
    }
  }
  return out;
}

/** Everyone who changed in the year just closed, biggest first. */
export function yearChanges(s: Pick<Session, 'team' | 'quarter'>): { e: Leader; job: string; delta: number }[] {
  const t = s.team;
  const last = (e: Leader) => e.year && s.quarter - e.year.quarter <= 4;
  return [...ROLES.map((r) => t.seats[r]), ...Object.values(t.presidents ?? {}), ...(t.bench ?? [])]
    .filter(last)
    .map((e) => ({ e, job: e.role ?? 'x', delta: Math.round(e.year!.to) - Math.round(e.year!.from) }))
    .sort((a, b) => b.delta - a.delta);
}
