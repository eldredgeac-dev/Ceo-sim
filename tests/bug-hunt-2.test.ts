/** The ten items left open by the bug hunt of 2027-01-01 (docs/PLAYTEST.md). */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { PeriodPoint } from '../engine/types';
import { PE_FLOOR } from '../engine/attribution';
import { bridgeEnds, epsView, interestText, revenueView } from '../game/bridges';
import { newCareer } from '../game/career';
import { costView, lineDetail } from '../game/costs';
import { withDeck } from '../game/deck';
import { setExit, type ExitRoute } from '../game/exits';
import { setSplit, setTenths } from '../game/format';
import { capView, rankLine, rankWhy } from '../game/investors';
import { withLedger } from '../game/ledger';
import { causesText } from '../game/margins';
import { MARKETS, salesIn, unitsIn, type MarketId } from '../game/markets';
import { NEWS_LINES, briefingNews } from '../game/news';
import type { RecapItem } from '../game/recap';
import { planLine } from '../game/results';
import { closeQuarter, newSession, setPosture, startNextQuarter, type Session } from '../game/session';
import { THIN, earnsEnough, peMeans, peOf, valuationView } from '../game/valuation';
import { volumeCauses } from '../game/volume';
import { whoseDeals } from '../game/whose';

const at = (seed: number, q: number) => {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(closeQuarter(s));
  return s;
};
const leave = (s: Session, id: string, route: ExitRoute) => withLedger(closeQuarter(setExit(setPosture(s, id, 'exit'), id, { route, cut: false, use: 'keep' })));
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
let before: Session;
let sold: Session;
let spun: Session;
beforeAll(() => {
  // Units leave at the start of a year, so a bet has three more quarters to run.
  before = at(3, 8);
  sold = leave(before, 'consumer', 'sell');
  spun = leave(before, 'consumer', 'spin');
}, 120_000);
afterEach(() => { setSplit(1); setTenths(false); });

describe('a bet on a market nothing you own serves', () => {
  it('ends with the last unit that served it, and the briefing says so', () => {
    const ids = (unit: string) => Object.keys(before.markets.mix[unit]!) as MarketId[];
    const only = ids('consumer').find((id) => unitsIn(before, id).length > 0 && unitsIn(before, id).every((u) => u.unitId === 'consumer'))!;
    const kept = ids('industrial').find((id) => unitsIn(before, id).some((u) => u.unitId !== 'consumer'))!;
    const bet: Session = { ...before, bets: [only, kept] };
    const after = leave(bet, 'consumer', 'sell');
    expect(after.bets).toEqual([kept]);
    expect(after.markets.tilt[only]).toBeUndefined();
    const next = startNextQuarter(after);
    expect(salesIn(next, only)).toBe(0);
    expect(briefingNews(next).slice(0, NEWS_LINES).some((n) => /^Your bet on .+ is over/.test(n.text))).toBe(true);
    // A unit that stays keeps the bet.
    expect(closeQuarter(bet).bets).toEqual([only, kept]);
  });
});

