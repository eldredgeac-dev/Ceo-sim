import { atCraft } from '../game/skills';
import { describe, expect, it } from 'vitest';
import { buyAll, deliberate, leaveUnit, type Player } from '../bots/players';
import { unitBook } from '../engine/portfolio';
import { splitPrice } from '../engine/attribution';
import { playTo } from './play';
import { replay } from '../game/recap';
import { epsOf, withLedger } from '../game/ledger';
import { STREET, closeQuarter, deserialize, newSession, serialize, setPosture, startNextQuarter, type Session } from '../game/session';
import { DAY_METRICS, emptyDayBook, restateDay } from '../game/investorday';
import { cashForDeal, cfoPick, dealCalendar, dealOrder, debtPart, diligence, fitPick, marketCap, offerFor, priceOf, setDealPick, voteOdds, writeDown, type DealPick, type DealSize } from '../game/mna';
import { CUT_SHARE, exitBlocked, exitTerms, setExit } from '../game/exits';

/** Autopilot to a quarter's briefing. */
function at(seed: number, q: number): Session {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(closeQuarter(s));
  return s;
}
/** The first briefing with an offer of a size, over some seeds. */
function offered(size: DealSize, n: number): Session[] {
  const out: Session[] = [];
  for (let seed = 1; out.length < n; seed++) {
    const q = dealCalendar(seed).findIndex((x) => x === size);
    if (q > 0 && q < 13) out.push(at(seed, q));
  }
  return out;
}
const rated = (s: Session, competence: number): Session => {
  const seats = { ...s.team.seats };
  for (const r of ['cfo', 'gc'] as const) seats[r] = atCraft(seats[r], competence);
  return { ...s, team: { ...s.team, seats } };
};
const pay = (p: Partial<DealPick>): DealPick => ({ bid: 'ask', cash: 0, stock: 0, earnout: 0, ...p });
const win = (s: Session, p: DealPick) => closeQuarter(setDealPick({ ...s, offer: { ...s.offer!, bidRoll: 0, voteRoll: 0 } }, p));
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const balances = (s: Session) => {
  for (const r of s.records) expect(Math.abs(r.balance.totalAssets - r.balance.totalLiabilities - r.balance.totalEquity)).toBeLessThan(0.01);
};

describe('companies for sale', () => {
  it('tuck-ins come 1 to 3 times a year, mid-size now and then, a transformational one is rare', () => {
    const cals = Array.from({ length: 400 }, (_, i) => dealCalendar(i + 1));
    const count = (c: (DealSize | null)[], z: DealSize) => c.filter((x) => x === z).length;
    for (const c of cals)
      for (let y = 1; y < 4; y++) {
        const n = count(c.slice(4 * y, 4 * y + 4), 'tuckIn');
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(3);
      }
    const mid = mean(cals.map((c) => count(c, 'midSize'))) / 5;
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.7);
    const big = cals.filter((c) => count(c, 'transform')).length / cals.length;
    expect(big).toBeGreaterThan(0.15);
    expect(big).toBeLessThan(0.5);
    expect(Math.max(...cals.map((c) => count(c, 'transform')))).toBe(1);
  });

  it('each size is the share of your market value it claims to be', () => {
    const bounds = { tuckIn: [0, 0.02], midSize: [0.02, 0.15], transform: [0.13, 0.4] } as const;
    for (const z of ['tuckIn', 'midSize', 'transform'] as const)
      for (const s of offered(z, 5)) {
        const x = s.offer!.ask / marketCap(s);
        expect(x).toBeGreaterThan(bounds[z][0]);
        expect(x).toBeLessThan(bounds[z][1]);
      }
  });

  it('a stronger CFO and General Counsel give a narrower range, closer to the truth', () => {
    const wide = (c: number) => mean(offered('midSize', 12).map((s) => { const w = diligence(rated(s, c), s.offer!).worth; return (w[1] - w[0]) / s.offer!.ask; }));
    expect(wide(90)).toBeLessThan(0.6 * wide(35));
  });
});

