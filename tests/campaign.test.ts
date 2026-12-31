import { describe, expect, it } from 'vitest';
import { BOARD, FUNDS, ODDS, SEATS, type Style } from '../data/campaigns';
import { cardView } from '../game/cards';
import { campBlocked, campCard, closeCampaign, countVotes, loseOdds, seatsNow, worthOf } from '../game/campaign';
import { careerMoment, newCareer, retire, stay, takeJob } from '../game/career';
import { buildDeck } from '../game/deck';
import { exposure, stockGap } from '../game/exposure';
import { cardRead } from '../game/forecasts';
import { decisionsNow } from '../game/priorities';
import { cardQuotes } from '../game/quotes';
import { replayFrom } from '../game/recap';
import { choose, closeQuarter, dayOne, deserialize, lengthOf, report, serialize, startNextQuarter, type Session } from '../game/session';

/** Whole careers on autopilot, keeping every briefing. A board that wants you gone sends you to the first rival that calls. */
function briefings(seed: number, pick: (s: Session) => Session = (s) => s): Session[] {
  const out: Session[] = [];
  let s = newCareer(seed);
  while (s.phase !== 'ended') {
    out.push(s);
    s = report(pick(s));
    if (s.quarter >= lengthOf(s)) break;
    const m = careerMoment(s);
    if (m?.due && !m.board.renews) s = m.offers.length ? takeJob(s, m.offers[0]!.rivalId) : retire(s);
    else s = m ? stay(s) : startNextQuarter(s);
  }
  return out;
}
const ALL = Array.from({ length: 24 }, (_, i) => briefings(i + 1)).flat();
const CAMPS = ALL.filter((s) => s.cards.some((c) => c.camp));
const cardOf = (s: Session) => s.cards.find((c) => c.camp)!;
const at = (side: string, step?: string) => CAMPS.filter((s) => cardOf(s).camp!.side === side && (!step || cardOf(s).camp!.step === step));
const answer = (s: Session, id: string) => report(choose(s, cardOf(s).id, id));

describe('when they come', () => {
  it('never in the first year of a job, one at a time, and at most one decision a quarter', () => {
    expect(CAMPS.length).toBeGreaterThan(20);
    for (const s of ALL) {
      const cards = s.cards.filter((c) => c.camp);
      expect(cards.length).toBeLessThanOrEqual(1);
      if (cards.length) {
        expect(s.quarter).toBeGreaterThanOrEqual(ODDS.firstYear);
        expect(cards[0]!.camp!.id).toBe(s.camp!.id);
        // It takes the place of the quarter's situation, so there is nothing extra to decide.
        expect(s.cards.length).toBeLessThanOrEqual(2);
        expect(decisionsNow(s).first.some((x) => x.cardId === cards[0]!.id)).toBe(true);
      }
      if (s.quarter < ODDS.firstYear) expect(campBlocked(s)).not.toBeNull();
    }
  });

  it('ends within five quarters, with a promise and a vote included', () => {
    for (const s of ALL) for (const c of s.campLog ?? []) expect(c.until - c.since).toBeLessThanOrEqual(4);
  });

  it('a stock further behind its rivals leaves you more exposed, and every reason says what would lower it', () => {
    for (const s of ALL.filter((x) => x.quarter >= 6 && x.quarter % 3 === 0)) {
      const worse = { ...s, records: s.records.map((r) => ({ ...r, totalReturn: r.totalReturn - 0.04 })) };
      expect(stockGap(worse)).toBeLessThan(stockGap(s));
      expect(exposure(worse).score).toBeGreaterThanOrEqual(exposure(s).score);
      for (const r of exposure(worse).reasons) expect(r.fix.length, r.id).toBeGreaterThan(10);
    }
  });
});

describe('what they want', () => {
  it('comes from your own numbers, and is sometimes right and sometimes wrong', () => {
    const asks = at('activist').map((s) => ({ s, a: cardOf(s).camp!.ask! }));
    expect(new Set(asks.map((x) => x.a.style)).size).toBeGreaterThanOrEqual(4);
    for (const { s, a } of asks) {
      expect(FUNDS[a.style as Style]).toBeDefined();
      expect(a.because).toMatch(/\d/);
      if (a.style === 'breakup') expect(s.state.units.some((u) => u.id === a.unitId)).toBe(true);
      if (a.style === 'buyback') expect(a.full).toBeLessThan(0.25 * s.state.street.price * s.state.sharesOutstanding);
    }
    expect(Math.max(...asks.map((x) => x.a.merit))).toBeGreaterThan(0.6);
    expect(Math.min(...asks.map((x) => x.a.merit))).toBeLessThan(0.5); // below this the game counts their case as weak
  });

  it('a bid is above the price it came in on, and near what the company is worth', () => {
    const first = at('bid', 'offer');
    expect(first.length).toBeGreaterThan(2);
    for (const s of first) {
      const o = cardOf(s).camp!.offer!;
      expect(o.price).toBeGreaterThan(s.state.street.price);
      expect(o.price).toBeLessThan(1.8 * Math.max(worthOf(s), s.state.street.price));
    }
  });

  it('the CFO, the General Counsel and a president each back one of the answers, in words, and they often differ', () => {
    let split = 0;
    for (const s of CAMPS) {
      const c = cardOf(s);
      const ids = [...cardView(s, c).options.map((o) => o.id), 'pass'];
      const read = cardRead(s, c.id);
      const said = cardQuotes(s, c.id, read).recs;
      const picks = [read.lead, read.second, read.president].filter((x) => !!x).map((x) => x.pick);
      expect(said.map((r) => r.pick)).toEqual(picks);
      for (const r of said) {
        expect(ids).toContain(r.pick);
        expect(r.text.length).toBeGreaterThan(20);
      }
      // Nobody sells the company but you.
      expect(read.lead.autoPick).not.toBe('accept');
      if (new Set(picks).size > 1) split++;
    }
    expect(split / CAMPS.length).toBeGreaterThan(0.3);
  });
});

