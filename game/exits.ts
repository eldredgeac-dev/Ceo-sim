/**
 * Leaving a business (design doc §7.4). At the annual unit review, Exit means one of three things: sell the
 * unit for cash and pay tax on the gain; spin it off to your holders, tax free and with no cash; or list
 * a slice of it and keep control. Whatever leaves, some of its overhead stays behind unless you cut it.
 */
import { unitDef } from './units';
import { clamp, netDebt, ttmEbitda } from '../engine/metrics';
import { youngValue, conglomerateDiscount } from '../engine/street';
import { heldUnits, unitBook } from '../engine/portfolio';
import type { ExitOrder } from '../engine/types';
import { COMPANY, ENGINE, STREET, forecast, resolveCards, type Session } from './session';
import { dealCharge, flag, later, morale, shock, type Fx } from './fx';
import { hasTrait, normalOf, seat, uniformOf } from './execs';
import { skillOf } from './forecasts';
import { isReviewQuarter } from './bu';
import { zeroShocks } from '../engine/macro';
import { playQuarter } from '../engine/sim';
import { money, pct } from './format';
import { unitTurns, type Span } from './mna';

export type ExitRoute = 'sell' | 'spin' | 'ipo';
/** What to do with the cash. */
export type ExitUse = 'keep' | 'debt' | 'buyback';
export interface ExitPlan {
  route: ExitRoute;
  /** Cut the overhead the unit leaves behind. */
  cut: boolean;
  use: ExitUse;
}
export type ExitPlans = Record<string, ExitPlan>;

export const ROUTES: { id: ExitRoute; label: string; blurb: string }[] = [
  { id: 'sell', label: 'Sell', blurb: 'A buyer pays cash. You pay tax on the gain.' },
  { id: 'spin', label: 'Spin off', blurb: 'It becomes its own company, and your holders get the stock. Many sell it at first. No cash, no tax.' },
  { id: 'ipo', label: 'List part', blurb: 'Sell a slice on the stock market and keep control. Cash in, no tax.' },
];
export const USES: { id: ExitUse; label: string }[] = [
  { id: 'debt', label: 'Repay debt' },
  { id: 'buyback', label: 'Buy back stock' },
  { id: 'keep', label: 'Keep it' },
];

/** Overhead that stays, as a share of the unit's sales a year. */
export const STRANDED = 0.025;
/** What cutting it costs, as a multiple of a year of it, and the share of it that can go. */
export const CUT_COST = 1.25;
export const CUT_SHARE = 0.9;
/** Bankers and lawyers on a sale; the work of splitting a company in two, as a share of the unit's sales. */
export const SALE_FEES = 0.015;
export const SPLIT_COST = 0.04;
/** What a buyer pays over the Street's value in an ordinary market: the meanest offer, and how much better the best one is. */
export const BUYER_WORST = -0.08;
export const BUYER_RANGE = 0.3;
/** New stock from a spin-off: what the first wave of selling takes off it, and how far luck moves it either way. */
export const SPIN_SELLING = 0.2;
export const SPIN_LUCK = 0.1;
/** The slice sold in a listing, and the discount new stock goes out at, bankers included. */
export const IPO_SHARE = 0.2;
export const IPO_DISCOUNT = 0.14;

export interface ExitTerms {
  unitId: string;
  /** Sales and EBITDA over the last year, with its share of corporate costs. */
  revenue: number;
  ebitda: number;
  /** What the Street pays for it inside the company ($M). */
  value: number;
  /** A sale: what your CFO expects a buyer to pay, and what one will. */
  price: Span;
  truePrice: number;
  /** For the middle of that range: tax on the gain, and cash after tax and fees. */
  tax: number;
  net: number;
  /** A spin-off: the debt it takes, and its stock for each of your shares, as expected and as it turns out. */
  debt: number;
  each: Span;
  trueEach: number;
  /** A listing: cash for the slice. */
  listing: Span;
  trueListing: number;
  /** Overhead a year left behind, and what cutting it costs. */
  stranded: number;
  cutCost: number;
  splitCost: number;
}

const r = (x: number, step = 10) => Math.round(x / step) * step;

