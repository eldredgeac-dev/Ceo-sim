/**
 * Integration load (design doc §7.3): every business you buy has to be folded in, and the people who do
 * it are the same few. Each deal adds load that fades as it is integrated. One deal a year fits inside a
 * normal team's capacity; past it, everything about a deal gets worse at once: programs fail more, the
 * synergies fall short, morale and key people go, and the goodwill is likelier to be written off.
 */
import { levers } from './ceo';
import { craft } from './skills';
import { add, later, morale, shock, talent, type Fx } from './fx';
import { ROLES, ROLE_INFO, type Role } from './execs';
import type { CardState, Session } from './session';
import { STRANGER_ATTENTION, runIndustries, strangers } from './industries';
import { extraUnits } from './units';
import type { Whole } from './mna';

export interface Deal {
  /** Quarter it closed. */
  quarter: number;
  unitId: string;
  price: number;
  /** Annual revenue bought ($M). */
  revenue: number;
  /** Load it put on the team the quarter it closed. */
  load: number;
  /** A whole company, bought on the deal screen (mna.ts). */
  whole?: Whole;
}

/** Quarters until a deal is fully integrated and its load is gone. */
export const LOAD_QUARTERS = 7;
/** What an ordinary team can carry. */
export const CAPACITY = 100;
/** Points of capacity for each point of job skill above (or below) an ordinary exec. */
export const CAPACITY_BY: Partial<Record<Role, number>> = { coo: 0.5, chro: 0.35, cfo: 0.35 };
const ORDINARY = 55;
/** How far over capacity still makes things worse. */
const MAX_OVER = 1.5;

/** What each unit past the third takes from the team: points of capacity, and head-office costs as a share of the company's sales. */
export const UNIT_ATTENTION = 13;
export const UNIT_OVERHEAD = 0.001;

/** Load of one deal: a fixed part (every deal needs a team) and a part for its size. */
export function dealLoad(s: Session, revenue: number): number {
  const company = s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  return Math.round(Math.min(90, 42 + (1500 * revenue) / Math.max(1, company)));
}

/** Load of a whole company. A mid-size one fills an ordinary team by itself; a transformational one is more than it can carry. */
export function wholeLoad(s: Session, small: boolean, revenue: number): number {
  const company = s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  return small ? dealLoad(s, revenue) : Math.round(Math.min(155, 62 + (330 * revenue) / Math.max(1, company)));
}

/** What is still being integrated in a quarter. */
export const loadAt = (deals: Deal[], quarter: number) => deals.reduce((a, d) => a + (d.quarter > quarter ? 0 : d.load * Math.max(0, 1 - (quarter - d.quarter) / LOAD_QUARTERS)), 0);

/** What this team can carry: the COO runs integration, the CHRO keeps the people, the CFO leads the deals. */
export function capacity(s: Pick<Session, 'team' | 'neutralTeam' | 'state' | 'ceo'>): number {
  const taken = UNIT_ATTENTION * extraUnits(s.state) + STRANGER_ATTENTION * strangers(s.state).length - levers(s).capacity;
  if (s.neutralTeam) return CAPACITY - taken;
  return Math.round(-taken + ROLES.reduce((a, r) => a + (CAPACITY_BY[r] ?? 0) * (craft(s.team.seats[r]) - ORDINARY), CAPACITY));
}

/** How far over capacity a load is, as a share of capacity (0 = it fits). */
export const overBy = (load: number, cap: number) => Math.min(MAX_OVER, Math.max(0, load / Math.max(1, cap) - 1));

/** Overload going into this quarter, before anything bought in it. */
export const overload = (s: Session) => overBy(loadAt(s.deals, s.quarter), capacity(s));

/** Extra odds a program fails at its gate: a bolt-on program most, others because the same managers are stretched. */
export const gateStrain = (defId: string, over: number) => (defId === 'boltOn' ? 0.4 : defId === 'international' ? 0.3 : 0.15) * over;
/** Share of the planned synergies that never comes. */
export const synergyShortfall = (over: number) => Math.min(0.8, 0.8 * over);
/** Odds the integration stumbles (its own card), for a deal of your own or one of a program's small ones. */
export const troubleOdds = (over: number, base = 0.25) => Math.min(0.9, base + 0.5 * over);
/** Odds part of the goodwill is written off about a year later. */
export const writeOffOdds = (over: number) => Math.min(0.7, 0.04 + 0.5 * over);
/** Share of the price written off when it is. */
export const WRITE_OFF = 0.45;
export const WRITE_OFF_DELAY = 5;

