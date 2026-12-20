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
 * Never cut unless leverage is stretched.
 */
function dividendPolicy(state: CompanyState): number {
  if (state.quarter % 4 !== 0) return state.dividendPerShare;
  const target = (0.4 * ttmAdjustedEps(state)) / 4;
  const ebitda = ttmEbitda(state);
  const stretched = ebitda <= 0 || netDebt(state) / ebitda > 3.5;
  if (stretched) return Math.max(0, target);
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

/** Returns all excess cash and levers up toward 2.5x net debt / EBITDA to fund repurchases. */
export const buybackHeavy: Strategy = {
  id: 'buyback',
  name: 'Buyback-heavy',
  description: 'Baseline ops; all excess cash plus new debt (toward 2.5x net debt/EBITDA) goes to buybacks.',
  decide: (s) => {
    const d = base(s);
    const targetLeverage = 2.5;
    const ebitda = ttmEbitda(s);
    const headroom = Math.max(0, targetLeverage * ebitda - netDebt(s));
    const debtRaise = 0.35 * headroom; // lever up over several quarters
    const excessCash = Math.max(0, s.balance.cash - minOperatingCash(s));
    return { ...d, debtChange: debtRaise, buyback: excessCash + debtRaise };
  },
};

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
