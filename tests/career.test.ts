import { describe, expect, it } from 'vitest';
import { deliberate, playCareer } from '../bots/players';
import { ttmEbitda } from '../engine/metrics';
import { CAREER_QUARTERS, RENEW_BAR, careerMoment, careerReturn, careerView, finishCareer, newCareer, retire, stay, takeJob } from '../game/career';
import { cardView } from '../game/cards';
import { ROLES, emptyTeamOrders, execSigning, market, shownOvr } from '../game/execs';
import { withLedger } from '../game/ledger';
import { averageNote, builtSince } from '../game/investors';
import { lengthOf } from '../game/length';
import { peerTsr } from '../game/rivals';
import { rivalYear } from '../game/stock';
import { STYLE, SETTLING, deputyOf, liftOf, presidentMarket, type President } from '../game/presidents';
import { MATCH_RAISE, RAID_GAP, raidOutcome } from '../game/raids';
import { atCraft } from '../game/skills';
import { replayFrom } from '../game/recap';
import { choose, closeQuarter, dayOne, deserialize, openCall, finishCall, serialize, setPosture, setTeamOrders, startNextQuarter, tenureTsr, type Session } from '../game/session';
import { defaultCall } from '../game/call';

/** One quarter on autopilot, up to the results. */
const report = (s: Session) => finishCall(openCall(s), defaultCall(0.036));
/** Autopilot to the first career moment that fits, staying at the others. */
function until(seed: number, fits: (s: Session) => boolean): Session | null {
  let s = newCareer(seed);
  for (;;) {
    s = report(s);
    if (s.quarter >= lengthOf(s)) return null;
    const m = careerMoment(s);
    if (m && fits(s)) return s;
    if (m?.due && !m.board.renews) return null;
    s = m ? stay(s) : startNextQuarter(s);
  }
}
const find = (fits: (s: Session) => boolean): Session => {
  for (let seed = 1; seed < 60; seed++) {
    const s = until(seed, fits);
    if (s) return s;
  }
  throw new Error('No game got there.');
};

