/**
 * Strategic initiatives: the proactive layer (design doc §3a). Multi-quarter programs the player
 * picks from a menu and runs in a few "management bandwidth" slots. Each has an upfront and a
 * per-quarter cost, a duration, milestones, a gate where it can fail, and a payoff that lands
 * through the same engine levers as everything else. Start, scale up or kill at the start of any
 * quarter. Everything is pre-drawn from the seed, so a replay without an initiative is exact.
 */
import { industrialCompany as COMPANY } from '../data/industrial';
import { Rng } from '../engine/rng';
import { netDebt, ttmEbitda } from '../engine/metrics';
import { add, price, shock, type Fx } from './fx';
import { money } from './format';
import type { Session } from './session';
import type { Role } from './execs';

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
  /** Why it can't start now, if it can't. */
  blocked?(s: Session): string | null;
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
  /** Times the same program already paid off in the same place: each repeat finds half as much. */
  repeat?: number;
  log: InitiativeEvent[];
  /** Started by an exec on autopilot (the COO fills free slots), not by you. */
  by?: Role;
}

/** What the player asked for at the start of this quarter. */
export interface Orders {
  start: { defId: string; unitId?: string; by?: Role }[];
  scale: string[];
  kill: string[];
}

export const emptyOrders = (): Orders => ({ start: [], scale: [], kill: [] });

/** Scaling up: costs 60% more a quarter from then on, pays off 40% more, a little less risk. */
export const SCALE_COST = 1.6;
export const SCALE_PAYOFF = 1.4;
export const SCALE_RISK = 0.05;

// ------------------------------------------------------------------ helpers

