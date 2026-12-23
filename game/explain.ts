/** Turns a played quarter into the earnings-call numbers and the "What moved the stock" story. */
import { newsTitle } from './newsnames';
import { PE_CAUSES, PE_FLOOR, splitPrice, type PeCause, type PeDetail } from '../engine/attribution';
import type { EventKind, MacroRegime, QuarterRecord } from '../engine/types';
import { guideRead, versus } from '../engine/street';
import { STREET, type OwnNews, type Session } from './session';
import { ANALYSTS } from './people';
import { roundToSum } from './bridges';
import { changeParts, choiceRows, notYou, type ChoiceRow } from './choices';
import { dollars, grade, midSentence, money, points } from './format';
import { nameIn } from './execs';

/** The finer P/E causes, with the news your choices made apart from the rest. */
type Detail = PeDetail | 'ownNews';
/** The P/E bars as shown: the engine's six causes, and your own news when there was some. */
type PeBar = PeCause | 'ownNews';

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
    case 'reversion':
      return up ? 'Selling fading' : 'Rally fading';
    case 'noise':
      return 'Trading noise';
  }
}

// ------------------------------------------------------------------ price = EPS x P/E

export const PE_LABEL: Record<PeBar, string> = {
  growth: 'Growth outlook',
  credibility: 'Credibility and guidance',
  investorDay: 'Investor Day',
  ownNews: 'News from your choices',
  quality: 'EPS quality',
  market: 'Market and rates',
  sentiment: 'Sentiment and luck',
};
/** P/E causes that are not the player's doing. */
export const PE_NOT_YOU = new Set<PeBar>(['market', 'sentiment']);

export interface PeRow {
  id: PeBar;
  label: string;
  /** Points of price return as shown (0.024 = +2.4 pts). */
  pts: number;
  notYou: boolean;
  /** What is inside, adding up to `pts` as shown. */
  details: MoveRow[];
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
  /** The headline: the biggest bars, or that it barely moved. */
  story: string;
}

/** Points are shown to a tenth. */
const POINT = 0.001;
const MIN_PTS = 0.0005;
/** The Street's read of you always shows, even when it did not move the stock. */
const ALWAYS = new Set<Detail>(['guidance', 'credibility']);

/** From logs to points of price return, so that parts of the log move add up to the return. */
const toPoints = (total: number, ret: number) => (Math.abs(total) > 1e-9 ? ret / total : 1);

/** The bars of the P/E part and what is inside each, in logs. Your own news leaves "Sentiment and luck". */
function peBars(r: QuarterRecord, own?: OwnNews): { total: number; bars: { id: PeBar; details: [Detail, number][] }[] } {
  const x = splitPrice(r, STREET);
  const bars = PE_CAUSES.map((id) => ({ id: id as PeBar, details: x.details[id].map(([c, v]): [Detail, number] => [c, c === 'news' && own ? v - own.v : v]) }));
  if (own) bars.splice(bars.findIndex((b) => b.id === 'market'), 0, { id: 'ownNews', details: [['ownNews', own.v]] });
  return { total: x.total, bars };
}

/** The news name a cause goes by. Without a split (older saves), all of it is under one name. */
const nameOf = (cause: Detail, news?: string, own?: OwnNews) => (!own ? news : cause === 'ownNews' ? own.name : own.otherName);

/** Every finer cause of the P/E move, in points. */
export function peCauses(r: QuarterRecord, own?: OwnNews): { cause: Detail; pts: number }[] {
  const { total, bars } = peBars(r, own);
  const k = toPoints(total, r.priceReturn);
  return bars.flatMap((b) => b.details.map(([cause, v]) => ({ cause, pts: v * k })));
}

/** The P/E part by cause, each with its details, as shown. */
export function peRows(r: QuarterRecord, total: number, news?: string, exec?: string, own?: OwnNews): PeRow[] {
  const x = peBars(r, own);
  const k = toPoints(x.total, r.priceReturn);
  const shown = roundToSum(x.bars.map((b) => b.details.reduce((a, [, v]) => a + v, 0) * k), total, POINT);
  return x.bars.map(({ id, details }, i) => {
    const pts = roundToSum(details.map(([, v]) => v * k), shown[i]!, POINT);
    const rows = details.map(([cause], j) => ({ cause, label: label(cause, pts[j]!, r, nameOf(cause, news, own), exec), pts: pts[j]! }));
    return { id, label: PE_LABEL[id], pts: shown[i]!, notYou: PE_NOT_YOU.has(id), details: rows.filter((d) => ALWAYS.has(d.cause) || Math.abs(d.pts) >= MIN_PTS) };
  });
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
  const view = {
    ret,
    eps: { before: x.epsBefore, after: x.epsAfter, pts: eps },
    pe: { before: x.peBefore, after: x.peAfter, pts: pe },
    epsRows: s.ledger ? choiceRows(changeParts(s, to - 4, to), eps, POINT, perDollar * k) : [],
    epsScale: perDollar * k,
    peRows: peRows(r, pe, log?.newsName, log?.execNews, log?.newsOwn),
  };
  return { ...view, story: Math.abs(ret) < 0.01 ? 'The stock barely moved.' : moveStory(view) };
}

/** The credibility score (0–100) shown to the player. */
export const credScore = (c: number) => Math.round(c * 100);

function credibilityLabel(r: QuarterRecord): string {
  const a = credScore(r.credibilityBefore);
  const b = credScore(r.credibility);
  return a === b ? `Credibility, ${b}` : `Credibility ${a}→${b}`;
}

/** A bar of "What moved the stock" as the headline names it: the same words as its label, and which half it is in when both have one like it. */
function epsBarName(r: ChoiceRow): string {
  if (r.kind === 'choice') return r.id === 'team-effect' ? 'your executive team' : `the choice “${r.label}”`;
  if (notYou(r.kind)) return `${midSentence(r.label)} in EPS`;
  return midSentence(r.label);
}
function peBarName(r: PeRow): string {
  if (r.notYou) return `${midSentence(r.label)} in the P/E`;
  const news = r.id === 'ownNews' ? r.details[0]?.label : undefined;
  return news ? `${midSentence(r.label)} (${news})` : midSentence(r.label);
}

/**
 * The headline: the biggest bar on the screen in each direction, with its number, the way the stock went first.
 * It is built from the bars as shown, so it can't name a cause that has no bar.
 */
export function moveStory(v: Pick<PriceView, 'ret' | 'eps' | 'epsRows' | 'peRows'>): string {
  const bars = [
    // Older saves have no choice ledger, so the EPS part is one number.
    ...(v.epsRows.length ? v.epsRows.map((r) => ({ name: epsBarName(r), pts: r.value })) : [{ name: 'the EPS change', pts: v.eps.pts }]),
    ...v.peRows.map((r) => ({ name: peBarName(r), pts: r.pts })),
  ];
  const biggest = (dir: 1 | -1) => bars.filter((b) => dir * b.pts >= MIN_PTS).sort((a, b) => dir * (b.pts - a.pts))[0];
  const say = (dir: 1 | -1) => {
    const b = biggest(dir);
    return b ? `The biggest ${dir > 0 ? 'lift' : 'drag'} was ${b.name}: ${points(b.pts)}.` : '';
  };
  const text = (v.ret >= 0 ? [say(1), say(-1)] : [say(-1), say(1)]).filter(Boolean).join(' ');
  return text || 'Nothing moved the stock this quarter.';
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
