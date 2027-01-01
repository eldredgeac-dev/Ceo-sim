import { describe, expect, it } from 'vitest';
import { deliberate, playOne } from '../bots/players';
import { revenueBridge } from '../engine/bridge';
import { Rng } from '../engine/rng';
import { bridgeEnds, revenueView } from '../game/bridges';
import { newCareer } from '../game/career';
import { buildDeck, cashSlide, coverSlide, earningsSlide, highlightsSlide, salesSlide, unitSlide, withDeck } from '../game/deck';
import { withLedger } from '../game/ledger';
import { ownedUnits } from '../game/units';
import { deserialize, serialize, startNextQuarter, type Session } from '../game/session';
import { volumeParts } from '../game/volume';

const cache = new Map<number, Session[]>();
/** The first nine quarters' results of a carefully played career. */
function career(seed: number): Session[] {
  if (!cache.has(seed)) {
    const [p, rng, out] = [deliberate(), new Rng(5), [] as Session[]];
    let s = newCareer(seed);
    for (let q = 0; q < 9; q++) {
      s = playOne(s, p, rng);
      out.push(s);
      s = startNextQuarter(s);
    }
    cache.set(seed, out);
  }
  return cache.get(seed)!;
}
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe('earnings slides', () => {
  it('books every change in volume under a cause, exactly', () => {
    for (const seed of [9, 20, 33])
      for (const s of career(seed)) {
        const { from, to } = bridgeEnds(s, 'year');
        for (const u of revenueBridge(from, to).units) {
          const [a, b] = [from.units.find((x) => x.id === u.id), to.units.find((x) => x.id === u.id)!];
          if (!a || a.revenue <= 0 || b.revenue <= 0) continue;
          const parts = volumeParts(a, b);
          expect(sum(Object.values(parts))).toBeCloseTo(u.volume, 6);
          // Once there is a year of booking, nothing is left without a name.
          if (s.records.length > 4) expect(parts.before ?? 0).toBeCloseTo(0, 6);
        }
      }
  });

  it('shows numbers that add up as read', () => {
    for (const seed of [9, 20, 33])
      for (const s of career(seed)) {
        const table = revenueView(s, 'year').table;
        const slides = ownedUnits(s.state).flatMap((u) => unitSlide(s, u.id) ?? []);
        for (const u of slides) {
          expect(sum(u.causes.map((c) => c.value)) + u.restValue).toBe(u.volume);
          expect(sum(u.rest.map((c) => c.value))).toBe(u.restValue);
          expect(sum(u.bridge.map((b) => b.value))).toBe(u.change);
          expect(u.change).toBe(table.find((r) => r.id === u.id)!.total);
          if (u.margin) expect(sum(u.margin.causes.map((c) => c.value)) + u.margin.rest).toBeCloseTo(u.margin.total, 6);
        }
        const h = highlightsSlide(s);
        const eps = h.metrics.find((m) => m.id === 'eps')!;
        expect(coverSlide(s).eps).toBe(eps.now);
        const track = h.guide!;
        expect(sum(track.quarters.map((x) => Number(x.eps.replace('$', '').replace('−', '-'))))).toBeCloseTo(Number(track.soFar.replace('$', '').replace('−', '-')), 6);
      }
  });

  it('never blames a catch-all, and reads the same after a save', () => {
    const s = career(20).at(-1)!;
    const slides = ownedUnits(s.state).map((u) => unitSlide(s, u.id)!);
    for (const c of slides.flatMap((u) => [...u.causes, ...u.rest])) expect(c.label).not.toMatch(/good luck|other|mix|undefined|:\w/i);
    const again = deserialize(serialize(s))!;
    expect(ownedUnits(again.state).map((u) => unitSlide(again, u.id))).toEqual(slides);
  });

  it('adds up the sales, earnings and cash slides, and keeps every deck', () => {
    let s = newCareer(20);
    const [p, rng] = [deliberate(), new Rng(5)];
    for (let q = 0; q < 6; q++) {
      s = withDeck(withLedger(playOne(s, p, rng)));
      const sales = salesSlide(s);
      expect(sales.from.value + sum(sales.bars.map((b) => b.value))).toBe(sales.to.value);
      const e = earningsSlide(s)!;
      expect(e.eps[0] + sum(e.rows.map((r) => r.eps))).toBeCloseTo(e.eps[1], 6);
      expect(e.margin[0] + sum(e.rows.map((r) => r.margin))).toBeCloseTo(e.margin[1], 6);
      // Unrounded, the parts' margin points make the whole change without a remainder to hide.
      for (const r of e.rows) if (r.inside) {
        expect(sum(r.inside.map((x) => x.eps))).toBeCloseTo(r.eps, 6);
        expect(sum(r.inside.map((x) => x.margin))).toBeCloseTo(r.margin, 6);
      }
      for (const r of e.rows.flatMap((x) => [x, ...(x.inside ?? [])])) if (r.kind === 'overlap') expect(r.note).toMatch(/Biggest in .+, moved most by .+ and .+\./);
      const cash = cashSlide(s);
      expect(sum(cash.sources.map((x) => x.value))).toBe(sum(cash.uses.map((x) => x.value)));
      expect(JSON.stringify(buildDeck(s))).not.toMatch(/undefined|NaN/);
      if (q < 5) s = startNextQuarter(s);
    }
    expect(s.decks!.map((d) => d.quarter)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(s.decks!.at(-1)).toEqual(JSON.parse(JSON.stringify(buildDeck(s))));
    expect(JSON.stringify(s.decks!.at(-1)).length).toBeLessThan(32000);
  });
});
