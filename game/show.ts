/**
 * What the earnings slides draw (docs/PLAYTEST.md, December 31): the quarter's mood and which slide leads, trend lines, the
 * sales mix, costs by quarter, the products in the news and the main strategy. Every number comes from the same figures as
 * "Where the money goes". The slides are drawn in app/src/screens/Show.tsx.
 */
import { nth, shelfOf, type Glyph, type ProductName } from '../data/products';
import { operatingProfit } from '../engine/bridge';
import { bridgeEnds, pointAt, revenueView } from './bridges';
import { costColumns, costView, type CostLine } from './costs';
import type { DeckData } from './deck';
import { cent, dollars, epsDelta, exact, money, moneyDelta, nearest, pct, pctDelta, quarterShort } from './format';
import { initiativeDef, programOf, quarterCost, type Initiative } from './initiatives';
import { STAGE_QUARTERS } from './kpis';
import { dollarsOf, epsOf } from './ledger';
import { strategyEffect, strategyPath } from './results';
import { pointsSoFar } from './restated';
import type { Session } from './session';
import { planFit, strategyDef, type StrategyId } from './strategy';
import { ownedUnits, unitDef } from './units';
import { ideaOf, isVenture, windDown } from './ventures';
import type { VentureMoment } from './venture-news';
import { volumeParts } from './volume';

export type Mood = 'record' | 'miss' | 'deal' | 'launch' | 'recession' | 'steady';
export type SlideId = 'cover' | 'products' | 'highlights' | 'sales' | 'groups' | 'costs' | 'earnings' | 'strategy' | 'cash' | 'campaign' | 'outlook' | 'deal' | 'small' | `unit:${string}`;
type Tone = 'gain' | 'loss' | 'muted';

export interface ProductCard {
  name: string;
  what: string;
  glyph: Glyph;
  /** Its group, and that group's place in the colors. */
  group: string;
  slot: number;
  kind: 'launch' | 'new' | 'star' | 'flop';
  tag: string;
  value: string;
  label: string;
  line: string;
  /** Its group's sales by quarter, when the number is the group's. */
  sales?: Point[];
  /** A program's steps, and where it got to. */
  steps?: { text: string; state: 'done' | 'failed' | 'never' }[];
}
export interface Point {
  label: string;
  value: number;
  text: string;
}
export interface MixRow {
  id: string;
  name: string;
  slot: number;
  sales: number;
  text: string;
  share: string;
  growth: string;
  tone: Tone;
  /** For the bubbles: organic growth and operating margin, as shown. Missing when there is no year to compare. */
  organic?: number;
  margin: number;
}
export interface StrategyShow {
  id: StrategyId;
  label: string;
  title: string;
  eps: string;
  tone: Tone;
  soFar: string;
  soFarTone: Tone;
  since: string;
  sales: string;
  quarters: Point[];
  built: number;
  aim: number;
  best?: string;
  worst?: string;
}
export interface DeckShow {
  mood: Mood;
  /** The slides in order. */
  order: SlideId[];
  cover: { tag: string; headline: string; note: string; bid?: string };
  products: ProductCard[];
  /** News from a venture that no product card tells: a trial passed, a first profit. */
  news?: VentureMoment[];
  sales: Point[];
  eps: Point[];
  mix: MixRow[];
  total: string;
  /** The company's own growth and margin, for the lines the bubbles are read against. */
  company: { organic: number; margin: number };
  costs: { columns: { label: string; now: boolean; cogs: number; sga: number; rd: number; depreciation: number; operating: number }[]; lines: { id: string; label: string; now: string; share: string; change: string; tone: Tone }[]; title: string };
  strategy?: StrategyShow;
}

const tone = (x: number): Tone => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
/** "Year 2 Q3" shrinks to "Y2 Q3"; the year before you is "Q3" of "Before". */
const label = (q: number) => (q >= 0 ? `Y${Math.floor(q / 4) + 1} ${quarterShort(q % 4)}` : quarterShort(q + 4));

// ------------------------------------------------------------------ products

