/**
 * What drove a group's volume from one quarter to another, by name and in dollars. The engine books every change in volume
 * under its cause as it happens (BusinessUnitState.volumeBy), so nothing here is estimated: the causes add up to
 * the volume bar of the sales bridge.
 */
import { yourBet, yourStrategy } from './whose';
import type { PeriodPoint, UnitPoint } from '../engine/types';
import { pctDelta } from './format';
import { initiativeDef, initiativeTitle } from './initiatives';
import { lastYear, marketDef, type MarketId } from './markets';
import type { Session } from './session';

export type CauseKind = 'market' | 'program' | 'choice' | 'rivals' | 'economy' | 'leader' | 'company' | 'event';
export const KIND_LABEL: Record<CauseKind, string> = { market: 'End market', program: 'Program', choice: 'Your call', rivals: 'Rivals', economy: 'Economy', leader: 'Leader', company: 'Company', event: 'Event' };

export interface VolumeCause {
  id: string;
  label: string;
  kind: CauseKind;
  /** Its name is a card's title, which doesn't fit inside a sentence. */
  title?: boolean;
  /** Sales it added or cost this quarter against the other one, $M. */
  value: number;
  /** One line of evidence, when there is a number behind it. */
  note?: string;
}

/** Sales by cause, $M, unrounded. They add up to the group's volume bar (engine/bridge.ts). */
export function volumeParts(from: UnitPoint, to: UnitPoint): Record<string, number> {
  const out: Record<string, number> = {};
  let named = 0;
  for (const id of new Set([...Object.keys(from.volumeBy ?? {}), ...Object.keys(to.volumeBy ?? {})])) {
    const v = (to.volumeBy?.[id] ?? 0) - (from.volumeBy?.[id] ?? 0);
    named += v;
    // How well a sales-force or price decision turned out belongs with the decision.
    const as = /sales team: /.test(id) ? 'salesForce' : /^(Raise|Cut) \S+ prices/.test(id) ? 'price' : id;
    if (Math.abs(v) > 1e-9) out[as] = (out[as] ?? 0) + v * from.price;
  }
  const rest = to.volume - from.volume - (to.acquired - from.acquired) - named;
  // What nobody booked happened before the booking began.
  if (Math.abs(rest) > 1e-6) out.before = (out.before ?? 0) + rest * from.price;
  return out;
}

