import { describe, expect, it } from 'vitest';
import { RAID_GAP } from '../game/raids';
import { defaultStreetParams as SP } from '../data/industrial';
import { explainMove, splitPrice } from '../engine/attribution';
import { fairValuePerShare } from '../engine/street';
import { runGame } from '../engine/sim';
import { industrialCompany, defaultEngineParams as P } from '../data/industrial';
import { passive } from '../bots/strategies';
import { Rng } from '../engine/rng';
import {
  TENURE_QUARTERS,
  tenureTsr,
  type CardState,
  choose,
  closeQuarter,
  deserialize,
  newSession,
  previewOption,
  serialize,
  startNextQuarter,
  type Session,
} from '../game/session';
import { CARD_DEFS, EVENT_COOLDOWN, cardView, isCore } from '../game/cards';
import { CONSEQUENCE_CARDS, CONSEQUENCES, DRAWABLE } from '../game/consequences';
import { RESCUE } from '../game/rescue';
import { headlines } from '../game/news';
import { RIVAL_SPECS } from '../game/rivals';
import { DAYS_PER_QUARTER, PRE_QUARTERS, chartData, tradingDays } from '../game/chart';
import { peCauses, callSummary } from '../game/explain';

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

  it('splits into EPS and every P/E cause, which add up', () => {
    for (const r of g.records) {
      const x = splitPrice(r, SP);
      const eps = (x.eps * r.priceReturn) / x.total;
      expect(peCauses(r).reduce((a, c) => a + c.pts, eps)).toBeCloseTo(r.priceReturn, 9);
    }
  });
});

