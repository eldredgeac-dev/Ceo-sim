/**
 * The cards a rival's planned move lands as (rivalceos.ts). Each has the same four kinds of answer: match it, hit back somewhere
 * else, work with them, or leave it. What works depends on who runs the rival, how things stand between you, what each of you can
 * afford and your main strategy. Written like the other situations (situations.ts); they are never drawn by weight.
 */
import { HIT, READY, STYLES, type BossStyle } from '../data/rivals';
import { clamp, netDebt, ttmEbitda } from '../engine/metrics';
import type { Pull } from './angles';
import { CUSTOMERS, amt, customer, rivalName, setUnitAndRival, ua, unitName, unitShort, type EventDef } from './events';
import { add, later, price, rivalDoes, shock, type Fx } from './fx';
import { money, pct } from './format';
import { snapOf, type RivalSnap } from './bosses';
import { rivalSpec } from './rivals';
import { comebacksOf, cost, situationsOf, turns, type Comeback, type Situation } from './situations';
import type { CardState, Session } from './session';

const low = (id?: string) => unitShort(id).toLowerCase();
const opex = (fx: Fx, base: number) => add(fx, 'opex', amt(fx.s, base));
const capex = (fx: Fx, base: number) => add(fx, 'capex', amt(fx.s, base));

/** Everything a card needs about the rival, worked out when it was dealt. */
export const snap = (s: Session, c: CardState): RivalSnap => c.rival ?? snapOf(s, s.rivals.find((r) => r.id === c.rivalId) ?? s.rivals[0]!, c.unitId);
/** What is left of the damage, if your team saw it coming. */
const hurt = (c: CardState) => (c.rival?.ready ? READY[c.rival.ready] : 1);
const at = (s: Session, c: CardState) => snap(s, c).at;
/** Where hitting back lands, in words: another unit's name, or their best accounts if you only meet in one place. */
const elsewhere = (s: Session, c: CardState) => (at(s, c) === c.unitId ? `their best ${low(c.unitId)} accounts` : `${low(at(s, c))} customers`);

/** Odds that working together works out: how they feel about you, what sort of CEO they are, and how good. */
const pact = (s: Session, c: CardState, base = 0.5) => {
  const b = snap(s, c);
  return clamp(base + STYLES[b.style].teams + 0.005 * b.mind + 0.003 * (b.skill - 60), 0.1, 0.92);
};
/** Odds that their move comes to little: a weaker CEO's does more often, and so does one they can't afford. */
const flop = (s: Session, c: CardState) => {
  const r = s.rivals.find((x) => x.id === c.rivalId);
  const e = r ? ttmEbitda(r.state) : 0;
  return clamp(0.42 - 0.008 * (snap(s, c).skill - 60) + (r && e > 0 && netDebt(r.state) / e > 2 ? 0.12 : 0), 0.12, 0.75);
};

/** What they win from you, and what it costs them. */
function wins(fx: Fx, c: CardState, x: number, move?: 'wonBusiness' | 'launched' | 'entered'): void {
  const u = c.unitId!;
  const loss = x * HIT * hurt(c);
  shock(fx, u, 'shareLoss', loss);
  rivalDoes(fx, c.rivalId, u, { revenue: 0.8 * loss * ua(fx.s, u), ...(move ? { move } : {}) });
}
/** What you win from them somewhere else. */
function hits(fx: Fx, c: CardState, x: number): void {
  const a = at(fx.s, c);
  shock(fx, a, 'volume', x);
  rivalDoes(fx, c.rivalId, a, { revenue: -0.8 * x * ua(fx.s, a), move: 'lostBusiness' });
}

const setup: EventDef['setup'] = (s, c, rng) => {
  if (!c.rivalId) setUnitAndRival(s, c, rng);
  c.data = Math.floor(rng.next() * CUSTOMERS.length);
  c.roll = rng.next();
  c.rival ??= snapOf(s, s.rivals.find((r) => r.id === c.rivalId)!, c.unitId);
};
/** How deep the price cut is. */
const depth = (c: CardState) => 0.03 + 0.01 * Math.floor(3 * (c.roll ?? 0.5));

