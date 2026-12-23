import { describe, expect, it } from 'vitest';
import { cardView } from '../game/cards';
import { GUIDES, type GuideId, defaultCall } from '../game/call';
import { guidanceOutlook, riskWord } from '../game/guidance';
import { cfoMemo, credScore, peRows, priceView } from '../game/explain';
import { rivalMoveText } from '../game/news';
import { stockLine, type RecapItem } from '../game/recap';
import { tradeoff } from '../game/tradeoff';
import { withLedger } from '../game/ledger';
import type { OptionRead } from '../game/forecasts';
import { closeQuarter, finishCall, newSession, openCall, startNextQuarter, type CardState, type Session } from '../game/session';

describe('guide names follow the odds', () => {
  it('"Conservative" is never a likely miss, in any quarter of any game', () => {
    const words = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      let s = newSession(seed);
      for (let q = 0; q < 12; q++) {
        s = openCall(s);
        for (const r of guidanceOutlook(s)!.rows) {
          const w = riskWord(r.streetChance);
          words.add(w);
          if (w === 'Conservative' || w === 'Very safe') expect(r.streetChance).toBeGreaterThan(0.59);
          if (w === 'Stretch' || w === 'Long shot') expect(r.streetChance).toBeLessThan(0.41);
        }
        s = startNextQuarter(finishCall(s, { ...defaultCall(0.036), guide: (['stretch', 'plan', 'conservative', 'sandbag'] as GuideId[])[q % 4]! }));
      }
    }
    expect([...words].sort()).toEqual(['Coin flip', 'Conservative', 'Long shot', 'Stretch', 'Very safe']);
    for (const g of GUIDES) expect(g.label).toMatch(/plan$/);
  }, 30_000);
});

describe('news your choices made is yours', () => {
  const close = (kind: string, choice: string): Session => {
    const s = newSession(7);
    return closeQuarter({ ...s, cards: [{ ...s.cards[0]!, kind, choice } as CardState] });
  };

  it('fighting the activist has its own bar, outside sentiment and luck', () => {
    const s = close('activist', 'pass');
    const v = priceView(withLedger(s));
    const bar = v.peRows.find((r) => r.id === 'ownNews')!;
    expect(bar.notYou).toBe(false);
    expect(bar.pts).toBeLessThan(-0.01);
    expect(bar.details[0]!.label).toBe('Fight with the activist');
    expect(v.peRows.find((r) => r.id === 'sentiment')!.details.some((d) => d.cause === 'news')).toBe(false);
    expect(v.peRows.reduce((a, r) => a + r.pts, 0)).toBeCloseTo(v.pe.pts, 9);
  });

  it('a takeover rumor you left alone stays outside your doing', () => {
    const s = close('takeoverRumor', 'pass');
    const log = s.history.at(-1)!;
    expect(log.newsOwn).toBeUndefined();
    const rows = peRows(s.records.at(-1)!, 0.05, log.newsName, undefined, log.newsOwn);
    expect(rows.some((r) => r.id === 'ownNews')).toBe(false);
    expect(rows.find((r) => r.id === 'sentiment')!.details.find((d) => d.cause === 'news')!.label).toBe('Takeover rumor');
  });
});

describe('one-line reads', () => {
  it('the CFO says credibility holds only when the score did', () => {
    let s = newSession(7);
    let moved = 0;
    for (let q = 0; q < 8; q++) {
      s = closeQuarter(s);
      const r = s.records.at(-1)!;
      const d = credScore(r.credibility) - credScore(r.credibilityBefore);
      expect(cfoMemo(s).includes('Credibility holds')).toBe(d === 0);
      if (d) moved++;
      s = startNextQuarter(s);
    }
    expect(moved).toBeGreaterThan(3);
  });

  it('a rival whose stock goes against its results says "despite"', () => {
    expect(rivalMoveText('Vantrell', -0.034, 0.02)).toBe('Vantrell stock slides 3.4% despite an earnings beat');
    expect(rivalMoveText('Vantrell', 0.034, 0.02)).toBe('Vantrell stock climbs 3.4% on an earnings beat');
    expect(rivalMoveText('Vantrell', 0.034, -0.02)).toBe('Vantrell stock climbs 3.4% despite an earnings miss');
  });

  it('the trade-off names this year and 3 years out', () => {
    const r = (lo: number, hi: number) => ({ lo, mid: (lo + hi) / 2, hi });
    const o = (eps: [number, number], value: [number, number]) => ({ eps: r(...eps), valueY3: r(...value) }) as OptionRead;
    expect(tradeoff(o([0.01, 0.04], [-0.087, -0.028]), 2.2)).toBe('A little more EPS this year, but a lower value in 3 years.');
    expect(tradeoff(o([-0.2, -0.1], [0.05, 0.1]), 2.2)).toBe('Less EPS this year, but a higher value in 3 years.');
    expect(tradeoff(o([0.1, 0.2], [0.05, 0.1]), 2.2)).toBe('More EPS this year and a higher value in 3 years.');
    expect(tradeoff(o([-0.1, 0.2], [-0.05, 0.1]), 2.2)).toBe('EPS this year and value in 3 years could both go either way.');
    expect(tradeoff(o([0, 0], [0, 0]), 2.2)).toBe('Little change to EPS this year or value in 3 years.');
  });

  it('each choice’s effect on the stock comes with a reason', () => {
    let s = newSession(7);
    let n = 0;
    for (let q = 0; q < 8; q++) {
      s = withLedger(closeQuarter({ ...s, cards: s.cards.map((c) => ({ ...c, choice: cardView(s, c).options[0]!.id })) }));
      for (const i of s.recap as RecapItem[]) {
        n++;
        expect(stockLine(i)).toMatch(Math.abs(i.price) < 0.0005 ? /^No effect/ : /^[+−][\d.]+% on the stock, (mostly|partly) from /);
      }
      s = startNextQuarter(s);
    }
    expect(n).toBeGreaterThan(20);
  });
});
