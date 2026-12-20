import { describe, expect, it } from 'vitest';
import { industrialCompany, defaultEngineParams as P, defaultStreetParams as SP } from '../data/industrial';
import { runGame } from '../engine/sim';
import { buybackHeavy, costCutter, passive, rdHeavy } from '../bots/strategies';
import { dominanceVerdict, strategyStats, type GameSummary } from '../bots/harness';

const play = (decide: typeof passive.decide, seed: number) => runGame(industrialCompany, decide, seed, 40, P, SP);

describe('economic levers move the right way (same world)', () => {
  it('R&D-heavy grows revenue faster but earns less up front', () => {
    const base = play(passive.decide, 5);
    const rd = play(rdHeavy.decide, 5);
    expect(rd.records[0]!.income.adjustedEps).toBeLessThan(base.records[0]!.income.adjustedEps);
    expect(rd.records[39]!.income.revenue).toBeGreaterThan(base.records[39]!.income.revenue);
  });

  it('cost cuts lift early EPS, drain organizational health and slow growth', () => {
    const base = play(passive.decide, 5);
    const cut = play(costCutter.decide, 5);
    expect(cut.records[0]!.income.restructuring).toBeGreaterThan(0);
    expect(cut.records[1]!.income.adjustedEps).toBeGreaterThan(base.records[1]!.income.adjustedEps);
    expect(Math.min(...cut.records.map((r) => r.health))).toBeLessThan(0.95);
    expect(cut.records[39]!.income.revenue).toBeLessThan(base.records[39]!.income.revenue);
  });

  it('buybacks retire shares and add leverage', () => {
    const base = play(passive.decide, 5);
    const bb = play(buybackHeavy.decide, 5);
    expect(bb.final.sharesOutstanding).toBeLessThan(base.final.sharesOutstanding * 0.9);
    expect(bb.records[39]!.netDebtToEbitda).toBeGreaterThan(base.records[39]!.netDebtToEbitda);
  });

  it('quarterly price moves are not degenerate', () => {
    const g = play(passive.decide, 8);
    const moves = g.records.map((r) => Math.abs(r.priceReturn));
    expect(Math.max(...moves)).toBeGreaterThan(0.02);
    expect(Math.max(...moves)).toBeLessThan(1.5);
  });
});

describe('dominance check in the balance report', () => {
  const fake = (tsrs: number[]): GameSummary[] =>
    tsrs.map((t, i) => ({
      seed: i,
      annualizedTsr: t,
      tsrMultiple: Math.pow(1 + t, 10),
      tsrByYear: [1 + t],
      quarterlyReturns: [0, 0.01],
      maxDrawdown: 0.1,
      revenue: [1],
      adjEps: [1],
      price: [1],
      maxLeverage: 1,
      finalLeverage: 1,
      beatRate: 0.5,
      finalCredibility: 0.5,
      finalHealth: 1,
      sharesRetired: 0,
    }));

  it('flags a strategy that wins everywhere', () => {
    const worlds = Array.from({ length: 200 }, (_, i) => 0.05 + 0.0005 * (i % 40));
    const results = new Map([
      ['a', fake(worlds.map((x) => x + 0.03))],
      ['b', fake(worlds)],
    ]);
    const stats = [...results].map(([id, g]) => strategyStats(id, id, g));
    const v = dominanceVerdict(results, stats);
    expect(v.dominant).toBe('a');
    expect(v.dominated).toContain('b');
  });

  it('does not flag a trade-off (higher mean, worse tail)', () => {
    const worlds = Array.from({ length: 200 }, (_, i) => 0.05 + 0.0005 * (i % 40));
    const results = new Map([
      ['risky', fake(worlds.map((x, i) => (i % 5 === 0 ? x - 0.08 : x + 0.02)))],
      ['safe', fake(worlds)],
    ]);
    const stats = [...results].map(([id, g]) => strategyStats(id, id, g));
    expect(dominanceVerdict(results, stats).dominant).toBeNull();
  });
});
