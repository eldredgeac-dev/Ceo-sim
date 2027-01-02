/**
 * Full-year guidance (design doc §10). You tell the Street once, in the first quarter, what the year's EPS
 * will be. The other quarters keep it unless you raise or cut it. It is checked once, against the year's
 * EPS. The stock and your credibility move a little; a miss costs most with the board (board.ts).
 */
import { clamp } from '../engine/metrics';
import { cents, versus } from '../engine/street';
import type { MacroRegime, PortfolioChange, QuarterRecord } from '../engine/types';
import { dollars, hair, pct } from './format';
import { shortfall } from './industry';
import type { RivalState } from './rivals';
import { spreadBelow } from './odds';
import { forecast, isPlanQuarter, type Session } from './session';

export type YearPick = 'cautious' | 'plan' | 'ambitious' | 'keep' | 'raise' | 'cut';

export interface YearGuide {
  /** The year's first quarter. */
  from: number;
  eps: number;
  /** What the deals and exits since the last time you gave a number did to it. */
  moved?: number;
  /** Every number you have given for this year, the first one first. */
  moves: { quarter: number; pick: YearPick; eps: number }[];
}

/** How a year's guide ended. */
export interface GuideResult {
  quarter: number;
  guide: number;
  actual: number;
  /** 1 beat, 0 met to the cent, −1 missed. */
  hit: -1 | 0 | 1;
  /** The part of a miss that was yours, not the industry's (1 for a year you made). */
  share: number;
  cut: boolean;
  /** What the board makes of it, in points of confidence. */
  points: number;
}

/** What was bought, left or split does to the rest of the year's EPS: the year's guide and the board's goals move by it the quarter it closes. */
export const dealShift = (changes: PortfolioChange[] | undefined, quarter: number): number => (changes ?? []).reduce((a, c) => a + c.eps, 0) * (4 - (quarter % 4));
/** The same for what you are about to close this quarter. */
export const shiftAhead = (s: Session): number => (s.dealPick || Object.keys(s.exits).length ? dealShift(restOfYear(s)[0]?.changes, s.quarter) : 0);

/** What the CFO expects of the full year: the quarters already in, and the rest of the plan. */
export interface FullYear {
  done: number;
  mid: number;
  sd: number;
}

/** How far the rest of the year tends to land from the plan, by quarters left (one to four), as a share of it. Fitted on 60 bot games. */
const SPREAD = [0.06, 0.066, 0.085, 0.155];
const WIDER: Record<MacroRegime, number> = { expansion: 1, recovery: 1, late: 1.1, recession: 1.7 };
/** The plan holds the economy still, so it runs low in a recession and a little high when things are about to turn. */
const TILT: Record<MacroRegime, [number, number, number, number]> = {
  expansion: [0, 0, 0.01, 0.005],
  late: [-0.015, 0, 0, -0.035],
  recession: [0.04, 0.08, 0.14, 0.22],
  recovery: [-0.03, -0.035, -0.02, 0],
};

const yearSoFar = (s: Session) => s.records.slice(s.quarter - (s.quarter % 4)).reduce((a, r) => a + r.income.adjustedEps, 0);

const seen = new WeakMap<object, Map<string, QuarterRecord[]>>();
/** Management's no-surprise plan for the rest of the year, quarter by quarter, with this quarter's choices as they stand. */
export function restOfYear(s: Session): QuarterRecord[] {
  // Everything the forecast can depend on that the player can still change.
  const key = JSON.stringify([s.cards.map((c) => [c.id, c.choice]), s.orders, s.postures, s.plan, s.capital, s.capitalCheck, s.bets, s.exits, s.dealPick, s.teamOrders, s.cutLeftover, ...(s.ceo ? [s.ceo.perks] : [])]);
  let by = seen.get(s.state);
  if (!by) seen.set(s.state, (by = new Map()));
  const hit = by.get(key);
  if (hit) return hit;
  const out: QuarterRecord[] = [];
  forecast(s, s.cards, { quarters: 4 - (s.quarter % 4), each: (r) => out.push(r) });
  by.set(key, out);
  return out;
}

