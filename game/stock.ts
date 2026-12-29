/**
 * What the stock does to the company (design doc §10): it isn't only a score. A falling stock drags on
 * morale and shrinks the grants people hold, makes good people harder to hire and easier to poach, brings
 * investors to the door, and makes your shares a dear way to pay for a deal. A strong one does the reverse.
 */
import { clamp, mean } from '../engine/metrics';
import { pct, pctDelta } from './format';
import { peerTsr } from './rivals';
import type { Session } from './session';

/** Price change over the last 4 quarters. */
export function stockYear(s: Pick<Session, 'state' | 'records'>): number {
  const now = s.state.street.price;
  const then = s.records.length >= 4 ? s.records[s.records.length - 4]!.price : s.state.initialPrice;
  return then > 0 ? now / then - 1 : 0;
}

/** The rivals' average price change over the same quarters. */
export function rivalYear(s: Pick<Session, 'rivals'>): number {
  const xs = s.rivals.map((r) => r.prices.at(-1)! / (r.prices.at(-5) ?? r.prices[0]!) - 1).filter(Number.isFinite);
  return xs.length ? mean(xs) : 0;
}

/** Your year on the market, half on its own and half against the rivals: what recruits and headhunters go by. */
export const momentum = (s: Pick<Session, 'state' | 'records' | 'rivals'>) => {
  const own = stockYear(s);
  return clamp(0.5 * own + 0.5 * (own - rivalYear(s)), -0.5, 0.5);
};

/** Morale points: people read the ticker too. */
export const stockMorale = (year: number) => clamp(25 * year, -8, 6);
/** Recruiting speed. */
export const stockRecruiting = (m: number) => 1 + clamp(0.4 * m, -0.15, 0.12);
/** Points on the competence of the executives who will talk to you. */
export const stockCandidates = (m: number) => clamp(20 * m, -6, 5);
/** Odds that a rival hires away an unhappy executive, against normal. */
export const stockPoaching = (m: number) => 1 - clamp(2 * m, -0.6, 0.4);
/** What a strong or weak stock takes off (or adds to) the discount on new shares. */
export const stockCurrency = (m: number) => -clamp(0.08 * m, -0.03, 0.02);

/** Total return since you took over, less the rivals'. */
export function tsrGap(s: Session): number {
  if (s.quarter < 4) return 0;
  return (s.state.tsrUnits * s.state.street.price) / s.state.initialPrice - peerTsr(s.rivals, s.quarter);
}

/** How hard investors press you, 0 to 1: how far you lag the rivals over the year and since you began, and targets you missed. */
export function investorPressure(s: Session): number {
  if (s.quarter < 4) return 0;
  return clamp(0.25 - 1.5 * tsrGap(s) - 0.8 * (stockYear(s) - rivalYear(s)) + ((s.flags.activistUntil ?? -1) >= s.quarter ? 0.3 : 0), 0, 1);
}
/** How often an activist card comes up, against an ordinary card. */
export const activistWeight = (s: Session) => (s.quarter < 4 ? 0 : 0.1 + 2.8 * investorPressure(s));

export interface StockEffect {
  id: 'morale' | 'grants' | 'hiring' | 'pressure' | 'deals';
  label: string;
  value: string;
  tone: 'gain' | 'loss' | 'muted';
  note: string;
}

const toneOf = (x: number, floor: number) => (x > floor ? 'gain' : x < -floor ? 'loss' : 'muted') as StockEffect['tone'];

/** What the stock is doing to the company now, one line each. `grants` is where the staff's grants stand (workforce.ts). */
export function stockEffects(s: Session, grants: { underwater: number }, discount: number): { lead: string; rows: StockEffect[] } {
  const [year, them, m] = [stockYear(s), rivalYear(s), momentum(s)];
  const mor = Math.round(stockMorale(year));
  const hire = stockRecruiting(m) - 1;
  const press = investorPressure(s);
  const level = press >= 0.6 ? 'High' : press >= 0.3 ? 'Some' : 'Low';
  const since = s.quarter >= 4 ? 'over the last year' : 'since you started';
  const rows: StockEffect[] = [
    { id: 'morale', label: 'Morale', value: mor === 0 ? 'No effect' : `${mor > 0 ? '+' : '−'}${Math.abs(mor)}`, tone: toneOf(mor, 0), note: 'Everyone here owns some stock. They watch it.' },
    { id: 'grants', label: 'Stock grants', value: grants.underwater > 0.005 ? `${pct(grants.underwater)} under water` : 'In the money', tone: grants.underwater > 0.25 ? 'loss' : grants.underwater > 0.005 ? 'muted' : 'gain', note: 'Grants under water don’t hold people. More of them leave.' },
    { id: 'hiring', label: 'Hiring and poaching', value: Math.abs(hire) < 0.005 ? 'No effect' : `${pctDelta(hire, 0)} speed`, tone: toneOf(hire, 0.005), note: hire < -0.005 ? 'Good people join winners. Rivals call yours.' : 'Good people join winners. Your executives stay put.' },
    { id: 'pressure', label: 'Investor pressure', value: s.quarter < 4 ? 'None yet' : level, tone: s.quarter < 4 || level === 'Some' ? 'muted' : level === 'High' ? 'loss' : 'gain', note: s.quarter < 4 ? 'Investors give a new CEO a year.' : level === 'High' ? 'Activists look for stocks like this one.' : level === 'Some' ? 'Lag the rivals for longer and an activist may come.' : 'Since you started, you have kept up with the rivals, so they leave you alone.' },
    { id: 'deals', label: 'Paying for deals in stock', value: `${pct(discount, 1)} discount`, tone: discount >= 0.06 ? 'loss' : 'muted', note: 'New shares sell below today’s price. A strong stock buys more with fewer of them.' },
  ];
  return { lead: `Your stock is ${Math.abs(year) < 0.0005 ? 'flat' : `${year > 0 ? 'up' : 'down'} ${pctDelta(Math.abs(year), 0).slice(1)}`} ${since}. The rivals’ are ${Math.abs(them) < 0.005 ? 'flat' : `${them > 0 ? 'up' : 'down'} ${pctDelta(Math.abs(them), 0).slice(1)}`}.`, rows };
}
