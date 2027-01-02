/**
 * Stock splits (design doc §10). When the price gets high the board offers to cut each share into several. Nothing else changes:
 * a holder has more shares of the same company, so value, returns, goals and score stay as they were.
 *
 * The engine never hears about it. Its prices, EPS and share counts go on counting the shares from before, and every screen
 * divides by `state.split` (format.ts). So the whole past reads in today's shares at once, in old saves too. Only text and
 * slides saved earlier have to be rewritten, once, when it happens.
 */
import { roundToSum } from './bridges';
import type { DeckData } from './deck';
import { cent, centUnit, dollars, epsDelta, setSplit } from './format';
import type { Session } from './session';

/** From this price up, the board offers a split. */
export const SPLIT_AT = 300;
/** About where a split should leave the price. */
const AIM = 100;
const RATIOS = [2, 3, 4, 5, 10, 20, 50, 100];
/** Quarters before it asks again after a no. */
export const SPLIT_WAIT = 4;

export interface SplitOffer {
  /** New shares for each old one. */
  ratio: number;
  /** Today's price, in the engine's shares. */
  price: number;
}
/** One that was made: when, how many for one, and the price that day in the engine's shares. */
export interface StockSplit extends SplitOffer {
  quarter: number;
}

/** The split the board offers, if the price is high enough and you haven't said no lately. */
export function splitOffer(s: Session): SplitOffer | null {
  const price = s.state.street.price;
  const shown = price / (s.state.split ?? 1);
  if (s.phase !== 'briefing' || shown < SPLIT_AT || (s.splitNo !== undefined && s.quarter - s.splitNo < SPLIT_WAIT)) return null;
  const off = (r: number) => Math.abs(Math.log(shown / r / AIM));
  const ratio = RATIOS.reduce((a, r) => (off(r) < off(a) ? r : a));
  return { ratio, price };
}

/** The split made this quarter, to say so on the briefing. */
export const splitNews = (s: Session) => s.splits?.filter((x) => x.quarter === s.quarter).at(-1) ?? null;

export const declineSplit = (s: Session): Session => (splitOffer(s) ? { ...s, splitNo: s.quarter } : s);

export function splitStock(s: Session): Session {
  const o = splitOffer(s);
  if (!o) return s;
  const split = (s.state.split ?? 1) * o.ratio;
  // From here on everything is rounded to the new cent.
  setSplit(split);
  // What you did at other companies stays in their shares.
  const { career, decks, ...here } = s;
  const now = reword(here, o.ratio);
  return {
    ...now,
    ...(career ? { career } : {}),
    ...(decks ? { decks: decks.map((d) => (d.company.ticker === s.state.config.ticker ? splitDeck(d, split, o.ratio) : d)) } : {}),
    state: { ...now.state, split },
    splits: [...(s.splits ?? []), { quarter: s.quarter, ...o }],
  };
}

/** A per-share amount in saved text: dollars with two decimals. Money in millions has an M or a B after it. */
const EACH = /\$(\d[\d,]*\.\d\d)(?![\dMBK])/g;
const COUNT = /(\d[\d,]*(?:\.\d+)?)([MB]) shares/g;
const plain = (x: string) => Number(x.replace(/,/g, ''));
export function rewordText(text: string, n: number): string {
  if (!/\$\d|[MB] shares/.test(text)) return text;
  return text
    .replace(EACH, (all: string, x: string, at: number) => {
      const was = plain(x);
      const now = `$${(was / n).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',')}`;
      // In a sentence, "$0.00 a share" would say that nothing happened.
      const words = text.length > all.length + 1 && !/[+−]/.test(text[at - 1] ?? '');
      return was && now === '$0.00' && words ? (at ? 'less than a cent' : 'Less than a cent') : now;
    })
    .replace(COUNT, (_, x: string, unit: string) => {
      const m = plain(x) * (unit === 'B' ? 1000 : 1) * n;
      return `${m >= 999.5 ? `${(m / 1000).toFixed(2).replace(/\.?0+$/, '')}B` : `${m.toFixed(1)}M`} shares`;
    });
}

/** The same thing with every per-share amount in its text put in the new shares. Parts without any stay the same objects. */
export function reword<T>(x: T, n: number): T {
  if (typeof x === 'string') return rewordText(x, n) as T;
  if (!x || typeof x !== 'object') return x;
  let same = true;
  const change = (v: unknown) => {
    const w = reword(v, n);
    if (w !== v) same = false;
    return w;
  };
  const out = Array.isArray(x) ? x.map(change) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, change(v)]));
  return same ? x : (out as T);
}

/** An old slide deck in the new shares. Rows that added up to the cent still do, to the new one. */
function splitDeck(d: DeckData, split: number, n: number): DeckData {
  const t = reword(d, n);
  const e = t.earnings;
  const deal = t.deal;
  return {
    ...t,
    split,
    ...(e ? { earnings: { ...e, eps: [cent(e.eps[0]), cent(e.eps[1])] as [number, number], rows: fitRows(e.rows, cent(e.eps[1]) - cent(e.eps[0])) } } : {}),
    ...(deal ? { deal: { ...deal, eps: fitLines(deal.eps, cent(deal.net.value)), net: { ...deal.net, value: cent(deal.net.value), text: epsDelta(deal.net.value) } } } : {}),
  };
}
type Rows = NonNullable<DeckData['earnings']>['rows'];
function fitRows(rows: Rows, total: number): Rows {
  const shown = roundToSum(rows.map((r) => r.eps), total, centUnit());
  return rows.map((r, i) => ({ ...r, eps: shown[i]!, ...(r.inside ? { inside: fitRows(r.inside, shown[i]!) } : {}) }));
}
type Lines = NonNullable<DeckData['deal']>['eps'];
function fitLines(lines: Lines, total: number): Lines {
  const shown = roundToSum(lines.map((x) => x.value), total, centUnit());
  return lines.map((x, i) => ({ ...x, value: shown[i]!, text: epsDelta(shown[i]!) }));
}

/** The offer, and the note once it is done. */
export const splitAsk = (o: SplitOffer): string =>
  `At ${dollars(o.price)} a share, the board thinks the stock is out of reach for small investors. Each share would become ${o.ratio}, at about ${dollars(o.price / o.ratio)} each. The company is worth the same, and so is everyone’s stake.`;
export const splitDone = (x: StockSplit): string =>
  `Holders have ${x.ratio} shares for each one they had, at ${dollars(x.price)} instead of ${dollars(x.price * x.ratio)}. The company is worth the same. Past prices, EPS and targets now read in the new shares too.`;
