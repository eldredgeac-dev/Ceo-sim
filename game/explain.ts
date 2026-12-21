/** Turns a played quarter into the earnings-call numbers and the "What moved the stock" story. */
import { explainMove, type MoveCause } from '../engine/attribution';
import type { EventKind, MacroRegime, QuarterRecord } from '../engine/types';
import { STREET, autopilotDecisions, streetSetup, type Session } from './session';
import { ANALYSTS, type AnalystId } from './people';
import { capitalize, dollars, grade, money } from './format';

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

function label(cause: MoveCause | 'luck', pts: number, r: QuarterRecord, news?: string): string {
  const up = pts >= 0;
  switch (cause) {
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
    case 'balanceSheet':
      return 'Balance sheet';
    case 'credibility':
      return 'Credibility';
    case 'surprise':
      return up ? 'EPS beat' : 'EPS miss';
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

/** Noun phrases for the one-line story. */
function phrase(cause: MoveCause | 'other' | 'luck', up: boolean, r: QuarterRecord, news?: string): string {
  switch (cause) {
    case 'luck':
      return up ? 'good luck in demand, costs and trading' : 'bad luck in demand, costs and trading';
    case 'market':
      if (up) return 'a market rally';
      return r.regime === 'late' ? 'rate fears across industrials' : r.regime === 'recession' ? 'recession fears' : 'a market pullback';
    case 'earnings':
      return up ? 'higher run-rate earnings' : 'lower run-rate earnings';
    case 'growth':
      return up ? 'a better growth outlook' : 'a weaker growth outlook';
    case 'balanceSheet':
      return up ? 'a stronger balance sheet' : 'a weaker balance sheet';
    case 'credibility':
      return up ? 'better credibility' : 'lost credibility';
    case 'surprise':
      return up ? 'the EPS beat' : 'the EPS miss';
    case 'events':
      return `the ${(r.events[0] ? EVENT_NAME[r.events[0].kind] : 'adverse event').toLowerCase()}`;
    case 'news':
      return news && news.length <= 28 ? `the ${news.charAt(0).toLowerCase()}${news.slice(1)}` : up ? 'good news' : 'bad news';
    case 'reversion':
      return up ? 'last quarter’s selling easing' : 'last quarter’s rally fading';
    case 'noise':
      return up ? 'buying interest' : 'selling pressure';
    case 'other':
      return 'smaller effects';
  }
}

/** Rows in "What moved it" (one more when market and luck have their own lines). */
const MAX_ROWS = 6;
const MIN_PTS = 0.0005;

/** Causes that are not the player's doing, always shown on their own line. */
const OUTSIDE = new Set(['market', 'luck']);

/**
 * The rows of the "What moved it" chart: they add up exactly to the price change. With `moved`
 * (the quarter replayed without company-specific luck, by cause, plus the luck itself), the market
 * and luck always get their own lines, so randomness is labeled, not hidden in other rows.
 */
export function moveRows(r: QuarterRecord, news?: string, moved?: { cause: string; pct: number }[]): MoveRow[] {
  const parts = (moved ?? explainMove(r, STREET)) as { cause: MoveCause | 'luck'; pct: number }[];
  const fixed = moved ? parts.filter((p) => OUTSIDE.has(p.cause)) : [];
  const significant = parts
    .filter((p) => !fixed.includes(p) && Math.abs(p.pct) >= MIN_PTS)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  // Market and luck take their own rows; keep room for four other causes and "everything else".
  const shown = [...fixed, ...significant.slice(0, MAX_ROWS - 1 - (fixed.length ? 1 : 0))];
  const restTotal = parts.filter((p) => !shown.includes(p)).reduce((a, p) => a + p.pct, 0);
  const rows: MoveRow[] = shown.map((p) => ({ cause: p.cause, label: label(p.cause, p.pct, r, news), pts: p.pct }));
  if (Math.abs(restTotal) >= MIN_PTS) rows.push({ cause: 'other', label: 'Everything else', pts: restTotal });
  // Positives first (largest first), then negatives (smallest first), as on the design.
  const pos = rows.filter((x) => x.pts >= 0).sort((a, b) => b.pts - a.pts);
  const neg = rows.filter((x) => x.pts < 0).sort((a, b) => b.pts - a.pts);
  return [...pos, ...neg];
}

export function moveStory(r: QuarterRecord, rows: MoveRow[], news?: string): string {
  const up = r.priceReturn >= 0;
  const topPos = rows.filter((x) => x.pts > 0 && x.cause !== 'other').sort((a, b) => b.pts - a.pts)[0];
  const topNeg = rows.filter((x) => x.pts < 0 && x.cause !== 'other').sort((a, b) => a.pts - b.pts)[0];
  if (up) {
    const lead = topPos ? capitalize(phrase(topPos.cause, true, r, news)) : 'Small moves';
    return `${lead} lifted the stock${topNeg ? `, more than offsetting ${phrase(topNeg.cause, false, r, news)}` : ''}.`;
  }
  const lead = topNeg ? capitalize(phrase(topNeg.cause, false, r, news)) : 'Small moves';
  return `${lead} pulled the stock down${topPos ? `, outweighing ${phrase(topPos.cause, true, r, news)}` : ''}.`;
}

// ------------------------------------------------------------------ earnings call

export interface CallSummary {
  eps: number;
  consensus: number;
  epsBeat: boolean;
  revenue: number;
  revenueEstimate: number;
  revenueBeat: boolean;
  guidanceLine: string;
  analyst: AnalystId;
  question: string;
}

export function callSummary(s: Session): CallSummary {
  const r = s.records[s.records.length - 1]!;
  const est = s.revenueEstimates[s.revenueEstimates.length - 1]!;
  const eps = r.income.adjustedEps;
  const revenue = r.income.revenue;
  const next = streetSetup(s.state, autopilotDecisions(s.state, s.policy));
  const lo = next.guidance * 0.98;
  const hi = next.guidance * 1.02;
  const epsBeat = r.surprise >= 0;
  const revenueBeat = revenue >= est;
  let analyst: AnalystId = 'priya';
  let question: string;
  if (r.events.length > 0) {
    analyst = 'elena';
    question = `“The ${EVENT_NAME[r.events[0]!.kind].toLowerCase()} cost ${money(r.events[0]!.charge)}. Is that the end of it, or should we model more?”`;
  } else if (epsBeat && !revenueBeat) {
    question = '“You beat on EPS but missed on revenue. How much of the beat is cost, and how much is real demand?”';
  } else if (!epsBeat) {
    question = '“That’s a miss against your own guidance. What changed inside the quarter, and why should we trust the next guide?”';
  } else if (r.netDebtToEbitda > 2.3) {
    analyst = 'elena';
    question = `“Leverage is ${r.netDebtToEbitda.toFixed(1)}x. What’s your plan if the cycle turns?”`;
  } else if (r.bookToBill > 1.02) {
    analyst = 'tom';
    question = '“Bookings ran ahead of revenue. Is that pricing, share gains or customers pulling orders forward?”';
  } else {
    analyst = 'tom';
    question = '“A clean beat. Where would you put the next dollar: the pipeline, buybacks or a deal?”';
  }
  return {
    eps,
    consensus: r.consensus,
    epsBeat,
    revenue,
    revenueEstimate: est,
    revenueBeat,
    guidanceLine: `Next quarter you guide ${dollars(lo)}–${dollars(hi).slice(1)} a share.`,
    analyst,
    question,
  };
}

export function cfoMemo(s: Session): string {
  const r = s.records[s.records.length - 1]!;
  const before = s.records.length > 1 ? s.records[s.records.length - 2]!.credibility : 0.6;
  const g0 = grade(before);
  const g1 = grade(r.credibility);
  const cred = g1 === g0 ? `Credibility holds at ${g1}.` : r.credibility > before ? `Credibility up to ${g1}.` : `Credibility down to ${g1}.`;
  const market = explainMove(r, STREET).find((p) => p.cause === 'market')!;
  const tail =
    r.events.length > 0
      ? 'Ray has the reserve set; the Street will watch for more.'
      : Math.abs(market.pct) > 0.02
        ? market.pct < 0
          ? 'The market move is out of our hands.'
          : 'The market did some of the lifting this time.'
        : r.surprise >= 0
          ? 'Keep the guide honest and this compounds.'
          : 'One more miss and they stop believing the guide.';
  return `${cred} ${tail}`;
}

export { ANALYSTS };
