/** The longest check in the suite, in a file of its own so the other guidance tests run beside it. */
import { describe, expect, it } from 'vitest';
import { deliberate, type PlayResult, type Player } from '../bots/players';
import { playAll } from './play';
import { breathe } from './breathe';

describe('guidance is worth reading, over whole careers', () => {
  it('bot check: guiding on the CFO’s read clearly beats always guiding conservatively', async () => {
    // 240 games: the gain runs from 0.2 to 1.4 points a year between sets of 120, against a bar of 0.4.
    const games = Array.from({ length: 240 }, (_, i) => 1 + i);
    const play = async (p: Player) => {
      const out: PlayResult[] = [];
      for (let i = 0; i < games.length; i += 40) {
        out.push(...await playAll(p, games.slice(i, i + 40)));
        await breathe();
      }
      return out;
    };
    const read = await play(deliberate());
    const fixed = await play(deliberate({ guide: 'conservative' }));
    const wins = read.filter((x, i) => x.player > fixed[i]!.player).length / games.length;
    const gain = read.reduce((a, x, i) => a + x.edge - fixed[i]!.edge, 0) / games.length;
    expect(wins).toBeGreaterThan(0.55);
    expect(gain).toBeGreaterThan(0.004);
  }, 1_800_000);
});
