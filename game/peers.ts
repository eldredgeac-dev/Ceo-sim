/**
 * You against your rivals (design doc §3b): the same quarter's growth, margin and EPS for you and for the
 * three rivals' average. Growth is organic, so nobody buys their way ahead. A recession cuts everyone's EPS; the gap is what says how you ran the company.
 */
import type { PeriodPoint } from '../engine/types';
import { organicGrowth } from '../engine/bridge';
import { mean } from '../engine/metrics';
import { operatingProfit } from './ledger';
import { pctDelta, points, ptsDelta } from './format';
import { rivalMean } from './rivals';
import { pointAt } from './restated';
import { heldReturn } from './spins';
import type { Session } from './session';

export interface PeerRow {
  id: 'sales' | 'margin' | 'eps' | 'price';
  label: string;
  you: string;
  rivals: string;
  /** Your number less theirs, in points (0.05 = 5 points better), rounded as shown. */
  gap: number;
  gapText: string;
}

export interface PeerView {
  rows: PeerRow[];
  /** The EPS row in a sentence (sales when EPS has no meaningful growth rate). */
  story: string;
}

/** Below this EPS ($ a quarter) a year ago, a growth rate says nothing. */
const EPS_BASE = 0.1;
const tenth = (x: number) => Math.round(x * 1000) / 1000 + 0;

const row = (id: PeerRow['id'], label: string, you: number, rivals: number, fmt: (x: number) => string): PeerRow => {
  // The gap is taken from the figures shown, so the row always adds up.
  const gap = tenth(tenth(you) - tenth(rivals));
  return { id, label, you: fmt(you), rivals: fmt(rivals), gap, gapText: points(gap) };
};

const cents = (x: number) => Math.round(100 * x) / 100;

/** This quarter against a year ago, for you and the rivals. Null when a save has no rivals' history. */
export function peerView(s: Session): PeerView | null {
  const q = s.records.length - 1;
  if (q < 0) return null;
  const mine = { now: s.records[q]!.point, ago: pointAt(s, q - 4) };
  const theirs = s.rivals.flatMap((r) => {
    const t = r.state.trailing;
    const [now, ago] = [t.at(-1)?.point, t.at(-5)?.point];
    return now && ago ? [{ now, ago }] : [];
  });
  if (!mine.ago || !theirs.length) return null;
  const growth = (p: { now: PeriodPoint; ago: PeriodPoint }) => organicGrowth(p.ago, p.now).organic;
  const margin = (p: PeriodPoint) => operatingProfit(p) / p.revenue;
  const change = (p: { now: PeriodPoint; ago: PeriodPoint }) => margin(p.now) - margin(p.ago);
  const rows = [
    row('sales', 'Organic growth', growth(mine), mean(theirs.map(growth)), pctDelta),
    row('margin', 'Margin change', change(mine), mean(theirs.map(change)), ptsDelta),
  ];
  // The rivals' average EPS, then and now: one rival near zero can't swamp the average.
  const eps = { now: mean(theirs.map((p) => p.now.adjustedEps)), ago: mean(theirs.map((p) => p.ago.adjustedEps)) };
  const meaningful = mine.ago.adjustedEps >= EPS_BASE && eps.ago >= EPS_BASE;
  if (meaningful) rows.push(row('eps', 'EPS growth', cents(mine.now.adjustedEps) / cents(mine.ago.adjustedEps) - 1, eps.now / eps.ago - 1, pctDelta));
  return { rows, story: story(rows.at(-1)!.id === 'eps' ? rows.at(-1)! : rows[0]!, s.records[q]!.regime === 'recession') };
}

/** The stock's quarter against the rivals' average, for the stock panel. */
export function stockAgainst(s: Session): PeerRow | null {
  const theirs = s.rivals.filter((r) => r.last);
  if (!theirs.length || !s.records.length) return null;
  const r = s.records.at(-1)!;
  return row('price', r.spinValue ? 'Stock, and what you spun off' : 'Stock this quarter', heldReturn(r), rivalMean(theirs, (r) => r.last!.priceReturn), pctDelta);
}

const bare = (x: string) => x.replace(/^[+−]/, '');
export const pointsText = (gap: number) => {
  const n = bare(points(gap));
  return `${n} ${n === '1.0' ? 'point' : 'points'}`;
};
/** "5.0 points better than the rivals", or level with them. */
export const gapWords = (gap: number) => (gap === 0 ? 'level with the rivals' : `${pointsText(gap)} ${gap > 0 ? 'better' : 'worse'} than the rivals`);

function story(r: PeerRow, recession: boolean): string {
  const what = r.id === 'eps' ? 'EPS' : 'sales';
  const zero = (x: string) => !/[1-9]/.test(x);
  const up = (x: string) => x.startsWith('+');
  const verb = (x: string) => (zero(x) ? (what === 'EPS' ? 'was flat' : 'were flat') : `${up(x) ? 'rose' : 'fell'} ${bare(x)}`);
  const them = recession && !up(r.rivals) && !zero(r.rivals) ? `The recession cut the rivals’ ${what} ${bare(r.rivals)} on average` : `The rivals’ ${what} ${verb(r.rivals)} on average`;
  return `${them}. Yours ${verb(r.you)}: ${gapWords(r.gap)}.`;
}
