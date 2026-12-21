/**
 * One playable tenure on top of the engine: the session the UI drives and saves.
 * Pure TypeScript, no DOM. Everything is deterministic from the seed and the player's choices.
 */
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { operateQuarter } from '../engine/accounting';
import { generateShockPath, zeroShocks } from '../engine/macro';
import { clamp, netDebt, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';
import { DEFAULT_SANDBAG, createCompany, playQuarter, quarterGuidance } from '../engine/sim';
import { explainMove } from '../engine/attribution';
import { formConsensus, guideRead } from '../engine/street';
import { Rng } from '../engine/rng';
import type { CompanyState, Decisions, QuarterRecord, QuarterShocks } from '../engine/types';
import { callInput, defaultCall, guideDef, type CallLog, type CallState, type GuideOption } from './call';
import { applyCardPolicy, applyCardQuarter, choiceLabel, cardView, drawCards, EVENT_COOLDOWN } from './cards';
import { CONSEQUENCES } from './consequences';
import type { Cause, Fx, Note, Pending } from './fx';
import { advanceInitiatives, applyInitiatives, emptyOrders, withOrders, type Initiative, type Orders } from './initiatives';
import { kpiSnapshot, type Kpi } from './kpis';
import { ANALYSTS } from './people';
import { quarterTag as quarterTagOf } from './format';
import { newRivals, peerTsr, reactToPrices, rivalInitiatives, stepRivals, type RivalMove, type RivalState } from './rivals';

export const SAVE_VERSION = 4;
/** Quick Play (design doc §4): a 20-quarter run. */
export const TENURE_QUARTERS = 20;
export const ENGINE = defaultEngineParams;
export const STREET = defaultStreetParams;
export const COMPANY = industrialCompany;

/** Standing orders the autopilot follows until the player changes them. */
export interface Policy {
  /** Per BU: R&D, capex and sales spend as multiples of baseline. */
  rd: Record<string, number>;
  capex: Record<string, number>;
  sales: Record<string, number>;
  /** Dividend as a share of trailing adjusted EPS, reset each Q1. */
  payout: number;
  /** Guidance shading: 0.04 = guide 4% below the internal forecast. Set by your last call's guide. */
  sandbag: number;
}

export interface CardState {
  id: string;
  /** A core lever (cards.ts) or a situation (events.ts, consequences.ts). */
  kind: string;
  unitId?: string;
  /** The rival the card is about, if any. */
  rivalId?: string;
  /** Dollar amount the card is about ($M), where it has one. */
  amount?: number;
  /** Card-specific detail (which customer, a target, a delay). */
  data?: number;
  /** Pre-drawn luck for outcomes decided when the quarter closes. */
  roll?: number;
  /** For a consequence card: the earlier decision it came from. */
  cause?: Cause;
  /** Chosen option id; 'pass' takes the default; null = not decided yet (autopilot takes the default). */
  choice: string | null;
}

export interface QuarterLog {
  quarter: number;
  choices: { kind: string; unitId?: string; choice: string; label: string; title: string }[];
  /** The biggest piece of news beyond the numbers this quarter, for "What moved the stock". */
  news?: string;
  /** The cards as dealt and decided, and the strategy orders: enough to replay the quarter exactly. */
  cards: CardState[];
  orders: Orders;
  /**
   * "What moved the stock", with randomness split out: the move the quarter would have had with
   * no company-specific luck (same market, same decisions), by cause, plus `luck` = the rest.
   */
  moved: { cause: string; pct: number }[];
  /** The earnings call that closed the quarter: guidance, tone and answers. */
  call?: CallLog;
}

/** briefing -> call (results are in; guidance and Q&A still open) -> results -> next briefing. */
export type Phase = 'briefing' | 'call' | 'results' | 'ended';

export interface Session {
  version: number;
  seed: number;
  /** Quarters completed. */
  quarter: number;
  phase: Phase;
  state: CompanyState;
  records: QuarterRecord[];
  policy: Policy;
  cards: CardState[];
  /** The Street's revenue estimate for each played quarter. */
  revenueEstimates: number[];
  /** The peer group: three named rivals playing in the same world. */
  rivals: RivalState[];
  /** Consequences of past choices still waiting to come back. */
  pending: Pending[];
  /** Consequences that came back as headlines, newest last (the current quarter's show on the briefing). */
  notes: Note[];
  /** Quarter each card kind was last dealt (no repeats within EVENT_COOLDOWN quarters). */
  dealt: Record<string, number>;
  /** Lasting state from past choices (e.g. a hiring freeze in force until a quarter). */
  flags: Record<string, number>;
  history: QuarterLog[];
  /** Strategic initiatives started so far (running, done, failed or killed). */
  initiatives: Initiative[];
  /** Start, scale-up and kill orders for this quarter (the strategy slot). */
  orders: Orders;
  /** The operating scoreboard, one snapshot per played quarter. */
  kpis: Kpi[];
  /** "Your decisions at work" for the quarter just played (recap.ts), once measured. */
  recap?: import('./recap').RecapItem[];
  /** During the earnings call: the briefing to re-close from, and the guidance options. */
  call?: CallState;
}

const GUIDE_IDS = ['stretch', 'plan', 'conservative', 'sandbag'] as const;
const ANALYST_NAMES = Object.fromEntries(Object.entries(ANALYSTS).map(([k, v]) => [k, v.name])) as Record<string, string>;

const shockCache = new Map<number, QuarterShocks[]>();
export function shocksFor(seed: number, quarter: number): QuarterShocks {
  let path = shockCache.get(seed);
  if (!path) {
    path = generateShockPath(seed, TENURE_QUARTERS, COMPANY.units.length).shocks;
    shockCache.set(seed, path);
  }
  return path[quarter]!;
}

export function defaultPolicy(): Policy {
  const ones = Object.fromEntries(COMPANY.units.map((u) => [u.id, 1]));
  return { rd: { ...ones }, capex: { ...ones }, sales: { ...ones }, payout: 0.4, sandbag: DEFAULT_SANDBAG };
}

export function newSession(seed: number, forced?: CardState[]): Session {
  const world = generateShockPath(seed, TENURE_QUARTERS, COMPANY.units.length);
  const state = createCompany(COMPANY, ENGINE, STREET, world.startRegime);
  const s: Session = {
    version: SAVE_VERSION,
    seed,
    quarter: 0,
    phase: 'briefing',
    state,
    records: [],
    policy: defaultPolicy(),
    cards: [],
    revenueEstimates: [],
    rivals: newRivals(world.startRegime),
    pending: [],
    notes: [],
    dealt: {},
    flags: {},
    history: [],
    initiatives: [],
    orders: emptyOrders(),
    kpis: [],
  };
  return deal(s, [], forced);
}

/**
 * The cards of a replayed quarter: the logged situations and levers with their logged choices,
 * and the replay's own consequence cards in place of the logged ones (a counterfactual can change
 * which consequences come due).
 */
function forcedDeal(due: CardState[], forced: CardState[]): CardState[] {
  const left = [...due];
  const cards: CardState[] = [];
  for (const f of forced) {
    if (!f.cause) {
      cards.push({ ...f });
      continue;
    }
    const i = left.findIndex((c) => c.kind === f.kind);
    if (i < 0) continue;
    cards.push({ ...left.splice(i, 1)[0]!, choice: f.choice });
  }
  return [...cards, ...left];
}

/** Deal a quarter's cards and remember what was dealt. `forced` replays a logged quarter. */
function deal(s: Session, due: CardState[], forced?: CardState[]): Session {
  const cards = forced ? forcedDeal(due, forced) : drawCards(s, due);
  const dealt = { ...s.dealt };
  for (const c of cards) dealt[c.kind] = s.quarter;
  return { ...s, cards, dealt };
}

/** Progressive dividend at the policy payout, reset each Q1; cut when uncovered or stretched. */
function dividendFor(state: CompanyState, payout: number): number {
  const eps = ttmAdjustedEps(state);
  const ebitda = ttmEbitda(state);
  const stretched = ebitda <= 0 || (netDebt(state) + state.balance.legalReserve) / ebitda > 3.5;
  const uncovered = state.dividendPerShare * 4 > eps;
  const mustCut = stretched || uncovered;
  if (state.quarter % 4 !== 0 && !mustCut) return state.dividendPerShare;
  const target = stretched ? 0 : Math.max(0, (payout * eps) / 4);
  if (mustCut) return Math.min(state.dividendPerShare, target);
  return state.quarter % 4 === 0 ? target : state.dividendPerShare;
}

/** What the autopilot does under a policy, before any one-off card choices. */
export function autopilotDecisions(state: CompanyState, policy: Policy): Decisions {
  const units: Decisions['units'] = {};
  for (const u of COMPANY.units) {
    units[u.id] = {
      rdMultiplier: policy.rd[u.id] ?? 1,
      capexMultiplier: policy.capex[u.id] ?? 1,
      salesMultiplier: policy.sales[u.id] ?? 1,
      priceChange: 0,
    };
  }
  return {
    units,
    costCutProgram: 0,
    buyback: 0,
    debtChange: 0,
    dividendPerShare: dividendFor(state, policy.payout),
    guidanceSandbag: policy.sandbag,
  };
}

export interface Resolved {
  decisions: Decisions;
  policy: Policy;
  fx: Fx;
}

/**
 * Resolve a quarter: standing orders change the policy, the autopilot builds the quarter from it,
 * then cards and consequences due this quarter add their one-off effects.
 */
export function resolveCards(s: Session, cards: CardState[] = s.cards, preview = false): Resolved {
  const policy: Policy = { ...s.policy, rd: { ...s.policy.rd }, capex: { ...s.policy.capex }, sales: { ...s.policy.sales } };
  for (const c of cards) applyCardPolicy(s, c, policy);
  const decisions = autopilotDecisions(s.state, policy);
  const fx: Fx = { s, d: decisions, policy, preview, later: [], rivals: [], flags: {}, news: [] };
  const sentiment = () => fx.d.extras?.sentiment ?? 0;
  for (const n of s.notes) {
    if (n.quarter !== s.quarter) continue;
    const s0 = sentiment();
    CONSEQUENCES[n.kind]?.apply?.(fx, n);
    fx.news.push({ label: n.text, v: sentiment() - s0 });
  }
  applyInitiatives(fx, withOrders(s));
  for (const c of cards) {
    const before = fx.later.length;
    const s0 = sentiment();
    applyCardQuarter(fx, c);
    if (sentiment() !== s0) fx.news.push({ label: cardView(s, c).title, v: sentiment() - s0 });
    // Tag what this card scheduled with the decision that caused it.
    for (let i = before; i < fx.later.length; i++) (fx.later[i] as Pending).cause = { quarter: s.quarter, title: cardView(s, c).title, choice: choiceLabel(s, c) };
  }
  return { decisions, policy, fx };
}

/** The Street's setup for the coming quarter, as the briefing shows it: guidance from the last call. */
export function streetSetup(state: CompanyState, decisions: Decisions) {
  const forecast = operateQuarter(state, decisions, zeroShocks(state.units.length), ENGINE);
  const investment = Math.max(0, decisions.extras?.investment ?? 0);
  const guidance = quarterGuidance(state, decisions, investment, ENGINE);
  const { consensus } = formConsensus(state, guidance, investment);
  return { guidance, consensus, revenueEstimate: forecast.income.revenue };
}

/**
 * Play the quarter with the player's choices; everything else on autopilot. The rivals play too.
 * `call` is the earnings call that closes it (guidance, tone, answers); without one, the autopilot
 * guides at the standing cushion and sticks to the prepared remarks.
 */
export function closeQuarter(s: Session, call?: CallLog): Session {
  if (s.phase !== 'briefing') return s;
  const { decisions, policy, fx } = resolveCards(s);
  const callLog: CallLog = { ...(call ?? defaultCall(policy.sandbag)) };
  decisions.call = callInput(callLog);
  policy.sandbag = guideDef(callLog.guide).sandbag;
  const { revenueEstimate } = streetSetup(s.state, decisions);
  const rng = new Rng(s.seed * 4099 + s.quarter * 7333 + 17);

  // Rivals answer the player's price moves, then make moves of their own.
  const playerPrice = Object.fromEntries(Object.entries(decisions.units).map(([id, u]) => [id, u.priceChange ?? 0]));
  const reaction = reactToPrices(s.rivals, playerPrice, s.quarter, rng, ENGINE.priceElasticityLong - ENGINE.priceElasticityShort);
  for (const [unitId, x] of Object.entries(reaction.playerShare)) {
    const ex = (decisions.extras ??= {});
    const u = ((ex.units ??= {})[unitId] ??= {});
    u.shareLoss = (u.shareLoss ?? 0) + x;
  }
  const initiatives = rivalInitiatives(s.rivals, s.state.regime, s.quarter, rng);
  const rivalPrices = reaction.rivalPrice;
  for (const { rivalId, move } of initiatives) if (move.kind === 'priceCut') (rivalPrices[rivalId] ??= {})[move.unitId!] = move.size!;

  const shocks = shocksFor(s.seed, s.quarter);
  const out = playQuarter(s.state, decisions, shocks, ENGINE, STREET);
  // The same quarter with no company-specific luck: same market, same decisions.
  const calm = playQuarter(s.state, decisions, calmShocks(shocks), ENGINE, STREET).record;
  const moved = [
    ...explainMove(calm, STREET).map((p) => ({ cause: p.cause as string, pct: p.pct })),
    { cause: 'luck', pct: out.record.priceReturn - calm.priceReturn },
  ];
  const rivals = stepRivals(s.rivals, s.seed, TENURE_QUARTERS, s.quarter, (q) => shocksFor(s.seed, q), rivalPrices, fx.rivals, [
    ...reaction.moves,
    ...initiatives,
  ], Object.fromEntries(s.state.units.map((u) => [u.id, u.priceIndex])));
  const r = out.record;
  callLog.nextGuidance = r.nextGuidance;
  callLog.guideChange = r.guideChange;
  callLog.read = guideRead(r.guideChange, STREET);
  const pending: Pending[] = [
    ...s.pending,
    ...fx.later.map((p, i) => ({ ...p, cause: (p as Pending).cause, roll: new Rng(s.seed * 92821 + s.quarter * 613 + i * 37 + 5).next() })),
    // Promises and spin from the call come due later.
    ...callLog.answers.flatMap((a) => {
      if (!a.later) return [];
      const p: Pending = {
        kind: a.later.kind,
        fireAt: a.later.fireAt,
        chance: 1,
        roll: 0,
        cause: { quarter: s.quarter, title: `${quarterTagOf(s.quarter)} call, ${ANALYST_NAMES[a.analyst]}`, choice: a.label },
      };
      if (a.later.data !== undefined) p.data = a.later.data;
      if (a.later.unitId) p.unitId = a.later.unitId;
      return [p];
    }),
  ];

  return {
    ...s,
    quarter: s.quarter + 1,
    phase: 'results',
    state: out.state,
    records: [...s.records, out.record],
    policy,
    revenueEstimates: [...s.revenueEstimates, revenueEstimate],
    rivals,
    pending,
    flags: { ...s.flags, ...fx.flags },
    initiatives: advanceInitiatives(s, withOrders(s)),
    orders: emptyOrders(),
    kpis: [...s.kpis, kpiSnapshot(s.kpis.at(-1), out.record, out.state)],
    recap: undefined,
    history: [
      ...s.history,
      {
        quarter: s.quarter,
        choices: s.cards.map((c) => ({
          kind: c.kind,
          unitId: c.unitId,
          choice: c.choice ?? 'pass',
          label: choiceLabel(s, c),
          title: cardView(s, c).title,
        })),
        news: [...fx.news].sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0]?.label,
        cards: s.cards.map((c) => ({ ...c })),
        orders: s.orders,
        moved,
        call: callLog,
      },
    ],
    cards: s.cards,
  };
}

