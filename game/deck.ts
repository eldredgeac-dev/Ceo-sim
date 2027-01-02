/**
 * The quarter's results as slides (docs/PLAYTEST.md, "earnings slides"). What each slide says, with numbers rounded so that what
 * you read adds up. The slides are drawn in app/src/screens/Deck.tsx.
 */
import { businesses } from './whose';
import { showFor } from './size';
import { operatingProfit, type EpsBarId } from '../engine/bridge';
import type { PeriodPoint } from '../engine/types';
import { sourcesAndUses, type FlowId } from './allocation';
import { GOAL_LABEL, goalRows, goalText } from './board';
import { changeParts, choiceRows, pathOf, type ChoiceKind, type ChoiceRow } from './choices';
import { countText, growthSplit, lastBuyback, type GrowthSplit } from './shares';
import { bridgeEnds, earnsInterest, epsView, revenueView, roundToSum } from './bridges';
import { capitalize, cent, centUnit, dollars, epsDelta, exact, exactDelta, gapText, halfCent, money, moneyDelta, moneyUnit, multiple, nearest, pct, pctDelta, ptsDelta, quarterShort, quarterTag, showsTenths } from './format';
import { grossCauses, marginCauses, type MarginCause } from './margins';
import { lastYear, marketDef, type MarketId } from './markets';
import { dollarsOf, epsOf, partOf, PARTS, type Effect } from './ledger';
import { shortNameOf, type CampCard } from './campaign';
import { askText } from './campaigncards';
import { marginGap, stockGap } from './exposure';
import { strategyEffect } from './results';
import { dealSlide, type DealSlide } from './dealslide';
import { versus } from '../engine/street';
import { kpisSoFar, pointAt, reportedLine } from './restated';
import type { Session } from './session';
import { deckShow, type DeckShow } from './show';
import { ownedUnits, unitDef } from './units';
import { ventureMoments, type VentureMoment } from './venture-news';
import { KIND_LABEL, companyVolumeCauses, leadCause, volumeCauses, type VolumeCause } from './volume';

export type Tone = 'gain' | 'loss' | 'muted';
const toneOf = (text: string, x: number): Tone => (!/[1-9]/.test(text) ? 'muted' : x > 0 ? 'gain' : 'loss');
const whole = (x: number) => (Math.round(100 * x) ? pctDelta(x, 0) : '0%');
const margin = (p: PeriodPoint) => operatingProfit(p) / p.revenue;
/** A decision's "question: answer" in the middle of a sentence: your call on it, by name. */
const sentenceCause = (t: string) => (/: /.test(t) ? `your call on “${t.split(': ')[0]!.replace(/\?$/, '')}”` : t);
/** A cause in the middle of a sentence: programs and people keep their capital. */
const inSentence = (c: VolumeCause) => (/: /.test(c.label) ? sentenceCause(c.label) : c.kind === 'program' || c.kind === 'leader' ? c.label : c.label[0]!.toLowerCase() + c.label.slice(1));

/** The part of the change that did most in its direction, by its real name. */
function epsCause(s: Session, up: boolean): string {
  const causes = epsCauses(s, up);
  const top = causes[0]?.text;
  if (!top) return '';
  // The same story as before: name something else that is in it, or say how long it has run.
  const run = [causes.map((c) => c.text)];
  for (let n = s.records.length - 1; n > 0; n--) {
    const was = { ...s, records: s.records.slice(0, n) };
    const v = epsView(was, 'year');
    const theirs = cent(v.to - v.from) * (up ? 1 : -1) > 0 ? epsCauses(was, up).map((c) => c.text) : [];
    if (theirs[0] !== top) break;
    run.unshift(theirs);
  }
  // What the cover added each quarter of the run, so it never adds the same thing twice in a row.
  let other: string | undefined;
  run.forEach((texts, i) => (other = i ? texts.slice(1).find((t) => t !== other) : undefined));
  const lead = up ? 'led by' : 'driven by';
  if (other) return `${lead} ${top} and ${other}`;
  return run.length === 1 ? `${lead} ${top}` : run.length === 2 ? `still ${lead} ${top}` : `${lead} ${top} for the ${ordinal(run.length)} quarter running`;
}
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** The parts of the change that did most in its direction, by their real names: the biggest, and others that count for something. */
function epsCauses(s: Session, up: boolean): { text: string; value: number }[] {
  const dir = up ? 1 : -1;
  const rows = [...epsView(s, 'year').net].filter((r) => r.value * dir > 0).sort((a, b) => dir * (b.value - a.value));
  return rows.slice(0, 3).filter((r) => Math.abs(r.value) >= 0.15 * Math.abs(rows[0]!.value)).map((r) => ({ text: rowCause(s, r, up), value: r.value }));
}