const totalRevenue = (s: Session) => s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
/** A $M amount scaled to the company's size (base is for $10B of revenue), rounded to $1M. */
export const sized = (s: Session, base: number) => (base <= 0 ? 0 : Math.max(1, Math.round((base * totalRevenue(s)) / 10000)));
const unitRev = (s: Session, id?: string) => 4 * (s.state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0);
/** A unit program's cost scales with the unit it targets: a small unit is cheaper to change, but not in proportion. */
export const unitCostScale = (s: Session, id?: string) => (id ? 0.25 + (0.75 * COMPANY.units.length * unitRev(s, id)) / Math.max(1, totalRevenue(s)) : 1);
const allUnits = () => COMPANY.units.map((u) => u.id);
const units = (a: Initiative) => (a.unitId ? [a.unitId] : allUnits());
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
    upfront: 6,
    perQuarter: 5,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Deal desk set up' },
      { at: 2, text: 'Price waterfall mapped', gate: true },
      { at: 3, text: 'New price lists live' },
    ],
    payoff: () => `About +2% realized price in the unit and a lasting ${pts(0.006)} of gross margin from less leakage. If it lands badly, customers push back and shop around.`,
    failure: 'Sales pushes back and the new lists never stick. The costs are sunk.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of units(a)) {
        price(fx, u, 0.02 * m);
        shock(fx, u, 'marginGain', 0.006 * m);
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
    upfront: 15,
    perQuarter: 7,
    risk: 0.2,
    milestones: [
      { at: 1, text: 'Profit by product line mapped' },
      { at: 3, text: 'Tail products exited', gate: true },
      { at: 5, text: 'Plants re-laid out' },
    ],
    payoff: () => `Gives up about 3% of the unit’s volume, then adds a lasting ${pts(0.022)} of gross margin and trims SG&A.`,
    failure: 'The tail is cut but the plants never get simpler. You lose the volume without the margin.',
    effects: (fx, a, k, m) => {
      for (const u of units(a)) {
        if (k === 3) {
          shock(fx, u, 'volume', -0.03);
          shock(fx, u, 'health', -0.04);
        }
        if (k === 5) {
          shock(fx, u, 'marginGain', 0.022 * m);
          shock(fx, u, 'sgaGain', -0.005 * m);
        }
      }
    },
    onFail: (fx, a) => {
      for (const u of units(a)) shock(fx, u, 'volume', -0.02);
    },
  },
  {
    id: 'product',
    name: 'New product push',
    blurb: 'A dedicated team takes the strongest program in one unit to market.',
    scope: 'unit',
    duration: 6,
    upfront: 15,
    perQuarter: 15,
    risk: 0.3,
    milestones: [
      { at: 1, text: 'Team staffed' },
      { at: 3, text: 'Prototype passes field trials', gate: true },
      { at: 5, text: 'Launch' },
    ],
    payoff: (s, unitId) => `About +5% unit volume at launch (${money(0.05 * unitRev(s, unitId))} a year) and faster growth after.`,
    failure: 'Field trials fail. Half the team goes back to the core lab.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k < 5) shock(fx, u, 'pipeline', 0.05);
      if (k === 5) {
        shock(fx, u, 'volume', 0.05 * m);
        shock(fx, u, 'trend', 0.008 * m);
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
    upfront: 20,
    perQuarter: 10,
    capex: { at: 2, amount: 120 },
    risk: 0.3,
    milestones: [
      { at: 1, text: 'Market study done' },
      { at: 2, text: 'Plant site bought' },
      { at: 4, text: 'First distributor contracts signed', gate: true },
      { at: 7, text: 'Local plant running' },
    ],
    payoff: (s, unitId) => `About +6% unit volume (${money(0.06 * unitRev(s, unitId))} a year) in a faster-growing market.`,
    failure: 'Distributors won’t commit. You keep a plant site you can’t use.',
    effects: (fx, a, k, m) => {
      if (k !== 7) return;
      shock(fx, a.unitId!, 'volume', 0.06 * m);
      shock(fx, a.unitId!, 'trend', 0.01 * m);
    },
  },
  {
    id: 'sales',
    name: 'Sales force expansion',
    blurb: 'New reps and key-account managers aimed at segments you don’t cover.',
    scope: 'unit',
    duration: 4,
    upfront: 5,
    perQuarter: 15,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Reps hired' },
      { at: 2, text: 'Reps trained and in the field', gate: true },
      { at: 3, text: 'New accounts closing' },
    ],
    payoff: () => 'Wins about 3% share over the following year, plus 1% volume at once.',
    failure: 'Attrition among the new reps. The accounts never close.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      shock(fx, a.unitId!, 'volume', 0.01 * m);
      shock(fx, a.unitId!, 'shareLoss', -0.03 * m);
    },
  },
  {
    id: 'digital',
    name: 'Digital / IT modernization',
    blurb: 'One ERP, one data platform, automated order-to-cash.',
    scope: 'company',
    duration: 8,
    upfront: 25,
    perQuarter: 18,
    risk: 0.3,
    milestones: [
      { at: 2, text: 'Data platform live' },
      { at: 4, text: 'ERP cutover', gate: true },
      { at: 7, text: 'Order-to-cash automated' },
    ],
    payoff: () => `For good: takes ${pts(0.009)} of revenue out of SG&A, adds ${pts(0.004)} of gross margin, and 4 days of working capital.`,
    failure: 'The ERP cutover goes badly: shipments slip for a quarter.',
    effects: (fx, a, k, m) => {
      if (k !== 7) return;
      for (const u of units(a)) {
        shock(fx, u, 'sgaGain', -0.009 * m);
        shock(fx, u, 'marginGain', 0.004 * m);
      }
    },
    ongoing: (fx, _a, m) => add(fx, 'wcDays', 4 * m),
    onFail: (fx, a) => {
      for (const u of units(a)) shock(fx, u, 'tempVolume', 0.02);
    },
  },
  {
    id: 'costReset',
    name: 'Cost reset',
    blurb: 'Spans and layers, shared services, a hiring freeze in overhead.',
    scope: 'company',
    duration: 3,
    upfront: 0,
    perQuarter: 5,
    risk: 0.1,
    milestones: [
      { at: 0, text: 'Restructuring announced' },
      { at: 1, text: 'Spans and layers done' },
      { at: 2, text: 'Savings banked', gate: true },
    ],
    payoff: () => 'Cuts a quarter of the overhead above the lean floor, after a restructuring charge the Street looks through. Morale takes a hit.',
    failure: 'Savings leak back as managers rehire around the freeze.',
    effects: (fx, _a, k) => {
      if (k === 0) fx.d.costCutProgram = Math.max(fx.d.costCutProgram, 0.25);
    },
    onFail: (fx, a) => {
      for (const u of units(a)) shock(fx, u, 'sga', 0.005);
    },
    blocked: (s) => (s.state.units.some((u, i) => u.sgaRatio > COMPANY.units[i]!.sgaFloor + 0.01) ? null : 'Overhead is already at the lean floor.'),
  },
  {
    id: 'workingCapital',
    name: 'Working-capital program',
    blurb: 'Tighter terms, vendor-managed inventory, fewer stocking points.',
    scope: 'company',
    duration: 4,
    upfront: 5,
    perQuarter: 6,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Inventory targets set' },
      { at: 2, text: 'Customer terms renegotiated', gate: true },
      { at: 3, text: 'Ten days out of working capital' },
    ],
    payoff: (s) => `Frees about ${money(sized(s, 270))} of cash for good and saves ${pts(0.002)} of gross margin in storage and write-offs. A few customers resent the new terms.`,
    failure: 'Customers refuse the new terms. Nothing is freed.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of units(a)) {
        shock(fx, u, 'volume', -0.003);
        shock(fx, u, 'marginGain', 0.002 * m);
      }
    },
    ongoing: (fx, _a, m) => add(fx, 'wcDays', 10 * m),
  },
  {
    id: 'boltOn',
    name: 'Bolt-on M&A program',
    blurb: 'A corporate-development team that buys two small makers in one unit.',
    scope: 'unit',
    duration: 8,
    upfront: 10,
    perQuarter: 8,
    risk: 0.25,
    milestones: [
      { at: 1, text: 'Target list built' },
      { at: 2, text: 'Diligence on the first target', gate: true },
      { at: 3, text: 'First deal closes' },
      { at: 6, text: 'Second deal closes' },
      { at: 7, text: 'Both integrated' },
    ],
    payoff: (s, unitId) => `Two deals of about ${money(0.03 * unitRev(s, unitId))} revenue each, debt-funded at 2x revenue, then synergies.`,
    failure: 'Diligence finds problems and the team can’t find a second target worth buying.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k === 3 || k === 6) {
        const rev = Math.round((0.03 * unitRev(fx.s, u)) / 5) * 5;
        const cost = 2 * rev;
        const ex = (fx.d.extras ??= {});
        if (ex.acquisition && ex.acquisition.unitId !== u) return; // one deal team at a time
        ex.acquisition = ex.acquisition
          ? { unitId: u, price: ex.acquisition.price + cost, annualRevenue: ex.acquisition.annualRevenue + rev }
          : { unitId: u, price: cost, annualRevenue: rev };
        fx.d.debtChange += cost;
      }
      if (k === 7) shock(fx, u, 'marginGain', 0.01 * m);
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
    perQuarter: 18,
    risk: 0.4,
    milestones: [
      { at: 2, text: 'Lab scale-up' },
      { at: 5, text: 'Platform proof of concept', gate: true },
      { at: 7, text: 'First platform products ship' },
    ],
    payoff: (s, unitId) => `+2 pts of annual growth in the unit and 4% volume at launch (${money(0.04 * unitRev(s, unitId))} a year).`,
    failure: 'The proof of concept fails. The pipeline takes the write-down.',
    effects: (fx, a, k, m) => {
      const u = a.unitId!;
      if (k < 7) shock(fx, u, 'pipeline', 0.04);
      if (k === 7) {
        shock(fx, u, 'trend', 0.02 * m);
        shock(fx, u, 'volume', 0.04 * m);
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
    upfront: 10,
    perQuarter: 10,
    capex: { at: 1, amount: 150 },
    risk: 0.2,
    milestones: [
      { at: 1, text: 'Equipment ordered' },
      { at: 2, text: 'First line converted', gate: true },
      { at: 4, text: 'All lines converted' },
    ],
    payoff: () => `A lasting ${pts(0.012)} of unit gross margin. Plant staff worry about their jobs.`,
    failure: 'The first line never hits rate. The equipment is written off as sunk.',
    effects: (fx, a, k, m) => {
      if (k !== 4) return;
      shock(fx, a.unitId!, 'marginGain', 0.012 * m);
      shock(fx, a.unitId!, 'health', -0.02);
    },
  },
  {
    id: 'customer',
    name: 'Customer experience program',
    blurb: 'Lead times, on-time delivery and a single service desk for one unit’s key accounts.',
    scope: 'unit',
    duration: 4,
    upfront: 3,
    perQuarter: 8,
    risk: 0.15,
    milestones: [
      { at: 1, text: 'Service desk live' },
      { at: 2, text: 'Lead times cut', gate: true },
      { at: 3, text: 'On-time delivery above 95%' },
    ],
    payoff: () => 'Wins about 2.7% share in the unit over the following year and lifts morale.',
    failure: 'Lead times don’t move. Customers notice the promise more than the change.',
    effects: (fx, a, k, m) => {
      if (k !== 3) return;
      for (const u of units(a)) {
        shock(fx, u, 'shareLoss', -0.027 * m);
        shock(fx, u, 'health', 0.02);
      }
    },
  },
];