const PUSHES = ['product', 'productWave', 'platform'];
/** What went wrong, told once it has. */
const FAILED: Record<string, string> = {
  product: 'It failed its field trials. Half the team went back to the core lab.',
  productWave: 'Too many launches for one team: the trials failed, and the labs fell behind.',
  platform: 'The platform never worked outside the lab.',
};
const slotOf = (s: Session, unitId: string) => Math.max(0, s.state.config.units.findIndex((u) => u.id === unitId));

/** The product behind a program: the next of its group's names for product pushes. A company-wide push is told through its biggest group. */
function pushed(s: Session, a: Initiative): { p: ProductName; unitId: string } | null {
  const at = s.records.at(-1)!.point.units;
  const unitId = a.unitId ?? [...ownedUnits(s.state)].filter((u) => shelfOf(s.state.config.ticker, u.id)).sort((x, y) => (at.find((u) => u.id === y.id)?.revenue ?? 0) - (at.find((u) => u.id === x.id)?.revenue ?? 0))[0]?.id;
  const shelf = unitId && shelfOf(s.state.config.ticker, unitId);
  if (!unitId || !shelf) return null;
  const before = s.initiatives.filter((x) => PUSHES.includes(x.defId) && x.unitId === a.unitId && x.start < a.start).length;
  return { p: nth(shelf.push, before), unitId };
}

/** What a program had cost by the quarter it ended, $M, the shutdown of a venture included. */
const spent = (s: Session, a: Initiative) => (isVenture(a.defId) ? windDown(s) : 0) + Array.from({ length: (a.ended ?? s.quarter) - a.start + 1 }, (_, i) => quarterCost({ ...s, quarter: a.start + i }, a, i).opex).reduce((t, x) => t + x, 0);

function steps(a: Initiative): NonNullable<ProductCard['steps']> {
  const ms = programOf(a).milestones;
  const gate = ms.findIndex((m) => m.gate);
  return ms.map((m, i) => ({ text: m.text, state: a.status !== 'failed' || i < gate ? 'done' : i === gate ? 'failed' : 'never' }));
}

/** A group's sales over the last quarters, as far back as it has any. */
const salesOf = (s: Session, unitId: string, n = 8): Point[] => {
  const q = s.records.length - 1;
  return Array.from({ length: n }, (_, i) => q - n + 1 + i).filter((i) => i >= -4).map((i) => ({ i, v: pointAt(s, i).units.find((u) => u.id === unitId)?.revenue ?? 0 })).filter((x) => x.v > 0).map(({ i, v }) => ({ label: label(i), value: nearest(v), text: money(v) }));
};

