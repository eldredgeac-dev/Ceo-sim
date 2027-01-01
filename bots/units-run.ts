/**
 * Building, buying and splitting units, each played the same way every time, against leaving the company as it is (design doc §7).
 * None should always win, and none should always lose.
 *   node tools/fast.mjs bots/units-run.ts [careers] [which,which]
 */
import { ownNo, type DealPick } from '../game/mna';
import { bidOdds, cfoPick, diligence, overpayOdds, priceOf } from '../game/mna';
import { exitBlocked, splitOf } from '../game/exits';
import { ownedUnits } from '../game/units';
import type { Session } from '../game/session';
import { buyAll, deliberate, playStats, runPlayer, venturePlayer, type Player } from './players';

const games = Number(process.argv[2] ?? 60);
const only = process.argv[3]?.split(',');
// One JSON line a game set, as soon as it is done, so parts can run side by side.
const seeds = Array.from({ length: games }, (_, i) => 1000 + i);
const big = (s: Session) => !!s.offer!.own;
const kept = (s: Session, p: DealPick): DealPick => ({ ...p, ...(ownNo(s, s.offer!) ? {} : { own: true }) });
/** Takes each offer the way that fits it, when the price leaves room. */
const suited = (s: Session): DealPick | undefined => {
  const o = s.offer!;
  const ways = ([true, false] as const).filter((own) => !own || !ownNo(s, o)).map((own) => ({ own, d: diligence(s, o, own) }));
  const best = ways.sort((a, b) => b.d.worth[0] + b.d.worth[1] - a.d.worth[0] - a.d.worth[1])[0]!;
  const bid = (['top', 'ask', 'low'] as const).find((b) => overpayOdds(best.d, priceOf(o, b)) < 0.35);
  return bid && { ...cfoPick(s, o, bid), ...(best.own ? { own: true } : {}) };
};
const splitAll = (then: 'run' | 'spin') => (s: Session) => {
  const out: Record<string, { route: 'split' | 'spin'; cut: boolean; use: 'buyback' }> = {};
  if (s.quarter === 4) for (const u of ownedUnits(s.state)) if (splitOf(u.id) && !exitBlocked(s, u.id, 'split') && Object.keys(out).length < 1) out[u.id] = { route: 'split', cut: false, use: 'buyback' };
  if (then === 'spin' && s.quarter === 8) for (const u of ownedUnits(s.state)) if (u.joined?.how === 'split') out[u.id] = { route: 'spin', cut: true, use: 'buyback' };
  return out;
};
const base = (name: string, more: Partial<Player> = {}): Player => ({ ...deliberate({ name }), ...more });
const PLAYERS: Player[] = [
  base('Leave it as it is'),
  base('Buy whole units, always fold', { deal: (s) => (big(s) ? buyAll('ask')(s) : undefined) as DealPick }),
  base('Buy whole units, always keep apart', { deal: (s) => (big(s) ? kept(s, buyAll('ask')(s)) : undefined) as DealPick }),
  base('Buy the good ones, whichever way suits', { deal: suited as Player['deal'] }),
  venturePlayer('Build every time', {}),
  venturePlayer('Build at even odds or better', { odds: 0.5 }),
  base('Split in Year 2, run both', { exits: splitAll('run') }),
  base('Split in Year 2, spin one off in Year 3', { exits: splitAll('spin') }),
];
void bidOdds;
const ref = only ? null : runPlayer(PLAYERS[0]!, seeds);
for (const [i, p] of PLAYERS.entries()) {
  if (only && !only.includes(String(i))) continue;
  const rs = i === 0 && ref ? ref : runPlayer(p, seeds);
  const s = playStats(p.name, rs);
  console.log(JSON.stringify({ i, name: p.name, edge: +(100 * s.meanEdge).toFixed(1), median: +(100 * s.medianEdge).toFixed(1), end: rs.map((r) => +r.player.toFixed(3)) }));
}
