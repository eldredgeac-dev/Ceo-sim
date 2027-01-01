/**
 * The board's buyback authorization (design doc §10). You may only buy back stock the board has authorized: a total in dollars
 * that lasts until it is used up and never commits you to buying. You ask for an amount; the board says yes, approves less, or
 * says no. In a first quarter the CFO also sounds the directors out on enough to run the yearly plan, so a player who never
 * asks still has one.
 *
 * Every dollar bought counts against it, so what is used always equals the buybacks on the cash flow statement since it began.
 * A game saved before this existed has no `auth` until it is loaded (adopt): its old quarters replay by the rules they were played under.
 */
import { grain } from './size';
import { openingLeverageOf } from '../engine/accounting';
import { clamp, minOperatingCash, netDebt, ttmEbitda } from '../engine/metrics';
import { Rng } from '../engine/rng';
import { cfoPlan, dividendAt, isCapitalQuarter, marketCap, premium, runRate, sameCapital, unitCapex, type Flows } from './allocation';
import { START_CONFIDENCE, hiredFor } from './board';
import { maturingSoon } from './capital';
import { money, moneyUnit, pct } from './format';
import type { Session } from './session';

export interface BuybackAuth {
  /** What may be bought in all, $M, and what has been bought since quarter `since`. */
  size: number;
  used: number;
  since: number;
  /** The part of `size` left over from the one before. */
  carried?: number;
  /** Quarters in which you asked the board (the last year's). */
  asked: number[];
  /** What was paid over the last two years, and how far above fair value the stock was. */
  paid: { quarter: number; spent: number; premium: number }[];
  /** A big one you announced: the Street checks after a year that you meant it. */
  promise?: { quarter: number; amount: number; bought: number };
}
export interface AuthAsk {
  asked: number;
  granted: number;
  /** What the board gave as its reason. */
  why: string;
}

export const NO_AUTH: BuybackAuth = { size: 0, used: 0, since: 0, asked: [], paid: [] };
/** Amounts move in steps of this ($M). */
const STEP = 50;
const floorTo = (x: number, step = STEP) => Math.floor(Math.max(0, x) / step + 1e-9) * step;
const MEMORY = { asks: 4, paid: 8 };
/** An announcement this big against the company is remembered, and you should use at least this share of it within a year. */
export const PROMISE = { big: 0.05, use: 0.2, quarters: 4, credibility: -0.02 };
/** The board never sizes one past this share of the company. */
export const MOST = 0.25;
/** The most it approves along with a sale, as a share of the company. */
export const SALE_MOST = 0.5;
/** Above this over fair value, stock counts as overpaid for. */
export const DEAR = 0.12;

export const authLeft = (a: BuybackAuth | undefined): number => (a ? Math.max(0, a.size - a.used) : Infinity);
/** What this quarter's plan may use: what is left and, in a first quarter, what the CFO will ask for along with the plan. */
export const planRoom = (s: Pick<Session, 'auth' | 'authCover'>): number => authLeft(s.auth) + (s.auth ? (s.authCover?.granted ?? 0) : 0);

/** A new authorization, on top of what is left of the old one. */
const grant = (a: BuybackAuth, quarter: number, amount: number): BuybackAuth => {
  const left = authLeft(a);
  const { carried: _c, ...rest } = a;
  return { ...rest, size: left + amount, used: 0, since: quarter, ...(left >= 1 ? { carried: left } : {}) };
};

// ------------------------------------------------------------------ what the board would say

export interface BoardRead {
  answer: 'yes' | 'less' | 'no';
  amount: number;
  why: string;
}

