/**
 * How buybacks drive EPS (design doc §10), for the screens: profit ÷ shares = EPS, and what fewer shares add to it. Nothing
 * here changes the game. Every gain is net of interest: what the borrowed part costs, and what the rest would have earned as cash.
 * Share counts are the engine's, from before any stock split; the helpers in format.ts put them in today's shares.
 */
import { clamp } from '../engine/metrics';
import type { QuarterRecord } from '../engine/types';
import { limits, restOf, runRate, stockValue, unitCapex, withFlex, type CapitalPlan } from './allocation';
import { DEAR } from './authorization';
import { epsBridge } from '../engine/bridge';
import { bridgeEnds, roundToSum } from './bridges';
import { cent, centUnit, dollars, epsDelta, moneyUnit, pct, splitNow } from './format';
import { sharesAt } from './investors';
import { pointAt } from './restated';
import { YIELD_GAP } from './dealslide';
import { forecast, type Session } from './session';
import { fullYear } from './yearguide';

// ------------------------------------------------------------------ share counts as shown

/** Decimals that show a change in a share count this size: "141.2M", or "18.42M" at a small company. */
const digits = (m: number) => (m * splitNow() < 50 ? 2 : 1);
/** A count of shares in full, so that profit ÷ shares can be checked: "1,204.3M". `like` sets the decimals of a column. */
export const countText = (m: number, like = m): string => `${Math.abs(m * splitNow()).toLocaleString('en-US', { minimumFractionDigits: digits(like), maximumFractionDigits: digits(like) })}M`;
export const countUnit = (like: number) => Math.pow(10, -digits(like)) / splitNow();
export const countDelta = (m: number, like = m): string => `${Math.round(m / countUnit(like)) === 0 ? '' : m > 0 ? '+' : '−'}${countText(m, like)}`;

// ------------------------------------------------------------------ the sum itself

/** What buying back does to a year's EPS. `boost + interest + growth = net = after − before`. */
export interface Gain {
  before: number;
  after: number;
  /** The same profit over fewer shares. */
  boost: number;
  /** After-tax interest on what was borrowed, and lost on the cash (below zero). */
  interest: number;
  /** Profit lost because a company deep in debt grows more slowly. */
  growth: number;
  net: number;
}
/** `profit` is what it would have been without the buyback, over `shares` shares; `cost` and `drag` are what it takes off the profit. */
export function gainOf(profit: number, shares: number, retired: number, cost: number, drag = 0): Gain {
  const left = Math.max(1e-6, shares - retired);
  const before = profit / shares;
  const after = (profit - cost - drag) / left;
  return { before, after, boost: profit / left - before, interest: -cost / left, growth: -drag / left, net: after - before };
}
/** The same to the cent, so that the parts add up as read. */
export function shownGain(g: Gain): Gain {
  const [before, after] = [cent(g.before), cent(g.after)];
  const [boost, interest, growth] = roundToSum([g.boost, g.interest, g.growth], after - before, centUnit()) as [number, number, number];
  return { before, after, boost, interest, growth, net: cent(after - before) };
}

// ------------------------------------------------------------------ what has happened

export interface ShareQuarter {
  quarter: number;
  spent: number;
  /** What a share cost, after any spin-off that day. */
  price: number;
  bought: number;
  /** New shares: to employees, sold for cash, and paid for companies. */
  staff: number;
  sold: number;
  deals: number;
  /** Shares at the end. */
  end: number;
  /** Of all that was spent so far, what is still owed for it. */
  owed: number;
}

/** Every quarter's shares bought back and issued. They add up to the change in the count. */
export function shareQuarters(s: Session): ShareQuarter[] {
  // Money borrowed this year that hasn't been spent on companies or stock yet, and debt taken on for buybacks.
  let [pool, owed] = [0, 0];
  return s.records.map((r, q) => {
    const open = sharesAt(s, q);
    const price = (q ? s.records[q - 1]!.price : s.state.initialPrice) - (r.spinValue ?? 0);
    const spent = r.buybackExecuted;
    const bought = price > 0 ? spent / price : 0;
    const sold = r.sharesSold ?? 0;
    const c = r.cashFlow;
    const fresh = r.sharesOutstanding - open + bought;
    // Saves from before grants were kept know what the deals paid instead.
    const paid = (s.state.changes ?? []).reduce((a, x) => a + (x.quarter === q ? x.shares : 0), 0);
    const staff = Math.max(0, s.people[q]?.sharesIssued ?? fresh - sold - paid);
    if (q % 4 === 0) pool = 0;
    const net = c.debtIssued + c.debtRepaid;
    const repaid = Math.max(0, -net);
    owed -= Math.min(owed, Math.max(0, repaid - pool));
    pool = Math.max(0, pool + net);
    pool = Math.max(0, pool + c.acquisitions);
    const borrowed = Math.min(spent, pool);
    pool -= borrowed;
    owed = Math.min(owed + borrowed, r.balance.debt);
    return { quarter: q, spent, price, bought, staff, sold, deals: fresh - staff - sold, end: r.sharesOutstanding, owed };
  });
}

