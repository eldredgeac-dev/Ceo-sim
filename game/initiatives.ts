/**
 * Strategic initiatives: the proactive layer (design doc §3a). Multi-quarter programs the player
 * picks from a menu and runs in a few "management bandwidth" slots. Each has an upfront and a
 * per-quarter cost, a duration, milestones, a gate where it can fail, and a payoff that lands
 * through the same engine levers as everything else. Start, scale up or kill at the start of any
 * quarter. Everything is pre-drawn from the seed, so a replay without an initiative is exact.
 */
import { levers, programCost, programPay, programRisk } from './ceo';
import { coarse, grain, slotsOpen, tenthOr } from './size';
import { hashOf } from './execs';
import { industrialCompany as COMPANY } from '../data/industrial';
import { Rng } from '../engine/rng';
import { clamp, netDebt, ttmEbitda } from '../engine/metrics';
import { add, morale, price, shock, talent, type Fx, type Pending } from './fx';
import { booked } from './margins';
import { PROGRAM_ROLE } from './reads';
import { gateFactor, programLeader } from './leaders';
import { midSentence, money, quarterTag } from './format';
import type { Session } from './session';
import type { Role } from './execs';
import { buy, dealLoad, gateStrain, overload, synergyShortfall } from './integration';
import { EXTRA_COST, MOVED, VENTURES, homeUnit, isVenture, trialBlocked, trialToSet, windDown, type TrialTime } from './ventures';
import { everyUnitId, unitDef } from './units';

export type InitiativeStatus = 'running' | 'done' | 'failed' | 'killed';

export interface Milestone {
  /** Quarters after the start (0 = the quarter it starts). */
  at: number;
  text: string;
  /** The program can fail here. */
  gate?: boolean;
}

export interface InitiativeDef {
  id: string;
  name: string;
  /** One-line pitch on the menu. */
  blurb: string;
  scope: 'company' | 'unit';
  /** Quarters from start to payoff. */
  duration: number;
  /** One-off cost in the first quarter ($M at a $10B company; scales with size). */
  upfront: number;
  /** Cost every quarter while it runs ($M at a $10B company). */
  perQuarter: number;
  /** Capital spending at a milestone ($M at a $10B company), if any. */
  capex?: { at: number; amount: number };
  /** Odds it fails at its gate. */
  risk: number;
  /** The same odds with the team as it is now, where the team changes them. */
  riskNow?(s: Session): number;
  milestones: Milestone[];
  /** What it should deliver, in words. */
  payoff(s: Session, unitId?: string): string;
  /** What goes wrong when it fails. */
  failure: string;
  /** Effects at quarter `k` of the program (k = 0 is the start), with the realized payoff multiple `m`. */
  effects(fx: Fx, a: Initiative, k: number, m: number): void;
  /** Effects every quarter once it has paid off (working capital stays out). */
  ongoing?(fx: Fx, a: Initiative, m: number): void;
  /** Effects in the quarter it fails. */
  onFail?(fx: Fx, a: Initiative): void;
  /** Why it can't start now, if it can't. `list` holds every program, this quarter's orders included. */
  blocked?(s: Session, list: Initiative[]): string | null;
}

