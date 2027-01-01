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

/** The rating agency's note, a line or two: the rating, where it is heading, and why. */
export const AGENCY = 'Harbor Ratings';
export type Outlook = 'stable' | 'negative' | 'positive';
export interface AgencyNote {
  rating: string;
  outlook: Outlook;
  text: string;
}

/** The top of each rating's range of net debt / EBITDA (engine/street.ts creditRating). */
const LADDER: [string, number][] = [
  ['AA', 0.5],
  ['A', 1.5],
  ['BBB', 2.8],
  ['BB', 4],
];

/** `ahead` is net debt / EBITDA at the end of the year on the plan as it stands. */
export function agencyNote(s: CompanyState, ahead: number): AgencyNote {
  const now = openingLeverageOf(s);
  const rating = creditRating(now);
  const top = LADDER.find(([r]) => r === rating)?.[1] ?? Infinity;
  const floor = LADDER[LADDER.findIndex(([r]) => r === rating) - 1]?.[1] ?? (rating === 'B' ? 4 : 0);
  const soon = maturingSoon(s);
  const x = (n: number) => `${n.toFixed(1)}x`;
  // More cash than debt: a multiple says nothing then, and there is no better limit to head for.
  if (now < -0.05 && ahead <= 0) return { rating, outlook: 'stable', text: 'You have more cash than debt. No rating problem here.' };
  const at = now < -0.05 ? 'You have more cash than debt' : `Net debt is ${x(now)} EBITDA`;
  const cliff = rating === 'BBB' ? ' Below BBB, many funds have to sell your bonds and stock.' : '';
  if (ahead > top) return { rating, outlook: 'negative', text: `${at}, and on your plan it passes the ${x(top)} we allow for ${rating} within the year.${cliff}` };
  if (now > top - 0.2 && ahead >= now - 0.05) return { rating, outlook: 'negative', text: `${at}, close to the ${x(top)} limit for ${rating}. One weak quarter would cost the rating.${cliff}` };
  if (rating === 'BBB' && s.regime === 'recession' && now > 2) return { rating, outlook: 'negative', text: `${at} with profits falling. The limit for BBB is ${x(top)}.${cliff}` };
  if (ahead < floor - 0.1) return { rating, outlook: 'positive', text: `${at} and heading below ${x(floor)}. Keep it there and the rating goes up.` };
  if (soon > s.balance.cash) return { rating, outlook: 'stable', text: `${at}. ${bonds(soon)} of bonds come due within a year, more than your cash, so you depend on the market being open.` };
  return { rating, outlook: 'stable', text: `${at}, inside the ${Number.isFinite(top) ? `${x(top)} limit` : 'range'} for ${rating}.` };
}
const bonds = (m: number) => (m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${Math.round(m)}M`);
/** Bonds that come due in the next four quarters ($M). */
export const maturingSoon = (s: CompanyState) => (s.bonds ?? []).filter((b) => b.due < s.quarter + 4).reduce((a, b) => a + b.amount, 0);
