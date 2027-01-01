/** Results adjusted for deals, as the screens tell them (docs/PLAYTEST.md, build 4A): guide, goals, slides and charts. */
import { beforeAll, describe, expect, it } from 'vitest';
import { bridgeEnds, revenueView } from '../game/bridges';
import { buStats } from '../game/bu';
import { changeParts } from '../game/choices';
import { withDeck } from '../game/deck';
import { epsOf, withLedger } from '../game/ledger';
import { cfoPick, dealCalendar, setDealPick } from '../game/mna';
import { pointAt, pointsSoFar, reportedLine } from '../game/restated';
import { setExit, type ExitRoute } from '../game/exits';
import { closeQuarter, newSession, setPosture, startNextQuarter, type Session } from '../game/session';

const at = (seed: number, q: number) => {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(closeQuarter(s));
  return s;
};
const on = (s: Session, n: number) => {
  for (let i = 0; i < n; i++) s = withLedger(closeQuarter(startNextQuarter(s)));
  return s;
};
const leave = (s: Session, id: string, route: ExitRoute, use: 'keep' | 'debt' | 'buyback' = 'keep') => closeQuarter(setExit(setPosture(s, id, 'exit'), id, { route, cut: false, use }));
/** Every like-for-like number tells one story. */
function agree(s: Session) {
  const q = s.records.length - 1;
  const d = s.decks!.at(-1)!;
  const { from, to } = bridgeEnds(s, 'year');
  expect(from).toEqual(pointAt(s, q - 4));
  expect(d.sales.from.value).toBe(Math.round(from.revenue));
  expect(d.sales.bars.reduce((a, b) => a + b.value, d.sales.from.value)).toBe(d.sales.to.value);
  expect(d.show!.sales.at(-5)!.value).toBeCloseTo(from.revenue, 1);
  expect(d.show!.mix.reduce((a, m) => a + m.sales, 0) / to.revenue).toBeCloseTo(1, 2);
  expect(d.units.map((u) => u.id).sort()).toEqual(to.units.filter((u) => u.revenue > 0).map((u) => u.id).sort());
  const growth = revenueView(s, 'year').growth.at(-1)!;
  expect(growth.total).toBeCloseTo(to.revenue / from.revenue - 1, 2);
  // The choices add up to the same change in EPS.
  const parts = changeParts(s, q - 4, q).reduce((a, p) => a + epsOf(p.effect), 0);
  expect(parts).toBeCloseTo(to.adjustedEps - from.adjustedEps, 3);
  if (d.deal) expect(d.deal.eps.reduce((a, r) => a + r.value, 0)).toBeCloseTo(d.deal.net.value, 6);
}

describe('a unit sold', () => {
  let s: Session;
  let sold: Session;
  beforeAll(() => {
    s = at(3, 8);
    sold = withDeck(withLedger(leave(s, 'consumer', 'sell', 'debt')));
  }, 60_000);

  it('last year leaves it out, and what was reported stays in one line', () => {
    agree(sold);
    expect(pointAt(sold, 4).units.find((u) => u.id === 'consumer')!.revenue).toBeCloseTo(0, 6);
    expect(reportedLine(sold, 4)).toMatch(/^Reported sales fell \d+% because you sold Consumer\. Without it, they (grew|fell) \d+%\.$|held level/);
    // What is left grows as it would have: the sale itself is no growth and no fall.
    const left = (x: Session, q: number) => pointAt(x, q).units.filter((u) => u.id !== 'consumer').reduce((a, u) => a + u.revenue, 0);
    const kept = closeQuarter(s);
    expect(Math.abs(revenueView(sold, 'year').growth.at(-1)!.total - (left(kept, 8) / left(kept, 4) - 1))).toBeLessThan(0.01);
  });

  it('the guide, the board’s goals and the estimate move with it: the deal alone is no miss', () => {
    const kept = closeQuarter(s);
    const r = sold.records.at(-1)!;
    expect(Math.abs(r.surprise - kept.records.at(-1)!.surprise)).toBeLessThan(0.03);
    // A later quarter's sale moves a year already guided.
    const [later, mid] = [at(3, 5), 4 as number];
    expect(later.quarter % 4).toBe(1);
    expect(later.guide!.from).toBe(mid);
  });

  it('the slide shows the cash, the tax and where it went, and EPS that adds up', () => {
    const d = sold.decks!.at(-1)!.deal!;
    expect(sold.decks!.at(-1)!.show!.order).toContain('deal');
    expect(d.cash.reduce((a, x) => a + x.value, 0) / d.uses.reduce((a, x) => a + x.value, 0)).toBeCloseTo(1, 2);
    expect(d.uses.find((x) => x.id === 'debt')!.value).toBeGreaterThan(100);
    expect(d.eps.find((x) => x.id === 'business')!.value).toBeLessThan(0);
    expect(d.eps.find((x) => x.id === 'debt')!.value).toBeGreaterThan(0);
    expect(d.special.find((x) => x.id === 'gain')).toBeTruthy();
  });

  it('after four quarters there is nothing left to adjust', () => {
    const later = on(sold, 4);
    const q = later.records.length - 1;
    expect(pointAt(later, q - 4)).toBe(later.records[q - 4]!.point);
    expect(reportedLine(later, q - 4)).toBeNull();
    agree(withDeck(later));
    expect(withDeck(later).decks!.at(-1)!.deal).toBeUndefined();
  }, 60_000);
});