export const INITIATIVE_DEFS: Record<string, InitiativeDef> = Object.fromEntries(INITIATIVES.map((d) => [d.id, d]));
export const initiativeDef = (id: string) => {
  const d = INITIATIVE_DEFS[id];
  if (!d) throw new Error(`Unknown initiative ${id}`);
  return d;
};

// ------------------------------------------------------------------ bandwidth and orders

/**
 * Management bandwidth: initiatives you can run at once. Two in the first year, three once the
 * team has settled in. CEO skills (a later milestone) add to this.
 */
export function bandwidth(s: Session): number {
  return s.quarter >= 4 ? 3 : 2;
}

export const initiativeId = (quarter: number, defId: string, unitId?: string) => `${quarter}-${defId}${unitId ? `-${unitId}` : ''}`;

/** Pre-drawn luck for an initiative started this quarter. */
function drawLuck(seed: number, quarter: number, defId: string, unitId?: string): { roll: number; luck: number } {
  const di = INITIATIVES.findIndex((d) => d.id === defId);
  const ui = unitId ? COMPANY.units.findIndex((u) => u.id === unitId) + 1 : 0;
  const rng = new Rng(seed * 31337 + quarter * 1013 + di * 71 + ui * 7 + 3);
  rng.next(); // the first draw of nearby seeds is correlated
  const roll = rng.next();
  // Lognormal around plan (mean ~1.0): some programs overdeliver, some barely pay their way.
  const luck = Math.min(2.5, Math.max(0.15, Math.exp(0.55 * rng.normal() - 0.15)));
  return { roll, luck };
}

