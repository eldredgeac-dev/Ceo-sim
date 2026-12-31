/** Strategy depth: price fatigue, integration load and Investor Day. (Program freshness is in core-pass.test.ts.) */
import { describe, expect, it } from 'vitest';
import { deliberate, dealPlayer, fixedDay } from '../bots/players';
import { splitPrice } from '../engine/attribution';
import { priceFatigue, raiseLoss, PRICE_MEMORY } from '../game/cards';
import { newFx } from '../game/fx';
import { CAPACITY, LOAD_QUARTERS, buy, capacity, gateStrain, integrationDrag, loadAt, meter, overBy, synergyShortfall, writeOffOdds, type Deal } from '../game/integration';
import { initiativeDef, effectiveRisk } from '../game/initiatives';
import { DAY_METRICS, FIRST_DAY, STAKES, canReset, cfoOdds, dayOpen, dayTurns, hits, isDayQuarter, metricsNow, pickAt, resetFrom, setDayPicks, settle, track, type DayBook } from '../game/investorday';
import { withLedger } from '../game/ledger';
import { quarterTargets, replay } from '../game/recap';
import { STREET, TENURE_QUARTERS, autopilotDecisions, closeQuarter, deserialize, newSession, openCall, serialize, startNextQuarter, type Session } from '../game/session';
import { playTo } from './play';

/** A game on autopilot up to a quarter's briefing. */
function upTo(seed: number, q: number, day?: (s: Session) => Session): Session {
  let s = newSession(seed);
  while (s.quarter < q) {
    if (day && dayOpen(s)) s = day(s);
    s = startNextQuarter(closeQuarter(openCall(s).call!.from));
  }
  return s;
}

describe('price fatigue', () => {
  it('counts a year’s raises together, so the second one loses more share', () => {
    const base = upTo(3, 5);
    const priced = (level: number[]): Session => ({
      ...base,
      records: base.records.map((r, i) => ({ ...r, point: { ...r.point, units: r.point.units.map((u) => (u.id === 'industrial' ? { ...u, price: level[i]! } : u)) } })),
    });
    expect(priceFatigue(priced([1, 1, 1, 1, 1]), 'industrial')).toEqual({ raised: 0, restedAt: null });
    const once = priceFatigue(priced([1, 1, 1, 1, 1.04]), 'industrial');
    expect(once.raised).toBeCloseTo(0.04, 9);
    expect(once.restedAt).toBe(5 + PRICE_MEMORY);
    expect(raiseLoss(0, 0.02)).toBe(0);
    expect(raiseLoss(once.raised, 0.02)).toBeGreaterThan(0);
    expect(raiseLoss(once.raised, 0.04)).toBeGreaterThan(raiseLoss(0, 0.04));
    // A year later it is forgotten.
    expect(priceFatigue(priced([1.04, 1.04, 1.04, 1.04, 1.04]), 'industrial').raised).toBe(0);
  });
});

