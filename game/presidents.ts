/**
 * Group presidents (design doc §9.2): one runs each business. Skill moves the unit's growth and gross
 * margin a little each year, and style decides which posture brings out their best: a grower on Invest,
 * an operator on Maintain or Harvest, a fixer on Fix. The effect goes through the posture book (bu.ts),
 * so it builds over a year or two like everything else about a unit.
 *
 * They have the same four ratings and two traits as an executive (leaders.ts), read and run their own
 * unit's cards, draft its posture each year, forecast its sales, and can be promoted to a top seat.
 *
 * You can replace one with their deputy, an outsider or the person running the same business at a rival,
 * and rivals can come for yours (raids.ts). Deterministic: every draw comes from the seed.
 */
import { clamp } from '../engine/metrics';
import { Rng } from '../engine/rng';
import type { CompanyState } from '../engine/types';
import { buAdvice, type Lift, type Posture } from './bu';
import { DARLING_STREET, RETENTION_YEARS, ROLES, SEVERANCE_YEARS, TRAIT_IDS, assessWidth, contradicts, execPay, freshName, hasTrait, hashOf, inTeam, normalOf, shownRating, type Exec, type Ratings, type Role, type Team, type Trait } from './execs';
import { LEAD_MARGIN, PAR, type Leader } from './leaders';
import { MATCH_RAISE, raidOutcome } from './raids';
import { rivalSpec } from './rivals';
import type { Session } from './session';

export type Style = 'grower' | 'operator' | 'fixer';
export const STYLE: Record<Style, { label: string; suits: Posture[]; blurb: string; best: string }> = {
  grower: { label: 'Grower', suits: ['invest'], blurb: 'Best when you invest: adds growth.', best: 'Invest' },
  operator: { label: 'Operator', suits: ['maintain', 'harvest', 'exit'], blurb: 'Best on Maintain or Harvest: adds margin.', best: 'Maintain or Harvest' },
  fixer: { label: 'Fixer', suits: ['fix'], blurb: 'Best in a turnaround: Fix wins more margin.', best: 'Fix' },
};
const STYLES = Object.keys(STYLE) as Style[];

export interface President extends Leader {
  unitId: string;
  initials: string;
  color: string;
  style: Style;
  /** $M a year. */
  pay: number;
  /** Where they come from, for a candidate or a hire. */
  from?: 'deputy' | string;
  /** A retention grant holds them until this quarter: rivals call half as often, and asking works better. */
  held?: number;
}
export type Presidents = Record<string, President>;

/** The skill that neither helps nor hurts a unit. */
export const PAR_SKILL = 60;
/** What each point of skill adds once it has fully worked: growth a year, and gross margin. */
const GROWTH_PER_POINT = 0.00015;
const MARGIN_PER_POINT = 0.0001;
/** What a style adds on the posture that suits it. */
const FIT: Record<Style, Lift> = { grower: { trend: 0.003, margin: 0 }, operator: { trend: 0, margin: 0.002 }, fixer: { trend: 0, margin: 0.0035 } };
/** Quarters a new president needs before anything shows. */
export const SETTLING = 2;
/** The team's baseline cost already covers a president at this pay, for a unit of ordinary size ($M). */
export const PAY_BASE = 3.2;
/** Hiring someone out of a job they like: a signing payment, in years of pay. */
export const SIGNING_YEARS = 1;

export const presidentPay = (skill: number) => 1.2 + 4.6 * Math.pow(skill / 100, 2);
const r1 = (x: number) => Math.round(10 * x) / 10;

