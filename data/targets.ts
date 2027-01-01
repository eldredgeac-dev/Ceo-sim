/**
 * Whole businesses big enough to stand on their own (design doc §7), and the ways the units you took over can be split in two.
 * All invented. A business described here can be bought and kept as a unit: its own growth, costs, end markets and products.
 */
import { industrialCompany as COMPANY } from './industrial';
import { NEW_LARGE, NEW_MID, type IndustryId } from './industries';
import type { MarketId } from './markets';
import type { Glyph, Shelf } from './products';
import type { BusinessUnitConfig } from '../engine/types';

type Mix = Partial<Record<MarketId, number>>;
export interface Target {
  name: string;
  makes: string;
  /** The unit it would join, and how well it fits: 1 = the same customers and plants, 0.4 = hardly anything in common. */
  kin: string;
  fit: number;
  /** Why it fits, or doesn't. */
  why: string;
  unit: BusinessUnitConfig;
  mix: Mix;
  shelf: Shelf;
  /** An industry you don't know (data/industries.ts). */
  industry?: IndustryId;
}

type P = [name: string, what: string, glyph: Glyph];
const kinOf = (id: string) => COMPANY.units.find((u) => u.id === id)!;
function target(id: string, name: string, short: string, makes: string, kin: string, fit: number, why: string, over: Partial<BusinessUnitConfig>, mix: Mix, star: P, labs: P[], push: P[]): Target {
  return { name, makes, kin, fit, why, unit: { ...kinOf(kin), ...over, id, name, short, kin }, mix, shelf: { star, labs, push } };
}

export const MID: Target[] = [
  target('ferrant', 'Ferrant Coatings', 'Ferrant', 'heavy coatings for bridges, tanks and pipelines', 'industrial', 1, 'Same plants, same customers', { matureGrowth: 0.02, macroBeta: 1.3 }, { energy: 0.45, construction: 0.3, general: 0.25 }, ['Ferroguard', 'bridge coating', 'shield'], [['Tidewall', 'tank lining', 'wave'], ['Coldspray', 'pipe coating', 'snow']], [['Spanline', 'fast-dry steel paint', 'layers']]),
  target('oakline', 'Oakline Abrasives', 'Oakline', 'grinding and cutting discs for factories', 'industrial', 1, 'Same customers, and your abrasives lines overlap', { matureGrowth: 0.012, macroBeta: 1.6 }, { general: 0.6, automation: 0.25, aerospace: 0.15 }, ['Oakbite', 'cutting discs', 'pad'], [['Gritstone', 'grinding wheels', 'brick'], ['Smoothrun', 'robot sanding pads', 'pad']], [['Edgewise', 'long-life cutting discs', 'spark']]),
  target('tarrant', 'Tarrant Fire & Safety', 'Tarrant', 'fire suits, alarms and breathing gear', 'industrial', 0.7, 'You share distributors, but not plants', { matureGrowth: 0.03, macroBeta: 0.7, capitalIntensity: 0.2, capexRatio: 0.035 }, { safety: 0.85, general: 0.15 }, ['Firewarden', 'fire suits', 'flame'], [['Clearbreath', 'breathing gear', 'mask'], ['Firstbell', 'linked alarms', 'wave']], [['Embercoat', 'heat-proof fabric', 'shield']]),
  target('larkspur', 'Larkspur Semi', 'Larkspur', 'pastes and films for chip makers', 'electronics', 1, 'Same customers, and your labs work on the same problems', { matureGrowth: 0.04, macroBeta: 1.7 }, { semis: 0.8, dataCenters: 0.2 }, ['Waferlark', 'chip bonding paste', 'link'], [['Etchfilm', 'chip-making film', 'layers'], ['Coolstack', 'heat spreader', 'snow']], [['Nanolark', 'fine-line paste', 'spark']]),
  target('brayfield', 'Brayfield Power', 'Brayfield', 'insulation and cooling for power grids', 'electronics', 0.7, 'Your materials work there, but the buyers are new to you', { matureGrowth: 0.035, macroBeta: 0.7 }, { energy: 0.75, dataCenters: 0.25 }, ['Gridskin', 'cable insulation', 'bolt'], [['Brayflow', 'transformer coolant', 'drop'], ['Storm Collar', 'cable joints', 'link']], [['Highline', 'high-voltage film', 'layers']]),
  target('aldous', 'Aldous Instruments', 'Aldous', 'sensors and test gear for factories', 'electronics', 0.55, 'Mostly new to you: they sell machines, you sell materials', { matureGrowth: 0.035, macroBeta: 1.1, capitalIntensity: 0.2, capexRatio: 0.035, sgaRatio: 0.22, sgaFloor: 0.16 }, { automation: 0.7, aerospace: 0.3 }, ['Trueline', 'pressure sensors', 'wave'], [['Aldous Eye', 'camera inspection', 'lens'], ['Steadyhand', 'robot grip sensor', 'hook']], [['Clockwork', 'vibration sensors', 'spark']]),
  target('merriweather', 'Merriweather Home', 'Merriweather', 'cleaning brands sold in supermarkets', 'consumer', 1, 'Same shelves, same buyers', { matureGrowth: 0.002, macroBeta: 0.5 }, { consumer: 1 }, ['Merri Mop', 'floor cleaning', 'pad'], [['Spotless Sue', 'stain remover', 'drop'], ['Lemon Lane', 'kitchen spray', 'drop']], [['Merri Mist', 'refill cleaner', 'drop']]),
  target('woodbine', 'Woodbine Garden', 'Woodbine', 'garden tools and outdoor care', 'consumer', 0.7, 'Same stores, but it lives by the weather', { matureGrowth: 0.01, macroBeta: 0.9 }, { consumer: 0.75, construction: 0.25 }, ['Woodbine Trowel', 'hand tools', 'hook'], [['Patio Proud', 'deck care', 'layers'], ['Dewdrop Hose', 'watering', 'drop']], [['Evergreen Edge', 'garden edging', 'wave']]),
  target('sorrel', 'Sorrel Health', 'Sorrel', 'wound care and adhesives for heart monitors', 'consumer', 0.45, 'Hospitals, not supermarkets: new buyers and new rules', { matureGrowth: 0.035, macroBeta: 0.2, rdRatio: 0.06, sgaRatio: 0.25, sgaFloor: 0.18 }, { health: 0.9, consumer: 0.1 }, ['Sorrel Shield', 'wound dressing', 'shield'], [['Gentletape', 'skin-safe tape', 'roll'], ['Pulsepatch', 'monitor adhesive', 'wave']], [['Healwell', 'burn dressing', 'layers']]),
];

