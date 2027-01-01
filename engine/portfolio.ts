import type { BusinessUnitConfig, BusinessUnitState, CompanyState, DealOrder, DecisionExtras, EngineParams, ExitOrder, InterestBill, LaunchOrder, PortfolioChange, SplitOrder } from './types';
import { creditSpread, sizeSpread } from './accounting';
import { clamp, netDebtToEbitda, ttmEbitda } from './metrics';
import { applyChange, restatePoint, restateTrailing } from './restate';

/**
 * Buying and leaving whole businesses. A deal or an exit closes as the quarter opens: it is a
 * transaction on the books (this file), and then the quarter runs as usual on the company that is
 * left. The trailing year is restated as if the change had always been there, so that leverage, the
 * Street's estimates and your own guide compare like with like.
 */

/** What the transactions did, for the quarter's statements and for the Street. */
export interface Portfolio {
  /** The company after the transactions, before the quarter. Its books are short by `gain`, which the quarter's income adds. */
  state: CompanyState;
  /** Cash that left for companies bought, and what units sold brought in. */
  acquisitions: number;
  divestitures: number;
  debtIssued: number;
  /** Cash from selling part of a unit to the public. */
  minorityIssued: number;
  /** Pre-tax gain (or loss) on a sale, and the tax on it. */
  gain: number;
  gainTax: number;
  /** Stock of the spun-off company handed to holders, $ per share. */
  spinValue: number;
}

const QUARTER_DAYS = 91.25;

/** Units still in the company. */
export const heldUnits = (s: CompanyState): BusinessUnitState[] => s.units.filter((u) => !u.gone);

/** One of the units you took over, not one you opened, bought or split off. */
export const isCoreUnit = (uc: BusinessUnitConfig) => uc.launched === undefined && uc.joined === undefined;

/** The units you took over that are still here: what the news and the bankers care about. New units only once they are all you have. */
export function coreUnits(s: CompanyState): BusinessUnitState[] {
  const held = heldUnits(s);
  const core = held.filter((u) => isCoreUnit(s.config.units.find((x) => x.id === u.id)!));
  return core.length ? core : held;
}

/** Interest for a quarter, net of interest on cash, on the balance sheet as it stands. */
export function quarterInterest(s: CompanyState, p: EngineParams): { expense: number; income: number; bill: InterestBill } {
  const bonds = s.bonds ?? [];
  const fixed = bonds.reduce((a, b) => a + b.amount, 0);
  const coupons = bonds.reduce((a, b) => a + b.amount * b.rate, 0);
  const lev = netDebtToEbitda(s.balance.debt, s.balance.cash, ttmEbitda(s));
  const loans = { amount: Math.max(0, s.balance.debt - fixed), rate: s.riskFreeRate + creditSpread(lev, p, s.regime) + sizeSpread(s) };
  const cash = { amount: s.balance.cash, rate: Math.max(0, s.riskFreeRate - p.cashYieldDiscount) };
  return {
    expense: (loans.amount * loans.rate + coupons) / 4,
    income: (cash.amount * cash.rate) / 4,
    bill: { bonds, loans, cash },
  };
}

/** A unit's sales and EBITDA over the past year, as if everything bought or split had always been there. */
export function unitYear(s: CompanyState, unitId: string): { revenue: number; ebitda: number } {
  const sum = (k: 'revenue' | 'ebitda') => s.trailing.slice(-4).reduce((a, t) => a + (t.point.units.find((u) => u.id === unitId)?.[k] ?? 0) + (t.pf?.units[unitId]?.[k] ?? 0), 0);
  return { revenue: sum('revenue'), ebitda: sum('ebitda') };
}

/** A unit's operating margin before D&A and corporate costs, at its current run-rate. */
export function unitMargin(s: CompanyState, unitId: string): number {
  const { revenue, ebitda } = unitYear(s, unitId);
  return revenue > 0 ? ebitda / revenue : 0;
}

/** A unit's goodwill: what was bought into it, and its share (by sales) of what the company always had. */
export function unitGoodwill(s: CompanyState, unitId: string, share: number): number {
  const bought = s.units.reduce((a, u) => a + (u.goodwill ?? 0), 0);
  return (s.units.find((u) => u.id === unitId)?.goodwill ?? 0) + Math.max(0, s.balance.goodwill - bought) * share;
}

