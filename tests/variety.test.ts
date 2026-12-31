/** Build 2B: no obvious answers, stated blind spots, fewer repeats (GAME_DESIGN.md §3d). */
import { describe, expect, it } from 'vitest';
import { blindSpot, factsOf, misses, shownFacts, tiltOf, unknownOf } from '../game/angles';
import { cover, FIRMS } from '../game/analysts';
import { careerMoment, newCareer, takeJob } from '../game/career';
import { CARD_DEFS, CORE_COOLDOWN, EVENT_COOLDOWN, UNIT_COOLDOWN, cardView, isCore } from '../game/cards';
import { CONSEQUENCES, CONSEQUENCE_CARDS, DRAWABLE, SITUATION_DEFS } from '../game/consequences';
import { coverSlide } from '../game/deck';
import { cardRead } from '../game/forecasts';
import { CUSTOMER_EVENTS } from '../game/events4';
import { COMPANY_EVENTS } from '../game/events5';
import { DAY_GAP, dayFrom, isDayQuarter } from '../game/investorday';
import { cardDecider } from '../game/priorities';
import { newSession, startNextQuarter, type Session } from '../game/session';
import { TURNS } from '../game/turns';
import { dealt } from '../bots/cards';
import { Rng } from '../engine/rng';
import { autopilot, playOne } from '../bots/players';

/** Every quarter's briefing in one autopilot tenure. */
function briefings(s: Session, seed: number): Session[] {
  const rng = new Rng(seed);
  const out = [s];
  while (s.phase === 'briefing') {
    s = startNextQuarter(playOne(s, autopilot, rng));
    if (s.phase === 'briefing') out.push(s);
  }
  return out;
}
const TENURES = [901, 902, 903, 904].map((seed) => briefings(newSession(seed), seed));
const NEW = { ...CUSTOMER_EVENTS, ...COMPANY_EVENTS };

describe('what each card turns on', () => {
  const s = TENURES[0]![8]!;
  const kinds = Object.keys(TURNS);
  // Some only come up for a reason that isn't there now: those get a plain card.
  const deal = (kind: string) => {
    try {
      return dealt(s, kind, new Rng(3), true);
    } catch {
      return { id: `8-${kind}`, kind, choice: null, unitId: 'industrial', rivalId: s.rivals[0]!.id, amount: 100, data: 1 };
    }
  };

  it('covers every situation and names only real answers', () => {
    const skip = ['raid', 'earlyWarning', 'takeoverRumor', 'activist', 'promiseMissed', 'refinance'];
    for (const k of [...Object.keys(DRAWABLE), ...Object.keys(CONSEQUENCE_CARDS)]) if (!skip.includes(k)) expect(kinds, k).toContain(k);
    for (const kind of kinds) {
      if (isCore(kind)) continue;
      const ids = ['pass', ...cardView(s, deal(kind)!).options.map((o) => o.id)];
      const t = TURNS[kind]!;
      for (const p of [t.clue.pull, ...Object.values(t.fits ?? {}), ...Object.values(t.on ?? {})]) for (const id of Object.keys(p!)) expect(ids, `${kind}: ${id}`).toContain(id);
    }
  });

  it('fills in every name, and says what nobody knows', () => {
    for (const kind of kinds) {
      const c = deal(kind);
      if (!c) continue;
      const said = [...shownFacts(s, c).map((f) => f.text), unknownOf(s, c)!];
      for (const x of said) expect(x, kind).toMatch(/^[^{}]{12,}[.”]$/);
    }
  });

  it('gives every leader a blind spot, and it is really left out of their numbers', () => {
    for (const kind of kinds) {
      const c = deal(kind);
      if (!c) continue;
      const t = { ...s, cards: [c] };
      const r = cardRead(t, c.id);
      for (const e of [r.lead.exec, r.second?.exec]) {
        if (!e) continue;
        expect(blindSpot(t, c, e).length, kind).toBeGreaterThan(10);
        // What they miss is part of the whole, never all of it plus more.
        const facts = factsOf(t, c);
        const seen = tiltOf(t, c, 'pass', (f) => !misses(t, c, e, f)) + tiltOf(t, c, 'pass', (f) => misses(t, c, e, f));
        expect(seen).toBeCloseTo(tiltOf(t, c, 'pass'), 9);
        expect(facts.length).toBeGreaterThan(0);
      }
    }
  });

  it('reads both ways: the same card has different clues at different times', () => {
    const texts = new Set(Array.from({ length: 24 }, (_, q) => factsOf({ ...s, seed: s.seed + q }, { ...deal('paymentTerms')!, id: `${q}-paymentTerms` })[0]!.level));
    expect(texts.size).toBe(2);
  });

  it('adds about 25 situations, several with three answers or a follow-up', () => {
    const drawn = Object.values(NEW).filter((d) => d.group === 'event');
    expect(drawn.length).toBeGreaterThanOrEqual(25);
    const three = Object.keys(NEW).filter((k) => cardView(s, deal(k)!).options.length >= 3);
    expect(three.length).toBeGreaterThanOrEqual(8);
    for (const k of ['distributorRevolt', 'startupOffer', 'banDecided', 'founderLeaves']) expect(CONSEQUENCE_CARDS[k]).toBeDefined();
    expect(CONSEQUENCES.distributorsHitBack!.resolve(s, { kind: 'distributorsHitBack', fireAt: 9, chance: 1, roll: 0, cause: { quarter: 7, title: 'x', choice: 'y' } }, true)).toEqual({ card: 'distributorRevolt' });
  });
});

