/**
 * Capital allocation (design doc §10): once a year you decide where the company's cash goes, and each
 * quarter you can change the pace. Cash comes in from the business, from lenders and from selling stock;
 * it goes to plants, holders (dividends and buybacks), lenders, and companies you may buy.
 *
 * The plan is a set of dollar amounts for the year, run a quarter at a time by the engine
 * (`Decisions.buyback`, `debtChange`, `dividendPerShare`, `stockSale`). Only the big moves re-rate the
 * stock: a dividend change, a stock sale, and a rating change (engine). A buyback pays only through the
 * shares it retires, so its price is what matters. The CFO drafts a plan every year; leave it and it runs.
 *
 * The buyback is a target for the year, inside what the board has authorized (authorization.ts). In the other quarters
 * you may put cash the plan has no use for to work, or cut back (`Flex`): that changes the plan for the rest of the year.
 */
import { openingLeverageOf } from '../engine/accounting';
import { creditRating } from '../engine/street';
import { transact } from '../engine/portfolio';
import { clamp, minOperatingCash, netDebt, restatedEps, ttmEbitda } from '../engine/metrics';
import type { CompanyState, QuarterRecord } from '../engine/types';
import { withPostures } from './bu';
import { add, type Fx } from './fx';
import { money, pct } from './format';
import { spunSince } from './spins';
import { stockDiscount } from './mna';
import { grain, open } from './size';
import { CASH_CUSHION, cfoCashCall } from './treasury';
import { ENGINE, forecast, type Policy, type Session } from './session';
import { valuationView } from './valuation';
import { DEAR, announceMove, authLeft, barelyUsed, PROMISE, planRoom, tightMove, tooTight, type AuthAsk } from './authorization';

export type RatingTarget = 'A' | 'BBB' | 'none';

/** The year's capital plan. Amounts are $M for the whole year. */
export interface CapitalPlan {
  /** Change in the dividend a share, set with the first quarter's (0.05 = 5% more). */
  dividend: number;
  /** Capital spending against baseline (1 = keep plants current and grow with volume). */
  capex: number;
  buyback: number;
  /** New bonds (+), or debt repaid over the year (−). */
  debt: number;
  /** Cash kept for buying companies: the CFO leaves it alone. */
  deals: number;
  /** Stock to sell, and how: a bit each quarter at the market price, or all at once at a discount. */
  equity: number;
  sale: 'atm' | 'offering';
  /** The credit rating you tell everyone you will keep. Buybacks stop before it is lost. */
  rating: RatingTarget;
  /** Debt repaid on top of (or, below 0, less than) what the plan said, decided during the year. */
  repay?: number;
}

export type FlexTo = 'buyback' | 'debt' | 'capex' | 'deals';
/** Money moved into one use during the year, or taken out of it (below 0), $M over the rest of the year. */
export interface Flex {
  to: FlexTo;
  amount: number;
}

/** This quarter's change of pace. */
export interface CapitalCheck {
  buyback: 'plan' | 'skip' | 'double';
  /** Hold off selling stock at the market this quarter. */
  pause?: boolean;
  /** Extra cash put to work, or a cut (never in a first quarter: that is the plan itself). */
  flex?: Flex;
  /** You looked, and the plan stands. */
  kept?: boolean;
}
export const ON_PLAN: CapitalCheck = { buyback: 'plan' };

/** What the plan has done so far this year ($M). */
export interface CapitalUsed {
  bought: number;
  sold: number;
  /** Debt repaid by the plan (missing in games from before the plan could change during the year). */
  repaid?: number;
}
export const NOTHING_USED: CapitalUsed = { bought: 0, sold: 0, repaid: 0 };

export const DIVIDEND_STEPS = [-1, -0.5, -0.25, 0, 0.05, 0.1, 0.2] as const;
export const CAPEX_STEPS = [0.8, 1, 1.2, 1.4] as const;
export const RATING_TARGETS: RatingTarget[] = ['A', 'BBB', 'none'];
/** Dollar amounts move in steps of this ($M). */
export const STEP = 50;
/** The step at a company this size. */
export const stepAt = (s: CompanyState): number => STEP * grain(s);
/** Net debt / EBITDA at which buybacks stop, to stay clear of the rating's own line. */
export const CEILING: Record<RatingTarget, number> = { A: 1.4, BBB: 2.6, none: 3.6 };
/** Where the agencies draw it. */
export const RATING_LINE: Record<'A' | 'BBB', number> = { A: 1.5, BBB: 2.8 };
/** The most stock you can sell in a year, as a share of the company. */
export const SALE_MAX = 0.1;
/** What selling at the market costs in fees and price pressure. */
export const ATM_DISCOUNT = 0.015;
/** The extra a one-off offering gives away on top of the usual discount on new shares. */
export const OFFERING_EXTRA = 0.015;

