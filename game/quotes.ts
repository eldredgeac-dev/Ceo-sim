/**
 * What the execs say about a card, always in line with what they recommend.
 *
 * Every card has authored lines ("Paying may breach sanctions..."), but each exec's recommendation is
 * computed from their own read of the numbers (forecasts.ts), so an authored line can argue against it.
 * STANCE says which choices each authored line supports. An exec whose pick is one of them speaks the
 * line; one whose pick is something else has a line of their own for it, argued from their job
 * (advice.ts), or failing that names the pick and the number they judge by.
 * Execs with no recommendation on the card speak only when their own read agrees with the line.
 */
import { cardRead, type CardRead, type ExecRead, type OptionRead } from './forecasts';
import { adviceFor } from './advice';
import { ROLES, hashOf, type Role } from './execs';
import { cardView, type CardView } from './cards';
import { dollarsDelta, halfCent, pct } from './format';
import type { PersonId } from './people';
import { RIVAL_STANCE } from './rivalcards';
import { CUSTOMER_STANCE } from './events4';
import { COMPANY_STANCE } from './events5';
import { campLine } from './campaigncards';
import type { CardState, Session } from './session';

/** The choices a line supports: option ids ('pass' = leave it), or a rule for the sliding scales. */
export type Stance = string[] | ((choice: string, v: CardView) => boolean);

const actionOf = (v: CardView, id: string) => v.options.find((o) => o.id === id)?.action ?? '';
/** Raising a budget or a team (the scales name the direction in the action). */
const up: Stance = (c, v) => actionOf(v, c).startsWith('Raise');
/** Holding or cutting it. */
const notUp: Stance = (c, v) => !actionOf(v, c).startsWith('Raise');
const any: Stance = (c) => c !== 'pass';

