/** Turns a played quarter into the earnings-call numbers and the "What moved the stock" story. */
import { earnsEnough } from './valuation';
import { pointAt, yearSales } from './restated';
import { newsTitle } from './newsnames';
import { PE_CAUSES, splitPrice, type PeCause, type PeDetail } from '../engine/attribution';
import type { EventKind, MacroRegime, QuarterRecord } from '../engine/types';
import { guideRead, versus } from '../engine/street';
import { STREET, type OwnNews, type Session } from './session';
import { ANALYSTS } from './people';
import { roundToSum } from './bridges';
import { dollars, gapText, grade, midSentence, money, pctDelta, points } from './format';
import { rivalMean, type RivalState } from './rivals';
import { nameIn } from './execs';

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
    case 'credit':
      return up ? 'Credit rating raised' : 'Credit rating cut';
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
    case 'standing':
      return up ? 'Growth, margin and returns gaining on rivals' : 'Growth, margin and returns losing to rivals';
    case 'credibility':
      return credibilityLabel(r, up);
    case 'investorDay':
      return up ? 'Investor Day targets' : 'Investor Day targets missed or cut';
    case 'surprise':
      return up ? 'EPS beat' : 'EPS miss';
    case 'guidance': {
      const read = guideRead(r.guideChange, STREET);
      return read === 'raise' ? 'Guidance raise' : read === 'cut' ? 'Guidance cut' : 'Guidance held';
    }
    case 'call':
      return 'Your full-year guidance';
    case 'events':
      return r.events[0] ? EVENT_NAME[r.events[0].kind] : 'Adverse event';
    case 'ownNews':
    case 'news':
      return news ? newsTitle(news) : up ? 'Good news flow' : 'Bad news flow';
    case 'streetFade':
      return up ? 'Last quarter’s sell-off on your results fading' : 'Last quarter’s rally on your results fading';
    case 'newsFade':
      return 'Your earlier big moves, wearing off';
    case 'reversion':
      return up ? 'Selling fading' : 'Rally fading';
    case 'deal':
      return 'The business at its price';
    case 'exit':
      return r.spinValue ? 'Spun-off stock, now in your holders’ hands' : up ? 'The exit, worth more than the unit was' : 'The exit, for less than the unit was worth';
    case 'dealReaction':
      return 'The announcement';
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
  credit: 'Credit rating',
  growth: 'Growth outlook',
  standing: 'Results against rivals',
  credibility: 'Beats, misses and guidance',
  investorDay: 'Investor Day',
  ownNews: 'Your big moves',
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
  /** The P/E part by cause, adding up to it. */
  peRows: PeRow[];
  /** The rivals' average return, and yours less theirs, as shown (missing in older saves). */
  rivals?: number;
  gap?: number;
  /** Next to no earnings at one end of the quarter, so there is no P/E and no split to show. */
  noPe: boolean;
  /** What EPS did, what the P/E did, and why. */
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
  const [keep, keepNews] = [STREET.sentimentPersistence, STREET.ratingPersistence];
  let left = { street: 0, news: 0 };
  records.slice(0, -1).forEach((r, q) => {
    const m = r.sentimentMove;
    left = {
      street: keep * left.street + m.surprise + (m.guidance ?? 0) + (m.call ?? 0) + (m.exec ?? 0),
      news: keepNews * left.news + (own[q]?.v ?? 0),
    };
  });
  return { street: (keep - 1) * left.street, news: (keepNews - 1) * left.news };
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
    if ((id === 'deal' || id === 'financing' || id === 'credit') && !shown[i] && !inside.length) return [];
    return [{ id, label: PE_LABEL[id], pts: shown[i]!, notYou: PE_NOT_YOU.has(id), details: inside }];
  });
}

/** What the rivals' stocks did this quarter, on average: in all, and from the market and rates. */
function sectorMove(s: Session): { ret: number; market: number } | null {
  const xs = s.rivals.filter((r) => r.last?.fromMarket !== undefined);
  if (!xs.length) return null;
  const avg = (f: (r: RivalState) => number) => Math.round(rivalMean(xs, f) / POINT) * POINT + 0;
  return { ret: avg((r) => r.last!.priceReturn), market: avg((r) => r.last!.fromMarket!) };
}

