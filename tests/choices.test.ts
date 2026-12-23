import { beforeAll, describe, expect, it } from 'vitest';
import { splitPrice } from '../engine/attribution';
import { deliberate, runPlayer, upgradeTeam, autopilot } from '../bots/players';
import { runBatch, sentimentShare, varianceShares } from '../bots/harness';
import { ALL_STRATEGIES, passive } from '../bots/strategies';
import { PERIODS } from '../game/bridges';
import { changeParts, choicesView, notYou, pathOf, scoreboard } from '../game/choices';
import { priceView } from '../game/explain';
import { epsOf, withLedger, type LedgerItem } from '../game/ledger';
import { replay } from '../game/recap';
import { COMPANY, ENGINE, STREET, TENURE_QUARTERS, closeQuarter, deserialize, newSession, serialize, setOrders, setPosture, startNextQuarter, type Session } from '../game/session';
import { playTo } from './play';

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

/** Whole tenures with plenty of choices, each quarter's results measured as the app does. */
const GAMES: Session[][] = [];
beforeAll(() => {
  for (const seed of [2, 5, 11]) GAMES.push(playTo(seed, deliberate({ team: upgradeTeam }), withLedger));
  GAMES.push(playTo(8, autopilot, withLedger));
  GAMES.push(playTo(3, deliberate({ guide: 'stretch' }), withLedger, 8));
}, 60_000);

describe('the choice ledger', () => {
  it('replays the game exactly, and measures each choice as "Your decisions at work" does', () => {
    const s = GAMES[0]!.at(-1)!;
    expect(replay(s.seed, s.history).state.street.price).toBe(s.state.street.price);
    for (const r of s.recap!) {
      const i = s.ledger!.items.find((x) => x.id === r.id);
      // The team is one bar in the ledger, hires included.
      if (!i || r.kind === 'team') continue;
      expect(sum(i.effects.map(epsOf))).toBeCloseTo(r.eps, 9);
      expect(i.effects).toHaveLength(r.quarters);
    }
  });

  it('gives the same numbers after a reload (nothing cached) as step by step', () => {
    const last = GAMES[1]!.at(-1)!;
    const fresh = withLedger({ ...(JSON.parse(JSON.stringify(last)) as Session), ledger: undefined });
    expect(fresh.ledger).toEqual(JSON.parse(JSON.stringify(last.ledger)));
  });

  it('has a bar for every kind of choice', () => {
    const kinds = new Set(GAMES.flatMap((g) => g.at(-1)!.ledger!.items.map((i) => i.kind)));
    for (const k of ['initiative', 'card', 'bu', 'plan', 'team', 'guidance'] as const) expect(kinds.has(k), k).toBe(true);
    const auto = GAMES[3]!.at(-1)!.ledger!.items;
    expect(auto.some((i: LedgerItem) => i.by)).toBe(true);
  });

  it('measures a posture only while it was in force', () => {
    let s = newSession(6);
    s = setPosture(s, 'electronics', 'invest');
    for (let q = 0; q < 8; q++) {
      if (q === 4) s = setPosture(s, 'electronics', 'harvest');
      s = withLedger(closeQuarter(s));
      if (q < 7) s = startNextQuarter(s);
    }
    const ids = s.ledger!.items.filter((i) => i.kind === 'bu').map((i) => i.id);
    expect(ids).toEqual(['bu-electronics-0', 'bu-electronics-4']);
  });

  it('with no choices at all, everything is the market, luck and the inherited team', () => {
    const s = withLedger(closeQuarter(newSession(4)));
    expect(s.ledger!.items.map((i) => i.id)).toEqual(['team-effect']);
    expect(epsOf(s.ledger!.items[0]!.effects[0]!)).toBeCloseTo(epsOf(s.ledger!.choices[0]!), 12);
  });
});

describe('"How your choices built EPS"', () => {
  it('adds up exactly to the change in adjusted EPS, every quarter, over all three periods', () => {
    for (const g of GAMES)
      for (const s of g) {
        const to = s.records.length - 1;
        const eps = (q: number) => (q >= 0 ? s.records[q]!.point : s.before.at(q)!).adjustedEps;
        for (const from of [to - 1, to - 4, -1]) expect(sum(changeParts(s, from, to).map((p) => epsOf(p.effect)))).toBeCloseTo(eps(to) - eps(from), 10);
      }
  });

  it('also adds up as shown, to the cent: the bars, the folded choices, and each bar’s path', () => {
    for (const g of GAMES)
      for (const s of g)
        for (const p of PERIODS) {
          const v = choicesView(s, p.id);
          expect(sum(v.rows.map((r) => r.value))).toBeCloseTo(v.to - v.from, 9);
          expect(v.you + v.outside).toBeCloseTo(v.to - v.from, 9);
          expect(v.rows.filter((r) => notYou(r.kind)).map((r) => r.id)).toEqual(['market', 'luck']);
          for (const r of v.rows) {
            expect(sum(pathOf(r).map((x) => x.value))).toBeCloseTo(r.value, 9);
            if (r.inside) expect(sum(r.inside.map((x) => x.value))).toBeCloseTo(r.value, 9);
          }
          expect(v.rows.length).toBeLessThanOrEqual(12);
          expect(v.story).not.toMatch(/undefined|NaN/);
        }
  });

  it('shows how a price program got there: less volume, more price', () => {
    let s = setOrders(newSession(12), { start: [{ defId: 'pricing', unitId: 'industrial' }], scale: [], kill: [] });
    for (let q = 0; q < 6; q++) s = startNextQuarter(withLedger(closeQuarter(s)));
    const line = scoreboard(s)!.groups.find((g) => g.id === 'industrial')!.lines.find((l) => l.id.includes('pricing'))!;
    expect(line.revenue).toBeGreaterThan(5);
    expect(line.grossMargin).toBeGreaterThan(0.001);
    expect(line.operatingMargin).toBeGreaterThan(0);
    const bar = changeParts(s, 1, 5).find((p) => p.id === line.id)!;
    const path = pathOf({ ...bar, value: Math.round(epsOf(bar.effect) * 100) / 100 });
    expect(path.find((x) => x.id === 'price')!.value).toBeGreaterThan(0);
    expect(path.find((x) => x.id === 'volume')!.value).toBeLessThanOrEqual(0);
  });
});