/** The books a unit takes with it: its plant, working capital and share of goodwill. */
export function unitBook(s: CompanyState, unitId: string): { ppe: number; receivables: number; inventory: number; payables: number; goodwill: number; net: number } {
  const b = s.balance;
  const i = s.units.findIndex((u) => u.id === unitId);
  const uc = s.config.units[i]!;
  const u = s.units[i]!;
  const sum = (f: (x: BusinessUnitState, k: number) => number) => s.units.reduce((a, x, k) => a + f(x, k), 0);
  const share = (f: (x: BusinessUnitState, k: number) => number) => {
    const total = sum(f);
    return total > 0 ? f(u, i) / total : 0;
  };
  const revenue = share((x) => x.quarterlyRevenue);
  const cogs = share((x, k) => x.volume * (1 - s.config.units[k]!.grossMargin - x.marginDrift - (x.marginGain ?? 0)));
  const ppe = b.ppe * share((x, k) => s.config.units[k]!.capitalIntensity * x.quarterlyRevenue);

  const out = { ppe, receivables: b.receivables * revenue, inventory: b.inventory * cogs, payables: b.payables * cogs, goodwill: unitGoodwill(s, unitId, revenue) };
  return { ...out, net: out.ppe + out.receivables + out.inventory + out.goodwill - out.payables };
}

/** What a unit's bought intangibles come to with another purchase in it: a set share of the price above plant and working capital. */
export function addIntangibles(was: BusinessUnitState['intangibles'], goodwill: number, p: EngineParams): NonNullable<BusinessUnitState['intangibles']> {
  const x = p.intangibleShare * Math.max(0, goodwill);
  return { left: (was?.left ?? 0) + x, perQuarter: (was?.perQuarter ?? 0) + x / p.intangibleQuarters };
}

const sameState = (s: CompanyState): Portfolio => ({ state: s, acquisitions: 0, divestitures: 0, debtIssued: 0, minorityIssued: 0, gain: 0, gainTax: 0, spinValue: 0 });

/** The Street's estimate and your guide for the quarter, with the known effect of the change in them. */
function reguide(s: CompanyState, f: (eps: number) => number): CompanyState {
  const st = s.street;
  return {
    ...s,
    street: { ...st, ...(st.nextGuidance !== undefined ? { nextGuidance: f(st.nextGuidance) } : {}), ...(st.nextView !== undefined ? { nextView: f(st.nextView) } : {}) },
  };
}

function total(b: CompanyState['balance']): CompanyState['balance'] {
  const totalAssets = b.cash + b.receivables + b.inventory + b.ppe + b.goodwill;
  const totalLiabilities = b.payables + b.restructuringReserve + b.legalReserve + b.debt;
  return { ...b, totalAssets, totalLiabilities, totalEquity: b.paidInCapital + b.retainedEarnings + b.treasuryStock + (b.minority ?? 0) };
}

type Booked = Omit<PortfolioChange, 'quarter' | 'sales' | 'eps' | 'interest'>;
/**
 * Put a change on the books: the past year restated for it, the net interest it adds on the balance sheet it leaves, and the
 * Street's estimate and your guide moved by what it does to a quarter. `cashTax` is tax still to be paid out of the cash.
 */
function book(s: CompanyState, next: CompanyState, c: Booked, p: EngineParams, cashTax = 0): CompanyState {
  const last = s.quarter - 1;
  const old = s.changes ?? [];
  const net = (x: CompanyState) => {
    const i = quarterInterest(x, p);
    return i.expense - i.income;
  };
  const at = (interest: number): CompanyState => {
    const changes = [...old, { ...c, quarter: s.quarter, interest, sales: 0, eps: 0 }];
    return { ...next, changes, trailing: restateTrailing(next.trailing, changes, last) };
  };
  const first = at(0);
  const settled = cashTax ? { ...first, balance: { ...first.balance, cash: first.balance.cash - cashTax } } : first;
  const out = at(net(settled) - net(s));
  const was = restatePoint(s.trailing.at(-1)!.point, last, old);
  const now = applyChange(was, out.changes!.at(-1)!);
  // What it earns in a quarter does not depend on how many shares there were then.
  const earned = now.adjustedEps * now.shares - was.adjustedEps * was.shares;
  const f = (eps: number) => (eps * s.sharesOutstanding + earned) / (s.sharesOutstanding + c.shares);
  const change = { ...out.changes!.at(-1)!, sales: now.revenue - was.revenue, eps: now.adjustedEps - was.adjustedEps };
  return reguide({ ...out, changes: [...old, change] }, f);
}

