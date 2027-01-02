/** A rival's CEO as the cards and screens see them. Kept apart from rivalceos.ts, which plans and remembers, so the cards can load first. */
import { MIND, type BossStyle } from '../data/rivals';
import { rivalUnitRevenue, type RivalState } from './rivals';
import type { Session } from './session';

/** A rival's CEO as they stood when a card was dealt, so the card reads the same in a replay. */
export interface RivalSnap {
  name: string;
  style: BossStyle;
  skill: number;
  mind: number;
  /** How well your team saw it coming. */
  ready?: 'clear' | 'rough';
  why?: string;
  /** Your unit where hitting back hurts them most. */
  at: string;
}

/** "Nora Brandt", or "their CEO" in a game from before they had names. */
export const bossName = (r: Pick<RivalState, 'boss'> | undefined): string => r?.boss?.name ?? 'their CEO';

/** The last thing you did that they hold against you, while they still do. */
export const grudgeOf = (r: RivalState): string | undefined => (r.boss && r.boss.mind <= MIND.grudge ? [...(r.past ?? [])].reverse().find((x) => x.v <= -10)?.text : undefined);

export type Mood = 'friend' | 'warm' | 'even' | 'cool' | 'grudge';
export const moodOf = (mind: number): Mood => (mind >= MIND.friend ? 'friend' : mind >= 7 ? 'warm' : mind > -7 ? 'even' : mind > MIND.grudge ? 'cool' : 'grudge');
export const MOOD_TEXT: Record<Mood, string> = {
  friend: 'Trusts you. May offer to work with you, or sell you a business.',
  warm: 'Thinks well of you.',
  even: 'No strong feelings about you.',
  cool: 'A little sore at you.',
  grudge: 'Holds a grudge. More likely to come after you.',
};

/** The CEO's side of a card. */
export function snapOf(s: Session, r: RivalState, unitId: string | undefined, plan?: { read: string; why?: string }): RivalSnap {
  // Where you both sell and they earn most, other than where the fight is.
  const both = s.state.units.filter((u) => !u.gone && rivalUnitRevenue(r, u.id) > 0).sort((a, b) => rivalUnitRevenue(r, b.id) - rivalUnitRevenue(r, a.id));
  const at = both.find((u) => u.id !== unitId)?.id ?? unitId ?? both[0]?.id ?? s.state.units[0]!.id;
  const why = plan ? plan.why : grudgeOf(r);
  const b = r.boss;
  return { name: bossName(r), style: b?.style ?? 'steady', skill: b?.skill ?? 60, mind: Math.round(b?.mind ?? 0), at, ...(plan && (plan.read === 'clear' || plan.read === 'rough') ? { ready: plan.read } : {}), ...(why ? { why } : {}) };
}
