/**
 * The analysts who cover you (design doc §10): eight firms, each with its own way of valuing a company. After
 * every report each sets a price target, a rating and one reason, all from your real numbers. They follow the
 * business: nothing they say moves the stock.
 */
import { analystsOpen } from './size';
import { creditRating } from '../engine/street';
import { clamp, freeCash, mean } from '../engine/metrics';
import { averageOf, standingParts } from '../engine/standing';
import { dollars, pct, pctDelta, splitNow, wholeDollars } from './format';
import { spunShare } from './spins';
import { performanceOf, rivalMean, rivalTsr } from './rivals';
import { peMeans, peOf } from './valuation';
import { STREET, type Session } from './session';

export type Rating = 'Buy' | 'Hold' | 'Sell';

export interface Firm {
  id: string;
  firm: string;
  name: string;
  initials: string;
  /** What this one looks at, in a few words. */
  style: string;
  /** How far each measure moves its target. */
  looks: Partial<Record<Look, number>>;
  /** A house view: some are always a little warmer than others. */
  lean: number;
}

type Look = 'growth' | 'margin' | 'returns' | 'debt' | 'value' | 'momentum' | 'cash' | 'record';

export const FIRMS: Firm[] = [
  { id: 'goldline', firm: 'Goldline Securities', name: 'Tom Becker', initials: 'TB', style: 'Growth', looks: { growth: 0.11, momentum: 0.04 }, lean: 0.05 },
  { id: 'stanfield', firm: 'Morgan Stanfield', name: 'Priya Shah', initials: 'PS', style: 'Doing what you said', looks: { record: 0.09, margin: 0.05 }, lean: -0.03 },
  { id: 'hartwell', firm: 'Barclay Hartwell', name: 'Elena Ruiz', initials: 'ER', style: 'Margins against rivals', looks: { margin: 0.12, growth: 0.03 }, lean: 0 },
  { id: 'pell', firm: 'Pell & Whitcombe', name: 'Arthur Osei', initials: 'AO', style: 'Debt and safety', looks: { debt: 0.12, cash: 0.04 }, lean: -0.02 },
  { id: 'northgate', firm: 'Northgate Value', name: 'Ingrid Dahl', initials: 'ID', style: 'Cheap or dear', looks: { value: 0.14, debt: 0.03 }, lean: 0 },
  { id: 'cobalt', firm: 'Cobalt Research', name: 'Ravi Menon', initials: 'RM', style: 'Return on capital', looks: { returns: 0.12, cash: 0.03 }, lean: 0.01 },
  { id: 'lakeshore', firm: 'Lakeshore Partners', name: 'Nora Quinn', initials: 'NQ', style: 'Cash', looks: { cash: 0.11, debt: 0.04 }, lean: 0 },
  { id: 'tidewater', firm: 'Tidewater Capital', name: 'Sam Castellano', initials: 'SC', style: 'Momentum', looks: { momentum: 0.12, growth: 0.04 }, lean: 0.02 },
];
export const firmOf = (id: string) => FIRMS.find((f) => f.id === id)!;

export interface Call {
  id: string;
  rating: Rating;
  target: number;
  reason: string;
  /** The rating before this report, when it changed. */
  was?: Rating;
}
export interface Coverage {
  /** Quarters reported when they set these. */
  quarter: number;
  calls: Call[];
  /** The average target before this report. */
  before?: number;
}

/** One measure read for a verdict: from −1 (bad) to 1 (good), and the number behind it. */
interface Reading {
  score: number;
  text: string;
}

const upTo = (x: number, scale: number) => clamp(x / scale, -1, 1);

