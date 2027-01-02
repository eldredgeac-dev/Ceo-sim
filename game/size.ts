/**
 * Company size (build 4C, design doc §4.4). A career can start at a small, mid-size or large company. A small one has less of
 * everything: fewer things to decide, bank loans only, a thin team, three analysts and one customer it can't afford to lose.
 * Growing past each step opens something for good. A large company has it all from day one, and so has every game saved before this.
 */
import { setSplit, setTenths } from './format';
import type { CompanyState } from '../engine/types';
import type { Session } from './session';

export type Size = 'small' | 'mid' | 'large';
export const SIZES: { id: Size; name: string; sales: string; about: string }[] = [
  { id: 'small', name: 'Small', sales: '$350M to $1.2B', about: 'Small markets grow about a point a year faster. One or two businesses, one big customer, bank loans only and fewer decisions. Outgrow that, or sell.' },
  { id: 'mid', name: 'Mid-size', sales: '$2B to $3.7B', about: 'Three businesses and most of the tools. The activists and the last analysts come as you grow.' },
  { id: 'large', name: 'Large', sales: '$6B to $13B', about: 'Three big businesses, every tool, and everyone watching.' },
];

export type StepId = 'bonds' | 'coverage' | 'deals' | 'activists' | 'giant';
export interface Step {
  id: StepId;
  /** Sales a year ($M) that open it. */
  at: number;
  name: string;
  /** What it brings, in a line. */
  brings: string;
  /** The headline when you get there. */
  news: string;
}
export const STEPS: Step[] = [
  { id: 'bonds', at: 1000, name: 'Bonds', brings: 'You can borrow for ten years at a fixed rate', news: 'Big enough for the bond market: you can now borrow for ten years at a fixed rate.' },
  { id: 'coverage', at: 1500, name: 'More analysts', brings: 'Five analysts, Investor Days, market bets, a third program and a second big decision a quarter', news: 'Two more analysts pick you up. You can hold Investor Days, bet on markets and run three programs at once.' },
  { id: 'deals', at: 2000, name: 'Bigger deals and new industries', brings: 'Companies a third of your size, and industries you don’t know', news: 'Bankers now bring you the big ones: deals that change the company, and industries you don’t know yet.' },
  { id: 'activists', at: 3000, name: 'Activists', brings: 'Funds that buy in and want changes', news: 'You are big enough for activist funds to notice. Weak spots now draw company.' },
  { id: 'giant', at: 6000, name: 'A large company', brings: 'All eight analysts, and the cheapest debt', news: 'You run a large company now. All eight analysts cover you, and banks lend to you like the biggest.' },
];

export const salesOf = (state: CompanyState): number => 4 * state.units.reduce((a, u) => a + u.quarterlyRevenue, 0);
export const stepsAt = (sales: number): number => STEPS.filter((x) => sales >= x.at).length;
type Grown = Pick<Session, 'steps'>;
/** Is this open to you? Steps are never lost. Games without them have everything. */
export const open = (s: Grown, id: StepId): boolean => s.steps === undefined || s.steps > STEPS.findIndex((x) => x.id === id);
export const nextStep = (s: Grown): Step | null => (s.steps === undefined ? null : (STEPS[s.steps] ?? null));
/** Where you are on the way from the last step to the next, 0 to 1. */
export function wayThere(s: Pick<Session, 'steps' | 'state'>): number {
  const next = nextStep(s);
  return next ? Math.min(1, salesOf(s.state) / next.at) : 1;
}

/** Programs you can run once the team has settled in, and matters dealt a quarter. */
export const slotsOpen = (s: Grown): number => (open(s, 'coverage') ? 3 : 2);
export const mattersOpen = (s: Grown): number => (open(s, 'coverage') ? 2 : 1);
export const analystsOpen = (s: Grown): number => (open(s, 'giant') ? 8 : open(s, 'coverage') ? 5 : 3);

/** Amounts are rounded to a size that means something: a full step at a large company, a tenth of one at a small one. */
export function grain(state: CompanyState): number {
  if (!state.config.sized) return 1;
  const x = salesOf(state);
  return x < 1500 ? 0.1 : x < 4000 ? 0.4 : 1;
}

/** From here on, amounts read the way this company's do: to a tenth of a million, unless it is a large one, and in its shares as split. */
export const showFor = (state: CompanyState): void => {
  setTenths(grain(state) < 1);
  setSplit(state.split ?? 1);
};

/** An amount to the nearest $5M, or to less at a smaller company: never nothing, unless you say so. */
export function coarse(x: number, state: CompanyState, never0 = true): number {
  const step = grain(state) === 1 ? 5 : grain(state) === 0.4 ? 2 : 0.5;
  return Math.max(never0 ? step : 0, Math.round(x / step) * step);
}
/** To the nearest $1M, or a tenth of that at a smaller company. */
export const tenthOr = (x: number, by: number): number => (by === 1 ? Math.round(x) : Math.round(10 * x) / 10);

/** What people cost at a company this size, against a $10B one. */
export const payScale = (sales: number): number => Math.round(100 * Math.min(1, Math.pow(sales / 10000, 0.45))) / 100;
