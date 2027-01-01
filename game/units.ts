/** Any unit's name and starting numbers by id: the three you took over, those your own R&D can open, businesses you can buy, and halves of a split. */
import { industrialCompany as COMPANY } from '../data/industrial';
import { ventureIdeas } from '../data/ventures';
import { SPLITS, TARGET_BY_ID } from '../data/targets';
import type { BusinessUnitConfig, CompanyState } from '../engine/types';

const DEFS: Record<string, BusinessUnitConfig> = Object.fromEntries([
  ...COMPANY.units,
  ...ventureIdeas.map((v) => ({ ...v.unit, kin: v.home })),
  ...Object.values(TARGET_BY_ID).map((t) => t.unit),
  ...SPLITS.map((x) => ({ ...COMPANY.units.find((u) => u.id === x.from)!, id: x.id, name: x.name, short: x.short, kin: x.from })),
].map((u) => [u.id, u]));

export const unitDef = (id?: string): BusinessUnitConfig | undefined => (id ? DEFS[id] : undefined);
/** The unit you took over that this one is closest to: itself, or the one it grew out of or would have joined. */
export const kinOf = (id: string): string => DEFS[id]?.kin ?? id;
export const shortOf = (id: string): string => DEFS[id]?.short ?? id;

/** The units still in the company, as they were set up: yours first, then the ones you opened. */
export const ownedUnits = (state: CompanyState): BusinessUnitConfig[] => state.config.units.filter((_, i) => !state.units[i]!.gone);
/** Every unit the company has ever had. */
export const everyUnitId = (state: CompanyState): string[] => state.config.units.map((u) => u.id);

/** The most units one company can run, and how many a management team runs without strain. */
export const MAX_UNITS = 6;
export const EASY_UNITS = 3;
const held = (state: CompanyState) => state.units.filter((u) => !u.gone).length;
/** Units past what the team runs easily: each takes attention and some overhead. */
export const extraUnits = (state: CompanyState): number => Math.max(0, held(state) - EASY_UNITS);
export const noRoom = (state: CompanyState, adding = 0): string | null => (held(state) + adding >= MAX_UNITS ? `You already run ${MAX_UNITS} units. Sell or fold one in first.` : null);
