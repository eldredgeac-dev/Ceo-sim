/**
 * The quarter's results as slides (docs/PLAYTEST.md, "earnings slides"). What each slide says, with numbers rounded so that what
 * you read adds up. The slides are drawn in app/src/screens/Deck.tsx.
 */
import { operatingProfit } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { bridgeEnds, epsView, revenueView, roundToSum } from './bridges';
import { dollars, epsDelta, money, moneyDelta, pct, pctDelta, ptsDelta, quarterShort } from './format';
import { grossCauses, marginCauses, type MarginCause } from './margins';
import { lastYear, marketDef, type MarketId } from './markets';
import type { Session } from './session';
import { unitDef } from './units';
import { KIND_LABEL, leadCause, topVolumeCause, volumeCauses, type VolumeCause } from './volume';

export type Tone = 'gain' | 'loss' | 'muted';
const toneOf = (text: string, x: number): Tone => (!/[1-9]/.test(text) ? 'muted' : x > 0 ? 'gain' : 'loss');
const whole = (x: number) => (Math.round(100 * x) ? pctDelta(x, 0) : '0%');
const cents = (x: number) => Math.round(100 * x) / 100;
const margin = (p: PeriodPoint) => operatingProfit(p) / p.revenue;
/** A cause in the middle of a sentence: programs and people keep their capital. */
const inSentence = (c: VolumeCause) => (c.kind === 'program' || c.kind === 'leader' ? c.label : c.label[0]!.toLowerCase() + c.label.slice(1));

export interface Slide {
  id: string;
  title: string;
}

/** The part of the change that did most in its direction, by its real name. */
function epsCause(s: Session, up: boolean): string {
  const e = bridgeEnds(s, 'year');
  const dir = up ? 1 : -1;
  const top = [...epsView(s, 'year').rows].sort((a, b) => dir * (b.value - a.value))[0];
  if (!top || top.value * dir <= 0) return '';
  if (top.id === 'volume') {
    const c = topVolumeCause(s, e.from, e.to, dir);
    return c ? inSentence(c) : up ? 'more volume' : 'less volume';
  }
  if (top.id === 'grossMargin') {
    const c = grossCauses(e.from, e.to).filter((x) => x.dollars * dir > 0)[0];
    return c?.text ?? (up ? 'cheaper production' : 'dearer production');
  }
  const words: Record<string, [string, string]> = {
    price: ['higher prices', 'lower prices'],
    acquisitions: ['the businesses you bought', 'the business you left'],
    sga: ['lower selling and overhead costs', 'higher selling and overhead costs'],
    rd: ['lower R&D spending', 'heavier R&D spending'],
    interest: ['a smaller interest bill', 'a bigger interest bill'],
    tax: ['a lower tax rate', 'a higher tax rate'],
    shares: ['fewer shares after buybacks', 'more shares outstanding'],
    oneTime: ['fewer one-off costs', 'one-off costs'],
  };
  return words[top.id]![up ? 0 : 1];
}

export interface Cover {
  year: number;
  quarter: string;
  headline: string;
  eps: string;
  street: string;
}
export function coverSlide(s: Session): Cover {
  const q = s.records.length - 1;
  const r = s.records[q]!;
  const v = epsView(s, 'year');
  const change = cents(v.to - v.from);
  const beat = cents(cents(r.point.adjustedEps) - cents(r.consensus));
  const cause = change ? epsCause(s, change > 0) : '';
  const size = v.from >= 0.1 ? pctDelta(Math.abs(change / v.from), 0).slice(1) : dollars(Math.abs(change));
  return {
    year: Math.floor(q / 4) + 1,
    quarter: ['First', 'Second', 'Third', 'Fourth'][q % 4]!,
    headline: change ? `Earnings ${change > 0 ? 'rose' : 'fell'} ${size}${cause ? `, ${change > 0 ? 'led' : 'driven'} by ${cause}` : ''}` : 'Earnings held level with last year',
    eps: dollars(v.to),
    street: beat === 0 ? 'Right on the Street’s estimate' : `${dollars(Math.abs(beat))} ${beat > 0 ? 'above' : 'below'} the Street’s estimate`,
  };
}

export interface Metric {
  id: string;
  label: string;
  now: string;
  change: string;
  tone: Tone;
  /** What it is compared with. */
  than: string;
}
export interface GuideTrack {
  guide: string;
  soFar: string;
  /** Each quarter of the year so far, as a share of the guide. */
  quarters: { label: string; eps: string; share: number }[];
  /** Whether the rest of the year is likely to get there. Empty when `text` says how the year ended. */
  verdict: string;
  text: string;
  tone: Tone;
}
export interface Highlights {
  title: string;
  metrics: Metric[];
  guide: GuideTrack | null;
  trend: { label: string; year: string; value: number; text: string; now: boolean }[];
}