/** The part of your market move that hit the rivals too: as much of it as theirs went the same way. */
const inCommon = (mine: number, theirs: number) => (mine * theirs <= 0 ? 0 : Math.sign(mine) * Math.min(Math.abs(mine), Math.abs(theirs)));

/** Split the market's part of the P/E move in two: what moved the rivals' stocks as well, and what only you felt. They still add up. */
function againstRivals(rows: PeRow[], theirs: number): PeRow[] {
  return rows.flatMap((r): PeRow[] => {
    if (r.id !== 'market') return [r];
    const shared = inCommon(r.pts, theirs);
    const why = `The market and rates moved your stock ${points(r.pts)} and the rivals’ ${points(theirs)} on average.`;
    return [
      { ...r, id: 'sector', label: PE_LABEL.sector, pts: shared, details: [], note: `${why} This much hit you both.` },
      { ...r, label: `${PE_LABEL.market}, only you`, pts: Math.round((r.pts - shared) / POINT) * POINT + 0, details: [], note: `${why} This is what they didn’t share. Debt makes a stock swing more.` },
    ];
  });
}

/**
 * "What moved the stock": price = EPS x P/E. The EPS part is the change in trailing four-quarter adjusted
 * EPS, which the choices on the same screen explain. The P/E part is split by cause.
 */
export function priceView(s: Session): PriceView {
  const r = s.records.at(-1)!;
  const log = s.history.at(-1);
  const x = splitPrice(r, STREET);
  const k = toPoints(x.total, r.priceReturn);
  const ret = Math.round(r.priceReturn / POINT) * POINT;
  const [eps, pe] = roundToSum([x.eps * k, x.pe * k], ret, POINT) as [number, number];
  const sector = sectorMove(s);
  const rows = peRows(r, pe, log?.newsName, log?.execNews, log?.newsOwn, faded(s.records, s.history.map((h) => h.newsOwn)));
  const view = {
    ret,
    eps: { before: x.epsBefore, after: x.epsAfter, pts: eps },
    pe: { before: x.peBefore, after: x.peAfter, pts: pe },
    peRows: sector ? againstRivals(rows, sector.market) : rows,
    ...(sector ? { rivals: sector.ret, gap: Math.round((ret - sector.ret) / POINT) * POINT + 0 } : {}),
  };
  // With next to no earnings a P/E says nothing, so there is no split to show.
  const q = s.records.length - 1;
  const enough = (eps: number, at: number) => earnsEnough(eps, pointAt(s, at).shares, yearSales(s, at));
  const now = enough(x.epsAfter, q);
  const noPe = !now || !enough(x.epsBefore, q - 1) || !!r.spinValue;
  // A spin-off takes a business out of both the price and EPS at once: there is no one P/E to go from.
  return { ...view, noPe, story: r.spinValue ? spinStory(view, r.spinValue, now) : noPe ? noPeStory(view, now) : priceStory(view) };
}

/** The credibility score (0–100) shown to the player. */
export const credScore = (c: number) => Math.round(c * 100);

function credibilityLabel(r: QuarterRecord, up: boolean): string {
  const a = credScore(r.credibilityBefore);
  const b = credScore(r.credibility);
  // Trust reaches the price over a few quarters, so an earlier change can outweigh this quarter's.
  if (up ? b <= a : b >= a) return `Credibility, ${b}: an earlier ${up ? 'gain' : 'loss'} still sinking in`;
  return a === b ? `Credibility, ${b}` : `Credibility ${a}→${b}`;
}

/** The P/E causes in words, up and down. */
const PE_WHY: Record<PeBar, [up: string, down: string]> = {
  deal: ['the Street liked the business you bought or sold at its price', 'the Street didn’t like the business you bought or sold at its price'],
  financing: ['it liked how you paid for the deal', 'it didn’t like how you paid for the deal'],
  credit: ['your credit rating went up', 'your credit rating was cut'],
  growth: ['the Street expects more growth', 'the Street expects less growth'],
  standing: ['you are growing or earning more than your rivals', 'you are falling behind your rivals on growth, margin or returns'],
  credibility: ['it liked your results and guidance more than last quarter’s', 'it liked your results and guidance less than last quarter’s'],
  investorDay: ['it believes your Investor Day targets', 'your Investor Day targets look out of reach'],
  ownNews: ['your big moves paid', 'your big moves cost you'],
  quality: ['cash earnings and debt did better than EPS', 'EPS did better than cash earnings and debt'],
  sector: ['the whole sector rose', 'the whole sector fell'],
  market: ['the market lifted you more than your rivals', 'the market hit you harder than your rivals'],
  sentiment: ['of luck and the mood on the day', 'of luck and the mood on the day'],
};
/** A cause smaller than this ($ points of the stock's move) isn't worth a mention in the sentence. */
const SAY_PTS = 0.005;

