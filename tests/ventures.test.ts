/** R&D into new units (design doc §5.3): the odds, the bet, the launch, and that it all saves and replays. */
import { describe, expect, it } from 'vitest';
import { deliberate, venturePlayer } from '../bots/players';
import { ventureIdeas } from '../data/ventures';
import { heldUnits } from '../engine/portfolio';
import { buStats } from '../game/bu';
import { INITIATIVES, cannotStart, initiativeDef, quarterCost, withOrders } from '../game/initiatives';
import { oddsShown, ventureCase, setTrial, trialCase } from '../game/launch';
import { briefingNews, NEWS_LINES } from '../game/news';
import { recapTargets, replay } from '../game/recap';
import { withLedger } from '../game/ledger';
import { ventureMoments } from '../game/venture-news';
import { businessView } from '../game/results';
import { closeQuarter, startNextQuarter, deserialize, newSession, serialize, setOrders, type Session } from '../game/session';
import { EXTRA_COST, ideasNow, isVenture, readyVenture, streetHope, trialOdds, trialToSet } from '../game/ventures';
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

  it('leads the news with the trial, the market’s true size at the launch, and the first profit', () => {
    const { run, end } = opened;
    const a = end.initiatives.find((x) => x.launch?.how === 'own')!;
    const gate = a.start + initiativeDef(a.defId).milestones.find((m) => m.gate)!.at;
    const after = (q: number) => run.find((s) => s.quarter === q + 1)!;
    expect(ventureMoments(after(gate)).map((m) => m.text).join()).toMatch(/The trial worked. You can launch it in Y\d Q\d/);
    expect(ventureMoments(after(a.launch!.quarter)).map((m) => m.text).join()).toMatch(/orders say the market is .* you hoped/);
    // Once each, however long the unit runs.
    const all = run.flatMap((s) => ventureMoments(s).filter((m) => m.name === initiativeDef(a.defId).name).map((m) => m.text));
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((x) => x.startsWith('Its first profit')).length).toBeLessThanOrEqual(1);
    const news = briefingNews({ ...after(gate), phase: 'briefing' }).slice(0, NEWS_LINES).map((n) => n.text);
    expect(news.some((x) => x.includes('trial worked'))).toBe(true);
  });

  it('plans on what its card promised, and calls it what it became', () => {
    const { seed, end } = opened;
    const a = end.initiatives.find((x) => x.launch?.how === 'own')!;
    expect(a.start).toBe(0);
    const card = ventureCase(newSession(seed), a.defId, 'own');
    const item = withLedger({ ...end, phase: 'results' }).recap!.find((i) => i.id === a.id)!;
    expect(item.plan!.payback).toBe(card.payback);
    expect(item.statusLabel).toBe('Its own unit');
  });

  it('a failed venture leaves the results after a year', () => {
    const a = { ...opened.end.initiatives.find((x) => isVenture(x.defId))!, status: 'failed' as const, ended: 4 };
    const shown = (quarter: number) => recapTargets({ ...opened.end, quarter, initiatives: [a] }).some((t) => t.id === a.id);
    expect(shown(8)).toBe(true);
    expect(shown(9)).toBe(false);
  });

  it('counts a new unit’s sales on their own line, not as volume', () => {
    const { run, end } = opened;
    const a = end.initiatives.find((x) => x.launch?.how === 'own')!;
    const s = run.find((x) => x.quarter === a.launch!.quarter + 1)!;
    const rows = businessView(s).rows;
    const year = (id: string) => rows.find((r) => r.id === id)?.year?.raw ?? 0;
    const unit = s.records.at(-1)!.point.units.find((u) => u.id === a.defId.replace('venture-', ''))!;
    expect(Math.abs(year('opened') - unit.revenue)).toBeLessThan(1.01);
    expect(year('volume') + year('price') + year('acquired') + year('opened')).toBe(year('total'));
    expect(businessView(s).story).toContain('your new business');
  });

  describe('when to hold the trial', () => {
    /** A game at the briefing where the choice comes up, found once. */
    const due = (() => {
      for (let seed = 1; seed < 40; seed++) {
        const s = playTo(seed, venturePlayer('v'), undefined, 3).map((x) => startNextQuarter(x)).find((x) => trialToSet(x));
        if (s) return s;
      }
      throw new Error('no trial due in 40 games');
    })();
    const a = trialToSet(due)!;
    const played = (when: 'early' | 'plan' | 'late', roll: number, quarters = 9) => {
      let s: Session = setTrial({ ...due, initiatives: due.initiatives.map((x) => (x.id === a.id ? { ...x, roll } : x)) }, when);
      for (let i = 0; i < quarters; i++) {
        s = closeQuarter(s);
        if (s.initiatives.find((x) => x.id === a.id)!.status !== 'running') break;
        s = startNextQuarter(s);
      }
      return s.initiatives.find((x) => x.id === a.id)!;
    };
    const length = initiativeDef(a.defId).duration;

    it('comes up once, in the quarter before the trial', () => {
      const gate = initiativeDef(a.defId).milestones.find((m) => m.gate)!.at;
      expect(due.quarter).toBe(a.start + gate - 1);
      expect(trialToSet({ ...due, quarter: due.quarter - 1 })).toBeUndefined();
      expect(trialToSet({ ...due, quarter: due.quarter + 1 })).toBeUndefined();
      expect(trialToSet({ ...due, orders: { ...due.orders, kill: [a.id] } })).toBeUndefined();
    });

    it('moves the launch a quarter either way, and leaves it alone if you say nothing', () => {
      expect(played('early', 0.999).ended).toBe(a.start + length - 2);
      expect(played('plan', 0.999).ended).toBe(a.start + length - 1);
      expect(played('late', 0.999).ended).toBe(a.start + length);
      expect(withOrders(due)).toEqual(withOrders(setTrial(due, 'plan')));
    });

    it('trades odds for time and money, on the same luck', () => {
      const [early, plan, late] = (['early', undefined, 'late'] as const).map((w) => trialCase(due, a, w));
      expect(early!.odds.lo).toBeLessThan(plan!.odds.lo);
      expect(late!.odds.lo).toBeGreaterThan(plan!.odds.lo);
      expect(early!.left).toBeLessThan(plan!.left);
      const usual = quarterCost(due, a, due.quarter - a.start).opex;
      expect(late!.left - plan!.left).toBeCloseTo(EXTRA_COST * usual, 0);
      expect([early!.launch, late!.launch]).toEqual([plan!.launch - 1, plan!.launch + 1]);
      expect(early!.lose).toBeGreaterThan(late!.lose);
      // A roll that only just fails as planned passes with more work, and one that only just passes fails early.
      const risk = 1 - trialOdds(due, a.defId).odds;
      expect(played('plan', risk * 0.9).status).toBe('failed');
      expect(played('late', risk * 0.9).status).toBe('done');
      expect(played('plan', risk * 1.1).status).toBe('done');
      expect(played('early', risk * 1.1).status).toBe('failed');
    });

    it('can’t wait past the last quarter it could launch', () => {
      const start = 20 - length - 1;
      const late = { ...due, quarter: start + length - 4, initiatives: [{ ...a, start }] };
      expect(trialCase(late, late.initiatives[0]!, 'late').blocked).toMatch(/Too late/);
      expect(setTrial(late, 'late')).toBe(late);
      expect(setTrial(late, 'early').orders.trial?.when).toBe('early');
    });

    it('replays and saves, and goes when the venture is taken back', () => {
      for (const trial of ['early', 'late'] as const) {
        const end = playTo(due.seed, venturePlayer('v', { trial, most: 1 }), undefined, 10).at(-1)!;
        expect(end.initiatives.find((x) => x.defId === a.defId)!.trial).toBe(trial);
        expect(replay(due.seed, end.history).state).toEqual(end.state);
        expect(deserialize(serialize(end))!.initiatives).toEqual(end.initiatives);
        expect(replay(due.seed, end.history, undefined, { initiativeId: a.id }).initiatives.some((x) => x.id === a.id)).toBe(false);
      }
    });
  });
});
