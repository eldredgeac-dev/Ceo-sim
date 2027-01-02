/**
 * Activist campaigns and takeover bids (design doc §10): who comes, what they want, how the holders vote and
 * how it ends. One at a time. Each quarter it is active it puts one card in the situation slot
 * (campaigncards.ts); the results then move it on.
 *
 * Like the board, a campaign only watches the business: it moves on when a quarter closes with a board in
 * the room, so replays leave it out. What an answer does to the business is on the card itself, with the
 * figures it was dealt with, so a replay repeats it exactly.
 */
import { grain, open } from './size';
import { BID, BOARD, FIRMS, FUNDS, ODDS, SEATS, SEAT_QUARTERS, STYLES, VOTE, type Style } from '../data/campaigns';
import { clamp, mean, netDebt, ttmEbitda } from '../engine/metrics';
import { heldUnits } from '../engine/portfolio';
import { fairValuePerShare } from '../engine/street';
import type { BoardNote } from './board';
import { hashOf, normalOf, uniformOf } from './execs';
import { DRAWS, exposure, hiddenUnit, marginGap, stockGap } from './exposure';
import { exitTerms } from './exits';
import { dollars, money, pct } from './format';
import { marginOf, shortfall } from './industry';
import { lengthOf } from './length';
import { rivalMean, rivalSpec } from './rivals';
import { STREET, type CardState, type Session } from './session';
import { spareCashOf } from './treasury';
import { shortOf } from './units';
import { valuationView } from './valuation';

// ------------------------------------------------------------------ what a campaign is

export type Side = 'activist' | 'bid';
/** An activist arrives, presses, waits on a promise or goes to a vote; a buyer offers, makes a last offer or goes to a vote. */
export type Step = 'arrive' | 'press' | 'watch' | 'vote' | 'offer' | 'final';

/** What the fund wants, in your numbers. */
export interface Ask {
  style: Style;
  /** How right they are, 0 to 1, on your numbers the day they came. */
  merit: number;
  unitId?: string;
  /** Buyback, $M: all of it, and the part you could offer. Break-up: what the unit should fetch, and what is left after tax. */
  full: number;
  part: number;
  /** Cost cuts: $M a year saved by each. Research: $M a year added by each. */
  gain?: number;
  gainPart?: number;
  /** The figure they lead with, in words. */
  because: string;
}

/** A price for the whole company. */
export interface Offer {
  /** $ a share now, and when they first came. */
  price: number;
  first: number;
  /** The most they can pay. Hidden. */
  most: number;
  /** What a share was worth on the Street's own numbers, and what it traded at, the day they came. */
  worth: number;
  before: number;
  raised?: true;
  /** Somebody friendlier than the first bidder. */
  friend?: true;
  looked?: true;
}

export interface Block {
  id: string;
  label: string;
  share: number;
  /** The share of them against you, 0 to 1. */
  against: number;
  why: string;
}

/** A promise you made to a fund, checked against results. */
export interface Pledge {
  style: Style;
  full: boolean;
  /** Quarters it is measured over. */
  from: number;
  until: number;
  aim: number;
  text: string;
  unitId?: string;
}

export interface CampEvent {
  quarter: number;
  side: Side;
  who: string;
  title: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
  vote?: { against: number; blocks: Block[] };
  /** It is over. */
  end?: CampEnd;
}
export type CampEnd = 'settled' | 'kept' | 'won' | 'lost' | 'moot' | 'refused' | 'left' | 'sold' | 'forced';

export interface Campaign {
  id: string;
  side: Side;
  /** A fund's style, a buyout firm or a rival's id. */
  who: string;
  since: number;
  step: Step;
  /** Their stake, as a share of the company. */
  stake: number;
  ask?: Ask;
  offer?: Offer;
  /** Leaning points your answers have added (+ is against you). */
  sway: number;
  pledge?: Pledge;
  /** You broke a promise to them. */
  broke?: true;
  log: CampEvent[];
}

/** The campaign as the card was dealt: everything its effects need. */
export interface CampCard {
  id: string;
  side: Side;
  who: string;
  step: Step;
  since: number;
  stake: number;
  ask?: Ask;
  offer?: Offer;
  broke?: true;
  /** The company's price a share and value when dealt. */
  price: number;
  cap: number;
  /** Money borrowed for the buyback they want: the rest comes from spare cash. */
  spare?: number;
  /** The odds you would lose a vote on these numbers, and the count behind them. */
  lose: number;
  against: number;
  blocks: Block[];
  /** Odds they take the part you offer. */
  takes?: number;
}

export interface CampPast {
  id: string;
  side: Side;
  who: string;
  since: number;
  until: number;
  end: CampEnd;
  answers: string[];
  seats?: number;
}

/** The company was sold. */
export interface Sale {
  quarter: number;
  buyer: string;
  price: number;
  /** The stock when the quarter closed. */
  close: number;
  willing: boolean;
}

/** A price you turned down, until holders have judged it. */
export interface Refusal {
  quarter: number;
  who: string;
  price: number;
  /** A good price on the day: this one will be held against you. */
  good: boolean;
  judged?: true;
}

export const nameOf = (who: string): string => FUNDS[who as Style]?.name ?? FIRMS[who]?.name ?? rivalSpec(who).name;
export const shortNameOf = (who: string): string => FUNDS[who as Style]?.short ?? FIRMS[who]?.short ?? rivalSpec(who).short;
export const isRivalBuyer = (who: string) => !(who in FUNDS) && !(who in FIRMS);

