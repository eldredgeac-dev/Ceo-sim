/** Mirrors BENCHMARKS.md. Edit both together. */
export interface Benchmark {
  id: string;
  label: string;
  min?: number;
  max?: number;
  /** How to print values and bounds. */
  unit: 'pct' | 'quarters' | 'x';
}

export const BENCHMARKS: Benchmark[] = [
  { id: 'quarterlySd', label: 'Quarterly total-return s.d.', min: 0.08, max: 0.12, unit: 'pct' },
  { id: 'annualVol', label: 'Annualized volatility', min: 0.18, max: 0.3, unit: 'pct' },
  { id: 'bigMoves', label: 'Quarters with a move > 10%', min: 0.2, max: 0.3, unit: 'pct' },
  { id: 'worstQuarter', label: 'Worst single quarter', min: -0.45, unit: 'pct' },
  { id: 'bestQuarter', label: 'Best single quarter', max: 0.5, unit: 'pct' },
  { id: 'medianDrawdown', label: 'Median max drawdown (10 yrs)', min: 0.3, max: 0.45, unit: 'pct' },
  { id: 'tsrP10', label: '10-yr annualized TSR, p10', min: -0.04, max: 0.0, unit: 'pct' },
  { id: 'tsrP50', label: '10-yr annualized TSR, median', min: 0.06, max: 0.1, unit: 'pct' },
  { id: 'tsrP90', label: '10-yr annualized TSR, p90', min: 0.13, max: 0.18, unit: 'pct' },
  { id: 'negativeShare', label: 'Tenures with negative TSR', min: 0.1, max: 0.25, unit: 'pct' },
  { id: 'beatRate', label: 'EPS beat rate', min: 0.65, max: 0.8, unit: 'pct' },
  { id: 'eventShare', label: 'Tenures with >= 1 major adverse event', min: 0.3, max: 0.5, unit: 'pct' },
  { id: 'fastLag', label: 'Fast levers: quarters to a >1% revenue effect (slowest probe)', max: 2, unit: 'quarters' },
  { id: 'rdRevenueLag', label: 'R&D: quarters to a >1% revenue effect', min: 4, max: 8, unit: 'quarters' },
  { id: 'rdLeadLag', label: 'R&D: quarters to a >1% move in a leading indicator', max: 2, unit: 'quarters' },
  { id: 'h2hMin', label: 'Head-to-head win rate, lowest pair', min: 0.25, unit: 'pct' },
  { id: 'h2hMax', label: 'Head-to-head win rate, highest pair', max: 0.75, unit: 'pct' },
  { id: 'buybackRecessionLeverage', label: 'Buyback-heavy: tenures >3.5x ND/EBITDA in a recession', max: 0.1, unit: 'pct' },
];

export function fmtBench(v: number, unit: Benchmark['unit']): string {
  if (!Number.isFinite(v)) return 'never';
  if (unit === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (unit === 'quarters') return `Q${v}`;
  return `${v.toFixed(2)}x`;
}

export function rangeText(b: Benchmark): string {
  if (b.min !== undefined && b.max !== undefined) return `${fmtBench(b.min, b.unit)} to ${fmtBench(b.max, b.unit)}`;
  if (b.min !== undefined) return `>= ${fmtBench(b.min, b.unit)}`;
  return `<= ${fmtBench(b.max!, b.unit)}`;
}

export function passes(b: Benchmark, v: number): boolean {
  if (!Number.isFinite(v)) return false;
  return (b.min === undefined || v >= b.min) && (b.max === undefined || v <= b.max);
}