describe('a ten-year career', () => {
  it('runs forty quarters over contracts that end after years 4, 7 and 10', () => {
    // The first career whose board renews both times: which one that is moves with every change to the game.
    const play = (seed: number) => {
      let s = newCareer(seed);
      const ends: number[] = [];
      while (s.quarter < CAREER_QUARTERS && s.phase !== 'ended') {
        const was = s.quarter;
        s = report(s);
        if (s.quarter === was) return null;
        if (s.quarter >= lengthOf(s)) break;
        const m = careerMoment(s);
        if (m?.due) {
          if (!m.board.renews) return null;
          ends.push(s.quarter);
        }
        s = m ? stay(s) : startNextQuarter(s);
      }
      return s.quarter === CAREER_QUARTERS ? { s, ends } : null;
    };
    let found: ReturnType<typeof play> = null;
    for (let seed = 1; seed < 40 && !found; seed++) found = play(seed);
    const { s, ends } = found!;
    expect(ends).toEqual([16, 28]);
    expect([s.career!.contract.until, s.quarter, s.career!.renewed]).toEqual([40, 40, 2]);
    const done = finishCareer(s);
    expect([done.phase, done.career!.end]).toEqual(['ended', 'finished']);
    expect(serialize(deserialize(serialize(done))!)).toBe(serialize(done));
  }, 180_000);

  it('the board renews at the bar and lets you go below it, and then someone always calls', () => {
    const s = find((x) => careerMoment(x)!.board.left <= 0);
    const at = (confidence: number, stage: 'fine' | 'probation' = 'fine') => ({ ...s, board: { ...s.board!, confidence, stage } });
    const bad = at(RENEW_BAR - 1);
    const m = careerMoment(bad)!;
    expect(m.board.renews).toBe(false);
    expect(m.offers.length).toBeGreaterThan(0);
    expect(stay(bad)).toBe(bad);
    expect(retire(bad).career!.end).toBe('fired');
    expect(careerMoment(at(80, 'probation'))!.board.renews).toBe(false);
    const good = at(RENEW_BAR);
    expect(careerMoment(good)!.board.renews).toBe(true);
    expect(retire(good).career!.end).toBe('retired');
  });

  it('taking a rival’s job hands you their company as it stands and makes yours a rival', () => {
    const s = find((x) => careerMoment(x)!.offers.length > 0 && careerMoment(x)!.board.renews);
    const o = careerMoment(s)!.offers[0]!;
    const theirs = s.rivals.find((r) => r.id === o.rivalId)!.state;
    const n = takeJob(s, o.rivalId);
    expect([n.quarter, n.phase, lengthOf(n)]).toEqual([0, 'briefing', 40 - s.quarter]);
    expect(n.state.config.name).toBe(theirs.config.name);
    expect(n.state.street.price).toBe(theirs.street.price);
    expect(n.state.units.map((u) => u.quarterlyRevenue)).toEqual(theirs.units.map((u) => u.quarterlyRevenue));
    const old = n.rivals.find((r) => r.id === s.career!.companyId)!;
    expect(old.state.street.price).toBe(s.state.street.price);
    expect(old.state.units.map((u) => u.quarterlyRevenue)).toEqual(s.state.units.map((u) => u.quarterlyRevenue));
    expect(n.rivals).toHaveLength(s.rivals.length);
    // A mid-contract move forfeits the stock; the résumé keeps the job.
    expect(n.career!.jobs).toMatchObject([{ ticker: s.state.config.ticker, quarters: s.quarter, end: careerMoment(s)!.due ? 'moved' : 'quit' }]);
    // The new job plays, saves, and replays exactly, with its decisions measured.
    let x = n;
    for (let q = 0; q < 4; q++) x = q < 3 ? startNextQuarter(report(x)) : withLedger(report(x));
    expect(replayFrom(dayOne(x), x.history, x.quarter).state).toEqual(x.state);
    expect(x.review).toBeDefined();
    expect(serialize(deserialize(serialize(x))!)).toBe(serialize(x));
  });

  it('a company you wrecked and left counts in the rivals’ average only for what was left of it', () => {
    // The same career, with a stock that lost 70% in the last quarter.
    const fallen = (x: Session, by: number): Session => ({ ...x, records: x.records.map((r, i) => (i === x.records.length - 1 ? { ...r, priceReturn: (1 + r.priceReturn) * by - 1, totalReturn: (1 + r.totalReturn) * by - 1 } : r)) });
    // One where the same rival still calls after the fall, and a stock that then triples is still short of what it was.
    const s = find((x) => careerMoment(x)!.offers.length > 0 && careerMoment(fallen(x, 0.3))?.offers.some((o) => o.rivalId === careerMoment(x)!.offers[0]!.rivalId) === true && builtSince(x).you / Math.min(1, builtSince(x).peers) < 1.1);
    const home = s.career!.companyId;
    const go = (x: Session) => takeJob(x, careerMoment(s)!.offers[0]!.rivalId);
    const wreckAt = (x: Session) => x.rivals.find((r) => r.id === home)!;
    const [you, peers] = [builtSince(s).you, builtSince(s).peers];
    const n = go(fallen(s, 0.3));
    const w = wreckAt(n).weight!;
    expect(w).toBeCloseTo((0.3 * you) / Math.min(1, peers), 9);
    // Nobody else weighs less, and a company left in good shape counts in full.
    expect(n.rivals.filter((r) => r.weight !== undefined)).toHaveLength(1);
    expect(go(fallen(s, 3)).rivals.every((r) => r.weight === undefined)).toBe(true);

    // It triples while the others stand still: every average hears of it, faintly and equally.
    const x: Session = { ...n, quarter: 4, records: s.records.slice(0, 4), rivals: n.rivals.map((r) => ({ ...r, tsrUnits: [1, 1, 1, 1, 1], prices: [1, 1, 1, 1, r.id === home ? 3 : 1].map((k) => k * r.prices[0]!) })) };
    const avg = (2 + 3 * w) / (2 + w);
    expect(avg).toBeLessThan(1.45);
    expect(tenureTsr(x).peers).toBeCloseTo(avg - 1, 9);
    expect(builtSince(x).peers).toBeCloseTo(avg, 9);
    expect(rivalYear(x)).toBeCloseTo(avg - 1, 9);
    expect(careerReturn(x).peers / n.career!.jobs[0]!.peers).toBeCloseTo(avg, 9);
    expect(averageNote(x.rivals)).toContain(`${Math.round(100 * w)}% as much`);
    // Left with next to nothing, it doesn't count at all, unless that is all there is.
    const [gone, all] = [x.rivals.map((r) => (r.id === home ? { ...r, weight: 0.03 } : r)), x.rivals.map((r) => ({ ...r, weight: 0.03 }))];
    expect(peerTsr(gone, 4)).toBeCloseTo(1, 6);
    expect(peerTsr(all, 4)).toBeCloseTo(5 / 3, 6);
    expect(averageNote(gone)).toContain('counts for nothing.');
    // Its weight comes back as it recovers, and going back to it doesn't wipe the slate.
    const last = s.quarter;
    const run = (r: Session['rivals'][number], by: number) => ({ ...r, tsrUnits: Array(last + 1).fill(1) as number[], prices: Array.from({ length: last + 1 }, (_, q) => r.prices[0]! * (q === last ? by : 1)) });
    const later: Session = { ...s, quarter: last, career: { ...n.career!, before: 0 }, board: { ...s.board!, stage: 'fired' }, rivals: n.rivals.map((r) => run(r, r.id === home ? 3 : 9)) };
    const elsewhere = takeJob({ ...later, rivals: later.rivals.map((r) => (r.id === home ? run(r, 3) : run(r, 2))) }, later.rivals.find((r) => r.id !== home)!.id);
    expect(elsewhere.rivals.find((r) => r.id === home)!.weight).toBeCloseTo(3 * w, 9);
    const back = takeJob(later, home);
    expect(back.career!.companyId).toBe(home);
    expect(back.career!.weight).toBeCloseTo(3 * w, 9);
  });

  it('the return follows you from job to job into one score', () => {
    // Let go or sold in mid-year, you wait for the next one, so only careers without that add up to forty quarters.
    const r: ReturnType<typeof playCareer>[] = [];
    for (let seed = 1; seed < 40 && !r.some((c) => c.jobs > 1); seed++) {
      const c = playCareer(seed, deliberate(), 'move');
      if (!c.fired && !c.view.jobs.some((j) => j.end === 'sold')) r.push(c);
    }
    expect(r.length).toBeGreaterThan(0);
    for (const c of r) {
      expect(c.view.jobs.reduce((a, j) => a + j.quarters, 0)).toBe(CAREER_QUARTERS);
      expect(c.view.you).toBeCloseTo(100 * c.view.jobs.reduce((a, j) => a * j.you, 1), 6);
      expect(c.score).toBeGreaterThanOrEqual(0);
      expect(c.score).toBeLessThanOrEqual(100);
    }
    expect(r.some((c) => c.jobs > 1)).toBe(true);
    expect(careerView(newCareer(1)).score).toBeGreaterThan(0);
  }, 600_000);

  it('no rival is run into the ground or hoards cash over ten years', () => {
    for (const seed of [51, 4]) {
      let s = newCareer(seed);
      while (s.quarter < 39) s = startNextQuarter({ ...closeQuarter(s), career: undefined });
      for (const r of s.rivals) {
        expect(ttmEbitda(r.state)).toBeGreaterThan(0);
        expect(r.state.balance.cash - r.state.balance.debt).toBeLessThan(1.5 * ttmEbitda(r.state));
      }
    }
  });
});

