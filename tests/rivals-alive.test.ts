/** Rival CEOs (design doc §9.4): their styles, plans, memory and careers, and games from before they existed. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MIND, STYLES, type BossStyle } from '../data/rivals';
import { Rng } from '../engine/rng';
import { ttmEbitda } from '../engine/metrics';
import { autopilot, playOne } from '../bots/players';
import { careerMoment, newCareer, takeJob } from '../game/career';
import { cardView } from '../game/cards';
import { factsOf, shownFacts } from '../game/angles';
import { snapOf } from '../game/bosses';
import { offerFor } from '../game/mna';
import { originFor } from '../game/origins';
import { replayFrom } from '../game/recap';
import { bossesAfterMove, hintNow, isRivalCard, remember, rivalsAtTheTable, withBosses, type Read } from '../game/rivalceos';
import { marketShares, rivalRows } from '../game/rivalview';
import { newRivals, rivalTsr, stepRivals, type RivalState } from '../game/rivals';
import { readSave } from '../game/saves';
import { choose, dayOne, newSession, report, serialize, shocksFor, startNextQuarter, type Session } from '../game/session';

const next = (s: Session) => startNextQuarter(report(s));
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
/** Every briefing of a game left to the team. */
function briefings(seed: number, quarters = 16): Session[] {
  let s = newSession(seed);
  const out = [s];
  while (out.length <= quarters && s.phase === 'briefing') out.push((s = next(s)));
  return out.filter((x) => x.phase === 'briefing');
}
const GAMES = [11, 12, 13, 14].map((seed) => briefings(seed));

describe('styles', () => {
  it('gives every rival a named CEO, no two alike on day one', () => {
    for (let seed = 1; seed < 40; seed++) {
      const b = newSession(seed).rivals.map((r) => r.boss!);
      expect(new Set(b.map((x) => x.style)).size).toBe(3);
      expect(new Set(b.flatMap((x) => x.name.split(' '))).size).toBe(6);
    }
  });

  it('shows in the company’s real results, with no style far ahead of the others', () => {
    const run = (style: BossStyle) => {
      let [tsr, growth, margin] = [0, 0, 0];
      for (let seed = 1; seed <= 12; seed++) {
        let r: RivalState[] = newRivals(newSession(seed).state.regime).map((x) => ({ ...x, boss: { id: 'b', name: 'A B', age: 50, style, skill: 60, since: -4, mind: 0 } }));
        const sales = (x: RivalState) => sum(x.state.trailing.slice(-4).map((t) => t.revenue));
        const was = r.map(sales);
        for (let q = 0; q < 20; q++) r = stepRivals(r, seed, 40, q, (k) => shocksFor(seed, k), {}, [], []);
        r.forEach((x, i) => {
          tsr += Math.log(rivalTsr(x, 20)) / 5 / 36;
          growth += Math.log(sales(x) / was[i]!) / 5 / 36;
          margin += ttmEbitda(x.state) / sales(x) / 36;
        });
      }
      return { tsr, growth, margin };
    };
    const at = Object.fromEntries((Object.keys(STYLES) as BossStyle[]).map((id) => [id, run(id)])) as Record<BossStyle, ReturnType<typeof run>>;
    expect(at.fighter.margin).toBeLessThan(at.steady.margin);
    expect(at.cutter.margin).toBeGreaterThan(at.steady.margin);
    expect(at.cutter.growth).toBeLessThan(at.steady.growth);
    expect(at.dealmaker.growth).toBeGreaterThan(at.steady.growth + 0.01);
    expect(at.innovator.margin).toBeLessThan(at.steady.margin);
    for (const x of Object.values(at)) expect(Math.abs(x.tsr - at.steady.tsr)).toBeLessThan(0.05);
  }, 60_000);
});

