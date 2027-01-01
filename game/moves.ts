/**
 * Moving people up and filling the job they leave (design doc §9.2). A move is one line in the team orders. When the person
 * already has a job here, that job opens, and whoever takes it may open another: the moves that follow from one another are a
 * chain, shown, confirmed and called off together. Pure: it reads and writes team orders, and the quarter's end carries them out.
 */
import { BENCH_ID, type Prospect } from './bench';
import { ROLES, ROLE_INFO, SEVERANCE_YEARS, everyone, execSigning, isYours, payOf, rangeText, shownOvr, type Exec, type Role, type TeamOrders } from './execs';
import { crossers, deputyOf, presidentMarket, signingFee, styleFit, type President } from './presidents';
import type { Session } from './session';

/** A job: a top seat, or running a business. */
export type Job = { role: Role; unitId?: undefined } | { unitId: string; role?: undefined };
export type Person = Exec | President;

const same = (a: Job | null, b: Job | null) => !!a && !!b && a.role === b.role && a.unitId === b.unitId;
const orderOf = (o: TeamOrders, j: Job): string | undefined => (j.role ? o.hire[j.role] : o.gp?.[j.unitId!]);
const drop = (o: TeamOrders, j: Job): TeamOrders =>
  j.role
    ? { ...o, hire: Object.fromEntries(Object.entries(o.hire).filter(([r]) => r !== j.role)) }
    : { ...o, gp: Object.fromEntries(Object.entries(o.gp ?? {}).filter(([u]) => u !== j.unitId)) };
const ordered = (o: TeamOrders): Job[] => [...ROLES.filter((role) => o.hire[role]).map((role) => ({ role })), ...Object.keys(o.gp ?? {}).map((unitId) => ({ unitId }))];

/** The job someone leaves behind, going by the id they are ordered under. Nobody leaves one from the bench, or from outside. */
export function leavesBehind(id: string): Job | null {
  const [, kind, rest] = /^(promote|unit|seat)-(.+)$/.exec(id) ?? [];
  return !kind ? null : kind === 'seat' ? { role: rest as Role } : { unitId: rest! };
}
/** The id to order one of your own under, for a new job. */
export const idFor = (from: Job | Pick<Prospect, 'id'>, to: Job): string => ('id' in from ? BENCH_ID + from.id : from.role ? `seat-${from.role}` : to.role ? `promote-${from.unitId}` : `unit-${from.unitId}`);

/** Call off a move, and the moves that only filled the job it left. */
export function without(o: TeamOrders, j: Job): TeamOrders {
  const id = orderOf(o, j);
  if (!id) return o;
  const out = drop(o, j);
  const left = leavesBehind(id);
  const next = left && orderOf(out, left);
  // Two people swapping jobs: this one goes, the move that opened this job stays.
  return !left || !next || same(leavesBehind(next), j) ? out : without(out, left);
}

/** Put someone in a job. What was planned for that job, or for them, is called off. */
export function put(o: TeamOrders, j: Job, id: string): TeamOrders {
  let out = without(o, j);
  for (const k of ordered(out)) if (orderOf(out, k) === id) out = without(out, k);
  out = j.role ? { ...out, hire: { ...out.hire, [j.role]: id } } : { ...out, gp: { ...out.gp, [j.unitId!]: id } };
  const from = leavesBehind(id);
  const roles = [j.role, from?.role];
  const keep = out.keep?.filter((u) => u !== j.unitId && u !== from?.unitId);
  return { ...out, fire: out.fire.filter((r) => !roles.includes(r)), retain: out.retain.filter((r) => !roles.includes(r)), ...(keep ? { keep } : {}) };
}

/** The same game with other orders on the table. */
export const withOrders = (s: Session, teamOrders: TeamOrders): Session => ({ ...s, teamOrders });
const holder = (s: Session, j: Job): Person | undefined => (j.role ? s.team.seats[j.role] : s.team.presidents?.[j.unitId!]);
export const jobName = (s: Session, j: Job): string => (j.role ? ROLE_INFO[j.role].title : s.state.config.units.find((u) => u.id === j.unitId)!.short);

/** Everyone who could take a job now: your own people first come as they are found, then sorted for the screen. */
export const field = (s: Session, j: Job): Person[] => (j.role ? everyone(s, j.role) : [...presidentMarket(s, j.unitId!), ...crossers(s, j.unitId!)]);
const ofUnit = (p: Person): p is President => 'style' in p;
export type Source = 'bench' | 'leaders' | 'outside';
export const sourceOf = (p: Person): Source => (ofUnit(p) ? (p.from === 'bench' || p.from === 'deputy' ? 'bench' : p.from === 'own' ? 'leaders' : 'outside') : p.bench ? 'bench' : isYours(p) ? 'leaders' : 'outside');
/** When you would first have known them: your own people now, the rest from the day they start. */
export const knownAt = (s: Session, p: Person): number => (sourceOf(p) === 'outside' || (ofUnit(p) && p.from === 'deputy') ? p.since : s.quarter);
export const askOf = (p: Person): number => (ofUnit(p) ? p.pay : payOf(p));
export const signingOf = (p: Person): number => (ofUnit(p) ? signingFee(p) : execSigning(p));

