/** Turns a played quarter into the earnings-call numbers and the "What moved the stock" story. */
import { newsTitle } from './newsnames';
import { PE_CAUSES, PE_FLOOR, splitPrice, type PeCause, type PeDetail } from '../engine/attribution';
import type { EventKind, MacroRegime, QuarterRecord } from '../engine/types';
import { guideRead, versus } from '../engine/street';
import { STREET, type OwnNews, type Session } from './session';
import { ANALYSTS } from './people';
import { roundToSum } from './bridges';
import { changeParts, choiceRows, notYou, type ChoiceRow } from './choices';
import { dollars, grade, midSentence, money, pctDelta, points } from './format';
import { mean } from '../engine/metrics';
import { gapWords } from './peers';
import { nameIn } from './execs';
import { rivalSpec } from './rivals';

/** The finer P/E causes, with the news your choices made apart from the rest, and last quarter's reactions to you fading. */
type Detail = PeDetail | 'ownNews' | 'streetFade' | 'newsFade';
/** The P/E bars as shown: the engine's six causes, and your own news when there was some. */
type PeBar = PeCause | 'ownNews' | 'sector';

export interface MoveRow {
  cause: Detail;
  label: string;
  /** Percentage points of price return as a decimal (0.024 = +2.4 pts). */
  pts: number;
}

const EVENT_NAME: Record<EventKind, string> = {
  litigation: 'Litigation charge',
  recall: 'Product recall',
  programFailure: 'Failed program',
};

function label(cause: Detail, pts: number, r: QuarterRecord, news?: string, exec?: string): string {
  const up = pts >= 0;
  switch (cause) {
    case 'exec':
      return exec ?? (up ? 'Executive hires' : 'Executive departures');
    case 'market': {
      if (up) return r.regime === 'recovery' ? 'Sector rebound' : 'Market rally';
      const down: Record<MacroRegime, string> = {
        expansion: 'Market pullback',
        late: 'Rates hit sector',
        recession: 'Recession fears',
        recovery: 'Market pullback',
      };
      return down[r.regime];
    }
    case 'growth':
      return 'Growth the Street expects';
    case 'momentum':
      return up ? 'Latest quarter ahead of the year' : 'Latest quarter behind the year';
    case 'ventures':
      return up ? 'New businesses in the works' : 'Less hope in new businesses';
    case 'research':
      return 'R&D and program spend it counts as investment';
    case 'mix':
      return 'Business mix';
    case 'quality':
      return up ? 'Better EPS quality' : 'Low-quality EPS';
    case 'cashEarnings':
      return up ? 'Cash earnings and debt better than EPS' : 'EPS ran ahead of cash earnings and debt';
    case 'cap':
      return up ? 'Part of the fall still to come' : 'Part of the rise still to come';
    case 'credibility':
      return credibilityLabel(r);
    case 'investorDay':
      return up ? 'Investor Day targets' : 'Investor Day targets missed or cut';
    case 'surprise':
      return up ? 'EPS beat' : 'EPS miss';
    case 'guidance': {
      const read = guideRead(r.guideChange, STREET);
      return read === 'raise' ? 'Guidance raise' : read === 'cut' ? 'Guidance cut' : 'Guidance held';
    }
    case 'call':
      return 'Your answers on the call';
    case 'events':
      return r.events[0] ? EVENT_NAME[r.events[0].kind] : 'Adverse event';
    case 'ownNews':
    case 'news':
      return news ? newsTitle(news) : up ? 'Good news flow' : 'Bad news flow';
    case 'streetFade':
      return up ? 'Last quarter’s sell-off on your results fading' : 'Last quarter’s rally on your results fading';
    case 'newsFade':
      return 'Last quarter’s news from your choices fading';
    case 'reversion':
      return up ? 'Selling fading' : 'Rally fading';
    case 'deal':
      return 'The business at its price';
    case 'exit':
      return r.spinValue ? 'Spun-off stock, now in your holders’ hands' : up ? 'The exit, worth more than the unit was' : 'The exit, for less than the unit was worth';
    case 'dealReaction':
      return 'The announcement';
    case 'dealEps':
      return 'EPS from deals and exits the price already had';
    case 'financing':
      return 'How you paid for the deal';
    case 'noise':
      return 'Trading noise';
  }
}