describe('plans', () => {
  it('hints first, lands later, and never two at once', () => {
    let seen = 0;
    for (const g of GAMES)
      g.forEach((s, i) => {
        const planned = s.cards.filter((c) => c.planned);
        expect(planned.length).toBeLessThanOrEqual(1);
        if (!planned.length) return;
        seen++;
        const c = planned[0]!;
        // The quarter before, your team already had word of this very move.
        expect(hintNow(g[i - 1]!)).toMatchObject({ rivalId: c.rivalId });
        expect(s.cards.length).toBeLessThanOrEqual(2);
      });
    expect(seen).toBeGreaterThan(5);
  });

  it('a strong team reads them better', () => {
    const score: Record<Read, number> = { clear: 2, rough: 1, vague: 0, wrong: -1 };
    const read = (team: 'strong' | 'weak') => {
      const xs: number[] = [];
      for (let seed = 1; seed <= 14; seed++) {
        let s = newSession(seed, undefined, { team });
        for (let q = 0; q < 8; q++) {
          const p = s.rivalry!.plan;
          if (p?.made === s.quarter) xs.push(score[p.read]);
          s = next(s);
        }
      }
      return sum(xs) / xs.length;
    };
    expect(read('strong')).toBeGreaterThan(read('weak') + 0.5);
  }, 60_000);

  it('a warning in time cuts the damage, and the card says who you are dealing with', () => {
    const s = GAMES.flat().find((x) => x.cards.some((c) => c.planned && isRivalCard(c) && c.kind !== 'rivalPartner'))!;
    const c = s.cards.find((x) => x.planned)!;
    const lost = (ready?: 'clear') => {
      const { ready: _r, ...rival } = c.rival!;
      const cards = s.cards.map((x) => (x === c ? { ...x, choice: 'pass', rival: { ...rival, ...(ready ? { ready } : {}) } } : x));
      return report({ ...s, cards }).records.at(-1)!.income.revenue;
    };
    expect(lost('clear')).toBeGreaterThan(lost());
    expect(cardView(s, c).body).toContain(c.rival!.name);
    expect(shownFacts(s, c).find((f) => f.axis === 'boss')!.text).toContain(c.rival!.name);
  });

  it('pulls a different way for each style', () => {
    const s = GAMES[0]![6]!;
    const r = s.rivals[0]!;
    const pulls = (Object.keys(STYLES) as BossStyle[]).map((style) => {
      const c = { id: 'x', kind: 'rivalPrices', choice: null, unitId: 'industrial', rivalId: r.id, rival: { ...snapOf(s, r, 'industrial'), style } };
      return JSON.stringify(factsOf(s, c).find((f) => f.axis === 'boss')!.pull);
    });
    expect(new Set(pulls).size).toBe(5);
  });
});

describe('memory', () => {
  const s = GAMES[1]![6]!;
  const feel = (mind: number): Session => ({ ...s, rivals: s.rivals.map((r, i) => (i ? r : { ...r, boss: { ...r.boss!, mind } })) });

  it('remembers what you did, and lets it fade', () => {
    const at = GAMES.flat().find((x) => x.cards.some((c) => c.planned && c.kind !== 'raid' && c.kind !== 'rivalPartner'))!;
    const c = at.cards.find((x) => x.planned)!;
    const mind = (x: Session) => x.rivals.find((r) => r.id === c.rivalId)!.boss!.mind;
    const [foe, friend] = [report(choose(at, c.id, 'elsewhere')), report(choose(at, c.id, 'team'))];
    expect(mind(foe)).toBeLessThan(mind(friend) - 15);
    expect(foe.rivals.find((r) => r.id === c.rivalId)!.past!.at(-1)!.quarter).toBe(at.quarter);
    expect(Math.abs(MIND.fade)).toBeLessThan(1);
  });

  it('a friend sells you a business for less; one with a grudge bids against you', () => {
    let [sold, fought] = [0, 0];
    for (let q = 2; q < 17; q++) {
      const o = offerFor({ ...s, quarter: q });
      if (!o || o.contested) continue;
      const friend = rivalsAtTheTable({ ...feel(60), quarter: q }, { ...o });
      const foe = rivalsAtTheTable({ ...feel(-60), quarter: q }, { ...o });
      if (friend.seller) {
        sold++;
        expect(friend.ask).toBeLessThanOrEqual(o.ask);
        expect(friend.contested).toBeUndefined();
      }
      if (foe.contested) {
        fought++;
        expect(foe.rivalId).toBe(s.rivals[0]!.id);
      }
    }
    expect(sold + fought).toBeGreaterThan(0);
  });

  it('never goes past the ends of the scale', () => {
    let r = s.rivals[0]!;
    for (let i = 0; i < 30; i++) r = remember(r, { quarter: i, v: -40, text: 'x' });
    expect(r.boss!.mind).toBeGreaterThanOrEqual(-100);
    expect(r.past!.length).toBeLessThanOrEqual(8);
  });
});