/** The most the board would have outstanding now, and what weighs most on it. `mood` is what you can't see: -1 to 1. */
function boardLimit(s: Session, mood: number): { most: number; why: string; good: string } {
  const { operations, capex } = runRate(s.state, unitCapex(s));
  const free = operations - capex - dividendAt(s.state, 0).cost;
  const lev = openingLeverageOf(s.state);
  const spare = s.state.balance.cash - minOperatingCash(s.state);
  const base = Math.min(MOST * marketCap(s.state), 2.5 * Math.max(0, free) + 0.6 * Math.max(0, 2 * ttmEbitda(s.state) - netDebt(s.state)) + Math.max(0, spare - 150));
  // In a year that brings in nothing, only cash well past two years of that will do.
  const pile = clamp(spare - 150 * grain(s.state) + 2 * free, 0, MOST * marketCap(s.state));
  const confidence = s.board?.confidence ?? START_CONFIDENCE;
  const dear = premium(s);
  const asks = (s.auth?.asked ?? []).filter((q) => s.quarter - q < MEMORY.asks).length;
  const paid = (s.auth?.paid ?? []).filter((x) => s.quarter - x.quarter <= MEMORY.paid);
  const spent = paid.reduce((a, x) => a + x.spent, 0);
  const over = paid.filter((x) => x.premium > DEAR).reduce((a, x) => a + x.spent, 0);
  const due = maturingSoon(s.state);
  const push = s.camp?.ask?.style === 'buyback' ? 1.25 : 1;
  const parts: { f: number; why: string }[] = [
    { f: s.board?.stage === 'probation' ? 0 : confidence < 25 ? 0 : clamp(0.45 + (confidence - 30) * 0.0185, 0.35, 1.25), why: s.board?.stage === 'probation' ? 'You are on probation. Fix the business first' : `Our confidence in you is ${confidence} out of 100. We want to see results first` },
    { f: lev >= 2.3 ? 0 : clamp(1 - 1.1 * (lev - 1.5), 0.1, 1), why: `Debt is ${lev.toFixed(1)}x EBITDA. We want it lower, and the credit rating safe` },
    { f: dear < -0.03 ? 1.15 : clamp(1 - 3 * (dear - DEAR), 0.25, 1), why: `The stock is ${pct(Math.max(0, dear))} above fair value. We don’t want to overpay` },
    { f: (s.flags.deleverUntil ?? -1) > s.quarter ? 0 : 1, why: 'You promised the rating agency no buybacks for now' },
    { f: s.state.regime === 'recession' ? 0.7 : 1, why: 'We want cash in hand until the recession passes' },
    { f: hiredFor(s) === 'debt' ? 0.4 : 1, why: 'We hired you to bring debt down. That comes first' },
    { f: due > Math.max(0, spare) + 100 * grain(s.state) ? 0.75 : 1, why: `${money(due)} of bonds come due within a year` },
    { f: s.offer && s.offer.size !== 'tuckIn' ? 0.8 : 1, why: `${s.offer?.name ?? 'A company'} is for sale, and you may need the money` },
    { f: Math.pow(0.7, asks), why: asks > 1 ? `You have asked ${asks} times in a year already` : 'You asked us less than a year ago' },
    { f: spent > 0 ? 1 - 0.6 * (over / spent) : 1, why: `You paid well over fair value for ${money(over)} of stock` },
  ];
  const worst = [...parts].sort((a, b) => a.f - b.f)[0]!;
  const why = free <= 0 && pile <= 0 && worst.f > 0 ? 'The business has no cash left after the dividend' : worst.f < 0.93 ? worst.why : free <= 0 ? 'The business brings in nothing after the dividend, so it comes out of the bank' : `The business brings in about ${money(Math.max(0, free))} a year after the dividend. We size it on that`;
  const good = push > 1 ? 'With an activist asking for one, we would rather lead than follow' : dear < -0.03 ? `The stock is ${pct(-dear)} below fair value, and we can afford it` : lev < 1.5 ? 'Debt is low and the business can pay for it' : 'The business can pay for it';
  return { most: parts.reduce((a, p) => a * p.f, (free <= 0 ? pile : base) * push) * (1 + 0.1 * mood), why, good };
}

const readAt = (s: Session, ask: number, limit: ReturnType<typeof boardLimit>): BoardRead => {
  const left = authLeft(s.auth);
  const room = floorTo(limit.most - left, STEP * grain(s.state));
  if (room >= ask) return { answer: 'yes', amount: ask, why: limit.good };
  if (room < Math.max(100 * grain(s.state), 0.15 * ask)) return { answer: 'no', amount: 0, why: left >= 100 * grain(s.state) && limit.most >= 100 * grain(s.state) ? `You still have ${money(left)} you haven’t used` : limit.why };
  return { answer: 'less', amount: room, why: limit.why };
};

