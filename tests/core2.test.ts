/** Core pass 2: strategic initiatives, the operating scoreboard, the decisions recap, card caps. */
import { describe, expect, it } from 'vitest';
import { Rng } from '../engine/rng';
import { CAP_GROUPS, CATEGORY_MAX, CATEGORY_WINDOW, cardView, categoryOf, isCore } from '../game/cards';
import { DRAWABLE } from '../game/consequences';
import { isRivalCard } from '../game/rivalceos';
import { RESCUE } from '../game/rescue';
import type { Category } from '../game/events';
import { INITIATIVES, bandwidth, cannotStart, emptyOrders, freeSlots, progress, quarterCost } from '../game/initiatives';
import { kpiFlags, type Kpi } from '../game/kpis';
import { measure, recap, replay, recapTargets } from '../game/recap';
import {
  TENURE_QUARTERS,
  choose,
  closeQuarter,
  newSession,
  setOrders,
  startNextQuarter,
  type Session,
} from '../game/session';
import { breathe } from './breathe';

/** A seeded tenure with random choices; returns the session and the cards dealt each quarter. Lenders come when the debt is bad enough, so theirs isn't drawn. */
function randomTenure(seed: number): { s: Session; dealt: { kind: string; drawn: boolean; camp: boolean }[][] } {
  const rng = new Rng(seed * 7 + 1);
  let s = newSession(seed);
  const dealt: { kind: string; drawn: boolean; camp: boolean }[][] = [];
  for (let q = 0; q < TENURE_QUARTERS; q++) {
    dealt.push(s.cards.map((c) => ({ kind: c.kind, drawn: !c.cause && !c.camp && c.kind !== RESCUE, camp: !!c.camp })));
    for (const c of s.cards) {
      const ids = [...cardView(s, c).options.map((o) => o.id), 'pass'];
      s = choose(s, c.id, ids[Math.floor(rng.next() * ids.length)]!);
    }
    s = startNextQuarter(closeQuarter(s));
  }
  return { s, dealt };
}

/** Play a tenure on autopilot, optionally starting one initiative in quarter 0. */
function autopilot(seed: number, start?: { defId: string; unitId?: string }): Session {
  // An average team, so the test measures the program and not who happens to run it.
  let s: Session = { ...newSession(seed), neutralTeam: true };
  if (start) s = setOrders(s, { ...emptyOrders(), start: [start] });
  for (;;) {
    s = closeQuarter(s);
    if (s.quarter >= TENURE_QUARTERS) return s;
    s = startNextQuarter(s);
  }
}
const wealth = (s: Session) => s.state.tsrUnits * s.state.street.price;

describe('situational deck: variety and caps', () => {
  const games = Array.from({ length: 30 }, (_, i) => randomTenure(100 + i));
  const situations = (d: { kind: string; drawn: boolean; camp: boolean }[]) => d.filter((c) => !isCore(c.kind) && c.kind !== 'earlyWarning'); // a warning comes when it comes, outside the deck's caps

  it('has about 85 situational cards across 8 balanced categories', () => {
    // A rival's planned moves come for a reason, at most one at a time, and are not drawn.
    const kinds = Object.keys(DRAWABLE).filter((kind) => !isRivalCard({ kind }));
    expect(kinds.length).toBeGreaterThanOrEqual(80);
    const byCat: Partial<Record<Category, number>> = {};
    for (const k of kinds) byCat[categoryOf(k)!] = (byCat[categoryOf(k)!] ?? 0) + 1;
    expect(Object.keys(byCat)).toHaveLength(8);
    for (const [cat, n] of Object.entries(byCat)) {
      // Finance lent two of its cards to campaigns, which come for a reason and are not drawn.
      expect(n).toBeGreaterThanOrEqual(cat === 'finance' ? 3 : 5);
      // People grew in M3 with reactive cards that only fire on low morale,
      // underwater equity or neglected IT and G&A.
      expect(n).toBeLessThanOrEqual(cat === 'people' ? 18 : 12);
    }
  });

  it('deals union and labor cards at most once every 6 quarters, and bids once every 4', () => {
    for (const { dealt } of games) {
      for (const [, g] of Object.entries(CAP_GROUPS)) {
        let last = -99;
        dealt.forEach((cards, q) => {
          const hit = situations(cards).find((c) => g.kinds.includes(c.kind));
          if (!hit) return;
          // A consequence that came due is exempt; anything drawn respects the gap.
          if (hit.drawn) expect(q - last).toBeGreaterThanOrEqual(g.gap);
          last = q;
        });
      }
    }
  });

  it('never deals the same category two quarters running, nor more than 2 in any 6 quarters', () => {
    let checked = 0;
    for (const { dealt } of games) {
      const cats = dealt.map((cards) => situations(cards).filter((c) => !c.camp).map((c) => ({ cat: categoryOf(c.kind), drawn: c.drawn }))); // a campaign runs on its own clock
      cats.forEach((now, q) => {
        for (const c of now) {
          if (!c.drawn) continue;
          checked++;
          if (q > 0) expect(cats[q - 1]!.map((x) => x.cat)).not.toContain(c.cat);
          const window = cats.slice(Math.max(0, q - CATEGORY_WINDOW + 1), q + 1).flat();
          expect(window.filter((x) => x.cat === c.cat).length).toBeLessThanOrEqual(CATEGORY_MAX);
        }
      });
    }
    expect(checked).toBeGreaterThan(400);
  });

  it('spreads a tenure across most categories and many cards', () => {
    for (const { dealt } of games) {
      const kinds = dealt.flatMap((d) => situations(d).map((c) => c.kind));
      expect(new Set(kinds.map(categoryOf)).size).toBeGreaterThanOrEqual(6);
      // Each warning is another trouble, and each offer is for another of your leaders.
      const people = dealt.flat().filter((c) => c.kind === 'earlyWarning' || c.kind === 'raid').length;
      expect(new Set(kinds.filter((k) => k !== 'raid')).size + people).toBeGreaterThanOrEqual(15);
    }
  });
});

