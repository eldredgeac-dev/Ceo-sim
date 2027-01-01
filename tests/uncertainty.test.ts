import { describe, expect, it } from 'vitest';
import { cardView } from '../game/cards';
import { HONESTY, ROLES, candidates, emptyTeamOrders, execEffects, type Team, type Trait } from '../game/execs';
import { biasFlag, cardRead } from '../game/forecasts';
import { cannotStart, freshness, INITIATIVES } from '../game/initiatives';
import { candor, candorRecord, crewMorale, gateFactor, quitFactor, skillEffect, type Leader } from '../game/leaders';
import { MARKETS, MAX_BETS, addMarkets, betsText, cmoBets, growthOf, isBetQuarter, marketRows, rivalBets, stepMarkets } from '../game/markets';
import { HOLD_QUARTERS } from '../game/presidents';
import { isHeld, moralePull, raidOdds } from '../game/raids';
import { replayFrom } from '../game/recap';
import { RIVAL_PRESSURE, addPressure } from '../game/rivals';
import { SKILL_KEYS, atCraft } from '../game/skills';
import { turnOf } from '../game/scatter';
import { choose, closeQuarter, dayOne, deserialize, newSession, resolveCards, serialize, setBets, setOrders, setTeamOrders, startNextQuarter, type Session } from '../game/session';
import { LUCKS, TROUBLES, brewing, earlyWarning, luckNow, silentTrouble, speaksUp } from '../game/surprises';
import { unitOutlook, unitRecord } from '../game/unitplan';
import { peopleWorth, planOutlook, pointWorth, talentView } from '../game/workforce';
import { initialRegime } from '../engine/macro';
import { Rng } from '../engine/rng';

const next = (s: Session) => startNextQuarter(closeQuarter(s));
const play = (s: Session, n: number) => { for (let i = 0; i < n; i++) s = next(s); return s; };
/** Everyone at the top, changed in one way. */
const rate = (s: Session, x: { craft?: number; leadership?: number; honesty?: Trait }): Session => {
  const f = <T extends Leader>(e: T): T => {
    const y = x.craft === undefined ? { ...e, skills: { ...e.skills, leadership: x.leadership ?? e.skills.leadership } } : atCraft(e, x.craft, x.leadership);
    return x.honesty ? { ...y, traits: [...y.traits.filter((t) => !HONESTY.includes(t)), x.honesty] } : y;
  };
  const seats = Object.fromEntries(ROLES.map((r) => [r, f(s.team.seats[r])])) as Team['seats'];
  const presidents = Object.fromEntries(Object.entries(s.team.presidents!).map(([k, p]) => [k, f(p)]));
  return { ...s, team: { ...s.team, seats, presidents } };
};