/** Something you can't see in how the directors feel this quarter. */
const moodNow = (s: Session): number => 2 * new Rng(s.seed * 6151 + s.quarter * 389 + 71).next() - 1;
const boardAnswer = (s: Session, ask: number): BoardRead => readAt(s, ask, boardLimit(s, moodNow(s)));

export interface Likely {
  read: 'yes' | 'less' | 'no' | 'split';
  label: string;
  why: string;
}
/** What the board will likely say, before you ask: as good a guess as the chair can give you. */
export function likelyAnswer(s: Session, ask: number): Likely {
  const [low, mid, high] = [-1, 0, 1].map((m) => readAt(s, ask, boardLimit(s, m))) as [BoardRead, BoardRead, BoardRead];
  if (low.answer === 'yes') return { read: 'yes', label: 'Likely yes', why: low.why };
  if (high.answer === 'no') return { read: 'no', label: 'Likely no', why: high.why };
  if (high.answer === 'yes') return { read: 'split', label: low.answer === 'no' ? 'Could go either way' : 'Yes, or a little less', why: low.why };
  if (low.answer === 'no') return { read: 'split', label: 'A little, or nothing', why: low.why };
  return { read: 'less', label: `Likely less: about ${money(Math.round(mid.amount / (100 * grain(s.state))) * 100 * grain(s.state))}`, why: mid.why };
}

// ------------------------------------------------------------------ asking

/** Ask the board for more. The answer is final for this amount, and every ask is remembered for a year. */
export function askBoard(s: Session, ask: number): Session {
  const amount = floorTo(ask, STEP * grain(s.state));
  if (s.phase !== 'briefing' || !s.auth || amount < 100 * grain(s.state)) return s;
  const r = boardAnswer(s, amount);
  const next = applyAsk(s, { asked: amount, granted: r.amount, why: r.why });
  if (!isCapitalQuarter(s.quarter)) return next;
  // The CFO needs to ask for less now, or for nothing after a no; the draft follows.
  const granted = r.answer === 'no' ? 0 : Math.max(0, (s.authCover?.granted ?? 0) - r.amount);
  const { authCover: cover, ...rest } = next;
  const open: Session = { ...rest, ...(granted >= STEP && cover ? { authCover: { ...cover, asked: granted, granted } } : {}) };
  const draft = cfoPlan(open);
  const capital = sameCapital(s.capital, s.capitalDefault) ? draft : { ...s.capital, buyback: Math.min(s.capital.buyback, planRoom(open)) };
  return { ...open, capitalDefault: draft, capital };
}

/** An ask and its answer, as given: also how a replay repeats it. */
export function applyAsk(s: Session, a: AuthAsk): Session {
  if (!s.auth) return s;
  let auth: BuybackAuth = { ...s.auth, asked: [...s.auth.asked, s.quarter] };
  if (a.granted > 0) {
    auth = grant(auth, s.quarter, a.granted);
    if (a.granted >= PROMISE.big * marketCap(s.state)) auth.promise = { quarter: s.quarter, amount: a.granted, bought: 0 };
  }
  return { ...s, auth, asks: [...(s.asks ?? []), a] };
}

/** In a first quarter: what the CFO will ask for along with a plan that needs more than is left. Enough for about two years. */
export function coverFor(s: Session): AuthAsk | undefined {
  if (!s.auth) return undefined;
  const { auth: _a, authCover: _c, ...free } = s;
  const year = cfoPlan(free as Session).buyback;
  if (year <= authLeft(s.auth)) return undefined;
  const step = STEP * grain(s.state);
  const asked = Math.max(step, floorTo(2 * year - authLeft(s.auth) + step - step / 50, step));
  const r = boardAnswer(s, asked);
  return r.amount > 0 ? { asked, granted: r.amount, why: r.why } : undefined;
}

// ------------------------------------------------------------------ what investors make of it

/** A new authorization says the board thinks the stock is worth buying: a small plus, unless it is plainly dear. */
export const announceMove = (granted: number, cap: number, dear: number): number => (granted <= 0 || cap <= 0 || dear > DEAR ? 0 : clamp(0.08 * (granted / cap), 0, 0.008));

