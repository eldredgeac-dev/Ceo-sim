/** Standard normal CDF (Abramowitz-Stegun 7.1.26). */
export function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/**
 * Results land far from the plan more often than a bell curve allows (one-off events, rivals, your own next
 * cards), so the odds mix in a wide curve: about one time in seven they swing 2.5 times as far.
 */
const WILD_SHARE = 0.15;
const WILD_WIDTH = 2.5;
/** Chance the result lands under `z` s.d. above the middle. */
export const spreadBelow = (z: number): number => (1 - WILD_SHARE) * phi(z) + WILD_SHARE * phi(z / WILD_WIDTH);