/** A cause's name, as a phrase that also works after "led by". */
function named(s: Session, unitId: string, id: string, up: boolean): Omit<VolumeCause, 'id' | 'value'> {
  const [what, market] = id.split(':') as [string, MarketId];
  if (what === 'market' && market) {
    const grew = lastYear(s, market);
    const def = marketDef(market);
    // The year as a whole can disagree with the quarters that did it: then the numbers explain nothing.
    const shows = grew !== null && (up ? grew - def.trend >= 0.01 : def.trend - grew >= 0.01);
    const rate = (x: number) => (Math.round(100 * x) ? pctDelta(x, 0) : '0%');
    return { kind: 'market', label: `${up ? 'Strong' : 'Weak'} ${def.short === 'Energy & grid' ? 'energy and grid' : def.short.toLowerCase()} demand`, ...(shows ? { note: `The market ${grew! < 0 ? 'shrank' : 'grew'} ${rate(Math.abs(grew!)).replace('+', '')} in a year. Its normal is ${rate(def.trend)}.` } : {}) };
  }
  if (what === 'bet' && market && !yourBet(s, market)) return { kind: 'company', label: `The last CEO’s bet on ${marketDef(market).name.toLowerCase()}` };
  if (what === 'bet' && market) return { kind: 'choice', label: `Your bet on ${marketDef(market).name.toLowerCase()}` };
  const boss = s.team.presidents?.[unitId];
  const run = { invest: 'Invest', harvest: 'Harvest', fix: 'Fix', exit: 'Exit', maintain: '' }[s.book[unitId]?.posture ?? 'maintain'];
  const mine = s.deals.length > 0;
  const known: Record<string, Omit<VolumeCause, 'id' | 'value'>> = {
    before: { kind: 'company', label: up ? 'Growth from before you arrived' : 'Decline from before you arrived' },
    demand: { kind: 'market', label: up ? 'Steady customer orders' : 'Slower customer orders', note: 'What they would have ordered without your moves.' },
    economy: { kind: 'economy', label: s.records.slice(-4).some((r) => r.regime === 'recession') ? (up ? 'The recovery' : 'The recession') : up ? 'A growing economy' : 'A slower economy than a year ago' },
    products: { kind: 'company', label: up ? 'New products from R&D' : 'Less R&D than usual' },
    health: { kind: 'company', label: up ? 'A healthier organization' : 'A worn-down organization' },
    people: { kind: 'company', label: up ? 'Better morale and skills' : 'Weaker morale and skills' },
    debt: { kind: 'company', label: 'Debt that let rivals out-invest the company' },
    price: { kind: 'choice', label: up ? 'Customers won by lower prices' : 'Customers lost to higher prices' },
    answers: { kind: 'rivals', label: up ? 'Rivals matching your prices' : 'Rivals undercutting your prices' },
    salesForce: { kind: 'choice', label: up ? 'A bigger sales force' : 'A smaller sales force' },
    focus: { kind: 'choice', label: 'Attention moved to your bets' },
    strategy: !yourStrategy(s) ? { kind: 'company', label: 'The last CEO’s main strategy' } : { kind: 'choice', label: up ? 'A plan that fits your main strategy' : 'Your main strategy: poor fit, or a bad market for it' },
    deals: mine ? { kind: 'choice', label: 'Folding in what you bought' } : { kind: 'company', label: 'Folding in what the last CEO bought' },
    posture: run ? { kind: 'choice', label: `Running it on ${run}` } : { kind: 'leader', label: boss ? `${boss.name}’s leadership` : 'How the group is led' },
    recall: { kind: 'event', label: up ? 'Customers back after a recall' : 'A product recall' },
    litigation: { kind: 'event', label: 'A product line closed by a lawsuit' },
    programFailure: { kind: 'event', label: 'A flagship product that failed' },
  };
  if (known[id]) return known[id];
  const program = s.initiatives.some((a) => initiativeTitle(a) === id);
  // "Title: what you chose" is a decision of yours; a title alone is something that happened.
  const label = id.replace(/: (Industrial|Electronics|Consumer)$/, '');
  if (/^[a-z]/.test(label)) return { kind: 'event', label: label[0]!.toUpperCase() + label.slice(1) };
  if (program && !up && label === initiativeDef('lean').name) return { kind: 'program', label, note: 'You dropped products and customers that lost money.' };
  return { kind: program ? 'program' : label.includes(': ') ? 'choice' : 'event', label, ...(program ? {} : { title: true }) };
}

/** Every cause that moved a group's volume, the biggest first. */
export function volumeCauses(s: Session, from: UnitPoint, to: UnitPoint): VolumeCause[] {
  return Object.entries(volumeParts(from, to))
    .map(([id, value]) => ({ id, value, ...named(s, to.id, id, value > 0) }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/** The cause to name in a headline: the biggest in a direction whose name fits a sentence, unless a much bigger one doesn't. */
export function leadCause(causes: VolumeCause[], dir: 1 | -1): VolumeCause | undefined {
  const did = causes.filter((c) => c.value * dir > 0).sort((a, b) => dir * (b.value - a.value));
  const top = did.find((c) => !c.title);
  return top && Math.abs(top.value) >= 0.6 * Math.abs(did[0]!.value) ? top : undefined;
}

/** What moved volume across all groups that were open both quarters, biggest first. */
export function companyVolumeCauses(s: Session, from: PeriodPoint, to: PeriodPoint): VolumeCause[] {
  const sums = new Map<string, VolumeCause>();
  for (const u of to.units) {
    const a = from.units.find((x) => x.id === u.id);
    if (!a || a.revenue <= 0 || u.revenue <= 0) continue;
    for (const c of volumeCauses(s, a, u)) sums.set(c.id, { ...c, value: c.value + (sums.get(c.id)?.value ?? 0) });
  }
  return [...sums.values()].map((c) => ({ ...c, ...named(s, '', c.id, c.value > 0) })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/** The one cause that did most to volume in a direction, across all groups. */
export const topVolumeCause = (s: Session, from: PeriodPoint, to: PeriodPoint, dir: 1 | -1): VolumeCause | undefined => leadCause(companyVolumeCauses(s, from, to), dir);