export interface Move {
  job: Job;
  /** The person, and the job they leave open. */
  who: Person;
  from: Job | null;
  /** Who leaves the company to make room, and their severance. */
  out?: { name: string; severance: number };
  /** One-off cost: that severance, and signing them. */
  cost: number;
  /** Nobody was picked: the deputy steps up by default. */
  byDefault?: boolean;
}

/** The move into a job as ordered, or null if there is none. */
function moveInto(s: Session, j: Job): Move | null {
  const id = orderOf(s.teamOrders, j);
  const who = id ? field(s, j).find((p) => p.id === id) : undefined;
  if (!id || !who) return null;
  const old = holder(s, j);
  // Someone who takes another job here isn't leaving.
  const stays = ordered(s.teamOrders).some((k) => same(leavesBehind(orderOf(s.teamOrders, k)!), j));
  const severance = old && !old.interim && !stays ? SEVERANCE_YEARS * askOf(old) : 0;
  return { job: j, who, from: leavesBehind(id), ...(severance ? { out: { name: old!.name, severance } } : {}), cost: severance + signingOf(who) };
}

/** A job and every move that follows from filling it. `open` is the one still waiting for someone. */
export function chainFrom(s: Session, start: Job): { moves: Move[]; open: Job | null } {
  const moves: Move[] = [];
  let j: Job | null = start;
  while (j) {
    const m = moveInto(s, j);
    if (!m) return { moves, open: moves.length ? j : null };
    moves.push(m);
    j = m.from && !moves.some((x) => same(x.job, m.from)) ? m.from : null;
  }
  return { moves, open: null };
}

/** Every chain on the table. A business nobody was picked for goes to its deputy, and the chain says so. */
export function chains(s: Session): Move[][] {
  const jobs = ordered(s.teamOrders);
  const opened = jobs.map((j) => leavesBehind(orderOf(s.teamOrders, j)!));
  const seen: Job[] = [];
  const out: Move[][] = [];
  // Start from the jobs nobody here left open. What is left after that are swaps, which have no start.
  for (const j of [...jobs.filter((x) => !opened.some((y) => same(x, y))), ...jobs]) {
    if (seen.some((x) => same(x, j))) continue;
    const { moves, open } = chainFrom(s, j);
    if (open?.unitId) moves.push({ job: open, who: deputyOf(s, open.unitId, s.quarter + 1), from: null, cost: 0, byDefault: true });
    seen.push(...moves.map((m) => m.job));
    if (moves.length) out.push(moves);
  }
  return out;
}
export const cancelChain = (o: TeamOrders, chain: Move[]): TeamOrders => chain.reduce((a, m) => drop(a, m.job), o);

/** OVR in the job, as you can see it. */
export const ovrFor = (s: Session, p: Person) => shownOvr({ quarter: knownAt(s, p) }, p);

/** Whether someone suits a job, and why: style against the unit's direction, or how they compare with whoever had the seat. */
export function fitFor(s: Session, j: Job, p: Person): { good: boolean; text: string } {
  if (j.unitId && ofUnit(p)) return styleFit(p.style, s.postures[j.unitId] ?? s.book[j.unitId]!.posture);
  const old = holder(s, j);
  const mine = ovrFor(s, p).mid;
  if (!old || old.interim) return { good: mine >= 60, text: mine >= 60 ? 'Good fit: solid at this job.' : 'Poor fit: below 60 at this job.' };
  const was = shownOvr(s, old).mid;
  const range = `OVR ${rangeText(shownOvr(s, old))}`;
  const name = old.name.split(' ')[0]!;
  return mine > was ? { good: true, text: `Good fit: better at this job than ${name} (${range}).` } : mine === was ? { good: true, text: `Good fit: as good at this job as ${name} (${range}).` } : { good: false, text: `A step down: ${name} is ${range} at this job.` };
}

/** Who the HR chief would put in a job, going by what they can see. They don't open another job to fill this one. */
export function hrPick(s: Session, j: Job): Person | undefined {
  const score = (p: Person) => ovrFor(s, p).mid + (j.unitId && fitFor(s, j, p).good ? 5 : 0) + (sourceOf(p) === 'bench' ? 3 : 0) - (signingOf(p) ? 4 : 0);
  const free = field(s, j).filter((p) => {
    const left = leavesBehind(p.id);
    // Someone losing their job to this very move can take it without leaving a gap.
    return !left || !!orderOf(s.teamOrders, left);
  });
  return [...free].sort((a, b) => score(b) - score(a))[0];
}