export const marketCap = (s: CompanyState) => s.street.price * s.sharesOutstanding;
const revenueOf = (s: CompanyState) => s.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
const floorTo = (x: number, step = STEP) => Math.floor(Math.max(0, x) / step + 1e-9) * step;
export const isCapitalQuarter = (q: number) => q % 4 === 0;

// ------------------------------------------------------------------ the CFO's draft

/** A year of cash from operations and of normal capex, at today's run-rate ($M). With `budgets`, what each unit's posture spends. */
export function runRate(s: CompanyState, budgets?: Record<string, number>): { operations: number; capex: number } {
  const revenue = revenueOf(s) * 4;
  const profit = restatedEps(s) * s.sharesOutstanding;
  return {
    operations: Math.max(0, profit + s.balance.ppe * ENGINE.quarterlyDepreciationRate * 4 + 0.009 * revenue),
    capex: s.units.reduce((a, u, i) => a + s.config.units[i]!.capexRatio * (budgets?.[u.id] ?? 1) * u.quarterlyRevenue * 4, 0),
  };
}

/** Dividend a share at a change, and what it is of the last year's EPS. */
export function dividendAt(s: CompanyState, change: number): { perShare: number; payout: number; cost: number } {
  const perShare = s.dividendPerShare * (1 + change);
  const eps = restatedEps(s);
  return { perShare, payout: eps > 0 ? (4 * perShare) / eps : Infinity, cost: 4 * perShare * s.sharesOutstanding };
}

/** The raise that walks the dividend toward the standing payout, never faster than 10% a year. */
export function drawnRaise(s: CompanyState, payout: number): number {
  const now = dividendAt(s, 0).payout;
  if (!Number.isFinite(now) || now <= 0) return 0;
  const room = payout / now - 1;
  return room >= 0.1 ? 0.1 : room >= 0.05 ? 0.05 : 0;
}

/** Each unit's capital budget, with its posture. */
export const unitCapex = (s: Pick<Session, 'policy' | 'book'>) => withPostures(s.policy, s.book).capex;

type Draftable = Pick<Session, 'state' | 'team' | 'policy' | 'quarter' | 'flags' | 'book' | 'auth' | 'authCover'>;

/** The CFO's plan: baseline capex, a dividend that grows with earnings, and what is left to buybacks (or to debt, above 2x). What the board won't authorize repays debt. */
export function cfoPlan(s: Draftable): CapitalPlan {
  const { operations, capex } = runRate(s.state, unitCapex(s));
  const dividend = drawnRaise(s.state, s.policy.payout);
  const spare = s.state.balance.cash - minOperatingCash(s.state) - CASH_CUSHION * grain(s.state);
  const step = stepAt(s.state);
  const free = floorTo(0.95 * operations - capex - dividendAt(s.state, dividend).cost + spare, step);
  const call = cfoCashCall(s as Session);
  const buyback = call === 'buyback' ? Math.min(free, floorTo(planRoom(s), step)) : 0;
  const repay = call === 'paydown' ? free : call === 'buyback' ? free - buyback : 0;
  return {
    dividend,
    capex: 1,
    buyback,
    debt: repay > 0 ? -Math.min(repay, floorTo(s.state.balance.debt, step)) : 0,
    deals: 0,
    equity: 0,
    sale: 'atm',
    rating: 'BBB',
  };
}

export const sameCapital = (a: CapitalPlan, b: CapitalPlan) => (Object.keys(a) as (keyof CapitalPlan)[]).every((k) => a[k] === b[k] || (k === 'sale' && a.equity === 0 && b.equity === 0));

/** What the plan can hold: the most debt you can add, repay, and the most stock you can sell. */
export function limits(s: CompanyState, rating: RatingTarget): { borrow: number; repay: number; equity: number } {
  return {
    borrow: floorTo(CEILING[rating] * ttmEbitda(s) - netDebt(s), stepAt(s)),
    repay: floorTo(s.balance.debt, stepAt(s)),
    equity: floorTo(SALE_MAX * marketCap(s), stepAt(s)),
  };
}

/** A plan inside its limits. `room` is the most the board lets you buy back (planRoom). */
export function fit(s: CompanyState, p: CapitalPlan, room = Infinity): CapitalPlan {
  const m = limits(s, p.rating);
  return { ...p, debt: clamp(p.debt, -m.repay, m.borrow), equity: clamp(p.equity, 0, m.equity), buyback: clamp(p.buyback, 0, room), deals: Math.max(0, p.deals) };
}