export interface InitiativeEvent {
  quarter: number;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface Initiative {
  /** `${startQuarter}-${defId}-${unitId}` */
  id: string;
  defId: string;
  unitId?: string;
  start: number;
  /** 1 = as planned; 1.5 = scaled up. */
  scale: number;
  /** Quarter it was scaled up, if it was. */
  scaledAt?: number;
  status: InitiativeStatus;
  /** Quarter it finished, failed or was killed. */
  ended?: number;
  /** Pre-drawn uniform: it fails at its gate when roll < risk. */
  roll: number;
  /** Pre-drawn payoff multiple vs plan (execution and market luck). */
  luck: number;
  /** Freshness when it started, if below 1: a program run again too soon finds only this share of its plan. */
  fresh?: number;
  /** What your own skills and perks did to its payoff on the day it started, as a multiple (ceo.ts). */
  you?: number;
  log: InitiativeEvent[];
  /** Started by an exec on autopilot (the COO fills free slots), not by you. */
  by?: Role;
  /** A venture whose trial you moved: a quarter early, or a quarter late. */
  trial?: TrialTime;
  /** A venture that worked: how it was launched, when, and by whom if not by you. */
  launch?: { how: LaunchHow; quarter: number; by?: Role };
}

/** A new business can open as its own unit, join one you have, or be licensed to others. */
export type LaunchHow = 'own' | 'fold' | 'license';

/** What the player asked for at the start of this quarter. */
export interface Orders {
  start: { defId: string; unitId?: string; by?: Role }[];
  scale: string[];
  kill: string[];
  /** How to launch the venture that is ready. */
  launch?: { id: string; how: LaunchHow; by?: Role };
  /** When to hold the trial of the venture that is due for it next quarter. Left out, it is held as planned. */
  trial?: { id: string; when: TrialTime | 'plan' };
}

export const emptyOrders = (): Orders => ({ start: [], scale: [], kill: [] });

/** Scaling up: costs 60% more a quarter from then on, pays off 40% more, a little less risk. */
export const SCALE_COST = 1.6;
export const SCALE_PAYOFF = 1.4;
export const SCALE_RISK = 0.05;

// ------------------------------------------------------------------ helpers

const totalRevenue = (s: Session) => s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
/** A $M amount scaled to the company's size (base is for $10B of revenue), rounded to $1M. */
export const sized = (s: Session, base: number) => (base <= 0 ? 0 : Math.max(grain(s.state), tenthOr(((base * totalRevenue(s)) / 10000), grain(s.state))));
const unitRev = (s: Session, id?: string) => 4 * (s.state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0);
/** A unit program's cost scales with the unit it targets: a small unit is cheaper to change, but not in proportion. */
export const unitCostScale = (s: Session, id?: string) => (id ? 0.25 + (0.75 * COMPANY.units.length * unitRev(s, id)) / Math.max(1, totalRevenue(s)) : 1);
/** The units a program reaches that you still own. */
const held = (s: Session, a: Initiative) => (a.unitId ? [a.unitId] : s.state.units.filter((u) => !u.gone).map((u) => u.id));
/** Integration load the offices of an international expansion add. */
export const ABROAD_LOAD = 35;
const pts = (x: number) => `${(x * 100).toFixed(1)} pt`;
const leverage = (s: Session) => (ttmEbitda(s.state) > 0 ? netDebt(s.state) / ttmEbitda(s.state) : 0);

// ------------------------------------------------------------------ the menu

export const INITIATIVES: InitiativeDef[] = [
  {
    id: 'pricing',
    name: 'Pricing excellence',
    blurb: 'Deal desk, price waterfalls and discount discipline in one unit.',
    scope: 'unit',
    duration: 4,
    upfront: 4,
    perQuarter: 4,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Deal desk set up' },
      { at: 2, text: 'Price waterfall mapped', gate: true },
      { at: 3, text: 'New price lists live' },
    ],
    payoff: () => `About +0.7% realized price in the unit and a lasting ${pts(0.0015)} of gross margin from less leakage. If it lands badly, customers push back and shop around.`,
    failure: 'Sales pushes back and the new lists never stick. The costs are sunk.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of held(fx.s, a)) {
        price(fx, u, 0.007 * m);
        shock(fx, u, 'marginGain', 0.0015 * m);
        // A clumsy rollout: key accounts take the new lists as a reason to re-bid.
        if (m < 0.6) shock(fx, u, 'shareLoss', 0.06);
      }
    },
  },
  {
    id: 'lean',
    name: 'Lean ops / 80-20',
    blurb: 'Exit the unprofitable tail of products and customers, then re-lay the plants, one unit at a time.',
    scope: 'unit',
    duration: 6,
    upfront: 8,
    perQuarter: 5,
    risk: 0.2,
    milestones: [
      { at: 1, text: 'Profit by product line mapped' },
      { at: 3, text: 'Tail products exited', gate: true },
      { at: 5, text: 'Plants re-laid out' },
    ],
    payoff: () => `Gives up about 3% of the unit’s volume, then adds a lasting ${pts(0.0115)} of gross margin and trims SG&A.`,
    failure: 'The tail is cut but the plants never get simpler. You lose the volume without the margin.',
    effects: (fx, a, k, m) => {
      for (const u of held(fx.s, a)) {
        if (k === 3) {
          shock(fx, u, 'volume', -0.03);
          shock(fx, u, 'health', -0.04);
        }
        if (k === 5) {
          shock(fx, u, 'marginGain', 0.0115 * m);
          shock(fx, u, 'sgaGain', -0.0027 * m);
        }
      }
    },
    onFail: (fx, a) => {
      for (const u of held(fx.s, a)) shock(fx, u, 'volume', -0.02);
    },
  },
  {
    id: 'product',
    name: 'New product push',
    blurb: 'A dedicated team takes the strongest program in one unit to market.',
    scope: 'unit',
    duration: 6,
    upfront: 10,
    perQuarter: 10,
    risk: 0.3,
    milestones: [
      { at: 1, text: 'Team staffed' },
      { at: 3, text: 'Prototype passes field trials', gate: true },
      { at: 5, text: 'Launch' },
    ],
    payoff: (s, unitId) => `About +3% unit volume at launch (${money(0.0295 * unitRev(s, unitId))} a year) and faster growth after.`,
    failure: 'Field trials fail. Half the team goes back to the core lab.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k < 5) shock(fx, u, 'pipeline', 0.05);
      if (k === 5) {
        shock(fx, u, 'volume', 0.0295 * m);
        shock(fx, u, 'trend', 0.0047 * m);
      }
    },
    onFail: (fx, a) => shock(fx, a.unitId!, 'pipeline', -0.1),
  },
  {
    id: 'region',
    name: 'Enter a new region',
    blurb: 'Build a plant and a distributor network in Southeast Asia for one unit.',
    scope: 'unit',
    duration: 8,
    upfront: 14,
    perQuarter: 7,
    capex: { at: 2, amount: 85 },
    risk: 0.3,
    milestones: [
      { at: 1, text: 'Market study done' },
      { at: 2, text: 'Plant site bought' },
      { at: 4, text: 'First distributor contracts signed', gate: true },
      { at: 7, text: 'Local plant running' },
    ],
    payoff: (s, unitId) => `About +3.4% unit volume (${money(0.034 * unitRev(s, unitId))} a year) in a faster-growing market.`,
    failure: 'Distributors won’t commit. You keep a plant site you can’t use.',
    effects: (fx, a, k, m) => {
      if (k !== 7) return;
      shock(fx, a.unitId!, 'volume', 0.034 * m);
      shock(fx, a.unitId!, 'trend', 0.0057 * m);
    },
  },
  {
    id: 'sales',
    name: 'Sales force expansion',
    blurb: 'New reps and key-account managers aimed at segments you don’t cover.',
    scope: 'unit',
    duration: 4,
    upfront: 4,
    perQuarter: 10,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Reps hired' },
      { at: 2, text: 'Reps trained and in the field', gate: true },
      { at: 3, text: 'New accounts closing' },
    ],
    payoff: () => 'Wins about 1.7% share over the following year, plus 0.6% volume at once.',
    failure: 'Attrition among the new reps. The accounts never close.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      shock(fx, a.unitId!, 'volume', 0.006 * m);
      shock(fx, a.unitId!, 'shareLoss', -0.017 * m);
    },
  },
  {
    id: 'digital',
    name: 'Digital / IT modernization',
    blurb: 'One ERP, one data platform, automated order-to-cash.',
    scope: 'company',
    duration: 8,
    upfront: 22,
    perQuarter: 16,
    risk: 0.3,
    milestones: [
      { at: 2, text: 'Data platform live' },
      { at: 4, text: 'ERP cutover', gate: true },
      { at: 7, text: 'Order-to-cash automated' },
    ],
    payoff: () => `For good: takes ${pts(0.0027)} of revenue out of SG&A, adds ${pts(0.0018)} of gross margin, and 3 days of working capital.`,
    failure: 'The ERP cutover goes badly: shipments slip for a quarter.',
    effects: (fx, a, k, m) => {
      if (k !== 7) return;
      for (const u of held(fx.s, a)) {
        shock(fx, u, 'sgaGain', -0.0027 * m);
        shock(fx, u, 'marginGain', 0.0018 * m);
      }
    },
    ongoing: (fx, _a, m) => add(fx, 'wcDays', 3 * m),
    onFail: (fx, a) => {
      for (const u of held(fx.s, a)) shock(fx, u, 'tempVolume', 0.02);
    },
  },
  {
    id: 'costReset',
    name: 'Cost reset',
    blurb: 'Spans and layers, shared services, a hiring freeze in overhead.',
    scope: 'company',
    duration: 3,
    upfront: 0,
    perQuarter: 3,
    risk: 0.1,
    milestones: [
      { at: 0, text: 'Restructuring announced' },
      { at: 1, text: 'Spans and layers done' },
      { at: 2, text: 'Savings banked', gate: true },
    ],
    payoff: () => 'Cuts a tenth of the overhead above the lean floor, after a restructuring charge the Street looks through. Morale takes a hit.',
    failure: 'Savings leak back as managers rehire around the freeze.',
    effects: (fx, a, k) => {
      if (k === 0) fx.d.costCutProgram = Math.max(fx.d.costCutProgram, 0.1 * (a.fresh ?? 1));
    },
    onFail: (fx, a) => {
      for (const u of held(fx.s, a)) shock(fx, u, 'sga', 0.005);
    },
    blocked: (s) => (s.state.units.some((u, i) => !u.gone && u.sgaRatio > s.state.config.units[i]!.sgaFloor + 0.01) ? null : 'Overhead is already at the lean floor.'),
  },
  {
    id: 'workingCapital',
    name: 'Working capital focus',
    blurb: 'Collect sooner, pay on time instead of early, and stop storing what doesn’t sell.',
    scope: 'company',
    duration: 4,
    upfront: 4,
    perQuarter: 4,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Inventory targets set' },
      { at: 2, text: 'Customer terms renegotiated', gate: true },
      { at: 3, text: 'Ten days out of working capital' },
    ],
    payoff: (s) => `Frees about ${money(sized(s, 190))} of cash for good and saves ${pts(0.0014)} of gross margin in storage and write-offs. A few customers resent the new terms.`,
    failure: 'Customers refuse the new terms. Nothing is freed.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of held(fx.s, a)) {
        shock(fx, u, 'volume', -0.003);
        shock(fx, u, 'marginGain', 0.0014 * m);
      }
    },
    ongoing: (fx, _a, m) => add(fx, 'wcDays', 7 * m),
  },
  {
    id: 'boltOn',
    name: 'Bolt-on M&A program',
    blurb: 'A corporate-development team that buys two small makers in one unit.',
    scope: 'unit',
    duration: 8,
    upfront: 7,
    perQuarter: 6,
    risk: 0.25,
    milestones: [
      { at: 1, text: 'Target list built' },
      { at: 2, text: 'Diligence on the first target', gate: true },
      { at: 3, text: 'First deal closes' },
      { at: 6, text: 'Second deal closes' },
      { at: 7, text: 'Both integrated' },
    ],
    payoff: (s, unitId) => `Two deals of about ${money(0.03 * unitRev(s, unitId))} revenue each, debt-funded at 1.6x revenue, then synergies. Each one adds integration load.`,
    failure: 'Diligence finds problems and the team can’t find a second target worth buying.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k === 3 || k === 6) {
        // A team that has just been through the unit's targets finds smaller ones left.
        const rev = boltRevenue(fx.s, u, a.fresh);
        buy(fx, u, 1.6 * rev, rev, 0.12);
      }
      if (k === 7) shock(fx, u, 'marginGain', 0.003 * m * (1 - synergyShortfall(overload(fx.s))));
    },
    blocked: (s) => (leverage(s) > 3 ? 'Leverage is above 3x. The board won’t fund deals.' : null),
  },
  {
    id: 'platform',
    name: 'R&D platform bet',
    blurb: 'A new technology platform: years of spend, a big prize if it works.',
    scope: 'unit',
    duration: 8,
    upfront: 0,
    perQuarter: 13,
    risk: 0.4,
    milestones: [
      { at: 2, text: 'Lab scale-up' },
      { at: 5, text: 'Platform proof of concept', gate: true },
      { at: 7, text: 'First platform products ship' },
    ],
    payoff: (s, unitId) => `+1.2 pts of annual growth in the unit and 2.3% volume at launch (${money(0.023 * unitRev(s, unitId))} a year).`,
    failure: 'The proof of concept fails. The pipeline takes the write-down.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k < 7) shock(fx, u, 'pipeline', 0.04);
      if (k === 7) {
        shock(fx, u, 'trend', 0.0123 * m);
        shock(fx, u, 'volume', 0.023 * m);
      }
    },
    onFail: (fx, a) => shock(fx, a.unitId!, 'pipeline', -0.15),
  },
  {
    id: 'automation',
    name: 'Plant automation',
    blurb: 'Robotics and vision inspection on the highest-volume lines.',
    scope: 'unit',
    duration: 5,
    upfront: 7,
    perQuarter: 7,
    capex: { at: 1, amount: 105 },
    risk: 0.2,
    milestones: [
      { at: 1, text: 'Equipment ordered' },
      { at: 2, text: 'First line converted', gate: true },
      { at: 4, text: 'All lines converted' },
    ],
    payoff: () => `A lasting ${pts(0.0072)} of unit gross margin. Plant staff worry about their jobs.`,
    failure: 'The first line never hits rate. The equipment is written off as sunk.',
    effects: (fx, a, k, m) => {
      if (k !== 4) return;
      shock(fx, a.unitId!, 'marginGain', 0.0072 * m);
      shock(fx, a.unitId!, 'health', -0.02);
    },
  },
  {
    id: 'customer',
    name: 'Customer experience program',
    blurb: 'Lead times, on-time delivery and a single service desk for one unit’s key accounts.',
    scope: 'unit',
    duration: 4,
    upfront: 2,
    perQuarter: 6,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Service desk live' },
      { at: 2, text: 'Lead times cut', gate: true },
      { at: 3, text: 'On-time delivery above 95%' },
    ],
    payoff: () => 'Wins about 1.5% share in the unit over the following year and lifts morale.',
    failure: 'Lead times don’t move. Customers notice the promise more than the change.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of held(fx.s, a)) {
        shock(fx, u, 'shareLoss', -0.015 * m);
        shock(fx, u, 'health', 0.02);
      }
    },
  },
  {
    id: 'salesExecution',
    name: 'Sales execution',
    blurb: 'One pipeline, one pay plan and one forecast for every sales team in the company.',
    scope: 'company',
    duration: 3,
    upfront: 6,
    perQuarter: 9,
    risk: 0.15,
    milestones: [
      { at: 0, text: 'Every deal in one pipeline' },
      { at: 1, text: 'New pay plan accepted', gate: true },
      { at: 2, text: 'Win rates up' },
    ],
    payoff: (s) => `About +0.7% volume in every unit (${money(0.007 * totalRevenue(s))} a year) and a lasting ${pts(0.0008)} off selling costs. Quick, and it fades from the menu for a while.`,
    failure: 'Your best reps fight the new pay plan, and some leave.',
    effects: (fx, a, k, m) => {
      if (k !== 2) return;
      for (const u of held(fx.s, a)) {
        shock(fx, u, 'volume', 0.003 * m);
        shock(fx, u, 'shareLoss', -0.006 * m);
        shock(fx, u, 'sgaGain', -0.0008 * m);
      }
    },
    onFail: (fx, a) => {
      morale(fx, -1);
      for (const u of held(fx.s, a)) shock(fx, u, 'volume', -0.002);
    },
  },
  {
    id: 'investPeople',
    name: 'Invest in employees and growth',
    blurb: 'Training, career paths and better first-line managers, paid for up front.',
    scope: 'company',
    duration: 5,
    upfront: 4,
    perQuarter: 9,
    risk: 0.12,
    milestones: [
      { at: 1, text: 'First managers trained' },
      { at: 2, text: 'Plants sign on', gate: true },
      { at: 4, text: 'Career paths open to everyone' },
    ],
    payoff: () => 'About +4 points of talent and +5 morale by the end, so fewer people quit, plus a little faster growth in every unit.',
    failure: 'The plants never free people up for it. Everyone remembers the posters.',
    effects: (fx, a, k, m) => {
      if (k >= 1) talent(fx, 0.01 * m);
      if (k === 1 || k === 4) morale(fx, 2.5 * m);
      if (k === 4) for (const u of held(fx.s, a)) shock(fx, u, 'trend', 0.0025 * m);
    },
    onFail: (fx) => morale(fx, -2),
  },
  {
    id: 'productWave',
    name: 'Company-wide product push',
    blurb: 'Every unit takes its best idea to market at the same time, with one launch team.',
    scope: 'company',
    duration: 7,
    upfront: 16,
    perQuarter: 19,
    risk: 0.32,
    milestones: [
      { at: 1, text: 'One idea picked per unit' },
      { at: 4, text: 'Prototypes pass field trials', gate: true },
      { at: 6, text: 'Launch in every unit' },
    ],
    payoff: (s) => `About +1.7% volume in every unit at launch (${money(0.017 * totalRevenue(s))} a year) and faster growth after.`,
    failure: 'Too many launches, one launch team. The trials fail and the labs fall behind.',
    effects: (fx, a, k, m) => {
      for (const u of held(fx.s, a)) {
        if (k < 6) shock(fx, u, 'pipeline', 0.02);
        else {
          shock(fx, u, 'volume', 0.017 * m);
          shock(fx, u, 'trend', 0.0028 * m);
        }
      }
    },
    onFail: (fx, a) => {
      for (const u of held(fx.s, a)) shock(fx, u, 'pipeline', -0.06);
    },
  },
  {
    id: 'international',
    name: 'International expansion',
    blurb: 'Regional headquarters and local sales teams on three continents, for every unit.',
    scope: 'company',
    duration: 8,
    upfront: 16,
    perQuarter: 11,
    capex: { at: 2, amount: 90 },
    risk: 0.3,
    milestones: [
      { at: 1, text: 'Three countries chosen' },
      { at: 3, text: 'Local leaders hired and first orders in', gate: true },
      { at: 4, text: 'Regional offices open' },
      { at: 7, text: 'Every unit selling abroad' },
    ],
    payoff: (s) => `About +1.9% volume in every unit (${money(0.019 * totalRevenue(s))} a year) in faster-growing markets. The new offices take about ${ABROAD_LOAD} of integration load, as a small deal does.`,
    failure: 'The first country never gets past pilot orders. You close the offices.',
    effects: (fx, a, k, m) => {
      if (k === 4) fx.deals.push({ quarter: fx.s.quarter, unitId: '', price: 0, revenue: 0, load: ABROAD_LOAD });
      if (k !== 7) return;
      for (const u of held(fx.s, a)) {
        shock(fx, u, 'volume', 0.019 * m);
        shock(fx, u, 'trend', 0.003 * m);
      }
    },
  },
];

