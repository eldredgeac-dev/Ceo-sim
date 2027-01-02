/**
 * The valuation panel (design doc §10): your P/E against the rivals' and the sector's, what it would be
 * fair to pay for the growth the Street expects of you, and why you trade above or below the rivals.
 * Nothing here is an estimate of its own: it is the Street's valuation (engine/street.ts), read in P/E.
 */
import { ebitdaOf, pointsNow } from '../engine/restate';
import { PE_FLOOR } from '../engine/attribution';
import { clamp, mean, restatedEps } from '../engine/metrics';
import { fairValuePerShare } from '../engine/street';
import type { CompanyState, PeriodPoint, ValuationInputs } from '../engine/types';
import { roundToSum } from './bridges';
import { rivalSpec } from './rivals';
import { STREET, type Session } from './session';
import { dollars, midSentence, pct } from './format';

/** Trailing EPS counting only what the company still owns: the P/E a buyer of the stock sees. */
const epsOf = (s: CompanyState) => restatedEps(s);
export const peOf = (s: CompanyState): number | null => (epsOf(s) < PE_FLOOR ? null : s.street.price / epsOf(s));

/**
 * The EPS growth the Street expects a year. It expects operating profit to grow with volume and the
 * pipeline; plant costs and interest stay about the same, so profit after them grows faster.
 */
export function epsGrowth(s: CompanyState): number {
  const profit = (epsOf(s) * s.sharesOutstanding) / (1 - s.config.taxRate);
  const gearing = profit > 0 ? clamp(s.street.valuation.ttmEbitda / profit, 1, 2.2) : 1;
  return s.street.valuation.expectedGrowth * gearing;
}

export interface ValuationRow {
  id: string;
  name: string;
  /** P/E on the last four quarters' adjusted EPS; null when there is next to no EPS. */
  pe: number | null;
  growth: number;
  you?: boolean;
}

export type GapId = 'growth' | 'margin' | 'returns' | 'mix' | 'credibility' | 'leverage' | 'mood' | 'latest' | 'owed' | 'plants' | 'tax' | 'other';
export interface GapPart {
  id: GapId;
  label: string;
  /** Turns of P/E above (+) or below (−) the rivals, as shown: they add up to the gap. */
  turns: number;
}

export interface ValuationView {
  rows: ValuationRow[];
  you: ValuationRow;
  rivals: number;
  /** Your P/E and at least one rival's say something (EPS isn't next to nothing). Without it, show no comparison. */
  means: boolean;
  /** The same with every P/E counted, however thin the earnings: what the Street, funds and boards go by. */
  raw: { pe: number; fair: number; rivalGrowth: number };
  /** The whole group, you included, as an index would show it: total value over total earnings. */
  sector: number;
  /** The P/E your growth would earn at the rivals' price for growth, and what one point of growth is worth in turns. */
  fair: number;
  perPoint: number;
  rivalGrowth: number;
  /** Your P/E less the rivals'. */
  gap: number;
  parts: GapPart[];
  story: string;
  verdict: string;
}

const LABEL: Record<GapId, string> = {
  growth: 'Growth', margin: 'Profit margin', returns: 'Return on capital', mix: 'Business mix and targets', credibility: 'Credibility', leverage: 'Risk from debt',
  mood: 'Mood on the stock', latest: 'Latest quarter and R&D', owed: 'Net debt and its interest', plants: 'Plants wearing out', tax: 'Tax rate', other: 'Share count and small items',
};
/**
 * Earnings under this share of sales are next to nothing: a small change in them moves the P/E by many points, so it measures how close
 * to zero they are, not the price. Above it a high P/E is a real one, and is shown however high.
 */