/** The luck a program started this quarter would get (what a strong exec partly sees in advance). */
export const previewLuck = (s: Session, defId: string, unitId?: string) => drawLuck(s.seed, s.quarter, defId, unitId);

/** The initiatives as they stand for this quarter, once the player's orders are applied. */
export function withOrders(s: Session): Initiative[] {
  const o = s.orders;
  const list = s.initiatives.map((a) => {
    if (a.status !== 'running') return a;
    if (o.kill.includes(a.id)) return { ...a, status: 'killed' as const, ended: s.quarter };
    if (o.scale.includes(a.id) && a.scale === 1) return { ...a, scale: 1.5, scaledAt: s.quarter };
    return a;
  });
  for (const st of o.start) {
    const id = initiativeId(s.quarter, st.defId, st.unitId);
    if (list.some((a) => a.id === id)) continue;
    const a: Initiative = { id, defId: st.defId, start: s.quarter, scale: 1, status: 'running', ...drawLuck(s.seed, s.quarter, st.defId, st.unitId), log: [] };
    if (st.unitId) a.unitId = st.unitId;
    if (st.by) a.by = st.by;
    const repeat = timesDone(s.initiatives, st.defId, st.unitId);
    if (repeat) a.repeat = repeat;
    list.push(a);
  }
  return list;
}