export const INITIATIVE_DEFS: Record<string, InitiativeDef> = Object.fromEntries([...INITIATIVES, ...VENTURES].map((d) => [d.id, d]));
export const initiativeDef = (id: string) => {
  const d = INITIATIVE_DEFS[id];
  if (!d) throw new Error(`Unknown initiative ${id}`);
  return d;
};

/** The program as it runs: a venture whose trial was moved has its own length, milestones and odds. */
export const programOf = (a: Pick<Initiative, 'defId' | 'trial'>): InitiativeDef => (a.trial ? MOVED[a.trial][a.defId]! : initiativeDef(a.defId));

// ------------------------------------------------------------------ bandwidth and orders

/**
 * Management bandwidth: initiatives you can run at once. Two in the first year, three once the
 * team has settled in. A perk of yours can add one (ceo.ts).
 */
export function bandwidth(s: Session): number {
  return (s.quarter >= 4 ? slotsOpen(s) : 2) + levers(s).slots;
}

export const initiativeId = (quarter: number, defId: string, unitId?: string) => `${quarter}-${defId}${unitId ? `-${unitId}` : ''}`;

/** Revenue each deal of a bolt-on program buys, and the integration load it adds. */
const boltRevenue = (s: Session, unitId: string, fresh = 1) => coarse(0.03 * unitRev(s, unitId) * fresh, s.state, false);
export const boltLoad = (s: Session, unitId: string) => dealLoad(s, boltRevenue(s, unitId, freshness(s.initiatives, 'boltOn', unitId, s.quarter).now));

