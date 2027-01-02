/** "Where the money goes" (game/costs.ts): every column adds up, and every number is the slides' number. */
import { beforeAll, describe, expect, it } from 'vitest';
import { P } from './costs-helper';
import { AGAINST, costView, lineDetail, type LineId } from '../game/costs';
import { choicesView } from '../game/choices';
import { buildDeck } from '../game/deck';
import { epsView, revenueView } from '../game/bridges';
import { pct } from '../game/format';
import type { Session } from '../game/session';

let games: Session[];
beforeAll(() => {
  games = [P(7, 6), P(11, 9), P(23, 1)];
}, 120_000);
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const line = (s: Session, id: LineId, a: 'quarter' | 'year' | 'rivals' = 'quarter') => costView(s, a)!.lines.find((l) => l.id === id);

describe('the statement', () => {
  it('adds up in dollars, in percent and in cents, for every comparison', () => {
    for (const s of games)
      for (const { id: a } of AGAINST) {
        const v = costView(s, a)!;
        const of = (id: LineId, k: 'now' | 'then', f: 'dollars' | 'share') => v.lines.find((l) => l.id === id)?.[k][f] ?? 0;
        for (const k of ['now', 'then'] as const)
          for (const f of ['dollars', 'share'] as const) {
            if (k === 'then' && f === 'dollars' && a === 'rivals') continue;
            const x = (id: LineId) => of(id, k, f);
            expect(x('sales') - x('cogs')).toBeCloseTo(x('gross'), 6);
            expect(x('gross') - x('sga') - x('rd') - x('depreciation')).toBeCloseTo(x('operating'), 6);
            expect(x('operating') - x('special') - x('gain') - x('interest') - x('tax') - x('minority')).toBeCloseTo(x('profit'), 6);
          }
        if (v.lines.every((l) => l.result || l.now.dollars >= 0) && v.dollar.at(-1)!.cents >= 0) expect(sum(v.dollar.map((d) => d.cents))).toBe(100);
      }
  });

  it('says what the slides, the bridges and the engine say', () => {
    for (const s of games) {
      const r = s.records.at(-1)!;
      for (const a of ['quarter', 'year'] as const) {
        const v = costView(s, a)!;
        const e = epsView(s, a);
        expect(v.eps.adjusted).toBeCloseTo(e.to, 9);
        expect(v.eps.then!.adjusted).toBeCloseTo(e.from, 9);
        expect(line(s, 'sales', a)!.now.dollars).toBe(revenueView(s, a).byDriver.to);
        expect(line(s, 'sales', a)!.then.dollars).toBe(revenueView(s, a).byDriver.from);
      }
      const slide = JSON.stringify(buildDeck(s));
      expect(slide).toContain(`"${pct(line(s, 'operating')!.now.share, 1)}"`);
      expect(line(s, 'profit')!.now.dollars).toBe(Math.round(r.income.netIncome));
      expect(line(s, 'interest')!.now.dollars).toBe(Math.round(r.income.interestExpense - r.income.interestIncome) + 0);
      expect(line(s, 'gross')!.now.share).toBeCloseTo(s.kpis.at(-1)!.grossMargin, 2);
      expect(line(s, 'sga')!.now.share).toBeCloseTo(s.kpis.at(-1)!.sgaPct, 2);
      expect(Math.abs(line(s, 'tax')!.now.dollars - r.income.tax)).toBeLessThan(3 + Math.abs(r.income.gainTax ?? 0));
    }
  });
});

describe('behind a line', () => {
  it('what is in it, what moved it and your choices each add up to what is shown', () => {
    for (const s of games)
      for (const { id: a } of AGAINST)
        for (const id of [...costView(s, a)!.lines.map((l) => l.id), 'eps' as const]) {
          const d = lineDetail(s, id, a)!;
          expect(sum(d.inside.map((p) => p.value)), `${id} ${a} inside`).toBeCloseTo(d.total, 6);
          if (d.moved.length) expect(sum(d.moved.map((p) => p.value)), `${id} ${a} moved`).toBeCloseTo(d.change, 6);
          if (d.inside.every((p) => p.change !== undefined)) expect(sum(d.inside.map((p) => p.change!)), `${id} ${a} changes`).toBeCloseTo(d.change, 6);
          if (d.choices.length) expect(sum(d.choices.map((c) => c.value)), `${id} ${a} choices`).toBeCloseTo(d.together, 6);
          for (const p of [...d.inside, ...d.moved]) expect(Number.isFinite(p.value)).toBe(true);
        }
  });

  it('interest by bond and loan, less what cash earned, is the interest on the statement', () => {
    for (const s of games) {
      const d = lineDetail(s, 'interest', 'quarter')!;
      const { rows, earned } = d.debt!;
      expect(rows.some((r) => !r.floating && r.rate > 0 && r.due)).toBe(true);
      expect(Math.abs(sum(rows.map((r) => r.cost!)) + earned!.value - d.total)).toBeLessThanOrEqual(0.55);
      const bill = s.records.at(-1)!.income.detail!.interest;
      expect(sum(rows.map((r) => r.amount))).toBeCloseTo(sum(bill.bonds.map((b) => b.amount)) + bill.loans.amount, 0);
    }
  });

  it('a quarter from before the costs were recorded still opens, and says what it can’t show', () => {
    const s = structuredClone(games[0]!);
    for (const r of s.records) delete r.income.detail;
    for (const id of costView(s, 'quarter')!.lines.map((l) => l.id)) {
      const d = lineDetail(s, id, 'quarter')!;
      expect(sum(d.inside.map((p) => p.value))).toBeCloseTo(d.total, 6);
    }
    const debt = lineDetail(s, 'interest', 'quarter')!.debt!;
    expect(debt.rows.length).toBeGreaterThan(0);
    expect(debt.rows.every((r) => r.cost === undefined)).toBe(true);
    expect(debt.next).toContain('recorded from the next quarter on');
  });

  it('all your choices together are the slides’ choices, and there is nothing to show before a quarter is played', () => {
    const s = games[0]!;
    // Against the quarter before the job, when no choice had been made, the change your choices made is their whole effect.
    expect(Math.abs(lineDetail(s, 'eps', 'quarter')!.together - choicesView(s, 'tenure').you)).toBeLessThanOrEqual(0.021);
    expect(costView({ ...s, records: [] }, 'quarter')).toBeNull();
  });
});