/** The quarter's move when there was no P/E to speak of at one end of it. */
export function noPeStory(v: Pick<PriceView, 'eps'>, means: boolean): string {
  const [a, b] = [dollars(v.eps.before), dollars(v.eps.after)];
  return `The last four quarters came to ${b} a share${a === b ? ', the same as before' : `, ${v.eps.after > v.eps.before ? 'up' : 'down'} from ${a}`}. ${!means ? `With ${v.eps.after < 0 ? 'a loss' : 'earnings this close to zero'}, the P/E isn’t meaningful` : 'A quarter ago earnings were too close to zero for a P/E to be meaningful'}, so the move can’t be split between the two.`;
}

/** The quarter of a spin-off. */
const spinStory = (v: Pick<PriceView, 'eps' | 'pe'>, each: number, means: boolean): string =>
  `${dollars(each)} a share left the price with the business you spun off, and went to your holders. What is left earned ${dollars(v.eps.after)} a share over the last four quarters${means ? `, and trades at ${v.pe.after.toFixed(1)} times that` : ''}.`;

/** "Up 4.1%. EPS did +1.2 of that…; the P/E did +2.9…, because the whole sector rose (+2.0)." */
export function priceStory(v: Pick<PriceView, 'ret' | 'eps' | 'pe' | 'peRows'>): string {
  const cents = (x: number) => dollars(x);
  const same = cents(v.eps.before) === cents(v.eps.after);
  const did = (x: number) => (Math.abs(x) < SAY_PTS / 10 ? 'did nothing to the stock' : x > 0 ? `added ${points(x).slice(1)} points to the stock` : `took ${points(x).slice(1)} points off the stock`);
  const eps = `EPS ${did(v.eps.pts)}: the last four quarters came to ${cents(v.eps.after)}${same ? ', about the same as before' : `, ${v.eps.after > v.eps.before ? 'up' : 'down'} from ${cents(v.eps.before)}`}.`;
  const why = (r: PeRow) => {
    const own = r.id === 'ownNews' && r.details[0]?.cause === 'ownNews' ? `of ${midSentence(r.details[0].label)}` : r.id === 'market' && r.note === undefined ? `the market ${r.pts > 0 ? 'rose' : 'fell'}` : PE_WHY[r.id][r.pts > 0 ? 0 : 1];
    return `${own} (${points(r.pts)})`;
  };
  const dir = Math.sign(v.pe.pts);
  const by = (d: number) => v.peRows.filter((r) => d * r.pts >= SAY_PTS).sort((a, b) => d * (b.pts - a.pts));
  const [a, b] = by(dir);
  const back = by(-dir)[0];
  const range = `from ${v.pe.before.toFixed(1)} to ${v.pe.after.toFixed(1)} times earnings`;
  if (Math.abs(v.pe.pts) < SAY_PTS) return `${eps} The P/E barely moved, at ${v.pe.after.toFixed(1)} times earnings.`;
  const main = a ? `, mostly because ${why(a)}${b && Math.abs(b.pts) >= Math.abs(a.pts) / 2 ? ` and ${why(b)}` : ''}` : '';
  return `${eps} The P/E ${did(v.pe.pts)}, going ${range}${main}.${back && Math.abs(back.pts) >= 0.01 ? ` It would have been ${dir > 0 ? 'more' : 'worse'}, but ${why(back).replace(/^of /, 'for ')}.` : ''}`;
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
        : `Credibility ${r.credibility > before ? 'rose' : 'slipped'} from ${credScore(before)} to ${credScore(r.credibility)}, still ${/^A/.test(g1) ? 'an' : 'a'} ${g1}.`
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
            ? `We missed the Street by ${gapText(r.consensus - r.income.adjustedEps)}. One more and they stop believing the guide.`
            : 'A miss now and they stop believing the guide.';
  return `${cred}${guide} ${tail}`;
}

export { ANALYSTS };
