import { describe, expect, it } from 'vitest';
import { BACKGROUNDS, LABELS, NEUTRAL, PERKS, SKILL_IDS, type CeoSkills } from '../data/ceo';
import { deliberate, playOne } from '../bots/players';
import { Rng } from '../engine/rng';
import { goalDraft } from '../game/board';
import { careerMoment, newCareer, stay, takeJob } from '../game/career';
import { careerQuarter, deedsOf, labelsNow, learnedNow, levers, perkOffers, perkOpen, perkPicked, raisedBy, setPerk, skillEffect, type Lesson } from '../game/ceo';
import { bandwidth, effectiveRisk, initiativeDef } from '../game/initiatives';
import { market } from '../game/execs';
import { presidentMarket } from '../game/presidents';
import { exposure } from '../game/exposure';
import { replayFrom } from '../game/recap';
import { readSave } from '../game/saves';
import { dayOne, newSession, report, serialize, startNextQuarter, type Session } from '../game/session';
import { VENTURES, trialOdds } from '../game/ventures';

const next = (s: Session) => (careerMoment(s) ? stay(s) : startNextQuarter(s));
/** A careful career, played to the briefing of quarter `q`. */
const played = (seed: number, q: number, s = newCareer(seed)): Session => {
  const [p, rng] = [deliberate(), new Rng(seed)];
  while (s.quarter < q) s = next(playOne(s, p, rng));
  return s;
};
const skilled = (s: Session, x: Partial<CeoSkills>): Session => ({ ...s, ceo: { ...s.ceo!, skills: { ...s.ceo!.skills, ...x } } });
const SEED = 7;
const year3 = played(SEED, 8);

describe('you', () => {
  it('a game without a CEO of its own plays as it always did', () => {
    const s = newSession(SEED);
    expect(s.ceo).toBeUndefined();
    expect(levers(s)).toEqual(NEUTRAL);
    expect(levers({ ceo: { skills: { ops: 50, ir: 50, growth: 50, people: 50 }, perks: [], labels: [] } })).toEqual(NEUTRAL);
    const after = report(s);
    expect(after.ceo).toBeUndefined();
    expect(after.history[0]!.ceo).toBeUndefined();
  });

  it('every background starts with the same total, one strength and one weakness', () => {
    const total = (k: CeoSkills) => SKILL_IDS.reduce((a, id) => a + k[id], 0);
    for (const b of BACKGROUNDS) {
      expect(total(b.skills)).toBe(total(BACKGROUNDS[0]!.skills));
      expect(Math.max(...Object.values(b.skills))).toBe(b.skills[b.strong]);
      expect(Math.min(...Object.values(b.skills))).toBe(b.skills[b.weak]);
      expect(newCareer(SEED, undefined, b.id).ceo!.skills).toEqual(b.skills);
    }
    expect(new Set(BACKGROUNDS.map((b) => b.weak)).size).toBe(4);
  });

  it('each skill moves what it says it does', () => {
    const s = year3;
    const risk = (x: Session, id: string) => effectiveRisk(initiativeDef(id), { scale: 1 }, 0, x);
    expect(risk(skilled(s, { ops: 80 }), 'costReset')).toBeLessThan(risk(skilled(s, { ops: 30 }), 'costReset'));
    expect(risk(skilled(s, { growth: 80 }), 'digital')).toBe(risk(skilled(s, { growth: 30 }), 'digital'));
    const id = VENTURES[0]!.id;
    expect(trialOdds(skilled(s, { growth: 80 }), id).odds).toBeGreaterThan(trialOdds(skilled(s, { growth: 30 }), id).odds);
    const trust = (ir: number) => report(skilled(s, { ir })).state.street.credibility;
    expect(trust(95)).not.toBe(trust(5));
    const mood = (people: number) => report(skilled(s, { people })).workforce.morale;
    expect(mood(90)).toBeGreaterThan(mood(20));
  });

  it('you learn from what you decide, and the page can say from what', () => {
    const s = year3;
    const f = s.ceoFile!;
    const start = BACKGROUNDS.find((b) => b.id === f.background)!.skills;
    for (const id of SKILL_IDS) {
      const from = raisedBy(f, id).reduce((a, r) => a + r.points, 0);
      expect(s.ceo!.skills[id] - start[id]).toBeCloseTo(from, 0);
    }
    expect(f.log.some((l) => l.text.startsWith('Calls you made'))).toBe(true);
    expect(learnedNow(s).length).toBeGreaterThan(0);
    // The team decided everything here.
    let auto = newCareer(SEED);
    for (let q = 0; q < 8; q++) auto = next(report(auto));
    expect(auto.ceoFile!.log.some((l) => l.text.startsWith('Calls you made'))).toBe(false);
    const grown = (x: Session) => SKILL_IDS.reduce((a, id) => a + x.ceo!.skills[id] - start[id], 0);
    expect(grown(auto)).toBeLessThan(0.7 * grown(s));
  });

  it('never says a skill changes something by nothing', () => {
    for (const id of SKILL_IDS) for (let x = 20; x <= 95; x++) expect(skillEffect(id, x), `${id} at ${x}`).not.toMatch(/\b0( points|%)/);
  });

  it('a replay plays every quarter with the skills and perks you had then', () => {
    let s = setPerk(year3, perkOffers(year3)[0]!.perk.id);
    s = played(SEED, 12, s);
    const again = replayFrom(dayOne(s), s.history, s.quarter);
    expect(again.state.street.price).toBeCloseTo(s.state.street.price, 8);
    expect(again.workforce.morale).toBeCloseTo(s.workforce.morale, 8);
    expect(again.initiatives.map((a) => a.status)).toEqual(s.initiatives.map((a) => a.status));
  });
});