/** The promise that runs out this quarter with too little bought. */
export const barelyUsed = (s: Session): boolean => {
  const p = s.auth?.promise;
  return !!p && s.quarter >= p.quarter + PROMISE.quarters && p.bought < PROMISE.use * p.amount;
};

/** Why a quarter's buyback is one you can't afford, or null: debt is high, or it takes the cash operations need. */
export function tooTight(s: Session, spend: number, debt = 0): 'debt' | 'cash' | null {
  if (spend < 1) return null;
  if (openingLeverageOf(s.state) >= 2.2) return 'debt';
  const { operations, capex } = runRate(s.state, unitCapex(s));
  const free = (operations - capex * s.capital.capex - dividendAt(s.state, 0).cost) / 4;
  return s.state.balance.cash - minOperatingCash(s.state) + free + debt - spend < -25 ? 'cash' : null;
}
export const tightMove = (spend: number, cap: number): number => -clamp(1.2 * (spend / Math.max(1, cap)), 0.003, 0.02);

// ------------------------------------------------------------------ closing a quarter

/** The authorization after a quarter: the CFO's request if the plan needed it, what a settlement added, and every dollar bought. */
export function closeAuth(s: Session, flows: Flows, executed: number): { auth?: BuybackAuth; cover?: AuthAsk } {
  if (!s.auth) return {};
  const cover = isCapitalQuarter(s.quarter) && s.authCover && Math.max(s.capital.buyback, executed) > authLeft(s.auth) ? s.authCover : undefined;
  let auth = cover ? grant(s.auth, s.quarter, cover.granted) : s.auth;
  // Buying agreed with an activist, against a bid or with the money from a sale comes with the board's approval for it.
  const own = Math.min(flows.approved ?? 0, executed);
  if (own > 0) auth = { ...auth, size: auth.size + own };
  const over = executed - authLeft(auth);
  if (over > 0) auth = { ...auth, size: auth.size + over };
  const late = !!auth.promise && s.quarter >= auth.promise.quarter + PROMISE.quarters;
  const { promise, ...rest } = auth;
  const paid = auth.paid.filter((x) => s.quarter - x.quarter < MEMORY.paid);
  auth = {
    ...rest,
    used: auth.used + executed,
    asked: auth.asked.filter((q) => s.quarter + 1 - q < MEMORY.asks),
    paid: executed > 0.5 ? [...paid, { quarter: s.quarter, spent: executed, premium: flows.premium ?? 0 }] : paid,
    ...(promise && !late ? { promise: { ...promise, bought: promise.bought + executed } } : {}),
  };
  return { auth, ...(cover ? { cover } : {}) };
}

// ------------------------------------------------------------------ older saves

/** Give a game from before authorizations one that fits it: the board had approved this year's plan. Its bar starts with this year. */
export function adopt(s: Session): Session {
  if (s.auth) return s;
  const done = s.quarter % 4;
  const year = s.records.slice(s.quarter - done);
  const bought = done ? year.reduce((a, r) => a + r.buybackExecuted, 0) : 0;
  const left = done ? Math.max(0, s.capital.buyback - s.capitalUsed.bought) : 0;
  const capital = done ? { ...s.capital, buyback: bought + left } : s.capital;
  const next: Session = {
    ...s,
    auth: { ...NO_AUTH, size: bought + left, used: bought, since: s.quarter - done },
    asks: [],
    capital,
    ...(done ? { capitalDefault: capital, capitalUsed: { ...s.capitalUsed, bought, repaid: (done * Math.max(0, -s.capital.debt)) / 4 } } : {}),
  };
  if (!done && s.phase === 'briefing') {
    // The plan on the table stands, whatever the directors would say to it today.
    const need = Math.max(s.capital.buyback, s.capitalDefault.buyback);
    if (need > 0) next.authCover = { asked: 2 * need, granted: 2 * need, why: 'It was in the plan already' };
  }
  return next;
}

/** "$1.2B used of $2B", as the bar says it everywhere. */
export const authText = (a: BuybackAuth): string => (a.size < moneyUnit() ? 'Nothing authorized' : `${a.used < moneyUnit() / 2 ? '$0' : money(a.used)} used of ${money(a.size)}`);