describe('integration load', () => {
  const deal = (quarter: number, load = 60): Deal => ({ quarter, unitId: 'industrial', price: 200, revenue: 100, load });
  it('fades over seven quarters; one deal a year fits an ordinary team and three do not', () => {
    expect(loadAt([deal(0)], 0)).toBe(60);
    expect(loadAt([deal(0)], LOAD_QUARTERS)).toBe(0);
    expect(overBy(loadAt([deal(0), deal(4), deal(8)], 8), CAPACITY)).toBe(0);
    expect(overBy(loadAt([deal(5), deal(6), deal(8)], 8), CAPACITY)).toBeGreaterThan(0.2);
  });

  it('a stronger COO, CHRO and CFO carry more', () => {
    const cap = (team: 'strong' | 'weak') => capacity(newSession(5, undefined, { team }));
    expect(cap('strong')).toBeGreaterThan(CAPACITY);
    expect(cap('weak')).toBeLessThan(CAPACITY);
  });

  it('overload makes every part of a deal worse', () => {
    const calm = { ...newSession(5), neutralTeam: true };
    const busy: Session = { ...calm, deals: [deal(0, 80), deal(0, 80)] };
    const bolt = initiativeDef('boltOn');
    const over = overBy(160, CAPACITY);
    expect(effectiveRisk(bolt, { scale: 1 }, over)).toBeCloseTo(bolt.risk + gateStrain('boltOn', over), 9);
    expect(synergyShortfall(over)).toBeGreaterThan(0);
    const run = (s: Session) => {
      const fx = newFx(s, autopilotDecisions(s.state, s.policy), s.policy);
      buy(fx, 'consumer', 200, 100);
      integrationDrag(fx);
      return fx;
    };
    const [a, b] = [run(calm), run(busy)];
    const chance = (fx: typeof a, kind: string) => fx.later.find((x) => x.kind === kind)!.chance;
    expect(chance(b, 'integration')).toBeGreaterThan(chance(a, 'integration'));
    expect(chance(b, 'goodwillTest')).toBeGreaterThan(chance(a, 'goodwillTest'));
    expect(writeOffOdds(over)).toBeGreaterThan(writeOffOdds(0));
    expect(a.wf.morale ?? 0).toBe(0);
    expect(b.wf.morale!).toBeLessThan(0);
    expect(b.wf.quality!).toBeLessThan(0);
    expect(meter(busy).tone).toBe('over');
    expect(meter(busy).fitsAt).not.toBeNull();
  });

  it('two deals in a quarter both land, and a write-off comes out of goodwill without touching adjusted EPS', () => {
    const s = newSession(5);
    const both = playTo(4, dealPlayer('stack', 'stack')).at(-1)!;
    expect(both.deals.length).toBeGreaterThan(3);
    expect(both.records.some((r) => r.income.impairment > 0)).toBe(true);
    for (const r of both.records) expect(r.balance.goodwill).toBeGreaterThanOrEqual(0);
    expect(s.deals).toEqual([]);
  });
});

