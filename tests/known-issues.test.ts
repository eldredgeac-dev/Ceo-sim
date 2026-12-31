/**
 * The core pass 2 playtest's known issues (GAME_DESIGN.md §16), fixed after M2: option order,
 * deliberate play vs the rivals, and the R&D level as an opening decision.
 */
import { breathe } from './breathe';
import { describe, expect, it } from 'vitest';
import { defaultEngineParams as P, defaultStreetParams as SP } from '../data/industrial';
import { baselineDecisions, playQuarter } from '../engine/sim';
import { expectedGrowth } from '../engine/street';
import { generateShockPath } from '../engine/macro';
import { CARD_DEFS, PRICE_IN_LINE, cardView, isCore, openingBrief, rdFlagContext } from '../game/cards';
import { SITUATION_DEFS } from '../game/consequences';
import { kpiFlags } from '../game/kpis';
import { RIVAL_PROGRESS, newRivals, stepRivals } from '../game/rivals';
import { autopilot, deliberate, headToHead, positional, random } from '../bots/players';
import { playAll } from './play';
import {
  TENURE_QUARTERS,
  choose,
  closeQuarter,
  newSession,
  resolveCards,
  shocksFor,
  startNextQuarter,
  type CardState,
  type Session,
} from '../game/session';

/** Autopilot tenures, keeping every briefing. */
function briefings(seed: number): Session[] {
  const out: Session[] = [];
  let s = newSession(seed);
  for (;;) {
    out.push(s);
    s = closeQuarter(s);
    if (s.quarter >= TENURE_QUARTERS) return out;
    s = startNextQuarter(s);
  }
}

describe('1. option order: shuffled, so no fixed position is a strategy', () => {
  const shown = Array.from({ length: 12 }, (_, i) => briefings(300 + i))
    .flat()
    .flatMap((s) => s.cards.filter((c) => !isCore(c.kind) && !c.camp).map((c) => ({ s, c })));

  it('shows each situation’s options in a per-card order: the same set, the same every time', () => {
    expect(shown.length).toBeGreaterThan(150);
    for (const { s, c } of shown) {
      const authored = SITUATION_DEFS[c.kind]!.view(s, c).options.map((o) => o.id);
      const a = cardView(s, c).options.map((o) => o.id);
      expect([...a].sort()).toEqual([...authored].sort());
      expect(cardView(s, c).options.map((o) => o.id)).toEqual(a);
    }
  });

  it('puts the option written first in first place only about as often as chance', () => {
    let same = 0;
    let chance = 0;
    for (const { s, c } of shown) {
      const authored = SITUATION_DEFS[c.kind]!.view(s, c).options;
      if (cardView(s, c).options[0]!.id === authored[0]!.id) same++;
      chance += 1 / authored.length;
    }
    expect(same / shown.length).toBeLessThan(chance / shown.length + 0.12);
    expect(same / shown.length).toBeGreaterThan(chance / shown.length - 0.12);
  });

  it('keeps core-lever scales in order (low to high)', () => {
    const s = newSession(5);
    const c: CardState = { id: '0-pricing', kind: 'pricing', unitId: 'industrial', choice: null };
    const steps = cardView(s, c).options.map((o) => Number(o.id.slice(1)));
    expect(steps).toEqual([...steps].sort((a, b) => Math.abs(a) - Math.abs(b)));
  });
});

