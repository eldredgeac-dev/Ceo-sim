/** The economy against US history since 1945 (BENCHMARKS.md, "The economy"). */
import { describe, expect, it } from 'vitest';
import { LONGEST_RECESSION, demandNow, generateShockPath, nextEconomy, type Economy } from '../engine/macro';
import { growthOf } from '../game/markets';
import { newSession, report } from '../game/session';

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

describe('the economy', () => {
  const recessions: { quarters: number; depth: number }[] = [];
  const booms: number[] = [];
  let bad = 0;
  let all = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const w = generateShockPath(seed, 160, 1);
    let e: Economy = { regime: w.startRegime };
    let run = 0;
    let boom = -1e9;
    for (const x of w.shocks) {
      const was = e;
      e = nextEconomy(e, x.regimeDraw);
      all++;
      if (e.regime === 'recession') {
        bad++;
        if (was.regime !== 'recession') {
          if (boom > 0) booms.push(boom);
          run = 0;
        }
        run++;
        expect(e.slump ?? 1).toBe(was.regime === 'recession' ? (was.slump ?? 1) : e.slump);
      } else {
        if (was.regime === 'recession') {
          if (run) recessions.push({ quarters: run, depth: was.slump ?? 1 });
          boom = 0;
        }
        boom++;
      }
    }
  }

  it('a recession lasts about ten months, and never over eighteen', () => {
    const long = recessions.map((r) => r.quarters);
    expect(Math.max(...long)).toBe(LONGEST_RECESSION);
    expect(Math.min(...long.slice(0, 500))).toBeGreaterThanOrEqual(1);
    expect(mean(long)).toBeGreaterThan(2.8);
    expect(mean(long)).toBeLessThan(3.8);
  });

  it('growth runs for years between them, sometimes over ten', () => {
    expect(mean(booms) / 4).toBeGreaterThan(5.4);
    expect(mean(booms) / 4).toBeLessThan(8.6);
    expect(booms.filter((x) => x > 40).length / booms.length).toBeGreaterThan(0.08);
    expect(bad / all).toBeGreaterThan(0.068);
    expect(bad / all).toBeLessThan(0.127);
  });

  it('most are mild, and a deep one is rare', () => {
    const share = (f: (d: number) => boolean) => recessions.filter((r) => f(r.depth)).length / recessions.length;
    expect(share((d) => d < 1)).toBeGreaterThan(0.6);
    expect(share((d) => d > 1)).toBeLessThan(0.15);
    expect(demandNow({ regime: 'recession', slump: 1.5 })).toBeLessThan(demandNow({ regime: 'recession', slump: 0.65 }));
    expect(demandNow({ regime: 'expansion' })).toBeGreaterThan(0);
  });

  it('a game saved before phases were timed still plays, and its recession still ends', () => {
    let e: Economy = { regime: 'recession' };
    for (let i = 0; i < LONGEST_RECESSION; i++) e = nextEconomy(e, 0);
    expect(e.regime).toBe('recovery');
    const s = newSession(3);
    const { regimeAge: _a, slump: _b, startRegime: _c, ...old } = s.state;
    expect(report({ ...s, state: old }).state.regimeAge).toBeGreaterThan(0);
  });

  it('you and your rivals live in the same economy', () => {
    const s = report(newSession(12));
    for (const r of s.rivals) expect([r.state.regime, r.state.regimeAge, r.state.slump]).toEqual([s.state.regime, s.state.regimeAge, s.state.slump]);
  });

  it('health barely notices a deep recession, and factory automation does', () => {
    const at = (id: 'health' | 'automation', regime: 'expansion' | 'recession') => growthOf(5, id, 3, { regime, slump: 1.5, riskFreeRate: 0.04 });
    expect(at('health', 'expansion') - at('health', 'recession')).toBeLessThan(0.02);
    expect(at('automation', 'expansion') - at('automation', 'recession')).toBeGreaterThan(0.2);
  });
});