const FIRST_PROGRAMS = 12;
/** Pre-drawn luck for an initiative started this quarter. */
function drawLuck(seed: number, quarter: number, defId: string, unitId?: string): { roll: number; luck: number } {
  // Programs added later draw from places of their own, so older ones keep their luck.
  const place = INITIATIVES.findIndex((d) => d.id === defId);
  const di = isVenture(defId) ? FIRST_PROGRAMS + VENTURES.findIndex((d) => d.id === defId) : place < FIRST_PROGRAMS ? place : 100 + place;
  const core = COMPANY.units.findIndex((u) => u.id === unitId);
  const venture = VENTURES.findIndex((d) => d.id === `venture-${unitId}`);
  const ui = !unitId ? 0 : core >= 0 ? core + 1 : venture >= 0 ? 4 + venture : 20 + (hashOf(unitId) % 97);
  const rng = new Rng(seed * 31337 + quarter * 1013 + di * 71 + ui * 7 + 3);
  rng.next(); // the first draw of nearby seeds is correlated
  const roll = rng.next();
  // Lognormal around plan (mean ~1.0): some programs overdeliver, some barely pay their way.
  const luck = Math.min(2.5, Math.max(0.1, Math.exp(0.7 * rng.normal() - 0.22)));
  return { roll, luck };
}