// ------------------------------------------------------------------ one quarter

export interface Flows {
  /** Stock to buy back this quarter, and of that, what goes to debt instead because the rating needs it. */
  buyback: number;
  diverted: number;
  /** New bonds (+) or repayment (−). */
  debt: number;
  sale?: { amount: number; discount: number };
  /** Of `debt`, what the plan repays. */
  repay: number;
  /** Buybacks on top of the plan's: from cards, a business sold and spare cash. */
  outside?: number;
  /** Of that, what the board approved along with a settlement or a sale. */
  approved?: number;
  /** How far the stock stood above its fair value (0.1 = 10%). */
  premium?: number;
}

/** What the plan repays over the year. */
export const repayTarget = (p: CapitalPlan) => Math.max(0, Math.max(0, -p.debt) + (p.repay ?? 0));

/** What the plan does in one quarter, at the pace you set for it. */
export function quarterFlows(state: CompanyState, plan: CapitalPlan, used: CapitalUsed, check: CapitalCheck, discount: number, hold = false, room = Infinity): Flows {
  const q = state.quarter % 4;
  const left = 4 - q;
  const budget = Math.max(0, plan.buyback - used.bought);
  const pace = budget / left;
  const want = Math.min(room, check.buyback === 'skip' ? 0 : check.buyback === 'double' ? Math.min(budget, 2 * pace) : pace);
  // Close to the line, defending the rating comes before buying stock; so does a promise to the agencies.
  const stop = hold || openingLeverageOf(state) >= CEILING[plan.rating];
  const repay = used.repaid === undefined ? repayTarget(plan) / 4 : Math.max(0, repayTarget(plan) - used.repaid) / left;
  const debt = (q === 0 ? Math.max(0, plan.debt) : 0) - repay;
  const out: Flows = { buyback: stop ? 0 : want, diverted: stop ? want : 0, debt: debt - (stop ? want : 0), repay };
  if (plan.equity > 0) {
    const due = plan.sale === 'offering' ? (q === 0 ? plan.equity : 0) : check.pause ? 0 : Math.max(0, plan.equity - used.sold) / left;
    if (due > 0) out.sale = { amount: due, discount: plan.sale === 'offering' ? discount + OFFERING_EXTRA : ATM_DISCOUNT };
  }
  return out;
}

/** This quarter's part of the plan at a pace, with everything that limits it. */
export const flowsNow = (s: Session, check: CapitalCheck = s.capitalCheck): Flows =>
  quarterFlows(s.state, s.capital, s.capitalUsed, check, stockDiscount(s), (s.flags.deleverUntil ?? -1) > s.quarter, planRoom(s));

// ------------------------------------------------------------------ changing the plan during the year

/** A year of capital spending at the baseline. */
const capexYear = (s: Session) => runRate(s.state, unitCapex(s)).capex;
/** What the plan still has for each use this year. */
export function restOf(s: Session): Record<FlexTo, number> {
  const left = 4 - (s.quarter % 4);
  return {
    buyback: Math.max(0, s.capital.buyback - s.capitalUsed.bought),
    debt: Math.max(0, repayTarget(s.capital) - (s.capitalUsed.repaid ?? ((4 - left) * repayTarget(s.capital)) / 4)),
    capex: (s.capital.capex * capexYear(s) * left) / 4,
    deals: s.capital.deals,
  };
}

/** The most you can add to a use or take out of it now, before asking whether the cash is there. */
export function flexLimit(s: Session, to: FlexTo): { add: number; cut: number } {
  const rest = restOf(s);
  const span = (capexYear(s) * (4 - (s.quarter % 4))) / 4;
  switch (to) {
    case 'buyback':
      return { add: floorTo(authLeft(s.auth) - rest.buyback, stepAt(s.state)), cut: rest.buyback };
    case 'debt':
      return { add: floorTo(s.state.balance.debt - rest.debt, stepAt(s.state)), cut: rest.debt };
    case 'capex':
      return { add: floorTo((CAPEX_STEPS.at(-1)! - s.capital.capex) * span, stepAt(s.state)), cut: floorTo((s.capital.capex - CAPEX_STEPS[0]) * span, stepAt(s.state)) };
    case 'deals':
      return { add: 5000, cut: rest.deals };
  }
}

