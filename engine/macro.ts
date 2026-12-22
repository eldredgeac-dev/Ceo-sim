import type { MacroRegime, QuarterShocks } from './types';
import { Rng } from './rng';

/** Hidden macro cycle (design doc §10): expansion -> late -> recession -> recovery. */
export const REGIME_ORDER: MacroRegime[] = ['expansion', 'late', 'recession', 'recovery'];

/** Quarterly probability of staying in each regime (else advance to the next). */
export const REGIME_PERSISTENCE: Record<MacroRegime, number> = {
  expansion: 0.92,
  late: 0.85,
  recession: 0.7,
  recovery: 0.75,
};

/** Annualized demand growth added to each BU, scaled by its macro beta. */
export const REGIME_DEMAND: Record<MacroRegime, number> = {
  expansion: 0.015,
  late: 0.0,
  recession: -0.08,
  recovery: 0.04,
};

export const REGIME_RISK_FREE: Record<MacroRegime, number> = {
  expansion: 0.04,
  late: 0.05,
  recession: 0.025,
  recovery: 0.03,
};

export function nextRegime(current: MacroRegime, uniformDraw: number): MacroRegime {
  if (uniformDraw < REGIME_PERSISTENCE[current]) return current;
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
