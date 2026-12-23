/**
 * "Your decisions at work" (design doc §3c). Every active decision and initiative is measured by
 * re-running the seeded game without it, not estimated: same world, same cards, same everything
 * else, just that one choice taken back. The difference is its effect so far.
 */
import { initiativeId, initiativeTitle, type Orders } from './initiatives';
import { explainMove, type MoveCause } from '../engine/attribution';
import { fairValuePerShare } from '../engine/street';
import { dollars, dollarsDelta, moneyDelta, pctDelta, ptsDelta, quarterShort } from './format';
import { postureDef } from './bu';
import { COMPANY, STREET, closeQuarter, newSession, startNextQuarter, type QuarterLog, type Session } from './session';
import { defaultCall, guideDef, type CallLog } from './call';
import { ANALYSTS } from './people';
import { cashMoveText } from './treasury';
import { isDayQuarter, pickLabel } from './investorday';
import { planSummary, samePlan } from './workforce';
import { ROLE_INFO, emptyTeamOrders, hasTeamOrders, type TeamOrders } from './execs';

/**
 * One choice to take back in a counterfactual run: a card, an initiative, or a call's guidance
 * (back to the default cushion) or answers (back to the prepared remarks, no promises).
 */
export type Mutation =
  | { cardId: string }
  | { initiativeId: string }
  | { callQuarter: number; part: 'guide' | 'answers' }
  | { planQuarter: number }
  /** One posture, from the review that set it until the next change (`to`, if there was one). */
  | { buUnit: string; from: number; to?: number }
  | { teamQuarter: number }
  | { cashQuarter: number }
  /** The Investor Day targets set (or reset) in a quarter. */
  | { dayQuarter: number }
  | { neutralTeam: true }
  /** The whole team: no hires, firings or grants, and an average team at baseline pay. */
  | { teamAll: true }
  /** Every choice at once: the company on its default plan. */
  | { everything: true }
  /** Every choice at once, no situation cards, and none of the company's own luck: only the market and the economy. */
  | { worldOnly: true };

/** True when the run takes every choice back. */
const takesAll = (m?: Mutation) => !!m && ('everything' in m || 'worldOnly' in m);

/** The guide the autopilot would have given. */
export const DEFAULT_GUIDE = defaultCall(guideDef('conservative').sandbag).guide;

function mutateCall(call: CallLog | undefined, quarter: number, m?: Mutation): CallLog | undefined {
  if (takesAll(m)) return { ...defaultCall(guideDef(DEFAULT_GUIDE).sandbag) };
  if (!call || !m || !('callQuarter' in m) || m.callQuarter !== quarter) return call;
  if (m.part === 'guide') return { ...call, guide: DEFAULT_GUIDE };
  return { ...call, tone: 'balanced', toneSentiment: 0, toneCredibility: 0, answers: [] };
}

function mutateOrders(orders: Orders, quarter: number, m?: Mutation): Orders {
  if (takesAll(m)) return { start: [], scale: [], kill: [] };
  if (!m || !('initiativeId' in m)) return orders;
  const id = m.initiativeId;
  return {
    start: orders.start.filter((o) => initiativeId(quarter, o.defId, o.unitId) !== id),
    scale: orders.scale.filter((x) => x !== id),
    kill: orders.kill.filter((x) => x !== id),
  };
}

