/** What the Rivals page shows (app/src/screens/Rivals.tsx): who runs each rival, how it is doing, and who sells how much where. */
import { STYLES, type StyleDef } from '../data/rivals';
import { netDebt, ttmEbitda } from '../engine/metrics';
import { MARKETS, salesIn, newMarkets, type MarketDef } from './markets';
import { moveText } from './news';
import { MOOD_TEXT, moodOf, type Mood } from './bosses';
import { rivalSpec, type Between, type Boss, type RivalSpec, type RivalState } from './rivals';
import type { Session } from './session';

export interface RivalRow {
  spec: RivalSpec;
  boss?: Boss;
  style?: StyleDef;
  /** How long they have run it. */
  tenure: string;
  /** Total return, over the last year or since you came. */
  stock: number | null;
  /** Sales in the last year against the year before. */
  growth: number | null;
  /** EBITDA margin over the last year, and debt in turns of EBITDA. */
  margin: number;
  debt: number;
  latest: { text: string; quarter: number } | null;
  mood: Mood;
  moodText: string;
  /** Where their feelings about you come from, when nothing happened between you here. */
  since: string;
  past: Between[];
}

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

function rowOf(s: Session, r: RivalState): RivalRow {
  const n = r.prices.length - 1;
  const from = Math.max(0, n - 4);
  const sales = r.state.trailing.map((t) => t.revenue);
  const [year, before] = [sum(sales.slice(-4)), sum(sales.slice(-8, -4))];
  const ebitda = ttmEbitda(r.state);
  const move = r.moves.at(-1);
  const years = r.boss ? Math.floor((s.quarter - r.boss.since) / 4) : 0;
  const mood = moodOf(r.boss?.mind ?? 0);
  return {
    spec: rivalSpec(r.id),
    ...(r.boss ? { boss: r.boss, style: STYLES[r.boss.style] } : {}),
    tenure: years < 1 ? 'new as CEO' : `CEO for ${years} ${years === 1 ? 'year' : 'years'}`,
    stock: n ? (r.prices[n]! * r.tsrUnits[n]!) / (r.prices[from]! * r.tsrUnits[from]!) - 1 : null,
    growth: sales.length >= 8 ? year / before - 1 : null,
    margin: ebitda / Math.max(1, year),
    debt: ebitda > 0 ? netDebt(r.state) / ebitda : 0,
    latest: move ? { text: moveText(r, move).text, quarter: move.quarter } : null,
    mood,
    moodText: MOOD_TEXT[mood],
    since: mood === 'even' ? 'No history yet.' : r.boss?.from ? `From their time at ${r.boss.from}.` : 'The last CEO passed it on.',
    past: [...(r.past ?? [])].reverse(),
  };
}

export const rivalRows = (s: Session): RivalRow[] => s.rivals.map((r) => rowOf(s, r));

export interface ShareRow {
  def: MarketDef;
  /** Your annual sales there, $M, and everyone's share of what the four of you sell. You come first. */
  sales: number;
  shares: { id: string; name: string; color?: string; share: number }[];
  /** Where you stand among the four. */
  place: number;
}
/** The markets you sell most in, and how the sales in each split between you and your rivals. */
export function marketShares(s: Session, most = 6): ShareRow[] {
  const all = sum(s.state.units.map((u) => 4 * u.quarterlyRevenue));
  const rows = MARKETS.flatMap((def): ShareRow[] => {
    const mine = salesIn(s, def.id);
    if (mine < 0.02 * all) return [];
    const theirs = s.rivals.map((r) => ({ r, x: salesIn({ state: r.state, markets: r.markets ?? newMarkets(r.state) }, def.id) }));
    const total = mine + sum(theirs.map((t) => t.x));
    return [{
      def,
      sales: mine,
      shares: [{ id: 'you', name: 'You', share: mine / total }, ...theirs.map(({ r, x }) => ({ id: r.id, name: rivalSpec(r.id).short, color: rivalSpec(r.id).color, share: x / total }))],
      place: 1 + theirs.filter((t) => t.x > mine).length,
    }];
  });
  return rows.sort((a, b) => b.sales - a.sales).slice(0, most);
}