/** The luck a program started this quarter would get (what a strong exec partly sees in advance). */
export const previewLuck = (s: Session, defId: string, unitId?: string) => drawLuck(s.seed, s.quarter, defId, unitId);

/** The initiatives as they stand for this quarter, once the player's orders are applied. */
export function withOrders(s: Session): Initiative[] {
  const o = s.orders;
  const due = o.trial && o.trial.when !== 'plan' && trialToSet(s);
  const list = s.initiatives.map((a0) => {
    if (a0.status !== 'running') return a0;
    const when = due && due.id === a0.id && o.trial!.id === a0.id ? (o.trial!.when as TrialTime) : undefined;
    const a = when && !trialBlocked(a0, when, s) ? { ...a0, trial: when } : a0;
    if (o.kill.includes(a.id)) return { ...a, status: 'killed' as const, ended: s.quarter };
    if (o.scale.includes(a.id) && a.scale === 1) return { ...a, scale: 1.5, scaledAt: s.quarter };
    return a;
  });
  for (const st of o.start) {
    // Replayed without the venture behind it, a unit (and any program in it) never was.
    if (st.unitId && !everyUnitId(s.state).includes(st.unitId)) continue;
    const id = initiativeId(s.quarter, st.defId, st.unitId);
    if (list.some((a) => a.id === id)) continue;
    const a: Initiative = { id, defId: st.defId, start: s.quarter, scale: 1, status: 'running', ...drawLuck(s.seed, s.quarter, st.defId, st.unitId), log: [] };
    if (st.unitId) a.unitId = st.unitId;
    if (st.by) a.by = st.by;
    const fresh = freshness(s.initiatives, st.defId, st.unitId, s.quarter).now;
    if (fresh < 1) a.fresh = fresh;
    const you = isVenture(st.defId) ? 1 : programPay(s, st.defId);
    if (you !== 1) a.you = you;
    list.push(a);
  }
  return list;
}

