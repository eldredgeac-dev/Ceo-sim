/**
 * The operating scoreboard (design doc §3b): one snapshot of the KPIs per played quarter, and the
 * flags that go amber or red when a metric drifts outside the BENCHMARKS.md industrial range or
 * moves the wrong way three quarters running.
 */
import { unitDef } from './units';
import { industrialCompany as COMPANY, defaultEngineParams as ENGINE } from '../data/industrial';
import type { CompanyState, QuarterRecord } from '../engine/types';
import { initiativeDef, initiativeTitle, payoffMultiple, type Initiative } from './initiatives';
import { ideaOf, isVenture } from './ventures';
import { quarterShort } from './format';
import type { WorkforceStats } from './workforce';

export interface Kpi {
  /** Quarters completed when it was taken (1 = after the first quarter). */
  quarter: number;
  revenue: number;
  /** Orders taken (bookings). */
  orders: number;
  bookToBill: number;
  /** Orders on hand not yet shipped. */
  backlog: number;
  /** Open sales opportunities, weighted by sales capacity. */
  salesPipeline: number;
  /** Risk-adjusted value of R&D programs. */
  rdPipeline: number;
  grossMargin: number;
  sgaPct: number;
  /** Quarter-on-quarter growth of SG&A and of revenue. */
  sgaGrowth: number;
  revenueGrowth: number;
  rdPct: number;
  capex: number;
  capexPct: number;
  fcf: number;
  ebitdaMargin: number;
  leverage: number;
  // People (M3); absent in snapshots taken before the workforce existed.
  morale?: number;
  /** Attrition, annualized. */
  attrition?: number;
  headcount?: number;
  /** Stock-based comp as a share of revenue. */
  sbcPct?: number;
  /** Shares issued to employees this quarter, as a share of shares outstanding. */
  dilution?: number;
  /** Share count change this quarter (issued less bought back), as a share. */
  netShares?: number;
  /** Retention value of unvested equity vs a normal year (1 = normal). */
  equityHold?: number;
  underwater?: number;
}

export function kpiSnapshot(prev: Kpi | undefined, r: QuarterRecord, state: CompanyState, people?: WorkforceStats): Kpi {
  const inc = r.income;
  const rev = inc.revenue;
  const salesCap = state.units.reduce((a, u) => a + u.salesCapacity * u.quarterlyRevenue, 0) / Math.max(1, rev);
  const backlog0 = prev?.backlog ?? rev;
  const backlog = Math.max(0, 0.75 * backlog0 + 0.25 * rev + (r.bookings - rev));
  const capex = -r.cashFlow.capex;
  const sharesBefore = r.sharesOutstanding - (people?.sharesIssued ?? 0) + (r.price > 0 ? r.buybackExecuted / r.price : 0);
  const peopleKpis: Partial<Kpi> = people
    ? {
        morale: people.morale,
        attrition: people.attrition,
        headcount: people.headcount,
        sbcPct: people.sbc / rev,
        dilution: people.sharesIssued / sharesBefore,
        netShares: r.sharesOutstanding / sharesBefore - 1,
        equityHold: people.equityHold,
        underwater: people.underwater,
      }
    : {};
  return {
    ...peopleKpis,
    quarter: r.quarter,
    revenue: rev,
    orders: r.bookings,
    bookToBill: r.bookToBill,
    backlog,
    salesPipeline: 2.5 * r.bookings * salesCap,
    rdPipeline: r.pipelineValue,
    grossMargin: inc.grossProfit / rev,
    sgaPct: inc.sga / rev,
    sgaGrowth: prev ? inc.sga / (prev.sgaPct * prev.revenue) - 1 : 0,
    revenueGrowth: prev ? rev / prev.revenue - 1 : 0,
    rdPct: inc.rd / rev,
    capex,
    capexPct: capex / rev,
    fcf: r.cashFlow.cashFromOperations + r.cashFlow.capex,
    ebitdaMargin: inc.adjustedEbitda / rev,
    leverage: r.netDebtToEbitda,
  };
}

// ------------------------------------------------------------------ flags

export type FlagLevel = 'amber' | 'red';
export interface KpiFlag {
  metric: MetricId;
  level: FlagLevel;
  text: string;
}

