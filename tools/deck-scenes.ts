/**
 * Saved games at three kinds of quarter, for tools/deck-shots.mjs to photograph: a record, a bad miss and a launch.
 *   npx tsx tools/deck-scenes.ts <out folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { committed, suited } from '../bots/main-strategy';
import { playOne } from '../bots/players';
import { Rng } from '../engine/rng';
import { careerMoment, newCareer, stay } from '../game/career';
import { withDeck } from '../game/deck';
import { withLedger } from '../game/ledger';
import type { StrategyId } from '../game/strategy';
import { serialize, startNextQuarter } from '../game/session';

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const SCENES: [name: string, seed: number, quarter: number, strategy?: StrategyId][] = [['great', 17, 10], ['bad', 35, 7, 'innovation'], ['launch', 21, 9]];
for (const [name, seed, quarter, strategy] of SCENES) {
  const bot = committed('Suited', strategy ? () => strategy : suited);
  // Never sell to a bidder: these are ordinary quarters.
  const p: typeof bot = { ...bot, card: (s, id, options, r) => (s.cards.find((c) => c.id === id)?.camp ? 'pass' : bot.card(s, id, options, r)) };
  const rng = new Rng(5);
  let s = playOne(newCareer(seed), p, rng);
  while (s.quarter <= quarter) s = playOne(careerMoment(s) ? stay(s) : startNextQuarter(s), p, rng);
  writeFileSync(`${out}/${name}.json`, serialize(withDeck(withLedger(s))));
}