/**
 * Report the results and open the earnings call. The quarter is closed provisionally (autopilot
 * call) so the call can show the numbers; each guidance option is read by playing the quarter with
 * it. The choices made on the call re-close the quarter from the same briefing (finishCall).
 */
export function openCall(s: Session): Session {
  if (s.phase !== 'briefing') return s;
  const options: GuideOption[] = GUIDE_IDS.map((id) => {
    const r = closeQuarter(s, { ...defaultCall(0), guide: id }).records.at(-1)!;
    return {
      id,
      sandbag: guideDef(id).sandbag,
      nextGuidance: r.nextGuidance,
      view: r.preCallView,
      change: r.guideChange,
      read: guideRead(r.guideChange, STREET),
      move: r.sentimentMove.guidance ?? 0,
    };
  });
  const provisional = closeQuarter(s);
  return { ...provisional, phase: 'call', call: { from: s, options } };
}

/** Close the call with the player's guidance, tone and answers. */
export function finishCall(s: Session, call: CallLog): Session {
  if (s.phase !== 'call' || !s.call) return s;
  return closeQuarter(s.call.from, call);
}

/** Consequences that come due this quarter: cards to deal, headlines to show, the rest kept waiting. */
function resolveDue(s: Session): { due: CardState[]; notes: Note[]; pending: Pending[] } {
  const due: CardState[] = [];
  const notes: Note[] = [];
  const pending: Pending[] = [];
  for (const p of s.pending) {
    if (p.fireAt > s.quarter) {
      pending.push(p);
      continue;
    }
    const def = CONSEQUENCES[p.kind];
    const res = def?.resolve(s, p, p.roll < p.chance);
    if (!res) continue;
    if ('card' in res) {
      const last = s.dealt[res.card];
      const busy = due.length >= 1 || due.some((c) => c.kind === res.card) || (last !== undefined && s.quarter - last <= EVENT_COOLDOWN);
      if (busy) {
        pending.push({ ...p, fireAt: s.quarter + 1 }); // comes back a quarter later
        continue;
      }
      const c: CardState = { id: `${s.quarter}-${res.card}`, kind: res.card, choice: null, cause: p.cause };
      if (p.unitId) c.unitId = p.unitId;
      if (p.rivalId) c.rivalId = p.rivalId;
      if (p.data !== undefined) c.data = p.data;
      due.push(c);
    } else {
      const n: Note = { kind: p.kind, quarter: s.quarter, text: res.text, tone: res.tone, fired: res.fired, cause: p.cause };
      if (p.unitId) n.unitId = p.unitId;
      if (p.rivalId) n.rivalId = p.rivalId;
      if (p.data !== undefined) n.data = p.data;
      notes.push(n);
    }
  }
  return { due, notes, pending };
}