const r5 = (x: number, step = 5) => Math.max(step, Math.round(x / step) * step);
const quarters = (x: number) => Math.round(4 * x) / 4;
/** Prices a share are quoted to the quarter dollar. */
const quote = (x: number) => Math.max(0.25, quarters(x));

export const worthOf = (s: Session): number => Math.max(s.state.street.price, fairValuePerShare(s.state.street.valuation, STREET).perShare);
const capOf = (s: Session) => s.state.street.price * s.state.sharesOutstanding;
const leverage = (s: Session) => (ttmEbitda(s.state) > 0 ? netDebt(s.state) / ttmEbitda(s.state) : 9);

// ------------------------------------------------------------------ what they ask for

const annual = (s: Session) => 4 * s.state.units.reduce((a, u) => a + (u.gone ? 0 : u.quarterlyRevenue), 0);
/** Research against what these units normally spend, budgets and postures included: 1 is normal. */
const researchLevel = (s: Session) => {
  const units = heldUnits(s.state);
  const w = (id: string) => (s.policy.rd[id] ?? 1) * (s.book[id]?.posture === 'harvest' ? 0.7 : s.book[id]?.posture === 'invest' ? 1.2 : 1);
  const all = units.reduce((a, u) => a + u.quarterlyRevenue, 0);
  return units.reduce((a, u) => a + w(u.id) * u.quarterlyRevenue, 0) / Math.max(1, all);
};
const researchSpend = (s: Session) => s.state.trailing.slice(-4).reduce((a, t) => a + t.point.rd, 0);

/** The demand a fund of this style makes of this company, or null when it has no case. */
export function askOf(s: Session, style: Style): Ask | null {
  const cap = capOf(s);
  const cheap = worthOf(s) / s.state.street.price - 1;
  const v = valuationView(s);
  const discount = v ? 1 - v.raw.pe / v.raw.fair : 0;
  const m = marginGap(s);
  if (style === 'buyback') {
    const spare = spareCashOf(s.state);
    const room = Math.max(0, 2.3 * ttmEbitda(s.state) - netDebt(s.state));
    const full = Math.floor(Math.min(0.06 * cap, room + spare) / (25 * grain(s.state))) * 25 * grain(s.state);
    if (full < 50) return null;
    const merit = clamp(0.5 + 1.2 * discount + 2 * cheap - 0.2 * (leverage(s) - 1.2), 0.05, 0.95);
    return { style, merit, full, part: r5(0.4 * full, 25), because: v?.means ? `You trade at ${v.you.pe!.toFixed(1)} times earnings and owe ${Math.max(0, leverage(s)).toFixed(1)} times EBITDA. They say you can afford to buy stock while it is cheap.` : `You owe ${Math.max(0, leverage(s)).toFixed(1)} times EBITDA. They say you can afford it.` };
  }
  if (style === 'cost') {
    const fat = heldUnits(s.state).reduce((a, u) => a + Math.max(0, u.sgaRatio - s.state.config.units.find((c) => c.id === u.id)!.sgaFloor) * 4 * u.quarterlyRevenue, 0);
    if (fat < 0.012 * annual(s)) return null;
    const merit = clamp(0.5 - 6 * m.gap + 4 * (fat / annual(s) - 0.05), 0.05, 0.95);
    return { style, merit, full: 0.25, part: 0.1, gain: r5(0.25 * fat), gainPart: r5(0.1 * fat), because: `Your margin is ${pct(m.you, 1)}. Your rivals’ is ${pct(m.them, 1)}.` };
  }
  if (style === 'breakup') {
    const u = hiddenUnit(s);
    if (!u) return null;
    const t = exitTerms(s, u.unitId);
    const fetch = (t.price[0] + t.price[1]) / 2;
    if (t.net <= 0) return null;
    const merit = clamp(0.5 + 1.5 * (t.net / t.value - 0.97) + (2 * u.more) / cap - 0.05, 0.05, 0.95);
    return { style, merit, unitId: u.unitId, full: r5(fetch, 50), part: r5(t.net, 50), because: `They think a buyer would pay ${money(r5(t.price[0], 50))} to ${money(r5(t.price[1], 50))} for ${shortOf(u.unitId)}.` };
  }
  if (style === 'ceo') {
    const gap = stockGap(s);
    const added = (s.added ?? []).slice(-4).reduce((a, x) => a + x, 0);
    return { style, merit: clamp(0.4 - 1.5 * gap - 4 * added, 0.05, 0.95), full: SEATS.ceo, part: 1, because: gap < -0.005 ? `Your holders have trailed your rivals’ by ${Math.round(-100 * gap)} points a year.` : `Your holders are ${Math.round(100 * gap)} points a year ahead of your rivals’. They say somebody else would get more.` };
  }
  const level = researchLevel(s);
  const slow = v ? v.rivalGrowth - v.you.growth : 0;
  const rd = researchSpend(s);
  return { style, merit: clamp(0.5 + 0.9 * (1 - level) + 4 * slow, 0.05, 0.95), full: 1.25, part: 1.1, gain: r5(0.25 * rd), gainPart: r5(0.1 * rd), because: `You spend ${pct(rd / Math.max(1, annual(s)), 1)} of sales on research${slow > 0.005 ? ', and the Street expects less growth from you than from your rivals' : ''}.` };
}

// ------------------------------------------------------------------ the vote

const misses = (s: Session) => s.records.slice(-4).filter((r) => r.surprise < -0.01).length;
const beats = (s: Session) => s.records.slice(-4).filter((r) => r.surprise > 0.01).length;

