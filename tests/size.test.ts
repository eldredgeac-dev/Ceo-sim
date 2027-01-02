import { describe, expect, it } from 'vitest';
import { SMALL_STORIES, STORIES } from '../data/stories';
import { loanRate, smallness } from '../engine/accounting';
import { BIG_LEAP, BIG_NAME, careerMoment, careerReturn, careerView, jobOffers, newCareer, standing, stay, takeJob } from '../game/career';
import { MATTERS, isRenewal, nextRenewal, ofCompany, renewalOdds, renewed } from '../game/customer';
import { dealCalendar, debtKind, offerFor, priceOf } from '../game/mna';
import { bandwidth } from '../game/initiatives';
import { nextOffer, originFor } from '../game/origins';
import { ROLES, execEffects, oldDeal, teamCost, usualPay } from '../game/execs';
import { addPressure } from '../game/rivals';
import { ideasNow } from '../game/ventures';
import { dayOpen } from '../game/investorday';
import { SIZES, STEPS, grain, nextStep, open, salesOf, stepsAt, type Size } from '../game/size';
import { ENGINE, closeQuarter, dayOne, deserialize, lengthOf, newSession, serialize, startNextQuarter, type Session } from '../game/session';

const start = (seed: number, size: Size): Session => newCareer(seed, originFor(seed, size));
const on = (s: Session, n: number) => {
  for (let i = 0; i < n; i++) s = startNextQuarter(closeQuarter(s));
  return s;
};
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
/** The same company with `k` times the sales. */
const grown = (s: Session, k: number): Session => ({ ...s, state: { ...s.state, units: s.state.units.map((u) => ({ ...u, quarterlyRevenue: k * u.quarterlyRevenue })) } });

describe('the size you start at', () => {
  it('small has one or two businesses and $350M to $1.2B in sales; mid-size and large have three', () => {
    for (const seed of SEEDS) {
      const [a, b, c] = (['small', 'mid', 'large'] as const).map((x) => start(seed, x));
      expect([1, 2]).toContain(a!.state.units.length);
      expect(salesOf(a!.state)).toBeGreaterThan(300);
      expect(salesOf(a!.state)).toBeLessThan(1250);
      expect(SMALL_STORIES.map((x) => x.id)).toContain(a!.start!.origin!.story);
      expect(b!.state.units).toHaveLength(3);
      expect(salesOf(b!.state)).toBeGreaterThan(1850);
      expect(salesOf(b!.state)).toBeLessThan(3800);
      expect(STORIES.map((x) => x.id)).toContain(b!.start!.origin!.story);
      expect(salesOf(c!.state)).toBeGreaterThan(5500);
    }
    expect(SIZES).toHaveLength(3);
  });

  it('a large company is the one it always was: nothing new on it, and everything open', () => {
    const s = start(5, 'large');
    expect(s.steps).toBeUndefined();
    expect(s.customer).toBeUndefined();
    expect(s.state.config.sized).toBeUndefined();
    expect(STEPS.every((x) => open(s, x.id))).toBe(true);
    expect(nextStep(s)).toBeNull();
    expect(smallness(s.state)).toBe(0);
    expect(grain(s.state)).toBe(1);
    expect(newCareer(5).state.street.price).toBe(s.state.street.price);
  });

  it('small: one matter a quarter, two programs, three analysts, bank loans, an empty seat and a thin team', () => {
    for (const seed of SEEDS) {
      let s = start(seed, 'small');
      if (!open(s, 'bonds')) expect(s.state.bonds).toEqual([]);
      expect(s.analysts!.calls).toHaveLength(3);
      expect(ROLES.filter((r) => s.team.seats[r].interim)).toHaveLength(1);
      expect(teamCost(s.team)).toBeLessThan(0.5 * teamCost(start(seed, 'large').team) + 2);
      expect(s.bets).toEqual([]);
      for (let q = 0; q < 6; q++) {
        if (!open(s, 'coverage')) {
          expect(s.cards.length).toBeLessThanOrEqual(1);
          expect(bandwidth(s)).toBe(2);
          expect(dayOpen(s)).toBe(false);
        }
        if (!open(s, 'deals')) {
          expect(ideasNow(s).some((v) => v.industry)).toBe(false);
          expect(s.offer?.size).not.toBe('transform');
        }
        s = on(s, 1);
      }
    }
  });

  it('banks charge a small company more, and less as it grows', () => {
    const s = start(3, 'small');
    const big: Session = { ...s, state: { ...s.state, config: { ...s.state.config, sized: undefined } } };
    expect(loanRate(s.state, ENGINE) - loanRate(big.state, ENGINE)).toBeGreaterThan(0.012);
    expect(smallness(grown(s, 4).state)).toBeLessThan(smallness(s.state));
    expect(smallness(grown(s, 20).state)).toBe(0);
  });

  it('rivals start near your size and go up to six times it', () => {
    const s = start(4, 'small');
    const k = s.rivals.map((r) => salesOf(r.state) / salesOf(s.state)).sort((a, b) => a - b);
    expect(k[0]).toBeCloseTo(1.1, 1);
    expect(k[2]).toBeCloseTo(6, 0);
  });

  it('another offer keeps the size, and never repeats the story', () => {
    for (const seed of SEEDS) {
      const next = nextOffer(seed, 'small');
      expect(originFor(next, 'small').origin.story).not.toBe(originFor(seed, 'small').origin.story);
    }
  });

  it('a deal at a small company is never priced at nothing', () => {
    for (const seed of SEEDS) {
      const s = start(seed, 'small');
      const q = dealCalendar(seed, lengthOf(s)).findIndex(Boolean);
      const o = offerFor({ ...s, quarter: q })!;
      expect(priceOf(o, 'low')).toBeGreaterThan(0);
      expect(o.size).not.toBe('transform');
      expect(debtKind({ ...s, steps: 0 }, { ...o, size: 'midSize' })).toBe('loan');
      expect(debtKind({ ...s, steps: 1 }, { ...o, size: 'midSize' })).toBe('bond');
    }
  });
});

