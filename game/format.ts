/** Display helpers. Engine money is in $ millions; prices and EPS are in dollars. */

export function money(m: number): string {
  const a = Math.abs(m);
  const sign = m < 0 ? '−' : '';
  if (a >= 1000) return `${sign}$${(a / 1000).toFixed(a >= 10000 ? 1 : 2).replace(/\.?0+$/, '')}B`;
  return `${sign}$${Math.round(a)}M`;
}

/** Ordinary capitalized words in lower case, for use inside a sentence. EPS, R&D and IT stay as they are. */
export const midSentence = (x: string) => x.replace(/\b[A-Z][a-z]+/g, (w) => w.toLowerCase());

export function dollars(x: number): string {
  return `${x < 0 ? '−' : ''}$${Math.abs(x).toFixed(2)}`;
}

/** Signed dollar change, e.g. +$0.06. */
export function dollarsDelta(x: number): string {
  if (Math.abs(x) < 0.005) return '$0.00';
  return `${x > 0 ? '+' : '−'}$${Math.abs(x).toFixed(2)}`;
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
  return `${(x * 100).toFixed(digits).replace(/^-/, '−')}%`;
}

export function multiple(x: number): string {
  return `${x.toFixed(1)}x`;
}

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
export function creditRating(leverage: number): string {
  if (leverage < 0.5) return 'AA';
  if (leverage < 1.5) return 'A';
  if (leverage < 2.8) return 'BBB';
  if (leverage < 4) return 'BB';
  return 'B';
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Short year-and-quarter tag, e.g. "Y1 Q2". */
export function quarterTag(q: number): string {
  return `Y${Math.floor(q / 4) + 1} Q${(q % 4) + 1}`;
}

/** Signed money, e.g. +$38M or −$1.2B. */
export function moneyDelta(m: number): string {
  if (Math.abs(m) < 0.5) return '$0M';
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