/** After the results: deal the next quarter's cards, or end the tenure. */
export function startNextQuarter(s: Session, forced?: CardState[]): Session {
  if (s.phase !== 'results') return s;
  if (s.quarter >= TENURE_QUARTERS) return { ...s, phase: 'ended', cards: [] };
  const { due, notes, pending } = resolveDue(s);
  const flags = { ...s.flags };
  for (const [k, v] of Object.entries(flags)) if (k.endsWith('Until') && v < s.quarter) delete flags[k];
  return deal({ ...s, phase: 'briefing', cards: [], pending, notes: [...s.notes, ...notes].slice(-40), flags }, due, forced);
}

/** This quarter's consequence headlines. */
export const currentNotes = (s: Session) => s.notes.filter((n) => n.quarter === s.quarter);

/** Everything a rival did, newest first. */
export function rivalMoves(s: Session): { rival: RivalState; move: RivalMove }[] {
  return s.rivals.flatMap((r) => r.moves.map((move) => ({ rival: r, move }))).sort((a, b) => b.move.quarter - a.move.quarter);
}

/** Company-specific luck taken out of a quarter: demand, margins, execution, events and trading noise. */
export function calmShocks(x: QuarterShocks): QuarterShocks {
  return { ...zeroShocks(x.unitRevenue.length), regimeDraw: x.regimeDraw, market: x.market };
}

