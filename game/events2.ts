/**
 * The second half of the situational deck (core pass 2): customers, supply chain, people,
 * product, competitors, regulatory, finance and good news. Same rules as events.ts: each card has
 * two or three real choices plus a default, and many choices come back later as headlines.
 */
import { coarse } from './size';
import { coreUnits } from '../engine/portfolio';
import { add, flag, later, price, shock, toRival, type Fx } from './fx';
import { an, money } from './format';
import { nameIn, possessive } from './execs';
import { SUPPLIER_LOAD } from './integration';
import { peerTsr, rivalSpec } from './rivals';
import type { Session } from './session';
import {
  CUSTOMERS,
  amt,
  customer,
  late,
  leverage,
  opt,
  rivalName,
  setUnitAndRival,
  ua,
  unitHealth,
  unitName,
  unitShort,
  view,
  type EventDef,
} from './events';
import type { ConsequenceDef } from './consequences';
import type { Note } from './fx';

const share = (fx: Fx, unitId: string, revenue: number) => revenue / Math.max(1, ua(fx.s, unitId));

export const MORE_EVENTS: Record<string, EventDef> = {
  // -------------------------------------------------------- customers
  paymentTerms: {
    group: 'event',
    category: 'customers',
    weight: (s) => 0.6 + (late(s) ? 0.8 : 0),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.data = Math.floor(rng.next() * CUSTOMERS.length);
      c.amount = coarse(0.04 * ua(s, c.unitId), s.state, false);
    },
    view: (s, c) =>
      view({
        title: `${customer(c)} wants 120-day terms`,
        subtitle: 'Their CFO is squeezing every supplier.',
        headline: `${customer(c)} pushes payment terms to 120 days`,
        body: `${customer(c)} buys about ${money(c.amount ?? 0)} a year from ${unitName(c.unitId)}. Their new CFO has written to every supplier: 120-day terms, or they re-bid the business. ${rivalName(s, c)} has already said yes.`,
        question: 'Your answer',
        options: [
          opt('accept', 'Accept', 'Accept 120-day terms', `Keeps the business. Carrying the receivable costs about 0.15 pt of unit margin.`),
          opt('counter', 'Discount', 'Offer 2% off for 60 days', 'Keeps most of it. A small, lasting hit to unit margin.'),
        ],
        pass: ['Refuse', `${customer(c)} re-bids part of its business`],
        voices: [
          ['cfo', 'Their extra days come straight out of our cash flow. If we give them, I want something back.'],
          ['cmo', 'They don’t care about the terms. They care that someone said yes.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'accept') shock(fx, u, 'margin', -0.0015);
      else if (choice === 'counter') shock(fx, u, 'margin', -0.0025);
      else {
        const lost = 0.4 * (c.amount ?? 0);
        shock(fx, u, 'volume', -share(fx, u, lost));
        toRival(fx, c.rivalId, u, lost, 'wonBusiness');
      }
    },
  },

  privateLabel: {
    group: 'event',
    category: 'customers',
    weight: (s) => 0.5 + (s.state.regime === 'recession' ? 0.6 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A distributor wants private label',
        subtitle: `Big volume, thin margin, your name off the box.`,
        headline: `Your largest ${unitShort(c.unitId).toLowerCase()} distributor wants a private-label line`,
        body: `They’d take about 3% more ${unitName(c.unitId)} volume, sold under their brand at a lower price. Private label fills plants, but end customers who switch to it stop paying for your brand.`,
        question: 'What to offer',
        options: [
          opt('accept', 'Make it', 'Make their private label', '+3% unit volume now. About 0.5 pt of unit margin, and a slower-growing brand.'),
          opt('cobrand', 'Co-brand', 'Offer a co-branded line', `${money(amt(s, 10))} to set up. They may take it within two quarters.`),
        ],
        pass: ['Decline', `Private label left to ${rivalName(s, c)}`],
        voices: [
          ['cmo', 'If we don’t make it, someone else will, and they’ll sell it next to ours.'],
          ['cfo', 'Volume at that price fills the plant and empties the margin.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'accept') {
        shock(fx, u, 'volume', 0.03);
        shock(fx, u, 'margin', -0.005);
        shock(fx, u, 'trend', -0.002);
      } else if (choice === 'cobrand') {
        add(fx, 'opex', amt(fx.s, 10));
        later(fx, 'cobrandVerdict', 2, 0.45, { unitId: u });
      } else {
        shock(fx, u, 'shareLoss', 0.005);
        toRival(fx, c.rivalId, u, 0.01 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  customerAudit: {
    group: 'event',
    category: 'customers',
    weight: (s) => 0.4 + 1.5 * (1 - Math.min(...coreUnits(s.state).map((u) => u.health))),
    setup: (s, c, rng) => {
      setUnitAndRival(s, c, rng);
      c.data = Math.floor(rng.next() * CUSTOMERS.length);
    },
    view: (s, c) =>
      view({
        title: `${customer(c)} audit finds gaps`,
        subtitle: 'They want a corrective plan in 30 days.',
        headline: `${customer(c)} flags your ${unitShort(c.unitId).toLowerCase()} plants in a supplier audit`,
        body: `The audit found weak traceability and late corrective actions at ${unitName(c.unitId)}.${unitHealth(s, c.unitId) < 0.85 ? ' The plants have been short-staffed since the last cuts.' : ''} They are moving some orders to a second source while you respond.`,
        question: 'How to respond',
        options: [
          opt('fix', 'Fix it now', 'Fund a full quality fix', `${money(amt(s, 40))}. The orders come back and the plant gets better.`),
          opt('plan', 'Plan on paper', 'Send a corrective plan', 'Cheap. They may still move more orders in two quarters.'),
        ],
        pass: ['Let it go', `${customer(c)} moves some orders`],
        voices: [
          ['coo', 'They’re right about traceability. We’ve been putting it off.'],
          ['cfo', 'A plan buys time. The fix is a real cheque.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'fix') {
        add(fx, 'opex', amt(fx.s, 40));
        shock(fx, u, 'health', 0.01);
      } else if (choice === 'plan') later(fx, 'auditFollowup', 2, 0.35, { unitId: u, rivalId: c.rivalId });
      else {
        shock(fx, u, 'volume', -0.012);
        toRival(fx, c.rivalId, u, 0.012 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  // -------------------------------------------------------- supply chain
  logistics: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.6 + (s.state.regime === 'expansion' ? 0.4 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'West Coast ports are shut',
        subtitle: `${unitShort(c.unitId)} raw materials are stuck offshore.`,
        headline: 'A port strike strands your inbound containers',
        body: `About three weeks of ${unitName(c.unitId)} raw materials sit on ships outside two ports. Plants will run dry within a month.`,
        question: 'How to keep the plants running',
        options: [
          opt('air', 'Airfreight', 'Airfreight the critical materials', `${money(amt(s, 25))}. No lost shipments.`),
          opt('reroute', 'Reroute', 'Reroute through the Gulf', `${money(amt(s, 8))}. Some orders slip a quarter.`),
        ],
        pass: ['Wait it out', 'Waiting out the port strike'],
        voices: [
          ['coo', 'Airfreight is painful but our customers never see it.'],
          ['cfo', 'The strike might settle in two weeks. Then we’ve flown resin for nothing.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'air') add(fx, 'opex', amt(fx.s, 25));
      else if (choice === 'reroute') {
        add(fx, 'opex', amt(fx.s, 8));
        shock(fx, u, 'tempVolume', 0.02);
      } else shock(fx, u, 'tempVolume', 0.05);
    },
  },

  supplierDistress: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.4 + (s.state.regime === 'recession' ? 0.9 : late(s) ? 0.3 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A key supplier is going under',
        subtitle: `${rivalName(s, c)} is circling it too.`,
        context: 'Deal: buy, lend or find another source',
        headline: `The sole source of ${an(unitShort(c.unitId))} ${unitShort(c.unitId).toLowerCase()} additive is near bankruptcy`,
        body: `The supplier makes an additive in a third of ${unitName(c.unitId)}’s products. Its bank has pulled the credit line. You could buy it for about ${money(amt(s, 90))}, keep it alive with a loan, or qualify someone else.`,
        question: 'What to do',
        options: [
          opt('buy', 'Buy it', `Buy it for ${money(amt(s, 90))}`, 'Debt-funded. Secures supply and takes their margin in-house.'),
          opt('lend', 'Lend to it', 'Lend it working capital', `${money(amt(s, 15))} at risk. It may fail anyway.`),
        ],
        pass: ['Requalify', 'Supply requalified elsewhere'],
        voices: [
          ['coo', 'If they go dark we lose shipments for a quarter while we requalify.'],
          ['cfo', 'Buying a supplier is a deal like any other. I want to see the books.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'buy') {
        add(fx, 'capex', amt(fx.s, 90));
        fx.d.debtChange += amt(fx.s, 90);
        fx.deals.push({ quarter: fx.s.quarter, unitId: u, price: amt(fx.s, 90), revenue: 0, load: SUPPLIER_LOAD });
        shock(fx, u, 'margin', 0.002);
        toRival(fx, c.rivalId, u, 0, 'lostBusiness');
      } else if (choice === 'lend') {
        add(fx, 'opex', 0.3 * amt(fx.s, 15));
        later(fx, 'supplierFails', 2, 0.4, { unitId: u });
      } else {
        shock(fx, u, 'tempVolume', 0.035);
        shock(fx, u, 'margin', -0.004);
        later(fx, 'costsEase', 3, 0.6, { unitId: u, data: 0.003 });
      }
    },
  },

  // -------------------------------------------------------- people
  safetyIncident: {
    group: 'event',
    category: 'people',
    weight: (s) => 0.3 + 2 * (1 - Math.min(...coreUnits(s.state).map((u) => u.health))),
    setup: (s, c, rng) => {
      const worst = [...coreUnits(s.state)].sort((a, b) => a.health - b.health)[0]!;
      setUnitAndRival(s, c, rng, rng.next() < 0.6 ? worst.id : undefined);
    },
    view: (s, c) =>
      view({
        title: `Serious injury at ${unitShort(c.unitId)}`,
        subtitle: 'An operator was hurt on a mixing line.',
        headline: `A worker is seriously injured at ${an(unitName(c.unitId))} ${unitName(c.unitId)} plant`,
        body: `A guard was bypassed to keep a line running.${unitHealth(s, c.unitId) < 0.85 ? ' Overtime has been high since the last round of cuts.' : ''} The regulator will ask what you did about it.`,
        question: 'What to do',
        options: [
          opt('standDown', 'Stand down', 'Stop every line for a safety review', 'Loses about 2.5% of the quarter’s volume. Morale and credibility go up.'),
          opt('investigate', 'Investigate', 'Investigate this line only', `${money(amt(s, 5))}. The regulator may find more.`),
        ],
        pass: ['Carry on', 'Lines kept running'],
        voices: [
          ['chro', 'People are watching what we do this week more than anything we say.'],
          ['coo', 'A full stand-down costs a week of output across the network.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'standDown') {
        shock(fx, u, 'tempVolume', 0.025);
        shock(fx, u, 'health', 0.02);
        add(fx, 'credibility', 0.02);
      } else if (choice === 'investigate') {
        add(fx, 'opex', amt(fx.s, 5));
        later(fx, 'safetyRegulator', 2, 0.35, { unitId: u });
      } else {
        shock(fx, u, 'health', -0.025);
        later(fx, 'safetyRegulator', 2, 0.55, { unitId: u });
      }
    },
  },

  engagement: {
    group: 'event',
    category: 'people',
    weight: (s) => 0.3 + 3 * Math.max(0, 0.92 - Math.min(...coreUnits(s.state).map((u) => u.health))),
    view: (s) =>
      view({
        title: 'Engagement survey: down 11 points',
        subtitle: 'Managers are the top complaint.',
        headline: 'Employee engagement falls to a five-year low',
        body: `${possessive(nameIn(s, 'chro'))} survey shows engagement down sharply, worst in operations. Exit interviews name workload and first-line managers. Attrition follows a survey like this within two quarters.`,
        question: 'How to respond',
        options: [
          opt('managers', 'Fix managers', 'Fund a manager-training program', `${money(amt(s, 30))}. Morale recovers over the year.`),
          opt('raise', 'Raise pay', 'Give operations a 4% raise', 'Fast. Costs about 0.2 pt of margin in every unit for good.'),
        ],
        pass: ['Note it', 'Survey noted'],
        voices: [
          ['chro', 'Pay stops people leaving this quarter. Better managers stop them wanting to.'],
          ['cfo', 'Training shows up in the P&L once. A 4% raise shows up every quarter after.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      for (const u of fx.s.state.units) {
        if (choice === 'managers') shock(fx, u.id, 'health', 0.015);
        else if (choice === 'raise') {
          shock(fx, u.id, 'margin', -0.002);
          shock(fx, u.id, 'health', 0.035);
        } else shock(fx, u.id, 'health', -0.01);
      }
      if (choice === 'managers') add(fx, 'opex', amt(fx.s, 30));
    },
  },

  chiefChemist: {
    group: 'event',
    category: 'people',
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng, (s.state.units[rng.next() < 0.6 ? 1 : 0] ?? s.state.units[0]!).id),
    view: (s, c) =>
      view({
        title: 'Your chief chemist is retiring',
        subtitle: `${unitShort(c.unitId)} loses 30 years of know-how.`,
        headline: `${unitName(c.unitId)}’s chief chemist gives six months’ notice`,
        body: `She holds most of the formulation knowledge behind ${unitName(c.unitId)}’s best sellers, and ${rivalName(s, c)} has already called her about consulting.`,
        question: 'What to do',
        options: [
          opt('retain', 'Keep her', 'Offer two more years and a consulting deal', `${money(amt(s, 6))}. The pipeline keeps its pace.`),
          opt('successor', 'Successor', 'Promote her deputy now', 'Cheap. The pipeline slows a little while he learns.'),
        ],
        pass: ['Let her go', 'Chief chemist retired'],
        voices: [
          ['cto', 'Half of what she knows isn’t written down anywhere.'],
          ['chro', 'Her deputy is good. He needs the job, not another two years of waiting.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'retain') add(fx, 'opex', amt(fx.s, 6));
      else if (choice === 'successor') shock(fx, u, 'pipeline', -0.03);
      else {
        shock(fx, u, 'pipeline', -0.08);
        shock(fx, u, 'trend', -0.002);
      }
    },
  },

  // -------------------------------------------------------- product and R&D
  patentExpiry: {
    group: 'event',
    category: 'product',
    weight: (s) => (s.quarter >= 3 ? 0.5 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A key patent expires',
        subtitle: `Copies of ${an(unitShort(c.unitId))} ${unitShort(c.unitId)} best seller are coming.`,
        headline: `The patent on ${unitName(c.unitId)}’s top formulation runs out next quarter`,
        body: `Two low-cost makers have filed to sell copies. Copies usually take a quarter of the volume within a year unless you move first.`,
        question: 'How to defend it',
        options: [
          opt('price', 'Cut price', 'Cut price 1.5% before they launch', 'Keeps the volume. Margin goes with the price.'),
          opt('nextGen', 'Next gen', 'Rush the next generation', `${money(amt(s, 40))}. The copies still take some volume, and it may win it back in three quarters.`),
        ],
        pass: ['Let it go', 'Copies allowed in'],
        voices: [
          ['cto', 'The next generation is 80% done. Give me the budget and we change the race.'],
          ['cmo', 'Customers will try the copies. Price is the only thing that stops that.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'price') price(fx, u, -0.015);
      else if (choice === 'nextGen') {
        add(fx, 'opex', amt(fx.s, 40));
        shock(fx, u, 'shareLoss', 0.02);
        shock(fx, u, 'margin', -0.002);
        later(fx, 'launchResult', 3, 0.6, { unitId: u, data: 0.02 });
      } else {
        shock(fx, u, 'shareLoss', 0.02);
        shock(fx, u, 'margin', -0.002);
      }
    },
  },

  greenLine: {
    group: 'event',
    category: 'product',
    weight: () => 0.5,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A bio-based line is ready',
        subtitle: 'Customers ask for it. Will they pay for it?',
        headline: `Launch a bio-based ${unitShort(c.unitId).toLowerCase()} line`,
        body: `The lab has a plant-based version of three ${unitName(c.unitId)} products. Two big customers say they want it; neither has said what they’d pay. ${rivalName(s, c)} is a year behind.`,
        question: 'How far to go',
        options: [
          opt('launch', 'Launch', 'Launch the full line', `${money(amt(s, 35))}. Could add 2% more unit volume in three quarters.`),
          opt('pilot', 'Pilot', 'Pilot with two customers', `${money(amt(s, 8))}. A good story for the Street and a little volume.`),
        ],
        pass: ['Shelve it', 'Bio-based line shelved'],
        voices: [
          ['cto', 'We are a year ahead. That lead doesn’t keep.'],
          ['cfo', '“Customers want it” isn’t a price. Pilot it and find out.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'launch') {
        add(fx, 'opex', amt(fx.s, 35));
        later(fx, 'greenDemand', 3, 0.5, { unitId: u });
      } else if (choice === 'pilot') {
        add(fx, 'opex', amt(fx.s, 8));
        shock(fx, u, 'volume', 0.003);
      }
    },
  },

  techLicense: {
    group: 'event',
    category: 'product',
    weight: () => 0.45,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A startup offers its technology',
        subtitle: `${rivalName(s, c)} is in talks too.`,
        headline: `License a startup’s curing technology for ${unitShort(c.unitId)}`,
        body: `A university spin-out has a curing process that cuts cycle times by a third. They’ll license it exclusively to one buyer, or to anyone who pays.`,
        question: 'Your offer',
        options: [
          opt('exclusive', 'Exclusive', 'Buy an exclusive license', `${money(amt(s, 45))}. A real pipeline boost, and rivals can’t have it.`),
          opt('shared', 'Non-exclusive', 'Take a non-exclusive license', `${money(amt(s, 10))}. You get it; so may ${rivalName(s, c)}.`),
        ],
        pass: ['Pass', `Left to ${rivalName(s, c)}`],
        voices: [
          ['cto', 'This is the kind of thing that shows up in our pipeline for five years.'],
          ['cfo', 'Exclusive is a lot for a process nobody has run at scale.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'exclusive') {
        add(fx, 'opex', amt(fx.s, 45));
        shock(fx, u, 'pipeline', 0.15);
        shock(fx, u, 'trend', 0.002);
      } else if (choice === 'shared') {
        add(fx, 'opex', amt(fx.s, 10));
        shock(fx, u, 'pipeline', 0.06);
      } else shock(fx, u, 'shareLoss', 0.005);
    },
  },

  smartService: {
    group: 'event',
    category: 'product',
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'Customers want a monitoring service',
        subtitle: 'Sensors on the dispensers, data in the cloud.',
        headline: `Sell ${unitShort(c.unitId).toLowerCase()} as a monitored service`,
        body: `Key accounts want sensors that track usage and reorder automatically. It locks customers in, but it is software, and you’ve never sold software.`,
        question: 'How to do it',
        options: [
          opt('build', 'Build it', 'Build it in-house', `${money(amt(s, 30))}. Could add 1.5% volume and a bit of margin in three quarters.`),
          opt('partner', 'Partner', 'Partner with a software firm', 'No upfront cost. Small volume gain now, and the partner takes a cut.'),
        ],
        pass: ['Not now', 'Monitoring service deferred'],
        voices: [
          ['cto', 'If we own the data, we own the reorder.'],
          ['cfo', 'Every industrial company thinks it can become a software company.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'build') {
        add(fx, 'opex', amt(fx.s, 30));
        later(fx, 'serviceRevenue', 3, 0.5, { unitId: u });
      } else if (choice === 'partner') {
        shock(fx, u, 'volume', 0.006);
        shock(fx, u, 'margin', -0.001);
      }
    },
  },

  // -------------------------------------------------------- competitors
  rivalLaunch: {
    group: 'event',
    category: 'competitors',
    // Before rivals had CEOs. Now launches and deals are planned (rivalcards.ts).
    weight: (s) => (s.rivalry ? 0 : 0.6),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} launches a better product`,
        subtitle: `It outperforms your ${unitShort(c.unitId).toLowerCase()} flagship in tests.`,
        headline: `${rivalSpec(c.rivalId!).name} launches a rival to ${unitName(c.unitId)}’s flagship`,
        body: `Independent tests put it ahead on strength and cure time. Distributors are asking for samples. Customers who switch rarely come back.`,
        question: 'How to answer',
        options: [
          opt('follow', 'Fast-follow', 'Fund a fast-follow program', `${money(amt(s, 20))}. Could win back most of the share within two quarters.`),
          opt('discount', 'Discount', 'Cut the flagship’s price', 'Holds the customers now. Takes about 1% off the unit’s average price.'),
        ],
        pass: ['Hold course', `${rivalName(s, c)}’s launch unanswered`],
        voices: [
          ['cto', 'Their product is good. Ours can be better in six months.'],
          ['cmo', 'Customers are testing it this quarter. I need something to say now.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'follow') {
        add(fx, 'opex', amt(fx.s, 20));
        shock(fx, u, 'pipeline', 0.05);
        shock(fx, u, 'shareLoss', 0.025);
        later(fx, 'catchUp', 2, 0.7, { unitId: u });
      } else if (choice === 'discount') {
        price(fx, u, -0.01);
        shock(fx, u, 'shareLoss', 0.003);
      } else {
        shock(fx, u, 'shareLoss', 0.025);
        toRival(fx, c.rivalId, u, 0.015 * ua(fx.s, u), 'wonBusiness');
      }
    },
  },

  rivalCapacity: {
    group: 'event',
    category: 'competitors',
    weight: (s) => 0.4 + (s.state.regime === 'late' ? 0.5 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} doubles a plant`,
        subtitle: 'They’ll need to fill it.',
        headline: `${rivalSpec(c.rivalId!).name} adds a big ${unitShort(c.unitId).toLowerCase()} plant`,
        body: `New capacity means price pressure until it fills. Customers already know and will use it in every negotiation.`,
        question: 'How to protect the business',
        options: [
          opt('lock', 'Lock in', 'Sign key accounts to 3-year deals', 'A small price concession now protects the volume.'),
          opt('service', 'Out-serve', 'Compete on service and lead times', `${money(amt(s, 12))}. Holds price; some customers still try them.`),
        ],
        pass: ['Wait', 'New rival capacity absorbed'],
        voices: [
          ['cmo', 'Long-term deals now, before their sales team gets going.'],
          ['cfo', 'A three-year price is a three-year price. Even if the market recovers.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'lock') {
        shock(fx, u, 'margin', -0.004);
        shock(fx, u, 'shareLoss', -0.01);
      } else if (choice === 'service') {
        add(fx, 'opex', amt(fx.s, 12));
        shock(fx, u, 'shareLoss', 0.005);
      } else {
        shock(fx, u, 'margin', -0.002);
        shock(fx, u, 'shareLoss', 0.008);
      }
    },
  },

  newEntrant: {
    group: 'event',
    category: 'competitors',
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A low-cost entrant arrives',
        subtitle: 'Prices 15% under yours at the low end.',
        headline: `An Asian maker enters ${unitShort(c.unitId).toLowerCase()} at the low end`,
        body: `A large Asian producer has opened a US warehouse and is quoting commodity grades 15% below ${unitName(c.unitId)}. It can’t match your specialty grades. Yet.`,
        question: 'How to respond',
        options: [
          opt('fight', 'Fight', 'Match them on the low end', 'Defends the volume. Takes about 1% off the unit’s average price.'),
          opt('premium', 'Go premium', 'Cede the low end, push specialty', 'About 3% of volume walks; unit margin rises 0.4 pt.'),
        ],
        pass: ['Watch', 'Entrant watched'],
        voices: [
          ['cmo', 'Commodity grades fill our plants. Lose them and fixed cost spreads over less.'],
          ['cto', 'Specialty is where we win. Let them have the low end.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'fight') {
        price(fx, u, -0.01);
        shock(fx, u, 'shareLoss', -0.005);
      }
      else if (choice === 'premium') {
        shock(fx, u, 'volume', -0.03);
        shock(fx, u, 'margin', 0.004);
      } else shock(fx, u, 'shareLoss', 0.02);
    },
  },

  priceSignal: {
    group: 'event',
    category: 'competitors',
    weight: (s) => (s.state.regime === 'expansion' || s.state.regime === 'late' ? 0.7 : 0.25),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} raises prices 4%`,
        subtitle: 'Follow, or take share?',
        headline: `${rivalSpec(c.rivalId!).name} announces a 4% ${unitShort(c.unitId).toLowerCase()} price increase`,
        body: `${rivalName(s, c)} raised list prices across the board, effective next month. If you follow, the whole industry earns more. If you hold, their customers will call you.`,
        question: 'Your move',
        options: [
          opt('follow', 'Follow 3%', 'Raise prices 3%', 'Margin up. About 2.5% of volume leaves over time, even though they moved first.'),
          opt('half', 'Follow 1.5%', 'Raise prices 1.5%', 'Some margin, and almost all of your customers stay.'),
        ],
        pass: ['Hold', 'Held price to take share'],
        voices: [
          ['cfo', 'They opened the door. Walk through it.'],
          ['cmo', 'Or hold for a quarter and take their best accounts.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'follow') {
        price(fx, u, 0.03);
        shock(fx, u, 'shareLoss', 0.025);
      } else if (choice === 'half') {
        price(fx, u, 0.015);
        shock(fx, u, 'shareLoss', 0.005);
      } else {
        shock(fx, u, 'shareLoss', -0.025);
        toRival(fx, c.rivalId, u, -0.025 * ua(fx.s, u), 'lostBusiness');
      }
    },
  },

  rivalMerger: {
    group: 'event',
    category: 'competitors',
    weight: (s) => (s.quarter >= 3 && !s.rivalry ? 0.4 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `${rivalName(s, c)} buys a competitor`,
        subtitle: 'A bigger rival, distracted for a year.',
        headline: `${rivalSpec(c.rivalId!).name} merges with a smaller ${unitShort(c.unitId).toLowerCase()} maker`,
        body: `The combined company will be bigger, but the next year is integration: account managers reshuffled, plants consolidated. Their customers and engineers are nervous.`,
        question: 'How to use it',
        options: [
          opt('customers', 'Court customers', 'Go after their nervous customers', `${money(amt(s, 10))}. About 0.6% more unit volume.`),
          opt('talent', 'Hire engineers', 'Hire their best engineers', `${money(amt(s, 6))}. A pipeline boost and fresh blood.`),
        ],
        pass: ['Watch', `${rivalName(s, c)} left to integrate`],
        voices: [
          ['cmo', 'Integration years are when you take accounts.'],
          ['cto', 'Their lab has three people I’d hire tomorrow.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'customers') {
        add(fx, 'opex', amt(fx.s, 10));
        shock(fx, u, 'volume', 0.006);
        toRival(fx, c.rivalId, u, -0.006 * ua(fx.s, u), 'lostBusiness');
      } else if (choice === 'talent') {
        add(fx, 'opex', amt(fx.s, 6));
        shock(fx, u, 'pipeline', 0.06);
        shock(fx, u, 'health', 0.01);
      } else shock(fx, u, 'shareLoss', 0.004);
    },
  },

  // -------------------------------------------------------- regulatory and legal
  exportControls: {
    group: 'event',
    category: 'legal',
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'New export controls',
        subtitle: `${unitShort(c.unitId)} sales to one country now need licenses.`,
        headline: `Export controls cover two of ${unitName(c.unitId)}’s advanced grades`,
        body: `About 1.2% of ${unitName(c.unitId)}’s volume ships to a country now on the control list. Licenses take months and aren’t guaranteed.`,
        question: 'What to do',
        options: [
          opt('license', 'Apply', 'Apply for export licenses', `${money(amt(s, 10))} in legal work. Shipments pause for a quarter.`),
          opt('localize', 'Build locally', 'Make it in-country with a partner', `${money(amt(s, 60))} of capital. Volume comes back in about three quarters.`),
        ],
        pass: ['Write it off', 'Controlled sales written off'],
        voices: [
          ['gc', 'Licenses usually come through. Usually.'],
          ['coo', 'A local partner plant is the only thing the rules can’t touch.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'license') {
        add(fx, 'opex', amt(fx.s, 10));
        shock(fx, u, 'tempVolume', 0.012);
      } else if (choice === 'localize') {
        add(fx, 'capex', amt(fx.s, 60));
        shock(fx, u, 'volume', -0.012);
        later(fx, 'localPlant', 3, 0.85, { unitId: u });
      } else shock(fx, u, 'volume', -0.012);
    },
  },

  taxPlanning: {
    group: 'event',
    category: 'finance',
    weight: (s) => (s.quarter >= 1 && !(s.policy.taxCut && s.quarter < s.policy.taxCut.until) ? 0.6 : 0),
    view: (s) =>
      view({
        title: 'A plan to cut your tax rate',
        subtitle: 'Your auditors say patents could move offshore.',
        headline: 'Your tax advisers propose moving patents offshore',
        body: 'Profits earned on those patents would be taxed at about half your current rate. EPS goes up without selling anything more. The Street can tell the difference, and so can the tax authority.',
        question: 'How far to go',
        options: [
          opt('full', 'Go all in', 'Move the whole portfolio', `${money(amt(s, 20))} in fees. About 3 points off the tax rate for three years. The authority may challenge it.`),
          opt('light', 'Light version', 'Use the credits you already qualify for', `${money(amt(s, 5))} in fees. About 1 point off the tax rate for two years. Nobody will object.`),
        ],
        pass: ['Leave it', 'Tax structure unchanged'],
        voices: [
          ['cfo', 'It’s legal, and it’s worth cents a share every quarter. Just don’t call it growth on the call.'],
          ['gc', 'Three companies did this last year. Two of them are in court.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'full') {
        add(fx, 'opex', amt(fx.s, 20));
        fx.policy.taxCut = { until: fx.s.quarter + 13, rate: 0.03 };
        later(fx, 'taxChallenge', 6, 0.45);
      } else if (choice === 'light') {
        add(fx, 'opex', amt(fx.s, 5));
        fx.policy.taxCut = { until: fx.s.quarter + 9, rate: 0.01 };
      }
    },
  },

  taxAudit: {
    group: 'event',
    category: 'legal',
    weight: (s) => (s.quarter >= 2 ? 0.4 : 0),
    view: (s) =>
      view({
        title: 'Tax authority challenges you',
        subtitle: 'Transfer pricing, five years back.',
        headline: 'A tax audit challenges your transfer pricing',
        body: `The authority says too much profit was booked in low-tax countries. Their opening claim is ${money(amt(s, 90))}. Settlements usually land at a third to a half of the opening claim.`,
        question: 'How to handle it',
        options: [
          opt('settle', 'Settle', `Settle for ${money(amt(s, 40))}`, 'Charge excluded from adjusted EPS. Done.'),
          opt('fight', 'Fight', 'Fight it in court', `${money(amt(s, 8))} in fees. You could lose the full claim in three quarters.`),
        ],
        pass: ['Negotiate', 'Reserving and negotiating'],
        voices: [
          ['gc', 'Our position is defensible. Defensible is not the same as winning.'],
          ['cfo', 'A settlement is a number the Street can see past. A court loss isn’t.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'settle') add(fx, 'charge', amt(fx.s, 40));
      else if (choice === 'fight') {
        add(fx, 'opex', amt(fx.s, 8));
        later(fx, 'taxRuling', 3, 0.4);
      } else {
        add(fx, 'charge', amt(fx.s, 30));
        later(fx, 'taxRuling', 3, 0.2);
      }
    },
  },

  // -------------------------------------------------------- finance and capital
  activist: {
    group: 'event',
    category: 'finance',
    // Campaigns have their own view and effects (campaigncards.ts) and are never drawn. A letter from before them still plays out.
    weight: () => 0,
    view: (s) =>
      view({
        title: 'An activist buys 4% of you',
        subtitle: 'They want a buyback and two board seats.',
        headline: 'Activist fund Corrigan Partners discloses a 4% stake',
        body: `Corrigan says the stock has lagged peers and wants a ${money(amt(s, 400))} buyback, cost cuts and two board seats. Settlements are common; proxy fights are expensive and usually cost seats anyway.`,
        question: 'How to respond',
        options: [
          opt('engage', 'Engage', 'Meet them and adopt parts of the plan', 'Small costs, credibility up. They may push for more later.'),
          opt('buyback', 'Buy back', `Borrow ${money(amt(s, 400))} and buy back`, 'They declare victory. Leverage goes up.'),
        ],
        pass: ['Fight', 'Fighting the activist'],
        voices: [
          ['chair', 'Two seats is survivable. A proxy fight is a year of distraction.'],
          ['cfo', 'A buyback at this price isn’t crazy. Leverage is the question.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'engage') {
        add(fx, 'opex', amt(fx.s, 5));
        add(fx, 'credibility', 0.02);
        later(fx, 'activistReturns', 3, 0.4);
      } else if (choice === 'buyback') {
        const a = amt(fx.s, 400);
        fx.d.debtChange += a;
        fx.d.buyback += a;
      } else {
        add(fx, 'opex', amt(fx.s, 25));
        for (const u of fx.s.state.units) shock(fx, u.id, 'health', -0.01);
      }
    },
  },

  shortReport: {
    group: 'event',
    category: 'finance',
    weight: (s) => (s.quarter >= 2 ? 0.4 + (s.state.street.credibility < 0.45 ? 0.8 : 0) : 0),
    view: (s) =>
      view({
        title: 'A short seller goes after you',
        subtitle: 'A 40-page report says your cash flow is weaker than it looks.',
        headline: 'Short seller Gravelpoint publishes a report on the company',
        body: 'Gravelpoint has bet against the stock and says your distributors are sitting on unsold goods. Most of it is wrong, but holders are calling.',
        question: 'How to answer',
        options: [
          opt('open', 'Open the books', 'Publish distributor inventory and take every question', `${money(amt(s, 10))} of audit and advisers. Credibility goes up.`),
          opt('sue', 'Sue', 'Sue Gravelpoint for defamation', `${money(amt(s, 18))} of legal fees. Some holders like the fight; some wonder what you are hiding.`),
        ],
        pass: ['Ignore it', 'No answer to the short seller'],
        voices: [
          ['cfo', 'The numbers are clean. I’d rather show them than argue about them.'],
          ['gc', 'We could win in court, two years from now. The stock trades tomorrow.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'open') {
        add(fx, 'opex', amt(fx.s, 10));
        add(fx, 'credibility', 0.03);
      } else if (choice === 'sue') {
        add(fx, 'opex', amt(fx.s, 18));
        add(fx, 'credibility', -0.01);
      } else {
        add(fx, 'credibility', -0.02);
      }
    },
  },

  creditWatch: {
    group: 'event',
    category: 'finance',
    weight: (s) => (leverage(s) > 2.4 ? 2.5 : 0),
    view: (s) =>
      view({
        title: 'Rating agency puts you on watch',
        subtitle: `Net debt is ${leverage(s).toFixed(1)}x EBITDA.`,
        headline: 'Your credit rating goes on negative watch',
        body: 'The agency wants a credible plan to get leverage below 2.5x within a year. A downgrade raises borrowing costs and spooks the holders who own you for the dividend.',
        question: 'What to tell them',
        options: [
          opt('dividend', 'Cut dividend', 'Halve the dividend', 'Frees cash fast. The agency is pleased; holders never forgive a cut.'),
          opt('plan', 'Commit to a plan', 'Commit to no buybacks for a year', 'Buyback money repays debt until then. Credibility up.'),
        ],
        pass: ['Shrug', 'Rating watch ignored'],
        voices: [
          ['cfo', 'A downgrade costs us more than the dividend cut would.'],
          ['chair', 'We promised that dividend. Find the cash somewhere else first.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'dividend') {
        fx.policy.dividendCut = 0.5;
        add(fx, 'credibility', 0.03);
      } else if (choice === 'plan') {
        add(fx, 'credibility', 0.03);
        flag(fx, 'deleverUntil', fx.s.quarter + 4);
      } else {
        add(fx, 'credibility', -0.04);
      }
    },
  },

  pension: {
    group: 'event',
    category: 'finance',
    weight: (s) => (s.state.regime === 'recession' || s.state.regime === 'recovery' ? 0.6 : 0.2),
    view: (s) =>
      view({
        title: 'The pension plan is short',
        subtitle: `Underfunded by about ${money(amt(s, 200))}.`,
        headline: 'Falling rates leave the pension plan underfunded',
        body: 'Actuaries put the gap at about a fifth of a year’s free cash flow. You can fund it now, buy annuities to take the risk off the books, or wait for rates to help.',
        question: 'What to do',
        options: [
          opt('fund', 'Fund it', `Contribute ${money(amt(s, 80))} now`, 'Cash out, risk down. Excluded from adjusted EPS.'),
          opt('annuity', 'Buy annuities', 'Transfer the retiree tier to an insurer', `${money(amt(s, 45))} all in. Shrinks the problem for good.`),
        ],
        pass: ['Wait', 'Pension gap left open'],
        voices: [
          ['cfo', 'If rates fall further, the gap doubles. I’d close half of it now.'],
          ['chair', 'Pensioners are a reputational risk the Street doesn’t price until it does.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'fund') {
        add(fx, 'charge', amt(fx.s, 80));
        add(fx, 'credibility', 0.01);
      } else if (choice === 'annuity') add(fx, 'charge', amt(fx.s, 45));
      else later(fx, 'pensionCall', 4, 0.5);
    },
  },

  refinancing: {
    group: 'event',
    category: 'finance',
    weight: (s) => (s.quarter >= 1 ? 0.35 + (leverage(s) > 1.5 ? 0.4 : 0) : 0),
    view: (s) =>
      view({
        title: 'A bond comes due',
        subtitle: 'Fixed or floating?',
        headline: `${money(amt(s, 750))} of bonds mature next quarter`,
        body: 'Bankers can place a 10-year fixed bond now or roll it into floating-rate loans that are cheaper today. If rates rise, floating gets expensive fast.',
        question: 'How to refinance',
        options: [
          opt('fixed', 'Fixed', 'Lock in a 10-year fixed bond', `${money(amt(s, 6))} in fees. No rate risk.`),
          opt('floating', 'Floating', 'Roll into floating-rate loans', 'Cheaper today. Rates could bite in three quarters.'),
        ],
        pass: ['Short-term', 'Rolled into short-term paper'],
        voices: [
          ['cfo', 'The fees on a fixed bond are insurance. I like insurance.'],
          ['chair', 'Don’t bet the balance sheet on the rate cycle.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'fixed') {
        add(fx, 'opex', amt(fx.s, 6));
        add(fx, 'credibility', 0.01);
      } else if (choice === 'floating') {
        add(fx, 'opex', -amt(fx.s, 4));
        later(fx, 'rateShock', 3, 0.35);
      } else later(fx, 'rateShock', 2, 0.5);
    },
  },

  // -------------------------------------------------------- opportunities and good news
  jointVenture: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => (s.quarter >= 1 ? 0.5 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'An offer of a joint venture',
        subtitle: 'A Japanese partner wants your technology.',
        headline: `A Japanese conglomerate proposes ${an(unitShort(c.unitId))} ${unitShort(c.unitId).toLowerCase()} joint venture`,
        body: `They bring Asian customers and plants; you bring ${unitName(c.unitId)}’s technology. They’d also simply license it, for cash now and less upside.`,
        question: 'Which deal',
        options: [
          opt('jv', 'Joint venture', 'Form a 50-50 joint venture', `${money(amt(s, 15))} to set up. Could add 1.5% more unit volume in a year.`),
          opt('license', 'License', 'License the technology to them', `About ${money(amt(s, 20))} of license income now. Gives a competitor your know-how.`),
        ],
        pass: ['Decline', 'Joint venture declined'],
        voices: [
          ['cmo', 'Their customer list in Asia would take us ten years to build.'],
          ['cto', 'A license is how you train your next competitor.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'jv') {
        add(fx, 'opex', amt(fx.s, 15));
        later(fx, 'jvPays', 4, 0.5, { unitId: u });
      } else if (choice === 'license') {
        add(fx, 'opex', -amt(fx.s, 20));
        shock(fx, u, 'trend', -0.001);
      }
    },
  },

  grant: {
    group: 'event',
    category: 'opportunity',
    weight: (s) => 0.35 + (s.state.regime === 'recession' || s.state.regime === 'recovery' ? 0.4 : 0),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: 'A clean-manufacturing grant',
        subtitle: 'Free money, with strings.',
        headline: `Apply for a federal grant to modernize ${unitShort(c.unitId).toLowerCase()} plants`,
        body: `The program pays up to half the cost of lower-emission equipment, if you keep jobs at the plants for five years.`,
        question: 'How big to go',
        options: [
          opt('small', 'One plant', 'Apply for one plant', `${money(amt(s, 30))} of capex, ${money(amt(s, 12))} back in grants. A little margin.`),
          opt('big', 'Every plant', 'Apply for the whole network', `${money(amt(s, 80))} of capex, ${money(amt(s, 30))} back. More margin; the job pledge limits future cuts.`),
        ],
        pass: ['Skip it', 'Grant skipped'],
        voices: [
          ['coo', 'We were going to replace those kilns anyway.'],
          ['cfo', 'The job pledge matters if we ever need to restructure.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'small') {
        add(fx, 'capex', amt(fx.s, 30));
        add(fx, 'opex', -amt(fx.s, 12));
        shock(fx, u, 'margin', 0.0015);
      } else if (choice === 'big') {
        add(fx, 'capex', amt(fx.s, 80));
        add(fx, 'opex', -amt(fx.s, 30));
        shock(fx, u, 'margin', 0.0025);
        flag(fx, 'jobPledgeUntil', fx.s.quarter + 8);
      }
    },
  },

  university: {
    group: 'event',
    category: 'opportunity',
    weight: () => 0.4,
    setup: (s, c, rng) => setUnitAndRival(s, c, rng, (s.state.units[rng.next() < 0.6 ? 1 : 0] ?? s.state.units[0]!).id),
    view: (s, c) =>
      view({
        title: 'A university wants a partner',
        subtitle: 'A materials lab, looking for a sponsor.',
        headline: `Sponsor a university lab for ${unitShort(c.unitId)}`,
        body: `A top materials-science lab is looking for an industrial sponsor. Sponsors get first look at its patents and its graduates.`,
        question: 'How deep',
        options: [
          opt('fund', 'Sponsor', 'Sponsor research projects', `${money(amt(s, 10))}. A steady flow into the pipeline.`),
          opt('lab', 'Joint lab', 'Build a joint lab on campus', `${money(amt(s, 25))}. Bigger pipeline boost, faster growth later, and recruits.`),
        ],
        pass: ['Pass', 'University partnership passed'],
        voices: [
          ['cto', 'Half my best people came from labs like this one.'],
          ['cfo', 'Research is fine. A building is a building.'],
        ],
      }),
    apply: (fx, c, choice) => {
      const u = c.unitId!;
      if (choice === 'fund') {
        add(fx, 'opex', amt(fx.s, 10));
        shock(fx, u, 'pipeline', 0.08);
        shock(fx, u, 'trend', 0.001);
      } else if (choice === 'lab') {
        add(fx, 'opex', amt(fx.s, 25));
        shock(fx, u, 'pipeline', 0.12);
        shock(fx, u, 'trend', 0.002);
        shock(fx, u, 'health', 0.01);
      }
    },
  },
};

// ------------------------------------------------------------------ their consequences

const note = (text: string, tone: Note['tone'], fired = true) => ({ text, tone, fired });
const short = (id?: string) => unitShort(id);
const rivalShort = (id?: string) => (id ? rivalSpec(id).short : 'A rival');

export const MORE_CONSEQUENCES: Record<string, ConsequenceDef> = {
  cobrandVerdict: {
    resolve: (_s, p, f) => (f ? note(`The distributor took your co-branded ${short(p.unitId)} line.`, 'good') : note('The distributor passed on the co-branded line.', 'neutral', false)),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'volume', 0.012);
    },
  },
  auditFollowup: {
    resolve: (_s, p, f) => (f ? note(`The audited customer moved more ${short(p.unitId)} orders to ${rivalShort(p.rivalId)}.`, 'bad') : note('The audited customer accepted your corrective plan.', 'good', false)),
    apply: (fx, n) => {
      if (!n.fired) return;
      shock(fx, n.unitId!, 'volume', -0.02);
      toRival(fx, n.rivalId, n.unitId!, 0.02 * ua(fx.s, n.unitId), 'wonBusiness');
    },
  },
  supplierFails: {
    resolve: (_s, p, f) => (f ? note(`The supplier you lent to failed anyway. ${short(p.unitId)} shipments slip while you requalify.`, 'bad') : note('The supplier you lent to is back on its feet and repaid you.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) {
        add(fx, 'charge', 0.7 * (amt(fx.s, 15)));
        shock(fx, n.unitId!, 'tempVolume', 0.03);
      } else add(fx, 'opex', -0.3 * amt(fx.s, 15));
    },
  },
  safetyRegulator: {
    resolve: (_s, p, f) => (f ? note(`Safety regulators fined ${short(p.unitId)} and ordered changes on every line.`, 'bad') : note(`The ${short(p.unitId)} safety inquiry closed with no findings.`, 'good', false)),
    apply: (fx, n) => {
      if (!n.fired) return;
      add(fx, 'charge', amt(fx.s, 25));
      shock(fx, n.unitId!, 'tempVolume', 0.01);
    },
  },
  greenDemand: {
    resolve: (_s, p, f) => (f ? note(`Customers are paying up for the bio-based ${short(p.unitId)} line.`, 'good') : note(`The bio-based ${short(p.unitId)} line sells, but only at a discount.`, 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) {
        shock(fx, n.unitId!, 'volume', 0.02);
      }
    },
  },
  serviceRevenue: {
    resolve: (_s, p, f) => (f ? note(`The ${short(p.unitId)} monitoring service is locking in reorders.`, 'good') : note(`The ${short(p.unitId)} monitoring service is late and over budget.`, 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) {
        shock(fx, n.unitId!, 'volume', 0.015);
        shock(fx, n.unitId!, 'margin', 0.001);
      } else add(fx, 'opex', amt(fx.s, 8));
    },
  },
  catchUp: {
    resolve: (_s, p, f) => (f ? note(`Your fast-follow product is winning back ${short(p.unitId)} customers.`, 'good') : note(`The ${short(p.unitId)} fast-follow product slipped. The rival keeps its lead.`, 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'shareLoss', -0.02);
    },
  },
  localPlant: {
    resolve: (_s, p, f) => (f ? note(`The in-country ${short(p.unitId)} plant is running. Export-controlled sales are back.`, 'good') : note('The in-country partner plant is stuck in permits.', 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'volume', 0.014);
    },
  },
  taxChallenge: {
    resolve: (_s, _p, f) => (f ? note('The tax authority struck down your patent structure. You owe back taxes, and the rate goes back up.', 'bad') : note('Your patent structure passed its first tax review.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) {
        add(fx, 'charge', amt(fx.s, 120));
        add(fx, 'credibility', -0.02);
        fx.policy.taxCut = { until: fx.s.quarter, rate: 0 };
      }
    },
  },
  taxRuling: {
    resolve: (_s, _p, f) => (f ? note('The court sided with the tax authority. You owe the full claim.', 'bad') : note('The transfer-pricing case was dropped.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) {
        add(fx, 'charge', amt(fx.s, 90));
      }
    },
  },
  activistReturns: {
    resolve: (_s, _p, f) => (f ? note('Corrigan Partners is back, demanding a sale of a unit.', 'bad') : note('Corrigan Partners is satisfied and has gone quiet.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) {
        add(fx, 'credibility', -0.03);
        add(fx, 'opex', amt(fx.s, 10));
      }
    },
  },
  pensionCall: {
    resolve: (_s, _p, f) => (f ? note('Rates fell further. The pension gap you left open had to be funded at twice the cost.', 'bad') : note('Rates rose and closed most of the pension gap for you.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) add(fx, 'charge', amt(fx.s, 140));
    },
  },
  rateShock: {
    resolve: (_s, _p, f) => (f ? note('Rates jumped. Your floating-rate debt costs more.', 'bad') : note('Rates stayed put. The cheap refinancing is paying off.', 'good', false)),
    apply: (fx, n) => {
      if (n.fired) add(fx, 'opex', amt(fx.s, 25));
    },
  },
  jvPays: {
    resolve: (_s, p, f) => (f ? note(`The ${short(p.unitId)} joint venture is shipping to Asian customers.`, 'good') : note(`The ${short(p.unitId)} joint venture is stuck in partner politics.`, 'bad', false)),
    apply: (fx, n) => {
      if (n.fired) shock(fx, n.unitId!, 'volume', 0.015);
    },
  },
};

