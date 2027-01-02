/**
 * Poaching (design doc §9.3). Rivals make offers to your leaders, executives and group presidents alike,
 * and you answer: match the offer, make your case, or let them go. Stars and unhappy people draw most of
 * the calls, a weak stock draws more, and so does hiring away one of a rival's own.
 *
 * The card carries everything it needs (who, for whom, their pay, the odds, the luck), so a replay in which
 * that person has already left still reads the same and simply does nothing.
 */
import { movedTo } from './execs';
import { clamp } from '../engine/metrics';
import type { Rng } from '../engine/rng';
import { ROLES, ROLE_INFO, hasTrait, payOf, poachChance, type Exec, type Role, type Team } from './execs';
import { movingTo, type Prospect } from './bench';
import type { Leader } from './leaders';
import { crossedTo, deputyOf, hiredPresident, promotedTo, type President } from './presidents';
import { rivalUnitRevenue } from './rivals';
import { momentum, stockPoaching } from './stock';
import type { CardState, Session } from './session';
import { atCraft, craft, ovr, type Skills } from './skills';

/** The person a rival is after. */
export interface Target {
  id: string;
  name: string;
  /** Their seat, for an executive; the card's unit, for a group president. */
  role?: Role;
  /** One of your up-and-comers. */
  bench?: boolean;
  /** What you pay them ($M a year). */
  pay: number;
  /** Odds they stay if you only ask. */
  stays: number;
}

/** Matching an offer: a payment now in years of pay, and a raise for good. */
export const MATCH_YEARS = 1.5;
export const MATCH_RAISE = 0.25;
/** At most one raid this often, and none in your first quarters. */
export const RAID_GAP = 4;
export const RAID_START = 3;
/** What whoever takes an executive's seat is like, on average: for the forecast of losing one. */
const NEXT_EXEC = 58;

/** Odds that asking is enough: how they feel about you, their nature, and how the stock is doing. */
const staysOdds = (s: Session, e: Leader & { held?: number }) => clamp(0.12 + 0.0075 * e.loyalty + (hasTrait(e, 'loyal') ? 0.2 : 0) - (hasTrait(e, 'poachable') ? 0.2 : 0) + (isHeld(s, e) ? 0.15 : 0) + 0.004 * (s.workforce.morale - 65) + 0.3 * momentum(s), 0.1, 0.92);
/** A retention grant still holds them. */
export const isHeld = (s: Pick<Session, 'quarter'>, e: { held?: number }) => (e.held ?? -1) >= s.quarter;
/** A rival's pull on your people as a whole: headhunters go where morale is low. */
export const moralePull = (morale: number) => clamp(1 + 0.025 * (65 - morale), 0.6, 1.9);

/** Who a rival might call, and how tempting each is. The CHRO runs the answer, so nobody calls them. */
function shortlist(s: Session): { w: number; role?: Role; unitId?: string; target: Target }[] {
  const pull = (e: Leader & { held?: number }) =>
    Math.max(0, (ovr(e) - 50) / 25) * (e.loyalty < 50 ? 1 + (50 - e.loyalty) / 12 : 1) * (hasTrait(e, 'poachable') ? 2 : hasTrait(e, 'loyal') ? 0.4 : 1) * (isHeld(s, e) ? 0.4 : 1);
  const execs = ROLES.filter((r) => r !== 'chro' && !s.team.seats[r].interim && s.team.seats[r].since < s.quarter - 1).map((role) => {
    const e = s.team.seats[role];
    return { w: pull(e), role, target: { id: e.id, name: e.name, role, pay: payOf(e), stays: staysOdds(s, e) } };
  });
  const presidents = Object.values(s.team.presidents ?? {})
    .filter((p) => p.since < s.quarter - 1)
    .map((p) => ({ w: pull(p), unitId: p.unitId, target: { id: p.id, name: p.name, pay: p.pay, stays: staysOdds(s, p) } }));
  // Headhunters bet on the young too: the higher they could go, the likelier the call.
  const bench = (s.team.bench ?? [])
    .filter((b) => b.since < s.quarter - 1)
    .map((b) => ({ w: 0.55 * Math.max(0, (b.potential - 66) / 25) * (b.loyalty < 50 ? 1 + (50 - b.loyalty) / 12 : 1) * (hasTrait(b, 'poachable') ? 2 : hasTrait(b, 'loyal') ? 0.4 : 1), target: { id: b.id, name: b.name, bench: true, pay: b.pay, stays: staysOdds(s, b) } }));
  return [...execs, ...presidents, ...bench].filter((x) => x.w > 0);
}