/** The session with this quarter's change made to its plan. */
export function withFlex(s: Session): Session {
  const f = s.capitalCheck.flex;
  if (!f) return s;
  const { flex: _f, ...check } = s.capitalCheck;
  const p = s.capital;
  const max = flexLimit(s, f.to);
  const x = clamp(f.amount, -max.cut, max.add);
  const capital: CapitalPlan =
    f.to === 'buyback' ? { ...p, buyback: p.buyback + x } : f.to === 'debt' ? { ...p, repay: (p.repay ?? 0) + x } : f.to === 'deals' ? { ...p, deals: p.deals + x } : { ...p, capex: p.capex + x / Math.max(1, (capexYear(s) * (4 - (s.quarter % 4))) / 4) };
  return { ...s, capital, capitalCheck: check };
}

/** Cash the business brought in: from operations and businesses sold, less plants and dividends. Buybacks, debt and deals are what you do with it. */
const brought = (r: Pick<QuarterRecord, 'cashFlow'>) => r.cashFlow.cashFromOperations + r.cashFlow.capex + r.cashFlow.dividends + (r.cashFlow.divestitures ?? 0) + (r.cashFlow.minorityIssued ?? 0);

/** What a year's plan expects the business to have brought in by the end of each quarter. */
export function cashPath(s: Session): number[] {
  const rows: QuarterRecord[] = [];
  forecast(s, s.cards.map((c) => ({ ...c, choice: c.choice ?? 'pass' })), { quarters: 4, each: (r) => rows.push(r) });
  let sum = 0;
  return rows.map((r) => (sum += brought(r)));
}
/** The same path once capital spending has been changed for the rest of the year. */
export function movedPath(s: Session): number[] | undefined {
  const f = s.capitalCheck.flex;
  if (!s.cashPlan || f?.to !== 'capex') return s.cashPlan;
  const q = s.quarter % 4;
  return s.cashPlan.map((x, i) => (i < q ? x : x - (f.amount * (i - q + 1)) / (4 - q)));
}

export interface CashRead {
  /** What the business has brought in this year so far, and what the plan expected by now. Null: no plan on record. */
  now: number;
  plan: number | null;
  gap: number;
  read: 'ahead' | 'on' | 'behind';
  /** Cash above what operations need that the plan has no use for by year-end. */
  free: number;
  /** The same before rounding down to a step, to show next to what is left. */
  spare: number;
}
/** How the year's cash compares with the plan, and what there is to put to work. `view` is the year on the plan as it stands. */
export function cashRead(s: Session, view: YearView = yearView({ ...s, capitalCheck: ON_PLAN })): CashRead {
  const spare = view.spare - s.capital.deals;
  return { ...cashGap(s), free: floorTo(spare, stepAt(s.state)), spare };
}
export function cashGap(s: Session): Omit<CashRead, 'free' | 'spare'> {
  const done = s.quarter % 4;
  const now = s.records.slice(s.quarter - done).reduce((a, r) => a + brought(r), 0);
  const plan = done && s.cashPlan ? s.cashPlan[done - 1]! : null;
  const gap = plan === null ? 0 : now - plan;
  return { now, plan, gap, read: gap >= stepAt(s.state) ? 'ahead' : gap <= -stepAt(s.state) ? 'behind' : 'on' };
}

/** What extra capital spending earns: a little margin for good, less per dollar the more you spend ($106M a year at 1.2x). */
const MODERN_MARGIN = 0.00025;
export const modernGain = (capex: number) => (capex > 1 ? MODERN_MARGIN * Math.pow((capex - 1) / 0.2, 0.75) : 0);

// ------------------------------------------------------------------ what the Street makes of it

/** A dividend change: a raise is welcome while it is well covered; a cut is the news nobody forgives. */
export function dividendMove(change: number, payout: number): { sentiment: number; credibility: number } {
  if (change > 0.001) return { sentiment: payout > 0.6 ? 0 : Math.min(0.02, 0.12 * change), credibility: 0 };
  if (change < -0.001) return { sentiment: -(0.04 + 0.2 * -change), credibility: -(0.03 + 0.05 * -change) };
  return { sentiment: 0, credibility: 0 };
}

/**
 * What the Street makes of a quarter's buyback: buying well below what the stock is worth says you know
 * something, and paying up says you ran out of ideas. It grows with the size of the buyback.
 */
export function buybackMove(spent: number, cap: number, premium: number): number {
  if (spent <= 0 || cap <= 0) return 0;
  // Around fair (up to about 10% dear, where a healthy company usually trades) nobody comments.
  const gap = premium < 0 ? -premium : Math.min(0, -(premium - 0.1));
  return clamp(BUYBACK_SIGNAL * (spent / cap) * gap, -0.02, 0.02);
}
const BUYBACK_SIGNAL = 18;

export type SaleReadId = 'growth' | 'cheap' | 'repair' | 'forced' | 'puzzle';
export interface SaleRead {
  id: SaleReadId;
  title: string;
  text: string;
  sentiment: number;
  credibility: number;
  /** New shares over the shares you have. */
  dilution: number;
}

