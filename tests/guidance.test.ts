import { describe, expect, it } from 'vitest';
import { newSession, openCall, finishCall, startNextQuarter, TENURE_QUARTERS } from '../game/session';
import { CALL_QA, callQuestions, defaultCall, guideDef, type GuideId } from '../game/call';
import { guidanceOutlook, guideVerdict, missCost, phi, reachChance } from '../game/guidance';
import { epsSurprise, guideCall, guideCallCredibility, versus } from '../engine/street';
import { dollars } from '../game/format';
import { defaultStreetParams as SP } from '../data/industrial';
import { deliberate, runPlayer } from '../bots/players';

/** Play tenures guiding one way every quarter; collect how the guides read and how often they were beaten. */
function play(guide: GuideId, seeds: number[]) {
  const reads = { raise: 0, hold: 0, cut: 0 };
  let predicted = 0;
  let beaten = 0;
  let checked = 0;
  for (const seed of seeds) {
    let s = newSession(seed);
    let pending: { p: number; guide: number } | null = null;
    for (let q = 0; q < TENURE_QUARTERS; q++) {
      s = openCall(s);
      if (pending) {
        predicted += pending.p;
        beaten += s.records.at(-1)!.income.adjustedEps >= pending.guide ? 1 : 0;
        checked++;
      }
      const row = guidanceOutlook(s)!.rows.find((x) => x.id === guide)!;
      pending = { p: row.beatChance, guide: row.nextGuidance };
      reads[row.read]++;
      s = finishCall(s, { ...defaultCall(guideDef(guide).sandbag), guide });
      if (s.phase === 'ended') break;
      s = startNextQuarter(s);
    }
  }
  return { reads, predicted: predicted / checked, beaten: beaten / checked };
}