/** A program that pays off uses up this much of its freshness: the easy gains are gone. */
export const FRESH_USED = 0.5;
/** What its company-wide (or one-unit) twin leaves of it. */
export const KIN_USED = 0.7;
export const KIN: Record<string, string> = { sales: 'salesExecution', salesExecution: 'sales', product: 'productWave', productWave: 'product', region: 'international', international: 'region' };
/** Quarters for a used program to be fully fresh again. */
export const FRESH_QUARTERS = 10;

/**
 * How fresh a program is in a unit (or company-wide): the share of its plan it would find if started
 * now. Finishing one halves what it started with, and it recovers in a straight line from there.
 * A program that failed or was killed found nothing, so it uses nothing up.
 */
export function freshness(list: Initiative[], defId: string, unitId: string | undefined, quarter: number): { now: number; fullAt: number | null } {
  let out: { now: number; fullAt: number | null } = { now: 1, fullAt: null };
  const latest = (hit: (a: Initiative) => boolean) => list.filter((a) => a.status === 'done' && hit(a)).sort((a, b) => b.ended! - a.ended!)[0];
  const use = (last: Initiative | undefined, used: number) => {
    if (!last) return;
    const level = used * (last.fresh ?? 1);
    const from = last.ended! + 1;
    const now = Math.min(1, level + ((1 - level) * Math.max(0, quarter - from)) / FRESH_QUARTERS);
    if (now < out.now) out = { now, fullAt: from + FRESH_QUARTERS };
  };
  use(latest((a) => a.defId === defId && a.unitId === unitId), FRESH_USED);
  // The company-wide version of a unit program works the same ground, and the other way round.
  use(latest((a) => a.defId === KIN[defId]), KIN_USED);
  return out;
}

export const running = (list: Initiative[]) => list.filter((a) => a.status === 'running');

/** Slots still free this quarter, after the player's orders. */
export function freeSlots(s: Session): number {
  return bandwidth(s) - running(withOrders(s)).length;
}

/** Why a program can't start this quarter, or null if it can. */
export function cannotStart(s: Session, defId: string, unitId?: string): string | null {
  const def = initiativeDef(defId);
  if (def.scope === 'unit' && !unitId) return 'Pick a unit.';
  if (unitId && s.state.units.find((u) => u.id === unitId)?.gone) return 'You no longer own this unit.';
  const list = withOrders(s);
  if (running(list).some((a) => a.defId === defId && a.unitId === unitId)) return 'Already running.';
  if (freeSlots(s) <= 0) return 'No bandwidth left. Kill or finish something first.';
  return def.blocked?.(s, list) ?? null;
}

/** What whoever runs a program does to its odds of failing: 1 for an ordinary leader. Ventures go by the CTO's own rules. */
export const leaderFactor = (s: Session, defId: string, unitId?: string): number => (isVenture(defId) || s.neutralTeam ? 1 : gateFactor(programLeader(s.team, PROGRAM_ROLE[defId] ?? 'coo', unitId).skills.leadership));
/** Odds it fails at its gate: less under a good leader or if scaled up, more when the team is over its integration capacity (`over`). */
export const effectiveRisk = (def: InitiativeDef, a: Pick<Initiative, 'scale' | 'unitId'>, over = 0, s?: Session) => Math.max(0, (s && def.riskNow ? def.riskNow(s) : def.risk) * (s ? leaderFactor(s, def.id, a.unitId) * (isVenture(def.id) ? 1 : programRisk(s, def.id)) : 1) + gateStrain(def.id, over) - (a.scale > 1 ? SCALE_RISK : 0));
const gateOf = (def: InitiativeDef) => def.milestones.find((m) => m.gate)?.at ?? -1;
/** Does it fail at its gate? Decided by the pre-drawn roll. */
export const failsAtGate = (def: InitiativeDef, a: Initiative, over = 0, s?: Session) => a.roll < effectiveRisk(def, a, over, s);