/** Overload this quarter, everything bought so far this quarter included. */
const overNow = (fx: Fx) => overBy(loadAt([...fx.s.deals, ...fx.deals], fx.s.quarter), capacity(fx.s));

/** Buy a business: debt-funded, with the load, the integration and the goodwill risk that come with it. */
export function buy(fx: Fx, unitId: string, price: number, revenue: number, base = 0.25): void {
  ((fx.d.extras ??= {}).acquisitions ??= []).push({ unitId, price, annualRevenue: revenue });
  fx.d.debtChange += price;
  fx.deals.push({ quarter: fx.s.quarter, unitId, price, revenue, load: dealLoad(fx.s, revenue) });
  const over = overNow(fx);
  later(fx, 'integration', 2, troubleOdds(over, base), { unitId });
  later(fx, 'goodwillTest', WRITE_OFF_DELAY, writeOffOdds(over), { unitId, data: price });
}

/** What an overloaded team costs each quarter: firefighting, neglected customers, tired people, lost synergies. */
export function integrationDrag(fx: Fx): void {
  const over = overNow(fx);
  const s = fx.s;
  const company = s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  runIndustries(fx);
  const extra = extraUnits(s.state);
  if (extra) add(fx, 'opex', (UNIT_OVERHEAD * company * extra) / 4);
  if (over <= 0) return;
  add(fx, 'opex', 0.002 * company * over);
  morale(fx, -4 * over);
  talent(fx, -0.01 * over);
  const live = new Set([...s.deals, ...fx.deals].filter((d) => s.quarter - d.quarter < LOAD_QUARTERS).map((d) => d.unitId));
  for (const id of live) {
    // Offices abroad belong to no single unit.
    if (!id) continue;
    shock(fx, id, 'marginGain', -0.0025 * over);
    shock(fx, id, 'tempVolume', 0.015 * over);
  }
}

/** What a card's option would buy, for the meter on the decision screen. */
export function cardDeal(c: CardState, choice: string): number | null {
  if (c.kind === 'supplierDistress' && choice === 'buy') return SUPPLIER_LOAD;
  if (c.kind === 'founderSells' && (choice === 'all' || choice === 'stay')) return FAMILY_LOAD;
  return null;
}
/** A small family business to fold in: about the load `buy` gives it. */
export const FAMILY_LOAD = 20;
/** Taking over a small supplier: no customers to win over, but still people and plants to fold in. */
export const SUPPLIER_LOAD = 30;

export interface Meter {
  load: number;
  capacity: number;
  /** 0 = fits. */
  over: number;
  /** Quarter the load is back within capacity, if it is over now. */
  fitsAt: number | null;
  tone: 'good' | 'tight' | 'over';
  /** What it means, in a sentence. */
  text: string;
  /** Who the capacity comes from. */
  team: string;
}

/** The meter on the Strategy screen and on deal cards; `extra` is the load of a deal under consideration. */
export function meter(s: Session, extra = 0): Meter {
  const cap = capacity(s);
  const deals = extra ? [...s.deals, { quarter: s.quarter, unitId: '', price: 0, revenue: 0, load: extra }] : s.deals;
  const load = loadAt(deals, s.quarter);
  const over = overBy(load, cap);
  let fitsAt: number | null = null;
  if (over > 0) for (let q = s.quarter + 1; fitsAt === null; q++) if (loadAt(deals, q) <= cap) fitsAt = q;
  const p = (x: number) => `${Math.round(100 * x)}%`;
  const text =
    over > 0
      ? `Over capacity. A bolt-on program’s odds of failing rise ${Math.round(100 * gateStrain('boltOn', over))} points, ${p(synergyShortfall(over))} of the synergies are lost, morale and key people slip each quarter, and a new deal has a ${p(writeOffOdds(over))} chance of a goodwill write-off.`
      : load < 1
        ? 'No deals to integrate. One a year fits; three in a year usually does not.'
        : load > 0.8 * cap
          ? 'Nearly full. Another deal now would stretch the team.'
          : 'Within what the team can carry.';
  const strong = (Object.keys(CAPACITY_BY) as Role[]).map((r) => ({ r, x: craft(s.team.seats[r]) - ORDINARY })).sort((a, b) => a.x - b.x);
  const weak = strong[0]!;
  const team = cap >= CAPACITY + 5 ? 'Your team carries more than most.' : cap <= CAPACITY - 5 ? `Your team carries less than most. A stronger ${ROLE_INFO[weak.r].title} would help most.` : 'About what an ordinary team carries.';
  return { load: Math.round(load), capacity: cap, over, fitsAt, tone: over > 0 ? 'over' : load > 0.8 * cap ? 'tight' : 'good', text, team };
}