/** Odds a rival comes for one of your leaders this quarter. */
export function raidOdds(s: Session): number {
  if (s.quarter < RAID_START || s.quarter - (s.dealt.raid ?? -99) < RAID_GAP || !shortlist(s).length) return 0;
  const unhappy = Math.max(...ROLES.map((r) => (r === 'chro' ? 0 : poachChance(s.team.seats[r]))));
  const provoked = (s.flags.raidedUntil ?? -1) >= s.quarter ? 1.6 : 1;
  // Star leaders under a retention grant are off the market, so fewer calls come at all.
  const list = shortlist(s);
  const free = list.reduce((a, x) => a + x.w, 0) / list.reduce((a, x) => a + x.w / (heldNow(s, x) ? 0.4 : 1), 0);
  return clamp((0.34 + 0.5 * unhappy) * free * moralePull(s.workforce.morale) * stockPoaching(momentum(s)) * provoked, 0, 0.8);
}

const heldNow = (s: Session, x: { role?: Role; unitId?: string }) => isHeld(s, x.role ? s.team.seats[x.role] : x.unitId ? s.team.presidents![x.unitId]! : {});

/** Put a target, a rival and the luck on the card. */
export function setUpRaid(s: Session, c: CardState, rng: Rng): void {
  const list = shortlist(s);
  delete c.unitId;
  if (!list.length || !s.rivals.length) return;
  let x = rng.next() * list.reduce((a, t) => a + t.w, 0);
  const t = list.find((y) => (x -= y.w) <= 0) ?? list.at(-1)!;
  if (t.unitId) c.unitId = t.unitId;
  c.person = t.target;
  // The rival with the most to gain: the biggest in that business, or any for a corporate seat. One who trusts you hardly ever calls.
  const size = (id: string) => {
    const r = s.rivals.find((x) => x.id === id)!;
    return (t.unitId ? rivalUnitRevenue(r, t.unitId) : 1) * (r.boss ? clamp(1 - r.boss.mind / 30, 0.05, 2.5) : 1);
  };
  let y = rng.next() * s.rivals.reduce((a, r) => a + size(r.id), 0);
  c.rivalId = c.planned ? c.rivalId! : (s.rivals.find((r) => (y -= size(r.id)) <= 0) ?? s.rivals[0]!).id;
  c.roll = rng.next();
}

/** "your COO", or "who runs Electronics". */
export const seatOf = (c: CardState, unitShort: string) => (c.person?.role ? ROLE_INFO[c.person.role].title : `${unitShort} president`);

/** The person, if they still hold the seat in this run of the game. */
export function targetNow(t: Team, c: CardState): { exec?: Exec; president?: President; prospect?: Prospect } | null {
  if (!c.person) return null;
  if (c.person.bench) {
    const prospect = t.bench?.find((b) => b.id === c.person!.id);
    return prospect ? { prospect } : null;
  }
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
export function disruption(p: { exec?: Exec; president?: President; prospect?: Prospect }): number {
  // Nobody's customers know the bench yet.
  if (p.prospect) return 0;
  if (p.president) return 0.01 * clamp((craft(p.president) - 50) / 50, 0, 1);
  return 0.003 * clamp((craft(p.exec!) - 55) / 45, 0, 1);
}

export interface RaidResult {
  card: CardState;
  exec?: Exec;
  president?: President;
  prospect?: Prospect;
  how: 'matched' | 'stayed' | 'left';
}

/** How this quarter's raid ends, or null if there is none (or they had already gone). */
export function raidOutcome(s: Session): RaidResult | null {
  const card = s.cards.find((c) => c.kind === 'raid');
  const who = card && targetNow(s.team, card);
  if (!card || !who) return null;
  const choice = card.choice ?? 'pass';
  if (who.prospect && movingTo(s, who.prospect.id)) return null;
  // Someone you are replacing anyway doesn't need an answer.
  if (who.exec && (s.teamOrders.fire.includes(who.exec.role) || s.teamOrders.hire[who.exec.role] || movedTo(s, who.exec.role))) return null;
  if (who.president && (hiredPresident(s, who.president.unitId) || promotedTo(s, who.president.unitId) || crossedTo(s, who.president.unitId))) return null;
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
  // Someone from the bench runs nothing yet.
  if (who.prospect) return t;
  const mix = (now: number, next: number) => (1 - gone) * now + gone * next;
  const blend = (a: Skills, b: Skills) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, mix(v, b[k as keyof Skills])])) as Skills;
  const raise = card.choice === 'match' ? 1 + MATCH_RAISE : 1;
  if (who.president) {
    const p = who.president;
    const d = deputyOf(s, p.unitId, s.quarter + 1);
    return { ...t, presidents: { ...t.presidents, [p.unitId]: { ...p, skills: blend(p.skills, d.skills), pay: mix(p.pay * raise, d.pay) } } };
  }
  const e = who.exec!;
  const skills = blend(e.skills, atCraft(e, NEXT_EXEC, NEXT_EXEC).skills);
  return { ...t, seats: { ...t.seats, [e.role]: { ...e, skills, salary: e.salary * mix(raise, 0.9), equity: e.equity * mix(raise, 0.9) } } };
}
