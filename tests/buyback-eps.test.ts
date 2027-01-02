/** How buybacks drive EPS (game/shares.ts): what the screens say is the real sum, adds up, and is honest about what it costs. */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { fit } from '../game/allocation';
import { PERIODS, bridgeEnds, epsView } from '../game/bridges';
import { careerMoment, newCareer, takeJob } from '../game/career';
import { withDeck } from '../game/deck';
import { cent, setSplit } from '../game/format';
import { withLedger } from '../game/ledger';
import { pointAt } from '../game/restated';
import { readSave } from '../game/saves';
import { closeQuarter, newSession, setCapital, startNextQuarter, type Session } from '../game/session';
import { buybackCase, gainOf, growthSplit, lastBuyback, shareHistory, shareQuarters, shownGain } from '../game/shares';
import { splitStock } from '../game/splits';
import { setExit } from '../game/exits';
import { setPosture } from '../game/session';

afterEach(() => setSplit(1));
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const play = (s: Session, n: number, each: (s: Session) => void = () => {}) => {
  for (let i = 0; i < n; i++) {
    s = closeQuarter(s);
    each(s);
    s = startNextQuarter(s);
  }
  return s;
};
const priced = (s: Session, k: number): Session => ({ ...s, state: { ...s.state, street: { ...s.state.street, price: k * s.state.street.price } } });

/** Every quarter's count follows from the last, and every total on screen is the sum of its parts. */
function addsUp(s: Session) {
  let n = shareHistory(s)!.start;
  for (const x of shareQuarters(s)) {
    n += x.staff + x.sold + x.deals - x.bought;
    expect(n).toBeCloseTo(x.end, 6);
    expect(x.staff).toBeGreaterThanOrEqual(0);
    expect(x.deals).toBeGreaterThan(-1e-3);
    expect(x.owed).toBeLessThanOrEqual(x.spent + s.records[x.quarter]!.balance.debt);
  }
  const h = shareHistory(s)!;
  for (const r of [...h.rows, h.total]) expect(r.issued - r.bought).toBeCloseTo(r.net, 9);
  expect(sum(h.rows.map((r) => r.net))).toBeCloseTo(h.total.net, 9);
  expect(h.start + h.total.net).toBeCloseTo(h.now, 0);
  if (h.gain) expect(h.gain.boost + h.gain.interest).toBeCloseTo(h.gain.after - h.gain.before, 9);
  for (const p of PERIODS) {
    const v = epsView(s, p.id);
    expect(sum(v.rows.map((r) => r.value))).toBeCloseTo(v.to - v.from, 6);
    expect(v.rows.filter((r) => r.id === 'bought' || r.id === 'issued')).toHaveLength(2);
  }
  const g = growthSplit(s);
  if (g.parts) expect(g.parts.profit + g.parts.shares).toBeCloseTo(g.parts.total, 9);
  expect(g.text).not.toMatch(/NaN|undefined|Infinity/);
}

describe('the sum', () => {
  it('is profit ÷ shares, before and after', () => {
    const g = gainOf(1000, 100, 5, 20);
    expect(g.before).toBe(10);
    expect(g.after).toBeCloseTo(980 / 95, 12);
    expect(g.boost + g.interest + g.growth).toBeCloseTo(g.net, 12);
    const x = shownGain(g);
    expect(x.boost + x.interest + x.growth).toBeCloseTo(x.net, 9);
  });
});

describe('the plan', () => {
  const s = newSession(7);
  const of = (x: Session, p: Partial<Session['capital']>) => buybackCase(x, fit(x.state, { ...x.capital, ...p }))!;
  it('adds up, and retires what the money buys at today’s price', () => {
    const c = of(s, { buyback: 600 });
    for (const l of [c.without, c.year, c.full]) expect(l.eps).toBeCloseTo(cent(l.profit / l.shares), 9);
    for (const [g, l] of [[c.yearGain, c.year], [c.fullGain, c.full]] as const) {
      expect(g.boost + g.interest + g.growth).toBeCloseTo(l.eps - c.without.eps, 9);
      expect(g.net).toBeCloseTo(l.eps - c.without.eps, 9);
    }
    expect(c.retired).toBeCloseTo(c.spend / s.state.street.price, 6);
    expect(c.fullGain.boost).toBeGreaterThan(c.yearGain.boost);
    expect(c.staff).toBeGreaterThan(0);
  });
  it('gains less with debt, less again at a dear price, and can lose', () => {
    const cash = of(s, { buyback: 800, debt: 0 });
    const debt = of(s, { buyback: 800, debt: 800 });
    const dear = of(priced(s, 2.5), { buyback: 800, debt: 800 });
    const net = (c: typeof cash) => c.full.profit / c.full.shares - c.without.profit / c.without.shares;
    expect(debt.borrowed).toBe(800);
    expect(net(debt)).toBeLessThan(net(cash));
    expect(net(dear)).toBeLessThan(net(debt));
    expect(net(of(priced(s, 4), { buyback: 800, debt: 800 }))).toBeLessThan(0);
    expect(dear.premium).toBeGreaterThan(0);
    expect(dear.atFair!).toBeGreaterThan(dear.fullGain.net);
  });
  it('says nothing without a buyback', () => expect(buybackCase(s, { ...s.capital, buyback: 0 })).toBeNull());
});