/** What borrowed money costs and cash earns, before tax, as the quarter's interest was charged. */
function ratesOf(r: QuarterRecord, s: Session): { loan: number; cash: number } {
  const bill = r.income.detail?.interest;
  return { loan: bill && bill.loans.rate > 0 ? bill.loans.rate : s.state.riskFreeRate + 0.015, cash: bill ? bill.cash.rate : Math.max(0, s.state.riskFreeRate - YIELD_GAP) };
}
/** Adjusted profit over the last four quarters, like for like. */
const yearProfit = (s: Session, q: number): number => [0, 1, 2, 3].reduce((a, i) => ((p) => a + p.adjustedEps * p.shares)(pointAt(s, q - i)), 0);

/** What shares retired by now add to a year's EPS: the last four quarters' profit over today's shares, and with the shares and the cash back. */
function gainAt(s: Session, bought: number, spent: number, owed: number): Gain {
  const r = s.records.at(-1)!;
  const { loan, cash } = ratesOf(r, s);
  const cost = (owed * loan + (spent - owed) * cash) * (1 - r.point.taxRate);
  return gainOf(yearProfit(s, s.records.length - 1) + cost, r.sharesOutstanding + bought, bought, cost);
}

/** The latest quarter's buyback, and what it adds to a full year's EPS, not rounded. */
export function lastBuyback(s: Session): { bought: number; price: number; gain: Gain } | null {
  const all = shareQuarters(s);
  const x = all.at(-1);
  if (!x || x.spent < moneyUnit() / 2 || !(x.bought > 0)) return null;
  const owed = clamp(x.owed - (all.at(-2)?.owed ?? 0), 0, x.spent);
  return { bought: x.bought, price: x.price, gain: gainAt(s, x.bought, x.spent, owed) };
}

export interface ShareRow {
  label: string;
  /** As shown, in the engine's shares: `bought` is taken off, `issued` added, and they come to `net`. */
  bought: number;
  issued: number;
  net: number;
}
export interface ShareHistory {
  rows: ShareRow[];
  total: ShareRow;
  /** Shares on the day you took over, and now. */
  start: number;
  now: number;
  /** Of the new shares: to employees, sold for cash, paid for companies. */
  staff: number;
  sold: number;
  deals: number;
  spent: number;
  /** How much of the spending is still owed. */
  owed: number;
  /** What all your buybacks add to a year's EPS today. Null when there were none. */
  gain: Gain | null;
}
/** The share count by year since you took over. */
export function shareHistory(s: Session): ShareHistory | null {
  if (!s.records.length) return null;
  const all = shareQuarters(s);
  const [start, now] = [sharesAt(s, 0), all.at(-1)!.end];
  const unit = countUnit(now);
  const sum = (xs: ShareQuarter[], f: (x: ShareQuarter) => number) => xs.reduce((a, x) => a + f(x), 0);
  const fresh = (x: ShareQuarter) => x.staff + x.sold + x.deals;
  const years = Array.from({ length: Math.ceil(all.length / 4) }, (_, y) => all.slice(4 * y, 4 * y + 4));
  const fit = (xs: number[]) => roundToSum(xs, xs.reduce((a, x) => a + x, 0), unit);
  // Each column adds up to its total, and each row across.
  const bought = fit(years.map((y) => sum(y, (x) => x.bought)));
  const issued = fit(years.map((y) => sum(y, fresh)));
  const row = (label: string, b: number, i: number): ShareRow => ({ label, bought: b, issued: i, net: i - b });
  const spent = sum(all, (x) => x.spent);
  const total = sum(all, (x) => x.bought);
  const owed = all.at(-1)!.owed;
  return {
    rows: years.map((y, i) => row(`Year ${i + 1}${y.length < 4 ? ' so far' : ''}`, bought[i]!, issued[i]!)),
    total: row('Total', bought.reduce((a, x) => a + x, 0), issued.reduce((a, x) => a + x, 0)),
    start, now, spent, owed,
    staff: sum(all, (x) => x.staff), sold: sum(all, (x) => x.sold), deals: sum(all, (x) => x.deals),
    gain: spent >= moneyUnit() / 2 ? shownGain(gainAt(s, total, spent, Math.min(owed, spent))) : null,
  };
}

