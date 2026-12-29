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
  | 'ventures' // new businesses in development, and young units valued on their sales
  | 'mix' // sum of the parts: which units earn the EBITDA
  | 'quality' // EPS growth from buybacks, tax or one-timers
  | 'balanceSheet' // cash, debt, reserves, share count
  | 'standing' // growth, margin and returns against the rivals
  | 'credibility' // credibility and sandbagging discount
  | 'investorDay' // three-year targets: set, tracked, hit or missed
  | 'surprise' // EPS beat or miss
  | 'guidance' // next quarter's guide vs the Street's pre-call view
  | 'call' // the earnings call: tone and answers
  | 'events' // litigation, recalls, failed programs
  | 'news' // news beyond the numbers (deal rumors, an investor day, a voluntary recall)
  | 'exec' // executive departures and hires
  | 'credit' // a change of credit rating
  | 'deal' // a business bought, at its price
  | 'financing' // how it was paid for
  | 'exit' // a unit sold, spun off or part-listed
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
  ['growth', ['expectedGrowth', 'promised']],
  ['ventures', ['ventures']],
  ['mix', ['mix', 'focus']],
  ['quality', ['lowQuality']],
  ['standing', ['standing']],
  ['credibility', ['credibility', 'avgSurprise']],
  ['investorDay', ['investorDay']],
  ['balanceSheet', ['debt', 'cash', 'minCash', 'otherLiabilities', 'shares', 'leverage', 'minorityEbitda', 'minoritySpread']],
];

export function explainMove(r: QuarterRecord, sp: StreetParams): MoveContribution[] {
  const logs: [MoveCause, number][] = [];
  let v: ValuationInputs = { ...r.valuationBefore };
  let prev = Math.log(fairValuePerShare(v, sp).perShare);
  // A deal or an exit first: the rest is then measured on the company it left.
  for (const step of r.portfolio ?? []) {
    v = { ...step.valuation };
    const now = Math.log(fairValuePerShare(v, sp).perShare);
    logs.push([step.cause, now - prev]);
    prev = now;
  }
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
    ['credit', s.credit ?? 0],
    ['deal', s.deal ?? 0],
    ['financing', s.financing ?? 0],
    ['reversion', s.reversion + (s.rerateFade ?? 0)],
    ['noise', s.noise],
  );

  const capped = Math.log(1 + r.priceReturn);
  const raw = logs.reduce((a, [, x]) => a + x, 0);
  const capScale = Math.abs(raw) > 1e-12 ? capped / raw : 1;
  const toPct = Math.abs(capped) > 1e-12 ? r.priceReturn / capped : 1;
  const byCause = new Map<MoveCause, number>();
  for (const [cause, x] of logs) byCause.set(cause, (byCause.get(cause) ?? 0) + x);
  return [...byCause].map(([cause, x]) => ({ cause, pct: x * capScale * toPct }));
}

// ------------------------------------------------------------------ price = EPS x P/E

/** Trailing EPS below this ($ a share, over four quarters) has no meaningful P/E: the split treats it as this much. */
export const PE_FLOOR = 0.25;

/** What a change in the P/E is made of. */
export type PeCause = 'deal' | 'financing' | 'credit' | 'growth' | 'standing' | 'credibility' | 'investorDay' | 'quality' | 'market' | 'sentiment';
export const PE_CAUSES: PeCause[] = ['deal', 'financing', 'credit', 'growth', 'standing', 'credibility', 'investorDay', 'quality', 'market', 'sentiment'];

/** The finer causes inside each P/E part, for the detail behind a bar. */
export type PeDetail =
  | Exclude<MoveCause, 'earnings' | 'balanceSheet'>
  | 'momentum' // the latest quarter running ahead of (or behind) the trailing year
  | 'dealReaction' // the announcement itself, beyond the numbers
  | 'dealEps' // EPS a deal or an exit adds or takes, which the price already had
  | 'research' // R&D and program spend the Street treats as investment
  | 'cashEarnings' // EPS that moved more (or less) than cash earnings per share
  | 'cap'; // a very big move, spread over the next quarters

export interface PriceSplit {
  /** The quarter's log price move. */
  total: number;
  /** Trailing four-quarter adjusted EPS, and the P/E on it, before and after. */
  epsBefore: number;
  epsAfter: number;
  peBefore: number;
  peAfter: number;
  /** Log move from EPS and from the P/E: they add up exactly to `total`. */
  eps: number;
  pe: number;
  /** The P/E part by cause (adds up exactly to `pe`), each with its details. */
  causes: Record<PeCause, number>;
  details: Record<PeCause, [PeDetail, number][]>;
}

