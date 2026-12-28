/** Deals and exits in the engine: the books balance whatever is bought, however it is paid for, and whichever way a unit leaves. */
import { describe, expect, it } from 'vitest';
import { industrialCompany, defaultEngineParams as P, defaultStreetParams as SP } from '../data/industrial';
import { ventureIdeas } from '../data/ventures';
import { explainMove, splitPrice } from '../engine/attribution';
import { epsBridge, specialItems } from '../engine/bridge';
import { zeroShocks } from '../engine/macro';
import { baselineDecisions, createCompany, playQuarter } from '../engine/sim';
import type { CompanyState, DealOrder, DecisionExtras, ExitOrder, QuarterRecord } from '../engine/types';

const calm = zeroShocks(3);
const start = (): CompanyState => {
  const s = createCompany(industrialCompany, P, SP);
  s.bonds = [{ amount: 1000, rate: 0.05, due: 12 }, { amount: 1000, rate: 0.055, due: 25 }];
  return s;
};
/** Two quiet quarters, one with `extras`, then more quiet ones. */
function play(extras: DecisionExtras, after = 5): { records: QuarterRecord[]; states: CompanyState[]; opening: CompanyState } {
  let s = start();
  const opening = s;
  const records: QuarterRecord[] = [];
  const states: CompanyState[] = [];
  for (let q = 0; q < 3 + after; q++) {
    const d = baselineDecisions(s);
    if (q === 2) d.extras = extras;
    const out = playQuarter(s, d, calm, P, SP);
    s = out.state;
    records.push(out.record);
    states.push(s);
  }
  return { records, states, opening };
}

const deal = (x: Partial<DealOrder>): DealOrder => ({ unitId: 'industrial', annualRevenue: 700, margin: 0.18, cash: 0, debt: 0, stock: 0, shares: 0, ...x });
const exit = (x: Partial<ExitOrder>): ExitOrder => ({ unitId: 'consumer', route: 'sell', proceeds: 0, ...x });

const cases: [string, DecisionExtras][] = [
  ['a deal for cash', { deals: [deal({ cash: 700 })] }],
  ['a deal for a loan', { deals: [deal({ debt: 1500 })] }],
  ['a deal for a bond', { deals: [deal({ debt: 1500, bond: { rate: 0.06, quarters: 40 } })] }],
  ['a deal for stock', { deals: [deal({ stock: 1500, shares: 40 })] }],
  ['a deal for a mix', { deals: [deal({ cash: 300, debt: 600, stock: 600, shares: 16, bond: { rate: 0.06, quarters: 40 } })], promised: 30 }],
  ['a sale', { exits: [exit({ proceeds: 3500, stranded: 50 })] }],
  ['a sale at a loss', { exits: [exit({ proceeds: 200 })] }],
  ['a spin-off', { exits: [exit({ route: 'spin', debt: 600, value: 5, stranded: 50 })] }],
  ['a spin-off with more debt than there are loans', { exits: [exit({ unitId: 'industrial', route: 'spin', debt: 1800, value: 14 })] }],
  ['a new unit', { launches: [{ unit: ventureIdeas[0]!.unit, overhead: 3.6 }], capex: 300 }],
  ['a new unit in the quarter another is sold', { launches: [{ unit: ventureIdeas[4]!.unit, overhead: 3.6 }], exits: [exit({ proceeds: 3500, stranded: 50 })] }],
  ['an IPO', { exits: [exit({ route: 'ipo', proceeds: 700, share: 0.2 })] }],
];

