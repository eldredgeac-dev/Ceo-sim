/**
 * "Your decisions at work" (design doc §3c). Every active decision and initiative is measured by
 * re-running the seeded game without it, not estimated: same world, same cards, same everything
 * else, just that one choice taken back. The difference is its effect so far.
 */
import { unitDef } from './units';
import { initiativeId, initiativeTitle, statusLabel, type Orders } from './initiatives';
import { explainMove, type MoveCause } from '../engine/attribution';
import { grossProfit, operatingProfit } from '../engine/bridge';
import type { PeriodPoint, QuarterRecord } from '../engine/types';
import { fairValuePerShare, versus } from '../engine/street';
import { priceOf } from './mna';
import { exitText } from './exits';
import { cent, centUnit, dollars, dollarsDelta, hair, money, moneyDelta, pctDelta, ptsDelta, quarterShort, quarterTag } from './format';
import { isReviewQuarter, postureDef } from './bu';
import { strategyDef } from './strategy';
import { COMPANY, STREET, closeQuarter, dayOne, newSession, startNextQuarter, type QuarterLog, type Session } from './session';
import { defaultCall, guideDef, type CallLog } from './call';
import { ANALYSTS } from './people';
import { guideMoveText, type YearPick } from './yearguide';
import { cashMoveText } from './treasury';
import { adopt, applyAsk } from './authorization';
import { betsText } from './markets';
import { ON_PLAN, capitalSummary, checkText, sameCapital } from './allocation';
import { FIRST_DAY, dayFrom, isDayQuarter, pickLabel } from './investorday';
import { planSummary, samePlan } from './workforce';
import { fillSeats } from './forecasts';
import { ROLE_INFO, emptyTeamOrders, hasTeamOrders, type TeamOrders } from './execs';

/**
 * One choice to take back in a counterfactual run: a card, an initiative, or a call's guidance
 * (back to the default cushion) or answers (back to the prepared remarks, no promises).
 */
export type Mutation =
  | { cardId: string }
  | { initiativeId: string }
  | { callQuarter: number; part: 'guide' | 'answers' }
  /** What you said about the full year in a quarter (back to the CFO's draft, or to keeping it). */
  | { guideQuarter: number }
  | { planQuarter: number }
  /** One posture, from the review that set it until the next change (`to`, if there was one). */
  | { buUnit: string; from: number; to?: number }
  | { teamQuarter: number }
  | { cashQuarter: number }
  /** The year's capital plan (back to the CFO's draft), or one quarter's change of pace. */
  | { capitalQuarter: number }
  | { checkQuarter: number }
  /** What you asked the board to authorize in a quarter: you never asked. */
  | { askQuarter: number }
  /** The company bought in a quarter, or the overhead cut in one. */
  | { dealQuarter: number }
  | { cutQuarter: number }
  /** A unit that left in a quarter (it stays, on Maintain). */
  | { exitUnit: string; quarter: number }
  /** The Investor Day targets set (or reset) in a quarter. */
  | { dayQuarter: number }
  /** The year's bets on end markets (back to the CMO's draft). */
  | { betQuarter: number }
  /** The main strategy, from the year it was picked until it changed (`to`, if it did): no single strategy instead. */
  | { strategyFrom: number; to?: number }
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
export const defaultGuide = () => defaultCall(guideDef('conservative').sandbag).guide;

function mutateCall(call: CallLog | undefined, quarter: number, m?: Mutation): CallLog | undefined {
  if (takesAll(m)) return { ...defaultCall(guideDef(defaultGuide()).sandbag) };
  if (!call || !m || !('callQuarter' in m) || m.callQuarter !== quarter) return call;
  if (m.part === 'guide') return { ...call, guide: defaultGuide() };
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
    ...(orders.launch && orders.launch.id !== id ? { launch: orders.launch } : {}),
    ...(orders.trial && orders.trial.id !== id ? { trial: orders.trial } : {}),
  };
}

/** The board's authorization as it stood: a quarter from before there was one plays without it, and what was asked and answered since is repeated. */
function authFor(s: Session, log: QuarterLog, m: { all: boolean; mine: boolean; plan: boolean }): Session {
  if (!log.asks) return { ...s, auth: undefined, asks: undefined, authCover: undefined };
  const { authCover: draft, ...rest } = adopt(s);
  // The CFO's request as answered, or (for the CFO's own draft) as this run's board would answer it.
  const cover = m.all || m.plan ? draft : log.authCover;
  const start: Session = { ...rest, asks: [], ...(cover ? { authCover: cover } : {}) };
  return m.all || m.mine ? start : log.asks.reduce(applyAsk, start);
}
const pickAuth = (s: Session) => (s.auth ? { auth: s.auth, asks: s.asks ?? [], ...(s.authCover ? { authCover: s.authCover } : {}) } : {});