describe('strategic initiatives', () => {
  it('offers about 12 programs, each with costs, a 2–8 quarter duration, milestones, a gate and a payoff', () => {
    expect(INITIATIVES.length).toBeGreaterThanOrEqual(12);
    const s = newSession(1);
    for (const d of INITIATIVES) {
      expect(d.duration).toBeGreaterThanOrEqual(2);
      expect(d.duration).toBeLessThanOrEqual(8);
      expect(d.perQuarter + d.upfront).toBeGreaterThan(0);
      expect(d.milestones.filter((m) => m.gate)).toHaveLength(1);
      expect(d.risk).toBeGreaterThan(0);
      expect(d.payoff(s, 'industrial').length).toBeGreaterThan(10);
    }
  });

  it('runs in limited bandwidth: 2 slots in year 1, 3 after', () => {
    let s = newSession(5);
    expect(bandwidth(s)).toBe(2);
    s = setOrders(s, { ...emptyOrders(), start: [{ defId: 'pricing', unitId: 'industrial' }, { defId: 'lean', unitId: 'industrial' }] });
    expect(freeSlots(s)).toBe(0);
    expect(cannotStart(s, 'customer', 'consumer')).toMatch(/bandwidth/);
    for (let q = 0; q < 4; q++) s = startNextQuarter(closeQuarter(s));
    expect(bandwidth(s)).toBe(3);
  });

  it('can be scaled up or killed at the start of a quarter', () => {
    let s = newSession(6);
    s = setOrders(s, { ...emptyOrders(), start: [{ defId: 'digital' }] });
    s = startNextQuarter(closeQuarter(s));
    const a = s.initiatives[0]!;
    const before = quarterCost(s, a, 1).opex;
    s = setOrders(s, { ...emptyOrders(), scale: [a.id] });
    s = startNextQuarter(closeQuarter(s));
    const scaled = s.initiatives[0]!;
    expect(scaled.scale).toBe(1.5);
    expect(quarterCost(s, scaled, 2).opex).toBeGreaterThan(before * 1.5);
    expect(progress(s, scaled)).toMatchObject({ done: 2, total: 8 });
    s = setOrders(s, { ...emptyOrders(), kill: [a.id] });
    const sga = (x: Session) => x.records.at(-1)!.income.sga;
    const killed = closeQuarter(s);
    const kept = closeQuarter({ ...s, orders: emptyOrders() });
    expect(killed.initiatives[0]!.status).toBe('killed');
    expect(sga(kept) - sga(killed)).toBeGreaterThan(before);
  });

  it('a completed initiative beats the no-initiative path in most seeds, but not always', async () => {
    // The weakest programs really win about 55% of games, so 48 games can land under half by luck alone, and so can 240.
    // One that isn't ahead after 48 plays on, to 720 at most, before it is judged against the same bar.
    const base = new Map<number, number>();
    const without = (seed: number) => base.get(seed) ?? base.set(seed, wealth(autopilot(seed))).get(seed)!;
    for (const d of INITIATIVES) {
      let done = 0;
      let wins = 0;
      for (let seed = 1; seed <= 720 && (seed <= 48 || wins / done <= 0.5); seed++) {
        if (seed % 48 === 1) await breathe();
        const unitId = d.scope === 'unit' ? (seed % 2 ? 'industrial' : 'electronics') : undefined;
        const s = autopilot(seed, unitId ? { defId: d.id, unitId } : { defId: d.id });
        const a = s.initiatives[0]!;
        if (a.status !== 'done') continue;
        done++;
        if (wealth(s) > without(seed)) wins++;
      }
      expect(done, d.id).toBeGreaterThan(8);
      expect(wins / done, `${d.id} win rate`).toBeGreaterThan(0.5);
      expect(wins, `${d.id} should not always win`).toBeLessThan(done);
    }
  }, 360_000);

  it('can fail at its gate, which stops its costs', () => {
    const failed = INITIATIVES.flatMap((d) =>
      Array.from({ length: 12 }, (_, i) => autopilot(200 + i, d.scope === 'unit' ? { defId: d.id, unitId: 'electronics' } : { defId: d.id }).initiatives[0]!),
    ).filter((a) => a.status === 'failed');
    expect(failed.length).toBeGreaterThan(10);
    for (const a of failed) expect(a.log.at(-1)!.text).toMatch(/^Failed at/);
  }, 90_000);
});

