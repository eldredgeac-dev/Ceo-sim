import { playDay, playPortfolio, runPlayer, type Player } from '../bots/players';
import { cardView } from '../game/cards';
import { defaultCall } from '../game/call';
import { isReviewQuarter } from '../game/bu';
import { TENURE_QUARTERS, choose, finishCall, isPlanQuarter, newSession, openCall, setOrders, setPlan, setPosture, setTeamOrders, startNextQuarter, type Session } from '../game/session';
import { Rng } from '../engine/rng';
import { breathe } from './breathe';

/** Play a tenure with a bot's choices through the real session API. Returns each quarter's results (after `measure`). */
export function playTo(seed: number, p: Player, measure: (s: Session) => Session = (s) => s, quarters = TENURE_QUARTERS): Session[] {
  const rng = new Rng(seed * 7919 + 101);
  const out: Session[] = [];
  let s = newSession(seed);
  for (;;) {
    if (p.team) s = setTeamOrders(s, p.team(s, rng));
    if (p.plan && isPlanQuarter(s.quarter)) s = setPlan(s, p.plan(s, rng));
    if (p.postures && isReviewQuarter(s.quarter)) for (const [id, x] of Object.entries(p.postures(s, rng))) s = setPosture(s, id, x);
    s = playPortfolio(s, p);
    s = setOrders(s, p.orders(s, rng));
    s = playDay(s, p);
    for (const c of s.cards) {
      const pick = p.card(s, c.id, cardView(s, c).options.map((o) => o.id), rng);
      if (pick !== null) s = choose(s, c.id, pick);
    }
    s = openCall(s);
    s = measure(finishCall(s, { ...defaultCall(0), guide: p.guide(s, rng) }));
    out.push(s);
    if (s.quarter >= quarters) return out;
    s = startNextQuarter(s);
  }
}

/** `runPlayer`, with a pause every few games: the test runner gives up on a worker that stays silent for a minute, and GitHub's machine is slow. */
export async function playAll(p: Player, seeds: number[]): Promise<ReturnType<typeof runPlayer>> {
  const out: ReturnType<typeof runPlayer> = [];
  for (let i = 0; i < seeds.length; i += 5) {
    out.push(...runPlayer(p, seeds.slice(i, i + 5)));
    await breathe();
  }
  return out;
}
