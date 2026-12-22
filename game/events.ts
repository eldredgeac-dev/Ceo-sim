/**
 * Situational cards: things that happen to the company, dealt by the state of the game (the macro
 * cycle, margins, leverage, recent choices, what the rivals just did). Each has two or three real
 * choices plus a default; the default is not "nothing happens" but what happens if you let it ride.
 * Many choices schedule a consequence that comes back one to four quarters later (consequences.ts).
 */
import { industrialCompany as COMPANY } from '../data/industrial';
import { Rng } from '../engine/rng';
import { netDebt, ttmEbitda } from '../engine/metrics';
import type { CardOption, CardView } from './cards';
import { add, flag, later, price, shock, toRival, type Fx } from './fx';
import type { PersonId } from './people';
import { mainRival, moveIn, peerTsr, rivalSpec } from './rivals';
import type { CardState, Session } from './session';
import { money } from './format';
import { nameIn, possessive } from './execs';

/** Balanced categories for the situational deck (core pass 2). */
export type Category = 'customers' | 'supply' | 'people' | 'product' | 'competitors' | 'legal' | 'finance' | 'opportunity';
export const CATEGORY_LABEL: Record<Category, string> = {
  customers: 'Customers',
  supply: 'Supply chain',
  people: 'People',
  product: 'Product & R&D',
  competitors: 'Competitors',
  legal: 'Regulatory & legal',
  finance: 'Finance & capital',
  opportunity: 'Opportunity',
};

export interface EventDef {
  /** 'event' cards are dealt by weight; 'consequence' cards only come back from earlier choices. */
  group: 'event' | 'consequence';
  category: Category;
  /** 0 = not on offer; higher = likelier. */
  weight(s: Session): number;
  /** Pick the unit, rival and anything else the card is about. */
  setup?(s: Session, c: CardState, rng: Rng): void;
  view(s: Session, c: CardState): CardView;
  /** Effect of a choice ('pass' = the default). */
  apply(fx: Fx, c: CardState, choice: string): void;
}

// ------------------------------------------------------------------ helpers

/** The key input each unit buys, and the kind of small maker that fits it. */
const INPUT: Record<string, string> = { industrial: 'resin', electronics: 'specialty film', consumer: 'packaging' };
const BOLT_ON: Record<string, string> = { industrial: 'sealants', electronics: 'optical films', consumer: 'home-care products' };
export const unitName = (id?: string) => COMPANY.units.find((u) => u.id === id)?.name ?? '';
export const unitShort = (id?: string) => COMPANY.units.find((u) => u.id === id)?.short ?? '';
/** Annual revenue of one of the player's units. */
export const ua = (s: Session, id?: string) => 4 * (s.state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0);
const totalRevenue = (s: Session) => s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
/** A dollar amount scaled to the company's size, rounded to $5M. */
export const amt = (s: Session, base: number) => Math.max(5, Math.round((base * totalRevenue(s)) / 10000 / 5) * 5);
export const leverage = (s: Session) => (ttmEbitda(s.state) > 0 ? netDebt(s.state) / ttmEbitda(s.state) : 0);
export const late = (s: Session) => s.state.regime === 'late' || s.state.regime === 'recession';
export const rivalName = (s: Session, c: CardState) => (c.rivalId ? rivalSpec(c.rivalId).short : 'A rival');
export const unitHealth = (s: Session, id?: string) => s.state.units.find((u) => u.id === id)?.health ?? 1;

export function pickUnit(s: Session, rng: Rng): string {
  const total = totalRevenue(s);
  let x = rng.next() * total;
  for (const u of s.state.units) {
    x -= 4 * u.quarterlyRevenue;
    if (x <= 0) return u.id;
  }
  return s.state.units[0]!.id;
}

export function setUnitAndRival(s: Session, c: CardState, rng: Rng, unitId?: string) {
  c.unitId = unitId ?? pickUnit(s, rng);
  c.rivalId = mainRival(s.rivals, c.unitId, rng).id;
}

interface Spec {
  title: string;
  subtitle: string;
  context?: string;
  headline?: string;
  body: string;
  question: string;
  options: CardOption[];
  pass: [label: string, summary: string];
  voices: [PersonId, string][];
}

export function view(x: Spec): CardView {
  return {
    title: x.title,
    subtitle: x.subtitle,
    context: x.context ?? 'Situation: decide this quarter',
    headline: x.headline ?? x.title,
    body: x.body,
    question: x.question,
    options: x.options,
    passLabel: x.pass[0],
    passSummary: x.pass[1],
    voices: x.voices.map(([who, text]) => ({ who, text })),
  };
}

export const opt = (id: string, label: string, action: string, note: string): CardOption => ({ id, label, action, note });

export const CUSTOMERS = ['Halvorsen Auto', 'Pacific Packaging', 'Meridian Aerospace', 'Corwin Building Products', 'Delta Appliance', 'Northgate Medical'];
export const customer = (c: CardState) => CUSTOMERS[Math.floor(Math.abs(c.data ?? 0)) % CUSTOMERS.length]!;

// ------------------------------------------------------------------ the deck