/** Play one logged quarter from its briefing to its results, optionally taking one choice back. */
export function playLogged(s: Session, log: QuarterLog, m?: Mutation): Session {
  const all = takesAll(m);
  let cards = s.cards;
  if (all) cards = m && 'worldOnly' in m ? [] : cards.map((c) => ({ ...c, choice: 'pass' }));
  else if (m && 'cardId' in m) cards = cards.map((c) => (c.id === m.cardId ? { ...c, choice: 'pass' } : c));
  const auth = authFor(s, log, { all, mine: !!m && 'askQuarter' in m && m.askQuarter === s.quarter, plan: !!m && 'capitalQuarter' in m && m.capitalQuarter === s.quarter });
  // The annual plan as logged, or (when it is the choice taken back) the CHRO's default for that briefing.
  const plan = all || (m && 'planQuarter' in m && m.planQuarter === s.quarter) ? s.planDefault : (log.plan ?? s.plan);
  const capital = all || (m && 'capitalQuarter' in m && m.capitalQuarter === s.quarter) ? s.capitalDefault : (log.capital ?? auth.capital);
  const capitalCheck = all || (m && 'checkQuarter' in m && m.checkQuarter === s.quarter) ? ON_PLAN : (log.check ?? ON_PLAN);
  // The unit postures as reviewed, or (when one is taken back) that unit on Maintain while it was in force.
  let postures = log.postures ?? s.postures;
  if (all) postures = Object.fromEntries(Object.keys(postures).map((id) => [id, 'maintain' as const]));
  else if (m && 'buUnit' in m && s.quarter >= m.from && s.quarter < (m.to ?? Infinity)) postures = { ...postures, [m.buUnit]: 'maintain' };
  // Team orders as logged, or none (when they are the choice taken back).
  const noTeam = all || (m && 'teamAll' in m);
  let teamOrders: TeamOrders = noTeam || (m && 'teamQuarter' in m && m.teamQuarter === s.quarter) ? emptyTeamOrders() : (log.team ?? emptyTeamOrders());
  // Someone who left only in this run is replaced the way the CHRO always does it.
  if (m && !all && !noTeam && !('teamQuarter' in m && m.teamQuarter === s.quarter)) teamOrders = { ...teamOrders, hire: fillSeats(s, teamOrders) };
  const neutral = noTeam || (m && 'neutralTeam' in m) ? { neutralTeam: true } : {};
  const calm = m && 'worldOnly' in m ? { calm: true } : {};
  const cash = all || (m && 'cashQuarter' in m && m.cashQuarter === s.quarter) ? undefined : log.cash;
  const dayPicks = all || (m && 'dayQuarter' in m && m.dayQuarter === s.quarter) ? [] : (log.dayPicks ?? []);
  const stays = m && 'exitUnit' in m && m.quarter === s.quarter ? m.exitUnit : undefined;
  const exits = all ? {} : Object.fromEntries(Object.entries(log.exits ?? {}).filter(([id]) => id !== stays));
  // Everyone's numbers as logged: the CFO's draft in a first quarter, or the guide as it stood, when yours is taken back.
  const said = log.guide;
  const usual = s.quarter % 4 === 0 ? 'cautious' : 'keep';
  const takeBack = all || (m && 'guideQuarter' in m && m.guideQuarter === s.quarter);
  const kept = usual === 'keep' && s.guide ? s.guide.eps : said?.base;
  const guidePick = !said ? undefined : takeBack || said.pick === usual ? { pick: usual as YearPick, eps: kept!, base: kept! } : said;
  const { dealPick: _pick, cutLeftover: _cut, board: _board, analysts: _analysts, goalAsks: _asks, guidePick: _said, auth: _auth, asks: _mine, authCover: _cover, strategyPick: _strategy, ...rest } = auth;
  const bid = all || (m && 'dealQuarter' in m && m.dealQuarter === s.quarter) || !log.dealPick ? {} : { dealPick: log.dealPick, ...(log.dealOutcome ? { dealTold: log.dealOutcome } : {}) };
  const bets = all || (m && 'betQuarter' in m && m.betQuarter === s.quarter) ? s.betsDefault : (log.bets ?? s.bets);
  const noStrategy = all || (m && 'strategyFrom' in m && s.quarter >= m.strategyFrom && s.quarter < (m.to ?? Infinity));
  const strategyPick = isReviewQuarter(s.quarter) ? { strategyPick: noStrategy ? ('mixed' as const) : (log.strategy ?? ('mixed' as const)) } : {};
  const cut = all || (m && 'cutQuarter' in m && m.cutQuarter === s.quarter) || !log.cutLeftover ? {} : { cutLeftover: true };
  return closeQuarter({ ...rest, ...pickAuth(auth), ...(guidePick ? { guidePick } : {}), ...bid, ...cut, ...strategyPick, exits, bets, ...neutral, ...calm, cash, dayPicks, cards, plan, capital, capitalCheck, postures, teamOrders, orders: mutateOrders(log.orders, s.quarter, m) }, mutateCall(log.call, s.quarter, m));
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
    s = startNextQuarter(s, history[s.quarter]!);
  }
}

