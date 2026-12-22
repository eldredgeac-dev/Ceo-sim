/** M3: workforce, morale and retention. */
import { describe, expect, it } from 'vitest';
import {
  DIVISIONS,
  MARKET_RAISE,
  DIV_IDS,
  DILUTION_BENCHMARK,
  SBC_BENCHMARK,
  defaultPlan,
  equityPosition,
  holdWeight,
  makeGrant,
  newWorkforce,
  planCost,
  staffCurve,
  workforceQuarter,
  type AnnualPlan,
  type Workforce,
} from '../game/workforce';
import {
  SAVE_VERSION,
  closeQuarter,
  deserialize,
  finishCall,
  isPlanQuarter,
  newSession,
  openCall,
  serialize,
  setPlan,
  startNextQuarter,
  type Session,
} from '../game/session';
import { defaultCall } from '../game/call';
import { PEOPLE_EVENTS } from '../game/events3';
import { recapTargets, replay } from '../game/recap';
import { kpiFlags } from '../game/kpis';
import { PLAN_RULES, deliberate, dominantOf, planPlayer, runPlayer } from '../bots/players';
import { mean } from '../engine/metrics';

const policy = (s: Session) => ({ sales: s.policy.sales, rd: s.policy.rd });

/** Step a workforce `n` quarters on a fixed company state with a plan committed in the first. */
function run(s: Session, plan: AnnualPlan, n: number, extra: Partial<Parameters<typeof workforceQuarter>[1]> = {}): { wf: Workforce; stats: ReturnType<typeof workforceQuarter>['stats'][]; inputs: ReturnType<typeof workforceQuarter>['input'][] } {
  let wf = s.workforce;
  const stats = [];
  const inputs = [];
  for (let q = 0; q < n; q++) {
    const r = workforceQuarter(wf, { state: s.state, quarter: q, policy: policy(s), newPlan: q % 4 === 0 ? plan : undefined, ...extra });
    wf = r.wf;
    stats.push(r.stats);
    inputs.push(r.input);
  }
  return { wf, stats, inputs };
}

/** Play a session through `quarters` quarters with the default call, applying `plan` each first quarter. */
function play(seed: number, quarters: number, plan?: (s: Session) => AnnualPlan): Session {
  let s = newSession(seed);
  for (let q = 0; q < quarters; q++) {
    if (plan && isPlanQuarter(s.quarter)) s = setPlan(s, plan(s));
    const open = openCall(s);
    s = finishCall(open, defaultCall(0));
    if (q < quarters - 1) s = startNextQuarter(s);
  }
  return s;
}

describe('the opening workforce', () => {
  const s = newSession(3);
  it('has seven divisions at full strength, market pay and talent around average', () => {
    expect(Object.keys(s.workforce.divisions).sort()).toEqual([...DIV_IDS].sort());
    for (const d of DIVISIONS) {
      expect(Math.abs(s.workforce.divisions[d.id].quality - 1)).toBeLessThan(0.17); // around average: see smaller-bugs.test.ts
      expect(s.workforce.divisions[d.id].headcount).toBeGreaterThan(0);
    }
    expect(s.workforce.morale).toBe(65);
    expect(s.workforce.payIndex).toBe(1);
  });

  it('defaults to a sensible plan: market raise, target bonus, benchmark equity, full staffing', () => {
    const p = s.planDefault;
    for (const id of ['support', 'ops', 'it', 'marketing', 'ga'] as const) expect(p.staffing[id]).toBe(1);
    expect(Math.abs(p.raise - MARKET_RAISE[s.state.regime])).toBeLessThanOrEqual(0.011);
    expect(p.bonus).toBe(1);
    expect(p.equity).toBe(SBC_BENCHMARK);
    expect(s.plan).toBe(s.planDefault);
  });

  it('costs about the baseline cost structure under the default plan', () => {
    const { stats } = run(s, s.planDefault, 8);
    const revenue = s.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
    for (const x of stats) expect(Math.abs(x.costDelta)).toBeLessThan(0.006 * revenue);
    // Morale and attrition hold near normal.
    expect(stats.at(-1)!.morale).toBeGreaterThan(58);
    expect(stats.at(-1)!.morale).toBeLessThan(72);
    expect(stats.at(-1)!.attrition).toBeGreaterThan(0.08);
    expect(stats.at(-1)!.attrition).toBeLessThan(0.16);
  });
});

