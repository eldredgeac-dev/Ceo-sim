/** The bug hunt of 2027-01-01 (docs/PLAYTEST.md): the same number on every screen after a deal, a spin-off or a new job. */
import { beforeAll, describe, expect, it } from 'vitest';
import { openingLeverageOf } from '../engine/accounting';
import { restatedEps } from '../engine/metrics';
import { buybackRecord } from '../game/allocation';
import { averageTarget } from '../game/analysts';
import { bridgeEnds } from '../game/bridges';
import { agencyNote } from '../game/capital';
import { handOver } from '../game/career';
import { tradingDays } from '../game/chart';
import { costView, lineDetail } from '../game/costs';
import { withDeck } from '../game/deck';
import { dealSlide } from '../game/dealslide';
import { setExit, type ExitRoute } from '../game/exits';
import { priceView } from '../game/explain';
import { withLedger } from '../game/ledger';
import { stockAgainst } from '../game/peers';
import { kpisSoFar, pointAt, reportedAt, reportedLine } from '../game/restated';
import { decisionsView } from '../game/results';
import { readSave } from '../game/saves';
import { closeQuarter, newSession, serialize, setPosture, startNextQuarter, type Session } from '../game/session';
import { heldReturn, spunSince } from '../game/spins';
import { stockYear } from '../game/stock';
import { priceMove } from '../game/strategy';

const at = (seed: number, q: number) => {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(closeQuarter(s));
  return s;
};
const leave = (s: Session, id: string, route: ExitRoute, use: 'keep' | 'debt' = 'keep') => withLedger(closeQuarter(setExit(setPosture(s, id, 'exit'), id, { route, cut: false, use })));

describe('the quarter a business is sold', () => {
  let sold: Session;
  beforeAll(() => {
    sold = leave(at(3, 8), 'consumer', 'sell', 'debt');
  }, 60_000);

  it('each $1 of sales leaves the gain out, and says so', () => {
    const r = sold.records.at(-1)!;
    expect(Math.abs(r.point.gain!)).toBeGreaterThan(50);
    for (const against of ['quarter', 'year', 'rivals'] as const) {
      const v = costView(sold, against)!;
      for (const x of v.dollar) expect(x.cents, x.id).toBeGreaterThanOrEqual(x.id === 'profit' ? -100 : 0);
      expect(v.dollar.reduce((a, x) => a + x.cents, 0)).toBe(100);
      expect(v.dollar.find((x) => x.id === 'profit')!.cents).toBeLessThan(40);
      expect(v.apart).toMatch(/Not counted here/);
      // The table still shows all of it, and a gain counts up.
      const gain = v.lines.find((l) => l.id === 'gain')!;
      expect(gain.now.dollars).toBe(-Math.round(r.point.gain!));
      expect([gain.label, gain.income]).toEqual(r.point.gain! > 0 ? ['Gain on a sale', true] : ['Loss on a sale', undefined]);
      const d = lineDetail(sold, 'gain', against)!;
      expect(d.total).toBe(Math.round(r.point.gain!) * (r.point.gain! > 0 ? 1 : -1));
      expect(d.moved.reduce((a, m) => a + m.value, 0)).toBeCloseTo(d.change, 6);
      expect(v.lines.find((l) => l.id === 'profit')!.now.dollars).toBe(Math.round(r.income.netIncome));
    }
  });

  it('SG&A growth on the scoreboard compares like with like', () => {
    const k = kpisSoFar(sold).at(-1)!;
    const q = sold.records.length - 1;
    expect(k.revenueGrowth).toBeCloseTo(pointAt(sold, q).revenue / pointAt(sold, q - 1).revenue - 1, 6);
    expect(Math.abs(k.revenueGrowth)).toBeLessThan(0.12);
    expect(sold.kpis.at(-1)!.revenueGrowth).toBeLessThan(-0.15);
  });

  it('a repaid bond no longer comes due', () => {
    const open = startNextQuarter(sold);
    const held = new Set((open.state.bonds ?? []).map((b) => b.due));
    const rows = lineDetail(open, 'interest', 'quarter')!.debt!.rows.filter((r) => r.label === 'Bond');
    expect(rows.filter((r) => r.due === 'Repaid since').length).toBe(open.records.at(-1)!.income.detail!.interest!.bonds.filter((b) => !held.has(b.due)).length);
  });
});