export const LARGE: Target[] = [
  target('castellan', 'Castellan Industries', 'Castellan', 'safety gear and industrial coatings', 'industrial', 1, 'A smaller you: the same customers and plants', { matureGrowth: 0.02 }, { general: 0.35, safety: 0.35, construction: 0.3 }, ['Castleguard', 'hard hats and harnesses', 'shield'], [['Rampart', 'floor coating', 'layers'], ['Keepsafe', 'respirators', 'mask']], [['Drawbridge', 'fall protection', 'link']]),
  target('northmoor', 'Northmoor Group', 'Northmoor', 'adhesives and abrasives sold in 40 countries', 'industrial', 0.85, 'The same trade, in countries where you’re small', { matureGrowth: 0.018 }, { general: 0.5, automation: 0.25, construction: 0.25 }, ['Moorgrip', 'structural adhesive', 'link'], [['Heathstone', 'grinding wheels', 'brick'], ['Farrier', 'metal bonder', 'link']], [['Longmoor', 'cold-weather epoxy', 'snow']]),
  target('veridane', 'Veridane Technologies', 'Veridane', 'materials for electric cars and data centers', 'electronics', 0.85, 'Your labs speak the same language', { matureGrowth: 0.045, macroBeta: 1.6 }, { auto: 0.55, dataCenters: 0.45 }, ['Veriline', 'battery cooling pads', 'snow'], [['Currentia', 'power film', 'bolt'], ['Rackcool', 'server cooling film', 'snow']], [['Veridane One', 'battery insulation', 'layers']]),
  target('askerton', 'Askerton Micro', 'Askerton', 'films and pastes for chip makers', 'electronics', 1, 'Same customers and the same chemistry', { matureGrowth: 0.035, macroBeta: 1.8 }, { semis: 0.9, dataCenters: 0.1 }, ['Askerfilm', 'chip-making film', 'layers'], [['Pinpoint', 'bonding paste', 'link'], ['Clearwafer', 'wafer cleaner', 'drop']], [['Askerton Deep', 'fine etching film', 'lens']]),
  target('holloway', 'Holloway Brands', 'Holloway', 'cleaning and repair brands in every supermarket', 'consumer', 1, 'Same shelves, same buyers', { matureGrowth: -0.002 }, { consumer: 0.9, construction: 0.1 }, ['Hollybrite', 'kitchen cleaner', 'drop'], [['Patchwork', 'repair tape', 'roll'], ['Scrubwell', 'scouring pads', 'pad']], [['Hollywrap', 'food wrap', 'layers']]),
  target('marchbanks', 'Marchbanks Home', 'Marchbanks', 'home care brands with their own stores', 'consumer', 0.6, 'They run shops. You never have', { matureGrowth: 0.008, macroBeta: 1, capitalIntensity: 0.4 }, { consumer: 1 }, ['Marchbanks Classic', 'furniture polish', 'spark'], [['Linen Lane', 'fabric care', 'layers'], ['Hearthglow', 'candles', 'flame']], [['Marchbanks Reserve', 'premium polish', 'spark']]),
];

/** One of your units in two: what the new one takes, and how it differs. What is left makes up the difference, so the two still add up to the one. */
export interface SplitPlan {
  from: string;
  id: string;
  name: string;
  short: string;
  /** Its share of the unit's sales. */
  share: number;
  growth: number;
  margin: number;
  beta: number;
  plant: number;
  mix: Mix;
  why: string;
}
export const SPLITS: SplitPlan[] = [
  { from: 'industrial', id: 'safety', name: 'Worker Safety', short: 'Safety', share: 0.35, growth: 0.012, margin: 0.035, beta: -0.5, plant: -0.12, mix: { safety: 0.486, automation: 0.371, energy: 0.143 }, why: 'Masks and safety gear follow the rule book, not the economy. Coatings and adhesives swing with every factory.' },
  { from: 'electronics', id: 'mobility', name: 'Electric Mobility', short: 'Mobility', share: 0.4, growth: 0.015, margin: -0.045, beta: 0.25, plant: 0.1, mix: { auto: 0.75, energy: 0.25 }, why: 'Car makers need big plants and years of patience. Chip makers pay more and want new products every year.' },
  { from: 'consumer', id: 'repair', name: 'Home Repair', short: 'Repair', share: 0.45, growth: 0.013, margin: -0.02, beta: 0.24, plant: 0.03, mix: { consumer: 0.51, construction: 0.49 }, why: 'Repair kits still grow when people renovate. The cleaning brands only need to bring in cash.' },
];

/** Every business described here, by its id. */
export const TARGET_BY_ID: Record<string, Target> = Object.fromEntries([...MID, ...LARGE, ...NEW_MID, ...NEW_LARGE].map((t) => [t.unit.id, t]));