/** Payoff multiple vs plan: execution luck, more if scaled up, less when it was started stale. */
export const payoffMultiple = (a: Initiative) => a.luck * (a.scale > 1 ? SCALE_PAYOFF : 1) * (a.fresh ?? 1) * (a.you ?? 1);

/** Unit programs were priced for a unit half the company's size; the average unit is now a third of it. */
const UNIT_COST = 0.7;
/** New ventures cost what their own numbers say. */
const VENTURE_COST = 0.75;
const programSize = (s: Session, defId: string, unitId?: string) => programCost(s, defId) * (unitId ? (isVenture(defId) ? VENTURE_COST : UNIT_COST) * unitCostScale(s, unitId) : 1);

/** Cost of one quarter of the program ($M). */
export function quarterCost(s: Session, a: Initiative, k: number): { opex: number; capex: number } {
  const def = programOf(a);
  const scaled = a.scale > 1 && a.scaledAt !== undefined && s.quarter >= a.scaledAt ? SCALE_COST : 1;
  const size = programSize(s, a.defId, a.unitId);
  let opex = sized(s, def.perQuarter * size) * scaled;
  // The extra quarter is paid for when you order it: two quarters before the trial it buys.
  if (a.trial === 'late' && k === gateOf(def) - 2) opex *= EXTRA_COST;
  if (k === 0) opex += sized(s, def.upfront * size);
  const capex = def.capex && def.capex.at === k ? sized(s, def.capex.amount * size) * (a.scale > 1 ? 1.25 : 1) : 0;
  return { opex, capex };
}

/** A program this big (its whole cost as a share of a year's sales) re-rates the stock when it fails or lands far from plan. Smaller ones only move the business. */
const BIG_PROGRAM = 0.006;
/** The re-rating of a program twice that size or more, when it fails, and at most when it beats or misses its plan. */
const PROGRAM_FAILED = -0.04;
const PROGRAM_SWING = 0.03;

/** What the end of a program does to the P/E: nothing unless it was big, and failed or landed far from plan. New ventures have their own value on the Street. */
export function programRerating(s: Session, a: Initiative, failed: boolean): number {
  if (isVenture(a.defId)) return 0;
  const c = planCost(s, programOf(a), a.unitId);
  const size = (c.opex + c.capex) / Math.max(1, s.state.units.reduce((t, u) => t + 4 * u.quarterlyRevenue, 0));
  if (size < BIG_PROGRAM) return 0;
  const weight = Math.min(1, size / (2 * BIG_PROGRAM));
  if (failed) return PROGRAM_FAILED * weight;
  const off = payoffMultiple(a) - 1;
  return Math.abs(off) < 0.15 ? 0 : PROGRAM_SWING * weight * clamp(off / 0.5, -1, 1);
}

/** The end of a big program, as news. */
function rerateProgram(fx: Fx, a: Initiative, failed: boolean): void {
  const v = programRerating(fx.s, a, failed);
  if (!v) return;
  add(fx, 'sentiment', v);
  fx.news.push({ name: `the ${failed ? 'failure' : v > 0 ? 'success' : 'weak result'} of ${midSentence(programOf(a).name)}`, v, yours: true });
}

/**
 * This quarter's effects of every initiative: costs while running, milestone effects, the payoff,
 * and the lasting effects of those already done.
 */
export function applyInitiatives(fx: Fx, list: Initiative[]): void {
  const s = fx.s;
  const over = overload(s);
  for (const a of list) booked(fx.d, initiativeTitle(a), () => {
    const def = programOf(a);
    const before = fx.later.length;
    if (a.status === 'done') {
      def.ongoing?.(fx, a, payoffMultiple(a));
      return;
    }
    if (a.status !== 'running') return;
    const k = s.quarter - a.start;
    const cost = quarterCost(s, a, k);
    add(fx, 'investment', cost.opex);
    if (cost.capex) add(fx, 'capex', cost.capex);
    if (k === gateOf(def) && failsAtGate(def, a, over, s)) {
      def.onFail?.(fx, a);
      rerateProgram(fx, a, true);
      return;
    }
    def.effects(fx, a, k, payoffMultiple(a));
    if (k === def.duration - 1) {
      def.ongoing?.(fx, a, payoffMultiple(a));
      rerateProgram(fx, a, false);
    }
    for (let i = before; i < fx.later.length; i++) (fx.later[i] as Pending).cause = { quarter: a.start, title: initiativeTitle(a), choice: `Start ${def.name}` };
  });
}

