import { presidentPosture } from '../game/presidents';
import { describe, expect, it } from 'vitest';
import { EPS_BAR_KIND, epsBridge, epsQuality, revenueBridge } from '../engine/bridge';
import { explainMove } from '../engine/attribution';
import { evMultiple, sumOfParts } from '../engine/street';
import { playQuarter } from '../engine/sim';
import type { PeriodPoint } from '../engine/types';
import { zeroShocks } from '../engine/macro';
import { breathe } from './breathe';
import { deliberate, playGame, POSTURE_RULES, dominantOf, headToHead } from '../bots/players';
import { playAll } from './play';
import { PERIODS, bridgeEnds, epsView, revenueView, roundToSum } from '../game/bridges';
import { POSTURES, buAdvice, buStats, isReviewQuarter, postureFit, posturesOf, stageOf, type Posture } from '../game/bu';
import { analystQuestions, defaultCall, lowQuality } from '../game/call';
import { cardView } from '../game/cards';
import { peRows } from '../game/explain';
import { recap, recapTargets, replay } from '../game/recap';
import { isCapitalQuarter } from '../game/allocation';
import {
  COMPANY,
  ENGINE,
  STREET,
  autopilotDecisions,
  choose,
  closeQuarter,
  defaultPolicy,
  deserialize,
  finishCall,
  newSession,
  openCall,
  serialize,
  setAutoStrategy,
  setOrders,
  setCapital, setPosture,
  startNextQuarter,
  type Session,
} from '../game/session';

const every = (p: Posture) => Object.fromEntries(COMPANY.units.map((u) => [u.id, p]));

