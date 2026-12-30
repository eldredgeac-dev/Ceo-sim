/** A market slump hurts the rivals about as much as it hurts you (design doc §10), and the big-debt story's board has little patience (§4.1). */
import { describe, expect, it } from 'vitest';
import { STORIES } from '../data/stories';
import { mean, netDebt, ttmEbitda } from '../engine/metrics';
import { START_CONFIDENCE, goalDraft } from '../game/board';
import { newCareer } from '../game/career';
import { originFor } from '../game/origins';
import { newRivals, rivalSpec, stepRivals, type RivalState } from '../game/rivals';
import { shocksFor } from '../game/session';

const YEARS4 = 16;
const run = (seed: number, hit: number): RivalState[] => {
  let r = newRivals('expansion');
  for (let q = 0; q < YEARS4; q++) r = stepRivals(r, seed, YEARS4, q, (k) => (k === 4 || k === 5 ? { ...shocksFor(seed, k), market: shocksFor(seed, k).market + hit } : shocksFor(seed, k)), {}, [], []);
  return r;
};
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const margin = (r: RivalState) => ttmEbitda(r.state) / r.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);

describe('rivals in a slump', () => {
  it('keep a normal amount of debt instead of paying it all off', () => {
    const games = seeds.map((s) => run(s, 0));
    games[0]!.forEach((r, i) => {
      const typical = mean(games.map((g) => netDebt(g[i]!.state) / ttmEbitda(g[i]!.state)));
      expect(typical).toBeGreaterThan(0.6 * rivalSpec(r.id).leverage);
      expect(typical).toBeLessThan(rivalSpec(r.id).leverage + 1);
    });
  });

  it('build the plant their orders need, so lost orders give no margin back', () => {
    for (const r of run(3, 0)) {
      const needs = r.state.units.reduce((a, u, i) => a + 4 * r.state.config.units[i]!.capitalIntensity * u.quarterlyRevenue, 0);
      expect(r.state.balance.ppe / needs).toBeGreaterThan(0.95);
    }
    const lost = mean(seeds.map((s) => mean(run(s, 0).map(margin)) - mean(run(s, -1.5).map(margin))));
    expect(lost).toBeGreaterThan(0.009);
  });
});

describe('the board after the deal that went too far', () => {
  const seedOf = (id: string) => {
    let seed = 1;
    while (originFor(seed).origin.story !== id) seed++;
    return seed;
  };
  it('starts with less confidence and asks for debt under today’s', () => {
    const s = newCareer(seedOf('bigDeal'));
    expect(s.board!.confidence).toBe(STORIES.find((x) => x.id === 'bigDeal')!.strict!.confidence);
    expect(goalDraft(s).find((g) => g.id === 'debt')!.aim).toBeLessThan(s.state.street.valuation.leverage - 0.2);
    expect(newCareer(seedOf('sleepy')).board!.confidence).toBe(START_CONFIDENCE);
  });
});