describe('the P/E comparison', () => {
  it('names real causes, drops the ones that read 0.0, and still adds up', () => {
    for (const s of [before, sold, spun]) {
      const v = valuationView(s)!;
      expect(v.parts.every((p) => Math.abs(p.turns) > 0.05 && p.label !== 'Everything else')).toBe(true);
      expect(sum(v.parts.map((p) => p.turns))).toBeCloseTo(v.gap, 6);
      const named = v.parts.filter((p) => p.id !== 'other');
      expect(Math.abs(v.parts.find((p) => p.id === 'other')?.turns ?? 0)).toBeLessThan(1.5);
      expect(named.length).toBeGreaterThan(3);
    }
  });

  it('with EPS close to zero it says so instead of comparing', () => {
    const thin = (s: Session, to: number): Session => {
      const k = to / sum(s.state.trailing.slice(-4).map((t) => t.adjEps + (t.pf?.eps ?? 0)));
      return { ...s, state: { ...s.state, trailing: s.state.trailing.map((t) => ({ ...t, adjEps: t.adjEps * k, ...(t.pf ? { pf: { ...t.pf, eps: t.pf.eps * k } } : {}) })) } };
    };
    const low = thin(before, 0.3);
    expect(peOf(low.state)).toBeGreaterThan(40);
    expect(peMeans(low.state)).toBe(false);
    expect(valuationView(low)!.means).toBe(false);
    expect(valuationView(thin(before, PE_FLOOR / 2))).toBeNull();
    // A rival with next to no earnings stays out of the average you are shown, and the Street's own view is as it was.
    const rival = { ...before, rivals: before.rivals.map((r, i) => (i ? r : { ...r, state: thin({ ...before, state: r.state }, 0.3).state })) };
    const v = valuationView(rival)!;
    expect(v.rows[1]!.pe).toBeNull();
    expect(v.rivals).toBeLessThan(40);
    expect(v.raw.fair).toBeGreaterThan(v.fair);
    expect(sum(v.parts.map((p) => p.turns))).toBeCloseTo(v.gap, 6);
  });

  it('a high P/E still shows when the company is solidly profitable', () => {
    const dear: Session = { ...before, state: { ...before.state, street: { ...before.state.street, price: 60 * (before.state.street.price / peOf(before.state)!) } } };
    expect(peOf(dear.state)).toBeCloseTo(60, 6);
    const v = valuationView(dear)!;
    expect(v.means).toBe(true);
    expect(v.you.pe).toBe(60);
    expect(v.rows[0]!.pe).toBe(60);
    // The price has no say in it: only earnings against sales do.
    expect(earnsEnough(1, 100, 100 / THIN)).toBe(true);
    expect(earnsEnough(1, 100, 101 / THIN)).toBe(false);
    expect(earnsEnough(-1, 100, 1000)).toBe(false);
  });
});

describe('a spin-off and the market cap', () => {
  it('what went to your holders and the rest add up to the change, as shown', () => {
    const v = capView(spun);
    expect(v.quarterSpun!.spun).toBeLessThan(-0.05);
    const shown = (x: number) => Math.round(1000 * x);
    expect(shown(v.quarterSpun!.spun) + shown(v.quarterSpun!.rest)).toBe(shown(v.quarter!));
    expect(capView(sold).quarterSpun).toBeNull();
  });
});

describe('two rankings that differ', () => {
  const r = (retPlace: number, capPlace: number) => ({ of: 4, me: { retPlace, capPlace } }) as Parameters<typeof rankLine>[0];
  it('say what each one is about', () => {
    expect(rankLine(r(4, 2))).toBe('4th of 4 for what investors earned, 2nd of 4 for size');
    expect(rankWhy(r(4, 2))).toMatch(/the least, and that is what you are judged on/);
    expect(rankWhy(r(2, 2))).toBe('');
  });
});

describe('interest', () => {
  it('does not blame bonds, loans or rates that never moved for a sale', () => {
    for (const against of ['quarter', 'year'] as const)
      for (const id of ['sales', 'cogs', 'sga', 'rd', 'depreciation', 'interest', 'tax'] as const) {
        const d = lineDetail(sold, id, against)!;
        expect(Math.abs(d.moved.reduce((a, m) => a + m.value, 0) - d.change), id).toBeLessThan(0.01);
      }
    // In this game the credit rating, and so the loan rate, holds still over the sale.
    const still = leave(at(4, 8), 'consumer', 'sell');
    const moved = lineDetail(still, 'interest', 'quarter')!.moved.map((m) => m.label);
    expect(moved.filter((l) => /bank loans|bonds/i.test(l))).toEqual([]);
    expect(moved).toContain('Last quarter, if your deals were already done');
    const sales = lineDetail(sold, 'sales', 'quarter')!;
    expect(Math.max(...sales.moved.map((m) => Math.abs(m.value)))).toBeLessThan(150); // the sold business isn't a cause on its own line and then taken back
  });
  it('is income when more comes in than goes out', () => {
    expect(interestText(-23, -24)).toBe('Interest income: $24M, up from $23M');
    expect(interestText(-24, -23)).toBe('Interest income: $23M, down from $24M');
    expect(interestText(20, 24)).toBe('Net interest: $24M, up from $20M');
    expect(interestText(5, -24)).toBe('Interest income: $24M, where it cost $5M before');
    expect(interestText(-5, 24)).toBe('Net interest: $24M, where it brought in $5M before');
  });

  it('and so on the page that shows where the money goes', () => {
    const rich = { ...sold, records: sold.records.map((r, i, all) => (i < all.length - 1 ? r : { ...r, point: { ...r.point, interest: -40 } })) };
    const line = costView(rich, 'quarter')!.lines.find((l) => l.id === 'interest')!;
    expect(line).toMatchObject({ label: 'Interest income', income: true });
    const d = lineDetail(rich, 'interest', 'quarter')!;
    expect(d.total).toBe(40);
    expect(sum(d.moved.map((m) => m.value))).toBeCloseTo(d.change, 6);
    expect(costView(before, 'quarter')!.lines.find((l) => l.id === 'interest')!.label).toBe('Interest');
  });
});