/** Play a tenure with cards on a fixed rule, so buybacks, deals, charges and tax moves all turn up. */
function play(seed: number, quarters: number, opts: { pick?: number; postures?: (s: Session) => Record<string, Posture>; deal?: boolean; keepCash?: boolean; noPresidents?: boolean; noBoard?: boolean } = {}): Session {
  let s = setAutoStrategy(newSession(seed), false);
  if (opts.deal) s = setOrders(s, { start: [{ defId: 'boltOn', unitId: 'consumer' }], scale: [], kill: [] });
  for (;;) {
    if (opts.noBoard) s = { ...s, board: undefined };
    if (opts.noPresidents) s = { ...s, team: { ...s.team, presidents: {} } };
    if (opts.keepCash && isCapitalQuarter(s.quarter)) s = setCapital(s, { ...s.capital, buyback: 0, debt: 0 });
    if (isReviewQuarter(s.quarter) && opts.postures) for (const [id, p] of Object.entries(opts.postures(s))) s = setPosture(s, id, p);
    for (const c of s.cards) {
      const v = cardView(s, c).options;
      s = choose(s, c.id, opts.pick === undefined ? 'pass' : v[Math.min(opts.pick, v.length - 1)]!.id);
    }
    s = closeQuarter(s);
    if (s.quarter >= quarters) return s;
    s = startNextQuarter(s);
  }
}

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe('EPS bridge', () => {
  const games = Array.from({ length: 12 }, (_, i) => play(300 + i, 20, { pick: i % 3, deal: i % 2 === 0 }));

  it('the bars add up exactly to the change, for every pair of quarters', () => {
    for (const s of games) {
      const points = [...s.before, ...s.records.map((r) => r.point)];
      for (let a = 0; a < points.length; a += 3)
        for (let b = a + 1; b < points.length; b++) {
          const x = epsBridge(points[a]!, points[b]!);
          expect(sum(x.bars.map((y) => y.value))).toBeCloseTo(x.to - x.from, 10);
          expect(x.buybacks + x.dilution).toBeCloseTo(x.bars.find((y) => y.id === 'shares')!.value, 9);
        }
    }
  });

  it('starts and ends at the EPS actually reported', () => {
    const s = games[0]!;
    for (const r of s.records) {
      expect(r.point.eps).toBeCloseTo(r.income.eps, 10);
      expect(r.point.revenue).toBeCloseTo(r.income.revenue, 8);
    }
    const y = bridgeEnds(s, 'year');
    expect(y.from).toBe(s.records.at(-5)!.point);
    expect(bridgeEnds(s, 'quarter').from).toBe(s.records.at(-2)!.point);
    expect(bridgeEnds(s, 'tenure').from).toBe(s.before.at(-1));
  });

  it('the games cover deals, buybacks, dilution, charges and tax', () => {
    const seen = new Set<string>();
    for (const s of games) for (const p of PERIODS) for (const b of epsBridge(bridgeEnds(s, p.id).from, bridgeEnds(s, p.id).to).bars) if (Math.abs(b.value) > 1e-6) seen.add(b.id);
    expect([...seen].sort()).toEqual(Object.keys(EPS_BAR_KIND).sort());
    expect(games.some((s) => s.records.at(-1)!.point.bought > 0)).toBe(true);
  });

  it('as shown on screen, to the cent, the bars still add up, in every period from the first quarter on', () => {
    for (const s of games.slice(0, 4))
      for (let q = 1; q <= s.records.length; q++) {
        const at = { ...s, records: s.records.slice(0, q) };
        for (const p of PERIODS) {
          const v = epsView(at, p.id);
          expect(sum(v.rows.map((r) => r.value))).toBeCloseTo(v.to - v.from, 9);
          expect(v.quality + v.engineering + v.other).toBeCloseTo(v.to - v.from, 9);
          const r = revenueView(at, p.id);
          for (const b of [r.byUnit, r.byDriver]) expect(sum(b.rows.map((x) => x.value))).toBe(b.to - b.from);
          expect(v.fromLabel).not.toMatch(/NaN|undefined|-/);
        }
      }
  });

  it('puts each source where it belongs', () => {
    const p = games[0]!.before[0]!;
    const only = (q: PeriodPoint) => epsBridge(p, q).bars.filter((b) => Math.abs(b.value) > 1e-9).map((b) => b.id);
    const core = p.revenue - p.cogs - p.depreciation - p.rd - p.sga - p.interest;
    const eps = (x: PeriodPoint) => {
      const c = x.revenue - x.cogs - x.depreciation - x.rd - x.sga - x.interest;
      return { ...x, eps: ((c - x.oneOffOpex - x.charges) * (1 - x.taxRate) - x.impairment) / x.shares };
    };
    expect(core).toBeGreaterThan(0);
    expect(only(eps({ ...p, shares: p.shares - 10, bought: p.bought + 10 }))).toEqual(['shares']);
    expect(only(eps({ ...p, taxRate: p.taxRate - 0.03 }))).toEqual(['tax']);
    expect(only(eps({ ...p, charges: p.charges + 50 }))).toEqual(['oneTime']);
    expect(only(eps({ ...p, rd: p.rd + 20 }))).toEqual(['rd']);
    expect(only(eps({ ...p, interest: p.interest + 20 }))).toEqual(['interest']);
    expect(EPS_BAR_KIND).toMatchObject({ volume: 'quality', grossMargin: 'quality', shares: 'engineering', tax: 'engineering', oneTime: 'engineering' });
  });

  it('rounds to a total without moving any bar by more than a unit', () => {
    const v = [0.0149, 0.0149, 0.0149, -0.0249];
    const r = roundToSum(v, 0.02, 0.01);
    expect(Math.round(sum(r) * 100)).toBe(2);
    r.forEach((x, i) => expect(Math.abs(x - v[i]!)).toBeLessThanOrEqual(0.0101));
  });
});

