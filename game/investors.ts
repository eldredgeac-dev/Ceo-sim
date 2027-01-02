/**
 * What the company is worth, what its investors earned, and where that puts you among your rivals
 * (design doc §10). Every screen, the chart and the career score take these numbers from here.
 *
 * - Market cap: the share price times the shares outstanding, $M.
 * - Total return: the share price's change with dividends (and stock handed out in a spin-off) reinvested.
 *   Buybacks are already in the share price, so they are never added.
 * - Growth of the business in the market's eyes ("built"): market cap growth with stock issued, stock bought
 *   back and units spun off set aside. Selling shares doesn't raise it, and handing money back doesn't lower it.
 */
import { exact, moneyUnit, nearest, showsTenths } from './format';
import { roundToSum } from './bridges';
import { dayOne, type Session } from './session';
import { countsFor, rivalMean, rivalSpec, rivalTsr, type RivalState } from './rivals';
import { replayFrom } from './recap';

// ------------------------------------------------------------------ market cap

/** Shares on the day you took over: today's, less what was issued and plus what was bought back since. */
export const openingShares = (s: Session): number => s.state.sharesOutstanding - (s.state.sharesIssued ?? 0) + (s.state.sharesBought ?? 0);
/** Your shares after `q` quarters. */
export const sharesAt = (s: Session, q: number): number => (q <= 0 ? openingShares(s) : s.records[q - 1]!.sharesOutstanding);
const priceAt = (s: Session, q: number): number => (q <= 0 ? s.state.initialPrice : s.records[q - 1]!.price);
/** Your market cap after `q` quarters, $M. */
export const capAt = (s: Session, q = s.quarter): number => priceAt(s, q) * sharesAt(s, q);

const rivalShares = (r: RivalState, q: number): number => r.shares?.[q] ?? r.state.sharesOutstanding;
export const rivalCapAt = (r: RivalState, q: number): number => r.prices[q]! * rivalShares(r, q);

/** Market cap as every screen shows it: $18.4B, or $940M under a billion. */
export const capText = (m: number): string => (Math.abs(m) >= 999.5 ? `$${(m / 1000).toFixed(1)}B` : `$${Math.round(m)}M`);

export interface CapChange {
  from: number;
  to: number;
  /** $M, unrounded: they add up to `to` less `from`. */
  price: number;
  issued: number;
  bought: number;
  spun: number;
  /** Of the stock issued: to staff, sold for cash, and paid for companies. */
  staff: number;
  sold: number;
  deals: number;
}

/**
 * Why your market cap went from where it was after `from` quarters to where it is. Shares count at the price they
 * changed hands at, so a buyback is the cash spent on it; the price does the rest. A unit spun off comes out on
 * its own line, at what holders were handed.
 */
export function capChange(s: Session, from = 0, to = s.quarter): CapChange {
  const out: CapChange = { from: capAt(s, from), to: capAt(s, to), price: 0, issued: 0, bought: 0, spun: 0, staff: 0, sold: 0, deals: 0 };
  for (let q = from; q < to; q++) {
    const r = s.records[q]!;
    const [before, after] = [sharesAt(s, q), r.sharesOutstanding];
    // The stock a spin-off hands out leaves the price before anything trades.
    const open = priceAt(s, q) - (r.spinValue ?? 0);
    const bought = r.buybackExecuted;
    const issued = open * (after - before) + bought;
    const staff = open * (s.people[q]?.sharesIssued ?? 0);
    const sold = open * (r.sharesSold ?? 0);
    out.spun -= (r.spinValue ?? 0) * before;
    out.bought -= bought;
    out.issued += issued;
    out.staff += staff;
    out.sold += sold;
    out.deals += issued - staff - sold;
    out.price += (r.price - open) * after;
  }
  return out;
}

export interface CapRow {
  id: 'price' | 'issued' | 'bought' | 'spun';
  label: string;
  /** Whole $M; the rows add up to the total. */
  value: number;
  detail: string;
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]!);
export const millions = (m: number): string => (showsTenths() && Math.abs(m) < 999.5 ? exact(Math.abs(m)) : `$${Math.abs(Math.round(m)).toLocaleString('en-US')}M`);
export const millionsDelta = (m: number): string => (nearest(m) === 0 ? '$0M' : `${m > 0 ? '+' : '−'}${millions(m)}`);

