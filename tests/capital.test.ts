import { describe, expect, it } from 'vitest';
import { autopilot } from '../bots/players';
import { bondRate, loanRate, nextBonds } from '../engine/accounting';
import type { Bond } from '../engine/types';
import { OPENING_BONDS, capitalView } from '../game/capital';
import { BENCHED_CORE, cardView, drawCards } from '../game/cards';
import { epsOf, withLedger } from '../game/ledger';
import { replay } from '../game/recap';
import { ENGINE, choose, closeQuarter, deserialize, newSession, serialize, startNextQuarter, type Session } from '../game/session';
import { playTo } from './play';

const total = (b: Bond[]) => b.reduce((a, x) => a + x.amount, 0);
/** On plan (every card passed) to the briefing where the first bond comes due. */
const toFirst = (seed: number) => {
  let s = newSession(seed);
  while (s.quarter < OPENING_BONDS[0]!.due) s = startNextQuarter(closeQuarter({ ...s, autoCash: false, cards: s.cards.map((c) => ({ ...c, choice: 'pass' })) }));
  return s;
};
const answer = (s: Session, choice: string) => {
  const cards = s.cards.map((c) => ({ ...c, choice: c.kind === 'refinance' ? choice : 'pass' }));
  return closeQuarter({ ...s, autoCash: false, cards });
};

describe('bonds', () => {
  it('a bond that comes due takes the core-lever slot, so there are never more cards', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = toFirst(seed);
      expect(s.cards.filter((c) => c.kind === 'refinance')).toHaveLength(1);
      expect(s.cards.length).toBeLessThanOrEqual(2);
      expect(drawCards({ ...s, state: { ...s.state, bonds: [] } }).some((c) => c.kind === 'refinance')).toBe(false);
    }
  });

  it('the rate on the card is the rate you get, for ten years', () => {
    const s = toFirst(7);
    const quoted = bondRate(s.state, ENGINE);
    expect(cardView(s, s.cards.find((c) => c.kind === 'refinance')!).passLabel).toContain(`${(quoted * 100).toFixed(1)}%`);
    const next = answer(s, 'pass').state;
    const fresh = next.bonds!.find((b) => b.due === s.quarter + 40)!;
    expect(fresh.rate).toBe(quoted);
    expect(fresh.amount).toBeCloseTo(OPENING_BONDS[0]!.amount, 6);
  });

  it('a loan leaves the debt the same but floating; a repayment cuts it', () => {
    const s = toFirst(7);
    const [bond, loan] = [answer(s, 'pass').state, answer(s, 'loan').state];
    expect(loan.balance.debt).toBeCloseTo(bond.balance.debt, 6);
    expect(total(loan.bonds!)).toBeCloseTo(total(bond.bonds!) - OPENING_BONDS[0]!.amount, 6);
    const rich = { ...s, state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + 1500, totalAssets: s.state.balance.totalAssets + 1500, paidInCapital: s.state.balance.paidInCapital + 1500, totalEquity: s.state.balance.totalEquity + 1500 } } };
    const paid = answer(rich, 'repay').state;
    expect(paid.balance.debt).toBeCloseTo(answer(rich, 'pass').state.balance.debt - OPENING_BONDS[0]!.amount, 6);
    expect(paid.bonds).toHaveLength(2);
  });

  it('interest is the coupons plus the floating rate on the rest', () => {
    const s = newSession(3);
    const r = closeQuarter(s).records[0]!;
    const coupons = OPENING_BONDS.reduce((a, b) => a + b.amount * b.rate, 0);
    const loans = s.state.balance.debt - total([...OPENING_BONDS]);
    const floating = (r.income.interestExpense * 4 - coupons) / loans;
    expect(floating).toBeGreaterThan(0.03);
    expect(floating).toBeLessThan(0.08);
  });

  it('bonds never exceed the debt, in any game', () => {
    for (const seed of [2, 5, 8, 11]) for (const s of playTo(seed, autopilot, (x) => x)) expect(total(s.state.bonds!)).toBeLessThanOrEqual(s.state.balance.debt + 1e-6);
    // Repaying past the loans retires the next bond to come due first.
    const s = newSession(1).state;
    const left = nextBonds(s, 1000, { to: 'bond' }, ENGINE);
    expect(total(left)).toBeCloseTo(1000, 6);
    expect(left.at(-1)!.amount).toBe(600);
  });

  it('losing investment grade costs a point on new bonds', () => {
    const s = newSession(1).state;
    const at = (debt: number) => ({ ...s, balance: { ...s.balance, debt } });
    const ebitda = s.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0);
    const edge = ENGINE.junkStart * ebitda + s.balance.cash;
    const premium = (debt: number) => bondRate(at(debt), ENGINE) - loanRate(at(debt), ENGINE);
    expect(premium(edge + 1) - premium(edge - 1)).toBeCloseTo(ENGINE.junkSpread, 9);
    expect(capitalView(at(edge - 1)).rating).toBe('BBB');
    expect(capitalView(at(edge + 1)).rating).toBe('BB');
    expect(capitalView(at(edge + 1)).room).toBe(0);
  });

  it('a bond or a loan can each turn out better: it depends on where rates go', () => {
    const better = { bond: 0, loan: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const s = toFirst(seed);
      const run = (choice: string) => {
        let x = answer(s, choice);
        while (x.quarter < 20) x = closeQuarter({ ...startNextQuarter(x), autoCash: false });
        return x.records.slice(s.quarter).reduce((a, r) => a + r.income.interestExpense, 0);
      };
      better[run('pass') < run('loan') ? 'bond' : 'loan']++;
    }
    expect(better.bond).toBeGreaterThan(5);
    expect(better.loan).toBeGreaterThan(5);
  });
});

describe('the dividend', () => {
  const s = (() => {
    const x = newSession(4);
    return { ...x, cards: [{ id: '0-dividend', kind: 'dividend', choice: null }] } as Session;
  })();

  it('is back in the deck, and the Street likes a raise less than it hates a cut', () => {
    expect(BENCHED_CORE.has('dividend')).toBe(false);
    const news = (c: string) => closeQuarter(choose(s, '0-dividend', c)).records[0]!.price / closeQuarter(choose(s, '0-dividend', 'pass')).records[0]!.price - 1;
    expect(news('d0.6')).toBeGreaterThan(0.002);
    expect(news('d0.3')).toBeLessThan(-news('d0.6'));
  });
});

describe('games saved before there were bonds', () => {
  it('still load and play on with all their debt floating', () => {
    const old = { ...newSession(9, undefined, { bonds: false }) };
    expect(old.state.bonds).toBeUndefined();
    let s = withLedger(closeQuarter(deserialize(serialize(old))!));
    s = withLedger(closeQuarter(startNextQuarter(s)));
    expect(s.state.bonds).toBeUndefined();
    const auto = s.ledger!;
    expect(auto.base!.point.revenue).toBeGreaterThan(0);
    expect(Math.abs(epsOf(auto.choices[0]!))).toBeLessThan(0.2);
    // The ledger's own replay starts without bonds too, or this would be off by the interest.
    const fresh = replay(s.seed, s.history);
    expect(fresh.records[0]!.income.interestExpense).not.toBe(s.records[0]!.income.interestExpense);
  });
});
