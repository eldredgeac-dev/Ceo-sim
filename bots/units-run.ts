/**
 * Building, buying and splitting units, each played the same way every time, against leaving the company as it is (design doc §7).
 * None should always win, and none should always lose.
 *   node tools/fast.mjs bots/units-run.ts [careers] [which,which] [years in the job, 10]
 */
import { ownNo, type DealPick } from '../game/mna';
import { bidOdds, cfoPick, diligence, overpayOdds, priceOf } from '../game/mna';
import { exitBlocked, splitOf } from '../game/exits';
import { ownedUnits } from '../game/units';
import { industryOf } from '../game/industries';
import { cannotStart, freeSlots, initiativeDef } from '../game/initiatives';
import { oddsShown } from '../game/launch';
import { lengthOf } from '../game/length';
import { ideasNow } from '../game/ventures';
import { Rng } from '../engine/rng';
import { newSession, setOrders, startNextQuarter, tenureTsr, type Session } from '../game/session';
import { buyAll, deliberate, playOne, venturePlayer, type Player } from './players';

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
/** Only the lab's ideas from new industries. */
const bold = (name: string, odds: number): Player => {
  const p = deliberate({ name });
  return { ...p, orders: (s, rng) => {
    const v = ideasNow(s).find((x) => x.industry);
    const o = v && oddsShown(s, v.id);
    const first = v && o && (o.lo + o.hi) / 2 >= odds && s.quarter + initiativeDef(v.id).duration < lengthOf(s) && !cannotStart(s, v.id) ? [{ defId: v.id }] : [];
    const rest = p.orders(first.length ? setOrders(s, { start: first, scale: [], kill: [] }) : s, rng);
    return { ...rest, start: [...first, ...rest.start.slice(0, Math.max(0, freeSlots(s) - first.length))] };
  } };
};
const PLAYERS: Player[] = [
  base('Leave it as it is'),
  base('Buy whole units, always fold', { deal: (s) => (big(s) ? buyAll('ask')(s) : undefined) as DealPick }),
  base('Buy whole units, always keep apart', { deal: (s) => (big(s) ? kept(s, buyAll('ask')(s)) : undefined) as DealPick }),
  base('Buy the good ones, whichever way suits', { deal: suited as Player['deal'] }),
  venturePlayer('Build every time', {}),
  venturePlayer('Build at even odds or better', { odds: 0.5 }),
  base('Split in Year 2, run both', { exits: splitAll('run') }),
  base('Split in Year 2, spin one off in Year 3', { exits: splitAll('spin') }),
  // Build 4B: stay in the trades you know, or spread out.
  base('Focused: buys close fits only, at a fair price', { deal: (s) => (s.offer!.own && !industryOf(s.offer!.own) && (s.offer!.fit ?? 1) >= 0.85 ? suited(s) : undefined) as DealPick }),
  base('Spread out: buys every business from a new industry', { deal: (s) => (industryOf(s.offer!.own) ? kept(s, buyAll('ask')(s)) : undefined) as DealPick }),
  base('Spread out, on the read: new industries at a fair price, backed while they grow', { deal: (s) => (industryOf(s.offer!.own) ? suited(s) : undefined) as DealPick }),
  bold('Builds into every new industry', 0),
  bold('Builds into new industries at 45% odds or better', 0.45),
];
void bidOdds;
/** One job of `years`, start to finish, whatever the board says on the way. */
const YEARS = Number(process.argv[4] ?? 10);
function long(p: Player, seed: number): { player: number; edge: number } {
  const rng = new Rng(seed * 7919 + 101);
  let s: Session = { ...newSession(seed), length: 4 * YEARS };
  while (s.phase !== 'ended') {
    s = playOne(s, p, rng);
    s = startNextQuarter(s);
  }
  const t = tenureTsr(s);
  return { player: t.player, edge: t.player - t.peers };
}
for (const [i, p] of PLAYERS.entries()) {
  if (only && !only.includes(String(i))) continue;
  const rs = seeds.map((seed) => long(p, seed));
  const e = rs.map((r) => r.edge).sort((a, b) => a - b);
  const at = (q: number) => +(100 * e[Math.min(e.length - 1, Math.floor(q * e.length))]!).toFixed(1);
  console.log(JSON.stringify({ i, name: p.name, edge: +((100 * e.reduce((a, x) => a + x, 0)) / e.length).toFixed(1), median: at(0.5), p10: at(0.1), p90: at(0.9), end: rs.map((r) => +r.player.toFixed(3)) }));
}
