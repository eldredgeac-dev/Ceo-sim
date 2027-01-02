import { afterEach, describe, expect, it } from 'vitest';
import { BENCH_ID, LOYAL_ASK, benchStyle, movingTo } from '../game/bench';
import { AGAINST, costView, lineDetail } from '../game/costs';
import { buildDeck } from '../game/deck';
import { ROLES, SEVERANCE_YEARS, candidates, emptyTeamOrders, marketPay, orderEffects, ordersText, payOf, type Role } from '../game/execs';
import { exact, exactDelta, money, moneyDelta, setTenths } from '../game/format';
import { INITIATIVES, planCost } from '../game/initiatives';
import { cancelChain, chainFrom, chains, field, fitFor, hrPick, idFor, leavesBehind, put, sourceOf, withOrders, without } from '../game/moves';
import { originFor } from '../game/origins';
import { newCareer } from '../game/career';
import { deputyOf, presidentMarket, signingFee } from '../game/presidents';
import { readSave } from '../game/saves';
import { closeQuarter, newSession, serialize, startNextQuarter, type Session } from '../game/session';
import { showFor, type Size } from '../game/size';
import { fixCost } from '../game/surprises';
import { blocked, ovrIn } from '../game/skills';

afterEach(() => setTenths(false));
const start = (seed: number, size: Size): Session => newCareer(seed, originFor(seed, size));
const next = (s: Session) => startNextQuarter(closeQuarter(s));
const millions = (x: string) => Number(x.replace('−', '-').replace(/[+$M]/g, ''));

describe('small amounts', () => {
  it('show a tenth under $10M at a small company, and whole millions at a large one', () => {
    showFor(start(3, 'small').state);
    expect([0.4, 3, 9.94, 12.4, 173.2].map(money)).toEqual(['$0.4M', '$3.0M', '$9.9M', '$12M', '$173M']);
    expect([money(-0.4), money(0), money(0.02), moneyDelta(0.4), moneyDelta(-0.03), exact(12.36), exactDelta(-12.36)]).toEqual(['−$0.4M', '$0M', '$0M', '+$0.4M', '$0M', '$12.4M', '−$12.4M']);
    showFor(start(3, 'large').state);
    expect([0.4, 3.2, 12.4].map(money)).toEqual(['$0M', '$3M', '$12M']);
    expect(exact(12.36)).toBe('$12M');
  });

  it('no program or fix is charged $0, or rounded up to $1M, at a small company', () => {
    const all: number[] = [];
    for (const seed of [1, 2, 3]) {
      const s = start(seed, 'small');
      showFor(s.state);
      for (const d of INITIATIVES) {
        const c = planCost(s, d, s.state.units[0]!.id);
        expect(c.perQuarter, d.id).toBeGreaterThan(0);
        expect(money(c.perQuarter)).not.toBe('$0M');
        all.push(c.perQuarter);
      }
      for (let i = 0; i < 10; i++) all.push(fixCost(s, i));
    }
    expect(all.filter((x) => x < 1).length).toBeGreaterThan(5);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0.1);
  });

  it('"Where the money goes" and the slides add up as read, to a tenth', () => {
    for (const seed of [2, 5]) {
      let s = start(seed, 'small');
      for (let q = 0; q < 5; q++) s = q < 4 ? next(s) : closeQuarter(s);
      showFor(s.state);
      const v = costView(s, 'quarter')!;
      const at = (id: string) => v.lines.find((l) => l.id === id)?.now.dollars ?? 0;
      expect(at('sales') - at('cogs')).toBeCloseTo(at('gross'), 6);
      expect(at('gross') - at('sga') - at('rd') - at('depreciation')).toBeCloseTo(at('operating'), 6);
      expect(at('operating') - at('special') - at('gain') - at('interest') - at('tax') - at('minority')).toBeCloseTo(at('profit'), 6);
      expect(v.lines.some((l) => !Number.isInteger(l.now.dollars))).toBe(true);
      for (const a of AGAINST.filter((x) => x.id !== 'rivals')) for (const l of v.lines) {
        const d = lineDetail(s, l.id, a.id)!;
        if (d.moved.length) expect(d.moved.reduce((x, p) => x + p.value, 0), `${l.id} ${a.id}`).toBeCloseTo(d.change, 6);
      }
      const d = buildDeck(s);
      expect(d.tenths).toBe(true);
      expect(d.sales.bars.reduce((x, b) => x + millions(b.text), millions(d.sales.from.text))).toBeCloseTo(millions(d.sales.to.text), 6);
      for (const side of [d.cash.sources, d.cash.uses]) expect(side.reduce((x, r) => x + millions(r.text), 0)).toBeCloseTo(millions(d.cash.total), 6);
    }
    expect(buildDeck(closeQuarter(newSession(4))).tenths).toBeUndefined();
  });
});