export function fullYear(s: Session): FullYear {
  const left = 4 - (s.quarter % 4);
  const done = yearSoFar(s);
  const rest = restOfYear(s).reduce((a, r) => a + r.income.adjustedEps, 0);
  const regime = s.state.regime;
  const size = Math.max(0.15 * left, Math.abs(rest));
  return { done, mid: done + rest + TILT[regime][left - 1]! * size, sd: SPREAD[left - 1]! * WIDER[regime] * size };
}

/** Odds the year's EPS reaches a number, to the cent. */
export const reachOdds = (y: FullYear, eps: number): number => clamp(spreadBelow((y.mid - (cents(eps) - 0.005)) / Math.max(0.01, y.sd)), 0.02, 0.98);

/** Guides are round numbers, to a nickel. */
const nickel = (x: number) => Math.round(20 * x) / 20;
const LEAN = { cautious: -0.07, plan: 0, ambitious: 0.08 } as const;

export interface GuideChoice {
  id: YearPick;
  label: string;
  eps: number;
  odds: number;
  /** Points of board confidence at year-end if you make it. */
  worth: number;
  /** What saying it does to the stock today (log). */
  stock: number;
}

/** Log moves in the stock: small on purpose. The business moves the stock, not the talk. */
const SAY: Record<YearPick, number> = { cautious: 0, plan: 0.005, ambitious: 0.01, keep: 0, raise: 0.01, cut: -0.025 };
const JUDGED = { hit: 0.005, miss: -0.025 };
/** Credibility points, 0 to 1. */
const TRUST = { hit: 0.04, bold: 0.02, miss: -0.05, cut: -0.02 };

/** Board confidence for making the year's guide: the more you promised, the more it is worth. A cut guide earns nothing. */
const WORTH: Record<YearPick, number> = { cautious: 2, plan: 3, ambitious: 5, keep: 0, raise: 2, cut: 0 };
const worthOf = (picks: YearPick[]): number => (picks.includes('cut') ? 0 : Math.min(6, picks.reduce((a, p) => a + WORTH[p], 0)));
/** And for missing it: less for a near miss than for a big one. */
export const MISS_POINTS = { near: 4, far: 8 };

const LABEL: Record<YearPick, string> = { cautious: 'Cautious', plan: 'On plan', ambitious: 'Ambitious', keep: 'Keep it', raise: 'Raise', cut: 'Cut' };

export const defaultPick = (s: Session): YearPick => (isPlanQuarter(s.quarter) || !s.guide ? 'cautious' : 'keep');

/** The guides you can give this quarter: three levels in Q1, then keep, raise or cut. */
export function guideChoices(s: Session): GuideChoice[] {
  const y = fullYear(s);
  const said = defaultPick(s) === 'cautious' ? [] : s.guide!.moves.map((m) => m.pick);
  const make = (id: YearPick, eps: number): GuideChoice => ({ id, label: LABEL[id], eps: cents(eps), odds: reachOdds(y, eps), worth: worthOf([...said, id]), stock: SAY[id] });
  if (defaultPick(s) === 'cautious') {
    const size = Math.max(0.6, Math.abs(y.mid));
    return (['cautious', 'plan', 'ambitious'] as const).map((id) => make(id, nickel(y.mid + LEAN[id] * size)));
  }
  const now = s.guide!.eps + shiftAhead(s);
  const step = Math.max(0.05, nickel(0.04 * Math.abs(now)));
  return [
    make('cut', Math.min(nickel(now) - step, nickel(y.mid - 0.6 * y.sd))),
    make('keep', now),
    make('raise', Math.max(nickel(now) + step, nickel(y.mid - 0.6 * y.sd))),
  ];
}

/**
 * The guide this quarter closes with, and what it was by default (for "what if you hadn't"). `shift` is what this quarter's
 * deals really did to the year, once they have closed: a guide you keep moves by it, so a deal alone is never a miss or a beat.
 */