/** Who it is, why they are doing it, and whether you were ready. */
const who = (s: Session, c: CardState) => {
  const b = snap(s, c);
  const sore = b.why ? ` It’s personal, too: ${b.why[0]!.toLowerCase()}${b.why.slice(1)}.` : '';
  const ready = b.ready === 'clear' ? ' Your team saw it coming, so you lose about a third fewer customers than you would have.' : b.ready === 'rough' ? ' Your team heard something was coming, so you lose about a seventh fewer customers than you would have.' : '';
  return `${sore}${ready}`;
};
const boss = (s: Session, c: CardState) => `${snap(s, c).name}, who runs ${rivalName(s, c)},`;

const styles = (x: Record<BossStyle, Pull>) => x;

const SITUATIONS: Record<string, Situation> = {
  rivalPrices: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} starts a price war`,
      subtitle: `${pct(depth(c), 0)} off, aimed at ${unitName(c.unitId)}.`,
      headline: `${rivalSpec(c.rivalId!).name} cuts ${low(c.unitId)} prices ${pct(depth(c), 0)}`,
      body: `${boss(s, c)} wants your ${low(c.unitId)} customers and is paying for them with a lower price. The reps are already calling.${who(s, c)}`,
      question: 'Your answer',
    }),
    answers: [
      { id: 'match', label: 'Match', action: 'Match the price', note: (_s, c) => `Takes about ${pct(0.34 * depth(c))} off ${unitName(c.unitId)}’s average price. Keeps nearly everyone.`, says: ['Match it where they’re calling, and do it this week. Every day we wait, they sign someone.', 'It hurts, but I can see the bottom of it. Lost customers have no bottom.'],
        does: (fx, x, c) => { price(fx, x, -0.34 * depth(c)); wins(fx, c, 0.003); rivalDoes(fx, c.rivalId, x, { price: -depth(c), move: 'priceCut' }); } },
      { id: 'elsewhere', label: 'Hit back elsewhere', action: (s, c) => `Go after ${elsewhere(s, c)}`, note: (s, c) => `${cost(s, 30)} of sales effort to win ${elsewhere(s, c)}, where ${rivalName(s, c)} earns the most. They won’t forget it.`, says: ['They’ve sent every good rep they have into this fight. So let’s go where they aren’t.', 'If we must spend money on a fight, spend it where their profit is.'],
        does: (fx, _x, c) => { opex(fx, 30); wins(fx, c, 0.019); hits(fx, c, 0.009); later(fx, 'rivalCounter', 2, 0.5, { unitId: at(fx.s, c), rivalId: c.rivalId! }); rivalDoes(fx, c.rivalId, c.unitId!, { price: -depth(c), move: 'priceCut' }); } },
      { id: 'team', label: 'Team up', action: 'Offer them a supply deal', note: (s, c) => `${cost(s, 10)}. You make one product for both of you, and so do they. Lawyers check that nobody talks about price.`, says: ['We both lose money on half of what we make. Let’s each make the half we’re good at.', 'A plant that runs full for two companies beats two that run half empty.'],
        does: (fx, x, c) => { opex(fx, 10); wins(fx, c, 0.017); later(fx, 'rivalPact', 2, pact(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.019 }); rivalDoes(fx, c.rivalId, x, { price: -depth(c) / 2, move: 'priceCut' }); } },
    ],
    pass: { label: 'Ignore it', summary: 'Price war left to burn out', says: ['Let them have the customers who only ask about price. They’d have left us anyway.', 'They’re selling at a loss. I’d like to see how long they can keep that up.'],
      does: (fx, x, c) => { wins(fx, c, 0.022, 'wonBusiness'); later(fx, 'rivalFades', 2, flop(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.022 }); rivalDoes(fx, c.rivalId, x, { price: -depth(c), move: 'priceCut' }); } },
    turns: turns('who is taking their price', 'Your three biggest accounts have asked for the lower price in writing.', 'Only small accounts have taken {R}’s price so far.', { match: 1, elsewhere: -0.2, team: -0.1, pass: -0.9 }, 'How long {R} will keep the price down.', {
      boss: styles({ fighter: { elsewhere: 0.9, match: -0.9, team: -0.3 }, innovator: { match: 0.8, pass: 0.3, elsewhere: -0.5 }, dealmaker: { team: 0.9, match: -0.4 }, cutter: { match: 0.9, pass: -0.5, team: -0.3 }, steady: { pass: 0.8, team: 0.4, elsewhere: -0.6 } }),
      on: { rival: { pass: -0.6, elsewhere: 0.4 }, cash: { match: 0.5, pass: -0.2 }, history: { team: 0.9, elsewhere: -0.3 } },
      fits: { lowCost: { match: 0.7, pass: -0.3 }, premium: { pass: 0.8, match: -0.6 }, innovation: { elsewhere: 0.6 }, acquirer: { team: 0.6 }, cash: { pass: 0.5, elsewhere: -0.4 } },
    }),
  },

  rivalProduct: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} launches against you`,
      subtitle: `A new product, aimed at ${unitName(c.unitId)}’s best seller.`,
      headline: `${rivalSpec(c.rivalId!).name} launches a rival to ${unitName(c.unitId)}’s best seller`,
      body: `${boss(s, c)} showed it at the trade fair, side by side with yours. It’s lighter and it sets in half the time. Samples go out this month.${who(s, c)}`,
      question: 'How to answer',
    }),
    answers: [
      { id: 'match', label: 'Match', action: 'Rush out your own version', note: (s) => `${cost(s, 45)}. If the lab gets there in two quarters, you win the customers back.`, says: ['We’ve had one like it in the lab for a year. Let’s finish it while buyers are still testing theirs.', 'It’s money we’d have spent next year. Spending it now keeps the customers too.'],
        does: (fx, x, c) => { opex(fx, 45); wins(fx, c, 0.014, 'launched'); later(fx, 'rivalCopy', 2, 0.6, { unitId: x, rivalId: c.rivalId!, data: 0.022 }); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 40) }); } },
      { id: 'elsewhere', label: 'Hit back elsewhere', action: (s, c) => `Go after ${elsewhere(s, c)}`, note: (s, c) => `${cost(s, 30)} of sales effort to win ${elsewhere(s, c)} while ${rivalName(s, c)}’s best people are on the launch. They won’t forget it.`, says: ['Their best salespeople are all at the launch. Nobody is minding the other shop.', 'I’d rather take their steady profits than chase their new toy.'],
        does: (fx, _x, c) => { opex(fx, 30); wins(fx, c, 0.018, 'launched'); hits(fx, c, 0.009); later(fx, 'rivalCounter', 2, 0.5, { unitId: at(fx.s, c), rivalId: c.rivalId! }); rivalDoes(fx, c.rivalId, c.unitId!, { cost: amt(fx.s, 40) }); } },
      { id: 'team', label: 'Team up', action: 'Pay to sell it too', note: (s) => `${cost(s, 20)} for a license. You sell their product under your name, if they stick to the deal.`, says: ['Our name, our sales force, their chemistry. Customers would get the best of both.', 'A license costs half of what the lab wants, and it already works.'],
        does: (fx, x, c) => { opex(fx, 20); wins(fx, c, 0.014, 'launched'); later(fx, 'rivalPact', 2, pact(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.021 }); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 20) }); } },
    ],
    pass: { label: 'Ignore it', summary: 'Rival’s launch left unanswered', says: ['Half the products launched at that fair are gone in a year. Let ours speak for itself.', 'Let them pay to find out whether anyone wants it.'],
      does: (fx, x, c) => { wins(fx, c, 0.02, 'launched'); later(fx, 'rivalFades', 2, flop(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.022 }); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 40) }); } },
    turns: turns('what your lab found', 'Your lab took the samples apart: it could do the same in two quarters.', 'Your lab says the product works, and can’t work out how.', { match: 1.1, team: -0.6, elsewhere: 0, pass: -0.3 }, 'Whether {R} can make enough of it.', {
      boss: styles({ fighter: { match: 0.6, pass: 0.4, team: -0.4 }, innovator: { team: 0.8, match: -0.6, pass: -0.5, elsewhere: 0.5 }, dealmaker: { team: 0.9, elsewhere: -0.3 }, cutter: { pass: 0.9, match: 0.2 }, steady: { match: 0.5, elsewhere: 0.5, pass: -0.5 } }),
      on: { leader: { match: 0.4, elsewhere: 0.3 }, cash: { match: 0.5, pass: -0.3 }, history: { team: 0.9, elsewhere: -0.2 } },
      fits: { innovation: { match: 0.9, pass: -0.5 }, lowCost: { elsewhere: 0.6, pass: 0.4 }, premium: { match: 0.5, team: 0.3 }, acquirer: { team: 0.7 }, cash: { pass: 0.7, match: -0.4 } },
    }),
  },

  rivalDeal: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} buys a company`,
      subtitle: `The shop that makes parts for your ${low(c.unitId)} products.`,
      headline: `${rivalSpec(c.rivalId!).name} buys your ${low(c.unitId)} supplier`,
      body: `${boss(s, c)} has bought the small company you buy a key part from. Your contract runs to the end of the year. After that, ${rivalName(s, c)} decides who gets the part, and for how much.${who(s, c)}`,
      question: 'How to answer',
    }),
    answers: [
      { id: 'match', label: 'Buy one too', action: 'Buy a supplier of your own', note: (s) => `${cost(s, 90)} of capital. Nobody can cut you off again, and the part gets cheaper.`, says: ['If parts are going to be a weapon, I want to own one too. I know who would sell.', 'It’s a fair price for never having to ask them for anything.'],
        does: (fx, x, c) => { capex(fx, 90); wins(fx, c, 0.005); shock(fx, x, 'margin', 0.0012); buysIt(fx, c); } },
      { id: 'elsewhere', label: 'Hit back elsewhere', action: (s, c) => `Go after ${elsewhere(s, c)}`, note: (s, c) => `${cost(s, 30)} of sales effort to win ${elsewhere(s, c)} while ${rivalName(s, c)} is busy with its deal. They won’t forget it.`, says: ['For six months they’ll be in meetings about whose logo goes on the truck. Go now.', 'Deals make people slow. Their customers will notice before they do.'],
        does: (fx, _x, c) => { opex(fx, 30); wins(fx, c, 0.018); hits(fx, c, 0.009); later(fx, 'rivalCounter', 2, 0.55, { unitId: at(fx.s, c), rivalId: c.rivalId! }); buysIt(fx, c); } },
      { id: 'team', label: 'Team up', action: 'Sign a five-year supply deal', note: (s) => `${cost(s, 15)} up front to keep buying the part from them. It’s only as good as their word.`, says: ['They need orders to make that deal pay. We’re the biggest order there is.', 'Five years at a fixed price takes a worry off my list, if they keep to it.'],
        does: (fx, x, c) => { opex(fx, 15); wins(fx, c, 0.014); later(fx, 'rivalPact', 2, pact(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.021 }); buysIt(fx, c); } },
    ],
    pass: { label: 'Ignore it', summary: 'Rival’s deal left alone', says: ['They still have to sell the part to somebody. It may as well be us.', 'Most deals like this one disappoint. I’d wait for the bill to arrive, at their end.'],
      does: (fx, x, c) => { wins(fx, c, 0.019); later(fx, 'rivalFades', 2, flop(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.022 }); buysIt(fx, c); } },
    turns: turns('how hard the part is to replace', 'Nobody else makes the part to your specification.', 'Two other shops have offered to make the part for you.', { match: 0.9, team: 0.3, elsewhere: -0.4, pass: -0.9 }, 'Whether {R} overpaid.', {
      boss: styles({ fighter: { match: 0.5, elsewhere: 0.3, team: -0.5 }, innovator: { team: 0.5, elsewhere: 0.5, match: -0.3 }, dealmaker: { elsewhere: 0.9, team: 0.5, match: -0.6 }, cutter: { team: 0.6, match: 0.4, pass: -0.4 }, steady: { pass: 0.9, elsewhere: -0.4 } }),
      on: { cash: { match: 0.7, pass: -0.3 }, rival: { elsewhere: -0.5, pass: -0.3 }, history: { team: 0.9, pass: 0.3 } },
      fits: { acquirer: { match: 0.8 }, lowCost: { match: 0.6 }, premium: { elsewhere: 0.5 }, innovation: { team: 0.5, pass: 0.3 }, cash: { pass: 0.7, match: -0.6 } },
    }),
  },

  rivalEntry: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} moves into your market`,
      subtitle: `A new plant and forty reps, in ${unitName(c.unitId)}’s backyard.`,
      headline: `${rivalSpec(c.rivalId!).name} moves into ${low(c.unitId)} products`,
      body: `${boss(s, c)} has hardly sold here until now. That changes with a new plant an hour from your biggest one, and a sales team to fill it.${who(s, c)}`,
      question: 'How to answer',
    }),
    answers: [
      { id: 'match', label: 'Match', action: 'Defend every account', note: (s) => `${cost(s, 45)} on service, samples and longer contracts. They get very little.`, says: ['The first year decides it. If they can’t fill that plant, they’ll go home.', 'Defending is cheapest before they have any customers to call theirs.'],
        does: (fx, x, c) => { opex(fx, 45); wins(fx, c, 0.004, 'entered'); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 45) }); } },
      { id: 'elsewhere', label: 'Hit back elsewhere', action: (s, c) => `Go after ${elsewhere(s, c)}`, note: (s, c) => `${cost(s, 30)} of sales effort to win ${elsewhere(s, c)} from ${rivalName(s, c)}. They won’t forget it.`, says: ['They’ve left home to come here. Let’s see who’s watching the house.', 'A plant they can’t fill and a home market they can’t defend. That’s a bill I like.'],
        does: (fx, _x, c) => { opex(fx, 30); wins(fx, c, 0.019, 'entered'); hits(fx, c, 0.009); later(fx, 'rivalCounter', 2, 0.5, { unitId: at(fx.s, c), rivalId: c.rivalId! }); rivalDoes(fx, c.rivalId, c.unitId!, { cost: amt(fx.s, 45) }); } },
      { id: 'team', label: 'Team up', action: 'Offer to share the plant', note: (s) => `${cost(s, 40)} of capital for half of it. Both of you make there, and each sells its own.`, says: ['They have a plant to fill, and we’re short of room. Let’s talk before they learn the market.', 'Half a new plant for half the money. I’d only ask who holds the keys.'],
        does: (fx, x, c) => { capex(fx, 40); wins(fx, c, 0.014, 'entered'); later(fx, 'rivalPact', 2, pact(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.018 }); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 25) }); } },
    ],
    pass: { label: 'Ignore it', summary: 'Newcomer left to try its luck', says: ['They don’t know these customers, and these customers don’t know them. Give it a year.', 'New plants lose money for years. I wouldn’t spend ours to help them along.'],
      does: (fx, x, c) => { wins(fx, c, 0.02, 'entered'); later(fx, 'rivalFades', 2, flop(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.022 }); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 45) }); } },
    turns: turns('what buyers make of them', 'Two buyers told you they’d welcome a second supplier.', 'Buyers say the newcomer has never made this kind of product before.', { match: 1.1, team: 0.2, elsewhere: -0.3, pass: -1 }, 'How much {R} is ready to lose before it gives up.', {
      boss: styles({ fighter: { elsewhere: 0.8, match: -0.5, pass: -0.3 }, innovator: { match: 0.5, team: 0.4, pass: -0.3 }, dealmaker: { team: 0.8, pass: 0.2, match: -0.3 }, cutter: { match: 0.7, pass: 0.5, team: -0.5 }, steady: { elsewhere: 0.5, team: 0.5, match: -0.5 } }),
      on: { rival: { pass: -0.6, match: -0.3 }, cycle: { team: 0.5, match: -0.3 }, history: { team: 0.9, elsewhere: -0.3 } },
      fits: { premium: { match: 0.7 }, lowCost: { team: 0.5, elsewhere: 0.3 }, innovation: { elsewhere: 0.5, pass: 0.3 }, acquirer: { team: 0.7 }, cash: { pass: 0.7, match: -0.3 } },
    }),
  },

  rivalCustomer: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} wants ${customer(c)}`,
      subtitle: `A five-year offer to one of ${unitName(c.unitId)}’s biggest buyers.`,
      headline: `${rivalSpec(c.rivalId!).name} makes ${customer(c)} an offer`,
      body: `${boss(s, c)} went to see ${customer(c)} in person, with a five-year contract and a discount. ${customer(c)} told you because they’d like to hear what you have to say.${who(s, c)}`,
      question: 'What you say',
    }),
    answers: [
      { id: 'match', label: 'Match', action: 'Match the offer', note: (_s, c) => `About ${pct(0.007)} off ${unitName(c.unitId)}’s average price. ${customer(c)} stays.`, says: ['Keep them. When one that size leaves, the others start to wonder.', 'I can live with a thin margin on this one. I can’t live with the empty line.'],
        does: (fx, x, c) => { price(fx, x, -0.007); wins(fx, c, 0.003); rivalDoes(fx, c.rivalId, x, { cost: amt(fx.s, 5) }); } },
      { id: 'elsewhere', label: 'Hit back elsewhere', action: (s, c) => `Go after ${elsewhere(s, c)}`, note: (s, c) => `${cost(s, 30)} of sales effort to win ${elsewhere(s, c)} from ${rivalName(s, c)}. They won’t forget it.`, says: ['They came to our best customer in person. I’d like to return the visit.', 'If we lose this one, I want two of theirs in the forecast.'],
        does: (fx, _x, c) => { opex(fx, 30); wins(fx, c, 0.017); hits(fx, c, 0.009); later(fx, 'rivalCounter', 2, 0.5, { unitId: at(fx.s, c), rivalId: c.rivalId! }); } },
      { id: 'team', label: 'Team up', action: 'Bid for it together', note: (s, c) => `${cost(s, 15)}. One contract, both suppliers, with ${customer(c)}’s blessing. It can grow, or end in a quarrel.`, says: ['They want two suppliers anyway. Let’s be the one that suggested it.', 'Two suppliers on one contract means half the risk. I’ve seen worse ideas.'],
        does: (fx, x, c) => { opex(fx, 15); wins(fx, c, 0.014); later(fx, 'rivalPact', 2, pact(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.018 }); } },
    ],
    pass: { label: 'Ignore it', summary: 'Customer left to decide', says: ['They’ve bought from us for eleven years. They’ll look at the discount and stay.', 'If a discount is all it takes, they’ll be back to ask us for one every year.'],
      does: (fx, x, c) => { wins(fx, c, 0.019, 'wonBusiness'); later(fx, 'rivalFades', 2, flop(fx.s, c), { unitId: x, rivalId: c.rivalId!, data: 0.022 }); } },
    turns: turns('how {C} feels about you', '{C} complained about late deliveries twice this year.', '{C} gave you its supplier award this spring.', { match: 1, team: 0.2, elsewhere: -0.1, pass: -1 }, 'Whether {R} can really deliver what it promised.', {
      boss: styles({ fighter: { elsewhere: 0.7, match: -0.7, pass: 0.2 }, innovator: { match: 0.6, pass: 0.4, team: 0.2 }, dealmaker: { team: 0.8, match: 0.3, elsewhere: -0.3 }, cutter: { match: 0.5, elsewhere: 0.5, team: -0.4 }, steady: { team: 0.6, pass: -0.5 } }),
      on: { price: { match: -0.4, pass: 0.5 }, cash: { match: 0.5 }, history: { team: 0.9, elsewhere: -0.3 } },
      fits: { premium: { pass: 0.5, match: -0.4 }, lowCost: { match: 0.8 }, innovation: { elsewhere: 0.4, pass: 0.3 }, acquirer: { team: 0.6 }, cash: { match: 0.4, elsewhere: -0.4, pass: 0.3 } },
    }),
  },

  rivalPartner: {
    category: 'opportunity',
    advisers: ['cfo', 'coo'],
    weight: () => 0,
    setup,
    text: (s, c) => ({
      title: `${rivalName(s, c)} wants to work with you`,
      subtitle: `A product you’d make together in ${unitName(c.unitId)}.`,
      headline: `${rivalSpec(c.rivalId!).name} asks you to be its partner`,
      body: `${snap(s, c).name}, who runs ${rivalName(s, c)}, called you directly: “You’ve always been straight with me.” Neither of you can fill a new ${low(c.unitId)} line alone. Together you could.`,
      question: 'How far to go',
    }),
    answers: [
      { id: 'full', label: 'All the way', action: 'Build it together', note: (s) => `${cost(s, 100)} of capital for half a plant. Worth a lot if the two of you keep getting on.`, says: ['Half the cost and a customer for every ton. If it were anyone else, I’d ask what the catch was.', 'I can run a shared plant, as long as one of us is in charge of it.'],
        does: (fx, x, c) => { capex(fx, 100); later(fx, 'rivalPact', 3, pact(fx.s, c, 0.55), { unitId: x, rivalId: c.rivalId!, data: 0.023 }); } },
      { id: 'trial', label: 'One product', action: 'Try one product first', note: (s) => `${cost(s, 12)}. Less to win and less to lose.`, says: ['One product tells us what they’re like to work with. That’s worth knowing first.', 'Start small. My people need to learn how theirs do things.'],
        does: (fx, x, c) => { opex(fx, 12); shock(fx, x, 'volume', 0.004); later(fx, 'rivalPact', 2, pact(fx.s, c, 0.6), { unitId: x, rivalId: c.rivalId!, data: 0.011 }); } },
    ],
    pass: { label: 'No, thanks', summary: 'Partnership turned down', says: ['We’d be teaching a competitor how we work. I’d keep the money and the secrets.', 'My team has enough to do without somebody else’s people in the plant.'] },
    turns: turns('how well your plants would fit together', 'Their engineers and yours agreed on the plans in a day.', 'Their engineers and yours can’t agree on a single drawing.', { full: 1.2, trial: 0.1, pass: -0.8 }, 'Whether {N} will still be there when the plant opens.', {
      boss: styles({ fighter: { trial: 0.5, full: -0.7, pass: 0.3 }, innovator: { full: 0.5, pass: -0.3 }, dealmaker: { full: 0.5, trial: -0.3 }, cutter: { trial: 0.7, full: -0.4 }, steady: { full: 0.6, trial: 0.1, pass: -0.3 } }),
      on: { cash: { full: 0.6, pass: -0.3 }, busy: { full: 0.4, pass: -0.4 }, cycle: { full: 0.4, pass: -0.3 } },
      fits: { innovation: { full: 0.5 }, acquirer: { pass: 0.5 }, premium: { trial: 0.7 }, lowCost: { full: 0.4, trial: 0.2 }, cash: { trial: 0.5, pass: 0.5, full: -0.5 } },
    }),
  },
};

/** The small company they buy: a real deal on their books, at a price a weaker CEO overpays. */
function buysIt(fx: Fx, c: CardState): void {
  const r = fx.s.rivals.find((x) => x.id === c.rivalId);
  if (!r) return;
  const sales = r.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  const revenue = 0.03 * sales;
  const worth = (revenue / sales) * (r.state.street.price * r.state.sharesOutstanding + netDebt(r.state));
  rivalDoes(fx, c.rivalId, c.unitId!, { acquisition: { price: worth * (1.1 - 0.006 * (snap(fx.s, c).skill - 60)), annualRevenue: revenue }, move: 'acquired' });
}

const R = (id?: string) => (id ? rivalSpec(id).short : 'Your rival');
const COMEBACKS: Record<string, Comeback> = {
  rivalPact: {
    risk: { good: true, text: 'the two of you make it work' },
    yes: (p) => `Working with ${R(p.rivalId)} is paying off. ${unitName(p.unitId)} has more orders than it expected.`,
    no: (p) => `The work with ${R(p.rivalId)} fell apart. They know a little more about ${unitName(p.unitId)} than they did.`,
    does: (fx, x, n) => shock(fx, x, 'volume', n.data ?? 0.025),
    doesNot: (fx, x) => shock(fx, x, 'shareLoss', 0.006),
  },
  rivalCounter: {
    risk: { good: true, text: 'you keep the customers you take from them' },
    yes: (p) => `The ${unitName(p.unitId)} customers you took from ${R(p.rivalId)} have signed for another year.`,
    no: (p) => `${R(p.rivalId)} won back most of the ${unitName(p.unitId)} customers you took.`,
    does: (fx, x, n) => { shock(fx, x, 'volume', 0.013); rivalDoes(fx, n.rivalId, x, { revenue: -0.01 * ua(fx.s, x) }); },
    doesNot: (fx, x) => shock(fx, x, 'volume', -0.005),
  },
  rivalFades: {
    risk: { good: true, text: 'their move comes to nothing' },
    yes: (p) => `${R(p.rivalId)}’s push against ${unitName(p.unitId)} has run out of steam, and customers are coming back.`,
    no: (p) => `${R(p.rivalId)} has kept the ${unitName(p.unitId)} customers it took from you.`,
    does: (fx, x, n) => { shock(fx, x, 'shareLoss', -(n.data ?? 0.02)); rivalDoes(fx, n.rivalId, x, { revenue: -0.8 * (n.data ?? 0.02) * ua(fx.s, x) }); },
  },
  rivalCopy: {
    risk: { good: true, text: 'your version is ready in time' },
    yes: (p) => `Your answer to ${R(p.rivalId)}’s launch is out. ${unitName(p.unitId)} is winning customers back.`,
    no: (p) => `Your answer to ${R(p.rivalId)}’s launch isn’t ready, and most customers have stopped asking.`,
    does: (fx, x, n) => shock(fx, x, 'shareLoss', -(n.data ?? 0.022)),
  },
};

const made = situationsOf(SITUATIONS);
const back = comebacksOf(COMEBACKS);
export const RIVAL_EVENTS = made.events;
export const RIVAL_STANCE = made.stance;
export const RIVAL_ADVICE = made.advice;
export const RIVAL_TURNS = made.turns;
export const RIVAL_COMEBACKS = back.defs;
export const RIVAL_RISKS = back.risks;