describe('group presidents', () => {
  const at = (x: number) => atCraft(newCareer(1).team.presidents!.industrial!, x, 60).skills;
  const p = (patch: Partial<President>): President => ({ ...newCareer(1).team.presidents!.industrial!, ...patch });

  it('one runs each business; skill moves growth and margin, and a style pays on its own posture', () => {
    const s = newCareer(3);
    expect(Object.keys(s.team.presidents!).sort()).toEqual(['consumer', 'electronics', 'industrial']);
    const [weak, strong] = [liftOf(p({ skills: at(40), style: 'grower' }), 'maintain'), liftOf(p({ skills: at(85), style: 'grower' }), 'maintain')];
    expect(strong.trend).toBeGreaterThan(weak.trend);
    expect(strong.margin).toBeGreaterThan(weak.margin);
    for (const style of ['grower', 'operator', 'fixer'] as const) {
      const suited = liftOf(p({ style }), STYLE[style].suits[0]!);
      const other = liftOf(p({ style }), style === 'grower' ? 'fix' : 'invest');
      expect(suited.trend + suited.margin).toBeGreaterThan(other.trend + other.margin);
    }
  });

  it('a star in every seat beats a weak one, in sales and margin', () => {
    const end = (seed: number, competence: number) => {
      let s = newCareer(seed);
      for (let q = 0; q < 12; q++) {
        s = { ...s, team: { ...s.team, presidents: Object.fromEntries(Object.entries(s.team.presidents!).map(([k, x]) => [k, { ...atCraft(x, competence), style: 'operator' as const }])) } };
        // Same postures for both: each would draft their own.
        for (const id of Object.keys(s.postures)) s = setPosture(s, id, 'maintain');
        s = startNextQuarter(closeQuarter(s));
      }
      const r = s.records.at(-1)!.income;
      return { revenue: r.revenue, margin: r.adjustedEbitda / r.revenue };
    };
    // Over several games: in any one, a different program or raid can hide it.
    const over = (competence: number) => {
      const xs = Array.from({ length: 8 }, (_, i) => end(5 + i, competence));
      return { revenue: xs.reduce((t, x) => t + x.revenue, 0), margin: xs.reduce((t, x) => t + x.margin, 0) / xs.length };
    };
    const [star, weak] = [over(90), over(35)];
    expect(star.revenue).toBeGreaterThan(1.005 * weak.revenue);
    expect(star.margin).toBeGreaterThan(weak.margin + 0.002);
  }, 180_000);

  it('a new one takes over next quarter, costs severance, and needs time to show', () => {
    const s = newCareer(4);
    const c = presidentMarket(s, 'consumer');
    expect(c[0]!.from).toBe('deputy');
    const hire = c.at(-1)!;
    const n = closeQuarter(setTeamOrders(s, { ...emptyTeamOrders(), gp: { consumer: hire.id } }));
    expect(n.team.presidents!.consumer).toMatchObject({ name: hire.name, since: 1 });
    expect(n.records[0]!.income.netIncome).toBeLessThan(closeQuarter(s).records[0]!.income.netIncome);
    expect(SETTLING).toBeGreaterThan(0);
    const r = shownOvr(s, s.team.presidents!.consumer!);
    expect(r.hi).toBeGreaterThan(r.lo);
  });
});

