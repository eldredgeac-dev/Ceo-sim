import { describe, expect, it } from 'vitest';
import { STORIES } from '../data/stories';
import { industrialCompany as COMPANY } from '../data/industrial';
import { readStart, setTable } from '../bots/starts';
import { asRead, buAdvice, buStats, teamRead } from '../game/bu';
import { goalDraft, hiredFor } from '../game/board';
import { careerReturn, newCareer } from '../game/career';
import { PAR_QUARTERS, expectation, nextOffer, originFor, parLeft, storyOf, turnNews } from '../game/origins';
import { deserialize, serialize, newSession, report, startNextQuarter } from '../game/session';
import { currentNotes } from '../game/session';
import { unitTruth, wrongOdds } from '../game/unitread';
import { ttmEbitda } from '../engine/metrics';

const seeds = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);
const many = seeds(160).map((seed) => ({ seed, ...originFor(seed) }));

describe('a different company every career', () => {
  it('gives the same company for the same seed, and another for another', () => {
    for (const seed of [1, 7, 4242]) expect(JSON.stringify(originFor(seed))).toBe(JSON.stringify(originFor(seed)));
    expect(new Set(many.map((m) => JSON.stringify(m.state.config.units))).size).toBe(many.length);
  });

  it('tells every story, and lets any group play any part', () => {
    expect(new Set(many.map((m) => m.origin.story)).size).toBe(STORIES.length);
    for (let i = 0; i < 3; i++) {
      const units = many.map((m) => m.state.config.units[i]!);
      expect(units.some((u) => u.lifecycleGrowthPremium > 0), 'grows').toBe(true);
      expect(units.some((u) => u.grossMargin - u.sgaRatio - u.rdRatio < 0.13), 'struggles').toBe(true);
      expect(units.some((u) => u.grossMargin - u.sgaRatio - u.rdRatio > 0.24), 'earns').toBe(true);
    }
    // The names stay.
    for (const m of many) expect(m.state.config.units.map((u) => u.name)).toEqual(COMPANY.units.map((u) => u.name));
  });

  it('stays believable: debt it can carry, profits, a price, and books that balance', () => {
    for (const m of many) {
      const b = m.state.balance;
      expect((b.debt - b.cash) / ttmEbitda(m.state), `seed ${m.seed}`).toBeLessThan(2.9);
      expect(ttmEbitda(m.state)).toBeGreaterThan(0);
      expect(m.state.street.price).toBeGreaterThan(5);
      expect(m.state.street.price).toBeLessThan(250);
      const bonds = (m.state.bonds ?? []).reduce((a, x) => a + x.amount, 0);
      expect(bonds).toBeLessThanOrEqual(b.debt);
    }
  });

  it('prices most of a head start or a handicap in on day one', () => {
    // What a sensible, plain run of each company is worth against the standard one, points a year. It was 3.7 before.
    const spread = Math.sqrt(many.reduce((x, m) => x + (100 * m.origin.par) ** 2, 0) / many.length);
    expect(spread).toBeLessThan(2.6);
    expect(spread).toBeGreaterThan(0.5);
  });

  it('offers a different story each time you turn one down, in a fixed order', () => {
    let seed = 7;
    for (let i = 0; i < 12; i++) {
      const next = nextOffer(seed);
      expect(next).toBe(nextOffer(seed));
      expect(originFor(next).origin.story).not.toBe(originFor(seed).origin.story);
      seed = next;
    }
  });

  it('plays, saves and opens again', () => {
    let s = newCareer(11);
    for (let q = 0; q < 5; q++) s = startNextQuarter(report(s));
    expect(serialize(deserialize(serialize(s))!)).toBe(serialize(s));
  });
});

describe('what you are told', () => {
  it('is right more often than not, and wrong often enough to matter', () => {
    const careers = seeds(80, 300).map((x) => newCareer(x));
    let right = 0;
    let n = 0;
    for (const s of careers)
      for (const u of s.state.config.units) {
        n++;
        const [t, r] = [unitTruth(u, 0), teamRead(s, u.id)];
        if (t.growth === r.growth && t.fixable === r.fixable) right++;
      }
    expect(right / n).toBeGreaterThan(0.55);
    expect(right / n).toBeLessThan(0.9);
    expect(wrongOdds(80)).toBeLessThan(wrongOdds(45));
  });

  it('never tells two groups the same thing in the same words, nor changes its mind when asked twice', () => {
    for (const x of seeds(40, 500)) {
      const s = newCareer(x);
      const said = s.state.config.units.map((u) => buAdvice(s, u.id).text);
      expect(new Set(said).size).toBe(3);
      expect(s.state.config.units.map((u) => buAdvice(s, u.id).text)).toEqual(said);
    }
  });

  it('keeps hidden numbers out of the review’s forecast', () => {
    const s = newCareer(3);
    for (const u of asRead(s).state.config.units) {
      expect(u.turns).toBeUndefined();
      expect(u.appetite).toBeUndefined();
      expect([0.05, 0.5]).toContain(u.fixable);
    }
    expect(buStats(asRead(s).state)).toEqual(buStats(s.state));
  });

  it('puts a change of strength in the news in the quarter it starts', () => {
    const seed = seeds(200).find((x) => originFor(x).state.config.units.some((u) => u.turns?.[0]?.at === 8))!;
    let s = newCareer(seed);
    expect(turnNews(s)).toEqual([]);
    for (let q = 0; q < 8; q++) s = startNextQuarter(report(s));
    expect(currentNotes(s).filter((n) => n.kind === 'turn').length).toBeGreaterThan(0);
  });
});

describe('judging you against the company', () => {
  it('asks first for what the story is about, in the first year only (debt takes two)', () => {
    for (const x of seeds(30)) {
      const s = newCareer(x);
      const story = storyOf(s.start!.origin!.story);
      const goals = goalDraft(s);
      expect(goals.filter((g) => g.focus).map((g) => g.id)).toEqual([story.focus]);
      expect(hiredFor({ ...s, quarter: 4 })).toBe(story.focus === 'debt' ? 'debt' : null);
      expect(hiredFor({ ...s, quarter: 8 })).toBeNull();
    }
    expect(goalDraft(newSession(1)).some((g) => g.focus)).toBe(false);
  });

  it('takes the head start or handicap off the career return for one contract, then lets it fade', () => {
    const o = { story: 'sleepy' as const, home: 'mcax', par: 0.04, growth: 0 };
    expect(parLeft(o, 0, PAR_QUARTERS)).toBeCloseTo(0.04);
    expect(parLeft(o, 0, 2 * PAR_QUARTERS)).toBeCloseTo(0.02);
    expect(parLeft(o, PAR_QUARTERS, PAR_QUARTERS + 8)).toBe(0);
    expect(parLeft(undefined, 0, 8)).toBe(0);
    let s = newCareer(3);
    for (let q = 0; q < 3; q++) s = startNextQuarter(report(s));
    expect(careerReturn(s).allowed).toBeCloseTo(100 * parLeft(s.start!.origin, 0, 3), 6);
    expect(expectation({ ...o, par: -0.02 })).toContain('trail an average company’s by about 2 points');
  });
});

it('no single set of Maintain, Fix, Harvest and Invest is best in more than a third of starts', () => {
  const t = setTable(seeds(48, 9000).map((x) => readStart(x)));
  expect(t.wins[0]!.share, t.wins[0]!.set).toBeLessThanOrEqual(1 / 3);
  // And knowing the company is worth something over the best plan held everywhere.
  expect(t.best).toBeGreaterThan(t.always.mean + 0.3);
}, 60_000);
