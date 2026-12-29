/**
 * What your people make of a unit (design doc §4.1, §5): whether its growth will last and whether its
 * margin can be fixed. Nobody can look that up, not even you. The truth sits in the unit's numbers to come; each
 * leader reads it with their own skill, and a weak one is wrong more often and never says so.
 *
 * Only for the companies a career starts at (origins.ts). A unit without hidden numbers of its own reads as the textbook does.
 */
import { clamp, lifecycleGrowth } from '../engine/metrics';
import type { BusinessUnitConfig, CompanyState } from '../engine/types';
import { uniformOf } from './execs';
import { craft } from './skills';

export interface UnitRead {
  growth: 'lasting' | 'fading' | 'rising';
  /** Whether there is a margin to win back. */
  fixable: boolean;
}

/** How far ahead growth is judged, and the change a year that counts. */
const AHEAD = 12;
const CHANGE = 0.012;
/** The share of a margin gap a turnaround must win to be worth calling. */
const WORTH_FIXING = 0.3;

/** Whether this unit has anything about it that nobody can look up. */
export const isHidden = (uc: BusinessUnitConfig | undefined): boolean => uc?.position !== undefined;

export function unitTruth(uc: BusinessUnitConfig, quarter: number): UnitRead {
  const move = lifecycleGrowth(uc, quarter + AHEAD) - lifecycleGrowth(uc, quarter);
  return { growth: move < -CHANGE ? 'fading' : move > CHANGE ? 'rising' : 'lasting', fixable: (uc.fixable ?? 0) > WORTH_FIXING };
}

/** How often someone misreads a unit: about 1 time in 10 for the best, 4 in 10 for the weakest. */
export const wrongOdds = (skill: number): number => clamp(0.65 - skill / 145, 0.06, 0.42);

/** What Harvest costs in growth, against the textbook: little where growth is going anyway or was never there, more where it would have lasted. */
export const growthAtStake = (growth: UnitRead['growth'], now: number): number => (growth === 'fading' ? 0.3 : growth === 'rising' || now > 0.035 ? 1.3 : 0.5);

type Judge = Parameters<typeof craft>[0] & { id: string };

/** One leader's view of a unit. They keep it until the facts change: asking twice gets the same answer. */
export function readBy(seed: number, state: CompanyState, uc: BusinessUnitConfig, about: { growth: Judge; margin: Judge }): UnitRead {
  const t = unitTruth(uc, state.quarter);
  const slips = (j: Judge, what: string, less = 1) => uniformOf(`${seed}|read|${what}|${uc.id}|${j.id}|${t.growth}`) < less * wrongOdds(craft(j));
  // A healthy margin gives less room for argument than a thin one.
  const thin = uc.grossMargin - uc.sgaRatio - uc.rdRatio < 0.175;
  return {
    growth: slips(about.growth, 'growth') ? (t.growth === 'lasting' ? 'fading' : 'lasting') : t.growth,
    fixable: slips(about.margin, 'margin', thin ? 1 : 0.4) ? !t.fixable : t.fixable,
  };
}

/** The company as a leader believes it to be: what the review's numbers rest on, so they give nothing away. */
export function believed(state: CompanyState, read: (uc: BusinessUnitConfig) => UnitRead): CompanyState {
  if (!state.config.units.some(isHidden)) return state;
  return {
    ...state,
    config: {
      ...state.config,
      units: state.config.units.map((uc) => {
        if (!isHidden(uc)) return uc;
        const r = read(uc);
        const now = lifecycleGrowth(uc, state.quarter);
        const { turns: _turns, appetite: _appetite, ...rest } = uc;
        return { ...rest, atStake: growthAtStake(r.growth, now), matureGrowth: now, lifecycleGrowthPremium: 0, lifecycleDecayQuarters: 1, fixable: r.fixable ? 0.5 : 0.05 };
      }),
    },
  };
}

// ------------------------------------------------------------------ what anyone can see

/** New products on the way against an ordinary book, R&D cuts and all. */
export function pipelineNow(state: CompanyState, id: string, decay: number): { level: 'thin' | 'fair' | 'full'; text: string } {
  const i = state.units.findIndex((u) => u.id === id);
  const [u, uc] = [state.units[i]!, state.config.units[i]!];
  const x = u.pipeline / Math.max(1e-9, (uc.rdRatio * u.quarterlyRevenue) / decay);
  const level = x < 0.75 ? 'thin' : x > 1.2 ? 'full' : 'fair';
  return { level, text: level === 'thin' ? 'Few new products on the way' : level === 'full' ? 'Many new products on the way' : 'Some new products on the way' };
}

/** Selling and office costs as a share of sales, last four quarters. */
export const overheadOf = (state: CompanyState, id: string): number => state.units.find((u) => u.id === id)!.sgaRatio;

export const POSITION: Record<NonNullable<BusinessUnitConfig['position']>, string> = { leader: 'Leads its market', contender: 'One of several big players', follower: 'Trails bigger rivals' };