/** A unit as it starts: its first customers, and the costs its description gives it. */
function newUnit(uc: BusinessUnitConfig, p: EngineParams, overhead = 1): BusinessUnitState {
  const q = uc.annualRevenue / 4;
  return {
    id: uc.id,
    name: uc.name,
    quarterlyRevenue: q,
    volume: q,
    priceIndex: 1,
    pendingShareShift: 0,
    salesCapacity: 1,
    pipeline: (uc.rdRatio * q) / p.pipelineDecay,
    recallRecovery: 0,
    capability: uc.rdRatio,
    sgaRatio: uc.sgaRatio,
    fixedSga: overhead * uc.sgaRatio * p.sgaFixedShare * q,
    health: 1,
    pipelineLuck: 1,
    trendDrift: 0,
    marginDrift: 0,
  };
}
/** The company with one more unit on its list, and a place for it in the past year with nothing in it. */
function withUnit(s: CompanyState, uc: BusinessUnitConfig, unit: BusinessUnitState): CompanyState {
  const nothing = { id: uc.id, revenue: 0, volume: 0, price: unit.priceIndex, acquired: 0, ebitda: 0, ebit: 0 };
  return {
    ...s,
    config: { ...s.config, units: [...s.config.units, uc] },
    units: [...s.units, unit],
    trailing: s.trailing.map((t) => ({ ...t, point: { ...t.point, units: [...t.point.units, nothing] } })),
  };
}

function close(s: CompanyState, d: DealOrder, p: EngineParams): CompanyState {
  if (d.unit) return buyUnit(s, d, d.unit, p);
  const i = s.units.findIndex((u) => u.id === d.unitId);
  const uc = s.config.units[i]!;
  const u0 = s.units[i]!;
  const rev = d.annualRevenue / 4;
  const volume = rev / u0.priceIndex;
  const w = rev / Math.max(1e-9, u0.quarterlyRevenue + rev);
  // What the target earns, stated the way the unit's own margin is: before corporate costs.
  const gross = uc.grossMargin + u0.marginDrift + (u0.marginGain ?? 0) - p.healthMarginPenalty * (1 - u0.health);
  const sga = u0.sgaRatio * (1 - p.sgaFixedShare) + u0.fixedSga / Math.max(1e-9, u0.quarterlyRevenue);
  const own = 1 - (u0.volume * (1 - gross)) / Math.max(1e-9, u0.quarterlyRevenue) - sga - uc.rdRatio;
  const gap = d.margin + s.config.corporateCostRatio - own;
  const u: BusinessUnitState = {
    ...u0,
    volume: u0.volume + volume,
    quarterlyRevenue: u0.quarterlyRevenue + rev,
    acquired: (u0.acquired ?? 0) + volume,
    // It brings its own cost base: the same fixed costs per dollar of sales as the unit it joins.
    fixedSga: u0.fixedSga * (1 + rev / Math.max(1e-9, u0.quarterlyRevenue)),
    pipeline: u0.pipeline * (1 + rev / Math.max(1e-9, u0.quarterlyRevenue)),
    marginGain: (u0.marginGain ?? 0) + gap * w * u0.priceIndex,
    marginBy: { ...u0.marginBy, deals: [u0.marginBy?.deals?.[0] ?? 0, (u0.marginBy?.deals?.[1] ?? 0) + gap * w * u0.priceIndex] },
    trendDrift: u0.trendDrift + (d.growth ?? 0) * w,
  };
  const cogs = volume * (1 - gross - gap);
  const paid = pay(s, d, rev, cogs, uc.capitalIntensity, p);
  const next: CompanyState = {
    ...paid.state,
    units: s.units.map((x, k) => (k === i ? { ...u, goodwill: (u0.goodwill ?? 0) + paid.goodwill, intangibles: addIntangibles(u0.intangibles, paid.goodwill, p) } : x)),
  };
  return book(s, next, { ...boughtLines(s, d, { revenue: rev, volume, price: u0.priceIndex, gross: rev - cogs, rd: uc.rdRatio * rev }, paid.ppe, p) }, p);
}