function make(rng: Rng, o: { id: string; unitId: string; skill: number; assess: number; since: number; taken: Set<string>; from?: string; ask?: number }): President {
  const { name, initials, color } = freshName(rng, o.taken);
  o.taken.add(name.split(' ')[0]!);
  const skill = Math.round(clamp(o.skill, 20, 96));
  const seen = rng.normal();
  const shown = clamp(skill + (seen * o.assess) / 1.28, 0, 100);
  const style = STYLES[Math.floor(rng.next() * STYLES.length)]!;
  const more = new Rng(hashOf(`${name}|${o.id}|${skill}|${seen}`));
  more.next();
  const at = (mean: number, sd: number) => Math.round(clamp(mean + sd * more.normal(), 15, 97));
  const ratings: Ratings = { competence: skill, leadership: at(PAR, 15), integrity: at(65, 15), street: at(48 + 0.15 * (skill - PAR), 13) };
  const sight = { competence: seen, leadership: more.normal(), integrity: more.normal(), street: more.normal() };
  const traits = traitsFor(style, more);
  // Analysts can't adore someone they don't know.
  if (traits.includes('streetDarling')) ratings.street = Math.max(DARLING_STREET, ratings.street);
  return {
    id: o.id,
    unitId: o.unitId,
    name,
    initials,
    color,
    ratings,
    seen: sight,
    assess: o.assess,
    traits,
    style,
    loyalty: Math.round(58 + 16 * rng.next()),
    pay: r1(presidentPay(shown) * (o.ask ?? 1) * (0.92 + 0.2 * rng.next())),
    since: o.since,
    ...(o.from ? { from: o.from } : {}),
  };
}

/** Two traits that go with how they run a business. */
const TENDS: Record<Style, Trait[]> = { grower: ['empireBuilder', 'visionary'], operator: ['riskAverse', 'costCutter'], fixer: ['costCutter', 'streetDarling'] };
function traitsFor(style: Style, rng: Rng): Trait[] {
  const out: Trait[] = [TENDS[style][Math.floor(rng.next() * 2)]!];
  while (out.length < 2) {
    const t = TRAIT_IDS[Math.floor(rng.next() * TRAIT_IDS.length)]!;
    if (!out.includes(t) && !out.some((x) => contradicts(x, t))) out.push(t);
  }
  return out;
}

/** Names already in use, first names too: screens call presidents by their first name. */
const namesOf = (t: Pick<Team, 'seats' | 'alumni' | 'presidents'>) => new Set([...inTeam(t), ...Object.values(t.presidents ?? {}).map((p) => p.name)].flatMap((n) => [n, n.split(' ')[0]!]));

/** The presidents you inherit: a mixed lot that averages out to about par. */
export function inheritedPresidents(seed: number, unitIds: string[], team: Team): Presidents {
  const taken = namesOf(team);
  return Object.fromEntries(
    unitIds.map((unitId) => {
      const rng = new Rng(hashOf(`${seed}|president|${unitId}`));
      rng.next();
      return [unitId, make(rng, { id: `gp-${unitId}-0`, unitId, skill: PAR_SKILL + 13 * rng.normal(), assess: assessWidth(60), since: -8, taken })];
    }),
  );
}

/** The deputy who would step up if this president left. */
export function deputyOf(s: Pick<Session, 'seed' | 'team'>, unitId: string, quarter: number): President {
  const now = s.team.presidents?.[unitId];
  const rng = new Rng(hashOf(`${s.seed}|deputy|${unitId}|${now?.id ?? ''}`));
  rng.next();
  // Deputies learn from the person above them.
  return make(rng, { id: `gp-${unitId}-d-${now?.id ?? quarter}`, unitId, skill: 46 + 0.12 * ((now?.ratings.competence ?? PAR_SKILL) - PAR_SKILL) + 8 * rng.normal(), assess: 5, since: quarter, taken: namesOf(s.team), from: 'deputy', ask: 0.95 });
}

/** Who could run this unit: the deputy, an outsider, and some quarters the person who runs it at a rival. */
export function presidentMarket(s: Session, unitId: string): President[] {
  const rng = new Rng(hashOf(`${s.seed}|gpmarket|${s.quarter}|${unitId}`));
  rng.next();
  const deputy = deputyOf(s, unitId, s.quarter + 1);
  const taken = new Set([...namesOf(s.team), deputy.name, deputy.name.split(' ')[0]!]);
  const assess = assessWidth(s.team.seats.chro.ratings.competence);
  const at = { unitId, assess, since: s.quarter + 1, taken };
  const out = [deputy, make(rng, { ...at, id: `gp-${unitId}-${s.quarter}-o`, skill: 66 + 10 * rng.normal() })];
  const rivals = s.rivals.filter((r) => r.state.units.some((u) => u.id === unitId && !u.gone));
  const theirs = rng.next() < 0.6 && rivals.length ? rivals[Math.floor(rng.next() * rivals.length)]! : null;
  if (theirs) out.push(make(rng, { ...at, id: `gp-${unitId}-${s.quarter}-r`, skill: 78 + 7 * rng.normal(), from: theirs.id, ask: 1.25 }));
  return out;
}

