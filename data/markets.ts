/**
 * The fourteen end markets your units sell into (design doc §5.4): how fast each grows, how it takes the
 * economy, and how much of each unit's sales it is. Growth rates are a year, 0.05 = 5%.
 */
import type { MacroRegime } from '../engine/types';

export type MarketId = 'dataCenters' | 'aerospace' | 'semis' | 'auto' | 'energy' | 'automation' | 'safety' | 'general' | 'consumer' | 'construction' | 'health' | 'software' | 'power' | 'credit';

export interface MarketDef {
  id: MarketId;
  name: string;
  short: string;
  /** What moves it, in one line. */
  blurb: string;
  /** Growth in an ordinary year. */
  trend: number;
  /** What each phase of the economy adds. */
  cycle: Record<MacroRegime, number>;
  /** Growth lost for each point the Fed's rate is above 4% (and won back below it). */
  rates: number;
  /** A slow cycle of its own: how high, and how many quarters from peak to peak. */
  long?: { height: number; quarters: number };
  /** How far a quarter's growth strays from all that (s.d.). */
  vol: number;
  /** Growth above the market's that a full push wins you: more where rivals are asleep, none where everyone is already pushing. */
  win: number;
  good: string[];
  bad: string[];
}

const c = (expansion: number, late: number, recession: number, recovery: number) => ({ expansion, late, recession, recovery });

