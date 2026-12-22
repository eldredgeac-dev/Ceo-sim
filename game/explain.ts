/** Turns a played quarter into the earnings-call numbers and the "What moved the stock" story. */
import { explainMove, type MoveCause } from '../engine/attribution';
import type { EventKind, MacroRegime, QuarterRecord } from '../engine/types';
import { guideRead } from '../engine/street';
import { STREET, type Session } from './session';
import { ANALYSTS } from './people';
import { capitalize, grade } from './format';
import { nameIn } from './execs';

export interface MoveRow {
  /** 'luck' is company-specific randomness, measured by replaying the quarter without it. */
  cause: MoveCause | 'other' | 'luck';
  label: string;
  /** Percentage points of price return as a decimal (0.024 = +2.4 pts). */
  pts: number;
}

const EVENT_NAME: Record<EventKind, string> = {
  litigation: 'Litigation charge',
  recall: 'Product recall',
  programFailure: 'Failed program',
};

function label(cause: MoveCause | 'luck', pts: number, r: QuarterRecord, news?: string, exec?: string): string {
  const up = pts >= 0;
  switch (cause) {
    case 'exec':
      return exec ?? (up ? 'Executive hires' : 'Executive departures');
    case 'luck':
      return up ? 'Good luck' : 'Bad luck';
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
    case 'earnings':
      return 'Earnings power';
    case 'growth':
      return 'Growth outlook';
    case 'mix':
      return 'Business mix';
    case 'quality':
      return up ? 'Better EPS quality' : 'Low-quality EPS';
    case 'balanceSheet':
      return 'Balance sheet';
    case 'credibility':
      return 'Credibility';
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
    case 'news':
      return news && news.length <= 28 ? news : up ? 'Good news flow' : 'Bad news flow';
    case 'reversion':
      return up ? 'Selling fading' : 'Rally fading';
    case 'noise':
      return 'Trading noise';
  }
}

/** The team-news label (execs.newsLabel) as a noun phrase: "the CFO exit", "the loss of the CFO to a rival". */
function execPhrase(label: string): string {
  const poached = /^(.+) poached$/.exec(label);
  if (poached) return `the loss of the ${poached[1]} to a rival`;
  // Keep acronyms and titles as they are (CFO, General Counsel); lower-case an ordinary first word.
  return `the ${label.replace(/^(New|Executive)\b/, (w) => w.toLowerCase())}`;
}

/** Noun phrases for the one-line story. */
function phrase(cause: MoveCause | 'other' | 'luck', up: boolean, r: QuarterRecord, news?: string, exec?: string): string {
  switch (cause) {
    case 'exec':
      return exec ? execPhrase(exec) : up ? 'the new executive' : 'the executive departures';
    case 'luck':
      return up ? 'good luck in demand, costs and trading' : 'bad luck in demand, costs and trading';
    case 'market':
      if (up) return 'a market rally';
      return r.regime === 'late' ? 'rate fears across industrials' : r.regime === 'recession' ? 'recession fears' : 'a market pullback';
    case 'earnings':
      return up ? 'higher run-rate earnings' : 'lower run-rate earnings';
    case 'growth':
      return up ? 'a better growth outlook' : 'a weaker growth outlook';
    case 'mix':
      return up ? 'a richer business mix' : 'a poorer business mix';
    case 'quality':
      return up ? 'better-quality EPS growth' : 'EPS growth from buybacks, tax and one-timers';
    case 'balanceSheet':
      return up ? 'a stronger balance sheet' : 'a weaker balance sheet';
    case 'credibility':
      return up ? 'better credibility' : 'lost credibility';
    case 'surprise':
      return up ? 'the EPS beat' : 'the EPS miss';
    case 'guidance': {
      const read = guideRead(r.guideChange, STREET);
      return read === 'raise' ? 'the guidance raise' : read === 'cut' ? 'the guidance cut' : up ? 'the guide' : 'a guide the Street found light';
    }
    case 'call':
      return up ? 'your answers on the call' : 'a rough earnings call';
    case 'events':
      return `the ${(r.events[0] ? EVENT_NAME[r.events[0].kind] : 'adverse event').toLowerCase()}`;
    case 'news':
      // Card titles and headlines come as sentences and questions, so quote them.
      return news && news.length <= 28 ? `the news “${news}”` : up ? 'good news' : 'bad news';
    case 'reversion':
      return up ? 'last quarter’s selling easing' : 'last quarter’s rally fading';
    case 'noise':
      return up ? 'buying interest' : 'selling pressure';
    case 'other':
      return 'smaller effects';
  }
}

/** Rows in "What moved it" before "Everything else". */
const MAX_ROWS = 7;
const MIN_PTS = 0.0005;

/** Causes that are not the player's doing, always shown on their own line. */
const OUTSIDE = new Set(['market', 'luck']);
/** The Street's read of you, always shown on its own line once there is a call (M2); exec changes too (M4). */
const PINNED = new Set(['guidance', 'credibility']);
const PINNED_IF_ANY = new Set(['exec', 'quality']);

/**
 * The rows of the "What moved it" chart: they add up exactly to the price change. With `moved`
 * (the quarter replayed without company-specific luck, by cause, plus the luck itself), the market
 * and luck always get their own lines, so randomness is labeled, not hidden in other rows.
 */
