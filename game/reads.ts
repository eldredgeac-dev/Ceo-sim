/**
 * How well an exec reads a number (design doc §9): their error, the way their traits pull it, how sure
 * they are, and who reads which program. It imports nothing but execs.ts, so any file can use it.
 */
import { TRAITS, firstName, hasTrait, type Exec, type Role, type Trait } from './execs';
import type { Leader } from './leaders';
import { craft } from './skills';

/** Whose reading it is: what counts is how good they are at their own job. */
type Reader = Pick<Leader, 'skills' | 'role' | 'track'>;

/** Relative forecast error of an exec (s.d. as a share of the effect): 0.10 for a star, 0.5+ for a weak one. */
export const skillOf = (e: Reader): number => errorAt(craft(e));
export const errorAt = (level: number): number => 0.06 + TUNE.skill * Math.pow(1 - level / 100, 1.6);

/** Tuning knobs, set against the bot checks (BENCHMARKS.md: autopilot with a strong team near even, a weak one near −5). */
export const TUNE = {
  /** Forecast error of a weak exec: s.d. ≈ 0.06 + skill × (1 − skill)^1.6, as a share of the effect. */
  skill: 0.92,
  /** On autopilot, how much more than you an exec needs to see before acting. None: they act on their read as you would. */
  delegateBar: 0,
  /** Slots the COO leaves open for you on autopilot: one program at a time in Year 1 (2 slots), two after that (3 slots). */
  cooSpare: 1,
  /** How much a weak exec pushes their own silo when picking (0 = not at all). */
  silo: 1.5,
  /**
   * What nobody can see on paper about a situation, as a share of what is at stake on the card (s.d.).
   * It is sized to the card, not the option, so it can change which option looks best.
   */
  unknown: 1.9,
};

/** How hard an exec's traits pull their numbers: strong, honest execs barely lean. */
export function leanOf(e: Reader & Pick<Leader, 'traits'>): number {
  const straight = hasTrait(e, 'straightShooter') ? 0.55 : hasTrait(e, 'spinsBadNews') ? 1.12 : 0.9;
  return 1.6 * (1 - craft(e) / 100) * straight;
}

/** Which way someone's traits pull a forecast of growth or earnings: +0.4 rosy, −0.4 cautious. */
export const traitPull = (e: Pick<Exec, 'traits'>): number => (hasTrait(e, 'empireBuilder') || hasTrait(e, 'visionary') || hasTrait(e, 'streetDarling') ? 0.4 : 0) - (hasTrait(e, 'riskAverse') ? 0.4 : 0);

/** A lean this strong shows in the numbers: the screen names the trait behind it. */
const FLAG_LEAN = 0.3;
const FLAGS: { trait: Trait; on: 'growth' | 'cost' | 'any'; text: string }[] = [
  { trait: 'empireBuilder', on: 'growth', text: 'the revenue forecast likely runs high' },
  { trait: 'visionary', on: 'growth', text: 'the revenue forecast likely runs high' },
  { trait: 'costCutter', on: 'cost', text: 'these savings likely run high' },
  { trait: 'streetDarling', on: 'any', text: 'the stock move here likely runs high' },
  { trait: 'riskAverse', on: 'any', text: 'these numbers likely run low, and the risks high' },
];
/** The warning a forecast deserves, if its author's traits bend it: "Tomás is a Visionary: the revenue forecast likely runs high." */
export function biasFlag(e: Reader & Pick<Leader, 'name' | 'traits' | 'interim'>, about: { growth?: boolean; cost?: boolean; stock?: boolean }): { trait: Trait; text: string } | null {
  if (leanOf(e) < FLAG_LEAN) return null;
  const f = FLAGS.find((x) => hasTrait(e, x.trait) && (x.trait === 'streetDarling' ? about.stock : x.on === 'any' || (x.on === 'growth' ? about.growth : about.cost)));
  if (!f) return null;
  const label = TRAITS[f.trait].label;
  return { trait: f.trait, text: `${firstName(e)} is ${f.trait === 'riskAverse' ? 'Risk Averse' : `${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label}`}: ${f.text}.` };
}

export type Confidence = 'high' | 'medium' | 'low';
export const confidenceOf = (e: Reader): Confidence => confidenceAt(craft(e));
export function confidenceAt(level: number): Confidence {
  const k = errorAt(level);
  return k < 0.16 ? 'high' : k < 0.36 ? 'medium' : 'low';
}

/** How good at their job (0–100) an exec has to be to see the hidden risks: delayed consequences, failure odds. */
export const RISK_SIGHT = 55;

/** Which exec reads each strategic initiative. */
export const PROGRAM_ROLE: Record<string, Role> = {
  pricing: 'cmo',
  lean: 'coo',
  product: 'cto',
  region: 'cmo',
  sales: 'cmo',
  digital: 'cto',
  costReset: 'cfo',
  workingCapital: 'cfo',
  boltOn: 'cfo',
  platform: 'cto',
  automation: 'coo',
  customer: 'coo',
  salesExecution: 'cmo',
  investPeople: 'chro',
  productWave: 'cto',
  international: 'cmo',
};