export const MARKETS: MarketDef[] = [
  { id: 'dataCenters', name: 'Data centers', short: 'Data centers', blurb: 'Booming but jumpy: a few huge buyers set the pace.', trend: 0.12, cycle: c(0.03, 0, -0.07, 0.04), rates: 0, vol: 0.09, win: 0.022, good: ['Cloud giants raise their building plans again'], bad: ['Cloud giants pause new data centers to digest what they have'] },
  { id: 'aerospace', name: 'Aerospace & defense', short: 'Aerospace', blurb: 'Long cycles: years of backlog on the way up, years of waiting on the way down.', trend: 0.05, cycle: c(0.005, 0.005, -0.03, 0), rates: 0, long: { height: 0.055, quarters: 30 }, vol: 0.035, win: 0.022, good: ['Plane makers lift build rates after record orders'], bad: ['A grounded jet model stops deliveries across the supply chain'] },
  { id: 'semis', name: 'Semiconductors & electronics', short: 'Semiconductors', blurb: 'The fastest swings of all: shortages, then gluts.', trend: 0.09, cycle: c(0.04, -0.03, -0.14, 0.1), rates: 0, vol: 0.11, win: 0, good: ['Chip shortage: makers add plants as fast as they can'], bad: ['Chip glut: makers cut output and cancel orders'] },
  { id: 'auto', name: 'Automotive electrification', short: 'Auto electrification', blurb: 'Fast growth that stalls when loans get dear or subsidies change.', trend: 0.07, cycle: c(0.02, -0.01, -0.13, 0.07), rates: 1, vol: 0.075, win: 0.014, good: ['New subsidies pull electric-car orders forward'], bad: ['Car makers delay electric models as subsidies lapse'] },
  { id: 'energy', name: 'Energy & grid', short: 'Energy & grid', blurb: 'Steady utility spending. It hardly notices a recession.', trend: 0.055, cycle: c(0.01, 0.01, -0.04, 0.02), rates: 0.4, vol: 0.05, win: 0.021, good: ['Utilities win approval for a wave of grid upgrades'], bad: ['Regulators freeze grid projects over rising power bills'] },
  { id: 'automation', name: 'Industrial automation', short: 'Automation', blurb: 'Follows factory spending, with a tailwind from labor shortages.', trend: 0.05, cycle: c(0.02, -0.01, -0.11, 0.08), rates: 0, vol: 0.045, win: 0.054, good: ['Labor shortages push factories to automate sooner'], bad: ['Manufacturers shelve automation projects'] },
  { id: 'safety', name: 'Worker safety', short: 'Worker safety', blurb: 'Slow and steady. Rules, not moods, drive it.', trend: 0.03, cycle: c(0, 0, -0.05, 0.03), rates: 0, vol: 0.02, win: 0.045, good: ['A new safety rule makes better gear mandatory'], bad: ['Distributors sit on months of safety gear'] },
  { id: 'general', name: 'General industrial', short: 'General industrial', blurb: 'The economy itself: slow growth, a full share of every recession.', trend: 0.015, cycle: c(0.01, 0, -0.11, 0.07), rates: 0, vol: 0.025, win: 0.037, good: ['Factories bring production home and restock'], bad: ['Distributors run down their stocks of industrial supplies'] },
  { id: 'consumer', name: 'Consumer & home', short: 'Consumer & home', blurb: 'Hardly grows. High rates and moving house less both hurt it.', trend: 0.005, cycle: c(0.005, 0, -0.03, 0.02), rates: 1.2, vol: 0.022, win: 0.028, good: ['Home improvement booms as people stay put and renovate'], bad: ['Big retailers cut orders and push their own brands'] },
  { id: 'construction', name: 'Construction & roofing', short: 'Construction', blurb: 'Lives and dies by interest rates.', trend: 0.025, cycle: c(0.01, -0.01, -0.08, 0.04), rates: 2.5, vol: 0.04, win: 0.028, good: ['A storm season fills roofers’ order books'], bad: ['Housing starts drop to a five-year low'] },
  { id: 'health', name: 'Healthcare', short: 'Healthcare', blurb: 'People get sick in every economy. Budgets and rules set the pace.', trend: 0.05, cycle: c(0, 0, -0.01, 0.005), rates: 0, vol: 0.025, win: 0.03, good: ['Hospitals catch up on delayed operations'], bad: ['Insurers cut what they pay hospitals'] },
  { id: 'software', name: 'Business software', short: 'Software', blurb: 'Every company buys more of it each year. Budgets freeze in a recession, then come back.', trend: 0.1, cycle: c(0.02, 0, -0.06, 0.03), rates: 0.3, vol: 0.05, win: 0.02, good: ['Companies rush to automate their offices'], bad: ['Companies freeze software budgets'] },
  { id: 'power', name: 'Power & fuel', short: 'Power & fuel', blurb: 'People always need it. How much they use moves slowly; what it sells for doesn’t.', trend: 0.025, cycle: c(0.01, 0.005, -0.04, 0.02), rates: 0, vol: 0.03, win: 0.012, good: ['A cold winter and new data centers push power use up'], bad: ['A mild year leaves power plants idle'] },
  { id: 'credit', name: 'Business lending', short: 'Business lending', blurb: 'Grows with the economy, until everyone stops borrowing at once.', trend: 0.045, cycle: c(0.02, 0.01, -0.1, 0.02), rates: 0.8, vol: 0.02, win: 0.02, good: ['Companies borrow to replace old machines'], bad: ['Banks and lenders pull back'] },
];

/** Where each unit's sales go when you take over. The ventures' are their own; businesses for sale bring theirs (data/targets.ts). */
export const MIX: Record<string, Partial<Record<MarketId, number>>> = {
  industrial: { general: 0.28, construction: 0.17, safety: 0.17, automation: 0.13, energy: 0.13, aerospace: 0.12 },
  electronics: { semis: 0.32, auto: 0.3, dataCenters: 0.16, aerospace: 0.12, energy: 0.1 },
  consumer: { consumer: 0.78, construction: 0.22 },
  battery: { auto: 0.7, energy: 0.3 },
  filtration: { safety: 0.5, general: 0.3, semis: 0.2 },
  medical: { health: 0.85, consumer: 0.15 },
  films: { construction: 0.8, auto: 0.2 },
  sensors: { safety: 0.6, automation: 0.4 },
  packaging: { consumer: 1 },
  avionics: { aerospace: 1 },
  diagnostics: { health: 1 },
  factoryos: { software: 0.7, automation: 0.3 },
  datahall: { dataCenters: 1 },
  gridstore: { power: 0.7, energy: 0.3 },
  captive: { credit: 1 },
};