/** The one to three products worth a slide: what failed, what launched, what the labs brought out, and the best seller of the group growing fastest. */
export function productCards(s: Session): ProductCard[] {
  const q = s.records.length - 1;
  const { from, to } = bridgeEnds(s, 'year');
  const [flops, launches, rest] = [[] as ProductCard[], [] as ProductCard[], [] as ProductCard[]];
  for (const a of s.initiatives) {
    const venture = isVenture(a.defId);
    if (!venture && !PUSHES.includes(a.defId)) continue;
    const mine = venture ? { p: [initiativeDef(a.defId).name, 'a new business', 'spark'] as ProductName, unitId: ideaOf(a.defId).unit.id } : pushed(s, a);
    if (!mine) continue;
    const [name, what, glyph] = mine.p;
    const base = { name, what, glyph, slot: slotOf(s, mine.unitId), group: venture ? 'New venture' : a.defId === 'productWave' ? 'Every group' : unitDef(mine.unitId)!.short };
    const last = s.ledger?.items.find((i) => i.id === a.id)?.effects.at(-1);
    if (a.status === 'failed' && a.ended === q) {
      const eps = last ? cent(epsOf(last)) : 0;
      flops.push({ ...base, kind: 'flop', tag: 'Flop', value: money(spent(s, a)), label: venture ? 'written off, with the shutdown' : 'spent before it was stopped', line: `${FAILED[a.defId] ?? programOf(a).failure}${eps ? ` It cost ${dollars(Math.abs(eps))} a share this quarter.` : ''}`, steps: steps(a) });
    } else if (!venture && a.status === 'done' && a.ended === q) {
      const added = last ? nearest(dollarsOf(last, 'revenue')) : 0;
      const verdict = a.log.find((e) => e.quarter === q && /^Done/.test(e.text))?.text.match(/\((\d+)% of plan\)/)?.[1];
      launches.push({ ...base, kind: 'launch', tag: 'Launched', value: moneyDelta(added), label: 'sales the program added this quarter', line: verdict ? `The launch reached ${verdict}% of what was planned.` : 'On the market this quarter.', steps: steps(a) });
    } else if (venture && a.launch?.quarter === q) {
      const now = to.units.find((u) => u.id === mine.unitId);
      launches.push({ ...base, kind: 'launch', tag: 'Launched', value: now && now.revenue > 0 ? money(now.revenue) : `${s.quarter - a.start} quarters`, label: now && now.revenue > 0 ? 'sales in its first quarter' : 'from first idea to launch', line: a.log.find((e) => e.quarter === q && e.tone === 'good')?.text ?? 'Open for business.' });
    }
  }
  const taken = () => new Set([...flops, ...launches, ...rest].map((c) => c.slot));
  // The labs bring out a product in each group every few quarters: the one whose new products did most for sales.
  if (q > 0 && q % STAGE_QUARTERS === 0) {
    const did = ownedUnits(s.state).flatMap((u) => {
      const [a, b] = [from.units.find((x) => x.id === u.id), to.units.find((x) => x.id === u.id)];
      const shelf = shelfOf(s.state.config.ticker, u.id);
      return a && b && shelf && a.revenue > 0 ? [{ u, shelf, v: nearest(volumeParts(a, b).products ?? 0) }] : [];
    }).sort((a, b) => b.v - a.v)[0];
    if (did && did.v > 0) {
      const [name, what, glyph] = nth(did.shelf.labs, q / STAGE_QUARTERS - 1);
      rest.push({ name, what, glyph, group: did.u.short, slot: slotOf(s, did.u.id), kind: 'new', tag: 'New', sales: salesOf(s, did.u.id), value: moneyDelta(did.v), label: `sales from new ${did.u.short} products, against last year`, line: '' });
    }
  }
  const growth = revenueView(s, 'year').growth;
  // A best seller is worth a slide when its group kept up with the company, or nearly.
  const bar = Math.max(0.02, 0.75 * growth.at(-1)!.organic);
  // A group that bought a company grew more than its own products did.
  const dealt = (id: string) => growth.some((r) => r.id === id && Math.abs(r.total - r.organic) >= 0.0005);
  const best = ownedUnits(s.state)
    .map((u) => ({ u, g: growth.find((r) => r.id === u.id && !r.note)?.organic ?? 0, shelf: shelfOf(s.state.config.ticker, u.id) }))
    .filter((x) => x.shelf && x.g >= bar)
    .sort((a, b) => b.g - a.g);
  for (const x of best) {
    if (flops.length + launches.length + rest.length >= 3) break;
    if (taken().has(slotOf(s, x.u.id))) continue;
    const [name, what, glyph] = x.shelf!.star;
    rest.push({ name, what, glyph, group: x.u.short, slot: slotOf(s, x.u.id), kind: 'star', tag: 'Best seller', sales: salesOf(s, x.u.id), value: pctDelta(x.g), label: `${dealt(x.u.id) ? 'growth before deals' : 'growth'} across ${x.u.short}, its group, against last year`, line: '' });
  }
  return [...flops, ...launches, ...rest].slice(0, 3);
}

// ------------------------------------------------------------------ the quarter's mood

function moodOf(s: Session, cards: ProductCard[]): Mood {
  const q = s.records.length - 1;
  const r = s.records[q]!;
  const eps = cent(r.point.adjustedEps);
  const street = cent(r.consensus);
  const past = pointsSoFar(s).slice(0, -1).map((p) => cent(p.adjustedEps));
  const yearAgo = pointAt(s, q - 4);
  if (cent(eps - street) <= -Math.max(0.02, 0.05 * Math.abs(street))) return 'miss';
  if ((s.state.changes ?? []).some((c) => c.quarter === q && c.kind !== 'split')) return 'deal';
  if (cards.some((c) => c.kind === 'launch')) return 'launch';
  if (eps > Math.max(...past) && eps >= street && r.point.revenue > yearAgo.revenue) return 'record';
  if (r.regime === 'recession') return 'recession';
  return 'steady';
}