/** What a unit would fetch each way, today. */
export function exitTerms(s: Session, unitId: string): ExitTerms {
  const t = s.state.trailing.slice(-4);
  const revenue = t.reduce((a, x) => a + (x.point.units.find((u) => u.id === unitId)?.revenue ?? 0) + (x.pf?.units[unitId]?.revenue ?? 0), 0);
  const ebitda = Math.max(0, t.reduce((a, x) => a + (x.point.units.find((u) => u.id === unitId)?.ebitda ?? 0) + (x.pf?.units[unitId]?.ebitda ?? 0), 0) - COMPANY.corporateCostRatio * revenue);
  const turns = unitTurns(s, unitId);
  // A young unit sells for its sales and its promise, not for what it earns yet.
  const value = Math.max(turns * ebitda, youngValue({ ...s.state, minority: undefined }, 0.6, 0, STREET)[unitId] ?? 0);
  const mine = s.state.minority?.unitId === unitId ? 1 - s.state.minority.share : 1;
  const cfo = seat(s, 'cfo');
  const k = skillOf(cfo);
  const lean = hasTrait(cfo, 'streetDarling') || hasTrait(cfo, 'visionary') ? 0.03 : hasTrait(cfo, 'riskAverse') ? -0.03 : 0;
  const key = `${s.seed}|exit|${s.quarter}|${unitId}`;
  const z = (m: string) => clamp(normalOf(`${key}|${cfo.id}|${m}`), -1.6, 1.6);
  const span = (truth: number, sd: number, noise: number, step: number): Span => {
    const c = truth * (1 + lean + sd * noise);
    const lo = r(c * (1 - 1.3 * sd), step);
    return [lo, Math.max(lo + step, r(c * (1 + 1.3 * sd), step))];
  };
  // Buyers pay up for control when credit is easy, and haggle when it isn't. Some turn up only for a bargain.
  const mood = { expansion: 0.03, late: 0, recession: -0.14, recovery: -0.04 }[s.state.regime];
  const premium = BUYER_WORST + BUYER_RANGE * uniformOf(`${key}|buyer`) + mood;
  const truePrice = value * (1 + premium) * mine;
  const price = span(truePrice, 0.015 + 0.13 * k, z('price'), 10);
  const book = unitBook(s.state, unitId);
  const theirs = mine < 1 ? (s.state.balance.minority ?? 0) : 0;
  const taxOn = (p: number) => COMPANY.taxRate * (p * (1 - SALE_FEES) - (book.net - theirs));
  const expected = (price[0] + price[1]) / 2;
  // It leaves with its share of the debt.
  const all = Math.max(1, ttmEbitda(s.state));
  const debt = r(clamp((netDebt(s.state) * ebitda) / all, 0, 0.8 * s.state.balance.debt));
  // On its own, without the discount for being part of a group, but holders who never chose it sell it at first.
  // How the market takes to it is anyone's guess.
  const alone = value * (1 + conglomerateDiscount(s.state.street.baseMultiple, STREET)) * (1 - SPIN_SELLING + SPIN_LUCK * clamp(normalOf(`${key}|spin`), -1.8, 1.8));
  const trueEach = Math.max(0.05, (alone * mine - debt) / s.state.sharesOutstanding);
  const trueListing = IPO_SHARE * value * (1 - IPO_DISCOUNT) * (1 + 0.05 * clamp(normalOf(`${key}|ipo`), -1.8, 1.8));
  const stranded = STRANDED * revenue;
  return {
    unitId,
    revenue,
    ebitda,
    value,
    price,
    truePrice,
    tax: taxOn(expected),
    net: expected * (1 - SALE_FEES) - taxOn(expected),
    debt,
    each: span(trueEach, 0.05 + 0.1 * k, z('spin'), 0.1).map((x) => Math.round(x * 10) / 10) as Span,
    trueEach,
    listing: span(trueListing, 0.05 + 0.1 * k, z('ipo'), 10),
    trueListing,
    stranded,
    cutCost: CUT_COST * CUT_SHARE * stranded,
    splitCost: SPLIT_COST * revenue,
  };
}