function guideTrack(s: Session): GuideTrack | null {
  if (!s.guide) return null;
  const q = s.records.length - 1;
  const from = q - (q % 4);
  const year = s.records.slice(from).map((r) => r.point.adjustedEps);
  const guide = cents(s.guide.eps);
  const done = cents(year.reduce((a, x) => a + x, 0));
  const shown = roundToSum(year, done, 0.01);
  const left = 4 - year.length;
  const need = cents(guide - done);
  // The same quarters a year ago say how much of a year is usually still to come.
  const yearAgo = (is: number[]) => is.reduce((a, i) => a + (i - 4 >= 0 ? s.records[i - 4]!.point : s.before.at(i - 4)!).adjustedEps, 0);
  const before = yearAgo(Array.from({ length: left }, (_, i) => q + 1 + i));
  const lastSoFar = yearAgo(year.map((_, i) => from + i));
  // Last year's remaining quarters, grown as much as this year has grown so far.
  const grown = lastSoFar > 0 ? done / lastSoFar : 1;
  const likely = before * grown;
  const ahead = `You need ${dollars(need)} in ${left === 1 ? 'the last quarter' : `the last ${left} quarters`}. Last year ${left === 1 ? 'it' : 'they'} earned ${dollars(before)}.`;
  const [verdict, text, tone]: [string, string, Tone] =
    left === 0
      ? ['', need > 0 ? `You missed your full-year guide by ${dollars(need)}.` : need < 0 ? `You beat your full-year guide by ${dollars(-need)}.` : 'You landed right on your full-year guide.', need > 0 ? 'loss' : 'gain']
      : need <= 0
        ? ['Already there.', `${left} quarter${left > 1 ? 's' : ''} still to go.`, 'gain']
        : need <= likely ? ['On track.', ahead, 'gain'] : ['Behind.', ahead, 'loss'];
  return { guide: dollars(guide), soFar: dollars(done), quarters: shown.map((x, i) => ({ label: quarterShort(i), eps: dollars(x), share: Math.max(0, x) / Math.max(guide, done, 0.01) })), verdict, text, tone };
}

export function highlightsSlide(s: Session): Highlights {
  const q = s.records.length - 1;
  const { from, to } = bridgeEnds(s, 'year');
  const all = revenueView(s, 'year').growth.at(-1)!;
  const [k, then] = [s.kpis[q]!, s.kpis[q - 4]];
  const eps = cents(cents(to.adjustedEps) - cents(from.adjustedEps));
  // The change between the two margins as shown.
  const op = Math.round(1000 * margin(to)) / 1000 - Math.round(1000 * margin(from)) / 1000;
  const m = (id: string, label: string, now: string, x: number, change: string, than: string): Metric => ({ id, label, now, change, tone: toneOf(change, x), than });
  const cash = then ? Math.round(k.fcf) - Math.round(then.fcf) : 0;
  const was = q >= 4 ? '' : ' before you';
  const metrics = [
    m('sales', 'Sales', money(to.revenue), all.total, pctDelta(all.total), `from ${money(from.revenue)}${was}`),
    m('organic', 'Organic growth', pctDelta(all.organic), all.organic, '', `${pctDelta(all.volume)} volume, ${pctDelta(all.price)} price`),
    m('margin', 'Adj. operating margin', pct(margin(to), 1), op, ptsDelta(op), `from ${pct(margin(from), 1)}${was}`),
    m('eps', 'Adjusted EPS', dollars(to.adjustedEps), eps, epsDelta(eps), `from ${dollars(from.adjustedEps)}${was}`),
    m('cash', 'Free cash flow', money(k.fcf), cash, then ? moneyDelta(cash) : '', then ? `from ${money(then.fcf)}` : 'your first year: nothing to compare'),
  ];
  const up = metrics[0]!.tone === 'gain';
  const marginText = Math.abs(op) < 0.0005 ? 'margin held' : `margin ${op > 0 ? 'widened' : 'slipped'} ${ptsDelta(Math.abs(op)).slice(1)}`;
  const title = metrics[0]!.tone === 'muted' ? `Sales were flat, and ${marginText}` : `Sales ${up ? 'grew' : 'fell'} ${pctDelta(Math.abs(all.total)).slice(1)}${up === op > 0 || Math.abs(op) < 0.0005 ? ' and' : ', but'} ${marginText}`;
  const trend = Array.from({ length: 5 }, (_, i) => q - 4 + i).map((i) => {
    const p = i >= 0 ? s.records[i]!.point : s.before.at(i)!;
    return { label: quarterShort(i + 4), year: i >= 0 ? `Year ${Math.floor(i / 4) + 1}` : 'Before', value: p.adjustedEps, text: dollars(p.adjustedEps), now: i === q };
  });
  return { title, metrics, guide: guideTrack(s), trend };
}

export interface CauseRow {
  id: string;
  label: string;
  kind: string;
  value: number;
  text: string;
  note?: string;
}
export interface UnitSlide {
  id: string;
  name: string;
  title: string;
  metrics: Metric[];
  /** What drove volume, the biggest first; `rest` holds the small ones. All of them add up to `volume`. */
  causes: CauseRow[];
  rest: CauseRow[];
  restValue: number;
  volume: number;
  /** Volume, price and deals, and the change in sales they add up to, $M. */
  bridge: { label: string; value: number }[];
  change: number;
  /** Why the margin moved, in points: the biggest causes, then the rest in one line. They add up to `total`. */
  margin: { text: string; total: number; causes: { text: string; note?: string; value: number }[]; more: number; rest: number } | null;
  /** Where the group sells: its share of sales by end market, and how much each whole market grew in a year. */
  markets: { id: string; name: string; share: string; growth: string; tone: Tone }[];
}
const SHOWN = 3;
const MARGIN_SHOWN = 3;

