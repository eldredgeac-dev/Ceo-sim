/** Build 1B: the board authorizes buybacks, and the year's plan can change when cash does. */
import { describe, expect, it } from 'vitest';
import { STEP, cashGap, cashRead, flexLimit, isCapitalQuarter, premium, repayTarget, restOf, withFlex, type Flex } from '../game/allocation';
import { DEAR, PROMISE, announceMove, askBoard, authLeft, authText, likelyAnswer, planRoom, tightMove, tooTight, type BuybackAuth } from '../game/authorization';
import { recapTargets, replayFrom } from '../game/recap';
import { roundToSum } from '../game/bridges';
import { setExit } from '../game/exits';
import { closeQuarter, dayOne, deserialize, forecast, newSession, report, serialize, setCapital, setCheck, setPosture, startNextQuarter, type Session } from '../game/session';

const bought = (s: Session, from = 0) => s.records.slice(from).reduce((a, r) => a + r.buybackExecuted, 0);
/** The bar, the cash flow statement, the share count and the year's plan tell one story. */
function agree(s: Session) {
  const a = s.auth!;
  expect(a.used).toBeCloseTo(bought(s, a.since), 6);
  expect(a.used).toBeLessThanOrEqual(a.size + 1e-6);
  expect(-s.records.slice(a.since).reduce((t, r) => t + r.cashFlow.buybacks, 0)).toBeCloseTo(a.used, 6);
  const [r, was] = [s.records.at(-1)!, s.records.at(-2)];
  if (was) {
    const people = s.people.at(-1)!;
    expect(was.sharesOutstanding - r.buybackExecuted / was.price + people.sharesIssued + (r.sharesSold ?? 0)).toBeCloseTo(r.sharesOutstanding, 6);
  }
  if (s.quarter % 4) expect(s.capitalUsed.bought).toBeGreaterThanOrEqual(bought(s, s.quarter - (s.quarter % 4)) - 1e-6);
}
const next = (s: Session) => startNextQuarter(report(s));
const at = (s: Session, quarters: number) => {
  for (let q = 0; q < quarters; q++) s = next(s);
  return s;
};
const fresh = (s: Session, auth: Partial<BuybackAuth>): Session => ({ ...s, auth: { ...s.auth!, ...auth } });

describe('what the board says', () => {
  const s = newSession(1);
  it('says yes, less or no, with a reason, and the likely answer comes first', () => {
    const yes = askBoard(s, 1500);
    expect(likelyAnswer(s, 1500).read).toBe('yes');
    expect(yes.asks).toEqual([{ asked: 1500, granted: 1500, why: expect.any(String) }]);
    const less = askBoard(s, 9000);
    expect(likelyAnswer(s, 9000).read).toBe('less');
    expect(less.asks![0]!.granted).toBeGreaterThan(1500);
    expect(less.asks![0]!.granted).toBeLessThan(9000);
    const deep = { ...s, state: { ...s.state, balance: { ...s.state.balance, debt: 6500 } } };
    expect(likelyAnswer(deep, 1000)).toMatchObject({ read: 'no', why: expect.stringContaining('Debt') });
    expect(authLeft(askBoard(deep, 1000).auth)).toBe(0);
  });
  it('weighs its confidence in you, the price and how often you ask; what was likely is what happens', () => {
    const size = (x: Session) => askBoard(x, 9000).asks!.at(-1)!.granted;
    const base = size(s);
    expect(size({ ...s, board: { ...s.board!, confidence: 40 } })).toBeLessThan(base);
    expect(size(fresh(s, { asked: [0, 0] }))).toBeLessThan(base);
    expect(size(fresh(s, { paid: [{ quarter: 0, spent: 500, premium: 0.3 }] }))).toBeLessThan(base);
    const dear = { ...s, state: { ...s.state, street: { ...s.state.street, price: 1.4 * s.state.street.price } } };
    expect(premium(dear)).toBeGreaterThan(DEAR);
    expect(size(dear)).toBeLessThan(base);
    for (let seed = 1; seed <= 25; seed++) {
      const x = newSession(seed);
      for (const ask of [500, 1500, 3000, 5000]) {
        const read = likelyAnswer(x, ask).read;
        const { granted } = askBoard(x, ask).asks![0]!;
        if (read === 'yes') expect(granted).toBe(ask);
        if (read === 'no') expect(granted).toBe(0);
        if (read === 'less') expect(granted > 0 && granted < ask).toBe(true);
      }
    }
  });
  it('commits you to nothing, and lasts over the years until it is used', () => {
    let x = askBoard(s, 2000);
    x = setCapital(x, { ...x.capital, buyback: 0 });
    x = at(x, 4);
    expect(authText(x.auth!)).toBe('$0 used of $2B');
    // The CFO has no need to ask while there is enough left.
    expect(x.authCover).toBeUndefined();
    x = askBoard(x, 1000);
    expect(authLeft(x.auth)).toBe(2000 + x.asks![0]!.granted);
  });
});

