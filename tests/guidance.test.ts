import { describe, expect, it } from 'vitest';
import { newSession, openCall, finishCall, startNextQuarter, TENURE_QUARTERS } from '../game/session';
import { CALL_QA, callQuestions, defaultCall, guideDef, type GuideId } from '../game/call';
import { guidanceOutlook, phi } from '../game/guidance';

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
});
