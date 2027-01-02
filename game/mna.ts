/**
 * Buying businesses (design doc §7). Companies come up for sale in three sizes. The CFO and the General
 * Counsel say what one is worth, as ranges as wide as they are unsure. You set a bid and split the payment
 * between cash, new debt, stock and (small deals) an earnout. The Street prices the business and the
 * payment apart. The savings then arrive over six quarters, as far as the team can carry the
 * integration (integration.ts), and a year after closing the price is tested against what you got.
 */
import { levers } from './ceo';
import { grain, open } from './size';
import { momentum, stockCurrency } from './stock';
import { bondRate, loanRate, smallness } from '../engine/accounting';
import { splitPrice } from '../engine/attribution';
import { zeroShocks } from '../engine/macro';
import { clamp, minOperatingCash, netDebt, ttmEbitda } from '../engine/metrics';
import { coreUnits, transact, unitMargin } from '../engine/portfolio';
import { Rng } from '../engine/rng';
import { playQuarter } from '../engine/sim';
import type { DealOrder } from '../engine/types';
import { creditRating, halfCent, money, multiple, pct } from './format';
import { add, dealCharge, later, morale, shock, type Fx } from './fx';
import { hasTrait, normalOf, seat, uniformOf } from './execs';
import { skillOf } from './forecasts';
import { LOAD_QUARTERS, capacity, loadAt, overBy, synergyShortfall, troubleOdds, wholeLoad } from './integration';
import { lengthOf } from './length';
import { ENGINE, STREET, TENURE_QUARTERS, forecast, resolveCards, type Session } from './session';
import { unitShort } from './events';
import { LARGE, MID, TARGET_BY_ID } from '../data/targets';
import { NEW_LARGE, NEW_MID } from '../data/industries';
import { industryOf, stepsTo, withFate, type Steps } from './industries';
import { EASY_UNITS, extraUnits, kinOf, noRoom, unitDef } from './units';
import { rivalsAtTheTable } from './rivalceos';
import { PRESSURE_SETTLED, mainRival } from './rivals';

export type DealSize = 'tuckIn' | 'midSize' | 'transform';
export const SIZE_LABEL: Record<DealSize, string> = { tuckIn: 'Tuck-in', midSize: 'Mid-size', transform: 'Transformational' };

/** A company for sale this quarter. */
export interface Offer {
  quarter: number;
  /** At a smaller company, amounts are rounded to this share of the usual step. */
  fine?: number;
  size: DealSize;
  unitId: string;
  name: string;
  /** What it makes. */
  makes: string;
  /** Annual sales ($M), and the EBITDA margin and growth (against the unit it would join) the seller shows. */
  revenue: number;
  margin: number;
  growth: number;
  /** Asking price ($M), and the premium in it over what the business trades at alone. */
  ask: number;
  premium: number;
  rivalId: string;
  /** How well it fits the unit it would join, 1 to 0 (missing: fully). A poor fit saves less and loses customers. */
  fit?: number;
  /** Its id as a unit of its own, if it is big enough to stand alone. */
  own?: string;
  /** That rival is bidding too. */
  contested?: true;
  /** The rival selling it to you, because its CEO trusts you (rivalceos.ts). */
  seller?: string;
  /** What nobody knows yet: the savings a year ($M), EBITDA a year below (-) or above what was shown, and hidden costs. */
  truth: { synergy: number; gap: number; hidden: number };
  /** Pre-drawn luck. */
  bidRoll: number;
  voteRoll: number;
}

export type BidId = 'low' | 'ask' | 'top';
/** How a deal is bid for and paid: shares of the price. New debt covers the rest. */
export interface DealPick {
  bid: BidId;
  cash: number;
  stock: number;
  earnout: number;
  /** Keep it as a unit of its own rather than fold it in. */
  own?: boolean;
}

export const BIDS: Record<BidId, { label: string; factor: number; odds: number }> = {
  low: { label: 'Bid low', factor: 0.9, odds: 0.4 },
  ask: { label: 'Pay the ask', factor: 1, odds: 0.85 },
  top: { label: 'Bid to win', factor: 1.1, odds: 0.97 },
};
/** What a rival at the table takes off the odds of each bid: paying up still usually wins. */
export const CONTEST: Record<BidId, number> = { low: 0.3, ask: 0.3, top: 0.07 };
const CONTEST_ODDS: Record<DealSize, number> = { tuckIn: 0.2, midSize: 0.5, transform: 0.5 };
/** Kept apart, a business only saves on buying and banking. It is less work, and keeps its people and its name. */
export const OWN_SAVINGS = 0.3;
const OWN_LOAD = 0.6;
/** Folded in where it doesn't fit: the customers who leave, as a share of its profit, and the extra odds the integration stumbles. */
const MISFIT_LOSS = 0.3;
const MISFIT_TROUBLE = 0.35;
/** Payment moves in steps of a tenth of the price. */
export const PAY_STEP = 0.1;
/** The most of a price that can wait on results, what sellers want on top for waiting, and when it falls due. */
export const EARNOUT_MAX = 0.3;
export const EARNOUT_UPLIFT = 1.25;
export const EARNOUT_DELAY = 5;
/** Quarters over which the savings arrive, and over which the integration is paid for. */
export const SYNERGY_QUARTERS = 6;
export const COST_QUARTERS = 4;
/** Bankers and lawyers, as a share of the price: when a deal closes, and when it doesn't. */
export const FEES = 0.015;
export const FEES_LOST = 0.004;
/** Lenders stop here: net debt / EBITDA with the deal in it. */
export const DEBT_LIMIT = 4;
/** The price is written down when it was more than this above what the business turned out to be worth. */
export const WRITE_DOWN_LINE = 0.1;
export const TEST_DELAY = 5;