export type MetricId =
  | 'revenue'
  | 'bookToBill'
  | 'backlog'
  | 'salesPipeline'
  | 'rdPipeline'
  | 'grossMargin'
  | 'sgaPct'
  | 'rdPct'
  | 'capexPct'
  | 'fcfMargin'
  | 'leverage'
  | 'morale'
  | 'attrition'
  | 'headcount'
  | 'sbc'
  | 'dilution';

/** Industrial ranges from BENCHMARKS.md / research §15 (the master parameter table). */
export const RANGES = {
  grossMargin: [0.3, 0.42],
  sgaPct: [0.14, 0.21],
  rdPct: [0.02, 0.045],
  capexPct: [0.03, 0.06],
  fcfMargin: [0.06, 0.15],
  ebitdaMargin: [0.14, 0.24],
  leverage: [1.0, 2.8],
  // People (BENCHMARKS.md, research §2–3): voluntary attrition ~12%, SBC 0.5–1.5% of revenue, gross dilution 0.5–1.2%.
  attrition: [0.08, 0.16],
  sbcPct: [0.005, 0.015],
  dilution: [0.005, 0.012],
} as const;

/** Sum of the last 4 quarters of a people metric. */
export function ttmOf(k: Kpi[], f: (x: Kpi) => number | undefined): number {
  return k.slice(-4).reduce((a, x) => a + (f(x) ?? 0), 0);
}

const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
const range = (r: readonly [number, number], f: (x: number) => string) => `${f(r[0])}–${f(r[1])}`;
const rangePct = (r: readonly [number, number]) => range(r, (x) => `${+(x * 100).toFixed(1)}`) + '%';

/** True when `f` moved the wrong way (`bad`) in each of the last 3 quarters. */
function threeRunning(k: Kpi[], bad: (prev: Kpi, cur: Kpi) => boolean): boolean {
  if (k.length < 4) return false;
  for (let i = k.length - 3; i < k.length; i++) if (!bad(k[i - 1]!, k[i]!)) return false;
  return true;
}

/** TTM free-cash-flow margin. */
export function fcfMargin(k: Kpi[]): number {
  const t = k.slice(-4);
  const rev = t.reduce((a, x) => a + x.revenue, 0);
  return rev > 0 ? t.reduce((a, x) => a + x.fcf, 0) / rev : 0;
}

