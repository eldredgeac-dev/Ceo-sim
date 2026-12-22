import { describe, expect, it } from 'vitest';
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { createCompany, playQuarter, runGame, type Policy } from '../engine/sim';
import { generateShockPath } from '../engine/macro';
import { Rng } from '../engine/rng';
import { ALL_STRATEGIES } from '../bots/strategies';
import type { BalanceSheet, CompanyState, Decisions, QuarterRecord } from '../engine/types';

const P = defaultEngineParams;
const SP = defaultStreetParams;
const QUARTERS = 40;

/** Play a game while keeping every intermediate state so we can check roll-forwards. */
function playTraced(policy: Policy, seed: number): { opening: CompanyState; records: QuarterRecord[]; states: CompanyState[] } {
  const world = generateShockPath(seed, QUARTERS, industrialCompany.units.length);
  let state = createCompany(industrialCompany, P, SP, world.startRegime);
  const opening = state;
  const records: QuarterRecord[] = [];
  const states: CompanyState[] = [];
  for (let q = 0; q < QUARTERS; q++) {
    const out = playQuarter(state, policy(state), world.shocks[q]!, P, SP);
    state = out.state;
    records.push(out.record);
    states.push(state);
  }
  return { opening, records, states };
}

/** Floating-point tolerance relative to the largest magnitude in play (absurd fuzz policies reach huge values). */
function tol(...scale: number[]): number {
  return 1e-9 * Math.max(1, ...scale.map(Math.abs));
}

function expectBalanced(b: BalanceSheet): void {
  const assets = b.cash + b.receivables + b.inventory + b.ppe + b.goodwill;
  const liabilities = b.payables + b.restructuringReserve + b.legalReserve + b.debt;
  const equity = b.paidInCapital + b.retainedEarnings + b.treasuryStock;
  const scale = [b.cash, b.receivables, b.inventory, b.ppe, b.goodwill, b.payables, b.legalReserve, b.debt, b.paidInCapital, b.retainedEarnings, b.treasuryStock];
  // Totals are the sum of their lines...
  expect(Math.abs(b.totalAssets - assets)).toBeLessThan(tol(...scale));
  expect(Math.abs(b.totalLiabilities - liabilities)).toBeLessThan(tol(...scale));
  expect(Math.abs(b.totalEquity - equity)).toBeLessThan(tol(...scale));
  // ...and the sheet balances.
  expect(Math.abs(assets - (liabilities + equity))).toBeLessThan(tol(...scale));
}

/** A chaotic policy: random, sometimes absurd decisions. The books must still tie. */
function fuzzPolicy(seed: number): Policy {
  const rng = new Rng(seed);
  return (s: CompanyState): Decisions => {
    const units: Decisions['units'] = {};
    for (const u of s.config.units)
      units[u.id] = {
        rdMultiplier: rng.next() * 3,
        capexMultiplier: rng.next() * 3,
        priceChange: (rng.next() - 0.5) * 0.3,
        salesMultiplier: rng.next() * 2.5,
      };
    return {
      units,
      costCutProgram: rng.next() < 0.2 ? rng.next() : 0,
      buyback: rng.next() < 0.5 ? rng.next() * 20000 : 0,
      debtChange: (rng.next() - 0.5) * 10000,
      dividendPerShare: rng.next() * 2,
      guidanceSandbag: rng.next() * 0.1 - 0.02,
    };
  };
}

const policies: { name: string; policy: Policy }[] = [
  ...ALL_STRATEGIES.map((s) => ({ name: s.name, policy: s.decide })),
  { name: 'fuzz A', policy: fuzzPolicy(11) },
  { name: 'fuzz B', policy: fuzzPolicy(29) },
];
const SEEDS = [1, 2, 3, 42, 777, 2026];

/** Fuzz with the event-card extras: one-off costs, charges, acquisitions, unit shocks. */
function extrasPolicy(seed: number): Policy {
  const base = fuzzPolicy(seed);
  const rng = new Rng(seed + 1);
  return (s: CompanyState): Decisions => {
    const d = base(s);
    const unitId = s.config.units[Math.floor(rng.next() * s.config.units.length)]!.id;
    d.extras = {
      opex: (rng.next() - 0.3) * 200,
      charge: rng.next() < 0.3 ? rng.next() * 300 : 0,
      capex: rng.next() * 150,
      acquisitions: rng.next() < 0.15 ? [{ unitId, price: 200 + rng.next() * 1500, annualRevenue: 100 + rng.next() * 800 }] : undefined,
      impairment: rng.next() < 0.1 ? rng.next() * 900 : undefined,
      units: {
        [unitId]: {
          volume: (rng.next() - 0.5) * 0.1,
          tempVolume: rng.next() * 0.08,
          shareLoss: (rng.next() - 0.5) * 0.05,
          margin: (rng.next() - 0.5) * 0.02,
          health: (rng.next() - 0.5) * 0.1,
          trend: (rng.next() - 0.5) * 0.02,
          pipeline: (rng.next() - 0.5) * 0.3,
        },
      },
      sentiment: (rng.next() - 0.5) * 0.1,
      credibility: (rng.next() - 0.5) * 0.1,
    };
    return d;
  };
}

