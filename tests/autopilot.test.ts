import { describe, expect, it } from 'vitest';
import { autopilot, playGame } from '../bots/players';
import { running } from '../game/initiatives';
import { closeQuarter, newSession, setAutoStrategy, startNextQuarter } from '../game/session';
import { delegate } from '../game/forecasts';
import { MARKET_RAISE, defaultPlan } from '../game/workforce';

describe('autopilot', () => {
  it('the COO keeps one slot open and fills the rest: one program in Year 1, then up to two', () => {
    let year1 = 0;
    let later = 0;
    for (const seed of [3, 11, 24]) {
      playGame(seed, {
        ...autopilot,
        onEnd: (s) => {
          const at = (q: number) => s.initiatives.filter((i) => i.start <= q && (i.ended ?? Infinity) > q).length;
          for (let q = 0; q < 4; q++) expect(at(q)).toBeLessThanOrEqual(1);
          for (let q = 4; q < s.quarter; q++) expect(at(q)).toBeLessThanOrEqual(2);
          year1 += at(3);
          later = Math.max(later, at(8));
        },
      });
    }
    expect(year1).toBeGreaterThan(0);
    expect(later).toBe(2);
  });

  it('starts none when you turn the COO off', () => {
    let s = setAutoStrategy(newSession(3), false);
    for (let q = 0; q < 6; q++) s = startNextQuarter(closeQuarter(delegate(s)));
    expect(running(s.initiatives)).toHaveLength(0);
  });

  it('a weak CHRO lets pay slip, but catches it up once it is 2% behind', () => {
    const s = newSession(3);
    const market = MARKET_RAISE[s.state.regime];
    const plan = (payIndex: number, chro: number) => defaultPlan({ ...s.workforce, payIndex }, s.state, 4, chro).raise;
    expect(plan(1, 30)).toBeLessThan(plan(1, 60));
    expect(plan(1, 30)).toBeLessThan(market);
    expect(plan(0.97, 30)).toBeGreaterThanOrEqual(market);
  });
});
