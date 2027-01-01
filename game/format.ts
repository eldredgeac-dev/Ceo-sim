/** Display helpers. Engine money is in $ millions; prices and EPS are in dollars. */

/**
 * At a small company a few hundred thousand dollars is money, so amounts under $10M show a tenth: "$0.4M". A big one shows
 * whole millions. One setting for the whole page: the company on screen (`showFor` in size.ts) sets it.
 */
let tenths = false;
export const setTenths = (on: boolean): void => {
  tenths = on;
};
export const showsTenths = (): boolean => tenths;
/** The smallest amount shown, $M: what parts are rounded to so that they add up as read. */
export const moneyUnit = (): number => (tenths ? 0.1 : 1);
/** An amount rounded as it is shown, with no negative zero. */
export const nearest = (m: number): number => (tenths ? Math.round(m * 10) / 10 : Math.round(m)) + 0;

export function money(m: number): string {
  const a = Math.abs(m);
  if (tenths && a >= 0.05 && a < 9.95) return `${m < 0 ? '−' : ''}$${a.toFixed(1)}M`;
  const sign = m <= -0.5 ? '−' : '';
  if (a >= 999.5) return `${sign}$${(a / 1000).toFixed(a >= 10000 ? 1 : 2).replace(/\.?0+$/, '')}B`;
  return `${sign}$${Math.round(a)}M`;
}

/** An amount in a column that adds up. Where tenths show, the big ones show theirs too, or the sum would look wrong. */
export const exact = (m: number): string => (tenths && Math.abs(m) >= 9.95 && Math.abs(m) < 999.5 ? `${m < 0 ? '−' : ''}$${Math.abs(m).toFixed(1)}M` : money(m));
export const exactDelta = (m: number): string => (nearest(m) === 0 ? '$0M' : `${m > 0 ? '+' : '−'}${exact(Math.abs(m))}`);

/** Someone's pay, to a tenth of a million: "$3.4M". */
export const salary = (m: number): string => (Math.abs(m) >= 20 ? money(m) : `$${m.toFixed(1)}M`);

/** Ordinary capitalized words in lower case, for use inside a sentence. EPS, R&D and IT stay as they are. */
export const midSentence = (x: string) => x.replace(/\b[A-Z][a-z]+/g, (w) => w.toLowerCase());

export function dollars(x: number): string {
  return `${x < 0 ? '−' : ''}$${twoPlaces(x)}`;
}

/** 1051.8 as "1,051.80". */
function twoPlaces(x: number): string {
  return Math.abs(x).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',');
}

/** Signed dollar change, e.g. +$0.06. */
export function dollarsDelta(x: number): string {
  if (Math.abs(x) < 0.005) return '$0.00';
  return `${x > 0 ? '+' : '−'}$${twoPlaces(x)}`;
}

/** Signed percent, e.g. +2.1% or −3.4%. */
export function pctDelta(x: number, digits = 1): string {
  const v = (x * 100).toFixed(digits);
  if (Number(v) === 0) return `0.${'0'.repeat(digits)}%`;
  return `${x > 0 ? '+' : '−'}${v.replace('-', '')}%`;
}

/** Signed percentage points without the unit, e.g. +2.4 or −0.6. */
export function points(x: number): string {
  const v = (x * 100).toFixed(1);
  if (Number(v) === 0) return '0.0';
  return `${x > 0 ? '+' : '−'}${v.replace('-', '')}`;
}

export function pct(x: number, digits = 0): string {
  const v = (x * 100).toFixed(digits);
  // A hair under zero rounds to "-0.0": show it as plain zero.
  return `${Number(v) === 0 ? v.replace('-', '') : v.replace('-', '−')}%`;
}

/** A stretch of a contract: "1 quarter", "7 quarters", "2 years". */
export function span(quarters: number): string {
  if (quarters % 4) return `${quarters} quarter${quarters === 1 ? '' : 's'}`;
  return quarters === 4 ? '1 year' : `${quarters / 4} years`;
}

export function multiple(x: number): string {
  return `${x.toFixed(1).replace('-', '−').replace(/^−0\.0$/, '0.0')}x`;
}

/** Net debt against EBITDA. With more cash than debt there is no debt to measure. */
export const debtMultiple = (x: number): string => (x < -0.05 ? 'Net cash' : multiple(x));
/** Debt before and after: "1.2x → 0.8x", "Net cash, before and after". */
export const debtMove = (a: number, b: number): string => (debtMultiple(a) === debtMultiple(b) && a < -0.05 ? 'Net cash, before and after' : `${debtMultiple(a)} → ${debtMultiple(b)}`);

/** "a" or "an" for the word that follows. */
export const an = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/** Year and quarter of a 0-based quarter index. */
export function quarterLabel(q: number): string {
  return `Year ${Math.floor(q / 4) + 1}, Q${(q % 4) + 1}`;
}

export function quarterShort(q: number): string {
  return `Q${(q % 4) + 1}`;
}

/** Credibility (0.1–0.95) as a letter grade. */
export function grade(c: number): string {
  const steps: [number, string][] = [
    [0.9, 'A+'],
    [0.84, 'A'],
    [0.78, 'A−'],
    [0.72, 'B+'],
    [0.65, 'B'],
    [0.58, 'B−'],
    [0.5, 'C+'],
    [0.4, 'C'],
    [0.3, 'C−'],
  ];
  for (const [min, g] of steps) if (c >= min) return g;
  return 'D';
}

/** Rough credit rating from net debt / EBITDA (industrial bands, research §4). */
export { creditRating } from '../engine/street';

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Short year-and-quarter tag, e.g. "Y1 Q2". */
export function quarterTag(q: number): string {
  return `Y${Math.floor(q / 4) + 1} Q${(q % 4) + 1}`;
}

/** Signed money, e.g. +$38M or −$1.2B. */
export function moneyDelta(m: number): string {
  if (Math.abs(m) < moneyUnit() / 2) return '$0M';
  return `${m > 0 ? '+' : '−'}${money(Math.abs(m))}`;
}

/** Signed percentage points with the unit, e.g. +0.3 pt. */
export function ptsDelta(x: number): string {
  return `${points(x)} pt`;
}

export const sign = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '');

/** +$0.06 / −$0.14, to the cent. */
export const epsDelta = (x: number) => {
  const c = Math.round(x * 100) / 100;
  return `${sign(c)}$${Math.abs(c).toFixed(2)}`;
};
