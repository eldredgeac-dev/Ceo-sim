/**
 * Price history for the briefing chart. The engine moves the stock once a quarter; the chart
 * fills in trading days with a seeded random bridge that lands exactly on each quarter-end
 * price, with the earnings reaction on the last day of the quarter (the "E" marker).
 * Deterministic: the same session always draws the same chart.
 */
import { Rng } from '../engine/rng';
import type { Session } from './session';

export const DAYS_PER_QUARTER = 63;
/** Quarters of made-up history before the tenure starts, so the first chart isn't empty. */
export const PRE_QUARTERS = 4;
const DAILY_VOL = 0.22 / Math.sqrt(252);

export interface Day {
  /** Closing price. */
  c: number;
  earnings: boolean;
  /** Each rival's close, in its own dollars. */
  rivals: number[];
  /** Quarter index the day belongs to (negative before the tenure). */
  quarter: number;
}

export interface ChartPoint {
  price: number;
  /** The rivals' average, starting the window at your price: relative performance. */
  rivals: number;
  earnings: boolean;
}

/** Made-up history before the tenure, ending at `start`. */
function preHistory(rng: Rng, start: number): number[] {
  const pre: number[] = [start];
  for (let k = 0; k < PRE_QUARTERS; k++) pre.unshift(pre[0]! * Math.exp(-(0.02 + 0.08 * rng.normal())));
  return pre;
}

/** Quarter-end prices: PRE_QUARTERS of history, the opening price, then each played quarter. */
export function quarterEnds(s: Session): { stock: number[]; rivals: number[][] } {
  const rng = new Rng(s.seed * 131 + 7);
  const stock = [...preHistory(rng, s.state.initialPrice), ...s.records.map((r) => r.price)];
  const rivals = s.rivals.map((r) => [...preHistory(rng, r.prices[0]!), ...r.prices.slice(1, s.quarter + 1)]);
  return { stock, rivals };
}

/** Log size of the earnings-day jump: the EPS reaction and any event news. */
function earningsJump(s: Session, quarter: number, total: number, rng: Rng): number {
  const r = quarter >= 0 ? s.records[quarter] : undefined;
  if (!r) return 0.35 * total + 0.02 * rng.normal();
  const raw = r.rawLogMove;
  const scale = Math.abs(raw) > 1e-9 ? total / raw : 1;
  return (r.sentimentMove.surprise + r.sentimentMove.events + (r.sentimentMove.news ?? 0)) * scale;
}

function bridge(rng: Rng, n: number, target: number): number[] {
  const w: number[] = [];
  let x = 0;
  for (let d = 0; d < n; d++) w.push((x += DAILY_VOL * rng.normal()));
  const end = w[n - 1]!;
  return w.map((v, d) => v - ((d + 1) / n) * (end - target));
}

export function tradingDays(s: Session): Day[] {
  const { stock, rivals } = quarterEnds(s);
  const days: Day[] = [];
  for (let i = 0; i + 1 < stock.length; i++) {
    const quarter = i - PRE_QUARTERS;
    const rng = new Rng(s.seed * 31 + (i + 1) * 977 + 5);
    const p0 = stock[i]!;
    const p1 = stock[i + 1]!;
    const total = Math.log(p1 / p0);
    const jump = earningsJump(s, quarter, total, rng);
    const path = bridge(rng, DAYS_PER_QUARTER - 1, total - jump);
    const rivalPaths = rivals.map((p) => bridge(rng, DAYS_PER_QUARTER, Math.log(p[i + 1]! / p[i]!)));
    for (let d = 0; d < DAYS_PER_QUARTER; d++) {
      const last = d === DAYS_PER_QUARTER - 1;
      days.push({ c: last ? p1 : p0 * Math.exp(path[d]!), earnings: last, rivals: rivals.map((p, k) => p[i]! * Math.exp(rivalPaths[k]![d]!)), quarter });
    }
  }
  return days;
}

export type Range = '1M' | '6M' | '1Y' | 'Tenure';

export interface ChartData {
  points: ChartPoint[];
  period: 'Daily' | 'Weekly' | 'Monthly';
}

/** Every `n`th close, aligned so the last point is the last day. A stretch with earnings shows the results-day close. */
function sample(days: Day[], n: number): Day[] {
  const out: Day[] = [];
  for (let end = days.length; end > 0; end -= n) {
    const g = days.slice(Math.max(0, end - n), end);
    out.unshift(g.find((d) => d.earnings) ?? g[g.length - 1]!);
  }
  return out;
}

/** Your price, and the average of the rivals' moves since the window opened, from the same start. */
function against(days: Day[]): ChartPoint[] {
  const first = days[0];
  if (!first) return [];
  return days.map((d) => ({
    price: d.c,
    rivals: (first.c * d.rivals.reduce((a, x, k) => a + x / first.rivals[k]!, 0)) / d.rivals.length,
    earnings: d.earnings,
  }));
}

export function chartData(s: Session, range: Range): ChartData {
  const days = tradingDays(s);
  if (range === '1M') return { points: against(sample(days, 1).slice(-21)), period: 'Daily' };
  if (range !== 'Tenure') return { points: against(sample(days, 5).slice(range === '6M' ? -26 : -52)), period: 'Weekly' };
  // The tenure starts from the price on the day you took over.
  const tenure = days.filter((d) => d.quarter >= 0);
  const n = tenure.length <= 300 ? 5 : 21;
  const opening = { ...days[days.length - tenure.length - 1]!, earnings: false };
  return { points: tenure.length ? against([opening, ...sample(tenure, n)]) : [], period: n === 5 ? 'Weekly' : 'Monthly' };
}

/** Round tick values for the price axis. */
export function priceTicks(lo: number, hi: number, count = 4): number[] {
  const span = Math.max(hi - lo, 1e-6);
  const raw = span / (count - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw) ?? 10 * mag;
  const first = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let t = first; ticks.length < count + 2 && t <= hi + step; t += step) ticks.push(Number(t.toFixed(6)));
  return ticks;
}