describe('event-card extras keep the books', () => {
  it.each(SEEDS)('balances and ties cash (seed %i)', (seed) => {
    const { opening, records } = playTraced(extrasPolicy(seed), seed);
    let prevCash = opening.balance.cash;
    for (const r of records) {
      expectBalanced(r.balance);
      const cf = r.cashFlow;
      expect(cf.beginningCash).toBe(prevCash);
      const net = cf.cashFromOperations + cf.cashFromInvesting + cf.cashFromFinancing;
      expect(Math.abs(cf.netChangeInCash - net)).toBeLessThan(tol(cf.beginningCash, cf.endingCash, cf.cashFromFinancing));
      expect(Math.abs(cf.beginningCash + cf.netChangeInCash - cf.endingCash)).toBeLessThan(tol(cf.beginningCash, cf.endingCash));
      expect(cf.endingCash).toBe(r.balance.cash);
      prevCash = r.balance.cash;
    }
  });
});

describe('opening balance sheet', () => {
  it('balances', () => {
    expectBalanced(createCompany(industrialCompany, P, SP).balance);
  });
});

describe.each(policies)('three-statement integrity: $name', ({ policy }) => {
  it.each(SEEDS)('balance sheet balances every quarter (seed %i)', (seed) => {
    const { records } = playTraced(policy, seed);
    for (const r of records) expectBalanced(r.balance);
  });

  it.each(SEEDS)('cash ties out every quarter (seed %i)', (seed) => {
    const { opening, records } = playTraced(policy, seed);
    let prevCash = opening.balance.cash;
    for (const r of records) {
      const cf = r.cashFlow;
      const s = [cf.beginningCash, cf.netIncome, cf.depreciation, cf.impairment, cf.changeLegalReserve, cf.changeReceivables, cf.changeInventory, cf.changePayables, cf.changeRestructuringReserve, cf.capex, cf.debtIssued, cf.debtRepaid, cf.buybacks, cf.dividends];
      // Opening cash on the cash-flow statement is last quarter's balance-sheet cash.
      expect(cf.beginningCash).toBe(prevCash);
      // Sections add up.
      const cfo =
        cf.netIncome +
        cf.depreciation +
        cf.impairment +
        cf.changeReceivables +
        cf.changeInventory +
        cf.changePayables +
        cf.changeRestructuringReserve +
        cf.changeLegalReserve;
      // Non-cash impairment on the cash-flow statement is the income-statement charge.
      expect(cf.impairment).toBe(r.income.impairment);
      expect(Math.abs(cf.cashFromOperations - cfo)).toBeLessThan(tol(...s));
      expect(cf.cashFromInvesting).toBe(cf.capex + cf.acquisitions);
      const cff = cf.debtIssued + cf.debtRepaid + cf.buybacks + cf.dividends;
      expect(Math.abs(cf.cashFromFinancing - cff)).toBeLessThan(tol(...s));
      const net = cf.cashFromOperations + cf.cashFromInvesting + cf.cashFromFinancing;
      expect(Math.abs(cf.netChangeInCash - net)).toBeLessThan(tol(...s));
      // Beginning + net change = ending = balance-sheet cash.
      expect(Math.abs(cf.beginningCash + cf.netChangeInCash - cf.endingCash)).toBeLessThan(tol(...s));
      expect(cf.endingCash).toBe(r.balance.cash);
      // Net income on the cash-flow statement is the income-statement figure.
      expect(cf.netIncome).toBe(r.income.netIncome);
      prevCash = r.balance.cash;
    }
  });

  it.each(SEEDS.slice(0, 3))('balance-sheet roll-forwards match the flows (seed %i)', (seed) => {
    const { opening, records } = playTraced(policy, seed);
    let prev = opening.balance;
    for (const r of records) {
      const b = r.balance;
      const cf = r.cashFlow;
      const is = r.income;
      expect(Math.abs(b.retainedEarnings - (prev.retainedEarnings + is.netIncome + cf.dividends))).toBeLessThan(tol(b.retainedEarnings));
      expect(Math.abs(b.treasuryStock - (prev.treasuryStock + cf.buybacks))).toBeLessThan(tol(b.treasuryStock));
      expect(Math.abs(b.ppe - (prev.ppe - cf.capex - is.depreciation))).toBeLessThan(tol(b.ppe));
      expect(Math.abs(b.debt - (prev.debt + cf.debtIssued + cf.debtRepaid))).toBeLessThan(tol(b.debt));
      expect(Math.abs(-(b.receivables - prev.receivables) - cf.changeReceivables)).toBeLessThan(tol(b.receivables));
      expect(Math.abs(-(b.inventory - prev.inventory) - cf.changeInventory)).toBeLessThan(tol(b.inventory));
      expect(Math.abs(b.payables - prev.payables - cf.changePayables)).toBeLessThan(tol(b.payables));
      expect(Math.abs(b.restructuringReserve - prev.restructuringReserve - cf.changeRestructuringReserve)).toBeLessThan(tol(b.restructuringReserve));
      expect(Math.abs(b.legalReserve - prev.legalReserve - cf.changeLegalReserve)).toBeLessThan(tol(b.legalReserve));
      // Goodwill only moves by impairments.
      expect(Math.abs(b.goodwill - (prev.goodwill - is.impairment))).toBeLessThan(tol(b.goodwill));
      expect(b.paidInCapital).toBe(prev.paidInCapital);
      // Income statement adds up.
      const ebit = is.revenue - is.cogs - is.rd - is.sga - is.restructuring - is.specialCharges - is.impairment - is.depreciation;
      expect(Math.abs(is.ebit - ebit)).toBeLessThan(tol(ebit));
      expect(Math.abs(is.netIncome - (is.ebit - is.interestExpense + is.interestIncome - is.tax))).toBeLessThan(tol(is.netIncome));
      prev = b;
    }
  });

  it.each(SEEDS.slice(0, 3))('engine guardrails hold (seed %i)', (seed) => {
    const { records } = playTraced(policy, seed);
    for (const r of records) {
      const minCash = industrialCompany.minCashRatio * r.income.revenue * 4;
      expect(r.balance.cash).toBeGreaterThanOrEqual(minCash - 1e-6); // revolver keeps operating cash
      expect(r.balance.debt).toBeGreaterThanOrEqual(-1e-9);
      expect(r.balance.ppe).toBeGreaterThan(0);
      expect(r.sharesOutstanding).toBeGreaterThan(0);
      expect(Number.isFinite(r.price) && r.price > 0).toBe(true);
    }
  });
});

