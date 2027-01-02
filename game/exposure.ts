/**
 * How exposed you are to an activist or a bid (design doc §10): one score out of 100 made of real weak spots,
 * each with its number and what would lower it. The same score sets the odds that somebody turns up
 * (campaign.ts), and the biggest reason decides who.
 */
import { levers } from './ceo';
import { grain } from './size';
import { pointsNow } from '../engine/restate';
import { BARS, type Style } from '../data/campaigns';
import { clamp, mean } from '../engine/metrics';
import { heldUnits } from '../engine/portfolio';
import { exitTerms } from './exits';
import { dollars, money, pct } from './format';
import { marginOf } from './industry';
import { rivalMean, rivalTsr } from './rivals';
import type { Session } from './session';
import { spareCashOf } from './treasury';
import { strangers } from './industries';
import { shortOf } from './units';
import { valuationView } from './valuation';

export type WeakId = 'stock' | 'margin' | 'cash' | 'unit' | 'pe' | 'promise' | 'bid' | 'sprawl' | 'name';
export interface Weak {
  id: WeakId;
  label: string;
  /** What it adds to the score, and the most it can. */
  points: number;
  max: number;
  /** The number behind it, and what would lower it. */
  text: string;
  fix: string;
}
export type Level = 'Low' | 'Some' | 'High';
export interface Exposure {
  score: number;
  level: Level;
  /** Every weak spot that adds something, biggest first. */
  reasons: Weak[];
  /** Still in your first year: nobody comes yet. */
  safe: boolean;
}

export const levelOf = (score: number): Level => (score >= BARS.high ? 'High' : score >= BARS.some ? 'Some' : 'Low');

/** Your return against the rivals' over up to two years, dividends included, in points a year (0.05 = 5 points ahead). */
export function stockGap(s: Pick<Session, 'quarter' | 'records' | 'rivals'>, quarters = 8): number {
  const n = Math.min(quarters, s.quarter);
  if (!n || !s.rivals.length) return 0;
  const yearly = (x: number) => (n > 4 ? Math.pow(Math.max(x, 1e-6), 4 / n) : x);
  const you = s.records.slice(-n).reduce((a, r) => a * (1 + r.totalReturn), 1);
  const at = s.rivals[0]!.prices.length - 1;
  return yearly(you) - yearly(rivalMean(s.rivals, (r) => rivalTsr(r, at) / rivalTsr(r, at - n)));
}

/** Your operating margin over the last year, less the rivals'. */
export function marginGap(s: Session): { you: number; them: number; gap: number } {
  const you = marginOf(pointsNow(s.state).slice(-4));
  const them = s.rivals.length ? mean(s.rivals.map((r) => marginOf(r.state.trailing.slice(-4).map((t) => t.point)))) : you;
  return { you, them, gap: you - them };
}