describe('staffing', () => {
  it('has diminishing returns both ways', () => {
    expect(staffCurve(1)).toBeCloseTo(1, 12);
    const down = staffCurve(1) - staffCurve(0.85);
    const down2 = staffCurve(0.85) - staffCurve(0.7);
    const up = staffCurve(1.15) - staffCurve(1);
    const up2 = staffCurve(1.3) - staffCurve(1.15);
    expect(down2).toBeGreaterThan(down); // each cut hurts more than the last
    expect(up2).toBeLessThan(up); // each extra hire adds less
    expect(up).toBeLessThan(down); // over-staffing gains less than under-staffing loses
  });

  it('cutting IT and G&A saves money now but runs systems and controls down later', () => {
    const s = newSession(5);
    const base = run(s, s.planDefault, 12);
    const cut: AnnualPlan = { ...s.planDefault, staffing: { ...s.planDefault.staffing, it: 0.75, ga: 0.75 } };
    const lean = run(s, cut, 12);
    // Cheaper in the first year...
    const cost = (r: typeof base, from: number, to: number) => r.stats.slice(from, to).reduce((a, x) => a + x.costDelta, 0);
    expect(cost(lean, 0, 4)).toBeLessThan(cost(base, 0, 4));
    // ...but systems and controls decay, slowly.
    expect(lean.stats[1]!.systems).toBeGreaterThan(0.93);
    expect(lean.wf.systems).toBeLessThan(base.wf.systems - 0.15);
    expect(lean.wf.controls).toBeLessThan(base.wf.controls - 0.15);
    // Every other team works slower on worse tools, and weak controls leak money.
    expect(lean.inputs.at(-1)!.grossMargin!).toBeLessThan(base.inputs.at(-1)!.grossMargin!);
    expect(lean.inputs.at(-1)!.rdEfficiency!).toBeLessThan(base.inputs.at(-1)!.rdEfficiency!);
    const saving = cost(base, 0, 4) - cost(lean, 0, 4);
    const laterSaving = cost(base, 8, 12) - cost(lean, 8, 12);
    expect(laterSaving).toBeLessThan(saving);
  });

  it('lays people off at once with severance and a morale hit', () => {
    const s = newSession(5);
    const cut: AnnualPlan = { ...s.planDefault, staffing: { ...s.planDefault.staffing, ops: 0.85 } };
    const r = workforceQuarter(s.workforce, { state: s.state, quarter: 0, policy: policy(s), newPlan: cut });
    expect(r.stats.layoffs).toBeGreaterThan(1000);
    expect(r.input.severance!).toBeGreaterThan(0);
    const base = workforceQuarter(s.workforce, { state: s.state, quarter: 0, policy: policy(s), newPlan: s.planDefault });
    expect(r.stats.morale).toBeLessThan(base.stats.morale - 3);
    expect(r.wf.layoffMemory).toBeGreaterThan(4);
  });
});

describe('morale, attrition and talent', () => {
  const s = newSession(11);
  const frozen: AnnualPlan = { ...s.planDefault, raise: 0, bonus: 0.5, culture: -1 };
  const generous: AnnualPlan = { ...s.planDefault, raise: 0.07, bonus: 1.5, culture: 1 };
  const low = run(s, frozen, 8);
  const high = run(s, generous, 8);

  it('falls with pay below market and rises with pay above it', () => {
    expect(low.stats.at(-1)!.morale).toBeLessThan(55);
    expect(high.stats.at(-1)!.morale).toBeGreaterThan(70);
  });

  it('low morale raises attrition, which lowers talent and adds recruiting cost', () => {
    expect(low.stats.at(-1)!.attrition).toBeGreaterThan(high.stats.at(-1)!.attrition * 1.3);
    expect(low.stats.at(-1)!.quality).toBeLessThan(high.stats.at(-1)!.quality);
    // The frozen plan saves on pay but pays more to replace leavers than the default does.
    const def = run(s, s.planDefault, 8);
    expect(low.stats.at(-1)!.leavers).toBeGreaterThan(def.stats.at(-1)!.leavers);
  });

  it('reacts to wins and stock performance', () => {
    const up = workforceQuarter(s.workforce, { state: s.state, quarter: 1, policy: policy(s), stockYear: 0.3, lastSurprise: 0.03, initiativeNews: 1 });
    const down = workforceQuarter(s.workforce, { state: s.state, quarter: 1, policy: policy(s), stockYear: -0.3, lastSurprise: -0.03 });
    expect(up.stats.morale).toBeGreaterThan(down.stats.morale + 3);
  });

  it('has division modifiers: understaffed teams are overworked', () => {
    const thin: AnnualPlan = { ...s.planDefault, staffing: { ...s.planDefault.staffing, support: 0.75 } };
    const r = run(s, thin, 3);
    expect(r.wf.divisions.support.mod).toBeLessThan(-5);
    expect(Math.abs(r.wf.divisions.ga.mod)).toBeLessThan(2);
  });
});