function rowCause(s: Session, top: { id: string }, up: boolean): string {
  const e = bridgeEnds(s, 'year');
  const dir = up ? 1 : -1;
  if (top.id === 'volume') {
    let causes = companyVolumeCauses(s, e.from, e.to);
    if (!up) {
      // Customers lost to a price rise that earned more than they were worth aren't why earnings fell.
      const rows = epsView(s, 'year').rows;
      const [volume, price] = ['volume', 'price'].map((id) => rows.find((r) => r.id === id)?.value ?? 0) as [number, number];
      const net = causes.reduce((a, c) => a + c.value, 0);
      causes = causes.filter((c) => c.id !== 'price' || c.value >= 0 || net >= 0 || price < volume * (c.value / net));
    }
    const c = leadCause(causes, dir);
    return c ? inSentence(c) : up ? 'more volume' : 'less volume';
  }
  if (top.id === 'grossMargin') {
    const c = grossCauses(e.from, e.to, e.whose, e.strategy).filter((x) => x.dollars * dir > 0)[0];
    return c ? sentenceCause(c.text) : (up ? 'cheaper production' : 'dearer production');
  }
  const words: Record<string, [string, string]> = {
    price: ['higher prices', 'lower prices'],
    acquisitions: [businesses(e.whose), e.whose === 'you' ? 'the business you left' : businesses(e.whose, 'left')],
    sga: ['lower selling and overhead costs', 'higher selling and overhead costs'],
    rd: ['lower R&D spending', 'heavier R&D spending'],
    interest: earnsInterest(e.from.interest) || earnsInterest(e.to.interest) ? ['more interest income', 'less interest income'] : ['a smaller interest bill', 'a bigger interest bill'],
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
  const change = cent(v.to - v.from);
  const beat = cent(cent(r.point.adjustedEps) - cent(r.consensus));
  const side = versus(r.point.adjustedEps, r.consensus);
  const cause = change ? epsCause(s, change > 0) : '';
  // Below zero, "earnings fell 171%" says nothing: say what was lost.
  const share = (x: number) => dollars(Math.abs(x));
  const loss = v.to < 0 ? (v.from >= 0 ? `Lost ${share(v.to)} a share, against a profit of ${share(v.from)} a year ago` : change ? `The loss ${change > 0 ? 'narrowed' : 'widened'} to ${share(v.to)} a share` : 'The loss held level with last year') : v.from < 0 ? `Back in profit at ${share(v.to)} a share` : '';
  const size = v.from >= 0.1 ? pctDelta(Math.abs(change / v.from), 0).slice(1) : dollars(Math.abs(change));
  return {
    year: Math.floor(q / 4) + 1,
    quarter: ['First', 'Second', 'Third', 'Fourth'][q % 4]!,
    headline: loss || change ? `${loss || `Earnings ${change > 0 ? 'rose' : 'fell'} ${size}`}${cause ? `, ${cause}` : ''}` : 'Earnings held level with last year',
    eps: dollars(v.to),
    street: side === 0 ? 'Right on the Street’s estimate' : `${capitalize(gapText(beat))} ${side > 0 ? 'above' : 'below'} the Street’s estimate`,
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
  /** The year is over, so `soFar` is the whole of it. */
  done: boolean;
  /** The year so far, as a share of the guide. */
  share: number;
  /** Where the year would be by now if it goes like last year, as a share of the guide. */
  pace?: number;
  /** Each quarter of the year so far, as a share of the guide. A losing quarter has none. */
  quarters: { label: string; eps: string; share: number; lost: boolean }[];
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
  /** What was reported, when a deal makes it differ from the like-for-like numbers. */
  reported?: string;
}

function guideTrack(s: Session): GuideTrack | null {
  if (!s.guide) return null;
  const q = s.records.length - 1;
  const from = q - (q % 4);
  const year = s.records.slice(from).map((r) => r.point.adjustedEps);
  const guide = cent(s.guide.eps);
  const done = cent(year.reduce((a, x) => a + x, 0));
  const shown = roundToSum(year, done, centUnit());
  const left = 4 - year.length;
  const need = cent(guide - done);
  const end = versus(year.reduce((a, x) => a + x, 0), s.guide.eps);
  // The same quarters a year ago say how much of a year is usually still to come.
  const yearAgo = (is: number[]) => is.reduce((a, i) => a + pointAt(s, i - 4).adjustedEps, 0);
  const before = yearAgo(Array.from({ length: left }, (_, i) => q + 1 + i));
  const lastSoFar = yearAgo(year.map((_, i) => from + i));
  // Last year's remaining quarters, grown as much as this year has grown so far.
  const grown = lastSoFar > 0 ? done / lastSoFar : 1;
  const likely = before * grown;
  const ahead = `You need ${dollars(need)} in ${left === 1 ? 'the last quarter' : `the last ${left} quarters`}. ${likely > 0 && lastSoFar > 0 ? `At this year’s pace you’d earn another ${dollars(likely)}` : `Last year ${left === 1 ? 'it' : 'they'} earned ${dollars(before)}`}.`;
  const [verdict, text, tone]: [string, string, Tone] =
    left === 0
      ? ['', end < 0 ? `You missed your full-year guide by ${gapText(need)}.` : end > 0 ? `You beat your full-year guide by ${gapText(need)}.` : 'You landed right on your full-year guide.', end < 0 ? 'loss' : 'gain']
      : need <= 0
        ? ['Already there.', `${left} quarter${left > 1 ? 's' : ''} still to go.`, 'gain']
        : need <= cent(likely) ? ['On track.', ahead, 'gain'] : ['Behind.', ahead, 'loss'];
  const pace = left && lastSoFar > 0 && before > 0 ? lastSoFar / (lastSoFar + before) : undefined;
  return { ...(pace !== undefined ? { pace } : {}), guide: dollars(guide), soFar: dollars(done), done: left === 0, share: Math.max(0, done) / Math.max(guide, done, 0.01), quarters: shown.map((x, i) => ({ label: quarterShort(i), eps: dollars(x), share: Math.max(0, x) / Math.max(guide, done, 0.01), lost: x <= -halfCent() })), verdict, text, tone };
}

export function highlightsSlide(s: Session): Highlights {
  const q = s.records.length - 1;
  const { from, to } = bridgeEnds(s, 'year');
  const all = revenueView(s, 'year').growth.at(-1)!;
  const [k, then] = [s.kpis[q]!, kpisSoFar(s)[q - 4]];
  const eps = cent(cent(to.adjustedEps) - cent(from.adjustedEps));
  // The change between the two margins as shown.
  const op = Math.round(1000 * margin(to)) / 1000 - Math.round(1000 * margin(from)) / 1000;
  const m = (id: string, label: string, now: string, x: number, change: string, than: string): Metric => ({ id, label, now, change, tone: toneOf(change, x), than });
  const cash = then ? nearest(nearest(k.fcf) - nearest(then.fcf)) : 0;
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
    const p = pointAt(s, i);
    return { label: quarterShort(i + 4), year: i >= 0 ? `Year ${Math.floor(i / 4) + 1}` : 'Before', value: p.adjustedEps, text: dollars(p.adjustedEps), now: i === q };
  });
  const reported = reportedLine(s, q - 4);
  return { title, metrics, guide: guideTrack(s), trend, ...(reported ? { reported } : {}) };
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
  /** What the rest is, by its biggest name (missing in older decks). */
  restLabel?: string;
  volume: number;
  /** Volume, price and deals, and the change in sales they add up to, $M. */
  bridge: { label: string; value: number }[];
  change: number;
  /** Why the margin moved, in points: the biggest causes, then the rest in one line. They add up to `total`. */
  margin: { text: string; total: number; causes: { text: string; note?: string; value: number }[]; more: number; rest: number; restLabel?: string } | null;
  /** Where the group sells: its share of sales by end market, and how much each whole market grew in a year. */
  markets: { id: string; name: string; share: string; growth: string; tone: Tone }[];
}
const SHOWN = 3;
const MARGIN_SHOWN = 3;

