/**
 * Build it or buy it (design doc §5.3, §7): the company for sale next to the best idea in your own labs, on the five things that
 * differ. Everything comes from the same forecasts as the deal screen and the lab's own card.
 */
import { centUnit, debtMove, epsDelta, money, multiple, pct, quarterTag } from './format';
import { initiativeDef, planCost } from './initiatives';
import { SYNERGY_QUARTERS } from './mna';
import { launchCost, oddsShown, ventureCase, ventureSunk } from './launch';
import { industryOf } from './industries';
import { lengthOf } from './length';
import type { DealPick, DealRead, Offer } from './mna';
import type { Session } from './session';
import { kinOf } from './units';
import { ideasNow } from './ventures';

export interface BuildBuy {
  buy: string;
  build: string;
  rows: { id: 'cost' | 'time' | 'risk' | 'debt' | 'eps' | 'later' | 'sales'; label: string; buy: string; build: string; /** Which one is better on this line. */ better?: 'buy' | 'build' }[];
  /** What the choice comes down to. */
  text: string;
}

/** Null when the labs have nothing that could open in time. */
export function buildOrBuy(s: Session, o: Offer, p: DealPick, r: DealRead): BuildBuy | null {
  const open = ideasNow(s).filter((v) => s.quarter + initiativeDef(v.id).duration < lengthOf(s) - 2);
  const there = industryOf(o.own)?.id;
  const idea = open.find((v) => (there ? v.industry === there : !v.industry && v.home === kinOf(o.unitId))) ?? open.find((v) => !there === !v.industry) ?? open[0];
  if (!idea) return null;
  const def = initiativeDef(idea.id);
  const cost = planCost(s, def);
  const c = ventureCase(s, idea.id, 'own');
  const odds = oddsShown(s, idea.id);
  const lost = ventureSunk(s, idea.id);
  const spend = cost.opex + launchCost(s, idea.id);
  const fails = 1 - (odds.lo + odds.hi) / 2;
  const first = c.effects.slice(0, 4).reduce((a, x) => a + x, 0);
  const third = c.effects.slice(8, 12).reduce((a, x) => a + x, 0);
  const pick = (buy: number, build: number, gap: number) => (Math.abs(buy - build) < gap ? {} : { better: buy > build ? ('buy' as const) : ('build' as const) });
  const rows: BuildBuy['rows'] = [
    { id: 'cost', label: 'Cost', buy: money(r.price), build: `${money(spend)}, over ${def.duration} quarters`, ...pick(-r.price, -spend, 1) },
    { id: 'sales', label: 'Sales a year', buy: `${money(o.revenue)} now`, build: `${money(c.sales)} in your last year, if it works`, ...pick(o.revenue, c.sales, 1) },
    { id: 'time', label: 'Time', buy: `Yours now. Savings by ${quarterTag(s.quarter + SYNERGY_QUARTERS)}`, build: `Opens ${quarterTag(s.quarter + def.duration)} at the earliest`, better: 'buy' },
    { id: 'risk', label: 'What can go wrong', buy: `${pct(r.overpay)} odds you overpay`, build: `${pct(fails)} odds it fails, and ${money(lost.total)} is gone` },
    { id: 'debt', label: 'Net debt / EBITDA', buy: debtMove(r.leverage.before, r.leverage.after), build: 'Hardly moves', better: 'build' },
    { id: 'eps', label: 'EPS, next year', buy: epsDelta(r.eps4), build: epsDelta(first), ...pick(r.eps4, first, centUnit()) },
    { id: 'later', label: 'EPS, in year 3', buy: epsDelta(r.epsY3), build: `${epsDelta(third)}, if it works`, ...pick(r.epsY3, third * (1 - fails), centUnit()) },
  ];
  const risky = r.overpay > 0.55;
  const text = r.leverage.after > 2.6 ? 'Buying would stretch your debt. Building costs less, but you wait, and it may come to nothing.' : risky ? 'The price looks steep. Building costs less up front, but it may come to nothing.' : `Buying gets you ${money(o.revenue)} of sales today for a lot of money. Building risks little and could grow for years, if it works.`;
  return { buy: `Buy ${o.name}`, build: `Build ${idea.unit.name}`, rows, text };
}
