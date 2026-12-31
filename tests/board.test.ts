import { describe, expect, it } from 'vitest';
import { defaultStreetParams } from '../data/industrial';
import { fairValuePerShare } from '../engine/street';
import { ASK, CLEAR_BAR, CUT_POINTS, PROBATION_QUARTERS, WARN_BAR, boardMeets, forgiven, goalDraft, goalRows, probationRow, setAsk, type BoardEntry, type BoardState } from '../game/board';
import { CAREER_QUARTERS, careerMoment, newCareer, stay, takeJob } from '../game/career';
import { FIRMS, averageTarget, cover } from '../game/analysts';
import { recap, replayFrom } from '../game/recap';
import { MISS_POINTS, setGuide } from '../game/yearguide';
import { lengthOf } from '../game/length';
import { withLedger } from '../game/ledger';
import { dayOne, newSession, report, startNextQuarter, type Session } from '../game/session';

const game = (seed: number, quarters: number): Session => {
  let s = newSession(seed);
  while (s.quarter < quarters) s = report(s.phase === 'results' ? startNextQuarter(s) : s);
  return s;
};
const GAMES = [2, 3, 7, 22, 27, 30].map((seed) => game(seed, 14));

/** The same closed quarter with the board in another mood. */
const mood = (s: Session, b: Partial<BoardState>): BoardState => boardMeets({ ...s, board: { ...s.board!, ...b } }, s.board!.goals);
const badYear = (s: Session): Session => ({ ...s, records: s.records.map((r) => ({ ...r, totalReturn: r.totalReturn - 0.1 })) });

describe('the board', () => {
  it('agrees four goals in the first quarter, and asking for less or offering more moves the goal and its confidence', () => {
    const s = newSession(4);
    const goals = goalDraft(s);
    expect(goals.map((g) => g.id).slice(0, 3)).toEqual(['sales', 'margin', 'eps']);
    expect(['debt', 'cash']).toContain(goals[3]!.id);
    const less = goalDraft(setAsk(s, 'eps', 'less')).find((g) => g.id === 'eps')!;
    const more = goalDraft(setAsk(s, 'eps', 'more')).find((g) => g.id === 'eps')!;
    expect(less.aim).toBeLessThan(goals[2]!.aim);
    expect(more.aim).toBeGreaterThan(goals[2]!.aim);
    expect(ASK.less.points).toBeLessThan(0);
    // The year's goals stand until the next first quarter.
    const year = game(4, 4).board!.goals;
    expect(game(4, 2).board!.goals).toEqual(year);
  });

  it('a cut to your guide costs less the second time in a year, and owning up never costs more than the worst miss', () => {
    let s = newSession(4);
    while (s.quarter < 4) {
      s = s.phase === 'results' ? startNextQuarter(s) : s;
      s = report(s.quarter % 4 === 0 ? s : setGuide(s, 'cut'));
    }
    const cuts = s.board!.log.map((e) => e.lines.filter((l) => l.label === 'You cut your guide').length);
    expect(cuts).toEqual([0, 1, 1, 1]);
    const moves = s.guide!.moves.filter((m) => m.pick === 'cut').length;
    expect(moves).toBe(3);
    expect(CUT_POINTS.again).toBeLessThan(CUT_POINTS.first);
    expect(CUT_POINTS.first + 2 * CUT_POINTS.again).toBeLessThanOrEqual(MISS_POINTS.near);
  });

  it('gives a reason for every point, every quarter', () => {
    const all = GAMES.flatMap((s) => s.board!.log);
    expect(all.length).toBeGreaterThan(40);
    for (const e of all) expect(e.lines.reduce((a, l) => a + l.points, 0)).toBe(e.to - e.from);
    // Every change of stage comes with words.
    for (const e of all) if (e.stage !== e.was) expect(e.note!.length).toBeGreaterThan(40);
  });

  it('never fires anyone who was not on probation, nor puts anyone there who was not warned first', () => {
    const order = (log: BoardEntry[]) => log.filter((e) => e.stage !== e.was);
    let fired = 0;
    for (const s of GAMES)
      for (const e of order(s.board!.log)) {
        if (e.stage === 'fired') {
          fired++;
          expect(e.was).toBe('probation');
        }
        if (e.stage === 'probation') expect(e.was === 'warned' || (s.board!.probations ?? 0) > 1).toBe(true);
      }
    expect(fired).toBeGreaterThan(0);
  });

  it('low confidence is a warning, then probation with one number and a date, then the sack or a reprieve', () => {
    const s = badYear(game(7, 6));
    const warned = mood(s, { confidence: 25, stage: 'fine', probation: undefined });
    expect(warned.stage).toBe('warned');
    const probation = mood(s, { confidence: 25, stage: 'warned', probation: undefined });
    expect(probation.stage).toBe('probation');
    expect(probation.probation).toMatchObject({ from: s.quarter, until: s.quarter + PROBATION_QUARTERS - 1 });
    const due = { id: 'eps' as const, from: s.quarter - 2, until: s.quarter - 1 };
    const out = mood(s, { confidence: 25, stage: 'probation', probation: { ...due, aim: 99 } });
    expect([out.stage, out.firedAt]).toEqual(['fired', s.quarter - 1]);
    // Miss the number with confidence back over the line, and they wait.
    const spared = mood(s, { confidence: 65, stage: 'probation', probation: { ...due, aim: 99 } });
    expect(spared.stage).toBe('warned');
    expect(spared.log.at(-1)!.test!.met).toBe(false);
    const kept = mood(s, { confidence: 25, stage: 'probation', probation: { ...due, aim: 0.01 } });
    expect(kept.stage).toBe('fine');
    expect(kept.confidence).toBeGreaterThan(WARN_BAR);
    expect(CLEAR_BAR).toBeGreaterThan(WARN_BAR);
  });

  it('takes a bad year for the whole industry off the goals, and off a probation target', () => {
    const slump = { growth: 0.08, margin: 0.01, eps: 0.3 } as Parameters<typeof forgiven>[2];
    expect(forgiven('sales', 0.04, slump)).toBeCloseTo(-0.04, 9);
    expect(forgiven('margin', 0.16, slump)).toBeCloseTo(0.15, 9);
    expect(forgiven('eps', 2, slump)).toBeCloseTo(1.4, 9);
    expect(forgiven('debt', 2, slump)).toBeGreaterThan(2);
    // A good year everyone had raises the bar the same way.
    const boom = { growth: -0.03, margin: -0.01, eps: -0.2 } as Parameters<typeof forgiven>[2];
    expect(forgiven('sales', 0.04, boom)).toBeCloseTo(0.07, 9);
    expect(forgiven('eps', 2, boom)).toBeCloseTo(2.4, 9);
    expect(forgiven('debt', 2, boom)).toBeLessThan(2);
    const s = game(7, 6);
    const hit = { ...s, rivals: s.rivals.map((r) => ({ ...r, state: { ...r.state, trailing: r.state.trailing.map((t, i, all) => (i < all.length - 2 ? t : { ...t, adjEps: 0.4 * t.adjEps, point: { ...t.point, eps: 0.4 * t.point.eps, revenue: 0.85 * t.point.revenue } })) } })) };
    const eps = (x: Session) => goalRows(x).find((r) => r.goal.id === 'eps')!.bar;
    expect(eps(hit)).toBeLessThanOrEqual(eps(s));
    const p = { id: 'eps' as const, from: s.quarter - 2, until: s.quarter - 1, aim: 1 };
    expect(probationRow(hit, p)!.bar).toBeLessThanOrEqual(probationRow(s, p)!.bar);
  });

  it('only watches: the business plays the same with or without it', () => {
    const s = withLedger(GAMES[0]!);
    expect(replayFrom(dayOne(s), s.history, s.quarter).state).toEqual(s.state);
    expect(recap(s).length).toBeGreaterThan(0);
  });

  it('fired mid-contract, you can join a rival from the new year, and the career still lasts ten', () => {
    // Left to the team, this one is let go in year 3. If that changes, find another: the loop must not run on for ever.
    let s = newCareer(17);
    while (!careerMoment(s)?.board.fired && s.quarter < 15) s = report(s.phase === 'results' ? (careerMoment(s) ? stay(s) : startNextQuarter(s)) : s);
    expect(careerMoment(s)?.board.fired).toBe(true);
    expect(s.quarter).toBeLessThan(s.career!.contract.until);
    const m = careerMoment(s)!;
    expect(stay(s)).toBe(s);
    const n = takeJob(s, m.offers[0]!.rivalId);
    expect(n.career!.jobs[0]!.end).toBe('fired');
    expect(n.career!.fired).toBe(1);
    expect(n.career!.before % 4).toBe(0);
    expect(n.career!.before + lengthOf(n)).toBe(CAREER_QUARTERS);
    expect(n.board!.stage).toBe('fine');
  });
});

