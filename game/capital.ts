/**
 * Capital structure (M5, design doc §10): the bonds you inherit, what comes due when, and what your
 * credit rating means for the rate you are offered. The interest itself is engine/accounting.ts.
 */
import { bondRate, loanRate, openingLeverageOf } from '../engine/accounting';
import { netDebt, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';
import type { Bond, CompanyState } from '../engine/types';
import { defaultEngineParams as ENGINE } from '../data/industrial';
import { creditRating } from './format';

/** Your predecessor's bonds: cheap money that comes due on your watch. The rest of the debt is bank loans. */
export const OPENING_BONDS: readonly Bond[] = [
  { amount: 800, rate: 0.0425, due: 5 },
  { amount: 700, rate: 0.05, due: 11 },
  { amount: 600, rate: 0.055, due: 17 },
];

/** Bonds that come due in the quarter about to be played ($M). */
export const maturing = (s: CompanyState): Bond[] => (s.bonds ?? []).filter((b) => b.due === s.quarter);

/** Where the Fed is heading in each phase, in the words of the refinancing card. */
export const RATE_OUTLOOK: Record<CompanyState['regime'], string> = {
  expansion: 'Rates are near normal. They tend to climb late in an expansion and drop once a recession starts.',
  late: 'The expansion is getting old. Rates are high, and they fall fast if a recession comes.',
  recession: 'In a recession the Fed is cutting, but lenders charge weak borrowers more.',
  recovery: 'Rates are low and the economy is healing. They usually climb from here.',
};

export interface CapitalView {
  rating: string;
  leverage: number;
  /** New debt ($M) that would cost you investment grade; 0 when it is already gone. */
  room: number;
  /** Bank loans float: this is what they cost today. */
  loans: { amount: number; rate: number };
  bonds: Bond[];
  /** What a new 10-year bond would cost today. */
  newBond: number;
  /** Dividend a share a year, and its share of the last year's adjusted EPS. */
  dividend: number;
  payout: number;
  yield: number;
}

export function capitalView(s: CompanyState): CapitalView {
  const ebitda = ttmEbitda(s);
  const leverage = openingLeverageOf(s);
  const bonds = [...(s.bonds ?? [])].sort((a, b) => a.due - b.due);
  const dividend = s.dividendPerShare * 4;
  const eps = ttmAdjustedEps(s);
  return {
    rating: creditRating(leverage),
    leverage,
    room: Math.max(0, ENGINE.junkStart * ebitda - netDebt(s)),
    loans: { amount: Math.max(0, s.balance.debt - bonds.reduce((a, b) => a + b.amount, 0)), rate: loanRate(s, ENGINE) },
    bonds,
    newBond: bondRate(s, ENGINE),
    dividend,
    payout: eps > 0 ? dividend / eps : 0,
    yield: s.street.price > 0 ? dividend / s.street.price : 0,
  };
}