/** The unit that would add most to the stock if the Street priced it on its own ($M over its share of what the company is worth). */
export function hiddenUnit(s: Session): { unitId: string; more: number } | null {
  const units = heldUnits(s.state);
  if (units.length < 2) return null;
  const cap = s.state.street.price * s.state.sharesOutstanding;
  const whole = cap + s.state.balance.debt - s.state.balance.cash;
  const terms = units.map((u) => exitTerms(s, u.id));
  const earned = terms.reduce((a, t) => a + t.ebitda, 0);
  if (earned <= 0) return null;
  const best = terms.map((t) => ({ unitId: t.unitId, more: t.value - (t.ebitda / earned) * whole })).sort((a, b) => b.more - a.more)[0]!;
  return best;
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const pointsText = (x: number) => {
  const n = Math.round(Math.abs(100 * x));
  return n ? `${n} point${n === 1 ? '' : 's'} a year ${x < 0 ? 'behind' : 'ahead of'} your rivals` : 'level with your rivals';
};

export function exposure(s: Session): Exposure {
  const cap = Math.max(1, s.state.street.price * s.state.sharesOutstanding);
  const out: Weak[] = [];
  const push = (id: WeakId, label: string, raw: number, max: number, text: string, fix: string) => {
    const points = Math.round(clamp(raw, 0, max));
    if (points > 0) out.push({ id, label, points, max, text, fix });
  };
  const gap = stockGap(s);
  if (s.quarter) push('stock', 'Stock against rivals', 8 - 130 * gap, 30, `Your holders’ return is ${pointsText(gap)}${s.quarter > 4 ? ' over two years' : ''}.`, 'Beat the Street and keep your promises. It takes a few good quarters.');
  const m = marginGap(s);
  push('margin', 'Margins', 4 - 300 * m.gap, 20, `You keep ${pct(m.you, 1)} of sales as operating profit. Rivals keep ${pct(m.them, 1)}.`, 'Cut overhead, raise prices where you can, or fix the weakest unit.');
  const spare = spareCashOf(s.state);
  push('cash', 'Idle cash', 250 * (spare / cap - 0.01), 15, `${money(spare)} is sitting idle, ${pct(spare / cap, 1)} of what the company is worth.`, 'Put it to work: buy back stock, repay debt or invest it.');
  const u = hiddenUnit(s);
  if (u) push('unit', `${shortOf(u.unitId)} on its own`, (80 * u.more) / cap, 15, `Priced like its own peers, ${shortOf(u.unitId)} would add about ${money(Math.round(u.more / (50 * grain(s.state))) * 50 * grain(s.state))} to your value.`, 'Sell it or spin it off at the unit review, or lift the rest of the company to its level.');
  const odd = strangers(s.state);
  if (s.state.sprawl && odd.length) push('sprawl', 'A bit of everything', 200 * s.state.sprawl, 15, `${list(odd.map((x) => x.short))} ${odd.length === 1 ? 'has' : 'have'} little to do with the rest. The Street takes ${pct(s.state.sprawl, 1)} off your value for it.`, 'Beat your rivals on growth and margins and the doubts go away. Or add a business that ties them together, or let one go.');
  const v = valuationView(s);
  if (v) push('pe', 'Cheap stock', 60 * (1 - v.raw.pe / v.raw.fair), 15, v.means ? `You trade at ${v.you.pe!.toFixed(1)} times earnings. Your growth would earn about ${v.fair.toFixed(1)}.` : 'The stock looks cheap against your rivals’ for the growth the Street expects.', 'Build trust with the Street, or buy back stock while it is cheap.');
  if ((s.flags.activistUntil ?? -1) >= s.quarter) push('promise', 'Missed targets', 10, 10, 'You missed an Investor Day target, and holders remember.', 'It fades within a year or so. Hit the next ones.');
  if ((s.flags.spurnedUntil ?? -1) >= s.quarter && s.turned) push('bid', 'The bid you turned down', s.state.street.price < s.turned.price ? 10 : 3, 10, `You said no to ${dollars(s.turned.price)} a share. The stock is at ${dollars(s.state.street.price)}.`, 'Get the stock above the price you refused.');
  // What you are known for. It can help as well.
  const name = Math.round(levers(s).exposed);
  if (name) out.push({ id: 'name', label: 'Your reputation', points: name, max: 15, text: name > 0 ? 'Funds have read your record, and they think holders would side with them.' : 'Holders trust you more than most, so funds look elsewhere first.', fix: name > 0 ? 'Build a better record: what you did wrong counts for less each year.' : 'Keep doing what earned it. It fades if you stop.' });
  out.sort((a, b) => b.points - a.points);
  const score = clamp(out.reduce((a, w) => a + w.points, 0), 0, 100);
  return { score, level: levelOf(score), reasons: out, safe: s.quarter < 4 };
}

/** The kind of fund each weak spot draws. */
export const DRAWS: Record<WeakId, Style> = { stock: 'ceo', margin: 'cost', cash: 'buyback', unit: 'breakup', pe: 'buyback', promise: 'ceo', bid: 'ceo', sprawl: 'breakup', name: 'ceo' };
