import { describe, expect, it } from 'vitest';
import { industrialCompany, defaultEngineParams as P, defaultStreetParams as SP } from '../data/industrial';
import { createCompany, playQuarter, runGame } from '../engine/sim';
import { debtGrowthDrag, operateQuarter } from '../engine/accounting';
import { generateShockPath, zeroShocks } from '../engine/macro';
import { netDebt, ttmEbitda } from '../engine/metrics';
import { capMove, nextPricedLeverage } from '../engine/street';
import {
  ALL_STRATEGIES,
  buybackHeavy,
  buybackLeverageTarget,
  costCutter,
  passive,
  priceHikeProbe,
  rdHeavy,
  salesHiringProbe,
} from '../bots/strategies';
import { summarize } from '../bots/harness';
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

  it('fast levers move revenue in the first quarter', () => {
    const base = play(passive.decide, 5);
    const price = play(priceHikeProbe.decide, 5);
    const sales = play(salesHiringProbe.decide, 5);
    const q1 = (g: ReturnType<typeof play>) => g.records[0]!.income.revenue / base.records[0]!.income.revenue - 1;
    expect(q1(price)).toBeGreaterThan(0.01);
    expect(q1(sales)).toBeGreaterThan(0.01);
    // A price hike lifts margin but costs share later as competitors respond.
    expect(price.records[0]!.income.grossProfit / price.records[0]!.income.revenue).toBeGreaterThan(
      base.records[0]!.income.grossProfit / base.records[0]!.income.revenue,
    );
    expect(price.records[11]!.income.revenue).toBeLessThan(base.records[11]!.income.revenue);
  });

  it('R&D shows up in leading indicators before revenue', () => {
    const base = play(passive.decide, 5);
    const rd = play(rdHeavy.decide, 5);
    expect(rd.records[0]!.pipelineValue / base.records[0]!.pipelineValue).toBeGreaterThan(1.05);
    expect(rd.records[0]!.income.revenue / base.records[0]!.income.revenue).toBeLessThan(1.005);
  });

  it('the buyback bot de-levers when rates signal a late cycle or recession', () => {
    let turnedQuarters = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const world = generateShockPath(seed, 40, industrialCompany.units.length);
      let state = createCompany(industrialCompany, P, SP, world.startRegime);
      for (let q = 0; q < 40; q++) {
        const d = buybackHeavy.decide(state);
        if (state.regime === 'late' || state.regime === 'recession') {
          turnedQuarters++;
          expect(buybackLeverageTarget(state)).toBe(1.5);
          expect(d.debtChange).toBeLessThanOrEqual(0); // never borrows to buy back once the cycle turns
          if (netDebt(state) > 1.5 * ttmEbitda(state)) expect(d.buyback).toBe(0);
        }
        state = playQuarter(state, d, world.shocks[q]!, P, SP).state;
      }
    }
    expect(turnedQuarters).toBeGreaterThan(50);
  });
});

describe('price moves are soft-capped', () => {
  it('squashes extreme moves and leaves small ones almost untouched', () => {
    expect(capMove(0.02, SP)).toBeCloseTo(0.02, 3);
    expect(capMove(5, SP)).toBeLessThanOrEqual(SP.maxLogGain);
    expect(capMove(-5, SP)).toBeGreaterThanOrEqual(-SP.maxLogDrop);
  });

  it('no simulated quarter breaches the caps', () => {
    for (const s of ALL_STRATEGIES)
      for (let seed = 1; seed <= 25; seed++)
        for (const r of play(s.decide, seed).records) {
          expect(r.priceReturn).toBeGreaterThanOrEqual(Math.exp(-SP.maxLogDrop) - 1 - 1e-9);
          expect(r.priceReturn).toBeLessThanOrEqual(Math.exp(SP.maxLogGain) - 1 + 1e-9);
        }
  });
});