describe('2. deliberate play beats the rivals; autopilot, random and fixed rules do not', () => {
  it('a price raise above what rivals do loses extra share, and the forecast shows it', () => {
    const s = newSession(8);
    const card = (x: number): CardState => ({ id: 'x-pricing', kind: 'pricing', unitId: 'industrial', choice: `p${x}` });
    const loss = (x: number) => resolveCards(s, [card(x)], true).decisions.extras?.units?.industrial?.shareLoss ?? 0;
    expect(loss(PRICE_IN_LINE)).toBe(0);
    expect(loss(0.06)).toBeGreaterThan(0.05);
  });

  it('rivals do not drift up behind the player’s prices; they only recover from their own cuts', () => {
    const rivals = newRivals('expansion');
    const shocks = (q: number) => shocksFor(11, q);
    const after = stepRivals(rivals, 11, TENURE_QUARTERS, 0, shocks, {}, [], []);
    for (const r of after) for (const u of r.state.units) expect(u.priceIndex).toBeCloseTo(1, 6);
    const cut = stepRivals(rivals, 11, TENURE_QUARTERS, 0, shocks, { bramwell: { industrial: -0.04 } }, [], []);
    const next = stepRivals(cut, 11, TENURE_QUARTERS, 1, shocks, {}, [], []);
    const idx = (rs: typeof rivals) => rs.find((r) => r.id === 'bramwell')!.state.units.find((u) => u.id === 'industrial')!.priceIndex;
    expect(idx(cut)).toBeLessThan(0.97);
    expect(idx(next)).toBeGreaterThan(idx(cut));
  });

  it('the rivals’ managements improve too', () => {
    expect(RIVAL_PROGRESS.margin).toBeGreaterThan(0);
    expect(RIVAL_PROGRESS.trend).toBeGreaterThan(0);
  });

  it('the Street’s growth view looks through price: volume growth, not price-driven revenue', () => {
    const flat = Array.from({ length: 5 }, (_, i) => ({ revenue: 100 * Math.pow(1.04, i / 4), volume: 100, adjEps: 1, adjEbitda: 20, point: newSession(1).before[0]! }));
    const real = flat.map((t) => ({ ...t, volume: t.revenue }));
    const g = (t: typeof flat) => expectedGrowth(0.03, t, 0, 0.6, SP, 0).expected;
    expect(g(real)).toBeGreaterThan(g(flat) + 0.02 * SP.growthSmoothing); // the view moves slowly toward the 4% growth
  });

  it('credibility tops out at 0.95, whatever the call adds', () => {
    const world = generateShockPath(3, 4, 2);
    let s = newSession(3).state;
    for (let q = 0; q < 4; q++) {
      const d = { ...baselineDecisions(s), call: { sandbag: 0.036, credibility: 0.4, sentiment: 0 } };
      const out = playQuarter(s, d, world.shocks[q]!, P, SP);
      expect(out.record.credibility).toBeLessThanOrEqual(0.95);
      s = out.state;
    }
  });

  it('over the same worlds, deliberate play beats autopilot, random play and the first option everywhere', async () => {
    const seeds = Array.from({ length: 60 }, (_, i) => 700 + i);
    const d = await playAll(deliberate(), seeds);
    const mean = (rs: { edge: number }[]) => rs.reduce((a, r) => a + r.edge, 0) / rs.length;
    expect(mean(d)).toBeGreaterThan(0);
    for (const p of [autopilot, random, positional(0, 'First')]) {
      await breathe();
      const rs = await playAll(p, seeds);
      expect(headToHead(d, rs), p.name).toBeGreaterThanOrEqual(0.6);
      expect(mean(rs), p.name).toBeLessThan(mean(d));
    }
    await breathe();
    // Autopilot is only as good as the team running it (M4): a weak team loses to the rivals, a strong one roughly keeps up.
    const weak = mean(await playAll({ ...autopilot, start: { team: 'weak' } }, seeds));
    const strong = mean(await playAll({ ...autopilot, start: { team: 'strong' } }, seeds));
    expect(weak).toBeLessThan(-0.02);
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThan(mean(d) + 0.03);
  }, 1_800_000);
});

describe('3. the R&D level is an opening decision', () => {
  it('Y1 Q2 deals the R&D you inherited, and that briefing explains it', () => {
    expect(newSession(21).cards.map((c) => c.kind)).not.toContain('rdOpening');
    expect(openingBrief(newSession(21))).toBeNull();
    const s = startNextQuarter(closeQuarter(newSession(21)));
    expect(s.cards.map((c) => c.kind)).toContain('rdOpening');
    expect(openingBrief(s)).toMatch(/R&D runs at \d\.\d% of revenue, above the 2\.0%–4\.5% industrial range/);
    const v = cardView(s, s.cards.find((c) => c.kind === 'rdOpening')!);
    expect(v.options.map((o) => o.id).sort()).toEqual(['double', 'refocus', 'trim']);
    expect(v.passLabel).toBe('Keep the bet');
    expect(CARD_DEFS.rdOpening.priority(s)).toBe(0);
  });

  it('is never dealt again after Q2, and the briefing line goes away', () => {
    const all = briefings(22);
    expect(all.slice(2).every((s) => !s.cards.some((c) => c.kind === 'rdOpening'))).toBe(true);
    expect(all.slice(2).every((s) => openingBrief(s) === null)).toBe(true);
  });

  it('keeping the bet: the scoreboard flag names your own call instead of flagging it cold', () => {
    let s = newSession(23);
    s = startNextQuarter(closeQuarter(s));
    // Before the call is made, the flag says whose bet it is.
    expect(rdFlagContext(s)).toMatch(/predecessor’s bet/);
    s = startNextQuarter(closeQuarter(choose(s, '1-rdOpening', 'pass')));
    const f = kpiFlags(s.kpis, { rd: rdFlagContext(s) }).find((x) => x.metric === 'rdPct')!;
    expect(f.text).toMatch(/Your call in Y1 Q2: you kept the inherited bet/);
    expect(f.level).toBe('amber');
  });

  it('trimming or refocusing brings R&D inside the industrial range', () => {
    for (const choice of ['trim', 'refocus']) {
      let s = newSession(24);
      s = choose(startNextQuarter(closeQuarter(s)), '1-rdOpening', choice);
      for (let q = 0; q < 3; q++) s = startNextQuarter(closeQuarter(s));
      expect(s.kpis.at(-1)!.rdPct, choice).toBeLessThan(0.045);
      expect(kpiFlags(s.kpis, { rd: rdFlagContext(s) }).some((x) => x.metric === 'rdPct'), choice).toBe(false);
    }
  });
});