/** Your P/E over what your growth would earn, less one (0.1 = 10% dear); 0 when there is no P/E to speak of. */
export function premium(s: Session): number {
  const v = valuationView(s);
  return v ? v.raw.pe / v.raw.fair - 1 : 0;
}

/** You need the money: debt near the line, or a dividend you no longer earn. */
export const pressed = (s: CompanyState) => openingLeverageOf(s) >= 2.4 || dividendAt(s, 0).payout > 1;

/** How the Street reads a stock sale: at what multiple, and what for. */
export function saleRead(s: Session, plan: CapitalPlan): SaleRead | null {
  if (plan.equity <= 0) return null;
  const size = plan.equity / marketCap(s.state);
  const dilution = size / (1 - (plan.sale === 'offering' ? stockDiscount(s) + OFFERING_EXTRA : ATM_DISCOUNT));
  const dear = premium(s);
  const growth = plan.deals + Math.max(0, plan.capex - 1) * runRate(s.state).capex;
  const out = (id: SaleReadId, title: string, text: string, sentiment: number, credibility = 0): SaleRead => ({ id, title, text, sentiment, credibility, dilution });
  if (pressed(s.state)) return out('forced', 'Raising because they have to', 'Holders see a company that ran out of choices, and sell before the new shares arrive.', -(0.015 + 0.6 * size), -0.03);
  if (plan.buyback >= 0.25 * plan.equity) return out('puzzle', 'Selling stock to buy stock', 'You sell shares with one hand and buy them with the other. The Street asks who is minding the money.', -(0.015 + 0.4 * size), -0.02);
  if (growth >= 0.6 * plan.equity) {
    if (dear > -0.03) return out('growth', 'Raising at a good price to fund growth', 'Dear shares paid for cheap growth: this is what a high multiple is for.', Math.min(0.01, 0.15 * Math.max(0, dear)) - 0.08 * size);
    return out('cheap', 'A good cause at a bad price', 'The Street likes what it is for, and not the price: these shares are worth more than you sell them for.', -(0.005 + 0.35 * size));
  }
  if (plan.debt <= -0.6 * plan.equity) return out('repair', 'Fixing the balance sheet early', 'Safer, and nobody forced you. But holders pay for the repair with a smaller share of the profit.', -(0.005 + 0.25 * size));
  return out('puzzle', 'Raising with no plan for it', 'Nobody can say what the money is for. Say it is for deals or plants, or don’t raise it.', -(0.01 + 0.4 * size), -0.02);
}

/** The rating you promised to keep, and lost in the quarter just reported. */
export function brokePromise(s: Session): boolean {
  if (s.capital.rating === 'none') return false;
  const line = RATING_LINE[s.capital.rating];
  const now = s.records.at(-1)?.netDebtToEbitda;
  const before = s.records.at(-2)?.netDebtToEbitda ?? 1;
  return now !== undefined && now >= line && before < line;
}

// ------------------------------------------------------------------ applying it

/** The dividend a share this quarter with no cut you chose: the plan's in the first quarter, the same after. Halved at most once a year, when debt or earnings leave no choice. */
export function dividendNow(state: CompanyState, policy: Policy, change: number): { perShare: number; forced: boolean } {
  const base = state.dividendPerShare * (state.quarter % 4 === 0 ? 1 + change : 1);
  const leverage = openingLeverageOf(state);
  const uncovered = 4 * base > restatedEps(state);
  const recently = policy.cutAt !== undefined && state.quarter - policy.cutAt < 4;
  const forced = base > 0 && change > -0.4 && !recently && (leverage > 3.5 || (uncovered && leverage > 2.4) || restatedEps(state) <= 0);
  return { perShare: forced ? base / 2 : base, forced };
}