describe('growing', () => {
  it('each step opens once its sales are reached, is announced, and never closes again', () => {
    const s = closeQuarter(start(2, 'small'));
    const next = startNextQuarter(grown(s, 1600 / salesOf(s.state)));
    expect(next.steps).toBe(2);
    expect(next.notes.filter((n) => n.kind === 'grown')).toHaveLength(2);
    expect(open(next, 'bonds') && open(next, 'coverage')).toBe(true);
    expect(open(next, 'deals')).toBe(false);
    const less = startNextQuarter(grown(closeQuarter(next), 0.4));
    expect(less.steps).toBe(2);
    expect(less.notes.filter((n) => n.kind === 'grown' && n.quarter === less.quarter)).toHaveLength(0);
    expect(stepsAt(999)).toBe(0);
    expect(stepsAt(7000)).toBe(STEPS.length);
  });

  it('counts in the career score', () => {
    const s = on(start(2, 'small'), 3);
    const line = (x: Session) => careerView(x).lines.find((l) => l.label === 'Growing the company')!.points;
    expect(line({ ...s, steps: 2 }) - line({ ...s, steps: 0 })).toBe(4);
    expect(careerView(on(start(2, 'large'), 1)).lines.some((l) => l.label === 'Growing the company')).toBe(false);
  });

  it('a small company’s head start comes off the score', () => {
    const s = on(start(2, 'small'), 4);
    expect(careerReturn(s).allowed - careerReturn({ ...s, steps: undefined }).allowed).toBeCloseTo(2, 5);
  });
});

describe('the one big customer', () => {
  it('is a fifth or more of a small company’s main business, and comes up in every third quarter', () => {
    for (const seed of SEEDS) {
      const s = start(seed, 'small');
      const top = [...s.state.units].sort((a, b) => b.quarterlyRevenue - a.quarterlyRevenue)[0]!;
      expect(s.customer!.unitId).toBe(top.id);
      expect(s.customer!.sales / (4 * top.quarterlyRevenue)).toBeGreaterThan(0.19);
      expect(ofCompany(s, s.customer!)).toBeGreaterThan(MATTERS);
    }
    for (let q = 0; q < 12; q++) {
      expect(nextRenewal(q)).toBeGreaterThan(q);
      expect(isRenewal(nextRenewal(q))).toBe(true);
    }
  });

  it('stays longer with a unit you invest in than one you harvest, and leaving costs sales', () => {
    const s = start(3, 'small');
    const c = s.customer!;
    const run = (posture: 'invest' | 'harvest') => renewalOdds({ ...s, book: { ...s.book, [c.unitId]: { ...s.book[c.unitId]!, posture } } }, c);
    expect(run('invest')).toBeGreaterThan(run('harvest') + 0.2);
    const kinds = new Map<string, { sales: number }>();
    for (let seed = 1; seed < 200; seed++) {
      const r = renewed({ ...s, seed, quarter: 6 });
      kinds.set(r.notes[0]!.kind, { sales: r.customer!.sales });
    }
    expect([...kinds.keys()].sort()).toEqual(['custCheaper', 'custGone', 'custKept', 'custMore']);
    expect(kinds.get('custGone')!.sales).toBeLessThan(0.5 * c.sales);
    expect(kinds.get('custMore')!.sales).toBeGreaterThan(c.sales);
    // The news reaches the numbers.
    const at = on(s, 2);
    const without: Session = { ...at, notes: at.notes.filter((n) => !n.kind.startsWith('cust')) };
    const note = { ...at.notes.find((n) => n.kind.startsWith('cust'))!, kind: 'custGone', data: 0.2 };
    const sales = (x: Session) => closeQuarter(startNextQuarter(closeQuarter(x))).records.at(-1)!.income.revenue;
    expect(sales({ ...without, notes: [...without.notes, note] })).toBeLessThan(0.97 * sales(without));
  });
});