describe('poaching, both ways', () => {
  const raided = (fits: (s: Session) => boolean): Session => {
    for (let seed = 1; seed < 80; seed++) {
      let s: Session = { ...newCareer(seed), career: undefined };
      for (let q = 0; q < 14; q++) {
        if (s.cards.some((c) => c.kind === 'raid') && fits(s)) return s;
        s = startNextQuarter(report(s));
      }
    }
    throw new Error('No raid found.');
  };
  const raid = (s: Session) => s.cards.find((c) => c.kind === 'raid')!;

  it('match keeps a president and raises their pay; letting go brings in the deputy', () => {
    const s = raided((x) => !!raid(x).unitId);
    const c = raid(s);
    const now = s.team.presidents![c.unitId!]!;
    expect(cardView(s, c).options.map((o) => o.id).sort()).toEqual(['case', 'match']);
    const kept = closeQuarter(choose(s, c.id, 'match')).team.presidents![c.unitId!]!;
    expect([kept.id, kept.pay]).toEqual([now.id, Math.round(10 * now.pay * (1 + MATCH_RAISE)) / 10]);
    const gone = closeQuarter(choose(s, c.id, 'pass')).team.presidents![c.unitId!]!;
    expect(gone.name).toBe(deputyOf(s, c.unitId!, s.quarter + 1).name);
    // Asking works or fails by the luck on the card.
    const asked = choose(s, c.id, 'case');
    expect(raidOutcome(asked)!.how).toBe(c.roll! < c.person!.stays ? 'stayed' : 'left');
  });

  it('letting an executive go empties the seat, with a mark in the news, and replays exactly', () => {
    const s = raided((x) => !!raid(x).person!.role);
    const c = raid(s);
    const role = c.person!.role!;
    expect(role).not.toBe('chro');
    let n = withLedger(finishCall(openCall(choose(s, c.id, 'pass')), defaultCall(0.036)));
    expect(n.team.alumni.at(-1)).toMatchObject({ why: 'poached', exec: { name: c.person!.name } });
    expect(n.team.seats[role].name).not.toBe(c.person!.name);
    n = startNextQuarter(n);
    expect(n.team.news.some((x) => x.kind === 'poached')).toBe(true);
    expect(replayFrom(dayOne(n), n.history, n.quarter).state).toEqual(n.state);
    // The next raid waits.
    for (let q = 1; q < RAID_GAP; q++) {
      expect(n.cards.some((x) => x.kind === 'raid')).toBe(false);
      n = startNextQuarter(report(n));
    }
  });

  it('hiring from a rival costs a signing payment and brings them after your people', () => {
    const s = newCareer(11);
    const [role, them] = ROLES.flatMap((r) => market(s, r).filter((e) => e.from).map((e) => [r, e] as const))[0]!;
    expect(execSigning(them)).toBeGreaterThan(0);
    const n = closeQuarter(setTeamOrders(s, { ...emptyTeamOrders(), hire: { [role]: them.id } }));
    expect(n.flags.raidedUntil).toBeGreaterThan(s.quarter);
    expect(n.records[0]!.income.netIncome).toBeLessThan(closeQuarter(s).records[0]!.income.netIncome);
  });
});