/** Replay a whole session from its seed and log through quarter `upTo` (default: all of it). */
export function replay(seed: number, history: QuarterLog[], upTo = history.length, m?: Mutation): Session {
  return replayFrom(newSession(seed, history[0]!.cards, { bosses: !!history[0]!.bosses }), history, upTo, m);
}

/** What a choice does to the business: sales, margins (company-wide, 0.01 = 1 point), adjusted EPS, and cash. */
export interface Marks {
  sales: number;
  grossMargin: number;
  operatingMargin: number;
  eps: number;
  /** Cash in the company, after debt: more (+) or less (−) than without it. */
  cash: number;
}

/** The marks of a stretch of quarters: this game against another. */
function marksOf(a: QuarterRecord[], b: QuarterRecord[]): Omit<Marks, 'cash'> {
  const sum = (rs: QuarterRecord[], f: (p: PeriodPoint) => number) => rs.reduce((t, r) => t + f(r.point), 0);
  const margin = (rs: QuarterRecord[], f: (p: PeriodPoint) => number) => sum(rs, f) / Math.max(1, sum(rs, (p) => p.revenue));
  return {
    sales: sum(a, (p) => p.revenue) - sum(b, (p) => p.revenue),
    grossMargin: margin(a, grossProfit) - margin(b, grossProfit),
    operatingMargin: margin(a, operatingProfit) - margin(b, operatingProfit),
    eps: sum(a, (p) => p.adjustedEps) - sum(b, (p) => p.adjustedEps),
  };
}
const netCash = (r?: QuarterRecord) => (r ? r.balance.cash - r.balance.debt : 0);
/** The latest quarter's change in cash after debt (from zero in the first, where every run starts alike). */
export const cashChange = (s: Session) => netCash(s.records.at(-1)) - netCash(s.records.at(-2));

export interface RecapItem {
  id: string;
  /** Quarter the choice was made (0-based). */
  quarter: number;
  kind: 'initiative' | 'card' | 'guidance' | 'call' | 'plan' | 'team' | 'bu' | 'day' | 'deal' | 'exit' | 'capital' | 'bets' | 'strategy';
  /** Decided or started by an exec on autopilot (their title), not by you. */
  by?: string;
  title: string;
  /** For initiatives: running, done, failed or killed. */
  status?: string;
  /** The same for the screen: a venture that worked says how it was launched (missing in older saves). */
  statusLabel?: string;
  unitId?: string;
  /** Effects so far vs the run without it: revenue summed ($M), adjusted EPS summed ($/share). */
  revenue: number;
  eps: number;
  /** Its effect on the business in the latest quarter, and since it was made. */
  marks?: { now: Marks; all: Marks };
  /** Adjusted EPS difference in the latest quarter alone (missing in older saves, like the pipeline and the plan). */
  epsNow?: number;
  /** Sales difference in the latest quarter alone ($M). */
  revenueNow?: number;
  /** R&D pipeline value difference now (0.05 = 5% more). */
  rdPipeline?: number;
  /** For initiatives: what the owner's forecast at the start said it would have added to EPS by now, and when it would pay back. */
  plan?: { byNow: number; payback: number | null };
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
  /** Where a big credibility difference came from, in a sentence (missing when it is small, and in older saves). */
  credibilityWhy?: string;
  /** The quarter that made most of that difference. */
  credibilityAt?: number;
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
  statusLabel?: string;
  unitId?: string;
  by?: string;
  m: Mutation;
}