describe('a spin-off', () => {
  let before: Session;
  let s: Session;
  beforeAll(() => {
    before = at(4, 4);
    s = leave(before, 'industrial', 'spin');
  }, 60_000);

  it('the stock handed out is no fall, on any screen', () => {
    const r = s.records.at(-1)!;
    expect(r.spinValue).toBeGreaterThan(1);
    expect(heldReturn(r)).toBeCloseTo((r.price + r.spinValue!) / before.state.street.price - 1, 9);
    expect(Math.abs(heldReturn(r))).toBeLessThan(0.3);
    expect(stockAgainst(s)!.you).not.toBe(stockAgainst({ ...s, records: [{ ...r, spinValue: 0 }] } as Session)!.you);
    expect(stockYear(s)).toBeGreaterThan(r.priceReturn + 0.1);
    expect(priceView(s).story).toContain('went to your holders');
    expect(priceView(s).story).not.toContain('bought or sold at its price');
    expect(priceView(s).noPe).toBe(true);
    // The chart's last day is today's price, and no day before it falls off a cliff.
    const days = tradingDays(s);
    expect(days.at(-1)!.c).toBeCloseTo(r.price, 6);
    for (let i = days.length - 60; i < days.length; i++) expect(Math.abs(Math.log(days[i]!.c / days[i - 1]!.c))).toBeLessThan(0.3);
  });

  it('analysts move their targets with the price, and grants keep their worth', () => {
    const target = averageTarget(s.analysts!) / s.records.at(-1)!.price;
    const was = averageTarget(before.analysts!) / before.state.street.price;
    expect(Math.abs(target - was)).toBeLessThan(0.35);
    expect(s.workforce.grants.every((g) => g.strike < before.state.street.price * 0.95)).toBe(true);
  });

  it('what buybacks cost is compared on the same footing', () => {
    const b = buybackRecord(s);
    if (b) expect(b.now / b.paid).toBeGreaterThan(0.6);
    expect(spunSince(s, 3)).toBeLessThan(1);
    expect(spunSince(s, 4)).toBe(1);
  });

  it('the year on the Company tab is the one the P/E uses', () => {
    expect(restatedEps(s.state)).toBeCloseTo([0, 1, 2, 3].reduce((a, i) => a + pointAt(s, s.records.length - 1 - i).adjustedEps, 0), 6);
  });
});

describe('several deals in a year', () => {
  it('the title counts only the deal it names', () => {
    const one = startNextQuarter(leave(at(3, 4), 'consumer', 'sell', 'debt'));
    const q = one.quarter;
    // A second, tiny deal closes the next quarter.
    const done = closeQuarter(one);
    const c = done.state.changes![0]!;
    const tiny = { ...c, kind: 'buy' as const, unitId: 'electronics', name: 'Tiny Labels', quarter: q, route: undefined, cash: -5, tax: 0, debt: 0, shares: 0, interest: 0.05, sales: 1, eps: 0, lines: { revenue: 1, volume: 1, price: 1, gross: 0.4, rd: 0.03, ebitda: 0.2, ebit: 0.15 } };
    const both = { ...done, state: { ...done.state, changes: [c, tiny] } } as unknown as Session;
    const v = dealSlide(both)!;
    expect(v.title).toMatch(/^We bought Tiny Labels, (and EPS comes out about even|which adds \$0\.01)/);
    expect(Math.abs(v.net.value)).toBeGreaterThan(0.01);
  }, 60_000);

  it('“because” only when the deal pushed sales that way', () => {
    const s = at(3, 9);
    const q = s.records.length - 1;
    const [then, now] = [reportedAt(s, q - 4).revenue, reportedAt(s, q).revenue];
    const buy = (sales: number) => {
      const k = { quarter: q, kind: 'buy' as const, unitId: 'industrial', name: 'Dunmore', corporate: 0, interest: 0, shares: 0, sales, eps: 0, cash: 0, tax: 0, debt: 0, lines: { revenue: sales, volume: sales, price: 1, gross: 0, rd: 0, ebitda: 0, ebit: 0 } };
      return reportedLine({ ...s, state: { ...s.state, changes: [k] }, records: s.records.map((r, i) => (i === q ? { ...r, point: { ...r.point, revenue: then * 0.97 } } : r)) } as unknown as Session, q - 4);
    };
    expect(then + now).toBeGreaterThan(0);
    expect(buy(0.05 * then)).toMatch(/^Reported sales fell 3%\. You bought Dunmore\. Without it, they fell \d+%\.$/);
  }, 60_000);

  it('a group split in two has the prices it had as one', () => {
    // Consumer's prices have stood 10% above where they began for two years.
    const a = at(3, 8);
    const dear = <T extends { id: string }>(k: 'price' | 'priceIndex') => (u: T) => (u.id === 'consumer' ? { ...u, [k]: 1.1 } : u);
    const s: Session = { ...a, state: { ...a.state, units: a.state.units.map(dear('priceIndex')) }, records: a.records.map((r) => ({ ...r, point: { ...r.point, units: r.point.units.map(dear('price')) } })) };
    const whole = closeQuarter(s);
    const split = closeQuarter(setExit(setPosture(s, 'consumer', 'exit'), 'consumer', { route: 'split', cut: false, use: 'keep' }));
    expect(split.state.changes?.at(-1)?.kind).toBe('split');
    expect(priceMove(split)).toBeCloseTo(priceMove(whole), 2);
  }, 60_000);
});