/** Put this quarter's part of the plan into the decisions, and what the Street makes of the big moves into the news. */
export function applyCapital(fx: Fx): Flows {
  const { s, d, policy } = fx;
  const plan = s.capital;
  const news = (name: string, v: number) => {
    if (!v) return;
    add(fx, 'sentiment', v);
    fx.news.push({ name, v, yours: true });
  };
  const trust = (name: string, v: number) => {
    if (!v) return;
    add(fx, 'credibility', v);
    fx.trust.push({ name, v });
  };
  const flows = flowsNow(s);
  d.buybackCeiling = CEILING[plan.rating];
  d.buyback += flows.buyback;
  d.debtChange += flows.debt;
  if (flows.debt > 0 && open(s, 'bonds')) {
    const e = (d.extras ??= {});
    e.refinance = { to: 'bond', ...e.refinance, issue: flows.debt };
  }
  if (flows.sale) d.stockSale = flows.sale;
  const gain = modernGain(plan.capex);
  if (gain) for (const u of s.state.units) if (!u.gone) marginGain(fx, u.id, gain);

  // The dividend. What a spun-off business paid goes with it: that is no cut.
  const spin = Object.values(s.exits).some((x) => x.route === 'spin') && (d.extras?.exits?.length ?? 0) > 0;
  const whole = spin ? clamp(restatedEps(transact(s.state, d.extras, ENGINE).state) / Math.max(0.01, restatedEps(s.state)), 0.3, 1) : 1;
  // A card may already have changed it (a promise to the agencies, a special dividend on top).
  const was = s.state.dividendPerShare * whole;
  const { perShare, forced } = dividendNow({ ...s.state, dividendPerShare: was }, policy, plan.dividend);
  const cutTo = policy.dividendCut ? Math.min(perShare, was * (1 - policy.dividendCut)) : perShare;
  d.dividendPerShare = cutTo + (d.dividendPerShare - s.state.dividendPerShare);
  delete policy.dividendCut;
  const change = was > 0 ? cutTo / was - 1 : 0;
  if (change < -0.001) policy.cutAt = s.quarter;
  const move = dividendMove(change, dividendAt(s.state, change).payout);
  news(change > 0 ? 'the dividend raise' : forced ? 'the dividend you could no longer pay' : 'the dividend cut', move.sentiment);
  trust('Dividend cut', move.credibility);

  // A stock sale is news when the plan is announced.
  if (isCapitalQuarter(s.quarter)) {
    const read = saleRead(s, plan);
    if (read) {
      news('the stock sale', read.sentiment);
      trust('Stock sale', read.credibility);
    }
  }
  // The price you pay for your own shares is news too, when it is far from what they are worth.
  const dear = (flows.premium = premium(s));
  const signal = buybackMove(flows.buyback, marketCap(s.state), dear);
  if (Math.abs(signal) >= 0.0005) news(signal > 0 ? 'the buyback at a low price' : 'the buyback at a high price', signal);
  if (s.auth) {
    if (tooTight(s, flows.buyback, flows.debt)) {
      news('the buyback you couldn’t afford', tightMove(flows.buyback, marketCap(s.state)));
      trust('Bought stock with money the company needed', -0.01);
    }
    // The board's yes is news too, a little. The CFO's yearly request counts the same as yours.
    const asked = [...(s.asks ?? []), ...(isCapitalQuarter(s.quarter) && s.authCover && plan.buyback > authLeft(s.auth) ? [s.authCover] : [])];
    const granted = asked.reduce((a: number, x: AuthAsk) => a + x.granted, 0);
    news('the new buyback authorization', announceMove(granted, marketCap(s.state), dear));
    if (barelyUsed(s)) trust('Announced a big buyback and barely used it', PROMISE.credibility);
  }
  if (brokePromise(s)) trust(`Lost the ${s.capital.rating} rating you promised to keep`, -0.05);
  return flows;
}

function marginGain(fx: Fx, id: string, v: number) {
  const units = ((fx.d.extras ??= {}).units ??= {});
  const u = (units[id] ??= {});
  u.marginGain = (u.marginGain ?? 0) + v;
}

/** The year's running total after a quarter. A buyback that cash or lenders stopped stays in the plan for later. */
export function usedAfter(s: Session, flows: Flows, executed: number): CapitalUsed {
  if (s.quarter % 4 === 3) return NOTHING_USED;
  const sold = s.capitalUsed.sold + (flows.sale?.amount ?? 0);
  if (s.auth) return { bought: s.capitalUsed.bought + planPart(flows, executed) + flows.diverted, sold, repaid: (s.capitalUsed.repaid ?? 0) + flows.repay };
  return { bought: s.capitalUsed.bought + flows.buyback + flows.diverted, sold };
}
/** Of the stock bought, what the plan bought: money meant for something else goes first. */
export const planPart = (flows: Flows, executed: number) => clamp(executed - (flows.outside ?? 0), 0, flows.buyback);

// ------------------------------------------------------------------ the screen

export type FlowId = 'operations' | 'borrowed' | 'stock' | 'sales' | 'fromCash' | 'capex' | 'dividends' | 'buybacks' | 'repaid' | 'deals' | 'toCash';
export interface FlowBar {
  id: FlowId;
  label: string;
  /** $M over the year. */
  v: number;
}
export interface YearView {
  sources: FlowBar[];
  uses: FlowBar[];
  /** Cash from operations less capex. */
  free: number;
  /** Net debt / EBITDA, cash above what operations need, and EPS over the year. */
  leverage: number;
  spare: number;
  eps: number;
  /** The buyback the plan asks for that cash or the rating won't allow. */
  short: number;
}

