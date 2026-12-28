/** The workforce rules played over whole careers, in a file of its own because it is one of the longest. */
import { beforeAll, describe, expect, it } from 'vitest';
import { PLAN_RULES, deliberate, dominantOf, planPlayer } from '../bots/players';
import { playAll } from './play';
import { mean } from '../engine/metrics';
import { breathe } from './breathe';

describe('no single workforce strategy dominates (bots)', () => {
  // 16 games was small enough for luck to crown a rule; 48 is steady.
  const seeds = Array.from({ length: 48 }, (_, i) => 500 + i);
  const set: Parameters<typeof dominantOf>[0] = [];
  // Played here, not while the file loads: vitest's timings leave loading out, which hid how long this takes.
  beforeAll(async () => {
    for (const p of [deliberate(), ...Object.entries(PLAN_RULES).map(([name, rule]) => planPlayer(name, rule))]) {
      set.push({ name: p.name, rs: await playAll(p, seeds) });
      await breathe();
    }
  }, 1_800_000);

  it('no fixed rule is best on mean, median and downside while beating every other head to head', () => {
    // The careful plan adapts, so it may be the best way to plan; only a fixed rule must not dominate.
    expect([null, 'Deliberate']).toContain(dominantOf(set));
  });

  it('always cutting and always maxing equity both lose to the careful plan', () => {
    const edge = (n: string) => mean(set.find((x) => x.name === n)!.rs.map((r) => r.edge));
    expect(edge('Always cut')).toBeLessThan(edge('Deliberate') - 0.03); // edges are fractions: 3 pts a year
    expect(edge('Always max equity')).toBeLessThan(edge('Deliberate'));
  });

  it('keeps the careful plan’s SBC and dilution near the benchmarks', () => {
    const d = set[0]!.rs;
    expect(mean(d.map((r) => r.sbcPct))).toBeGreaterThan(0.005);
    expect(mean(d.map((r) => r.sbcPct))).toBeLessThan(0.015);
    expect(mean(d.map((r) => r.dilution))).toBeGreaterThan(0.005);
    expect(mean(d.map((r) => r.dilution))).toBeLessThan(0.012);
  });
});
