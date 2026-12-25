/** Any unit's name and starting numbers by id: the three you took over, and those your own R&D can open. */
import { industrialCompany as COMPANY } from '../data/industrial';
import { ventureIdeas } from '../data/ventures';
import type { BusinessUnitConfig, CompanyState } from '../engine/types';

const DEFS: Record<string, BusinessUnitConfig> = Object.fromEntries([...COMPANY.units, ...ventureIdeas.map((v) => v.unit)].map((u) => [u.id, u]));

export const unitDef = (id?: string): BusinessUnitConfig | undefined => (id ? DEFS[id] : undefined);
export const shortOf = (id: string): string => DEFS[id]?.short ?? id;

/** The units still in the company, as they were set up: yours first, then the ones you opened. */
export const ownedUnits = (state: CompanyState): BusinessUnitConfig[] => state.config.units.filter((_, i) => !state.units[i]!.gone);
/** Every unit the company has ever had. */
export const everyUnitId = (state: CompanyState): string[] => state.config.units.map((u) => u.id);