describe('perks', () => {
  it('one of three, at the start of every second year, yours to change until you report', () => {
    expect(perkOpen(played(SEED, 4))).toBe(false);
    expect(perkOpen(year3)).toBe(true);
    const offers = perkOffers(year3);
    expect(new Set(offers.map((o) => o.perk.id)).size).toBe(3);
    const [a, b] = [setPerk(year3, offers[0]!.perk.id), offers[1]!.perk.id];
    expect(perkPicked(a)).toBe(offers[0]!.perk.id);
    expect(perkOffers(a)).toEqual(offers);
    const both = setPerk(a, b);
    expect(both.ceo!.perks.map((p) => p.id)).toEqual([b]);
    // Something that isn't on offer can't be picked.
    const other = PERKS.find((p) => !offers.some((o) => o.perk.id === p.id))!;
    expect(setPerk(year3, other.id)).toBe(year3);
    const later = next(report(both));
    expect(perkOpen(later)).toBe(false);
    expect(perkOpen(played(SEED, 12, later))).toBe(false);
    // Left alone, it waits for next year.
    expect(perkOpen(played(SEED, 12, next(report(year3))))).toBe(true);
  });

  it('every perk has a gain and a price, and both are real', () => {
    const up = new Set(['costPay', 'growthPay', 'trustUp', 'slots', 'morale', 'loyalty', 'recruits', 'capacity']);
    for (const p of PERKS) {
      const sides = Object.entries(p.levers).map(([k, v]) => {
        const more = ['costRisk', 'growthRisk', 'costPay', 'growthPay', 'programCost', 'growthCost', 'trouble', 'trustUp', 'trustDown', 'hirePay', 'ask'].includes(k) ? v! > 1 : v! > 0;
        return more === up.has(k);
      });
      expect(sides, p.id).toContain(true);
      expect(sides, p.id).toContain(false);
    }
  });

  it('a slot, a deal a dealmaker owes, and a goal', () => {
    const own = (id: (typeof PERKS)[number]['id'], s = year3): Session => ({ ...s, ceo: { ...s.ceo!, perks: [{ id, at: 0 }] } });
    expect(bandwidth(own('juggler'))).toBe(bandwidth(year3) + 1);
    const aim = (s: Session, id: string) => goalDraft(s).find((g) => g.id === id)!.aim;
    expect(aim(own('fixer'), 'margin')).toBeGreaterThan(aim(year3, 'margin'));
    const quiet = report(own('dealmaker'));
    expect(quiet.board!.log.at(-1)!.lines.some((l) => l.label === 'No deal from a dealmaker')).toBe(true);
  });
});

