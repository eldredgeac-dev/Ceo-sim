/** Saved games for tools/shots.mjs: a perk to pick, a CEO with a long record, and one with a bad one. Prints one JSON object: name to save. */
import { deliberate, playOne, random, type Player } from '../bots/players';
import { Rng } from '../engine/rng';
import { LABELS } from '../data/ceo';
import { careerMoment, finishCareer, newCareer, retire, stay, takeJob } from '../game/career';
import { careerQuarter, perkOpen } from '../game/ceo';
import { lengthOf, serialize, startNextQuarter, type Session } from '../game/session';

const scenes: Record<string, string> = {};
const bad = (s: Session) => s.ceo!.labels.filter((l) => !LABELS.find((x) => x.id === l)!.good).length;
function career(seed: number, p: Player, look: (s: Session) => boolean): void {
  let s = newCareer(seed);
  while (s.phase !== 'ended') {
    if (look(s)) return;
    s = playOne(s, p, new Rng(s.seed * 7919 + s.quarter));
    if (s.quarter >= lengthOf(s)) {
      s = finishCareer(s);
      look(s);
      return;
    }
    const m = careerMoment(s);
    if (m?.due && !m.board.renews) s = m.offers.length ? takeJob(s, m.offers[0]!.rivalId) : retire(s);
    else s = m ? stay(s) : startNextQuarter(s);
  }
}
for (let seed = 1; seed < 12 && !(scenes.perk && scenes.late && scenes.end); seed++)
  career(seed, deliberate(), (s) => {
    if (perkOpen(s)) scenes.perk ??= serialize(s);
    if (careerQuarter(s) >= 30 && s.phase === 'briefing' && s.ceo!.labels.length >= 2) scenes.late ??= serialize(s);
    if (s.phase === 'ended') scenes.end ??= serialize(s);
    return false;
  });
for (let seed = 1; seed < 12 && !scenes.bad; seed++)
  career(seed, random, (s) => {
    if (s.phase === 'briefing' && s.quarter && bad(s) >= 2) scenes.bad ??= serialize(s);
    return !!scenes.bad;
  });
process.stdout.write(JSON.stringify(scenes));