describe('what happened', () => {
  it('adds up every quarter, with stock sold too', () => {
    const s = setCapital(newSession(6), { ...newSession(6).capital, buyback: 400, equity: 400, sale: 'atm' });
    const end = play(s, 9, addsUp);
    expect(shareHistory(end)!.sold).toBeGreaterThan(0);
    expect(shareHistory(end)!.total.bought).toBeCloseTo(end.state.sharesBought!, 0);
  });
  it('adds up through a spin-off, at the price after it', () => {
    let s = play(newSession(3), 4);
    s = setExit(setPosture(s, 'consumer', 'exit'), 'consumer', { route: 'spin', cut: false, use: 'keep' });
    s = closeQuarter(s);
    expect(s.records.at(-1)!.spinValue).toBeGreaterThan(0);
    addsUp(s);
    expect(sum(shareQuarters(s).map((x) => x.bought))).toBeCloseTo(s.state.sharesBought!, 6);
    addsUp(play(startNextQuarter(s), 2));
  });
  it('reads the same after a stock split, in the new shares', () => {
    let s = newSession(3);
    for (let q = 0; q < 6; q++) s = startNextQuarter(withDeck(withLedger(closeQuarter(s))));
    // The price a quarter opens at is the one the last report ended on.
    const up = priced(s, 1240 / s.state.street.price);
    const high = { ...up, records: up.records.map((r, i) => (i < up.records.length - 1 ? r : { ...r, price: 1240 })) };
    const before = shareHistory(high)!;
    const cut = splitStock(high);
    expect(cut.state.split).toBeGreaterThan(1);
    addsUp(cut);
    expect(shareHistory(cut)!.total.bought).toBeCloseTo(before.total.bought, 0);
    const next = closeQuarter(cut);
    addsUp(next);
    expect(lastBuyback(next)?.price ?? high.state.street.price).toBeCloseTo(high.state.street.price, 6);
  });
  it('works in every old save', () => {
    for (const f of readdirSync(new URL('./fixtures', import.meta.url))) {
      const r = readSave(gunzipSync(readFileSync(new URL(`./fixtures/${f}`, import.meta.url))).toString());
      if (!r.ok) throw new Error(f);
      addsUp(r.session);
      if (r.session.phase === 'briefing') expect(() => buybackCase(r.session)).not.toThrow();
    }
  });
});

describe('a new job', () => {
  it('starts the count at zero: the old boss’s buybacks aren’t yours, in saves from before the fix too', () => {
    let moved: Session | undefined;
    for (let seed = 1; seed < 25 && !moved; seed++) {
      let s = newCareer(seed);
      for (let q = 0; q < 16 && !moved && s.phase !== 'ended'; q++) {
        s = closeQuarter(s);
        const m = careerMoment(s);
        if (m?.offers.length) moved = takeJob(s, m.offers[0]!.rivalId);
        else if (m?.due) break;
        else s = startNextQuarter(s);
      }
    }
    const s = closeQuarter(moved!);
    addsUp(s);
    const own = (x: Session) => ((e) => [e.to.bought - e.from.bought, e.to.issued - e.from.issued])(bridgeEnds(x, 'tenure'));
    const [bought, issued] = own(s) as [number, number];
    expect(bought).toBeGreaterThanOrEqual(0);
    expect(bought).toBeLessThan(0.05 * s.state.sharesOutstanding);
    // The same job as it was saved before: his counts still in the quarters before you.
    const old = { ...s, before: s.before.map((p) => ({ ...p, bought: p.bought + 40, issued: p.issued + 9 })) };
    const [b, i] = own(old) as [number, number];
    expect(b - i).toBeCloseTo(bought - issued, 6);
    expect(Math.abs(b - bought)).toBeLessThan(0.02 * s.state.sharesOutstanding);
    expect(pointAt(old, 0)).toEqual(pointAt(s, 0));
  });
});