const FLOW_LABEL: Record<FlowId, string> = {
  operations: 'From operations',
  borrowed: 'New borrowing',
  stock: 'Stock sold',
  sales: 'Businesses sold',
  fromCash: 'Taken from cash',
  capex: 'Capital spending',
  dividends: 'Dividends',
  buybacks: 'Buybacks',
  repaid: 'Debt repaid',
  deals: 'Companies bought',
  toCash: 'Added to cash',
};

/** Where cash came from and went over a stretch of quarters. Both sides add up to the same. */
export function sourcesAndUses(rs: Pick<QuarterRecord, 'cashFlow'>[]): Pick<YearView, 'sources' | 'uses' | 'free'> {
  const sum = (f: (c: QuarterRecord['cashFlow']) => number) => rs.reduce((a, r) => a + f(r.cashFlow), 0);
  const change = sum((c) => c.netChangeInCash);
  const operations = sum((c) => c.cashFromOperations);
  const bar = (id: FlowId, v: number): FlowBar => ({ id, label: FLOW_LABEL[id], v });
  const shown = (xs: FlowBar[]) => xs.filter((x) => x.v > 0.5);
  return {
    sources: shown([bar('operations', operations), bar('borrowed', sum((c) => c.debtIssued)), bar('stock', sum((c) => c.stockIssued ?? 0)), bar('sales', sum((c) => (c.divestitures ?? 0) + (c.minorityIssued ?? 0))), bar('fromCash', -change)]),
    uses: shown([bar('capex', -sum((c) => c.capex)), bar('dividends', -sum((c) => c.dividends)), bar('buybacks', -sum((c) => c.buybacks)), bar('repaid', -sum((c) => c.debtRepaid)), bar('deals', -sum((c) => c.acquisitions)), bar('toCash', change)]),
    free: operations + sum((c) => c.capex),
  };
}

/** This year with a plan: the quarters already reported, and management's forecast of the rest. */
export function yearView(s: Session, plan: CapitalPlan = s.capital, check: CapitalCheck = s.capitalCheck): YearView {
  const target = withFlex({ ...s, capital: plan, capitalCheck: check }).capital.buyback;
  const done = s.quarter % 4;
  const rows: QuarterRecord[] = [];
  const cards = s.cards.map((c) => ({ ...c, choice: c.choice ?? 'pass' }));
  forecast({ ...s, capital: plan, capitalCheck: check }, cards, { quarters: 4 - done, each: (r) => rows.push(r) });
  const year = [...s.records.slice(s.quarter - done), ...rows];
  const flows = sourcesAndUses(year);
  const end = rows.at(-1)!;
  const bought = flows.uses.find((x) => x.id === 'buybacks')?.v ?? 0;
  return {
    ...flows,
    leverage: end.netDebtToEbitda,
    spare: Math.max(0, end.balance.cash - s.state.config.minCashRatio * end.income.revenue * 4),
    eps: year.reduce((a, r) => a + r.income.adjustedEps, 0),
    short: Math.max(0, target - bought),
  };
}

/** Every share you have bought back: what you paid, against what your growth said they were worth. */
export function buybackRecord(s: Session): { spent: number; shares: number; paid: number; now: number; spun: boolean } | null {
  let spent = 0;
  let shares = 0;
  let today = 0;
  s.records.forEach((r, i) => {
    if (r.buybackExecuted <= 0) return;
    // Stock spun off leaves the price before anything trades.
    const price = (i ? s.records[i - 1]!.price : s.state.initialPrice) - (r.spinValue ?? 0);
    spent += r.buybackExecuted;
    shares += r.buybackExecuted / price;
    // What was paid, less what a spin-off has taken out of the price since.
    today += r.buybackExecuted * spunSince(s, i);
  });
  return shares > 0 ? { spent, shares, paid: today / shares, now: s.state.street.price, spun: today < spent - 1e-6 } : null;
}

export type ValueRead = 'cheap' | 'fair' | 'dear';
/** Is the stock cheap or dear today, for buying it back or selling it? */
export function stockValue(s: Session): { read: ValueRead; pe: number | null; fair: number | null; premium: number } {
  const v = valuationView(s);
  if (!v) return { read: 'fair', pe: null, fair: null, premium: 0 };
  const x = v.raw.pe / v.raw.fair - 1;
  return { read: x < -0.03 ? 'cheap' : x > 0.12 ? 'dear' : 'fair', ...(v.means && v.raw.fair === v.fair ? { pe: v.you.pe, fair: v.fair } : { pe: null, fair: null }), premium: x };
}

