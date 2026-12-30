import { describe, expect, it } from 'vitest';
import { defaultStreetParams as SP, industrialCompany } from '../data/industrial';
import { deliberate, playGame } from '../bots/players';
import { fairValuePerShare } from '../engine/street';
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

  it('a market swing moves every stock by the same share, and a slump costs one with a lot of debt a little more', () => {
    const v = createCompany(industrialCompany, P, SP).street.valuation;
    const move = (turns: number, marketFactor: number) => {
      const at = (m: number) => fairValuePerShare({ ...v, debt: v.cash + turns * v.ttmEbitda, leverage: turns, marketFactor: m } as ValuationInputs, SP).perShare;
      return at(marketFactor) / at(0);
    };
    // In a good market debt earns nothing extra: the company you were dealt doesn't decide how far the swing takes you.
    expect(move(2.4, 0.15)).toBeCloseTo(Math.exp(0.15), 6);
    expect(move(0.5, 0.15)).toBeCloseTo(Math.exp(0.15), 6);
    expect(move(0.5, -0.15)).toBeCloseTo(Math.exp(-0.15), 6);
    expect(move(2.4, -0.15)).toBeLessThan(move(0.5, -0.15) - 0.01);
    expect(move(2.4, -0.15)).toBeGreaterThan(move(0.5, -0.15) - 0.06);
  });
});