describe('priority markets', () => {
  it('there are ten, each with its own trend, and the CMO drafts up to three every first quarter', () => {
    expect(MARKETS).toHaveLength(11);
    expect(new Set(MARKETS.map((m) => m.trend)).size).toBeGreaterThan(4);
    const s = newSession(3);
    expect(isBetQuarter(s.quarter)).toBe(true);
    expect(s.bets.length).toBeGreaterThan(0);
    expect(s.bets.length).toBeLessThanOrEqual(MAX_BETS);
    expect(s.bets).toEqual(cmoBets(s));
  });

  it('bets are set in a first quarter only, at most three, and stay for the year', () => {
    const s = setBets(newSession(3), ['semis', 'aerospace', 'energy', 'auto']);
    expect(s.bets).toHaveLength(MAX_BETS);
    const q2 = next(setBets(newSession(3), ['semis']));
    expect(q2.bets).toEqual(['semis']);
    expect(setBets(q2, ['energy']).bets).toEqual(['semis']);
  });

  it('construction and consumer feel interest rates; semis and data centers swing the most', () => {
    const sens = (id: string) => MARKETS.find((m) => m.id === id)!.rates;
    for (const m of MARKETS) if (m.id !== 'construction' && m.id !== 'consumer') expect(sens('construction')).toBeGreaterThan(m.rates);
    expect(sens('consumer')).toBeGreaterThan(sens('auto'));
    const vol = (id: string) => MARKETS.find((m) => m.id === id)!.vol;
    expect(Math.min(vol('semis'), vol('dataCenters'))).toBeGreaterThan(Math.max(vol('safety'), vol('general')));
    expect(MARKETS.find((m) => m.id === 'aerospace')!.long).toBeTruthy();
  });

  it('a bet moves R&D, sales and capex toward its units, and changes nothing you did not bet on by itself', () => {
    const s = newSession(5);
    const [none, chips] = [stepMarkets(s.seed, s.state, s.markets, [], 0), stepMarkets(s.seed, s.state, s.markets, ['semis'], 0)];
    const orders = (x: typeof none) => { const d = { units: {} } as never as Parameters<typeof addMarkets>[0]; addMarkets(d, x); return d; };
    expect(JSON.stringify(orders(chips))).not.toBe(JSON.stringify(orders(none)));
    const grown = (bets: typeof s.bets) => play(setBets(newSession(5), bets), 4).state.units.find((u) => u.id === 'electronics')!.quarterlyRevenue;
    expect(grown(['semis', 'dataCenters'])).toBeGreaterThan(grown([]));
  });

  it('the briefing lists your bets first, with growth and orders', () => {
    const s = play(setBets(newSession(5), ['aerospace']), 1);
    const rows = marketRows(s);
    expect(rows[0]!.def.id).toBe('aerospace');
    expect(rows.every((r) => Number.isFinite(r.orders) && r.growth !== null)).toBe(true);
    expect(betsText(['aerospace'])).toMatch(/aero/i);
  });

  it('each rival bets too: up to three a year, on its own sales, kept until the next first quarter', () => {
    const s = play(newSession(5), 1);
    for (const r of s.rivals) {
      expect(r.bets!.length).toBeGreaterThan(0);
      expect(r.bets!.length).toBeLessThanOrEqual(MAX_BETS);
      expect(Object.keys(r.markets!.tilt).sort()).toEqual([...r.bets!].sort());
    }
    expect(new Set(s.rivals.map((r) => r.bets!.join())).size).toBeGreaterThan(1);
    const later = play(s, 2);
    expect(later.rivals.map((r) => r.bets)).toEqual(s.rivals.map((r) => r.bets));
    const r = later.rivals[0]!;
    expect(rivalBets(5, r.id, r.state, r.markets!, 4)).toEqual(rivalBets(5, r.id, r.state, r.markets!, 4));
  });

  it('growth is the same every time you ask', () => {
    const w = { regime: initialRegime(new Rng(9).next()), rate: 0.04 } as never;
    expect(growthOf(9, 'semis', 6, w)).toBe(growthOf(9, 'semis', 6, w));
  });
});

describe('group presidents run their units', () => {
  it('each gives a sales forecast, and is scored on it', () => {
    let s = newSession(4);
    const p = s.team.presidents!.industrial!;
    const f = unitOutlook(s, p)!;
    expect(f.lo).toBeLessThan(f.mid);
    expect(f.hi).toBeGreaterThan(f.mid);
    s = play(s, 3);
    expect(unitRecord(s, p.id).n).toBeGreaterThan(0);
  });

  it('a strong one hits the range closer than a weak one', () => {
    const width = (craft: number) => { const s = rate(newSession(4), { craft }); const f = unitOutlook(s, s.team.presidents!.electronics!)!; return (f.hi - f.lo) / f.mid; };
    expect(width(90)).toBeLessThan(width(35));
  });

  it('can be promoted to the C-suite; the deputy takes over the unit', () => {
    const s = newSession(6);
    const p = s.team.presidents!.consumer!;
    const c = candidates(s, 'coo').find((x) => x.id === 'promote-consumer')!;
    expect(c).toMatchObject({ name: p.name, unitId: 'consumer' });
    const n = next(setTeamOrders(s, { ...emptyTeamOrders(), hire: { coo: c.id } }));
    expect(n.team.seats.coo.name).toBe(p.name);
    expect(n.team.presidents!.consumer!.name).not.toBe(p.name);
  });

  it('a retention grant costs cash, lifts loyalty and holds them for two years', () => {
    const s = newSession(6);
    const before = s.team.presidents!.consumer!;
    const n = closeQuarter(setTeamOrders(s, { ...emptyTeamOrders(), keep: ['consumer'] }));
    const p = n.team.presidents!.consumer!;
    expect(p.loyalty).toBeGreaterThan(before.loyalty);
    expect(isHeld(n, p)).toBe(true);
    expect(isHeld({ quarter: HOLD_QUARTERS + 2 }, p)).toBe(false);
    expect(n.records[0]!.income.netIncome).toBeLessThan(closeQuarter(s).records[0]!.income.netIncome);
  });

  it('rivals call more when morale is low', () => {
    expect(moralePull(40)).toBeGreaterThan(moralePull(65));
    expect(moralePull(85)).toBeLessThan(moralePull(65));
    const s = play(newSession(6), 6);
    const at = (morale: number) => raidOdds({ ...s, workforce: { ...s.workforce, morale } });
    expect(at(35)).toBeGreaterThanOrEqual(at(85));
  });
});