/** A rating target: the debt you must shed to get there, or the room you have, and what a recession would leave of it. */
export function ratingCost(s: CompanyState, target: 'A' | 'BBB'): { shed: number; room: number; inRecession: number } {
  const [ebitda, owed] = [ttmEbitda(s), netDebt(s)];
  const gap = RATING_LINE[target] * ebitda - owed;
  return { shed: Math.max(0, -gap), room: Math.max(0, gap), inRecession: RATING_LINE[target] * 0.75 * ebitda - owed };
}

/** The plan in a line: only what departs from `base` (or all of it, without one). */
export function capitalSummary(p: CapitalPlan, base?: CapitalPlan): string {
  const out: string[] = [];
  const differs = (k: keyof CapitalPlan) => !base || p[k] !== base[k];
  if (differs('dividend')) out.push(p.dividend === 0 ? 'dividend held' : p.dividend < 0 ? `dividend cut ${pct(-p.dividend)}` : `dividend up ${pct(p.dividend)}`);
  if (differs('buyback')) out.push(p.buyback ? `${money(p.buyback)} of buybacks` : 'no buybacks');
  const debt = Math.max(0, p.debt) - repayTarget(p);
  if (differs('debt') || differs('repay')) out.push(debt > 0 ? `borrow ${money(debt)}` : debt < 0 ? `repay ${money(-debt)}` : 'no change in debt');
  if (base ? differs('capex') : p.capex !== 1) out.push(p.capex === 1 ? 'normal capex' : `capex ${p.capex > 1 ? 'up' : 'down'} ${pct(Math.abs(p.capex - 1))}`);
  if (base ? differs('deals') : p.deals > 0) out.push(p.deals ? `${money(p.deals)} kept for deals` : 'nothing kept for deals');
  if (base ? differs('equity') : p.equity > 0) out.push(p.equity ? `sell ${money(p.equity)} of stock` : 'no stock sale');
  if (base && differs('rating')) out.push(p.rating === 'none' ? 'no rating target' : `defend ${p.rating}`);
  return out.join(', ');
}

const FLEX_NAME: Record<FlexTo, string> = { buyback: 'buybacks', debt: 'debt', capex: 'capital spending', deals: 'cash for deals' };
export const flexText = (f: Flex): string => {
  const x = money(Math.abs(f.amount));
  if (f.to === 'debt') return f.amount > 0 ? `repaid ${x} more debt` : `repaid ${x} less debt`;
  if (f.to === 'deals') return f.amount > 0 ? `kept ${x} more for deals` : `took ${x} back from cash for deals`;
  return f.amount > 0 ? `put ${x} more into ${FLEX_NAME[f.to]}` : `cut ${x} from ${FLEX_NAME[f.to]}`;
};
export const checkText = (c: CapitalCheck, amount: number): string =>
  [c.flex ? flexText(c.flex) : '', c.buyback === 'skip' ? 'skipped the buyback' : c.buyback === 'double' ? `doubled the buyback to ${money(amount)}` : '', c.pause ? 'paused the stock sale' : ''].filter(Boolean).join(', ');

export interface BuyCase {
  spend: number;
  /** Shares retired, in millions and as a share of all, at today's price. */
  shares: number;
  share: number;
  /** What it does to EPS over the next four quarters, against not buying. */
  eps: number;
  /** Net debt / EBITDA at year-end with it. */
  leverage: number;
  read: ValueRead;
  premium: number;
  tight: 'debt' | 'cash' | null;
}
/** Is it a good time? The rest of the year's buyback, against keeping the money. */
export function buyCase(s0: Session, view?: YearView): BuyCase | null {
  const s = withFlex(s0);
  const v = view ?? yearView(s);
  const spend = Math.max(0, restOf(s).buyback - v.short);
  if (spend < 1) return null;
  const eps4 = (x: Session) => forecast(x, x.cards.map((c) => ({ ...c, choice: c.choice ?? 'pass' })), { quarters: 4 }).eps4;
  const none = { ...s, capital: { ...s.capital, buyback: s.capitalUsed.bought } };
  const value = stockValue(s);
  const flows = flowsNow(s);
  return {
    spend,
    shares: spend / s.state.street.price,
    share: spend / marketCap(s.state),
    eps: eps4(s) - eps4(none),
    leverage: v.leverage,
    read: value.premium > DEAR ? 'dear' : value.read,
    premium: value.premium,
    tight: tooTight(s, flows.buyback, flows.debt),
  };
}

export const ratingNow = (s: CompanyState) => creditRating(openingLeverageOf(s));
