/**
 * Six industries the company doesn't know (design doc §7.5): what each is like to run, what it is worth, and how far it is from
 * what you do. Each has a mid-size and a large company to buy and one idea to build. All invented.
 */
import type { BusinessUnitConfig } from '../engine/types';
import type { MarketId } from './markets';
import type { Shelf } from './products';
import type { Target } from './targets';
import type { VentureIdea } from './ventures';

export type IndustryId = 'aero' | 'health' | 'software' | 'cloud' | 'energy' | 'finance';
export interface Industry {
  id: IndustryId;
  name: string;
  /** What running one is like, in a line. */
  plays: string;
  /** What can go wrong, in a line. */
  risk: string;
  /** Turns of EBITDA its own investors pay, over or under an ordinary industrial. */
  turns: number;
  /** Steps from what an industrial company knows: 1 = next door, 3 = another world. */
  far: 1 | 2 | 3;
  /** What you may already own that helps: unit or industry, and how. Each takes a step off. */
  near: { id: string; why: string }[];
}

export const INDUSTRIES: Record<IndustryId, Industry> = {
  aero: { id: 'aero', name: 'Aerospace systems', plays: 'Contracts run for years. Win one and sales climb for a year or two. Lose one and there is a hole.', risk: 'Contracts come up every two years', turns: 1, far: 1, near: [{ id: 'electronics', why: 'Your electronics go into cockpits' }, { id: 'aldous', why: 'Aldous already sells to plane makers' }] },
  health: { id: 'health', name: 'Healthcare', plays: 'Sick people don’t wait for the economy. New products take years and a regulator’s yes.', risk: 'A regulator can hold a product for a year', turns: 2, far: 2, near: [{ id: 'sorrel', why: 'Sorrel knows hospitals' }, { id: 'medical', why: 'Medical Adhesives knows hospitals' }] },
  software: { id: 'software', name: 'Software', plays: 'The best margins there are, and rivals who can copy you in a year. Stop investing and customers leave.', risk: 'Falls behind fast without Invest', turns: 4, far: 3, near: [{ id: 'cloud', why: 'Your cloud can run and sell it' }, { id: 'sensors', why: 'Connected Safety already sells subscriptions' }] },
  cloud: { id: 'cloud', name: 'Cloud & data', plays: 'It grows faster than anything, and eats cash: every new customer needs more servers.', risk: 'Price wars, and plants to pay for first', turns: 5, far: 3, near: [{ id: 'software', why: 'Your software fills its servers' }, { id: 'electronics', why: 'You make parts for data centers' }] },
  energy: { id: 'energy', name: 'Energy', plays: 'Cash when prices are high, losses when they aren’t. You don’t set the price.', risk: 'The price of power swings your profit', turns: -1.5, far: 2, near: [{ id: 'brayfield', why: 'Brayfield already sells to power grids' }, { id: 'battery', why: 'Battery Materials can store it' }] },
  finance: { id: 'finance', name: 'Finance arm', plays: 'Lends customers the money to buy. Earns steadily for years, until the year many can’t pay.', risk: 'A recession turns loans into losses', turns: -2.5, far: 2, near: [{ id: 'aero', why: 'It can finance what your aerospace unit sells' }] },
};

/** The unit whose people would look after it if it were folded in, which almost never makes sense. */
const HOME: Record<IndustryId, string> = { aero: 'electronics', health: 'consumer', software: 'electronics', cloud: 'electronics', energy: 'industrial', finance: 'industrial' };

