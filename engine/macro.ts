import type { MacroRegime, QuarterShocks } from './types';
import { Rng } from './rng';

/** Hidden macro cycle (design doc §10): expansion -> late -> recession (or a soft landing) -> recovery. */
export const REGIME_ORDER: MacroRegime[] = ['expansion', 'late', 'recession', 'recovery'];

/** Quarterly probability of staying in each regime (else advance to the next). */
export const REGIME_PERSISTENCE: Record<MacroRegime, number> = {
  expansion: 0.87,
  late: 0.77,
  recession: 0.7,
  recovery: 0.75,
};

/** When the late cycle ends, the share of the time it ends in a soft landing: back to expansion, no recession. */
export const SOFT_LANDING = 0.25;

/** Annualized demand growth added to each BU, scaled by its macro beta. */
export const REGIME_DEMAND: Record<MacroRegime, number> = {
  expansion: 0.011,
  late: 0.0,
  recession: -0.115,
  recovery: 0.075,
};

/** Where the Fed wants the policy rate in each regime. It gets there in steps (nextPolicyRate). */
export const POLICY_TARGET: Record<MacroRegime, number> = {
  expansion: 0.045,
  late: 0.0525,
  recession: 0.0225,
  recovery: 0.03,
};

/** The most the Fed moves in a quarter: quarter points on the way up, faster cuts in a recession. */
export const FED_STEP: Record<MacroRegime, number> = { expansion: 0.0025, late: 0.0025, recession: 0.0075, recovery: 0.0025 };

/** The rate on day one: part of the way to the regime's target, so the Fed still has work to do. */
export const START_RATE: Record<MacroRegime, number> = { expansion: 0.0375, late: 0.0475, recession: 0.035, recovery: 0.0225 };

/** One quarter of Fed policy: a step from `rate` toward the regime's target. */
export function nextPolicyRate(rate: number, regime: MacroRegime): number {
  const gap = POLICY_TARGET[regime] - rate;
  const step = Math.min(FED_STEP[regime], Math.abs(gap));
  // Whole basis points, so a rate never carries floating-point dust into a "the Fed moved" headline.
  return Math.round((rate + Math.sign(gap) * step) * 1e4) / 1e4;
}

export function nextRegime(current: MacroRegime, uniformDraw: number): MacroRegime {
  const stay = REGIME_PERSISTENCE[current];
  if (uniformDraw < stay) return current;
  if (current === 'late' && uniformDraw < stay + SOFT_LANDING * (1 - stay)) return 'expansion';
  const i = REGIME_ORDER.indexOf(current);
  return REGIME_ORDER[(i + 1) % REGIME_ORDER.length]!;
}

/** Initial regime drawn from the cycle's stationary mix so games do not all start in the same spot. */
export function initialRegime(uniformDraw: number): MacroRegime {
  const durations = REGIME_ORDER.map((r) => 1 / (1 - REGIME_PERSISTENCE[r]));
  const total = durations.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < REGIME_ORDER.length; i++) {
    acc += durations[i]! / total;
    if (uniformDraw < acc) return REGIME_ORDER[i]!;
  }
  return 'expansion';
}

/**
 * Pre-draw the whole world for a game. Every strategy run on the same seed sees
 * identical macro, demand, pipeline and market shocks (common random numbers),
 * so differences in outcome come from decisions alone.
 */
/** Places in the luck kept for units a company opens itself. */
export const NEW_UNITS = 6;

export function generateShockPath(seed: number, quarters: number, unitCount: number): {
  startRegime: MacroRegime;
  shocks: QuarterShocks[];
} {
  const rng = new Rng(seed);
  const startRegime = initialRegime(rng.next());
  const shocks: QuarterShocks[] = [];
  for (let q = 0; q < quarters; q++) {
    shocks.push({
      regimeDraw: rng.next(),
      unitRevenue: Array.from({ length: unitCount }, () => rng.normal()),
      pipelineLuck: Array.from({ length: unitCount }, () => rng.normal()),
      unitTrend: Array.from({ length: unitCount }, () => rng.normal()),
      unitMargin: Array.from({ length: unitCount }, () => rng.normal()),
      execution: rng.normal(),
      litigationDraw: rng.next(),
      recallDraw: rng.next(),
      failureDraw: rng.next(),
      eventUnitDraw: rng.next(),
      eventSeverity: rng.normal(),
      sentiment: rng.normal(),
      market: rng.normal(),
      tax: rng.normal(),
    });
  }
  // Units opened later have luck of their own, drawn apart so that nobody else's changes.
  const extra = new Rng(seed * 51787 + 29);
  extra.next();
  for (const x of shocks) for (const list of [x.unitRevenue, x.pipelineLuck, x.unitTrend, x.unitMargin]) for (let i = 0; i < NEW_UNITS; i++) list.push(extra.normal());
  return { startRegime, shocks };
}

/** A shock with no surprises: used by management to forecast its own quarter. */
export function zeroShocks(unitCount: number, keepRegime = true): QuarterShocks {
  return {
    regimeDraw: keepRegime ? 0 : 0.999999,
    unitRevenue: new Array(unitCount).fill(0),
    pipelineLuck: new Array(unitCount).fill(0),
    unitTrend: new Array(unitCount).fill(0),
    unitMargin: new Array(unitCount).fill(0),
    execution: 0,
    // Management does not forecast disasters.
    litigationDraw: 1,
    recallDraw: 1,
    failureDraw: 1,
    eventUnitDraw: 0,
    eventSeverity: 0,
    sentiment: 0,
    market: 0,
    tax: 0,
  };
}