/** Why a unit can't leave this way, or null. One unit has to stay, and only one can be part-listed at a time. */
export function exitBlocked(s: Session, unitId: string, route: ExitRoute): string | null {
  if (route === 'ipo') return s.state.minority ? (s.state.minority.unitId === unitId ? 'A slice of it is already listed.' : 'Another unit is already part-listed.') : Object.entries(s.exits).some(([id, x]) => id !== unitId && x.route === 'ipo' && s.postures[id] === 'exit') ? 'One listing at a time.' : null;
  const leaving = Object.entries(s.exits).filter(([id, x]) => id !== unitId && x.route !== 'ipo' && s.postures[id] === 'exit' && !gone(s, id)).length;
  return heldUnits(s.state).length - leaving < 2 ? 'It’s the last one: a company needs a business.' : null;
}

export const gone = (s: Pick<Session, 'state'>, unitId: string) => s.state.units.find((u) => u.id === unitId)?.gone;

/** Choose how a unit leaves (or, with nothing, take the choice back). Exit without a way out runs as Maintain. */
export function setExit(s: Session, unitId: string, plan?: ExitPlan): Session {
  if (s.phase !== 'briefing' || !isReviewQuarter(s.quarter) || gone(s, unitId)) return s;
  const { [unitId]: _was, ...rest } = s.exits;
  if (!plan) return { ...s, exits: rest };
  if (exitBlocked(s, unitId, plan.route)) return s;
  return { ...s, exits: { ...rest, [unitId]: plan } };
}

/** The exits that happen this quarter. */
export const exitsNow = (s: Session): [string, ExitPlan][] => (isReviewQuarter(s.quarter) ? Object.entries(s.exits).filter(([id]) => s.postures[id] === 'exit' && s.state.units.some((u) => u.id === id && !u.gone)) : []);

/** Overhead left from earlier exits that can still be cut, and what that costs. */
export const leftover = (s: Session) => (s.state.stranded ?? 0);
export const leftoverCost = (s: Session) => CUT_COST * CUT_SHARE * leftover(s);

export function applyExits(fx: Fx): void {
  const s = fx.s;
  const e = (fx.d.extras ??= {});
  for (const [id, x] of exitsNow(s)) {
    if (exitBlocked(s, id, x.route)) continue;
    const t = exitTerms(s, id);
    // A forecast you can read uses what your CFO expects, not what will happen.
    const mid = (y: Span) => (y[0] + y[1]) / 2;
    const price = fx.preview ? mid(t.price) : t.truePrice;
    const each = fx.preview ? mid(t.each) : t.trueEach;
    const listing = fx.preview ? mid(t.listing) : t.trueListing;
    const leaves = x.route !== 'ipo';
    const order: ExitOrder = {
      unitId: id,
      route: x.route,
      proceeds: x.route === 'sell' ? price * (1 - SALE_FEES) : x.route === 'ipo' ? listing : 0,
      ...(leaves ? { stranded: t.stranded * (x.cut ? 1 - CUT_SHARE : 1) } : {}),
      ...(x.route === 'spin' ? { debt: t.debt, value: each } : {}),
      ...(x.route === 'ipo' ? { share: IPO_SHARE } : {}),
    };
    (e.exits ??= []).push(order);
    if (leaves && x.cut) {
      dealCharge(fx, 'exit', t.cutCost);
      morale(fx, -3);
      for (const u of s.state.units) if (u.id !== id) shock(fx, u.id, 'health', -0.02);
    }
    if (leaves) morale(fx, x.route === 'sell' ? -2 : -1);
    if (x.route === 'spin') {
      dealCharge(fx, 'exit', t.splitCost);
      later(fx, 'spinVerdict', 4, 1, { unitId: id });
    }
    const gain = x.route === 'sell' ? order.proceeds - COMPANY.taxRate * (order.proceeds - unitBook(s.state, id).net) : order.proceeds;
    if (gain > 0) {
      if (x.use === 'buyback') fx.d.buyback += gain;
      if (x.use === 'debt') fx.d.debtChange -= Math.min(gain, s.state.balance.debt - (order.debt ?? 0));
    }
    flag(fx, `exit-${id}`, s.quarter);
  }
  if (s.cutLeftover && leftover(s) > 0 && isReviewQuarter(s.quarter)) {
    e.strandedCut = CUT_SHARE * leftover(s);
    dealCharge(fx, 'exit', leftoverCost(s));
    morale(fx, -3);
  }
}

