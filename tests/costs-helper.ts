import { deliberate, playOne } from '../bots/players';
import { Rng } from '../engine/rng';
import { newCareer } from '../game/career';
import { withLedger } from '../game/ledger';
import { startNextQuarter, type Session } from '../game/session';

/** A game played by a careful bot, at the results of its `n`th quarter, with every choice measured. */
export function P(seed: number, n: number): Session {
  let s = newCareer(seed);
  const [p, rng] = [deliberate(), new Rng(5)];
  for (let q = 0; q < n; q++) {
    if (q) s = startNextQuarter(s);
    s = withLedger(playOne(s, p, rng));
  }
  return s;
}
