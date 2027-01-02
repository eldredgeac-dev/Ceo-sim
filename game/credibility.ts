/**
 * Every change in credibility with its cause, in points on the 0-100 score, for the results screens. The
 * engine splits the change by step (credibilityParts); the session names what you did and what came back.
 */
import type { CredibilityPart, EventKind, QuarterRecord } from '../engine/types';
import { versus } from '../engine/street';
import { roundToSum } from './bridges';
import { dollars, gapText } from './format';
import { STREET, type QuarterLog, type Session } from './session';

export interface CredibilityLine {
  label: string;
  /** Points on the score, as shown (−10). */
  pts: number;
}

export interface CredibilityChange {
  from: number;
  to: number;
  /** They add up to `to - from`. */
  lines: CredibilityLine[];
}

const EVENT: Record<EventKind, string> = { litigation: 'Litigation reserve', recall: 'Product recall', programFailure: 'Failed R&D program' };
const score = (c: number) => Math.round(100 * c);

function resultLabel(r: QuarterRecord, honeymoon: boolean): string {
  const v = versus(r.income.adjustedEps, r.consensus);
  if (v >= 0) return v > 0 ? 'EPS beat' : 'EPS in line with the Street';
  if (r.surprise >= -0.01) return 'EPS close to the Street’s number';
  const sector = Math.round(100 * (1 - (r.missShare ?? 1)));
  const why = [...(sector >= 5 ? [`${sector}% off: the rivals missed too`] : []), ...(honeymoon ? ['half, you’re new'] : [])];
  return `EPS miss of ${gapText(r.consensus - r.income.adjustedEps)}${why.length ? ` (${why.join('; ')})` : ''}`;
}

function partLines(p: CredibilityPart, r: QuarterRecord, log: QuarterLog | undefined, honeymoon: boolean): { label: string; v: number }[] {
  switch (p.cause) {
    case 'fade':
      return [{ label: 'A top score fades unless you keep earning it', v: p.v }];
    case 'result':
      return [{ label: resultLabel(r, honeymoon), v: p.v }];
    case 'guide':
      return [{ label: r.guideCall === 'delivered' ? 'You delivered the raised guide' : r.guideCall === 'warned' ? 'Your warning came true' : 'Your warning was a false alarm', v: p.v }];
    case 'event':
      return [{ label: `${EVENT[p.kind!]}${honeymoon ? ' (half, you’re new)' : ''}`, v: p.v }];
    case 'call':
      return [{ label: 'Full-year guidance', v: p.v }];
    case 'extras': {
      // What the choices asked for, and what was left of it after the squeeze near the top or bottom.
      const named = log?.trust ?? [];
      const asked = named.reduce((a, x) => a + x.v, 0);
      if (!named.length || Math.abs(asked) < 1e-9) return [{ label: 'Your choices', v: p.v }];
      return named.map((x) => ({ label: x.name, v: (x.v * p.v) / asked }));
    }
  }
}

/** What moved credibility in a quarter (default: the latest). Null for quarters played before causes were kept. */
export function credibilityChange(s: Pick<Session, 'records' | 'history'>, q = s.records.length - 1): CredibilityChange | null {
  const r = s.records[q];
  if (!r?.credibilityParts) return null;
  const honeymoon = q < STREET.honeymoonQuarters;
  const [from, to] = [score(r.credibilityBefore), score(r.credibility)];
  const all = r.credibilityParts.flatMap((p) => partLines(p, r, s.history[q], honeymoon));
  const pts = roundToSum(all.map((x) => 100 * x.v), to - from, 1);
  const lines = all.map((x, i) => ({ label: x.label, pts: pts[i]! })).filter((x) => x.pts !== 0);
  return { from, to, lines: lines.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)) };
}
