import { describe, expect, it } from 'vitest';
import { newSession, openCall, report, startNextQuarter, dayOne, serialize, deserialize, type Session } from '../game/session';
import { CALL_QA, callQuestions } from '../game/call';
import { fullYear, guideChoices, guideNow, setGuide, type YearPick } from '../game/yearguide';
import { phi } from '../game/odds';
import { recap, replayFrom } from '../game/recap';
import { withLedger } from '../game/ledger';
import { epsSurprise, guideCall, guideCallCredibility, versus } from '../engine/street';
import { dollars } from '../game/format';
import { defaultStreetParams as SP } from '../data/industrial';
import { breathe } from './breathe';

const play = (seed: number, quarters: number, pick: (s: Session) => YearPick | null = () => null): Session => {
  let s = newSession(seed);
  for (;;) {
    const p = pick(s);
    s = report(p ? setGuide(s, p) : s);
    if (s.quarter >= quarters) return s;
    s = startNextQuarter(s);
  }
};

describe('full-year guidance', () => {
  it('is set in the first quarter, and kept in the others unless you raise or cut it', () => {
    const s = newSession(3);
    expect(guideChoices(s).map((c) => c.id)).toEqual(['cautious', 'plan', 'ambitious']);
    const q2 = startNextQuarter(report(setGuide(s, 'plan')));
    expect(q2.guide!.eps).toBe(guideChoices(s)[1]!.eps);
    expect(guideChoices(q2).map((c) => c.id)).toEqual(['cut', 'keep', 'raise']);
    expect(guideNow(q2)).toMatchObject({ pick: 'keep', eps: q2.guide!.eps });
    const q3 = startNextQuarter(report(q2));
    expect(q3.guide!.eps).toBe(q2.guide!.eps);
    const cut = report(setGuide(q3, 'cut'));
    expect(cut.guide!.eps).toBeLessThan(q3.guide!.eps);
    expect(cut.guide!.moves.map((m) => m.pick)).toEqual(['plan', 'cut']);
    // A new year starts with a new guide.
    expect(guideChoices(startNextQuarter(report(startNextQuarter(cut)))).map((c) => c.id)).toEqual(['cautious', 'plan', 'ambitious']);
  });

  it('is checked once a year, against the year’s EPS', () => {
    const s = play(5, 8);
    expect(s.guideResults.map((g) => g.quarter)).toEqual([3, 7]);
    for (const g of s.guideResults) {
      const year = s.records.slice(g.quarter - 3, g.quarter + 1).reduce((a, r) => a + r.income.adjustedEps, 0);
      expect(g.actual).toBeCloseTo(year, 9);
      expect(g.hit).toBe(versus(g.actual, g.guide));
    }
  });

  it('the odds shown match how often a year reaches the number, and fall as the guide rises', async () => {
    let shown = 0;
    let hit = 0;
    let n = 0;
    for (let seed = 1; seed <= 24; seed++) {
      await breathe();
      let s = newSession(seed);
      const open: { eps: number; odds: number; until: number }[] = [];
      for (let q = 0; q < 12; q++) {
        const c = guideChoices(s);
        expect(c[0]!.odds).toBeGreaterThanOrEqual(c[2]!.odds);
        for (const x of c) open.push({ eps: x.eps, odds: x.odds, until: q - (q % 4) + 3 });
        s = report(s);
        if (q % 4 === 3) {
          const year = s.guideResults.at(-1)!.actual;
          for (const o of open.filter((x) => x.until === q)) {
            shown += o.odds;
            hit += versus(year, o.eps) >= 0 ? 1 : 0;
            n++;
          }
        }
        s = startNextQuarter(s);
      }
    }
    expect(Math.abs(shown - hit) / n).toBeLessThan(0.09);
  }, 180_000);

  it('hardly moves the stock: a year cut and missed costs a few percent, and nothing you say adds more than one or two', () => {
    for (const seed of [2, 9, 14]) {
      const at = (p: YearPick) => report(setGuide(newSession(seed), p)).state.street.price;
      expect(Math.abs(Math.log(at('ambitious') / at('cautious')))).toBeLessThan(0.02);
    }
  });

  it('replays exactly, saves, and shows up among your decisions when you moved it', () => {
    const s = withLedger(play(7, 4, (x) => (x.quarter === 0 ? 'ambitious' : x.quarter === 2 ? 'raise' : null)));
    expect(replayFrom(dayOne(s), s.history, s.quarter).state).toEqual(s.state);
    expect(serialize(deserialize(serialize(s))!)).toBe(serialize(s));
    expect(recap(s).filter((i) => i.kind === 'guidance').map((i) => i.quarter).sort()).toEqual([0, 2]);
  });

  it('counts what is in already, so the CFO’s range narrows as the year goes on', () => {
    let s = newSession(4);
    const sds: number[] = [];
    for (let q = 0; q < 4; q++) {
      sds.push(fullYear(s).sd);
      s = startNextQuarter(report(s));
    }
    for (let i = 1; i < 4; i++) expect(sds[i]).toBeLessThan(sds[i - 1]!);
    expect(phi(0)).toBeCloseTo(0.5, 6);
  });

  it('the analyst Q&A is switched off', () => {
    expect(CALL_QA).toBe(false);
    expect(callQuestions(openCall(newSession(3)), 'conservative')).toHaveLength(0);
  });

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
});