/** Flags on the scoreboard, worst first. */
export function kpiFlags(k: Kpi[], ctx: { rd?: string | null } = {}): KpiFlag[] {
  const out: KpiFlag[] = [];
  const last = k.at(-1);
  if (!last) return out;
  const flag = (metric: MetricId, level: FlagLevel, text: string) => out.push({ metric, level, text });

  // Gross margin: below the range is the problem.
  if (last.grossMargin < RANGES.grossMargin[0])
    flag('grossMargin', last.grossMargin < RANGES.grossMargin[0] - 0.03 ? 'red' : 'amber', `Gross margin at ${pct1(last.grossMargin)}, below the ${rangePct(RANGES.grossMargin)} industrial range.`);
  else if (threeRunning(k, (a, b) => b.grossMargin < a.grossMargin - 0.0005)) flag('grossMargin', 'amber', 'Gross margin down 3 quarters running.');

  // SG&A: above the range, or growing faster than revenue.
  const sgaRun = threeRunning(k, (_a, b) => b.sgaGrowth > b.revenueGrowth + 0.001);
  if (last.sgaPct > RANGES.sgaPct[1])
    flag('sgaPct', last.sgaPct > RANGES.sgaPct[1] + 0.02 || sgaRun ? 'red' : 'amber', `SG&A at ${pct1(last.sgaPct)} of revenue, above the ${rangePct(RANGES.sgaPct)} industrial range.`);
  if (sgaRun) flag('sgaPct', last.sgaPct > RANGES.sgaPct[1] ? 'red' : 'amber', 'SG&A growing faster than revenue for 3 quarters.');

  // R&D: outside the range either way.
  if (last.rdPct > RANGES.rdPct[1] || last.rdPct < RANGES.rdPct[0]) {
    const high = last.rdPct > RANGES.rdPct[1];
    const far = high ? last.rdPct > 0.06 : last.rdPct < 0.015;
    // Above the range by the player's own opening call: a known bet, not a surprise.
    const why = high && ctx.rd ? ` ${ctx.rd}` : '';
    flag('rdPct', far && !why ? 'red' : 'amber', `R&D at ${pct1(last.rdPct)} of revenue, ${high ? 'above' : 'below'} the ${rangePct(RANGES.rdPct)} industrial range.${why}`);
  }

  // Capex: underinvesting or overbuilding.
  if (last.capexPct < RANGES.capexPct[0] || last.capexPct > RANGES.capexPct[1]) {
    const low = last.capexPct < RANGES.capexPct[0];
    flag('capexPct', 'amber', `Capex at ${pct1(last.capexPct)} of revenue, ${low ? 'below' : 'above'} the ${rangePct(RANGES.capexPct)} industrial range.`);
  }

  // Free cash flow (trailing year once there is one).
  if (k.length >= 4) {
    const m = fcfMargin(k);
    if (m < RANGES.fcfMargin[0]) flag('fcfMargin', m < 0.03 ? 'red' : 'amber', `Free cash flow at ${pct1(m)} of revenue over the last year, below the ${rangePct(RANGES.fcfMargin)} range.`);
  }

  // Leverage: above the range.
  if (last.leverage > RANGES.leverage[1])
    flag('leverage', last.leverage > 3.5 ? 'red' : 'amber', `Net debt at ${last.leverage.toFixed(1)}x EBITDA, above the ${range(RANGES.leverage, (x) => x.toFixed(1))}x industrial range.`);
  else if (threeRunning(k, (a, b) => b.leverage > a.leverage + 0.02) && last.leverage > 2) flag('leverage', 'amber', 'Leverage up 3 quarters running.');

  // People.
  if (last.morale !== undefined) {
    if (last.morale < 50) flag('morale', last.morale < 40 ? 'red' : 'amber', `Morale at ${Math.round(last.morale)} of 100. People are looking: attrition and quality follow.`);
    else if (threeRunning(k, (a, b) => (b.morale ?? 0) < (a.morale ?? 0) - 0.5)) flag('morale', 'amber', 'Morale down 3 quarters running.');
  }
  if (last.attrition !== undefined && last.attrition > RANGES.attrition[1])
    flag('attrition', last.attrition > 0.22 ? 'red' : 'amber', `Attrition at ${pct1(last.attrition)} a year, above the ${rangePct(RANGES.attrition)} industrial range: recruiting costs and talent suffer.`);
  if (k.length >= 4 && last.sbcPct !== undefined) {
    const rev = ttmOf(k, (x) => x.revenue);
    const sbc = ttmOf(k, (x) => (x.sbcPct ?? 0) * x.revenue) / rev;
    if (sbc > RANGES.sbcPct[1]) flag('sbc', 'amber', `Stock comp at ${pct1(sbc)} of revenue, above the ${rangePct(RANGES.sbcPct)} industrial range.`);
    const dil = ttmOf(k, (x) => x.dilution);
    if (dil > RANGES.dilution[1]) flag('dilution', dil > 0.02 ? 'red' : 'amber', `Grants diluted holders ${pct1(dil)} over the year, above the ${rangePct(RANGES.dilution)} industrial range.`);
  }
  if ((last.underwater ?? 0) > 0.5) flag('dilution', 'amber', `${Math.round((last.underwater ?? 0) * 100)}% of unvested grants are underwater: they hold people less. A refresh grant restores it, at more dilution.`);

  // Demand.
  if (threeRunning(k, (_a, b) => b.bookToBill < 1)) flag('bookToBill', 'amber', 'Book-to-bill below 1.0 for 3 quarters: orders aren’t replacing shipments.');
  if (threeRunning(k, (a, b) => b.revenue < a.revenue)) flag('revenue', 'amber', 'Revenue down 3 quarters running.');
  if (threeRunning(k, (a, b) => b.rdPipeline < a.rdPipeline)) flag('rdPipeline', 'amber', 'R&D pipeline shrinking 3 quarters running.');

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'red' ? -1 : 1));
}