/** Set this quarter's strategy orders (the strategy slot). */
export function setOrders(s: Session, orders: Orders): Session {
  return { ...s, orders };
}

export function choose(s: Session, cardId: string, choice: string): Session {
  return { ...s, cards: s.cards.map((c) => (c.id === cardId ? { ...c, choice } : c)) };
}

// ------------------------------------------------------------------ previews

export interface Preview {
  /** Adjusted EPS over the next 4 quarters. */
  eps4: number;
  /** Revenue over the next 4 quarters. */
  revenue4: number;
  leverageNow: number;
  leverageAfter: number;
  /** Street value per share at the end of this quarter (no surprises, no noise). */
  valueAfterQuarter: number;
  /** Log move from news beyond the numbers this quarter (rumors, recalls, an investor day). */
  news: number;
}

/**
 * Management's no-surprise forecast of the next 4 quarters with a given set of card choices:
 * this quarter as chosen, the 3 after on autopilot under the resulting policy.
 */
export function forecast(s: Session, cards: CardState[]): Preview {
  let { decisions, policy } = resolveCards(s, cards, true);
  const news = decisions.extras?.sentiment ?? 0;
  let state = s.state;
  let eps4 = 0;
  let revenue4 = 0;
  let valueAfterQuarter = 0;
  const leverageNow = ttmEbitda(state) > 0 ? netDebt(state) / ttmEbitda(state) : 0;
  const quiet = zeroShocks(state.units.length);
  for (let q = 0; q < 4; q++) {
    const out = playQuarter(state, decisions, quiet, ENGINE, STREET);
    eps4 += out.record.income.adjustedEps;
    revenue4 += out.record.income.revenue;
    if (q === 0) valueAfterQuarter = out.record.fairValuePerShare;
    state = out.state;
    decisions = autopilotDecisions(state, policy);
  }
  const leverageAfter = ttmEbitda(state) > 0 ? netDebt(state) / ttmEbitda(state) : 0;
  return { eps4, revenue4, leverageNow, leverageAfter, valueAfterQuarter, news };
}

