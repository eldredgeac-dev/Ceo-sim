/** Three headlines at the top of each briefing (the economy, a rival, the sector), from the game state. */
import { yearChanges } from './bench';
import { ovr } from './skills';
import { RENEW_BAR, boardView } from './career';
import { MOOD, moodOf, probationText } from './board';
import { openingLeverageOf } from '../engine/accounting';
import { nextPolicyRate, oldInitialRegime, START_RATE } from '../engine/macro';
import { Rng } from '../engine/rng';
import type { MacroRegime } from '../engine/types';
import { dollars, money, pct, quarterLabel, creditRating } from './format';
import { nameOf } from './campaign';
import { askText } from './campaigncards';
import { AGENCY } from './capital';
import { SYNERGY_QUARTERS, priceOf } from './mna';
import { exitLines } from './exits';
import { unitShort } from './events';
import { rivalMean, rivalSpec, type RivalMove, type RivalState } from './rivals';
import { hintNow } from './rivalceos';
import { COMPANY, currentNotes, dayOne, type Session } from './session';
import { openingBrief } from './cards';
import { ROLES, ROLE_INFO, UNHAPPY, clashNews } from './execs';
import { initiativeDef, initiativeTitle } from './initiatives';
import { ventureMoments } from './venture-news';
import { isVenture } from './ventures';
import { dayOpen, resultText } from './investorday';
import { marketNews, salesIn } from './markets';