// ------------------------------------------------------------------ price = EPS x P/E

export const PE_LABEL: Record<PeBar, string> = {
  deal: 'Deals and exits',
  financing: 'How you paid',
  growth: 'Growth outlook',
  credibility: 'Credibility and guidance',
  investorDay: 'Investor Day',
  ownNews: 'News from your choices',
  quality: 'EPS quality',
  sector: 'Market and rates, shared with rivals',
  market: 'Market and rates',
  sentiment: 'Sentiment and luck',
};
/** P/E causes that are not the player's doing. */
export const PE_NOT_YOU = new Set<PeBar>(['market', 'sector', 'sentiment']);

export interface PeRow {
  id: PeBar;
  label: string;
  /** Points of price return as shown (0.024 = +2.4 pts). */
  pts: number;
  notYou: boolean;
  /** What is inside, adding up to `pts` as shown. */
  details: MoveRow[];
  /** Behind the bar, in words, when it has no details. */
  note?: string;
}

export interface PriceView {
  ret: number;
  /** The two parts of the move, in points as shown: they add up to `ret`. */
  eps: { before: number; after: number; pts: number };
  pe: { before: number; after: number; pts: number };
  /** The EPS part by decision bar, and the P/E part by cause: each adds up to its part. */
  epsRows: ChoiceRow[];
  /** Points of return for a dollar of trailing EPS. */
  epsScale: number;
  peRows: PeRow[];
  /** The rivals' average return, and yours less theirs, as shown (missing in older saves). */
  rivals?: number;
  gap?: number;
  /** What made the gap: the causes the headline picks from. They add up to `gap`, as shown. */
  gapBars: NamedBar[];
  /** The headline: you against the rivals, then what made the gap. */
  story: string;
}

/** Points are shown to a tenth. */
const POINT = 0.001;
const MIN_PTS = 0.0005;
/** The Street's read of you always shows, even when it did not move the stock. */
const ALWAYS = new Set<Detail>(['guidance', 'credibility']);

/** From logs to points of price return, so that parts of the log move add up to the return. */
const toPoints = (total: number, ret: number) => (Math.abs(total) > 1e-9 ? ret / total : 1);

/** How much of last quarter's reaction to you wore off this quarter, in logs: to your results and guidance, and to your own news. */
export interface Faded {
  street: number;
  news: number;
}

/**
 * The Street's reaction to a quarter fades in the next one. The engine keeps one number for the mood; this follows
 * the part you caused, so that when a sell-off on your guidance wears off, the rebound isn't called luck.
 */
export function faded(records: QuarterRecord[], own: (OwnNews | undefined)[]): Faded {
  const keep = STREET.sentimentPersistence;
  let left = { street: 0, news: 0 };
  records.slice(0, -1).forEach((r, q) => {
    const m = r.sentimentMove;
    left = {
      street: keep * left.street + m.surprise + (m.guidance ?? 0) + (m.call ?? 0) + (m.exec ?? 0),
      news: keep * left.news + (own[q]?.v ?? 0),
    };
  });
  return { street: (keep - 1) * left.street, news: (keep - 1) * left.news };
}

/** The bars of the P/E part and what is inside each, in logs. Your own news, and reactions to you fading, leave "Sentiment and luck". */
function peBars(r: QuarterRecord, own?: OwnNews, fade: Faded = { street: 0, news: 0 }): { total: number; bars: { id: PeBar; details: [Detail, number][] }[] } {
  const x = splitPrice(r, STREET);
  const yours: Partial<Record<Detail, number>> = { news: own?.v ?? 0, reversion: fade.street + fade.news };
  const bars = PE_CAUSES.map((id) => ({ id: id as PeBar, details: x.details[id].map(([c, v]): [Detail, number] => [c, v - (yours[c] ?? 0)]) }));
  bars.find((b) => b.id === 'credibility')!.details.push(['streetFade', fade.street]);
  if (own || Math.abs(fade.news) >= MIN_PTS) bars.splice(bars.findIndex((b) => b.id === 'market'), 0, { id: 'ownNews', details: [...(own ? [['ownNews', own.v] as [Detail, number]] : []), ['newsFade', fade.news]] });
  else bars.find((b) => b.id === 'sentiment')!.details.push(['newsFade', fade.news]);
  return { total: x.total, bars };
}