/** What "Your decisions at work" measures: initiatives still in play, and non-default choices from the last 4 quarters (annual plans: the last year's). */
export function recapTargets(s: Session): Target[] {
  const out: Target[] = [];
  for (const a of s.initiatives) {
    // Nothing more will come of these: they leave the list, and count among your older choices.
    if ((a.status === 'killed' || a.status === 'failed') && (a.ended ?? 0) < s.quarter - 4) continue;
    const t = { id: a.id, quarter: a.start, kind: 'initiative' as const, title: initiativeTitle(a), status: a.status, statusLabel: statusLabel(a), m: { initiativeId: a.id }, ...(a.by ? { by: ROLE_INFO[a.by].title } : {}) };
    out.push(a.unitId ? { ...t, unitId: a.unitId } : t);
  }
  // Each unit's posture, against running it on Maintain since it was set.
  for (const [id, b] of Object.entries(s.book)) {
    if (b.since < 0 || b.posture === 'maintain' || b.posture === 'exit') continue;
    const unit = unitDef(id)!.short;
    out.push({ id: `bu-${id}-${b.since}`, quarter: b.since, kind: 'bu', title: `${unit}: ${postureDef(b.posture).label} posture`, unitId: id, m: { buUnit: id, from: b.since }, ...draftedBy(s.history.find((h) => h.quarter === b.since), id) });
  }
  // The main strategy: today's, and one you left in the last year.
  out.push(...strategyTargets(s.history).filter((t) => t.to === undefined || t.to >= s.quarter - 4).map(({ to: _to, ...t }) => t));
  // The team you have now vs an average one at baseline pay: its direct effects and its cost (M4).
  out.push({ id: 'team-effect', quarter: 0, kind: 'team', title: 'Your executive team vs an average one', m: { neutralTeam: true } });
  for (const log of s.history) {
    if (log.quarter < s.quarter - 4) {
      // Standing Investor Day targets stay in view until they are settled.
      if (s.day.now && log.quarter >= s.day.now.quarter) out.push(...quarterTargets(log, dayFrom(s)).filter((t) => t.kind === 'day'));
      continue;
    }
    out.push(...quarterTargets(log, dayFrom(s)));
  }
  return out;
}

/** Each main strategy, from the year it was picked until it changed, against having none in those years. */
export function strategyTargets(history: QuarterLog[]): (Target & { to?: number })[] {
  const picks = history.filter((h) => h.strategy);
  const changes = picks.filter((h, i) => h.strategy !== picks[i - 1]?.strategy);
  return changes.flatMap(({ quarter, strategy }, i) => {
    if (strategy === 'mixed') return [];
    const to = changes[i + 1]?.quarter;
    const end = to !== undefined ? { to } : {};
    return [{ id: `strategy-${quarter}`, quarter, kind: 'strategy' as const, title: `Main strategy: ${strategyDef(strategy!).label}`, m: { strategyFrom: quarter, ...end }, ...end }];
  });
}

/** A posture you left as the unit's president drafted it. */
export const draftedBy = (log: QuarterLog | undefined, unitId: string): { by?: string } => {
  const d = log?.drafts?.[unitId];
  return d && d.posture === log!.postures?.[unitId] ? { by: d.name } : {};
};