export function moveRows(r: QuarterRecord, news?: string, moved?: { cause: string; pct: number }[], exec?: string): MoveRow[] {
  const parts = (moved ?? explainMove(r, STREET)) as { cause: MoveCause | 'luck'; pct: number }[];
  const fixed = moved ? parts.filter((p) => OUTSIDE.has(p.cause) || PINNED.has(p.cause) || (PINNED_IF_ANY.has(p.cause) && Math.abs(p.pct) >= MIN_PTS)) : [];
  const significant = parts
    .filter((p) => !fixed.includes(p) && Math.abs(p.pct) >= MIN_PTS)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  // Market, luck, guidance and credibility take their own rows; the biggest other causes fill the rest.
  const shown = [...fixed, ...significant.slice(0, Math.max(2, MAX_ROWS - fixed.length))];
  const restTotal = parts.filter((p) => !shown.includes(p)).reduce((a, p) => a + p.pct, 0);
  const rows: MoveRow[] = shown.map((p) => ({
    cause: p.cause,
    label: p.cause === 'credibility' ? credibilityLabel(r) : label(p.cause, p.pct, r, news, exec),
    pts: p.pct,
  }));
  if (Math.abs(restTotal) >= MIN_PTS) rows.push({ cause: 'other', label: 'Everything else', pts: restTotal });
  // Positives first (largest first), then negatives (smallest first), as on the design.
  const pos = rows.filter((x) => x.pts >= 0).sort((a, b) => b.pts - a.pts);
  const neg = rows.filter((x) => x.pts < 0).sort((a, b) => b.pts - a.pts);
  return [...pos, ...neg];
}

/** The credibility score (0–100) shown to the player. */
export const credScore = (c: number) => Math.round(c * 100);

function credibilityLabel(r: QuarterRecord): string {
  const a = credScore(r.credibilityBefore);
  const b = credScore(r.credibility);
  return a === b ? `Credibility, ${b}` : `Credibility ${a}→${b}`;
}

export function moveStory(r: QuarterRecord, rows: MoveRow[], news?: string, exec?: string): string {
  const up = r.priceReturn >= 0;
  const topPos = rows.filter((x) => x.pts > 0 && x.cause !== 'other').sort((a, b) => b.pts - a.pts)[0];
  const topNeg = rows.filter((x) => x.pts < 0 && x.cause !== 'other').sort((a, b) => a.pts - b.pts)[0];
  if (up) {
    const lead = topPos ? capitalize(phrase(topPos.cause, true, r, news, exec)) : 'Small moves';
    return `${lead} lifted the stock${topNeg ? `, more than offsetting ${phrase(topNeg.cause, false, r, news, exec)}` : ''}.`;
  }
  const lead = topNeg ? capitalize(phrase(topNeg.cause, false, r, news, exec)) : 'Small moves';
  return `${lead} pulled the stock down${topPos ? `, outweighing ${phrase(topPos.cause, true, r, news, exec)}` : ''}.`;
}

// ------------------------------------------------------------------ earnings call

export interface CallSummary {
  eps: number;
  consensus: number;
  epsBeat: boolean;
  revenue: number;
  revenueEstimate: number;
  revenueBeat: boolean;
  guidance: number;
}

/** The quarter's numbers as the call opens. */
export function callSummary(s: Session): CallSummary {
  const r = s.records[s.records.length - 1]!;
  const est = s.revenueEstimates[s.revenueEstimates.length - 1]!;
  return {
    eps: r.income.adjustedEps,
    consensus: r.consensus,
    epsBeat: r.surprise >= 0,
    revenue: r.income.revenue,
    revenueEstimate: est,
    revenueBeat: r.income.revenue >= est,
    guidance: r.guidance,
  };
}

/** How the call landed: the earnings-day lines of "What moved the stock", and credibility. */
export function callWrap(s: Session): { surprise: number; guidance: number; call: number; credBefore: number; credAfter: number; read: string; nextGuidance: number } {
  const r = s.records.at(-1)!;
  const log = s.history.at(-1);
  const parts = explainMove(r, STREET);
  const pick = (c: MoveCause) => parts.find((p) => p.cause === c)?.pct ?? 0;
  return {
    surprise: pick('surprise'),
    guidance: pick('guidance'),
    call: pick('call'),
    credBefore: r.credibilityBefore,
    credAfter: r.credibility,
    read: log?.call?.read ?? guideRead(r.guideChange, STREET),
    nextGuidance: r.nextGuidance,
  };
}

export function cfoMemo(s: Session): string {
  const r = s.records[s.records.length - 1]!;
  const before = s.records.length > 1 ? s.records[s.records.length - 2]!.credibility : 0.6;
  const g0 = grade(before);
  const g1 = grade(r.credibility);
  const cred =
    g1 === g0
      ? `Credibility holds at ${credScore(r.credibility)} (${g1}).`
      : r.credibility > before
        ? `Credibility up to ${credScore(r.credibility)} (${g1}).`
        : `Credibility down to ${credScore(r.credibility)} (${g1}).`;
  const read = guideRead(r.guideChange, STREET);
  const guide = read === 'cut' ? ' The Street read our guide as a cut.' : read === 'raise' ? ' The Street read our guide as a raise.' : '';
  const market = explainMove(r, STREET).find((p) => p.cause === 'market')!;
  const tail =
    r.events.length > 0
      ? `${nameIn(s, 'gc')} has the reserve set; the Street will watch for more.`
      : Math.abs(market.pct) > 0.02
        ? market.pct < 0
          ? 'The market move is out of our hands.'
          : 'The market did some of the lifting this time.'
        : r.surprise >= 0
          ? 'Keep the guide honest and this compounds.'
          : 'One more miss and they stop believing the guide.';
  return `${cred}${guide} ${tail}`;
}

export { ANALYSTS };
