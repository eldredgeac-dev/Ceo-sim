import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Rng } from '../engine/rng';
import { STORIES } from '../data/stories';
import { committed } from '../bots/main-strategy';
import { playOne } from '../bots/players';
import { readSave } from '../game/saves';
import { newCareer } from '../game/career';
import { withDeck } from '../game/deck';
import { autoOrders } from '../game/forecasts';
import { epsOf, withLedger } from '../game/ledger';
import { originFor } from '../game/origins';
import { decisionsView, strategyEffect } from '../game/results';
import { bookNow } from '../game/bu';
import { report, startNextQuarter, type Session } from '../game/session';
import { ALL_IN, BUILD, GROUPS, KEPT, STRATEGIES, answerFit, groupRead, leaderFit, postureStrategyFit, planFit, priceFit, programFit, repick, setStrategy, strategyNow, suitOf, worthOfFit, type StrategyId } from '../game/strategy';

const PICKS = STRATEGIES.map((x) => x.id).filter((x) => x !== 'mixed');
/** Every closed quarter of a careful game with one strategy a year. */
function game(seed: number, quarters: number, pick: (q: number) => StrategyId, from: Session = newCareer(seed)): Session[] {
  const rng = new Rng(3);
  const out: Session[] = [];
  let s = from;
  for (let i = 0; i < quarters; i++) {
    s = playOne(s, committed('x', (x) => pick(x.quarter)), rng);
    out.push(s);
    s = startNextQuarter(s);
  }
  return out;
}

describe('the main strategy', () => {
  it('no single strategy changes nothing, and is what everyone starts with', () => {
    const s = newCareer(5);
    expect(strategyNow(s)).toBe('mixed');
    expect(setStrategy(s, 'mixed')).toEqual(s);
    const r = report(s);
    expect(r.strategy).toBeUndefined();
    expect(planFit(s)).toMatchObject({ aim: 0, pieces: [] });
    expect(leaderFit('mixed', ['costCutter'], 'fixer')).toBeNull();
  });

  it('the Units box of the picture counts what the unit cards say', () => {
    let split = 0;
    for (const pick of PICKS) for (const s of game(11, 5, () => pick)) for (const id of PICKS) {
      const book = bookNow(s);
      const tags = s.state.units.filter((u) => !u.gone).map((u) => postureStrategyFit(id, book[u.id]!.posture, book[u.id]!.stage)?.score ?? 0);
      const box = groupRead(planFit(s, id), 'units');
      const [good, bad] = [tags.filter((x) => x > 0).length, tags.filter((x) => x < 0).length];
      expect([box.with, box.against]).toEqual([good, bad]);
      if (good && bad) {
        split++;
        expect(box.say).toMatch(/^\d fits?, \d against$/);
      } else expect(box.kind).toBe(good ? 'with' : bad ? 'against' : 'none');
    }
    expect(split).toBeGreaterThan(0);
  });

  it('can only be picked in a first quarter', () => {
    const s = setStrategy(newCareer(5), 'premium');
    expect(strategyNow(s)).toBe('premium');
    expect(strategyNow(setStrategy(s, 'mixed'))).toBe('mixed');
    const q2 = startNextQuarter(report(s));
    expect(strategyNow(q2)).toBe('premium');
    expect(setStrategy(q2, 'cash')).toBe(q2);
  });

  it('says why each piece works with it or against it, and the pieces add up', () => {
    for (const s of game(11, 6, () => 'lowCost')) for (const id of PICKS) {
      const f = planFit(s, id);
      for (const g of GROUPS) {
        const w = STRATEGIES.find((x) => x.id === id)!.weight[g.id];
        expect(f.pieces.filter((p) => p.group === g.id).reduce((a, p) => a + p.points, 0)).toBeCloseTo(w * f.groups[g.id], 9);
      }
      for (const p of f.pieces) {
        expect(p.why.length).toBeGreaterThan(5);
        expect(Math.sign(p.points)).toBe(Math.sign(p.score));
        if (p.points < 0) expect(p.fix).toBeTruthy();
      }
    }
    expect(programFit('lowCost', 'pricing')!.score).toBeLessThan(0);
    expect(programFit('premium', 'pricing')!.score).toBeGreaterThan(0);
    expect(priceFit('lowCost', 0.03)!.score).toBeLessThan(0);
  });

  it('builds over several quarters, and changing it loses most of it', () => {
    const run = game(11, 9, (q) => (q < 8 ? 'lowCost' : 'innovation'));
    const built = run.map((s) => s.strategy!.built);
    expect(built[0]).toBeLessThanOrEqual(BUILD + 1e-9);
    for (let i = 1; i < 8; i++) expect(built[i]! - built[i - 1]!).toBeLessThanOrEqual(BUILD + 1e-9);
    expect(built[7]).toBeGreaterThan(0.3);
    expect(built[8]).toBeLessThanOrEqual(KEPT * built[7]! + BUILD + 1e-9);
    expect(repick(run[7]!.strategy, 'mixed', 8)!.built).toBe(0);
  });

  it('fades to nothing after you go back to no single strategy', () => {
    let s = game(11, 8, () => 'lowCost').at(-1)!;
    s = report(setStrategy(startNextQuarter(s), 'mixed'));
    expect(strategyNow(s)).toBe('mixed');
    for (let i = 0; i < 12 && s.strategy; i++) s = report(startNextQuarter(s));
    expect(s.strategy).toBeUndefined();
  });

  it('costs money from day one, and all in it is exposed in its own bad market', () => {
    for (const d of STRATEGIES.filter((x) => x.id !== 'mixed')) {
      const bad = d.exposed[0]!;
      const w = (x: number, r?: typeof bad) => { const v = worthOfFit(d.id, x, 1, r); return v.volume + 4 * v.margin; };
      expect(w(1)).toBeGreaterThan(0.02);
      expect(w(1, bad)).toBeLessThan(w(1));
      expect(w(1, bad)).toBeLessThan(w(ALL_IN, bad));
      expect(w(ALL_IN, bad)).toBe(w(ALL_IN));
      expect(w(-1)).toBeLessThan(0);
    }
    const s = setStrategy(newCareer(11), 'innovation');
    const effect = strategyEffect(withLedger(report(s)))!;
    expect(effect.eps.raw).toBeLessThan(0);
  });

  it('suits different companies differently: no strategy is the best fit everywhere', () => {
    const best = new Set<StrategyId>();
    for (let seed = 1; seed <= 24; seed++) {
      const s = newCareer(seed);
      best.add([...PICKS].sort((a, b) => suitOf(s, bookNow(s), b).x - suitOf(s, bookNow(s), a).x)[0]!);
    }
    expect(best.size).toBeGreaterThanOrEqual(3);
    expect(originFor(1).origin.story).toBeTruthy();
    expect(STORIES.length).toBe(8);
  });
});