/** Promises kept and broken, to earlier funds and to investors at large. */
export function promises(s: Session): { kept: number; broken: number } {
  const past = s.campLog ?? [];
  const day = s.day.results.slice(-1).flatMap((r) => r.targets);
  const guide = s.guideResults.slice(-2);
  return {
    kept: past.filter((c) => c.end === 'kept').length + day.filter((t) => t.hit).length + guide.filter((g) => g.hit >= 0).length,
    broken: (s.camp?.broke ? 2 : 0) + day.filter((t) => !t.hit).length + guide.filter((g) => g.hit < 0).length,
  };
}

/** How the holders would vote today. For an activist's vote the question is them or you; for a bid, sell or not. */
export function countVotes(s: Session, c: Campaign | CampCard, sway: number): { against: number; blocks: Block[] } {
  const gap = clamp(stockGap(s), -0.25, 0.25);
  const conf = s.board?.confidence ?? 55;
  const p = promises(s);
  const kept = 6 * (0.6 - s.state.street.credibility) * 2 + 3 * p.broken - 1.5 * p.kept;
  const o = c.offer;
  // A bid is judged on its price against what holders have now.
  const price = o ? 90 * (o.price / Math.max(o.worth, s.state.street.price) - 1.14) : 0;
  const blocks = VOTE.blocks.map((b): Block => {
    const parts = {
      stock: (o ? 0.6 : 1) * -b.lag * gap,
      results: b.results * (3 * misses(s) - 1.2 * beats(s)),
      board: -b.board * (conf - 58),
      merit: c.ask ? b.merit * (c.ask.merit - 0.5) : 0,
      trust: b.trust * kept,
      price: price * (b.id === 'own' ? 0.5 : b.id === 'fast' ? 1.4 : 1),
    };
    const pull = c.ask ? FUNDS[c.ask.style].pull : 0;
    const lean = b.base + pull + Object.values(parts).reduce((a, x) => a + x, 0) + sway;
    const against = 1 / (1 + Math.exp(-lean / VOTE.scale));
    // The reason they would give: whatever pushes them hardest the way they lean, and in a close one what holds them back.
    const dir = against >= 0.5 ? 1 : -1;
    const push = (d: number) => Object.entries(parts).map(([k, x]) => ({ k: k as keyof typeof parts, x: d * x })).sort((a, z) => z.x - a.x)[0]!;
    const [top, back] = [push(dir), push(-dir)];
    const why = top.x > 1.5 ? WHY[top.k](dir > 0, s, stockGap(s), c) : LEAN[b.id]![dir > 0 ? 1 : 0];
    const but = against > 0.36 && against < 0.64 ? (back.x > 1.5 ? WHY[back.k](dir < 0, s, stockGap(s), c) : dir < 0 && sway > 3 ? (c.offer ? 'They dislike that you refused a good price' : c.broke ? 'You broke your word' : 'They dislike how you answered') : '') : '';
    return { id: b.id, label: b.label, share: b.share, against, why: but ? `${why}. But ${/^(Your?|They|Too)/.test(but) ? but[0]!.toLowerCase() + but.slice(1) : but}` : why };
  });
  return { against: blocks.reduce((a, b) => a + b.share * b.against, 0), blocks };
}
const LEAN: Record<string, [forYou: string, against: string]> = {
  index: ['Back management unless something is broken', 'Follow the proxy advisers, who are against you'],
  pension: ['Know you, and dislike surprises', 'Want a change on the board'],
  pickers: ['Not sold on the other side’s plan', 'Want somebody to shake things up'],
  fast: ['See no quick gain in it', 'In it for a quick gain'],
  own: ['Loyal to the company', 'Losing patience'],
};
/** How far the stock trails or leads, in full: the vote itself caps the gap, the words don't. */
export const WHY_STOCK = (against: boolean, gap: number) => (against ? `Your stock trails rivals by ${Math.max(1, Math.round(-100 * gap))} points a year` : `Your stock is ${Math.max(1, Math.round(100 * gap))} points a year ahead of rivals`);
const WHY: Record<'stock' | 'results' | 'board' | 'merit' | 'trust' | 'price', (against: boolean, s: Session, gap: number, c: Campaign | CampCard) => string> = {
  stock: (a, _s, gap) => WHY_STOCK(a, gap),
  results: (a, s) => (a ? `${misses(s)} miss${misses(s) === 1 ? '' : 'es'} in the last four quarters` : `${beats(s)} beat${beats(s) === 1 ? '' : 's'} in the last four quarters`),
  board: (a) => (a ? 'They hear your own board has doubts' : 'Your board stands behind you'),
  merit: (a, _s, _g, c) => (a ? `They think ${shortNameOf(c.who)} has a point` : `They don’t buy ${shortNameOf(c.who)}’s plan`),
  trust: (a) => (a ? 'Too many promises missed' : 'You have done what you said'),
  price: (a) => (a ? 'The price is better than waiting' : 'They think the price is too low'),
};

