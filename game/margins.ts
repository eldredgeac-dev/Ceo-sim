/**
 * Why a group's margin moved (design doc §3b). Every change in a margin is booked under its cause as it happens, so a big
 * move can be explained in dollars by what really did it: a program, a card, a price, cost inflation, rivals. The
 * booking only explains; the numbers never depend on it.
 */
import { businesses, type Whose } from './whose';
import type { Decisions, PeriodPoint, UnitPoint, VolumeKey } from '../engine/types';
import { money, moneyUnit } from './format';
import { unitShort } from './events';

const VOLUME_KEYS: VolumeKey[] = ['volume', 'tempVolume', 'shareLoss', 'trend'];

/** Play one source of effects, and book what it does to margins and volume under `cause`. */
export function booked(d: Decisions, cause: string, play: () => void): void {
  const now = () => Object.fromEntries(Object.entries(d.extras?.units ?? {}).map(([id, x]) => [id, [x.margin ?? 0, x.marginGain ?? 0] as const]));
  const before = now();
  const volumes = () => Object.fromEntries(Object.entries(d.extras?.units ?? {}).map(([id, x]) => [id, VOLUME_KEYS.map((k) => x[k] ?? 0)]));
  const had = volumes();
  play();
  for (const [id, xs] of Object.entries(volumes()))
    xs.forEach((v, i) => {
      const moved = v - (had[id]?.[i] ?? 0);
      if (Math.abs(moved) < 1e-12) return;
      const by = ((d.extras!.units![id]!.volumeBy ??= {})[cause] ??= {});
      by[VOLUME_KEYS[i]!] = (by[VOLUME_KEYS[i]!] ?? 0) + moved;
    });
  for (const [id, [margin, gain]] of Object.entries(now())) {
    const [drift, lasting] = [margin - (before[id]?.[0] ?? 0), gain - (before[id]?.[1] ?? 0)];
    if (Math.abs(drift) < 1e-12 && Math.abs(lasting) < 1e-12) continue;
    const by = (d.extras!.units![id]!.marginBy ??= {});
    by[cause] = [(by[cause]?.[0] ?? 0) + drift, (by[cause]?.[1] ?? 0) + lasting];
  }
}

/** The causes with no name of their own, for the better and for the worse. */
const CAUSES: Record<string, [string, string]> = {
  price: ['higher prices', 'lower prices'],
  materials: ['cheaper raw materials and energy', 'dearer raw materials and energy'],
  health: ['a healthier organization', 'a worn-down organization'],
  capacity: ['plants with room again', 'plants running past their capacity'],
  people: ['better morale and skills', 'weaker morale and skills'],
  rd: ['less R&D spending', 'more R&D spending'],
  overhead: ['lower overhead', 'higher overhead'],
  scale: ['fixed costs spread over more sales', 'fixed costs spread over fewer sales'],
  salesForce: ['a smaller sales force', 'a bigger sales force'],
  plant: ['lighter depreciation', 'heavier depreciation'],
  base: ['a richer business', 'a poorer business'],
  'by:rivals': ['less pressure from rivals', 'pressure from rivals'],
  'by:posture': ['how the groups are run (postures and presidents)', 'how the groups are run (postures and presidents)'],
  'by:deals': ['the businesses you bought', 'the businesses you bought'],
  'by:strategy': ['a plan that fits your main strategy', 'your main strategy: poor fit, or a bad market for it'],
  'by:upkeep': ['modern plants', 'aging plants'],
};

export interface MarginCause {
  id: string;
  text: string;
  /** Points of margin, as a share of sales. */
  points: number;
  /** What it does to this quarter's profit, $M. */
  dollars: number;
}

/** What it says when the last CEO did it, or both of you. */
const causeText = (id: string, up: boolean, whose: Whose, strategy: boolean): string | undefined =>
  id === 'by:deals' && whose !== 'you' ? businesses(whose) : id === 'by:strategy' && !strategy ? 'the last CEO’s main strategy' : CAUSES[id]?.[up ? 0 : 1];