describe('revenue bridge', () => {
  it('adds up by unit, by driver and in every cell', () => {
    for (let i = 0; i < 8; i++) {
      const s = play(400 + i, 14, { pick: i % 3, deal: true });
      for (const p of PERIODS) {
        const { from, to } = bridgeEnds(s, p.id);
        const b = revenueBridge(from, to);
        expect(b.volume + b.price + b.acquisitions).toBeCloseTo(b.to - b.from, 7);
        expect(sum(b.units.map((u) => u.to - u.from))).toBeCloseTo(b.to - b.from, 7);
        for (const u of b.units) expect(u.volume + u.price + u.acquisitions).toBeCloseTo(u.to - u.from, 7);
      }
    }
  });

  it('shows a deal as acquired revenue in the unit that bought it', () => {
    const s = [1, 2, 3, 4, 5, 6].map((seed) => play(seed, 9, { deal: true })).find((x) => x.initiatives[0]?.status === 'done')!;
    const b = revenueBridge(bridgeEnds(s, 'tenure').from, bridgeEnds(s, 'tenure').to);
    expect(b.units.find((u) => u.id === 'consumer')!.acquisitions).toBeGreaterThan(5);
    expect(b.units.find((u) => u.id === 'industrial')!.acquisitions).toBe(0);
  });
});

describe('business units', () => {
  it('three units, each with its own numbers and lifecycle stage', () => {
    const b = buStats(newSession(1).state);
    expect(b.map((x) => x.id)).toEqual(['industrial', 'electronics', 'consumer']);
    expect(b.map((x) => x.stage)).toEqual(['mature', 'growth', 'declining']);
    expect(sum(b.map((x) => x.share))).toBeCloseTo(1, 9);
    for (const x of b) for (const v of [x.revenue, x.growth, x.operatingMargin, x.roic, x.capitalIntensity, x.multiple, x.value]) expect(Number.isFinite(v)).toBe(true);
    // The growth unit is worth the most turns, the declining one the fewest.
    expect(b[1]!.multiple).toBeGreaterThan(b[0]!.multiple);
    expect(b[0]!.multiple).toBeGreaterThan(b[2]!.multiple);
  });

  it('a small unit growing fast enough counts as emerging', () => {
    const s = newSession(1).state;
    const at = { ...s, units: s.units.map((u) => (u.id === 'electronics' ? { ...u, quarterlyRevenue: 300 } : u)) };
    expect(stageOf(at, 'electronics')).toBe('emerging');
  });

  it('mix shift toward the growing, richer unit raises the multiple', () => {
    const t = newSession(1).state.trailing;
    const shift = (industrial: number, electronics: number) =>
      t.map((x) => ({
        ...x,
        point: { ...x.point, units: x.point.units.map((u) => ({ ...u, ...(u.id === 'consumer' ? {} : { revenue: u.revenue * (u.id === 'electronics' ? electronics : industrial), ebitda: u.ebitda * (u.id === 'electronics' ? electronics : industrial) }) })) },
      }));
    const mix = (x: typeof t) => sumOfParts([], x, STREET).mix;
    expect(mix(shift(0.8, 1.26))).toBeGreaterThan(mix(t));
    expect(mix(t)).toBeGreaterThan(mix(shift(1.2, 0.74)));
    const v = newSession(1).state.street.valuation;
    expect(evMultiple({ ...v, mix: v.mix + 0.5 }, STREET)).toBeGreaterThan(evMultiple(v, STREET));
  });

  it('the Street marks a harvested unit down at once, and pays only part of promised growth', () => {
    const t = newSession(1).state.trailing;
    const mix = (o: Record<string, number>) => sumOfParts([], t, STREET, o, 0.6).mix;
    const down = mix({}) - mix({ electronics: -0.02 });
    const up = mix({ electronics: 0.02 }) - mix({});
    expect(down).toBeGreaterThan(0);
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(down / 2);
  });
});

