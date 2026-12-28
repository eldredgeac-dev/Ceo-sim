/**
 * Poaching (design doc §9.3). Rivals make offers to your leaders, executives and group presidents alike,
 * and you answer: match the offer, make your case, or let them go. Stars and unhappy people draw most of
 * the calls, a weak stock draws more, and so does hiring away one of a rival's own.
 *
 * The card carries everything it needs (who, for whom, their pay, the odds, the luck), so a replay in which
 * that person has already left still reads the same and simply does nothing.
 */
import { clamp } from '../engine/metrics';
import type { Rng } from '../engine/rng';
import { ROLES, ROLE_INFO, hasTrait, payOf, poachChance, type Exec, type Role, type Team } from './execs';
import { deputyOf, hiredPresident, type President } from './presidents';
import { rivalUnitRevenue } from './rivals';
import { momentum, stockPoaching } from './stock';
import type { CardState, Session } from './session';

/** The person a rival is after. */
export interface Target {
  id: string;
  name: string;
  /** Their seat, for an executive; the card's unit, for a group president. */
  role?: Role;
  /** What you pay them ($M a year). */
  pay: number;
  /** Odds they stay if you only ask. */
  stays: number;
}

/** Matching an offer: a payment now in years of pay, and a raise for good. */
export const MATCH_YEARS = 1.5;
export const MATCH_RAISE = 0.25;
/** At most one raid this often, and none in your first quarters. */
export const RAID_GAP = 6;
export const RAID_START = 3;
/** What whoever takes an executive's seat is like, on average: for the forecast of losing one. */
const NEXT_EXEC = 58;

/** Odds that asking is enough: how they feel about you, their nature, and how the stock is doing. */
const staysOdds = (s: Session, loyalty: number, e?: Exec) => clamp(0.12 + 0.0075 * loyalty + (e && hasTrait(e, 'loyal') ? 0.2 : 0) - (e && hasTrait(e, 'poachable') ? 0.2 : 0) + 0.3 * momentum(s), 0.1, 0.92);

/** Who a rival might call, and how tempting each is. The CHRO runs the answer, so nobody calls them. */
function shortlist(s: Session): { w: number; role?: Role; unitId?: string; target: Target }[] {
  const pull = (skill: number, loyalty: number) => Math.max(0, (skill - 50) / 25) * (loyalty < 50 ? 1 + (50 - loyalty) / 12 : 1);
  const execs = ROLES.filter((r) => r !== 'chro' && !s.team.seats[r].interim && s.team.seats[r].since < s.quarter - 1).map((role) => {
    const e = s.team.seats[role];
    const w = pull(e.ratings.competence, e.loyalty) * (hasTrait(e, 'poachable') ? 2 : hasTrait(e, 'loyal') ? 0.4 : 1);
    return { w, role, target: { id: e.id, name: e.name, role, pay: payOf(e), stays: staysOdds(s, e.loyalty, e) } };
  });
  const presidents = Object.values(s.team.presidents ?? {})
    .filter((p) => p.since < s.quarter - 1)
    .map((p) => ({ w: pull(p.skill, p.loyalty), unitId: p.unitId, target: { id: p.id, name: p.name, pay: p.pay, stays: staysOdds(s, p.loyalty) } }));
  return [...execs, ...presidents].filter((x) => x.w > 0);
}

/** Odds a rival comes for one of your leaders this quarter. */
export function raidOdds(s: Session): number {
  if (s.quarter < RAID_START || s.quarter - (s.dealt.raid ?? -99) < RAID_GAP || !shortlist(s).length) return 0;
  const unhappy = Math.max(...ROLES.map((r) => (r === 'chro' ? 0 : poachChance(s.team.seats[r]))));
  const provoked = (s.flags.raidedUntil ?? -1) >= s.quarter ? 1.6 : 1;
  return clamp((0.26 + 0.5 * unhappy) * stockPoaching(momentum(s)) * provoked, 0, 0.8);
}

