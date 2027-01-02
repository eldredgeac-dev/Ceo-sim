/**
 * Whose deals a comparison covers (design doc §5.2). Your first quarters are compared with a year that began before you: what
 * the company bought or left then was the last CEO's doing, and the words have to say so. The numbers never depend on it.
 */
import { pointAt } from './restated';
import type { Session } from './session';

/** `both`: some of it was yours and some came before you. */
export type Whose = 'you' | 'them' | 'both';

/** Who bought or left businesses between quarter `from` (−4 to −1 are the year before you) and the one just played. */
export function whoseDeals(s: Session, from: number): Whose {
  const mine = s.deals.length > 0 || !!s.state.changes?.length;
  if (from >= 0) return 'you';
  const [a, b] = [pointAt(s, from), pointAt(s, -1)];
  const before = a.units.some((u) => Math.abs((b.units.find((x) => x.id === u.id)?.acquired ?? 0) - u.acquired) > 1e-6);
  return !mine ? 'them' : before ? 'both' : 'you';
}

const WHO: Record<Whose, string> = { you: 'you', them: 'the last CEO', both: 'the company' };
export const businesses = (w: Whose, did = 'bought') => `the businesses ${WHO[w]} ${did}`;

/** A bet on a market you never made in this job was the last CEO's. */
export const yourBet = (s: Session, market: string) => s.bets.some((b) => b === market) || s.history.some((h) => (h.bets ?? h.betsDefault ?? []).some((b) => b === market));
/** You have run this company to a main strategy of your own. */
export const yourStrategy = (s: Session) => !!s.strategy || s.history.some((h) => h.strategy && h.strategy !== 'mixed');