const base = (industry: IndustryId, id: string, name: string, short: string, x: Omit<BusinessUnitConfig, 'id' | 'name' | 'short' | 'annualRevenue' | 'lifecycleGrowthPremium' | 'lifecycleDecayQuarters'> & Partial<BusinessUnitConfig>): BusinessUnitConfig => ({ annualRevenue: 1000, lifecycleGrowthPremium: 0, lifecycleDecayQuarters: 12, ...x, id, name, short, kin: HOME[industry], peers: INDUSTRIES[industry].turns });
// What a typical one looks like inside: growth, margins, plants, and how it takes the economy.
const LIKE = {
  aero: { matureGrowth: 0.035, macroBeta: 0.5, grossMargin: 0.38, sgaRatio: 0.11, sgaFloor: 0.08, rdRatio: 0.07, capexRatio: 0.05, capitalIntensity: 0.4, revenueVol: 0.012 },
  health: { matureGrowth: 0.045, macroBeta: 0.15, grossMargin: 0.6, sgaRatio: 0.26, sgaFloor: 0.19, rdRatio: 0.1, capexRatio: 0.04, capitalIntensity: 0.25, revenueVol: 0.012 },
  software: { matureGrowth: 0.07, macroBeta: 0.5, grossMargin: 0.76, sgaRatio: 0.3, sgaFloor: 0.2, rdRatio: 0.19, capexRatio: 0.02, capitalIntensity: 0.06, revenueVol: 0.02 },
  cloud: { matureGrowth: 0.12, macroBeta: 0.6, grossMargin: 0.52, sgaRatio: 0.15, sgaFloor: 0.11, rdRatio: 0.09, capexRatio: 0.24, capitalIntensity: 1.1, revenueVol: 0.025 },
  energy: { matureGrowth: 0.02, macroBeta: 0.9, grossMargin: 0.3, sgaRatio: 0.05, sgaFloor: 0.035, rdRatio: 0.01, capexRatio: 0.09, capitalIntensity: 0.9, revenueVol: 0.045 },
  finance: { matureGrowth: 0.035, macroBeta: 0.4, grossMargin: 0.42, sgaRatio: 0.14, sgaFloor: 0.1, rdRatio: 0.01, capexRatio: 0.015, capitalIntensity: 0.15, revenueVol: 0.008 },
} satisfies Record<IndustryId, Partial<BusinessUnitConfig>>;

type P = Shelf['star'];
const buy = (industry: IndustryId, id: string, name: string, short: string, makes: string, why: string, mix: Target['mix'], star: P, labs: P[], push: P[], x: Partial<BusinessUnitConfig> = {}): Target => ({
  name, makes, kin: HOME[industry], fit: 0.2, why, industry, unit: base(industry, id, name, short, { ...LIKE[industry], ...x }), mix, shelf: { star, labs, push },
});
export const NEW_MID: Target[] = [
  buy('aero', 'ravelin', 'Ravelin Flight Controls', 'Ravelin', 'controls that steer airliners and helicopters', 'Plane makers, not factories', { aerospace: 1 }, ['Steadywing', 'flight controls', 'wave'], [['Featherhand', 'helicopter controls', 'hook'], ['Nightpath', 'landing guidance', 'lens']], [['Steadywing Neo', 'lighter flight controls', 'spark']]),
  buy('health', 'ellery', 'Ellery Medical', 'Ellery', 'insulin pumps and hospital monitors', 'Doctors and regulators are new to you', { health: 1 }, ['Ellery Drip', 'infusion pump', 'drop'], [['Smallbeat', 'baby heart monitor', 'wave'], ['Ellery Patch', 'wearable pump', 'pad']], [['Ellery Home', 'home monitoring', 'shield']]),
  buy('software', 'tabula', 'Tabula Software', 'Tabula', 'software that plans factory work', 'You have never written software to sell', { software: 1 }, ['Tabula Plan', 'factory planning', 'layers'], [['Tabula Fix', 'repair planning', 'hook'], ['Tabula See', 'quality cameras', 'lens']], [['Tabula Mind', 'AI scheduling', 'spark']]),
  buy('cloud', 'northbank', 'Northbank Cloud', 'Northbank', 'data centers that other companies rent', 'A business of servers, power and price lists', { dataCenters: 1 }, ['Northbank Core', 'rented computing', 'layers'], [['Northbank Vault', 'secure storage', 'shield'], ['Northbank Edge', 'nearby computing', 'bolt']], [['Northbank AI', 'AI computing', 'spark']]),
  buy('energy', 'gustmark', 'Gustmark Power', 'Gustmark', 'wind farms and gas plants', 'You sell to power companies. You’ve never been one', { power: 1 }, ['Gustmark Wind', 'wind farms', 'wave'], [['Gustmark Store', 'grid batteries', 'bolt'], ['Gustmark Sun', 'solar fields', 'spark']], [['Gustmark Deep', 'sea wind farm', 'wave']]),
  buy('finance', 'harborlight', 'Harborlight Credit', 'Harborlight', 'loans and leases for machines and trucks', 'Lending is easy. Getting paid back is the business', { credit: 1 }, ['Harborlight Lease', 'machine leasing', 'link'], [['Harborlight Fleet', 'truck loans', 'link'], ['Harborlight Fast', 'small-business loans', 'bolt']], [['Harborlight Plus', 'dealer finance', 'link']]),
];
export const NEW_LARGE: Target[] = [
  buy('aero', 'stratton', 'Stratton Aerospace', 'Stratton', 'engine parts, wheels and brakes for airliners', 'Plane makers, not factories', { aerospace: 1 }, ['Stratton Brake', 'carbon brakes', 'shield'], [['Stratton Blade', 'turbine blades', 'flame'], ['Stratton Quiet', 'noise shields', 'wave']], [['Stratton Light', 'lighter wheels', 'spark']]),
  buy('health', 'maristow', 'Maristow Health', 'Maristow', 'scanners and surgical tools', 'Doctors and regulators are new to you', { health: 1 }, ['Maristow Clear', 'body scanner', 'lens'], [['Maristow Hand', 'surgical robot', 'hook'], ['Maristow Seal', 'wound sealing', 'drop']], [['Maristow One', 'bedside scanner', 'lens']]),
  buy('software', 'ledgerline', 'Ledgerline Systems', 'Ledgerline', 'software that runs the back offices of big companies', 'You have never written software to sell', { software: 1 }, ['Ledgerline Books', 'company accounts', 'layers'], [['Ledgerline Pay', 'payroll', 'link'], ['Ledgerline Ask', 'AI assistant', 'spark']], [['Ledgerline Go', 'phone version', 'bolt']]),
  buy('cloud', 'vastgrid', 'Vastgrid', 'Vastgrid', 'computing and storage rented by the hour', 'A business of servers, power and price lists', { dataCenters: 1 }, ['Vastgrid Compute', 'rented computing', 'layers'], [['Vastgrid Lake', 'data storage', 'drop'], ['Vastgrid Train', 'AI computing', 'spark']], [['Vastgrid Lite', 'small-business cloud', 'layers']]),
  buy('energy', 'permia', 'Permia Energy', 'Permia', 'gas fields, pipelines and power plants', 'You sell to power companies. You’ve never been one', { power: 1 }, ['Permia Gas', 'gas supply', 'flame'], [['Permia Peak', 'fast-start plants', 'bolt'], ['Permia Clean', 'hydrogen plant', 'drop']], [['Permia North', 'new gas field', 'flame']]),
  buy('finance', 'fairmont', 'Fairmont Equipment Finance', 'Fairmont', 'loans for planes, trucks and factories', 'Lending is easy. Getting paid back is the business', { credit: 1 }, ['Fairmont Lease', 'equipment leasing', 'link'], [['Fairmont Air', 'plane leasing', 'wave'], ['Fairmont Card', 'business cards', 'layers']], [['Fairmont Direct', 'online loans', 'bolt']]),
];

