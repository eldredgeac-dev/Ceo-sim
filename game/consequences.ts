/**
 * Consequences that come back: delayed effects of earlier choices. Each resolves in the briefing of
 * the quarter it is due, either as a card with its own choices or as a headline that changes this
 * quarter (or just reports that a risk passed). Every one names the decision that caused it.
 */
import { levers } from './ceo';
import { coarse } from './size';
import { industrialCompany as COMPANY } from '../data/industrial';
import type { CardView } from './cards';
import { MORE_CONSEQUENCES, MORE_EVENTS } from './events2';
import { CALL_CONSEQUENCES } from './promises';
import { PEOPLE_CONSEQUENCES, PEOPLE_EVENTS } from './events3';
import { RIVAL_COMEBACKS, RIVAL_EVENTS } from './rivalcards';
import { CUSTOMER_COMEBACKS, CUSTOMER_EVENTS } from './events4';
import { COMPANY_COMEBACKS, COMPANY_EVENTS } from './events5';
import { EVENT_DEFS, ebitdaMargin, unitName, unitShort, type EventDef } from './events';
import { add, dealCharge, shock, toRival, type Fx, type Note, type Pending } from './fx';
import { an, money } from './format';
import { rivalSpec } from './rivals';
import type { Session } from './session';
import { WRITE_OFF } from './integration';
import { WATCH, hit, luckOf, troubleOf } from './surprises';
import { writeDown } from './mna';
import { normalOf } from './execs';

type Tone = Note['tone'];
export type Resolution = { card: string } | { text: string; tone: Tone; fired: boolean } | null;

export interface ConsequenceDef {
  /** What happens when it comes due. `fires` = the pre-drawn roll came up. */
  resolve(s: Session, p: Pending, fires: boolean): Resolution;
  /** Effect on this quarter of a headline consequence. */
  apply?(fx: Fx, n: Note): void;
}

const totalRevenue = (s: Session) => s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
const amt = (s: Session, base: number) => coarse((base * totalRevenue(s)) / 10000, s.state);
const ua = (s: Session, id?: string) => 4 * (s.state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0);
const rival = (id?: string) => (id ? rivalSpec(id).short : 'A rival');
const u = (id?: string) => unitShort(id);
const note = (text: string, tone: Tone, fired = true) => ({ text, tone, fired });

/** The company bought in a quarter, by name. */
const dealName = (s: Session, quarter: number) => s.deals.find((d) => d.whole && d.quarter === quarter)?.whole?.name ?? 'The business you bought';