export const signingFee = (p: { pay: number; from?: string }) => (p.from && p.from !== 'deputy' ? r1(SIGNING_YEARS * p.pay) : 0);

/** Where a candidate works now. */
export const employer = (from?: string): string => (from === 'deputy' ? 'The deputy here' : from ? `Runs it at ${rivalSpec(from).short}` : 'From outside the industry');

export const shownSkill = (s: Pick<Session, 'quarter'>, p: President) => shownRating(s, p, 'competence');

// ------------------------------------------------------------------ what they do

/** What a president adds to a unit's growth and gross margin on a posture, once it has fully worked. */
export function liftOf(p: President, posture: Posture): Lift {
  const k = p.ratings.competence - PAR_SKILL;
  // A weak president gets less out of the posture that suits them.
  const fit = STYLE[p.style].suits.includes(posture) ? clamp(p.ratings.competence / PAR_SKILL, 0.4, 1.4) : 0;
  return { trend: GROWTH_PER_POINT * k + fit * FIT[p.style].trend, margin: MARGIN_PER_POINT * k + LEAD_MARGIN * (p.ratings.leadership - PAR) + fit * FIT[p.style].margin };
}

/** Each unit's lift this quarter: none for a leader still settling in. */
export function lifts(t: Pick<Team, 'presidents'>, postureOf: (id: string) => Posture | undefined, quarter: number): Record<string, Lift> {
  return Object.fromEntries(
    Object.values(t.presidents ?? {}).map((p) => {
      const posture = postureOf(p.unitId);
      return [p.unitId, posture && quarter - p.since >= SETTLING ? liftOf(p, posture) : { trend: 0, margin: 0 }];
    }),
  );
}

/** The presidents' pay above (+) or below (−) an ordinary set, $M a year. */
export const presidentsCost = (t: Pick<Team, 'presidents'>) => Object.values(t.presidents ?? {}).reduce((a, p) => a + p.pay - PAY_BASE, 0);

// ------------------------------------------------------------------ the quarter

export const hiredPresident = (s: Session, unitId: string): President | undefined => {
  const id = s.teamOrders.gp?.[unitId];
  return id ? presidentMarket(s, unitId).find((p) => p.id === id) : undefined;
};

/** One-off cost of this quarter's changes ($M): severance as a charge, signing payments as an expense. */
export function presidentOrders(s: Session): { charge: number; opex: number; from: { rivalId: string; unitId: string }[] } {
  const out = { charge: 0, opex: 0, from: [] as { rivalId: string; unitId: string }[] };
  for (const unitId of s.teamOrders.keep ?? []) {
    const p = s.team.presidents?.[unitId];
    if (p && !promotedTo(s, unitId) && !hiredPresident(s, unitId)) out.opex += RETENTION_YEARS * p.pay;
  }
  for (const unitId of Object.keys(s.teamOrders.gp ?? {})) {
    const [old, p] = [s.team.presidents?.[unitId], hiredPresident(s, unitId)];
    if (!old || !p || promotedTo(s, unitId)) continue;
    out.charge += SEVERANCE_YEARS * old.pay;
    out.opex += signingFee(p);
    if (p.from && p.from !== 'deputy') out.from.push({ rivalId: p.from, unitId });
  }
  return out;
}