/** The news name a cause goes by. Without a split (older saves), all of it is under one name. */
const nameOf = (cause: Detail, news?: string, own?: OwnNews) => (!own ? news : cause === 'ownNews' ? own.name : own.otherName);

/** Every finer cause of the P/E move, in points. */
export function peCauses(r: QuarterRecord, own?: OwnNews, fade?: Faded): { cause: Detail; pts: number }[] {
  const { total, bars } = peBars(r, own, fade);
  const k = toPoints(total, r.priceReturn);
  return bars.flatMap((b) => b.details.map(([cause, v]) => ({ cause, pts: v * k })));
}

/** The P/E part by cause, each with its details, as shown. */
export function peRows(r: QuarterRecord, total: number, news?: string, exec?: string, own?: OwnNews, fade?: Faded): PeRow[] {
  const x = peBars(r, own, fade);
  const k = toPoints(x.total, r.priceReturn);
  const shown = roundToSum(x.bars.map((b) => b.details.reduce((a, [, v]) => a + v, 0) * k), total, POINT);
  return x.bars.flatMap(({ id, details }, i) => {
    const pts = roundToSum(details.map(([, v]) => v * k), shown[i]!, POINT);
    const rows = details.map(([cause], j) => ({ cause, label: label(cause, pts[j]!, r, nameOf(cause, news, own), exec), pts: pts[j]! }));
    const inside = rows.filter((d) => ALWAYS.has(d.cause) || Math.abs(d.pts) >= MIN_PTS);
    // Most quarters have no deal: no bar for it then.
    if ((id === 'deal' || id === 'financing') && !shown[i] && !inside.length) return [];
    return [{ id, label: PE_LABEL[id], pts: shown[i]!, notYou: PE_NOT_YOU.has(id), details: inside }];
  });
}

/** What the rivals' stocks did this quarter, on average: in all, from their EPS, and from the market and rates. */
function sectorMove(s: Session): { ret: number; eps: number; market: number } | null {
  const xs = s.rivals.flatMap((r) => (r.last?.fromEps !== undefined && r.last.fromMarket !== undefined ? [{ ret: r.last.priceReturn, eps: r.last.fromEps, market: r.last.fromMarket }] : []));
  if (!xs.length) return null;
  const avg = (f: (x: (typeof xs)[number]) => number) => Math.round(mean(xs.map(f)) / POINT) * POINT + 0;
  return { ret: avg((x) => x.ret), eps: avg((x) => x.eps), market: avg((x) => x.market) };
}

/** The part of your market move that hit the rivals too: as much of it as theirs went the same way. */
const inCommon = (mine: number, theirs: number) => (mine * theirs <= 0 ? 0 : Math.sign(mine) * Math.min(Math.abs(mine), Math.abs(theirs)));

/**
 * Split each market bar in two: what moved the rivals' stocks as well, and what only you felt. The bars still add
 * up. A bar about your stock never grows from this: the rivals' own luck stays out of it.
 */
function againstRivals(epsRows: ChoiceRow[], rows: PeRow[], sector: { eps: number; market: number }): { epsRows: ChoiceRow[]; peRows: PeRow[] } {
  const less = (a: number, b: number) => Math.round((a - b) / POINT) * POINT + 0;
  return {
    epsRows: epsRows.flatMap((r): ChoiceRow[] => {
      if (r.kind !== 'market') return [r];
      const shared = inCommon(r.value, sector.eps);
      const why = `The market moved your EPS part ${points(r.value)}, on the company as you found it. The rivals’ EPS moved their stocks ${points(sector.eps)} on average.`;
      return [
        { ...r, id: 'sector', kind: 'sector', label: 'Market and economy, shared with rivals', value: shared, note: `${why} This much hit you both.` },
        { ...r, id: 'market', kind: 'onlyYou', label: 'Market and economy, only you', value: less(r.value, shared), note: `${why} This is what they didn’t share, before any of your choices.` },
      ];
    }),
    peRows: rows.flatMap((r): PeRow[] => {
      if (r.id !== 'market') return [r];
      const shared = inCommon(r.pts, sector.market);
      const why = `The market and rates moved your stock ${points(r.pts)} and the rivals’ ${points(sector.market)} on average.`;
      return [
        { ...r, id: 'sector', label: PE_LABEL.sector, pts: shared, details: [], note: `${why} This much hit you both.` },
        { ...r, label: `${PE_LABEL.market}, only you`, pts: less(r.pts, shared), details: [], note: `${why} This is what they didn’t share. Debt makes a stock swing more.` },
      ];
    }),
  };
}