describe('other deals', () => {
  it('spun off and part listed', () => {
    for (const route of ['spin', 'ipo'] as const) {
      const s = withDeck(withLedger(leave(at(4, 4), 'electronics', route)));
      agree(s);
      expect(s.decks!.at(-1)!.deal!.deals[0]!.what).toBe(route === 'spin' ? 'Spun off' : 'Part listed');
      expect(buStats(s.state).length).toBe(route === 'spin' ? 2 : 3);
    }
  }, 60_000);

  it('bought in the middle of a year: the year’s guide and goals move by what it adds, and growth leaves it out', () => {
    let seed = 1;
    let q = -1;
    for (; q < 0; seed++) q = dealCalendar(seed).findIndex((z, i) => z === 'midSize' && i % 4 > 0 && i > 4 && i < 14);
    const s = at(seed - 1, q);
    const o = { ...s.offer!, bidRoll: 0, voteRoll: 0 };
    const won = withDeck(withLedger(closeQuarter(setDealPick({ ...s, offer: o }, cfoPick(s, o)))));
    const c = won.state.changes!.at(-1)!;
    expect(c.kind).toBe('buy');
    agree(won);
    expect(Math.abs(won.records.at(-1)!.surprise - closeQuarter(s).records.at(-1)!.surprise)).toBeLessThan(0.04);
    expect(won.guide!.eps).toBeCloseTo(s.guide!.eps + c.eps * (4 - (q % 4)), 6);
    const eps = (x: Session) => x.board!.goals.find((g) => g.id === 'eps');
    if (eps(s) && eps(won)) expect(eps(won)!.aim - eps(s)!.aim).toBeCloseTo(c.eps * (4 - (q % 4)), 1);
    const grew = (x: Session) => revenueView(x, 'year').growth.at(-1)!.organic;
    expect(Math.abs(grew(won) - grew(closeQuarter(s)))).toBeLessThan(0.02);
    expect(won.decks!.at(-1)!.show!.mood).toBe('deal');
  }, 60_000);

  it('two in one year', () => {
    const one = leave(at(3, 4), 'consumer', 'sell', 'buyback');
    let s = startNextQuarter(one);
    while (!s.offer && s.quarter < 8) s = startNextQuarter(closeQuarter(s));
    if (s.offer) s = setDealPick({ ...s, offer: { ...s.offer, bidRoll: 0, voteRoll: 0 } }, cfoPick(s, s.offer));
    const two = withDeck(withLedger(closeQuarter(s)));
    expect(two.state.changes!.length).toBeGreaterThanOrEqual(1);
    agree(two);
    two.state.trailing.slice(-4).forEach((t, i) => expect(pointsSoFar(two).slice(-4)[i]!.adjustedEps).toBeCloseTo(t.adjEps + (t.pf?.eps ?? 0), 6));
  }, 60_000);
});