/**
 * Price = EPS x P/E, on trailing four-quarter adjusted EPS, in logs. The EPS part is the change in
 * trailing EPS. The rest is the P/E: the same input swaps as explainMove, with the valuation's own
 * reading of earnings set against EPS. Where cash earnings per share moved less than EPS did (tax,
 * buybacks paid for with debt, depreciation), the difference is EPS quality.
 */
export function splitPrice(r: QuarterRecord, sp: StreetParams): PriceSplit {
  let v: ValuationInputs = { ...r.valuationBefore };
  let prev = Math.log(fairValuePerShare(v, sp).perShare);
  const swap = (change: Partial<ValuationInputs>) => {
    v = { ...v, ...change };
    const now = Math.log(fairValuePerShare(v, sp).perShare);
    const move = now - prev;
    prev = now;
    return move;
  };
  const b = r.valuation;
  // A deal or an exit first, priced as a whole: what it does to EPS is known and already in the price.
  const step = { deal: 0, financing: 0, exit: 0 };
  for (const x of r.portfolio ?? []) step[x.cause] += swap(x.valuation);
  const a = v;
  // The trailing year next, with the latest quarter in the same proportion as before; then its own momentum.
  const market = swap({ regime: b.regime, baseMultiple: b.baseMultiple, marketFactor: b.marketFactor });
  const cash = swap({ ttmEbitda: b.ttmEbitda, lastQuarterEbitda: a.ttmEbitda > 0 ? (a.lastQuarterEbitda * b.ttmEbitda) / a.ttmEbitda : b.lastQuarterEbitda });
  const momentum = swap({ lastQuarterEbitda: b.lastQuarterEbitda });
  const research = swap({ excessRd: b.excessRd });
  const growth = swap({ expectedGrowth: b.expectedGrowth, promised: b.promised });
  const ventures = swap({ ventures: b.ventures });
  const mix = swap({ mix: b.mix, focus: b.focus });
  const quality = swap({ lowQuality: b.lowQuality });
  const standing = swap({ standing: b.standing });
  const credibility = swap({ credibility: b.credibility, avgSurprise: b.avgSurprise });
  const investorDay = swap({ investorDay: b.investorDay });
  const balanceSheet = swap({ debt: b.debt, cash: b.cash, minCash: b.minCash, otherLiabilities: b.otherLiabilities, shares: b.shares, leverage: b.leverage, minorityEbitda: b.minorityEbitda, minoritySpread: b.minoritySpread });

  const total = Math.log(1 + r.priceReturn);
  const price = r.price;
  const before = price / (1 + r.priceReturn);
  const eps = Math.log(Math.max(PE_FLOOR, r.ttmEps) / Math.max(PE_FLOOR, r.ttmEpsBefore));
  // The same change on a like-for-like basis. The rest of it came with a deal or an exit, whose price move is its own bar.
  const like = r.ttmEpsRestated ? Math.log(Math.max(PE_FLOOR, r.ttmEpsRestated[1]) / Math.max(PE_FLOOR, r.ttmEpsRestated[0])) : eps;
  const m = r.sentimentMove;
  const details: PriceSplit['details'] = {
    deal: [['deal', step.deal], ['exit', step.exit], ['dealReaction', m.deal ?? 0], ['dealEps', like - eps]],
    financing: [['financing', step.financing + (m.financing ?? 0)]],
    credit: [['credit', m.credit ?? 0]],
    growth: [['growth', growth], ['ventures', ventures], ['mix', mix], ['momentum', momentum], ['research', research]],
    standing: [['standing', standing]],
    credibility: [['surprise', m.surprise], ['guidance', m.guidance ?? 0], ['credibility', credibility], ['call', m.call ?? 0], ['exec', m.exec ?? 0]],
    investorDay: [['investorDay', investorDay]],
    quality: [['quality', quality], ['cashEarnings', cash + balanceSheet - like]],
    market: [['market', market]],
    // What the cap holds back stays in sentiment (sim.ts), so it belongs here.
    sentiment: [['events', m.events], ['news', m.news ?? 0], ['reversion', m.reversion + (m.rerateFade ?? 0)], ['noise', m.noise], ['cap', total - r.rawLogMove]],
  };
  const causes = Object.fromEntries(PE_CAUSES.map((k) => [k, details[k].reduce((s, [, x]) => s + x, 0)])) as Record<PeCause, number>;
  return {
    total,
    epsBefore: r.ttmEpsBefore,
    epsAfter: r.ttmEps,
    peBefore: before / Math.max(PE_FLOOR, r.ttmEpsBefore),
    peAfter: price / Math.max(PE_FLOOR, r.ttmEps),
    eps,
    pe: total - eps,
    causes,
    details,
  };
}