/** How often this program has already paid off in this unit (or company-wide). */
export const timesDone = (list: Initiative[], defId: string, unitId?: string) => list.filter((a) => a.status === 'done' && a.defId === defId && a.unitId === unitId).length;
/** What a repeat still finds: the easy gains are gone. */
export const REPEAT_PAYOFF = 0.5;
export const repeatFactor = (times = 0) => Math.pow(REPEAT_PAYOFF, times);

export const running = (list: Initiative[]) => list.filter((a) => a.status === 'running');

/** Slots still free this quarter, after the player's orders. */
export function freeSlots(s: Session): number {
  return bandwidth(s) - running(withOrders(s)).length;
}

/** Why a program can't start this quarter, or null if it can. */
export function cannotStart(s: Session, defId: string, unitId?: string): string | null {
  const def = initiativeDef(defId);
  if (def.scope === 'unit' && !unitId) return 'Pick a unit.';
  const list = withOrders(s);
  if (running(list).some((a) => a.defId === defId && a.unitId === unitId)) return 'Already running.';
  if (freeSlots(s) <= 0) return 'No bandwidth left. Kill or finish something first.';
  return def.blocked?.(s) ?? null;
}

export const effectiveRisk = (def: InitiativeDef, a: Initiative) => Math.max(0, def.risk - (a.scale > 1 ? SCALE_RISK : 0));
const gateOf = (def: InitiativeDef) => def.milestones.find((m) => m.gate)?.at ?? -1;
/** Does it fail at its gate? Decided by the pre-drawn roll. */
export const failsAtGate = (def: InitiativeDef, a: Initiative) => a.roll < effectiveRisk(def, a);

/** Payoff multiple vs plan: execution luck, more if scaled up, less for a repeat in the same place. */
export const payoffMultiple = (a: Initiative) => a.luck * (a.scale > 1 ? SCALE_PAYOFF : 1) * repeatFactor(a.repeat);

/** Unit programs were priced for a unit half the company's size; the average unit is now a third of it. */
const UNIT_COST = 0.75;
const programSize = (s: Session, unitId?: string) => (unitId ? UNIT_COST * unitCostScale(s, unitId) : 1);

/** Cost of one quarter of the program ($M). */
export function quarterCost(s: Session, a: Initiative, k: number): { opex: number; capex: number } {
  const def = initiativeDef(a.defId);
  const scaled = a.scale > 1 && a.scaledAt !== undefined && s.quarter >= a.scaledAt ? SCALE_COST : 1;
  const size = programSize(s, a.unitId);
  let opex = sized(s, def.perQuarter * size) * scaled;
  if (k === 0) opex += sized(s, def.upfront * size);
  const capex = def.capex && def.capex.at === k ? sized(s, def.capex.amount * size) * (a.scale > 1 ? 1.25 : 1) : 0;
  return { opex, capex };
}

/**
 * This quarter's effects of every initiative: costs while running, milestone effects, the payoff,
 * and the lasting effects of those already done.
 */