/** Forecast of one card's option against passing on it (other cards as currently chosen). */
export function previewOption(s: Session, cardId: string, choice: string): { with: Preview; without: Preview } {
  const set = (c: string) => s.cards.map((x) => (x.id === cardId ? { ...x, choice: c } : x));
  return { with: forecast(s, set(choice)), without: forecast(s, set('pass')) };
}

// ------------------------------------------------------------------ scoring

/** Tenure TSR vs the peer group (the rivals' average): annualized once a year has passed, cumulative before. */
export function tenureTsr(s: Session): { player: number; peers: number; years: number; annualized: boolean } {
  const years = s.quarter / 4;
  if (s.quarter === 0) return { player: 0, peers: 0, years, annualized: false };
  const player = (s.state.tsrUnits * s.state.street.price) / s.state.initialPrice;
  const peers = peerTsr(s.rivals, s.quarter);
  if (years < 1) return { player: player - 1, peers: peers - 1, years, annualized: false };
  const ann = (m: number) => Math.pow(Math.max(m, 1e-6), 1 / years) - 1;
  return { player: ann(player), peers: ann(peers), years, annualized: true };
}

// ------------------------------------------------------------------ save format

export function serialize(s: Session): string {
  return JSON.stringify(s);
}

export function deserialize(json: string): Session | null {
  try {
    const s = JSON.parse(json) as Session;
    if (s.version !== SAVE_VERSION || typeof s.seed !== 'number' || !s.state || !Array.isArray(s.rivals) || !Array.isArray(s.initiatives)) return null;
    if (s.phase === 'call' && !s.call) return null;
    return s;
  } catch {
    return null;
  }
}