/**
 * "What moved the stock": price = EPS x P/E. The EPS part is trailing four-quarter adjusted EPS. This
 * quarter joins that sum and the same quarter last year drops out, so its change is exactly the
 * year-over-year change in "How your choices built EPS", and the same bars explain it.
 */
export function priceView(s: Session): PriceView {
  const r = s.records.at(-1)!;
  const log = s.history.at(-1);
  const x = splitPrice(r, STREET);
  const k = toPoints(x.total, r.priceReturn);
  const ret = Math.round(r.priceReturn / POINT) * POINT;
  const [eps, pe] = roundToSum([x.eps * k, x.pe * k], ret, POINT) as [number, number];
  const change = x.epsAfter - x.epsBefore;
  const perDollar = Math.abs(change) > 1e-9 ? x.eps / change : 1 / Math.max(PE_FLOOR, x.epsAfter);
  const to = s.records.length - 1;
  const sector = sectorMove(s);
  const base = {
    ret,
    eps: { before: x.epsBefore, after: x.epsAfter, pts: eps },
    pe: { before: x.peBefore, after: x.peAfter, pts: pe },
    epsRows: s.ledger ? choiceRows(changeParts(s, to - 4, to), eps, POINT, perDollar * k) : [],
    epsScale: perDollar * k,
    peRows: peRows(r, pe, log?.newsName, log?.execNews, log?.newsOwn, faded(s.records, s.history.map((h) => h.newsOwn))),
  };
  if (!sector) return { ...base, gapBars: namedBars(base), story: Math.abs(ret) < 0.01 ? 'The stock barely moved.' : moveStory(base) };
  const gap = Math.round((ret - sector.ret) / POINT) * POINT + 0;
  const view = { ...base, ...againstRivals(base.epsRows, base.peRows, sector), rivals: sector.ret, gap, movers: s.rivals.flatMap((x) => (x.last ? [{ name: rivalSpec(x.id).short, ret: x.last.priceReturn }] : [])) };
  return { ...view, gapBars: namedBars(view), story: moveStory(view) };
}

/** The credibility score (0–100) shown to the player. */
export const credScore = (c: number) => Math.round(c * 100);

function credibilityLabel(r: QuarterRecord): string {
  const a = credScore(r.credibilityBefore);
  const b = credScore(r.credibility);
  return a === b ? `Credibility, ${b}` : `Credibility ${a}→${b}`;
}

type Named = Pick<PriceView, 'ret' | 'eps' | 'epsRows' | 'peRows' | 'rivals' | 'gap'> & {
  /** Each rival's stock this quarter. */
  movers?: { name: string; ret: number }[];
};
/** One cause of the gap with the rivals. */
export interface NamedBar {
  id: string;
  /** As the table lists it, and as the headline says it. */
  label: string;
  name: string;
  /** A sentence to follow it: the choice that did most. */
  more?: string;
  pts: number;
  /** Whose doing it was. */
  who: 'you' | 'rivals' | 'market' | 'luck';
}

const tenths = (xs: number[]) => Math.round(xs.reduce((a, x) => a + x, 0) / POINT) * POINT + 0;

function peBarName(r: PeRow): string {
  const news = r.id === 'ownNews' ? r.details[0]?.label : undefined;
  return news ? `${midSentence(r.label)} (${news})` : midSentence(r.label);
}

/** The choice that did most of your choices' part of EPS. */
function topChoice(rows: ChoiceRow[], pts: number): { more?: string } {
  const top = rows.filter((r) => r.kind === 'choice' && r.value * pts > 0).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return top ? { more: `The biggest was ${top.id === 'team-effect' ? 'your executive team' : `“${top.label}”`}: ${points(top.value)}.` } : {};
}

