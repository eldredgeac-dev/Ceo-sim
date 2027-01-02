/** Market cap, total return and the ranking: one set of numbers, whatever happens to the share count, and a career score that can't be bought with stock. */
import { describe, expect, it } from 'vitest';
import { careerGrowth, careerMoment, careerReturn, careerView, newCareer, stay, takeJob } from '../game/career';
import { chartData } from '../game/chart';
import { builtSince, capAt, capChange, capRows, capText, multiples, openingShares, ranking, rankLine, rivalCapAt, sharesAt, withShareHistory, yearStart } from '../game/investors';
import { setExit } from '../game/exits';
import { returnBridge } from '../game/review';
import { rivalTsr } from '../game/rivals';
import { askBoard } from '../game/authorization';
import { deserialize, newSession, report, serialize, setCapital, setPosture, startNextQuarter, tenureTsr, type Session } from '../game/session';
import type { QuarterRecord } from '../engine/types';

const on = (s: Session, quarters: number): Session => {
  let x = s;
  for (let q = 0; q < quarters; q++) x = report(x.phase === 'results' ? startNextQuarter(x) : x);
  return x;
};
const issue = () => {
  const s = newSession(3);
  return on(setCapital(s, { ...s.capital, equity: 800, sale: 'offering', buyback: 0 }), 5);
};
const buyback = () => {
  // A recession: the CFO asks for nothing, so you do.
  const s = askBoard(newSession(3), 1000);
  return on(setCapital(s, { ...s.capital, equity: 0, buyback: 900 }), 5);
};
const spin = () => {
  let s = startNextQuarter(on(newSession(3), 4));
  s = setExit(setPosture(s, 'consumer', 'exit'), 'consumer', { route: 'spin', cut: false, use: 'keep' });
  return on(s, 2);
};
const move = () => {
  for (let seed = 1; seed < 40; seed++) {
    let s = newCareer(seed);
    for (let q = 0; q < 16; q++) {
      s = report(s);
      const m = careerMoment(s);
      if (m?.offers.length) return { from: s, to: takeJob(s, m.offers[0]!.rivalId) };
      if (m && m.due && !m.board.renews) break;
      s = m ? stay(s) : startNextQuarter(s);
    }
  }
  throw new Error('nobody called');
};