describe('small print', () => {
  it('a cause that reads $0M is left out', () => {
    const c = (text: string, dollars: number) => ({ id: text, text, points: 0, dollars });
    expect(causesText([c('dearer materials', -12), c('lower prices', -0.4)], -13)).toBe('dearer materials (−\u2060$12M).');
    expect(causesText([c('lower prices', -0.3)], -0.3)).toBe('');
  });

  it('a payback date that was already past when it started isn’t called late', () => {
    const s = { ...before, phase: 'results' } as Session;
    expect(planLine(item(0, 0), s.quarter)!.text).toBe('Plan: +$0.03 by now.');
    expect(planLine(item(0, 3), 9)!.text).toBe('Plan: +$0.03 by now, payback was due Y1 Q4.');
    expect(planLine(item(0, 12), 9)!.text).toMatch(/payback due Y4 Q1/);
  });
});

describe('a new boss’s first slides', () => {
  let first: Session;
  beforeAll(() => {
    // A company whose last CEO bought a business two quarters before you came.
    const s = newCareer(4);
    const grow = (p: PeriodPoint): PeriodPoint => ({ ...p, units: p.units.map((u, i) => (i ? u : { ...u, acquired: u.acquired + 0.05 * u.volume })) });
    const late = { ...s, before: s.before.map((p, i) => (i < 2 ? p : grow(p))), state: { ...s.state, units: s.state.units.map((u, i) => (i ? u : { ...u, acquired: (u.acquired ?? 0) + 0.05 * u.volume })) } };
    first = withLedger(closeQuarter(late));
  }, 60_000);

  it('credit deals from before you to the last CEO', () => {
    expect(whoseDeals(first, -3)).toBe('them');
    expect(revenueView(first, 'year').story).toContain('the businesses the last CEO bought or left');
    const said = JSON.stringify([withDeck(first).decks!.at(-1), epsView(first, 'year'), lineDetail(first, 'sales', 'year'), lineDetail(first, 'cogs', 'year')]);
    expect(said).not.toMatch(/businesses you bought|We bought|you left/);
  });

  it('and yours to you', () => {
    expect(whoseDeals(sold, sold.records.length - 5)).toBe('you');
    expect(bridgeEnds(sold, 'year').whose).toBe('you');
  });

  it('a bet you never made isn’t yours', () => {
    const [u, b] = [first.before.at(-1)!.units[0]!, first.records.at(-1)!.point.units[0]!];
    const mine = first.bets[0]!;
    const other = MARKETS.map((m) => m.id).find((id) => !first.bets.includes(id) && !first.betsDefault.includes(id))!;
    const causes = volumeCauses(first, { ...u, volumeBy: {} }, { ...b, volumeBy: { [`bet:${mine}`]: 1, [`bet:${other}`]: 1 } });
    expect(causes.find((c) => c.id === `bet:${mine}`)!.label).toMatch(/^Your bet/);
    expect(causes.find((c) => c.id === `bet:${other}`)).toMatchObject({ kind: 'company', label: expect.stringMatching(/^The last CEO’s bet/) });
  });
});

function item(quarter: number, payback: number): RecapItem {
  return { id: 'x', quarter, kind: 'initiative', title: 'Lean', status: 'running', eps: 0.03, plan: { byNow: 0.03, payback } } as unknown as RecapItem;
}
