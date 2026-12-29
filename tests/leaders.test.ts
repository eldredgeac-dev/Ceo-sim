import { describe, expect, it } from 'vitest';
import { BENCH_ID, BENCH_SIZE, READY, yearChanges } from '../game/bench';
import { ROLES, candidates, emptyTeamOrders, findLeader, inheritedTeam, shownPotential, type Exec } from '../game/execs';
import { COACH_SLOTS, yearOf } from '../game/growth';
import type { Leader } from '../game/leaders';
import { presidentMarket } from '../game/presidents';
import { raidOutcome } from '../game/raids';
import { replayFrom } from '../game/recap';
import { closeQuarter, dayOne, deserialize, newSession, serialize, setTeamOrders, startNextQuarter, type Session } from '../game/session';
import { JOB, JOBS, SKILL_KEYS, blocked, ovr, ovrIn } from '../game/skills';

const next = (s: Session) => startNextQuarter(closeQuarter(s));
const play = (s: Session, n: number) => { for (let i = 0; i < n; i++) s = next(s); return s; };
const people = (s: Session): Leader[] => [...ROLES.map((r) => s.team.seats[r]), ...Object.values(s.team.presidents!), ...s.team.bench!];
const seeds = Array.from({ length: 25 }, (_, i) => i + 1);

describe('one rating for the job', () => {
  it('is built from the seven skills, and nothing is left of competence or integrity', () => {
    for (const j of JOBS) expect(Object.values(JOB[j].craft).reduce((a, x) => a + x, 0)).toBeCloseTo(1, 9);
    for (const e of people(newSession(3))) {
      expect(Object.keys(e.skills).sort()).toEqual([...SKILL_KEYS].sort());
      expect(ovr(e)).toBeGreaterThan(0);
      expect(ovr(e)).toBeLessThan(100);
    }
    expect(serialize(newSession(3))).not.toMatch(/competence|integrity/);
  });

  it('the same person rates differently in each job; presidents fit COO best, sometimes CMO', () => {
    let [coo, cmo, n] = [0, 0, 0];
    for (const seed of seeds) for (const p of Object.values(newSession(seed).team.presidents!)) {
      n++;
      expect(blocked(p, 'coo')).toBeNull();
      if (!blocked(p, 'cmo')) cmo++;
      coo += Number(ROLES.filter((r) => !blocked(p, r)).sort((a, b) => ovrIn(p, b) - ovrIn(p, a))[0] === 'coo');
      expect(new Set(JOBS.map((j) => Math.round(10 * ovrIn(p, j)))).size).toBeGreaterThan(4);
    }
    expect(coo / n).toBeGreaterThan(0.5);
    expect(cmo / n).toBeGreaterThan(0.15);
    expect(cmo / n).toBeLessThan(0.75);
  });

  it('blocks a job without the background, says why, and never offers it', () => {
    for (const seed of seeds) {
      const s = newSession(seed);
      for (const role of ROLES) for (const c of candidates(s, role)) expect(blocked(c, role)).toBeNull();
      for (const p of Object.values(s.team.presidents!)) for (const role of ['cto', 'gc', 'chro'] as const) {
        expect(blocked(p, role)).toMatch(/^Needs a .* background\. Theirs is /);
        // Asking for it anyway does nothing.
        const n = closeQuarter(setTeamOrders(s, { ...emptyTeamOrders(), hire: { [role]: `promote-${p.unitId}` } }));
        expect(n.team.incoming[role]).toBeUndefined();
      }
    }
  });
});