/** What the rivals' stocks did beyond the market you share, in words that fit whether they rose or fell. Good for them is bad for the gap. */
const rivalsDid = (pts: number, theirs: number) => (pts > 0 ? (theirs < 0 ? 'the rivals’ own troubles beyond the market' : 'the rivals lagging the market') : theirs > 0 ? 'the rivals’ own gains beyond the market' : 'the rivals holding up better than the market');
function rivalsName(pts: number, theirs: number, movers: { name: string; ret: number }[] = []): string {
  const top = [...movers].sort((a, b) => (pts > 0 ? a.ret - b.ret : b.ret - a.ret))[0];
  return `${rivalsDid(pts, theirs)}${top ? ` (${top.name} did ${pts > 0 ? 'worst' : 'best'}, ${pctDelta(top.ret)})` : ''}`;
}

/**
 * The causes the headline picks from. What moved every stock cancels out, and the rest adds up to the gap with the
 * rivals. Your choices count together, and so does luck: one bar of luck against ten of your choices isn't a fair
 * contest. What the rivals' stocks did on their own is a cause too.
 */
export function namedBars(v: Named): NamedBar[] {
  const eps = (...kinds: ChoiceRow['kind'][]) => v.epsRows.filter((r) => kinds.includes(r.kind)).map((r) => r.value);
  const pe = (id: PeBar) => v.peRows.filter((r) => r.id === id).map((r) => r.pts);
  // Older saves have no choice ledger, so the EPS part is one number.
  const yours = v.epsRows.length ? tenths(eps('choice', 'smaller', 'overlap')) : v.eps.pts;
  const bars: NamedBar[] = [
    v.epsRows.length ? { id: 'choices', label: 'Your choices, in EPS', name: 'your choices in EPS', ...topChoice(v.epsRows, yours), pts: yours, who: 'you' } : { id: 'eps', label: 'The EPS change', name: 'the EPS change', pts: yours, who: 'you' },
    ...v.peRows.filter((r) => !r.notYou).map((r): NamedBar => ({ id: r.id, label: r.label, name: peBarName(r), pts: r.pts, who: 'you' })),
  ];
  if (v.rivals !== undefined) {
    const own = tenths([...eps('sector'), ...pe('sector'), -v.rivals]);
    bars.push({ id: 'rivals', label: rivalsDid(own, v.rivals).replace(/^t/, 'T'), name: rivalsName(own, v.rivals, v.movers), pts: own, who: 'rivals' });
  }
  const only = v.rivals === undefined ? '' : ', beyond what the rivals felt';
  bars.push(
    { id: 'market', label: `Market and economy${v.rivals === undefined ? '' : ', only you'}`, name: `the market and economy${only}`, pts: tenths([...eps('market', 'onlyYou'), ...pe('market')]), who: 'market' },
    { id: 'luck', label: 'Luck and sentiment', name: 'luck and sentiment', pts: tenths([...eps('luck'), ...pe('sentiment')]), who: 'luck' },
  );
  return bars;
}

/** Something you or the rivals did leads the headline when it is at least this much of a bigger bar that was nobody's doing. */
export const CLOSE_TO_LUCK = 2 / 3;

/**
 * The headline: you against the rivals' average, then what made the gap. It leads with the biggest cause on the
 * gap's side. When that is luck or the market but something you or the rivals did comes close, that leads, and the
 * bigger one is named right after it with its number. Then the biggest cause the other way.
 */