/** "Better morale and 4 smaller causes": the biggest by name, never only a count. */
const andMore = (first: string, n: number, what = 'cause') => (n > 1 ? `${n} smaller ${what}s, led by ${first}` : first);
/** How many of a list to name: at least `n`, and more until what is left is smaller than the last one named. */
function enough(values: number[], n: number, most = n + 7): number {
  if (values.length <= n + 1) return values.length;
  let k = n;
  while (k < Math.min(most, values.length) && Math.abs(values.slice(k).reduce((a, x) => a + x, 0)) > Math.abs(values[k - 1]!)) k++;
  return k;
}

/** "The question: what you chose" on two lines. */
const titled = (t: string) => {
  const [what, chose] = t.split(/: (.*)/s) as [string, string?];
  return { text: what, ...(chose ? { note: `You chose: ${chose}` } : {}) };
};

function marginNote(all: MarginCause[], op: number, unit: string, boss?: string): UnitSlide['margin'] {
  const shown = roundToSum(all.map((c) => c.points), op, 0.001);
  const rows = all.map((c, i) => ({ ...(c.id === 'by:posture' && boss ? { text: `How ${boss} runs it` } : titled(c.text[0]!.toUpperCase() + c.text.slice(1).replace(`: ${unit}`, ''))), value: shown[i]! })).filter((r) => Math.abs(r.value) > 1e-6);
  const causes = rows.slice(0, enough(rows.map((r) => r.value), MARGIN_SHOWN));
  const rest = rows.slice(causes.length);
  return { text: Math.abs(op) < 0.0005 ? 'Margin held' : `Margin ${op > 0 ? 'rose' : 'fell'} ${ptsDelta(Math.abs(op)).slice(1)}`, total: op, causes, more: rest.length, rest: rest.reduce((a, r) => a + r.value, 0), ...(rest.length ? { restLabel: andMore(rest[0]!.text, rest.length) } : {}) };
}

