/**
 * Does each card have an obvious answer? The likely best answer to every card, at many companies and moments
 * (design doc §3d). "Best" is the most value a share in three years, dividends included, with what each answer may bring
 * back counted in by its odds and none of the luck: what a player who could see everything on paper would pick.
 */
import { originFor } from '../game/origins';
import { STRATEGIES } from '../game/strategy';
import { newCareer } from '../game/career';
import { CARD_DEFS, cardView, isCore } from '../game/cards';
import { RIVAL_EVENTS } from '../game/rivalcards';
import { DRAWABLE, SITUATION_DEFS } from '../game/consequences';
import { factsOf, misses, tiltOf } from '../game/angles';
import { cardRead, truthOf } from '../game/forecasts';
import { maturing } from '../game/capital';
import { startNextQuarter, type CardState, type Session } from '../game/session';
import { coreUnits } from '../engine/portfolio';
import { Rng } from '../engine/rng';
import { committed } from './main-strategy';
import { autopilot, deliberate, playOne, random, readCard, type Player } from './players';

export interface Sample {
  kind: string;
  /** Value of each answer against passing, as a share. */
  v: Record<string, number>;
  best: string;
  /** What the team would do, what each adviser says, and what the careful bot picks. */
  team: string;
  lead: string;
  second?: string;
  careful: string;
  /** What someone picks who also weighs the facts the forecaster leaves out, knowing only which way each one points. */
  thinker: string;
  regret: number;
}

const PLAYERS: Player[] = [
  autopilot,
  deliberate(),
  random,
  ...STRATEGIES.filter((x) => x.id !== 'mixed').map((x) => committed(x.label, () => x.id)),
];

/** A card of this kind as it would be dealt now, or null when it wouldn't be. */
export function dealt(s: Session, kind: string, rng: Rng, force = false): CardState | null {
  const c: CardState = { id: `${s.quarter}-${kind}`, kind, choice: null };
  if (isCore(kind)) {
    if (kind === 'refinance') {
      const due = maturing(s.state).reduce((a, b) => a + b.amount, 0);
      return due ? { ...c, amount: due } : null;
    }
    if (kind === 'rdOpening') return s.quarter === 1 ? c : null;
    const units = coreUnits(s.state);
    if (CARD_DEFS[kind].perUnit) c.unitId = units[Math.floor(rng.next() * units.length)]!.id;
    return CARD_DEFS[kind].priority(s, c.unitId) > 0 ? c : null;
  }
  const def = SITUATION_DEFS[kind]!;
  if (def.group === 'consequence') {
    // A card that comes back from an earlier choice, as if you had made it.
    const units = coreUnits(s.state);
    c.unitId = units[Math.floor(rng.next() * units.length)]!.id;
    c.rivalId = s.rivals[Math.floor(rng.next() * s.rivals.length)]!.id;
    c.cause = { quarter: Math.max(0, s.quarter - 2), title: 'An earlier choice', choice: 'What you chose' };
    if (kind === 'integration' && s.quarter < 2) return null;
  } else if (!force && def.weight(s) <= 0) return null;
  def.setup?.(s, c, rng);
  return c;
}

export function sample(s0: Session, card: CardState): Sample {
  const s: Session = { ...s0, cards: [card] };
  const options = cardView(s, card).options.map((o) => o.id);
  const t = truthOf(s, card, options);
  const v: Record<string, number> = { pass: 0 };
  for (const o of options) v[o] = t.with[o]!.valueY3 / t.pass.valueY3 - 1;
  const best = Object.entries(v).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const r = cardRead(s, card.id);
  const team = (r.president ?? r.lead).autoPick;
  return { kind: card.kind, v, best, team, lead: r.lead.pick, ...(r.second ? { second: r.second.pick } : {}), careful: readCard(s, card.id, options), thinker: thinkCard(s, card), regret: v[best]! - v[team]! };
}

/**
 * A player who reads the whole card: the lead's range for value in three years, moved by the facts on the card that the lead says
 * they leave out. The card says which way a fact points, never how far, so each counts the same: a share of how wide the ranges are.
 */
export function thinkCard(s: Session, card: CardState): string {
  const r = cardRead(s, card.id);
  const reads = Object.entries(r.lead.options);
  if (card.camp || !reads.length) return readCard(s, card.id, reads.map(([o]) => o));
  const wide = reads.reduce((a, [, o]) => a + o.valueY3.hi - o.valueY3.lo, 0) / reads.length;
  const left = (choice: string) => factsOf(s, card).filter((f) => misses(s, card, r.lead.exec, f)).reduce((a, f) => a + Math.sign(tiltOf(s, card, choice, (x) => x.axis === f.axis)), 0);
  const off = left('pass');
  const all: [string, number][] = [['pass', 0], ...reads.map(([o, x]): [string, number] => [o, x.valueY3.mid + THINK * wide * (left(o) - off)])];
  return all.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
/** How much of a range a fact left out of it is worth. */
const THINK = 0.25;

/** Every card that could come up, at moments through one career. */
export function samples(seed: number, kinds: string[], quarters: number[]): Sample[] {
  const p = PLAYERS[seed % PLAYERS.length]!;
  const rng = new Rng(seed * 31 + 7);
  const out: Sample[] = [];
  let s = newCareer(seed, originFor(seed));
  for (let q = 0; q <= Math.max(...quarters); q++) {
    if (quarters.includes(q))
      for (const kind of kinds) {
        // A rival's planned move never comes by weight: take it as planned, from a CEO with any history with you.
        const planned = kind in RIVAL_EVENTS;
        const c = dealt(s, kind, rng, planned);
        if (c && planned) c.rival = { ...c.rival!, mind: Math.round(kind === 'rivalPartner' ? 20 + 30 * rng.next() : 35 - 60 * rng.next()) };
        if (c) out.push(sample(s, c));
      }
    s = startNextQuarter(playOne(s, p, rng));
    if (s.phase !== 'briefing') break;
  }
  return out;
}

/** Cards that only come back from an earlier choice. */
export const RETURNS = ['strike', 'plantOutage', 'integration', 'distributorRevolt', 'startupOffer', 'banDecided', 'founderLeaves'];
export const ALL_KINDS = [...Object.keys(CARD_DEFS), ...Object.keys(DRAWABLE).filter((k) => k !== 'raid' && k !== 'earlyWarning'), ...RETURNS];
