/** The top of the list the 2027-01-01 bug hunt left open: a company its debt sinks, the tax on a sale in free cash flow, and silly Investor Day targets. */
import { describe, expect, it } from 'vitest';
import { freeCash, netDebt, ttmEbitda } from '../engine/metrics';
import { boardMeets } from '../game/board';
import { cardView, drawCards } from '../game/cards';
import { setExit } from '../game/exits';
import { DAY_LEVELS, cfoPicks, dayMetrics, metricsNow, pickAt, setDayPicks } from '../game/investorday';
import { FRESH_START, RESCUE, lendersCall, rescuedAt, swapTerms } from '../game/rescue';
import { readSave } from '../game/saves';
import { choose, newSession, report, serialize, setPosture, startNextQuarter, type CardState, type Session } from '../game/session';

const at = (seed: number, q: number): Session => {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(report(s));
  return s;
};
/** The same company, taken over owing `turns` of EBITDA, its stock at `price` of what it was when you arrived. */
function sunk(s: Session, turns: number, price = 0.3, own = false): Session {
  const b = s.state.balance;
  const more = turns * ttmEbitda(s.state) - netDebt(s.state);
  const balance = { ...b, debt: b.debt + more, totalLiabilities: b.totalLiabilities + more, paidInCapital: b.paidInCapital - more, totalEquity: b.totalEquity - more };
  return { ...s, ...(own ? {} : { start: { ...s.start!, state: { ...s.state, balance } } }), state: { ...s.state, balance, street: { ...s.state.street, price: price * s.state.initialPrice, pricedLeverage: turns } } };
}
const offered = (turns = 4.5) => startNextQuarter(sunk(report(at(3, 5)), turns));

describe('a company its debt is sinking has a way back', () => {
  it('the lenders come only when debt is heavy and the stock has fallen, or debt is far out of hand', () => {
    const s = at(3, 6);
    expect(lendersCall(s)).toBe(false);
    expect(lendersCall(sunk(s, 4.5, 0.9))).toBe(false);
    expect(lendersCall(sunk(s, 2, 0.3))).toBe(false);
    expect(lendersCall(sunk(s, 4.5, 0.3))).toBe(true);
    expect(lendersCall(sunk(s, 7, 0.9))).toBe(true);
    // Debt you ran up yourself is yours to repay.
    expect(lendersCall(sunk(s, 4.5, 0.3, true))).toBe(false);
  });

  it('a swap takes the debt off, hands over the shares it says, and the books still balance', () => {
    const s = offered();
    const card = s.cards.find((c) => c.kind === RESCUE)!;
    expect(cardView(s, card).options.map((o) => o.id).sort()).toEqual(['deep', 'half']);
    const terms = swapTerms(s.state, 'deep');
    const [took, left] = ['deep', 'pass'].map((x) => report(choose(s, card.id, x)));
    const b = took!.state.balance;
    expect(b.totalAssets).toBeCloseTo(b.totalLiabilities + b.totalEquity, 3);
    // Interest saved and buybacks aside, the two differ by the swap.
    expect(netDebt(left!.state) - netDebt(took!.state)).toBeGreaterThan(0.95 * terms.debt);
    const more = took!.state.sharesOutstanding - left!.state.sharesOutstanding;
    expect(more / (s.state.sharesOutstanding + more)).toBeCloseTo(terms.share, 1);
    expect(took!.state.street.price).toBeGreaterThan(left!.state.street.price);
  });

  it('they wait while an activist or a bidder has the floor', () => {
    const s = offered();
    const camp = { id: 'x', kind: 'activist', choice: null, camp: { side: 'activist' } } as unknown as CardState;
    const cards = drawCards({ ...s, dealt: {} }, [camp]);
    expect(cards).toContain(camp);
    expect(cards.some((c) => c.kind === RESCUE)).toBe(false);
  });

  it('you get it once, and a no is asked again only after a year', () => {
    const s = offered();
    const id = s.cards.find((c) => c.kind === RESCUE)!.id;
    const took = report(choose(s, id, 'half'));
    expect(rescuedAt(took)).toBe(s.quarter);
    expect(lendersCall(sunk(startNextQuarter(took), 8))).toBe(false);
    let no = startNextQuarter(report(choose(s, id, 'pass')));
    expect(lendersCall(sunk(no, 8))).toBe(false);
    while (no.quarter < s.quarter + 3) no = startNextQuarter(report(no));
    expect(lendersCall(sunk({ ...no, quarter: s.quarter + 4 }, 8))).toBe(true);
  });

  it('the board starts again with you, and every point it moves is explained', () => {
    const s = offered();
    const id = s.cards.find((c) => c.kind === RESCUE)!.id;
    const shaky = { ...s, board: { ...s.board!, confidence: 20, stage: 'warned' as const } };
    const b = report(choose(shaky, id, 'deep')).board!;
    expect(b.stage).toBe('fine');
    expect(b.confidence).toBe(FRESH_START);
    const e = b.log.at(-1)!;
    expect(e.lines.reduce((a, l) => a + l.points, 0)).toBe(e.to - e.from);
    expect(report(choose(shaky, id, 'pass')).board!.stage).not.toBe('fine');
  });

  it('a stock that has collapsed costs the board’s confidence more than one that trails', () => {
    const s = report(at(3, 8));
    const points = (k: number) => {
      const r = { ...s, board: { ...s.board!, confidence: 60, stage: 'fine' as const }, records: s.records.map((x) => ({ ...x, totalReturn: k })) };
      return boardMeets(r, []).log.at(-1)!.lines.find((l) => l.label === 'Your stock')!.points;
    };
    expect(points(-0.05)).toBeGreaterThanOrEqual(-3);
    expect(points(-0.3)).toBeLessThanOrEqual(-5);
  });
});