describe('what the strategy did, in the numbers', () => {
  const run = game(11, 9, (q) => (q < 4 ? 'premium' : 'lowCost'));
  it('is measured like every other choice, and everything still adds up', () => {
    for (const s of [run[2]!, run[5]!, run[8]!]) {
      const l = withLedger(s);
      const v = decisionsView(l)!;
      const item = l.ledger!.items.filter((i) => i.kind === 'strategy').at(-1)!;
      expect(item).toBeTruthy();
      expect(v.strategy!.eps.raw).toBeCloseTo(epsOf(item.effects.at(-1)!), 9);
      expect(v.strategy!.title).toMatch(/\$|cover|difference/);
      expect(JSON.stringify(withDeck(l).decks!.at(-1))).toContain(`"title":"${v.strategy!.title}"`);
    }
  });
  it('a strategy you left is still measured, for as long as it was yours', () => {
    const items = withLedger(run[5]!).ledger!.items.filter((i) => i.kind === 'strategy');
    expect(items.map((i) => i.title)).toEqual(expect.arrayContaining(['Main strategy: Premium brand', 'Main strategy: Low-cost producer']));
  });
});

describe('the team and old saves', () => {
  it('the COO never starts a program that works against the strategy', () => {
    for (const id of PICKS) for (const seed of [3, 4, 5, 6]) {
      const s = setStrategy(newCareer(seed), id);
      for (const o of autoOrders(s).start) expect(programFit(id, o.defId)?.score ?? 0).toBeGreaterThanOrEqual(0);
    }
  });
  it('a price rise says what it does to the strategy; other decisions say nothing', () => {
    const s = setStrategy(newCareer(3), 'lowCost');
    const card = (kind: string) => ({ id: 'c', kind, unitId: s.state.units[0]!.id }) as Session['cards'][number];
    expect(answerFit(s, card('pricing'), 'p0.02')!.score).toBeLessThan(0);
    expect(answerFit(s, card('pricing'), 'p-0.02')!.score).toBeGreaterThan(0);
    expect(answerFit(s, card('rdBudget'), 'l1.5')?.score ?? -1).toBeLessThan(0);
    expect(answerFit(s, card('salesForce'), 'l1.5')).toBeNull();
  });
  it.each(['v20', 'v21a'])('a %s save opens with no strategy, and can pick one at the next yearly review', (v) => {
    const r = readSave(gunzipSync(readFileSync(new URL(`./fixtures/save-${v}.json.gz`, import.meta.url))).toString());
    if (!r.ok) throw new Error(r.text);
    let s = r.session;
    expect(strategyNow(s)).toBe('mixed');
    if (s.phase !== 'briefing') s = startNextQuarter(s);
    while (s.quarter % 4) s = startNextQuarter(withLedger(report(s)));
    s = withLedger(report(setStrategy(s, 'cash')));
    expect(s.strategy!.id).toBe('cash');
    expect(strategyEffect(s)).toBeTruthy();
    expect(JSON.parse(JSON.stringify(s)).strategy).toEqual(s.strategy);
  });
});