/** Everything a screen can show about market cap and return, checked against everything else. */
function agree(s: Session) {
  const n = s.quarter;
  expect(sharesAt(s, n)).toBeCloseTo(s.state.sharesOutstanding, 6);
  expect(capAt(s)).toBeCloseTo(s.state.street.price * s.state.sharesOutstanding, 4);
  for (const r of s.rivals) {
    expect(r.shares).toHaveLength(r.prices.length);
    expect(rivalCapAt(r, n)).toBeCloseTo(r.state.street.price * r.state.sharesOutstanding, 4);
  }
  // The parts of the change add up, a quarter at a time and since the start, exactly and as shown.
  for (const from of [0, yearStart(n), Math.max(0, n - 1)]) {
    const c = capChange(s, from);
    expect(c.price + c.issued + c.bought + c.spun).toBeCloseTo(c.to - c.from, 4);
    expect(c.staff + c.sold + c.deals).toBeCloseTo(c.issued, 4);
    expect(c.issued).toBeGreaterThanOrEqual(-1e-6);
    const shown = capRows(s, from);
    expect(shown.rows.reduce((a, r) => a + r.value, 0)).toBe(shown.total);
    // A buyback is the cash that was spent on it.
    expect(-c.bought).toBeCloseTo(-s.records.slice(from).reduce((a, r) => a + r.cashFlow.buybacks, 0), 6);
  }
  // The ranking, the chart and the older return figures say the same.
  const t = tenureTsr(s);
  const all = ranking(s);
  const others = all.rows.filter((r) => !r.you);
  if (n) {
    expect(all.me.ret!).toBeCloseTo(t.player, 9);
    expect(multiples(s).total).toBeCloseTo((s.state.tsrUnits * s.state.street.price) / s.state.initialPrice, 9);
    expect(all.split!.price + all.split!.dividends + all.split!.spun).toBeCloseTo(all.split!.total, 9);
    expect(all.split!.total).toBeCloseTo(all.me.ret!, 3);
    if (s.career && !s.career.jobs.length) expect(careerReturn(s).you).toBeCloseTo(multiples(s).total, 9);
    const bridge = returnBridge(s);
    if (bridge) expect(bridge.at(-1)!.you).toBeCloseTo(100 * all.split!.total, 6);
  }
  expect(others).toHaveLength(s.rivals.length);
  for (const [span, range] of [['tenure', 'Tenure'], ['year', '1Y']] as const) {
    const rank = ranking(s, span);
    const places = [...rank.rows].sort((a, b) => b.cap - a.cap).map((r) => r.capPlace);
    expect(places).toEqual(places.map((_, i) => i + 1));
    const cap = chartData(s, '6M', 'cap').points.at(-1)!;
    expect(cap.price).toBeCloseTo(rank.me.cap, 4);
    s.rivals.forEach((r, k) => expect(cap.each[k]).toBeCloseTo(rank.rows.find((x) => x.id === r.id)!.cap, 4));
    if (!n || (span === 'year' && n % 4)) continue;
    const [ret, caps] = [chartData(s, range, 'return').points, chartData(s, range, 'cap').points];
    const yearly = (x: number) => (rank.yearly ? Math.pow(1 + x, 4 / n) - 1 : x);
    expect(yearly(ret.at(-1)!.price)).toBeCloseTo(rank.me.ret!, 9);
    expect(caps.at(-1)!.price / caps[0]!.price - 1).toBeCloseTo(rank.me.capChange, 9);
    s.rivals.forEach((r, k) => {
      const row = rank.rows.find((x) => x.id === r.id)!;
      expect(yearly(ret.at(-1)!.each[k]!)).toBeCloseTo(row.ret!, 9);
      expect(caps.at(-1)!.each[k]! / caps[0]!.each[k]! - 1).toBeCloseTo(row.capChange, 9);
    });
  }
  // Last quarter's place is what the table said then.
  if (n > 1) {
    const was = ranking(s).was;
    const mine = multiples(s, 0, n - 1).total;
    expect(was.ret).toBe(1 + s.rivals.filter((r) => rivalTsr(r, n - 1) > mine).length);
    expect(was.cap).toBe(1 + s.rivals.filter((r) => rivalCapAt(r, n - 1) > capAt(s, n - 1)).length);
  }
}

describe('market cap and total return', () => {
  it('writes every market cap the same way', () => {
    expect([18432, 18000, 9996, 999.6, 940.2].map(capText)).toEqual(['$18.4B', '$18.0B', '$10.0B', '$1.0B', '$940M']);
  });

  it('agrees on every screen on day one, after a quarter and after a year', () => {
    let s = newSession(6);
    agree(s);
    expect(ranking(s).was).toEqual({ cap: null, ret: null });
    for (let q = 0; q < 9; q++) agree((s = on(s, 1)));
    expect(rankLine(ranking(s))).toMatch(/^\d\w\w of 4 for what investors earned, \d\w\w of 4 for size$/);
  });

  it('agrees after a stock issue, and calls it stock sold', () => {
    const s = issue();
    agree(s);
    expect(capChange(s, 0, 4).sold).toBeGreaterThan(600);
  });

  it('agrees after a buyback, which is not added to the return', () => {
    const s = buyback();
    agree(s);
    expect(capChange(s).bought).toBeLessThan(-300);
    const byHand = s.records.reduce((a, r, i) => a * ((r.price + r.dividendPerShare) / (i ? s.records[i - 1]!.price : s.state.initialPrice)), 1);
    expect(multiples(s).total).toBeCloseTo(byHand, 9);
  });

  it('agrees after a spin-off, and doesn’t call it a loss', () => {
    const s = spin();
    const r = s.records[4]!;
    expect(r.spinValue).toBeGreaterThan(0);
    agree(s);
    const c = capChange(s, 4, 5);
    expect(c.spun).toBeCloseTo(-r.spinValue! * sharesAt(s, 4), 6);
    expect(multiples(s, 4, 5).built).toBeCloseTo(1 + r.priceReturn + r.spinValue! / s.records[3]!.price, 9);
    expect(ranking(s).split!.spun).toBeGreaterThan(0);
    // The line on the total return chart doesn't jump on the day the quarter ends.
    const days = chartData(s, '6M', 'return').points;
    const drop = r.spinValue! / s.records[3]!.price;
    for (let i = 1; i < days.length; i++) expect(Math.abs(days[i]!.price - days[i - 1]!.price)).toBeLessThan(0.2 + drop / 2);
  });

  it('starts again in a new job, with the old company among the rivals at its own size', () => {
    const { from, to } = move();
    agree(from);
    agree(to);
    expect(openingShares(to)).toBeCloseTo(to.state.sharesOutstanding, 9);
    const old = to.rivals.find((r) => r.id === from.career!.companyId)!;
    expect(rivalCapAt(old, 0)).toBeCloseTo(capAt(from), 6);
    agree(on(to, 5));
    expect(to.career!.jobs[0]!.built!.you).toBeCloseTo(builtSince(from).you, 9);
    expect(careerGrowth(to).you).toBeCloseTo(builtSince(from).you, 9);
  });

  it('fills in the rivals’ share counts in a game saved before they were kept', () => {
    const s = on(newSession(9), 5);
    const old = deserialize(serialize({ ...s, rivals: s.rivals.map(({ shares: _shares, ...r }) => r) }))!;
    expect(withShareHistory(old).rivals.map((r) => r.shares)).toEqual(s.rivals.map((r) => r.shares));
    expect(withShareHistory(s)).toBe(s);
    agree(withShareHistory(old));
  });
});

