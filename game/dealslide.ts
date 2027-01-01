/**
 * The deal slide (design doc §5.3): what you bought or left, the cash it took or brought in, what you did with that cash, and
 * what all of it does to a year's EPS. It comes up the quarter a deal closes and is worked out again for three quarters after,
 * as the cash gets used. Gains, costs and write-downs stand apart: they never touch adjusted EPS.
 */
import { applyChange } from '../engine/restate';
import type { PortfolioChange } from '../engine/types';
import { dollars, epsDelta, exact, exactDelta, money, moneyDelta, moneyUnit, nearest } from './format';
import { pointAt, reportedLine } from './restated';
import type { Session } from './session';
import { unitDef } from './units';

type Tone = 'gain' | 'loss' | 'muted';
export interface DealLine {
  id: string;
  label: string;
  note?: string;
  text: string;
  tone: Tone;
  value: number;
}
export interface DealSlide {
  title: string;
  /** What came and went: sales and EPS a year each. */
  deals: { id: string; name: string; what: string; sales: string; eps: string; tone: Tone }[];
  /** Cash in or out, line by line, and what it comes to. */
  cash: DealLine[];
  /** What the cash was used for so far, or how the deal was paid. */
  uses: DealLine[];
  /** A year's EPS: the businesses, then less debt, fewer shares or new interest. They add up to `net`. */
  eps: DealLine[];
  net: { text: string; tone: Tone; value: number };
  /** Outside adjusted EPS. */
  special: DealLine[];
  reported: string | null;
  note: string;
}

/** Quarters the slide follows a deal's cash for, the one it closed in included. */
export const DEAL_QUARTERS = 4;
const YIELD_GAP = 0.01;
const cents = (x: number) => Math.round(100 * x) / 100;
const tone = (x: number): Tone => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const nameOf = (c: PortfolioChange) => (c.kind === 'buy' ? c.name : (unitDef(c.unitId)?.name ?? c.name));

/** The deals the slide is about: everything that closed in the last year, if something did this quarter or its cash moved since. */
export function dealsToShow(s: Session): PortfolioChange[] {
  const q = s.records.length - 1;
  return (s.state.changes ?? []).filter((c) => c.quarter <= q && c.quarter > q - DEAL_QUARTERS);
}

/** How the cash from sales has been used: paid down debt first, then bought back stock beyond the usual, then bought businesses. */
function used(s: Session, sales: PortfolioChange[], buys: PortfolioChange[]) {
  const q = s.records.length - 1;
  const from = Math.min(...sales.map((c) => c.quarter));
  const total = sum(sales, (c) => c.cash - c.tax);
  const debtBefore = from > 0 ? s.records[from - 1]!.balance.debt : (s.start?.state.balance.debt ?? s.records[0]!.balance.debt);
  // Debt that came with a purchase or left with a spin-off isn't what this cash did.
  const other = sum((s.state.changes ?? []).filter((c) => c.quarter >= from && c.quarter <= q), (c) => c.debt);
  let left = Math.max(0, total);
  const take = (x: number) => {
    const t = Math.min(left, Math.max(0, x));
    left -= t;
    return t;
  };
  const debt = take(debtBefore + other - s.records[q]!.balance.debt);
  const before = s.records.slice(Math.max(0, from - 4), from);
  const usual = before.length ? sum(before, (r) => -r.cashFlow.buybacks) / before.length : 0;
  const since = s.records.slice(from, q + 1);
  const extra = since.map((r) => ({ x: Math.max(0, -r.cashFlow.buybacks - usual), price: r.price }));
  const all = sum(extra, (e) => e.x);
  const buyback = take(all);
  const shares = all > 0 ? (buyback / all) * sum(extra, (e) => e.x / Math.max(0.01, e.price)) : 0;
  const deals = take(sum(buys.filter((c) => c.quarter >= from), (c) => -c.cash));
  return { total, debt, buyback, shares, deals, kept: left };
}

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

export const dealSlide = (s: Session): DealSlide | null => slideOf(s, dealsToShow(s));

