import type { CompanyState, Decisions } from '../engine/types';
import { baselineDecisions } from '../engine/sim';
import { minOperatingCash, netDebt, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';

export interface Strategy {
  id: string;
  name: string;
  description: string;
  decide: (state: CompanyState) => Decisions;
}

/**
 * Shared dividend policy: progressive dividend at ~40% of TTM adjusted EPS, reset each Q1.
 * Never cut unless leverage is stretched or the dividend is no longer covered by earnings.
 */
function dividendPolicy(state: CompanyState): number {
  const eps = ttmAdjustedEps(state);
  const uncovered = state.dividendPerShare * 4 > eps; // payout above 100%
  const ebitda = ttmEbitda(state);
  // Litigation reserves count as debt: a board facing a big settlement protects cash.
  const stretched = ebitda <= 0 || (netDebt(state) + state.balance.legalReserve) / ebitda > 3.5;
  const mustCut = stretched || uncovered;
  if (state.quarter % 4 !== 0 && !mustCut) return state.dividendPerShare;
  const target = stretched ? 0 : Math.max(0, (0.4 * eps) / 4);
  if (mustCut) return Math.min(state.dividendPerShare, target);
  return Math.max(state.dividendPerShare, target);
}

function base(state: CompanyState): Decisions {
  return { ...baselineDecisions(state), dividendPerShare: dividendPolicy(state) };
}

function scaleUnits(d: Decisions, rd: number, capex: number): Decisions {
  const units: Decisions['units'] = {};
  for (const [id, u] of Object.entries(d.units)) units[id] = { rdMultiplier: u.rdMultiplier * rd, capexMultiplier: u.capexMultiplier * capex };
  return { ...d, units };
}

/** Does nothing beyond default management: baseline spend, dividend, and lets cash pile up. */
export const passive: Strategy = {
  id: 'passive',
  name: 'Passive',
  description: 'Baseline R&D/capex, progressive dividend, no buybacks; excess cash accumulates.',
  decide: (s) => base(s),
};

/**
 * Leverage target by the cycle (public by the time it shows in the economy news):
 * less debt late in the cycle and in a recession.
 */
export function buybackLeverageTarget(s: CompanyState): number {
  if (s.regime === 'late') return 1.5; // late cycle: de-lever before the turn
  if (s.regime === 'recession') return 1.5; // recession: no new debt, pay down
  return 2.5;
}

/** Returns all excess cash and levers up to fund repurchases, but de-levers when the cycle turns. */
export const buybackHeavy: Strategy = {
  id: 'buyback',
  name: 'Buyback-heavy',
  description:
    'Baseline ops; excess cash plus new debt (toward 2.5x net debt/EBITDA) goes to buybacks; targets 1.5x and repays debt when rates signal late cycle or recession.',
  decide: (s) => {
    const d = base(s);
    const target = buybackLeverageTarget(s);
    const ebitda = ttmEbitda(s);
    const excessCash = Math.max(0, s.balance.cash - minOperatingCash(s));
    const overTarget = netDebt(s) - target * ebitda;
    if (overTarget > 0) {
      // Above target: stop buying back and use spare cash to repay debt.
      return { ...d, debtChange: -Math.min(excessCash, overTarget), buyback: 0 };
    }
    const debtRaise = target >= 2.5 ? 0.35 * -overTarget : 0; // lever up only in calm markets
    return { ...d, debtChange: debtRaise, buyback: excessCash + debtRaise };
  },
};

/** Lever probes for the lag check (not part of the balance comparison). */
export const priceHikeProbe: Strategy = {
  id: 'probe-price',
  name: 'Probe: +3% price (once)',
  description: 'Passive, plus a one-time 3% list-price increase in every unit in quarter 1.',
  decide: (s) => {
    const d = base(s);
    if (s.quarter !== 0) return d;
    const units: Decisions['units'] = {};
    for (const [id, u] of Object.entries(d.units)) units[id] = { ...u, priceChange: 0.03 };
    return { ...d, units };
  },
};

export const salesHiringProbe: Strategy = {
  id: 'probe-sales',
  name: 'Probe: sales force 1.3x',
  description: 'Passive, plus a 30% larger sales force in every unit from quarter 1.',
  decide: (s) => {
    const d = base(s);
    const units: Decisions['units'] = {};
    for (const [id, u] of Object.entries(d.units)) units[id] = { ...u, salesMultiplier: 1.3 };
    return { ...d, units };
  },
};

export const PROBES: Strategy[] = [priceHikeProbe, salesHiringProbe];

/** Invests for growth: R&D at 1.6x baseline and extra growth capex. */
export const rdHeavy: Strategy = {
  id: 'rd',
  name: 'R&D-heavy',
  description: 'R&D at 1.6x baseline, capex at 1.2x; otherwise passive.',
  decide: (s) => scaleUnits(base(s), 1.6, 1.2),
};

/** Runs an annual cost-cut program and squeezes R&D and capex. */
export const costCutter: Strategy = {
  id: 'costcut',
  name: 'Cost-cutter',
  description: 'Annual SG&A cut program (25% of the fat), R&D at 0.85x, capex at 0.9x; otherwise passive.',
  decide: (s) => {
    const d = scaleUnits(base(s), 0.85, 0.9);
    return { ...d, costCutProgram: s.quarter % 4 === 0 ? 0.25 : 0 };
  },
};

export const ALL_STRATEGIES: Strategy[] = [passive, buybackHeavy, rdHeavy, costCutter];

/**
 * Passive, but the guide changes from call to call (usual cushion, plan, stretch, deep cushion). Not a
 * strategy to compare: it supplies the raises and cuts that the earnings-reaction checks measure, since
 * a fixed cushion now always reads as a hold.
 */
export const variedGuides: Strategy = {
  id: 'guides',
  name: 'Varied guides',
  description: 'Passive, with a different guide each quarter.',
  decide: (s) => {
    const mix = [0.036, 0, 0.036, 0.09, 0.036, 0.036, -0.03, 0.036];
    // A fixed scramble of the quarter and the share price: varied, but the same for the same world.
    const i = Math.abs(Math.floor(s.street.price * 97) + s.quarter * 5) % mix.length;
    return { ...base(s), guidanceSandbag: mix[i]! };
  },
};