const build = (industry: IndustryId, id: string, name: string, short: string, sales: number, risk: number, perQuarter: number, duration: number, pitch: string, trial: string, failure: string, premium: number): VentureIdea => ({
  id: `venture-${id}`, pitch, home: HOME[industry], industry, risk, duration, perQuarter, trial, failure,
  unit: base(industry, id, name, short, { ...LIKE[industry], annualRevenue: sales, lifecycleGrowthPremium: premium, lifecycleDecayQuarters: 10, revenueVol: 0.03 }),
});
export const NEW_IDEAS: VentureIdea[] = [
  build('aero', 'avionics', 'Cockpit Displays', 'Cockpit', 240, 0.5, 48, 6, 'Screens that pilots can read in full sun. Plane makers sign for years, if they sign at all.', 'Test flights with a plane maker', 'The screens flicker in cold air. The plane maker signs with someone else.', 0.55),
  build('health', 'diagnostics', 'Rapid Diagnostics', 'Diagnostics', 180, 0.58, 46, 7, 'A strip that finds an infection in ten minutes. Doctors want it. The regulator decides.', 'The regulator’s verdict', 'It misses one infection in eight. The regulator says no.', 0.65),
  build('software', 'factoryos', 'Factory Software', 'Software', 130, 0.56, 52, 5, 'Software that runs a factory floor, sold by subscription. Tiny at first. Few who try this from a factory pull it off.', 'Ten factories try it', 'Nine of the ten go back to their spreadsheets.', 0.95),
  build('cloud', 'datahall', 'Industrial Cloud', 'Cloud', 220, 0.56, 78, 6, 'Rent out computing built for factories. It needs money for years before it makes any.', 'The first big customer moves in', 'An outage shuts the first customer for two days. They leave, and tell everyone.', 0.85),
  build('energy', 'gridstore', 'Grid Storage', 'Storage', 300, 0.48, 62, 6, 'Batteries the size of a warehouse that sell power when it’s dear. You live by the price of power.', 'A winter on the grid', 'It loses a third of its charge in the cold. The grid cancels.', 0.55),
  build('finance', 'captive', 'Customer Finance', 'Finance', 200, 0.3, 24, 4, 'Lend customers the money to buy from you. Easy to start, steady for years, and painful in a recession.', 'The first year of loans', 'One borrower in nine stops paying. You close the book.', 0.6),
];