describe('careers', () => {
  it('some are replaced, one at a time, and the news says so', () => {
    let changes = 0;
    for (const g of GAMES)
      g.slice(1).forEach((s, i) => {
        const was = g[i]!.rivals;
        const moved = s.rivals.filter((r, k) => r.boss!.id !== was[k]!.boss!.id);
        expect(moved.length).toBeLessThanOrEqual(1);
        changes += moved.length;
        if (moved.length) expect(s.rivalry!.news.some((n) => n.quarter === s.quarter && n.text.includes(moved[0]!.boss!.name))).toBe(true);
      });
    expect(changes).toBeGreaterThan(0);
  });

  it('whoever you replace turns up again, and your old company gets a CEO', () => {
    let [moves, swapped] = [0, 0];
    for (let seed = 1; seed < 60 && moves < 6; seed++) {
      let s = newCareer(seed);
      const rng = new Rng(seed);
      for (;;) {
        s = playOne(s, autopilot, rng);
        if (careerMoment(s)) break;
        s = startNextQuarter(s);
        if (s.phase !== 'briefing') break;
      }
      const offer = careerMoment(s)?.offers[0];
      if (!offer) continue;
      moves++;
      const out = s.rivals.find((r) => r.id === offer.rivalId)!.boss!;
      const then = takeJob(s, offer.rivalId);
      expect(then.rivals.every((r) => r.boss)).toBe(true);
      const again = [...then.rivals.map((r) => r.boss!), ...then.rivalry!.pool].some((b) => b.id === out.id);
      if (out.age < 64) expect(again).toBe(true);
      swapped += Number(then.rivals.some((r) => r.boss!.id === out.id));
      expect(then.rivalry!.news[0]!.text).toContain('your old company');
    }
    expect(moves).toBeGreaterThan(3);
    expect(swapped).toBeGreaterThan(0);
  }, 90_000);

  it('leaves rivals without CEOs alone', () => {
    const { rivalry: _r, ...old } = GAMES[0]![3]!;
    expect(bossesAfterMove(old, 5, old.rivals[0]!.id, old.rivals, 'mcax', 4).rivalry).toBeUndefined();
  });
});

describe('replays and old saves', () => {
  it('a replay meets the same people with the same plans', () => {
    const s = GAMES[2]!.at(-1)!;
    let again: Session | undefined;
    replayFrom(dayOne(s), s.history, s.quarter, undefined, (b) => (again = b));
    const done = report(s);
    let r = dayOne(s);
    r = replayFrom(r, done.history, done.quarter);
    expect(r.rivals.map((x) => x.boss)).toEqual(done.rivals.map((x) => x.boss));
    expect(r.rivals.map((x) => x.prices)).toEqual(done.rivals.map((x) => x.prices));
    expect(again).toBeDefined();
  }, 60_000);

  it.each(['v20', 'v21a', 'v21-sold'])('an old save (%s) gets CEOs, and its past stays as it was played', (v) => {
    const json = gunzipSync(readFileSync(new URL(`./fixtures/save-${v}.json.gz`, import.meta.url))).toString();
    const r = readSave(json);
    if (!r.ok) throw new Error(r.text);
    let s = r.session;
    if (s.phase === 'results') s = startNextQuarter(s);
    expect(s.rivals.every((x) => x.boss)).toBe(true);
    expect(s.history.some((h) => h.bosses)).toBe(false);
    const done = report(s);
    expect(done.history.at(-1)!.bosses).toBe(true);
    // The same people every time it is opened.
    const twice = readSave(json);
    expect(twice.ok && twice.session.rivals.map((x) => x.boss)).toEqual(r.session.rivals.map((x) => x.boss));
    expect(readSave(serialize(startNextQuarter(done))).ok).toBe(true);
  }, 60_000);

  it('the same seed hires the same people', () => {
    const bare = newRivals('expansion');
    expect(withBosses(9, 4, bare)).toEqual(withBosses(9, 4, bare));
  });
});

describe('the page', () => {
  it('adds up at every size', () => {
    for (const size of ['small', 'mid', 'large'] as const) {
      const s = next(newCareer(21, originFor(21, size)));
      expect(rivalRows(s).every((r) => r.boss && r.style && Number.isFinite(r.margin))).toBe(true);
      const rows = marketShares(s);
      expect(rows.length).toBeGreaterThan(1);
      for (const r of rows) expect(sum(r.shares.map((x) => x.share))).toBeCloseTo(1, 9);
    }
  });
});