// ------------------------------------------------------------------ deal flow

type Maker = [name: string, makes: string];
/** Small ones, which only make sense inside a unit. Bigger ones can stand alone (data/targets.ts). */
const SMALL: Record<string, Maker[]> = {
  industrial: [['Harrow Abrasives', 'grinding wheels and sanding belts'], ['Tolland Sealants', 'sealants for windows and roofs'], ['Kestrel Tapes', 'masking and packaging tape'], ['Brannock Safety', 'gloves, goggles and hard hats'], ['Dunmore Fasteners', 'bonded fasteners for machinery'], ['Pellworth Filters', 'dust and fume filters'], ['Averill Adhesives', 'glues for wood and furniture'], ['Stannard Coatings', 'anti-corrosion paint for pipelines']],
  electronics: [['Lumenar Films', 'films for car displays'], ['Halden Thermal', 'heat-spreading pads for batteries'], ['Quillon Substrates', 'base layers for circuit boards'], ['Meridel Optics', 'coatings for camera lenses'], ['Sarnfield Connectors', 'connectors for electric cars'], ['Orrin Shielding', 'shielding tape for phones'], ['Tessaly Bonding', 'adhesives for chip packaging'], ['Wrenfield Sensors', 'pressure sensors for brakes']],
  consumer: [['Bramble & Pike', 'home repair kits'], ['Hearthwell', 'kitchen sponges and wipes'], ['Tidewick', 'cleaning tools'], ['Oakhurst Home', 'hooks and picture hangers'], ['Fennimore Craft', 'craft glue and paper'], ['Larkmoor', 'bandages and first aid'], ['Pennywhistle', 'school and office tape'], ['Clementine Paper', 'sticky notes and labels']],
};

/** The first quarter (0-based) that can bring an offer: you have to settle in first. */
export const FIRST_OFFER = 2;
/** No offers so late that you would never see how they turn out. */
export const lastOffer = (length: number = TENURE_QUARTERS) => length - 3;