describe('unit postures', () => {
  // Without buybacks: they turn the cash a posture saves into EPS, and this is about the units.
  // 24 games, not 10: which cards come up moves the late quarters of any one game.
  const seeds = Array.from({ length: 24 }, (_, i) => 500 + i);
  const run = (p: Posture) => seeds.map((seed) => play(seed, 20, { postures: () => every(p), keepCash: true }));
  const base = run('maintain');
  const gap = (xs: Session[], q: number, f: (s: Session, q: number) => number) => sum(xs.map((s, i) => Math.log(f(s, q) / f(base[i]!, q)))) / xs.length;
  const eps = (s: Session, q: number) => s.records[q]!.income.adjustedEps;
  const dollars = (xs: Session[], q: number) => sum(xs.map((s, i) => eps(s, q) - eps(base[i]!, q))) / xs.length;
  const revenue = (s: Session, q: number) => s.records[q]!.income.revenue;

  it('Invest costs earnings now and builds revenue later', () => {
    const x = run('invest');
    expect(gap(x, 3, eps)).toBeLessThan(-0.03);
    // Deepest in year 2 while the spending runs, then the sales it built start to pay.
    // In dollars: a company that runs no programs earns little by year 5, so percentages swing on luck.
    expect(dollars(x, 19)).toBeGreaterThan(dollars(x, 7));
    expect(gap(x, 19, revenue)).toBeGreaterThan(0.03);
  });

  it('Harvest does the reverse', () => {
    const x = run('harvest');
    // Of the games' EPS together: a slump can leave one of them with a loss, which has no percentage.
    const share = (q: number) => dollars(x, q) / (sum(base.map((s) => eps(s, q))) / base.length);
    expect(share(3)).toBeGreaterThan(0.03);
    expect(share(19)).toBeLessThan(share(3));
    expect(gap(x, 19, revenue)).toBeLessThan(-0.05);
  });

  it('Harvest lifts margin where growth has gone and costs it where the unit grows; Invest wastes money in a mature unit', () => {
    // After the first year, before a posture has had time to change a unit's stage.
    // What the unit's president adds is measured apart (presidents.ts), so it comes off here.
    const books = (p: Posture, id: string) => seeds.map((seed) => play(seed, 4, { postures: () => every(p), noPresidents: true }).book[id]!);
    for (const b of books('harvest', 'electronics')) expect([b.stage, b.margin < -0.003]).toEqual(['growth', true]);
    for (const b of books('harvest', 'consumer')) expect([b.stage, b.margin > 0.002]).toEqual(['declining', true]);
    for (const b of books('invest', 'industrial')) expect([b.stage, b.margin < -0.002]).toEqual(['mature', true]);
    for (const b of books('invest', 'electronics')) expect(b.trend).toBeGreaterThan(0.005);
  });

  it('Fix takes a charge up front, then lifts margins', () => {
    const x = run('fix');
    expect(sum(x.map((s) => s.records[0]!.point.charges))).toBeGreaterThan(sum(base.map((s) => s.records[0]!.point.charges)) + 1000);
    expect(gap(x, 0, eps)).toBeLessThan(0);
    expect(dollars(x, 11)).toBeGreaterThan(0);
  });

  it('Exit only flags the unit: the business runs as on Maintain', () => {
    // Without a board, which judges the two differently, and so without the funds that press one.
    const alone = (p: Posture) => seeds.map((seed) => play(seed, 20, { postures: () => every(p), keepCash: true, noBoard: true }));
    const [x, same] = [alone('exit'), alone('maintain')];
    x.forEach((s, i) => expect(s.records.map((r) => r.price)).toEqual(same[i]!.records.map((r) => r.price)));
    expect(x[0]!.book.consumer!.posture).toBe('exit');
  });

  it('is set only at the first-quarter review, and holds for the year', () => {
    let s = setPosture(newSession(3), 'electronics', 'invest');
    expect(s.postures.electronics).toBe('invest');
    s = startNextQuarter(closeQuarter(s));
    expect(s.book.electronics).toMatchObject({ posture: 'invest', since: 0 });
    expect(setPosture(s, 'electronics', 'harvest')).toBe(s);
    for (let i = 0; i < 3; i++) s = startNextQuarter(closeQuarter(s));
    expect(s.quarter).toBe(4);
    // At the review each president drafts a posture for their unit; it runs unless you change it.
    expect(s.postures).toEqual(Object.fromEntries(Object.keys(posturesOf(s.book)).map((id) => [id, presidentPosture(s, id)])));
    s = setPosture(s, 'electronics', 'maintain');
    // Growth it has built fades; it doesn't vanish.
    const before = s.book.electronics!.trend;
    s = closeQuarter(s);
    expect(s.book.electronics!.trend).toBeGreaterThan(0.5 * before);
    expect(s.book.electronics!.trend).toBeLessThan(before);
  });

  it('survives a save, replays exactly, and shows in the recap measured against Maintain', () => {
    const s = play(77, 7, { postures: () => ({ industrial: 'maintain', electronics: 'invest', consumer: 'harvest' }) });
    expect(deserialize(serialize(s))).toEqual(JSON.parse(serialize(s)));
    expect(replay(s.seed, s.history).state.street.price).toBe(s.state.street.price);
    const items = recap(s).filter((i) => i.kind === 'bu');
    expect(items.map((i) => i.unitId).sort()).toEqual(['consumer', 'electronics']);
    const t = recapTargets(s).find((x) => x.id.startsWith('bu-electronics'))!;
    const cf = replay(s.seed, s.history, s.quarter, t.m);
    expect(cf.book.electronics!.posture).toBe('maintain');
    expect(cf.book.consumer!.posture).toBe('harvest');
    expect(items.find((i) => i.unitId === 'electronics')!.price).toBeCloseTo(s.state.street.price / cf.state.street.price - 1, 10);
  });

  it('tells you where a posture fits: Invest in growth, Harvest in decline', () => {
    expect(postureFit('invest', 'growth')!.good).toBe(true);
    expect(postureFit('invest', 'mature')!.good).toBe(false);
    expect(postureFit('harvest', 'declining')!.good).toBe(true);
    expect(postureFit('harvest', 'growth')!.text).toContain('gross margin');
    expect(postureFit('maintain', 'growth')).toBeNull();
  });

  it('Consumer: fix it first, see the fix through, then harvest without losing what it won', () => {
    const run = (after: Posture) => play(77, 16, { postures: (s: Session) => ({ consumer: s.quarter < 8 ? 'fix' : after }) });
    const start = newSession(77);
    expect(buAdvice(start, 'consumer').posture).toBe('fix');
    const fixing = play(77, 4, { postures: () => ({ consumer: 'fix' }) });
    expect(buAdvice(startNextQuarter(fixing), 'consumer').posture).toBe('fix');
    const fixed = play(77, 8, { postures: () => ({ consumer: 'fix' }) });
    expect(buAdvice(startNextQuarter(fixed), 'consumer').posture).toBe('harvest');
    const won = fixed.book.consumer!.margin;
    expect(won).toBeGreaterThan(0.01);
    expect(run('harvest').book.consumer!.margin).toBeCloseTo(won, 10);
    expect(run('maintain').book.consumer!.margin).toBeLessThan(0.8 * won);
    expect(postureFit('harvest', 'declining', won)!.text).toContain('keeps the margin');
  });

  it('a fix has won all it will after two years', () => {
    const won = (quarters: number) => play(77, quarters, { postures: () => ({ consumer: 'fix' }) }).book.consumer!.margin;
    expect(won(8)).toBeGreaterThan(won(6));
    expect(won(12)).toBeCloseTo(won(9), 10);
  });

  it('gives advice for each unit that is one of the postures', () => {
    const s = newSession(9);
    for (const u of COMPANY.units) expect(POSTURES.map((p) => p.id)).toContain(buAdvice(s, u.id).posture);
    expect(buAdvice(s, 'electronics').posture).toBe('invest');
  });

  it('no fixed posture pattern dominates (small sample; the balance report runs it at full size)', async () => {
    const set: Parameters<typeof dominantOf>[0] = [];
    for (const [name, rule] of Object.entries(POSTURE_RULES)) {
      set.push({ name, rs: await playAll(deliberate({ name, postures: rule }), Array.from({ length: 40 }, (_, i) => 900 + i)) });
      await breathe();
    }
    const name = dominantOf(set);
    if (!name) return;
    // 40 games are off by up to 15 points of win share by luck. A pattern that seems to dominate has to do it again, against its closest rival, over 240 new games.
    const top = set.find((x) => x.name === name)!;
    const closest = set.filter((x) => x !== top).reduce((a, b) => (headToHead(top.rs, b.rs) <= headToHead(top.rs, a.rs) ? b : a));
    const again: typeof set = [];
    for (const x of [top, closest]) {
      again.push({ name: x.name, rs: await playAll(deliberate({ name: x.name, postures: POSTURE_RULES[x.name]! }), Array.from({ length: 240 }, (_, i) => 5000 + i)) });
      await breathe();
    }
    expect(dominantOf(again), `${name} over ${closest.name}`).not.toBe(name);
  }, 1_800_000);
});