describe('the Street prices leverage consistently over time', () => {
  const step = (priced: number) => {
    const s = createCompany(industrialCompany, P, SP);
    s.street.pricedLeverage = priced;
    const shocks = generateShockPath(3, 1, s.units.length).shocks[0]!;
    const { state, record } = playQuarter(s, passive.decide(s), shocks, P, SP);
    return { priced: state.street.pricedLeverage, reported: record.netDebtToEbitda };
  };

  it('is slow to price in new leverage', () => {
    const { priced, reported } = step(0);
    expect(reported).toBeGreaterThan(0);
    expect(priced).toBeCloseTo(SP.leverageNotice * reported, 9);
  });

  it('prices debt past the alarm level at once', () => {
    const over = SP.leverageAlarm + 1.5;
    expect(nextPricedLeverage(1, over, SP)).toBeGreaterThan(1 + 1.5);
    expect(nextPricedLeverage(SP.leverageAlarm, over, SP)).toBeCloseTo(over, 9);
    expect(nextPricedLeverage(over - 0.5, over, SP)).toBeCloseTo(over, 9);
  });

  it('forgives past leverage only slowly after a deleveraging', () => {
    const { priced, reported } = step(4);
    expect(reported).toBeLessThan(4);
    expect(priced).toBeCloseTo(4 + SP.leverageForgiveness * (reported - 4), 9);
  });
});

describe('heavy debt slows growth in calm years', () => {
  it('costs nothing at ordinary leverage, in a slowdown or in a recession', () => {
    expect(debtGrowthDrag(P.debtDragStart, 'expansion', P)).toBeCloseTo(0, 9);
    expect(debtGrowthDrag(3, 'late', P)).toBe(0);
    expect(debtGrowthDrag(3, 'recession', P)).toBe(0);
    expect(debtGrowthDrag(P.debtDragStart + 1, 'recovery', P)).toBeCloseTo(-P.debtDrag, 9);
  });

  it('shows up as lost revenue', () => {
    const s = createCompany(industrialCompany, P, SP);
    const heavy = { ...s, balance: { ...s.balance, debt: s.balance.debt * 2.5 } };
    const calm = zeroShocks(s.units.length);
    const revenue = (x: typeof s) => operateQuarter(x, passive.decide(x), calm, P).income.revenue;
    expect(revenue(heavy)).toBeLessThan(revenue(s));
  });
});

describe('legacy window after a CEO exit', () => {
  it('makes heavy buybacks close to a coin flip for the next CEO', () => {
    const legacy = (decide: typeof passive.decide, seed: number) =>
      summarize(runGame(industrialCompany, decide, seed, 52, P, SP, { exitQuarter: 40, successor: passive.decide }), 40).legacy!.tsr;
    const gaps = Array.from({ length: 400 }, (_, i) => legacy(buybackHeavy.decide, i + 1) - legacy(passive.decide, i + 1)).sort((x, y) => x - y);
    // BENCHMARKS.md asks for 45 to 60% over 1,000 games; the margin covers this smaller sample.
    const wins = gaps.filter((x) => x > 0).length / 400;
    expect(wins).toBeGreaterThan(0.42);
    expect(wins).toBeLessThan(0.63);
    expect(gaps[200]!).toBeLessThan(0.03);
    expect(gaps[200]!).toBeGreaterThan(-0.01);
  }, 90_000);

  it('switches to the successor at the exit and measures the tail separately', () => {
    const tenure = runGame(industrialCompany, costCutter.decide, 7, 40, P, SP);
    const withLegacy = runGame(industrialCompany, costCutter.decide, 7, 52, P, SP, { exitQuarter: 40, successor: passive.decide });
    // Same world: the tenure is identical whether or not a legacy window follows.
    expect(withLegacy.records.slice(0, 40).map((r) => r.price)).toEqual(tenure.records.map((r) => r.price));
    // The successor runs no cost-cut programs.
    expect(withLegacy.records.slice(40).every((r) => r.income.restructuring === 0)).toBe(true);
    const s = summarize(withLegacy, 40);
    expect(s.legacy).not.toBeNull();
    expect(s.annualizedTsr).toBeCloseTo(summarize(tenure).annualizedTsr, 12);
    expect(Number.isFinite(s.legacy!.tsr)).toBe(true);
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
      bookings: [1],
      pipelineValue: [1],
      events: { litigation: 0, recall: 0, programFailure: 0 },
      exitHealth: 1,
      maxRecessionLeverage: 0,
      evMultiple: [],
      legacy: null,
      earnings: [],
      splits: [],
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
