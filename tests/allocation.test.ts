/** Build 2: the yearly capital plan, the quarterly check, stock sales, ratings and the dividend. */
import { describe, expect, it } from 'vitest';
import {
  CEILING,
  buybackMove,
  capitalSummary,
  dividendMove,
  fit,
  isCapitalQuarter,
  limits,
  quarterFlows,
  ratingCost,
  saleRead,
  yearView,
  type CapitalPlan,
} from '../game/allocation';
import { askBoard } from '../game/authorization';
import { agencyNote } from '../game/capital';
import { closeQuarter, deserialize, newSession, serialize, setCapital, setCheck, startNextQuarter, type Session } from '../game/session';
import { recap, recapTargets, replay } from '../game/recap';
import { creditMove } from '../engine/street';
import { CAPITAL_RULES, FLEX_RULES, capitalPlayer, dominantOf, flexPlayer, timingPlayer } from '../bots/players';
import { playAll } from './play';
import { mean } from '../engine/metrics';
import { breathe } from './breathe';

const plan = (s: Session, p: Partial<CapitalPlan>) => setCapital(s, { ...s.capital, ...p });
const year = (s: Session, checks: Parameters<typeof setCheck>[1][] = []) => {
  for (let q = 0; q < 4; q++) {
    if (checks[q]) s = setCheck(s, checks[q]!);
    s = closeQuarter(s);
    if (q < 3) s = startNextQuarter(s);
  }
  return s;
};
const total = (s: Session, f: (r: Session['records'][number]) => number) => s.records.reduce((a, r) => a + f(r), 0);

describe('the yearly plan', () => {
  it('does what it says: buybacks a quarter at a time, new bonds up front, stock sold, and the books balance', () => {
    const s = year(plan(askBoard(newSession(3), 500), { buyback: 400, debt: 500, equity: 200, deals: 200, sale: 'atm' }));
    expect(total(s, (r) => r.buybackExecuted)).toBeCloseTo(400, 0);
    expect(s.records[0]!.cashFlow.debtIssued).toBeGreaterThanOrEqual(500);
    expect(s.state.bonds!.some((b) => b.amount === 500)).toBe(true);
    expect(total(s, (r) => r.cashFlow.stockIssued ?? 0)).toBeCloseTo(200, 0);
    for (const r of s.records) {
      const b = r.balance;
      const assets = b.cash + b.receivables + b.inventory + b.ppe + b.goodwill;
      expect(Math.abs(assets - b.payables - b.restructuringReserve - b.legalReserve - b.debt - b.totalEquity)).toBeLessThan(1e-6 * assets);
    }
  });

  it('sources and uses add up to the same, before and during the year', () => {
    let s = plan(newSession(4), { debt: 600, buyback: 900 });
    for (let q = 0; q < 3; q++) {
      const v = yearView(s);
      const add = (xs: { v: number }[]) => xs.reduce((a, x) => a + x.v, 0);
      expect(Math.abs(add(v.sources) - add(v.uses))).toBeLessThan(3);
      s = startNextQuarter(closeQuarter(s));
    }
  });

  it('is set only in a first quarter, and stays inside what you can borrow and sell', () => {
    const s = newSession(5);
    const later = startNextQuarter(closeQuarter(s));
    expect(isCapitalQuarter(later.quarter)).toBe(false);
    expect(plan(later, { buyback: 5000 })).toBe(later);
    const wild = fit(s.state, { ...s.capital, debt: 1e6, equity: 1e6 });
    expect(wild.debt).toBe(limits(s.state, s.capital.rating).borrow);
    expect(wild.equity).toBe(limits(s.state, s.capital.rating).equity);
  });

  it('replays exactly, and the review can measure the plan and the check on their own', () => {
    const s = year(plan(newSession(6), { buyback: 1000, debt: 700, capex: 1.2 }), [{ buyback: 'plan' }, { buyback: 'double' }, { buyback: 'skip' }]);
    expect(replay(s.seed, s.history).state.street.price).toBe(s.state.street.price);
    const kinds = recapTargets(s).filter((t) => t.kind === 'capital').map((t) => t.id);
    expect(kinds).toEqual(['capital-0', 'check-1', 'check-2']);
    const measured = recap(s).filter((x) => x.kind === 'capital');
    expect(measured).toHaveLength(3);
  });

  it('survives a save, and an unfinished game from before it is not loaded half-broken', () => {
    const s = plan(newSession(7), { buyback: 300 });
    expect(deserialize(serialize(s))!.capital).toEqual(s.capital);
    expect(deserialize(serialize({ ...s, version: 15 }))).toBeNull();
    expect(capitalSummary(s.capital, s.capitalDefault)).toContain('$300M of buybacks');
  });
});