describe('what the P/E pays for', () => {
  it('a good lead over the rivals is worth far more than a good name', () => {
    const s = game(3, 6);
    const v = s.state.street.valuation;
    const worth = (x: Partial<typeof v>) => fairValuePerShare({ ...v, ...x }, defaultStreetParams).perShare;
    const lead = worth({ standing: { growth: 0.3, margin: 0.7, returns: 0.2 } }) / worth({ standing: { growth: 0, margin: 0, returns: 0 } }) - 1;
    const name = worth({ credibility: 0.8 }) / worth({ credibility: 0.6 }) - 1;
    expect(name).toBeGreaterThan(0);
    expect(lead).toBeGreaterThan(3 * name);
  });
});

describe('the analysts', () => {
  it('eight firms rate you after every report, with a target and a reason, and disagree', () => {
    for (const s of GAMES) {
      const c = s.analysts!;
      expect(c.quarter).toBe(s.quarter);
      expect(c.calls).toHaveLength(FIRMS.length);
      for (const x of c.calls) {
        expect(x.target).toBeGreaterThan(0);
        expect(x.reason.length).toBeGreaterThan(10);
        if (x.was) expect(x.was).not.toBe(x.rating);
      }
      expect(new Set(c.calls.map((x) => x.target)).size).toBeGreaterThan(2);
    }
  });

  it('follow the business: more debt and thinner profits bring targets down', () => {
    const s = { ...GAMES[2]!, analysts: undefined };
    const debt = cover({ ...s, records: s.records.map((r) => ({ ...r, netDebtToEbitda: r.netDebtToEbitda + 3 })) });
    const now = cover(s);
    expect(debt.calls.find((c) => c.id === 'pell')!.target).toBeLessThan(now.calls.find((c) => c.id === 'pell')!.target);
    const poorer = cover({ ...s, state: { ...s.state, street: { ...s.state.street, fairValuePerShare: 0.7 * s.state.street.fairValuePerShare } } });
    expect(averageTarget(poorer)).toBeLessThan(averageTarget(now));
  });
});