describe('equity', () => {
  it('expenses grants over vesting as SBC near the industrial benchmark, with dilution near 0.8% a year', () => {
    const s = newSession(2);
    const { stats } = run(s, s.planDefault, 12);
    const revenue = s.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
    const sbc = mean(stats.slice(8).map((x) => x.sbc)) / revenue;
    expect(sbc).toBeGreaterThan(SBC_BENCHMARK * 0.8);
    expect(sbc).toBeLessThan(SBC_BENCHMARK * 1.2);
    const dilution = (4 * mean(stats.slice(8).map((x) => x.sharesIssued))) / s.state.sharesOutstanding;
    expect(dilution).toBeGreaterThan(DILUTION_BENCHMARK * 0.7);
    expect(dilution).toBeLessThan(DILUTION_BENCHMARK * 1.3);
  });

  it('more equity means more SBC and dilution but lower attrition', () => {
    const s = newSession(2);
    const none = run(s, { ...s.planDefault, equity: 0 }, 12);
    const max = run(s, { ...s.planDefault, equity: 0.025 }, 12);
    expect(max.stats.at(-1)!.sbc).toBeGreaterThan(2 * none.stats.at(-1)!.sbc);
    expect(max.stats.at(-1)!.sharesIssued).toBeGreaterThan(none.stats.at(-1)!.sharesIssued);
    expect(max.stats.at(-1)!.attrition).toBeLessThan(none.stats.at(-1)!.attrition);
  });

  it('underwater grants lose their retention power; a refresh restores it', () => {
    expect(holdWeight(50, 100)).toBeLessThan(holdWeight(100, 100));
    expect(holdWeight(130, 100)).toBeGreaterThan(holdWeight(100, 100));
    const s = newSession(4);
    const price = s.state.street.price;
    const wf: Workforce = { ...s.workforce, grants: [makeGrant(-2, 300, price * 1.8), makeGrant(-6, 300, price * 1.6)] };
    const before = equityPosition(wf, s.state, 0);
    expect(before.underwater).toBeGreaterThan(0.9);
    const refreshed = workforceQuarter(wf, { state: s.state, quarter: 0, policy: policy(s), newPlan: { ...s.planDefault, refresh: true } });
    const plain = workforceQuarter(wf, { state: s.state, quarter: 0, policy: policy(s), newPlan: { ...s.planDefault, refresh: false } });
    expect(refreshed.stats.equityHold).toBeGreaterThan(plain.stats.equityHold + 0.2);
    expect(refreshed.wf.grants.some((g) => g.refresh)).toBe(true);
    // The CHRO proposes a refresh when most of the equity is underwater.
    expect(defaultPlan(wf, s.state, 0).refresh).toBe(true);
  });

  it('shows the plan’s cost on the planning screen', () => {
    const s = newSession(4);
    const base = planCost(s.workforce, s.state, 0, s.planDefault);
    const rich = planCost(s.workforce, s.state, 0, { ...s.planDefault, raise: 0.06, equity: 0.025 });
    expect(rich.payroll).toBeGreaterThan(base.payroll);
    expect(rich.grants).toBeGreaterThan(base.grants);
    expect(rich.dilution).toBeGreaterThan(base.dilution);
  });
});

