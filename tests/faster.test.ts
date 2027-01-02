import { describe, expect, it } from 'vitest';
import { deliberate, playOne } from '../bots/players';
import { thinkCard } from '../bots/cards';
import { Rng } from '../engine/rng';
import { boardCause, boardStory } from '../game/board';
import { newCareer } from '../game/career';
import { buildDeck } from '../game/deck';
import { withLedger } from '../game/ledger';
import { cardRead } from '../game/forecasts';
import { startNextQuarter, type Session } from '../game/session';
import { shortDeck, type SlideId } from '../game/show';

const quarters = (seed: number, n = 8) => {
  const [p, rng] = [deliberate(), new Rng(5)];
  const [open, done]: [Session[], Session[]] = [[], []];
  let s = newCareer(seed);
  for (let q = 0; q < n; q++) {
    open.push(s);
    done.push(withLedger(playOne(s, p, rng)));
    s = startNextQuarter(done.at(-1)!);
  }
  return { open, done };
};

describe('a faster quarter (build 5)', () => {
  const runs = [11, 21].map((seed) => quarters(seed));

  it('opens on a few slides in the deck’s own order, and never drops what matters', () => {
    for (const { done } of runs) for (const [q, s] of done.entries()) {
      const order = buildDeck(s).show!.order;
      const short = shortDeck({ mood: buildDeck(s).show!.mood, order }, q);
      expect(short).toEqual(order.filter((id) => short.includes(id)));
      for (const id of ['cover', 'earnings', 'deal', 'campaign'] as SlideId[]) expect(short.includes(id)).toBe(order.includes(id));
      for (const id of order.filter((x) => x.startsWith('unit:'))) expect(short).toContain(id);
      // How the year is going: halfway, and when it ends.
      if (q % 2) expect(short.includes('outlook')).toBe(order.includes('outlook'));
      if (q % 4 < 3) expect(short.filter((id) => !id.startsWith('unit:')).length).toBeLessThanOrEqual(7);
    }
  });

  it('shows the whole deck rather than hide a single slide', () => {
    expect(shortDeck({ mood: 'steady', order: ['cover', 'groups', 'earnings', 'cash'] }, 0)).toEqual(['cover', 'groups', 'earnings', 'cash']);
  });

  it('names the biggest reason the board moved, on the side it moved', () => {
    for (const { done } of runs) for (const s of done) {
      const e = s.board!.log.at(-1)!;
      const cause = boardCause(e);
      if (!cause) continue;
      const side = e.lines.filter((l) => (e.to >= e.from ? l.points > 0 : l.points < 0));
      const most = Math.max(...side.map((l) => Math.abs(l.points)));
      expect(side.filter((l) => Math.abs(l.points) === most).some((l) => cause.includes(l.text))).toBe(true);
    }
  });

  it('tells the board’s change as one sentence, and still reads entries from older saves', () => {
    for (const { done } of runs) for (const s of done) {
      const e = s.board!.log.at(-1)!;
      const story = boardStory(e);
      expect(story).toMatch(e.to === e.from ? /^Confidence stayed at \d+\. What helped most: [^A-Z].+\.$/ : /^Confidence (rose|fell) \d+ to \d+, mainly because [^A-Z].+\.$/);
      expect(story).not.toMatch(/undefined|NaN|\.\./);
    }
    const old = { quarter: 1, from: 60, to: 55, stage: 'fine' as const, was: 'fine' as const, lines: [{ label: 'A new year', text: 'Last year counts for less', points: -5 }] };
    expect(boardStory(old)).toBe('Confidence fell 5 to 55. What hurt most: a new year. Last year counts for less.');
  });

  it('someone who weighs the whole card always lands on a real answer', () => {
    for (const { open } of runs) for (const s of open) for (const c of s.cards) {
      const pick = thinkCard(s, c);
      expect(pick === 'pass' || pick in cardRead(s, c.id).lead.options).toBe(true);
    }
  });
});