/** Every non-default choice made in one quarter, besides initiatives and postures. */
export function quarterTargets(log: QuarterLog, firstDay = FIRST_DAY): Target[] {
  const out: Target[] = [];
  for (const c of log.cards) {
    if (!c.choice || c.choice === 'pass') continue;
    const ch = log.choices.find((x) => x.kind === c.kind && x.unitId === c.unitId);
    const t = { id: c.id, quarter: log.quarter, kind: 'card' as const, title: `${ch?.title ?? c.kind}: ${ch?.label ?? c.choice}`, m: { cardId: c.id }, ...(c.by ? { by: c.byName ?? ROLE_INFO[c.by].title } : {}) };
    out.push(c.unitId ? { ...t, unitId: c.unitId } : t);
  }
  // Team changes: hires, firings, retention grants, settled clashes, measured against keeping things as they were.
  if (log.team && hasTeamOrders(log.team)) out.push({ id: `team-${log.quarter}`, quarter: log.quarter, kind: 'team', title: `Team: ${teamSummary(log)}`, m: { teamQuarter: log.quarter } });
  // A company bought, a unit that left, leftover overhead cut.
  if (log.offer && log.dealPick && log.dealOutcome === 'won') out.push({ id: `deal-${log.quarter}`, quarter: log.quarter, kind: 'deal', title: `Bought ${log.offer.name} for ${money(priceOf(log.offer, log.dealPick.bid))}`, unitId: log.offer.unitId, m: { dealQuarter: log.quarter } });
  for (const [id, x] of Object.entries(log.exits ?? {})) out.push({ id: `exit-${id}-${log.quarter}`, quarter: log.quarter, kind: 'exit', title: exitText(unitDef(id)!.short, x), unitId: id, m: { exitUnit: id, quarter: log.quarter } });
  if (log.cutLeftover) out.push({ id: `overhead-${log.quarter}`, quarter: log.quarter, kind: 'exit', title: 'Cut leftover overhead', m: { cutQuarter: log.quarter } });
  // The capital plan, if it departs from the CFO's draft, and a quarter you changed its pace.
  if (log.capital && log.capitalDefault && !sameCapital(log.capital, log.capitalDefault)) out.push({ id: `capital-${log.quarter}`, quarter: log.quarter, kind: 'capital', title: `Capital plan: ${capitalSummary(log.capital, log.capitalDefault)}`, m: { capitalQuarter: log.quarter } });
  if (log.check) out.push({ id: `check-${log.quarter}`, quarter: log.quarter, kind: 'capital', title: `Capital check: ${checkText(log.check, log.checkBuyback ?? 0)}`, m: { checkQuarter: log.quarter } });
  // What the board authorized at your request: without it, you could have bought less.
  const got = (log.asks ?? []).reduce((a, x) => a + x.granted, 0);
  if (got) out.push({ id: `ask-${log.quarter}`, quarter: log.quarter, kind: 'capital', title: `Board authorization: ${money(got)} of buybacks`, m: { askQuarter: log.quarter } });
  // Bets on end markets, if they aren't the CMO's.
  if (log.bets && log.betsDefault && [...log.bets].sort().join() !== [...log.betsDefault].sort().join()) out.push({ id: `bets-${log.quarter}`, quarter: log.quarter, kind: 'bets', title: `Priority markets: ${betsText(log.bets)}`, m: { betQuarter: log.quarter } });
  // What the CFO did with spare cash on autopilot.
  if (log.cash) out.push({ id: `cash-${log.quarter}`, quarter: log.quarter, kind: 'card', title: `Spare cash: ${cashMoveText(log.cash)}`, by: ROLE_INFO.cfo.title, m: { cashQuarter: log.quarter } });
  // Investor Day targets, or a reset of them.
  if (log.dayPicks?.length) {
    out.push({ id: `day-${log.quarter}`, quarter: log.quarter, kind: 'day', title: `${isDayQuarter(log.quarter, firstDay) ? 'Investor Day' : 'Investor Day reset'}: ${pickLabel(log.dayPicks)}`, m: { dayQuarter: log.quarter }, ...(log.dayBy ? { by: ROLE_INFO[log.dayBy].title } : {}) });
  }
  // The annual plan, if it departs from the CHRO's default.
  if (log.plan && log.planDefault && !samePlan(log.plan, log.planDefault)) {
    out.push({ id: `plan-${log.quarter}`, quarter: log.quarter, kind: 'plan', title: `Annual plan: ${planSummary(log.plan, log.planDefault)}`, m: { planQuarter: log.quarter } });
  }
  // The full-year guide, if you gave one other than the CFO's draft, or moved it.
  if (log.guide && log.guide.pick !== 'cautious' && log.guide.pick !== 'keep') out.push({ id: `year-${log.quarter}`, quarter: log.quarter, kind: 'guidance', title: guideMoveText(log.guide.pick, log.guide.eps), m: { guideQuarter: log.quarter } });
  // The call: the guide (if not the default cushion) and the answers, each measured on its own.
  const call = log.call;
  if (!call) return out;
  if (call.guide !== defaultGuide()) {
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
  standing: 'results against rivals',
  mix: 'the business mix',
  quality: 'EPS quality',
  balanceSheet: 'the balance sheet',
  credibility: 'credibility',
  investorDay: 'your targets',
  noise: 'investors’ reaction',
  deal: 'the deal',
  financing: 'how you paid',
  exit: 'the exit',
} satisfies Partial<Record<MoveCause, string>>;
export type StockCause = keyof typeof CAUSE_TEXT;

/**
 * Why the stock stands apart from the run without the choice: the Street's valuation inputs swapped from
 * that run's to the real ones, a group at a time. What they don't explain is how investors reacted.
 */
export function stockCause(actual: Session, cf: Session): RecapItem['why'] {
  const [a, b] = [cf.records.at(-1)!, actual.records.at(-1)!];
  const priceReturn = b.price / a.price - 1;
  // A spin-off moves value out of the price and into holders' hands: no single input explains that.
  if (Math.abs(holding(actual, cf) - 1 - priceReturn) > 0.02) return undefined;
  if (Math.abs(priceReturn) < 0.0005) return undefined;
  const fair = Math.log(fairValuePerShare(b.valuation, STREET).perShare / fairValuePerShare(a.valuation, STREET).perShare);
  const sentimentMove = { reversion: 0, surprise: 0, noise: Math.log(1 + priceReturn) - fair, events: 0, news: 0 };
  // A deal both runs closed isn't what the choice did: only one the other run lacks gets its own cause.
  const { portfolio, ...rest } = b;
  const own = a.portfolio?.length ? rest : b;
  const parts = explainMove({ ...own, valuationBefore: a.valuation, priceReturn, sentimentMove }, STREET);
  const top = parts.filter((p) => p.cause in CAUSE_TEXT).sort((x, y) => Math.sign(priceReturn) * (y.pct - x.pct))[0]!;
  return { cause: top.cause as StockCause, most: top.pct / priceReturn >= 0.5 };
}

/** "mostly through credibility": the main reason a choice moved the stock. */
export const causeText = (w: NonNullable<RecapItem['why']>, by = 'from') => `${w.most ? 'mostly' : 'partly'} ${by} ${CAUSE_TEXT[w.cause]}`;

/** A credibility difference worth explaining (3 points on the 0-100 score). */
const BIG_CREDIBILITY = 0.03;

/**
 * Why a choice moved credibility: the quarter that made most of the difference, and what happened in it with and
 * without the choice. Saving money earns no trust by itself. It moves EPS after the guide is set, and that can
 * turn a miss into a beat.
 */
export function credibilityWhy(actual: Session, cf: Session, since: number): { text: string; quarter: number } | undefined {
  const total = actual.state.street.credibility - cf.state.street.credibility;
  if (Math.abs(total) < BIG_CREDIBILITY) return undefined;
  const sign = Math.sign(total);
  const change = (s: Session, q: number) => s.records[q]!.credibility - s.records[q]!.credibilityBefore;
  let q = since;
  for (let i = since; i < actual.quarter; i++) if (sign * (change(actual, i) - change(cf, i)) > sign * (change(actual, q) - change(cf, q))) q = i;
  const [a, b] = [actual.records[q]!, cf.records[q]!];
  const when = quarterTag(q);
  const say = (text: string) => ({ text, quarter: q });
  const gradual = say(`Small differences since you made it, the biggest in ${when}.`);
  if (sign * (change(actual, q) - change(cf, q)) < 0.3 * Math.abs(total)) return gradual;

  // How the guide turned out, when that is the bigger part of the difference.
  const fromGuide = (a.guideCallCredibility ?? 0) - (b.guideCallCredibility ?? 0);
  if (a.guideCall !== b.guideCall && sign * fromGuide > Math.abs(change(actual, q) - change(cf, q)) / 2) {
    const was = (r: typeof a) => (r.guideCall === 'delivered' ? 'you delivered the raised guide' : r.guideCall === 'warned' ? 'your warning came true' : 'your warning was a false alarm');
    const other = (r: typeof a) => (r.guideCall === 'delivered' ? 'you would have delivered a raised guide' : r.guideCall === 'warned' ? 'your warning would have come true' : 'your warning would have been a false alarm');
    if (a.guideCall && b.guideCall) return say(`In ${when}, ${was(a)}. Without this, ${other(b)}.`);
    if (!a.guideCall) return say(`Without this, in ${when}, ${other(b)}.`);
    const instead = a.guideCall !== 'delivered' ? 'the guide wouldn’t have read as a warning' : versus(b.income.adjustedEps, b.guidance) < 0 ? 'you would have fallen short of it' : 'it wouldn’t have read as a raise';
    return say(`In ${when}, ${was(a)}. Without this, ${instead}.`);
  }

  const [va, vb] = [versus(a.income.adjustedEps, a.consensus), versus(b.income.adjustedEps, b.consensus)];
  const did = va > 0 ? 'beat' : va < 0 ? 'missed' : 'met';
  const would = vb > 0 ? 'beaten' : vb < 0 ? 'missed' : 'met';
  const now = `${when} EPS of ${dollars(a.income.adjustedEps)} ${did} the Street’s ${dollars(a.consensus)}${hair(a.income.adjustedEps, a.consensus)}.`;
  const bar = dollars(a.consensus) === dollars(b.consensus) ? 'it' : dollars(b.consensus);
  if (va < 0 !== vb < 0 && sign > 0 === vb < 0) return say(`${now} Without this, ${dollars(b.income.adjustedEps)} would have ${would} ${bar}.`);
  // Both missed: only call one bigger when the cents on screen show it.
  const short = (x: typeof a) => Math.round((cent(x.consensus) - cent(x.income.adjustedEps)) / centUnit());
  if (va < 0 && vb < 0 && sign * (short(b) - short(a)) > 0) return say(`${now} Without this it would have been a ${sign > 0 ? 'bigger' : 'smaller'} miss: ${dollars(b.income.adjustedEps)} against ${dollars(b.consensus)}.`);
  return gradual;
}

/** What a share is worth in one run against another. When a unit was spun off in only one of them, its stock counts too. */
function holding(a: Session, b: Session): number {
  const spun = (s: Session) => s.records.reduce((x, r) => x + (r.spinValue ?? 0), 0);
  const price = a.state.street.price / b.state.street.price;
  return Math.abs(spun(a) - spun(b)) < 0.01 ? price : (price * a.state.tsrUnits) / b.state.tsrUnits;
}

/** The effect of one choice: actual minus the counterfactual, over the quarters since it was made. */
export function measure(actual: Session, cf: Session, since: number, unitId?: string): Pick<RecapItem, 'revenue' | 'eps' | 'margin' | 'volume' | 'price' | 'credibility' | 'credibilityWhy' | 'credibilityAt' | 'quarters' | 'morale' | 'shares' | 'why' | 'epsNow' | 'revenueNow' | 'rdPipeline' | 'marks'> {
  let revenue = 0;
  let eps = 0;
  for (let q = since; q < actual.quarter; q++) {
    revenue += actual.records[q]!.income.revenue - cf.records[q]!.income.revenue;
    eps += actual.records[q]!.income.adjustedEps - cf.records[q]!.income.adjustedEps;
  }
  const why = stockCause(actual, cf);
  const trust = credibilityWhy(actual, cf, since);
  const [now, then] = [actual.records.at(-1)!, cf.records.at(-1)!];
  const upTo = actual.quarter;
  const cash = netCash(now) - netCash(then);
  const cashBefore = upTo - since > 1 ? netCash(actual.records[upTo - 2]) - netCash(cf.records[upTo - 2]) : 0;
  const marks = {
    now: { ...marksOf([now], [then]), cash: cash - cashBefore },
    all: { ...marksOf(actual.records.slice(since, upTo), cf.records.slice(since, upTo)), cash },
  };
  return {
    ...(why ? { why } : {}),
    ...(trust ? { credibilityWhy: trust.text, credibilityAt: trust.quarter } : {}),
    revenue,
    eps,
    marks,
    epsNow: now.income.adjustedEps - then.income.adjustedEps,
    revenueNow: now.income.revenue - then.income.revenue,
    rdPipeline: then.pipelineValue > 0 ? now.pipelineValue / then.pipelineValue - 1 : 0,
    margin: ebitdaMargin(actual) - ebitdaMargin(cf),
    volume: volumeOf(actual, unitId) && volumeOf(cf, unitId) ? volumeOf(actual, unitId) / volumeOf(cf, unitId) - 1 : 0,
    price: holding(actual, cf) - 1,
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
  replayFrom(dayOne(s), s.history, s.quarter, undefined, (b) => briefings.push(b));
  return targets.map((t) => {
    const cf = replayFrom(briefings[t.quarter]!, s.history, s.quarter, t.m);
    const item: RecapItem = { id: t.id, quarter: t.quarter, kind: t.kind, title: t.title, ...measure(s, cf, t.quarter, t.unitId) };
    if (t.status) item.status = t.status;
    if (t.statusLabel) item.statusLabel = t.statusLabel;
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
