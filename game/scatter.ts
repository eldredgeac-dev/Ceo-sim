/**
 * Nothing goes exactly to plan (design doc §9): a card's effects land somewhat better or worse than anyone
 * forecast, whoever read it. Forecasts leave it out and show it as a wider range, so a forecast is a
 * guide and not a promise. Most land within a quarter of plan; now and then one is far off, either way.
 * The luck is fixed by the seed, the card and the choice.
 */
import { clamp } from '../engine/metrics';
import type { UnitShock } from '../engine/types';
import { hashOf, normalOf } from './execs';
import { shock, unit, type Fx } from './fx';
import type { CardState } from './session';

/** S.d. of how a choice turns out against its plan, as a share of its effect: in the forecast ranges too. */
export const TURN = 0.42;
/** One choice in this many turns out twice as far from plan. */
const WILD = 9;
/** What a core lever leaves open, as volume in its unit. */
const CORE_SWING: Record<string, number> = { pricing: 0.005, salesForce: 0.004, rdBudget: 0.0025, rdOpening: 0.003, restructure: 0.003 };

/** How a choice turns out: 1 = to plan. */
export function turnOf(seed: number, cardId: string, choice: string): number {
  const key = `${seed}|turn|${cardId}|${choice}`;
  const wide = hashOf(`${key}|wild`) % WILD === 0 ? 2 : 0.85;
  return clamp(1 + TURN * wide * normalOf(key), -0.3, 2.3);
}

const KEYS: (keyof UnitShock)[] = ['volume', 'tempVolume', 'shareLoss', 'margin', 'marginGain', 'sgaGain', 'health', 'trend', 'pipeline', 'sga'];

/** Play a card's effects, scaled by how it turns out. */
export function scatter(fx: Fx, c: CardState, play: () => void): void {
  if (fx.preview || !c.choice || c.choice === 'pass' || fx.s.calm) return play();
  const ids = fx.s.state.units.filter((u) => !u.gone).map((u) => u.id);
  const now = () => Object.fromEntries(ids.map((id) => [id, { ...fx.d.extras?.units?.[id] }]));
  const before = now();
  play();
  const after = now();
  const t = turnOf(fx.s.seed, c.id, c.choice);
  for (const id of ids)
    for (const k of KEYS) {
      const moved = ((after[id]![k] as number) ?? 0) - ((before[id]![k] as number) ?? 0);
      if (moved) (unit(fx, id)[k] as number) += (t - 1) * moved;
    }
  // Standing levers work through budgets and prices, so their surprise is in what customers do.
  const swing = CORE_SWING[c.kind];
  if (swing) for (const id of c.unitId ? [c.unitId] : ids) shock(fx, id, 'volume', swing * (t - 1));
}