describe('a new job at a company with deals in its past', () => {
  it('starts a clean log: nothing the last boss did is counted again', () => {
    const sold = startNextQuarter(leave(at(3, 8), 'consumer', 'sell', 'debt'));
    const n = handOver(sold.state);
    expect(n.changes).toBeUndefined();
    expect(n.trailing.every((t) => !t.pf)).toBe(true);
    // The year it carries is the like-for-like one, to the cent.
    expect(restatedEps(n)).toBeCloseTo(restatedEps(sold.state), 9);
    n.trailing.slice(-4).forEach((t, i) => {
      expect(t.point.revenue).toBeCloseTo(pointAt(sold, sold.records.length - 4 + i).revenue, 6);
      expect(t.adjEps).toBeCloseTo(t.point.adjustedEps, 9);
    });
  }, 60_000);

  it('a save from before the fix is put right when it opens', () => {
    const sold = startNextQuarter(leave(at(3, 8), 'consumer', 'sell', 'debt'));
    const stale = sold.state.changes!.map((c) => ({ ...c, quarter: 2 }));
    const start = { ...handOver(sold.state), changes: stale };
    const s0 = newSession(5, undefined, { start: { state: start, rivals: sold.rivals, team: sold.team } } as never);
    expect(s0.state.changes).toHaveLength(1);
    const s = closeQuarter(s0);
    // Before: the first quarter was restated for a sale "still to come".
    expect(pointAt(s, 0)).not.toBe(s.records[0]!.point);
    const r = readSave(serialize(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.session.state.changes).toBeUndefined();
    expect(pointAt(r.session, 0)).toBe(r.session.records[0]!.point);
    expect(bridgeEnds(r.session, 'year').to.revenue).toBe(r.session.records[0]!.point.revenue);
  }, 60_000);
});

describe('one figure, one rounding', () => {
  it('your choices come to the same on the page’s two lines', () => {
    for (const seed of [2, 3, 5]) {
      const s = withDeck(withLedger(closeQuarter(at(seed, 5))));
      const v = decisionsView(s);
      if (v.total) expect(v.you.text).toBe(v.total.cells[3]!.text);
    }
  }, 60_000);

  it('more cash than debt is never a negative multiple', () => {
    const s = at(3, 1);
    const rich = { ...s.state, bonds: [], balance: { ...s.state.balance, debt: 0, cash: 3000 } };
    expect(openingLeverageOf(rich)).toBeLessThan(0);
    for (const ahead of [-1, 0, 0.5]) expect(agencyNote(rich, ahead).text).not.toMatch(/-\d|−\d/);
  });
});

describe('the P/E', () => {
  it('ends the quarter of a deal, and every one after, where the next screen starts', () => {
    let s = leave(at(3, 4), 'consumer', 'sell', 'debt');
    for (let i = 0; i < 4; i++) {
      const v = priceView(s);
      const r = s.records.at(-1)!;
      expect(v.eps.after).toBeCloseTo(restatedEps(s.state), 9);
      expect(v.pe.after).toBeCloseTo(r.price / restatedEps(s.state), 9);
      expect(v.eps.pts + v.pe.pts).toBeCloseTo(v.ret, 9);
      expect(v.peRows.reduce((a, x) => a + x.pts, 0)).toBeCloseTo(v.pe.pts, 9);
      s = withLedger(closeQuarter(startNextQuarter(s)));
    }
  }, 60_000);
});