// ------------------------------------------------------------------ R&D projects

export interface RdProject {
  name: string;
  unitId: string;
  stage: 'Concept' | 'Development' | 'Scale-up' | 'Launch';
  /** Quarter index (0-based) it is expected to launch. */
  launchQuarter: number;
  /** Expected revenue a year once launched ($M). */
  revenue: number;
  /** A strategic initiative rather than the unit's base pipeline. */
  initiative?: boolean;
}

const STAGES: { stage: RdProject['stage']; share: number; odds: number }[] = [
  { stage: 'Launch', share: 0.25, odds: 0.85 },
  { stage: 'Development', share: 0.35, odds: 0.5 },
  { stage: 'Concept', share: 0.4, odds: 0.25 },
];
/** Quarters a program spends in each stage before it moves to the next. */
export const STAGE_QUARTERS = 3;

/** What each unit's labs are working on, in launch order. */
export const PRODUCT_NAMES: Record<string, string[]> = {
  industrial: ['ToughBond adhesive', 'ClearAir respirator', 'ColdSet coating', 'GripLine abrasives', 'SealFast membrane', 'QuietEar plugs', 'IronCoat lining', 'BondCure epoxy', 'SafeStep coating'],
  electronics: ['ThermaLink filler', 'ClearView film', 'VoltGuard EV tape', 'SignalMesh coating', 'FlexTrace adhesive', 'CoolPlate fluid', 'LensBond adhesive', 'SkyShield film', 'WaferHold tape'],
  consumer: ['EasyPeel hooks', 'FreshSeal wrap', 'QuickMend tape', 'ScrubRight pads', 'PaintPro tape', 'StickBack notes', 'ComfortStrip bandages', 'DryGrip mats', 'GlowLine tape'],
};

/**
 * The R&D pipeline by stage, with each unit's base programs and any R&D initiatives. A named program
 * enters as a concept and moves up a stage every STAGE_QUARTERS until it launches.
 */
export function rdProjects(state: CompanyState, quarter: number, initiatives: Initiative[]): RdProject[] {
  const out: RdProject[] = [];
  const cohort = Math.floor(quarter / STAGE_QUARTERS);
  for (const u of state.units) {
    if (u.gone) continue;
    const names = PRODUCT_NAMES[u.id];
    const short = unitDef(u.id)?.short ?? u.id;
    STAGES.forEach((st, i) => {
      const n = cohort + i;
      const value = u.pipeline * st.share * ENGINE.pipelineValueMultiple;
      out.push({
        name: names ? names[n % names.length]! : `${short} program ${n + 1}`,
        unitId: u.id,
        stage: st.stage,
        launchQuarter: (n + 1) * STAGE_QUARTERS,
        revenue: Math.round(value * st.odds * 0.6),
      });
    });
  }
  for (const a of initiatives) {
    if (a.status === 'running' && isVenture(a.defId)) {
      const def = initiativeDef(a.defId);
      const left = a.start + def.duration - 1 - quarter;
      out.push({ name: def.name, unitId: 'new', stage: left > 2 ? 'Development' : 'Scale-up', launchQuarter: a.start + def.duration, revenue: Math.round((ideaOf(a.defId).unit.annualRevenue * state.units.reduce((t, u) => t + 4 * u.quarterlyRevenue, 0)) / 10000), initiative: true });
      continue;
    }
    if (a.status !== 'running' || (a.defId !== 'product' && a.defId !== 'platform')) continue;
    const def = initiativeDef(a.defId);
    const u = state.units.find((x) => x.id === a.unitId);
    if (!u) continue;
    const left = a.start + def.duration - 1 - quarter;
    const share = a.defId === 'product' ? 0.04 : 0.05;
    out.push({
      name: initiativeTitle(a),
      unitId: u.id,
      stage: left > def.duration / 2 ? 'Development' : 'Scale-up',
      launchQuarter: a.start + def.duration - 1,
      revenue: Math.round(share * 4 * u.quarterlyRevenue * payoffMultiple({ ...a, luck: 1 })),
      initiative: true,
    });
  }
  return out;
}

export const launchLabel = (q: number) => quarterShort(q);