describe('the yearly plan inside it', () => {
  it('fits what is authorized, and a plan left alone brings the CFO’s request with it', () => {
    const s = newSession(1);
    expect(authLeft(s.auth)).toBe(0);
    expect(setCapital(s, { ...s.capital, buyback: 9000 }).capital.buyback).toBe(planRoom(s));
    const a = next(s);
    expect(a.auth!.size).toBe(s.authCover!.granted);
    // No buybacks planned: nobody asks for anything.
    const none = next(setCapital(s, { ...s.capital, buyback: 0 }));
    expect(none.auth!.size).toBe(0);
    // A recession, no draft to buy: there is nothing to buy with until you ask.
    const bare = newSession(3);
    expect(planRoom(bare)).toBe(0);
    expect(setCapital(bare, { ...bare.capital, buyback: 500 }).capital.buyback).toBe(0);
    expect(setCapital(askBoard(bare, 500), { ...bare.capital, buyback: 500 }).capital.buyback).toBe(500);
  });
});

describe('changing it during the year', () => {
  const start = at(askBoard(newSession(1), 2500), 1);
  const rich = (s: Session, x: number): Session => ({ ...s, state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + x, totalAssets: s.state.balance.totalAssets + x, retainedEarnings: s.state.balance.retainedEarnings + x, totalEquity: s.state.balance.totalEquity + x } } });
  const flex = (s: Session, f: Flex) => setCheck(s, { buyback: 'plan', flex: f });

  it('compares the cash with the plan, and counts what has no use yet', () => {
    const c = cashRead(start);
    expect(c.plan).not.toBeNull();
    expect(c.gap).toBeCloseTo(c.now - c.plan!, 9);
    expect(cashRead(rich(start, 600)).free).toBeGreaterThanOrEqual(c.free + 500);
    expect(cashGap(newSession(1)).plan).toBeNull();
  });
  it('puts extra into buybacks past the Q1 target, up to the authorization and no further', () => {
    const s = rich(start, 600);
    const more = withFlex(flex(s, { to: 'buyback', amount: 400 }));
    expect(more.capital.buyback).toBe(s.capital.buyback + 400);
    let x = flex(s, { to: 'buyback', amount: 400 });
    for (let q = 0; q < 3; q++) x = report(q ? startNextQuarter(x) : x);
    expect(bought(x)).toBeCloseTo(s.capital.buyback + 400, 0);
    agree(x);
    const wild = withFlex(flex(s, { to: 'buyback', amount: 1e6 }));
    expect(restOf(wild).buyback).toBeLessThanOrEqual(authLeft(s.auth) + 1e-6);
  });
  it('moves money to debt, plants and deals, and cuts back; leaving it alone runs the plan', () => {
    const s = rich(start, 600);
    const plan = report(s).records.at(-1)!;
    const debt = report(flex(s, { to: 'debt', amount: 300 })).records.at(-1)!;
    expect(debt.balance.debt).toBeCloseTo(plan.balance.debt - 100, 6);
    expect(report(flex(s, { to: 'capex', amount: 150 })).records.at(-1)!.cashFlow.capex).toBeLessThan(plan.cashFlow.capex - 40);
    expect(withFlex(flex(s, { to: 'deals', amount: 200 })).capital.deals).toBe(200);
    const cut = report(flex(s, { to: 'buyback', amount: -300 })).records.at(-1)!;
    expect(cut.buybackExecuted).toBeCloseTo(plan.buybackExecuted - 100, 6);
    for (const to of ['buyback', 'debt', 'capex', 'deals'] as const) {
      const x = withFlex(flex(s, { to, amount: -1e6 }));
      expect(x.capital.buyback).toBeGreaterThanOrEqual(s.capitalUsed.bought - 1e-6);
      expect(repayTarget(x.capital)).toBeGreaterThanOrEqual(0);
      expect(x.capital.capex).toBeGreaterThanOrEqual(0.8 - 1e-9);
      expect(x.capital.deals).toBe(0);
    }
    expect(report(setCheck(s, { buyback: 'plan', kept: true })).state.street.price).toBe(report(s).state.street.price);
    expect(report(s).history.at(-1)!.cash).toBeUndefined();
  });
  it('is not part of a first quarter, which sets the plan itself', () => {
    expect(setCheck(newSession(1), { buyback: 'plan', flex: { to: 'debt', amount: 100 } }).capitalCheck.flex).toBeUndefined();
  });
});

