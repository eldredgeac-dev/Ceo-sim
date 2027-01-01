/**
 * A way back for a company its debt is sinking (design doc §4). Past a point, interest takes the cash, customers and the stock
 * leave, and there is too little stock left to sell. The lenders then offer to swap part of what they are owed for shares:
 * the company lives, and your holders own less of it. Once a job, if you take it. The card is in events5.ts.
 */
import { industrialCompany } from '../data/industrial';
import { netDebt, ttmEbitda } from '../engine/metrics';
import type { CompanyState } from '../engine/types';
import type { Session } from './session';

export const RESCUE = 'lenderSwap';
/** Lenders step in over this much net debt to EBITDA once the stock has lost half its value, or over `dire` whatever it did. */
export const TROUBLE = { debt: 3.25, fallen: 0.5, dire: 6 };
/** Where the board's confidence starts again, at least, once you take the offer. */
export const FRESH_START = 50;
/** Quarters before they ask again, if you said no. */
const ASK_AGAIN = 4;
/** They do it for debt you took over, never for debt you ran up: net debt up to this many times what it was on your first day. */
const INHERITED = 1.25;
/** What each swap leaves, in turns of EBITDA, and the share of the company the lenders want for it (more, the worse it is). */
export const SWAPS = { deep: { leaves: 1.75, share: 0.4 }, half: { leaves: 2.5, share: 0.2 } };
export type SwapId = keyof typeof SWAPS;

const ebitdaOf = (s: CompanyState): number => Math.max(ttmEbitda(s), 0.04 * s.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0));

/** The quarter you took the lenders' offer in this job. */
export const rescuedAt = (s: Pick<Session, 'history'>): number | undefined => s.history.find((h) => h.cards.some((c) => c.kind === RESCUE && c.choice && c.choice !== 'pass'))?.quarter;

/** Whether the lenders come to you this quarter. */
export function lendersCall(s: Session): boolean {
  const last = s.dealt[RESCUE];
  if (s.quarter === 0 || rescuedAt(s) !== undefined || (last !== undefined && last >= 0 && s.quarter - last < ASK_AGAIN)) return false;
  const found = s.start?.state ? netDebt(s.start.state) : industrialCompany.debt - industrialCompany.cash;
  if (netDebt(s.state) > INHERITED * Math.max(0, found)) return false;
  const debt = netDebt(s.state) / ebitdaOf(s.state);
  return debt > TROUBLE.dire || (debt > TROUBLE.debt && s.state.street.price < TROUBLE.fallen * s.state.initialPrice);
}

/** What a swap does: the debt that goes ($M), the new shares (millions) and the share of the company they come to. */
export function swapTerms(s: CompanyState, id: SwapId): { debt: number; shares: number; share: number } {
  const t = SWAPS[id];
  const ebitda = ebitdaOf(s);
  const debt = Math.max(0, Math.min(s.balance.debt, netDebt(s) - t.leaves * ebitda));
  const share = Math.round(100 * (t.share + 0.04 * Math.min(5, Math.max(0, netDebt(s) / ebitda - TROUBLE.debt)))) / 100;
  return { debt, shares: (s.sharesOutstanding * share) / (1 - share), share };
}