describe('pay for your own people', () => {
  it('a promotion asks for pay that fits the company, whatever its size', () => {
    for (const size of ['small', 'mid', 'large'] as Size[]) for (const seed of [1, 2, 3]) {
      const s = start(seed, size);
      const scale = s.team.pay ?? 1;
      if (size === 'small') expect(scale).toBeLessThan(0.6);
      const now = new Map([...Object.values(s.team.presidents ?? {}).map((p) => [`promote-${p.unitId}`, p.pay] as const), ...(s.team.bench ?? []).map((b) => [BENCH_ID + b.id, b.pay] as const)]);
      let seen = 0;
      for (const role of ROLES) for (const c of candidates(s, role)) {
        if (!now.has(c.id)) continue;
        seen++;
        // 15% under the market here, or a 15% raise if that is more. Salary and equity each round to a tenth.
        const ask = Math.max(LOYAL_ASK * scale * marketPay(role, ovrIn(c, role)), 1.15 * now.get(c.id)!);
        expect(Math.abs(payOf(c) - ask), `${size} ${seed} ${c.id} ${role}`).toBeLessThanOrEqual(0.101);
      }
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('the scale lasts past the first quarter, and a save that lost it gets it back', () => {
    const from = start(2, 'small');
    const s = next(next(from));
    expect(from.team.pay).toBeLessThan(0.6);
    expect(s.team.pay).toBe(from.team.pay);
    const { pay: _lost, ...team } = s.team;
    const read = readSave(serialize({ ...s, team }));
    expect(read.ok && read.session.team.pay).toBe(from.team.pay);
    const large = next(newSession(2));
    expect('pay' in large.team).toBe(false);
  });

  it('people who join the bench later are paid for the size of the company too', () => {
    let s = start(2, 'small');
    s = { ...s, team: { ...s.team, bench: [] } };
    for (let q = 0; q < 4; q++) s = next(s);
    expect(s.team.bench!.length).toBeGreaterThan(0);
    for (const b of s.team.bench!) expect(b.pay).toBeLessThanOrEqual(0.9 * s.team.pay! + 0.1);
  });
});

describe('promote, and fill the job they leave', () => {
  const s = newSession(7);
  const [a, b] = s.state.units.map((u) => u.id) as [string, string];
  const pa = s.team.presidents![a]!;
  const toCoo = put(emptyTeamOrders(), { role: 'coo' }, idFor({ unitId: a }, { role: 'coo' }));

  it('opens the old job, offers bench, leaders and outsiders, and does both moves', () => {
    const on = withOrders(s, toCoo);
    const { moves, open } = chainFrom(on, { role: 'coo' });
    expect(moves).toHaveLength(1);
    expect(open).toEqual({ unitId: a });
    expect(new Set(field(on, open!).map(sourceOf))).toEqual(new Set(['bench', 'leaders', 'outside']));
    const out = field(on, open!).find((p) => sourceOf(p) === 'outside')!;
    const both = withOrders(s, put(toCoo, open!, out.id));
    expect(chainFrom(both, { role: 'coo' })).toMatchObject({ open: null, moves: [{}, {}] });
    const then = next(both);
    expect(then.team.seats.coo.name).toBe(pa.name);
    expect(then.team.seats.coo.id).toBe(pa.id);
    expect(then.team.presidents![a]!.name).toBe(out.name);
    // The one promoted gets no severance, the old COO does, and the new president is paid to sign.
    const old = s.team.seats.coo;
    expect(orderEffects(both).charge).toBeCloseTo(SEVERANCE_YEARS * payOf(old), 6);
    const rival = presidentMarket(on, a).find((p) => signingFee(p) > 0);
    if (rival) expect(orderEffects(withOrders(s, put(toCoo, open!, rival.id))).opex - orderEffects(on).opex).toBeCloseTo(signingFee(rival), 6);
    expect(ordersText(both)).toContain(out.name);
  });

  it('a president can come across, and then their own unit needs someone', () => {
    const o = put(toCoo, { unitId: a }, idFor({ unitId: b }, { unitId: a }));
    expect(chainFrom(withOrders(s, o), { role: 'coo' }).open).toEqual({ unitId: b });
    const pb = s.team.presidents![b]!;
    const deputy = deputyOf(s, b, s.quarter + 1);
    const then = next(withOrders(s, o));
    expect(then.team.presidents![a]).toMatchObject({ id: pb.id, name: pb.name, style: pb.style, unitId: a });
    expect(then.team.presidents![b]!.name).toBe(deputy.name);
    expect(chains(withOrders(s, o))[0]!.at(-1)).toMatchObject({ byDefault: true, job: { unitId: b } });
  });

  it('an executive can change seats, or swap, without severance or leaving', () => {
    const pair = ROLES.flatMap((x) => ROLES.filter((y) => x !== y && !s.team.seats[x].interim && !blocked(s.team.seats[x], y)).map((y): [Role, Role] => [x, y]))[0]!;
    const [from, to] = pair;
    const who = s.team.seats[from];
    const o = put(emptyTeamOrders(), { role: to }, idFor({ role: from }, { role: to }));
    const fill = hrPick(withOrders(s, o), { role: from })!;
    const both = withOrders(s, put(o, { role: from }, fill.id));
    const then = next(both);
    expect(then.team.seats[to]).toMatchObject({ id: who.id, name: who.name, role: to });
    expect(then.team.seats[from].name).toBe(fill.name);
    expect(then.team.alumni.map((d) => d.exec.id)).not.toContain(who.id);
    // Nobody named for it: an acting exec covers, and they still haven't left the company.
    const alone = next(withOrders(s, o));
    expect(alone.team.seats[from].interim).toBe(true);
    expect(alone.team.alumni.map((d) => d.exec.id)).not.toContain(who.id);
  });

  it('two presidents can swap businesses, and both stay', () => {
    const one = put(emptyTeamOrders(), { unitId: a }, idFor({ unitId: b }, { unitId: a }));
    const swap = withOrders(s, put(one, { unitId: b }, idFor({ unitId: a }, { unitId: b })));
    expect(chainFrom(swap, { unitId: a })).toMatchObject({ open: null, moves: [{ cost: 0 }, { cost: 0 }] });
    expect(chains(swap)).toHaveLength(1);
    expect(orderEffects(swap).charge).toBe(0);
    const then = next(swap);
    expect([then.team.presidents![a]!.name, then.team.presidents![b]!.name]).toEqual([s.team.presidents![b]!.name, pa.name]);
    // Changing your mind about the second half keeps the first.
    expect(without(swap.teamOrders, { unitId: b }).gp).toEqual(one.gp);
  });

  it('canceling takes both moves back, and replacing the first drops the second', () => {
    const both = put(toCoo, { unitId: a }, hrPick(withOrders(s, toCoo), { unitId: a })!.id);
    expect(cancelChain(both, chains(withOrders(s, both))[0]!)).toMatchObject({ hire: {}, gp: {} });
    expect(without(both, { role: 'coo' })).toMatchObject({ hire: {}, gp: {} });
    const other = field(s, { role: 'coo' }).find((p) => sourceOf(p) === 'outside')!;
    expect(put(both, { role: 'coo' }, other.id)).toMatchObject({ hire: { coo: other.id }, gp: {} });
  });

  it('the HR chief never opens another job to fill one', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const x = newSession(seed);
      for (const u of x.state.units) {
        const o = put(emptyTeamOrders(), { role: 'coo' }, idFor({ unitId: u.id }, { role: 'coo' }));
        const p = hrPick(withOrders(x, o), { unitId: u.id })!;
        expect(leavesBehind(p.id)).toBeNull();
      }
    }
  });
});

describe('style on the bench', () => {
  it('is the one they run the business with after the move, and the fit says why', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = newSession(seed);
      for (const b of s.team.bench!) {
        const style = benchStyle(b);
        if (!style) continue;
        const u = s.state.units[0]!.id;
        const on = withOrders(s, put(emptyTeamOrders(), { unitId: u }, BENCH_ID + b.id));
        expect(movingTo(on, b.id)).toEqual({ unitId: u });
        const p = field(on, { unitId: u }).find((x) => x.id === BENCH_ID + b.id)!;
        for (const posture of ['invest', 'maintain', 'fix'] as const) {
          const fit = fitFor({ ...on, postures: { ...on.postures, [u]: posture } }, { unitId: u }, p);
          expect(fit.good).toBe({ invest: 'grower', maintain: 'operator', fix: 'fixer' }[posture] === style);
          expect(fit.text).toMatch(fit.good ? /^Good fit: an? \w+, and this unit is on \w+\.$/ : /^Poor fit: an? \w+ is best on .+, and this unit is on \w+\.$/);
        }
        expect(next(on).team.presidents![u]).toMatchObject({ id: b.id, style });
      }
    }
  });
});
