/**
 * Spare cash on autopilot. When nobody decides
 * what to do with cash beyond a line, the CFO does: pay down debt or hold (and, before the board had to authorize it, buy back stock).
 */
import type { CompanyState } from '../engine/types';
import { minOperatingCash, netDebt, ttmEbitda } from '../engine/metrics';
import { hasTrait, seat } from './execs';
import { money } from './format';
import type { Session } from './session';
import { priceOf } from './mna';
import { grain } from './size';

/** Spare cash ($M) the CFO leaves alone. Beyond it, they act. */
export const CASH_LINE = 400;
/** What the CFO keeps on hand after acting ($M). */
export const CASH_CUSHION = 150;
/** Net debt / EBITDA above which debt comes first (lower for a Risk Averse CFO). */
export const DEBT_FIRST = 2;
/** If you chose to keep the cash yourself, the CFO leaves it alone this many quarters. */
export const KEEP_QUARTERS = 4;

export interface CashMove {
  action: 'paydown' | 'buyback';
  /** $M. */
  amount: number;
}

/** Cash above what operations need, in steps of $50M (less at a small company). */
export const spareCashOf = (s: CompanyState) => Math.floor(Math.max(0, s.balance.cash - minOperatingCash(s)) / (50 * grain(s))) * 50 * grain(s);

/** What the CFO would do with spare cash now: a move, or hold it (in a recession, once debt is low). */
export function cfoCashCall(s: Session): CashMove['action'] | 'hold' {
  const ebitda = ttmEbitda(s.state);
  const leverage = ebitda > 0 ? netDebt(s.state) / ebitda : Infinity;
  const line = DEBT_FIRST - (hasTrait(seat(s, 'cfo'), 'riskAverse') ? 0.5 : 0);
  if (leverage > line && s.state.balance.debt > 0) return 'paydown';
  return s.state.regime === 'recession' ? 'hold' : 'buyback';
}

/** The CFO's move with cash the capital plan has no use for, or nothing: below the line, holding, or it was your call. */
export function cashMove(s: Session): CashMove | undefined {
  if (s.autoCash === false) return undefined;
  // During the year the plan runs as you left it: the cash check (allocation.ts) is where you put more to work.
  if (s.auth && s.quarter % 4 !== 0) return undefined;
  // Cash a deal is about to use, kept for one, or still to be spent on this year's buyback isn't spare.
  const planned = s.capital.deals + Math.max(0, s.capital.buyback - s.capitalUsed.bought) + (s.capital.debt < 0 ? -s.capital.debt / 4 : 0);
  const spare = spareCashOf(s.state) - planned - (s.offer && s.dealPick ? s.dealPick.cash * priceOf(s.offer, s.dealPick.bid) : 0);
  if (spare < CASH_LINE * grain(s.state)) return undefined;
  // Your own calls stand: a bond you refinanced your way this quarter, and cash kept from a sale for a year.
  if (s.cards.some((c) => c.kind === 'refinance' && c.choice !== null && c.choice !== 'pass')) return undefined;
  if (s.history.some((h) => s.quarter - h.quarter <= KEEP_QUARTERS && Object.values(h.exits ?? {}).some((x) => x.route !== 'spin' && x.route !== 'split' && x.use === 'keep'))) return undefined;
  let action = cfoCashCall(s);
  if (action === 'hold') return undefined;
  // Buying stock is between you and the board: past the plan, the CFO only repays debt.
  if (s.auth) {
    if (s.state.balance.debt < 50 * grain(s.state)) return undefined;
    action = 'paydown';
  }
  if (action === 'buyback' && (s.flags.deleverUntil ?? -1) > s.quarter) return undefined;
  const amount = spare - CASH_CUSHION * grain(s.state);
  return { action, amount: action === 'paydown' ? Math.min(amount, Math.floor(s.state.balance.debt)) : amount };
}

export const cashMoveText = (m: CashMove) => (m.action === 'paydown' ? `repaid ${money(m.amount)} of debt` : `bought back ${money(m.amount)} of stock`);

/** The standing order in words, for the Decisions tab. */
export function cashPolicyText(s: Session): string {
  if (s.autoCash === false) return 'Held until you decide';
  return `Past ${money(CASH_LINE * grain(s.state))} in Q1, the CFO ${cfoCashCall(s) === 'hold' ? 'holds it for now' : 'repays debt'}`;
}
