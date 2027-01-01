/**
 * More situations, part two (build 2B): supply, regulation, deals and finance, and the cards that come back from the new ones.
 * The first half is events4.ts, and how they are written is situations.ts.
 */
import { coarse } from './size';
import { amt, late, rivalName, ua, unitName, unitShort } from './events';
import { add, later, morale, shock, talent, toRival, type Fx } from './fx';
import { money, multiple, pct } from './format';
import { netDebt, ttmEbitda } from '../engine/metrics';
import { buy } from './integration';
import { RESCUE, SWAPS, swapTerms, type SwapId } from './rescue';
import { comebacksOf, cost, situationsOf, turns, type Comeback, type Situation } from './situations';

const u = unitShort;
const low = (id?: string) => unitShort(id).toLowerCase();
const opex = (fx: Fx, x: number) => add(fx, 'opex', amt(fx.s, x));
const capex = (fx: Fx, x: number) => add(fx, 'capex', amt(fx.s, x));
const charge = (fx: Fx, x: number) => add(fx, 'charge', amt(fx.s, x));
const everyUnit = (fx: Fx, f: (id: string) => void) => fx.s.state.units.forEach((x) => (x.gone ? null : f(x.id)));
/** What a small family business sells in a year, and what it costs, for a card about buying one ($M). */
const SMALL_SHARE = 0.02;
const smallSales = (s: Fx['s'], id?: string) => coarse(SMALL_SHARE * ua(s, id), s.state);
const smallPrice = (s: Fx['s'], id?: string) => coarse(1.3 * smallSales(s, id), s.state, false);

const swapNote = (s: Fx['s'], id: SwapId) => {
  const t = swapTerms(s.state, id);
  return `${money(t.debt)} of debt goes, leaving about ${multiple(SWAPS[id].leaves)} EBITDA. The lenders own ${pct(t.share)} of the company.`;
};
const swap = (fx: Fx, id: SwapId) => {
  const { debt, shares } = swapTerms(fx.s.state, id);
  (fx.d.extras ??= {}).swap = { debt, shares };
};