export const THIN = 0.02;
/** Are these earnings ($ a share) enough for a P/E to mean something, against a year's sales ($M) and this many shares (M)? */
export const earnsEnough = (eps: number, shares: number, sales: number): boolean => eps >= PE_FLOOR && sales > 0 && (eps * shares) / sales >= THIN;
const salesOf = (s: CompanyState) => s.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);
/** A P/E worth showing and comparing. */
export const peMeans = (s: CompanyState): boolean => earnsEnough(epsOf(s), s.sharesOutstanding, salesOf(s));
/** What to say in its place. */
export function noPeText(s: CompanyState): string {
  const eps = epsOf(s);
  const share = (eps * s.sharesOutstanding) / Math.max(1, salesOf(s));
  return `Your P/E isn’t meaningful now. ${eps > 0 ? `You earned ${dollars(eps)} a share over the last four quarters, ${share < THIN ? `only ${pct(share, 1)} of sales` : 'too little for it to say anything'}.` : 'You made no profit over the last four quarters.'} It comes back when profits do.`;
}
const tenth = (x: number) => Math.round(x * 10) / 10 + 0;
const equity = (v: ValuationInputs) => fairValuePerShare(v, STREET).perShare * v.shares;

/** The turns in a company's mix that come from its units' margins. */
const marginTurns = (s: CompanyState) => {
  const [mix, raw] = [s.street.valuation.mix, s.street.parts.reduce((a, p) => a + p.weight * STREET.partsMarginSlope * (p.margin - STREET.partsReferenceMargin), 0)];
  return clamp(raw, -Math.abs(mix) - 1, Math.abs(mix) + 1);
};

/** Another company's valuation at your size, so that only what makes it different is left. */
function atSize(v: ValuationInputs, ebitda: number): ValuationInputs {
  const k = ebitda / Math.max(1, v.ttmEbitda);
  const x = (n: number | undefined) => (n ?? 0) * k;
  return { ...v, ttmEbitda: x(v.ttmEbitda), lastQuarterEbitda: x(v.lastQuarterEbitda), debt: x(v.debt), cash: x(v.cash), minCash: x(v.minCash), otherLiabilities: x(v.otherLiabilities), shares: x(v.shares), excessRd: x(v.excessRd), promised: x(v.promised), ventures: x(v.ventures), minorityEbitda: x(v.minorityEbitda) };
}

/** Why your P/E differs from one rival's, in logs: the rival's inputs swapped for yours, a group at a time. */
function against(you: CompanyState, them: CompanyState): Record<GapId, number> {
  const b = you.street.valuation;
  let v = atSize(them.street.valuation, b.ttmEbitda);
  let prev = Math.log(equity(v));
  const swap = (change: Partial<ValuationInputs>) => {
    v = { ...v, ...change };
    const now = Math.log(equity(v));
    const d = now - prev;
    prev = now;
    return d;
  };
  const none = { growth: 0, margin: 0, returns: 0 };
  const lead = b.standing ?? none;
  const stand = (x: Partial<typeof none>) => ({ ...none, ...v.standing, ...x });
  const growth = swap({ expectedGrowth: b.expectedGrowth, promised: b.promised, ventures: b.ventures, standing: stand({ growth: lead.growth }) });
  const margin = swap({ mix: v.mix + marginTurns(you) - marginTurns(them), standing: stand({ margin: lead.margin }) });
  const returns = swap({ standing: lead });
  const mix = swap({ mix: b.mix, focus: b.focus, investorDay: b.investorDay });
  const credibility = swap({ credibility: b.credibility, avgSurprise: b.avgSurprise, lowQuality: b.lowQuality });
  const leverage = swap({ leverage: b.leverage });
  const latest = swap({ lastQuarterEbitda: b.lastQuarterEbitda, excessRd: b.excessRd });
  // A listed unit's outside owners belong with what you own.
  const shared = swap({ minorityEbitda: b.minorityEbitda, minoritySpread: b.minoritySpread });
  const debt = swap({ debt: b.debt, cash: b.cash, minCash: b.minCash, otherLiabilities: b.otherLiabilities });
  const base = swap({ ...b });
  // The price over what the Street's own valuation says: the mood.
  const over = (s: CompanyState) => Math.log((s.street.price * s.sharesOutstanding) / equity(s.street.valuation));
  const mood = over(you) - over(them);
  // From EBITDA to EPS, as shares of EBITDA: the less is left for holders, the higher the P/E on the same price.
  const [mine, other] = [keeps(you), keeps(them)];
  const kept = (x: Keeps) => -Math.log(Math.max(0.02, 1 - x.wear - x.interest) * (1 - x.tax));
  const from = kept(other);
  const worn = kept({ ...other, wear: mine.wear });
  const owing = kept({ ...other, wear: mine.wear, interest: mine.interest });
  const plants = worn - from;
  const owed = debt + owing - worn;
  const tax = kept(mine) - owing;
  const named = { growth, margin, returns, mix: mix + shared, credibility, leverage, mood: mood + base, latest, owed, plants, tax };
  return { ...named, other: Math.log(peOf(you)! / peOf(them)!) - Object.values(named).reduce((a, x) => a + x, 0) };
}