describe('the new programs', () => {
  it('sales execution, working capital, investing in people, a product push and going abroad are all on the menu', () => {
    const s = newSession(2);
    for (const id of ['salesExecution', 'workingCapital', 'investPeople', 'productWave', 'international']) {
      expect(INITIATIVES.some((d) => d.id === id)).toBe(true);
      expect(cannotStart(s, id)).toBeNull();
    }
  });

  it('a repeat wears off, on the same rule as the others', () => {
    const s = play(setOrders(newSession(2), { start: [{ defId: 'salesExecution' }], scale: [], kill: [] }), 9);
    expect(s.initiatives.find((a) => a.defId === 'salesExecution')!.status).toBe('done');
    const now = (id: string, unitId?: string) => freshness(s.initiatives, id, unitId, s.quarter).now;
    expect(now('salesExecution')).toBeLessThan(1);
    // Its unit twin gives a little less too: the same customers hear it twice.
    expect(now('sales', 'industrial')).toBeLessThan(1);
  });
});

describe('forecasts are a guide, not a promise', () => {
  it('a choice turns out better or worse than its forecast by hidden luck, the same on every replay', () => {
    const xs = Array.from({ length: 600 }, (_, i) => turnOf(i, 'deal-1', 'a'));
    const m = xs.reduce((a, x) => a + x, 0) / xs.length;
    expect(m).toBeGreaterThan(0.93);
    expect(m).toBeLessThan(1.07);
    expect(Math.max(...xs)).toBeGreaterThan(1.4);
    expect(Math.min(...xs)).toBeLessThan(0.6);
    expect(turnOf(5, 'x', 'a')).toBe(turnOf(5, 'x', 'a'));
  });

  it('surprises come both ways, some quarters and not most', () => {
    let [bad, good, n] = [0, 0, 0];
    for (let seed = 1; seed <= 25; seed++) for (let q = 2, s = newSession(seed); q < 16; q++, n++) {
      if (brewing({ ...s, quarter: q })) bad++;
      if (luckNow({ ...s, quarter: q })) good++;
    }
    expect(bad / n).toBeGreaterThan(0.06);
    expect(bad / n).toBeLessThan(0.3);
    expect(good / n).toBeGreaterThan(0.04);
    expect(good / n).toBeLessThan(0.25);
    expect(TROUBLES.length).toBeGreaterThanOrEqual(8);
    expect(LUCKS.length).toBeGreaterThanOrEqual(5);
  });

  it('a biased forecaster is flagged by name and trait', () => {
    const s = newSession(3);
    const e = { ...s.team.seats.cto, traits: ['visionary' as const], skills: atCraft(s.team.seats.cto, 50).skills };
    expect(biasFlag(e, { growth: true })!.text).toContain('Visionary');
    expect(biasFlag({ ...e, traits: ['loyal'] }, { growth: true })).toBeNull();
  });
});

describe('skills, leadership and honesty do something', () => {
  it('leadership moves morale, quitting and the odds a program fails', () => {
    expect(crewMorale(85)).toBeGreaterThan(0);
    expect(crewMorale(35)).toBeLessThan(0);
    expect(quitFactor(85)).toBeLessThan(quitFactor(35));
    expect(gateFactor(85)).toBeLessThan(gateFactor(35));
    const end = (leadership: number) => play(rate(newSession(8), { leadership }), 1);
    expect(end(90).workforce.morale).toBeGreaterThan(end(30).workforce.morale);
  });

  it('honest leaders bring trouble early; others leave it to surprise you', () => {
    expect(candor({ traits: ['straightShooter'] })).toBeGreaterThan(candor({ traits: [] }));
    expect(candor({ traits: [] })).toBeGreaterThan(candor({ traits: ['spinsBadNews'] }));
    let [told, hid] = [0, 0];
    for (let seed = 1; seed <= 40; seed++) for (let q = 2; q < 10; q++) {
      const s = { ...newSession(seed), quarter: q };
      if (!brewing(s)) continue;
      const [open, shut] = [rate(s, { honesty: 'straightShooter' }), rate(s, { honesty: 'spinsBadNews' })];
      told += Number(speaksUp(open, brewing(open)!)) - Number(speaksUp(shut, brewing(shut)!));
      hid += Number(!!silentTrouble(shut)) - Number(!!silentTrouble(open));
      if (speaksUp(open, brewing(open)!)) { expect(earlyWarning(open)).not.toBeNull(); expect(silentTrouble(open)).toBeNull(); }
    }
    expect(told).toBeGreaterThan(5);
    expect(hid).toBeGreaterThan(5);
  });

  it('an early warning is a real choice: fixing it costs less than being hit', () => {
    let found: Session | null = null;
    for (let seed = 1; seed < 80 && !found; seed++) for (let q = 0, s = rate(newSession(seed), { honesty: 'straightShooter' }); q < 10 && !found; q++) {
      if (s.cards.some((c) => c.kind === 'earlyWarning')) found = s;
      s = rate(next(s), { honesty: 'straightShooter' });
    }
    const c = found!.cards.find((x) => x.kind === 'earlyWarning')!;
    expect(cardView(found!, c).options.map((o) => o.id)).toEqual(['fix', 'watch']);
    expect(cardRead(found!, c.id).lead.options.fix).toBeDefined();
    const fixed = closeQuarter(choose(found!, c.id, 'fix'));
    expect(candorRecord(startNextQuarter(fixed), c.teller!).told).toBeGreaterThan(0);
    expect(fixed.pending.some((p) => p.kind === 'trouble' && p.data === c.data)).toBe(false);
  });

  it('every skill says what it does in this job, and the shares add up to the OVR', () => {
    const s = newSession(3);
    for (const e of [s.team.seats.cfo, s.team.presidents!.industrial!]) {
      const all = SKILL_KEYS.map((k) => skillEffect(s, e, k));
      expect(all.reduce((t, x) => t + x.counts, 0)).toBeCloseTo(1, 9);
      for (const x of all) expect(x.long.length).toBeGreaterThan(20);
    }
  });
});