describe('"What moved the stock": price = EPS x P/E', () => {
  it('splits the log move exactly, and the P/E by cause exactly', () => {
    for (const g of GAMES)
      for (const r of g.at(-1)!.records) {
        const x = splitPrice(r, STREET);
        expect(x.eps + x.pe).toBeCloseTo(Math.log(1 + r.priceReturn), 12);
        expect(sum(Object.values(x.causes))).toBeCloseTo(x.pe, 9);
        for (const [k, d] of Object.entries(x.details)) expect(sum(d.map(([, v]) => v))).toBeCloseTo(x.causes[k as keyof typeof x.causes], 12);
        // The levels are the real ones: price is EPS times the P/E.
        if (r.ttmEps > 0.25) expect(x.epsAfter * x.peAfter).toBeCloseTo(r.price, 9);
      }
  });

  it('trailing EPS changes by exactly the year-over-year change the choice bars explain', () => {
    for (const g of GAMES)
      for (const s of g) {
        const r = s.records.at(-1)!;
        const to = s.records.length - 1;
        expect(sum(changeParts(s, to - 4, to).map((p) => epsOf(p.effect)))).toBeCloseTo(r.ttmEps - r.ttmEpsBefore, 9);
      }
  });

  it('adds up as shown: both halves to the move, each half’s bars to it, each cause’s details to it', () => {
    for (const g of GAMES)
      for (const s of g) {
        const v = priceView(s);
        expect(v.ret).toBeCloseTo(s.records.at(-1)!.priceReturn, 2);
        expect(v.eps.pts + v.pe.pts).toBeCloseTo(v.ret, 9);
        expect(sum(v.epsRows.map((r) => r.value))).toBeCloseTo(v.eps.pts, 9);
        expect(sum(v.peRows.map((r) => r.pts))).toBeCloseTo(v.pe.pts, 9);
        for (const r of v.peRows.filter((x) => !x.note)) expect(sum(r.details.map((d) => d.pts))).toBeCloseTo(r.pts, 9);
        expect(v.peRows.filter((r) => r.notYou).map((r) => r.id)).toEqual(['sector', 'market', 'sentiment']);
        // What the market did to the rivals too is one bar, what only you felt is the other: same way, or none.
        for (const [a, b] of [[v.peRows.find((r) => r.id === 'sector')!.pts, v.peRows.find((r) => r.id === 'market')!.pts], [v.epsRows.find((r) => r.id === 'sector')!.value, v.epsRows.find((r) => r.id === 'market')!.value]]) expect(a! * b!).toBeGreaterThanOrEqual(0);
        expect(v.story).not.toMatch(/undefined|NaN/);
      }
  });
});

describe('the company scoreboard', () => {
  it('totals what each choice did, and all of them together, against the replay without them', () => {
    const s = GAMES[2]!.at(-1)!;
    const b = scoreboard(s)!;
    expect(b.groups.flatMap((g) => g.lines)).toHaveLength(s.ledger!.items.length);
    const none = replay(s.seed, s.history, s.quarter, { everything: true });
    const total = (x: Session, f: (p: Session['records'][number]['point']) => number) => sum(x.records.map((r) => f(r.point)));
    expect(b.total.revenue).toBeCloseTo(total(s, (p) => p.revenue) - total(none, (p) => p.revenue), 6);
    expect(b.total.eps).toBeCloseTo(total(s, (p) => p.adjustedEps) - total(none, (p) => p.adjustedEps), 9);
    const gm = (x: Session) => total(x, (p) => p.revenue - p.cogs) / total(x, (p) => p.revenue);
    expect(b.total.grossMargin).toBeCloseTo(gm(s) - gm(none), 9);
  });

  it('survives a save and a load', () => {
    const s = GAMES[2]!.at(-2)!;
    expect(scoreboard(deserialize(serialize(s))!)).toEqual(scoreboard(s));
  });
});

describe('fundamentals drive the stock (BENCHMARKS.md, small sample)', () => {
  const opts = { games: 60, seedBase: 1, quarters: 40, config: COMPANY, engine: ENGINE, street: STREET, successor: passive.decide };
  it('over 4-quarter windows, EPS explains most of it and sentiment little', () => {
    const v = varianceShares([...runBatch(ALL_STRATEGIES, opts).values()].flat().map((g) => g.splits));
    expect(v.eps + v.growth + v.credibility + v.quality + v.market + v.sentiment).toBeCloseTo(1, 9);
    expect(v.eps).toBeGreaterThanOrEqual(0.55);
    expect(sentimentShare(v)).toBeLessThanOrEqual(0.3);
  });
  it('also in Quick Play', () => {
    const v = varianceShares(runPlayer(deliberate(), Array.from({ length: 40 }, (_, i) => i + 1)).map((r) => r.splits));
    expect(v.eps).toBeGreaterThanOrEqual(0.5);
    expect(sentimentShare(v)).toBeLessThanOrEqual(0.3);
    expect(TENURE_QUARTERS).toBe(20);
  }, 30_000);
});
