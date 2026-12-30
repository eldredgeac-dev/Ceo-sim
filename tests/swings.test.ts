import { describe, expect, it } from 'vitest';
import { defaultStreetParams as SP, industrialCompany } from '../data/industrial';
import { deliberate, playGame } from '../bots/players';
import { evMultiple } from '../engine/street';
import type { ValuationInputs } from '../engine/types';
import type { Session } from '../game/session';
import { defaultEngineParams as P } from '../data/industrial';
import { createCompany } from '../engine/sim';

const corr = (a: number[], b: number[]) => {
  const m = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const [ma, mb] = [m(a), m(b)];
  const cov = a.reduce((s, v, i) => s + (v - ma) * (b[i]! - mb), 0);
  return cov / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
};

describe('market swings', () => {
  it('move your stock often, and your rivals’ with it', () => {
    const you: number[] = [];
    const them: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      let end: Session | undefined;
      playGame(seed, { ...deliberate(), onEnd: (s) => (end = s) });
      end!.records.forEach((r) => you.push(r.priceReturn));
      const paths = end!.rivals.map((r) => r.prices);
      end!.records.forEach((_, q) => them.push(paths.reduce((a, p) => a + p[q + 1]! / p[q]! - 1, 0) / paths.length));
    }
    const big = you.filter((x) => Math.abs(x) > 0.1).length / you.length;
    expect(big).toBeGreaterThan(0.12);
    expect(corr(you, them)).toBeGreaterThan(0.5);
  }, 180_000);

  it('a slump hits a company with a lot of debt harder, and costs one with little debt no more', () => {
    const v = createCompany(industrialCompany, P, SP).street.valuation;
    const drop = (leverage: number) => {
      const at = (marketFactor: number): number => evMultiple({ ...v, leverage, marketFactor } as ValuationInputs, SP);
      return at(-0.15) / at(0);
    };
    expect(drop(0.5)).toBeCloseTo(Math.exp(-0.15), 6);
    expect(drop(2.4)).toBeLessThan(drop(0.5) - 0.05);
    // In a good market debt earns nothing extra.
    const up = (leverage: number) => evMultiple({ ...v, leverage, marketFactor: 0.15 }, SP) / evMultiple({ ...v, leverage, marketFactor: 0 }, SP);
    expect(up(2.4)).toBeCloseTo(up(0.5), 6);
  });
});
