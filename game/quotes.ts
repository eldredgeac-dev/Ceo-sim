/**
 * What the execs say about a card, always in line with what they recommend.
 *
 * Every card has authored lines ("Paying may breach sanctions..."), but each exec's recommendation is
 * computed from their own read of the numbers (forecasts.ts), so an authored line can argue against it.
 * STANCE says which choices each authored line supports. An exec whose pick is one of them speaks the
 * line; one whose pick is something else speaks for that pick instead, with the number behind it.
 * Execs with no recommendation on the card speak only when their own read agrees with the line.
 */
import { LONG_WEIGHT, NEUTRAL_AGENDA, cardRead, type CardRead, type ExecRead, type OptionRead } from './forecasts';
import { ROLES, hashOf, type Role } from './execs';
import { cardView, type CardView } from './cards';
import { dollarsDelta, pct } from './format';
import type { PersonId } from './people';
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
  capexBudget: { coo: up, cfo: notUp },
  restructure: { chro: ['pass'], cfo: any },
  // The CFO's line follows leverage: pay debt down above 2x, buy back below.
  spareCash: { cfo: (c, v) => c === (v.voices[0]!.text.startsWith('We’re above') ? 'paydown' : 'buyback'), cto: ['pass'] },
  leveredBuyback: { cfo: any },
  dividend: { cfo: (c, v) => c !== 'pass' && Number(c.slice(1)) * 100 >= Number(/(\d+)%/.exec(v.passLabel)?.[1] ?? 0) },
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
  distributorMerger: { cmo: ['direct'], cfo: ['concede', 'pass'] },
  capacityCrunch: { coo: ['expand', 'pass'], cfo: ['overtime', 'pass'] },
  energySpike: { cfo: ['hedge'], cmo: ['surcharge'] },
  esgPush: { cfo: ['commit', 'report'] },
  customerBankruptcy: { cfo: ['writeoff', 'pass'], cmo: ['ship'] },
  investorDay: { cfo: ['modest'] },
  bigContract: { cmo: ['sharp'], cfo: ['standard'] },
  rivalStumbles: { cmo: ['blitz'], cto: ['hire'] },
  acquisitionTarget: { cfo: ['low'], coo: ['low', 'full'] },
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
};

/** Does the authored line of `who` on this card support `choice`? Unlisted lines support nothing. */
export function supports(kind: string, who: Role, choice: string, v: CardView): boolean {
  const st = STANCE[kind]?.[who];
  if (!st) return false;
  return Array.isArray(st) ? st.includes(choice) : st(choice, v);
}

const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const variant = (key: string, xs: string[]) => xs[hashOf(key) % xs.length]!;

/** The strongest reason for an option in an exec's own numbers, as they would say it. */
function reasonFor(o: OptionRead, baseEps4: number): string {
  const eps = baseEps4 !== 0 ? o.eps.mid / Math.abs(baseEps4) : 0;
  const upside = o.risks.filter((r) => r.good).sort((a, b) => b.odds.mid - a.odds.mid)[0];
  const reasons: [number, string][] = [
    [NEUTRAL_AGENDA.reaction * o.reaction.mid, `The Street should like it: I’d expect about ${pct(o.reaction.mid, 1)} on the stock.`],
    [0.4 * eps, `I get about ${dollarsDelta(o.eps.mid)} of EPS over the next year.`],
    [0.4 * o.revenue.mid, `I see about ${pct(o.revenue.mid, 1)} more revenue over the next year.`],
    [LONG_WEIGHT * o.valueY3.mid, `The payoff is further out: about ${pct(o.valueY3.mid, 1)} more value a share in three years.`],
    [0.001 * o.morale.mid, `People will notice. I’d expect morale about ${Math.round(o.morale.mid)} points higher in a year.`],
    ...(upside ? [[0.006 * upside.odds.mid, `There’s a fair chance ${upside.text}, and that’s not in the forecast.`] as [number, string]] : []),
  ];
  const [size, text] = reasons.sort((a, b) => b[0] - a[0])[0]!;
  return size >= 0.0005 ? text : 'It’s close, but it beats leaving things as they are.';
}

/** A line for the exec's own pick, in place of an authored line that argues for something else. */
export function lineFor(s: Session, card: CardState, v: CardView, r: ExecRead, baseEps4: number): string {
  const key = `${s.seed}|${card.id}|${r.exec.id}|line`;
  if (r.pick === 'pass') {
    return variant(key, [
      `“${v.passLabel}” is my answer. Nothing else here earns its cost on my numbers.`,
      `I’d leave it at “${v.passLabel}.” The alternatives cost more than they bring back.`,
      `My vote is “${v.passLabel}.” I’ve run the other options, and none of them clears the bar.`,
    ]);
  }
  const act = lower(actionOf(v, r.pick));
  return `${variant(key, [`I’d ${act}.`, `My vote: ${act}.`, `If it were mine to decide, I’d ${act}.`])} ${reasonFor(r.options[r.pick]!, baseEps4)}`;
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
  const recs = [read.lead, read.second].filter((x): x is ExecRead => !!x).map((r): Quote => {
    const line = authored(r.exec.role);
    if (line && !r.exec.interim && supports(card.kind, r.exec.role, r.pick, v)) return { who: r.exec.role, text: line, pick: r.pick };
    return { who: r.exec.role, text: lineFor(s, card, v, r, read.baseEps4), pick: r.pick, own: true };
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