/** Pay for a business and take over its plant and working capital. What is left of the price is goodwill. */
function pay(s: CompanyState, d: DealOrder, rev: number, cogs: number, intensity: number, p: EngineParams): { state: CompanyState; goodwill: number; ppe: number } {
  const price = d.cash + d.debt + d.stock;
  const receivables = (rev * p.arDays) / QUARTER_DAYS;
  const inventory = (cogs * p.inventoryDays) / QUARTER_DAYS;
  const payables = (cogs * p.apDays) / QUARTER_DAYS;
  const ppe = Math.min(price, intensity * d.annualRevenue);
  const b = s.balance;
  const goodwill = price - ppe - receivables - inventory + payables;
  const balance = total({
    ...b,
    cash: b.cash - d.cash,
    receivables: b.receivables + receivables,
    inventory: b.inventory + inventory,
    payables: b.payables + payables,
    ppe: b.ppe + ppe,
    goodwill: b.goodwill + goodwill,
    debt: b.debt + d.debt,
    paidInCapital: b.paidInCapital + d.stock,
  });
  const state: CompanyState = {
    ...s,
    balance,
    sharesOutstanding: s.sharesOutstanding + d.shares,
    sharesIssued: (s.sharesIssued ?? 0) + d.shares,
    ...(s.bonds && d.bond && d.debt > 0 ? { bonds: [...s.bonds, { amount: d.debt, rate: d.bond.rate, due: s.quarter + d.bond.quarters }] } : {}),
  };
  return { state, goodwill, ppe };
}

const boughtLines = (s: CompanyState, d: DealOrder, x: { revenue: number; volume: number; price: number; gross: number; rd: number }, ppe: number, p: EngineParams): Booked => {
  const ebitda = x.revenue * (d.margin + s.config.corporateCostRatio);
  return {
    kind: 'buy',
    unitId: d.unitId,
    name: d.name ?? 'A business you bought',
    lines: { ...x, ebitda, ebit: ebitda - ppe * p.quarterlyDepreciationRate },
    corporate: s.config.corporateCostRatio,
    shares: d.shares,
    cash: -d.cash,
    tax: 0,
    debt: d.debt,
  };
};

/** Buy a business and keep it as a unit of its own. Its sales count as bought, so they are never organic growth. */
function buyUnit(s: CompanyState, d: DealOrder, described: BusinessUnitConfig, p: EngineParams): CompanyState {
  // What the seller showed is what it earns, whatever its own description says.
  const gross = d.margin + s.config.corporateCostRatio + described.sgaRatio + described.rdRatio;
  const uc: BusinessUnitConfig = { ...described, annualRevenue: d.annualRevenue, grossMargin: gross, joined: { quarter: s.quarter, how: 'bought' } };
  const unit = newUnit(uc, p);
  const rev = unit.quarterlyRevenue;
  const cogs = rev * (1 - gross);
  const paid = pay(s, d, rev, cogs, uc.capitalIntensity, p);
  const next = withUnit(paid.state, uc, { ...unit, trendDrift: d.growth ?? 0, acquired: unit.volume, goodwill: paid.goodwill, intangibles: addIntangibles(undefined, paid.goodwill, p) });
  return book(s, next, boughtLines(s, d, { revenue: rev, volume: unit.volume, price: 1, gross: rev - cogs, rd: uc.rdRatio * rev }, paid.ppe, p), p);
}