describe('game session', () => {
  it('deals 2 cards a quarter (the third slot is strategy), each with options and a pass', () => {
    const s = playTo(3, 6);
    expect(s.cards).toHaveLength(2);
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

  it('plays the same world as the bots: revenue stays close to default management', () => {
    const s = playTo(5, 4);
    const peer = runGame(industrialCompany, passive.decide, 5, 4, P, SP);
    // Same world, same company; situations nudge it, but not by more than a few percent in a year.
    expect(Math.abs(s.records[3]!.income.revenue / peer.records[3]!.income.revenue - 1)).toBeLessThan(0.06);
  });

  it('plays three named rivals in the same macro world as the peer group', () => {
    const s = playTo(5, 8);
    expect(s.rivals.map((r) => r.id)).toEqual(RIVAL_SPECS.map((r) => r.id));
    for (const r of s.rivals) {
      expect(r.prices).toHaveLength(9);
      expect(r.state.regime).toBe(s.state.regime);
      expect(r.prices.every((p) => Number.isFinite(p) && p > 0)).toBe(true);
    }
    const t = tenureTsr(s);
    expect(Number.isFinite(t.peers)).toBe(true);
  });

  it('rivals react to the player’s price moves', () => {
    let moves = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = newSession(seed);
      const pricing = { id: 'p', kind: 'pricing', unitId: 'industrial', choice: 'p0.04' };
      s = closeQuarter({ ...s, cards: [pricing] });
      moves += s.rivals.flatMap((r) => r.moves).filter((m) => ['matched', 'held', 'undercut'].includes(m.kind)).length;
    }
    expect(moves).toBeGreaterThanOrEqual(5);
  });

  it('applies a card choice to the engine', () => {
    const revenue = (x: Session) => x.records[0]!.income.revenue;
    // Over many companies: what the card turns on can make the big raise right at one of them.
    const sum = { pass: 0, 'p0.02': 0, 'p0.06': 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const s: Session = { ...newSession(seed), cards: [{ id: 'test-pricing', kind: 'pricing', unitId: 'industrial', choice: null }] };
      for (const c of ['pass', 'p0.02', 'p0.06'] as const) sum[c] += revenue(closeQuarter(choose(s, 'test-pricing', c)));
    }
    expect(sum['p0.02']).toBeGreaterThan(sum.pass);
    // Overreach: tripling the raise brings in less than the small one did.
    expect(sum['p0.06']).toBeLessThan(sum['p0.02']);
  });

  it('every card option resolves and previews without breaking the books', () => {
    const s = playTo(4, 2);
    const kinds = [...Object.keys(CARD_DEFS), ...Object.keys(DRAWABLE), ...Object.keys(CONSEQUENCE_CARDS)];
    for (const kind of kinds) {
      const card: CardState = { id: `t-${kind}`, kind, unitId: 'electronics', rivalId: 'vantrell', amount: 500, data: 0.2, roll: 0.9, choice: null };
      if (kind === 'competitorPriceCut' || kind === 'talentPoach') card.unitId = 'industrial';
      const t = { ...s, cards: [card] };
      const v = cardView(t, card);
      expect(v.options.length).toBeGreaterThanOrEqual(isCore(kind) ? 1 : 2);
      expect(v.voices).toHaveLength(2);
      for (const o of [...v.options, { id: 'pass' }]) {
        const p = previewOption(t, card.id, o.id);
        expect(Number.isFinite(p.with.eps4)).toBe(true);
        const played = closeQuarter(choose(t, card.id, o.id));
        const b = played.records[0]!.balance;
        expect(b.totalAssets).toBeCloseTo(b.totalLiabilities + b.totalEquity, 3);
      }
    }
  });

  it('every consequence resolves both ways', () => {
    const s = playTo(4, 3);
    for (const [kind, def] of Object.entries(CONSEQUENCES)) {
      for (const fires of [true, false]) {
        const p = { kind, fireAt: s.quarter, chance: 1, roll: fires ? 0 : 0.99, unitId: 'industrial', rivalId: 'ostrander', data: 0.2, cause: { quarter: 0, title: 'T', choice: 'C' } };
        const res = def.resolve(s, p, fires);
        if (res && 'card' in res) expect(CONSEQUENCE_CARDS[res.card]).toBeDefined();
        if (res && 'text' in res) expect(res.text.length).toBeGreaterThan(10);
      }
    }
  });

  it('writes three headlines a quarter from the game state', () => {
    let s = newSession(17);
    for (let q = 0; q < 8; q++) {
      const h = headlines(s);
      expect(h.map((x) => x.tag)).toEqual(['Economy', 'Rivals', 'Sector']);
      for (const x of h) expect(x.text.length).toBeGreaterThan(15);
      s = startNextQuarter(closeQuarter(s));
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
    expect(c.eps).toBe(s.records[0]!.income.adjustedEps);
    expect(c.vsStreet).toBe(Math.sign(s.records[0]!.surprise));
  });
});

/** Play a whole tenure choosing at random (seeded), recording what was dealt each quarter. */
function randomTenure(seed: number): { s: Session; dealt: string[][] } {
  const rng = new Rng(seed);
  let s = newSession(seed);
  const dealt: string[][] = [];
  for (let q = 0; q < TENURE_QUARTERS; q++) {
    dealt.push(s.cards.map((c) => c.kind));
    for (const c of s.cards) {
      const ids = [...cardView(s, c).options.map((o) => o.id), 'pass'];
      s = choose(s, c.id, ids[Math.floor(rng.next() * ids.length)]!);
    }
    s = startNextQuarter(closeQuarter(s));
  }
  return { s, dealt };
}

/** An activist or a bid: each quarter of one is a different decision. */
const CAMP = new Set(['activist', 'takeoverRumor']);

describe('situational cards', () => {
  const games = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(randomTenure);

  it('deal two cards every quarter, at most one of them a core lever, and only a situation in Y1 Q1', () => {
    for (const { dealt } of games)
      dealt.forEach((kinds, q) => {
        expect(kinds).toHaveLength(q === 0 ? 1 : 2);
        // A lever you pulled lately makes way for a second situation, and so does someone with bad news.
        expect(kinds.filter((k) => isCore(k)).length).toBeLessThanOrEqual(q === 0 ? 0 : 1);
      });
  });

  it('never repeat a situation within 14 quarters', () => {
    for (const { dealt } of games) {
      const last: Record<string, number> = {};
      dealt.forEach((kinds, q) => {
        for (const k of kinds) {
          // Each early warning is a different trouble.
          // The lenders ask again a year after a no (rescue.ts).
          // Nor is a campaign one card: it comes back until it is settled.
          if (isCore(k) || k === 'earlyWarning' || k === RESCUE || CAMP.has(k)) continue;
          if (last[k] !== undefined) {
            // A raid is after someone else each time, so it can come round a little sooner.
            if (k === 'raid') expect(q - last[k]!).toBeGreaterThanOrEqual(RAID_GAP);
            else expect(q - last[k]!, k).toBeGreaterThan(EVENT_COOLDOWN);
          }
          last[k] = q;
        }
      });
    }
  });

  it('draw a varied deck over a 20-quarter game', () => {
    for (const { dealt } of games) {
      // Every early warning is about something else.
      const all = dealt.flat().filter((k) => !isCore(k));
      const situations = { size: new Set(all.filter((k) => k !== 'earlyWarning' && !CAMP.has(k))).size + all.filter((k) => k === 'earlyWarning' || CAMP.has(k)).length };
      expect(situations.size).toBeGreaterThanOrEqual(15);
      const cores = new Set(dealt.flat().filter((k) => isCore(k)));
      expect(cores.size).toBeGreaterThanOrEqual(5);
    }
  });

  it('bring back delayed consequences, naming the decision that caused them', () => {
    let back = 0;
    for (const { s, dealt } of games) {
      back += s.notes.length + dealt.flat().filter((k) => k in CONSEQUENCE_CARDS).length;
      for (const n of s.notes) {
        if (n.kind === 'luck') continue; // nobody caused it
        expect(n.cause.quarter).toBeLessThan(n.quarter);
        // The longest delay in the deck is the tax authority’s, six quarters.
        expect(n.quarter - n.cause.quarter).toBeLessThanOrEqual(6);
        expect(n.cause.choice.length).toBeGreaterThan(1);
      }
    }
    expect(back).toBeGreaterThan(30);
  });

  it('fires a scheduled consequence 1-4 quarters later', () => {
    // Defer maintenance with the outage certain to come up (roll below the odds).
    let s = newSession(31);
    const card: CardState = { id: 'm', kind: 'deferMaintenance', unitId: 'industrial', rivalId: 'bramwell', data: 2, choice: 'defer' };
    s = closeQuarter({ ...s, cards: [card] });
    const p = s.pending.find((x) => x.kind === 'plantOutage')!;
    expect(p.fireAt).toBe(2);
    expect(p.cause).toEqual({ quarter: 0, title: 'Defer plant maintenance?', choice: 'Defer maintenance a year' });
    s = { ...s, pending: s.pending.map((x) => (x === p ? { ...x, roll: 0 } : x)) };
    s = startNextQuarter(s);
    expect(s.cards.some((c) => c.kind === 'plantOutage')).toBe(false);
    s = startNextQuarter(closeQuarter(s));
    const outage = s.cards.find((c) => c.kind === 'plantOutage')!;
    expect(outage.cause?.choice).toBe('Defer maintenance a year');
    expect(cardView(s, outage).context).toContain('Year 1, Q1');
    expect(s.pending.some((x) => x.kind === 'plantOutage')).toBe(false);
  });

  it('a promise to the Street comes due four quarters later', () => {
    let s = newSession(32);
    s = startNextQuarter(closeQuarter({ ...s, cards: [{ id: 'i', kind: 'investorDay', choice: 'bold' }] }));
    const due = () => s.notes.some((n) => n.kind === 'promiseDue') || s.cards.some((c) => c.kind === 'promiseMissed');
    while (!due() && s.quarter < 8) s = startNextQuarter(closeQuarter(s));
    expect(s.quarter).toBe(4);
    const missed = s.cards.find((c) => c.kind === 'promiseMissed');
    if (missed) expect(missed.cause?.choice).toMatch(/^Promise/);
    else expect(s.notes.find((n) => n.kind === 'promiseDue')!.cause.choice).toMatch(/^Promise/);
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
  });

  it('shows each range at its granularity', () => {
    const s = playTo(6, 5);
    expect(chartData(s, '1M').points).toHaveLength(21);
    expect(chartData(s, '6M').points.length).toBeGreaterThanOrEqual(25);
    expect(chartData(s, '1Y').points.length).toBeGreaterThanOrEqual(50);
    expect(chartData(newSession(1), 'Tenure').points).toHaveLength(0);
    const last = chartData(s, '6M').points.at(-1)!;
    expect(last.price).toBeCloseTo(s.state.street.price, 9);
  });

  it('averages the rivals from the same start as your price', () => {
    const s = playTo(6, 2);
    const { points } = chartData(s, 'Tenure');
    expect(points[0]!.rivals).toBeCloseTo(points[0]!.price, 9);
    expect(points[0]!.price).toBeCloseTo(s.state.initialPrice, 9);
    const growth = s.rivals.reduce((a, r) => a + r.prices[s.quarter]! / r.prices[0]!, 0) / 3;
    expect(points.at(-1)!.rivals).toBeCloseTo(points[0]!.price * growth, 6);
  });
});