describe('paying for a deal', () => {
  const [s] = offered('midSize', 1) as [Session];
  it('the four ways to pay always add up to the price, inside the limits', () => {
    for (const x of [...offered('tuckIn', 4), ...offered('midSize', 4), ...offered('transform', 3)])
      for (const p of [pay({ cash: 1 }), pay({ stock: 1 }), pay({ earnout: 1 }), pay({}), cfoPick(x, x.offer!)]) {
        const f = fitPick(x, x.offer!, p);
        const o = dealOrder(x, x.offer!, f);
        expect(f.cash + f.stock + f.earnout + debtPart(f)).toBeCloseTo(1, 6);
        expect(o.cash + o.debt + o.stock + f.earnout * priceOf(x.offer!, 'ask')).toBeCloseTo(priceOf(x.offer!, 'ask'), 4);
        expect(o.cash).toBeLessThanOrEqual(cashForDeal(x) + 1e-6);
        if (x.offer!.size !== 'tuckIn') expect(f.earnout).toBe(0);
      }
  });

  it('the Street prices the payment apart from the business: stock costs you, cash does not', () => {
    const fin = (p: DealPick) => mean(offered('midSize', 6).map((x) => splitPrice(win(x, p).records.at(-1)!, STREET).causes.financing));
    expect(fin(pay({ cash: 1 }))).toBeGreaterThan(-0.002);
    const stock = fin(pay({ stock: 1 }));
    expect(stock).toBeLessThan(-0.01);
    expect(stock).toBeGreaterThan(-0.045);
    expect(splitPrice(closeQuarter(s).records.at(-1)!, STREET).causes.financing).toBe(0);
  });

  it('only a transformational deal goes to a vote', () => {
    expect(voteOdds(s, s.offer!, pay({}))).toBeNull();
    const [big] = offered('transform', 1) as [Session];
    expect(voteOdds(big, big.offer!, pay({}))).toBeGreaterThan(0);
  });

  it('a lost bid buys nothing and costs a little', () => {
    const lost = closeQuarter(setDealPick({ ...s, offer: { ...s.offer!, bidRoll: 0.999 } }, pay({ bid: 'low' })));
    expect(lost.history.at(-1)!.dealOutcome).toBe('lost');
    expect(lost.deals.filter((d) => d.whole)).toHaveLength(0);
  });
});

describe('after a deal', () => {
  const games = offered('midSize', 6);
  const s = games[0]!;
  const run = (truth: { synergy: number; gap: number; hidden: number }, from = s) => {
    let x = win({ ...from, offer: { ...from.offer!, truth } }, pay({}));
    for (let i = 0; i < 6; i++) x = closeQuarter(startNextQuarter(x));
    return x;
  };
  it('overpaying ends in a goodwill write-down; a fair price does not', () => {
    const o = s.offer!;
    const bad = run({ synergy: 0, gap: -0.3 * o.revenue * o.margin, hidden: 0.15 * o.ask });
    const good = run({ synergy: 0.12 * o.revenue, gap: 0, hidden: 0 });
    const off = (x: Session) => x.records.slice(s.quarter).reduce((a, r) => a + r.income.impairment, 0);
    expect(off(bad)).toBeGreaterThan(0.1 * o.ask);
    expect(off(good)).toBe(0);
    expect(writeDown(good, s.quarter)).toBe(0);
    balances(bad);
    // Over several games: in any one, a lucky beat along the way can hide the cost in trust.
    const trust = (f: (o: NonNullable<Session['offer']>) => Parameters<typeof run>[0]) => mean(games.map((g) => run(f(g.offer!), g).state.street.credibility));
    const [low, high] = [trust((x) => ({ synergy: 0, gap: -0.3 * x.revenue * x.margin, hidden: 0.15 * x.ask })), trust((x) => ({ synergy: 0.12 * x.revenue, gap: 0, hidden: 0 }))];
    expect(low).toBeLessThan(high);
  });

  it('Investor Day targets are restated for what was bought or sold, but not the debt target', () => {
    const x = at(3, 6);
    const start = Object.fromEntries(DAY_METRICS.map((m) => [m, 1])) as Record<(typeof DAY_METRICS)[number], number>;
    const targets = DAY_METRICS.map((metric) => ({ metric, level: 'base' as const, aim: 1, goal: 1, turns: 0.1 }));
    const book = { ...emptyDayBook(), now: { quarter: 4, due: 15, stake: 1, start, targets } };
    const after = { ...x.state, trailing: x.state.trailing.map((t) => ({ ...t, revenue: 1.2 * t.revenue })) };
    const r = restateDay(book, x.state, after, 6).now!.targets;
    expect(r.find((t) => t.metric === 'revenue')!.goal).toBeCloseTo(1.2, 6);
    expect(r.find((t) => t.metric === 'leverage')!.goal).toBe(1);
  });
});