export interface Headline {
  tag: 'Economy' | 'Rivals' | 'Sector';
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

/** Quarters before the briefing mentions again that the same leader is unhappy. */
const SOUR_EVERY = 6;
const rate = (r: number) => `${(r * 100).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')}%`;
const pick = <T,>(rng: Rng, xs: T[]): T => xs[Math.floor(rng.next() * xs.length)]!;
const pctAbs = (x: number) => `${Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`;

type Opened = Pick<Session, 'seed' | 'records'> & { state?: Pick<Session['state'], 'startRegime'> };
/** The phase of the economy this company's story opened in. */
const openedIn = (s: Opened): MacroRegime => s.state?.startRegime ?? oldInitialRegime(new Rng(s.seed).next());

/** The policy rate at the start and after each played quarter (the Fed's path is fixed by the regimes). */
export function ratePath(s: Opened): number[] {
  const start = openedIn(s);
  const out = [START_RATE[start]];
  for (const r of s.records) out.push(nextPolicyRate(out.at(-1)!, r.regime));
  return out;
}

/** The economy turns: the quarter's one unmissable headline. */
const TURN: Record<MacroRegime, [string, Headline['tone']][]> = {
  expansion: [
    ['Industrial output hits a record as the upturn broadens', 'good'],
    ['The economy is back to full speed; order books are filling', 'good'],
  ],
  late: [
    ['Economists say the cycle is peaking as orders start to slow', 'bad'],
    ['Growth cools after a long run; manufacturers turn cautious', 'bad'],
  ],
  recession: [
    ['Factory output falls for a second quarter: it’s a recession', 'bad'],
    ['Recession confirmed as orders and hiring drop together', 'bad'],
  ],
  recovery: [
    ['Purchasing managers report orders turning up: the worst is over', 'good'],
    ['The recession ends; factories call workers back', 'good'],
  ],
};
/** Late cycle to expansion without a recession. */
const SOFT = 'A soft landing after all: orders pick up and recession fears fade';

const STEADY: Record<MacroRegime, [string, Headline['tone']][]> = {
  expansion: [
    ['Factory orders rise again', 'good'],
    ['Hiring is strong and order books are full across manufacturing', 'good'],
    ['Car makers add shifts to keep up with demand', 'good'],
    ['Truckers can’t find drivers as freight volumes climb', 'neutral'],
    ['Business investment grows at its fastest pace in three years', 'good'],
    ['Retail sales beat forecasts; suppliers race to restock', 'good'],
    ['Construction spending climbs on new plants and warehouses', 'good'],
    ['Wages rise faster than prices as the job market stays tight', 'neutral'],
    ['Small manufacturers are the most upbeat in five years', 'good'],
    ['Exports climb as overseas buyers rebuild inventory', 'good'],
  ],
  late: [
    ['Manufacturing surveys soften for another month', 'bad'],
    ['Freight volumes slip as customers trim inventory', 'bad'],
    ['Home building slows as borrowing costs bite', 'bad'],
    ['Lead times shorten: a sign demand is easing', 'bad'],
    ['Car dealers’ lots fill up as buyers hold off', 'bad'],
    ['Prices are still rising, but new orders are not', 'bad'],
    ['Companies delay big equipment orders into next year', 'bad'],
    ['Banks tighten lending to mid-sized manufacturers', 'bad'],
  ],
  recession: [
    ['Layoffs spread across manufacturing', 'bad'],
    ['Purchasing managers’ index stays below 50 for another month', 'bad'],
    ['Car plants idle lines as orders dry up', 'bad'],
    ['Distributors cut inventory to the bone', 'bad'],
    ['Corporate bankruptcies hit a ten-year high', 'bad'],
    ['Consumers put off big purchases as jobless claims climb', 'bad'],
    ['Capital spending plans are cut by a fifth', 'bad'],
    ['Congress debates a stimulus bill as factory towns struggle', 'neutral'],
  ],
  recovery: [
    ['Inventories rebuild as orders climb', 'good'],
    ['Durable-goods orders beat forecasts for a third month', 'good'],
    ['Temp hiring jumps, often the first sign of more to come', 'good'],
    ['Consumer confidence rises from its low', 'good'],
    ['Car sales rebound as credit loosens', 'good'],
    ['Factories recall laid-off workers', 'good'],
    ['Overseas orders return, led by electronics', 'good'],
    ['Freight rates climb off the floor', 'good'],
  ],
};

const HIKES = [
  (r: string) => `Fed raises rates to ${r}, citing a tight job market`,
  (r: string) => `Another quarter point: the Fed moves to ${r}`,
  (r: string) => `Fed lifts rates to ${r} and signals it isn’t done`,
  (r: string) => `Borrowing gets dearer as the Fed goes to ${r}`,
  (r: string) => `Fed hikes to ${r}; bond yields climb`,
];
const CUTS = [
  (r: string) => `Fed cuts rates to ${r} to steady the economy`,
  (r: string) => `Fed cuts again, to ${r}, as inflation cools`,
  (r: string) => `Rate cut: the Fed goes to ${r}, and banks follow`,
  (r: string) => `Fed eases to ${r}; mortgage rates drop`,
];

/** A fixed per-world order for a set of headlines, so none repeats until all have run. */
function order(n: number, seed: number): number[] {
  const rng = new Rng(seed);
  const xs = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
}

const REGIMES: MacroRegime[] = ['expansion', 'late', 'recession', 'recovery'];

/**
 * The economy's headline for each briefing so far. A turn in the cycle leads; then a Fed move, unless
 * the last headline was one too; then the regime's own news, in a per-world order without repeats.
 */
export function economyHeadlines(s: Opened): Headline[] {
  const rates = ratePath(s);
  const start = openedIn(s);
  const regimes = [start, ...s.records.map((r) => r.regime)];
  const steady = Object.fromEntries(REGIMES.map((r, i) => [r, order(STEADY[r].length, s.seed * 31 + i)])) as Record<MacroRegime, number[]>;
  const moves = { up: order(HIKES.length, s.seed * 37 + 1), down: order(CUTS.length, s.seed * 37 + 2) };
  const seen: Record<string, number> = {};
  const next = (k: string, xs: number[]) => xs[(seen[k] = (seen[k] ?? -1) + 1) % xs.length]!;
  let lastFed = false;
  return regimes.map((now, q) => {
    const before = regimes[q - 1];
    const moved = q > 0 ? rates[q]! - rates[q - 1]! : 0;
    if (before && before !== now) {
      lastFed = false;
      if (before === 'late' && now === 'expansion') return { tag: 'Economy', text: SOFT, tone: 'good' };
      const [text, tone] = TURN[now][next(`turn-${now}`, order(TURN[now].length, s.seed * 41))]!;
      return { tag: 'Economy', text, tone };
    }
    if (moved !== 0 && !lastFed) {
      lastFed = true;
      const up = moved > 0;
      const r = rate(rates[q]!);
      return { tag: 'Economy', text: up ? HIKES[next('up', moves.up)]!(r) : CUTS[next('down', moves.down)]!(r), tone: up ? 'bad' : 'good' };
    }
    lastFed = false;
    const [text, tone] = STEADY[now][next(now, steady[now])]!;
    return { tag: 'Economy', text, tone };
  });
}

const MOVE_ORDER: RivalMove['kind'][] = ['undercut', 'held', 'matched', 'followedCut', 'priceCut', 'entered', 'launched', 'acquired', 'sold', 'wonBusiness', 'lostBusiness', 'courting', 'poachTalent'];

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
    case 'launched':
      return { tag: 'Rivals', text: `${n} launches a new ${u} product against yours`, tone: 'bad' };
    case 'entered':
      return { tag: 'Rivals', text: `${n} opens its first big ${u} plant`, tone: 'bad' };
    case 'sold':
      return { tag: 'Rivals', text: `${n} sells you a ${u} business`, tone: 'neutral' };
    case 'wonBusiness':
      return { tag: 'Rivals', text: `${n} wins ${u} business from you`, tone: 'bad' };
    case 'lostBusiness':
      return { tag: 'Rivals', text: `${n} loses ${u} business to you`, tone: 'good' };
    case 'courting':
      return { tag: 'Rivals', text: `${n} courts big ${u} buyers with discounts`, tone: 'bad' };
    case 'poachTalent':
      return { tag: 'Rivals', text: `${n} goes on an engineer hiring spree`, tone: 'neutral' };
  }
}

