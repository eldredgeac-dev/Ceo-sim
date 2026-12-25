/** R&D into new units (design doc §5.3): the odds, the bet, the launch, and that it all saves and replays. */
import { describe, expect, it } from 'vitest';
import { deliberate, venturePlayer } from '../bots/players';
import { ventureIdeas } from '../data/ventures';
import { heldUnits } from '../engine/portfolio';
import { buStats } from '../game/bu';
import { INITIATIVES, cannotStart, initiativeDef } from '../game/initiatives';
import { oddsShown, ventureCase } from '../game/launch';
import { replay } from '../game/recap';
import { businessView } from '../game/results';
import { deserialize, newSession, serialize, setOrders, type Session } from '../game/session';
import { ideasNow, isVenture, readyVenture, streetHope, trialOdds } from '../game/ventures';
import { playTo } from './play';

const start = (s: Session, defId: string) => setOrders(s, { start: [{ defId }], scale: [], kill: [] });
/** A tenure that opened a unit of its own, found once. */
const opened = (() => {
  for (let seed = 1; seed < 40; seed++) {
    const run = playTo(seed, venturePlayer('v', { how: 'own', odds: 0.5 }), undefined, 14);
    if (run.at(-1)!.state.units.length > 3) return { seed, run, end: run.at(-1)! };
  }
  throw new Error('no launch in 40 games');
})();

describe('new ventures', () => {
  it('offers three ideas, and never lists them with the ordinary programs', () => {
    const s = newSession(5);
    expect(ideasNow(s)).toHaveLength(3);
    expect(INITIATIVES.some((d) => isVenture(d.id))).toBe(false);
  });

  it('works more often with a better CTO and more R&D people', () => {
    const s = newSession(5);
    const cto = (competence: number): Session => ({ ...s, team: { ...s.team, seats: { ...s.team.seats, cto: { ...s.team.seats.cto, ratings: { ...s.team.seats.cto.ratings, competence } } } } });
    const people = (k: number): Session => ({ ...s, workforce: { ...s.workforce, divisions: { ...s.workforce.divisions, rnd: { ...s.workforce.divisions.rnd, headcount: s.workforce.divisions.rnd.headcount * k } } } });
    for (const v of ventureIdeas) {
      expect(trialOdds(cto(80), v.id).odds).toBeGreaterThan(trialOdds(cto(40), v.id).odds + 0.2);
      expect(trialOdds(people(1), v.id).odds).toBeGreaterThan(trialOdds(people(0.8), v.id).odds);
      const shown = oddsShown(s, v.id);
      const real = trialOdds(s, v.id).odds;
      expect(shown.lo).toBeLessThanOrEqual(real + 1e-9);
      expect(shown.hi).toBeGreaterThanOrEqual(real - 1e-9);
    }
  });

  it('is worth more to a CEO the Street believes', () => {
    const s = newSession(5);
    const at = (credibility: number): Session => ({ ...s, state: { ...s.state, street: { ...s.state.street, credibility } } });
    expect(streetHope(at(0.9), 'venture-battery')).toBeGreaterThan(1.5 * streetHope(at(0.45), 'venture-battery'));
  });

  it('is one at a time, and not once it could no longer launch', () => {
    const s = newSession(5);
    const [a, b] = ideasNow(s);
    expect(cannotStart(s, a!.id)).toBeNull();
    expect(cannotStart(start(s, a!.id), b!.id)).toMatch(/One new venture/);
    expect(cannotStart({ ...s, quarter: 20 - initiativeDef(a!.id).duration }, a!.id)).toMatch(/Too late/);
  });

  it('pays back less the later it starts, and a bigger market is worth more', () => {
    const s = newSession(5);
    const id = ideasNow(s)[0]!.id;
    expect(ventureCase(s, id, 'own', 1.5).worth).toBeGreaterThan(ventureCase(s, id, 'own', 0.6).worth);
    expect(ventureCase({ ...s, quarter: 9 }, id, 'own').total).toBeLessThan(ventureCase(s, id, 'own').total);
  });

  it('a failure is written off, and nothing opens', () => {
    for (let seed = 1; seed < 40; seed++) {
      const run = playTo(seed, venturePlayer('v'), undefined, 6);
      const end = run.at(-1)!;
      const a = end.initiatives.find((x) => isVenture(x.defId) && x.status === 'failed');
      if (!a) continue;
      expect(end.state.units).toHaveLength(3);
      expect(readyVenture(end)).toBeUndefined();
      const q = a.ended!;
      const without = replay(seed, end.history, q + 1, { initiativeId: a.id });
      expect(end.records[q]!.income.netIncome).toBeLessThan(without.records[q]!.income.netIncome - 40);
      return;
    }
    throw new Error('no failure in 40 games');
  });

  it('opens a unit that shows up everywhere a unit does', () => {
    const { end } = opened;
    const unit = heldUnits(end.state)[3]!;
    expect(end.state.config.units[3]!.launched).toBeGreaterThan(0);
    expect(buStats(end.state).map((b) => b.id)).toContain(unit.id);
    expect(end.book[unit.id]).toBeDefined();
    expect(businessView(end).units.map((u) => u.id)).toContain(unit.id);
  });

  it('replays to the same game, and a save loads to the same game', () => {
    const { seed, end } = opened;
    expect(replay(seed, end.history).state).toEqual(end.state);
    const back = deserialize(serialize(end))!;
    expect(back.state).toEqual(end.state);
    expect(back.initiatives).toEqual(end.initiatives);
  });

  it('can be taken out of the game after the fact, with everything done in its unit', () => {
    const { seed, end } = opened;
    const a = end.initiatives.find((x) => x.launch?.how === 'own')!;
    const without = replay(seed, end.history, undefined, { initiativeId: a.id });
    expect(without.state.units).toHaveLength(end.state.units.length - 1);
    expect(without.records).toHaveLength(end.records.length);
  });

  it('a unit sold after it opened leaves the books whole', () => {
    const { seed } = opened;
    const p = { ...venturePlayer('v', { how: 'own', odds: 0.5 }), exits: (s: Session) => (s.quarter === 16 && s.state.units[3] ? { [s.state.units[3].id]: { route: 'sell' as const, cut: true, use: 'buyback' as const } } : {}) };
    const end = playTo(seed, p as ReturnType<typeof deliberate>, undefined, 18).at(-1)!;
    expect(end.records).toHaveLength(18);
    for (const r of end.records) expect(r.balance.totalAssets - r.balance.totalLiabilities - r.balance.totalEquity).toBeCloseTo(0, 5);
    expect(replay(seed, end.history).state).toEqual(end.state);
  });
});