/** Play one logged quarter from its briefing to its results, optionally taking one choice back. */
export function playLogged(s: Session, log: QuarterLog, m?: Mutation): Session {
  const all = takesAll(m);
  let cards = s.cards;
  if (all) cards = m && 'worldOnly' in m ? [] : cards.map((c) => ({ ...c, choice: 'pass' }));
  else if (m && 'cardId' in m) cards = cards.map((c) => (c.id === m.cardId ? { ...c, choice: 'pass' } : c));
  // The annual plan as logged, or (when it is the choice taken back) the CHRO's default for that briefing.
  const plan = all || (m && 'planQuarter' in m && m.planQuarter === s.quarter) ? s.planDefault : (log.plan ?? s.plan);
  // The unit postures as reviewed, or (when one is taken back) that unit on Maintain while it was in force.
  let postures = log.postures ?? s.postures;
  if (all) postures = Object.fromEntries(Object.keys(postures).map((id) => [id, 'maintain' as const]));
  else if (m && 'buUnit' in m && s.quarter >= m.from && s.quarter < (m.to ?? Infinity)) postures = { ...postures, [m.buUnit]: 'maintain' };
  // Team orders as logged, or none (when they are the choice taken back).
  const noTeam = all || (m && 'teamAll' in m);
  const teamOrders: TeamOrders = noTeam || (m && 'teamQuarter' in m && m.teamQuarter === s.quarter) ? emptyTeamOrders() : (log.team ?? emptyTeamOrders());
  const neutral = noTeam || (m && 'neutralTeam' in m) ? { neutralTeam: true } : {};
  const calm = m && 'worldOnly' in m ? { calm: true } : {};
  const cash = all || (m && 'cashQuarter' in m && m.cashQuarter === s.quarter) ? undefined : log.cash;
  const dayPicks = all || (m && 'dayQuarter' in m && m.dayQuarter === s.quarter) ? [] : (log.dayPicks ?? []);
  return closeQuarter({ ...s, ...neutral, ...calm, cash, dayPicks, cards, plan, postures, teamOrders, orders: mutateOrders(log.orders, s.quarter, m) }, mutateCall(log.call, s.quarter, m));
}

/**
 * Play a logged session forward from a briefing (`from`) to the results of quarter `upTo`,
 * with the logged cards, choices and orders, optionally taking one choice back.
 * Calls `onBriefing` with each briefing reached (before its orders are set).
 */
export function replayFrom(from: Session, history: QuarterLog[], upTo: number, m?: Mutation, onBriefing?: (s: Session) => void): Session {
  let s = from;
  for (;;) {
    onBriefing?.(s);
    s = playLogged(s, history[s.quarter]!, m);
    if (s.quarter >= upTo) return s;
    s = startNextQuarter(s, history[s.quarter]!.cards);
  }
}

/** Replay a whole session from its seed and log through quarter `upTo` (default: all of it). */
export function replay(seed: number, history: QuarterLog[], upTo = history.length, m?: Mutation): Session {
  return replayFrom(newSession(seed, history[0]!.cards), history, upTo, m);
}

export interface RecapItem {
  id: string;
  /** Quarter the choice was made (0-based). */
  quarter: number;
  kind: 'initiative' | 'card' | 'guidance' | 'call' | 'plan' | 'team' | 'bu' | 'day';
  /** Decided or started by an exec on autopilot (their title), not by you. */
  by?: string;
  title: string;
  /** For initiatives: running, done, failed or killed. */
  status?: string;
  unitId?: string;
  /** Effects so far vs the run without it: revenue summed ($M), adjusted EPS summed ($/share). */
  revenue: number;
  eps: number;
  /** EBITDA margin difference in the latest quarter (0.003 = +0.3 pt). */
  margin: number;
  /** Unit (or company) volume difference in the latest quarter (0.01 = +1%): share won or lost. */
  volume: number;
  /** Stock price difference now (0.02 = +2%). */
  price: number;
  /** The biggest reason for that difference, and whether it is at least half of it (missing in older saves). */
  why?: { cause: StockCause; most: boolean };
  /** Credibility difference now (0.03 = +3 points on the 0–100 score). */
  credibility: number;
  /** Quarters measured. */
  quarters: number;
  /** Company morale difference now (points on the 0–100 score). */
  morale: number;
  /** Share count difference now (0.01 = 1% more shares: dilution). */
  shares: number;
}