/** Why a group's margin went from one quarter to another, the biggest first. They add up to the change. Null when either was not booked. */
export function marginCauses(from: UnitPoint, to: UnitPoint, whose: Whose = 'you', strategy = true): MarginCause[] | null {
  if (!from.parts || !to.parts) return null;
  return [...new Set([...Object.keys(from.parts), ...Object.keys(to.parts)])]
    .map((id) => {
      const points = (to.parts![id] ?? 0) - (from.parts![id] ?? 0);
      const text = causeText(id, points >= 0, whose, strategy) ?? id.replace(/^by:/, '');
      return { id, text, points, dollars: points * to.revenue };
    })
    .filter((x) => Math.abs(x.points) > 1e-9)
    .sort((a, b) => Math.abs(b.dollars) - Math.abs(a.dollars));
}

/** The word joiner keeps a minus on the same line as its number. */
const signed = (x: number) => `${x < 0 ? '−\u2060' : '+'}${money(Math.abs(x))}`;
/** The main causes in a phrase with their dollars: those that did it, then the biggest one that pulled the other way. */
export function causesText(causes: MarginCause[], total: number): string {
  // One that reads as $0M explains nothing.
  const real = causes.filter((c) => Math.abs(c.dollars) >= moneyUnit() / 2);
  const [did, against] = [real.filter((c) => c.dollars * total > 0), real.filter((c) => c.dollars * total < 0)];
  const shown: MarginCause[] = [];
  let sum = 0;
  for (const c of did) {
    if (shown.length === 3 || (shown.length && Math.abs(c.dollars) < 0.15 * Math.abs(total))) break;
    shown.push(c);
    sum += c.dollars;
    if (Math.abs(sum) > 0.9 * Math.abs(total)) break;
  }
  const list = shown.map((c) => `${c.text} (${signed(c.dollars)})`).join(', ');
  const back = against[0] && Math.abs(against[0].dollars) >= 0.2 * Math.abs(total) ? ` The other way: ${against[0].text} (${signed(against[0].dollars)}).` : '';
  return list ? `${list}.${back}` : '';
}

/** Costs of making things: the parts of a margin above the gross profit line. */
const ABOVE = (id: string) => !['price', 'rd', 'overhead', 'scale', 'salesForce', 'plant'].includes(id);
/** What moved the company's gross margin besides price, in dollars: each cause across the groups, and which groups the sales came from. */
export function grossCauses(from: PeriodPoint, to: PeriodPoint, whose: Whose = 'you', strategy = true): MarginCause[] {
  const sums = new Map<string, MarginCause>();
  const put = (id: string, text: string, dollars: number) => {
    const c = sums.get(id) ?? { id, text, points: 0, dollars: 0 };
    sums.set(id, { ...c, dollars: c.dollars + dollars, points: c.points + dollars / to.revenue, text });
  };
  const gm = (p: PeriodPoint) => (p.revenue - p.cogs) / p.revenue;
  for (const u of to.units) {
    const a = from.units.find((x) => x.id === u.id);
    if (!a || a.revenue <= 0 || u.revenue <= 0) continue;
    for (const c of marginCauses(a, u, whose, strategy) ?? []) {
      if (!ABOVE(c.id)) continue;
      const known = c.id in CAUSES;
      put(c.id, known ? causeText(c.id, ((sums.get(c.id)?.dollars ?? 0) + c.dollars) >= 0, whose, strategy)! : c.text.includes(unitShort(u.id)) ? c.text : `${c.text}, in ${unitShort(u.id)}`, c.dollars);
    }
    if (a.gross !== undefined) put('mix', '', (u.revenue / to.revenue - a.revenue / from.revenue) * to.revenue * (a.gross / a.revenue - gm(from)));
  }
  const mix = sums.get('mix');
  if (mix) mix.text = mix.dollars >= 0 ? 'more of your sales from richer groups' : 'more of your sales from thinner groups';
  const wear = (from.depreciation / from.revenue - to.depreciation / to.revenue) * to.revenue;
  put('plant', CAUSES.plant![wear >= 0 ? 0 : 1], wear);
  return [...sums.values()].filter((c) => Math.abs(c.dollars) >= moneyUnit() / 2).sort((a, b) => Math.abs(b.dollars) - Math.abs(a.dollars));
}