/** A rival's quarter in the market. A stock that goes against its own results says so, or it reads like a mistake. */
export function rivalMoveText(name: string, ret: number, surprise: number): string {
  const what = surprise > 0 ? 'an earnings beat' : surprise < 0 ? 'an earnings miss' : 'in-line earnings';
  const link = surprise === 0 ? 'after' : surprise > 0 === ret >= 0 ? 'on' : 'despite';
  return `${name} stock ${ret >= 0 ? 'climbs' : 'slides'} ${pctAbs(ret)} ${link} ${what}`;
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
  const surprise = big.last?.surprise ?? 0;
  return { tag: 'Rivals', text: rivalMoveText(rivalSpec(big.id).short, ret, surprise), tone: 'neutral' };
}

function sector(s: Session, rng: Rng): Headline {
  if (s.quarter === 0) {
    const g = { expansion: 'high single digits', late: 'low single digits', recession: 'a decline', recovery: 'a sharp rebound' }[s.state.regime];
    return { tag: 'Sector', text: `Analysts expect ${g} in industrial earnings this year`, tone: s.state.regime === 'recession' ? 'bad' : 'neutral' };
  }
  const growth = s.rivals.reduce((a, r) => a + (r.last?.revenueGrowth ?? 0), 0) / Math.max(1, s.rivals.length);
  const ret = rivalMean(s.rivals, (r) => r.last?.priceReturn ?? 0);
  if (growth > 0.012) return { tag: 'Sector', text: `Industrial demand is strong: peers’ sales rose ${pctAbs(growth)} last quarter`, tone: 'good' };
  if (growth < -0.012) return { tag: 'Sector', text: `Peers’ sales fell ${pctAbs(growth)} last quarter as customers cut inventory`, tone: 'bad' };
  const reasons = ret >= 0 ? ['on hopes for steady demand', 'as margins hold up', 'after solid earnings'] : ['on margin worries', 'as rate fears weigh', 'after cautious guidance'];
  return { tag: 'Sector', text: `Industrial stocks ${ret >= 0 ? 'rise' : 'fall'} ${pctAbs(ret)} ${pick(rng, reasons)}`, tone: ret >= 0 ? 'good' : 'bad' };
}