describe('the vote', () => {
  /** A campaign on its last quarter, leaning this far against you. */
  const eve = (sway: number) => {
    const s = at('activist')[0]!;
    const camp = { ...s.camp!, step: 'vote' as const, sway };
    const { against, blocks } = countVotes(s, camp, sway);
    const c = cardOf(s);
    const v = { ...s, camp, cards: s.cards.map((x) => (x === c ? { ...x, id: `${x.id}-eve`, camp: { ...x.camp!, step: 'vote' as const, against, blocks, lose: loseOdds(against) } } : x)) };
    return { v, out: closeCampaign(v, closeQuarter(v)) };
  };

  it('lost, it costs seats and confidence and can get you fired; won, it sends them home', () => {
    const { v, out } = eve(80);
    expect(out.campNews!.end).toBe('lost');
    expect(out.campNews!.vote!.against).toBeGreaterThan(0.5);
    expect(out.seats!.n).toBeGreaterThanOrEqual(SEATS.lost);
    expect(out.lines.reduce((a, l) => a + l.points, 0)).toBeLessThanOrEqual(BOARD.lost);
    const shaky = answer({ ...v, board: { ...v.board!, confidence: 20 } }, 'rally');
    expect(shaky.board!.stage).toBe('fired');
    expect(seatsNow(shaky)).toBeGreaterThan(0);
    const won = eve(-80).out;
    expect(won.campNews!.end).toBe('won');
    expect(won.camp).toBeUndefined();
    expect(won.lines.reduce((a, l) => a + l.points, 0)).toBeGreaterThan(0);
  });

  it('a late deal always works, unless you broke your word to them: then they often refuse, and the vote goes ahead', () => {
    const late = (broke: boolean) =>
      at('activist').map((s) => {
        const camp = { ...s.camp!, step: 'vote' as const, broke: broke || undefined };
        const v = { ...s, camp, cards: [...s.cards.filter((x) => !x.camp), { ...campCard(s, camp)!, choice: 'deal' }] };
        return closeCampaign(v, closeQuarter(v)).campNews!;
      });
    expect(new Set(late(false).map((e) => e.end))).toEqual(new Set(['settled']));
    const ends = late(true);
    const refused = ends.filter((e) => e.end !== 'settled');
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.length).toBeLessThan(ends.length);
    for (const e of refused) {
      expect(e.vote).toBeDefined();
      expect(e.text).toMatch(/turned down your late deal/);
    }
  });

  it('is harder to win with a worse stock and a doubting board', () => {
    const s = at('activist')[0]!;
    const base = countVotes(s, s.camp!, 0).against;
    const lag = { ...s, records: s.records.map((r) => ({ ...r, totalReturn: r.totalReturn - 0.04 })) };
    expect(countVotes(lag, s.camp!, 0).against).toBeGreaterThan(base);
    expect(countVotes({ ...s, board: { ...s.board!, confidence: 5 } }, s.camp!, 0).against).toBeGreaterThan(countVotes({ ...s, board: { ...s.board!, confidence: 90 } }, s.camp!, 0).against);
  });
});

describe('selling the company', () => {
  it('ends the job with a payout, and the rest of the career goes on somewhere else', () => {
    let moved = 0;
    for (const s of at('bid', 'offer')) {
      const done = answer(s, 'accept');
      expect(done.sold).toMatchObject({ buyer: s.camp!.who, willing: true });
      const m = careerMoment(done)!;
      expect(m.board.sold && m.due && !m.board.renews && !m.board.fired).toBe(true);
      expect(m.offers.some((o) => o.rivalId === s.camp!.who)).toBe(false);
      const out = retire(done);
      expect(out.career!.end).toBe('sold');
      if (!m.offers.length) continue;
      moved++;
      const next = takeJob(done, m.offers[0]!.rivalId);
      expect(next.sold ?? next.camp).toBeUndefined();
      expect(next.quarter).toBe(0);
      expect(next.career!.jobs.at(-1)!.end).toBe('sold');
    }
    expect(moved).toBeGreaterThan(0);
  });
});

describe('the record', () => {
  it('replays a job with a campaign in it exactly, and survives a save', () => {
    const s = CAMPS.filter((x) => !x.career!.jobs.length).at(-1)!;
    const done = closeQuarter(s);
    expect(replayFrom(dayOne(s), done.history, done.history.length).state.street.price).toBe(done.state.street.price);
    const back = deserialize(serialize(s))!;
    expect(report(back).state.street.price).toBe(report(s).state.street.price);
    expect(report(back).campNews).toEqual(report(s).campNews);
  });

  it('puts one slide in the deck while it is active, and none otherwise', () => {
    for (const s of ALL.filter((x) => x.cards.some((c) => c.camp) || x.quarter % 5 === 0).slice(0, 80)) {
      const done = report(s);
      expect(!!buildDeck(done).campaign).toBe(!!s.camp);
    }
  });
});
