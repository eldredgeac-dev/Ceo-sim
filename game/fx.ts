/**
 * What a card choice does, collected while resolving a quarter: changes to this quarter's engine
 * decisions, effects on rivals, flags, and consequences scheduled to come back later.
 */
import type { Decisions, UnitShock } from '../engine/types';
import type { RivalEffect, RivalMoveKind } from './rivals';
import type { Policy, Session } from './session';
import type { DivId, WorkforceFx } from './workforce';
import type { Deal } from './integration';

/** A delayed effect of a past choice, waiting to come back. */
export interface Pending {
  kind: string;
  /** Quarter (0-based) whose briefing it resolves in. */
  fireAt: number;
  /** Odds it actually happens (1 = certain). */
  chance: number;
  /** Pre-drawn uniform: it happens when roll < chance. */
  roll: number;
  unitId?: string;
  rivalId?: string;
  data?: number;
  cause: Cause;
}

/** The earlier decision a consequence came from. */
export interface Cause {
  quarter: number;
  /** Card title. */
  title: string;
  /** The choice, as its button read. */
  choice: string;
}

/** A consequence that came back as a headline (with or without an effect on this quarter). */
export interface Note {
  kind: string;
  quarter: number;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
  /** Whether it happened (false: the risk passed). */
  fired: boolean;
  unitId?: string;
  rivalId?: string;
  data?: number;
  cause: Cause;
}

export interface Fx {
  s: Session;
  d: Decisions;
  policy: Policy;
  /** True for the decision screen's forecast: uncertain outcomes resolve in the player's favor. */
  preview: boolean;
  later: Omit<Pending, 'roll' | 'cause'>[];
  rivals: RivalEffect[];
  flags: Record<string, number>;
  /** Where this quarter's news sentiment came from (named in newsnames.ts). */
  news: { name?: string; v: number; yours: boolean }[];
  /** Where this quarter's changes in credibility came from, by name (credibility.ts). */
  trust: { name: string; v: number }[];
  /** Effects on the workforce: morale, pay, talent, off-cycle grants (M3). */
  wf: WorkforceFx;
  /** Businesses bought this quarter (integration.ts). */
  deals: Deal[];
  /** Savings that arrived this quarter from earlier deals ($M a year), by their place in Session.deals. */
  savings: Record<number, number>;
}

/** An empty set of effects for a quarter. */
export const newFx = (s: Session, d: Decisions, policy: Policy, preview = false): Fx => ({ s, d, policy, preview, later: [], rivals: [], flags: {}, news: [], trust: [], wf: {}, deals: [], savings: {} });

/** Morale points now, for the company or one division. */
export function morale(fx: Fx, pts: number, div?: DivId): void {
  if (!div) fx.wf.morale = (fx.wf.morale ?? 0) + pts;
  else (fx.wf.div ??= {})[div] = (fx.wf.div[div] ?? 0) + pts;
}

/** Talent quality change in a division. */
export function talent(fx: Fx, div: DivId, x: number): void {
  (fx.wf.quality ??= {})[div] = (fx.wf.quality[div] ?? 0) + x;
}

/** Workforce levers: pay vs market (0.01 = +1%), an off-cycle grant ($M), systems, controls. */
export function people(fx: Fx, key: 'pay' | 'grant' | 'systems' | 'controls', v: number): void {
  fx.wf[key] = (fx.wf[key] ?? 0) + v;
}

export function unit(fx: Fx, id: string): UnitShock {
  const e = (fx.d.extras ??= {});
  const u = (e.units ??= {});
  return (u[id] ??= {});
}

export function shock(fx: Fx, id: string, key: keyof UnitShock, v: number): void {
  const u = unit(fx, id);
  u[key] = (u[key] ?? 0) + v;
}

export function add(fx: Fx, key: 'opex' | 'charge' | 'capex' | 'sentiment' | 'credibility' | 'wcDays' | 'investment' | 'exec' | 'ventures', v: number): void {
  const e = (fx.d.extras ??= {});
  e[key] = (e[key] ?? 0) + v;
}

/** A price change this quarter on top of any other (the engine caps the total). */
export function price(fx: Fx, unitId: string, x: number): void {
  const u = fx.d.units[unitId];
  if (u) u.priceChange = (u.priceChange ?? 0) + x;
}

/** Schedule a consequence `delay` quarters after this one. */
export function later(fx: Fx, kind: string, delay: number, chance = 1, extra: { unitId?: string; rivalId?: string; data?: number } = {}): void {
  fx.later.push({ kind, fireAt: fx.s.quarter + delay, chance, ...extra });
}

/** Move revenue ($M a year) to a rival (+) or take it from one (-). */
export function toRival(fx: Fx, rivalId: string | undefined, unitId: string, revenue: number, move?: RivalMoveKind): void {
  if (!rivalId) return;
  fx.rivals.push({ rivalId, unitId, revenue, move });
}

export function flag(fx: Fx, name: string, v: number): void {
  fx.flags[name] = v;
}