/** Put a target, a rival and the luck on the card. */
export function setUpRaid(s: Session, c: CardState, rng: Rng): void {
  const list = shortlist(s);
  delete c.unitId;
  if (!list.length || !s.rivals.length) return;
  let x = rng.next() * list.reduce((a, t) => a + t.w, 0);
  const t = list.find((y) => (x -= y.w) <= 0) ?? list.at(-1)!;
  if (t.unitId) c.unitId = t.unitId;
  c.person = t.target;
  // The rival with the most to gain: the biggest in that business, or any for a corporate seat.
  const size = (id: string) => (t.unitId ? rivalUnitRevenue(s.rivals.find((r) => r.id === id)!, t.unitId) : 1);
  let y = rng.next() * s.rivals.reduce((a, r) => a + size(r.id), 0);
  c.rivalId = (s.rivals.find((r) => (y -= size(r.id)) <= 0) ?? s.rivals[0]!).id;
  c.roll = rng.next();
}

/** "your COO", or "who runs Electronics". */
export const seatOf = (c: CardState, unitShort: string) => (c.person?.role ? ROLE_INFO[c.person.role].title : `${unitShort} president`);

/** The person, if they still hold the seat in this run of the game. */
export function targetNow(t: Team, c: CardState): { exec?: Exec; president?: President } | null {
  if (!c.person) return null;
  if (c.person.role) {
    const exec = t.seats[c.person.role];
    return exec.id === c.person.id ? { exec } : null;
  }
  const president = c.unitId ? t.presidents?.[c.unitId] : undefined;
  return president?.id === c.person.id ? { president } : null;
}

/** How far a choice loses them: 1 gone, 0 stays; in a forecast, the odds. */
export function leaves(c: CardState, choice: string, preview: boolean): number {
  if (choice === 'match') return 0;
  if (choice === 'case') return preview ? 1 - c.person!.stays : (c.roll ?? 0) < c.person!.stays ? 0 : 1;
  return 1;
}

/** Volume that walks out with them: a president takes customers from one unit, an executive a little from every unit. */
export function disruption(p: { exec?: Exec; president?: President }): number {
  if (p.president) return 0.01 * clamp((p.president.skill - 50) / 50, 0, 1);
  return 0.003 * clamp((p.exec!.ratings.competence - 55) / 45, 0, 1);
}

export interface RaidResult {
  card: CardState;
  exec?: Exec;
  president?: President;
  how: 'matched' | 'stayed' | 'left';
}

/** How this quarter's raid ends, or null if there is none (or they had already gone). */
export function raidOutcome(s: Session): RaidResult | null {
  const card = s.cards.find((c) => c.kind === 'raid');
  const who = card && targetNow(s.team, card);
  if (!card || !who) return null;
  const choice = card.choice ?? 'pass';
  // Someone you are replacing anyway doesn't need an answer.
  if (who.exec && (s.teamOrders.fire.includes(who.exec.role) || s.teamOrders.hire[who.exec.role])) return null;
  if (who.president && hiredPresident(s, who.president.unitId)) return null;
  return { card, ...who, how: choice === 'match' ? 'matched' : leaves(card, choice, false) ? 'left' : 'stayed' };
}

/** The team a forecast should expect after this quarter: the raid at its odds, and new presidents in place. */
export function teamAhead(s: Session, cards: CardState[]): Team {
  let t = s.team;
  const gp = Object.keys(s.teamOrders.gp ?? {});
  if (gp.length) t = { ...t, presidents: { ...t.presidents, ...Object.fromEntries(gp.flatMap((id) => { const p = hiredPresident(s, id); return p ? [[id, { ...p, since: s.quarter + 1 }]] : []; })) } };
  const card = cards.find((c) => c.kind === 'raid');
  const who = card && targetNow(t, card);
  if (!card || !who) return t;
  const gone = leaves(card, card.choice ?? 'pass', true);
  const mix = (now: number, next: number) => (1 - gone) * now + gone * next;
  const raise = card.choice === 'match' ? 1 + MATCH_RAISE : 1;
  if (who.president) {
    const p = who.president;
    const d = deputyOf(s, p.unitId, s.quarter + 1);
    return { ...t, presidents: { ...t.presidents, [p.unitId]: { ...p, skill: mix(p.skill, d.skill), pay: mix(p.pay * raise, d.pay) } } };
  }
  const e = who.exec!;
  const next = { competence: NEXT_EXEC, leadership: NEXT_EXEC, integrity: NEXT_EXEC, street: NEXT_EXEC };
  const ratings = Object.fromEntries(Object.entries(e.ratings).map(([k, v]) => [k, mix(v, next[k as keyof typeof next])])) as unknown as Exec['ratings'];
  return { ...t, seats: { ...t.seats, [e.role]: { ...e, ratings, salary: e.salary * mix(raise, 0.9), equity: e.equity * mix(raise, 0.9) } } };
}