export interface Target {
  id: string;
  quarter: number;
  kind: RecapItem['kind'];
  title: string;
  status?: string;
  unitId?: string;
  by?: string;
  m: Mutation;
}

/** What "Your decisions at work" measures: initiatives still in play, and non-default choices from the last 4 quarters (annual plans: the last year's). */
export function recapTargets(s: Session): Target[] {
  const out: Target[] = [];
  for (const a of s.initiatives) {
    if (a.status === 'killed' && (a.ended ?? 0) < s.quarter - 4) continue;
    const t = { id: a.id, quarter: a.start, kind: 'initiative' as const, title: initiativeTitle(a), status: a.status, m: { initiativeId: a.id }, ...(a.by ? { by: ROLE_INFO[a.by].title } : {}) };
    out.push(a.unitId ? { ...t, unitId: a.unitId } : t);
  }
  // Each unit's posture, against running it on Maintain since it was set.
  for (const [id, b] of Object.entries(s.book)) {
    if (b.since < 0 || b.posture === 'maintain' || b.posture === 'exit') continue;
    const unit = COMPANY.units.find((u) => u.id === id)!.short;
    out.push({ id: `bu-${id}-${b.since}`, quarter: b.since, kind: 'bu', title: `${unit}: ${postureDef(b.posture).label} posture`, unitId: id, m: { buUnit: id, from: b.since } });
  }
  // The team you have now vs an average one at baseline pay: its direct effects and its cost (M4).
  out.push({ id: 'team-effect', quarter: 0, kind: 'team', title: 'Your executive team vs an average one (their effects on the business and their pay)', m: { neutralTeam: true } });
  for (const log of s.history) {
    if (log.quarter < s.quarter - 4) {
      // Standing Investor Day targets stay in view until they are settled.
      if (s.day.now && log.quarter >= s.day.now.quarter) out.push(...quarterTargets(log).filter((t) => t.kind === 'day'));
      continue;
    }
    out.push(...quarterTargets(log));
  }
  return out;
}

/** Every non-default choice made in one quarter, besides initiatives and postures. */
export function quarterTargets(log: QuarterLog): Target[] {
  const out: Target[] = [];
  for (const c of log.cards) {
    if (!c.choice || c.choice === 'pass') continue;
    const ch = log.choices.find((x) => x.kind === c.kind && x.unitId === c.unitId);
    const t = { id: c.id, quarter: log.quarter, kind: 'card' as const, title: `${ch?.title ?? c.kind}: ${ch?.label ?? c.choice}`, m: { cardId: c.id }, ...(c.by ? { by: ROLE_INFO[c.by].title } : {}) };
    out.push(c.unitId ? { ...t, unitId: c.unitId } : t);
  }
  // Team changes: hires, firings, retention grants, settled clashes, measured against keeping things as they were.
  if (log.team && hasTeamOrders(log.team)) out.push({ id: `team-${log.quarter}`, quarter: log.quarter, kind: 'team', title: `Team: ${teamSummary(log)}`, m: { teamQuarter: log.quarter } });
  // What the CFO did with spare cash on autopilot.
  if (log.cash) out.push({ id: `cash-${log.quarter}`, quarter: log.quarter, kind: 'card', title: `Spare cash: ${cashMoveText(log.cash)}`, by: ROLE_INFO.cfo.title, m: { cashQuarter: log.quarter } });
  // Investor Day targets, or a reset of them.
  if (log.dayPicks?.length) {
    out.push({ id: `day-${log.quarter}`, quarter: log.quarter, kind: 'day', title: `${isDayQuarter(log.quarter) ? 'Investor Day' : 'Investor Day reset'}: ${pickLabel(log.dayPicks)}`, m: { dayQuarter: log.quarter }, ...(log.dayBy ? { by: ROLE_INFO[log.dayBy].title } : {}) });
  }
  // The annual plan, if it departs from the CHRO's default.
  if (log.plan && log.planDefault && !samePlan(log.plan, log.planDefault)) {
    out.push({ id: `plan-${log.quarter}`, quarter: log.quarter, kind: 'plan', title: `Annual plan: ${planSummary(log.plan, log.planDefault)}`, m: { planQuarter: log.quarter } });
  }
  // The call: the guide (if not the default cushion) and the answers, each measured on its own.
  const call = log.call;
  if (!call) return out;
  if (call.guide !== DEFAULT_GUIDE) {
    const read = call.read === 'raise' ? ', read as a raise' : call.read === 'cut' ? ', read as a cut' : ', read as held';
    const g = call.nextGuidance !== undefined ? ` at ${dollars(call.nextGuidance)}` : '';
    out.push({ id: `guide-${log.quarter}`, quarter: log.quarter, kind: 'guidance', title: `Guidance: ${guideDef(call.guide).label}${g}${read}`, m: { callQuarter: log.quarter, part: 'guide' } });
  }
  if (call.answers.length > 0 || call.tone !== 'balanced') {
    const said = call.answers.map((a) => `${a.kind} with ${ANALYSTS[a.analyst].name.split(' ')[0]}`).join(', ');
    const tone = call.tone !== 'balanced' ? `${call.tone} tone` : '';
    out.push({ id: `call-${log.quarter}`, quarter: log.quarter, kind: 'call', title: `Earnings call: ${[tone, said].filter(Boolean).join('; ')}`, m: { callQuarter: log.quarter, part: 'answers' } });
  }
  return out;
}

