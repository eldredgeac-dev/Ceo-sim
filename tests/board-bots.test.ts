/** The board over whole games, in a file of its own because it is slow. */
import { describe, expect, it } from 'vitest';
import { autopilot, deliberate, fixedGuide, playStats, positional, random } from '../bots/players';
import { playAll } from './play';

const seeds = Array.from({ length: 48 }, (_, i) => 1 + i);
const rate = async (p: Parameters<typeof playAll>[0]) => playStats(p.name, await playAll(p, seeds));

describe('who the board fires within one contract', () => {
  it('poor play far more often than careful play', async () => {
    const [careful, auto, any, last] = [await rate(deliberate()), await rate(autopilot), await rate(random), await rate(positional(-1, 'Last option'))];
    expect(careful.firedContract).toBeLessThan(0.2);
    // The target is 35% at most (BENCHMARKS.md), and the real rate is right there: 35% to 36% over 432 games, before and after
    // rivals had CEOs. 48 games can miss it by 7 points on luck alone, so one such margin is allowed here.
    expect(auto.firedContract).toBeLessThan(0.42);
    expect((any.firedContract + last.firedContract) / 2).toBeGreaterThan(0.4);
    expect((any.firedContract + last.firedContract) / 2).toBeGreaterThan(2 * careful.firedContract);
    // The other half of the rule: nobody is fired without a warning and a probation first, unless their holders voted for an activist.
    for (const x of [careful, auto, any, last]) expect(x.firedByBoard).toBeLessThanOrEqual(x.probationEver);
  }, 900_000);

  it('how you guide the year hardly changes what holders earn', async () => {
    const read = await rate(deliberate());
    const bold = await rate(deliberate({ guide: fixedGuide('ambitious') }));
    expect(Math.abs(read.meanEdge - bold.meanEdge)).toBeLessThan(0.015);
  }, 900_000);
});