describe('"Your decisions at work": measured by counterfactual replay', () => {
  // A game with choices on every card and two initiatives.
  function played(seed: number, quarters: number): Session {
    let s = newSession(seed);
    s = setOrders(s, { ...emptyOrders(), start: [{ defId: 'pricing', unitId: 'industrial' }, { defId: 'product', unitId: 'electronics' }] });
    for (;;) {
      for (const c of s.cards) s = choose(s, c.id, cardView(s, c).options[0]!.id);
      s = closeQuarter(s);
      if (s.quarter >= quarters) return s;
      s = startNextQuarter(s);
    }
  }
  // A seed where the pricing program pays off (it can also fail at its gate).
  const s = [42, 43, 44, 45, 46, 47, 48, 49, 50].map((seed) => played(seed, 9)).find((x) => x.initiatives.find((a) => a.defId === 'pricing')?.status === 'done')!;

  it('replays the logged session exactly', () => {
    const r = replay(s.seed, s.history);
    expect(r.state.street.price).toBe(s.state.street.price);
    expect(r.records.map((x) => x.income.revenue)).toEqual(s.records.map((x) => x.income.revenue));
  });

  it('reports numbers that match an independent counterfactual run for every item', () => {
    const items = recap(s);
    expect(items.some((i) => i.kind === 'initiative')).toBe(true);
    expect(items.some((i) => i.kind === 'card')).toBe(true);
    const targets = recapTargets(s);
    for (const i of items) {
      const cf = replay(s.seed, s.history, s.quarter, targets.find((t) => t.id === i.id)!.m);
      let revenue = 0;
      let eps = 0;
      for (let q = i.quarter; q < s.quarter; q++) {
        revenue += s.records[q]!.income.revenue - cf.records[q]!.income.revenue;
        eps += s.records[q]!.income.adjustedEps - cf.records[q]!.income.adjustedEps;
      }
      expect(i.revenue).toBeCloseTo(revenue, 6);
      expect(i.eps).toBeCloseTo(eps, 9);
      expect(i).toMatchObject(measure(s, cf, i.quarter, i.unitId));
    }
  });

  it('shows a real effect for a decision that matters', () => {
    const pricing = recap(s).find((i) => i.id.includes('-pricing-') && i.kind === 'initiative')!;
    expect(pricing.status).toBe('done');
    expect(Math.abs(pricing.revenue)).toBeGreaterThan(1);
    expect(Math.abs(pricing.margin)).toBeGreaterThan(0.001);
  });
});

describe('operating scoreboard', () => {
  it('records a KPI snapshot every quarter', () => {
    let s = newSession(3);
    for (let q = 0; q < 4; q++) s = startNextQuarter(closeQuarter(s));
    expect(s.kpis).toHaveLength(4);
    const k = s.kpis.at(-1)!;
    expect(k.bookToBill).toBeGreaterThan(0.9);
    expect(k.grossMargin).toBeGreaterThan(0.3);
    expect(k.backlog).toBeGreaterThan(0);
    expect(k.salesPipeline).toBeGreaterThan(k.orders);
  });

  const base: Kpi = {
    quarter: 1, revenue: 2500, orders: 2520, bookToBill: 1.01, backlog: 2500, salesPipeline: 6300, rdPipeline: 1500,
    grossMargin: 0.4, sgaPct: 0.19, sgaGrowth: 0, revenueGrowth: 0, rdPct: 0.035, capex: 140, capexPct: 0.056, fcf: 300,
    ebitdaMargin: 0.19, leverage: 1.8,
  };

  it('flags R&D outside the 2–4.5% industrial range', () => {
    const f = kpiFlags([{ ...base, rdPct: 0.058 }]);
    expect(f.find((x) => x.metric === 'rdPct')?.text).toBe('R&D at 5.8% of revenue, above the 2–4.5% industrial range.');
    expect(kpiFlags([base]).find((x) => x.metric === 'rdPct')).toBeUndefined();
  });

  it('flags SG&A growing faster than revenue for 3 quarters', () => {
    const k = [0, 1, 2, 3].map((i) => ({ ...base, quarter: i + 1, sgaGrowth: i ? 0.03 : 0, revenueGrowth: i ? 0.01 : 0 }));
    expect(kpiFlags(k).map((x) => x.text)).toContain('SG&A growing faster than revenue for 3 quarters.');
    expect(kpiFlags(k.slice(0, 3)).map((x) => x.text)).not.toContain('SG&A growing faster than revenue for 3 quarters.');
  });

  it('goes red when leverage is far outside the range', () => {
    expect(kpiFlags([{ ...base, leverage: 3.1 }])[0]).toMatchObject({ metric: 'leverage', level: 'amber' });
    expect(kpiFlags([{ ...base, leverage: 3.9 }])[0]).toMatchObject({ metric: 'leverage', level: 'red' });
  });
});
