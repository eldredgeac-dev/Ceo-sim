/**
 * Group presidents (design doc §9.2): one runs each business. Skill moves the unit's growth and gross
 * margin a little each year, and style decides which posture brings out their best: a grower on Invest,
 * an operator on Maintain or Harvest, a fixer on Fix. The effect goes through the posture book (bu.ts),
 * so it builds over a year or two like everything else about a unit.
 *
 * You can replace one with their deputy, an outsider or the person running the same business at a rival,
 * and rivals can come for yours (raids.ts). Deterministic: every draw comes from the seed.
 */
import { clamp } from '../engine/metrics';
import { Rng } from '../engine/rng';
import type { CompanyState } from '../engine/types';
import type { Lift, Posture } from './bu';
import { SEVERANCE_YEARS, assessWidth, freshName, hashOf, inTeam, type Team } from './execs';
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

export interface President {
  id: string;
  unitId: string;
  name: string;
  initials: string;
  color: string;
  /** The truth, 0–100. You see a range that narrows the longer they work for you. */
  skill: number;
  /** Where the assessment put it, in units of its half-width, and that half-width. */
  seen: number;
  assess: number;
  style: Style;
  loyalty: number;
  /** $M a year. */
  pay: number;
  since: number;
  /** Where they come from, for a candidate or a hire. */
  from?: 'deputy' | string;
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
  return {
    id: o.id,
    unitId: o.unitId,
    name,
    initials,
    color,
    skill,
    seen,
    assess: o.assess,
    style: STYLES[Math.floor(rng.next() * STYLES.length)]!,
    loyalty: Math.round(58 + 16 * rng.next()),
    pay: r1(presidentPay(shown) * (o.ask ?? 1) * (0.92 + 0.2 * rng.next())),
    since: o.since,
    ...(o.from ? { from: o.from } : {}),
  };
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
  return make(rng, { id: `gp-${unitId}-d-${now?.id ?? quarter}`, unitId, skill: 46 + 0.12 * ((now?.skill ?? PAR_SKILL) - PAR_SKILL) + 8 * rng.normal(), assess: 5, since: quarter, taken: namesOf(s.team), from: 'deputy', ask: 0.95 });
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

export function shownSkill(s: Pick<Session, 'quarter'>, p: President): { lo: number; mid: number; hi: number } {
  const w = p.assess / Math.sqrt(1 + Math.max(0, s.quarter - p.since) / 2);
  const mid = clamp(p.skill + (p.seen * w) / 1.28, 0, 100);
  return { lo: Math.round(clamp(mid - w, 0, 100)), mid: Math.round(mid), hi: Math.round(clamp(mid + w, 0, 100)) };
}

// ------------------------------------------------------------------ what they do

/** What a president adds to a unit's growth and gross margin on a posture, once it has fully worked. */
export function liftOf(p: President, posture: Posture): Lift {
  const k = p.skill - PAR_SKILL;
  // A weak president gets less out of the posture that suits them.
  const fit = STYLE[p.style].suits.includes(posture) ? clamp(p.skill / PAR_SKILL, 0.4, 1.4) : 0;
  return { trend: GROWTH_PER_POINT * k + fit * FIT[p.style].trend, margin: MARGIN_PER_POINT * k + fit * FIT[p.style].margin };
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
  for (const unitId of Object.keys(s.teamOrders.gp ?? {})) {
    const [old, p] = [s.team.presidents?.[unitId], hiredPresident(s, unitId)];
    if (!old || !p) continue;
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
    if (!p || mine === 'left') {
      out[u.id] = deputyOf(s, u.id, s.quarter + 1);
      continue;
    }
    const hire = hiredPresident(s, u.id);
    if (hire) {
      out[u.id] = { ...hire, since: s.quarter + 1 };
      continue;
    }
    const posture = postureOf(u.id);
    const mood = posture === 'invest' ? 1 : posture === 'harvest' ? -1.5 : 0;
    out[u.id] = { ...p, loyalty: clamp(p.loyalty + mood + 0.05 * (65 - p.loyalty), 0, 100) };
  }
  return out;
}

export const presidentsText = (s: Session): string[] =>
  Object.keys(s.teamOrders.gp ?? {}).flatMap((unitId) => {
    const [old, p] = [s.team.presidents?.[unitId], hiredPresident(s, unitId)];
    return old && p ? [`${p.name} took over ${s.state.config.units.find((u) => u.id === unitId)?.short} from ${old.name}`] : [];
  });