/** Which choices each exec's authored line supports, by card. Every exec line on every card is listed (tested). */
export const STANCE: Record<string, Partial<Record<Role, Stance>>> = {
  // Core levers
  pricing: {
    cmo: (c, v) => (v.options[0]!.action.startsWith('Cut') ? c !== 'pass' : c === 'p0.02'),
    cfo: (c, v) => (v.options[0]!.action.startsWith('Cut') ? c === 'pass' : c !== 'pass'),
  },
  salesForce: { cmo: up, cfo: up },
  rdBudget: { cto: up, cfo: notUp },
  rdOpening: { cto: ['pass', 'double', 'refocus'], cfo: ['trim', 'refocus'] },
  restructure: { chro: ['pass'], cfo: any },
  refinance: { cfo: ['pass'], coo: ['loan'] },
  earlyWarning: { coo: ['fix'], cfo: ['watch'] },
  // Situations
  keyCustomer: { cmo: ['service'], cfo: ['service', 'pass'] },
  supplierSpike: { coo: ['dual'], cmo: ['surcharge'] },
  qualityDefect: { gc: ['recall'], coo: ['field'] },
  unionContract: { chro: ['generous', 'middle'], cfo: ['middle', 'pass'] },
  competitorPriceCut: { cmo: ['value', 'pass'], cfo: ['value', 'pass'] },
  takeoverRumor: { gc: ['pass'] },
  deferMaintenance: { coo: ['upgrade', 'pass'], cfo: ['defer'] },
  hiringFreeze: { cfo: ['freeze', 'targeted'], cto: ['targeted', 'pass'] },
  cyberAttack: { gc: ['experts', 'pass'], coo: ['pass'] },
  regulation: { gc: ['comply'], coo: ['exit'] },
  tariffs: { coo: ['reshore'], cmo: ['price'] },
  talentPoach: { cto: ['retain'], chro: ['sue', 'pass'] },
  raid: { chro: ['match', 'case'], cfo: ['case', 'pass'] },
  distributorMerger: { cmo: ['direct'], cfo: ['concede', 'pass'] },
  capacityCrunch: { coo: ['expand', 'pass'], cfo: ['overtime', 'pass'] },
  energySpike: { cfo: ['hedge'], cmo: ['surcharge'] },
  esgPush: { cfo: ['commit', 'report'] },
  customerBankruptcy: { cfo: ['writeoff', 'pass'], cmo: ['ship'] },
  investorDay: { cfo: ['modest'] },
  bigContract: { cmo: ['sharp'], cfo: ['standard'] },
  rivalStumbles: { cmo: ['blitz'], cto: ['hire'] },
  stimulus: { cmo: ['gearUp', 'bid'], cfo: ['pass'] },
  patentSuit: { gc: ['trial', 'license'], cfo: ['license'] },
  commodityDrop: { cfo: ['pass'], cmo: ['split', 'share'] },
  productLaunch: { cto: ['refine'], cmo: ['launch'] },
  paymentTerms: { cfo: ['counter', 'pass'], cmo: ['accept', 'counter'] },
  privateLabel: { cmo: ['accept', 'cobrand'], cfo: ['cobrand', 'pass'] },
  customerAudit: { coo: ['plan', 'fix'], cfo: ['plan'] },
  logistics: { coo: ['air'], cfo: ['pass'] },
  supplierDistress: { coo: ['lend', 'buy'], cfo: ['lend', 'pass'] },
  safetyIncident: { chro: ['investigate', 'standDown'], coo: ['investigate', 'pass'] },
  engagement: { chro: ['managers'], cfo: ['managers'] },
  chiefChemist: { cto: ['retain'], chro: ['successor'] },
  patentExpiry: { cto: ['nextGen'], cmo: ['price'] },
  greenLine: { cto: ['launch'], cfo: ['pilot'] },
  techLicense: { cto: ['shared', 'exclusive'], cfo: ['shared', 'pass'] },
  smartService: { cto: ['build'], cfo: ['partner', 'pass'] },
  rivalLaunch: { cto: ['follow'], cmo: ['discount'] },
  rivalCapacity: { cmo: ['lock'], cfo: ['service', 'pass'] },
  newEntrant: { cmo: ['fight'], cto: ['premium'] },
  priceSignal: { cfo: ['half', 'follow'], cmo: ['pass'] },
  rivalMerger: { cmo: ['customers'], cto: ['talent'] },
  exportControls: { gc: ['license'], coo: ['localize'] },
  taxPlanning: { cfo: ['full', 'light'], gc: ['light', 'pass'] },
  taxAudit: { gc: ['settle', 'pass'], cfo: ['settle'] },
  activist: { cfo: ['buyback'] },
  shortReport: { cfo: ['open'], gc: ['open', 'pass'] },
  creditWatch: { cfo: ['dividend'] },
  pension: { cfo: ['fund'] },
  refinancing: { cfo: ['fixed'] },
  jointVenture: { cmo: ['jv'], cto: ['jv', 'pass'] },
  grant: { coo: ['small', 'big'], cfo: ['small', 'pass'] },
  university: { cto: ['fund', 'lab'], cfo: ['fund'] },
  attritionWave: { chro: ['raise', 'retention'], cfo: ['retention'] },
  viralReviews: { chro: ['townhall'], cmo: ['pr', 'townhall'] },
  unionDrive: { chro: ['listen'], coo: ['listen', 'fight'] },
  topWorkplace: { chro: ['recruit'], cto: ['recruit'] },
  underwaterGrants: { cto: ['refresh', 'cash'], cfo: ['cash', 'pass'] },
  wageWar: { coo: ['match', 'bonus'], cfo: ['bonus', 'pass'] },
  itOutage: { coo: ['contractors', 'patch'], cfo: ['contractors'] },
  controlWeakness: { cfo: ['remediate'], gc: ['contest'] },
  strike: { chro: ['settle', 'pass'], coo: ['settle', 'temps'] },
  plantOutage: { coo: ['expedite'], cmo: ['expedite'] },
  promiseMissed: { cfo: ['own'] },
  integration: { coo: ['invest'], chro: ['invest', 'pass'] },
  ...CUSTOMER_STANCE,
  ...RIVAL_STANCE,
  ...COMPANY_STANCE,
};

/** Does the authored line of `who` on this card support `choice`? Unlisted lines support nothing. */
export function supports(kind: string, who: Role, choice: string, v: CardView): boolean {
  const st = STANCE[kind]?.[who];
  if (!st) return false;
  return Array.isArray(st) ? st.includes(choice) : st(choice, v);
}

const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
/** One of a few lines, moving on each time the card comes round, so an exec doesn't say the same thing twice running. */
const inTurn = (s: Session, card: CardState, role: Role, xs: string[]) => {
  const before = s.history.filter((h) => h.cards.some((c) => c.kind === card.kind)).length;
  return xs[(hashOf(`${s.seed}|${card.kind}|${role}`) + before) % xs.length]!;
};