export function unitSlide(s: Session, id: string): UnitSlide | null {
  const q = s.records.length - 1;
  const { from, to, whose, strategy } = bridgeEnds(s, 'year');
  const [a, b] = [from.units.find((u) => u.id === id), to.units.find((u) => u.id === id)];
  if (!a || !b || a.revenue <= 0 || b.revenue <= 0) return null;
  const view = revenueView(s, 'year');
  const row = view.table.find((r) => r.id === id)!;
  const growth = view.growth.find((r) => r.id === id)!;
  const all = volumeCauses(s, a, b);
  const shown = roundToSum(all.map((c) => c.value), row.volume, moneyUnit());
  const rows: CauseRow[] = all.map((c, i) => ({ id: c.id, label: titled(c.label).text, kind: KIND_LABEL[c.kind], value: shown[i]!, text: exactDelta(shown[i]!), ...(c.note ? { note: c.note } : titled(c.label).note ? { note: titled(c.label).note } : {}) })).filter((r) => r.value !== 0);
  const causes = rows.slice(0, enough(rows.map((r) => r.value), SHOWN));
  const rest = rows.slice(causes.length);
  const m = (u: typeof a) => u.ebit / u.revenue;
  const op = Math.round(1000 * m(b)) / 1000 - Math.round(1000 * m(a)) / 1000;
  const def = unitDef(id)!;
  const metric = (mid: string, label: string, now: string, x: number, change: string, than: string): Metric => ({ id: mid, label, now, change, tone: toneOf(change || now, x), than });
  const dir = growth.organic >= 0 ? 1 : -1;
  const lead = leadCause(all, dir);
  const byPrice = Math.abs(row.price) > Math.abs(row.volume) && row.price * dir > 0;
  const why = byPrice ? (dir > 0 ? 'higher prices' : 'lower prices') : lead ? inSentence(lead) : '';
  const why2 = marginCauses(a, b, whose, strategy);
  const boss = s.team.presidents?.[id];
  return {
    id,
    name: def.name,
    title: Math.abs(growth.organic) < 0.0005 ? 'Sales held level' : `${row.acquisitions ? 'Organic sales' : 'Sales'} ${dir > 0 ? 'grew' : 'fell'} ${pctDelta(Math.abs(growth.organic)).slice(1)}${why ? `, ${dir > 0 ? 'led' : 'hurt'} by ${why}` : ''}`,
    metrics: [
      metric('sales', 'Sales', money(b.revenue), growth.total, pctDelta(growth.total), 'vs last year'),
      metric('organic', 'Organic growth', pctDelta(growth.organic), growth.organic, '', 'volume and price'),
      metric('margin', 'Operating margin', pct(m(b), 1), op, ptsDelta(op), 'before corporate costs'),
    ],
    causes,
    rest,
    restValue: rest.reduce((x, r) => x + r.value, 0),
    ...(rest.length ? { restLabel: andMore(cap(rest[0]!.label), rest.length) } : {}),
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

// ------------------------------------------------------------------ the sales bridge

export interface Bar {
  id: string;
  label: string;
  value: number;
  text: string;
  /** What was behind it, by name and with its size. */
  notes: { text: string; value: string; tone: Tone }[];
}
export interface SalesSlide {
  title: string;
  from: { value: number; text: string };
  to: { value: number; text: string };
  bars: Bar[];
  /** Growth by group, as rates that add up across: volume + price + deals = total. */
  groups: { id: string; name: string; cells: { text: string; tone: Tone }[]; total: { text: string; tone: Tone } }[];
  deals: boolean;
  reported?: string;
}

const note = (text: string, x: number) => ({ text, value: exactDelta(x), tone: toneOf(exactDelta(x), x) });
/** The biggest few, and one line for the rest, so that they add up to the bar. */
function notesTo(total: number, all: { text: string; x: number }[], rest: (n: number) => string, max = 3): Bar['notes'] {
  const top = all.slice(0, max).map((n) => ({ ...n, x: nearest(n.x) })).filter((n) => n.x);
  const left = nearest(total - top.reduce((a, n) => a + n.x, 0));
  return [...top.map((n) => note(n.text, n.x)), ...(left && top.length ? [note(rest(all.length - top.length), left)] : [])];
}
const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

export function salesSlide(s: Session): SalesSlide {
  const q = s.records.length - 1;
  const { from, to, whose } = bridgeEnds(s, 'year');
  const v = revenueView(s, 'year');
  const sum = (k: 'volume' | 'price' | 'acquisitions') => nearest(v.table.reduce((a, r) => a + r[k], 0));
  const [volume, price, deals] = [sum('volume'), sum('price'), sum('acquisitions')];
  const opened = v.table.filter((r) => (from.units.find((u) => u.id === r.id)?.revenue ?? 0) <= 0 && r.volume > 0);
  const volumeNotes = notesTo(volume, [...opened.map((r) => ({ text: `${unitDef(r.id)!.name} opened`, x: r.volume })), ...companyVolumeCauses(s, from, to).map((c) => ({ text: titled(c.label).text, x: c.value }))], () => 'Everything smaller');
  // Your price choices, where they moved a price; otherwise what each group's prices did.
  const calls = s.ledger ? changeParts(s, q - 4, q).filter((p) => p.kind === 'choice').map((p) => ({ text: p.label.replace('?: ', ': '), x: dollarsOf(p.effect, 'priceRevenue') })).filter((p) => Math.abs(p.x) >= moneyUnit()).sort((a, b) => Math.abs(b.x) - Math.abs(a.x)) : [];
  const byGroup = v.table.filter((r) => r.price).sort((a, b) => Math.abs(b.price) - Math.abs(a.price)).map((r) => ({ text: `${unitDef(r.id)!.name} prices`, x: r.price }));
  const priceNotes = !price ? [] : notesTo(price, calls.length ? calls : byGroup, () => 'Smaller price moves');
  const names = (id: string) => s.deals.filter((d) => d.unitId === id && d.quarter > q - 4 && d.quarter <= q).map((d) => d.whole?.name).filter(Boolean).join(' and ');
  const dealNotes = v.table.filter((r) => r.acquisitions).map((r) => note(r.acquisitions > 0 ? `${names(r.id) || 'Bolt-on deals'}, bought for ${unitDef(r.id)!.short}` : `${unitDef(r.id)!.name}, which ${whose === 'you' ? 'you' : whose === 'them' ? 'the last CEO' : 'the company'} left`, r.acquisitions));
  const all = v.growth.at(-1)!;
  const parts = [{ x: volume, up: 'higher volume', down: 'lower volume' }, { x: price, up: 'higher prices', down: 'lower prices' }, { x: deals, up: businesses(whose), down: whose === 'you' ? 'the business you left' : businesses(whose, 'left') }];
  const change = nearest(volume + price + deals);
  const dir = change >= 0 ? 1 : -1;
  const lead = [...parts].sort((a, b) => dir * (b.x - a.x))[0]!;
  const against = parts.filter((p) => p.x * dir < 0).sort((a, b) => dir * (a.x - b.x))[0];
  const word = (p: (typeof parts)[number]) => (p.x > 0 ? p.up : p.down);
  const title = change === 0 ? 'Sales held level with last year' : `${cap(word(lead))} ${dir > 0 ? 'added' : 'cost'} ${exact(Math.abs(lead.x))}${against ? `, and ${word(against)} ${dir > 0 ? 'took back' : 'made up'} ${exact(Math.abs(against.x))}` : ''}`;
  const bar = (id: string, label: string, value: number, notes: Bar['notes']): Bar => ({ id, label, value, text: exactDelta(value), notes });
  const rate = (x: number) => ({ text: pctDelta(x), tone: toneOf(pctDelta(x), x) });
  return {
    title,
    from: { value: nearest(from.revenue), text: exact(from.revenue) },
    to: { value: nearest(to.revenue), text: exact(to.revenue) },
    bars: [bar('volume', 'Volume', volume, volumeNotes), bar('price', 'Price', price, priceNotes), ...(deals || v.deals ? [bar('deals', 'Deals', deals, dealNotes)] : [])],
    groups: v.growth.filter((r) => r.id !== all.id || r === all).map((r) => ({
      id: r.id,
      name: r === all ? 'Company' : r.label,
      cells: r.note ? [] : [rate(r.volume), rate(r.price), ...(v.deals ? [rate(r.deals)] : [])],
      total: r.note ? { text: r.note, tone: 'muted' as Tone } : rate(r.total),
    })),
    deals: v.deals,
    ...(reportedLine(s, q - 4) ? { reported: reportedLine(s, q - 4)! } : {}),
  };
}

// ------------------------------------------------------------------ margin and EPS, by choice

export interface EarnRow {
  id: string;
  kind: ChoiceKind;
  /** "Your call", "The CTO's call", or what it was if nobody chose it. */
  tag: string;
  label: string;
  note?: string;
  /** $ a share, and points of operating margin. */
  eps: number;
  margin: number;
  inside?: EarnRow[];
}
export interface EarningsSlide {
  title: string;
  eps: [from: number, to: number];
  margin: [from: number, to: number];
  rows: EarnRow[];
  /** What the fit with your main strategy added or cost this quarter (missing without one, and in older saves). */
  fit?: { title: string; text: string; eps: number; sales: string; good: boolean; flat?: boolean };
  /** EPS growth in two parts: profit, and the share count (missing in older decks). */
  growth?: GrowthSplit;
}
const EARN_SHOWN = 4;
const OVERLAP = 'Where your choices overlap';
/** The parts of EPS, as the overlap line says them. */
const PART_WORDS: Record<EpsBarId, string> = { volume: 'sales volume', acquisitions: 'profit from businesses bought or left', price: 'pricing', grossMargin: 'the cost of making things', sga: 'overhead', rd: 'R&D spending', interest: 'interest', tax: 'tax', shares: 'the share count', oneTime: 'one-off costs' };

/** Adjusted EPS and operating margin against last year, split by what you chose and what you didn't. Both columns add up. */
export function earningsSlide(s: Session): EarningsSlide | null {
  if (!s.ledger) return null;
  const q = s.records.length - 1;
  const { from, to } = bridgeEnds(s, 'year');
  const eps: [number, number] = [cent(from.adjustedEps), cent(to.adjustedEps)];
  const m: [number, number] = [Math.round(1000 * margin(from)) / 1000, Math.round(1000 * margin(to)) / 1000];
  const cut = (n: number) => choiceRows(changeParts(s, q - 4, q), cent(eps[1] - eps[0]), centUnit(), 1, n);
  // Name more of them until the small ones together are smaller than the smallest one named.
  const tooBig = (rs: ChoiceRow[]) => Math.abs(rs.find((r) => r.kind === 'smaller')?.value ?? 0) > Math.min(...rs.filter((r) => r.kind === 'choice').map((r) => Math.abs(r.value)));
  let rows = cut(EARN_SHOWN);
  for (let n = EARN_SHOWN + 1; n <= EARN_SHOWN + 1 && tooBig(rows); n++) rows = cut(n);
  // A part's margin points: the profit it added, less what its sales would have earned at last year's margin.
  const pts = (e: Effect) => (dollarsOf(e, 'operatingProfit') - margin(from) * dollarsOf(e, 'revenue')) / to.revenue;
  // Overlap too small for a bar of its own still has a margin: it goes with the smaller choices, or the market.
  const all = changeParts(s, q - 4, q);
  const missing = all.filter((p) => p.kind === 'overlap' && !rows.some((r) => r.kind === 'overlap')).reduce((a, p) => a + pts(p.effect), 0);
  const home = rows.findIndex((r) => r.kind === 'smaller');
  const raw = rows.map((r, i) => pts(r.effect) + (i === home ? missing : 0));
  const shown = roundToSum(raw, m[1] - m[0], 0.001);
  const named = (r: { id: string; label: string }): { text: string; note?: string } => {
    const item = s.ledger!.items.find((i) => i.id === r.id);
    const raw = r.label.replace('?: ', ': ');
    const [head, tail] = raw.split(/: (.*)/s) as [string, string?];
    // "Plant automation: Industrial" is where it runs, and "Consumer: Fix posture" how a group is run: neither is a pick between options.
    return item?.kind === 'initiative' && tail ? { text: `${head} in ${tail}` } : item?.kind === 'bu' && tail ? { text: `${head} on “${tail.replace(' posture', '')}”` } : titled(raw);
  };
  // Where the overlap is biggest, and the two or three choices that move that part of EPS the most. The ledger doesn't
  // measure pairs of choices, so this says what they both change, not how much of the overlap is theirs.
  const overlapNote = (value: number): string => {
    const sum = value > 0 ? 'Together they did more than each would alone.' : value < 0 ? 'Together they did less: the same gain counts only once.' : '';
    const o = all.find((p) => p.kind === 'overlap')!.effect;
    const dir = Math.sign(value || epsOf(o));
    const part = [...PARTS].sort((a, b) => dir * (partOf(o, b) - partOf(o, a)))[0]!;
    const size = (p: { effect: Effect }) => Math.abs(partOf(p.effect, part));
    const by = all.filter((p) => p.kind === 'choice').sort((a, b) => size(b) - size(a));
    const top = by.slice(0, 3).filter((p, i) => size(p) > 1e-6 && size(p) >= (i < 2 ? 0.1 : 0.5) * size(by[0]!));
    if (top.length < 2) return sum;
    const text = top.map((p) => named(p).text);
    const names = top.map((p, i) => `${/“/.test(text[i]!) ? text[i] : `“${text[i]}”`}${text.filter((x) => x === text[i]).length > 1 ? ` (${quarterTag(p.quarter ?? 0)})` : ''}`);
    return `${sum ? `${sum} ` : ''}Biggest in ${PART_WORDS[part]}, moved most by ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`;
  };
  const row = (r: ChoiceRow, mg: number): EarnRow => {
    const t = named(r);
    const base = { id: r.id, kind: r.kind, eps: r.value, margin: mg };
    if (r.kind === 'choice') return { ...base, tag: r.by ? `${r.by}’s call` : 'Your call', label: t.text, ...(t.note ? { note: r.by ? t.note.replace('You chose: ', 'Chose: ') : t.note } : {}) };
    if (r.kind === 'market') return { ...base, tag: 'Not you', label: 'Your markets and the economy' };
    if (r.kind === 'luck') return { ...base, tag: 'Not you', label: 'Luck in orders and costs' };
    if (r.kind === 'overlap') return { ...base, tag: 'Your calls', label: OVERLAP, note: overlapNote(r.value) };
    const inside = r.inside ?? [];
    const im = roundToSum([...inside.map((x) => pts(x.effect)), missing], mg, 0.001);
    const seen = inside.map((x, i) => row(x, im[i]!)).filter((x) => x.eps || Math.abs(x.margin) > 1e-6);
    return { ...base, tag: 'Your calls', label: seen.length ? andMore(seen[0]!.label, seen.length, 'choice') : cap(r.label), inside: [...seen, ...(im.at(-1) ? [{ id: 'overlap', kind: 'overlap' as const, tag: 'Your calls', label: OVERLAP, note: overlapNote(0), eps: 0, margin: im.at(-1)! }] : [])] };
  };
  let out = rows.map((r, i) => row(r, shown[i]!));
  // A small overlap goes with the smaller choices. Only one as big as a choice gets a line.
  const [over, small] = [out.find((r) => r.kind === 'overlap'), out.find((r) => r.kind === 'smaller')];
  if (over && small?.inside && Math.abs(over.eps) < Math.max(...out.filter((r) => r.kind === 'choice').map((r) => Math.abs(r.eps)))) {
    out = out.filter((r) => r !== over).map((r) => (r === small ? { ...r, eps: cent(r.eps + over.eps), margin: r.margin + over.margin, inside: [...r.inside!.filter((x) => x.id !== 'overlap'), { ...over, margin: over.margin + (r.inside!.find((x) => x.id === 'overlap')?.margin ?? 0) }] } : r));
  }
  // "Led by Cut overhead" under a line that already says "Cut overhead" is a different one.
  const twin = out.find((r) => r.kind === 'smaller' && out.some((x) => x !== r && r.label.endsWith(`led by ${x.label}`)));
  if (twin) out = out.map((r) => (r === twin ? { ...r, label: r.label.replace('led by ', 'led by another ') } : r));
  // The same choice made twice is told apart by when.
  const twice = (r: EarnRow) => r.kind === 'choice' && out.filter((x) => x.label === r.label).length > 1;
  out = out.map((r) => (twice(r) ? { ...r, label: `${r.label}, ${quarterTag(s.ledger!.items.find((i) => i.id === r.id)?.quarter ?? 0)}` } : r));
  const yours = cent(out.filter((r) => ['choice', 'smaller', 'overlap'].includes(r.kind)).reduce((a, r) => a + r.eps, 0));
  const rest = cent(eps[1] - eps[0] - yours);
  const side = (x: number, up: string, down: string) => `${x > 0 ? up : down} ${dollars(Math.abs(x))}`;
  const title = yours === 0 ? (rest === 0 ? 'EPS held level, and your choices evened out' : `Your choices evened out; the market and luck ${side(rest, 'added', 'took')} a share`) : `Your choices ${side(yours, 'added', 'cost')} a share${rest === 0 ? '; the market and luck evened out' : yours > 0 === rest > 0 ? `; the market and luck ${side(rest, 'added', 'took')} more` : `, and the market and luck ${side(rest, 'added', 'took')}`}`;
  const order = [...out.filter((r) => r.kind === 'choice'), ...out.filter((r) => r.kind === 'smaller' || r.kind === 'overlap'), ...out.filter((r) => r.kind === 'market' || r.kind === 'luck')];
  const f = strategyEffect(s);
  return { title, eps, margin: m, rows: order, growth: growthSplit(s), ...(f ? { fit: { title: f.title, text: f.text, eps: f.eps.raw, sales: f.sales.text, good: f.good, ...(f.eps.tone === 'muted' || !f.eps.tone ? { flat: true } : {}) } } : {}) };
}

// ------------------------------------------------------------------ cash

export interface CashRow {
  id: FlowId;
  label: string;
  value: number;
  text: string;
  note?: string;
  /** What the money did, in a few figures (buybacks: shares retired, price paid, EPS added). */
  facts?: { id: string; label: string; text: string; tone?: Tone }[];
}
export interface CashSlide {
  title: string;
  metrics: Metric[];
  /** Where it came from and where it went. Both add up to `total`. */
  sources: CashRow[];
  uses: CashRow[];
  total: string;
}
const USED: Partial<Record<FlowId, string>> = { capex: 'plants and equipment', dividends: 'dividends', buybacks: 'buybacks', repaid: 'paying down debt', deals: 'buying companies', toCash: 'the bank' };

export function cashSlide(s: Session): CashSlide {
  const q = s.records.length - 1;
  const r = s.records[q]!;
  const { sources, uses } = sourcesAndUses([r]);
  const total = nearest(sources.reduce((a, x) => a + x.v, 0));
  const bought = s.deals.filter((d) => d.quarter === q).map((d) => d.whole?.name).filter(Boolean).join(' and ');
  const notes: Partial<Record<FlowId, string>> = {
    capex: `${pct(-r.cashFlow.capex / r.income.revenue, 1)} of sales`,
    dividends: `${dollars(r.dividendPerShare)} a share`,
    deals: bought || 'Bolt-on deals',
    toCash: `You now hold ${money(r.balance.cash)}`,
    fromCash: `You now hold ${money(r.balance.cash)}`,
  };
  const back = lastBuyback(s);
  const facts: CashRow['facts'] = back
    ? [
        { id: 'retired', label: 'Retired', text: `${countText(back.bought, r.sharesOutstanding)} shares` },
        { id: 'paid', label: 'Price paid', text: `${dollars(back.price)} each` },
        { id: 'eps', label: back.gain.net < 0 ? 'Takes from EPS' : 'Adds to EPS', text: cent(back.gain.net) ? `${epsDelta(back.gain.net)} a year` : 'Under a cent', tone: cent(back.gain.net) ? toneOf('1', back.gain.net) : 'muted' },
      ]
    : undefined;
  const rows = (xs: typeof uses): CashRow[] => {
    const shown = roundToSum(xs.map((x) => x.v), total, moneyUnit());
    return xs.map((x, i) => ({ id: x.id, label: x.id === 'capex' ? 'Plants and equipment' : x.id === 'toCash' ? 'Kept in the bank' : x.id === 'fromCash' ? 'Taken from the bank' : x.label, value: shown[i]!, text: exact(shown[i]!), ...(notes[x.id] ? { note: notes[x.id] } : {}), ...(x.id === 'buybacks' && facts ? { facts } : {}) }));
  };
  const came = rows([...sources].sort((a, b) => b.v - a.v));
  const out = rows([...uses].sort((a, b) => b.v - a.v));
  const top = out[0];
  const [k, then] = [s.kpis[q]!, kpisSoFar(s)[q - 4]];
  const d = then ? nearest(nearest(k.fcf) - nearest(then.fcf)) : 0;
  const lev = r.netDebtToEbitda;
  const [prev, debt] = [s.records[q - 1], r.balance.debt - r.balance.cash];
  const moved = prev ? Number(lev.toFixed(1)) - Number(prev.netDebtToEbitda.toFixed(1)) : 0;
  const m = (id: string, label: string, now: string, change: string, tone: Tone, than: string): Metric => ({ id, label, now, change, tone, than });
  const ops = r.cashFlow.cashFromOperations;
  return {
    title: `${ops >= 0 ? `The business brought in ${came.find((r) => r.id === 'operations')?.text ?? money(ops)}` : `The business used ${money(-ops)}`}${top ? `. ${2 * top.value > total ? 'Most' : 'The biggest share'} of the cash went to ${USED[top.id] ?? top.label.toLowerCase()}` : ''}`,
    metrics: [
      m('fcf', 'Free cash flow', money(k.fcf), then ? moneyDelta(d) : '', toneOf(moneyDelta(d), d), r.income.gainTax ? 'before tax on the sale' : then ? 'vs last year' : 'after plants'),
      m('debt', debt < 0 ? 'Net cash' : 'Net debt', money(Math.abs(debt)), '', 'muted', debt < 0 ? 'cash less debt' : 'debt less cash'),
      m('leverage', 'Debt / EBITDA', debt < 0 ? 'None' : multiple(lev), debt >= 0 && Math.abs(moved) > 0.04 ? `${moved > 0 ? '+' : '−'}${Math.abs(moved).toFixed(1)}` : '', toneOf(moved.toFixed(1), debt < 0 ? 0 : -moved), debt < 0 ? 'more cash than debt' : Math.abs(moved) > 0.04 ? 'vs last quarter' : 'same as last quarter'),
    ],
    sources: came,
    uses: out,
    total: exact(total),
  };
}

// ------------------------------------------------------------------ the year: guidance and the board's goals

export interface OutlookSlide {
  title: string;
  guide: GuideTrack | null;
  goals: { id: string; label: string; now: string; bar: string; aim: string; read: 'ahead' | 'on' | 'short' | 'behind'; focus: boolean; eased: boolean; boosted: boolean }[];
  /** The year is over, so `now` is the whole of it. */
  done: boolean;
}

export function outlookSlide(s: Session): OutlookSlide {
  const guide = guideTrack(s);
  const done = s.quarter % 4 === 0;
  const goals = goalRows(s).map((r) => {
    const [now, bar] = [goalText(r.goal.id, r.now), goalText(r.goal.id, r.bar)];
    // The board lets a near miss go. The slide still says it is one.
    const read: 'ahead' | 'on' | 'short' | 'behind' = r.read === 'on' && r.gap < 0 && now !== bar ? 'short' : r.read;
    return { id: r.goal.id, label: GOAL_LABEL[r.goal.id], now, bar, aim: goalText(r.goal.id, r.goal.aim), read, focus: !!r.goal.focus, eased: !!r.eased, boosted: !!r.boosted };
  });
  const close = goals.some((g) => g.read === 'short');
  const behind = goals.filter((g) => g.read === 'behind');
  const board = !goals.length ? '' : !behind.length ? (done ? `You met ${close ? 'or came close to ' : ''}every goal the board set` : `You are ${close ? 'on or close to pace on' : 'keeping up with'} every board goal`) : behind.length === 1 ? `You ${done ? 'fell short' : 'are behind'} on one board goal: ${behind[0]!.label.toLowerCase().replace('eps', 'EPS')}` : `You ${done ? 'fell short' : 'are behind'} on ${behind.length === goals.length ? (goals.length === 2 ? 'both' : `all ${goals.length}`) : `${behind.length} of ${goals.length}`} board goals`;
  return { title: board || guide?.text || 'The year so far', guide, goals, done };
}

// ------------------------------------------------------------------ the whole deck, as saved

export interface DeckData {
  /** The activist or bid at the door this quarter, if there is one. */
  campaign?: CampaignSlide;
  /** What was bought or left lately, and what its cash did. */
  deal?: DealSlide;
  company: { name: string; ticker: string };
  /** Its amounts are to a tenth of a million: a small company's slides. */
  tenths?: boolean;
  /** Its shares after this many splits for one (splits.ts). */
  split?: number;
  /** 0-based quarter in that job. */
  quarter: number;
  cover: Cover;
  highlights: Highlights;
  sales: SalesSlide;
  earnings: EarningsSlide | null;
  units: UnitSlide[];
  news: VentureMoment[];
  cash: CashSlide;
  outlook: OutlookSlide;
  /** What the livelier slides draw (show.ts). Missing in decks from before them, which keep the look they had. */
  show?: DeckShow;
}

/** The slides for the quarter just reported. */
/** Where an activist or a bid stands, while there is one: a page your holders would look for. */
export interface CampaignSlide {
  who: string;
  title: string;
  side: 'activist' | 'bid';
  /** The case for each side, a line each. */
  theirs: string[];
  ours: string[];
  /** What happens next, or how it ended. */
  next: string;
  vote?: { forYou: string; against: string; share: number };
  /** A bid against what a share was worth without it, for the bars. */
  offer?: { label: string; value: number; text: string; bid: boolean }[];
}
export function campaignSlide(s: Session): CampaignSlide | null {
  const e = s.campNews?.quarter === s.quarter - 1 ? s.campNews : undefined;
  const card = s.cards.find((c) => c.camp)?.camp;
  const c = s.camp ?? card;
  if (!e || !(c || e)) return null;
  const who = shortNameOf(e.who);
  const o = s.camp?.offer ?? card?.offer;
  const a = s.camp?.ask ?? card?.ask;
  const [gap, m] = [stockGap(s), marginGap(s)];
  const r = s.records.at(-1)!;
  const points = Math.round(100 * Math.abs(gap));
  const ours = [
    ...(points && gap > 0 ? [`Our holders’ return is ${points} point${points === 1 ? '' : 's'} a year ahead of our rivals’`] : []),
    ...(m.gap > 0.0005 ? [`Our margin is ${pct(m.you, 1)}. Our rivals’ is ${pct(m.them, 1)}`] : []),
    ...(r.surprise > 0.005 ? ['We beat the Street’s estimate this quarter'] : []),
    ...(s.camp?.pledge ? [`We promised: ${s.camp.pledge.text.charAt(0).toLowerCase() + s.camp.pledge.text.slice(1)}`] : []),
  ].slice(0, 3);
  const theirs = o
    ? [`${dollars(o.price)} a share in cash`, `${pct(Math.max(0, o.price / o.before - 1), 0)} above the price before the bid`]
    : [
        ...(a ? [`It wants ${askText({ ...(s.camp ?? card!), ask: a } as CampCard)}`] : []),
        ...(points && gap < 0 ? [`Our holders’ return is ${points} point${points === 1 ? '' : 's'} a year behind our rivals’`] : []),
        ...(m.gap < -0.0005 ? [`Our margin is ${pct(m.you, 1)}. Our rivals’ is ${pct(m.them, 1)}`] : []),
      ];
  const step = s.camp?.step;
  return {
    who,
    side: e.side,
    title: e.title,
    theirs,
    ours: e.end === 'sold' ? [`${dollars(o?.price ?? 0)} in cash today is worth more to our holders than waiting`] : ours.length ? ours : [o ? (e.end === 'refused' ? `We think the company is worth more than ${dollars(o.price)} a share` : 'We owe our holders a careful answer') : 'We are listening to our holders'],
    next: e.end ? e.text : step === 'vote' ? 'Holders vote next quarter.' : step === 'watch' ? `The promise is checked in ${quarterShort(s.camp!.pledge!.until)}.` : 'We will answer next quarter.',
    ...(o ? { offer: [{ label: 'Before the bid', value: o.before, text: dollars(o.before), bid: false }, { label: 'Their offer', value: o.price, text: dollars(o.price), bid: true }] } : {}),
    ...(e.vote ? { vote: { forYou: pct(1 - e.vote.against, 0), against: pct(e.vote.against, 0), share: 1 - e.vote.against } } : {}),
  };
}

export function buildDeck(s: Session): DeckData {
  showFor(s.state);
  const { name, ticker } = s.state.config;
  const camp = campaignSlide(s);
  const deal = dealSlide(s);
  const d: DeckData = {
    ...(camp ? { campaign: camp } : {}),
    ...(deal ? { deal } : {}),
    company: { name, ticker },
    ...(showsTenths() ? { tenths: true } : {}),
    ...(s.state.split ? { split: s.state.split } : {}),
    quarter: s.quarter - 1,
    cover: coverSlide(s),
    highlights: highlightsSlide(s),
    sales: salesSlide(s),
    earnings: earningsSlide(s),
    units: ownedUnits(s.state).flatMap((u) => unitSlide(s, u.id) ?? []),
    news: ventureMoments(s),
    cash: cashSlide(s),
    outlook: outlookSlide(s),
  };
  return { ...d, show: deckShow(s, d) };
}

/** Keep this quarter's slides, so they can be opened again. */
export function withDeck(s: Session): Session {
  if (s.phase !== 'results') return s;
  const d = buildDeck(s);
  return { ...s, decks: [...(s.decks ?? []).filter((x) => x.quarter !== d.quarter || x.company.ticker !== d.company.ticker), d] };
}