describe('deals and exits on the books', () => {
  it.each(cases)('%s: the sheet balances, cash ties and every bridge adds up', (_name, extras) => {
    const { records, states, opening } = play(extras);
    records.forEach((r, i) => {
      const b = r.balance;
      expect(b.totalAssets - b.totalLiabilities - b.totalEquity).toBeCloseTo(0, 6);
      expect(b.cash + b.receivables + b.inventory + b.ppe + b.goodwill).toBeCloseTo(b.totalAssets, 6);
      expect(b.goodwill).toBeGreaterThanOrEqual(0);
      const f = r.cashFlow;
      const prior = i ? records[i - 1]!.balance : opening.balance;
      expect(f.beginningCash).toBeCloseTo(prior.cash, 6);
      expect(f.endingCash).toBeCloseTo(b.cash, 6);
      expect(f.beginningCash + f.netChangeInCash).toBeCloseTo(b.cash, 6);
      const cfo = f.netIncome + f.depreciation + f.impairment + (f.amortization ?? 0) + (f.sbc ?? 0) + f.changeReceivables + f.changeInventory + f.changePayables + f.changeRestructuringReserve + f.changeLegalReserve + (f.gainOnSale ?? 0) + (f.minorityShare ?? 0);
      expect(cfo).toBeCloseTo(f.cashFromOperations, 6);
      expect(f.capex + f.acquisitions + (f.divestitures ?? 0)).toBeCloseTo(f.cashFromInvesting, 6);
      expect(f.debtIssued + f.debtRepaid + f.buybacks + f.dividends + (f.minorityIssued ?? 0)).toBeCloseTo(f.cashFromFinancing, 6);
      // Reported EPS plus the special items is adjusted EPS, exactly.
      expect(r.point.eps + specialItems(r.income, r.point).reduce((a, x) => a + x.perShare, 0)).toBeCloseTo(r.point.adjustedEps, 9);
      const x = splitPrice(r, SP);
      expect(x.eps + Object.values(x.causes).reduce((a, v) => a + v, 0)).toBeCloseTo(Math.log(1 + r.priceReturn), 9);
      expect(explainMove(r, SP).reduce((a, m) => a + m.pct, 0)).toBeCloseTo(r.priceReturn, 9);
      if (i) {
        const adj = epsBridge(records[i - 1]!.point, r.point, 'adjusted');
        expect(adj.bars.reduce((a, v) => a + v.value, 0)).toBeCloseTo(adj.to - adj.from, 9);
        expect(adj.to).toBeCloseTo(r.point.adjustedEps, 9);
        const e = epsBridge(records[i - 1]!.point, r.point);
        expect(e.bars.reduce((a, v) => a + v.value, 0)).toBeCloseTo(e.to - e.from, 9);
        expect(e.from).toBeCloseTo(records[i - 1]!.income.eps, 9);
      }
      const bonds = states[i]!.bonds!.reduce((a, v) => a + v.amount, 0);
      expect(bonds).toBeLessThanOrEqual(b.debt + 1e-6);
    });
  });

  it.each(cases)('%s: known in advance, so it is neither a beat nor a miss, and the guide does not read as a cut', (_name, extras) => {
    const quiet = play({}).records;
    play(extras).records.forEach((r, i) => {
      expect(Math.abs(r.surprise - quiet[i]!.surprise)).toBeLessThan(0.03);
      expect(Math.abs(r.guideChange - quiet[i]!.guideChange)).toBeLessThan(0.025);
    });
  });

  it('a spin-off is not a loss to holders', () => {
    // Consumer is worth about $2.7B, so with $600M of debt its stock is about $4.20 for each of your shares.
    const r = play({ exits: [exit({ route: 'spin', debt: 600, value: 4.2 })] }).records[2]!;
    const quiet = play({}).records[2]!;
    expect(r.priceReturn).toBeLessThan(quiet.priceReturn - 0.06);
    expect(r.totalReturn).toBeGreaterThan(r.priceReturn + 0.06);
    expect(Math.abs(r.totalReturn - quiet.totalReturn)).toBeLessThan(0.05);
  });

  it('bought revenue is not organic growth to the Street', () => {
    const quiet = play({}).records.at(-1)!;
    const big = play({ deals: [deal({ debt: 1500 })] }).records.at(-1)!;
    expect(Math.abs(big.expectedGrowth - quiet.expectedGrowth)).toBeLessThan(0.006);
  });
});