export function moveStory(v: Named): string {
  const side = (v.gap ?? v.ret) >= 0 ? 1 : -1;
  const ranked = (dir: number) => namedBars(v).filter((b) => dir * b.pts >= MIN_PTS).sort((a, b) => dir * (b.pts - a.pts));
  const theirs = v.gap !== undefined && v.rivals !== undefined;
  const words = theirs ? { lead: side > 0 ? 'What put you ahead most' : 'What put you behind most', other: side > 0 ? 'What held you back most' : 'What helped you most' } : { lead: `The biggest ${side > 0 ? 'lift' : 'drag'}`, other: `The biggest ${side > 0 ? 'drag' : 'lift'}` };
  const said: string[] = [];
  const say = (words: string, b: NamedBar) => said.push(`${words} was ${b.name}: ${points(b.pts)}.`, ...(b.more ? [b.more] : []));
  const [top, ...rest] = ranked(side);
  if (top) {
    const doing = (b: NamedBar) => b.who === 'you' || b.who === 'rivals';
    const lead = doing(top) ? top : (rest.find((b) => doing(b) && Math.abs(b.pts) >= CLOSE_TO_LUCK * Math.abs(top.pts)) ?? top);
    // What the lead steps over is said in the same breath, so "most" stays true.
    const over = new Set([top, ...rest].filter((b) => Math.abs(b.pts) > Math.abs(lead.pts)).map((b) => (b.who === 'luck' ? 'luck' : 'the market')));
    say(over.size ? `${words.lead}, ${[...over].join(' and ')} aside,` : words.lead, lead);
    if (over.size) said.push(`${top.who === 'luck' ? 'Luck' : 'The market'} ${side > 0 ? 'helped' : 'hurt'} more: ${points(top.pts)}.`);
  }
  const other = ranked(-side)[0];
  if (other) say(words.other, other);
  const text = said.join(' ') || 'Nothing else moved the stock this quarter.';
  if (!theirs) return text;
  const them = `The rivals’ stocks ${v.rivals === 0 ? 'were flat' : `${v.rivals! > 0 ? 'rose' : 'fell'} ${pctDelta(Math.abs(v.rivals!)).slice(1)}`} on average`;
  return `${them}, so you did ${gapWords(v.gap!).replace(' than the rivals', '').replace('level with the rivals', 'the same')}. ${text}`;
}

// ------------------------------------------------------------------ earnings call

export interface CallSummary {
  eps: number;
  consensus: number;
  /** EPS against the Street and against your own guide, to the cent: 1 beat, 0 in line, -1 short. */
  vsStreet: number;
  vsGuide: number;
  revenue: number;
  revenueEstimate: number;
  revenueBeat: boolean;
  /** Revenue and the estimate read the same as shown. */
  revenueInLine: boolean;
  guidance: number;
}

/** The quarter's numbers as the call opens. */
export function callSummary(s: Session): CallSummary {
  const r = s.records[s.records.length - 1]!;
  const est = s.revenueEstimates[s.revenueEstimates.length - 1]!;
  return {
    eps: r.income.adjustedEps,
    consensus: r.consensus,
    vsStreet: versus(r.income.adjustedEps, r.consensus),
    vsGuide: versus(r.income.adjustedEps, r.guidance),
    revenue: r.income.revenue,
    revenueEstimate: est,
    revenueBeat: r.income.revenue >= est,
    revenueInLine: money(r.income.revenue) === money(est),
    guidance: r.guidance,
  };
}

export function cfoMemo(s: Session): string {
  const r = s.records[s.records.length - 1]!;
  const before = s.records.length > 1 ? s.records[s.records.length - 2]!.credibility : 0.6;
  const g0 = grade(before);
  const g1 = grade(r.credibility);
  const cred =
    g1 === g0
      ? credScore(r.credibility) === credScore(before)
        ? `Credibility holds at ${credScore(r.credibility)} (${g1}).`
        : `Credibility ${r.credibility > before ? 'rose' : 'slipped'} from ${credScore(before)} to ${credScore(r.credibility)}, still a ${g1}.`
      : r.credibility > before
        ? `Credibility up to ${credScore(r.credibility)} (${g1}).`
        : `Credibility down to ${credScore(r.credibility)} (${g1}).`;
  const read = guideRead(r.guideChange, STREET);
  const guide = read === 'cut' ? ' The Street read our guide as a cut.' : read === 'raise' ? ' The Street read our guide as a raise.' : '';
  const market = peCauses(r).find((p) => p.cause === 'market')!;
  const tail =
    r.events.length > 0
      ? `${nameIn(s, 'gc')} has the reserve set; the Street will watch for more.`
      : Math.abs(market.pts) > 0.02
        ? market.pts < 0
          ? 'The market move is out of our hands.'
          : 'The market did some of the lifting this time.'
        : r.surprise >= 0
          ? 'Keep the guide honest and this compounds.'
          : r.consensus - r.income.adjustedEps >= 0.005
            ? `We missed the Street by ${dollars(r.consensus - r.income.adjustedEps)}. One more and they stop believing the guide.`
            : 'A miss now and they stop believing the guide.';
  return `${cred}${guide} ${tail}`;
}

export { ANALYSTS };
