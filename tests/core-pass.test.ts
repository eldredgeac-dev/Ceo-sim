/** The core pass before M5: programs that pay back, guidance worth reading, a people plan on demand, a leaner deck. */
import { beforeAll, describe, expect, it } from 'vitest';
import { deliberate } from '../bots/players';
import { GUIDE_DOWN_WEIGHT, fairValuePerShare, formConsensus, versus } from '../engine/street';
import { BENCHED_CORE } from '../game/cards';
import { BENCHED, DRAWABLE, SITUATION_DEFS } from '../game/consequences';
import { defaultCall } from '../game/call';
import { guidanceOutlook } from '../game/guidance';
import { FRESH_QUARTERS, INITIATIVES, freshness, withOrders, type Initiative } from '../game/initiatives';
import { withLedger } from '../game/ledger';
import { paidBackAt, programCase, programToDate } from '../game/payback';
import { STREET, TENURE_QUARTERS, comingSurprise, newSession, openCall, planCalls, startNextQuarter, closeQuarter, finishCall, type Session } from '../game/session';
import { playAll, playTo } from './play';

const seeds = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);

describe('strategic programs pay back', () => {
  it('most programs started in the first quarter are expected to pay back by the end of year 3', () => {
    const s = newSession(5);
    const cases = INITIATIVES.map((d) => ({ id: d.id, ...programCase(s, d.id, d.scope === 'unit' ? 'industrial' : undefined) }));
    const by12 = cases.filter((c) => c.payback !== null && c.payback < 12);
    expect(by12.length).toBeGreaterThanOrEqual(9);
    for (const c of cases) {
      expect(c.payback, c.id).not.toBeNull();
      expect(c.total, c.id).toBeGreaterThan(0);
      // The gains last: a finished program is still adding to EPS at the end of the tenure.
      expect(c.lastYear, c.id).toBeGreaterThan(0);
    }
  });

  it('a program started too late never earns its cost back', () => {
    const s = { ...newSession(5), quarter: TENURE_QUARTERS - 3 };
    expect(programCase(s, 'platform', 'electronics').payback).toBeNull();
  });

  it('the running total must stay positive to count as paid back', () => {
    expect(paidBackAt([-1, 2, -3, 1, 2])).toBe(4);
    expect(paidBackAt([-1, 0.5])).toBeNull();
    expect(paidBackAt([0.1, 0.1])).toBe(0);
  });

  it('a program run again too soon finds half as much, then a quarter, and freshens over about ten quarters', () => {
    const done: Initiative = { id: 'x', defId: 'pricing', unitId: 'industrial', start: 0, ended: 3, scale: 1, status: 'done', roll: 0.5, luck: 1, log: [] };
    const s: Session = { ...newSession(5), quarter: 4, initiatives: [done] };
    const at = (list: Initiative[], q: number, unit = 'industrial') => freshness(list, 'pricing', unit, q);
    expect(at([done], 4)).toEqual({ now: 0.5, fullAt: 4 + FRESH_QUARTERS });
    expect(at([done], 4, 'electronics').now).toBe(1);
    expect(at([done, { ...done, id: 'y', start: 4, ended: 7, fresh: 0.5 }], 8).now).toBe(0.25);
    expect(at([done], 9).now).toBeCloseTo(0.75, 9);
    expect(at([done], 4 + FRESH_QUARTERS).now).toBe(1);
    // One that failed found nothing, so it used nothing up.
    expect(at([{ ...done, status: 'failed' }], 4).now).toBe(1);
    // What it starts with is fixed then, and the forecast shows it.
    const again = withOrders({ ...s, orders: { start: [{ defId: 'pricing', unitId: 'industrial' }], scale: [], kill: [] } }).at(-1)!;
    expect(again.fresh).toBe(0.5);
    expect(programCase(s, 'pricing', 'industrial').total).toBeLessThan(programCase({ ...s, initiatives: [] }, 'pricing', 'industrial').total);
  });

  it('shows what a program has earned so far, from the ledger', () => {
    const s = playTo(3, deliberate(), withLedger, 12).at(-1)!;
    const shown = s.initiatives.map((a) => programToDate(s, a.id)).filter((x) => x !== null);
    expect(shown.length).toBeGreaterThan(0);
    for (const x of shown) if (x.paidBack !== null) expect(x.eps).toBeGreaterThan(0);
  });
});

