import { beforeAll, describe, expect, it } from 'vitest';
import { autopilot, deliberate, upgradeTeam } from '../bots/players';
import { epsOf, withLedger } from '../game/ledger';
import { replay } from '../game/recap';
import { businessView, decisionsView, verdict } from '../game/results';
import type { Session } from '../game/session';
import { playTo } from './play';

const GAMES: Session[][] = [];
beforeAll(() => {
  GAMES.push(playTo(5, deliberate({ team: upgradeTeam }), withLedger, 10));
  GAMES.push(playTo(8, autopilot, withLedger, 6));
}, 180_000);
const each = (f: (s: Session) => void) => GAMES.flat().forEach(f);

describe('how the business did', () => {
  it('"your effect" is the game as played less the same game with no choices', () => {
    const s = GAMES[0]!.at(-1)!;
    const none = replay(s.seed, s.history, s.history.length, { everything: true });
    const v = businessView(s);
    const row = (id: string) => [...v.rows, ...v.next].find((r) => r.id === id)!.you!.raw;
    const [a, b] = [s.records.at(-1)!, none.records.at(-1)!];
    expect(row('total')).toBe(Math.round(a.point.revenue - b.point.revenue));
    // To the cent, as both are shown, like sales to the million above.
    const cent = (x: number) => Math.round(x * 100) / 100;
    expect(row('eps')).toBeCloseTo(cent(a.point.adjustedEps) - cent(b.point.adjustedEps), 9);
    expect(row('morale')).toBeCloseTo(s.kpis.at(-1)!.morale! - none.kpis.at(-1)!.morale!, 9);
    expect(row('rdPipeline')).toBeCloseTo(a.pipelineValue / b.pipelineValue - 1, 9);
  });

  it('volume, price and deals add up to the change in sales, and the stock is never mentioned', () => {
    each((s) => {
      const v = businessView(s);
      const part = (k: 'year' | 'you') => v.rows.filter((r) => r.part).reduce((x, r) => x + r[k]!.raw, 0);
      for (const k of ['year', 'you'] as const) expect(part(k)).toBe(v.rows[0]![k]!.raw);
      expect(JSON.stringify(v)).not.toMatch(/stock|P\/E/i);
      expect(v.units).toHaveLength(3);
    });
  });
});

describe('are your decisions paying off', () => {
  it('sorts every choice by what was measured, with a plan to compare each program with', () => {
    let programs = 0;
    each((s) => {
      const v = decisionsView(s);
      const rows = v.groups.flatMap((g) => g.rows);
      // Guidance, the call and Investor Day move the P/E, not the business: they aren't listed here.
      expect(rows.length).toBe(s.recap!.filter((i) => !['guidance', 'call', 'day'].includes(i.kind)).length);
      for (const r of rows) {
        expect(r.marks).toHaveLength(r.item.quarters > 1 ? 2 : 1);
        expect(r.marks.at(-1)!.cells[3]!.raw).toBeCloseTo(r.item.eps, 9);
      }
      expect(JSON.stringify(rows.map((r) => [r.marks, r.effects]))).not.toMatch(/stock|P\/E/i);
      for (const r of rows) {
        if (r.verdict === 'paying') expect(r.item.eps).toBeGreaterThan(0);
        if (r.verdict === 'costing') expect(r.item.eps).toBeLessThan(0);
        if (r.item.kind !== 'initiative') continue;
        programs++;
        // A failed one has no plan left to compare with, and says so.
        expect(r.plan!.text).toMatch(r.item.status === 'failed' ? /^It failed, / : /^Plan: .+ by now(, .+)?\.$/);
      }
      expect(v.eps - v.without).toBeCloseTo(epsOf(s.ledger!.choices.at(-1)!), 1);
      expect(v.you.raw).toBeCloseTo(v.eps - v.without, 6);
    });
    expect(programs).toBeGreaterThan(5);
  });

  it('adds up to your choices’ whole effect this quarter, older choices included', () => {
    let older = 0;
    each((s) => {
      const v = decisionsView(s);
      if (v.sum.length) expect(v.sum.reduce((a, l) => a + l.value.raw, 0)).toBeCloseTo(v.you.raw, 9);
      const shown = new Set(s.recap!.filter((i) => !['guidance', 'call', 'day'].includes(i.kind)).map((i) => i.id));
      const gone = s.ledger!.items.filter((i) => !shown.has(i.id));
      const line = v.sum.find((l) => l.id === 'older');
      expect(!!line).toBe(gone.length > 0);
      if (!line) return;
      older++;
      expect(Math.abs(line.value.raw - gone.reduce((a, i) => a + epsOf(i.effects.at(-1)!), 0))).toBeLessThan(0.0101);
    });
    expect(older).toBeGreaterThan(5);
  });

  it('says why a choice moved credibility a lot, naming a quarter, and stays quiet when it didn’t', () => {
    let named = 0;
    each((s) => {
      for (const i of s.recap!) {
        expect(!!i.credibilityWhy).toBe(Math.abs(i.credibility) >= 0.03);
        if (i.credibilityWhy && /Y\d Q\d/.test(i.credibilityWhy)) named++;
      }
    });
    expect(named).toBeGreaterThan(3);
  });

  it('a program still being built isn’t called a failure, and a finished one that lost money is', () => {
    expect(verdict({ eps: -0.04, epsNow: -0.02, status: 'running' }, 5)).toBe('early');
    expect(verdict({ eps: -0.04, epsNow: 0.01, status: 'done' }, 5)).toBe('early');
    expect(verdict({ eps: -0.04, epsNow: 0, status: 'failed' }, 5)).toBe('costing');
    expect(verdict({ eps: 0.04, epsNow: 0, status: 'done' }, 5)).toBe('paying');
    expect(verdict({ eps: 0, epsNow: 0 }, 5)).toBe('flat');
  });
});