describe('growth and potential', () => {
  const e = (age: number, potential: number): Exec => ({ ...inheritedTeam(1).seats.cto, age, potential });
  const quiet = { results: 0, coached: 0, stretch: false };

  it('the young improve, faster with results, coaching and a stretch job; the old slip', () => {
    const at = (g: Partial<Parameters<typeof yearOf>[2]>, age = 38) => yearOf(e(age, ovr(e(age, 0)) + 20), 'cto', { ...quiet, ...g }, 0).points;
    expect(at({})).toBeGreaterThan(2);
    expect(at({ coached: 4 })).toBeGreaterThan(1.5 * at({}));
    expect(at({ stretch: true })).toBeGreaterThan(at({}));
    expect(at({ results: 1 })).toBeGreaterThan(at({ results: -1 }));
    expect(at({}, 48)).toBeLessThan(at({}));
    expect(at({}, 59)).toBeLessThan(0);
  });

  it('changes land once a year with their reasons, and coaching two people shows', () => {
    const s0 = newSession(5);
    const [a, b] = s0.team.bench!;
    const s = setTeamOrders(s0, { ...emptyTeamOrders(), coach: [a!.id, b!.id, s0.team.bench![2]!.id] });
    const q3 = play(s, 3);
    expect(q3.team.coaching).toHaveLength(COACH_SLOTS);
    expect(ovr(findLeader(q3.team, a!.id)!)).toBe(ovr(a!));
    const [with_, without] = [next(q3), play(s0, 4)];
    const grew = (x: Session) => { const y = findLeader(x.team, a!.id)?.year; return y ? y.to - y.from : 0; };
    expect(grew(with_)).toBeGreaterThan(1.3 * grew(without));
    expect(yearChanges(with_).length).toBeGreaterThan(8);
    expect(findLeader(with_.team, a!.id)!.year!.why).toContain('your coaching');
    expect(findLeader(with_.team, a!.id)!.age).toBe(a!.age + 1);
    // The next year starts from nothing coached.
    expect(findLeader(with_.team, a!.id)!.coached).toBeUndefined();
  });

  it('potential starts as a wide guess and gets clearer', () => {
    const b = newSession(6).team.bench![0]!;
    const width = (q: number) => { const r = shownPotential({ quarter: q }, b); return r.hi - r.lo; };
    expect(width(0)).toBeGreaterThanOrEqual(10);
    expect(width(12)).toBeLessThan(width(0));
  });
});

describe('the bench', () => {
  it('has four, and a place that opens is filled the next year', () => {
    const s = newSession(8);
    expect(s.team.bench).toHaveLength(BENCH_SIZE);
    const b = s.team.bench!.find((x) => !blocked(x, 'president'))!;
    const c = presidentMarket(s, 'consumer').find((x) => x.id === BENCH_ID + b.id)!;
    const n = next(setTeamOrders(s, { ...emptyTeamOrders(), gp: { consumer: c.id } }));
    expect(n.team.presidents!.consumer).toMatchObject({ id: b.id, name: b.name, since: 1, known: b.since, stretchFrom: 1 });
    expect(n.team.bench).toHaveLength(BENCH_SIZE - 1);
    expect(play(n, 3).team.bench).toHaveLength(BENCH_SIZE);
  });

  it('can take a top seat they have the background for, and it replays exactly', () => {
    const s = newSession(8);
    const b = s.team.bench!.find((x) => x.track !== 'president')!;
    const role = ROLES.find((r) => !blocked(b, r))!;
    const n = play(setTeamOrders(s, { ...emptyTeamOrders(), hire: { [role]: BENCH_ID + b.id }, coach: [b.id] }), 5);
    expect(n.team.seats[role].name).toBe(b.name);
    expect(n.team.bench!.some((x) => x.id === b.id)).toBe(false);
    expect(n.team.seats[role].year!.why.join()).toMatch(/coaching|stretches/);
    const again = replayFrom(dayOne(n), n.history, n.quarter);
    expect(again.state).toEqual(n.state);
    expect(deserialize(serialize(n))!.team).toEqual(n.team);
  });

  it('someone ready for more grows restless, and a rival can take them', () => {
    const s = newSession(9);
    const ready = { ...s.team.bench![0]!, skills: Object.fromEntries(SKILL_KEYS.map((k) => [k, READY + 8])) as Leader['skills'], loyalty: 60 };
    const t = { ...s, team: { ...s.team, bench: [ready, ...s.team.bench!.slice(1)] } };
    expect(next(t).team.bench![0]!.loyalty).toBeLessThan(60);
    const card = { id: '0-raid', kind: 'raid', choice: 'pass', rivalId: s.rivals[0]!.id, person: { id: ready.id, name: ready.name, bench: true, pay: ready.pay, stays: 0.5 }, roll: 0.9 };
    const raided = { ...t, cards: [card] } as Session;
    expect(raidOutcome(raided)).toMatchObject({ how: 'left', prospect: { id: ready.id } });
    const n = closeQuarter(raided);
    expect(n.team.bench!.some((x) => x.id === ready.id)).toBe(false);
    expect(n.team.news.some((x) => x.bench && x.kind === 'poached')).toBe(true);
    const kept = closeQuarter({ ...raided, cards: [{ ...card, choice: 'match' }] } as Session).team.bench![0]!;
    expect(kept.pay).toBeGreaterThan(ready.pay);
  });

  it('rivals do come for the bench now and then', () => {
    let calls = 0;
    for (const seed of seeds) { let s = newSession(seed); for (let q = 0; q < 12; q++) { calls += s.cards.filter((c) => c.person?.bench).length; s = next(s); } }
    expect(calls).toBeGreaterThan(1);
  }, 120_000);
});