// ------------------------------------------------------------------ what a plan would do

export interface PlanLine {
  profit: number;
  shares: number;
  eps: number;
}
export interface BuybackCase {
  /** What is left to buy this year that cash and the rating allow, and how much of it is borrowed. */
  spend: number;
  borrowed: number;
  /** Shares it retires at today's price. */
  retired: number;
  /** Profit ÷ shares = EPS: without it, with it this year, and once every share has been gone for a whole year. */
  without: PlanLine;
  year: PlanLine;
  full: PlanLine;
  /** To the cent, adding up. */
  yearGain: Gain;
  fullGain: Gain;
  /** New shares for employees over the same quarters, what buying them back costs, and how many more you sell or pay with. */
  staff: number;
  staffCost: number;
  sold: number;
  /** How far the stock is above fair, when it is dear, and the full gain at a fair price. */
  premium: number;
  atFair: number | null;
}

/** The rest of the year's buyback, against not buying and borrowing that much less. */
export function buybackCase(s0: Session, plan: CapitalPlan = s0.capital): BuybackCase | null {
  const s = withFlex({ ...s0, capital: plan });
  const p = s.capital;
  const wanted = restOf(s).buyback;
  if (wanted < moneyUnit()) return null;
  const left = 4 - (s.quarter % 4);
  const cards = s.cards.map((c) => ({ ...c, choice: c.choice ?? 'pass' }));
  // One quarter past the year: its interest is on the debt and cash the year ends with.
  const run = (capital: CapitalPlan) => {
    const rows: QuarterRecord[] = [];
    forecast({ ...s, capital }, cards, { quarters: left + 1, each: (r) => rows.push(r) });
    return rows;
  };
  const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);
  const on = run(p);
  const mine = on.slice(0, left);
  // Borrowing counts as paying for deals and extra plants first, then the buyback.
  const plants = Math.max(0, p.capex - 1) * runRate(s.state, unitCapex(s)).capex;
  const share = p.buyback > 0 ? wanted / p.buyback : 1;
  const noBuy = { ...p, buyback: s.capitalUsed.bought };
  const executed = sum(mine, (r) => r.buybackExecuted);
  const debtFor = clamp(Math.max(0, p.debt) - p.deals - plants, 0, p.buyback) * share;
  const first = run(noBuy);
  const spend = Math.max(0, executed - sum(first.slice(0, left), (r) => r.buybackExecuted));
  if (spend < moneyUnit() / 2) return null;
  const borrowed = Math.min(spend, debtFor);
  // In a first quarter it isn't borrowed at all; later, what was borrowed is paid back.
  const off = borrowed < moneyUnit() / 2 ? first : run(left === 4 ? { ...noBuy, debt: p.debt - borrowed } : { ...noBuy, repay: (p.repay ?? 0) + Math.min(borrowed, limits(s.state, p.rating).repay) });
  const theirs = off.slice(0, left);

  const done = s.records.slice(s.quarter - (4 - left));
  const profit = (rs: QuarterRecord[]) => sum([...done, ...rs], (r) => r.income.adjustedEps * r.income.avgShares);
  const shares = (rs: QuarterRecord[]) => sum([...done, ...rs], (r) => r.income.avgShares) / 4;
  // At today's price, so that the count is the money over the price on screen: a forecast would have a dear stock fall back first.
  const price = s.state.street.price - (mine[0]!.spinValue ?? 0);
  const each = mine.map((r, i) => (r.buybackExecuted - theirs[i]!.buybackExecuted) / price);
  const retired = each.reduce((a, x) => a + x, 0);
  const none = shares(theirs);
  // Shares bought in a quarter are gone for half of it, and for the quarters left.
  const with_ = none - each.reduce((a, x, i) => a + (x * (left - i - 0.5)) / 4, 0);
  const tax = mine.at(-1)!.point.taxRate;
  const interest = (rs: QuarterRecord[]) => sum(rs, (r) => r.point.interest);
  const cost = (interest(mine) - interest(theirs)) * (1 - tax);
  const fullCost = 4 * (on[left]!.point.interest - off[left]!.point.interest) * (1 - tax);
  const drag = profit(theirs) - profit(mine) - cost;
  // The CFO's number for the year, as on every other screen, is where the plan lands.
  const mid = fullYear({ ...s0, capital: plan }).mid;
  const base = mid * with_ + cost + drag;
  const boughtIn = (rs: QuarterRecord[]) => rs.reduce((a, r, i) => a + r.buybackExecuted / ((i ? rs[i - 1]!.price : s.state.street.price) - (r.spinValue ?? 0)), 0);
  const year = gainOf(base, none, none - with_, cost, drag);
  const full = gainOf(base, none, retired, fullCost, drag);
  const line = (pr: number, sh: number): PlanLine => ({ profit: pr, shares: sh, eps: cent(pr / sh) });
  const { premium } = stockValue(s);
  const dear = premium > DEAR;
  const sold = sum(theirs, (r) => (r.sharesSold ?? 0) + (r.changes ?? []).reduce((a, c) => a + c.shares, 0));
  const staff = Math.max(0, theirs.at(-1)!.sharesOutstanding - s.state.sharesOutstanding + boughtIn(theirs) - sold);
  return {
    spend, borrowed, retired,
    without: line(base, none), year: line(base - cost - drag, with_), full: line(base - fullCost - drag, none - retired),
    yearGain: shownGain(year), fullGain: shownGain(full),
    staff, staffCost: staff * price, sold,
    premium: dear ? premium : 0,
    atFair: dear ? shownGain(gainOf(base, none, retired * (1 + premium), fullCost, drag)).net : null,
  };
}

