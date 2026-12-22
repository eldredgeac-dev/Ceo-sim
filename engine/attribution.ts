import type { QuarterRecord, StreetParams, ValuationInputs } from './types';
import { fairValuePerShare } from './street';

/**
 * "What moved the stock": split one quarter's price move into causes.
 *
 * Price = fair value x e^sentiment. The fair-value part is split by swapping the Street's
 * valuation inputs from last quarter's to this quarter's one group at a time; the sentiment part
 * is already recorded by cause. The soft cap on big moves scales every cause alike. The pieces
 * add up exactly to the quarter's price return.
 */
export type MoveCause =
  | 'market' // market multiple, rates and the macro cycle
  | 'earnings' // run-rate EBITDA
  | 'growth' // the Street's growth outlook
  | 'mix' // sum of the parts: which units earn the EBITDA
  | 'quality' // EPS growth from buybacks, tax or one-timers
  | 'balanceSheet' // cash, debt, reserves, share count
  | 'credibility' // credibility and sandbagging discount
  | 'surprise' // EPS beat or miss
  | 'guidance' // next quarter's guide vs the Street's pre-call view
  | 'call' // the earnings call: tone and answers
  | 'events' // litigation, recalls, failed programs
  | 'news' // news beyond the numbers (deal rumors, an investor day, a voluntary recall)
  | 'exec' // executive departures and hires
  | 'reversion' // last quarter's over- or under-reaction fading
  | 'noise'; // company-specific trading noise

export interface MoveContribution {
  cause: MoveCause;
  /** Contribution in price-return terms (0.012 = +1.2 percentage points). */
  pct: number;
}

const GROUPS: [MoveCause, (keyof ValuationInputs)[]][] = [
  ['market', ['regime', 'baseMultiple', 'marketFactor']],
  ['earnings', ['ttmEbitda', 'lastQuarterEbitda', 'excessRd']],
  ['growth', ['expectedGrowth']],
  ['mix', ['mix']],
  ['quality', ['lowQuality']],
  ['credibility', ['credibility', 'avgSurprise']],
  ['balanceSheet', ['debt', 'cash', 'minCash', 'otherLiabilities', 'shares', 'leverage']],
];

export function explainMove(r: QuarterRecord, sp: StreetParams): MoveContribution[] {
  const logs: [MoveCause, number][] = [];
  let v: ValuationInputs = { ...r.valuationBefore };
  let prev = Math.log(fairValuePerShare(v, sp).perShare);
  for (const [cause, keys] of GROUPS) {
    const next = { ...v } as Record<string, unknown>;
    for (const k of keys) next[k] = r.valuation[k];
    v = next as unknown as ValuationInputs;
    const now = Math.log(fairValuePerShare(v, sp).perShare);
    logs.push([cause, now - prev]);
    prev = now;
  }
  const s = r.sentimentMove;
  logs.push(
    ['surprise', s.surprise],
    ['guidance', s.guidance ?? 0],
    ['call', s.call ?? 0],
    ['events', s.events],
    ['news', s.news ?? 0],
    ['exec', s.exec ?? 0],
    ['reversion', s.reversion],
    ['noise', s.noise],
  );

  const capped = Math.log(1 + r.priceReturn);
  const raw = logs.reduce((a, [, x]) => a + x, 0);
  const capScale = Math.abs(raw) > 1e-12 ? capped / raw : 1;
  const toPct = Math.abs(capped) > 1e-12 ? r.priceReturn / capped : 1;
  return logs.map(([cause, x]) => ({ cause, pct: x * capScale * toPct }));
}