export const CONSEQUENCES: Record<string, ConsequenceDef> = {
  /** Trouble nobody told you about, or that you left alone (surprises.ts). Half a step in `data`: you had a team on it. */
  trouble: {
    resolve: (_s, p, f) => {
      const t = troubleOf(p.data);
      return f ? note(t.hits, 'bad') : note(t.calm, 'good', false);
    },
    apply: (fx, n) => {
      if (n.fired) hit(fx, Math.floor(n.data ?? 0), n.unitId, ((n.data ?? 0) % 1 ? 1 - WATCH.eases : 1) * levers(fx.s).trouble);
    },
  },
  /** Luck that arrives on its own: always good (surprises.ts). */
  luck: { resolve: () => null, apply: (fx, n) => luckOf(n.data).apply(fx, n.unitId!) },
  customerVerdict: {
    resolve: (_s, p, f) =>
      f ? note(`The customer you tried to keep with better service left for ${rival(p.rivalId)} anyway.`, 'bad') : note('The customer you fought for with better service stayed.', 'good', false),
    apply: (fx, n) => {
      if (!n.fired) return;
      shock(fx, n.unitId!, 'volume', -(n.data ?? 0) / Math.max(1, ua(fx.s, n.unitId)));
      toRival(fx, n.rivalId, n.unitId!, n.data ?? 0, 'wonBusiness');
    },
  },
  dualSourcePays: {
    resolve: (_s, p, f) =>
      f ? note(`The second supplier is qualified. ${u(p.unitId)} margins recover.`, 'good') : note('Qualifying a second supplier failed. You’re still paying the higher price.', 'bad', false),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'margin', 0.006);
    },
  },
  costsEase: {
    resolve: (_s, p, f) => (f ? note(`Input costs eased. ${u(p.unitId)} margins partly recover.`, 'good') : note(`Input costs at ${u(p.unitId)} are staying high.`, 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'margin', n.data ?? 0.005);
    },
  },
  forcedRecall: {
    resolve: (_s, p, f) =>
      f ? note(`Regulators forced a recall at ${u(p.unitId)}. It’s bigger than the one you skipped.`, 'bad') : note(`The ${u(p.unitId)} defect never turned into a recall.`, 'good', false),
    apply: (fx, n) => {
      if (!n.fired) return;
      add(fx, 'charge', 0.03 * ua(fx.s, n.unitId));
      shock(fx, n.unitId!, 'tempVolume', 0.06);
      shock(fx, n.unitId!, 'health', -0.03);
      add(fx, 'credibility', -0.08);
    },
  },
  rumorFades: {
    resolve: (_s, _p, f) => (f ? note('The buyout rumor faded, and the premium went with it.', 'bad') : note('The buyout rumor still props up the stock.', 'neutral', false)),
    apply: (fx, n) => {
      if (n.fired) add(fx, 'sentiment', -0.035);
    },
  },
  talksCollapse: {
    resolve: (_s, _p, f) => (f ? note('Buyout talks collapsed over price. Holders feel teased.', 'bad') : note('Buyout talks stalled quietly. Holders shrugged.', 'neutral', false)),
    apply: (fx, n) => {
      add(fx, 'sentiment', n.fired ? -0.07 : -0.02);
      if (n.fired) add(fx, 'credibility', -0.03);
    },
  },
  launchSlips: {
    resolve: (_s, _p, f) => (f ? note('The hiring freeze left the Electronics launch team short. The launch slipped a year.', 'bad') : null),
    apply: (fx, n) => {
      shock(fx, n.unitId!, 'trend', -0.003);
      shock(fx, n.unitId!, 'pipeline', -0.08);
    },
  },
  launchResult: {
    resolve: (s, p) => {
      const frozen = (s.flags.freezeUntil ?? -1) >= s.quarter;
      const fires = p.roll < p.chance * (frozen ? 0.5 : 1);
      if (fires) return note(`The new ${u(p.unitId)} line is selling. Volume up ${Math.round((p.data ?? 0.03) * 100)}%.`, 'good');
      return note(`The new ${u(p.unitId)} line flopped with customers${frozen ? ', with the launch team short-staffed by the freeze' : ''}.`, 'bad', false);
    },
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'volume', n.data ?? 0.03);
      else shock(fx, n.unitId!, 'pipeline', -0.05);
    },
  },
  upgradePays: {
    resolve: (_s, p) => note(`The upgraded ${u(p.unitId)} lines are running cheaper.`, 'good'),
    apply: (fx, n) => shock(fx, n.unitId!, 'margin', 0.0025),
  },
  cyberRepeat: {
    resolve: (_s, _p, f) => (f ? note('The ransomware gang came back. Ordering went down again.', 'bad') : null),
    apply: (fx) => {
      add(fx, 'charge', amt(fx.s, 15));
      for (const x of fx.s.state.units) shock(fx, x.id, 'tempVolume', 0.015);
      add(fx, 'credibility', -0.03);
    },
  },
  regFine: {
    resolve: (_s, _p, f) => (f ? note('The solvent rule stuck. Fines now, and rushed scrubbers.', 'bad') : note('Regulators delayed the solvent rule again.', 'good', false)),
    apply: (fx, n) => {
      if (!n.fired) return;
      add(fx, 'charge', amt(fx.s, 60));
      add(fx, 'capex', amt(fx.s, 100));
      add(fx, 'credibility', -0.02);
    },
  },
  reshoreOnline: {
    resolve: (_s, p) => note(`Onshore supply is running. ${u(p.unitId)} margins recover.`, 'good'),
    apply: (fx, n) => shock(fx, n.unitId!, 'margin', 0.005),
  },
  suitResult: {
    resolve: (_s, p, f) => (f ? note(`${rival(p.rivalId)} settled the poaching suit.`, 'good') : note(`The court sided with ${rival(p.rivalId)} on the poaching suit.`, 'bad', false)),
    apply: (fx, n) => add(fx, 'charge', n.fired ? -amt(fx.s, 25) : amt(fx.s, 5)),
  },
  directPays: {
    resolve: (_s, p, f) => (f ? note(`Direct sales are paying off at ${u(p.unitId)}.`, 'good') : note(`Direct sales are off to a slow start at ${u(p.unitId)}.`, 'neutral', false)),
    apply: (fx, n) => shock(fx, n.unitId!, 'volume', n.fired ? 0.02 : 0.005),
  },
  lineOnline: {
    resolve: (_s, p) => note(`The new ${u(p.unitId)} line is running.`, 'good'),
    apply: (fx, n) => shock(fx, n.unitId!, 'volume', 0.017),
  },
  esgDelivers: {
    resolve: () => note('Holders backed your climate plan at the annual meeting.', 'good'),
    apply: (fx) => {
      add(fx, 'credibility', 0.04);
    },
  },
  contractVerdict: {
    resolve: (_s, p, f) =>
      f ? note(`You won the ${money(p.data ?? 0)}-a-year contract.`, 'good') : note(`${rival(p.rivalId)} won the ${money(p.data ?? 0)}-a-year contract.`, 'bad', false),
    apply: (fx, n) => {
      if (n.fired) {
        shock(fx, n.unitId!, 'volume', (n.data ?? 0) / Math.max(1, ua(fx.s, n.unitId)));
        toRival(fx, n.rivalId, n.unitId!, 0, 'lostBusiness');
      } else toRival(fx, n.rivalId, n.unitId!, n.data ?? 0, 'wonBusiness');
    },
  },
  stimulusOrders: {
    resolve: (_s, p, f) =>
      f ? note(`Infrastructure orders are arriving at ${u(p.unitId)}.`, (p.data ?? 0) > 0.015 ? 'good' : 'neutral') : note('Your government bid lost to an incumbent supplier.', 'bad', false),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'volume', n.data ?? 0.01);
    },
  },
  trialVerdict: {
    resolve: (s, p, f) =>
      f ? note(`A jury awarded you ${money(amt(s, 110))} against ${rival(p.rivalId)}.`, 'good') : note(`The jury sided with ${rival(p.rivalId)} on the patent.`, 'bad', false),
    apply: (fx, n) => add(fx, 'charge', n.fired ? -amt(fx.s, 110) : amt(fx.s, 5)),
  },
  rivalsPassThrough: {
    resolve: (_s, p, f) => (f ? note(`${rival(p.rivalId)} passed its raw-material savings on and took some of your accounts.`, 'bad') : null),
    apply: (fx, n) => {
      shock(fx, n.unitId!, 'shareLoss', 0.02);
      toRival(fx, n.rivalId, n.unitId!, 0.02 * ua(fx.s, n.unitId), 'wonBusiness');
    },
  },
  bankruptcyLoss: {
    resolve: (_s, _p, f) =>
      f ? note('The bankrupt customer liquidated. Secured terms didn’t cover everything.', 'bad') : note('The bankrupt customer reorganized and kept buying.', 'good', false),
    apply: (fx, n) => {
      if (!n.fired) return;
      add(fx, 'charge', amt(fx.s, 30));
      shock(fx, n.unitId!, 'volume', -0.015);
    },
  },
  promiseDue: {
    resolve: (s, p) => {
      const m = ebitdaMargin(s);
      if (m >= (p.data ?? 0) - 0.0005) return note(`You hit the ${((p.data ?? 0) * 100).toFixed(1)}% margin you promised at investor day.`, 'good');
      return { card: 'promiseMissed' };
    },
    apply: (fx) => {
      add(fx, 'credibility', 0.06);
      add(fx, 'sentiment', 0.03);
    },
  },
  strike: {
    resolve: (_s, _p, f) => (f ? { card: 'strike' } : note('The union ratified the contract.', 'good', false)),
  },
  plantOutage: {
    resolve: (_s, p, f) => (f ? { card: 'plantOutage' } : note(`The ${u(p.unitId)} lines you skipped maintenance on held up. So far.`, 'neutral', false)),
  },
  goodwillTest: {
    resolve: (_s, p, f) => (f ? note(`The ${u(p.unitId)} deal isn’t worth what you paid. You write off ${money(WRITE_OFF * (p.data ?? 0))} of goodwill.`, 'bad') : null),
    apply: (fx, n) => {
      if (!n.fired) return;
      const e = (fx.d.extras ??= {});
      e.impairment = (e.impairment ?? 0) + WRITE_OFF * (n.data ?? 0);
      add(fx, 'sentiment', -0.02);
      add(fx, 'credibility', -0.03);
    },
  },
  // Whole companies bought on the deal screen (mna.ts).
  hiddenCost: {
    resolve: (s, p) => note(`${dealName(s, p.cause.quarter)} came with ${money(p.data ?? 0)} of old claims nobody had mentioned. You pay.`, 'bad'),
    apply: (fx, n) => dealCharge(fx, 'deal', n.data ?? 0),
  },
  earnoutDue: {
    resolve: (s, p) => {
      const d = s.deals.find((x) => x.quarter === p.cause.quarter)?.whole;
      const hit = !!d && d.gap > -0.05 * d.ebitda;
      return hit
        ? note(`${d.name} hit its targets, so the sellers get the rest of the price: ${money(p.data ?? 0)}.`, 'neutral')
        : note(`${d?.name ?? 'The business'} missed its targets, so you keep the ${money(p.data ?? 0)} you held back.`, 'good', false);
    },
    apply: (fx, n) => {
      if (n.fired) ((fx.d.extras ??= {}).acquisitions ??= []).push({ unitId: n.unitId!, price: n.data ?? 0, annualRevenue: 0 });
    },
  },
  priceTest: {
    resolve: (s, p) => {
      const x = writeDown(s, p.data ?? -1);
      const name = dealName(s, p.data ?? -1);
      return x > 0 ? note(`${name} isn’t worth what you paid. You write off ${money(x)} of goodwill.`, 'bad') : note(`The auditors tested the price you paid for ${name}. It holds up.`, 'good', false);
    },
    apply: (fx, n) => {
      if (!n.fired) return;
      const x = writeDown(fx.s, n.data ?? -1);
      const e = (fx.d.extras ??= {});
      e.impairment = (e.impairment ?? 0) + x;
      const size = Math.min(1, x / (0.05 * fx.s.state.street.price * fx.s.state.sharesOutstanding));
      add(fx, 'sentiment', -0.005 - 0.025 * size);
      add(fx, 'credibility', -0.015 - 0.045 * size);
    },
  },
  spinVerdict: {
    resolve: (s, p) => {
      // New companies' first year on their own: +5% for the middle one, with a long tail both ways (research §9).
      const x = Math.max(-0.6, Math.exp(0.05 + 0.42 * normalOf(`${s.seed}|spun|${p.unitId}`)) - 1);
      const pct = `${Math.round(Math.abs(100 * x))}%`;
      return note(`${u(p.unitId)}, the company you spun off, ${x >= 0 ? `is up ${pct}` : `is down ${pct}`} in its first year. Your holders own it now.`, x >= 0 ? 'good' : 'neutral', false);
    },
  },
  integration: {
    resolve: (_s, _p, f) => (f ? { card: 'integration' } : note('The acquisition is integrated ahead of plan.', 'good', false)),
    apply: (fx, n) => {
      if (!n.fired) shock(fx, n.unitId!, 'margin', 0.003);
    },
  },
};