/** After the quarter closes: milestones reached, failures, completions. */
export function advanceInitiatives(s: Session, list: Initiative[]): Initiative[] {
  const q = s.quarter; // the quarter just played
  const over = overload(s);
  return list.map((a0) => {
    const a = { ...a0, log: [...a0.log] };
    const def = programOf(a);
    if (a.status === 'killed' && a.ended === q) {
      a.log.push({ quarter: q, text: 'Killed. Costs stop; what it already delivered stays.', tone: 'neutral' });
      return a;
    }
    // Launched as ordered, or by the CTO.
    const o = s.orders.launch;
    if (o?.id === a.id && a.status === 'done' && !a.launch) {
      a.launch = { how: o.how, quarter: q, ...(o.by ? { by: o.by } : {}) };
      a.log.push({ quarter: q, text: launchText(a, s), tone: 'good' });
      return a;
    }
    if (a.status !== 'running') return a;
    const k = q - a.start;
    if (k === 0) a.log.push({ quarter: q, text: 'Started.', tone: 'neutral' });
    // Held early, its result this quarter says it all.
    if (a.trial === 'late' && s.orders.trial?.id === a.id) a.log.push({ quarter: q, text: 'You gave it one more quarter before the trial.', tone: 'neutral' });
    if (a.scaledAt === q) a.log.push({ quarter: q, text: 'Scaled up: more people and budget.', tone: 'neutral' });
    if (k === gateOf(def) && failsAtGate(def, a, over, s)) {
      a.status = 'failed';
      a.ended = q;
      // A venture is written off in full: the work so far and the shutdown.
      const spent = isVenture(a.defId) ? windDown(s) + Array.from({ length: k + 1 }, (_, i) => quarterCost({ ...s, quarter: a.start + i }, a, i).opex).reduce((t, x) => t + x, 0) : 0;
      a.log.push({ quarter: q, text: `Failed at “${def.milestones.find((m) => m.gate)!.text}”. ${def.failure}${spent ? ` You write off about ${money(spent)}.` : ''}`, tone: 'bad' });
      return a;
    }
    for (const m of def.milestones) if (m.at === k && k !== def.duration - 1) a.log.push({ quarter: q, text: m.gate && isVenture(a.defId) ? `The trial worked. You can launch it in ${quarterTag(a.start + def.duration)}.` : `${m.text}.`, tone: 'good' });
    if (k === def.duration - 1) {
      a.status = 'done';
      a.ended = q;
      if (isVenture(a.defId)) {
        a.log.push({ quarter: q, text: 'It works. Ready to launch.', tone: 'good' });
        return a;
      }
      const m = payoffMultiple(a);
      const verdict = m >= 1.15 ? 'ahead of plan' : m >= 0.85 ? 'about as planned' : m >= 0.5 ? 'short of plan' : 'well short of plan';
      a.log.push({ quarter: q, text: `Done: paid off ${verdict} (${Math.round(m * 100)}% of plan).`, tone: m >= 0.85 ? 'good' : m >= 0.5 ? 'neutral' : 'bad' });
    }
    return a;
  });
}

/** Quarters completed and the next milestone, for the briefing's progress bars. */
export function progress(s: Session, a: Initiative): { done: number; total: number; next: Milestone | null } {
  const def = programOf(a);
  const done = Math.min(def.duration, (a.ended !== undefined ? a.ended + 1 : s.quarter) - a.start);
  const next = a.status === 'running' ? (def.milestones.find((m) => m.at >= done) ?? null) : null;
  return { done, total: def.duration, next };
}

/** How much bigger or smaller the market is than first hoped, in %. */
export const marketGap = (a: Initiative) => Math.round(100 * (payoffMultiple(a) - 1));
/** The market's true size, which you learn once you are in it, against what you hoped. */
function marketText(a: Initiative): string {
  const gap = marketGap(a);
  if (Math.abs(gap) < 5) return 'The first orders say the market is about as big as you hoped.';
  return `The first orders say the market is ${Math.abs(gap)}% ${gap > 0 ? 'bigger' : 'smaller'} than you hoped.`;
}

/** Where a program stands, in a word or two. A venture that worked is a business, not just "done". */
export function statusLabel(a: Initiative): string {
  if (a.status === 'done' && isVenture(a.defId)) return !a.launch ? 'Ready to launch' : a.launch.how === 'own' ? 'Its own unit' : a.launch.how === 'fold' ? 'Folded in' : 'Licensed out';
  return { running: 'Running', done: 'Done', failed: 'Failed', killed: 'Killed' }[a.status];
}

/** How a venture was launched, in a line, and how big its market turned out. */
export function launchText(a: Initiative, s: Pick<Session, 'state'>): string {
  const how = a.launch!.how;
  const done = how === 'own' ? 'Opened as a unit of its own.' : how === 'fold' ? `Folded into ${unitDef(homeUnit(s, a.defId))!.short}.` : 'Licensed to others, for a royalty.';
  return `${done} ${marketText(a)}`;
}

export function initiativeTitle(a: Initiative): string {
  const def = programOf(a);
  if (isVenture(a.defId)) return `New venture: ${def.name}`;
  if (!a.unitId) return def.name;
  return `${def.name}: ${unitDef(a.unitId)?.short ?? a.unitId}`;
}

/** Plan costs ($M) of a program at today's size: up front, each quarter, any capex, and the running total. */
export function planCost(s: Session, def: InitiativeDef, unitId?: string): { upfront: number; perQuarter: number; opex: number; capex: number } {
  const size = programSize(s, def.id, unitId);
  const upfront = sized(s, def.upfront * size);
  const perQuarter = sized(s, def.perQuarter * size);
  return { upfront, perQuarter, opex: upfront + perQuarter * def.duration, capex: def.capex ? sized(s, def.capex.amount * size) : 0 };
}