interface Keeps { wear: number; interest: number; tax: number }
/** What plants, interest and tax take out of a year's EBITDA. */
function keeps(s: CompanyState): Keeps {
  const year = pointsNow(s).slice(-4);
  const sum = (f: (p: PeriodPoint) => number) => year.reduce((a, p) => a + f(p), 0);
  const ebitda = Math.max(1e-6, sum(ebitdaOf));
  return { wear: sum((p) => p.depreciation) / ebitda, interest: sum((p) => p.interest) / ebitda, tax: mean(year.map((p) => p.taxRate)) };
}

/** What a gap in logs is worth in turns: weights that make the parts add up to the gap exactly. */
const perLog = (mine: number, theirs: number) => (Math.abs(mine / theirs - 1) < 1e-6 ? mine : (mine - theirs) / Math.log(mine / theirs));

export function valuationView(s: Session): ValuationView | null {
  const mine = peOf(s.state);
  const theirs = s.rivals.filter((r) => peOf(r.state) !== null);
  if (mine === null || !theirs.length) return null;
  const real = theirs.filter((r) => peMeans(r.state));
  const means = peMeans(s.state) && real.length > 0;
  const shownOf = means ? real : theirs;
  const you: ValuationRow = { id: 'you', name: `${s.state.config.ticker} (you)`, pe: tenth(mine), growth: epsGrowth(s.state), you: true };
  const rows = [you, ...s.rivals.map((r): ValuationRow => { const pe = peOf(r.state); return { id: r.id, name: rivalSpec(r.id).short, pe: pe !== null && peMeans(r.state) ? tenth(pe) : null, growth: epsGrowth(r.state) }; })];
  const average = (rs: typeof theirs) => tenth(mean(rs.map((r) => peOf(r.state)!)));
  const rivals = average(shownOf);
  const all = [s.state, ...s.rivals.map((r) => r.state)];
  const sector = tenth(all.reduce((a, c) => a + c.street.price * c.sharesOutstanding, 0) / Math.max(1, all.reduce((a, c) => a + epsOf(c) * c.sharesOutstanding, 0)));
  // What a point more of EPS growth adds to your P/E, on the Street's own numbers.
  const v = s.state.street.valuation;
  const mid = { ...v, expectedGrowth: 0.03 };
  const gearing = Math.max(1, v.expectedGrowth ? epsGrowth(s.state) / v.expectedGrowth : 1.5);
  const perPoint = (mine * (equity({ ...mid, expectedGrowth: 0.04 }) / equity(mid) - 1)) / gearing;
  const rivalGrowth = mean(shownOf.map((r) => epsGrowth(r.state)));
  // The Street pays for growth only within limits (engine: evMultiple).
  const paid = (g: number) => clamp(g, -0.05, 0.16);
  const fairTo = (rs: typeof theirs) => tenth(Math.max(5, average(rs) + 100 * perPoint * (paid(you.growth) - mean(rs.map((r) => paid(epsGrowth(r.state)))))));
  const fair = fairTo(shownOf);
  const gap = tenth(you.pe! - rivals);
  const logs = shownOf.map((r) => { const k = perLog(mine, peOf(r.state)!); return Object.fromEntries(Object.entries(against(s.state, r.state)).map(([id, x]) => [id, x * k])) as Record<GapId, number>; });
  const ids = Object.keys(LABEL) as GapId[];
  const shown = roundToSum(ids.map((id) => mean(logs.map((x) => x[id]))), gap, 0.1);
  // One that reads as 0.0 explains nothing. The rest still add up.
  const parts = ids.map((id, i): GapPart => ({ id, label: LABEL[id], turns: shown[i]! })).filter((p) => Math.abs(p.turns) > 0.05);
  return { rows, you, rivals, means, raw: { pe: you.pe!, fair: fairTo(theirs), rivalGrowth: mean(theirs.map((r) => epsGrowth(r.state))) }, sector, fair, perPoint, rivalGrowth, gap, parts, story: gapStory(gap, parts), verdict: verdict(you.pe!, fair, [...parts].sort((a, b) => b.turns - a.turns)[0]) };
}