describe('in the game', () => {
  it('keeps the books balanced with SBC and new shares', () => {
    const s = play(9, 8, (x) => ({ ...x.plan, equity: 0.025 }));
    for (const r of s.records) {
      const b = r.balance;
      const assets = b.cash + b.receivables + b.inventory + b.ppe + b.goodwill;
      const liabilities = b.payables + b.restructuringReserve + b.legalReserve + b.debt;
      expect(Math.abs(assets - liabilities - b.totalEquity)).toBeLessThan(1e-6 * assets);
      expect(r.income.sbc!).toBeGreaterThan(0);
      expect(r.cashFlow.sbc).toBe(r.income.sbc);
    }
    expect(s.state.sharesOutstanding).toBeGreaterThan(newSession(9).state.sharesOutstanding * 0.9);
  });

  it('only lets the plan change in a first-quarter briefing', () => {
    let s = newSession(1);
    const p = { ...s.plan, raise: 0.06 };
    expect(setPlan(s, p).plan).toBe(p);
    s = finishCall(openCall(s), defaultCall(0));
    s = startNextQuarter(s);
    expect(isPlanQuarter(s.quarter)).toBe(false);
    expect(setPlan(s, p).plan).not.toBe(p);
  });

  it('logs the plan, replays it exactly, and lists it in "Your decisions at work"', () => {
    const s = play(6, 5, (x) => ({ ...x.plan, raise: 0.06, bonus: 1.5 }));
    expect(s.history[0]!.plan!.raise).toBe(0.06);
    expect(s.history[4]!.plan).toBeDefined();
    expect(s.history[1]!.plan).toBeUndefined();
    const r = replay(s.seed, s.history);
    expect(r.state.street.price).toBe(s.state.street.price);
    expect(r.workforce.morale).toBe(s.workforce.morale);
    const items = recapTargets(s).filter((x) => x.kind === 'plan');
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0]!.title).toMatch(/Annual plan/);
  });

  it('adds morale, attrition, headcount and SBC/dilution to the scoreboard', () => {
    const s = play(8, 4);
    const k = s.kpis.at(-1)!;
    expect(k.morale).toBeGreaterThan(0);
    expect(k.attrition).toBeGreaterThan(0);
    expect(k.headcount).toBeGreaterThan(15000);
    expect(k.sbcPct).toBeGreaterThan(0);
    expect(k.dilution).toBeGreaterThan(0);
  });

  it('flags low morale and high attrition', () => {
    const s = play(8, 8, (x) => ({ ...x.plan, raise: 0, bonus: 0.5, culture: -1, equity: 0 }));
    const flags = kpiFlags(s.kpis).map((f) => f.metric);
    expect(flags).toContain('morale');
  });

  it('deals people cards that react to morale', () => {
    const s = newSession(3);
    const sad: Session = { ...s, workforce: { ...s.workforce, morale: 35 }, people: [{ ...(play(3, 1).people[0]!), morale: 35, attrition: 0.25 }] };
    const happy: Session = { ...s, workforce: { ...s.workforce, morale: 80 }, people: [{ ...(play(3, 1).people[0]!), morale: 80, attrition: 0.08 }] };
    for (const k of ['attritionWave', 'viralReviews'] as const) {
      expect(PEOPLE_EVENTS[k]!.weight!(sad)).toBeGreaterThan(0);
      expect(PEOPLE_EVENTS[k]!.weight!(happy)).toBe(0);
    }
    expect(PEOPLE_EVENTS.topWorkplace!.weight!(happy)).toBeGreaterThan(0);
    expect(PEOPLE_EVENTS.topWorkplace!.weight!(sad)).toBe(0);
  });

  it('saves and loads the workforce', () => {
    const s = play(2, 2);
    expect(s.version).toBe(SAVE_VERSION);
    const back = deserialize(serialize(s))!;
    expect(back.workforce.morale).toBe(s.workforce.morale);
    expect(back.plan).toEqual(s.plan);
    const { workforce: _w, ...old } = s;
    expect(deserialize(JSON.stringify(old))).toBeNull();
  });
});

describe('no single workforce strategy dominates (bots)', () => {
  // 16 games was small enough for luck to crown a rule; 48 is steady.
  const seeds = Array.from({ length: 48 }, (_, i) => 500 + i);
  const set = [
    { name: 'Deliberate', rs: runPlayer(deliberate(), seeds) },
    ...Object.entries(PLAN_RULES).map(([name, rule]) => ({ name, rs: runPlayer(planPlayer(name, rule), seeds) })),
  ];

  it('no fixed rule is best on mean, median and downside while beating every other head to head', () => {
    // The careful plan adapts, so it may be the best way to plan; only a fixed rule must not dominate.
    expect([null, 'Deliberate']).toContain(dominantOf(set));
  });

  it('always cutting and always maxing equity both lose to the careful plan', () => {
    const edge = (n: string) => mean(set.find((x) => x.name === n)!.rs.map((r) => r.edge));
    expect(edge('Always cut')).toBeLessThan(edge('Deliberate') - 0.03); // edges are fractions: 3 pts a year
    expect(edge('Always max equity')).toBeLessThan(edge('Deliberate'));
  });

  it('keeps the careful plan’s SBC and dilution near the benchmarks', () => {
    const d = set[0]!.rs;
    expect(mean(d.map((r) => r.sbcPct))).toBeGreaterThan(0.005);
    expect(mean(d.map((r) => r.sbcPct))).toBeLessThan(0.015);
    expect(mean(d.map((r) => r.dilution))).toBeGreaterThan(0.005);
    expect(mean(d.map((r) => r.dilution))).toBeLessThan(0.012);
  });
});