describe('fewer repeats', () => {
  it('still at most two cards a quarter', () => {
    for (const s of TENURES.flat()) expect(s.cards.filter((c) => !c.camp).length).toBeLessThanOrEqual(2);
  });

  it('keeps the same question about the same unit away for years, and the same lever for quarters', () => {
    for (const t of TENURES) {
      const last: Record<string, number> = {};
      for (const s of t)
        for (const c of s.cards) {
          if (!isCore(c.kind) || c.kind === 'refinance' || c.kind === 'rdOpening') continue;
          const gap = (k: string) => s.quarter - (last[k] ?? -99);
          expect(gap(c.kind), c.kind).toBeGreaterThan(CORE_COOLDOWN[c.kind] ?? 3);
          if (CARD_DEFS[c.kind].perUnit) expect(gap(`${c.kind}|${c.unitId}`), `${c.kind} ${c.unitId}`).toBeGreaterThan(UNIT_COOLDOWN);
          last[c.kind] = last[`${c.kind}|${c.unitId}`] = s.quarter;
        }
    }
  });

  it('remembers the cards you have seen after a job change, and when you last held an Investor Day', () => {
    let moved = 0;
    for (let seed = 1; seed < 40 && moved < 3; seed++) {
      let s = newCareer(seed);
      const rng = new Rng(seed);
      for (;;) {
        s = playOne(s, autopilot, rng);
        if (careerMoment(s)) break;
        s = startNextQuarter(s);
        if (s.phase !== 'briefing') break;
      }
      const offer = careerMoment(s)?.offers[0];
      if (!offer) continue;
      moved++;
      const start = 4 * Math.ceil(s.quarter / 4);
      const seen = Object.fromEntries(Object.entries(s.dealt).map(([k, q]) => [k, q - start]));
      let t = takeJob(s, offer.rivalId);
      const days = Array.from({ length: s.quarter + 1 }, (_, q) => q).filter((q) => isDayQuarter(q, dayFrom(s)));
      if (days.length) expect(dayFrom(t) - (days.at(-1)! - start)).toBeGreaterThanOrEqual(DAY_GAP);
      expect(dayFrom(t) % 4).toBe(0);
      for (; t.phase === 'briefing' && t.quarter < 8; t = startNextQuarter(playOne(t, autopilot, rng)))
        for (const c of t.cards) if (DRAWABLE[c.kind] && !['raid', 'earlyWarning', 'takeoverRumor', 'activist'].includes(c.kind) && !c.camp && c.kind in seen) expect(t.quarter - seen[c.kind]!, `${seed}: ${c.kind}`).toBeGreaterThan(EVENT_COOLDOWN);
    }
    expect(moved).toBe(3);
  }, 120_000);

  it('never gives the same reason for the results two quarters running without saying so', () => {
    for (const t of TENURES) {
      let was = '';
      for (const s of t.slice(1)) {
        const now = coverSlide(s).headline.replace(/^[^,]*(, against[^,]*)?, /, '');
        if (/driven by|led by/.test(now)) expect(now).not.toBe(was);
        was = now;
      }
    }
  });

  it('has each analyst talk about what they say they look at, and no two alike', () => {
    for (const s of TENURES.flat().filter((x) => x.records.length)) {
      const calls = cover(s).calls;
      expect(new Set(calls.map((c) => c.reason)).size).toBe(FIRMS.length);
      expect(calls.find((c) => c.id === 'pell')!.reason).toMatch(/debt|cash/i);
      expect(calls.find((c) => c.id === 'hartwell')!.reason).toMatch(/^Operating margin/);
    }
  });

  it('doesn’t give the team’s pick away in the briefing', () => {
    const s = TENURES[0]![5]!;
    for (const c of s.cards) for (const o of cardView(s, c).options) expect(cardDecider(s, c)).not.toContain(o.label);
    expect(Object.keys(SITUATION_DEFS).length).toBeGreaterThan(80);
  });
});