/** Each exec's fallback, for a choice with no written line (game/advice.ts): how they put it, and the number they watch. */
interface Desk {
  pick: (act: string) => string;
  pass: (label: string) => string;
  /** The number this exec judges by, when it favors the option. */
  reason: (o: OptionRead) => string | null;
  /** When it doesn't: what they can still say for it. */
  close: string;
}
const DESK: Record<Role, Desk> = {
  cfo: {
    pick: (a) => `On my numbers, I’d ${a}.`,
    pass: (l) => `“${l}” is what I’d forecast on. Nothing else here pays back.`,
    reason: (o) => (o.eps.mid >= halfCent() ? `I get about ${dollarsDelta(o.eps.mid)} of EPS over the next year.` : null),
    close: 'It costs little, and I can still make the guide.',
  },
  coo: {
    pick: (a) => `From the plants’ side, I’d ${a}.`,
    pass: (l) => `“${l}” keeps the lines running the way they are, and that’s what I’d protect.`,
    reason: (o) => (o.revenue.mid >= 0.001 ? `It puts about ${pct(o.revenue.mid, 1)} more through the plants over the next year.` : null),
    close: 'My people can carry it out without missing shipments.',
  },
  cto: {
    pick: (a) => `For the pipeline, I’d ${a}.`,
    pass: (l) => `I’d say “${l}.” The lab has better uses for the attention.`,
    reason: (o) => (o.revenueY3.mid >= 0.002 ? `It’s slow, but I see about ${pct(o.revenueY3.mid, 1)} more revenue in year three.` : null),
    close: 'It leaves the research program whole.',
  },
  cmo: {
    pick: (a) => `For the customers’ sake, I’d ${a}.`,
    pass: (l) => `“${l}.” My accounts won’t notice, and the other choices would give them a reason to call around.`,
    reason: (o) => (o.revenue.mid >= 0.001 ? `I’d expect sales about ${pct(o.revenue.mid, 1)} higher over the next year.` : null),
    close: 'I can sell it to the accounts that matter.',
  },
  gc: {
    pick: (a) => `Legally, the safer course is to ${a}.`,
    pass: (l) => `“${l}” leaves us the least to answer for later.`,
    reason: (o) => (o.risks.some((r) => !r.good) ? null : 'I don’t see it coming back to us.'),
    close: 'There’s a risk that comes with it, but it’s one I can manage.',
  },
  chro: {
    pick: (a) => `For the people here, I’d ${a}.`,
    pass: (l) => `“${l}.” Everything else here asks something of people that I can’t give back.`,
    reason: (o) => (o.morale.mid >= 1 ? `I’d expect morale about ${Math.round(o.morale.mid)} points higher in a year.` : null),
    close: 'People will take it better than the alternatives.',
  },
};

/** What an exec says for their own pick when the card's own line argues for something else. */
export function lineFor(s: Session, card: CardState, v: CardView, r: ExecRead): string {
  const role = r.exec.role;
  const action = actionOf(v, r.pick);
  const written = adviceFor(card.kind, role, r.pick, action);
  if (written.length) return inTurn(s, card, role, written);
  const desk = DESK[role];
  return r.pick === 'pass' ? desk.pass(v.passLabel) : `${desk.pick(lower(action))} ${desk.reason(r.options[r.pick]!) ?? desk.close}`;
}

export interface Quote {
  who: PersonId;
  text: string;
  /** The exec's recommendation this line goes with (absent for the chair, who has none). */
  pick?: string;
  /** Written for the pick, rather than the card's own line. */
  own?: boolean;
}

const isRole = (who: string): who is Role => (ROLES as string[]).includes(who);

/** The quote behind each recommendation on a card, and what others in the room say. */
export function cardQuotes(s: Session, cardId: string, read: CardRead = cardRead(s, cardId)): { recs: Quote[]; others: Quote[] } {
  const card = s.cards.find((c) => c.id === cardId)!;
  const v = cardView(s, card);
  const authored = (role: Role) => v.voices.find((x) => x.who === role)?.text;
  if (card.camp) return { recs: [read.lead, read.second, read.president].filter((x): x is ExecRead => !!x).map((r) => ({ who: r.exec.role, text: campLine(s, card, r.exec, r.pick), pick: r.pick, own: true })), others: [] };
  const recs = [read.lead, read.second].filter((x): x is ExecRead => !!x).map((r): Quote => {
    const line = authored(r.exec.role);
    if (line && !r.exec.interim && supports(card.kind, r.exec.role, r.pick, v)) {
      const more = adviceFor(card.kind, r.exec.role, r.pick, actionOf(v, r.pick));
      return { who: r.exec.role, text: inTurn(s, card, r.exec.role, [line, ...more]), pick: r.pick };
    }
    return { who: r.exec.role, text: lineFor(s, card, v, r), pick: r.pick, own: true };
  });
  const others: Quote[] = [];
  for (const x of v.voices) {
    if (!isRole(x.who)) {
      others.push({ who: x.who, text: x.text });
      continue;
    }
    if (recs.some((r) => r.who === x.who) || s.team.seats[x.who].interim) continue;
    const { pick } = read.readBy(x.who);
    if (supports(card.kind, x.who, pick, v)) others.push({ who: x.who, text: x.text, pick });
  }
  return { recs, others };
}
