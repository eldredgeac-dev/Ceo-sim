/** Three headlines at the top of each briefing (the economy, a rival, the sector), from the game state. */
import { Rng } from '../engine/rng';
import type { MacroRegime } from '../engine/types';
import { money } from './format';
import { unitShort } from './events';
import { rivalSpec, type RivalMove, type RivalState } from './rivals';
import { COMPANY, type Session } from './session';

export interface Headline {
  tag: 'Economy' | 'Rivals' | 'Sector';
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

const rate = (r: number) => `${(r * 100).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')}%`;
const pick = <T,>(rng: Rng, xs: T[]): T => xs[Math.floor(rng.next() * xs.length)]!;
const pctAbs = (x: number) => `${Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`;

function economy(s: Session, rng: Rng): Headline {
  const now = s.state.regime;
  const before: MacroRegime | undefined = s.records.length >= 2 ? s.records[s.records.length - 2]!.regime : undefined;
  const r = rate(s.state.riskFreeRate);
  if (before && before !== now) {
    const turn: Record<MacroRegime, Headline> = {
      expansion: { tag: 'Economy', text: 'Industrial output hits a record as the recovery broadens', tone: 'good' },
      late: { tag: 'Economy', text: `Fed raises rates to ${r}; economists say the cycle is peaking`, tone: 'bad' },
      recession: { tag: 'Economy', text: 'Factory output falls for a second quarter: it’s a recession', tone: 'bad' },
      recovery: { tag: 'Economy', text: `Fed cuts to ${r} as purchasing managers report orders turning up`, tone: 'good' },
    };
    return turn[now];
  }
  const steady: Record<MacroRegime, [string, Headline['tone']][]> = {
    expansion: [
      [`Factory orders rise again; the Fed holds at ${r}`, 'good'],
      ['Hiring is strong and order books are full across manufacturing', 'good'],
    ],
    late: [
      [`Fed holds at ${r}; manufacturing surveys soften`, 'bad'],
      ['Freight volumes slip as customers trim inventory', 'bad'],
    ],
    recession: [
      [`Layoffs spread across manufacturing; the Fed is at ${r}`, 'bad'],
      ['Purchasing managers’ index stays below 50 for another month', 'bad'],
    ],
    recovery: [
      [`Inventories rebuild as orders climb; rates stay low at ${r}`, 'good'],
      ['Durable-goods orders beat forecasts for a third month', 'good'],
    ],
  };
  const [text, tone] = pick(rng, steady[now]);
  return { tag: 'Economy', text, tone };
}

const MOVE_ORDER: RivalMove['kind'][] = ['undercut', 'held', 'matched', 'followedCut', 'priceCut', 'acquired', 'wonBusiness', 'lostBusiness', 'courting', 'poachTalent'];

export function moveText(r: RivalState, m: RivalMove): Headline {
  const n = rivalSpec(r.id).name;
  const u = unitShort(m.unitId).toLowerCase();
  const x = m.size !== undefined ? pctAbs(m.size) : '';
  switch (m.kind) {
    case 'matched':
      return { tag: 'Rivals', text: `${n} matches your ${x} ${u} price rise`, tone: 'good' };
    case 'held':
      return { tag: 'Rivals', text: `${n} holds ${u} prices after your ${m.size! > 0 ? 'raise' : 'cut'}`, tone: m.size! > 0 ? 'bad' : 'good' };
    case 'undercut':
      return { tag: 'Rivals', text: `${n} cuts ${u} prices under your raise`, tone: 'bad' };
    case 'followedCut':
      return { tag: 'Rivals', text: `${n} follows your ${x} ${u} price cut`, tone: 'bad' };
    case 'priceCut':
      return { tag: 'Rivals', text: `${n} cuts ${u} prices ${x} to win volume`, tone: 'bad' };
    case 'acquired':
      return { tag: 'Rivals', text: `${n} buys a ${m.size ? money(m.size) + ' ' : ''}${u} maker`, tone: 'neutral' };
    case 'wonBusiness':
      return { tag: 'Rivals', text: `${n} wins ${u} business from ${COMPANY.ticker}`, tone: 'bad' };
    case 'lostBusiness':
      return { tag: 'Rivals', text: `${n} loses ${u} business to ${COMPANY.ticker}`, tone: 'good' };
    case 'courting':
      return { tag: 'Rivals', text: `${n} courts big ${u} buyers with discounts`, tone: 'bad' };
    case 'poachTalent':
      return { tag: 'Rivals', text: `${n} goes on an engineer hiring spree`, tone: 'neutral' };
  }
}

function rivals(s: Session): Headline {
  const q = s.quarter - 1;
  if (q < 0) {
    const names = s.rivals.map((r) => rivalSpec(r.id).short);
    return { tag: 'Rivals', text: `${names.slice(0, -1).join(', ')} and ${names.at(-1)} report next month`, tone: 'neutral' };
  }
  const moves = s.rivals.flatMap((r) => r.moves.filter((m) => m.quarter === q).map((m) => ({ r, m })));
  moves.sort((a, b) => MOVE_ORDER.indexOf(a.m.kind) - MOVE_ORDER.indexOf(b.m.kind));
  if (moves[0]) return moveText(moves[0].r, moves[0].m);
  const hit = s.rivals.find((r) => (r.last?.events.length ?? 0) > 0);
  if (hit) {
    const n = rivalSpec(hit.id).name;
    const what = { recall: 'recalls products after a quality failure', litigation: 'takes a big litigation charge', programFailure: 'scraps a flagship development program' }[hit.last!.events[0]!];
    return { tag: 'Rivals', text: `${n} ${what}`, tone: 'good' };
  }
  const big = [...s.rivals].sort((a, b) => Math.abs(b.last?.priceReturn ?? 0) - Math.abs(a.last?.priceReturn ?? 0))[0]!;
  const ret = big.last?.priceReturn ?? 0;
  const t = rivalSpec(big.id).ticker;
  const why = (big.last?.surprise ?? 0) >= 0 ? 'an earnings beat' : 'an earnings miss';
  return { tag: 'Rivals', text: `${t} ${ret >= 0 ? 'climbs' : 'slides'} ${pctAbs(ret)} on ${why}`, tone: 'neutral' };
}

function sector(s: Session, rng: Rng): Headline {
  if (s.quarter === 0) {
    const g = { expansion: 'high single digits', late: 'low single digits', recession: 'a decline', recovery: 'a sharp rebound' }[s.state.regime];
    return { tag: 'Sector', text: `Analysts expect ${g} in industrial earnings this year`, tone: s.state.regime === 'recession' ? 'bad' : 'neutral' };
  }
  const growth = s.rivals.reduce((a, r) => a + (r.last?.revenueGrowth ?? 0), 0) / Math.max(1, s.rivals.length);
  const ret = s.rivals.reduce((a, r) => a + (r.last?.priceReturn ?? 0), 0) / Math.max(1, s.rivals.length);
  if (growth > 0.012) return { tag: 'Sector', text: `Industrial demand is strong: peers’ sales rose ${pctAbs(growth)} last quarter`, tone: 'good' };
  if (growth < -0.012) return { tag: 'Sector', text: `Peers’ sales fell ${pctAbs(growth)} last quarter as customers cut inventory`, tone: 'bad' };
  const reasons = ret >= 0 ? ['on hopes for steady demand', 'as margins hold up', 'after solid earnings'] : ['on margin worries', 'as rate fears weigh', 'after cautious guidance'];
  return { tag: 'Sector', text: `Industrial stocks ${ret >= 0 ? 'rise' : 'fall'} ${pctAbs(ret)} ${pick(rng, reasons)}`, tone: ret >= 0 ? 'good' : 'bad' };
}

export function headlines(s: Session): Headline[] {
  const rng = new Rng(s.seed * 5591 + s.quarter * 89 + 3);
  return [economy(s, rng), rivals(s), sector(s, rng)];
}