describe('guidance is worth reading', () => {
  const reads: { ahead: number; coming: number }[] = [];
  const odds: { shown: number; beat: boolean }[] = [];
  const street: { shown: number; met: boolean }[] = [];
  const landed: number[] = [];
  beforeAll(() => {
    for (const seed of seeds(25)) {
      let s = newSession(seed);
      for (let q = 0; q < TENURE_QUARTERS - 1; q++) {
        s = openCall(s);
        const o = guidanceOutlook(s)!;
        const plan = o.rows.find((r) => r.id === 'plan')!.nextGuidance;
        reads.push({ ahead: o.cfo.mid - plan, coming: comingSurprise(s).surprise });
        // Issue one of the four guides in turn: the Street's number depends on which.
        const row = o.rows[q % 4]!;
        const issued = openCall(startNextQuarter(finishCall(s, { ...defaultCall(row.sandbag), guide: row.id })));
        const after = issued.records.at(-1)!;
        landed.push(Math.abs(after.consensus - row.street));
        s = openCall(startNextQuarter(closeQuarter(s.call!.from)));
        const eps = s.records.at(-1)!.income.adjustedEps;
        for (const r of o.rows) odds.push({ shown: r.beatChance, beat: eps >= r.nextGuidance });
        for (const r of o.rows) street.push({ shown: r.streetChance, met: versus(eps, r.street) >= 0 });
        s = s.call!.from;
      }
    }
  });

  it('the CFO’s early read points the right way most of the time, and is not perfect', () => {
    const clear = reads.filter((r) => Math.abs(r.ahead) > 0.02);
    const right = clear.filter((r) => Math.sign(r.ahead) === Math.sign(r.coming)).length / clear.length;
    expect(clear.length).toBeGreaterThan(100);
    expect(right).toBeGreaterThan(0.7);
    expect(right).toBeLessThan(0.98);
  });

  it('the Street’s number lands where each guide says, and the odds of meeting it are honest', () => {
    expect(landed.reduce((a, x) => a + x, 0) / landed.length).toBeLessThan(0.01);
    for (const [lo, hi] of [[0, 0.3], [0.3, 0.7], [0.7, 0.9], [0.9, 1.01]] as const) {
      const band = street.filter((x) => x.shown >= lo && x.shown < hi);
      expect(band.length).toBeGreaterThan(100);
      const shown = band.reduce((a, x) => a + x.shown, 0) / band.length;
      const met = band.filter((x) => x.met).length / band.length;
      expect(Math.abs(shown - met), `${lo}-${hi}: shown ${shown.toFixed(2)}, met ${met.toFixed(2)}`).toBeLessThan(0.08);
    }
  });

  it('the odds shown are honest at both ends, not only on average', () => {
    for (const [lo, hi] of [[0, 0.3], [0.3, 0.7], [0.7, 0.9], [0.9, 1.01]] as const) {
      const band = odds.filter((x) => x.shown >= lo && x.shown < hi);
      expect(band.length).toBeGreaterThan(100);
      const shown = band.reduce((a, x) => a + x.shown, 0) / band.length;
      const beaten = band.filter((x) => x.beat).length / band.length;
      expect(Math.abs(shown - beaten), `${lo}-${hi}: shown ${shown.toFixed(2)}, beaten ${beaten.toFixed(2)}`).toBeLessThan(0.08);
    }
  });

  it('long shots and near-certain guides are honest too: no odds near 0% or 100% that don’t hold', () => {
    for (const [lo, hi] of [[0, 0.2], [0.8, 1.01]] as const) {
      const band = [...street.map((x) => ({ shown: x.shown, hit: x.met })), ...odds.map((x) => ({ shown: x.shown, hit: x.beat }))].filter((x) => x.shown >= lo && x.shown < hi);
      const shown = band.reduce((a, x) => a + x.shown, 0) / band.length;
      const hit = band.filter((x) => x.hit).length / band.length;
      expect(Math.abs(shown - hit), `${lo}-${hi}: shown ${shown.toFixed(3)}, came in ${hit.toFixed(3)}`).toBeLessThan(0.04);
    }
  });

  it('analysts follow a guide down further than a doubted CEO’s guide up', () => {
    const s = newSession(1).state;
    const doubted = { ...s, street: { ...s.street, credibility: 0.3 } };
    const { analystModel: m } = formConsensus(doubted, 0);
    const up = formConsensus(doubted, m * 1.1).consensus - m;
    const down = m - formConsensus(doubted, m * 0.9).consensus;
    expect(up).toBeCloseTo(0.03 * m, 9);
    expect(down).toBeCloseTo(GUIDE_DOWN_WEIGHT * 0.1 * m, 9);
  });
});

describe('the people plan comes to you only when it needs you', () => {
  it('stays quiet in an ordinary first year and speaks up when morale is low', () => {
    const s = newSession(7);
    expect(planCalls(s)).toEqual([]);
    expect(planCalls({ ...s, workforce: { ...s.workforce, morale: 50 } })[0]).toMatch(/Morale/);
    expect(planCalls({ ...s, quarter: 1, workforce: { ...s.workforce, morale: 50 } })).toEqual([]);
  });

  it('the CHRO’s plan runs if you never open it', () => {
    const s = newSession(7);
    expect(s.plan).toBe(s.planDefault);
  });
});

describe('cards that moved nothing are out of the deck', () => {
  it('never deals them, but old games that hold one still load its text', () => {
    for (const k of BENCHED) {
      expect(DRAWABLE[k]).toBeUndefined();
      expect(SITUATION_DEFS[k]).toBeDefined();
    }
    const dealt = seeds(12).flatMap((seed) => playTo(seed, deliberate()).at(-1)!.history.flatMap((h) => h.cards.map((c) => c.kind)));
    expect(dealt.length).toBeGreaterThan(300);
    for (const k of dealt) expect(BENCHED.has(k) || BENCHED_CORE.has(k)).toBe(false);
  }, 90_000);
});

describe('a levered company that still earns keeps some value', () => {
  it('debt above the value of the business leaves equity a floor, not zero', () => {
    const s = playTo(1, deliberate(), undefined, 2).at(-1)!;
    const v = { ...s.records.at(-1)!.valuation, debt: 1e6 };
    const { perShare, multiple } = fairValuePerShare(v, STREET);
    expect(multiple).toBeGreaterThan(0);
    const ebitda = v.ttmEbitda / v.shares;
    expect(perShare).toBeGreaterThan(0.1 * multiple * ebitda);
  });
});

describe('programs matter', () => {
  it('a careful player with programs beats the same player without them', async () => {
    // 40 games swing by about 8 points of win rate, too much to judge a 55% bar.
    const with_ = await playAll(deliberate(), seeds(100));
    const without = await playAll({ ...deliberate(), orders: () => ({ start: [], scale: [], kill: [] }) }, seeds(100));
    expect(with_.filter((r, i) => r.edge > without[i]!.edge).length / 100).toBeGreaterThan(0.55);
  }, 540_000);
});