/** What leads, by the kind of quarter. Slides with nothing to show drop out. */
const ORDER: Record<Mood, SlideId[]> = {
  record: ['cover', 'highlights', 'sales', 'products', 'groups', 'earnings', 'strategy', 'costs', 'cash', 'campaign', 'outlook'],
  miss: ['cover', 'earnings', 'costs', 'products', 'highlights', 'groups', 'sales', 'strategy', 'cash', 'campaign', 'outlook'],
  deal: ['cover', 'sales', 'highlights', 'products', 'groups', 'cash', 'earnings', 'strategy', 'costs', 'campaign', 'outlook'],
  launch: ['cover', 'products', 'highlights', 'strategy', 'sales', 'groups', 'earnings', 'costs', 'cash', 'campaign', 'outlook'],
  recession: ['cover', 'cash', 'highlights', 'costs', 'sales', 'groups', 'products', 'earnings', 'strategy', 'campaign', 'outlook'],
  steady: ['cover', 'highlights', 'sales', 'groups', 'products', 'costs', 'earnings', 'strategy', 'cash', 'campaign', 'outlook'],
};
/** What gives way first when there would be more slides than the old deck had. The Company tab has all of it. */
const SPARE: Record<Mood, SlideId[]> = {
  record: ['costs', 'cash', 'groups'],
  miss: ['sales', 'cash', 'groups'],
  deal: ['costs', 'groups', 'products'],
  launch: ['cash', 'costs', 'groups'],
  recession: ['groups', 'products', 'strategy'],
  steady: ['cash', 'costs', 'groups'],
};

/** The slides an ordinary quarter needs: what happened, which business did it and why. Halfway and at year-end, how the year is going, and at year-end the cash. The rest are a tap away. */
export function shortDeck(show: Pick<DeckShow, 'mood' | 'order'>, quarter: number): SlideId[] {
  const more: Partial<Record<Mood, SlideId[]>> = { record: ['products'], launch: ['products'], recession: ['cash'], miss: ['costs'] };
  const keep = new Set<SlideId>(['cover', 'groups', 'earnings', ...(quarter % 2 === 1 ? (['outlook'] as const) : []), ...(quarter % 4 === 3 ? (['highlights', 'cash'] as const) : []), 'deal', 'campaign', ...(more[show.mood] ?? []), ...(show.order.includes('earnings') ? [] : (['highlights'] as const))]);
  const short = show.order.filter((id) => keep.has(id) || id.startsWith('unit:'));
  return show.order.length - short.length > 1 ? short : show.order;
}

const TAG: Record<Mood, string> = { record: 'Record quarter', miss: 'Below expectations', deal: 'A changed company', launch: 'Now on the market', recession: 'Holding on in a recession', steady: 'Steady quarter' };

/** "Steady" only when earnings hardly moved and met the Street. */
const steadyTag = (now: number, was: number, street: number) => (now < street ? 'Just below expectations' : was <= 0 ? TAG.steady : now / was >= 1.08 ? 'A good quarter' : now / was <= 0.95 ? 'A slower quarter' : TAG.steady);

const hundredth = (x: number) => Math.round(100 * x) / 100;
function strategyShow(s: Session): StrategyShow | undefined {
  const [e, b] = [strategyEffect(s), s.strategy];
  if (!e || !b) return undefined;
  const fit = planFit(s);
  const path = strategyPath(s).slice(-8);
  const [now, sum] = [cent(e.eps.raw), cent(e.soFar.raw)];
  return {
    id: b.id, label: strategyDef(b.id).label, title: e.title.replace(/^[^:]+: /, ''), eps: epsDelta(now), tone: tone(now), soFar: epsDelta(sum), soFarTone: tone(sum), since: label(b.since), sales: e.sales.text,
    quarters: path.map((p) => ({ label: label(p.quarter), value: cent(p.eps), text: epsDelta(cent(p.eps)) })),
    built: hundredth(Math.max(0, b.built)), aim: hundredth(Math.max(0, b.aim)),
    ...(fit.best ? { best: fit.best.label } : {}), ...(fit.worst && fit.worst.points < -0.02 ? { worst: fit.worst.label } : {}),
  };
}