/** What comes up for sale over a tenure, by quarter. First quarters have the unit review, so nothing comes then. */
export function dealCalendar(seed: number, length: number = TENURE_QUARTERS): (DealSize | null)[] {
  const out: (DealSize | null)[] = Array.from({ length }, () => null);
  let big = false;
  for (let y = 0; y < length / 4; y++) {
    // One company-changing deal every five years at most.
    if (y % 5 === 0) big = false;
    const rng = new Rng(seed * 6151 + y * 389 + 71);
    rng.next();
    const open = [1, 2, 3].map((q) => 4 * y + q).filter((q) => q >= FIRST_OFFER && q <= lastOffer(length));
    const r = rng.next();
    const small = Math.min(open.length, y === 0 ? 1 : r < 0.45 ? 1 : r < 0.85 ? 2 : 3);
    const order = open.map((q) => ({ q, r: rng.next() })).sort((a, b) => a.r - b.r);
    order.forEach(({ q }, i) => {
      const x = rng.next();
      if (i < small) out[q] = 'tuckIn';
      else if (x < 0.4) out[q] = 'midSize';
      else if (x < 0.52 && y > 0 && !big) {
        out[q] = 'transform';
        big = true;
      }
    });
  }
  return out;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (x: number, step: number) => Math.round(x / step) * step;

/** What the Street pays for a dollar of EBITDA in a unit today. */
export function unitTurns(s: Session, unitId: string): number {
  const st = s.state.street;
  return Math.max(6, st.evMultiple + (st.parts.find((p) => p.id === unitId)?.spread ?? 0) - st.valuation.mix);
}
/** How often a business for sale comes from an industry you don't know. */
const ELSEWHERE_ODDS = 0.45;
/** What the Street would pay for a dollar of EBITDA in the business for sale, once it is yours: your own unit's turns, or its industry's. */
export function offerTurns(s: Session, o: Pick<Offer, 'unitId' | 'own' | 'margin'>): number {
  const t = o.own ? TARGET_BY_ID[o.own] : undefined;
  if (!t?.industry) return unitTurns(s, o.unitId);
  const st = s.state.street;
  const growth = st.parts.reduce((a, p) => a + p.growth * p.weight, 0);
  const own = STREET.partsGrowthSlope * (t.unit.matureGrowth - growth) + STREET.partsMarginSlope * (o.margin - STREET.partsReferenceMargin);
  return Math.max(5, st.evMultiple - st.valuation.mix + clamp(own, -STREET.partsMaxSpread, STREET.partsMaxSpread) + (t.unit.peers ?? 0));
}
/** How many steps the business for sale is from what you know. */
export const offerSteps = (s: Session, o: Pick<Offer, 'own'>): Steps => stepsTo(s.state, o.own);
export const marketCap = (s: Session) => s.state.street.price * s.state.sharesOutstanding;

/** A business trades at this share of what the Street would pay for it inside your company: it is smaller, and harder to sell. */
const ALONE = 0.82;
/** What a business goes on earning once rivals have pressed on its margins, as they do on yours. Buyers and sellers both price it in. */
const lasting = (revenue: number, margin: number) => revenue * (margin - PRESSURE_SETTLED);

/** The company for sale this quarter, if there is one. */
export function offerFor(s: Session): Offer | undefined {
  const due = dealCalendar(s.seed, lengthOf(s))[s.quarter];
  // Nobody brings a small company the biggest ones.
  const size = due === 'transform' && !open(s, 'deals') ? 'midSize' : due;
  if (!size) return undefined;
  const rng = new Rng(s.seed * 15013 + s.quarter * 2741 + 29);
  rng.next();
  const held = coreUnits(s.state);
  const total = held.reduce((a, u) => a + u.quarterlyRevenue, 0);
  let x = rng.next() * total;
  const u = held.find((h) => (x -= h.quarterlyRevenue) <= 0) ?? held[0]!;
  const kin = kinOf(u.id);
  // One from an industry you don't know, now and then. Kept apart from the other draws, so those stay as they were.
  const strange = size !== 'tuckIn' && open(s, 'deals') && uniformOf(`${s.seed}|elsewhere|${s.quarter}`) < ELSEWHERE_ODDS;
  const big = strange ? (size === 'transform' ? NEW_LARGE : NEW_MID).filter((t) => !s.state.units.some((x) => x.id === t.unit.id)) : (size === 'transform' ? LARGE : MID).filter((t) => t.kin === kin);
  const list: Maker[] = size === 'tuckIn' ? SMALL[kin]! : big.map((t) => [t.name, t.makes]);
  const used = new Set([...s.deals.flatMap((d) => (d.whole ? [d.whole.name] : [])), ...s.history.flatMap((h) => (h.offer ? [h.offer.name] : []))]);
  const fresh = list.filter(([n]) => !used.has(n));
  const from = fresh.length ? fresh : list;
  const [name, makes] = from[Math.floor(rng.next() * from.length)]!;
  const t = size === 'tuckIn' ? undefined : big.find((x) => x.name === name)!;
  // How much faster it grows than the unit it would join.
  const ahead = t ? t.unit.matureGrowth - unitDef(kin)!.matureGrowth : 0;
  // A shop down the road is a big step for a small company.
  const reach = 1 + smallness(s.state) * (size === 'tuckIn' ? 2.5 : size === 'midSize' ? 0.9 : 0);
  const share = reach * (size === 'tuckIn' ? lerp(0.005, 0.017, rng.next()) : size === 'midSize' ? lerp(0.03, 0.12, rng.next()) : lerp(0.17, 0.32, rng.next()));
  const far = t?.industry ? stepsTo(s.state, t.unit.id) : 0;
  const usual = t?.industry ? t.unit.grossMargin - t.unit.sgaRatio - t.unit.rdRatio - s.state.config.corporateCostRatio : unitMargin(s.state, u.id) - 0.015;
  const margin = round(clamp(usual + 0.03 * rng.normal(), 0.09, t?.industry ? 0.42 : 0.27), 0.005);
  const turns = t?.industry ? offerTurns(s, { unitId: u.id, own: t.unit.id, margin }) : unitTurns(s, u.id);
  const premium = clamp(0.36 + 0.15 * rng.normal(), 0.08, 0.75);
  const ebitda = (share * marketCap(s)) / (ALONE * turns * (1 + premium));
  const fine = grain(s.state);
  const step = (size === 'tuckIn' ? 5 : 50) * fine;
  const revenue = Math.max(20 * fine, round(ebitda / margin, step));
  const earns = revenue * margin;
  // Sellers ask a dealmaker for less.
  const asked = (1 + premium) * levers(s).ask - 1;
  const ask = Math.max(step, round(ALONE * turns * lasting(revenue, margin) * (1 + asked), step));
  // Costs that go away together: purchasing, plants, head office. As a share of its sales.
  const synergy = revenue * clamp(0.045 + 0.02 * rng.normal(), 0.005, 0.1);
  // The further from home, the less anyone here can tell what they are buying.
  const gap = earns * clamp(-0.05 + 0.09 * (1 + 0.4 * far) * rng.normal(), -0.3 - 0.06 * far, 0.15 + 0.08 * far);
  const buried = rng.next() < 0.35;
  const hidden = buried ? ask * lerp(0.05, 0.2, rng.next()) : 0;
  const offer: Offer = {
    quarter: s.quarter,
    ...(fine < 1 ? { fine } : {}),
    size,
    unitId: u.id,
    name,
    makes,
    revenue,
    margin,
    growth: round(t?.industry ? ahead + clamp(0.02 * rng.normal(), -0.04, 0.04) : clamp(0.02 * rng.normal() + ahead, -0.05, 0.05), 0.005),
    ask,
    premium: asked,
    rivalId: mainRival(s.rivals, kin, rng).id,
    ...(t ? { fit: t.fit, own: t.unit.id } : {}),
    ...(uniformOf(`${s.seed}|contest|${s.quarter}`) < CONTEST_ODDS[size] ? { contested: true as const } : {}),
    truth: { synergy, gap, hidden },
    bidRoll: rng.next(),
    voteRoll: rng.next(),
  };
  return rivalsAtTheTable(s, offer);
}

// ------------------------------------------------------------------ diligence

export type Span = [lo: number, hi: number];
const mid = (x: Span) => (x[0] + x[1]) / 2;

export interface Diligence {
  /** What the business is worth in your hands with nothing changed ($M). From the CFO. */
  alone: Span;
  /** Savings a year ($M), and what they are worth after paying for the integration. From the CFO. */
  savings: Span;
  savingsWorth: Span;
  /** Costs nobody mentioned ($M). From the General Counsel. */
  hidden: Span;
  /** The GC found something, rather than just not being sure. */
  found: boolean;
  /** Worst case to best case. */
  worth: Span;
}

const spanText = (x: Span) => (x[0] <= 0 ? `up to ${money(x[1])}` : money(x[0]) === money(x[1]) ? money(x[0]) : `${money(x[0])} to ${money(x[1])}`);
export { spanText };

/** The offer under a plan for it: kept apart it saves little, folded in it saves what the fit allows. */
export function asPlanned(o: Offer, own: boolean | undefined): Offer {
  const fit = o.fit ?? 1;
  if (own && o.own) return { ...o, truth: { ...o.truth, synergy: OWN_SAVINGS * o.truth.synergy } };
  return fit >= 1 ? o : { ...o, truth: { ...o.truth, synergy: fit * o.truth.synergy, gap: o.truth.gap - MISFIT_LOSS * (1 - fit) * o.revenue * o.margin } };
}
/** Why it can't be kept as a unit of its own, or null. */
export const ownNo = (s: Session, o: Offer): string | null => (!o.own ? 'Too small to stand on its own.' : s.state.units.some((u) => u.id === o.own) ? 'You have owned it before.' : noRoom(s.state));
/** The work of taking it on, by plan. */
export const loadOf = (s: Session, o: Offer, own?: boolean) => Math.round((own && o.own ? OWN_LOAD : 1) * wholeLoad(s, o.size === 'tuckIn', o.revenue));

/** What your CFO and General Counsel make of it. A stronger one is closer to the truth, with a narrower range. */
export function diligence(s: Session, offer: Offer, own?: boolean): Diligence {
  const o = asPlanned(offer, own);
  const cfo = seat(s, 'cfo');
  const gc = seat(s, 'gc');
  const turns = offerTurns(s, o);
  const z = (m: string, id: string) => clamp(normalOf(`${s.seed}|deal|${o.quarter}|${id}|${m}`), -1.8, 1.8);
  const step = (o.size === 'tuckIn' ? 5 : 10) * (o.fine ?? 1);
  const lean = (hasTrait(cfo, 'empireBuilder') || hasTrait(cfo, 'visionary') ? 0.05 : 0) - (hasTrait(cfo, 'riskAverse') ? 0.05 : 0);
  // Nobody here has run one: every guess about a new industry is wider.
  const far = offerSteps(s, o);
  const k = skillOf(cfo) * (1 + 0.3 * far);
  const range = (truth: number, sd: number, noise: number, tick: number): Span => {
    const c = truth * (1 + sd * noise);
    const half = 1.3 * sd * Math.abs(truth);
    const lo = Math.max(0, round(c - half, tick));
    return [lo, Math.max(lo + tick, round(c + half, tick))];
  };
  const alone = range(turns * (lasting(o.revenue, o.margin) + o.truth.gap) * (1 + lean), 0.02 + 0.2 * k, z('alone', cfo.id), step);
  const savings = range(o.truth.synergy, 0.08 + 0.75 * k, z('savings', cfo.id), (o.size === 'tuckIn' || (o.own && o.size === 'midSize') ? 1 : 5) * (o.fine ?? 1));
  const savingsWorth: Span = [round(savings[0] * (turns - 1), step), round(savings[1] * (turns - 1), step)];
  const g = skillOf(gc);
  const sharp = clamp(1 - g, 0, 1);
  const found = o.truth.hidden > 0 && uniformOf(`${s.seed}|deal|${o.quarter}|${gc.id}|hidden`) < 0.15 + 0.8 * sharp;
  const hidden: Span = found ? range(o.truth.hidden, 0.1 + 0.4 * g, z('hidden', gc.id), step) : [0, Math.max(step, round(o.ask * clamp(0.02 + 0.25 * g, 0.03, 0.2), step))];
  return { alone, savings, savingsWorth, hidden, found, worth: [alone[0] + savingsWorth[0] - hidden[1], alone[1] + savingsWorth[1] - hidden[0]] };
}

/** Odds that the price turns out too high, on what the execs know: an even spread over the range they give. */
export function overpayOdds(d: Diligence, price: number): number {
  // Three independent unknowns, so the middle of the range is likelier than its ends.
  const m = mid(d.worth);
  const sd = (d.worth[1] - d.worth[0]) / 3.6;
  const x = (price - m) / Math.max(1, sd);
  return clamp(1 / (1 + Math.exp(-1.7 * x)), 0.03, 0.97);
}

// ------------------------------------------------------------------ price and payment

export const priceOf = (o: Offer, bid: BidId) => round(o.ask * BIDS[bid].factor, (o.size === 'tuckIn' ? 5 : 10) * (o.fine ?? 1));

/** Odds the seller takes the bid. Waiting for part of the money makes them less keen. */
export const bidOdds = (p: DealPick, o?: Pick<Offer, 'contested'>) => clamp(BIDS[p.bid].odds - 0.3 * p.earnout - (o?.contested ? CONTEST[p.bid] : 0), 0.05, 0.97);

/** Odds that holders and the board approve a deal this big: they follow a chief executive they trust, and dislike a lot of new stock. */
export function voteOdds(s: Session, o: Offer, p: DealPick): number | null {
  const far = offerSteps(s, o);
  // Your board decides on a smaller one only when it takes you a long way from home.
  if (o.size !== 'transform') {
    if (far < 2) return null;
    const trust = s.board ? (s.board.confidence - 55) / 100 : s.state.street.credibility - 0.55;
    return clamp(0.86 + 0.8 * trust - 0.35 * (overpayOdds(diligence(s, o, p.own), priceOf(o, p.bid)) - 0.5) - 0.05 * (far - 2), 0.1, 0.97);
  }
  const over = overpayOdds(diligence(s, o, p.own), priceOf(o, p.bid));
  return clamp(0.5 + 0.75 * (s.state.street.credibility - 0.5) - 0.25 * p.stock - 0.3 * (over - 0.5) - 0.04 * far, 0.1, 0.95);
}

/** The discount new shares go out at: small when the Street trusts you and the stock is strong, bigger when it doesn't or it is weak. */
export const stockDiscount = (s: Session) => clamp(0.03 + 0.12 * (0.65 - s.state.street.credibility) + stockCurrency(momentum(s)), 0.01, 0.1);

/** Cash you can put into a deal: what operations don't need. */
export const cashForDeal = (s: Session) => Math.max(0, s.state.balance.cash - minOperatingCash(s.state));
const floorStep = (x: number) => Math.floor(x / PAY_STEP + 1e-6) * PAY_STEP;
const tidy = (x: number) => Math.round(x * 100) / 100;

export interface PayLimits {
  cash: number;
  /** At least this much stock, so that debt stays inside what lenders allow. */
  minStock: number;
  earnout: number;
}
export function payLimits(s: Session, o: Offer, p: DealPick): PayLimits {
  const price = priceOf(o, p.bid);
  const cash = tidy(Math.min(1, floorStep(cashForDeal(s) / price)));
  const ebitda = ttmEbitda(s.state) + o.revenue * o.margin;
  // Net debt with the deal, before any stock: cash spent counts like debt.
  const room = DEBT_LIMIT * ebitda - netDebt(s.state);
  const minStock = tidy(clamp(Math.ceil((1 - p.earnout - room / price) / PAY_STEP - 1e-6) * PAY_STEP, 0, 1));
  return { cash, minStock, earnout: o.size === 'tuckIn' ? EARNOUT_MAX : 0 };
}

/** A payment inside the limits: cash gives way first. */
export function fitPick(s: Session, o: Offer, p: DealPick): DealPick {
  const l = payLimits(s, o, p);
  const earnout = tidy(clamp(p.earnout, 0, l.earnout));
  const stock = tidy(clamp(p.stock, l.minStock, 1 - earnout));
  const cash = tidy(clamp(p.cash, 0, Math.min(l.cash, 1 - earnout - stock)));
  return { bid: p.bid, cash, stock, earnout, ...(p.own && !ownNo(s, o) ? { own: true } : {}) };
}
export const debtPart = (p: DealPick) => tidy(Math.max(0, 1 - p.cash - p.stock - p.earnout));

/** The most net debt / EBITDA you told the Street you would have at your Investor Day, while that stands. */
export const debtTarget = (s: Session) => s.day.now?.targets.find((t) => t.metric === 'leverage')?.goal;
/** Net debt / EBITDA the CFO won't go past with a deal. */
const CFO_LINE = 2.6;
/** The CFO's proposal: cash first, then debt while the rating holds, and stock for the rest. */
export function cfoPick(s: Session, o: Offer, bid: BidId = 'ask'): DealPick {
  const price = priceOf(o, bid);
  const cash = tidy(Math.min(1, floorStep(cashForDeal(s) / price)));
  // A debt target you gave the Street holds the line, with some room to pay down before it is judged.
  const told = debtTarget(s);
  const room = Math.min(CFO_LINE, told === undefined ? Infinity : told + 0.4) * (ttmEbitda(s.state) + o.revenue * o.margin) - netDebt(s.state);
  const stock = tidy(clamp(Math.ceil((1 - room / price) / PAY_STEP - 1e-6) * PAY_STEP, 0, 1));
  return fitPick(s, o, { bid, cash: Math.min(cash, 1 - stock), stock, earnout: 0 });
}

/** Loans for a tuck-in, and for everything at a company the bond market doesn't know; a bond for anything bigger. */
export const debtKind = (s: Session, o: Offer): 'loan' | 'bond' => (o.size === 'tuckIn' || !open(s, 'bonds') ? 'loan' : 'bond');

/** The deal as the books take it, without its delayed parts. */
export function dealOrder(s: Session, o: Offer, p: DealPick): DealOrder {
  const price = priceOf(o, p.bid);
  const debt = price * debtPart(p);
  const stock = price * p.stock;
  const t = p.own && o.own ? TARGET_BY_ID[o.own] : undefined;
  // Kept apart, its own description already says how fast such a business grows.
  const usual = t ? t.unit.matureGrowth - unitDef(t.kin)!.matureGrowth : 0;
  const order: DealOrder = { unitId: t ? t.unit.id : o.unitId, name: o.name, ...(t ? { unit: withFate(t.unit, s.seed, t.industry ? offerSteps(s, o) : 0, s.quarter) } : {}), annualRevenue: o.revenue, margin: o.margin, growth: o.growth - usual, cash: price * p.cash, debt, stock, shares: stock / (s.state.street.price * (1 - stockDiscount(s))) };
  if (debtKind(s, o) === 'bond' && debt > 0) order.bond = { rate: debtRate(s, o, order), quarters: 40 };
  return order;
}
/** The rate on the new debt, on the company with the deal in it. */
function debtRate(s: Session, o: Offer, order: DealOrder): number {
  const { bond: _bond, ...plain } = order;
  const after = transact(s.state, { deals: [plain] }, ENGINE).state;
  return debtKind(s, o) === 'bond' ? bondRate(after, ENGINE) : loanRate(after, ENGINE);
}

/** How the announcement is taken, beyond the arithmetic (BENCHMARKS.md, "Deals"): holders like cash, and read stock as a sign you think it is dear. */
export function financingMood(s: Session, o: Offer, p: DealPick): number {
  const w = Math.min(1, priceOf(o, p.bid) / marketCap(s) / 0.1);
  const doubt = clamp(1.2 - s.state.street.credibility, 0.2, 1);
  return w * (0.005 * p.cash + 0.001 * debtPart(p) - (0.012 + 0.025 * doubt) * p.stock);
}

// ------------------------------------------------------------------ doing the deal

/** What a deal remembers after it closes, for the savings, the surprises and the test of its price. */
export interface Whole {
  name: string;
  size: DealSize;
  /** All in, the earnout as promised. */
  price: number;
  ebitda: number;
  /** Savings a year the CFO announced, and what is really there. */
  announced: number;
  synergy: number;
  gap: number;
  hidden: number;
  /** EV / EBITDA of its unit when bought. */
  turns: number;
  /** Savings a year in place so far. */
  got: number;
  /** Kept as a unit of its own. */
  own?: true;
}

export type DealOutcome = 'won' | 'lost' | 'votedDown';
export function dealOutcome(s: Session, o: Offer, p: DealPick): DealOutcome {
  if (s.dealTold) return s.dealTold;
  if (o.bidRoll >= bidOdds(p, o)) return 'lost';
  const vote = voteOdds(s, o, p);
  return vote !== null && o.voteRoll >= vote ? 'votedDown' : 'won';
}

/** This quarter's deal, if you bid: closes at once, or falls through. */
export function applyDeal(fx: Fx): void {
  const s = fx.s;
  const o = s.offer;
  if (!o || o.quarter !== s.quarter) return;
  const p = s.dealPick;
  const lose = () => {
    // Somebody else gets the small ones.
    if (o.seller) return;
    if (o.contested || (o.size === 'tuckIn' && o.voteRoll < 0.6)) fx.rivals.push({ rivalId: o.rivalId, unitId: kinOf(o.unitId), acquisition: { price: o.ask, annualRevenue: o.revenue }, move: 'acquired' });
  };
  if (!p) return fx.preview ? undefined : lose();
  const price = priceOf(o, p.bid);
  const outcome = fx.preview ? 'won' : dealOutcome(s, o, p);
  if (outcome !== 'won') {
    dealCharge(fx, 'deal', FEES_LOST * price);
    if (outcome === 'votedDown' && o.size !== 'transform') {
      // Settled behind closed doors: only the fees are lost.
    } else if (outcome === 'votedDown') {
      add(fx, 'credibility', -0.02);
      fx.trust.push({ name: `Holders voted down ${o.name}`, v: -0.02 });
    } else lose();
    return;
  }
  if (o.seller) fx.rivals.push({ rivalId: o.seller, unitId: kinOf(o.unitId), sold: { price, annualRevenue: o.revenue }, move: 'sold' });
  const e = (fx.d.extras ??= {});
  const order = dealOrder(s, o, p);
  (e.deals ??= []).push(order);
  e.reaction = { ...e.reaction, financing: (e.reaction?.financing ?? 0) + financingMood(s, o, p) };
  const planned = asPlanned(o, p.own);
  const unitId = order.unitId;
  const announced = mid(diligence(s, o, p.own).savings);
  const deferred = price * p.earnout * EARNOUT_UPLIFT;
  const load = loadOf(s, o, p.own);
  fx.deals.push({
    quarter: s.quarter,
    unitId,
    price,
    revenue: o.revenue,
    load,
    whole: { name: o.name, size: o.size, price: price * (1 - p.earnout) + deferred, ebitda: o.revenue * o.margin, announced, synergy: planned.truth.synergy, gap: planned.truth.gap, hidden: o.truth.hidden, turns: offerTurns(s, o), got: 0, ...(order.unit ? { own: true as const } : {}) },
  });
  dealCharge(fx, 'deal', FEES * price);
  if (o.size !== 'tuckIn') morale(fx, (o.size === 'transform' ? -3 : -1) * (order.unit ? 0.5 : 1));
  const over = overBy(loadAt([...s.deals, ...fx.deals], s.quarter), capacity(s));
  later(fx, 'integration', 2, troubleOdds(over, order.unit ? 0.12 : (o.size === 'tuckIn' ? 0.1 : 0.25) + MISFIT_TROUBLE * (1 - (o.fit ?? 1))), { unitId });
  if (o.truth.hidden > 0) later(fx, 'hiddenCost', 3, 1, { unitId, data: o.truth.hidden });
  if (deferred > 0) later(fx, 'earnoutDue', EARNOUT_DELAY, 1, { unitId, data: deferred });
  later(fx, 'priceTest', TEST_DELAY, 1, { unitId, data: s.quarter });
}

/** Deals still being folded in: the savings arrive (less when the team is over its load), what was oversold shows, and the work costs money. */
export function digestDeals(fx: Fx): void {
  const s = fx.s;
  const all = [...s.deals, ...fx.deals];
  const over = overBy(loadAt(all, s.quarter), capacity(s));
  let promised = 0;
  all.forEach((d, i) => {
    const w = d.whole;
    if (!w) return;
    const k = s.quarter - d.quarter;
    const u = s.state.units.find((x) => x.id === d.unitId);
    // A unit bought this very quarter isn't on the list yet.
    if (!u || u.gone) {
      if (!u && w.own) {
        dealCharge(fx, 'integration', w.announced / COST_QUARTERS);
        promised += w.announced;
      }
      return;
    }
    if (k < COST_QUARTERS) dealCharge(fx, 'integration', w.announced / COST_QUARTERS);
    if (k >= 1 && k <= SYNERGY_QUARTERS) {
      const step = (w.synergy / SYNERGY_QUARTERS) * (1 - synergyShortfall(over));
      shock(fx, d.unitId, 'marginGain', (step + w.gap / SYNERGY_QUARTERS) / Math.max(1, 4 * u.volume));
      if (i < s.deals.length) fx.savings[i] = step;
    }
    promised += w.announced * clamp(1 - k / SYNERGY_QUARTERS, 0, 1);
  });
  if (promised > 0) (fx.d.extras ??= {}).promised = promised;
}

/** What the business turned out to be worth, a year or so on: as it runs, at a mix of the price of such businesses then and now. */
export function turnedOut(s: Session, w: Whole, unitId: string): number {
  const turns = (w.turns + Math.min(w.turns, unitTurns(s, unitId))) / 2;
  const savings = Math.min(w.synergy, (w.got * SYNERGY_QUARTERS) / Math.max(1, TEST_DELAY - 1));
  return Math.max(0, turns * (w.ebitda + w.gap) + (turns - 1) * savings - w.hidden);
}
/** Goodwill to write off on a deal, or 0. */
export function writeDown(s: Session, quarter: number): number {
  const d = s.deals.find((x) => x.whole && x.quarter === quarter);
  if (!d) return 0;
  const w = d.whole!;
  const excess = w.price - turnedOut(s, w, d.unitId);
  return excess > WRITE_DOWN_LINE * w.price ? round(Math.min(excess, 0.7 * w.price, s.state.balance.goodwill), 5 * grain(s.state)) : 0;
}

// ------------------------------------------------------------------ setting it

export const dealOpen = (s: Session) => s.phase === 'briefing' && !!s.offer && s.offer.quarter === s.quarter;
export function setDealPick(s: Session, p: DealPick | undefined): Session {
  if (!dealOpen(s)) return s;
  const { dealPick: _was, ...rest } = s;
  return p ? { ...rest, dealPick: fitPick(s, s.offer!, p), dealSeen: true } : { ...rest, dealSeen: true };
}

export interface DealRead {
  price: number;
  /** Price over the EBITDA the seller shows. */
  turns: number;
  order: DealOrder;
  rate: number | null;
  leverage: { before: number; after: number };
  rating: { before: string; after: string };
  /** New shares as a share of today's. */
  dilution: number;
  /** What the announcement does to the stock (log): the business at this price, and how it is paid for. */
  street: { deal: number; financing: number };
  /** Adjusted EPS over the next four quarters and in year 3, against not buying ($ a share). */
  eps4: number;
  epsY3: number;
  overpay: number;
  odds: number;
  vote: number | null;
  load: number;
}

/** Everything the deal screen shows about one bid and one way of paying. Runs the engine: what it says is what happens, luck aside. */
export function dealRead(s: Session, o: Offer, p: DealPick): DealRead {
  const price = priceOf(o, p.bid);
  const order = dealOrder(s, o, p);
  const on: Session = { ...s, offer: seen(s, o, p.own), dealPick: p };
  const off: Session = { ...s, dealPick: undefined };
  const { decisions } = resolveCards(on, s.cards, true);
  const rec = playQuarter(s.state, decisions, zeroShocks(s.state.units.length), ENGINE, STREET).record;
  const x = splitPrice(rec, STREET);
  const a = forecast(on, s.cards);
  const b = forecast(off, s.cards);
  const now = netDebt(s.state) / Math.max(1, ttmEbitda(s.state));
  const st = transact(s.state, { deals: [order] }, ENGINE).state;
  const after = netDebt(st) / Math.max(1, ttmEbitda(st));
  return {
    price,
    turns: price / (o.revenue * o.margin),
    order,
    rate: order.debt > 0 ? debtRate(s, o, order) : null,
    leverage: { before: now, after },
    rating: { before: creditRating(now), after: creditRating(after) },
    dilution: order.shares / s.state.sharesOutstanding,
    street: { deal: x.details.deal[0]![1], financing: x.causes.financing },
    eps4: a.eps4 - b.eps4,
    epsY3: a.epsY3 - b.epsY3,
    overpay: overpayOdds(diligence(s, o, p.own), price),
    odds: bidOdds(p, o),
    vote: voteOdds(s, o, p),
    load: loadOf(s, o, p.own),
  };
}

/** The offer as your execs see it: their middle guess in place of the truth. For forecasts a player can read. */
function seen(s: Session, o: Offer, own?: boolean): Offer {
  const d = diligence(s, o, own);
  // What the plan for it changes is in their guess already: `seen` is read through `asPlanned` again when it is applied.
  const back = own && o.own ? OWN_SAVINGS : (o.fit ?? 1);
  const loss = own && o.own ? 0 : MISFIT_LOSS * (1 - (o.fit ?? 1)) * o.revenue * o.margin;
  return { ...o, truth: { synergy: mid(d.savings) / back, gap: mid(d.alone) / offerTurns(s, o) - o.revenue * o.margin + loss, hidden: d.found ? mid(d.hidden) : 0 } };
}

// ------------------------------------------------------------------ words

/** The Street on the business and its price: "Good business, high price." */
export function assetWords(o: Offer, r: Pick<DealRead, 'street'>, cap: number): string {
  const good = o.growth >= 0.01 ? 'Growing business' : o.growth <= -0.01 ? 'Slow business' : 'Solid business';
  const rel = r.street.deal / Math.max(0.001, o.ask / cap);
  return `${good}, ${rel > 0.02 ? 'and it looks cheap to people who haven’t seen your team’s numbers' : rel > -0.02 ? 'and the price looks fair to people who haven’t seen your team’s numbers' : rel > -0.12 ? 'but a bit dear' : 'but far too dear'}`;
}
/** The Street on the payment: "Adds to EPS, but levered." */
export function paymentWords(r: DealRead): string {
  const eps = r.eps4 > halfCent() ? 'Adds to EPS' : r.eps4 < -halfCent() ? r.epsY3 < -halfCent() ? 'Cuts EPS' : 'Cuts EPS at first' : 'No change to EPS';
  const parts: string[] = [];
  if (r.rating.after !== r.rating.before) parts.push(`rating falls to ${r.rating.after}`);
  else if (r.leverage.after > 2.5) parts.push(`debt is high at ${multiple(r.leverage.after)}`);
  if (r.dilution > 0.005) parts.push(`${pct(r.dilution, 1)} more shares`);
  return parts.length ? r.eps4 < -halfCent() ? `${eps}: ${parts.join(' and ')}` : `${eps}, but ${parts.join(' and ')}` : `${eps}, on a sound balance sheet`;
}

/** What each exec says about this deal, in a line. */
export function dealVoices(s: Session, o: Offer, r: DealRead, own?: boolean): { who: 'cfo' | 'coo' | 'gc'; text: string }[] {
  const d = diligence(s, o, own);
  const over = overBy(loadAt([...s.deals, { quarter: s.quarter, unitId: '', price: 0, revenue: 0, load: r.load }], s.quarter), capacity(s));
  const unit = unitShort(o.unitId);
  const cfo =
    r.overpay < 0.35
      ? `At ${money(r.price)} I like it. Even my cautious numbers get close to the price.`
      : r.overpay < 0.6
        ? `At ${money(r.price)} it’s a coin toss. We need the savings to come through.`
        : `At ${money(r.price)} we’d be paying for more than I can find. I’d bid less or walk.`;
  const coo =
    over > 0.05
      ? `My people are full. Add this now and we lose savings on everything we’re folding in.`
      : own
        ? industryOf(o.own)
          ? `None of us has ever run one. Keep their people, or we’ll be guessing.`
          : `Leave it alone and it mostly runs itself. But it’s one more unit to watch${extraUnits(s.state) + 1 > 0 && s.state.units.filter((u) => !u.gone).length >= EASY_UNITS ? ', and we already run as many as we easily can' : ''}.`
        : (o.fit ?? 1) < 0.65
          ? `It isn’t our business. Push it into ${unit} and we’ll lose customers and good people.`
          : r.load > 70
            ? `We can take it on, but it’s the only one for a year.`
            : `Easy to fold into ${unit}. We know this business.`;
  const gc = d.found
    ? `We found something: ${spanText(d.hidden)} of old claims and cleanup that they didn’t mention.`
    : d.hidden[1] > 0.1 * o.ask
      ? `Nothing yet, but I haven’t seen enough of their files to promise it’s clean.`
      : `Their files look clean to me.`;
  return [{ who: 'cfo', text: cfo }, { who: 'coo', text: coo }, { who: 'gc', text: gc }];
}

/** A decided deal in a line, for the briefing and "Your decisions at work". */
export const fitWord = (fit = 1) => (fit >= 0.95 ? 'Close fit' : fit >= 0.65 ? 'Partial fit' : 'Poor fit');
export function pickText(o: Offer, p: DealPick): string {
  const parts = [p.cash > 0 ? `${pct(p.cash)} cash` : '', debtPart(p) > 0 ? `${pct(debtPart(p))} debt` : '', p.stock > 0 ? `${pct(p.stock)} stock` : '', p.earnout > 0 ? `${pct(p.earnout)} earnout` : ''].filter(Boolean);
  return `${money(priceOf(o, p.bid))}: ${parts.join(', ')}${p.own ? ', kept as its own unit' : ''}`;
}
export const stillDigesting = (s: Session) => s.deals.filter((d) => d.whole && s.quarter - d.quarter < LOAD_QUARTERS);
