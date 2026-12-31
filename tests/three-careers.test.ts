/** Bugs found by playing three ten-year careers through the screens: words that didn't fit losses, and labels that blamed the wrong thing. */
import { beforeAll, describe, expect, it } from 'vitest';
import { deliberate, upgradeTeam } from '../bots/players';
import { probationText } from '../game/board';
import { WHY_STOCK } from '../game/campaign';
import { coverSlide, salesSlide, cashSlide, outlookSlide } from '../game/deck';
import { priceView } from '../game/explain';
import { cardView } from '../game/cards';
import { an, debtMultiple, multiple } from '../game/format';
import { stockCause } from '../game/recap';
import { peerView } from '../game/peers';
import { withLedger } from '../game/ledger';
import type { Session } from '../game/session';
import { headcountNow } from '../game/workforce';
import { playTo } from './play';

let games: Session[] = [];
beforeAll(() => {
  games = playTo(101, deliberate({ team: upgradeTeam }), withLedger, 12);
}, 120_000);

const at = () => structuredClone(games[7]!);
/** The latest quarter's EPS, and the same quarter a year before. */
const withEps = (now: number, ago: number): Session => {
  const s = at();
  s.records.at(-1)!.point.adjustedEps = now;
  s.records.at(-5)!.point.adjustedEps = ago;
  return s;
};

describe('words that fit a loss', () => {
  it('a probation target below zero is a limit on the loss', () => {
    const p = { from: 6, until: 7 };
    expect(probationText({ ...p, id: 'eps', aim: -0.15 } as never)).toBe('Lose no more than $0.15 a share across Q3 and Q4');
    expect(probationText({ ...p, id: 'eps', aim: 0.4 } as never)).toBe('Earn at least $0.40 a share across Q3 and Q4');
    expect(probationText({ ...p, id: 'margin', aim: -0.02 } as never)).toBe('Keep the operating loss under 2.0% of sales across Q3 and Q4');
    expect(probationText({ ...p, id: 'cash', aim: -80 } as never)).toBe('Spend no more than $80M beyond what the business brings in across Q3 and Q4');
  });

  it('the cover never says earnings fell by more than all of them', () => {
    expect(coverSlide(withEps(-0.17, 0.24)).headline).toMatch(/^Lost \$0\.17 a share, against a profit of \$0\.24 a year ago/);
    expect(coverSlide(withEps(-0.1, -0.3)).headline).toMatch(/^The loss narrowed to \$0\.10 a share/);
    expect(coverSlide(withEps(-0.3, -0.1)).headline).toMatch(/^The loss widened to \$0\.30 a share/);
    expect(coverSlide(withEps(0.1, -0.3)).headline).toMatch(/^Back in profit at \$0\.10 a share/);
    expect(coverSlide(withEps(0.6, 0.5)).headline).toMatch(/^Earnings rose 20%/);
  });

  it('with next to no earnings there is no P/E split to explain', () => {
    const s = at();
    expect(priceView(s).noPe).toBe(false);
    Object.assign(s.records.at(-1)!, { ttmEps: -0.17, ttmEpsBefore: 0.31 });
    const v = priceView(s);
    expect(v.noPe).toBe(true);
    expect(v.story).toBe('The last four quarters came to −$0.17 a share, down from $0.31. With next to no earnings, there is no P/E, so the move can’t be split between the two.');
    expect(v.eps.pts + v.pe.pts).toBeCloseTo(v.ret, 6);
  });

  it('more cash than debt is not a negative multiple', () => {
    expect([debtMultiple(-16.2), debtMultiple(-0.04), debtMultiple(1.3), multiple(-0.6)]).toEqual(['Net cash', '0.0x', '1.3x', '−0.6x']);
    const s = at();
    const r = s.records.at(-1)!;
    r.balance.cash = r.balance.debt + 500;
    r.netDebtToEbitda = -16.2;
    const m = cashSlide(s).metrics;
    expect(m.find((x) => x.id === 'leverage')).toMatchObject({ now: 'None', change: '', than: 'more cash than debt' });
    expect(m.find((x) => x.id === 'debt')).toMatchObject({ label: 'Net cash', now: '$500M' });
  });

  it('the guide track lists a losing quarter', () => {
    const s = at();
    s.guide = { ...(s.guide ?? { from: 4, moves: [] }), eps: 0.65 } as Session['guide'];
    s.records.at(-1)!.point.adjustedEps = -0.19;
    const g = outlookSlide(s).guide!;
    expect(g.quarters.map((q) => q.lost)).toEqual([false, false, false, true]);
    expect(g.done).toBe(true);
  });
});

describe('the right thing named', () => {
  it('a deal in both runs isn’t why a choice moved the stock', () => {
    const [actual, cf] = [at(), at()];
    const [b, a] = [actual.records.at(-1)!, cf.records.at(-1)!];
    // Both closed the same deal; the choice itself only earned more.
    b.portfolio = [{ cause: 'deal', valuation: { ...b.valuationBefore } }] as typeof b.portfolio;
    a.portfolio = structuredClone(b.portfolio);
    b.valuation = { ...b.valuation, ttmEbitda: 1.05 * b.valuation.ttmEbitda, lastQuarterEbitda: 1.05 * b.valuation.lastQuarterEbitda };
    b.price = 1.06 * a.price;
    actual.state.street.price = b.price;
    const why = stockCause(actual, cf);
    expect(why).toBeDefined();
    expect(why!.cause).not.toBe('deal');
  });

  it('holders name the whole gap to rivals, as the other screens do', () => {
    expect(WHY_STOCK(true, -0.383)).toBe('Your stock trails rivals by 38 points a year');
  });

  it('a card’s name is quoted inside a headline', () => {
    for (const s of games) expect(coverSlide(s).headline).not.toMatch(/ by [^“]*: /);
  });

  it('prices that didn’t move have no causes under them', () => {
    for (const s of games) for (const b of salesSlide(s).bars) if (b.id === 'price' && b.value === 0) expect(b.notes).toEqual([]);
  });

  it('EPS growth against rivals is the growth between the two figures on the cover', () => {
    const v = peerView(withEps(1.104, 0.896))!;
    expect(v.rows.find((r) => r.id === 'eps')!.you).toBe('+22.2%');
  });

  it('an R&D level above today’s is a raise in the button and in the note', () => {
    const s = at();
    s.policy.rd.industrial = 0.64;
    const o = cardView(s, { id: 'x', kind: 'rdBudget', unitId: 'industrial', choice: null } as never).options[0]!;
    expect(o.action).toBe('Raise R&D to 20% below baseline');
    expect(o.note).toMatch(/^Costs EPS now/);
  });

  it('headcount is the last reported one, as on the scoreboard', () => {
    const s = games[7]!;
    expect(headcountNow(s)).toBe(s.people.at(-1)!.headcount);
  });

  it('an industrial, a consumer', () => {
    expect(['industrial', 'Electronics', 'consumer'].map(an)).toEqual(['an', 'an', 'a']);
  });
});