export function applyInitiatives(fx: Fx, list: Initiative[]): void {
  const s = fx.s;
  for (const a of list) {
    const def = initiativeDef(a.defId);
    if (a.status === 'done') {
      def.ongoing?.(fx, a, payoffMultiple(a));
      continue;
    }
    if (a.status !== 'running') continue;
    const k = s.quarter - a.start;
    const cost = quarterCost(s, a, k);
    add(fx, 'investment', cost.opex);
    if (cost.capex) add(fx, 'capex', cost.capex);
    if (k === gateOf(def) && failsAtGate(def, a)) {
      def.onFail?.(fx, a);
      continue;
    }
    def.effects(fx, a, k, payoffMultiple(a));
    if (k === def.duration - 1) def.ongoing?.(fx, a, payoffMultiple(a));
  }
}

/** After the quarter closes: milestones reached, failures, completions. */
export function advanceInitiatives(s: Session, list: Initiative[]): Initiative[] {
  const q = s.quarter; // the quarter just played
  return list.map((a0) => {
    const a = { ...a0, log: [...a0.log] };
    const def = initiativeDef(a.defId);
    if (a.status === 'killed' && a.ended === q) {
      a.log.push({ quarter: q, text: 'Killed. Costs stop; what it already delivered stays.', tone: 'neutral' });
      return a;
    }
    if (a.status !== 'running') return a;
    const k = q - a.start;
    if (k === 0) a.log.push({ quarter: q, text: 'Started.', tone: 'neutral' });
    if (a.scaledAt === q) a.log.push({ quarter: q, text: 'Scaled up: more people and budget.', tone: 'neutral' });
    if (k === gateOf(def) && failsAtGate(def, a)) {
      a.status = 'failed';
      a.ended = q;
      a.log.push({ quarter: q, text: `Failed at “${def.milestones.find((m) => m.gate)!.text}”. ${def.failure}`, tone: 'bad' });
      return a;
    }
    for (const m of def.milestones) if (m.at === k && k !== def.duration - 1) a.log.push({ quarter: q, text: `${m.text}.`, tone: 'good' });
    if (k === def.duration - 1) {
      a.status = 'done';
      a.ended = q;
      const m = payoffMultiple(a);
      const verdict = m >= 1.15 ? 'ahead of plan' : m >= 0.85 ? 'about to plan' : m >= 0.5 ? 'short of plan' : 'well short of plan';
      a.log.push({ quarter: q, text: `Done: paid off ${verdict} (${Math.round(m * 100)}% of plan).`, tone: m >= 0.85 ? 'good' : m >= 0.5 ? 'neutral' : 'bad' });
    }
    return a;
  });
}

/** Quarters completed and the next milestone, for the briefing's progress bars. */
export function progress(s: Session, a: Initiative): { done: number; total: number; next: Milestone | null } {
  const def = initiativeDef(a.defId);
  const done = Math.min(def.duration, (a.ended !== undefined ? a.ended + 1 : s.quarter) - a.start);
  const next = a.status === 'running' ? (def.milestones.find((m) => m.at >= done) ?? null) : null;
  return { done, total: def.duration, next };
}

export function initiativeTitle(a: Initiative): string {
  const def = initiativeDef(a.defId);
  if (!a.unitId) return def.name;
  return `${def.name}: ${COMPANY.units.find((u) => u.id === a.unitId)?.short ?? a.unitId}`;
}

/** Plan costs ($M) of a program at today's size: up front, each quarter, any capex, and the running total. */
export function planCost(s: Session, def: InitiativeDef, unitId?: string): { upfront: number; perQuarter: number; opex: number; capex: number } {
  const size = programSize(s, unitId);
  const upfront = sized(s, def.upfront * size);
  const perQuarter = sized(s, def.perQuarter * size);
  return { upfront, perQuarter, opex: upfront + perQuarter * def.duration, capex: def.capex ? sized(s, def.capex.amount * size) : 0 };
}