export function guideNow(s: Session, shift?: number): { pick: YearPick; eps: number; base: number } {
  const usual = defaultPick(s);
  const given = s.guidePick;
  if ((given?.pick ?? usual) === 'keep' && s.guide) {
    const eps = s.guide.eps + (shift ?? shiftAhead(s));
    return { pick: 'keep', eps, base: eps };
  }
  // A replay brings the numbers with it.
  if (given?.eps !== undefined) return { pick: given.pick, eps: given.eps, base: given.base ?? given.eps };
  const pick = given?.pick ?? usual;
  const all = guideChoices(s);
  const at = (id: YearPick) => all.find((x) => x.id === id) ?? all.find((x) => x.id === usual)!;
  return { pick, eps: at(pick).eps, base: at(usual).eps };
}

/** The guide after this quarter's word on it, and what saying it does. */
export function sayGuide(s: Session, shift = 0): { guide: YearGuide; pick: YearPick; base: number; sentiment: number; credibility: number } {
  const { pick, eps, base } = guideNow(s, shift);
  const moves = isPlanQuarter(s.quarter) || !s.guide ? [] : s.guide.moves;
  const from = s.quarter - (s.quarter % 4);
  const moved = pick === 'keep' ? (s.guide?.moved ?? 0) + shift : 0;
  const guide = { from, eps, ...(moved ? { moved } : {}), moves: pick === 'keep' ? moves : [...moves, { quarter: s.quarter, pick, eps }] };
  // The engine halves what is said on a call.
  return { guide, pick, base, sentiment: 2 * SAY[pick], credibility: pick === 'cut' ? TRUST.cut : 0 };
}

/** The year is in: check it against the guide. Null in any other quarter. */
export function judgeGuide(guide: YearGuide, quarter: number, year: QuarterRecord[], rivals: RivalState[]): { result: GuideResult; sentiment: number; credibility: number } | null {
  if (quarter % 4 !== 3 || year.length < 4) return null;
  const actual = year.reduce((a, r) => a + r.income.adjustedEps, 0);
  const hit = versus(actual, guide.eps) as -1 | 0 | 1;
  const short = (guide.eps - actual) / Math.max(0.2, Math.abs(guide.eps));
  // The rivals' shortfall comes off a miss; some of it always sticks.
  const share = hit < 0 ? clamp(1 - shortfall(rivals, 4).eps / Math.max(0.01, short), 0.25, 1) : 1;
  const cut = guide.moves.some((m) => m.pick === 'cut');
  const bold = guide.moves.some((m) => m.pick === 'ambitious' || m.pick === 'raise') && !cut;
  const result: GuideResult = { quarter, guide: guide.eps, actual, hit, share, cut, points: hit < 0 ? -share * (MISS_POINTS.near + (MISS_POINTS.far - MISS_POINTS.near) * clamp(short / 0.1, 0, 1)) : worthOf(guide.moves.map((m) => m.pick)) };
  return hit < 0
    ? { result, sentiment: 2 * JUDGED.miss * share, credibility: TRUST.miss * share }
    : { result, sentiment: cut ? 0 : 2 * JUDGED.hit, credibility: cut ? 0 : TRUST.hit + (bold ? TRUST.bold : 0) };
}

export function setGuide(s: Session, pick: YearPick): Session {
  if (s.phase !== 'briefing') return s;
  const { guidePick: _was, ...rest } = s;
  return pick === 'keep' ? rest : { ...rest, guidePick: { pick } };
}

/** The result in a sentence. */
export const guideResultText = (r: GuideResult): string =>
  r.hit < 0
    ? `You guided the year at ${dollars(r.guide)} a share and earned ${dollars(r.actual)}: a miss${hair(r.actual, r.guide)}${r.share < 0.95 ? `, though the rivals fell short too and the board forgives ${pct(1 - r.share)} of it` : ''}.`
    : `You guided the year at ${dollars(r.guide)} a share and earned ${dollars(r.actual)}: ${r.hit ? `a beat${hair(r.actual, r.guide)}` : 'right on it'}.`;

/** What a guide move is called in your list of decisions. */
export const guideMoveText = (pick: YearPick, eps: number): string => `Full-year guidance: ${pick === 'raise' ? 'raised to' : pick === 'cut' ? 'cut to' : pick === 'ambitious' ? 'ambitious at' : 'on plan at'} ${dollars(eps)}`;