export function headlines(s: Session): Headline[] {
  const rng = new Rng(s.seed * 5591 + s.quarter * 89 + 3);
  return [economyHeadlines(s).at(-1)!, rivals(s), sector(s, rng)];
}

/** One line in the briefing's news box. */
export interface NewsLine {
  tag: Headline['tag'] | 'Opening' | 'Strategy' | 'Team' | 'Comes back' | 'Investor Day' | 'Deals' | 'Capital' | 'Board' | 'Markets' | 'Luck' | 'Activist' | 'Takeover' | 'Customer';
  text: string;
  tone: Headline['tone'];
  /** The earlier decision it came from. */
  cause?: string;
}

/** The news box shows this many lines; the rest are behind "more". */
export const NEWS_LINES = 3;

/**
 * All of this quarter's news, the most important first: what your own decisions brought back, trouble on
 * the team, the opening bet, a turn in the economy; then the regular headlines and the smaller team and
 * strategy notes. The briefing shows the first NEWS_LINES.
 */
/** Readings of a hint that are right as far as they go. */
const RANKED = new Set(['clear', 'rough']);

export function briefingNews(s: Session): NewsLine[] {
  const out: (NewsLine & { rank: number })[] = [];
  const push = (rank: number, x: NewsLine) => out.push({ ...x, rank });
  const before = s.records.at(-2)?.regime ?? (s.records.length === 1 ? openedIn(s) : undefined);
  const turned = s.quarter > 0 && before !== undefined && before !== s.state.regime;
  headlines(s).forEach((h, i) => push(h.tag === 'Economy' && turned ? 2 : 4 + 0.1 * i, h));
  for (const n of currentNotes(s).filter((x) => x.kind === 'luck')) push(1.2, { tag: 'Luck', text: n.text, tone: n.tone });
  for (const n of currentNotes(s).filter((x) => x.kind === 'turn')) push(0.8, { tag: 'Markets', text: n.text, tone: n.tone });
  for (const n of currentNotes(s).filter((x) => x.kind !== 'luck' && x.kind !== 'turn' && x.kind !== 'grown' && x.kind !== 'betOver' && !x.kind.startsWith('cust'))) push(0, { tag: 'Comes back', text: n.text, tone: n.tone, cause: `From ${quarterLabel(n.cause.quarter)}: ${n.cause.choice}` });
  for (const n of currentNotes(s).filter((x) => x.kind === 'betOver')) push(-0.2, { tag: 'Markets', text: n.text, tone: n.tone });
  for (const n of currentNotes(s).filter((x) => x.kind.startsWith('cust'))) push(0.1, { tag: 'Customer', text: n.text, tone: n.tone });
  // Your team's warning of a rival's next move, and changes at the top of a rival.
  const hint = hintNow(s);
  if (hint) push(0.6, { tag: 'Rivals', text: hint.says, tone: hint.kind === 'partner' && RANKED.has(hint.read) ? 'good' : 'neutral' });
  for (const n of s.rivalry?.news ?? []) if (n.quarter === s.quarter) push(0.9, { tag: 'Rivals', text: n.text, tone: n.tone });
  // An activist or a bid: how it stands, or how it ended last quarter.
  const camp = s.cards.find((x) => x.camp);
  const last = s.campNews?.quarter === s.quarter - 1 ? s.campNews : undefined;
  if (camp?.camp && camp.camp.since === s.quarter) {
    const c = camp.camp;
    push(-0.5, c.side === 'bid' ? { tag: 'Takeover', text: `${nameOf(c.who)} bids ${dollars(c.offer!.price)} a share for the whole company.`, tone: 'neutral' } : { tag: 'Activist', text: `${nameOf(c.who)} discloses a ${pct(c.stake, 1)} stake in you. It wants ${askText(c)}.`, tone: 'bad' });
  } else if (last && s.quarter) push(-0.5, { tag: last.side === 'bid' ? 'Takeover' : 'Activist', text: `${last.title}. ${last.text}`, tone: last.tone });
  // A shock in a market that matters to you: one you bet on, or a big slice of your sales.
  const shock = marketNews(s).find((m) => s.bets.includes(m.id) || salesIn(s, m.id) >= 0.05 * s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0));
  if (shock) push(1.4, { tag: 'Markets', text: shock.text, tone: shock.good ? 'good' : 'bad' });
  const log = s.history.at(-1);
  if (log?.offer && log.dealPick) {
    const price = money(priceOf(log.offer, log.dealPick.bid));
    if (log.dealOutcome === 'won') push(0.4, { tag: 'Deals', text: `${log.offer.name} is yours for ${price}. The savings arrive over the next ${SYNERGY_QUARTERS} quarters.`, tone: 'good' });
    else push(0.4, { tag: 'Deals', text: log.dealOutcome === 'lost' ? `${log.offer.name} turned down your ${price} bid${log.offer.size === 'tuckIn' ? ' and went elsewhere' : ''}.` : `Your ${log.offer.size === 'transform' ? 'holders' : 'board'} voted down the ${log.offer.name} deal. You still pay the bankers.`, tone: 'bad' });
  }
  for (const e of exitLines(s).filter((x) => x.quarter === s.quarter - 1)) push(0.4, { tag: 'Deals', text: `${e.text}.`, tone: 'neutral' });
  // Before the first report, the debt you took over with.
  const r0 = s.records.at(-2)?.netDebtToEbitda ?? (s.history.length ? openingLeverageOf((s.start ?? dayOne(s)).state) : 0);
  const r1 = s.records.at(-1)?.netDebtToEbitda;
  if (r1 !== undefined && creditRating(r0) !== creditRating(r1)) {
    const [was, now] = [creditRating(r0), creditRating(r1)];
    const lost = now === 'BB' && was === 'BBB';
    const up = r1 < r0;
    push(up ? 1.6 : 0.2, { tag: 'Capital', text: `${AGENCY} ${up ? 'raises' : 'cuts'} you from ${was} to ${now}${lost ? '. You are no longer investment grade, and funds that need it are selling' : up ? ': you owe less for what you earn' : ': you owe more for what you earn'}.`, tone: up ? 'good' : 'bad' });
  }
  if (s.policy.cutAt !== undefined && s.policy.cutAt === s.quarter - 1 && (s.history.at(-1)?.capital?.dividend ?? 0) >= 0 && !s.history.at(-1)?.cards.some((c) => c.kind === 'creditWatch' && c.choice === 'dividend')) push(0.25, { tag: 'Capital', text: 'The board halved the dividend: debt and earnings left no choice.', tone: 'bad' });
  const day = s.day.results.at(-1);
  if (day && day.quarter === s.quarter - 1) push(0.5, { tag: 'Investor Day', text: resultText(day), tone: day.targets.every((t) => t.hit) ? 'good' : 'bad' });
  const c = s.career?.contract;
  if (c && c.until - s.quarter === 4) {
    const b = boardView(s)!;
    push(0.7, { tag: 'Board', text: `Your contract is up in a year. ${b.renews ? `${MOOD[moodOf(b.confidence)]}.` : `At ${b.confidence}, the board won’t renew it: it takes ${RENEW_BAR}.`}`, tone: b.renews ? 'neutral' : 'bad' });
  }
  const met = s.board?.log.at(-1);
  if (s.board && met && met.quarter === s.quarter - 1 && met.note) push(-1, { tag: 'Board', text: s.board.probation ? `You are on probation. ${probationText(s.board.probation)}, or the board fires you.` : met.stage === 'warned' ? 'The board has warned you: another quarter like this and you are on probation.' : met.note, tone: met.stage === 'fine' ? 'good' : 'bad' });
  else if (s.board?.probation) push(-1, { tag: 'Board', text: `Last quarter to save your job. ${probationText(s.board.probation)}.`, tone: 'bad' });
  if (dayOpen(s)) push(0.6, { tag: 'Investor Day', text: 'It’s Investor Day. The Street wants to hear where the company will be in three years.', tone: 'neutral' });
  const opening = openingBrief(s);
  if (opening) push(3, { tag: 'Opening', text: opening, tone: 'neutral' });
  // A trial, a launch or a first profit leads the news: it is what you waited over a year for.
  const moments = ventureMoments(s);
  for (const m of moments) push(0.3, { tag: 'Strategy', text: `${m.name}: ${m.text}`, tone: m.tone });
  for (const a of s.initiatives)
    for (const e of a.log)
      if (e.quarter === s.quarter - 1 && !(isVenture(a.defId) && moments.some((m) => m.text === e.text)) && !/^(Started|Scaled up)/.test(e.text)) push(e.tone === 'bad' ? 1.5 : 4.05, { tag: 'Strategy', text: `${isVenture(a.defId) ? initiativeDef(a.defId).name : initiativeTitle(a).replace(': ', ' in ')}: ${e.text}`, tone: e.tone });
  const seats = ROLES.map((r) => s.team.seats[r]);
  for (const n of s.team.news) if (n.quarter === s.quarter && n.kind !== 'hired' && n.kind !== 'fired') push(1, { tag: 'Team', text: n.kind === 'stayed' || n.bench ? `${n.text}.` : n.unitId ? `${n.text}. Their deputy, ${s.team.presidents?.[n.unitId]?.name ?? 'the next in line'}, steps up.` : `${n.text}. An acting ${ROLE_INFO[n.role].title} covers until you hire.`, tone: n.kind === 'stayed' ? 'good' : 'bad' });
  for (const e of seats) {
    if (e.interim) {
      if (!s.teamOrders.hire[e.role] && !s.team.news.some((n) => n.quarter === s.quarter && n.role === e.role)) push(1.2, { tag: 'Team', text: `No ${ROLE_INFO[e.role].title}: the seat is empty. Hire on the Team tab.`, tone: 'bad' });
    } else if (e.since === s.quarter && s.quarter > 0) push(3.5, { tag: 'Team', text: `${e.name} joined as ${ROLE_INFO[e.role].title}.`, tone: 'good' });
    else if (e.loyalty < UNHAPPY && ovr(e) >= 60 && (s.quarter - (e.sour ?? 0)) % SOUR_EVERY === 0) push(5, { tag: 'Team', text: `${e.name} is unhappy. Rivals may call.`, tone: 'neutral' });
  }
  // The year's report card on your people, each first quarter.
  if (s.quarter > 0 && s.quarter % 4 === 0) {
    const moved = yearChanges(s).filter((x) => x.delta !== 0);
    const [up, down] = [moved[0], moved.at(-1)];
    const parts = [...(up && up.delta > 0 ? [`${up.e.name} improved most (OVR +${up.delta})`] : []), ...(down && down.delta < 0 ? [`${down.e.name} slipped (−${-down.delta})`] : [])];
    if (parts.length) push(3.4, { tag: 'Team', text: `A year of growth on your team: ${parts.join(', ')}. See everyone on the Team tab.`, tone: up && up.delta > 0 ? 'good' : 'neutral' });
  }
  const clash = clashNews(s.team, s.quarter);
  if (clash) push(3.6, { tag: 'Team', text: clash, tone: 'neutral' });
  if (s.team.peace?.quarter === s.quarter) push(3.6, { tag: 'Team', text: s.team.peace.text, tone: 'neutral' });
  return out.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...x }) => x);
}