describe('what investors make of it', () => {
  it('a new one gets a small reaction, none when the stock is dear', () => {
    expect(announceMove(2000, 18000, 0)).toBeGreaterThan(0.004);
    expect(announceMove(9000, 18000, 0)).toBeLessThanOrEqual(0.008);
    expect(announceMove(2000, 18000, 0.3)).toBe(0);
  });
  it('announcing a big one and barely using it costs a little credibility, once', () => {
    let s = askBoard(newSession(1), 2000);
    for (let q = 0; q < 7; q++) {
      if (isCapitalQuarter(s.quarter)) s = setCapital(s, { ...s.capital, buyback: 0 });
      s = next(s);
    }
    const hits = s.history.flatMap((h) => (h.trust ?? []).filter((t) => t.name.includes('barely used')).map((t) => [h.quarter, t.v]));
    expect(hits).toEqual([[PROMISE.quarters, PROMISE.credibility]]);
  });
  it('buying with too much debt or too little cash is marked down', () => {
    const s = newSession(1);
    expect(tooTight(s, 200)).toBeNull();
    expect(tooTight({ ...s, state: { ...s.state, balance: { ...s.state.balance, debt: 5500 } } }, 200)).toBe('debt');
    expect(tooTight({ ...s, state: { ...s.state, balance: { ...s.state.balance, cash: 200 } } }, 200)).toBe('cash');
    expect(tightMove(200, 18000)).toBeLessThan(-0.01);
  });
});

