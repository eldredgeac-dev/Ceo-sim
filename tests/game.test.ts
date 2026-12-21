import { describe, expect, it } from 'vitest';
import { defaultStreetParams as SP } from '../data/industrial';
import { explainMove } from '../engine/attribution';
import { fairValuePerShare } from '../engine/street';
import { runGame } from '../engine/sim';
import { industrialCompany, defaultEngineParams as P } from '../data/industrial';
import { passive } from '../bots/strategies';
import {
  TENURE_QUARTERS,
  choose,
  closeQuarter,
  deserialize,
  newSession,
  previewOption,
  serialize,
  startNextQuarter,
  type Session,
} from '../game/session';
import { CARD_DEFS, cardView } from '../game/cards';
import { DAYS_PER_QUARTER, PRE_QUARTERS, chartData, tradingDays } from '../game/chart';
import { moveRows, moveStory, callSummary } from '../game/explain';

function playTo(seed: number, quarters: number, pick: (s: Session) => Session = (s) => s): Session {
  let s = newSession(seed);
  for (let q = 0; q < quarters; q++) s = startNextQuarter(closeQuarter(pick(s)));
  return s;
}

describe('"What moved the stock" attribution', () => {
  const g = runGame(industrialCompany, passive.decide, 11, 40, P, SP);

  it('rebuilds last quarter’s fair value from the recorded inputs', () => {
    for (let i = 1; i < g.records.length; i++) {
      const before = fairValuePerShare(g.records[i]!.valuationBefore, SP).perShare;
      expect(before).toBeCloseTo(g.records[i - 1]!.fairValuePerShare, 9);
    }
  });

  it('adds up exactly to the quarter’s price return', () => {
    for (const r of g.records) {
      const sum = explainMove(r, SP).reduce((a, p) => a + p.pct, 0);
      expect(sum).toBeCloseTo(r.priceReturn, 9);
    }
  });

  it('keeps the total when rows are merged for display', () => {
    for (const r of g.records) {
      const rows = moveRows(r);
      expect(rows.length).toBeLessThanOrEqual(6);
      expect(rows.reduce((a, x) => a + x.pts, 0)).toBeCloseTo(r.priceReturn, 3);
      expect(moveStory(r, rows).length).toBeGreaterThan(10);
    }
  });
});

describe('game session', () => {
  it('deals 3 cards a quarter, each with options and a pass', () => {
    const s = playTo(3, 6);
    expect(s.cards).toHaveLength(3);
    for (const c of s.cards) {
      const v = cardView(s, c);
      expect(v.options.length).toBeGreaterThanOrEqual(2);
      expect(v.voices).toHaveLength(2);
    }
  });

  it('is deterministic from the seed and the choices', () => {
    const a = playTo(9, 5);
    const b = playTo(9, 5);
    expect(a.state.street.price).toBe(b.state.street.price);
    expect(a.cards.map((c) => c.kind)).toEqual(b.cards.map((c) => c.kind));
  });

  it('plays the same world as the peer benchmark when on autopilot all the way', () => {
    const s = playTo(5, 4);
    const peer = runGame(industrialCompany, passive.decide, 5, 4, P, SP);
    // Same world, same company; autopilot follows the default policy, so revenue tracks closely.
    expect(s.records[3]!.income.revenue / peer.records[3]!.income.revenue).toBeCloseTo(1, 1);
  });

  it('applies a card choice to the engine', () => {
    let s = newSession(21);
    const pricing = { id: 'test-pricing', kind: 'pricing' as const, unitId: 'adhesives', choice: null };
    s = { ...s, cards: [pricing] };
    const base = closeQuarter(choose(s, 'test-pricing', 'pass'));
    const raised = closeQuarter(choose(s, 'test-pricing', 'p0.04'));
    expect(raised.records[0]!.income.revenue).toBeGreaterThan(base.records[0]!.income.revenue);
  });

  it('every card option resolves and previews without breaking the books', () => {
    const s = playTo(4, 2);
    for (const kind of Object.keys(CARD_DEFS) as (keyof typeof CARD_DEFS)[]) {
      const card = { id: `t-${kind}`, kind, unitId: 'materials', amount: 500, choice: null };
      const t = { ...s, cards: [card] };
      for (const o of cardView(t, card).options) {
        const p = previewOption(t, card.id, o.id);
        expect(Number.isFinite(p.with.eps4)).toBe(true);
        const played = closeQuarter(choose(t, card.id, o.id));
        const b = played.records[0]!.balance;
        expect(b.totalAssets).toBeCloseTo(b.totalLiabilities + b.totalEquity, 3);
      }
    }
  });

  it('ends after the tenure', () => {
    const s = playTo(8, TENURE_QUARTERS);
    expect(s.phase).toBe('ended');
    expect(s.records).toHaveLength(TENURE_QUARTERS);
  });

  it('round-trips through the save format', () => {
    const s = playTo(12, 3);
    const back = deserialize(serialize(s))!;
    expect(serialize(back)).toBe(serialize(s));
    const a = startNextQuarter(closeQuarter(s));
    const b = startNextQuarter(closeQuarter(back));
    expect(b.state.street.price).toBe(a.state.street.price);
    expect(deserialize('{"version":999}')).toBeNull();
    expect(deserialize('not json')).toBeNull();
  });

  it('writes the earnings call from the results', () => {
    const s = closeQuarter(newSession(2));
    const c = callSummary(s);
    expect(c.question.length).toBeGreaterThan(20);
    expect(c.epsBeat).toBe(s.records[0]!.surprise >= 0);
  });
});

describe('briefing chart', () => {
  it('lands exactly on every quarter-end price', () => {
    const s = playTo(6, 5);
    const days = tradingDays(s);
    expect(days).toHaveLength((PRE_QUARTERS + 5) * DAYS_PER_QUARTER);
    for (let q = 0; q < 5; q++) {
      const end = days[(PRE_QUARTERS + q + 1) * DAYS_PER_QUARTER - 1]!;
      expect(end.c).toBeCloseTo(s.records[q]!.price, 9);
      expect(end.earnings).toBe(true);
    }
    for (const d of days) {
      expect(d.h).toBeGreaterThanOrEqual(Math.max(d.o, d.c));
      expect(d.l).toBeLessThanOrEqual(Math.min(d.o, d.c));
    }
  });

  it('shows each range at its granularity', () => {
    const s = playTo(6, 5);
    expect(chartData(s, '1M').candles).toHaveLength(21);
    expect(chartData(s, '6M').candles.length).toBeGreaterThanOrEqual(25);
    expect(chartData(s, '1Y').candles.length).toBeGreaterThanOrEqual(50);
    expect(chartData(newSession(1), 'Tenure').candles).toHaveLength(0);
    const last = chartData(s, '6M').candles.at(-1)!;
    expect(last.c).toBeCloseTo(s.state.street.price, 9);
  });
});