describe('the quarterly check', () => {
  const s = newSession(8);
  const p = { ...s.capital, buyback: 800, equity: 400, sale: 'atm' as const };
  const at = (quarter: number, used: { bought: number; sold: number }, c: Parameters<typeof quarterFlows>[3]) => quarterFlows({ ...s.state, quarter }, p, used, c, 0.02);
  it('moves money between quarters, never past the year’s plan', () => {
    expect(at(0, { bought: 0, sold: 0 }, { buyback: 'plan' }).buyback).toBe(200);
    expect(at(1, { bought: 200, sold: 100 }, { buyback: 'double' }).buyback).toBe(400);
    expect(at(1, { bought: 200, sold: 100 }, { buyback: 'skip', pause: true })).toMatchObject({ buyback: 0 });
    expect(at(3, { bought: 700, sold: 400 }, { buyback: 'double' }).buyback).toBe(100);
    expect(at(1, { bought: 200, sold: 100 }, { buyback: 'plan', pause: true }).sale).toBeUndefined();
  });
  it('stops buying near the rating you promised, and repays debt instead', () => {
    const deep = { ...s.state, balance: { ...s.state.balance, debt: 7000 } };
    const f = quarterFlows(deep, { ...p, rating: 'BBB', equity: 0 }, { bought: 0, sold: 0 }, { buyback: 'plan' }, 0);
    expect(f.buyback).toBe(0);
    expect(f.debt).toBe(-200);
  });
});

describe('what the Street makes of it', () => {
  it('a cut hurts far more than a raise helps', () => {
    expect(dividendMove(0.1, 0.4).sentiment).toBeGreaterThan(0);
    expect(dividendMove(-0.25, 0.3).sentiment).toBeLessThan(-5 * dividendMove(0.1, 0.4).sentiment);
    expect(dividendMove(-0.25, 0.3).credibility).toBeLessThan(0);
    const s = newSession(9);
    const price = (x: number) => closeQuarter(plan(s, { dividend: x })).state.street.price;
    expect(price(-0.5)).toBeLessThan(0.93 * price(0));
  });

  it('losing investment grade is a cliff: far worse than a step inside it', () => {
    expect(creditMove(2.7, 2.9)).toBeLessThan(4 * creditMove(1.4, 1.6));
  });

  it('buying back cheap stock is good news and dear stock is not', () => {
    expect(buybackMove(200, 18000, -0.1)).toBeGreaterThan(0);
    expect(buybackMove(200, 18000, 0.05)).toBeCloseTo(0, 12);
    expect(buybackMove(200, 18000, 0.25)).toBeLessThan(0);
  });

  it('a stock sale reads by the price and the reason', () => {
    const s = newSession(10);
    const deal = { ...s.capital, buyback: 0, equity: 500, deals: 500 };
    const growth = saleRead(s, deal)!;
    expect(growth.id).toBe('growth');
    const cheap = saleRead({ ...s, state: { ...s.state, street: { ...s.state.street, price: 0.7 * s.state.street.price } } }, deal)!;
    expect(cheap.id).toBe('cheap');
    const forced = saleRead({ ...s, state: { ...s.state, balance: { ...s.state.balance, debt: 7000 } } }, deal)!;
    expect(forced.id).toBe('forced');
    expect(saleRead(s, { ...deal, buyback: 500 })!.id).toBe('puzzle');
    expect(growth.sentiment).toBeGreaterThan(cheap.sentiment);
    expect(cheap.sentiment).toBeGreaterThan(forced.sentiment);
    expect(saleRead(s, { ...deal, equity: 0 })).toBeNull();
  });

  it('the agency’s note follows the plan, and the cost of a target adds up', () => {
    const { state } = newSession(11);
    expect(agencyNote(state, 1.1).outlook).toBe('stable');
    expect(agencyNote(state, 1.9)).toMatchObject({ rating: 'A', outlook: 'negative' });
    const deep = { ...state, balance: { ...state.balance, debt: 5500 } };
    expect(ratingCost(deep, 'A').shed).toBeGreaterThan(0);
    expect(ratingCost(deep, 'BBB').room).toBeGreaterThan(0);
    expect(CEILING.BBB).toBeLessThan(2.8);
  });
});

describe('no capital strategy dominates (bots)', () => {
  it('and buying cheap beats buying dear', async () => {
    const seeds = Array.from({ length: 40 }, (_, i) => 500 + i);
    const set: Parameters<typeof dominantOf>[0] = [];
    for (const p of [capitalPlayer('The CFO’s plan', null), ...Object.entries(CAPITAL_RULES).map(([n, r]) => capitalPlayer(n, r)), ...Object.entries(FLEX_RULES).map(([n, to]) => flexPlayer(n, to))]) {
      set.push({ name: p.name, rs: await playAll(p, seeds) });
      await breathe();
    }
    expect(dominantOf(set)).toBeNull();
    const edge = (n: string) => mean(set.find((x) => x.name === n)!.rs.map((r) => r.edge));
    expect(edge('Max leverage')).toBeLessThan(edge('The CFO’s plan') - 0.03);
    // Worth about 0.7 points a year, which 40 games can hide.
    const [cheap, dear] = [0, 0].map(() => [] as number[]);
    for (let i = 0; i < 100; i += 25) {
      const some = Array.from({ length: 25 }, (_, k) => 700 + i + k);
      cheap!.push(...(await playAll(timingPlayer('Buys cheap', false), some)).map((r) => r.edge));
      dear!.push(...(await playAll(timingPlayer('Buys dear', true), some)).map((r) => r.edge));
      await breathe();
    }
    expect(mean(cheap!)).toBeGreaterThan(mean(dear!));
  }, 1_800_000);
});