// ------------------------------------------------------------------ EPS growth, in two parts

export interface GrowthSplit {
  text: string;
  /** The change in EPS and its two parts, as shares of last year's EPS, adding up as shown. Missing when there was no profit to grow from. */
  parts?: { total: number; profit: number; shares: number };
}
/** Growth in adjusted EPS against last year: what came from more profit, and what from fewer shares. */
export function growthSplit(s: Session): GrowthSplit {
  const e = bridgeEnds(s, 'year');
  const b = epsBridge(e.from, e.to, 'adjusted');
  const bar = b.bars.find((x) => x.id === 'shares')!.value;
  const [from, to] = [cent(b.from), cent(b.to)];
  const change = to - from;
  const fewer = e.to.shares < e.from.shares;
  const count = Math.abs(e.to.shares / e.from.shares - 1);
  const words = `${fewer ? 'fewer' : 'more'} shares`;
  if (from < 0.1 || to <= 0) {
    const [profit, shares] = roundToSum([change - bar, bar], change, centUnit()) as [number, number];
    const head = cent(change) === 0 ? 'EPS held level' : `EPS ${change > 0 ? 'rose' : 'fell'} ${dollars(Math.abs(change))}`;
    return { text: `${head}: ${epsDelta(profit)} from profit, ${epsDelta(shares)} from ${words}.` };
  }
  const total = Math.round((100 * change) / from) / 100 + 0;
  const [profit, shares] = roundToSum([(change - bar) / from, bar / from], total, 0.01) as [number, number];
  const parts = { total, profit, shares };
  const p = (x: number) => pct(Math.abs(x));
  const head = total === 0 ? 'EPS held level' : `EPS ${total > 0 ? 'grew' : 'fell'} ${p(total)}`;
  if (shares === 0) return { parts, text: `${head}${total === 0 ? '' : ', all of it from profit'}. ${count < 0.0005 ? 'The share count didn’t change.' : `The share count ${fewer ? 'fell' : 'rose'} only ${pct(count, 1)}.`}` };
  if (profit === 0) return { parts, text: `${head}, all of it from ${words}. Profit was flat.` };
  // Both the same way: "5% from profit, 3% from fewer shares". Against each other: say which did what.
  if (profit > 0 === shares > 0) return { parts, text: `${head}: ${p(profit)} from ${profit > 0 ? 'profit' : 'lower profit'}, ${p(shares)} from ${words}.` };
  return { parts, text: `${head}: ${profit > 0 ? `profit added ${p(profit)}` : `lower profit took ${p(profit)}`}, ${words} ${shares > 0 ? 'added' : 'took'} ${p(shares)}.` };
}