function slideOf(s: Session, changes: PortfolioChange[]): DealSlide | null {
  if (!changes.length) return null;
  const q = s.records.length - 1;
  const fresh = changes.filter((c) => c.quarter === q);
  const r = s.records[q]!;
  const tax = r.point.taxRate;
  const moneyIn = changes.filter((c) => c.kind === 'leave' && c.route === 'sell' || c.kind === 'list');
  const buys = changes.filter((c) => c.kind === 'buy');
  const spins = changes.filter((c) => c.route === 'spin');
  const use = moneyIn.length ? used(s, moneyIn, buys) : null;
  // Nothing new closed, and there is no cash to follow or savings to wait for: no slide.
  if (!fresh.length && !use && !buys.length) return null;

  const business = (c: PortfolioChange) => {
    const before = pointAt(s, c.quarter - 1, (s.state.changes ?? []).slice(0, s.state.changes!.indexOf(c)));
    return 4 * (applyChange(before, { ...c, interest: 0, shares: 0 }).adjustedEps - before.adjustedEps);
  };
  const deals = changes.map((c) => {
    const eps = cents(business(c));
    const what = c.kind === 'buy' ? 'Bought' : c.kind === 'split' ? `Split off ${unitDef(c.into!)?.name ?? 'part of it'}` : c.kind === 'list' ? 'Part listed' : c.route === 'spin' ? 'Spun off' : 'Sold';
    return { id: `${c.unitId}-${c.quarter}-${c.kind}`, name: nameOf(c), what, sales: Math.abs(c.sales) < moneyUnit() / 2 ? 'same' : moneyDelta(4 * c.sales), eps: epsDelta(eps), tone: tone(eps), x: eps };
  });

  const line = (id: string, label: string, x: number, note?: string): DealLine => ({ id, label, ...(note ? { note } : {}), value: nearest(x), text: exactDelta(x), tone: tone(nearest(x)) });
  const cash: DealLine[] = [
    ...moneyIn.map((c) => line(`in-${c.unitId}`, `${nameOf(c)}, after fees`, c.cash)),
    ...(sum(moneyIn, (c) => c.tax) ? [line('tax', 'Tax on the gain', -sum(moneyIn, (c) => c.tax))] : []),
    ...buys.map((c) => line(`out-${c.unitId}-${c.quarter}`, `${c.name}, from cash on hand`, c.cash)).filter((x) => x.value),
    ...buys.filter((c) => c.debt >= moneyUnit() / 2).map((c) => ({ ...line(`debt-${c.unitId}-${c.quarter}`, `${c.name}, borrowed`, c.debt), text: exact(c.debt), tone: 'muted' as Tone })),
    ...buys.filter((c) => c.shares > 0.005).map((c) => ({ id: `stock-${c.unitId}-${c.quarter}`, label: `${c.name}, paid in new stock`, value: 0, text: `${c.shares.toFixed(1)}M shares`, tone: 'muted' as Tone })),
    ...spins.filter((c) => c.debt < 0).map((c) => ({ ...line(`debt-${c.unitId}`, `Debt that left with ${nameOf(c)}`, -c.debt), text: exact(-c.debt) })),
  ];
  const plain = (id: string, label: string, x: number, note?: string): DealLine => ({ ...line(id, label, x, note), text: exact(x), tone: 'muted' });
  const uses = use
    ? [
        plain('debt', 'Paid down debt', use.debt),
        plain('buyback', 'Bought back stock', use.buyback, use.shares > 0.005 ? `${use.shares.toFixed(1)}M shares, beyond your usual pace` : undefined),
        plain('deals', 'Bought businesses', use.deals),
        plain('kept', 'Still in the bank', use.kept, use.kept > 0.05 * use.total ? 'It earns a little interest until you use it' : undefined),
      ].filter((x) => x.value > 0)
    : [];

  // A year's EPS at today's share count and rates.
  const perShare = (pretax: number) => (pretax * (1 - tax)) / r.sharesOutstanding;
  const bill = r.income.detail?.interest;
  const loan = bill && bill.loans.rate > 0 ? bill.loans.rate : s.state.riskFreeRate + 0.015;
  const idle = bill && bill.cash.rate > 0 ? bill.cash.rate : Math.max(0, s.state.riskFreeRate - YIELD_GAP);
  const year = sum(s.records.slice(-4), (x) => x.income.adjustedEps) * (4 / Math.min(4, s.records.length));
  const interestOf = (cs: PortfolioChange[]) => perShare(-4 * sum(cs, (c) => c.interest));
  const row = (id: string, label: string, x: number, note?: string): DealLine => ({ id, label, ...(note ? { note } : {}), value: cents(x), text: epsDelta(cents(x)), tone: tone(cents(x)) });
  const newShares = sum(buys, (c) => c.shares);
  const savings = sum(s.deals.filter((d) => d.whole && buys.some((c) => c.quarter === d.quarter)), (d) => d.whole!.got + d.whole!.gap * Math.min(1, (q - d.quarter) / 6));
  const eps = [
    row('business', buys.length === changes.length ? 'Profit you bought' : changes.every((c) => c.kind === 'leave') ? 'Profit you gave up' : 'The businesses themselves', sum(deals, (d) => d.x)),
    ...(use ? [row('debt', 'Less debt', perShare(use.debt * loan)), row('shares', 'Fewer shares', year * (use.shares / r.sharesOutstanding)), row('idle', 'Interest on cash not used yet', perShare((use.total - use.debt - use.buyback) * idle))] : []),
    ...(buys.length ? [row('interest', 'Interest: new debt, less cash', interestOf(buys)), row('stock', 'New shares', -year * (newShares / Math.max(1, r.sharesOutstanding)))] : []),
    ...(spins.length ? [row('spin', 'Interest on the debt that left', interestOf(spins))] : []),
    ...(Math.abs(savings) > moneyUnit() / 2 ? [row('savings', savings > 0 ? 'Savings in place so far' : 'Profit that turned out lower', perShare(savings))] : []),
  ].filter((x) => x.id === 'business' || x.value);
  const net = cents(sum(eps, (x) => x.value));

  const from = Math.min(...changes.map((c) => c.quarter));
  const since = s.records.slice(from);
  const charge = (k: 'deal' | 'integration' | 'exit') => -sum(since, (x) => x.income.dealCharges?.[k] ?? 0);
  const gain = sum(since, (x) => x.income.gain ?? 0);
  const special = [
    line('gain', gain < 0 ? 'Loss on the sale' : 'Gain on the sale', gain),
    line('costs', 'Bankers, lawyers and separation', charge('deal') + charge('exit')),
    line('integration', 'Joining it up', charge('integration')),
    line('writeoff', 'Goodwill written off', -sum(since, (x) => x.income.impairment)),
  ].filter((x) => x.value);

  const lead = [...(fresh.length ? fresh : changes)].sort((a, b) => Math.abs(b.sales) - Math.abs(a.sales))[0]!;
  const more = (fresh.length ? fresh : changes).length - 1;
  const price = money(Math.abs(lead.cash) + (lead.kind === 'buy' ? lead.debt : 0));
  const did = lead.kind === 'buy' ? `We bought ${lead.name}` : lead.kind === 'split' ? `${unitDef(lead.into!)?.name ?? 'Part of it'} is now a group of its own, split from ${nameOf(lead)}` : lead.kind === 'list' ? `We listed part of ${nameOf(lead)} for ${price}` : lead.route === 'spin' ? `We spun off ${nameOf(lead)}` : `We sold ${nameOf(lead)} for ${price}`;
  // The title is about what closed this quarter; the table adds up the year.
  const own = fresh.length && fresh.length < changes.length ? slideOf(s, fresh)!.net.value : net;
  const effect = own ? `, which ${fresh.length ? 'takes' : 'so far takes'} ${dollars(Math.abs(own))} a year ${own > 0 ? 'onto' : 'off'} EPS` : ', and EPS comes out about even';
  const splits = (fresh.length ? fresh : changes).filter((x) => x.kind === 'split').length;
  const all = `${own > 0 ? 'adding' : 'taking'} ${dollars(Math.abs(own))} a year ${own > 0 ? 'to' : 'off'} EPS`;
  const title = more > 0
    ? splits === more + 1
      ? `${WORDS[splits] ?? splits} of our businesses are now ${WORDS[2 * splits]?.toLowerCase() ?? 2 * splits}, each with a team of its own`
      : `${fresh.length ? '' : 'This year: '}${fresh.length ? WORDS[more + 1] : WORDS[more + 1]?.toLowerCase()} deals${own ? `, ${all}` : ''}`
    : `${did}${own > 0 ? effect.replace('takes', 'adds').replace('onto', 'to') : effect}`;
  return {
    title,
    deals: deals.map(({ x: _x, ...d }) => d),
    cash,
    uses,
    eps,
    net: { text: epsDelta(net), tone: tone(net), value: net },
    special,
    reported: reportedLine(s, q - 4),
    note: `A year’s worth, going by the quarter before each deal, before any savings or the cost of running one more unit. ${fresh.length ? 'Your guide, your board goals and the Street’s estimates moved with it.' : 'Updated as the cash gets used.'}`,
  };
}