const turns = (x: number) => Math.abs(x).toFixed(1);
const WHY: Record<GapId, [up: string, down: string]> = {
  growth: ['you are growing faster, and the Street expects more of it', 'you are growing more slowly, and the Street expects less'],
  margin: ['your profit margins are better', 'your profit margins are thinner'],
  returns: ['you earn more on the money in the business', 'you earn less on the money in the business'],
  mix: ['the Street likes your mix of businesses and your targets', 'the Street likes your mix of businesses and your targets less'],
  credibility: ['the Street trusts your numbers more', 'the Street trusts your numbers less'],
  leverage: ['you carry less debt', 'you carry more debt'],
  mood: ['the market is keener on your stock', 'the market has cooled on your stock'],
  latest: ['your latest quarter and your R&D look better', 'your latest quarter and your R&D look weaker'],
  owed: ['what you owe, and its interest, leaves your holders with more value for each $1 of EPS', 'what you owe, and its interest, leaves your holders with less value for each $1 of EPS'],
  plants: ['worn-out plants take more out of your EPS, so the same price is more times earnings', 'worn-out plants take less out of your EPS, so the same price is fewer times earnings'],
  tax: ['tax takes more out of your EPS', 'tax takes less out of your EPS'],
  other: ['of your share count and small items', 'of your share count and small items'],
};

/** "You trade 2.4 turns above your rivals, mostly because the Street expects more growth from you (+1.9). Debt takes off 0.4." */
function gapStory(gap: number, parts: GapPart[]): string {
  const side = gap >= 0 ? 1 : -1;
  const by = (dir: number) => parts.filter((p) => p.turns * dir > 0.05).sort((a, b) => dir * (b.turns - a.turns));
  const lead = by(side)[0];
  const back = by(-side).find((p) => Math.abs(p.turns) >= 0.25);
  const signed = (p: GapPart) => `${p.turns > 0 ? '+' : '−'}${turns(p.turns)}`;
  const head = Math.abs(gap) < 0.25 ? 'Your P/E is about level with your rivals’.' : `Your P/E is ${turns(gap)} ${side > 0 ? 'above' : 'below'} your rivals’`;
  if (Math.abs(gap) < 0.25) {
    const [up, down] = [by(1)[0], by(-1)[0]];
    return up && down ? `${head} ${up.label} helps (${signed(up)}) and ${midSentence(down.label)} hurts (${signed(down)}).` : head;
  }
  const why = lead ? `, ${Math.abs(lead.turns) >= Math.abs(gap) / 2 ? 'mostly' : 'partly'} because ${WHY[lead.id][side > 0 ? 0 : 1]} (${signed(lead)})` : '';
  return `${head}${why}.${back ? ` ${back.label} pulls the other way (${signed(back)}).` : ''}`;
}

function verdict(pe: number, fair: number, top?: GapPart): string {
  const paying = !top || top.turns < 0.25 ? 'something else' : { growth: 'something else', margin: 'your margins', returns: 'your returns', mix: 'your mix of businesses and your targets', credibility: 'trust', leverage: 'a safe balance sheet', mood: 'the mood on the stock', latest: 'a strong latest quarter and your R&D', owed: 'how little you owe', plants: 'profit before the wear on your plants', tax: 'something else', other: 'something else' }[top.id];
  const off = pe / fair - 1;
  return Math.abs(off) < 0.06 ? 'You trade about where your growth says you should.' : off > 0 ? `You trade above what your growth alone would earn. Holders are paying for ${paying}, and that can go.` : 'You trade below what your growth would earn. Win back what holds you down and the stock has room to rise.';
}