/** Split a unit in two. Every dollar stays in the company: each part gets its share, at its own margin. */
function split(s: CompanyState, x: SplitOrder, p: EngineParams): CompanyState {
  const i = s.units.findIndex((u) => u.id === x.unitId);
  const u = s.units[i]!;
  const was = s.config.units[i]!;
  const two: BusinessUnitConfig = { ...x.two, joined: { quarter: s.quarter, how: 'split' } };
  const k = x.share;
  const part = (share: number): Partial<BusinessUnitState> => ({
    quarterlyRevenue: u.quarterlyRevenue * share,
    volume: u.volume * share,
    fixedSga: u.fixedSga * share,
    pipeline: u.pipeline * share,
    ...(u.acquired !== undefined ? { acquired: u.acquired * share } : {}),
    ...(u.goodwill !== undefined ? { goodwill: u.goodwill * share } : {}),
    ...(u.intangibles ? { intangibles: { left: u.intangibles.left * share, perQuarter: u.intangibles.perQuarter * share } } : {}),
    ...(u.volumeBy ? { volumeBy: Object.fromEntries(Object.entries(u.volumeBy).map(([id, v]) => [id, v * share])) } : {}),
  });
  const last = restatePoint(s.trailing.at(-1)!.point, s.quarter - 1, s.changes).units.find((y) => y.id === x.unitId)!;
  // A richer part takes more than its share of the profit.
  const richer = (two.grossMargin - was.grossMargin) * k * last.revenue;
  const of = (v: number | undefined) => (v && v > 0.01 * last.revenue ? clamp(k + richer / v, 0.02, 0.98) : k);
  const next = withUnit(
    { ...s, config: { ...s.config, units: s.config.units.map((y, n) => (n === i ? { ...y, ...x.one } : y)) }, units: s.units.map((y, n) => (n === i ? { ...y, ...part(1 - k) } : y)) },
    two,
    { ...u, ...part(k), id: two.id, name: two.name, capability: u.capability },
  );
  return book(s, next, { kind: 'split', unitId: x.unitId, name: was.name, into: two.id, parts: { revenue: k, gross: of(last.gross), rd: k, ebitda: of(last.ebitda), ebit: of(last.ebit) }, corporate: 0, shares: 0, cash: 0, tax: 0, debt: 0 }, p);
}

/** Take a unit out: its lines go to zero and its place stays, so that every list keeps its order. */
function without(u: BusinessUnitState, route: ExitOrder['route']): BusinessUnitState {
  return { ...u, gone: route === 'sell' ? 'sold' : 'spun', acquired: (u.acquired ?? 0) - u.volume, volume: 0, quarterlyRevenue: 0, goodwill: 0, intangibles: undefined, fixedSga: 0, pipeline: 0, pendingShareShift: 0, recallRecovery: 0, volumeBy: undefined, trendBy: undefined, shareBy: undefined, returnBy: undefined };
}

function leave(s: CompanyState, x: ExitOrder, p: EngineParams): Portfolio {
  const i = s.units.findIndex((u) => u.id === x.unitId);
  const u = s.units[i]!;
  const own = unitBook(s, x.unitId);
  const b = s.balance;
  const held = s.minority?.unitId === x.unitId ? s.minority.share : 0;
  // The public's slice of the unit's books goes with it.
  const theirs = held > 0 ? (b.minority ?? 0) : 0;
  const cash = x.route === 'sell' ? x.proceeds : 0;
  const moved = x.route === 'spin' ? Math.min(x.debt ?? 0, b.debt) : 0;
  const net = own.net - theirs;
  const gain = x.route === 'sell' ? cash - net : 0;
  const balance = total({
    ...b,
    cash: b.cash + cash,
    ppe: b.ppe - own.ppe,
    receivables: b.receivables - own.receivables,
    inventory: b.inventory - own.inventory,
    payables: b.payables - own.payables,
    goodwill: b.goodwill - own.goodwill,
    debt: b.debt - moved,
    retainedEarnings: b.retainedEarnings - (x.route === 'spin' ? net - moved : 0),
    ...(b.minority !== undefined ? { minority: b.minority - theirs } : {}),
  });
  const stranded = Math.max(0, x.stranded ?? 0);
  const next: CompanyState = {
    ...s,
    units: s.units.map((y, k) => (k === i ? without(y, x.route) : y)),
    balance,
    stranded: (s.stranded ?? 0) + stranded,
    minority: held > 0 ? undefined : s.minority,
    street: { ...s.street, parts: s.street.parts.filter((y) => y.id !== x.unitId), ...(x.route === 'spin' ? { price: s.street.price - (x.value ?? 0) } : {}) },
  };
  if (s.bonds && moved > 0) {
    // Loans go first, then bonds in proportion.
    const fixed = s.bonds.reduce((a, y) => a + y.amount, 0);
    const keep = fixed > 0 ? Math.min(1, balance.debt / fixed) : 1;
    next.bonds = s.bonds.map((y) => ({ ...y, amount: y.amount * keep }));
  }
  const gainTax = x.route === 'sell' ? gain * s.config.taxRate : 0;
  const left = next.units[i]!;
  const out = book(s, next, {
    kind: 'leave',
    unitId: x.unitId,
    name: u.name,
    route: x.route,
    corporate: s.config.corporateCostRatio,
    ...(stranded ? { stranded } : {}),
    ...(held ? { share: held } : {}),
    acquired: left.acquired ?? 0,
    shares: 0,
    cash,
    tax: gainTax,
    debt: -moved,
    ...(x.route === 'sell' ? { gain } : {}),
  }, p, gainTax);

  return { ...sameState(out), divestitures: cash, gain, gainTax, spinValue: x.route === 'spin' ? (x.value ?? 0) : 0 };
}

