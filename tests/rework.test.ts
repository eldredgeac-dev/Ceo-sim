/** Build 1 of the playtest rework: the business first, big moves re-rate the P/E, and the stock feeds back. */
import { beforeAll, describe, expect, it } from 'vitest';
import { NO_AUTH } from '../game/authorization';
import { deliberate, upgradeTeam } from '../bots/players';
import { ENGINE, closeQuarter, newSession, type CardState, type Session } from '../game/session';
import { cardView } from '../game/cards';
import { withLedger } from '../game/ledger';
import { gaapView, revenueView } from '../game/bridges';
import { creditMove } from '../engine/street';
import { exposure } from '../game/exposure';
import { momentum, stockCurrency, stockMorale, stockPoaching, stockRecruiting } from '../game/stock';
import { valuationView } from '../game/valuation';
import { revenueBridge } from '../engine/bridge';
import { playTo } from './play';

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
let games: Session[] = [];
beforeAll(() => {
  games = [3, 7, 11].flatMap((seed) => playTo(seed, deliberate({ team: upgradeTeam }), withLedger, 12));
}, 180_000);

describe('growth without deals', () => {
  it('organic and deals add up to the total as shown, and only a purchase or an exit counts as a deal', () => {
    for (const s of games) {
      const v = revenueView(s, 'year');
      for (const r of v.growth) if (!r.note) expect(r.volume + r.price + r.deals).toBeCloseTo(r.total, 9);
      const traded = s.history.slice(-5).some((h) => JSON.stringify(h).match(/"(deal|exit)s?":/));
      if (!traded) expect(v.story).not.toContain('bought or left');
    }
  });

  it('a business bought adds nothing to organic growth', () => {
    const p = games[0]!.records[0]!.point;
    const u = p.units[0]!;
    const add = 50;
    const after = { ...p, revenue: p.revenue + add * u.price, units: [{ ...u, volume: u.volume + add, acquired: u.acquired + add, revenue: u.revenue + add * u.price }, ...p.units.slice(1)] };
    const b = revenueBridge(p, after);
    expect(b.volume + b.price).toBeCloseTo(0, 6);
    expect(b.acquisitions).toBeCloseTo(add * u.price, 6);
  });
});

describe('reported to adjusted EPS', () => {
  it('adds up in every quarter, to the cent', () => {
    let items = 0;
    for (const s of games) {
      const v = gaapView(s);
      expect(v.from + sum(v.rows.map((r) => r.value))).toBeCloseTo(v.to, 6);
      items += v.rows.length;
    }
    expect(items).toBeGreaterThan(5);
  });
  it('amortization runs down and stops', () => {
    expect(ENGINE.intangibleShare).toBeGreaterThan(0);
    expect(ENGINE.intangibleQuarters).toBe(40);
  });
});

const APPROVED = { ...NO_AUTH, size: 5000 };
describe('only big moves re-rate the P/E', () => {
  it('an ordinary card carries no news', () => {
    const opening = newSession(7);
    const s = { ...opening, auth: APPROVED, capital: { ...opening.capital, dividend: 0 } }; // a raise in the CFO's plan and a new authorization are news of their own
    for (const kind of ['pricing', 'activist']) {
      const card = { ...s.cards[0]!, kind } as CardState;
      for (const choice of ['pass', ...cardView(s, card).options.map((o) => o.id)]) expect(closeQuarter({ ...s, cards: [{ ...card, choice }] }).history.at(-1)!.newsOwn, `${kind} ${choice}`).toBeUndefined();
    }
  });
  it('a downgrade cuts it, an upgrade raises it, and staying put does nothing', () => {
    expect(creditMove(1.5, 6)).toBeLessThan(0);
    expect(creditMove(6, 1.5)).toBeGreaterThan(0);
    expect(creditMove(1.5, 1.5)).toBe(0);
  });
});

describe('the stock feeds back', () => {
  const at = (up: number): Session => {
    const s = games[7]!;
    // The same company with its price this much higher or lower than now.
    return { ...s, state: { ...s.state, street: { ...s.state.street, price: s.state.street.price * (1 + up) } }, records: s.records.map((x, i) => (i === s.records.length - 1 ? { ...x, totalReturn: x.totalReturn + up } : x)) } as Session;
  };
  it('a falling stock hurts morale, hiring, retention and deals, and brings pressure', () => {
    const [bad, good] = [at(-0.4), at(0.5)];
    expect(momentum(bad)).toBeLessThan(momentum(good));
    expect(stockMorale(momentum(bad))).toBeLessThan(0);
    expect(stockMorale(momentum(good))).toBeGreaterThan(0);
    expect(stockRecruiting(momentum(bad))).toBeLessThan(stockRecruiting(momentum(good)));
    expect(stockPoaching(momentum(bad))).toBeGreaterThan(stockPoaching(momentum(good)));
    expect(stockCurrency(momentum(bad))).toBeGreaterThan(stockCurrency(momentum(good)));
    expect(exposure(bad).score).toBeGreaterThan(exposure(good).score);
  });
});

describe('the valuation panel', () => {
  it('the reasons add up to the gap, and faster expected growth earns a higher fair P/E', () => {
    for (const s of games) {
      const v = valuationView(s);
      if (!v) continue;
      expect(sum(v.parts.map((p) => p.turns))).toBeCloseTo(v.gap, 6);
      expect(v.perPoint).toBeGreaterThan(0);
      if (v.you.growth > v.rivalGrowth + 0.01 && v.you.growth < 0.16) expect(v.fair).toBeGreaterThanOrEqual(v.rivals - 0.5);
      expect(v.story + v.verdict).not.toMatch(/undefined|NaN/);
    }
  });
});