const COSTS = ['cogs', 'sga', 'rd', 'depreciation', 'operating'] as const;
function costShow(s: Session): DeckShow['costs'] {
  const v = costView(s, 'year')!;
  const line = (id: string) => v.lines.find((l) => l.id === id)!;
  const pts = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${(100 * Math.abs(x)).toFixed(1)}¢`;
  const rows = COSTS.map((id) => {
    const l: CostLine = line(id);
    return { id, label: l.label, now: money(l.now.dollars), share: `${(100 * l.now.share).toFixed(1)}¢`, change: pts(l.change.share), tone: l.tone };
  });
  const op = line('operating');
  const biggest = COSTS.slice(0, 4).map(line).sort((a, b) => Math.abs(b.change.share) - Math.abs(a.change.share)).find((l) => (op.change.share < 0 ? l.change.share > 0 : l.change.share < 0));
  const name = biggest && (/^(SG|R&)/.test(biggest.label) ? biggest.label : biggest.label.toLowerCase());
  const kept = `${(100 * op.now.share).toFixed(1)}¢`;
  const title = op.now.share < 0 ? 'Costs ran ahead of sales' : `Operating profit was ${kept} of every $1 of sales${biggest && Math.abs(op.change.share) >= 0.001 ? `, ${op.change.share > 0 ? 'up' : 'down'} from ${(100 * op.then.share).toFixed(1)}¢ as ${name} took ${op.change.share > 0 ? 'less' : 'more'}` : ''}`;
  return { title, lines: rows, columns: costColumns(s).map((c, i, all) => ({ label: label(c.q), now: i === all.length - 1, ...c.shares })) };
}

/** "We bought Cooper Films for $420M". */
function dealNote(s: Session): string {
  const d = s.deals.filter((x) => x.whole && x.quarter === s.records.length - 1).sort((a, b) => b.price - a.price)[0];
  if (d) return `We bought ${d.whole!.name} for ${money(d.price)}`;
  const c = s.state.changes!.filter((x) => x.quarter === s.records.length - 1 && x.kind !== 'split').sort((a, b) => Math.abs(b.sales) - Math.abs(a.sales))[0]!;
  const name = unitDef(c.unitId)?.name ?? c.name;
  return c.route === 'sell' ? `We sold ${name} for ${money(c.cash)}` : c.route === 'spin' ? `We spun off ${name}` : `We listed part of ${name} for ${money(c.cash)}`;
}

/** A new unit's first two years, when it has a slide to itself whatever its size. */
const NEW_QUARTERS = 8;
/** Groups on the slide that compares them. */
const GROUPED = 4;
/**
 * Which units get a slide of their own, and which share one. New ones always do at first. With four or fewer units each new one keeps
 * its slide; past four, the smallest of the established ones share.
 */
export function soloUnits(s: Session, units: { id: string; sales: number }[]): { solo: string[]; grouped: string[]; small: string[] } {
  const ids = units.map((u) => u.id);
  const q = s.records.length - 1;
  const uc = (id: string) => s.state.config.units.find((u) => u.id === id)!;
  const since = (id: string) => uc(id).launched ?? uc(id).joined?.quarter;
  const fresh = ids.filter((id) => since(id) !== undefined && q - since(id)! < NEW_QUARTERS);
  const added = ids.filter((id) => since(id) !== undefined && !fresh.includes(id));
  const solo = ids.length > 4 ? fresh : [...added, ...fresh];
  const old = ids.filter((id) => !solo.includes(id));
  // More than one slide can hold: the smallest share a second one.
  const bySales = units.filter((u) => old.includes(u.id)).sort((a, b) => b.sales - a.sales).map((u) => u.id);
  const small = bySales.slice(GROUPED);
  const grouped = old.filter((id) => !small.includes(id));
  return small.length === 1 ? { solo: [...small, ...solo], grouped, small: [] } : { solo, grouped, small };
}

export function deckShow(s: Session, d: Omit<DeckData, 'show'>): DeckShow {
  const q = s.records.length - 1;
  const { to } = bridgeEnds(s, 'year');
  const growth = revenueView(s, 'year').growth;
  const products = productCards(s);
  const news = d.news.filter((n) => !products.some((p) => p.name === n.name));
  const mood = moodOf(s, products);
  const strategy = strategyShow(s);
  const { solo, grouped, small } = soloUnits(s, s.records.at(-1)!.point.units.filter((u) => d.units.some((x) => x.id === u.id)).map((u) => ({ id: u.id, sales: u.revenue })));
  const has: Record<string, boolean> = { cover: true, products: products.length + news.length > 0, highlights: true, sales: true, groups: grouped.length > 1, costs: true, earnings: !!d.earnings, strategy: !!strategy, cash: true, campaign: !!d.campaign, outlook: true, deal: !!d.deal, small: small.length > 0 };
  // A deal comes right after the numbers it changed.
  const at = ORDER[mood].indexOf('sales') < ORDER[mood].indexOf('highlights') || mood === 'deal' ? 1 : Math.min(ORDER[mood].indexOf('highlights') + 1, 3);
  let order = [...ORDER[mood].slice(0, at), 'deal' as const, ...ORDER[mood].slice(at)].filter((id) => has[id]).flatMap((id): SlideId[] => (id === 'groups' ? [...solo.map((u): SlideId => `unit:${u}`), id, ...(has.small ? ['small' as const] : [])] : [id]));
  if (!has.groups) order.splice(Math.max(2, order.indexOf('sales') + 1), 0, ...[...solo, ...grouped].map((u): SlideId => `unit:${u}`));
  // Never longer than the deck was: one slide a group, five or six others, and one for news or a campaign.
  const most = 5 + (d.earnings ? 1 : 0) + d.units.length + (d.news.length ? 1 : 0) + (d.campaign ? 1 : 0) + (d.deal ? 1 : 0);
  for (const id of SPARE[mood]) if (order.length > most) order = order.filter((x) => x !== id);
  const points = Array.from({ length: Math.min(8, q + 5) }, (_, i) => q - Math.min(8, q + 5) + 1 + i);
  const trend = (f: (p: ReturnType<typeof pointAt>) => number, text: (x: number) => string) => points.map((i) => ({ label: label(i), value: Math.round(100 * f(pointAt(s, i))) / 100, text: text(f(pointAt(s, i))) }));
  const launch = products.find((p) => p.kind === 'launch');
  const mix = to.units.filter((u) => u.revenue > 0).map((u): MixRow => {
    const g = growth.find((r) => r.id === u.id);
    return { id: u.id, name: unitDef(u.id)!.short, slot: slotOf(s, u.id), sales: nearest(u.revenue), text: exact(u.revenue), share: pct(u.revenue / to.revenue), growth: !g || g.note ? (g?.note ?? 'New') : pctDelta(g.total), tone: !g || g.note ? 'muted' : tone(Math.round(1000 * g.total)), ...(g && !g.note ? { organic: Math.round(1000 * g.organic) / 1000 } : {}), margin: Math.round((1000 * u.ebit) / u.revenue) / 1000 };
  });
  return {
    mood,
    order,
    cover: {
      tag: mood === 'steady' ? steadyTag(cent(to.adjustedEps), cent(pointAt(s, q - 4).adjustedEps), cent(s.records[q]!.consensus)) : TAG[mood],
      headline: mood === 'launch' && launch ? `${launch.name} is on the market` : d.cover.headline,
      note: mood === 'launch' && launch ? d.cover.headline : mood === 'record' ? `The highest EPS in the ${q + 5} quarters on our books` : mood === 'deal' ? dealNote(s) : '',
      ...(d.campaign?.offer ? { bid: `${d.campaign.who} offers ${d.campaign.offer.find((o) => o.bid)!.text} a share` } : {}),
    },
    products,
    ...(news.length ? { news } : {}),
    sales: trend((p) => p.revenue, money),
    eps: trend((p) => cent(p.adjustedEps), dollars),
    mix,
    total: money(to.revenue),
    company: { organic: Math.round(1000 * growth.at(-1)!.organic) / 1000, margin: Math.round((1000 * operatingProfit(to)) / to.revenue) / 1000 },
    costs: costShow(s),
    ...(strategy ? { strategy } : {}),
  };
}