describe('a career from a small company', () => {
  it('saves, loads and replays from day one', () => {
    const s = on(start(6, 'small'), 5);
    const r = deserialize(serialize(s))!;
    expect(r.customer).toEqual(s.customer);
    expect(r.steps).toBe(s.steps);
    const again = dayOne(r);
    expect(again.customer).toEqual(start(6, 'small').customer);
    expect(again.steps).toBe(0);
  });

  it('runs ten years, and a much bigger company only calls a CEO with a name', { timeout: 120_000 }, () => {
    let moved = 0;
    for (const seed of SEEDS.slice(0, 6)) {
      let s = start(seed, 'small');
      while (s.phase !== 'ended') {
        s = closeQuarter(s);
        expect(Number.isFinite(s.state.street.price)).toBe(true);
        const m = careerMoment(s);
        for (const o of jobOffers(s)) {
          const r = s.rivals.find((x) => x.id === o.rivalId)!;
          if (s.steps !== undefined && s.board!.stage !== 'fired' && !s.sold && standing(s) < BIG_NAME && m!.board.renews) expect(salesOf(r.state) / salesOf(s.state)).toBeLessThanOrEqual(BIG_LEAP);
        }
        if (m?.offers.length) {
          const to = s.rivals.find((x) => x.id === m.offers[0]!.rivalId)!;
          const want = stepsAt(salesOf(to.state));
          s = takeJob(s, to.id);
          expect(s.steps).toBe(want);
          moved++;
        } else if (m?.due && !m.board.renews) break;
        else s = m ? stay(s) : startNextQuarter(s);
      }
      expect(careerView(s).score).toBeGreaterThanOrEqual(0);
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('the standard game has no sizes at all', () => {
    const s = newSession(3);
    expect(s.steps).toBeUndefined();
    expect(s.customer).toBeUndefined();
  });
});

describe('fair pay at every size', () => {
  const squeeze = (s: Session, old: boolean) => {
    const d: Parameters<typeof addPressure>[0] = { extras: {} } as never;
    addPressure(d, s.state, old);
    return Object.values(d.extras!.pressure!).reduce((a, x) => a + x, 0);
  };
  /** The same save as it was written before the pay was fair. */
  const before = (s: Session): Session => {
    const { usual: _, ...team } = s.team;
    return { ...s, team };
  };

  it('leaders are compared with normal pay for the size, in every quarter and through a save', () => {
    for (const size of ['small', 'mid'] as const) {
      const first = start(3, size);
      const later = deserialize(serialize(on(first, 3)))!;
      expect(oldDeal(later.team)).toBe(false);
      expect(later.team.usual).toBe(first.team.pay);
      expect(usualPay(later.team, later.quarter)).toBe(usualPay(first.team, 0));
      // An ordinary payroll is worth about nothing. Measured against a big company's, it was worth millions a quarter.
      expect(execEffects(before(later).team, later.quarter).opex).toBeLessThan(execEffects(later.team, later.quarter).opex - 1);
    }
  });

  it('a job from an older save keeps the rules it began with, and the next job gets the new ones', () => {
    const old = deserialize(serialize(before(start(3, 'small'))))!;
    expect(oldDeal(old.team)).toBe(true);
    expect(squeeze(old, true)).toBeGreaterThan(squeeze(old, false));
    const s = on(old, 3);
    expect(oldDeal(s.team)).toBe(true);
    expect(Number.isFinite(careerReturn(s).edge)).toBe(true);
    expect(oldDeal(start(4, 'small').team)).toBe(false);
  });
});
