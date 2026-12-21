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
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  earnings: boolean;
  /** Each rival's close, in its own dollars. */
  rivals: number[];
  /** Quarter index the day belongs to (negative before the tenure). */
  quarter: number;
}

export interface Candle extends Omit<Day, 'quarter'> {
  /** Moving average of closes over the last 8 periods. */
  ma: number;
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
    let prevClose = p0;
    for (let d = 0; d < DAYS_PER_QUARTER; d++) {
      const last = d === DAYS_PER_QUARTER - 1;
      const c = last ? p1 : p0 * Math.exp(path[d]!);
      const o = last ? prevClose * Math.exp(0.8 * jump) : prevClose * Math.exp(0.25 * DAILY_VOL * rng.normal());
      const wick = () => Math.abs(rng.normal()) * DAILY_VOL * 0.6;
      const h = Math.max(o, c) * Math.exp(wick());
      const l = Math.min(o, c) * Math.exp(-wick());
      const v = last ? 3 + 40 * Math.abs(jump) : Math.exp(0.35 * rng.normal());
      days.push({ o, h, l, c, v, earnings: last, rivals: rivals.map((p, k) => p[i]! * Math.exp(rivalPaths[k]![d]!)), quarter });
      prevClose = c;
    }
  }
  return days;
}

export type Range = '1M' | '6M' | '1Y' | 'Tenure';

export interface ChartData {
  candles: Candle[];
  period: 'Daily' | 'Weekly' | 'Monthly';
  maLabel: string;
}

/** Group days into candles of `n` days, aligned so the last candle ends on the last day. */
function aggregate(days: Day[], n: number): Omit<Candle, 'ma'>[] {
  const out: Omit<Candle, 'ma'>[] = [];
  for (let end = days.length; end > 0; end -= n) {
    const g = days.slice(Math.max(0, end - n), end);
    out.unshift({
      o: g[0]!.o,
      c: g[g.length - 1]!.c,
      h: Math.max(...g.map((d) => d.h)),
      l: Math.min(...g.map((d) => d.l)),
      v: g.reduce((a, d) => a + d.v, 0),
      earnings: g.some((d) => d.earnings),
      rivals: g[g.length - 1]!.rivals,
    });
  }
  return out;
}

/** Rebase the rivals so each starts the window at the player's opening price: relative performance. */
function rebased(cs: Candle[]): Candle[] {
  if (cs.length === 0) return cs;
  const base = cs[0]!.o;
  const r0 = cs[0]!.rivals;
  return cs.map((c) => ({ ...c, rivals: c.rivals.map((x, k) => (x / r0[k]!) * base) }));
}

function withMa(cs: Omit<Candle, 'ma'>[]): Candle[] {
  return cs.map((c, i) => {
    const w = cs.slice(Math.max(0, i - 7), i + 1);
    return { ...c, ma: w.reduce((a, x) => a + x.c, 0) / w.length };
  });
}

export function chartData(s: Session, range: Range): ChartData {
  const days = tradingDays(s);
  if (range === '1M') {
    const all = withMa(aggregate(days, 1));
    return { candles: rebased(all.slice(-21)), period: 'Daily', maLabel: '8-day avg' };
  }
  if (range === '6M' || range === '1Y') {
    const all = withMa(aggregate(days, 5));
    return { candles: rebased(all.slice(range === '6M' ? -26 : -52)), period: 'Weekly', maLabel: '8-wk avg' };
  }
  const tenureDays = days.filter((d) => d.quarter >= 0).length;
  const n = tenureDays <= 300 ? 5 : 21;
  const all = withMa(aggregate(days, n));
  const count = Math.ceil(tenureDays / n);
  return {
    candles: count > 0 ? rebased(all.slice(-count)) : [],
    period: n === 5 ? 'Weekly' : 'Monthly',
    maLabel: n === 5 ? '8-wk avg' : '8-mo avg',
  };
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

