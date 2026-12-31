/** Two old crashes found by bots (docs/PLAYTEST.md): the freeze in roundToSum and the crash in gradeOf. */
import { describe, expect, it } from 'vitest';
import { roundToSum } from '../game/bridges';
import { gradeOf } from '../game/skills';
import { aged, resultsFor } from '../game/growth';
import { newSession } from '../game/session';
import { shownPotential } from '../game/execs';

const total = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe('roundToSum always ends', () => {
  it('ends on numbers that aren’t numbers, and on nothing', () => {
    expect(roundToSum([], 5, 1)).toEqual([]);
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(roundToSum([1, 2], bad, 1)).toEqual([1, 2]);
      expect(roundToSum([bad, 2], 3, 1).every(Number.isFinite)).toBe(true);
    }
  });
  it('ends quickly when the parts are nowhere near the total, and still adds up', () => {
    const t = Date.now();
    expect(total(roundToSum([1.4, 2.6, 3], 2_000_000_003, 1))).toBe(2_000_000_003);
    expect(total(roundToSum([1, 2, 3], -5_000_000_000, 1))).toBe(-5_000_000_000);
    expect(roundToSum([1, 2], 1e300, 0.01)).toHaveLength(2);
    expect(Date.now() - t).toBeLessThan(500);
  });
  it('still rounds an ordinary bridge the same way', () => {
    expect(roundToSum([1.4, 1.4, 1.2], 4, 1)).toEqual([2, 1, 1]);
  });
});

describe('gradeOf always finds a grade', () => {
  it('gives the lowest grade to anything below the scale', () => {
    expect([90, 85, 84, 65, 64, 0].map(gradeOf)).toEqual(['A', 'A', 'B', 'C', 'D', 'D']);
    expect([-1, NaN].map(gradeOf)).toEqual(['D', 'D']);
  });
  it('a year with no valid sales can’t spoil a leader’s skills', () => {
    const s = newSession(7);
    const broken = structuredClone(s.state);
    const point = structuredClone(broken.trailing.at(-1)!);
    point.point.revenue = NaN;
    for (const u of point.point.units) u.revenue = NaN;
    broken.trailing = Array.from({ length: 8 }, () => structuredClone(point));
    const results = resultsFor(broken, s.rivals);
    expect(results).toBe(0);
    const cfo = s.team.seats.cfo;
    const older = aged(cfo, { results, stretch: false }, 4, 0);
    expect(Object.values(older.skills).every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(shownPotential(s, older).mid)).toBe(true);
  });
});
