/**
 * The one big customer of a small company (build 4C, design doc §4.4). Its contract comes up once a year, in the third quarter.
 * Every outcome arrives as news. What moves the odds is what you already decide: money for the unit, who runs it, and its health.
 */
import { clamp } from '../engine/metrics';
import { craft } from './skills';
import { uniformOf } from './execs';
import { shock, type Fx, type Note } from './fx';
import type { Posture } from './bu';
import type { Session } from './session';
import { shortOf } from './units';

export interface Customer {
  name: string;
  unitId: string;
  /** What it buys from you, $M a year. */
  sales: number;
}
export const BUYERS: Record<string, string[]> = {
  industrial: ['Corrigan Trucks', 'Oakline Homes', 'Dellmere Shipyards'],
  electronics: ['Tessaro Motors', 'Bluefin Phones', 'Merrow Appliances'],
  consumer: ['Hatch & Hearth', 'Pennymart', 'Goodwin Stores'],
};
const yearly = (s: Pick<Session, 'state'>, id: string) => 4 * (s.state.units.find((u) => u.id === id && !u.gone)?.quarterlyRevenue ?? 0);
const DUE = 2;
export const isRenewal = (q: number) => q % 4 === DUE;
export const nextRenewal = (q: number) => q + 1 + ((DUE - (q + 1) % 4 + 4) % 4);
/** Its share of its unit's sales, and of the company's. */
export const ofUnit = (s: Session, c: Customer) => clamp(c.sales / Math.max(1, yearly(s, c.unitId)), 0, 0.9);
export const ofCompany = (s: Session, c: Customer) => clamp(c.sales / Math.max(1, s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0)), 0, 0.9);
/** Under this share of the company, losing it is an ordinary bad day. */
export const MATTERS = 0.06;

/** Odds it signs again on today's terms. */
export function renewalOdds(s: Session, c: Customer, posture: Posture | undefined = s.book[c.unitId]?.posture): number {
  const p = s.team.presidents?.[c.unitId];
  const health = s.state.units.find((u) => u.id === c.unitId)?.health ?? 1;
  return clamp(0.74 + (posture === 'invest' ? 0.12 : posture === 'harvest' ? -0.2 : posture === 'fix' ? -0.04 : 0) + (p && !s.neutralTeam ? 0.004 * (craft(p) - 60) : 0) + 0.8 * (health - 1), 0.25, 0.95);
}

/** What a year's contract does, at this share of the unit: volume moved over the coming year, and margin for good. */
const MORE = 0.18;
const CHEAPER = 0.05;
const GONE = 0.6;

/** The book after the quarter just played: it grows with its unit, and a business you fold in changes nothing for it. */
export function followed(s: Session): Customer | undefined {
  const c = s.customer;
  if (!c) return undefined;
  const last = s.records.at(-1);
  const now = last?.point.units.find((u) => u.id === c.unitId)?.revenue ?? 0;
  const before = s.records.at(-2)?.point.units.find((u) => u.id === c.unitId)?.revenue ?? s.before.at(-1)?.units.find((u) => u.id === c.unitId)?.revenue ?? now;
  if (!now || !before) return undefined;
  const k = now / before;
  return { ...c, sales: k > 1.06 || k < 0.8 ? c.sales : c.sales * k };
}

/** The contract decided this quarter, as news, and what is left of the business. `s` is the quarter now opening. */
export function renewed(s: Session): { customer?: Customer; notes: Note[] } {
  const c = s.customer;
  if (!c || !isRenewal(s.quarter) || ofCompany(s, c) < MATTERS) return { ...(c ? { customer: c } : {}), notes: [] };
  const roll = uniformOf(`${s.seed}|customer|${s.quarter}`);
  const odds = renewalOdds(s, c);
  const share = ofUnit(s, c);
  const note = (kind: string, tone: Note['tone'], text: string, data: number): Note => ({ kind, quarter: s.quarter, text, tone, fired: true, unitId: c.unitId, data, cause: { quarter: 0, title: `One big customer: ${c.name}`, choice: shortOf(c.unitId) } });
  if (roll < 0.35 * odds) return { customer: { ...c, sales: c.sales * (1 + MORE) }, notes: [note('custMore', 'good', `${c.name} signed again, and wants more. ${shortOf(c.unitId)} sells more over the coming year.`, MORE * share)] };
  if (roll < odds) return { customer: c, notes: [note('custKept', 'neutral', `${c.name} signed again for a year, on the same terms.`, 0)] };
  if (roll < odds + 0.62 * (1 - odds)) return { customer: c, notes: [note('custCheaper', 'bad', `${c.name} signed again, but only at a lower price. You had no good way to say no.`, CHEAPER * share)] };
  return { customer: { ...c, sales: c.sales * (1 - GONE) }, notes: [note('custGone', 'bad', `${c.name} is moving most of its orders to a rival. ${shortOf(c.unitId)} loses them over the coming year.`, GONE * share)] };
}

export function applyCustomer(fx: Fx, n: Note): void {
  if (!n.unitId || !n.data) return;
  if (n.kind === 'custMore') shock(fx, n.unitId, 'shareLoss', -n.data);
  if (n.kind === 'custGone') shock(fx, n.unitId, 'shareLoss', n.data);
  if (n.kind === 'custCheaper') shock(fx, n.unitId, 'marginGain', -n.data);
}
