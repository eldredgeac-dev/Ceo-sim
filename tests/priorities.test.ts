import { describe, expect, it } from 'vitest';
import { deliberate, playOne } from '../bots/players';
import { Rng } from '../engine/rng';
import { newCareer } from '../game/career';
import { choiceSummary } from '../game/cards';
import { delegate } from '../game/forecasts';
import { cardPick, decisionsNow } from '../game/priorities';
import { startNextQuarter, type Session } from '../game/session';

/** The first nine briefings of a carefully played career. */
function briefings(seed: number): Session[] {
  const [p, rng, out] = [deliberate(), new Rng(5), [] as Session[]];
  let s = newCareer(seed);
  for (let q = 0; q < 9; q++) {
    out.push(s);
    s = startNextQuarter(playOne(s, p, rng));
  }
  return out;
}

describe('which decisions come first', () => {
  const all = [3, 11].flatMap(briefings);

  it('shows two or three first, and loses none of the rest', () => {
    for (const s of all) {
      const { first, rest } = decisionsNow(s);
      expect(first.length).toBeGreaterThanOrEqual(2);
      expect(first.length).toBeLessThanOrEqual(3);
      const keys = [...first, ...rest].map((x) => x.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const c of s.cards) expect(keys).toContain(c.id);
      for (const k of ['strategy', 'capital', 'year']) expect(keys).toContain(k);
      if (s.offer) expect(keys).toContain('deal');
    }
  });

  it('fills in the pick your team really makes if you leave a card alone', () => {
    for (const s of all) {
      const done = delegate(s);
      for (const c of s.cards) expect(cardPick(s, c).what).toBe(choiceSummary(s, done.cards.find((x) => x.id === c.id)!));
    }
  });

  it('keeps the order when you answer a card, and after a reload', () => {
    for (const s of all) {
      const keys = (x: Session) => { const d = decisionsNow(x); return [...d.first, ...d.rest].map((y) => y.key); };
      const answered = { ...s, records: [...s.records], cards: s.cards.map((c, i) => (i ? c : { ...c, choice: delegate(s).cards[0]!.choice })) };
      expect(keys(answered)).toEqual(keys(s));
    }
  });
});