const volumeOf = (s: Session, unitId?: string) => s.state.units.filter((u) => !unitId || u.id === unitId).reduce((a, u) => a + u.volume, 0);
const ebitdaMargin = (s: Session) => {
  const r = s.records.at(-1)!;
  return r.income.adjustedEbitda / r.income.revenue;
};

const CAUSE_TEXT = {
  earnings: 'earnings',
  growth: 'the growth outlook',
  mix: 'the business mix',
  quality: 'EPS quality',
  balanceSheet: 'the balance sheet',
  credibility: 'credibility',
  investorDay: 'your targets',
  noise: 'investors’ reaction',
} satisfies Partial<Record<MoveCause, string>>;
export type StockCause = keyof typeof CAUSE_TEXT;

/**
 * Why the stock stands apart from the run without the choice: the Street's valuation inputs swapped from
 * that run's to the real ones, a group at a time. What they don't explain is how investors reacted.
 */
export function stockCause(actual: Session, cf: Session): RecapItem['why'] {
  const [a, b] = [cf.records.at(-1)!, actual.records.at(-1)!];
  const priceReturn = b.price / a.price - 1;
  if (Math.abs(priceReturn) < 0.0005) return undefined;
  const fair = Math.log(fairValuePerShare(b.valuation, STREET).perShare / fairValuePerShare(a.valuation, STREET).perShare);
  const sentimentMove = { reversion: 0, surprise: 0, noise: Math.log(1 + priceReturn) - fair, events: 0, news: 0 };
  const parts = explainMove({ ...b, valuationBefore: a.valuation, priceReturn, sentimentMove }, STREET);
  const top = parts.filter((p) => p.cause in CAUSE_TEXT).sort((x, y) => Math.sign(priceReturn) * (y.pct - x.pct))[0]!;
  return { cause: top.cause as StockCause, most: top.pct / priceReturn >= 0.5 };
}

/** The stock effect first, with its main reason: "+7.7% on the stock, mostly from credibility". */
export function stockLine(i: RecapItem): string {
  if (Math.abs(i.price) < 0.0005) return 'No effect on the stock so far';
  return `${pctDelta(i.price)} on the stock${i.why ? `, ${i.why.most ? 'mostly' : 'partly'} from ${CAUSE_TEXT[i.why.cause]}` : ''}`;
}