/** The normal curve's area below x. */
export function below(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
/** The odds of losing with this share against you today: the day itself, and a quarter's results still to come. */
export const loseOdds = (against: number) => below((against - 0.5) / Math.hypot(VOTE.luck, 0.03));

// ------------------------------------------------------------------ somebody turns up

const key = (s: Session, c: { id: string }, what: string) => `${s.seed}|camp|${s.career?.companyId ?? ''}|${c.id}|${what}`;

/** Why nobody can come this quarter, or null. */
export function campBlocked(s: Session): string | null {
  if (!s.board || s.board.stage === 'fired' || s.sold) return 'nobody to press';
  if (s.camp) return 'one at a time';
  if (s.quarter < ODDS.firstYear) return 'first year';
  if (lengthOf(s) - s.quarter < ODDS.lastQuarters) return 'too late';
  // The first quarter has the year's plans to set.
  if (s.quarter % 4 === 0) return 'planning season';
  const last = s.campLog?.at(-1);
  if (last && s.quarter - last.until <= ODDS.rest) return 'too soon';
  return null;
}

/** Odds that somebody comes in a quarter when they can. */
export const comeOdds = (score: number) => clamp(ODDS.base + ODDS.perPoint * score, 0, ODDS.most);

/** A new campaign this quarter, if there is one (`s` is the new quarter's briefing). */
export function openCampaign(s: Session): Campaign | null {
  if (campBlocked(s)) return null;
  const x = exposure(s);
  const id = `${s.quarter}`;
  const roll = (what: string) => uniformOf(key(s, { id }, what));
  // The funds don't look at anything this small. Buyers do.
  if (roll('come') >= (open(s, 'activists') ? comeOdds(x.score) : ODDS.small)) return null;
  // Bids need somewhere for you to go next, so they only come in a career.
  if (s.career && roll('side') < (open(s, 'activists') ? ODDS.bids : 1)) return bidFor(s, id, roll);
  if (!open(s, 'activists')) return null;
  const why = Object.fromEntries(STYLES.map((k) => [k, 3])) as Record<Style, number>;
  for (const w of x.reasons) if (w.points > 0) why[DRAWS[w.id]] += w.id === 'stock' ? 0.6 * w.points : w.points;
  const v = valuationView(s);
  why.builder += clamp(40 * (1 - researchLevel(s)), 0, 12) + clamp(v ? 150 * (v.raw.rivalGrowth - v.you.growth) : 0, 0, 12);
  // A sale has to wait for the unit review, so that fight starts early enough to be over by then.
  if (![1, 2].includes(s.quarter % 4)) why.breakup = 0;
  const asks = STYLES.flatMap((k) => (why[k] > 0 ? [{ k, w: why[k], ask: askOf(s, k) }] : [])).flatMap((a) => (a.ask ? [{ ...a, w: a.w * (0.15 + a.ask.merit) }] : []));
  // The same fund doesn't come twice in one job while others have a case.
  const been = new Set((s.campLog ?? []).map((c) => c.who));
  const pool = asks.some((a) => !been.has(a.k)) ? asks.filter((a) => !been.has(a.k)) : asks;
  let r = roll('who') * pool.reduce((a, p) => a + p.w, 0);
  const pick = pool.find((p) => (r -= p.w) <= 0) ?? pool.at(-1);
  if (!pick) return null;
  return { id, side: 'activist', who: pick.k, since: s.quarter, step: 'arrive', stake: Math.round(1000 * (0.031 + 0.045 * roll('stake'))) / 1000, ask: pick.ask!, sway: 0, log: [] };
}

function bidFor(s: Session, id: string, roll: (what: string) => number): Campaign {
  const cap = capOf(s);
  const big = s.rivals.filter((r) => r.state.street.price * r.state.sharesOutstanding > 0.9 * cap).sort((a, b) => hashOf(`${id}${a.id}`) - hashOf(`${id}${b.id}`))[0];
  const rival = big && roll('buyer') < 0.5 ? big.id : null;
  const who = rival ?? (roll('firm') < 0.5 ? 'stonecroft' : 'harrow');
  const now = s.state.street.price;
  const worth = worthOf(s);
  const most = worth * (BID.most + BID.spread * roll('most') + (rival ? BID.rival : 0));
  const open = clamp(most * (BID.open[0] + (BID.open[1] - BID.open[0]) * roll('open')), now * BID.premium[0], now * BID.premium[1]);
  const price = quote(open);
  return { id, side: 'bid', who, since: s.quarter, step: 'offer', stake: rival ? 0 : 0.03, offer: { price, first: price, most: Math.max(most, 1.03 * price), worth, before: now }, sway: 0, log: [] };
}

/** The odds a fund takes a part of what it asked for. */
const takesOdds = (c: Campaign, lose: number) => clamp(FUNDS[c.ask!.style].soft + 0.3 * (0.5 - c.ask!.merit) + 0.3 * (0.5 - lose) + (c.step === 'press' ? 0.08 : 0), 0.05, 0.9);

/** The card a campaign puts in front of you this quarter, or none while a promise is being measured. */
export function campCard(s: Session, c: Campaign): CardState | null {
  if (c.step === 'watch') return null;
  const { against, blocks } = countVotes(s, c, c.sway);
  const lose = loseOdds(against);
  const camp: CampCard = {
    id: c.id,
    side: c.side,
    who: c.who,
    step: c.step,
    since: c.since,
    stake: c.stake,
    ...(c.ask ? { ask: c.ask, takes: c.step === 'vote' ? (c.broke ? VOTE.trustAgain : 1) : takesOdds(c, lose) } : {}),
    ...(c.offer ? { offer: c.offer } : {}),
    ...(c.broke ? { broke: true as const } : {}),
    price: s.state.street.price,
    cap: capOf(s),
    spare: spareCashOf(s.state),
    lose,
    against,
    blocks,
  };
  const kind = c.side === 'bid' ? 'takeoverRumor' : 'activist';
  return { id: `${s.quarter}-${kind}`, kind, choice: null, camp };
}

/** A promise to sell a unit puts it on Exit in the review, ready to sell. You can still take it back, and break your word. */
export function pledgedExit(s: Session): Session {
  const p = s.camp?.step === 'watch' ? s.camp.pledge : undefined;
  if (!p?.full || p.style !== 'breakup' || !p.unitId || s.quarter % 4 !== 0 || !(p.unitId in s.postures)) return s;
  return { ...s, postures: { ...s.postures, [p.unitId]: 'exit' }, exits: { ...s.exits, [p.unitId]: { route: 'sell', cut: true, use: leverage(s) > 2 ? 'debt' : 'buyback' } } };
}

// ------------------------------------------------------------------ promises

const nextReview = (q: number) => 4 * Math.ceil((q + 1) / 4);

/** What you promise by settling (all of it) or by adopting a part, made at the end of quarter `q`. */
export function pledgeFor(s: Session, c: Campaign | CampCard, full: boolean, q: number): Pledge {
  const a = c.ask!;
  const from = q + 1;
  // Never more than a year from the first letter to the last word.
  const until = Math.max(from, Math.min(q + 2, c.since + 2));
  const n = until - from + 1;
  const base = { style: a.style, full, from, until, aim: 0 };
  const span = n === 1 ? 'next quarter' : 'over the next two quarters';
  const ago = s.records.map((r) => r.point);
  switch (a.style) {
    case 'cost': {
      // Between now and the same quarters a year earlier, and half the savings on top.
      const was = 0.5 * (marginOf(ago.slice(from - 4, from - 4 + n)) + marginOf(ago.slice(-n)));
      const aim = Math.round(1000 * (was + (0.5 * (full ? a.gain! : a.gainPart!)) / annual(s))) / 1000;
      return { ...base, aim, text: `An operating margin of at least ${pct(aim, 1)} ${span}` };
    }
    case 'builder': {
      const was = ago.slice(from - 4, from - 4 + n).reduce((x, p) => x + p.rd, 0);
      const aim = Math.round(was * (full ? 1.08 : 1.02));
      return { ...base, aim, text: `At least ${money(aim)} of research ${span}` };
    }
    case 'buyback':
      return { ...base, text: `No new stock sold and no company bought ${span}` };
    case 'ceo':
      return { ...base, aim: -0.04, text: `Your holders’ return no more than 4 points behind your rivals’ ${span}` };
    case 'breakup':
      if (full) return { ...base, until: nextReview(q), unitId: a.unitId!, text: `${shortOf(a.unitId!)} sold or spun off at the next unit review` };
      {
        const at = (p: { units: { id: string; revenue: number; ebitda: number }[] }) => p.units.find((u) => u.id === a.unitId);
        const xs = ago.slice(from - 4, from - 4 + n).map(at);
        const was = xs.reduce((x, u) => x + (u?.ebitda ?? 0), 0) / Math.max(1, xs.reduce((x, u) => x + (u?.revenue ?? 0), 0));
        const aim = Math.round(1000 * (was - 0.002)) / 1000;
        return { ...base, unitId: a.unitId!, aim, text: `${shortOf(a.unitId!)} holds an EBITDA margin of ${pct(aim, 1)} ${span}` };
      }
  }
}

/** How a promise stands with the quarters in so far: the figure, and whether it is kept. */
export function pledgeRead(s: Session, p: Pledge): { now: string | null; ok: boolean } {
  const n = Math.min(s.quarter, p.until + 1) - p.from;
  if (n <= 0) return { now: null, ok: true };
  const rs = s.records.slice(p.from, p.from + n);
  switch (p.style) {
    case 'cost': {
      const now = marginOf(rs.map((r) => r.point));
      return { now: `${pct(now, 1)} so far`, ok: now >= p.aim - shortfall(s.rivals, n).margin - 0.0005 };
    }
    case 'builder': {
      const now = rs.reduce((a, r) => a + r.point.rd, 0);
      return { now: `${money(now)} so far`, ok: now >= (p.aim * n) / (p.until - p.from + 1) - 0.5 };
    }
    case 'buyback': {
      const sold = rs.some((r) => (r.cashFlow.stockIssued ?? 0) > 1);
      const bought = s.deals.some((d) => d.quarter >= p.from && d.quarter <= p.until);
      return { now: sold ? 'You sold new stock' : bought ? 'You bought a company' : 'Kept so far', ok: !sold && !bought };
    }
    case 'ceo': {
      const you = rs.reduce((a, r) => a * (1 + r.totalReturn), 1);
      const them = rivalMean(s.rivals, (r) => r.prices[p.from + n]! / r.prices[p.from]!);
      return { now: `${Math.abs(Math.round(100 * (you - them)))} points ${you >= them ? 'ahead' : 'behind'} so far`, ok: you - them >= p.aim };
    }
    case 'breakup': {
      const unit = s.state.units.find((u) => u.id === p.unitId);
      if (p.full) return { now: unit?.gone ? 'Done' : 'Not yet', ok: !!unit?.gone };
      if (unit?.gone) return { now: 'It has left', ok: true };
      const us = rs.map((r) => r.point.units.find((u) => u.id === p.unitId));
      const now = us.reduce((a, u) => a + (u?.ebitda ?? 0), 0) / Math.max(1, us.reduce((a, u) => a + (u?.revenue ?? 0), 0));
      return { now: `${pct(now, 1)} so far`, ok: now >= p.aim - shortfall(s.rivals, n).margin - 0.0005 };
    }
  }
}

// ------------------------------------------------------------------ the quarter closes

export interface CampClose {
  camp?: Campaign;
  campLog?: CampPast[];
  campNews?: CampEvent;
  sold?: Sale;
  turned?: Refusal;
  seats?: { n: number; until: number };
  flags?: Record<string, number>;
  /** For the board: why confidence moved, and the level under which you are out. */
  lines: BoardNote[];
  fire?: { under: number; note: string };
}

/** Seats a fund holds on your board now. */
export const seatsNow = (s: Pick<Session, 'seats' | 'quarter'>): number => (s.seats && s.seats.until >= s.quarter ? s.seats.n : 0);

/** What a leaning point is worth in votes, near an even split. */
export const PER_POINT = 0.225 / VOTE.scale;

/** Leaning points each answer adds, on the way to a vote. */
export const SWAY = { meet: -2, silent: 3, part: -7, fight: 1, broke: 6, rally: -5, attackGood: 6, attackWeak: -8, buyback: -7, refusedGood: 4 };

/** Move the campaign on: `s` is the briefing with your answer, `closed` the same quarter with its results in. */
export function closeCampaign(s: Session, closed: Session): CampClose {
  const q = s.quarter;
  const lines: BoardNote[] = [];
  const out: CampClose = { lines };
  if (s.turned) out.turned = s.turned;
  if (s.seats && s.seats.until >= closed.quarter) out.seats = s.seats;
  judgeRefusal(closed, out);
  const c = s.camp;
  if (!c) return out;
  const card = s.cards.find((x) => x.camp?.id === c.id);
  const choice = card?.choice ?? 'pass';
  const who = shortNameOf(c.who);
  const log = (e: Omit<CampEvent, 'quarter' | 'side' | 'who'>) => {
    const event: CampEvent = { quarter: q, side: c.side, who: c.who, ...e };
    out.campNews = event;
    return [...c.log, event];
  };
  const go = (next: Partial<Campaign>, e: Omit<CampEvent, 'quarter' | 'side' | 'who'>) => {
    out.camp = { ...c, ...next, log: log(e) };
  };
  const end = (how: CampEnd, e: Omit<CampEvent, 'quarter' | 'side' | 'who' | 'end'>, seats?: number) => {
    log({ ...e, end: how });
    const answers = s.history.flatMap((h) => h.cards.filter((x) => x.camp?.id === c.id && x.camp.since === c.since).map((x) => x.choice ?? 'pass'));
    out.campLog = [...(s.campLog ?? []), { id: c.id, side: c.side, who: c.who, since: c.since, until: q, end: how, answers: card ? [...answers, choice] : answers, ...(seats ? { seats } : {}) }];
    if (seats) out.seats = { n: Math.min(4, seats + seatsNow(s)), until: q + SEAT_QUARTERS };
  };
  const roll = (what: string) => uniformOf(key(s, c, `${c.step}|${what}`));
  /** The day of the vote, on this quarter's results. */
  const vote = (sway: number) => {
    const v = countVotes({ ...closed, board: s.board, camp: c } as Session, c, sway);
    const against = clamp(v.against + VOTE.luck * clamp(normalOf(key(s, c, 'day')), -2.2, 2.2), 0.05, 0.95);
    // What each group did adds up to the count.
    const k = against / v.against;
    // How it moved since the briefing: your last move first, then the quarter's results and the day itself.
    const [was, moved] = [card!.camp!.against, countVotes(s, c, sway).against];
    const pts = (x: number) => Math.round(100 * x);
    const [own, rest] = [pts(was - moved), pts(1 - against) - pts(1 - was) - pts(was - moved)];
    const side = (n: number) => (n ? `${n > 0 ? 'won you' : 'cost you'} ${Math.abs(n)} point${Math.abs(n) === 1 ? '' : 's'}` : 'changed nothing');
    const how = `You went in with ${pct(1 - was, 0)}. ${choice === 'deal' ? `${who} turned down your late deal. ` : choice === 'pass' ? '' : `${{ rally: 'Your visits', attack: 'Your attack', buyback: 'Your buyback' }[choice] ?? 'Your move'} ${side(own)}. `}This quarter’s results and the day itself ${side(choice === 'pass' || choice === 'deal' ? own + rest : rest)}.`;
    return { how, lost: against > 0.5, vote: { against, blocks: v.blocks.map((b) => ({ ...b, against: clamp(b.against * k, 0, 1) })) } };
  };

  if (c.side === 'activist') {
    const a = c.ask!;
    // A sale you made for your own reasons takes their case away.
    const moot = a.style === 'breakup' && !c.pledge && closed.state.units.find((u) => u.id === a.unitId)?.gone;
    if (moot) return end('moot', { title: `${who} goes home`, text: `${shortOf(a.unitId!)} has left the company, and their case with it.`, tone: 'good' }), out;
    if (c.step === 'watch') {
      const p = c.pledge!;
      const r = pledgeRead(closed, p);
      const early = !r.ok && p.style === 'buyback';
      if (q < p.until && !early) {
        go({}, { title: `${who} is watching`, text: `The promise: ${p.text.charAt(0).toLowerCase() + p.text.slice(1)}. ${r.now ? `${r.now}.` : ''}`, tone: 'neutral' });
        return out;
      }
      if (r.ok) {
        lines.push({ label: `Promise to ${who} kept`, text: p.text, points: BOARD.kept, why: `you kept your promise to ${who}` });
        end('kept', { title: `You kept your word to ${who}`, text: `${p.text}${r.now ? `: ${r.now.replace(' so far', '')}` : ''}. They sell down their stake and say so.`, tone: 'good' });
      } else {
        lines.push({ label: `Broke your promise to ${who}`, text: p.text, points: BOARD.broken, why: `you broke your promise to ${who}` });
        const { pledge: _p, ...rest } = c;
        out.camp = { ...rest, step: 'vote', broke: true, sway: c.sway + SWAY.broke, log: log({ title: `${who} calls a vote`, text: `You promised ${p.text.charAt(0).toLowerCase() + p.text.slice(1)}. ${r.now ? `It came in at ${r.now.replace(' so far', '')}. ` : ''}They take it to the holders.`, tone: 'bad' }) };
      }
      return out;
    }
    if (c.step !== 'vote') {
      if (choice === 'settle') {
        const p = pledgeFor(s, c, true, q);
        lines.push({ label: `Settled with ${who}`, text: `A board seat, and their plan in full`, points: BOARD.settle, why: `you settled with ${who} and gave them a board seat` });
        out.seats = { n: Math.min(4, seatsNow(s) + SEATS.settle), until: q + SEAT_QUARTERS };
        go({ step: 'watch', pledge: p }, { title: `You settle with ${who}`, text: `They get a board seat and what they asked for. The deal holds if you deliver: ${p.text.charAt(0).toLowerCase() + p.text.slice(1)}.`, tone: 'neutral' });
        return out;
      }
      if (choice === 'part') {
        if (roll('takes') < card!.camp!.takes!) {
          const p = pledgeFor(s, c, false, q);
          lines.push({ label: `A deal with ${who}`, text: 'Part of their plan, and no seat', points: BOARD.part, why: `you made a deal with ${who} without giving up a seat` });
          go({ step: 'watch', pledge: p, sway: c.sway + SWAY.part }, { title: `${who} takes the deal`, text: `They will wait and see. You promised: ${p.text.charAt(0).toLowerCase() + p.text.slice(1)}.`, tone: 'good' });
        } else {
          // Not enough for them, but the holders noticed.
          go({ step: toVote(c, q) ? 'vote' : 'press', sway: c.sway + SWAY.part }, { title: `${who} wants more`, text: `“Half a plan is no plan.” You go ahead with your part anyway, and the big holders like it.${toVote(c, q) ? ' It goes to a vote next quarter.' : ''}`, tone: 'neutral' });
        }
        return out;
      }
      if (choice === 'fight') {
        lines.push({ label: `Fighting ${who}`, text: 'Lawyers, advisers and your own time', points: BOARD.fight, why: `you are fighting ${who}, and it takes money and time` });
        go({ step: 'vote', sway: c.sway + SWAY.fight }, { title: 'It goes to a vote', text: `You tell ${who} no. They name their own people for your board, and holders vote next quarter.`, tone: 'bad' });
        return out;
      }
      if (toVote(c, q)) go({ step: 'vote', sway: c.sway + SWAY.silent }, { title: 'It goes to a vote', text: `No offer from you, so ${who} takes it to the holders next quarter.`, tone: 'bad' });
      else go({ step: 'press', sway: c.sway + SWAY.meet }, { title: `You hear ${who} out`, text: 'A polite meeting. They expect an answer next quarter, and so do your holders.', tone: 'neutral' });
      return out;
    }
    // The vote.
    const refused = choice === 'deal' && roll('late') >= (card!.camp!.takes ?? 1);
    if (choice === 'deal' && !refused) {
      lines.push({ label: `A late deal with ${who}`, text: 'Two seats and their plan, on the eve of the vote', points: BOARD.lateDeal, why: `you gave ${who} two seats on the eve of the vote` });
      return end('settled', { title: `A deal on the eve of the vote`, text: `${who} gets two seats and its plan. You keep your job, and everybody knows why.`, tone: 'neutral' }, SEATS.lateDeal), out;
    }
    const sway = c.sway + (choice === 'rally' ? SWAY.rally : choice === 'attack' ? (a.merit < 0.5 ? SWAY.attackWeak : SWAY.attackGood) : 0);
    const v = vote(sway);
    const share = pct(v.vote.against, 0);
    if (v.lost) {
      const ceo = a.style === 'ceo';
      const seats = ceo ? SEATS.ceo : SEATS.lost;
      lines.push({ label: `Lost the vote to ${who}`, text: `${share} of the votes against you`, points: ceo ? BOARD.lostCeo : BOARD.lost, why: `you lost the vote to ${who}, with ${share} of the votes against you` });
      out.fire = { under: ceo ? BOARD.fireCeo : BOARD.fire, note: `${who} won the vote with ${share}, and its people have joined us. ${ceo ? 'They came for your job, and enough of us now agree.' : 'After that, we have lost confidence in you.'} We are making a change.` };
      end('lost', { title: `You lost the vote`, text: `${share} of the votes went to ${who}. It takes ${seats === 3 ? 'three' : 'two'} seats on your board. ${v.how}`, tone: 'bad', vote: v.vote }, seats);
    } else {
      lines.push({ label: `Beat ${who} in the vote`, text: `${pct(1 - v.vote.against, 0)} of the votes for you`, points: BOARD.won, why: `you beat ${who} in the vote` });
      end('won', { title: 'You won the vote', text: `${pct(1 - v.vote.against, 0)} of the votes went to you. ${who} sells its stake. ${v.how}`, tone: 'good', vote: v.vote });
    }
    return out;
  }

  // ---------------------------------------------------------------- a bid
  const o = c.offer!;
  const at = `${dollars(o.price)} a share`;
  const sell = (willing: boolean, extra: Partial<CampEvent> = {}) => {
    out.sold = { quarter: q, buyer: c.who, price: o.price, close: closed.state.street.price, willing };
    end(willing ? 'sold' : 'forced', { title: willing ? 'You sell the company' : 'The holders sell the company', text: willing ? `${nameOf(c.who)} buys the company for ${at}. Your job here is done.` : `${pct(extra.vote!.against, 0)} voted to take ${at} from ${who}. The new owner doesn’t need you.`, tone: willing ? 'neutral' : 'bad', ...extra });
    return out;
  };
  const good = o.price >= BID.good * Math.max(o.worth, s.state.street.price);
  const refuse = () => {
    lines.push(good ? { label: `Turned down ${at}`, text: 'Some directors thought it was a fair price', points: BOARD.refusedGood, why: `you turned down ${at}, and some directors thought it was a fair price` } : { label: `Turned down ${at}`, text: 'The board agrees it was too low', points: BOARD.refusedLow, why: `you turned down ${at}, and the board agrees it was too low` });
    out.turned = { quarter: q, who: c.who, price: o.price, good };
    if (good) out.flags = { spurnedUntil: q + BID.judged + 1 };
  };
  if (choice === 'accept') return sell(true);
  if (c.step === 'vote') {
    const v = vote(c.sway + (choice === 'rally' ? SWAY.rally : choice === 'buyback' ? SWAY.buyback : 0));
    if (v.lost) return sell(false, { vote: v.vote });
    lines.push({ label: `Held off ${who}`, text: `${pct(1 - v.vote.against, 0)} of the votes to stay independent`, points: BOARD.heldOff, why: `you held off ${who} and stayed independent` });
    end('won', { title: 'The holders stand by you', text: `${pct(1 - v.vote.against, 0)} voted to stay independent. ${who} drops its bid. ${v.how}`, tone: 'good', vote: v.vote });
    return out;
  }
  if (choice === 'negotiate') {
    if (roll('walk') < BID.walk) {
      out.turned = { quarter: q, who: c.who, price: o.price, good };
      if (good) out.flags = { spurnedUntil: q + BID.judged + 1 };
      end('left', { title: `${who} walks away`, text: `You asked for more than ${at}. They have closed their file, and the bid premium goes with them.`, tone: 'bad' });
      return out;
    }
    const price = quote(Math.max(o.price * 1.015, o.price + (o.most - o.price) * (0.35 + 0.5 * roll('raise'))));
    go({ step: 'final', offer: { ...o, price, raised: true } }, { title: `${who} raises its bid`, text: `From ${at} to ${dollars(price)}. They call it their last word.`, tone: 'good' });
    return out;
  }
  if (choice === 'knight') {
    if (roll('knight') < BID.knight) {
      const price = quote(o.price * (BID.knightPays[0] + (BID.knightPays[1] - BID.knightPays[0]) * roll('pays')));
      const friend = c.who === 'stonecroft' ? 'harrow' : c.who === 'harrow' ? 'stonecroft' : 'harrow';
      out.camp = { ...c, who: friend, step: 'final', offer: { ...o, price, friend: true, looked: true, most: price }, log: log({ title: 'A friendlier buyer turns up', text: `${nameOf(friend)} offers ${dollars(price)} a share, and would honor your contract in full.`, tone: 'good' }) };
      return out;
    }
    if (roll('gone') < BID.knightWalk) {
      out.turned = { quarter: q, who: c.who, price: o.price, good };
      if (good) out.flags = { spurnedUntil: q + BID.judged + 1 };
      end('left', { title: `${who} walks away`, text: `You shopped the company around. Nobody friendlier came, and ${who} got tired of waiting.`, tone: 'bad' });
      return out;
    }
    go({ step: 'final', offer: { ...o, looked: true } }, { title: 'No friendlier buyer', text: `Your bankers called everybody. ${who}’s ${at} is still the only offer.`, tone: 'neutral' });
    return out;
  }
  refuse();
  if (good && !o.friend && roll('hostile') < BID.hostile) {
    go({ step: 'vote', sway: c.sway + SWAY.refusedGood }, { title: `${who} goes over your head`, text: `You said no to ${at}. They take the offer straight to your holders, who vote next quarter.`, tone: 'bad' });
    // It isn't settled yet: the price is judged once the holders have spoken.
    return out;
  }
  end('refused', { title: `You turn ${who} down`, text: good ? `No to ${at}. Holders will remember the price if the stock lags.` : `No to ${at}. Nobody argues: it was too low.`, tone: good ? 'neutral' : 'good' });
  return out;
}

/** The last talk before a vote: after pressing, and for a break-up in the last quarter before the review. */
const toVote = (c: Campaign, q: number) => c.step === 'press' || (c.ask?.style === 'breakup' && q % 4 === 2);

/** A year after you turned down a good price, the holders compare. */
function judgeRefusal(closed: Session, out: CampClose): void {
  const t = out.turned;
  if (!t || t.judged || !t.good || closed.quarter - 1 - t.quarter < BID.judged) return;
  const paid = closed.records.slice(t.quarter + 1).reduce((a, r) => a + r.dividendPerShare + (r.spinValue ?? 0), 0);
  const have = closed.state.street.price + paid;
  out.turned = { ...t, judged: true };
  const text = `${dollars(have)} a share a year later, dividends included, against the ${dollars(t.price)} you turned down`;
  if (have < 0.97 * t.price) {
    out.lines.push({ label: 'The bid you turned down', text, points: BOARD.lagged, why: `the stock is worth less than the ${dollars(t.price)} a share you turned down a year ago` });
    out.flags = { ...out.flags, spurnedUntil: closed.quarter + 4 };
  } else if (have > 1.02 * t.price) out.lines.push({ label: 'You were right to say no', text, points: BOARD.vindicated, why: `the stock is worth more than the ${dollars(t.price)} a share you turned down a year ago` });
}