describe('EPS quality', () => {
  const a = newSession(1).before[0]!;
  const grown = (f: (p: PeriodPoint) => Partial<PeriodPoint>): PeriodPoint => {
    const x = { ...a, ...f(a) };
    const core = (x.revenue - x.cogs - x.depreciation - x.rd - x.sga - x.interest - x.oneOffOpex) * (1 - x.taxRate);
    return { ...x, adjustedEps: core / x.shares, eps: core / x.shares };
  };

  it('discounts growth from buybacks and tax, not growth from the business', () => {
    const buyback = epsQuality(a, grown((p) => ({ shares: p.shares * 0.92, bought: p.shares * 0.08 })), STREET);
    const tax = epsQuality(a, grown((p) => ({ taxRate: p.taxRate - 0.05 })), STREET);
    const real = epsQuality(a, grown((p) => ({ sga: p.sga * 0.95 })), STREET);
    for (const x of [buyback, tax]) {
      expect(x.share).toBeGreaterThan(0.95);
      expect(x.discounted).toBeGreaterThan(0.03);
    }
    expect(real.growth).toBeGreaterThan(0.02);
    expect(real.discounted).toBe(0);
    const v = newSession(1).state.street.valuation;
    expect(evMultiple({ ...v, lowQuality: buyback.discounted }, STREET)).toBeLessThan(evMultiple({ ...v, lowQuality: 0 }, STREET));
  });

  /** A company that borrows to buy back stock every quarter. */
  function leveraged(quarters: number) {
    let state = newSession(5).state;
    const records = [];
    for (let q = 0; q < quarters; q++) {
      const d = autopilotDecisions(state, defaultPolicy());
      const out = playQuarter(state, { ...d, buyback: 500, debtChange: 450 }, zeroShocks(3), ENGINE, STREET);
      records.push(out.record);
      state = out.state;
    }
    return records;
  }

  it('shows in "What moved the stock", which still adds up', () => {
    const rs = leveraged(8);
    const r = rs.find((x) => x.quality.discounted > 0)!;
    expect(r).toBeDefined();
    const parts = explainMove(r, STREET);
    expect(parts.find((p) => p.cause === 'quality')!.pct).toBeLessThan(0);
    expect(sum(parts.map((p) => p.pct))).toBeCloseTo(r.priceReturn, 9);
    const quality = peRows(r, 0).find((x) => x.id === 'quality')!;
    expect(quality.details.some((x) => x.cause === 'quality' && x.label === 'Low-quality EPS')).toBe(true);
  });

  it('an analyst asks about it on the call', () => {
    let s = openCall(newSession(6));
    const low = leveraged(8).find((x) => lowQuality(x))!;
    s = { ...s, records: [{ ...low, surprise: 0.02, events: [] }] };
    const q = analystQuestions(s, 'conservative').find((x) => x.id === 'epsQuality')!;
    expect(q.text).toMatch(/smaller share count/);
    expect(q.answers.map((x) => x.kind)).toEqual(expect.arrayContaining(['candid', 'spin']));
    expect(finishCall(openCall(newSession(6)), defaultCall(0.036)).phase).toBe('results');
  });
});

it('a whole tenure plays with random postures', () => {
  const g = playGame(12, deliberate({ postures: (s) => every(POSTURES[(s.quarter / 4) % POSTURES.length]!.id) }));
  expect(Number.isFinite(g.edge)).toBe(true);
});
