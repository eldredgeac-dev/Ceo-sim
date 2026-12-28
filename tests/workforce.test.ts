/** M3: workforce, morale and retention. */
import { describe, expect, it } from 'vitest';
import {
  MARKET_RAISE,
  DILUTION_BENCHMARK,
  SBC_BENCHMARK,
  defaultPlan,
  equityPosition,
  headcountOf,
  holdWeight,
  makeGrant,
  newWorkforce,
  planCost,
  strain,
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
import { mean } from '../engine/metrics';

/** Step a workforce `n` quarters on a fixed company state with a plan committed in the first. */
function run(s: Session, plan: AnnualPlan, n: number, extra: Partial<Parameters<typeof workforceQuarter>[1]> = {}): { wf: Workforce; stats: ReturnType<typeof workforceQuarter>['stats'][]; inputs: ReturnType<typeof workforceQuarter>['input'][] } {
  let wf = s.workforce;
  const stats = [];
  const inputs = [];
  for (let q = 0; q < n; q++) {
    const r = workforceQuarter(wf, { state: s.state, quarter: q, newPlan: q % 4 === 0 ? plan : undefined, ...extra });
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
  it('has one workforce at market pay with talent around average', () => {
    expect(Math.abs(s.workforce.quality - 1)).toBeLessThanOrEqual(0.03);
    expect(headcountOf(s.state)).toBeGreaterThan(15_000);
    expect(s.workforce.morale).toBe(65);
    expect(s.workforce.payIndex).toBe(1);
  });

  it('defaults to a sensible plan: market raise, target bonus, benchmark equity, standard culture', () => {
    const p = s.planDefault;
    expect(p.culture).toBe(0);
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

describe('the culture budget and layoffs', () => {
  it('a lean culture budget saves money now and wears people down later', () => {
    const s = newSession(5);
    const base = run(s, s.planDefault, 12);
    const lean = run(s, { ...s.planDefault, culture: -1 }, 12);
    const cost = (r: typeof base, from: number, to: number) => r.stats.slice(from, to).reduce((a, x) => a + x.costDelta, 0);
    expect(cost(lean, 0, 4)).toBeLessThan(cost(base, 0, 4));
    expect(lean.wf.quality).toBeLessThan(base.wf.quality - 0.01);
    expect(lean.wf.morale).toBeLessThan(base.wf.morale - 2);
    expect(cost(base, 8, 12) - cost(lean, 8, 12)).toBeLessThan(cost(base, 0, 4) - cost(lean, 0, 4));
    // A thin back office is where outages and weak controls come from.
    expect(strain(lean.wf)).toBeGreaterThan(strain(base.wf));
  });

  it('an overhead cut costs morale at once, and people remember it', () => {
    const s = newSession(5);
    const cut = workforceQuarter(s.workforce, { state: s.state, quarter: 0, costCut: 0.4 });
    const base = workforceQuarter(s.workforce, { state: s.state, quarter: 0 });
    expect(cut.stats.morale).toBeLessThan(base.stats.morale - 3);
    expect(cut.wf.layoffMemory).toBeGreaterThan(4);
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
    const up = workforceQuarter(s.workforce, { state: s.state, quarter: 1, stockYear: 0.3, lastSurprise: 0.03, initiativeNews: 1 });
    const down = workforceQuarter(s.workforce, { state: s.state, quarter: 1, stockYear: -0.3, lastSurprise: -0.03 });
    expect(up.stats.morale).toBeGreaterThan(down.stats.morale + 3);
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
    const refreshed = workforceQuarter(wf, { state: s.state, quarter: 0, newPlan: { ...s.planDefault, refresh: true } });
    const plain = workforceQuarter(wf, { state: s.state, quarter: 0, newPlan: { ...s.planDefault, refresh: false } });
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