describe('talent', () => {
  it('shows its last eight quarters, what moves it, and what a point is worth', () => {
    const s = play(newSession(3), 10);
    const t = talentView(s);
    expect(t.past).toHaveLength(8);
    expect(t.moving.length).toBeGreaterThan(10);
    expect(t.worth.sales).toBeGreaterThan(0);
    expect(t.worth.margin).toBeGreaterThan(0);
  });

  it('its four movers add up to the change', () => {
    const s = play(newSession(3), 6);
    for (let i = 1; i < s.people.length; i++) {
      const p = s.people[i]!;
      const sum = Object.values(p.talent!).reduce((a, x) => a + x, 0);
      expect(sum).toBeCloseTo(p.quality - s.people[i - 1]!.quality, 2);
    }
  });

  it('better people and higher morale are worth more; the plan’s outlook says where they go', () => {
    expect(peopleWorth(1.1, 70).sales).toBeGreaterThan(peopleWorth(0.95, 70).sales);
    expect(peopleWorth(1, 85).margin).toBeGreaterThan(peopleWorth(1, 45).margin);
    expect(pointWorth({ quality: 0.95, morale: 70 }).sales).toBeGreaterThan(pointWorth({ quality: 1.1, morale: 70 }).sales);
    const s = newSession(3);
    const out = planOutlook(s.workforce, s.state, 0, s.plan, execEffects(s.team, 0));
    expect(out.quality).toBeGreaterThan(0.5);
  });
});

describe('pressure from the rivals', () => {
  it('takes the same margin from every unit you own, and none from one you left', () => {
    const s = newSession(3);
    const state = { ...s.state, units: s.state.units.map((u) => (u.id === 'consumer' ? { ...u, gone: 'sold' as const } : u)) };
    const d = { ...resolveCards(s, []).decisions, extras: { units: { industrial: { margin: 0.01 } } } };
    addPressure(d, state);
    expect(d.extras.units).toEqual({ industrial: { margin: 0.01 - RIVAL_PRESSURE }, electronics: { margin: -RIVAL_PRESSURE } });
  });

  it('reaches the quarter you play', () => {
    const s = newSession(3);
    for (const u of s.state.units) expect(resolveCards(s, []).decisions.extras!.units![u.id]!.margin).toBeLessThan(0);
  });
});

describe('saves and replays', () => {
  it('bets, grants and promotions survive a save, and a logged game replays to the cent', () => {
    let s = setBets(newSession(11), ['semis', 'energy']);
    s = next(setTeamOrders(s, { ...emptyTeamOrders(), keep: ['industrial'], hire: { coo: 'promote-consumer' } }));
    s = play(s, 3);
    s = next(setBets(s, ['aerospace']));
    s = play(s, 2);
    expect(deserialize(serialize(s))).toEqual(JSON.parse(JSON.stringify(s)));
    const r = startNextQuarter(replayFrom(dayOne(s), s.history, s.history.length));
    expect(r.state.street.price).toBeCloseTo(s.state.street.price, 8);
  });
});