describe('guidance (the call is guidance only)', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => 1 + i);

  it('the analyst Q&A is switched off', () => {
    expect(CALL_QA).toBe(false);
    const s = openCall(newSession(3));
    expect(callQuestions(s, 'conservative')).toHaveLength(0);
  });

  it('the outlook shows a CFO range around a most-likely number, and odds that fall as the guide rises', () => {
    const s = openCall(newSession(5));
    const o = guidanceOutlook(s)!;
    expect(o.cfo.lo).toBeLessThan(o.cfo.mid);
    expect(o.cfo.hi).toBeGreaterThan(o.cfo.mid);
    const by = Object.fromEntries(o.rows.map((r) => [r.id, r.beatChance]));
    expect(by.sandbag!).toBeGreaterThan(by.conservative!);
    expect(by.conservative!).toBeGreaterThan(by.plan!);
    expect(by.plan!).toBeGreaterThan(by.stretch!);
    expect(o.signals.map((x) => x.label)).toEqual(expect.arrayContaining(['Orders', 'Economy', 'Your habit']));
    expect(phi(0)).toBeCloseTo(0.5, 6);
  });

  it('gives the plan in dollars, and an early read that matches the dollars shown', () => {
    let s = openCall(newSession(5));
    for (let q = 0; q < 8; q++) {
      const o = guidanceOutlook(s)!;
      expect(dollars(o.plan)).toBe(dollars(o.rows.find((r) => r.id === 'plan')!.nextGuidance));
      const next = o.signals.find((x) => x.label === 'Next quarter')!;
      const gap = Math.round(100 * Number(o.cfo.mid.toFixed(2))) - Math.round(100 * Number(o.plan.toFixed(2)));
      if (next.tone !== 'neutral') expect(next.value).toBe(`likely ${dollars(Math.abs(gap) / 100)} ${gap > 0 ? 'over' : 'under'} plan`);
      s = openCall(startNextQuarter(finishCall(s, { ...defaultCall(guideDef('plan').sandbag), guide: 'plan' })));
    }
  });

  it('the shown odds of beating a guide match how often it is beaten', () => {
    for (const g of ['conservative', 'plan'] as GuideId[]) {
      const x = play(g, seeds);
      expect(Math.abs(x.predicted - x.beaten)).toBeLessThan(0.06);
    }
  }, 60_000);

  it('guiding at your usual cushion mostly reads as a hold, not a free raise every quarter', () => {
    const { reads } = play('conservative', seeds);
    const n = reads.raise + reads.hold + reads.cut;
    expect(reads.hold / n).toBeGreaterThan(0.5);
    expect(reads.raise / n).toBeLessThan(0.4);
  }, 60_000);

  it('pays for a guide that told the Street something true, and only for that', () => {
    // A raise you deliver, a warning that comes true, a false alarm, a raise you miss, and a guide at your habit.
    expect(guideCall(0.04, 1.04, 1, 1.05, SP)).toBe('delivered');
    expect(guideCall(-0.05, 0.95, 1, 0.97, SP)).toBe('warned');
    expect(guideCall(-0.05, 0.95, 1, 1.02, SP)).toBe('falseAlarm');
    expect(guideCall(0.04, 1.04, 1, 1.01, SP)).toBeNull();
    expect(guideCall(0, 1, 1, 1.2, SP)).toBeNull();
    expect(guideCall(undefined, 1, undefined, 1.2, SP)).toBeNull();
    // Crying wolf costs more than a good call wins, at an ordinary reputation: guessing doesn't pay.
    expect(-guideCallCredibility('falseAlarm', 0.6, SP)).toBeGreaterThan(guideCallCredibility('warned', 0.6, SP));
  });

  it('says what a miss costs on every guide, more for a bigger likely miss, less in the honeymoon', () => {
    let s = openCall(newSession(5));
    for (let q = 0; q < 6; q++) {
      for (const r of guidanceOutlook(s)!.rows) expect(r.stake).toMatch(/(lose|costs) about \d+\.$/);
      s = openCall(startNextQuarter(finishCall(s, { ...defaultCall(guideDef('plan').sandbag), guide: 'plan' })));
    }
    const cfo = { mid: 0.5, sd: 0.03 };
    // The same number on screen always has the same odds.
    expect(reachChance(0.516, cfo)).toBe(reachChance(0.524, cfo));
    expect(missCost(0.55, 0.6, 9, cfo)).toBeGreaterThan(missCost(0.5, 0.6, 9, cfo));
    expect(missCost(0.55, 0.6, 0, cfo)).toBeLessThan(missCost(0.55, 0.6, 9, cfo));
  });

  it('says how last quarter’s raise or cut turned out, and nothing after a hold', () => {
    let calls = 0;
    for (const guide of ['conservative', 'sandbag'] as GuideId[]) {
      let s = startNextQuarter(finishCall(openCall(newSession(5)), { ...defaultCall(guideDef(guide).sandbag), guide }));
      s = openCall(s);
      const r = s.records.at(-1)!;
      if (r.guideCall) calls++;
      expect(guideVerdict(r) === null).toBe(r.guideCall === undefined);
      if (guide === 'conservative') expect(r.guideCall).toBeUndefined();
      else expect(guideVerdict(r)).toMatch(/warned/);
    }
    expect(calls).toBe(1);
  });

  it('judges EPS on the cents it shows: the same number is in line, never a beat or a miss', () => {
    // The playtest case: guided $0.544, earned $0.536. Both read $0.54.
    expect([dollars(0.536), dollars(0.544)]).toEqual(['$0.54', '$0.54']);
    expect(versus(0.536, 0.544)).toBe(0);
    expect(epsSurprise(0.536, 0.544)).toBe(0);
    expect(epsSurprise(0.544, 0.546)).toBeLessThan(0); // $0.54 against $0.55
    expect(guideCall(0.05, 0.544, 0.5, 0.536, SP)).toBe('delivered'); // a raise you hit to the cent
    expect(guideCall(-0.05, 0.5, 0.544, 0.536, SP)).toBe('falseAlarm'); // no weaker than the Street expected
    // Whatever the numbers, losses included, the verdict agrees with the two figures on screen.
    for (let i = 0; i < 4000; i++) {
      const a = -0.3 + i * 0.00037;
      const b = a + 0.012 * Math.sin(i);
      expect(versus(a, b) === 0).toBe(Number(a.toFixed(2)) === Number(b.toFixed(2)));
      expect(Math.sign(epsSurprise(a, b)) === versus(a, b)).toBe(true);
    }
  });

  it('bot check: guiding on the CFO’s read clearly beats always guiding conservatively', () => {
    // 120 games, not 60: the gain swings by 0.4 points a year between sets of 60, as much as the bar itself.
    const games = Array.from({ length: 120 }, (_, i) => 1 + i);
    const read = runPlayer(deliberate(), games);
    const fixed = runPlayer(deliberate({ guide: 'conservative' }), games);
    const wins = read.filter((x, i) => x.player > fixed[i]!.player).length / games.length;
    const gain = read.reduce((a, x, i) => a + x.edge - fixed[i]!.edge, 0) / games.length;
    expect(wins).toBeGreaterThan(0.55);
    expect(gain).toBeGreaterThan(0.004);
  }, 150_000);
});