describe('the tax on a sale isn’t in free cash flow', () => {
  const before = at(3, 8);
  const sold = report(setExit(setPosture(before, 'consumer', 'exit'), 'consumer', { route: 'sell', use: 'debt', cut: false }));
  const r = sold.records.at(-1)!;
  const tax = r.income.gainTax ?? 0;

  it('on the scoreboard, and the board’s goal no longer moves for it', () => {
    expect(tax).toBeGreaterThan(50);
    expect(sold.kpis.at(-1)!.fcf).toBeCloseTo(r.cashFlow.cashFromOperations + r.cashFlow.capex + tax, 6);
    const g = sold.board!.goals.find((x) => x.id === 'cash');
    if (g?.before !== undefined) expect(Math.abs(g.aim - g.before)).toBeLessThan(tax);
  });

  it('an old save is put right once, goals included', () => {
    const old = JSON.parse(serialize(sold)) as Session;
    const q = old.records.length - 1;
    old.kpis[q]!.fcf -= tax;
    const goal = { id: 'cash' as const, aim: 500 - tax, pace: [125 - tax / 4, 250 - tax / 2, 375 - (3 * tax) / 4, 500 - tax], ask: 'agree' as const };
    old.board!.goals = [goal];
    const read = (json: string) => {
      const x = readSave(json, false);
      if (!x.ok) throw new Error(x.text);
      return x.session;
    };
    const once = read(JSON.stringify(old));
    const again = read(serialize(once));
    for (const x of [once, again]) {
      expect(x.kpis[q]!.fcf).toBeCloseTo(freeCash(x.records[q]!), 6);
      expect(x.board!.goals[0]!.aim).toBeCloseTo(500, 6);
      x.board!.goals[0]!.pace.forEach((p, i) => expect(p).toBeCloseTo(125 * (i + 1), 6));
    }
  });
});

describe('Investor Day only offers targets that mean something', () => {
  const day = at(3, 4);
  const debtOf = (turns: number): Session => ({ ...day, records: day.records.map((x) => ({ ...x, netDebtToEbitda: turns })) });

  it('no debt target when you have more cash than debt, and never less than none', () => {
    for (const turns of [-3.9, 0]) {
      const s = debtOf(turns);
      expect(dayMetrics(s)).not.toContain('leverage');
      expect(setDayPicks(s, [{ metric: 'leverage', level: 'stretch' }]).dayPicks).toEqual([]);
      expect(cfoPicks(s).dayPicks[0]!.metric).not.toBe('leverage');
    }
    const some = debtOf(0.4);
    expect(dayMetrics(some)).toContain('leverage');
    for (const l of DAY_LEVELS) expect(pickAt(some, 'leverage', l).aim).toBeGreaterThanOrEqual(0);
  });

  it('no cash target against next to no earnings', () => {
    const s: Session = { ...day, records: day.records.map((x) => ({ ...x, income: { ...x.income, adjustedEps: 0.0001 } })) };
    expect(Math.abs(metricsNow(s).fcf)).toBeGreaterThan(2.5);
    expect(dayMetrics(s)).not.toContain('fcf');
    expect(dayMetrics(day)).toContain('fcf');
  });
});