const SITUATIONS: Record<string, Situation> = {
  [RESCUE]: {
    category: 'finance',
    advisers: ['cfo', 'coo'],
    returns: true,
    unit: false,
    weight: () => 0,
    text: (s) => ({
      title: 'Your lenders want to talk',
      subtitle: 'They would rather own you than sink you.',
      headline: 'Lenders offer to swap debt for shares',
      body: `You owe ${money(netDebt(s.state))} more than you have in cash, ${ttmEbitda(s.state) > 0 ? `${multiple(netDebt(s.state) / ttmEbitda(s.state))} what you earn before interest, tax and depreciation` : 'and the business isn’t earning'}. Most of that debt was here before you. Interest is taking the money that should fix the business. The lenders will give up part of the debt for new shares, and your holders will own less. If you take it, the board gives you a fresh start and judges your stock from here on. The lenders won’t do this twice.`,
      question: 'How much to swap',
    }),
    answers: [
      { id: 'deep', label: 'Clear the decks', action: 'Swap most of the debt for shares', note: (s) => `${swapNote(s, 'deep')} Leaves room for a bad year.`, says: ['Take the big one. Half of a company that lives beats all of one that doesn’t.', 'The big one. I’d like to spend money on machines again instead of on interest.'],
        does: (fx) => swap(fx, 'deep') },
      { id: 'half', label: 'A smaller swap', action: 'Swap some of the debt for shares', note: (s) => `${swapNote(s, 'half')} Your holders keep more, but a bad year could bring the trouble back.`, says: ['The small one buys time. We’d still be one bad year from this table.', 'The small one frees up enough to fix the worst plants. I can work with that.'],
        does: (fx) => swap(fx, 'half') },
    ],
    pass: { label: 'No deal', summary: 'Lenders turned away', says: ['We could sell a business and pay them ourselves. I’d want to start tomorrow.', 'Give me a few quarters. I’d rather cut our way out than hand over the company.'] },
    turns: turns('how the lenders feel about you', 'The biggest lender wants you to stay and run it.', 'The biggest lender has already sold part of your debt to a fund.', { deep: 0.5, half: 0.3, pass: -0.6 }, 'How long the business needs to turn round.',
      { on: { cycle: { half: 0.4, pass: 0.4, deep: -0.3 } }, fits: { cash: { deep: 0.4 } }, size: 0.5 }),
  },
  // ---------------------------------------------------------------- supply
  fixedPrice: {
    category: 'supply',
    advisers: ['coo', 'cfo'],
    weight: () => 0.5,
    text: (_s, c) => ({
      title: 'A supplier offers a three-year price',
      subtitle: 'Good if costs rise. Bad if they fall.',
      headline: `Lock in ${low(c.unitId)} raw materials for three years?`,
      body: `The offer is a little under today’s price, and you must take the full amount even if you don’t need it. The supplier’s own salespeople are said to be nervous about something.`,
      question: 'How much to lock in',
    }),
    answers: [
      { id: 'all', label: 'All of it', action: 'Lock in everything', note: () => 'Unit margin up about 0.15 pt. You pay the same whichever way costs move.', says: ['Lock it all. I can plan three years of production around a price that doesn’t move.', 'I’ll take a known number over a cheaper guess.'],
        does: (fx, x) => { shock(fx, x, 'margin', 0.0015); later(fx, 'costsFell', 3, 0.35, { unitId: x }); } },
      { id: 'half', label: 'Half of it', action: 'Lock in half', note: () => 'Unit margin up about 0.05 pt. Half of you is right either way.', says: ['Half. I sleep on the half that’s fixed and shop around with the rest.', 'Half is what you do when you don’t know, and I don’t.'],
        does: (fx, x) => { shock(fx, x, 'margin', 0.0005); later(fx, 'costsRose', 3, 0.35, { unitId: x, data: 0.5 }); } },
    ],
    pass: { label: 'Keep buying', summary: 'Raw materials bought as needed', says: ['Keep buying month by month. I’ve been stuck with material I couldn’t use before.', 'When a supplier wants to fix a price, I ask what they know.'],
      does: (fx, x) => later(fx, 'costsRose', 3, 0.35, { unitId: x, data: 1 }) },
    turns: turns('why the supplier is offering', 'The supplier needs the contract to get a bank loan.', 'The supplier has just opened a second plant it has to fill.', { all: 1.1, half: 0.1, pass: -1 }, 'What the supplier knows that you don’t.',
      { on: { cycle: { all: 0.6, pass: -0.4 }, cash: { pass: 0.4 }, plants: { all: 0.4 } }, fits: { lowCost: { all: 0.6 }, premium: { half: 0.7 }, cash: { pass: 0.6 }, innovation: { half: 0.6 } } }),
  },
  dryRiver: {
    category: 'supply',
    advisers: ['coo', 'cfo'],
    weight: () => 0.4,
    unit: 'industrial',
    text: (_s, c) => ({
      title: 'The river is running dry',
      subtitle: `${u(c.unitId)}’s biggest plant needs it.`,
      headline: `A drought threatens ${unitName(c.unitId)}’s biggest plant`,
      body: `The plant cools its lines with river water, and the river is at a forty-year low. The county will start rationing next month if it doesn’t rain. Farms come first.`,
      question: 'How to keep running',
    }),
    answers: [
      { id: 'recycle', label: 'Recycle water', action: 'Build a water recycling system', note: (s) => `${cost(s, 80)} of capex. No more river, and slightly cheaper lines.`, says: ['Build the recycling loop. I’m tired of running a plant on the weather.', 'It’s capital I’d spend in five years anyway.'],
        does: (fx, x) => { capex(fx, 80); shock(fx, x, 'margin', 0.0012); shock(fx, x, 'tempVolume', 0.005); } },
      { id: 'shift', label: 'Move the work', action: 'Shift production to other plants', note: (s) => `${cost(s, 25)}. Orders keep moving. The other plants get crowded.`, says: ['Shift it now, before we have to. The other plants can take the load for a while.', 'Trucks and overtime for a quarter. I can live with that.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'health', -0.006); } },
      { id: 'truck', label: 'Truck it in', action: 'Buy water and truck it in', note: (s) => `${cost(s, 18)} for now. If the drought lasts, you pay again.`, says: ['Truck it in. It looks silly and it works.', 'It’s the smallest check, as long as it rains.'],
        does: (fx, x) => { opex(fx, 18); later(fx, 'stillDry', 2, 0.4, { unitId: x }); } },
    ],
    pass: { label: 'Wait for rain', summary: 'Waiting for rain', says: ['Wait. The forecast has rain in it, and I’ve seen this river come back in a week.', 'I wouldn’t spend millions on a weather forecast.'],
      does: (fx, x) => later(fx, 'waterRationed', 1, 0.5, { unitId: x }) },
    turns: turns('what the county plans', 'The county is drafting permanent limits on factory water.', 'The county expects rain and no limits.', { recycle: 1.3, shift: 0, truck: -0.7, pass: -1 }, 'What the county has promised the farms.',
      { on: { cash: { recycle: 0.6 }, plants: { shift: 0.7 }, cycle: { pass: -0.5, shift: -0.2 } }, fits: { lowCost: { recycle: 0.6 }, premium: { shift: 0.7 }, cash: { truck: 0.8, recycle: -0.5 }, innovation: { recycle: 0.5 } } }),
  },
  robots: {
    category: 'supply',
    advisers: ['coo', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.5 : 0),
    text: (_s, c) => ({
      title: `Robots for ${u(c.unitId)}?`,
      subtitle: 'They pack all night and never call in sick.',
      headline: `Put robots on ${unitName(c.unitId)}’s packing lines`,
      body: `Packing is the hardest job in the plant to fill. Robots could do most of it. About 200 people do it now, and they’ve seen the engineers measuring the floor.`,
      question: 'How to bring them in',
    }),
    answers: [
      { id: 'buy', label: 'Buy them', action: 'Buy robots for every line', note: (s) => `${cost(s, 120)} of capex. Unit margin up about 0.5 pt once they run. Expect a fight.`, says: ['Buy them. I have forty open packing jobs and nobody applying.', 'It pays back in four years, and wages only go one way.'],
        does: (fx, x) => { capex(fx, 120); shock(fx, x, 'health', -0.012); later(fx, 'robotsRun', 3, 0.8, { unitId: x, data: 0.0058 }); } },
      { id: 'retrain', label: 'Buy and retrain', action: 'Buy robots and retrain the packers', note: (s) => `${cost(s, 120)} of capex and ${cost(s, 30)} of training. Slower, with less anger.`, says: ['Retrain them to run the robots. The people who packed the boxes know why the line stops.', 'The training costs less than a strike would.'],
        does: (fx, x) => { capex(fx, 120); opex(fx, 30); later(fx, 'robotsRun', 4, 0.9, { unitId: x, data: 0.0045 }); } },
      { id: 'rent', label: 'Rent a few', action: 'Rent robots for one line', note: (s) => `${cost(s, 12)}. A small gain, and you learn whether they work.`, says: ['Rent some for one line. I’ve met robots that worked beautifully in the brochure.', 'Rent first. The price of these things halves every few years.'],
        does: (fx, x) => { opex(fx, 12); shock(fx, x, 'margin', 0.0008); } },
    ],
    pass: { label: 'Not now', summary: 'Packing left to people', says: ['Not now. My lines change every month, and robots hate change.', 'I’d keep the capital. People can be moved. A robot packs boxes.'] },
    turns: turns('how alike the boxes are', 'Nine in ten boxes on these lines are the same size.', 'These lines pack 140 different boxes.', { buy: 1.2, retrain: 0.5, rent: -0.3, pass: -1.1 }, 'How long the lines are down while you switch.',
      { on: { cash: { buy: 0.4, retrain: 0.4 }, morale: { buy: 0.5, retrain: -0.5 }, leader: { retrain: 0.5 } }, fits: { lowCost: { buy: 0.8 }, premium: { retrain: 0.8 }, cash: { rent: 0.8, buy: -0.5 }, innovation: { rent: 0.7 } } }),
  },
  stockpile: {
    category: 'supply',
    advisers: ['coo', 'cfo'],
    weight: (s) => 0.4 + (s.state.regime === 'late' || s.state.regime === 'expansion' ? 0.3 : 0),
    text: (_s, c) => ({
      title: 'Is a shortage coming?',
      subtitle: 'Two buyers at rivals are filling warehouses.',
      headline: `Buyers whisper about a ${low(c.unitId)} raw-material shortage`,
      body: `Nothing is short yet. But one big maker has closed for repairs, and rivals are buying ahead. If everyone stocks up, there will be a shortage whether or not there was going to be one.`,
      question: 'How much to stock up',
    }),
    answers: [
      { id: 'big', label: 'Fill up', action: 'Buy six months of stock', note: (s) => `${cost(s, 55)} to buy and store it. If there is a shortage, you ship while others can’t.`, says: ['Fill every warehouse. I have never been fired for having too much resin.', 'Carrying it costs money. Running out costs customers.'],
        does: (fx, x) => { opex(fx, 55); later(fx, 'shortageHelps', 2, 0.5, { unitId: x }); } },
      { id: 'some', label: 'A little extra', action: 'Buy one extra month', note: (s) => `${cost(s, 15)}. Covers a short shortage.`, says: ['One extra month. That covers most of the bad surprises I’ve seen.', 'A month I can sell off quietly if we’re wrong.'],
        does: (fx, x) => { opex(fx, 15); later(fx, 'shortageHurts', 2, 0.2, { unitId: x }); } },
    ],
    pass: { label: 'Buy as usual', summary: 'No extra stock bought', says: ['Buy as usual. Half of all shortages are rumors with a forklift.', 'I’m not paying to store a rumor.'],
      does: (fx, x) => later(fx, 'shortageHurts', 2, 0.5, { unitId: x }) },
    turns: turns('how bad the closed plant is', 'The closed plant had a fire. It could be shut for months.', 'The closed plant says it will be back in three weeks.', { big: 1.2, some: 0, pass: -1.1 }, 'How long a shortage would last.',
      { on: { cash: { big: 0.5 }, cycle: { big: 0.4, pass: -0.3 }, rival: { some: 0.4 } }, fits: { premium: { big: 0.6 }, lowCost: { pass: 0.6 }, cash: { pass: 0.7, some: 0.2 }, innovation: { some: 0.7 } } }),
  },

  // ---------------------------------------------------------------- regulation and legal
  bannedIngredient: {
    category: 'legal',
    advisers: ['gc', 'cfo'],
    weight: () => 0.5,
    text: (_s, c) => ({
      title: 'An ingredient may be banned',
      subtitle: `It goes into a third of what ${u(c.unitId)} makes.`,
      headline: `Regulators may ban an ingredient in a third of ${unitName(c.unitId)}`,
      body: `A study links it to health problems at doses nobody in your plants has seen. The regulator will decide within the year. The replacement works a little worse and costs a little more.`,
      question: 'Move before they do?',
    }),
    answers: [
      { id: 'now', label: 'Replace it', action: 'Replace it everywhere now', note: (s) => `${cost(s, 45)}, and about 0.1 pt of unit margin. Whatever they decide, you’re done.`, says: ['Replace it now. I would much rather explain a cost than a memo saying we waited.', 'We’d pay for this in a year anyway, with a crowd watching.'],
        does: (fx, x) => { opex(fx, 45); shock(fx, x, 'margin', -0.001); shock(fx, x, 'volume', 0.004); } },
      { id: 'both', label: 'Make both', action: 'Offer both versions', note: (s) => `${cost(s, 25)}. If the ban comes, you’re halfway there.`, says: ['Make both. It shows good faith, and customers get to choose.', 'Two versions cost more to run. It’s still cheaper than guessing wrong.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'margin', -0.0003); later(fx, 'banHalf', 2, 0.5, { unitId: x }); } },
      { id: 'fight', label: 'Fight it', action: 'Fund a study of your own', note: (s) => `${cost(s, 12)}. It could stop the ban. It could also look bad.`, says: ['Pay for a proper study. Theirs used doses no person would ever meet.', 'A study costs less than a new recipe for a third of the unit.'],
        does: (fx, x) => { opex(fx, 12); later(fx, 'banLands', 2, 0.4, { unitId: x }); } },
    ],
    pass: { label: 'Wait', summary: 'Waiting on the ingredient ruling', says: ['Wait for the ruling. The last three of these came to nothing.', 'I won’t spend it until someone makes us.'],
      does: (fx, x) => later(fx, 'banLands', 2, 0.55, { unitId: x }) },
    turns: turns('where the regulator is leaning', 'The regulator has asked every maker for its replacement plans.', 'The regulator’s own scientists called the study weak.', { now: 1.2, both: 0.1, fight: -0.8, pass: -1 }, 'Which ingredient they look at next.',
      { on: { trust: { fight: 0.4, pass: 0.3 }, cash: { now: 0.5 }, busy: { both: 0.5 } }, fits: { premium: { now: 0.7 }, innovation: { now: 0.5, both: 0.4 }, lowCost: { fight: 0.6, now: -0.4 }, cash: { pass: 0.7 } } }),
  },
  angryTown: {
    category: 'legal',
    advisers: ['gc', 'cfo'],
    weight: (s) => (s.quarter >= 1 ? 0.45 : 0),
    text: (_s, c) => ({
      title: 'A town fights your expansion',
      subtitle: 'Trucks, noise and a very good Facebook group.',
      headline: `A town moves to block ${unitName(c.unitId)}’s expansion`,
      body: `You planned a bigger loading yard beside a school. The council votes in a month. The plant employs 600 people there, and many of them signed the petition.`,
      question: 'What to do about the vote',
    }),
    answers: [
      { id: 'pay', label: 'Give them a road', action: 'Build a bypass road and a park', note: (s) => `${cost(s, 45)}. The yard opens, and people stop shouting.`, says: ['Build the road. A town that likes you is worth more than a permit.', 'It’s a lot for a road, but the yard earns it back.'],
        does: (fx, x) => { capex(fx, 45); shock(fx, x, 'volume', 0.009); shock(fx, x, 'health', 0.004); } },
      { id: 'small', label: 'Half the size', action: 'Build half the yard', note: (s) => `${cost(s, 15)}. Half of the gain, and few complaints.`, says: ['Halve it. The council gets a win and we get a yard.', 'Half a yard, a third of the cost. That works for me.'],
        does: (fx, x) => { capex(fx, 15); shock(fx, x, 'volume', 0.0045); } },
      { id: 'elsewhere', label: 'Go elsewhere', action: 'Build it in another town', note: (s) => `${cost(s, 90)} of capex. A bigger yard, later. This plant will take it badly.`, says: ['Go where we’re wanted. Three other towns have written to us already.', 'It costs more, but nobody holds our permit hostage.'],
        does: (fx, x) => { capex(fx, 90); shock(fx, x, 'health', -0.01); later(fx, 'newYard', 3, 0.9, { unitId: x }); } },
    ],
    pass: { label: 'Risk the vote', summary: 'Expansion left to the council vote', says: ['Let them vote. Our application is sound, and I can defend it.', 'I wouldn’t pay for votes we might get for nothing.'],
      does: (fx, x) => later(fx, 'councilVote', 1, 0.45, { unitId: x }) },
    turns: turns('how the council leans', 'Four of the seven council members have said they’ll vote no.', 'Four of the seven council members work for you, or are married to someone who does.', { pass: -1.2, pay: 0.7, small: 0.5, elsewhere: 0.5 }, 'Who turns up on the night.',
      { on: { cash: { pay: 0.5, elsewhere: 0.4 }, morale: { pass: 0.6, elsewhere: -0.2 }, cycle: { elsewhere: 0.5, small: -0.2 } }, fits: { premium: { pay: 0.7 }, lowCost: { elsewhere: 0.7 }, cash: { small: 0.7 }, acquirer: { elsewhere: 0.6 } } }),
  },
  leakedData: {
    category: 'legal',
    advisers: ['gc', 'cfo'],
    weight: () => 0.4,
    unit: false,
    text: () => ({
      title: 'Customer prices leaked',
      subtitle: 'Someone emailed the wrong spreadsheet.',
      headline: 'A spreadsheet of every customer’s price gets out',
      body: 'A new hire sent it to a distributor by mistake. It shows who pays what. The distributor says it deleted the file. The law says you may have to tell the others.',
      question: 'Who to tell',
    }),
    answers: [
      { id: 'all', label: 'Tell everyone', action: 'Tell every customer today', note: () => 'Honest. Some will ask why others pay less: about 0.1 pt of margin.', says: ['Tell them all today. The only thing worse than this email is them hearing it from someone else.', 'We’ll give a little on price. We’d give a lot more in court.'],
        does: (fx) => { add(fx, 'credibility', 0.01); everyUnit(fx, (x) => { shock(fx, x, 'margin', -0.0013); shock(fx, x, 'shareLoss', -0.003); }); } },
      { id: 'some', label: 'Tell a few', action: 'Tell only those the law requires', note: (s) => `${cost(s, 10)} in legal work. The others may find out.`, says: ['Tell the ones we have to. It’s correct, and correct is a good place to stand.', 'Do what the law asks and stop there.'],
        does: (fx) => { opex(fx, 10); later(fx, 'pricesOut', 2, 0.35); } },
      { id: 'level', label: 'Fix the prices', action: 'Even out the prices, then tell them', note: () => 'About 0.25 pt of margin. Customers stay and buy a little more.', says: ['Fix what’s embarrassing first. Then there’s nothing to find.', 'I hate the cost. I hate the spreadsheet more.'],
        does: (fx) => everyUnit(fx, (x) => { shock(fx, x, 'margin', -0.0025); shock(fx, x, 'volume', 0.005); }) },
    ],
    pass: { label: 'Say nothing', summary: 'Leaked prices kept quiet', says: ['Say nothing yet. We have their word it was deleted, in writing.', 'One distributor, one file, and they deleted it. I’d leave it there.'],
      does: (fx) => later(fx, 'pricesOut', 2, 0.5) },
    turns: turns('whether the file was really deleted', 'A salesperson at a rival quoted one of your prices to the dollar.', 'The distributor let your IT team check. The file is gone.', { all: 1, some: -0.3, level: 0.4, pass: -1.2 }, 'Who has already seen it.',
      { on: { trust: { some: 0.6 }, price: { level: 0.3, all: 0.3, pass: -0.2 }, rival: { level: 0.5 } }, fits: { premium: { all: 0.7 }, lowCost: { level: 0.8 }, cash: { pass: 0.5, some: 0.4 } } }),
  },

  // ---------------------------------------------------------------- deals and opportunities
  founderSells: {
    category: 'opportunity',
    advisers: ['cfo', 'gc'],
    weight: (s) => (s.quarter >= 2 ? 0.5 : 0),
    text: (s, c) => ({
      title: 'A founder wants to retire',
      subtitle: `She’d sell to you before ${rivalName(s, c)}.`,
      headline: `A family business offers itself to ${unitName(c.unitId)}`,
      body: `She has spent 40 years building a small ${low(c.unitId)} maker with ${money(smallSales(s, c.unitId))} of sales. Her customers love her. Her children want to do something else.`,
      question: 'What to offer',
    }),
    answers: [
      { id: 'all', label: 'Buy it all', action: (s, c) => `Buy it for ${money(smallPrice(s, c.unitId))}`, note: () => 'Debt-funded. About 2% more unit sales, and a business to fold in.', says: ['Buy it all while she’s still answering the phone. A fair price from a willing seller is rare.', 'One contract, one closing, and she signs a non-compete. I like clean.'],
        does: (fx, x) => buy(fx, x, smallPrice(fx.s, x), smallSales(fx.s, x), 0.3) },
      { id: 'stay', label: 'Buy, keep her', action: 'Buy it and pay her to stay two years', note: (s, c) => `${money(smallPrice(s, c.unitId))} and ${cost(s, 20)} more. Fewer customers leave. She may not like taking orders.`, says: ['Pay her to stay. We’re buying her customers, and they’re buying her.', 'Two years of her time goes in the contract. Everything she knows goes with it.'],
        does: (fx, x) => { opex(fx, 20); buy(fx, x, smallPrice(fx.s, x), smallSales(fx.s, x), 0.1); shock(fx, x, 'volume', 0.004); later(fx, 'founderQuits', 3, 0.4, { unitId: x }); } },
      { id: 'supply', label: 'Sell for her', action: 'Offer to sell her products', note: () => 'No purchase. About 0.5% more unit volume, and first call when she does sell.', says: ['Sell her products for now. We earn on them and spend nothing.', 'A distribution deal can be undone. A purchase can’t.'],
        does: (fx, x) => shock(fx, x, 'volume', 0.005) },
    ],
    pass: { label: 'Pass', summary: 'Family business left to a rival', says: ['Pass. Small deals take as much time as big ones, and I have none.', 'Family businesses come with family promises. I’d leave this one alone.'],
      does: (fx, x, c) => toRival(fx, c.rivalId, x, smallSales(fx.s, x), 'wonBusiness') },
    turns: turns('who holds the customers', 'Her sales manager has run the accounts for ten years and wants to stay.', 'She takes every big customer’s call herself.', { all: 1.1, stay: -0.5, supply: -0.2, pass: -0.5 }, 'What her customers do once she’s gone.',
      { on: { busy: { all: 0.6, stay: 0.4 }, cash: { all: 0.5, stay: 0.4 }, stage: { supply: -0.5 } }, fits: { acquirer: { all: 0.9, stay: 0.5 }, cash: { supply: 0.8, all: -0.5 }, premium: { stay: 0.7 }, lowCost: { all: 0.5 }, innovation: { pass: 0.6 } } }),
  },
  oldFactory: {
    category: 'opportunity',
    advisers: ['cfo', 'coo'],
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    unit: false,
    text: (s) => ({
      title: 'Your old factory is worth a fortune',
      subtitle: 'The city grew up around it.',
      headline: 'A developer wants the land under your oldest factory',
      body: `The factory still earns a little. The land under it is worth ${cost(s, 90)} to people who want to build apartments with a view of the river. It would have to be cleaned up first.`,
      question: 'What to do with the land',
    }),
    answers: [
      { id: 'sell', label: 'Sell now', action: 'Sell it as it stands', note: (s) => `About ${cost(s, 90)} now, booked as a one-off gain. The factory’s output goes with it.`, says: ['Sell it. We’re a manufacturer sitting on somebody else’s gold mine.', 'That plant is older than I am. I can make what it makes in half the space.'],
        does: (fx) => { charge(fx, -90); everyUnit(fx, (x) => shock(fx, x, 'volume', -0.003)); } },
      { id: 'partner', label: 'Build with them', action: 'Clean it up and share the profit', note: (s) => `${cost(s, 45)} of capex. Could bring in ${cost(s, 260)} in a year and a half.`, says: ['Go in with them. The land is worth three times as much with a permit on it.', 'I’d want them to run it. I know how to make tape, not kitchens.'],
        does: (fx) => { capex(fx, 45); everyUnit(fx, (x) => shock(fx, x, 'volume', -0.003)); later(fx, 'landPays', 6, 0.5); } },
      { id: 'rebuild', label: 'Modernize it', action: 'Modernize the factory instead', note: (s) => `${cost(s, 70)} of capex. About 0.1 pt of margin in every unit.`, says: ['Put money into the factory. The land will be worth more every year we wait.', 'Give me the money and I’ll make it the best plant we have. The river view is a bonus.'],
        does: (fx) => { capex(fx, 70); everyUnit(fx, (x) => shock(fx, x, 'margin', 0.0008)); } },
    ],
    pass: { label: 'Keep it', summary: 'Old factory kept running', says: ['Keep it as it is. Land doesn’t go bad.', 'Leave it running. It makes what nobody else in the network can.'] },
    turns: turns('what is in the ground', 'The first soil tests came back clean.', 'The first soil tests found solvent under the parking lot.', { sell: 0.4, partner: 1.2, rebuild: -0.5, pass: -0.7 }, 'What the city lets anyone build there.',
      { on: { cash: { sell: -0.7, rebuild: 0.5 }, cycle: { partner: 0.6, sell: -0.2 }, plants: { pass: 0.5, sell: 0.2 } }, fits: { lowCost: { rebuild: 0.7 }, cash: { sell: 0.8 }, acquirer: { sell: 0.5, partner: 0.3 }, premium: { pass: 0.6 }, innovation: { rebuild: 0.5 } } }),
  },
  patentForRent: {
    category: 'opportunity',
    advisers: ['cfo', 'coo'],
    weight: () => 0.45,
    text: (_s, c) => ({
      title: `${rivalName(_s, c)} wants to rent your patent`,
      subtitle: 'They’ve tried to copy it for three years.',
      headline: `${rivalName(_s, c)} asks to license a ${unitName(c.unitId)} patent`,
      body: `It is the one that makes your best seller last longer. They would pay every year for the right to use it. They would also stop trying to find a way around it.`,
      question: 'What to let them have',
    }),
    answers: [
      { id: 'world', label: 'Everywhere', action: 'License it to them everywhere', note: () => 'About 0.6 pt of unit margin from fees. Some of your customers will find theirs is just as good.', says: ['License it. Their factories would be working for us.', 'I don’t have the capacity to serve everyone who wants it. Let them pay us to.'],
        does: (fx, x, c) => { shock(fx, x, 'margin', 0.006); shock(fx, x, 'shareLoss', 0.022); toRival(fx, c.rivalId, x, 0.022 * ua(fx.s, x), 'wonBusiness'); } },
      { id: 'abroad', label: 'Only abroad', action: 'License it only where you don’t sell', note: () => 'About 0.1 pt of unit margin from fees, and no lost customers.', says: ['Only where we don’t sell. It’s found money.', 'Fine by me, as long as none of it comes back here in a container.'],
        does: (fx, x) => shock(fx, x, 'margin', 0.0012) },
      { id: 'swap', label: 'Swap patents', action: 'Trade it for one of theirs', note: (s) => `${cost(s, 20)} to use theirs. You both get better products.`, says: ['Ask for one of theirs in return. They have a coating I’d love to stop paying for.', 'Their process would save me a whole step. I’d trade for that.'],
        does: (fx, x) => { opex(fx, 20); shock(fx, x, 'volume', 0.012); shock(fx, x, 'shareLoss', 0.006); } },
    ],
    pass: { label: 'Refuse', summary: 'Patent kept to yourself', says: ['Refuse. The day they have it, we’re one of two.', 'It’s the reason customers wait for our trucks. I’d keep it.'] },
    turns: turns('how close they are to a way around it', 'An engineer who left {R} says they’re a year from a way around it.', 'An engineer who left {R} says they’ve given up on copying it.', { world: 1.1, abroad: 0, swap: 0.4, pass: -1.1 }, 'What {R} would do with it that you haven’t thought of.',
      { on: { plants: { world: -0.5, swap: 0.4 }, rival: { world: -0.5, pass: 0.3 }, cycle: { pass: 0.4 } }, fits: { cash: { world: 0.7 }, premium: { pass: 0.7, world: -0.6 }, innovation: { swap: 0.8 }, lowCost: { swap: 0.4 }, acquirer: { abroad: 0.7 } } }),
  },

  // ---------------------------------------------------------------- finance
  insurance: {
    category: 'finance',
    advisers: ['cfo', 'coo'],
    weight: () => 0.55,
    unit: false,
    text: () => ({
      title: 'Your insurance bill doubles',
      subtitle: 'After two fires at other companies’ plants.',
      headline: 'Insurers double the price of covering your plants',
      body: 'You haven’t claimed in six years. The insurer says that is exactly how the other two looked before their fires. You can pay, or carry more of the risk yourself.',
      question: 'How to cover the plants',
    }),
    answers: [
      { id: 'self', label: 'Insure yourself', action: 'Carry the risk yourself', note: (s) => `Saves about 0.1 pt of margin. A bad fire would cost ${cost(s, 120)}.`, says: ['Carry it ourselves. We’ve paid them for six years and got a calendar.', 'I’d back my plants against their spreadsheet.'],
        does: (fx) => { everyUnit(fx, (x) => shock(fx, x, 'margin', 0.0012)); later(fx, 'bigFire', 4, 0.35); } },
      { id: 'sprinklers', label: 'Make it safer', action: 'Refit the plants to earn a lower price', note: (s) => `${cost(s, 60)} of capex. Most of the increase goes away, and the plants run better.`, says: ['Refit the plants. It’s the only one of these where we own something afterwards.', 'New sprinklers, new wiring. I’ve been asking for both since I got here.'],
        does: (fx) => { capex(fx, 60); everyUnit(fx, (x) => shock(fx, x, 'health', 0.003)); } },
    ],
    pass: { label: 'Pay it', summary: 'Higher insurance bill paid', says: ['Pay it. I buy insurance so that I never have to be brave.', 'Pay it and let me run the plants. I don’t want to be the insurance company too.'],
      does: (fx) => everyUnit(fx, (x) => shock(fx, x, 'margin', -0.0004)) },
    turns: turns('what the inspector saw', 'The insurer’s inspector found nothing to fix at your three biggest plants.', 'The insurer’s inspector took a lot of photos of your wiring.', { self: 1.2, sprinklers: -0.8, pass: -0.2 }, 'What insurers will ask for next year.',
      { on: { plants: { self: 0.5, sprinklers: -0.3 }, cash: { sprinklers: 0.6, self: 0.3, pass: -0.2 } }, fits: { cash: { self: 0.7 }, premium: { pass: 0.7 }, lowCost: { self: 0.4, sprinklers: 0.4 }, acquirer: { pass: 0.8 }, innovation: { sprinklers: 0.5 } } }),
  },
  strongDollar: {
    category: 'finance',
    advisers: ['cfo', 'coo'],
    weight: (s) => 0.5 + (late(s) ? 0.2 : 0),
    unit: false,
    text: () => ({
      title: 'The dollar is up 9%',
      subtitle: 'Everything you sell abroad just got dearer.',
      headline: 'A strong dollar squeezes your sales abroad',
      body: 'A third of your sales are outside the country. Customers there now pay 9% more for the same box, or you take 9% less. Local makers have noticed.',
      question: 'How to handle it',
    }),
    answers: [
      { id: 'local', label: 'Local prices', action: 'Hold local prices and take the hit', note: () => 'About 0.25 pt of margin. You keep the customers, and win a few.', says: ['Hold the local price. Currencies turn. Customers who leave don’t.', 'Keep the price where it is. I need those orders to fill the lines.'],
        does: (fx) => everyUnit(fx, (x) => { shock(fx, x, 'margin', -0.0025); shock(fx, x, 'shareLoss', -0.004); }) },
      { id: 'hedge', label: 'Fix the rate', action: 'Lock in a rate for a year', note: (s) => `${cost(s, 30)} in fees. Nothing changes for a year, whichever way it goes.`, says: ['Fix it for a year. I’d like one number on this page to sit still.', 'A year gives me time to move some work closer to those customers.'],
        does: (fx) => { opex(fx, 30); everyUnit(fx, (x) => shock(fx, x, 'shareLoss', 0.002)); } },
      { id: 'make', label: 'Make it there', action: 'Move some production abroad', note: (s) => `${cost(s, 90)} of capex. In a year the dollar matters less, and it costs less to make.`, says: ['Make it where we sell it. Then the exchange rate is somebody else’s hobby.', 'I know a plant we could lease. Give me a year.'],
        does: (fx) => { capex(fx, 90); everyUnit(fx, (x) => shock(fx, x, 'shareLoss', 0.005)); later(fx, 'madeThere', 4, 0.75); } },
    ],
    pass: { label: 'Do nothing', summary: 'Prices abroad left to the dollar', says: ['Do nothing. It was down 7% two years ago and nobody called a meeting.', 'Leave it. My plants don’t know what a dollar is worth.'],
      does: (fx) => everyUnit(fx, (x) => shock(fx, x, 'shareLoss', 0.006)) },
    turns: turns('why the dollar is up', 'The dollar is up because of one nervous week in the markets.', 'The dollar has climbed for five quarters in a row.', { local: 0.6, hedge: 0.2, make: -1.2, pass: 0.7 }, 'Where the dollar goes next.',
      { on: { cash: { make: 0.6 }, plants: { local: 0.5, make: -0.2 }, cycle: { pass: -0.4, local: 0.3 } }, fits: { premium: { pass: 0.6 }, lowCost: { make: 0.8 }, cash: { hedge: 0.7 }, acquirer: { make: 0.4, hedge: 0.4 }, innovation: { hedge: 0.7 } } }),
  },

  // ---------------------------------------------------------------- cards that come back
  distributorRevolt: {
    category: 'customers',
    advisers: ['cmo', 'cfo'],
    returns: true,
    weight: () => 0,
    text: (_s, c) => ({
      title: 'Your distributors hit back',
      subtitle: 'They’ve moved you to the bottom shelf.',
      headline: `${u(c.unitId)} distributors push your products aside`,
      body: `Since you went online, three big distributors have stopped recommending you. One has a sign up: “Why pay us for advice, then buy it online?” You need them for the customers who don’t shop on a screen.`,
      question: 'How to answer them',
    }),
    answers: [
      { id: 'peace', label: 'Share the money', action: 'Pay distributors on online sales', note: () => 'About 0.35 pt of unit margin. They start recommending you again.', says: ['Pay them a share of what sells online near them. They want to be in it, not to end it.', 'It takes a bite out of the online margin. A price war on the shelf would take more.'],
        does: (fx, x) => shock(fx, x, 'margin', -0.0035) },
      { id: 'special', label: 'Their own range', action: 'Give distributors products of their own', note: (s) => `${cost(s, 30)}. They get something the online shop can’t sell.`, says: ['Give them something the website can’t have. That’s all they’re asking for.', 'A few new labels and boxes. I can fund that.'],
        does: (fx, x) => { opex(fx, 30); shock(fx, x, 'shareLoss', 0.01); } },
      { id: 'quit', label: 'Leave the shop', action: 'Pull out of the online shop', note: () => 'You lose the new sales. The distributors forgive you.', says: ['Pull it. I was wrong about how much they’d mind.', 'Cut it off. We’re paying for new customers with old ones.'],
        does: (fx, x) => shock(fx, x, 'volume', -0.015) },
    ],
    pass: { label: 'Sit tight', summary: 'Distributors left to cool off', says: ['Sit tight. They sell what people ask for, and people ask for us.', 'They need our products too. I’d let them find that out.'],
      does: (fx, x, c) => { shock(fx, x, 'shareLoss', 0.02); toRival(fx, c.rivalId, x, 0.02 * ua(fx.s, x), 'wonBusiness'); } },
    turns: turns('how much is selling online', 'Online orders have doubled since you started.', 'Online orders have gone flat since the first month.', { peace: 0.6, special: 0.5, quit: -1.2, pass: 0.3 }, 'How long distributors stay angry.',
      { on: { leader: { special: 0.6 }, rival: { pass: -0.6, peace: 0.4 } }, fits: { premium: { special: 0.7 }, lowCost: { pass: 0.7 }, cash: { quit: 0.7 }, innovation: { special: 0.6 } } }),
  },
  startupOffer: {
    category: 'opportunity',
    advisers: ['cfo', 'coo'],
    returns: true,
    weight: () => 0,
    text: (s, c) => ({
      title: 'Your old inventor calls',
      subtitle: 'The idea you turned down works.',
      headline: 'The company you backed has something to sell',
      body: `Her product works, and three ${low(c.unitId)} makers want it. You own a share of the company and she has called you first. Someone else has offered ${cost(s, 90)} for your share.`,
      question: 'What to do with your share',
    }),
    answers: [
      { id: 'buy', label: 'Buy the rest', action: 'Buy the whole company', note: (s) => `${cost(s, 130)} of capex. The product becomes yours: about 2.2% more unit volume over time.`, says: ['Buy the rest. We turned this down once, and I don’t want to do it twice.', 'I could have it on a line by the summer.'],
        does: (fx, x) => { capex(fx, 130); later(fx, 'inventionSells', 2, 0.75, { unitId: x }); } },
      { id: 'license', label: 'Get a license', action: 'Keep your share and license the product', note: (s) => `${cost(s, 25)}. About 0.8% more unit volume. Others can have it too.`, says: ['Take a license and keep the share. We win if she sells to us, and if she sells to them.', 'A license is enough. I don’t need to own the lab to use the recipe.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'volume', 0.009); } },
      { id: 'sell', label: 'Sell your share', action: 'Sell your share', note: (s) => `${cost(s, 90)} now, booked as a one-off gain.`, says: ['Sell. Three times our money in a year is what a good year looks like.', 'Cash in. My plants can’t switch to something new right now.'],
        does: (fx) => charge(fx, -90) },
    ],
    pass: { label: 'Hold on', summary: 'Share in the start-up kept', says: ['Hold on to it. If three makers want it now, more will next year.', 'No hurry. Let’s see it survive a real customer first.'] },
    turns: turns('who else is bidding', 'A rival has asked her for a price on the whole company.', 'The other bidders have all asked for more tests.', { buy: 1.1, license: -0.4, sell: 0.1, pass: -0.8 }, 'What it costs to make in volume.',
      { on: { cash: { buy: 0.6, sell: -0.6 }, stage: { license: 0.5, buy: 0.2 }, busy: { buy: 0.4 } }, fits: { innovation: { buy: 0.8 }, acquirer: { buy: 0.8 }, cash: { sell: 0.8 }, lowCost: { license: 0.6 }, premium: { license: 0.4, buy: 0.3 } } }),
  },
  banDecided: {
    category: 'legal',
    advisers: ['gc', 'cfo'],
    returns: true,
    weight: () => 0,
    text: (_s, c) => ({
      title: 'The ingredient is banned',
      subtitle: 'You have six months to get it out.',
      headline: `Regulators ban an ingredient in a third of ${unitName(c.unitId)}`,
      body: `You decided to wait. Now every maker in the industry wants the same replacement from the same two suppliers. Customers are asking when their products change.`,
      question: 'How to get it out',
    }),
    answers: [
      { id: 'rush', label: 'Rush it', action: 'Pay whatever it takes to switch now', note: (s) => `${cost(s, 80)}. Every product keeps selling.`, says: ['Switch now and pay the premium. Shipping a banned product, even once, is a different kind of problem.', 'It costs twice what it would have. Waiting longer costs three times.'],
        does: (fx, x) => { opex(fx, 80); shock(fx, x, 'margin', -0.001); } },
      { id: 'best', label: 'Best sellers', action: 'Switch only the best sellers', note: (s) => `${cost(s, 35)}. The rest of the products go: about 1% of unit volume.`, says: ['Switch the ones that matter and stop the others. It’s clean, and we can prove it.', 'I’d pay for the products that pay for themselves.'],
        does: (fx, x) => { opex(fx, 35); shock(fx, x, 'volume', -0.01); } },
      { id: 'partner', label: 'Ask a rival', action: 'Buy the replacement from a rival', note: () => 'Fast and cheap to start. About 0.4 pt of unit margin goes to them.', says: ['Buy theirs. It’s approved, it’s tested, and it’s legal on Monday.', 'No capital and no wait. I’ll take the thinner margin for a while.'],
        does: (fx, x, c) => { shock(fx, x, 'margin', -0.004); toRival(fx, c.rivalId, x, 0, 'wonBusiness'); } },
    ],
    pass: { label: 'Use the six months', summary: 'Banned ingredient phased out slowly', says: ['Use the full six months. That’s what they’re for.', 'I’d spread it over six months and lose a few orders on the way.'],
      does: (fx, x) => { opex(fx, 20); shock(fx, x, 'volume', -0.018); } },
    turns: turns('what customers are saying', 'Two big customers want the new version in writing by Friday.', 'Most customers haven’t noticed the ban.', { rush: 1.1, best: -0.3, partner: 0.3, pass: -1 }, 'Whether the replacement does the job.',
      { on: { cash: { rush: 0.6 }, plants: { rush: 0.4, partner: -0.4 }, cycle: { pass: -0.4 } }, fits: { premium: { rush: 0.7 }, lowCost: { best: 0.7 }, cash: { pass: 0.7 }, innovation: { rush: 0.4, partner: -0.4 } } }),
  },
  founderLeaves: {
    category: 'people',
    advisers: ['chro', 'cfo'],
    returns: true,
    weight: () => 0,
    text: (_s, c) => ({
      title: 'The founder has had enough',
      subtitle: 'She says you ruined it.',
      headline: `The founder you bought out wants to leave ${unitName(c.unitId)}`,
      body: 'You paid her to stay two years. She has sat through nine months of budget meetings and wants out. Her old sales team is waiting to see how you treat her.',
      question: 'What to say to her',
    }),
    answers: [
      { id: 'free', label: 'Let her run it', action: 'Let her run it her own way', note: () => 'She stays. Her business keeps its own rules, and some of the savings go.', says: ['Give it back to her to run. We bought it because it worked.', 'I lose some savings. I’d lose more customers.'],
        does: (fx, x) => { shock(fx, x, 'margin', -0.0012); shock(fx, x, 'volume', 0.003); } },
      { id: 'pay', label: 'Pay her more', action: 'Pay her more to finish her two years', note: (s) => `${cost(s, 30)}. She stays, and she isn’t happy.`, says: ['Pay her to finish. It buys us a year to win over her people.', 'I’ve seen the sales she brings in. Pay her.'],
        does: (fx, x) => { opex(fx, 30); shock(fx, x, 'health', -0.002); } },
      { id: 'team', label: 'Promote her team', action: 'Let her go and promote her sales manager', note: () => 'A clean break. A few customers leave with her.', says: ['Thank her, let her go, and put her sales manager in the job. That’s who the team watches.', 'The manager costs less and knows the same customers.'],
        does: (fx, x) => { shock(fx, x, 'volume', -0.004); talent(fx, 0.001); } },
    ],
    pass: { label: 'Hold her to it', summary: 'Founder held to her contract', says: ['She signed for two years. I’d hold her to it, kindly.', 'We paid for two years. I’d like two years.'],
      does: (fx, x) => { morale(fx, -0.5); shock(fx, x, 'volume', -0.008); } },
    turns: turns('whose side her team is on', 'Her sales team has threatened to leave with her.', 'Her sales team likes your pay and your benefits.', { free: 1, pay: 0.4, team: -1, pass: -0.8 }, 'Which customers she calls on her last day.',
      { on: { leader: { team: 0.5 }, cash: { pay: 0.7 }, busy: { team: 0.4, free: -0.3 } }, fits: { acquirer: { free: 0.7 }, lowCost: { team: 0.8 }, premium: { free: 0.5 }, cash: { pass: 0.8 }, innovation: { free: 0.4 } } }),
  },
};

const COMEBACKS: Record<string, Comeback> = {
  costsFell: { risk: { good: false, text: 'costs fall and you’re stuck with the old price' }, yes: (p) => `Raw-material costs fell. ${u(p.unitId)} is paying more than everyone else, for two more years.`, no: (p) => `Raw-material costs rose. Your three-year price is looking clever at ${u(p.unitId)}.`, does: (fx, x) => shock(fx, x, 'margin', -0.004), doesNot: (fx, x) => shock(fx, x, 'margin', 0.0005) },
  costsRose: { risk: { good: false, text: 'costs rise and you didn’t lock in' }, yes: (p) => `Raw-material costs rose, and you hadn’t fixed the price${(p.data ?? 1) < 1 ? ' on half of what you buy' : ''}. ${u(p.unitId)} margins slip.`, no: () => 'Raw-material costs stayed where they were. You didn’t need the fixed price.', does: (fx, x, n) => shock(fx, x, 'margin', -0.003 * (n.data ?? 1)) },
  stillDry: { risk: { good: false, text: 'the drought lasts and you pay again' }, yes: (p) => `The drought hasn’t broken. The water trucks at ${u(p.unitId)} are costing more every week.`, no: () => 'It rained. The water trucks have gone home.', does: (fx, x) => { opex(fx, 35); shock(fx, x, 'tempVolume', 0.02); shock(fx, x, 'volume', -0.005); } },
  waterRationed: { risk: { good: false, text: 'water is rationed and lines stop' }, yes: (p) => `The county rationed water. Half of ${u(p.unitId)}’s biggest plant stood still for weeks.`, no: () => 'It rained for nine days. The river is back.', does: (fx, x) => { shock(fx, x, 'tempVolume', 0.05); shock(fx, x, 'volume', -0.012); } },
  robotsRun: { risk: { good: true, text: 'the robots do what they promised' }, yes: (p) => `The robots at ${u(p.unitId)} are packing around the clock.`, no: () => 'The robots drop one box in twenty. People are packing beside them.', does: (fx, x, n) => shock(fx, x, 'margin', n.data ?? 0.005) },
  shortageHelps: { risk: { good: true, text: 'there is a shortage and only you can ship' }, yes: (p) => `The shortage came. ${u(p.unitId)} had full warehouses and took orders from everyone who didn’t.`, no: () => 'The shortage never came. You own a great deal of resin.', does: (fx, x) => shock(fx, x, 'volume', 0.016) },
  shortageHurts: { risk: { good: false, text: 'there is a shortage and you can’t ship' }, yes: (p) => `The shortage came. ${u(p.unitId)} lines stopped for want of raw material.`, no: () => 'The shortage never came.', does: (fx, x) => { shock(fx, x, 'tempVolume', 0.03); shock(fx, x, 'volume', -0.009); } },
  banLands: { risk: { good: false, text: 'the ban comes and you aren’t ready' }, yes: { card: 'banDecided' }, no: () => 'The regulator decided against a ban. Nothing has to change.' },
  banHalf: { risk: { good: false, text: 'the ban comes and you have to finish the job' }, yes: (p) => `The ingredient was banned. ${u(p.unitId)} already had a version without it, and finishes the switch.`, no: () => 'The regulator decided against a ban. Some customers prefer the new version anyway.', does: (fx, x) => { opex(fx, 25); shock(fx, x, 'volume', 0.003); } },
  newYard: { risk: { good: true, text: 'the new yard opens' }, yes: (p) => `${u(p.unitId)}’s new yard is open, in a town that sent a marching band.`, no: () => 'The new yard is stuck behind an endangered toad.', does: (fx, x) => shock(fx, x, 'volume', 0.014) },
  councilVote: { risk: { good: true, text: 'the town votes yes' }, yes: (p) => `The council voted yes by one vote. ${u(p.unitId)} gets its yard.`, no: () => 'The council voted no. The yard isn’t happening.', does: (fx, x) => shock(fx, x, 'volume', 0.009) },
  pricesOut: { risk: { good: false, text: 'customers find out what others pay' }, yes: () => 'Customers have seen each other’s prices. They have questions, and discounts in mind.', no: () => 'Nothing more has been heard of the leaked price list.', does: (fx) => { add(fx, 'credibility', -0.02); everyUnit(fx, (x) => { shock(fx, x, 'margin', -0.002); shock(fx, x, 'volume', -0.004); }); } },
  founderQuits: { risk: { good: false, text: 'the founder has had enough' }, yes: { card: 'founderLeaves' }, no: () => 'The founder you kept on is enjoying herself, and so are her customers.' },
  landPays: { risk: { good: true, text: 'the apartments sell' }, yes: (_p, s) => `The apartments on your old factory’s land sold out. Your share is ${cost(s, 260)}.`, no: () => 'The city turned down the apartments. You own a very clean field.', does: (fx) => charge(fx, -260) },
  bigFire: { risk: { good: false, text: 'a fire you aren’t covered for' }, yes: () => 'A fire destroyed a warehouse. You were your own insurer.', no: () => 'A year without a fire. Insuring yourself has paid off so far.', does: (fx) => { charge(fx, 120); everyUnit(fx, (x) => { shock(fx, x, 'tempVolume', 0.02); shock(fx, x, 'volume', -0.004); }); } },
  madeThere: { risk: { good: true, text: 'the plant abroad pays off' }, yes: () => 'You now make abroad what you sell abroad. The dollar can do what it likes.', no: () => 'The plant abroad is still waiting for its permits.', does: (fx) => everyUnit(fx, (x) => shock(fx, x, 'margin', 0.0022)) },
  inventionSells: { risk: { good: true, text: 'the invention sells' }, yes: (p) => `The idea you once turned down is ${u(p.unitId)}’s fastest seller.`, no: () => 'The product worked in her lab. It doesn’t work on your lines.', does: (fx, x) => shock(fx, x, 'volume', 0.025) },
};

const made = situationsOf(SITUATIONS);
const back = comebacksOf(COMEBACKS);
export const COMPANY_EVENTS = made.events;
export const COMPANY_STANCE = made.stance;
export const COMPANY_ADVICE = made.advice;
export const COMPANY_TURNS = made.turns;
export const COMPANY_COMEBACKS = back.defs;
export const COMPANY_RISKS = back.risks;