/** The same as rows for the screen, whole $M that add up. */
export function capRows(s: Session, from = 0): { rows: CapRow[]; total: number; from: number; to: number } {
  const c = capChange(s, from);
  const total = nearest(c.to - c.from);
  const [price, issued, bought, spun] = roundToSum([c.price, c.issued, c.bought, c.spun], total, moneyUnit()) as [number, number, number, number];
  const parts = ([['to staff', c.staff], ['sold for cash', c.sold], ['paid for companies', c.deals]] as const).filter(([, x]) => x >= moneyUnit() / 2);
  const rows: CapRow[] = [
    { id: 'price', label: 'Share price', value: price, detail: 'What the move in the share price did to the value of all the shares.' },
    { id: 'issued', label: 'New shares issued', value: issued, detail: parts.length ? `${list(parts.map(([k, x]) => `${millions(x)} ${k}`))}. A bigger company, but your holders own less of it.` : 'No new shares.' },
    { id: 'bought', label: 'Shares bought back', value: bought, detail: bought ? 'Cash handed back to holders. A smaller company, but each share owns more of it.' : 'No buybacks.' },
  ];
  if (c.spun) rows.push({ id: 'spun', label: 'Spun off to holders', value: spun, detail: 'Holders got this as stock in the new company. It counts in their total return, so it is not a loss.' });
  return { rows, total, from: c.from, to: c.to };
}

// ------------------------------------------------------------------ total return

/** What $1 in your stock became from one quarter to another: with everything, without dividends, and on the price alone. */
export function multiples(s: Session, from = 0, to = s.quarter): { total: number; built: number; price: number } {
  let [total, built] = [1, 1];
  for (let q = from; q < to; q++) {
    const r = s.records[q]!;
    total *= 1 + r.totalReturn;
    built *= 1 + r.priceReturn + (r.spinValue ?? 0) / priceAt(s, q);
  }
  return { total, built, price: priceAt(s, to) / priceAt(s, from) };
}

/** A rival's market cap growth without the shares it issued or bought. (Rivals don't spin units off.) */
const rivalBuilt = (r: RivalState, from: number, to: number) => r.prices[to]! / r.prices[from]!;

/** Your growth in market cap, share counts and spin-offs set aside, and the rivals' average. */
export function builtSince(s: Session, from = 0, to = s.quarter): { you: number; peers: number } {
  return { you: multiples(s, from, to).built, peers: s.rivals.length ? rivalMean(s.rivals, (r) => rivalBuilt(r, from, to)) : 1 };
}

/** How the rivals' average is worked out, under the ranking. A company you wrecked and left counts for what was left of it. */
export function averageNote(rivals: RivalState[]): string {
  const less = rivals.filter((r) => countsFor(r) < 0.95);
  if (!less.length) return 'The rivals’ average above is equal money in all three.';
  const each = less.map((r) => `${rivalSpec(r.id).short} counts ${countsFor(r) ? `${Math.round(100 * countsFor(r))}% as much` : 'for nothing'}`);
  return `The rivals’ average above is equal money in all three, less in a company you left worth less than you found it: ${list(each)}.`;
}

/** A return over a stretch: a year's worth once it has run a year and `yearly` is asked for, or as it stands. */
const rate = (x: number, quarters: number, yearly: boolean) => (yearly && quarters >= 4 ? Math.pow(Math.max(x, 1e-6), 4 / quarters) : x) - 1;

export interface ReturnSplit {
  /** As shown, to a tenth of a point: price, dividends and spin-offs add up to the total. */
  total: number;
  price: number;
  dividends: number;
  spun: number;
}

function returnSplit(s: Session, from: number, yearly: boolean): ReturnSplit {
  const n = s.quarter - from;
  const m = multiples(s, from);
  const [t, b, p] = [rate(m.total, n, yearly), rate(m.built, n, yearly), rate(m.price, n, yearly)];
  const [price, spun, dividends] = roundToSum([p, b - p, t - b], Math.round(1000 * t) / 1000, 0.001) as [number, number, number];
  return { total: Math.round(1000 * t) / 1000, price, dividends, spun };
}

// ------------------------------------------------------------------ the ranking

export type RankSpan = 'year' | 'tenure';

/** The quarter the year on show began: the one under way, or at a new year's start the one just finished. */
export const yearStart = (quarter: number) => (quarter ? 4 * Math.floor((quarter - 1) / 4) : 0);

export interface RankRow {
  id: string;
  ticker: string;
  you: boolean;
  /** Market cap now, $M, and its change over the span. */
  cap: number;
  capChange: number;
  /** Total return over the span (null before the first quarter is in). */
  ret: number | null;
  capPlace: number;
  retPlace: number | null;
}
export interface Ranking {
  /** Best total return first. */
  rows: RankRow[];
  me: RankRow;
  of: number;
  /** Your places a quarter ago, over the same span (null: nothing to rank then). */
  was: { cap: number | null; ret: number | null };
  /** Returns are a year's worth. */
  yearly: boolean;
  /** Where the span starts, in quarters since you took over. */
  from: number;
  split: ReturnSplit | null;
}

const place = (xs: number[], i: number) => 1 + xs.filter((x) => x > xs[i]!).length;

/** You and each rival after `to` quarters, you first. */
function standings(s: Session, from: number, to: number) {
  return {
    caps: [capAt(s, to), ...s.rivals.map((r) => rivalCapAt(r, to))],
    capsThen: [capAt(s, from), ...s.rivals.map((r) => rivalCapAt(r, from))],
    returns: [multiples(s, from, to).total, ...s.rivals.map((r) => rivalTsr(r, to) / rivalTsr(r, from))],
  };
}

