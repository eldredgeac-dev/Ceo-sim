/**
 * One playable tenure on top of the engine: the session the UI drives and saves.
 * Pure TypeScript, no DOM. Everything is deterministic from the seed and the player's choices.
 */
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { operateQuarter } from '../engine/accounting';
import { generateShockPath, zeroShocks } from '../engine/macro';
import { clamp, netDebt, ttmAdjustedEps, ttmEbitda } from '../engine/metrics';
import { createCompany, playQuarter, runGame } from '../engine/sim';
import { formConsensus } from '../engine/street';
import type { CompanyState, Decisions, QuarterRecord, QuarterShocks } from '../engine/types';
import { passive } from '../bots/strategies';
import { CARD_DEFS, drawCards, type CardKind } from './cards';

export const SAVE_VERSION = 1;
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
  /** Guidance shading: 0.03 = guide 3% below the internal forecast. */
  sandbag: number;
}

export interface CardState {
  id: string;
  kind: CardKind;
  unitId?: string;
  /** Dollar amount the card is about ($M), where it has one. */
  amount?: number;
  /** Chosen option id; 'pass' keeps things as they are; null = not decided yet. */
  choice: string | null;
}

export interface QuarterLog {
  quarter: number;
  choices: { kind: CardKind; unitId?: string; choice: string }[];
}

export type Phase = 'briefing' | 'results' | 'ended';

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
  /** Peer benchmark: the same company under default management in the same world. */
  peer: { prices: number[]; tsrUnits: number[] };
  history: QuarterLog[];
}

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
  return { rd: { ...ones }, capex: { ...ones }, sales: { ...ones }, payout: 0.4, sandbag: 0.03 };
}

export function newSession(seed: number): Session {
  const world = generateShockPath(seed, TENURE_QUARTERS, COMPANY.units.length);
  const state = createCompany(COMPANY, ENGINE, STREET, world.startRegime);
  const peerGame = runGame(COMPANY, passive.decide, seed, TENURE_QUARTERS, ENGINE, STREET);
  const prices = [peerGame.initialPrice];
  const tsrUnits = [1];
  let units = 1;
  for (const r of peerGame.records) {
    units *= 1 + r.dividendPerShare / r.price;
    prices.push(r.price);
    tsrUnits.push(units);
  }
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
    peer: { prices, tsrUnits },
    history: [],
  };
  s.cards = drawCards(s);
  return s;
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

/** Apply card choices: standing orders change the policy, one-offs change this quarter's decisions. */
export function resolveCards(state: CompanyState, policy: Policy, cards: CardState[]): { decisions: Decisions; policy: Policy } {
  const next: Policy = { ...policy, rd: { ...policy.rd }, capex: { ...policy.capex }, sales: { ...policy.sales } };
  for (const c of cards) if (c.choice && c.choice !== 'pass') CARD_DEFS[c.kind].applyPolicy?.(c, c.choice, next, state);
  const decisions = autopilotDecisions(state, next);
  for (const c of cards) if (c.choice && c.choice !== 'pass') CARD_DEFS[c.kind].applyQuarter?.(c, c.choice, decisions, state);
  return { decisions, policy: next };
}

/** The Street's setup for the coming quarter, as the briefing shows it. */
export function streetSetup(state: CompanyState, decisions: Decisions) {
  const forecast = operateQuarter(state, decisions, zeroShocks(state.units.length), ENGINE);
  const guidance = forecast.income.adjustedEps * (1 - clamp(decisions.guidanceSandbag, -0.2, 0.5));
  const { consensus } = formConsensus(state, guidance);
  return { guidance, consensus, revenueEstimate: forecast.income.revenue };
}

/** Play the quarter with the player's choices; everything else on autopilot. */
export function closeQuarter(s: Session): Session {
  if (s.phase !== 'briefing') return s;
  const { decisions, policy } = resolveCards(s.state, s.policy, s.cards);
  const { revenueEstimate } = streetSetup(s.state, decisions);
  const out = playQuarter(s.state, decisions, shocksFor(s.seed, s.quarter), ENGINE, STREET);
  return {
    ...s,
    quarter: s.quarter + 1,
    phase: 'results',
    state: out.state,
    records: [...s.records, out.record],
    policy,
    revenueEstimates: [...s.revenueEstimates, revenueEstimate],
    history: [
      ...s.history,
      {
        quarter: s.quarter,
        choices: s.cards.map((c) => ({ kind: c.kind, unitId: c.unitId, choice: c.choice ?? 'pass' })),
      },
    ],
    cards: s.cards,
  };
}

/** After the results: deal the next quarter's cards, or end the tenure. */
export function startNextQuarter(s: Session): Session {
  if (s.phase !== 'results') return s;
  if (s.quarter >= TENURE_QUARTERS) return { ...s, phase: 'ended', cards: [] };
  const next: Session = { ...s, phase: 'briefing', cards: [] };
  next.cards = drawCards(next);
  return next;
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
}

/**
 * Management's no-surprise forecast of the next 4 quarters with a given set of card choices:
 * this quarter as chosen, the 3 after on autopilot under the resulting policy.
 */
export function forecast(s: Session, cards: CardState[]): Preview {
  let { decisions, policy } = resolveCards(s.state, s.policy, cards);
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
  return { eps4, revenue4, leverageNow, leverageAfter, valueAfterQuarter };
}

/** Forecast of one card's option against passing on it (other cards as currently chosen). */
export function previewOption(s: Session, cardId: string, choice: string): { with: Preview; without: Preview } {
  const set = (c: string) => s.cards.map((x) => (x.id === cardId ? { ...x, choice: c } : x));
  return { with: forecast(s, set(choice)), without: forecast(s, set('pass')) };
}

// ------------------------------------------------------------------ scoring

/** Tenure TSR vs the peer benchmark: annualized once a year has passed, cumulative before. */
export function tenureTsr(s: Session): { player: number; peers: number; years: number; annualized: boolean } {
  const years = s.quarter / 4;
  if (s.quarter === 0) return { player: 0, peers: 0, years, annualized: false };
  const player = (s.state.tsrUnits * s.state.street.price) / s.state.initialPrice;
  const peers = (s.peer.tsrUnits[s.quarter]! * s.peer.prices[s.quarter]!) / s.peer.prices[0]!;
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
    if (s.version !== SAVE_VERSION || typeof s.seed !== 'number' || !s.state) return null;
    return s;
  } catch {
    return null;
  }
}