/** How big a change in each number has to be to matter about as much as the others: what ranks them. */
const WEIGHT = { revenue: 25, eps: 0.02, margin: 0.003, volume: 0.01, credibility: 0.03, morale: 2, shares: 0.01 };
const EFFECTS_SHOWN = 3;

/** The two or three numbers a choice changed most. Zeros are left out; null when nothing moved. */
export function effectLine(i: RecapItem): string | null {
  const points = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(Math.round(x))}`;
  const all: [keyof typeof WEIGHT, string][] = [
    ['revenue', `${moneyDelta(i.revenue)} revenue`],
    ['eps', `${dollarsDelta(i.eps)} EPS`],
    ['margin', `${ptsDelta(i.margin)} margin`],
    ['volume', `${pctDelta(i.volume)} ${i.unitId ? 'unit ' : ''}volume`],
    ['credibility', `${points(100 * i.credibility)} credibility`],
    ['morale', `${points(i.morale ?? 0)} morale`],
    ['shares', `${pctDelta(i.shares ?? 0)} shares`],
  ];
  const size = (k: keyof typeof WEIGHT) => Math.abs(i[k] ?? 0) / WEIGHT[k];
  const top = all
    .filter(([, text]) => /[1-9]/.test(text))
    .sort((a, b) => size(b[0]) - size(a[0]))
    .slice(0, EFFECTS_SHOWN);
  return top.length ? `${top.map(([, text]) => text).join(', ')} so far` : null;
}

/** The effect of one choice: actual minus the counterfactual, over the quarters since it was made. */
export function measure(actual: Session, cf: Session, since: number, unitId?: string): Pick<RecapItem, 'revenue' | 'eps' | 'margin' | 'volume' | 'price' | 'credibility' | 'quarters' | 'morale' | 'shares' | 'why'> {
  let revenue = 0;
  let eps = 0;
  for (let q = since; q < actual.quarter; q++) {
    revenue += actual.records[q]!.income.revenue - cf.records[q]!.income.revenue;
    eps += actual.records[q]!.income.adjustedEps - cf.records[q]!.income.adjustedEps;
  }
  const why = stockCause(actual, cf);
  return {
    ...(why ? { why } : {}),
    revenue,
    eps,
    margin: ebitdaMargin(actual) - ebitdaMargin(cf),
    volume: volumeOf(actual, unitId) / volumeOf(cf, unitId) - 1,
    price: actual.state.street.price / cf.state.street.price - 1,
    credibility: actual.state.street.credibility - cf.state.street.credibility,
    quarters: actual.quarter - since,
    morale: actual.workforce.morale - cf.workforce.morale,
    shares: actual.state.sharesOutstanding / cf.state.sharesOutstanding - 1,
  };
}

/** Measure every active decision and initiative for the quarter just played. */
export function recap(s: Session): RecapItem[] {
  if (s.phase !== 'results' || s.history.length === 0) return [];
  const targets = recapTargets(s);
  if (targets.length === 0) return [];
  // One baseline replay, keeping each briefing, so each counterfactual starts where its choice was made.
  const briefings: Session[] = [];
  replayFrom(newSession(s.seed, s.history[0]!.cards), s.history, s.quarter, undefined, (b) => briefings.push(b));
  return targets.map((t) => {
    const cf = replayFrom(briefings[t.quarter]!, s.history, s.quarter, t.m);
    const item: RecapItem = { id: t.id, quarter: t.quarter, kind: t.kind, title: t.title, ...measure(s, cf, t.quarter, t.unitId) };
    if (t.status) item.status = t.status;
    if (t.by) item.by = t.by;
    if (t.unitId) item.unitId = t.unitId;
    return item;
  });
}

export const recapWhen = (q: number) => quarterShort(q);

/** A quarter's team orders in a line (as logged when the quarter was reported). */
export function teamSummary(log: QuarterLog): string {
  return log.teamText ?? 'team changes';
}
