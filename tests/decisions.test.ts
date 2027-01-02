import { describe, expect, it } from 'vitest';
import { deliberate, playOne } from '../bots/players';
import { openingLeverageOf } from '../engine/accounting';
import { Rng } from '../engine/rng';
import { RAISED, goalDraft } from '../game/board';
import { epsView } from '../game/bridges';
import { newCareer } from '../game/career';
import { ROLES } from '../game/execs';
import { creditRating } from '../game/format';
import { withLedger } from '../game/ledger';
import { causesText, marginCauses } from '../game/margins';
import { headlines } from '../game/news';
import { BIG_MOVE, businessView } from '../game/results';
import { report, startNextQuarter, type Session } from '../game/session';

/** Every closed quarter of a career, played with care or left to the team. */
function careers(seed: number, quarters: number, careful: boolean): Session[] {
  const p = deliberate();
  const rng = new Rng(3);
  const out: Session[] = [];
  let s = newCareer(seed);
  for (;;) {
    s = careful ? playOne(s, p, rng) : report(s);
    out.push(s);
    if (s.quarter >= quarters || s.phase === 'ended') return out;
    s = startNextQuarter(s);
  }
}
const PLAYED = [1, 4, 8].map((seed) => careers(seed, 9, true));
const LEFT = [1, 4, 8].map((seed) => careers(seed, 9, false));

describe('what your choices added', () => {
  it('is nothing when you leave the company to your team, and something when you choose', () => {
    for (const run of LEFT) for (const x of run.at(-1)!.added!) expect(Math.abs(x)).toBeLessThan(1e-9);
    for (const run of PLAYED) expect(run.at(-1)!.added!.some((x) => Math.abs(x) > 0.002)).toBe(true);
  });

  it('is on the board’s list every quarter', () => {
    for (const run of [...PLAYED, ...LEFT]) for (const e of run.at(-1)!.board!.log) expect(e.lines.some((l) => /^(What y|Y)our choices (added|cost|changed little)/.test(l.label))).toBe(true);
  });
});

describe('goals after a good year', () => {
  it('rise with the board’s confidence, and not before it trusts you', () => {
    // A CEO with no name for anything yet: a name raises goals by itself (§8).
    const s = startNextQuarter(LEFT[1]![3]!);
    expect(s.quarter % 4).toBe(0);
    const at = (confidence: number) => goalDraft({ ...s, board: { ...s.board!, confidence } });
    const [usual, high] = [at(RAISED.from), at(100)];
    expect(usual.every((g) => !g.raised)).toBe(true);
    expect(high.every((g) => g.raised)).toBe(true);
    usual.forEach((g, i) => (g.id === 'debt' ? expect(high[i]!.aim).toBeLessThan(g.aim) : expect(high[i]!.aim).toBeGreaterThan(g.aim)));
  });
});

describe('why a margin moved', () => {
  it('books every cause: they add up to each group’s margin, every quarter', () => {
    for (const run of PLAYED) for (const u of run.at(-1)!.records.flatMap((r) => r.point.units)) if (u.revenue > 0) expect(Object.values(u.parts!).reduce((a, x) => a + x, 0)).toBeCloseTo(u.ebit / u.revenue, 9);
  });

  it('names the cause of every move of 2 points or more, in dollars', () => {
    let moves = 0;
    for (const s of PLAYED.flatMap((run) => run.filter((x) => x.quarter > 4))) {
      const v = businessView(withLedger(s));
      for (const u of v.units.filter((x) => !x.isNew && Math.abs(x.marginChange.raw) >= BIG_MOVE)) {
        moves++;
        const line = v.watch.find((w) => w.text.startsWith(`${u.label} margin`))!;
        expect(line.good).toBe(u.marginChange.raw > 0);
        expect(line.text).toMatch(/of profit this quarter: .+ \((?:\+|−\u2060)\$[\d.]+[MB]\)/);
        expect(line.text).not.toMatch(/input costs/i);
      }
      expect(epsView(s, 'year').rows.find((r) => r.id === 'grossMargin')!.note).not.toMatch(/input costs|plant efficiency, mix/i);
    }
    expect(moves).toBeGreaterThan(5);
  });

  it('lists what did it before what pulled the other way', () => {
    const unit = (parts: Record<string, number>) => ({ id: 'x', revenue: 1000, volume: 1000, price: 1, acquired: 0, ebitda: 0, ebit: 0, parts });
    const causes = marginCauses(unit({ base: 0.4, materials: 0, price: 0 }), unit({ base: 0.4, materials: -0.04, price: 0.01, 'by:Plant fire: Rebuild': -0.02 }))!;
    expect(causesText(causes, -50)).toBe('dearer raw materials and energy (−\u2060$40M), Plant fire: Rebuild (−\u2060$20M). The other way: higher prices (+$10M).');
  });
});

describe('two bugs', () => {
  it('nobody on a starting team, in the seats or running a group, shares a first name or a last name', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = newCareer(seed);
      const names = [...ROLES.map((r) => s.team.seats[r].name), ...Object.values(s.team.presidents ?? {}).map((p) => p.name)];
      expect(names.length).toBeGreaterThan(6);
      for (const part of [0, 1]) expect(new Set(names.map((n) => n.split(' ')[part])).size, `seed ${seed}: ${names.join(', ')}`).toBe(names.length);
    }
  });

  it('the first quarter only calls a change of credit rating that happened', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const start = newCareer(seed);
      const s = startNextQuarter(report(start));
      const [was, is] = [openingLeverageOf(start.state), s.records[0]!.netDebtToEbitda].map(creditRating);
      const said = headlines(s).map((h) => /(?:raises|cuts) you from (\w+) to (\w+)/.exec(h.text)).find(Boolean);
      if (said) expect([said[1], said[2]], `seed ${seed}`).toEqual([was, is]);
      if (was === is) expect(said).toBeUndefined();
    }
  });
});