describe('the bar, the cash flow and the share count agree', () => {
  it('through whole games of asking, flexing, exits and cards, which replay exactly', () => {
    let flexed = 0;
    for (const seed of [2, 5, 8, 11]) {
      let s = newSession(seed);
      while (s.phase !== 'ended') {
        if (s.quarter % 5 === 0) s = askBoard(s, 1000);
        if (isCapitalQuarter(s.quarter)) s = setCapital(s, { ...s.capital, buyback: s.capital.buyback + 200 });
        else {
          const to = (['buyback', 'debt', 'capex', 'deals'] as const)[(s.quarter + seed) % 4]!;
          const amount = Math.min(cashRead(s).free, flexLimit(s, to).add, 300);
          if (amount >= STEP) {
            s = setCheck(s, { buyback: 'plan', flex: { to, amount } });
            flexed++;
          }
        }
        s = report({ ...s, cards: s.cards.map((c, i) => ({ ...c, choice: c.camp ? 'settle' : i ? c.choice : null })) });
        agree(s);
        s = startNextQuarter(s);
      }
      const again = replayFrom(dayOne(s), s.history, s.quarter);
      expect(again.state.street.price).toBe(s.state.street.price);
      expect(again.auth!.used).toBe(s.auth!.used);
      expect(again.auth!.size).toBe(s.auth!.size);
      expect(deserialize(serialize(s))!.auth).toEqual(s.auth);
    }
    expect(flexed).toBeGreaterThan(8);
  });
  it('a request and a change are measured among your decisions', () => {
    let s = next(askBoard(newSession(1), 2000));
    s = report(setCheck(s, { buyback: 'plan', flex: { to: 'buyback', amount: -200 } }));
    const titles = recapTargets(s).map((t) => t.title);
    expect(titles).toContain('Board authorization: $2B of buybacks');
    expect(titles).toContain('Capital check: cut $200M from buybacks');
  });
});

describe('a game saved before the board had to authorize it', () => {
  /** The same game played by the old rules: no authorization anywhere. */
  const old = (seed: number, quarters: number, results: boolean): Session => {
    const strip = ({ auth: _a, asks: _b, authCover: _c, cashPlan: _d, ...s }: Session) => s as Session;
    let s = strip(newSession(seed));
    for (let q = 0; q < quarters; q++) {
      s = strip(closeQuarter(s));
      if (q < quarters - 1 || !results) s = startNextQuarter(s);
    }
    return s;
  };
  it('opens with this year’s plan approved, agrees everywhere, and its past replays exactly', () => {
    for (const [seed, quarters, results] of [[1, 2, false], [1, 4, false], [1, 4, true], [2, 6, true], [4, 3, false]] as const) {
      const was = old(seed, quarters, results);
      expect(was.history[0]!.asks).toBeUndefined();
      let s = deserialize(serialize(was))!;
      expect(s.capital.buyback - s.capitalUsed.bought).toBeCloseTo(was.capital.buyback - was.capitalUsed.bought, 6);
      for (let q = 0; q < 6; q++) {
        s = report(s.phase === 'results' ? startNextQuarter(s) : s);
        agree(s);
      }
      expect(replayFrom(dayOne(s), s.history, s.quarter).state.street.price).toBe(s.state.street.price);
    }
  });
});

describe('a forecast after selling most of the company', () => {
  it('never plans to buy back all the stock with the money', () => {
    const s = at(newSession(4), 8);
    const rich = { ...s, state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + 12_000 } } };
    const rows: number[] = [];
    forecast(rich, rich.cards, { each: (r) => rows.push(r.sharesOutstanding) });
    expect(rows.every(Number.isFinite)).toBe(true);
    expect(Math.min(...rows)).toBeGreaterThan(0.4 * s.state.sharesOutstanding);
  });

  it('and a missing number can’t freeze the game', () => {
    expect(roundToSum([NaN, 0.31], NaN, 0.1)).toEqual([0, expect.closeTo(0.3)]);
    expect(roundToSum([], 1, 0.1)).toEqual([]);
  });
});

describe('selling a business to buy back stock', () => {
  it('comes with the board’s approval, and never takes more than half the company', () => {
    const s = at(newSession(7), 8);
    for (const u of s.state.units) {
      const done = report(setExit(setPosture(s, u.id, 'exit'), u.id, { route: 'sell', cut: true, use: 'buyback' }));
      const r = done.records.at(-1)!;
      expect(r.buybackExecuted).toBeGreaterThan(s.auth!.size);
      expect(r.sharesOutstanding).toBeGreaterThan(0.4 * s.state.sharesOutstanding);
      expect(authLeft(done.auth)).toBeGreaterThanOrEqual(0);
      agree(done);
    }
  });
});