function readings(s: Session): Record<Look, Reading> {
  const me = performanceOf(s.state);
  const them = averageOf(s.rivals.map((r) => performanceOf(r.state)));
  const n = Math.min(4, s.records.length);
  const debt = Math.max(0, s.records.at(-1)?.netDebtToEbitda ?? s.state.street.valuation.leverage);
  const pe = peOf(s.state);
  const peers = s.rivals.flatMap((r) => peOf(r.state) ?? []);
  const shown = s.rivals.filter((r) => peMeans(r.state)).map((r) => peOf(r.state)!);
  const theirPe = peers.length ? mean(peers) : null;
  const lead = standingParts(me, them, STREET);
  const last = s.records.slice(-4);
  // The tax on a business you sold goes with its price, not with a year's cash.
  const cash = last.reduce((a, r) => a + freeCash(r), 0);
  const earned = last.reduce((a, r) => a + r.income.adjustedEps * r.income.avgShares, 0);
  const share = earned > 0 ? cash / earned : 0;
  const misses = last.filter((r) => r.surprise < -0.01).length;
  const tsr = n ? s.records.slice(-n).reduce((a, r) => a * (1 + r.totalReturn), 1) - rivalMean(s.rivals, (r) => rivalTsr(r, r.prices.length - 1) / rivalTsr(r, r.prices.length - 1 - n)) : 0;
  const eps = s.state.trailing.map((t) => Math.round(100 * (t.adjEps + (t.pf?.eps ?? 0))) / 100);
  const trend = eps.length >= 5 && eps.at(-5)! > 0.1 ? eps.at(-1)! / eps.at(-5)! - 1 : 0;
  const gap = (mine: number, theirs: number, what: string) => `${what} ${pct(mine, 1)}, against ${pct(theirs, 1)} at rivals`;
  return {
    growth: s.records.length ? { score: upTo(me.growth - them.growth, 0.05), text: `Sales ${me.growth >= 0 ? 'up' : 'down'} ${pct(Math.abs(me.growth), 1)}, against ${pctDelta(them.growth)} at rivals` } : { score: 0, text: 'Waiting for your first report before judging growth' },
    margin: { score: upTo(me.margin - them.margin, 0.04), text: gap(me.margin, them.margin, 'Operating margin of') },
    returns: { score: upTo(me.returns - them.returns, 0.05), text: gap(me.returns, them.returns, 'Return on capital of') },
    debt: { score: upTo(1.7 - debt, 1.3), text: debt < 0.05 ? 'More cash than debt' : `Net debt is ${debt.toFixed(1)} times EBITDA, rated ${creditRating(debt)}` },
    value: pe === null || theirPe === null ? { score: -0.5, text: 'Too little profit to put a price on' } : { score: upTo(Math.log(theirPe / pe) + 0.12 * (lead.growth + lead.margin + lead.returns), 0.25), text: !peMeans(s.state) ? 'Profit is too close to zero for a P/E to mean much' : shown.length ? `Trades at ${pe.toFixed(1)} times earnings, against ${mean(shown).toFixed(1)} for rivals` : `Trades at ${pe.toFixed(1)} times earnings` },
    momentum: !s.records.length ? { score: 0, text: 'No track record with you yet' } : Math.abs(trend) / 0.15 > Math.abs(tsr) / 0.2 ? { score: upTo(trend - 0.05, 0.15), text: trend < -1 ? 'Lost money last quarter, after a profit a year ago' : `Quarterly EPS ${trend >= 0 ? 'up' : 'down'} ${pct(Math.abs(trend))} on a year ago` } : { score: upTo(tsr, 0.2), text: `The stock is ${Math.abs(100 * tsr).toFixed(0)} points ${tsr >= 0 ? 'ahead of' : 'behind'} rivals ${n === 4 ? 'over a year' : 'so far'}` },
    cash: !s.records.length ? { score: 0, text: 'Wants to see your first cash flow statement' } : { score: upTo(share - 0.8, 0.5), text: cash > 0 ? (earned > 0 ? `Turned ${pct(share)} of earnings into free cash` : 'Cash is coming in even as earnings aren’t') : 'Spent more cash than it brought in' },
    record: !s.records.length ? { score: 0, text: 'New CEO: wants to see what you do before what you say' } : { score: [0.8, 0, -0.6, -1, -1][misses]! * (last.length < 3 ? 0.5 : 1), text: misses && last.length === 1 ? 'Missed the Street in your first quarter' : misses ? `Missed the Street in ${misses} of the last ${last.length} quarters` : last.length === 1 ? 'Met the Street in your first quarter' : `No miss in the last ${last.length} quarters` },
  };
}

const BUY = 0.12;
const SELL = 0;
/** A rating sticks until the upside is clearly past the line, so nobody flips back and forth. */
const STICKY = 0.02;
/** How far the firms' views pull their targets apart. */
const SPREAD = 1.6;