describe('the career score', () => {
  const base = () => on(newCareer(4), 6);
  const line = (s: Session, label: string) => careerView(s).lines.find((l) => l.label.startsWith(label))!.points;
  const edit = (s: Session, f: (r: QuarterRecord, i: number) => Partial<QuarterRecord>): Session => ({ ...s, records: s.records.map((r, i) => ({ ...r, ...f(r, i) })) });

  it('gives nothing for size, for issuing stock, or against buying it back', () => {
    const s = base();
    const score = careerView(s).score;
    const shares = (k: number) => {
      const x = edit(s, (r) => ({ sharesOutstanding: k * r.sharesOutstanding }));
      return { ...x, state: { ...x.state, sharesOutstanding: k * x.state.sharesOutstanding } };
    };
    expect(careerView(shares(10)).score).toBe(score);
    // Shares doubled or halved at a fair price: the company's size changes, the score doesn't.
    for (const k of [2, 0.5]) expect(careerView(edit(s, (r, i) => (i >= 3 ? { sharesOutstanding: k * r.sharesOutstanding } : {}))).score).toBe(score);
  });

  it('loses points when a deal paid in stock was too dear', () => {
    const s = on(newCareer(6), 6); // a career with points to lose
    const dear = edit(s, (r, i) => (i === 3 ? { priceReturn: r.priceReturn - 0.15, totalReturn: r.totalReturn - 0.15, sharesOutstanding: 1.4 * r.sharesOutstanding } : {}));
    expect(careerGrowth(dear).edge).toBeLessThan(careerGrowth(s).edge);
    expect(careerView(dear).score).toBeLessThan(careerView(s).score);
  });

  it('is not hurt by a spin-off', () => {
    const s = base();
    // The same quarter with a fifth of the company handed to holders: a lower price, the same money.
    const spun = edit(s, (r, i) => {
      if (i !== 3) return {};
      const v = 0.2 * s.records[2]!.price;
      return { spinValue: v, priceReturn: r.priceReturn - 0.2 };
    });
    expect(careerGrowth(spun).edge).toBeCloseTo(careerGrowth(s).edge, 9);
  });

  it('counts total return about four times as much as growth', () => {
    const s = on(newCareer(6), 6); // a career with points to lose
    const up = edit(s, (r) => ({ totalReturn: r.totalReturn + 0.01, priceReturn: r.priceReturn + 0.01 }));
    const [a, b] = [line(up, 'Total return') - line(s, 'Total return'), line(up, 'Market cap') - line(s, 'Market cap')];
    expect(a).toBeGreaterThan(2.5 * b);
    expect(b).toBeGreaterThan(0);
  });
});