/** The presidents after a quarter: loyalty moves with how you treat the unit, new hires take over, units that open or leave gain or lose one. */
export function closePresidents(s: Session, state: CompanyState, postureOf: (id: string) => Posture | undefined): Presidents {
  const out: Presidents = {};
  const raid = raidOutcome(s);
  for (const u of state.units) {
    if (u.gone) continue;
    let p = s.team.presidents?.[u.id];
    const mine = raid?.president && raid.president.unitId === u.id ? raid.how : null;
    if (p && mine === 'matched') p = { ...p, pay: r1(p.pay * (1 + MATCH_RAISE)), loyalty: clamp(p.loyalty + 20, 0, 100) };
    if (p && mine === 'stayed') p = { ...p, loyalty: clamp(p.loyalty + 5, 0, 100) };
    const hire = hiredPresident(s, u.id);
    if (hire && p) {
      out[u.id] = { ...hire, since: s.quarter + 1 };
      continue;
    }
    // Gone, or promoted to the top table: the deputy steps up.
    if (!p || mine === 'left' || promotedTo(s, u.id)) {
      out[u.id] = deputyOf(s, u.id, s.quarter + 1);
      continue;
    }
    if (s.teamOrders.keep?.includes(u.id)) p = { ...p, loyalty: clamp(p.loyalty + 25, 0, 100), held: s.quarter + HOLD_QUARTERS };
    // Backed or overruled on their own unit's cards.
    for (const c of s.cards) {
      const r = c.gpRec;
      if (!r || r.id !== p.id || c.choice === null || c.byName) continue;
      p = { ...p, loyalty: clamp(p.loyalty + (r.choice === c.choice ? 2 : hasTrait(p, 'loyal') ? -2 : hasTrait(p, 'empireBuilder') ? -6 : -4), 0, 100) };
    }
    const posture = postureOf(u.id);
    const mood = posture === 'invest' ? 1 : posture === 'harvest' ? -1.5 : 0;
    out[u.id] = { ...p, loyalty: clamp(p.loyalty + mood + 0.05 * (65 - p.loyalty), 0, 100) };
  }
  return out;
}

// ------------------------------------------------------------------ promotion

/** How long a retention grant holds someone. */
export const HOLD_QUARTERS = 8;
const PROMOTED = 'promote-';

/** The seat a president has been picked for this quarter, if any. */
export const promotedTo = (s: Pick<Session, 'teamOrders'>, unitId: string): Role | undefined => ROLES.find((r) => s.teamOrders.hire[r] === PROMOTED + unitId);

/** A president as an executive: the same person, at a top seat's pay. You already know them, so there is little to guess. */
export function asExec(p: President, role: Role): Exec {
  const pay = Math.max(execPay(role, p.ratings), 1.15 * p.pay);
  return { id: p.id, role, name: p.name, initials: p.initials, color: p.color, ratings: p.ratings, seen: p.seen, assess: p.assess, traits: p.traits, loyalty: p.loyalty, since: p.since, salary: r1(0.45 * pay), equity: r1(0.55 * pay), followed: 0, ignored: 0, ...(p.held !== undefined ? { held: p.held } : {}) };
}

/** Your own presidents, as candidates for a top seat. */
export const insiders = (s: Session, role: Role): Exec[] =>
  Object.values(s.team.presidents ?? {})
    .filter((p) => !promotedTo(s, p.unitId) || promotedTo(s, p.unitId) === role)
    .map((p) => ({ ...asExec(p, role), id: PROMOTED + p.unitId, loyalty: clamp(p.loyalty + 12, 0, 100), unitId: p.unitId }));

// ------------------------------------------------------------------ the unit's plan

/** What a president would run their unit on this year: the textbook, bent by who they are. */
export function presidentPosture(s: Session, unitId: string): Posture {
  const p = s.team.presidents?.[unitId];
  const book = buAdvice(s, unitId).posture;
  if (!p) return s.postures[unitId] ?? 'maintain';
  const now = s.book[unitId]!;
  // A weak president reads the business badly some years, and then does what comes naturally.
  const slips = p.ratings.competence + 14 * normalOf(`${s.seed}|gp-plan|${s.quarter}|${p.id}`) < 50;
  if (!slips) return book;
  if (now.posture === 'fix' && book === 'fix') return 'fix';
  if (hasTrait(p, 'empireBuilder') || p.style === 'grower') return 'invest';
  if (p.style === 'fixer') return 'fix';
  return 'maintain';
}

export const presidentsText = (s: Session): string[] => [
  ...(s.teamOrders.keep ?? []).flatMap((id) => (s.team.presidents?.[id] ? [`retention grant for ${s.team.presidents[id]!.name}`] : [])),
  ...Object.keys(s.teamOrders.gp ?? {}).flatMap((unitId) => {
    const [old, p] = [s.team.presidents?.[unitId], hiredPresident(s, unitId)];
    return old && p ? [`${p.name} took over ${s.state.config.units.find((u) => u.id === unitId)?.short} from ${old.name}`] : [];
  }),
];