/** The exit in a few words, for lists: "Consumer sold for $3.1B". */
export function exitText(name: string, x: ExitPlan, got?: { cash?: number; each?: number }): string {
  if (x.route === 'sell') return `${name} sold${got?.cash ? ` for ${money(got.cash)}` : ''}`;
  if (x.route === 'spin') return `${name} spun off${got?.each ? ` at $${got.each.toFixed(2)} a share` : ''}`;
  return `${pct(IPO_SHARE)} of ${name} listed${got?.cash ? ` for ${money(got.cash)}` : ''}`;
}

/** Every exit so far, in a line each. */
export function exitLines(s: Session): { quarter: number; unitId: string; route: ExitRoute; text: string }[] {
  return s.history.flatMap((h) =>
    Object.entries(h.exits ?? {}).map(([unitId, x]) => {
      const r = s.records[h.quarter]!;
      const only = Object.values(h.exits!).filter((y) => y.route === x.route).length === 1;
      const got = only ? { cash: x.route === 'sell' ? r.cashFlow.divestitures : r.cashFlow.minorityIssued, each: r.spinValue } : {};
      return { quarter: h.quarter, unitId, route: x.route, text: exitText(unitDef(unitId)!.name, x, got) };
    }),
  );
}

export interface ExitRead {
  /** What the exit does to a holder's stake this quarter (0.02 = +2%), new stock in hand included. */
  holders: number;
  /** Adjusted EPS over the next four quarters, against keeping it ($ a share, and as a share). */
  eps4: number;
  epsPct: number;
  leverage: { before: number; after: number };
}
/** What leaving a unit this way does, as your CFO expects it, against running it on Maintain. */
export function exitRead(s: Session, unitId: string): ExitRead {
  const { [unitId]: _x, ...others } = s.exits;
  const off: Session = { ...s, exits: others };
  const first = (x: Session) => playQuarter(x.state, resolveCards(x, x.cards, true).decisions, zeroShocks(x.state.units.length), ENGINE, STREET);
  const [a, b] = [first(s), first(off)];
  const worth = (r: typeof a) => r.record.price + (r.record.spinValue ?? 0) + r.record.dividendPerShare;
  const lev = (r: typeof a) => netDebt(r.state) / Math.max(1, ttmEbitda(r.state));
  const [fa, fb] = [forecast(s, s.cards).eps4, forecast(off, off.cards).eps4];
  return { holders: worth(a) / worth(b) - 1, eps4: fa - fb, epsPct: fa / fb - 1, leverage: { before: lev(b), after: lev(a) } };
}

/** What the Street thinks of a group of unlike businesses today, for the exit panel. */
export function conglomerateNote(s: Session, route: ExitRoute): string {
  const off = pct(conglomerateDiscount(s.state.street.baseMultiple, STREET));
  if (route === 'ipo') return `The Street marks groups of unlike businesses down by about ${off} today. A listing shows what this unit is worth, and wins a little of that back.`;
  return `The Street marks groups of unlike businesses down by about ${off} today. A simpler company gets part of that back.${route === 'spin' ? ' The unit escapes it too, but new stock usually sells off at first.' : ''}`;
}

/** The CFO on leaving this way, from the unit's own numbers. None of it can be undone. */
export function exitAdvice(s: Session, unitId: string, route: ExitRoute): string {
  const t = exitTerms(s, unitId);
  const premium = (t.price[0] + t.price[1]) / 2 / Math.max(1, t.value) - 1;
  const lev = netDebt(s.state) / Math.max(1, ttmEbitda(s.state));
  if (route === 'sell') {
    const tax = t.tax / Math.max(1, t.net);
    if (premium < 0.02) return 'Buyers are haggling, and we’d still owe the tax. I’d wait unless we need the cash. There’s no buying it back.';
    return tax > 0.12 ? `The price is ${pct(premium)} above what the Street gives us for it, but tax eats most of that. Once it’s sold, it’s gone.` : `The price is ${pct(premium)} above what the Street gives us for it, and the tax is bearable. Once it’s sold, it’s gone.`;
  }
  if (route === 'spin') return lev > 2.2 ? 'It brings in no cash, and we need some: our debt is already high. If you want out, I’d sell. Either way there’s no undoing it.' : 'No tax, and the Street can price it on its own. We give up its profits and get no cash. There’s no undoing it.';
  return `It raises some cash and we keep control, but we give up ${pct(IPO_SHARE)} of its profit for good. We can sell or spin off the rest later.`;
}