describe('Investor Day', () => {
  const picks = [
    { metric: 'margin', level: 'base' },
    { metric: 'roic', level: 'stretch' },
  ] as const;
  const at4 = upTo(11, FIRST_DAY);

  it('is held in Year 2 Q1 and every three years', () => {
    expect(Array.from({ length: TENURE_QUARTERS }, (_, q) => q).filter((q) => isDayQuarter(q))).toEqual([4, 16]);
    expect(dayOpen(at4)).toBe(true);
    expect(dayOpen(newSession(11))).toBe(false);
    expect(setDayPicks(newSession(11), [...picks]).dayPicks).toEqual([]);
  });

  it('bolder levels are harder, by the numbers and by the CFO’s odds', () => {
    for (const m of DAY_METRICS) {
      const [c, b, x] = (['conservative', 'base', 'stretch'] as const).map((l) => pickAt(at4, m, l));
      const odds = [c, b, x].map((p) => cfoOdds(at4, p!).odds);
      expect(odds[0]!, m).toBeGreaterThanOrEqual(odds[1]!);
      expect(odds[1]!, m).toBeGreaterThanOrEqual(odds[2]!);
      if (m === 'leverage') expect(x!.goal).toBeLessThan(c!.goal);
      else expect(x!.goal).toBeGreaterThan(c!.goal);
    }
  });

  it('takes at most three targets, one a measure', () => {
    const all = setDayPicks(at4, DAY_METRICS.map((metric) => ({ metric, level: 'base' as const })));
    expect(all.dayPicks).toHaveLength(3);
    expect(setDayPicks(at4, [{ metric: 'eps', level: 'base' }, { metric: 'eps', level: 'stretch' }]).dayPicks).toHaveLength(1);
  });

  it('re-rates the stock on the day, more for stretch and more when the Street trusts you', () => {
    const price = (level: 'conservative' | 'stretch', cred?: number) => {
      const s = cred === undefined ? at4 : { ...at4, state: { ...at4.state, street: { ...at4.state.street, credibility: cred } } };
      const after = closeQuarter(setDayPicks(s, [{ metric: 'margin', level }]));
      const none = closeQuarter(s);
      return after.state.street.price / none.state.street.price - 1;
    };
    expect(price('conservative')).toBeGreaterThan(0);
    expect(price('stretch')).toBeGreaterThan(price('conservative'));
    expect(price('stretch', 0.8)).toBeGreaterThan(price('stretch', 0.35));
  });

  it('has its own line in "What moved the stock", and the parts still add up', () => {
    const r = closeQuarter(setDayPicks(at4, [...picks])).records.at(-1)!;
    const x = splitPrice(r, STREET);
    expect(x.causes.investorDay).toBeGreaterThan(0.005);
    expect(x.eps + Object.values(x.causes).reduce((a, v) => a + v, 0)).toBeCloseTo(Math.log(1 + r.priceReturn), 9);
  });

  it('settles after three years: a hit pays, a miss costs and draws activists', () => {
    const s = closeQuarter(setDayPicks(at4, [...picks]));
    const year = s.records.slice(-4);
    const actual = metricsNow(s);
    const with2 = (goal: number): DayBook => ({ ...s.day, now: { ...s.day.now!, targets: [{ ...s.day.now!.targets[0]!, goal }] } });
    const due = s.day.now!.due;
    expect(due).toBe(15);
    expect(settle(with2(actual.margin - 0.01), year, 9)).toEqual(with2(actual.margin - 0.01));
    const hit = settle(with2(actual.margin - 0.01), year, due);
    const miss = settle(with2(actual.margin + 0.01), year, due);
    expect(hit.earned).toBeCloseTo(s.day.now!.targets[0]!.turns + STAKES.base.hit, 9);
    expect(miss.earned).toBeCloseTo(-STAKES.base.miss, 9);
    expect(hit.results[0]!.credibility).toBeGreaterThan(0);
    expect(miss.results[0]!.credibility).toBeLessThan(0);
    expect(hits({ metric: 'leverage', goal: 1 }, 0.8)).toBe(true);
    expect(hits({ metric: 'leverage', goal: 1 }, 1.3)).toBe(false);

    const end = playTo(2, deliberate({ day: fixedDay('stretch') }));
    const judged = end.filter((x) => x.day.results.at(-1)?.quarter === x.quarter - 1);
    expect(judged.map((x) => x.quarter - 1)).toEqual([15, 19]);
    for (const x of judged) {
      const missed = x.day.results.at(-1)!.targets.some((t) => !t.hit);
      if (missed) expect(x.flags.activistUntil).toBeGreaterThan(x.quarter);
      expect(x.state.street.valuation.investorDay).toBeCloseTo(dayTurns(x.day), 9);
    }
  });

  it('allows one reset midway, at a cost in credibility', () => {
    const later = upTo(4, 8, (s) => setDayPicks(s, [{ metric: 'margin', level: 'stretch' }]));
    expect(resetFrom(later.day.now!)).toBe(8);
    expect(canReset(later)).toBe(true);
    expect(canReset(upTo(4, 7, (s) => setDayPicks(s, [{ metric: 'margin', level: 'stretch' }])))).toBe(false);
    const kept = closeQuarter(later);
    const reset = closeQuarter(setDayPicks(later, [{ metric: 'margin', level: 'conservative' }]));
    expect(reset.day.now!.targets[0]!.level).toBe('conservative');
    expect(reset.day.now!.due).toBe(kept.day.now!.due);
    expect(reset.state.street.credibility).toBeLessThan(kept.state.street.credibility);
    expect(dayTurns(reset.day)).toBeLessThan(dayTurns(kept.day));
    expect(canReset(startNextQuarter(reset))).toBe(false);
  });

  it('left alone, the CFO sets one safe target, and says so', () => {
    const s = openCall(at4).call!.from;
    expect(s.dayPicks).toHaveLength(1);
    expect(s.dayPicks[0]!.level).toBe('conservative');
    expect(s.dayBy).toBe('cfo');
    const after = closeQuarter(s);
    expect(quarterTargets(after.history.at(-1)!).find((t) => t.kind === 'day')!.by).toBe('CFO');
    expect(after.dayBy).toBeUndefined();
    expect(track(startNextQuarter(after))).toHaveLength(1);
  });

  it('replays exactly, survives a save, and is measured on its own', () => {
    const s = playTo(6, { ...deliberate(), reset: () => [{ metric: 'fcf', level: 'base' }] }, withLedger).at(-1)!;
    expect(s.history.filter((h) => h.dayPicks?.length).map((h) => h.quarter)).toEqual([4, 8, 16]);
    const again = replay(6, s.history);
    expect(again.state.street.price).toBe(s.state.street.price);
    expect(again.day).toEqual(s.day);
    expect(deserialize(serialize(s))!.day).toEqual(s.day);
    expect(s.ledger!.items.filter((i) => i.kind === 'day')).toHaveLength(3);
    expect(replay(6, s.history, undefined, { everything: true }).day.results).toEqual([]);
  });
});