function rate(upside: number, was?: Rating): Rating {
  const buy = BUY + (was === 'Buy' ? -STICKY : was ? STICKY : 0);
  const sell = SELL + (was === 'Sell' ? STICKY : was ? -STICKY : 0);
  return upside >= buy ? 'Buy' : upside <= sell ? 'Sell' : 'Hold';
}

/** What a stock is worth in a year if all goes to plan: today's value, plus what a year of owning it should pay. */
const YEAR = 0.07;

/** Every firm's view on the numbers as they stand. */
export function cover(s: Session): Coverage {
  const x = readings(s);
  const { fairValuePerShare: fair, price } = s.state.street;
  // Analysts anchor on the price as well as on value.
  const base = Math.sqrt(Math.max(0.5, fair) * price) * (1 + YEAR);
  const old = s.analysts;
  // Stock handed out in a spin-off comes out of an old target as it came out of the price.
  const kept = s.records.length ? spunShare(s.records.at(-1)!) : 1;
  const calls = FIRMS.slice(0, analystsOpen(s)).map((f): Call => {
    const looks = Object.entries(f.looks) as [Look, number][];
    const view = SPREAD * (f.lean + looks.reduce((a, [k, w]) => a + w * x[k].score, 0));
    const prev = old?.calls.find((c) => c.id === f.id);
    // They move their targets most of the way to a new view, not all of it.
    const fresh = base * Math.exp(view);
    const target = Math.round(prev ? 0.3 * prev.target * kept + 0.7 * fresh : fresh);
    const rating = rate(target / price - 1, prev?.rating);
    // The reason is always the thing they say they look at, so no two firms give the same one. When it argues the other way, the price made up the difference.
    const side = rating === 'Buy' ? 1 : rating === 'Sell' ? -1 : 0;
    const top = x[[...looks].sort((a, b) => b[1] - a[1])[0]![0]];
    const fits = side === 0 || side * top.score > 0.05;
    const reason = fits ? top.text : `${top.text}. ${side > 0 ? 'But the price has fallen further than that' : 'But the price already allows for more'}`;
    return { id: f.id, rating, target, reason, ...(prev && prev.rating !== rating ? { was: prev.rating } : {}) };
  });
  return { quarter: s.quarter, calls, ...(old ? { before: averageTarget(old) * kept } : {}) };
}

export const averageTarget = (c: Coverage): number => mean(c.calls.map((x) => x.target));
const RANK: Record<Rating, number> = { Buy: 1, Hold: 0, Sell: -1 };
export const isUpgrade = (c: Call): boolean => !!c.was && RANK[c.rating] > RANK[c.was];

export interface CoverageView {
  target: number;
  upside: number;
  counts: Record<Rating, number>;
  changes: Call[];
  /** Upgrades and downgrades after the last results, in a sentence. */
  story: string;
}

export function coverageView(s: Session): CoverageView | null {
  const c = s.analysts;
  if (!c) return null;
  const target = averageTarget(c);
  const counts = { Buy: 0, Hold: 0, Sell: 0 };
  for (const x of c.calls) counts[x.rating]++;
  const changes = c.calls.filter((x) => x.was);
  const ups = changes.filter(isUpgrade).length;
  const downs = changes.length - ups;
  const some = (n: number, what: string) => `${n === 1 ? 'one' : n} ${what}${n === 1 ? '' : 's'}`;
  const moved = c.before === undefined ? null : Math.round(target / splitNow()) - Math.round(c.before / splitNow());
  const said = [ups ? some(ups, 'upgrade') : '', downs ? some(downs, 'downgrade') : ''].filter(Boolean).join(' and ');
  const targetText = moved === null ? '' : moved === 0 ? `the average target stayed at ${wholeDollars(target)}` : `the average target went from ${wholeDollars(c.before!)} to ${wholeDollars(target)}`;
  const story = c.before === undefined ? 'These are the ratings you walk in with. They change with your results.' : `After your last results: ${said || 'no rating changed'}, and ${targetText}.`;
  return { target, upside: target / s.state.street.price - 1, counts, changes, story };
}
