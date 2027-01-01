/**
 * Which of a quarter's decisions to put in front of the player first (design doc §3): the two or three with the most at stake.
 * The rest wait under "Your team can handle these", each showing what your team will do if you leave it. Order only: this never
 * changes what a decision does or who makes it.
 */
import { isBetQuarter } from './markets';
import { cashGap, isCapitalQuarter } from './allocation';
import { isReviewQuarter } from './bu';
import { choiceSummary } from './cards';
import { ROLE_INFO, candidates, firstName, seat, type Role } from './execs';
import { autoOrders, cardRead, fillSeats } from './forecasts';
import { midSentence } from './format';
import { freeSlots, initiativeDef, programOf, running } from './initiatives';
import { dayOpen } from './investorday';
import { grain, open } from './size';
import { emptySeats, planCalls, type CardState, type Session } from './session';
import { isVenture, readyVenture, trialToSet } from './ventures';
import { fullYear } from './yearguide';

export type ListedKind = 'hire' | 'day' | 'year' | 'launch' | 'deal' | 'units' | 'markets' | 'capital' | 'plan' | 'strategy' | 'card';
export interface Listed {
  key: string;
  kind: ListedKind;
  role?: Role;
  cardId?: string;
  weight: number;
}

/** The most to show first, and what a third one needs to earn its place. */
const FIRST = 3;
const THIRD = 45;
/** Once the year is set, the bar is higher: a normal quarter is two things. */
const THIRD_LATER = 60;

/** What a card could do to EPS over the next year, or to the stock's value in three, as a share: the most any option does either way. */
function stake(s: Session, cardId: string): number {
  const r = cardRead(s, cardId);
  const base = Math.max(0.4, Math.abs(r.baseEps4));
  return Math.max(0, ...Object.values(r.lead.options).map((o) => Math.max(Math.abs(o.eps.mid) / base, Math.abs(o.valueY3.mid))));
}

function weigh(now: Session): Listed[] {
  // Judged on the quarter as it opened, so a row never moves because you answered another.
  const s: Session = { ...now, cards: now.cards.map((c) => ({ ...c, choice: null })) };
  const out: Listed[] = [];
  const add = (kind: ListedKind, weight: number, x: Partial<Listed> = {}) => out.push({ key: x.cardId ?? x.role ?? kind, kind, weight, ...x });
  const first = s.quarter % 4 === 0;
  for (const role of emptySeats(s)) add('hire', role === 'coo' || role === 'cfo' ? 74 : 66, { role });
  if (dayOpen(s)) add('day', 62);
  // The year's promises lead the year. After that it only matters when the guide is slipping.
  const slipping = !first && !!s.guide && fullYear(s).mid < s.guide.eps;
  add('year', first ? (s.quarter ? 90 : 100) : slipping ? 70 : 22);
  if (readyVenture(s)) add('launch', 88);
  else if (trialToSet(s)) add('launch', 60);
  if (s.offer) add('deal', { tuckIn: 58, midSize: 76, transform: 92 }[s.offer.size]);
  if (isReviewQuarter(s.quarter)) add('units', 64);
  if (isBetQuarter(s.quarter) && open(s, 'coverage')) add('markets', 46);
  // During the year the capital plan needs you only when cash has come in well above or below it.
  const cash = cashGap(s);
  add('capital', isCapitalQuarter(s.quarter) ? 57 : Math.abs(cash.gap) >= Math.max(100 * grain(s.state), 0.2 * Math.abs(cash.plan ?? 0)) ? 58 : 20);
  if (planCalls(s).length) add('plan', 40);
  const active = running(s.initiatives);
  const trial = active.some((a) => isVenture(a.defId) && programOf(a).milestones.some((m) => m.gate && a.start + m.at === s.quarter));
  add('strategy', trial ? 68 : !active.length && freeSlots(s) ? 65 : freeSlots(s) ? 44 : 24);
  // Your job is on the table: an activist or a bid always comes first.
  for (const c of s.cards) add('card', c.camp ? 98 : Math.min(96, 34 + 700 * stake(s, c.id)) + (c.cause ? 6 : 0), { cardId: c.id });
  return out.sort((a, b) => b.weight - a.weight);
}

const seen = new WeakMap<object, { quarter: number; list: Listed[] }>();

/** This quarter's decisions: the ones to look at, and the ones your team can handle. */
export function decisionsNow(s: Session): { first: Listed[]; rest: Listed[] } {
  const was = seen.get(s.records);
  const now = was?.quarter === s.quarter ? was.list : weigh(s);
  if (now !== was?.list) seen.set(s.records, { quarter: s.quarter, list: now });
  // A seat can open, or a venture come up, while you are looking.
  const live = now.filter((x) => (x.kind === 'card' ? s.cards.some((c) => c.id === x.cardId) : true));
  const missing = emptySeats(s).filter((r) => !live.some((x) => x.role === r)).map((role): Listed => ({ key: role, kind: 'hire', role, weight: 66 }));
  const list = [...live.filter((x) => x.kind !== 'hire' || emptySeats(s).includes(x.role!)), ...missing].sort((a, b) => b.weight - a.weight);
  const n = list.length <= FIRST ? list.length : list[FIRST - 1]!.weight >= (s.quarter % 4 ? THIRD_LATER : THIRD) ? FIRST : FIRST - 1;
  return { first: list.slice(0, n), rest: list.slice(n) };
}

/** Who acts on a card you leave alone. What they would do is on the card, behind a tap. */
export function cardDecider(s: Session, c: CardState): string {
  const r = cardRead(s, c.id);
  const p = (c.camp ? undefined : r.president) ?? r.lead;
  return p.exec.interim ? `The acting ${ROLE_INFO[p.exec.role].title}` : firstName(p.exec);
}

/** What the COO will start if you leave the programs alone. */
export function strategyPick(s: Session): { who: string; what: string } {
  const who = firstName(seat(s, 'coo'));
  const own = s.orders.start.length;
  const starts = s.autoStrategy === false ? [] : autoOrders(s).start.slice(own);
  return { who, what: starts.length ? `Start ${starts.map((x) => midSentence(initiativeDef(x.defId).name)).join(' and ')}` : 'Start nothing new' };
}

/** Who the CHRO will hire for an empty seat. */
export function hirePick(s: Session, role: Role): { who: string; what: string } | null {
  const id = fillSeats(s, s.teamOrders)[role];
  const e = id ? candidates(s, role).find((c) => c.id === id) : undefined;
  return e ? { who: firstName(seat(s, 'chro')), what: `Hire ${e.name}` } : null;
}