// ------------------------------------------------------------------ consequence cards

function view(x: Omit<CardView, 'voices' | 'context'> & { voices: [CardView['voices'][number]['who'], string][] }): CardView {
  return { ...x, context: '', voices: x.voices.map(([who, text]) => ({ who, text })) };
}

export const CONSEQUENCE_CARDS: Record<string, EventDef> = {
  strike: {
    group: 'consequence',
    category: 'people',
    weight: () => 0,
    view: (s, c) =>
      view({
        title: `Strike at ${unitShort(c.unitId)}`,
        subtitle: 'The plants are idle.',
        headline: `${unitName(c.unitId)} workers walk out`,
        body: `Pickets are up at every ${unitName(c.unitId)} plant. Each week out costs shipments, and ${rival(c.rivalId)} is calling your customers.`,
        question: 'How to end it',
        options: [
          { id: 'settle', label: 'Settle', action: 'Settle on the union’s terms', note: 'Back to work fast. About 0.6 pt of unit margin for years.' },
          { id: 'temps', label: 'Hire temps', action: 'Run the plants with temps', note: `${money(amt(s, 40))} in costs. Keeps some volume, poisons morale.` },
        ],
        passLabel: 'Ride it out',
        passSummary: 'Riding out the strike',
        voices: [
          ['chro', 'Temps cross a picket line we’ll be living with for a decade.'],
          ['coo', 'Every week out, we lose customers we may not get back.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const id = c.unitId!;
      if (choice === 'settle') {
        shock(fx, id, 'margin', -0.006);
        shock(fx, id, 'tempVolume', 0.02);
      } else if (choice === 'temps') {
        add(fx, 'opex', amt(fx.s, 40));
        shock(fx, id, 'tempVolume', 0.035);
        shock(fx, id, 'health', -0.06);
      } else {
        shock(fx, id, 'tempVolume', 0.1);
        shock(fx, id, 'volume', -0.02);
        shock(fx, id, 'health', -0.04);
        toRival(fx, c.rivalId, id, 0.02 * ua(fx.s, id), 'wonBusiness');
      }
    },
  },
  plantOutage: {
    group: 'consequence',
    category: 'supply',
    weight: () => 0,
    view: (s, c) =>
      view({
        title: `Outage at ${unitShort(c.unitId)}`,
        subtitle: 'A main line failed.',
        headline: `${an(unitName(c.unitId)) === 'an' ? 'An' : 'A'} ${unitName(c.unitId)} line fails`,
        body: `The line that skipped its maintenance shutdown seized up. Repairs take weeks. Customers want to know when they’ll get their orders.`,
        question: 'The fix',
        options: [
          { id: 'expedite', label: 'Expedite', action: 'Air-freight parts, run overtime', note: `${money(amt(s, 35))} in costs. Back in weeks.` },
          { id: 'rebuild', label: 'Rebuild', action: 'Rebuild the line properly', note: `${money(amt(s, 80))} of capex. Down longer, runs better after.` },
        ],
        passLabel: 'Run short',
        passSummary: 'Running short of capacity',
        voices: [
          ['coo', 'I told you Line 4 was a gamble. Air freight gets us back fastest.'],
          ['cmo', 'Two customers have already asked rivals for quotes.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const id = c.unitId!;
      if (choice === 'expedite') {
        add(fx, 'opex', amt(fx.s, 35));
        shock(fx, id, 'tempVolume', 0.015);
      } else if (choice === 'rebuild') {
        add(fx, 'capex', amt(fx.s, 80));
        shock(fx, id, 'tempVolume', 0.035);
        shock(fx, id, 'margin', 0.002);
      } else {
        shock(fx, id, 'tempVolume', 0.07);
        shock(fx, id, 'volume', -0.008);
        toRival(fx, c.rivalId, id, 0.008 * ua(fx.s, id), 'wonBusiness');
      }
    },
  },
  promiseMissed: {
    group: 'consequence',
    category: 'finance',
    weight: () => 0,
    view: (s, c) =>
      view({
        title: 'Your margin promise is due',
        subtitle: `You promised ${((c.data ?? 0) * 100).toFixed(1)}%. You’re at ${(ebitdaMargin(s) * 100).toFixed(1)}%.`,
        headline: 'The investor-day margin target is due',
        body: 'Analysts will open the call with it. You can cut costs now to show progress, own the miss, or hope nobody asks. Somebody always asks.',
        question: 'What to tell them',
        options: [
          { id: 'cut', label: 'Cut costs', action: 'Cut overhead 25% to close the gap', note: 'A restructuring charge and a morale hit. Shows you meant it.' },
          { id: 'own', label: 'Own it', action: 'Own the miss and reset', note: 'Costs some credibility now. Far less than dodging.' },
        ],
        passLabel: 'Say nothing',
        passSummary: 'Hoping nobody asks',
        voices: [
          ['cfo', 'Owning it costs a grade. Getting caught dodging costs three.'],
          ['chair', 'The board would rather hear it from you than from an analyst.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'cut') {
        fx.d.costCutProgram = Math.max(fx.d.costCutProgram, 0.25);
        add(fx, 'credibility', -0.02);
      } else if (choice === 'own') {
        add(fx, 'credibility', -0.05);
      } else {
        add(fx, 'credibility', -0.12);
      }
    },
  },
  integration: {
    group: 'consequence',
    category: 'opportunity',
    weight: () => 0,
    view: (s, c) =>
      view({
        title: 'Integration trouble',
        subtitle: 'The acquired team is leaving.',
        headline: `The ${unitShort(c.unitId).toLowerCase()} acquisition is stumbling`,
        body: 'The founder’s family left, and their best salespeople are following. Customers are confused about who to call. Fixing it takes money and attention.',
        question: 'How to fix it',
        options: [
          { id: 'invest', label: 'Invest', action: 'Fund a proper integration team', note: `${money(amt(s, 30))}. Keeps customers and people.` },
          { id: 'push', label: 'Push through', action: 'Fold them in fast', note: 'Cheap. Some customers and morale lost.' },
        ],
        passLabel: 'Let it settle',
        passSummary: 'Integration left to settle',
        voices: [
          ['coo', 'We paid for their customers. Let’s not lose them in the paperwork.'],
          ['chro', 'Their people don’t know our systems or our culture yet. That takes time and care.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const id = c.unitId!;
      if (choice === 'invest') {
        add(fx, 'opex', amt(fx.s, 30));
        shock(fx, id, 'health', 0.02);
      } else if (choice === 'push') {
        shock(fx, id, 'tempVolume', 0.02);
        shock(fx, id, 'health', -0.03);
      } else {
        shock(fx, id, 'tempVolume', 0.03);
        shock(fx, id, 'health', -0.05);
        shock(fx, id, 'margin', -0.002);
      }
    },
  },
};

const NEWER = { ...CUSTOMER_EVENTS, ...COMPANY_EVENTS, ...RIVAL_EVENTS };
function only(group: EventDef['group']): Record<string, EventDef> {
  return Object.fromEntries(Object.entries(NEWER).filter(([, d]) => d.group === group));
}
Object.assign(CONSEQUENCE_CARDS, only('consequence'));

/** Every situational card: dealt events plus consequence cards. */
/** Every situation that can be dealt by weight. */
const EVERY_EVENT: Record<string, EventDef> = { ...EVENT_DEFS, ...MORE_EVENTS, ...PEOPLE_EVENTS, ...only('event') };
/**
 * Situations taken out of the deck in the core pass: whatever you chose, they moved neither EPS nor the
 * stock. The debt and pension ones come back with M5, where they will matter.
 * The one-year margin promise at an investor day gave way to the real Investor Day (investorday.ts).
 * Activists and bids aren't drawn like the rest: they come for a reason, and stay (campaign.ts).
 */
export const BENCHED = new Set(['pension', 'refinancing', 'taxAudit', 'patentSuit', 'chiefChemist', 'investorDay', 'activist', 'takeoverRumor']);
export const DRAWABLE: Record<string, EventDef> = Object.fromEntries(Object.entries(EVERY_EVENT).filter(([k]) => !BENCHED.has(k)));
export const SITUATION_DEFS: Record<string, EventDef> = { ...EVERY_EVENT, ...CONSEQUENCE_CARDS };
Object.assign(CONSEQUENCES, MORE_CONSEQUENCES, CALL_CONSEQUENCES, PEOPLE_CONSEQUENCES, CUSTOMER_COMEBACKS, COMPANY_COMEBACKS, RIVAL_COMEBACKS);

/** Units the rest of the game may want by name. */
export const UNIT_IDS = COMPANY.units.map((x) => x.id);
