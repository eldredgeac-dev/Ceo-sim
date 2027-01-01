import type { MacroRegime, QuarterShocks } from './types';
import { Rng } from './rng';

/** Hidden macro cycle (design doc §10): expansion -> late -> recession (or a soft landing) -> recovery. */
export const REGIME_ORDER: MacroRegime[] = ['expansion', 'late', 'recession', 'recovery'];

/** Where the economy is: its phase, how many quarters it has been there, and how deep the recession is. */
export interface Economy {
  regime: MacroRegime;
  /** Quarters in this phase, this one included. Missing at the start of a game, and in saves from before it was kept. */
  regimeAge?: number;
  /** In a recession: its depth, against an ordinary one from before (1). Missing otherwise, and in old saves. */
  slump?: number;
}

/**
 * Quarterly odds of staying in a phase, by how long it has lasted. Set from US history (BENCHMARKS.md, "The economy"):
 * a recession lasts two to six quarters, never more, and growth runs for years.
 */
export function stayOdds(e: Economy): number {
  const age = e.regimeAge ?? 2;
  switch (e.regime) {
    case 'expansion':
      return 0.92;
    case 'late':
      return 0.8;
    case 'recovery':
      return age < 3 ? 1 : 0.6;
    case 'recession':
      if (age < 2) return 1;
      if (age >= LONGEST_RECESSION) return 0;
      // A deep one drags on.
      return (e.slump ?? 1) >= SLUMPS[0]!.depth ? 0.75 : age < 3 ? 0.65 : 0.5;
  }
}
/** No US recession since 1945 has lasted longer. */
export const LONGEST_RECESSION = 6;

/** When the late cycle ends, the share of the time it ends in a soft landing: back to expansion, no recession. */
export const SOFT_LANDING = 0.3;

/** How deep recessions go, the deepest first: one in ten is a 2008, and most are mild. */
export const SLUMPS = [
  { share: 0.1, depth: 1.5 },
  { share: 0.2, depth: 1 },
  { share: 0.7, depth: 0.65 },
];

/** Quarters each phase lasts on average, for where a game starts. A soft landing skips the last two. */
const USUAL_LENGTH: Record<MacroRegime, number> = { expansion: 12.5, late: 5, recession: 3.5 * (1 - SOFT_LANDING), recovery: 4.5 * (1 - SOFT_LANDING) };

/** Annualized demand growth added to each BU, scaled by its macro beta. */
export const REGIME_DEMAND: Record<MacroRegime, number> = {
  expansion: 0.005,
  late: 0.0,
  recession: -0.045,
  recovery: 0.03,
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

/** Annualized demand growth the economy adds now, for a unit with a macro beta of 1. */
export const demandNow = (e: Economy): number => REGIME_DEMAND[e.regime] * (e.regime === 'recession' ? (e.slump ?? 1) : 1);

/** The economy a quarter on. One draw decides it all: whether the phase ends, how, and how deep a recession is. */
export function nextEconomy(now: Economy, uniformDraw: number): Economy {
  const stay = stayOdds(now);
  if (uniformDraw < stay) return { regime: now.regime, regimeAge: (now.regimeAge ?? 1) + 1, ...(now.slump !== undefined ? { slump: now.slump } : {}) };
  if (now.regime !== 'late') return { regime: REGIME_ORDER[(REGIME_ORDER.indexOf(now.regime) + 1) % REGIME_ORDER.length]!, regimeAge: 1 };
  const end = (uniformDraw - stay) / (1 - stay);
  if (end < SOFT_LANDING) return { regime: 'expansion', regimeAge: 1 };
  let left = (end - SOFT_LANDING) / (1 - SOFT_LANDING);
  const kind = SLUMPS.find((x) => (left -= x.share) < 0) ?? SLUMPS.at(-1)!;
  return { regime: 'recession', regimeAge: 1, slump: kind.depth };
}

/** Initial regime drawn from the cycle's usual mix so games do not all start in the same spot. */
export function initialRegime(uniformDraw: number): MacroRegime {
  return drawRegime(uniformDraw, USUAL_LENGTH);
}
/** The same for a game saved before the economy was set from history, whose news goes by where it really started. */
export const oldInitialRegime = (uniformDraw: number): MacroRegime => drawRegime(uniformDraw, { expansion: 1 / 0.13, late: 1 / 0.23, recession: 1 / 0.3, recovery: 1 / 0.25 });

function drawRegime(uniformDraw: number, lengths: Record<MacroRegime, number>): MacroRegime {
  const total = REGIME_ORDER.reduce((a, r) => a + lengths[r], 0);
  let acc = 0;
  for (const r of REGIME_ORDER) {
    acc += lengths[r] / total;
    if (uniformDraw < acc) return r;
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