/** You and your rivals by total return and market cap, this year or since you took over. */
export function ranking(s: Session, over: RankSpan = 'tenure'): Ranking {
  const from = over === 'year' ? yearStart(s.quarter) : 0;
  const n = s.quarter - from;
  const yearly = over === 'tenure' && n >= 4;
  const now = standings(s, from, s.quarter);
  const ids = [{ id: 'you', ticker: s.state.config.ticker }, ...s.rivals.map((r) => ({ id: r.id, ticker: rivalSpec(r.id).ticker }))];
  const rows: RankRow[] = ids.map((x, i) => ({
    ...x,
    you: i === 0,
    cap: now.caps[i]!,
    capChange: now.caps[i]! / now.capsThen[i]! - 1,
    ret: n ? rate(now.returns[i]!, n, yearly) : null,
    capPlace: place(now.caps, i),
    retPlace: n ? place(now.returns, i) : null,
  }));
  const last = s.quarter - 1;
  const then = last >= 0 ? standings(s, Math.min(from, last), last) : null;
  return {
    rows: [...rows].sort((a, b) => (a.retPlace ?? a.capPlace) - (b.retPlace ?? b.capPlace)),
    me: rows[0]!,
    of: rows.length,
    was: { cap: then ? place(then.caps, 0) : null, ret: then && last > from ? place(then.returns, 0) : null },
    yearly,
    from,
    split: n ? returnSplit(s, from, yearly) : null,
  };
}

export const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** "2nd of 4 for what investors earned, 3rd of 4 for size". */
export function rankLine(r: Ranking): string {
  const size = `${ordinal(r.me.capPlace)} of ${r.of} for size`;
  return r.me.retPlace === null ? size : `${ordinal(r.me.retPlace)} of ${r.of} for what investors earned, ${size}`;
}
/** When the two places differ: what each one says, and which one you are judged on. */
export function rankWhy(r: Ranking): string {
  const { retPlace: ret, capPlace: cap } = r.me;
  if (ret === null || ret === cap) return '';
  return `Size is what the whole company is worth. Your investors earned ${ret === 1 ? 'the most' : ret === r.of ? 'the least' : ret > cap ? 'less than some smaller rivals’ did' : 'more than some bigger rivals’ did'}, and that is what you are judged on.`;
}

/** A change in market cap with a spin-off in it: what went to your holders, and the rest. As shown, they add up to the change. */
export interface SpunPart {
  spun: number;
  rest: number;
}
function spunPart(s: Session, from: number): SpunPart | null {
  const c = capChange(s, from);
  if (!c.spun) return null;
  const total = c.to / c.from - 1;
  const [spun, rest] = roundToSum([c.spun / c.from, total - c.spun / c.from], Math.round(1000 * total) / 1000, 0.001) as [number, number];
  return { spun, rest };
}

/** Market cap now, and how far it has come since last quarter and since you took over. */
export function capView(s: Session): { now: string; quarter: number | null; tenure: number | null; quarterSpun: SpunPart | null; tenureSpun: SpunPart | null } {
  const now = capAt(s);
  const last = s.quarter - 1;
  return { now: capText(now), quarter: s.quarter ? now / capAt(s, last) - 1 : null, tenure: s.quarter ? now / capAt(s, 0) - 1 : null, quarterSpun: s.quarter ? spunPart(s, last) : null, tenureSpun: s.quarter ? spunPart(s, 0) : null };
}

// ------------------------------------------------------------------ games saved before this

/**
 * Give a game saved before market caps were kept the rivals' share counts, by playing it again. If it no longer plays out the
 * same, they run evenly from the first day's to today's.
 */
export function withShareHistory(s: Session): Session {
  if (s.rivals.every((r) => r.shares?.length === r.prices.length)) return s;
  const flat = (r: RivalState, first: number): RivalState => {
    const n = r.prices.length - 1;
    return { ...r, shares: r.prices.map((_, q) => (n ? first + ((r.state.sharesOutstanding - first) * q) / n : r.state.sharesOutstanding)) };
  };
  try {
    const begin = dayOne(s);
    const again = s.quarter ? replayFrom(begin, s.history, s.quarter) : begin;
    return {
      ...s,
      rivals: s.rivals.map((r, i) => {
        const [x, first] = [again.rivals[i], begin.rivals[i]?.state.sharesOutstanding ?? r.state.sharesOutstanding];
        const same = x?.shares?.length === r.prices.length && x.id === r.id && Math.abs(x.prices.at(-1)! / r.prices.at(-1)! - 1) < 1e-6 && Math.abs(x.shares.at(-1)! / r.state.sharesOutstanding - 1) < 1e-6;
        return same ? { ...r, shares: x.shares! } : flat(r, first);
      }),
    };
  } catch {
    return { ...s, rivals: s.rivals.map((r) => flat(r, r.state.sharesOutstanding)) };
  }
}