/** Sell a slice to the public: the company keeps control and the whole unit in its results, less the public's share of the profit. */
function list(s: CompanyState, x: ExitOrder, p: EngineParams): Portfolio {
  const share = clamp(x.share ?? 0.2, 0, 0.45);
  const b = s.balance;
  const next: CompanyState = { ...s, balance: total({ ...b, cash: b.cash + x.proceeds, minority: (b.minority ?? 0) + x.proceeds }), minority: { unitId: x.unitId, share } };
  const u = s.units.find((y) => y.id === x.unitId)!;
  return { ...sameState(book(s, next, { kind: 'list', unitId: x.unitId, name: u.name, route: 'ipo', share, corporate: 0, shares: 0, cash: x.proceeds, tax: 0, debt: 0 }, p)), minorityIssued: x.proceeds };
}

/**
 * Open a new unit grown from the company's own R&D. Nothing changes hands: it starts with its first
 * customers, a cost base built for more, and a place in the past year's results with nothing in it.
 */
function open(s: CompanyState, x: LaunchOrder, p: EngineParams): CompanyState {
  const uc = { ...x.unit, launched: s.quarter };
  return withUnit(s, uc, newUnit(uc, p, x.overhead));
}

/** Close the quarter's deals and exits, and open its new units. Without any, the state comes back untouched. */
export function transact(s: CompanyState, extras: DecisionExtras | undefined, p: EngineParams): Portfolio {
  let out = sameState(s);
  for (const d of extras?.deals ?? []) {
    if (d.unit ? out.state.units.some((u) => u.id === d.unitId) : !out.state.units.some((u) => u.id === d.unitId && !u.gone)) continue;
    out = { ...out, state: close(out.state, d, p), acquisitions: out.acquisitions + d.cash + d.debt, debtIssued: out.debtIssued + d.debt };
  }
  for (const x of extras?.splits ?? []) {
    const u = out.state.units.find((y) => y.id === x.unitId);
    if (!u || u.gone || out.state.minority?.unitId === x.unitId || out.state.units.some((y) => y.id === x.two.id)) continue;
    out = { ...out, state: split(out.state, x, p) };
  }
  for (const x of extras?.exits ?? []) {
    const u = out.state.units.find((y) => y.id === x.unitId);
    if (!u || u.gone) continue;
    if (x.route === 'ipo') {
      if (out.state.minority) continue;
      const r = list(out.state, x, p);
      out = { ...out, state: r.state, minorityIssued: out.minorityIssued + r.minorityIssued };
      continue;
    }
    if (heldUnits(out.state).length < 2) continue;
    const r = leave(out.state, x, p);
    out = { ...out, state: r.state, divestitures: out.divestitures + r.divestitures, gain: out.gain + r.gain, gainTax: out.gainTax + r.gainTax, spinValue: out.spinValue + r.spinValue };
  }
  for (const x of extras?.launches ?? []) {
    if (!out.state.units.some((u) => u.id === x.unit.id)) out = { ...out, state: open(out.state, x, p) };
  }
  if (extras?.sprawl !== undefined && extras.sprawl !== (out.state.sprawl ?? 0)) out = { ...out, state: { ...out.state, sprawl: extras.sprawl } };
  const cut = extras?.strandedCut ?? 0;
  if (cut > 0 && (out.state.stranded ?? 0) > 0) out = { ...out, state: { ...out.state, stranded: Math.max(0, out.state.stranded! - cut) } };
  return out;
}