describe('leaving a unit', () => {
  const base = at(5, 4);
  const leave = (route: 'sell' | 'spin' | 'ipo', cut = true) => closeQuarter(setExit(setPosture(base, 'consumer', 'exit'), 'consumer', { route, cut, use: 'keep' }));
  it('selling brings cash inside the CFO’s range, taxed on the gain', () => {
    const r = leave('sell').records.at(-1)!;
    const t = exitTerms(base, 'consumer');
    expect(r.cashFlow.divestitures).toBeGreaterThan(0.9 * t.price[0]);
    expect(r.cashFlow.divestitures).toBeLessThan(1.1 * t.price[1]);
    expect(leave('sell').state.units.find((u) => u.id === 'consumer')!.gone).toBe('sold');
  });
  it('a spin-off brings no cash and hands holders stock; a listing keeps the unit', () => {
    const spin = leave('spin');
    expect(spin.records.at(-1)!.cashFlow.divestitures ?? 0).toBe(0);
    expect(spin.records.at(-1)!.spinValue).toBeGreaterThan(1);
    const ipo = leave('ipo');
    expect(ipo.state.units.find((u) => u.id === 'consumer')!.gone).toBeUndefined();
    expect(ipo.state.minority).toEqual({ unitId: 'consumer', share: 0.2 });
  });
  it('overhead stays behind unless you cut it', () => {
    expect(leave('sell').state.stranded! / leave('sell', false).state.stranded!).toBeCloseTo(1 - CUT_SHARE, 6);
  });
  it('goodwill bought into one unit stays with it when another is sold', () => {
    const [s] = offered('midSize', 1) as [Session];
    const deal = win(s, pay({})).state;
    const other = deal.units.find((u) => u.id !== s.offer!.unitId)!.id;
    const before = unitBook(s.state, other).goodwill;
    expect(unitBook(deal, s.offer!.unitId).goodwill).toBeGreaterThan(0.4 * s.offer!.ask);
    expect(unitBook(deal, other).goodwill).toBeLessThan(1.05 * before);
    expect(deal.units.reduce((a, u) => a + unitBook(deal, u.id).goodwill, 0)).toBeCloseTo(deal.balance.goodwill, 4);
  });
  it('Exit with no way out chosen keeps the unit, and the last one can never leave', () => {
    const idle = closeQuarter(setPosture(base, 'consumer', 'exit'));
    expect(idle.state.units.every((u) => !u.gone)).toBe(true);
    const two = { ...base, state: { ...base.state, units: base.state.units.map((u, i) => (i ? { ...u, gone: 'sold' as const, volume: 0, quarterlyRevenue: 0 } : u)) } };
    expect(exitBlocked(two, two.state.units[0]!.id, 'sell')).not.toBeNull();
  });
});

describe('whole games with deals and exits', () => {
  const players: [string, Partial<Player>][] = [
    ['every company, on the CFO’s mix', { deal: buyAll('ask') }],
    ['every company, for stock', { deal: buyAll('top', true) }],
    ...(['sell', 'spin', 'ipo'] as const).flatMap((r): [string, Partial<Player>][] => [
      [`Consumer, ${r}`, { exits: leaveUnit(() => 'consumer', r, r !== 'spin') }],
      [`Industrial, ${r}, with deals`, { exits: leaveUnit(() => 'industrial', r, true, 8), deal: buyAll('ask') }],
    ]),
  ];
  it.each(players)('%s: the books balance, the replay matches, and the save loads', (_n, p) => {
    for (const seed of [11, 12]) {
      let end: Session | undefined;
      const all = playTo(seed, { ...deliberate(), ...p });
      end = all.at(-1)!;
      balances(end);
      if (p.deal) expect(end.deals.some((d) => d.whole)).toBe(true);
      if (p.exits) expect(end.history.some((h) => h.exits)).toBe(true);
      for (const r of end.records) expect(Number.isFinite(r.price) && r.price > 0).toBe(true);
      expect(replay(seed, end.history).state.street.price).toBeCloseTo(end.state.street.price, 6);
      const l = withLedger({ ...end, phase: 'results' });
      // Choices are measured in adjusted EPS: a sale's one-time gain or loss never leaks in.
      l.ledger!.choices.forEach((c, q) => expect(epsOf(c)).toBeCloseTo(end!.records[q]!.point.adjustedEps - l.ledger!.world[q]!.adjustedEps - epsOf(l.ledger!.luck[q]!), 6));
      expect(deserialize(serialize(end))).not.toBeNull();
    }
  });
  it('an offer survives a replay that takes an earlier deal back', () => {
    const end = playTo(11, { ...deliberate(), deal: buyAll('top') }).at(-1)!;
    const first = end.history.find((h) => h.dealOutcome === 'won')!;
    const cf = replay(11, end.history, end.history.length, { dealQuarter: first.quarter });
    expect(cf.deals.filter((d) => d.whole)).toHaveLength(end.deals.filter((d) => d.whole).length - 1);
    expect(offerFor(at(11, 0))).toBeUndefined();
  });
});