/** "The question: what you chose" on two lines. */
const titled = (t: string) => {
  const [what, chose] = t.split(/: (.*)/s) as [string, string?];
  return { text: what, ...(chose ? { note: `You chose: ${chose}` } : {}) };
};

function marginNote(all: MarginCause[], op: number, unit: string, boss?: string): UnitSlide['margin'] {
  const shown = roundToSum(all.map((c) => c.points), op, 0.001);
  const rows = all.map((c, i) => ({ ...(c.id === 'by:posture' && boss ? { text: `How ${boss} runs it` } : titled(c.text[0]!.toUpperCase() + c.text.slice(1).replace(`: ${unit}`, ''))), value: shown[i]! })).filter((r) => Math.abs(r.value) > 1e-6);
  const causes = rows.length <= MARGIN_SHOWN + 1 ? rows : rows.slice(0, MARGIN_SHOWN);
  const rest = rows.slice(causes.length);
  return { text: Math.abs(op) < 0.0005 ? 'Margin held' : `Margin ${op > 0 ? 'rose' : 'fell'} ${ptsDelta(Math.abs(op)).slice(1)}`, total: op, causes, more: rest.length, rest: rest.reduce((a, r) => a + r.value, 0) };
}

export function unitSlide(s: Session, id: string): UnitSlide | null {
  const q = s.records.length - 1;
  const { from, to } = bridgeEnds(s, 'year');
  const [a, b] = [from.units.find((u) => u.id === id), to.units.find((u) => u.id === id)];
  if (!a || !b || a.revenue <= 0 || b.revenue <= 0) return null;
  const view = revenueView(s, 'year');
  const row = view.table.find((r) => r.id === id)!;
  const growth = view.growth.find((r) => r.id === id)!;
  const all = volumeCauses(s, a, b);
  const shown = roundToSum(all.map((c) => c.value), row.volume, 1);
  const rows: CauseRow[] = all.map((c, i) => ({ id: c.id, label: titled(c.label).text, kind: KIND_LABEL[c.kind], value: shown[i]!, text: moneyDelta(shown[i]!), ...(c.note ? { note: c.note } : titled(c.label).note ? { note: titled(c.label).note } : {}) })).filter((r) => r.value !== 0);
  const causes = rows.length <= SHOWN + 1 ? rows : rows.slice(0, SHOWN);
  const rest = rows.slice(causes.length);
  const m = (u: typeof a) => u.ebit / u.revenue;
  const op = Math.round(1000 * m(b)) / 1000 - Math.round(1000 * m(a)) / 1000;
  const def = unitDef(id)!;
  const metric = (mid: string, label: string, now: string, x: number, change: string, than: string): Metric => ({ id: mid, label, now, change, tone: toneOf(change || now, x), than });
  const dir = growth.organic >= 0 ? 1 : -1;
  const lead = leadCause(all, dir);
  const byPrice = Math.abs(row.price) > Math.abs(row.volume) && row.price * dir > 0;
  const why = byPrice ? (dir > 0 ? 'higher prices' : 'lower prices') : lead ? inSentence(lead) : '';
  const why2 = marginCauses(a, b);
  const boss = s.team.presidents?.[id];
  return {
    id,
    name: def.name,
    title: Math.abs(growth.organic) < 0.0005 ? 'Sales held level' : `${row.acquisitions ? 'Organic sales' : 'Sales'} ${dir > 0 ? 'grew' : 'fell'} ${pctDelta(Math.abs(growth.organic)).slice(1)}${why ? `, ${dir > 0 ? 'led' : 'hurt'} by ${why}` : ''}`,
    metrics: [
      metric('sales', 'Sales', money(b.revenue), growth.total, pctDelta(growth.total), 'vs last year'),
      metric('organic', 'Organic growth', pctDelta(growth.organic), growth.organic, '', 'volume and price'),
      metric('margin', 'Operating margin', pct(m(b), 1), op, ptsDelta(op), 'vs last year'),
    ],
    causes,
    rest,
    restValue: rest.reduce((x, r) => x + r.value, 0),
    volume: row.volume,
    bridge: [{ label: 'Volume', value: row.volume }, { label: 'Price', value: row.price }, ...(row.acquisitions ? [{ label: 'Deals', value: row.acquisitions }] : [])],
    change: row.total,
    margin: why2?.length ? marginNote(why2, op, def.short, boss?.name) : null,
    markets: Object.entries(s.markets.mix[id] ?? {})
      .sort((x, y) => y[1] - x[1])
      .slice(0, 6)
      .map(([m, share]) => {
        const grew = lastYear(s, m as MarketId) ?? 0;
        return { id: m, name: marketDef(m as MarketId).name, share: pct(share), growth: whole(grew), tone: toneOf(whole(grew), grew) };
      }),
  };
}