describe('reputation', () => {
  const did = (deed: Lesson['deed'], size: number, at = 10): Lesson => ({ at, ticker: 'HLS', text: 'x', good: true, deed, size });
  it('labels are earned by deeds, and fade', () => {
    for (const l of LABELS) {
      const file = { log: [did(l.deed, l.at)] };
      expect(labelsNow(file, [], 10), l.id).toContain(l.id);
      // A year later it is only kept, and in the end it goes.
      expect(labelsNow(file, [], 15), l.id).not.toContain(l.id);
      expect(labelsNow(file, [l.id], 15), l.id).toContain(l.id);
      expect(labelsNow(file, [l.id], 34), l.id).not.toContain(l.id);
    }
    expect(deedsOf({ log: [did('cost', 1)] }, 'cost', 14)).toBeCloseTo(0.86, 5);
  });

  it('a name for keeping your word takes few misses, not just many beats', () => {
    const word = (broken: number, had: Parameters<typeof labelsNow>[1] = []) => labelsNow({ log: [did('kept', 4.2), did('broken', broken)] }, had, 10).includes('word');
    expect(word(1.1)).toBe(true);
    expect(word(1.3)).toBe(false);
    // Once you have it, one more slip doesn't take it away. A run of them does.
    expect(word(1.3, ['word'])).toBe(true);
    expect(word(1.5, ['word'])).toBe(false);
  });

  it('a strong name raises the goals, and a bad record draws activists', () => {
    const named = (name: number, labels: Session['ceo'] extends infer C ? NonNullable<C> extends { labels: infer L } ? L : never : never): Session => ({ ...year3, ceo: { ...year3.ceo!, labels }, ceoFile: { ...year3.ceoFile!, name } });
    const aims = (s: Session) => Object.fromEntries(goalDraft(s).map((g) => [g.id, g.aim]));
    const [plain, star] = [aims(named(50, [])), aims(named(90, ['word']))];
    for (const id of ['sales', 'margin', 'eps']) expect(star[id]!).toBeGreaterThan(plain[id]!);
    expect(exposure(named(50, ['overpromiser'])).score).toBeGreaterThan(exposure(named(50, ['word'])).score);
  });

  it('who would work for you depends on your name, for the top team and the businesses', () => {
    const known = (labels: NonNullable<Session['ceo']>['labels']): Session => ({ ...year3, ceo: { ...year3.ceo!, labels } });
    const [loved, hard] = [known(['builder']), known(['bruiser'])];
    const best = (xs: { skills: Record<string, number> }[]) => xs.reduce((a, p) => a + Object.values(p.skills).reduce((x, y) => x + y, 0), 0);
    expect(best(market(loved, 'cmo'))).toBeGreaterThan(best(market(hard, 'cmo')));
    const unit = year3.state.units.find((u) => !u.gone)!.id;
    const outside = (s: Session) => presidentMarket(s, unit).filter((p) => p.from !== 'deputy' && p.from !== 'bench');
    expect(best(outside(loved))).toBeGreaterThan(best(outside(hard)));
  });

  it('follows you to the next job: skills, perks and how you left', () => {
    for (let seed = 1; seed < 30; seed++) {
      let s = newCareer(seed);
      // Everything wrong: fired sooner or later.
      for (let q = 0; q < 24 && !s.sold; q++) {
        s = report({ ...s, board: { ...s.board!, confidence: 12 } });
        const m = careerMoment(s);
        if (m?.board.fired && m.offers.length) {
          const moved = takeJob(s, m.offers[0]!.rivalId);
          expect(moved.ceo!.skills).toEqual(s.ceo!.skills);
          expect(moved.ceo!.labels).toContain('ousted');
          expect(moved.board!.confidence).toBeLessThan(60);
          expect(moved.ceoFile!.log.at(-1)!.deed).toBe('fired');
          expect(careerQuarter(moved) % 4).toBe(0);
          return;
        }
        if (m?.due || m?.board.fired) break;
        s = next(s);
      }
    }
    throw new Error('nobody was fired');
  });
});

describe('games saved before there were skills', () => {
  const old = (s: Session): string => {
    const { ceo: _a, ceoFile: _b, ...rest } = JSON.parse(serialize(s)) as Session;
    return JSON.stringify({ ...rest, history: rest.history.map(({ ceo: _c, ...h }) => h) });
  };
  it('open with skills from the career so far, and replay as they were played', () => {
    const before = played(SEED, 10, newCareer(SEED, undefined, null));
    const read = readSave(old(before));
    if (!read.ok) throw new Error(read.text);
    const s = read.session;
    const start = BACKGROUNDS.find((b) => b.id === s.ceoFile!.background)!.skills;
    for (const id of SKILL_IDS) expect(s.ceo!.skills[id]).toBeGreaterThan(start[id]);
    expect(s.ceoFile!.rebuilt).toBe(true);
    const later = played(SEED, 13, s);
    const again = replayFrom(dayOne(later), later.history, later.quarter);
    expect(again.state.street.price).toBeCloseTo(later.state.street.price, 8);
    // Opened again, nothing is worked out twice.
    const twice = readSave(serialize(later));
    expect(twice.ok && twice.session.ceoFile).toEqual(JSON.parse(JSON.stringify(later.ceoFile)));
  });
});