describe('rare events keep the books tied', () => {
  const always = { ...P, litigationProb: 1, recallProb: 1, programFailureProb: 1 };
  it('every event type firing every quarter still balances and ties out', () => {
    const world = generateShockPath(5, QUARTERS, industrialCompany.units.length);
    let state = createCompany(industrialCompany, always, SP, world.startRegime);
    for (let q = 0; q < QUARTERS; q++) {
      const prev = state.balance;
      const { state: next, record: r } = playQuarter(state, ALL_STRATEGIES[1]!.decide(state), world.shocks[q]!, always, SP);
      expect(r.events.map((e) => e.kind).sort()).toEqual(['litigation', 'programFailure', 'recall']);
      expectBalanced(r.balance);
      const cf = r.cashFlow;
      const s = [cf.beginningCash, cf.netIncome, cf.impairment, cf.changeLegalReserve, cf.debtIssued, cf.buybacks];
      expect(Math.abs(cf.beginningCash + cf.netChangeInCash - r.balance.cash)).toBeLessThan(tol(...s));
      expect(Math.abs(r.balance.goodwill - (prev.goodwill - r.income.impairment))).toBeLessThan(tol(prev.goodwill));
      expect(r.balance.goodwill).toBeGreaterThanOrEqual(0);
      expect(r.income.specialCharges).toBeGreaterThan(0);
      // Adjusted EPS strips the event charges; reported EPS does not.
      expect(r.income.adjustedEps).toBeGreaterThan(r.income.eps);
      state = next;
    }
    expect(state.balance.legalReserve).toBeGreaterThan(0);
  });
});

describe('determinism and common random numbers', () => {
  it('same seed and policy give identical games', () => {
    const a = runGame(industrialCompany, ALL_STRATEGIES[1]!.decide, 123, QUARTERS, P, SP);
    const b = runGame(industrialCompany, ALL_STRATEGIES[1]!.decide, 123, QUARTERS, P, SP);
    expect(a.tsrMultiple).toBe(b.tsrMultiple);
    expect(a.records.map((r) => r.price)).toEqual(b.records.map((r) => r.price));
  });

  it('every strategy faces the same macro path on the same seed', () => {
    const paths = ALL_STRATEGIES.map((s) => runGame(industrialCompany, s.decide, 99, QUARTERS, P, SP).records.map((r) => r.regime));
    for (const p of paths) expect(p).toEqual(paths[0]);
  });
});