export const EVENT_DEFS: Record<string, EventDef> = {
  // -------------------------------------------------------- pressure
  keyCustomer: {
    group: 'event',
    category: 'customers',
    weight: (s) => {
      if (moveIn(s.rivals, 'courting', s.quarter - 1)) return 7;
      const raised = s.state.units.some((u) => u.priceIndex > 1.04);
      return 0.9 + (raised ? 1.5 : 0) + (s.state.regime === 'recession' ? 0.8 : 0);
    },
    setup: (s, c, rng) => {
      const m = moveIn(s.rivals, 'courting', s.quarter - 1);
      if (m) {
        c.unitId = m.move.unitId!;
        c.rivalId = m.rival.id;
      } else setUnitAndRival(s, c, rng);
      c.data = Math.floor(rng.next() * CUSTOMERS.length);
      c.amount = Math.round((0.03 * ua(s, c.unitId)) / 5) * 5;
    },
    view: (s, c) => {
      const r = rivalName(s, c);
      const raised = (s.state.units.find((u) => u.id === c.unitId)?.priceIndex ?? 1) > 1.04;
      return view({
        title: `${customer(c)} may walk`,
        subtitle: `${r} is offering them 8% off.`,
        headline: `${customer(c)} is shopping its ${unitShort(c.unitId).toLowerCase()} business`,
        body: `${customer(c)} buys about ${money(c.amount ?? 0)} a year from ${unitName(c.unitId)}. ${r} has offered a three-year deal at 8% below your price${raised ? ', and your recent price rises gave them the opening' : ''}.`,
        question: 'How to respond',
        options: [
          opt('match', 'Match it', `Match ${r}’s offer`, 'Keeps the volume. Every buyer hears about the discount: about 0.4 pt of unit margin.'),
          opt('service', 'Fix service', 'Fix service, hold price', `Costs ${money(amt(s, 15))} now. They may leave anyway.`),
        ],
        pass: ['Let them go', `${customer(c)} lost to ${r}`],
        voices: [
          ['cmo', `They’ve been with us 11 years. The complaint is lead times as much as price.`],
          ['cfo', `If we match, every purchasing manager in the industry will ask for the same deal.`],
        ],
      });
    },
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'match') shock(fx, u, 'margin', -0.004);
      else if (choice === 'service') {
        add(fx, 'opex', amt(fx.s, 15));
        later(fx, 'customerVerdict', 2, 0.35, { unitId: u, rivalId: c.rivalId, data: c.amount });
      } else {
        shock(fx, u, 'volume', -(c.amount ?? 0) / Math.max(1, ua(fx.s, u)));
        toRival(fx, c.rivalId, u, c.amount ?? 0, 'wonBusiness');
      }
    },
  },

  supplierSpike: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.8 + (s.state.regime === 'expansion' || s.state.regime === 'late' ? 0.8 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Key supplier raises prices 12%',
        subtitle: `Hits ${unitShort(c.unitId)} margins this quarter.`,
        headline: `Your main ${INPUT[c.unitId ?? ''] ?? 'raw-material'} supplier raises prices 12%`,
        body: `The supplier is the only qualified source for most of ${unitName(c.unitId)}. Absorbing it costs about 1.2 points of the unit’s gross margin. Passing it on risks volume if rivals don’t follow.`,
        question: 'How to handle it',
        options: [
          opt('surcharge', 'Surcharge 3%', 'Add a 3% surcharge', `Protects margin. Rivals decide whether to follow: ${rivalName(s, c)} usually ${rivalSpec(c.rivalId!).style === 'matcher' ? 'does' : 'doesn’t'}.`),
          opt('dual', '2nd source', 'Qualify a second supplier', `${money(amt(s, 20))} to qualify. Absorb half now; most of it comes back in about three quarters.`),
        ],
        pass: ['Absorb it', 'Supplier increase absorbed'],
        voices: [
          ['coo', 'Qualifying a second source takes three quarters, but we’d never be held hostage like this again.'],
          ['cmo', 'A surcharge is easier to sell when everyone’s input costs are up. Right now they are.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'surcharge') price(fx, u, 0.03);
      else if (choice === 'dual') {
        add(fx, 'opex', amt(fx.s, 20));
        shock(fx, u, 'margin', -0.006);
        later(fx, 'dualSourcePays', 3, 0.8, { unitId: u });
      } else {
        shock(fx, u, 'margin', -0.012);
        later(fx, 'costsEase', 3, 0.7, { unitId: u, data: 0.007 });
      }
    },
  },

  qualityDefect: {
    group: 'event',
    category: 'product',
    weight: (s) => 0.5 + 3 * (1 - Math.min(...s.state.units.map((u) => u.health))),
    setup: (s, c, rng) => {
      const worst = [...s.state.units].sort((a, b) => a.health - b.health)[0]!;
      setUnitAndRival(s, c, rng, rng.next() < 0.6 ? worst.id : undefined);
    },
    view: (s, c) =>
      view({
        title: `Defect found at ${unitShort(c.unitId)}`,
        subtitle: 'Recall now, or fix it quietly?',
        headline: `A batch defect in ${unitName(c.unitId)}`,
        body: `Quality found a bonding failure in one product line. No injuries reported. A voluntary recall costs ${money(0.012 * ua(s, c.unitId))} and some volume, but regulators reward companies that act first.${unitHealth(s, c.unitId) < 0.85 ? ' The plant has been running lean since the last cuts.' : ''}`,
        question: 'What to do',
        options: [
          opt('recall', 'Recall now', 'Issue a voluntary recall', 'The stock dips on the news. Credibility goes up, and the risk is behind you.'),
          opt('field', 'Field fix', 'Fix it in the field', `${money(0.004 * ua(s, c.unitId))} now. A regulator may force a bigger recall later.`),
        ],
        pass: ['Monitor it', 'Defect being monitored'],
        voices: [
          ['gc', 'If a regulator finds this before we do, the bill triples and so does the headline.'],
          ['coo', 'The failure rate is under a tenth of a percent. A field fix covers it.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'recall') {
        add(fx, 'charge', 0.012 * ua(fx.s, u));
        shock(fx, u, 'tempVolume', 0.03);
        add(fx, 'sentiment', -0.02);
        add(fx, 'credibility', 0.03);
      } else if (choice === 'field') {
        add(fx, 'charge', 0.004 * ua(fx.s, u));
        later(fx, 'forcedRecall', 2, 0.3, { unitId: u });
      } else later(fx, 'forcedRecall', 2, 0.55, { unitId: u });
    },
  },

  unionContract: {
    group: 'event',
    category: 'people',
    weight: (s) => (s.quarter >= 1 ? 0.7 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `Union contract at ${unitShort(c.unitId)}`,
        subtitle: 'The contract expires next month.',
        headline: `The ${unitName(c.unitId)} union contract is up`,
        body: 'The union wants 6% a year for three years and better overtime rules. Your offer is 3%. A strike would idle the plants and send customers to rivals until it ends.',
        question: 'Your offer',
        options: [
          opt('generous', 'Meet them', 'Meet the union’s ask', 'No strike. About 0.4 pt of unit margin for years, and morale improves.'),
          opt('middle', 'Split it', 'Offer 4.5% a year', 'About 0.2 pt of margin. A strike is still possible.'),
        ],
        pass: ['Hard line', 'Holding at 3%'],
        voices: [
          ['chro', 'The local voted 4 to 1 to authorize a strike. They’re not bluffing.'],
          ['cfo', 'Every point of wage inflation compounds. This contract sets the next two.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'generous') {
        shock(fx, u, 'margin', -0.004);
        shock(fx, u, 'health', 0.05);
      } else if (choice === 'middle') {
        shock(fx, u, 'margin', -0.002);
        later(fx, 'strike', 1, 0.25, { unitId: u, rivalId: c.rivalId });
      } else later(fx, 'strike', 1, 0.6, { unitId: u, rivalId: c.rivalId });
    },
  },

  competitorPriceCut: {
    group: 'event',
    category: 'competitors',
    weight: (s) => (moveIn(s.rivals, 'priceCut', s.quarter - 1) ? 9 : 0),
    setup: (s, c) => {
      const m = moveIn(s.rivals, 'priceCut', s.quarter - 1)!;
      c.unitId = m.move.unitId!;
      c.rivalId = m.rival.id;
    },
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} cuts prices 3%`,
        subtitle: `Aimed at your ${unitShort(c.unitId).toLowerCase()} accounts.`,
        headline: `${rivalSpec(c.rivalId!).name} cuts ${unitShort(c.unitId).toLowerCase()} prices 3%`,
        body: `${rivalName(s, c)} announced the cut last month and its reps are calling your accounts. Hold your price and you lose share over the next few quarters. Match it and you give up margin on everything you sell.`,
        question: 'Your answer',
        options: [
          opt('match', 'Match it', 'Match the 3% cut', 'Holds share. Costs 3% of unit revenue, straight out of margin.'),
          opt('value', 'Sell value', 'Hold price, sell on value', `${money(amt(s, 20))} in sales support. Loses about 1% of unit volume over time.`),
        ],
        pass: ['Hold price', 'Price held against the cut'],
        voices: [
          ['cmo', `${rivalName(s, c)} can’t afford this for long. They’re carrying a lot of debt.`],
          ['cfo', 'A price war has no winners, only survivors. Don’t start matching every move.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'match') price(fx, u, -0.03);
      else if (choice === 'value') {
        add(fx, 'opex', amt(fx.s, 20));
        shock(fx, u, 'shareLoss', 0.01);
        toRival(fx, c.rivalId, u, 0.01 * ua(fx.s, u));
      } else {
        shock(fx, u, 'shareLoss', 0.03);
        toRival(fx, c.rivalId, u, 0.03 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  takeoverRumor: {
    group: 'event',
    category: 'finance',
    weight: (s) => {
      if (s.quarter < 3) return 0;
      const player = (s.state.tsrUnits * s.state.street.price) / s.state.initialPrice;
      const lag = peerTsr(s.rivals, s.quarter) - player > 0.06;
      return lag ? 1.6 : 0.3;
    },
    view: () =>
      view({
        title: 'Takeover rumor',
        subtitle: 'A buyout firm is said to be circling.',
        headline: 'Reports say a private-equity firm is studying a bid',
        body: 'A newswire says a buyout firm has hired advisers to look at the company. The stock is up in early trading. How you respond tells holders whether the board would listen.',
        question: 'Your response',
        options: [
          opt('defend', 'Defend', 'Adopt takeover defenses', 'Holders dislike defenses: the rumor premium goes and the board looks entrenched.'),
          opt('engage', 'Open talks', 'Say the board will listen', 'The stock jumps. Talks distract the team, and most collapse.'),
        ],
        pass: ['No comment', 'No comment on the rumor'],
        voices: [
          ['chair', 'Our job is to maximize value. If someone pays a real premium, we listen.'],
          ['gc', 'Say nothing. Every word we say about a rumor can be used in court later.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'defend') {
        add(fx, 'sentiment', -0.02);
        add(fx, 'credibility', -0.02);
      } else if (choice === 'engage') {
        add(fx, 'sentiment', 0.08);
        for (const u of fx.s.state.units) shock(fx, u.id, 'health', -0.02);
        later(fx, 'talksCollapse', 2, 0.75);
      } else {
        add(fx, 'sentiment', 0.04);
        later(fx, 'rumorFades', 2, 0.7);
      }
    },
  },

  deferMaintenance: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.9 + (late(s) ? 0.8 : 0) + ((s.records.at(-1)?.surprise ?? 0) < 0 ? 0.8 : 0),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.data = 2 + Math.floor(rng.next() * 3); // outage lands 2-4 quarters later
    },
    view: (s, c) =>
      view({
        title: 'Defer plant maintenance?',
        subtitle: `Saves ${money(amt(s, 30))} this quarter.`,
        headline: `Defer the ${unitShort(c.unitId).toLowerCase()} maintenance shutdown`,
        body: `The planned shutdown at the biggest ${unitName(c.unitId)} plant would cost ${money(amt(s, 30))}. Skipping it lifts EPS now. Old equipment fails without warning, usually at the worst time.`,
        question: 'The shutdown',
        options: [
          opt('defer', 'Defer it', 'Defer maintenance a year', 'EPS up now. Risks an outage within a year.'),
          opt('upgrade', 'Upgrade', 'Upgrade the lines while down', `${money(amt(s, 60))} of capex. Lines run cheaper in about two quarters.`),
        ],
        pass: ['As planned', 'Maintenance done as planned'],
        voices: [
          ['coo', 'Line 4 is 22 years old. I can run it another year, but I can’t promise it.'],
          ['cfo', 'We’re a few cents short of the guide. This is the cleanest few cents I can find.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'defer') {
        add(fx, 'opex', -amt(fx.s, 30));
        later(fx, 'plantOutage', c.data ?? 3, 0.55, { unitId: u, rivalId: c.rivalId });
      } else if (choice === 'upgrade') {
        add(fx, 'capex', amt(fx.s, 60));
        later(fx, 'upgradePays', 2, 1, { unitId: u });
      }
    },
  },

  hiringFreeze: {
    group: 'event',
    category: 'people',
    weight: (s) => 0.6 + (late(s) ? 1.2 : 0),
    view: (s) =>
      view({
        title: 'Hiring freeze?',
        subtitle: `${possessive(nameIn(s, 'cfo'))} plan: one across the company.`,
        headline: 'Freeze hiring across the company',
        body: `A freeze saves about ${money(amt(s, 40))} this quarter as open roles go unfilled. It is invisible to the Street and very visible inside: projects that needed those people slip.`,
        question: 'How wide',
        options: [
          opt('freeze', 'Everyone', 'Freeze all hiring', `Saves ${money(amt(s, 40))}. Morale dips, and R&D launches will likely slip.`),
          opt('targeted', 'Spare R&D', 'Freeze all but engineering', `Saves ${money(amt(s, 20))}. A smaller morale hit, no launch risk.`),
        ],
        pass: ['No freeze', 'Hiring continues'],
        voices: [
          ['cfo', 'We’re carrying 300 open roles. Freezing them is the least painful cut we have.'],
          ['cto', 'Half my open roles are on the launch team. Freeze those and the launch slips.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'freeze') {
        add(fx, 'opex', -amt(fx.s, 40));
        for (const u of fx.s.state.units) shock(fx, u.id, 'health', -0.03);
        flag(fx, 'freezeUntil', fx.s.quarter + 3);
        later(fx, 'launchSlips', 2, 0.7, { unitId: 'electronics' });
      } else if (choice === 'targeted') {
        add(fx, 'opex', -amt(fx.s, 20));
        for (const u of fx.s.state.units) shock(fx, u.id, 'health', -0.01);
      }
    },
  },

  cyberAttack: {
    group: 'event',
    category: 'legal',
    // Run-down IT (a cut IT team, M3) invites attacks.
    weight: (s) => 0.35 + 6 * Math.max(0, 0.95 - s.workforce.systems),
    view: (s) =>
      view({
        title: 'Ransomware hits ordering',
        subtitle: 'Order entry is down at three sites.',
        headline: 'Ransomware locks the ordering system',
        body: `Attackers encrypted the order-entry servers and want ${money(amt(s, 25))} in crypto. Restoring from backups takes about two weeks of manual orders. Paying is faster, but there’s no guarantee and it marks you as a payer.`,
        question: 'Your call',
        options: [
          opt('pay', 'Pay', 'Pay the ransom', 'Back up in days. They may come back for more.'),
          opt('experts', 'Bring experts', 'Hire an incident firm', `${money(amt(s, 35))} for a faster, clean restore. Little lost volume.`),
        ],
        pass: ['Restore', 'Restoring from backups'],
        voices: [
          ['gc', 'Paying may breach sanctions if the group is listed. I need a day to check.'],
          ['coo', 'Two weeks of orders by phone and spreadsheet. We’ll lose some, but we’ll survive.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'pay') {
        add(fx, 'charge', amt(fx.s, 25));
        add(fx, 'credibility', -0.02);
        later(fx, 'cyberRepeat', 2, 0.3);
      } else if (choice === 'experts') {
        add(fx, 'opex', amt(fx.s, 35));
        for (const u of fx.s.state.units) shock(fx, u.id, 'tempVolume', 0.008);
      } else {
        add(fx, 'opex', amt(fx.s, 10));
        for (const u of fx.s.state.units) shock(fx, u.id, 'tempVolume', 0.03);
      }
    },
  },

  regulation: {
    group: 'event',
    category: 'legal',
    weight: () => 0.5,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng, 'industrial'),
    view: (s) =>
      view({
        title: 'New solvent rules',
        subtitle: 'Regulators tighten emissions limits.',
        headline: 'Regulators propose tighter solvent-emission limits',
        body: `The rule would take effect in 18 months. Compliance means new scrubbers at four plants, about ${money(amt(s, 100))}. Industry groups are lobbying to delay it, and the oldest product line barely earns its keep anyway.`,
        question: 'Your plan',
        options: [
          opt('comply', 'Comply now', 'Install scrubbers now', `${money(amt(s, 100))} of capex. No fines, and a small boost with ESG holders.`),
          opt('exit', 'Exit line', 'Exit the oldest product line', 'About 2.5% of Industrial volume goes. Margin improves slightly.'),
        ],
        pass: ['Lobby, wait', 'Waiting on the rule'],
        voices: [
          ['gc', 'Lobbying buys time, not certainty. If the rule sticks we’ll pay fines on top of the scrubbers.'],
          ['coo', 'Line 2 makes 9% gross margin. I wouldn’t spend a dollar keeping it alive.'],
        ],
      }),
    apply: (fx, c, choice) => {
      if (choice === 'comply') {
        add(fx, 'capex', amt(fx.s, 100));
        add(fx, 'sentiment', 0.01);
      } else if (choice === 'exit') {
        shock(fx, c.unitId!, 'volume', -0.025);
        shock(fx, c.unitId!, 'margin', 0.004);
      } else {
        add(fx, 'opex', amt(fx.s, 8));
        later(fx, 'regFine', 3, 0.5, { unitId: c.unitId });
      }
    },
  },

  tariffs: {
    group: 'event',
    category: 'legal',
    weight: (s) => (s.state.regime === 'late' || s.state.regime === 'expansion' ? 0.7 : 0.2),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Tariffs on imported inputs',
        subtitle: `${unitShort(c.unitId)} sources 30% offshore.`,
        headline: 'New tariffs on imported raw materials',
        body: `A 15% tariff on imported inputs costs ${unitName(c.unitId)} about 0.6 points of gross margin. Moving supply onshore takes a year and real capex. Rivals face the same tariff, which makes a surcharge easier to stick.`,
        question: 'Your response',
        options: [
          opt('price', 'Surcharge 2%', 'Add a 2% tariff surcharge', 'Most rivals will follow. Some customers will push back.'),
          opt('reshore', 'Reshore', 'Move supply onshore', `${money(amt(s, 120))} of capex. Margin improves once the new supply runs, about three quarters out.`),
        ],
        pass: ['Absorb it', 'Tariff absorbed'],
        voices: [
          ['coo', 'Onshore supply costs more per pound, but we stop playing tariff roulette.'],
          ['cmo', 'Everyone’s adding a tariff line to invoices. Customers expect it.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'price') {
        price(fx, u, 0.02);
        shock(fx, u, 'margin', -0.002);
      } else if (choice === 'reshore') {
        add(fx, 'capex', amt(fx.s, 120));
        shock(fx, u, 'margin', -0.008);
        later(fx, 'reshoreOnline', 3, 1, { unitId: u });
      } else shock(fx, u, 'margin', -0.006);
    },
  },

  talentPoach: {
    group: 'event',
    category: 'people',
    weight: (s) => (moveIn(s.rivals, 'poachTalent', s.quarter - 1) ? 7 : 0.25),
    setup: (s, c, rng) => {
      const m = moveIn(s.rivals, 'poachTalent', s.quarter - 1);
      if (m) {
        c.unitId = m.move.unitId!;
        c.rivalId = m.rival.id;
      } else setUnitAndRival(s, c, rng, 'electronics');
    },
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} raids your engineers`,
        subtitle: 'Six senior engineers resigned this month.',
        headline: `${rivalSpec(c.rivalId!).name} hires away ${unitShort(c.unitId)} engineers`,
        body: `${rivalName(s, c)} offered 40% raises to a team that knows your next product generation. More will follow unless you act. Their contracts have a non-solicit clause that may or may not hold up.`,
        question: 'How to respond',
        options: [
          opt('retain', 'Retention', 'Pay retention grants', `${money(amt(s, 20))} in grants to the rest of the team. Stops the bleeding.`),
          opt('sue', 'Sue', `Sue ${rivalName(s, c)}`, 'Legal fees now. Could win a settlement in your favor.'),
        ],
        pass: ['Let them go', 'Engineers let go'],
        voices: [
          ['cto', 'These people carry two years of work in their heads. The pipeline takes a real hit if more leave.'],
          ['chro', 'Retention grants work, but everyone else will ask why they didn’t get one.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'retain') {
        add(fx, 'opex', amt(fx.s, 20));
        shock(fx, u, 'health', 0.02);
      } else if (choice === 'sue') {
        add(fx, 'charge', amt(fx.s, 8));
        shock(fx, u, 'pipeline', -0.06);
        later(fx, 'suitResult', 3, 0.5, { unitId: u, rivalId: c.rivalId });
      } else {
        shock(fx, u, 'pipeline', -0.15);
        shock(fx, u, 'trend', -0.004);
        shock(fx, u, 'health', -0.02);
      }
    },
  },

  distributorMerger: {
    group: 'event',
    category: 'customers',
    weight: () => 0.5,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Distributors merge',
        subtitle: `Your biggest one is joining ${rivalName(s, c)}’s.`,
        headline: `Your largest ${unitShort(c.unitId).toLowerCase()} distributor merges with ${rivalName(s, c)}’s`,
        body: `The combined distributor will favor whoever gives it better terms, and it already carries ${rivalName(s, c)}. About 2% of ${unitName(c.unitId)} volume is at risk.`,
        question: 'Your move',
        options: [
          opt('direct', 'Go direct', 'Build a direct sales channel', `${money(amt(s, 30))} now. Most of the volume comes back, and more, in about three quarters.`),
          opt('concede', 'Better terms', 'Give the distributor better terms', 'Keeps the volume for about 0.4 pt of unit margin.'),
        ],
        pass: ['Wait and see', 'Distributor volume at risk'],
        voices: [
          ['cmo', 'Going direct is how we should have run this business anyway.'],
          ['cfo', 'Direct sales is a cost center for a year before it pays. Know what you’re signing up for.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'direct') {
        add(fx, 'opex', amt(fx.s, 30));
        shock(fx, u, 'volume', -0.015);
        later(fx, 'directPays', 3, 0.75, { unitId: u });
      } else if (choice === 'concede') shock(fx, u, 'margin', -0.004);
      else {
        shock(fx, u, 'volume', -0.02);
        toRival(fx, c.rivalId, u, 0.02 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  capacityCrunch: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.3 + ((s.records.at(-1)?.bookToBill ?? 1) > 1.01 ? 1.5 : 0) + (s.state.regime === 'expansion' || s.state.regime === 'recovery' ? 0.5 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `Orders outrun ${unitShort(c.unitId)} capacity`,
        subtitle: 'Lead times have doubled to eight weeks.',
        headline: `${unitName(c.unitId)} is sold out`,
        body: `Plants are at 97% utilization and customers are waiting. What you can’t ship, ${rivalName(s, c)} will. A new line takes about three quarters to build.`,
        question: 'How to meet demand',
        options: [
          opt('overtime', 'Overtime', 'Run weekend overtime', `${money(amt(s, 20))} a quarter in overtime. Ships about 1.5% more right away.`),
          opt('expand', 'New line', 'Build a new line', `${money(amt(s, 150))} of capex now. About 3% more volume once it runs.`),
        ],
        pass: ['Ration orders', 'Orders rationed'],
        voices: [
          ['coo', 'Overtime works for a quarter or two. After that people burn out and quality slips.'],
          ['cfo', 'A new line is a bet that demand lasts. If the cycle turns, it sits idle.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'overtime') {
        add(fx, 'opex', amt(fx.s, 20));
        shock(fx, u, 'volume', 0.015);
        shock(fx, u, 'health', -0.01);
      } else if (choice === 'expand') {
        add(fx, 'capex', amt(fx.s, 150));
        later(fx, 'lineOnline', 3, 1, { unitId: u });
      } else {
        shock(fx, u, 'shareLoss', 0.01);
        toRival(fx, c.rivalId, u, 0.01 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  energySpike: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.4 + (s.state.regime === 'late' ? 0.6 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng, 'electronics'),
    view: (s) =>
      view({
        title: 'Natural gas prices double',
        subtitle: 'Electronics runs gas-fired kilns.',
        headline: 'Natural gas prices double after a cold snap',
        body: `Energy is a fifth of Transportation & Electronics’ cost. At today’s prices it costs about a point of the unit’s gross margin. Futures say prices ease within a year, but futures have been wrong before.`,
        question: 'How to handle it',
        options: [
          opt('surcharge', 'Surcharge 2%', 'Add an energy surcharge', 'Protects margin. Some customers will shop around.'),
          opt('hedge', 'Hedge', 'Lock in a year of gas', `${money(amt(s, 15))} in premiums. Caps the hit at about 0.3 pt for a year.`),
        ],
        pass: ['Absorb it', 'Energy costs absorbed'],
        voices: [
          ['cfo', 'Hedging after a spike is buying insurance after the fire. It still beats no insurance.'],
          ['cmo', 'Energy surcharges are standard. Customers saw the same headlines we did.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'surcharge') price(fx, u, 0.02);
      else if (choice === 'hedge') {
        add(fx, 'opex', amt(fx.s, 15));
        shock(fx, u, 'margin', -0.003);
        later(fx, 'costsEase', 3, 1, { unitId: u, data: 0.003 });
      } else {
        shock(fx, u, 'margin', -0.01);
        later(fx, 'costsEase', 2, 0.75, { unitId: u, data: 0.007 });
      }
    },
  },

  esgPush: {
    group: 'event',
    category: 'legal',
    weight: () => 0.4,
    view: (s) =>
      view({
        title: 'Holders want a climate plan',
        subtitle: 'Three top-10 holders co-signed a letter.',
        headline: 'Big holders ask for a decarbonization plan',
        body: `The letter asks for emissions targets and capex to back them. A credible plan costs about ${money(amt(s, 80))} up front. Declining risks a shareholder proposal at the annual meeting.`,
        question: 'Your answer',
        options: [
          opt('commit', 'Commit', 'Commit capex and targets', `${money(amt(s, 80))} of capex. The holders’ support shows up within a year.`),
          opt('report', 'Report', 'Improve disclosure only', `${money(amt(s, 5))}. Buys time with most of them.`),
        ],
        pass: ['Decline', 'Request declined'],
        voices: [
          ['chair', 'These three funds own 14% of us. I’d rather shape this than fight it.'],
          ['cfo', 'The capex has a payback, mostly in energy savings. Not a fast one.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'commit') {
        add(fx, 'capex', amt(fx.s, 80));
        add(fx, 'sentiment', 0.02);
        later(fx, 'esgDelivers', 4, 1);
      } else if (choice === 'report') {
        add(fx, 'opex', amt(fx.s, 5));
        add(fx, 'sentiment', 0.005);
      } else add(fx, 'sentiment', -0.025);
    },
  },

  customerBankruptcy: {
    group: 'event',
    category: 'customers',
    weight: (s) => 0.25 + (s.state.regime === 'recession' ? 1.2 : s.state.regime === 'late' ? 0.4 : 0),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.data = Math.floor(rng.next() * CUSTOMERS.length);
    },
    view: (s, c) =>
      view({
        title: `${customer(c)} files Chapter 11`,
        subtitle: `They owe you ${money(amt(s, 30))}.`,
        headline: `${customer(c)} files for bankruptcy`,
        body: `${customer(c)} buys about 2% of ${unitName(c.unitId)}’s volume and owes you ${money(amt(s, 30))}. You can write that off now, or keep shipping on secured terms and hope they come out the other side.`,
        question: 'What to do',
        options: [
          opt('ship', 'Keep shipping', 'Keep shipping, secured', `Keeps the volume. If they liquidate, you lose ${money(amt(s, 30))} more.`),
          opt('writeoff', 'Write off', 'Write off and move on', `${money(amt(s, 30))} charge now. The volume shrinks by half as they restructure.`),
        ],
        pass: ['Stop shipping', 'Shipments stopped'],
        voices: [
          ['cfo', 'Secured terms protect new shipments, not what they already owe us.'],
          ['cmo', 'If they survive, they’ll remember who kept shipping. So will their competitors.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'ship') {
        add(fx, 'charge', amt(fx.s, 10));
        later(fx, 'bankruptcyLoss', 2, 0.3, { unitId: u });
      } else if (choice === 'writeoff') {
        add(fx, 'charge', amt(fx.s, 30));
        shock(fx, u, 'volume', -0.01);
      } else {
        add(fx, 'charge', amt(fx.s, 30));
        shock(fx, u, 'volume', -0.02);
      }
    },
  },

  investorDay: {
    group: 'event',
    category: 'finance',
    weight: (s) => (s.quarter >= 1 && s.quarter % 4 === 1 && !s.pending.some((p) => p.kind === 'promiseDue') ? 2.5 : 0),
    view: (s) => {
      const m = ebitdaMargin(s);
      return view({
        title: 'Investor day: set a target?',
        subtitle: `EBITDA margin is ${(m * 100).toFixed(1)}% today.`,
        context: 'Investor day: a promise the Street will hold you to',
        headline: 'Set a margin target at investor day',
        body: 'Analysts want a number. A target lifts the stock today if they believe it. In four quarters they check, and a missed promise costs more credibility than never making one.',
        question: 'EBITDA margin target, one year out',
        options: [
          opt('bold', '+1.5 pts', `Promise ${((m + 0.015) * 100).toFixed(1)}% margin`, 'A big pop if believed. Needs price, mix or cost cuts to hit.'),
          opt('modest', '+0.5 pt', `Promise ${((m + 0.005) * 100).toFixed(1)}% margin`, 'A small lift. Hittable with steady execution.'),
        ],
        pass: ['No target', 'No target given'],
        voices: [
          ['cfo', 'I can build a plan to plus 50. Plus 150 needs something to go right.'],
          ['chair', 'Give them a number you’d bet your bonus on. Because you are.'],
        ],
      });
    },
    apply: (fx, _c, choice) => {
      const m = ebitdaMargin(fx.s);
      if (choice === 'bold') {
        add(fx, 'sentiment', 0.05);
        later(fx, 'promiseDue', 4, 1, { data: m + 0.015 });
      } else if (choice === 'modest') {
        add(fx, 'sentiment', 0.02);
        later(fx, 'promiseDue', 4, 1, { data: m + 0.005 });
      } else add(fx, 'sentiment', -0.01);
    },
  },

  // -------------------------------------------------------- good news
  bigContract: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => 0.9 + (s.state.regime === 'expansion' || s.state.regime === 'recovery' ? 0.6 : 0),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.amount = Math.round((0.04 * ua(s, c.unitId)) / 5) * 5;
    },
    view: (s, c) =>
      view({
        title: 'A big contract is up for bid',
        subtitle: `${money(c.amount ?? 0)} a year for five years.`,
        headline: `Bid for a ${money(c.amount ?? 0)}-a-year ${unitShort(c.unitId).toLowerCase()} contract`,
        body: `A large OEM is consolidating suppliers. It is down to you and ${rivalName(s, c)}. A sharp price wins it for sure but sets a low price for five years.`,
        question: 'Your bid',
        options: [
          opt('sharp', 'Bid sharp', 'Bid sharp and win it', 'Win for sure. The volume comes at about 0.4 pt lower unit margin.'),
          opt('standard', 'Bid normal', 'Bid at normal margins', `A fair fight with ${rivalName(s, c)}. You hear next quarter.`),
        ],
        pass: ['Sit it out', 'Contract left to rivals'],
        voices: [
          ['cmo', 'This is a five-year anchor customer. I’d rather win it thin than lose it fat.'],
          ['cfo', 'Five years at a bad price is a long time. Bid what it’s worth.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      const share = (c.amount ?? 0) / Math.max(1, ua(fx.s, u));
      if (choice === 'sharp') {
        shock(fx, u, 'volume', share);
        shock(fx, u, 'margin', -0.004);
        toRival(fx, c.rivalId, u, 0, 'lostBusiness');
      } else if (choice === 'standard') later(fx, 'contractVerdict', 1, 0.5, { unitId: u, rivalId: c.rivalId, data: c.amount });
      else toRival(fx, c.rivalId, u, c.amount ?? 0, 'wonBusiness');
    },
  },

  rivalStumbles: {
    group: 'event',
    category: 'competitors',
    weight: (s) => (s.rivals.some((r) => (r.last?.events.length ?? 0) > 0) ? 6 : 0.25),
    setup: (s, c, rng) => {
      const hit = s.rivals.find((r) => (r.last?.events.length ?? 0) > 0);
      const r = hit ?? s.rivals[Math.floor(rng.next() * s.rivals.length)]!;
      c.rivalId = r.id;
      c.unitId = Object.entries(rivalSpec(r.id).revenue).sort((a, b) => b[1] - a[1])[0]![0];
      c.data = hit?.last?.events[0] === 'litigation' ? 1 : hit?.last?.events[0] === 'programFailure' ? 2 : 0;
    },
    view: (s, c) => {
      const what = ['a product recall', 'a big lawsuit', 'a failed product launch'][Math.floor(c.data ?? 0)] ?? 'a product recall';
      return view({
        title: `${rivalName(s, c)} stumbles`,
        subtitle: `${what[0]!.toUpperCase()}${what.slice(1)} has their customers worried.`,
        headline: `${rivalSpec(c.rivalId!).name} is reeling from ${what}`,
        body: `${rivalName(s, c)}’s ${unitShort(c.unitId).toLowerCase()} customers are asking for second sources, and its engineers are taking calls. A window like this closes within a quarter or two.`,
        question: 'Take advantage?',
        options: [
          opt('blitz', 'Sales blitz', 'Go after their customers', `${money(amt(s, 25))} in sales push. Wins about 2.5% more ${unitShort(c.unitId).toLowerCase()} volume.`),
          opt('hire', 'Hire talent', 'Hire their best engineers', `${money(amt(s, 12))} in sign-on costs. Strengthens your pipeline.`),
        ],
        pass: ['Stay out', 'Left the window alone'],
        voices: [
          ['cmo', 'Three of their top accounts called us this week. They called us.'],
          ['cto', 'Their materials science team is the best in the industry. Some of them would come.'],
        ],
      });
    },
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'blitz') {
        add(fx, 'opex', amt(fx.s, 25));
        shock(fx, u, 'volume', 0.025);
        toRival(fx, c.rivalId, u, -0.025 * ua(fx.s, u), 'lostBusiness');
      } else if (choice === 'hire') {
        add(fx, 'opex', amt(fx.s, 12));
        shock(fx, u, 'pipeline', 0.12);
        shock(fx, u, 'trend', 0.004);
      }
    },
  },

  acquisitionTarget: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => (s.quarter >= 1 ? 0.5 + (leverage(s) < 2 ? 0.6 : 0) : 0),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.amount = Math.round((0.06 * ua(s, c.unitId)) / 10) * 10; // target's annual revenue
      c.roll = rng.next();
    },
    view: (s, c) => {
      const rev = c.amount ?? 0;
      return view({
        title: 'A bolt-on is for sale',
        subtitle: `${money(rev)} of revenue. ${rivalName(s, c)} is bidding.`,
        context: 'Deal: borrow to buy',
        headline: `Buy a ${money(rev)}-revenue ${unitShort(c.unitId).toLowerCase()} business`,
        body: `A family-owned maker of specialty ${BOLT_ON[c.unitId ?? ''] ?? 'coatings'} is selling. It earns about 20% EBITDA margins and fits ${unitName(c.unitId)}. ${rivalName(s, c)} has made an offer. You’d fund it with debt.`,
        question: 'Your offer',
        options: [
          opt('full', `Pay ${money(2.4 * rev)}`, `Offer ${money(2.4 * rev)} (12x EBITDA)`, 'Wins it. Adds revenue and leverage now; integration has its own risks.'),
          opt('low', `Bid ${money(1.9 * rev)}`, `Offer ${money(1.9 * rev)} (9.5x EBITDA)`, `Cheaper if it works, but ${rivalName(s, c)} may outbid you. The forecast shows a win.`),
        ],
        pass: ['Pass', `Left to ${rivalName(s, c)}`],
        voices: [
          ['cfo', 'At 12 times we pay for all the synergies up front. At 9.5 we keep them.'],
          ['coo', 'They make what we make, better. If they go to a rival, we’ll be competing with them for years.'],
        ],
      });
    },
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      const rev = c.amount ?? 0;
      const win = choice === 'full' || (choice === 'low' && (fx.preview || (c.roll ?? 1) < 0.45));
      if (win) {
        const priceTag = (choice === 'full' ? 2.4 : 1.9) * rev;
        fx.d.extras = { ...(fx.d.extras ?? {}), acquisition: { unitId: u, price: priceTag, annualRevenue: rev } };
        fx.d.debtChange += priceTag;
        add(fx, 'opex', amt(fx.s, 8));
        toRival(fx, c.rivalId, u, 0, 'lostBusiness');
        later(fx, 'integration', 2, 0.35, { unitId: u });
      } else {
        fx.rivals.push({ rivalId: c.rivalId!, unitId: u, acquisition: { price: 2.1 * rev, annualRevenue: rev }, move: 'acquired' });
        if (choice === 'low') flag(fx, 'lostDeal', fx.s.quarter);
      }
    },
  },

  stimulus: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => (s.state.regime === 'recession' || s.state.regime === 'recovery' ? 0.8 : 0.1),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Infrastructure bill passes',
        subtitle: 'Orders for bridges and grid work are coming.',
        headline: 'Congress passes an infrastructure bill',
        body: `The bill funds bridges, grid upgrades and water systems over five years. ${unitName(c.unitId)} sells into all three. Orders arrive in about two quarters for whoever is ready.`,
        question: 'How to play it',
        options: [
          opt('gearUp', 'Gear up', 'Add capacity and sales now', `${money(amt(s, 60))} of capex and ${money(amt(s, 15))} in sales. About 3% more unit volume in two quarters.`),
          opt('bid', 'Chase gov’t', 'Bid for government work directly', `${money(amt(s, 25))} in bid costs. Bigger wins if it lands.`),
        ],
        pass: ['Wait', 'Waiting for orders to show'],
        voices: [
          ['cmo', 'The first suppliers qualified get the multi-year frameworks. After that it’s crumbs.'],
          ['cfo', 'Government work pays slowly and audits everything. Price that in.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'gearUp') {
        add(fx, 'capex', amt(fx.s, 60));
        add(fx, 'opex', amt(fx.s, 15));
        later(fx, 'stimulusOrders', 2, 1, { unitId: u, data: 0.03 });
      } else if (choice === 'bid') {
        add(fx, 'opex', amt(fx.s, 25));
        later(fx, 'stimulusOrders', 2, 0.6, { unitId: u, data: 0.045 });
      } else later(fx, 'stimulusOrders', 2, 1, { unitId: u, data: 0.01 });
    },
  },

  patentSuit: {
    group: 'event',
    category: 'legal',
    weight: () => 0.35,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} copied your patent`,
        subtitle: 'Counsel says the case is strong.',
        headline: `${rivalSpec(c.rivalId!).name} is infringing a ${unitShort(c.unitId).toLowerCase()} patent`,
        body: `${rivalName(s, c)}’s new product uses a process you patented. They’ve offered a license deal now. A trial could pay far more, or nothing, in about a year.`,
        question: 'Settle or fight',
        options: [
          opt('license', 'License', `Take ${rivalName(s, c)}’s license offer`, `${money(amt(s, 35))} up front, booked as a one-off gain.`),
          opt('trial', 'Go to trial', 'Sue for damages', `Fees now. Could win a ${money(amt(s, 110))} award in a year.`),
        ],
        pass: ['Drop it', 'Patent claim dropped'],
        voices: [
          ['gc', 'I’d put us at 55 to 60 percent. Juries are unpredictable on process patents.'],
          ['cfo', 'Take the money. A bird in the hand, and no year of distraction.'],
        ],
      }),
    apply: (fx, c, choice) => {
      if (choice === 'license') add(fx, 'charge', -amt(fx.s, 35));
      else if (choice === 'trial') {
        add(fx, 'charge', amt(fx.s, 10));
        later(fx, 'trialVerdict', 3, 0.55, { unitId: c.unitId, rivalId: c.rivalId });
      }
    },
  },

  commodityDrop: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => 0.4 + (s.state.regime === 'recession' ? 0.7 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Raw material costs fall 8%',
        subtitle: `A windfall for ${unitShort(c.unitId)} margins.`,
        headline: 'Raw material costs drop 8%',
        body: `Lower feedstock prices would add about a point of gross margin at ${unitName(c.unitId)}. Customers read the same commodity reports and will ask for some of it back. ${rivalName(s, c)} may pass it through to win share.`,
        question: 'Who keeps the savings',
        options: [
          opt('share', 'Cut price 2%', 'Pass savings to customers', 'Wins share and goodwill. Margin stays where it was.'),
          opt('split', 'Split it', 'Cut price 1%, keep the rest', 'Half a point of margin and a little share.'),
        ],
        pass: ['Keep it', 'Savings kept as margin'],
        voices: [
          ['cfo', 'Windfalls don’t last. Bank it while it’s here.'],
          ['cmo', 'If we keep it all, a rival will pass it through and take our accounts.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'share') price(fx, u, -0.02);
      else if (choice === 'split') {
        price(fx, u, -0.01);
        shock(fx, u, 'margin', 0.005);
      } else {
        shock(fx, u, 'margin', 0.01);
        later(fx, 'rivalsPassThrough', 1, 0.5, { unitId: u, rivalId: c.rivalId });
      }
    },
  },

  productLaunch: {
    group: 'event',
    category: 'product',
    weight: (s) => 0.5 + (Object.values(s.policy.rd).some((x) => x > 1.1) || Object.values(s.book).some((b) => b.posture === 'invest') ? 1.2 : 0),
    setup: (s, c, rng) => {
      const best = [...s.state.units].sort((a, b) => b.capability / b.quarterlyRevenue - a.capability / a.quarterlyRevenue)[0]!;
      setUnitAndRival(s, c, rng, rng.next() < 0.6 ? 'electronics' : best.id);
    },
    view: (s, c) =>
      view({
        title: 'A new product is ready',
        subtitle: `${unitShort(c.unitId)}’s next generation, three months early.`,
        headline: `Launch ${unitName(c.unitId)}’s next-generation line`,
        body: `${possessive(nameIn(s, 'cto'))} team says the product works. Field trials are 80% done. Launching now beats rivals to market. Another quarter of testing makes a hit more likely.`,
        question: 'When to launch',
        options: [
          opt('launch', 'Launch now', 'Launch this quarter', `${money(amt(s, 30))} launch cost. Could add 3.5% more unit volume in two quarters.`),
          opt('refine', 'Refine it', 'Finish trials, launch later', `${money(amt(s, 10))} now. Likely a slightly bigger hit, a quarter later.`),
        ],
        pass: ['Shelve it', 'Launch shelved'],
        voices: [
          ['cto', 'Every quarter we wait, Ostrander’s lab gets closer. But I’d sleep better with full trials.'],
          ['cmo', 'Customers have seen the samples. They want it now.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'launch') {
        add(fx, 'opex', amt(fx.s, 30));
        later(fx, 'launchResult', 2, 0.65, { unitId: u, data: 0.035 });
      } else if (choice === 'refine') {
        add(fx, 'opex', amt(fx.s, 10));
        later(fx, 'launchResult', 3, 0.9, { unitId: u, data: 0.04 });
      } else shock(fx, u, 'pipeline', -0.1);
    },
  },
};

export function ebitdaMargin(s: Session): number {
  const t = s.state.trailing.slice(-4);
  const rev = t.reduce((a, x) => a + x.revenue, 0);
  return rev > 0 ? t.reduce((a, x) => a + x.adjEbitda, 0) / rev : 0;
}
