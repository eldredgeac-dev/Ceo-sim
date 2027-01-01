import { describe, expect, it } from 'vitest';
import { deliberate, playOne } from '../bots/players';
import { PRODUCTS } from '../data/products';
import { Rng } from '../engine/rng';
import { newCareer } from '../game/career';
import { costView } from '../game/costs';
import { buildDeck, withDeck } from '../game/deck';
import { money } from '../game/format';
import { withLedger } from '../game/ledger';
import { cfoPick, priceOf, setDealPick } from '../game/mna';
import { HOMES, RIVAL_SPECS } from '../game/rivals';
import { closeQuarter, startNextQuarter, type Session } from '../game/session';

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
/** Nine quarters of a carefully played career. */
function career(seed: number): Session[] {
  const [p, rng, out] = [deliberate(), new Rng(5), [] as Session[]];
  let s = newCareer(seed);
  for (let q = 0; q < 9; q++) {
    s = withDeck(withLedger(playOne(s, p, rng)));
    out.push(s);
    s = startNextQuarter(s);
  }
  return out;
}

describe('the livelier earnings slides', () => {
  it('match “Where the money goes”, never run longer than the old deck, and keep to three products', () => {
    for (const s of career(21)) {
      const d = buildDeck(s);
      const w = d.show!;
      const costs = costView(s, 'year')!;
      for (const row of w.costs.lines) {
        const line = costs.lines.find((l) => l.id === row.id)!;
        expect(row.now).toBe(money(line.now.dollars));
        expect(row.share).toBe(`${(100 * line.now.share).toFixed(1)}¢`);
      }
      // Each column is the whole $1 of sales: four costs and what was left.
      for (const c of w.costs.columns) expect(c.cogs + c.sga + c.rd + c.depreciation + c.operating).toBeCloseTo(1, 6);
      const last = w.costs.columns.at(-1)!;
      expect(last.operating).toBeCloseTo(costs.lines.find((l) => l.id === 'operating')!.now.share, 6);
      expect(w.sales.at(-1)!.text).toBe(w.total);
      expect(Math.abs(sum(w.mix.map((m) => m.sales)) - w.sales.at(-1)!.value)).toBeLessThanOrEqual(w.mix.length);

      expect(w.order[0]).toBe('cover');
      expect(w.order.at(-1)).toBe('outlook');
      expect(new Set(w.order).size).toBe(w.order.length);
      expect(w.order.length).toBeLessThanOrEqual(5 + (d.earnings ? 1 : 0) + d.units.length + (d.news.length ? 1 : 0) + (d.campaign ? 1 : 0));
      expect(w.products.length).toBeLessThanOrEqual(3);
      expect(JSON.stringify(w)).not.toMatch(/undefined|NaN/);
      if (w.mood === 'launch') expect(w.order[1]).toBe('products');
      if (w.mood === 'miss') expect(w.order[1]).toBe('earnings');
    }
  });

  it('gives every company you can run its own products, with no name used twice', () => {
    const names: string[] = [];
    for (const ticker of new Set([...HOMES, ...RIVAL_SPECS].map((c) => c.ticker))) {
      for (const unit of ['industrial', 'electronics', 'consumer']) {
        const shelf = PRODUCTS[ticker]?.[unit];
        expect(shelf, `${ticker} ${unit}`).toBeTruthy();
        expect([shelf!.labs.length, shelf!.push.length]).toEqual([4, 2]);
        names.push(...[shelf!.star, ...shelf!.labs, ...shelf!.push].map((p) => p[0].toLowerCase()));
      }
    }
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it('leads with the deal when you buy a company, and names it with its price', () => {
    let s = newCareer(1);
    while (!s.offer) s = startNextQuarter(closeQuarter(s));
    // The bid wins, whatever the odds.
    const offer = { ...s.offer, bidRoll: 0, voteRoll: 0 };
    const pick = cfoPick(s, offer);
    const show = withDeck(withLedger(closeQuarter(setDealPick({ ...s, offer }, pick)))).decks!.at(-1)!.show!;
    expect(show.mood).toBe('deal');
    expect(show.order.slice(0, 2)).toEqual(['cover', 'deal']);
    expect(show.cover.note).toBe(`We bought ${offer.name} for ${money(priceOf(offer, pick.bid))}`);
  });
});
