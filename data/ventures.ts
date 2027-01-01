import type { BusinessUnitConfig } from '../engine/types';
import { NEW_IDEAS, type IndustryId } from './industries';

/** An idea in the labs that could become a business unit of its own (design doc §5.3). */
export interface VentureIdea {
  id: string;
  /** What it makes, for the screens. */
  pitch: string;
  /** The unit it would join if it doesn't stand alone. */
  home: string;
  /** Odds the field trial fails, with an ordinary CTO and a fully staffed R&D team. */
  risk: number;
  /** Quarters of development, and what each costs ($M at a $10B company). The trial comes two quarters before the end. */
  duration: number;
  perQuarter: number;
  /** What has to go right in the trial, and what it looks like when it doesn't. */
  trial: string;
  failure: string;
  /** The unit it opens as. `annualRevenue` is its first year's sales if the market is as big as hoped. */
  unit: BusinessUnitConfig;
  /** An industry you don't know (data/industries.ts). */
  industry?: IndustryId;
}

export const ventureIdeas: VentureIdea[] = [
  {
    id: 'venture-battery',
    pitch: 'Coatings that let electric-car batteries charge faster without overheating. A huge market if it works, and it swings with car sales.',
    home: 'electronics',
    risk: 0.5,
    duration: 6,
    perQuarter: 44,
    trial: 'Track test with a car maker',
    failure: 'The coating cracks after a few hundred charges. The car maker goes elsewhere.',
    unit: { id: 'battery', name: 'Battery Materials', short: 'Battery', annualRevenue: 310, matureGrowth: 0.04, lifecycleGrowthPremium: 0.75, lifecycleDecayQuarters: 9, macroBeta: 1.5, grossMargin: 0.46, sgaRatio: 0.17, sgaFloor: 0.12, rdRatio: 0.08, capexRatio: 0.08, capitalIntensity: 0.5, revenueVol: 0.03 },
  },
  {
    id: 'venture-filtration',
    pitch: 'Filters that clean the air in schools, offices and trains at half the energy. Steady demand, few surprises.',
    home: 'industrial',
    risk: 0.36,
    duration: 5,
    perQuarter: 32,
    trial: 'Winter trial in forty schools',
    failure: 'The filters clog in weeks, not months. Nobody would pay to change them that often.',
    unit: { id: 'filtration', name: 'Clean Air Filtration', short: 'Filtration', annualRevenue: 250, matureGrowth: 0.035, lifecycleGrowthPremium: 0.5, lifecycleDecayQuarters: 10, macroBeta: 0.7, grossMargin: 0.45, sgaRatio: 0.18, sgaFloor: 0.13, rdRatio: 0.04, capexRatio: 0.05, capitalIntensity: 0.35, revenueVol: 0.02 },
  },
  {
    id: 'venture-medical',
    pitch: 'Skin-safe adhesives for heart monitors and glucose patches. Rich margins that ignore recessions, but regulators take their time.',
    home: 'consumer',
    risk: 0.5,
    duration: 6,
    perQuarter: 36,
    trial: 'Clinical trial results',
    failure: 'Too many patients get a rash. The regulator won’t clear it.',
    unit: { id: 'medical', name: 'Medical Adhesives', short: 'Medical', annualRevenue: 160, matureGrowth: 0.045, lifecycleGrowthPremium: 0.6, lifecycleDecayQuarters: 11, macroBeta: 0.2, grossMargin: 0.6, sgaRatio: 0.24, sgaFloor: 0.17, rdRatio: 0.09, capexRatio: 0.05, capitalIntensity: 0.3, revenueVol: 0.02 },
  },
  {
    id: 'venture-films',
    pitch: 'Window film that darkens in the sun and cuts cooling bills. Sold to builders, so it follows construction.',
    home: 'industrial',
    risk: 0.43,
    duration: 5,
    perQuarter: 35,
    trial: 'A summer on three office towers',
    failure: 'The film yellows after one summer. The towers want it taken off.',
    unit: { id: 'films', name: 'Smart Window Films', short: 'Smart Films', annualRevenue: 230, matureGrowth: 0.035, lifecycleGrowthPremium: 0.62, lifecycleDecayQuarters: 9, macroBeta: 1.4, grossMargin: 0.49, sgaRatio: 0.18, sgaFloor: 0.13, rdRatio: 0.05, capexRatio: 0.06, capitalIntensity: 0.4, revenueVol: 0.025 },
  },
  {
    id: 'venture-sensors',
    pitch: 'Hard hats and gloves with sensors that warn before an accident, sold with a monthly subscription. Small at first, needs few plants, can grow fast.',
    home: 'industrial',
    risk: 0.45,
    duration: 5,
    perQuarter: 29,
    trial: 'Pilot on two building sites',
    failure: 'Too many false alarms. Crews switch the sensors off.',
    unit: { id: 'sensors', name: 'Connected Safety', short: 'Sensors', annualRevenue: 120, matureGrowth: 0.045, lifecycleGrowthPremium: 0.85, lifecycleDecayQuarters: 9, macroBeta: 0.9, grossMargin: 0.58, sgaRatio: 0.25, sgaFloor: 0.18, rdRatio: 0.1, capexRatio: 0.03, capitalIntensity: 0.12, revenueVol: 0.03 },
  },
  {
    id: 'venture-packaging',
    pitch: 'Tape and food wrap made from plants instead of oil. The safest bet here, with the thinnest margins.',
    home: 'consumer',
    risk: 0.3,
    duration: 5,
    perQuarter: 26,
    trial: 'Shelf test with a grocery chain',
    failure: 'The wrap goes soft in the freezer aisle. The grocery chain passes.',
    unit: { id: 'packaging', name: 'Plant-Based Packaging', short: 'Packaging', annualRevenue: 270, matureGrowth: 0.03, lifecycleGrowthPremium: 0.42, lifecycleDecayQuarters: 10, macroBeta: 0.5, grossMargin: 0.385, sgaRatio: 0.15, sgaFloor: 0.11, rdRatio: 0.03, capexRatio: 0.05, capitalIntensity: 0.35, revenueVol: 0.02 },
  },
  ...NEW_IDEAS,
];
