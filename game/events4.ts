/**
 * More situations, part one (build 2B): customers, product, competitors and people. The other half is events5.ts, and how they are
 * written is situations.ts. As everywhere, the default is what happens if you let it ride, and no answer is right every time.
 */
import { CUSTOMERS, amt, customer, rivalName, ua, unitName, unitShort, type EventDef } from './events';
import { add, later, morale, price, shock, talent, toRival, type Fx } from './fx';
import { comebacksOf, cost, situationsOf, turns, type Comeback, type Situation } from './situations';

const u = unitShort;
const low = (id?: string) => unitShort(id).toLowerCase();
const opex = (fx: Fx, x: number) => add(fx, 'opex', amt(fx.s, x));
const capex = (fx: Fx, x: number) => add(fx, 'capex', amt(fx.s, x));
/** With one of your bigger customers. */
const withCustomer: EventDef['setup'] = (s, c, rng) => {
  const held = s.state.units.filter((x) => !x.gone && !s.state.config.units.find((k) => k.id === x.id)?.launched);
  c.unitId = (held[Math.floor(rng.next() * held.length)] ?? s.state.units[0]!).id;
  c.rivalId = s.rivals[Math.floor(rng.next() * s.rivals.length)]!.id;
  c.data = Math.floor(rng.next() * CUSTOMERS.length);
};
const everyUnit = (fx: Fx, f: (id: string) => void) => fx.s.state.units.forEach((x) => (x.gone ? null : f(x.id)));

const SITUATIONS: Record<string, Situation> = {
  // ---------------------------------------------------------------- customers
  exclusivity: {
    category: 'customers',
    advisers: ['cmo', 'cfo'],
    weight: () => 0.5,
    setup: withCustomer,
    text: (_s, c) => ({
      title: `${customer(c)} wants it all to itself`,
      subtitle: 'Bigger orders, if nobody else can buy it.',
      headline: `${customer(c)} asks for a ${low(c.unitId)} product nobody else can buy`,
      body: `${customer(c)} would raise its orders by a fifth if your newest ${unitName(c.unitId)} grade is sold only to them. Their competitors buy from you too, and they would find out.`,
      question: 'How exclusive',
    }),
    answers: [
      { id: 'years', label: 'Three years', action: 'Give them three years alone', note: () => 'About 1.8% more unit volume now. Some of their competitors may leave you.', says: ['Say yes for three years. Nobody else is offering to grow with us by a fifth.', 'A signed three-year order is worth more to me than a list of people who might buy.'],
        does: (fx, x) => { shock(fx, x, 'volume', 0.018); later(fx, 'snubbed', 2, 0.55, { unitId: x }); } },
      { id: 'year', label: 'One year', action: 'Give them a one-year head start', note: () => 'About 0.8% more unit volume now. Everyone else gets it next year.', says: ['One year is a head start, not a marriage. I can explain that to their competitors.', 'One year lets me see whether the extra orders are real before we promise more.'],
        does: (fx, x) => shock(fx, x, 'volume', 0.008) },
    ],
    pass: { label: 'Sell to everyone', summary: 'Product kept open to every customer', says: ['Sell it to everyone. I have five accounts asking for this grade, not one.', 'I don’t like one customer deciding who else we’re allowed to invoice.'],
      does: (fx, x) => later(fx, 'openSales', 2, 0.45, { unitId: x }) },
    turns: turns('who else wants the product', 'Two of {C}’s competitors have already asked for the new grade.', 'Nobody but {C} has asked for the new grade.', { years: -1.1, year: 0.1, pass: 1 }, 'What {C}’s competitors do when they find out.',
      { on: { cycle: { years: -0.5, pass: 0.4 }, stage: { year: 0.6, pass: 0.3 } }, fits: { premium: { year: 0.8 }, lowCost: { years: 0.7 }, cash: { years: 0.6 }, innovation: { pass: 0.7 } } }),
  },
  plantNextDoor: {
    category: 'customers',
    advisers: ['cmo', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    setup: withCustomer,
    text: (s, c) => ({
      title: `${customer(c)} wants you next door`,
      subtitle: 'They are building a new plant and want their supplier close.',
      headline: `${customer(c)} asks you to build beside its new plant`,
      body: `Their new plant will use a lot of ${low(c.unitId)} products, delivered by the hour. A line of your own beside it would cost ${cost(s, 140)}. A warehouse would do most of the job for less.`,
      question: 'How close to get',
    }),
    answers: [
      { id: 'line', label: 'Build a line', action: 'Build a line beside them', note: (s) => `${cost(s, 140)} of capex. About 2% more unit volume in three quarters, if their plant opens on time.`, says: ['Once our line is through their wall, nobody else gets in. I’d build it.', 'It’s real capital, but it comes with a customer who can’t easily leave.'],
        does: (fx, x) => { capex(fx, 140); later(fx, 'nextDoor', 3, 0.7, { unitId: x, data: 0.021 }); } },
      { id: 'depot', label: 'Warehouse', action: 'Open a warehouse nearby', note: (s) => `${cost(s, 25)}. About 0.6% more unit volume.`, says: ['A warehouse gets us there first. We can build later, when the trucks are full.', 'I can close a warehouse in a month. I can’t close a plant in a year.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'volume', 0.006); } },
      { id: 'share', label: 'Split the cost', action: 'Build it if they pay half', note: (s) => `${cost(s, 70)} of capex. They may say no.`, says: ['Ask them to pay half. If they want us that badly, they will.', 'Half their money means they have half the risk. That’s the only version I love.'],
        does: (fx, x) => { capex(fx, 70); later(fx, 'nextDoor', 3, 0.4, { unitId: x, data: 0.021 }); } },
    ],
    pass: { label: 'Stay put', summary: 'Customer served from where you are', says: ['Serve them from where we are. If they need us, our trucks can find them.', 'One customer’s building plans are not a reason to pour concrete.'],
      does: (fx, x, c) => { shock(fx, x, 'shareLoss', 0.005); toRival(fx, c.rivalId, x, 0.005 * ua(fx.s, x), 'wonBusiness'); } },
    turns: turns('how firm their plans are', '{C} has poured the foundations already.', '{C} has moved the opening date twice.', { line: 1.2, share: 0.2, depot: -0.6, pass: -0.8 }, 'How much {C} will really buy once it opens.',
      { on: { cash: { line: 0.6, share: -0.1 }, plants: { pass: 0.5 }, cycle: { line: 0.4, share: 0.2, pass: -0.3 } }, fits: { lowCost: { line: 0.6 }, premium: { depot: 0.9 }, cash: { share: 0.7, line: -0.6 }, acquirer: { share: 0.5 } } }),
  },
  lateOrders: {
    category: 'customers',
    advisers: ['cmo', 'cfo'],
    weight: (s) => 0.35 + 1.5 * Math.max(0, 0.95 - Math.min(...s.state.units.filter((x) => !x.gone).map((x) => x.health))),
    text: (_s, c) => ({
      title: `${u(c.unitId)} orders are three weeks late`,
      subtitle: 'You can’t ship everyone at once.',
      headline: `${unitName(c.unitId)} is three weeks behind on orders`,
      body: `A planning mistake left ${unitName(c.unitId)} short of finished goods. Someone will wait. The question is who, and what you do for them.`,
      question: 'Who gets shipped first',
    }),
    answers: [
      { id: 'big', label: 'Big accounts', action: 'Ship the biggest accounts first', note: () => 'The top ten stay happy. Smaller customers lose about 0.6% of unit volume.', says: ['Ship the big ones first. I can win back a small account. I can’t win back a tenth of the unit.', 'The top ten pay most of the bills. Look after them and take the hit on the rest.'],
        does: (fx, x) => shock(fx, x, 'volume', -0.006) },
      { id: 'fair', label: 'Everyone waits', action: 'Share the delay equally', note: () => 'Everyone is annoyed and nobody is abandoned. A big account may still leave.', says: ['Share it out and call every customer myself. Nobody forgives finding out they were last.', 'Equal delays mean no penalty clauses to argue about. I’ll take that.'],
        does: (fx, x) => { shock(fx, x, 'tempVolume', 0.02); later(fx, 'bigAccountLeaves', 2, 0.3, { unitId: x }); } },
      { id: 'rush', label: 'Buy it in', action: 'Buy product from other makers', note: (s) => `${cost(s, 45)}. Everyone gets their order, and some see who really made it.`, says: ['Buy it in and ship it. The customer needs product this week, not an apology.', 'It wipes out the profit on those orders. It keeps the customers who place them.'],
        does: (fx, x) => { opex(fx, 45); shock(fx, x, 'shareLoss', 0.002); } },
    ],
    pass: { label: 'First come', summary: 'Orders shipped in the order they came', says: ['First come, first served. It’s the one rule nobody can call unfair.', 'I wouldn’t spend anything. Three weeks late is embarrassing, not fatal.'],
      does: (fx, x) => { shock(fx, x, 'tempVolume', 0.02); shock(fx, x, 'shareLoss', 0.006); } },
    turns: turns('who is most upset', 'Your two biggest accounts have both asked for a meeting with you.', 'The loudest complaints come from small customers with nowhere else to go.', { big: 1.1, fair: -0.8, rush: 0.2, pass: -0.8 }, 'Which customers are too polite to complain.',
      { on: { cash: { rush: 0.7 }, plants: { fair: 0.5, pass: 0.5, rush: -0.3 }, rival: { big: 0.4, pass: -0.4 } }, fits: { premium: { rush: 0.7 }, lowCost: { big: 0.6 }, cash: { pass: 0.8 }, innovation: { fair: 0.6 } } }),
  },
  onlineShop: {
    category: 'customers',
    advisers: ['cmo', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.5 : 0),
    unit: 'consumer',
    text: (_s, c) => ({
      title: 'A big online shop wants to sell you',
      subtitle: `Your ${low(c.unitId)} distributors won’t like it.`,
      headline: `An online marketplace asks for your ${low(c.unitId)} range`,
      body: `It reaches buyers your distributors never call on. Your distributors found out before you did, and two of them have asked what it means for them.`,
      question: 'What to put online',
    }),
    answers: [
      { id: 'all', label: 'Everything', action: 'Put the whole range online', note: () => 'About 2% more unit volume. Your distributors may hit back.', says: ['Put it all online. Our distributors have had years to find these buyers.', 'New buyers, no sales calls. The numbers work even if a distributor sulks.'],
        does: (fx, x, c) => { shock(fx, x, 'volume', 0.02); later(fx, 'distributorsHitBack', 2, 0.5, { unitId: x, ...(c.rivalId ? { rivalId: c.rivalId } : {}) }); } },
      { id: 'basics', label: 'Only the basics', action: 'Sell only basic products online', note: () => 'About 0.7% more unit volume, at a slightly lower price.', says: ['Start with the basics. Those are the products our distributors complain about stocking anyway.', 'The basics have the least margin to lose. Try it there first.'],
        does: (fx, x) => { shock(fx, x, 'volume', 0.007); shock(fx, x, 'margin', -0.0005); } },
      { id: 'own', label: 'Your own shop', action: 'Open an online shop of your own', note: (s) => `${cost(s, 40)}. Slower, and you keep the customer’s name.`, says: ['Open our own. On their site we’re one line in a list. On ours we’re the shop.', 'It costs more up front, and nobody takes a cut of every sale after that.'],
        does: (fx, x) => { opex(fx, 40); later(fx, 'ownShop', 3, 0.55, { unitId: x }); } },
    ],
    pass: { label: 'Stay offline', summary: 'Online shop turned down', says: ['Turn it down. My distributors carry us because we don’t undercut them.', 'Every price on that site becomes the price in every negotiation.'],
      does: (fx, x) => shock(fx, x, 'shareLoss', 0.003) },
    turns: turns('how your distributors feel', 'Your biggest distributor has started selling online itself.', 'Your biggest distributor says it will drop you if you go online.', { all: 1.1, basics: -0.1, own: -0.5, pass: -0.9 }, 'Whether the online buyers are new, or yours already.',
      { on: { leader: { own: 0.7 }, price: { all: -0.2, pass: -0.3 }, busy: { own: 0.6 } }, fits: { lowCost: { all: 0.7 }, premium: { all: -0.7, own: 0.7 }, innovation: { own: 0.6 }, cash: { basics: 0.9 } } }),
  },

  // ---------------------------------------------------------------- product
  failedTrial: {
    category: 'product',
    advisers: ['cto', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.5 : 0),
    unit: 'electronics',
    text: (_s, c) => ({
      title: 'The big trial came back mixed',
      subtitle: 'It works in heat. It fails in the cold.',
      headline: `${unitName(c.unitId)}’s most important trial comes back mixed`,
      body: `Two years of work went into this product. It beat everything on the market in hot conditions and cracked in cold ones. Half of the market never sees the cold.`,
      question: 'What to do with it',
    }),
    answers: [
      { id: 'fix', label: 'Fix it', action: 'Send it back to the lab', note: (s) => `${cost(s, 40)}. It could add 2.5% more unit volume in a year, if the fix works.`, says: ['Give me a year. I know why it cracks, and nobody else is close.', 'We’ve paid for most of it already. The last part is the cheap part.'],
        does: (fx, x) => { opex(fx, 40); later(fx, 'fixWorks', 4, 0.55, { unitId: x }); } },
      { id: 'warm', label: 'Sell it warm', action: 'Launch it for hot conditions only', note: () => 'About 1% more unit volume now. Someone will use it in the cold anyway.', says: ['Launch it for what it’s good at. Half a market is still a market.', 'Sales this year beat a perfect product next year.'],
        does: (fx, x) => { shock(fx, x, 'volume', 0.011); later(fx, 'coldFailure', 2, 0.35, { unitId: x }); } },
      { id: 'sell', label: 'Sell the idea', action: 'Sell the technology', note: (s) => `About ${cost(s, 45)} now, booked as a one-off gain. The buyer will be a competitor.`, says: ['Sell it. I’d rather put my people on something we can finish.', 'Take the money. It’s the only certain number on this page.'],
        does: (fx, x) => { add(fx, 'charge', -amt(fx.s, 45)); shock(fx, x, 'shareLoss', 0.002); } },
    ],
    pass: { label: 'Stop it', summary: 'Product stopped after a mixed trial', says: ['Stop it. I hate saying that, but a product with a “but” in the name never sells.', 'Two years is enough. I’d close it and let the budget go somewhere else.'],
      does: (fx) => opex(fx, -8) },
    turns: turns('why it cracks', 'The lab has traced the cracking to one ingredient.', 'The lab has three theories about the cracking and no proof.', { fix: 1.2, warm: -0.2, sell: -0.7, pass: -0.8 }, 'How many buyers want a product with a warning on it.',
      { on: { leader: { fix: 0.6 }, cash: { fix: 0.4, sell: -0.7 }, stage: { warm: 0.6, pass: -0.3 } }, fits: { innovation: { fix: 0.8, sell: -0.6 }, premium: { fix: 0.4, warm: -0.6 }, lowCost: { warm: 0.8 }, cash: { sell: 0.8 } } }),
  },
  coDevelop: {
    category: 'product',
    advisers: ['cto', 'cfo'],
    weight: () => 0.5,
    setup: withCustomer,
    text: (_s, c) => ({
      title: `${customer(c)} offers to pay for research`,
      subtitle: 'They pay half, and own half.',
      headline: `${customer(c)} offers to share a ${low(c.unitId)} research project`,
      body: `They want a lighter, stronger product and will pay half of the cost of finding it. In return they would own half of whatever comes out, and see how your lab works.`,
      question: 'On what terms',
    }),
    answers: [
      { id: 'together', label: 'Share it', action: 'Do it together, own half each', note: (s) => `${cost(s, 15)}. A fair chance of 1.4% more unit volume in a year.`, says: ['Do it together. The best research starts with a customer who knows what’s wrong.', 'Half the cost and the first customer signed. That’s how research should look on my page.'],
        does: (fx, x) => { opex(fx, 15); later(fx, 'jointProduct', 4, 0.6, { unitId: x, data: 0.014 }); } },
      { id: 'alone', label: 'Do it alone', action: 'Pay for it all and own it all', note: (s) => `${cost(s, 45)}. The same chance, and twice as much to win.`, says: ['Pay for it ourselves. If it works, I want to sell it to everyone.', 'If it’s worth half of their money, it’s worth all of ours.'],
        does: (fx, x) => { opex(fx, 45); later(fx, 'jointProduct', 4, 0.5, { unitId: x, data: 0.025 }); } },
    ],
    pass: { label: 'Turn it down', summary: 'Research offer turned down', says: ['Turn it down. My lab isn’t for rent, and this would take my four best people.', 'I’d keep our know-how in our own building.'],
      does: (fx, x) => shock(fx, x, 'shareLoss', 0.002) },
    turns: turns('what else the project could be used for', 'Your sales team has six other customers for the same product.', '{C} is the only customer who needs it.', { alone: 1.1, together: -0.8, pass: -0.2 }, 'How much {C} will learn by watching your lab work.',
      { on: { cash: { alone: 0.6 }, busy: { together: 0.6, alone: 0.3, pass: -0.4 }, leader: { alone: 0.4 } }, fits: { innovation: { alone: 0.8 }, cash: { together: 0.7, alone: -0.6 }, premium: { together: 0.4, alone: 0.4 }, lowCost: { pass: 0.9 } } }),
  },
  longTail: {
    category: 'product',
    advisers: ['cto', 'cfo'],
    weight: () => 0.45,
    text: (_s, c) => ({
      title: `${u(c.unitId)} sells 4,000 products`,
      subtitle: 'Two in five of them hardly sell at all.',
      headline: `Two in five ${unitName(c.unitId)} products bring in 3% of sales`,
      body: `Every one of them needs a label, a place in the warehouse and a changeover on the line. Some are bought by customers who also buy your best sellers.`,
      question: 'What to do with the slow sellers',
    }),
    answers: [
      { id: 'cut', label: 'Drop them', action: 'Drop the slowest 1,500 products', note: () => 'About 2% of unit volume goes. Unit margin rises about 0.6 pt.', says: ['Drop them. My chemists spend a day a week keeping dead products alive.', 'Fewer products, longer runs, less stock. I’ve wanted this for years.'],
        does: (fx, x) => { shock(fx, x, 'volume', -0.02); shock(fx, x, 'margin', 0.006); } },
      { id: 'dearer', label: 'Charge more', action: 'Raise prices on the slow sellers', note: () => 'About 0.4% more on the unit’s average price. Some customers read it as a goodbye.', says: ['Charge what they cost. People who really need an odd grade will pay for it.', 'Price them properly and let the customers decide which ones die.'],
        does: (fx, x) => { price(fx, x, 0.004); shock(fx, x, 'shareLoss', 0.006); } },
      { id: 'merge', label: 'Merge them', action: 'Redesign them into 300 products', note: (s) => `${cost(s, 35)}. Unit margin rises about 0.3 pt in three quarters.`, says: ['Give me three quarters and I’ll make 300 products do the work of 1,500.', 'It costs more than cutting, but nobody gets a letter saying we’ve dropped them.'],
        does: (fx, x) => { opex(fx, 35); later(fx, 'rangeMerged', 3, 0.8, { unitId: x }); } },
    ],
    pass: { label: 'Keep them', summary: 'Full product range kept', says: ['Keep them. Some of our best sellers started as oddities somebody asked for.', 'They cover their own cost. I wouldn’t upset customers to tidy a list.'] },
    turns: turns('who buys the slow sellers', 'Most slow sellers go to customers who buy nothing else.', 'Most slow sellers go to your twenty best customers.', { cut: 1.2, dearer: 0.2, merge: -0.4, pass: -0.8 }, 'Which odd product a big customer can’t live without.',
      { on: { leader: { merge: 0.7 }, price: { dearer: 0.7 }, busy: { merge: 0.5 } }, fits: { lowCost: { cut: 0.8 }, premium: { pass: 0.5, dearer: 0.6, cut: -0.4 }, cash: { cut: 0.4, dearer: 0.5 }, innovation: { merge: 0.7 } } }),
  },
  aiLab: {
    category: 'product',
    advisers: ['cto', 'cfo'],
    weight: (s) => (s.quarter >= 3 ? 0.5 : 0),
    unit: false,
    text: () => ({
      title: 'Software that finds formulas',
      subtitle: 'It tried 10,000 recipes over a weekend.',
      headline: 'Your lab wants software that designs new products',
      body: 'In a test it found two promising recipes and hundreds of useless ones. Used well, it could save months on every project. Several rivals are said to be trying it too.',
      question: 'How to start',
    }),
    answers: [
      { id: 'team', label: 'Build a team', action: 'Hire a team and build your own', note: (s) => `${cost(s, 55)}. If it works, every unit grows faster from next year.`, says: ['Build it here. The recipes it learns from are the most valuable thing we own.', 'If this is how products get made now, I don’t want to rent it from somebody else.'],
        does: (fx) => { opex(fx, 55); later(fx, 'formulaTeam', 4, 0.55); } },
      { id: 'buy', label: 'Buy it', action: 'Buy the software', note: (s) => `${cost(s, 20)}. A smaller gain, sooner. The seller learns from your recipes.`, says: ['Buy it and put it on every bench by spring. My people will do the rest.', 'A license I can cancel is the right size of bet on something this new.'],
        does: (fx) => { opex(fx, 20); everyUnit(fx, (x) => { shock(fx, x, 'trend', 0.0005); shock(fx, x, 'pipeline', 0.02); }); } },
      { id: 'trial', label: 'One project', action: 'Try it on one project', note: (s) => `${cost(s, 6)}. You learn whether it works before you pay for it.`, says: ['Try it on the project that’s stuck. If it helps there, it helps anywhere.', 'Six months and one project. Then show me a product.'],
        does: (fx) => { opex(fx, 6); later(fx, 'trialPays', 3, 0.4); } },
    ],
    pass: { label: 'Wait', summary: 'Formula software left for later', says: ['Wait a year. The first version of anything is a teacher, and I have no time for lessons.', 'Every vendor says it saves months. I’d let our rivals find out.'] },
    turns: turns('whether your data is any use', 'Your lab has twenty years of clean test records.', 'Your lab’s test records are in 300 paper notebooks.', { team: 1.2, buy: 0.2, trial: -0.3, pass: -0.9 }, 'Which rival gets it working first.',
      { on: { leader: { team: 0.7, trial: -0.2 }, cash: { team: 0.5 }, busy: { team: 0.3, buy: 0.4, pass: -0.3 } }, fits: { innovation: { team: 0.8 }, lowCost: { buy: 0.7 }, premium: { trial: 0.6 }, cash: { pass: 0.7, trial: 0.3 } } }),
  },

  // ---------------------------------------------------------------- competitors
  attackAds: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: () => 0.5,
    text: (_s, c) => ({
      title: `${rivalName(_s, c)}’s ads name you`,
      subtitle: '“Holds twice as long as the leading brand.” That’s you.',
      headline: `${rivalName(_s, c)} runs ads against your ${low(c.unitId)} products`,
      body: `The ads show a side-by-side test. Your lab says the test used an old version of your product. The ads are everywhere at the industry’s biggest trade show.`,
      question: 'How to answer',
    }),
    answers: [
      { id: 'test', label: 'Prove it', action: 'Pay for an independent test', note: (s) => `${cost(s, 15)}. If you win it, you get customers back and then some. If not, everyone knows.`, says: ['Test it in public. I’ve seen our numbers, and I’d put them on a billboard.', 'An independent test is cheaper than a year of advertising.'],
        does: (fx, x) => { opex(fx, 15); shock(fx, x, 'shareLoss', 0.006); later(fx, 'publicTest', 1, 0.6, { unitId: x }); } },
      { id: 'ads', label: 'Hit back', action: 'Run ads of your own', note: (s) => `${cost(s, 40)}. Holds most of your customers. The shouting costs both sides.`, says: ['Answer it where they said it. Silence looks like agreement.', 'I don’t love ad wars, but losing share costs me more every quarter.'],
        does: (fx, x) => { opex(fx, 40); shock(fx, x, 'shareLoss', 0.001); } },
      { id: 'sue', label: 'Lawyers', action: 'Demand they pull the ads', note: (s) => `${cost(s, 10)} in fees. The ads may stop, and everyone will have read about them.`, says: ['Make them take it down. The test is false, and we can show it.', 'Lawyers cost a tenth of what the ads would.'],
        does: (fx, x) => { opex(fx, 10); shock(fx, x, 'shareLoss', 0.008); later(fx, 'adsPulled', 1, 0.5, { unitId: x }); } },
    ],
    pass: { label: 'Ignore it', summary: 'Rival’s ads left unanswered', says: ['Ignore it. Our customers use the product every day. They know what holds.', 'Every dollar we spend answering is a dollar they made us spend.'],
      does: (fx, x) => shock(fx, x, 'shareLoss', 0.009) },
    turns: turns('what your own tests say', 'Your own tests say your newest version beats {R}’s easily.', 'Your own tests say it’s close, and {R} wins on some surfaces.', { test: 1.3, ads: -0.4, sue: 0.1, pass: -0.7 }, 'How many buyers believed the ad.',
      { on: { rival: { ads: -0.6, sue: 0.5 }, trust: { pass: 0.4 }, cash: { ads: 0.5 } }, fits: { premium: { test: 0.6, pass: -0.3 }, lowCost: { pass: 0.8 }, innovation: { test: 0.6 }, cash: { sue: 0.8 } } }),
  },
  freeMachines: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: (s) => (s.quarter >= 1 ? 0.5 : 0),
    text: (_s, c) => ({
      title: `${rivalName(_s, c)} gives machines away`,
      subtitle: 'Free, if you buy their product for five years.',
      headline: `${rivalName(_s, c)} gives ${low(c.unitId)} customers free machines`,
      body: `The customer gets a new machine for nothing and signs up for five years of ${rivalName(_s, c)}’s product. Your sales team lost four accounts to it last month.`,
      question: 'How to answer',
    }),
    answers: [
      { id: 'match', label: 'Do the same', action: 'Give machines away too', note: (s) => `${cost(s, 90)} of capex. Your customers are signed up for five years as well.`, says: ['Match it. A machine on the customer’s floor is a fence around the account.', 'It’s capital with a five-year contract attached. I’ve approved worse.'],
        does: (fx, x) => { capex(fx, 90); shock(fx, x, 'shareLoss', -0.006); } },
      { id: 'lease', label: 'Rent them', action: 'Rent machines by the month', note: (s) => `${cost(s, 35)} of capex. Holds some accounts and earns a little margin.`, says: ['Rent them out cheaply. Plenty of buyers don’t want to be tied down for five years.', 'Rent means someone pays us for the machine. I like that part.'],
        does: (fx, x) => { capex(fx, 35); shock(fx, x, 'shareLoss', 0.004); shock(fx, x, 'margin', 0.0008); } },
      { id: 'open', label: 'Fits any machine', action: 'Make your product fit their machines', note: (s) => `${cost(s, 25)}. If it works, their free machines run on your product.`, says: ['Let them pay for the machines. We’ll make the product that runs in them.', 'They spend the capital, we sell the refills. If the lab can do it, that’s my favorite.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'shareLoss', 0.009); later(fx, 'fitsAny', 2, 0.5, { unitId: x }); } },
    ],
    pass: { label: 'Do nothing', summary: 'Free machines left unanswered', says: ['Leave it. The customers who sign for five years are the ones who haggled most.', 'Free machines are never free. I’d let them carry that on their balance sheet.'],
      does: (fx, x, c) => { shock(fx, x, 'shareLoss', 0.011); toRival(fx, c.rivalId, x, 0.011 * ua(fx.s, x), 'wonBusiness'); } },
    turns: turns('how good the free machines are', 'Customers say the free machines save them an hour a day.', 'Two of the free machines have broken down already.', { match: 1.1, lease: 0.1, open: -0.2, pass: -1.1 }, 'How many machines {R} can afford to give away.',
      { on: { cash: { match: 0.6 }, rival: { match: 0.4, pass: -0.5 }, leader: { open: 0.4 } }, fits: { innovation: { open: 1 }, lowCost: { lease: 0.6 }, premium: { match: 0.5 }, cash: { lease: 0.5, pass: 0.5, match: -0.5 } } }),
  },
  cheapCopy: {
    category: 'competitors',
    advisers: ['cmo', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    text: (_s, c) => ({
      title: `A budget version of ${u(c.unitId)}?`,
      subtitle: `${rivalName(_s, c)} has just launched one.`,
      headline: `${rivalName(_s, c)} launches a budget ${low(c.unitId)} brand`,
      body: `It is their usual product with fewer extras, at 20% less, under a new name. Some of your smaller customers have switched. Your best customers are watching to see what you do.`,
      question: 'Do you need one too',
    }),
    answers: [
      { id: 'launch', label: 'Budget brand', action: 'Launch a budget brand', note: (s) => `${cost(s, 25)}. About 2.5% more unit volume, at about 0.5 pt less unit margin.`, says: ['Launch our own. If someone is going to undercut us, it should be us.', 'It fills the plants. I’d watch that the good customers don’t trade down.'],
        does: (fx, x) => { opex(fx, 25); shock(fx, x, 'volume', 0.025); shock(fx, x, 'margin', -0.005); } },
      { id: 'better', label: 'Go better', action: 'Add more to the top product', note: (s) => `${cost(s, 35)}. Unit margin up about 0.3 pt. The small customers go.`, says: ['Go the other way. Let them have cheap, and make ours obviously better.', 'I’d rather sell fewer of something people will pay for.'],
        does: (fx, x) => { opex(fx, 35); shock(fx, x, 'margin', 0.003); shock(fx, x, 'shareLoss', 0.011); } },
    ],
    pass: { label: 'Hold steady', summary: 'Rival’s budget brand left alone', says: ['Hold steady. A second brand is a second sales team, and I have one.', 'A budget brand is easy to launch and very hard to stop. I’d wait.'],
      does: (fx, x, c) => { shock(fx, x, 'shareLoss', 0.007); toRival(fx, c.rivalId, x, 0.007 * ua(fx.s, x), 'wonBusiness'); } },
    turns: turns('who is switching', 'Two mid-sized customers have moved to the budget brand.', 'Only customers who never paid on time have moved to the budget brand.', { launch: 1.1, better: -0.2, pass: -0.9 }, 'How many of your own customers would trade down.',
      { on: { plants: { launch: 0.5 }, stage: { better: 0.6 }, cycle: { better: 0.5, launch: -0.4 } }, fits: { lowCost: { launch: 1 }, premium: { better: 0.9, launch: -0.8 }, innovation: { better: 0.6 }, cash: { pass: 0.8 } } }),
  },

  // ---------------------------------------------------------------- people
  fourDayWeek: {
    category: 'people',
    advisers: ['chro', 'cfo'],
    weight: () => 0.45,
    unit: false,
    text: () => ({
      title: 'Your people want a four-day week',
      subtitle: '4,100 of them signed a letter.',
      headline: 'Employees ask for a four-day week',
      body: 'The letter promises the same work in fewer days, for the same pay. A few companies say it worked. A few quietly went back.',
      question: 'Your answer',
    }),
    answers: [
      { id: 'offices', label: 'Offices only', action: 'Start with the offices', note: () => 'Morale up in the offices, down in the plants. No lost output.', says: ['Start with the offices, where nobody has to stand at a line. We can learn from that.', 'It costs me nothing I can measure, and I have looked.'],
        does: (fx) => { morale(fx, 1.5); talent(fx, 0.002); } },
      { id: 'all', label: 'Everyone', action: 'Try it everywhere for a year', note: () => 'Morale jumps and hiring gets easier. About 0.2 pt of margin goes on extra shifts.', says: ['Do it for everyone. Nothing else on my desk would make people this glad to work here.', 'I’ll swallow the shift cost if turnover falls the way they say it does.'],
        does: (fx) => { morale(fx, 6); talent(fx, 0.007); everyUnit(fx, (x) => shock(fx, x, 'margin', -0.002)); } },
      { id: 'pay', label: 'Pay instead', action: 'Offer a one-off bonus instead', note: (s) => `${cost(s, 35)}. A thank-you that isn’t a precedent.`, says: ['Pay a bonus and explain why. People can take a no if it’s said with respect.', 'A bonus ends. A four-day week never does.'],
        does: (fx) => { opex(fx, 35); morale(fx, 2.5); } },
    ],
    pass: { label: 'Say no', summary: 'Four-day week turned down', says: ['Say no, and say it yourself. A slow maybe would hurt more than a clear no.', 'We sell five days of output. I don’t see how we make it in four.'],
      does: (fx) => morale(fx, -2) },
    turns: turns('who signed the letter', 'Most of the names on the letter are engineers and planners.', 'Most of the names on the letter are plant operators.', { offices: 1.1, all: -1, pay: 0.2, pass: -0.1 }, 'Whether the same work really fits in four days.',
      { on: { morale: { pass: 0.8, all: -0.4 }, plants: { all: 0.6 }, cash: { pay: 0.6 } }, fits: { lowCost: { pass: 0.8, all: -0.7 }, premium: { all: 0.7 }, innovation: { offices: 0.7 }, cash: { pay: 0.6 } } }),
  },
  inventorLeaves: {
    category: 'people',
    advisers: ['chro', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    unit: 'electronics',
    text: (_s, c) => ({
      title: 'Your best inventor wants to leave',
      subtitle: 'To start a company, with an idea you turned down.',
      headline: `${unitName(c.unitId)}’s best inventor plans to start a company`,
      body: `Eleven of your patents carry her name. The idea she wants to build is one you said no to last year. She would rather leave as a friend.`,
      question: 'What to offer',
    }),
    answers: [
      { id: 'back', label: 'Back her', action: 'Invest in her company', note: (s) => `${cost(s, 30)} for a share of it. You’ll hear from her in about a year.`, says: ['Back her. The people who stay will notice how we treat the ones who go.', 'It’s a small ticket on somebody who has been right eleven times.'],
        does: (fx, x) => { capex(fx, 30); shock(fx, x, 'trend', -0.0005); later(fx, 'startupCalls', 4, 0.65, { unitId: x }); } },
      { id: 'lab', label: 'Give her a lab', action: 'Give her a lab of her own here', note: (s) => `${cost(s, 45)}. She stays, and works on her own idea.`, says: ['Give her the lab. We said no to the idea, not to her.', 'She’s cheaper to fund than to replace.'],
        does: (fx, x) => { opex(fx, 45); shock(fx, x, 'pipeline', 0.08); shock(fx, x, 'trend', 0.002); } },
      { id: 'hold', label: 'Hold her to it', action: 'Enforce her contract', note: (s) => `${cost(s, 6)} in fees. She can’t compete for a year. People will talk about it.`, says: ['Hold her to the contract she signed. If we don’t, nobody else’s means anything.', 'We paid for that knowledge. I’d protect it.'],
        does: (fx) => { opex(fx, 6); morale(fx, -1.5); } },
    ],
    pass: { label: 'Wish her luck', summary: 'Inventor left to start a company', says: ['Wish her luck and throw a party. Half of them come back.', 'People leave. I wouldn’t pay anyone for the privilege.'],
      does: (fx, x) => { shock(fx, x, 'pipeline', -0.06); shock(fx, x, 'trend', -0.001); } },
    turns: turns('what others think of her idea', 'Two venture funds have offered to back her.', 'Nobody outside has put money in yet.', { back: 1.2, lab: -0.3, hold: 0.1, pass: -0.7 }, 'Whether the idea you turned down was a good one.',
      { on: { stage: { lab: 0.7, pass: -0.2 }, morale: { hold: 0.6, pass: 0.4 }, cash: { back: 0.3, lab: 0.4 } }, fits: { innovation: { lab: 0.8 }, acquirer: { back: 0.8 }, lowCost: { pass: 0.8 }, cash: { hold: 0.7 }, premium: { lab: 0.4 } } }),
  },
  oneOffice: {
    category: 'people',
    advisers: ['chro', 'cfo'],
    weight: (s) => (s.quarter >= 2 ? 0.45 : 0),
    unit: false,
    text: () => ({
      title: 'Two labs, one job?',
      subtitle: 'They are 900 miles apart and don’t talk.',
      headline: 'Put your two research labs under one roof?',
      body: 'The labs do overlapping work and hardly share it. Moving them together would save money and start arguments. Past moves like this lost about a third of the people asked to move.',
      question: 'What to do with the labs',
    }),
    answers: [
      { id: 'move', label: 'One lab', action: 'Move everyone to one lab', note: (s) => `${cost(s, 50)} to move. Saves about 0.3 pt of margin for good. Some of the best won’t come.`, says: ['Move them. Two half-labs make each other lonely, and people do better work in company.', 'One building, one budget, one boss. The savings start next quarter.'],
        does: (fx) => { add(fx, 'charge', amt(fx.s, 50)); talent(fx, -0.01); morale(fx, -2); everyUnit(fx, (x) => shock(fx, x, 'margin', 0.003)); } },
      { id: 'swap', label: 'Swap people', action: 'Swap twenty people a year', note: (s) => `${cost(s, 15)}. Slow, and nobody has to sell a house.`, says: ['Swap people between them. Friendships will do more than an org chart.', 'It’s a travel budget. I can live with a travel budget.'],
        does: (fx) => { opex(fx, 15); talent(fx, 0.003); morale(fx, 0.5); } },
      { id: 'split', label: 'Split the work', action: 'Give each lab its own field', note: () => 'Saves about 0.1 pt of margin. A few projects lose their home.', says: ['Give each lab its own field. People want to be the best at something.', 'Stop paying twice for the same experiment. That’s all I need.'],
        does: (fx) => { morale(fx, -0.5); everyUnit(fx, (x) => shock(fx, x, 'margin', 0.0007)); } },
    ],
    pass: { label: 'Leave them', summary: 'Both labs kept as they are', says: ['Leave them. Those towns are why half of our chemists work for us.', 'The savings are real, but so is the list of people who would quit.'] },
    turns: turns('who would move', 'The lab’s ten best people all say they’d move.', 'The lab’s ten best people all have children in school.', { move: 1.3, swap: -0.5, split: -0.2, pass: -0.6 }, 'Who says yes and then resigns.',
      { on: { morale: { move: 0.5, swap: -0.2 }, busy: { move: 0.4, split: 0.4 }, leader: { swap: 0.5 } }, fits: { lowCost: { move: 0.8 }, innovation: { swap: 0.8, move: -0.4 }, premium: { pass: 0.5 }, cash: { split: 0.8 } } }),
  },
  fakedNumbers: {
    category: 'people',
    advisers: ['chro', 'cfo'],
    weight: (s) => (s.quarter >= 1 ? 0.4 : 0),
    text: (_s, c) => ({
      title: 'A plant manager faked the numbers',
      subtitle: 'Scrap was twice what the reports said.',
      headline: `A ${unitName(c.unitId)} plant manager hid two years of scrap`,
      body: `An accountant noticed. The money is small, and the manager is well liked. The accountant wants to know what you’re going to do, and so does everyone they have told.`,
      question: 'How to handle it',
    }),
    answers: [
      { id: 'open', label: 'In the open', action: 'Investigate every plant, openly', note: (s) => `${cost(s, 30)}. You find out how bad it is. So does everyone else.`, says: ['Do it in the open. People already know. They’re waiting to see if we do.', 'Check every plant. If one of them could hide this, I want to know who else did.'],
        does: (fx, x) => { opex(fx, 30); add(fx, 'credibility', 0.01); shock(fx, x, 'margin', 0.0015); } },
      { id: 'quiet', label: 'Quietly', action: 'Replace the manager quietly', note: () => 'Costs nothing now. It may get out.', says: ['Let him go quietly. Twenty years of good work counts for something.', 'The amount is too small for a headline. Deal with it and move on.'],
        does: (fx, x) => { shock(fx, x, 'health', 0.005); later(fx, 'coverUp', 2, 0.35, { unitId: x }); } },
      { id: 'second', label: 'Second chance', action: 'Keep the manager, with a warning', note: () => 'The plant stays steady. The accountant probably leaves.', says: ['Warn him and keep him. He was hiding a bad plant from us, not stealing.', 'He knows where the scrap comes from. Make him fix it.'],
        does: (fx, x) => { shock(fx, x, 'margin', 0.001); morale(fx, -1.5); } },
    ],
    pass: { label: 'Let audit do it', summary: 'Left to the yearly audit', says: ['Leave it to the audit team. It’s their job, and it keeps you out of it.', 'The auditors come in the spring. This will keep.'],
      does: (fx, x) => { morale(fx, -1); later(fx, 'coverUp', 2, 0.25, { unitId: x }); } },
    turns: turns('how many people knew', 'Four other managers knew about it.', 'Nobody else knew. The accountant is sure of it.', { open: 1.2, quiet: -0.9, second: -0.6, pass: -0.2 }, 'Whether other plants did the same.',
      { on: { trust: { quiet: -0.3, second: 0.5 }, morale: { second: 0.5, open: 0.2 }, busy: { open: 0.3, pass: -0.5 } }, fits: { premium: { open: 0.6 }, lowCost: { second: 0.8 }, cash: { quiet: 0.7 }, acquirer: { open: 0.4, quiet: 0.4 } } }),
  },
};

const COMEBACKS: Record<string, Comeback> = {
  snubbed: { risk: { good: false, text: 'the customers you shut out buy less from you' }, yes: (p) => `Customers who couldn’t buy the exclusive ${u(p.unitId)} product moved orders elsewhere.`, no: () => 'Nobody made a fuss about the exclusive product.', does: (fx, x) => shock(fx, x, 'volume', -0.02) },
  openSales: { risk: { good: true, text: 'other customers pick the product up' }, yes: (p) => `The ${u(p.unitId)} product you kept open to everyone is selling to three new customers.`, no: () => 'The product you kept open to everyone sells slowly.', does: (fx, x) => shock(fx, x, 'volume', 0.014) },
  nextDoor: { risk: { good: true, text: 'your line next door fills up' }, yes: (p) => `The customer’s new plant is open, and your ${u(p.unitId)} line next door is busy.`, no: (p) => `The customer’s new plant is delayed. Your ${u(p.unitId)} line next door has little to do.`, does: (fx, x, n) => shock(fx, x, 'volume', n.data ?? 0.02) },
  bigAccountLeaves: { risk: { good: false, text: 'a big account leaves over it' }, yes: (p) => `A big ${u(p.unitId)} account left over the late orders. They said others were treated better.`, no: () => 'The big accounts got over the late orders.', does: (fx, x) => shock(fx, x, 'volume', -0.015) },
  distributorsHitBack: { risk: { good: false, text: 'your distributors hit back' }, yes: { card: 'distributorRevolt' }, no: () => 'Your distributors grumbled about the online shop and carried on.' },
  ownShop: { risk: { good: true, text: 'your own shop catches on' }, yes: (p) => `Your own ${u(p.unitId)} online shop is busy, and you know every buyer’s name.`, no: () => 'Hardly anyone has found your online shop.', does: (fx, x) => shock(fx, x, 'volume', 0.017) },
  fixWorks: { risk: { good: true, text: 'the lab fixes it' }, yes: (p) => `The lab fixed the ${u(p.unitId)} product. It holds in the cold, and it’s selling.`, no: () => 'The lab couldn’t stop the product cracking in the cold. The project is over.', does: (fx, x) => shock(fx, x, 'volume', 0.025) },
  coldFailure: { risk: { good: false, text: 'someone uses it in the cold and it fails' }, yes: (p) => `A customer used the new ${u(p.unitId)} product in the cold. It cracked, and you pay for it.`, no: () => 'Nobody has used the new product in the cold. So far.', does: (fx, x) => { add(fx, 'charge', amt(fx.s, 30)); shock(fx, x, 'volume', -0.015); } },
  jointProduct: { risk: { good: true, text: 'the research turns into a product' }, yes: (p) => `The research project paid off. The new ${u(p.unitId)} product is shipping.`, no: () => 'A year of research, and nothing anyone wants to buy.', does: (fx, x, n) => shock(fx, x, 'volume', n.data ?? 0.014) },
  rangeMerged: { risk: { good: true, text: 'the smaller range runs cheaper' }, yes: (p) => `${u(p.unitId)} now makes 300 products where it made 1,500. The lines run cheaper.`, no: () => 'Customers keep asking for the old products. The smaller range saved nothing.', does: (fx, x) => shock(fx, x, 'margin', 0.0035) },
  formulaTeam: { risk: { good: true, text: 'the software team finds real products' }, yes: () => 'Your formula software found four products the lab had missed.', no: () => 'Your formula software has found nothing the chemists didn’t know.', does: (fx) => everyUnit(fx, (x) => shock(fx, x, 'volume', 0.008)) },
  trialPays: { risk: { good: true, text: 'the trial project finds something' }, yes: () => 'The formula software cracked the project you tried it on.', no: () => 'The formula software was no help on the project you tried it on.', does: (fx) => everyUnit(fx, (x) => shock(fx, x, 'volume', 0.003)) },
  publicTest: { risk: { good: true, text: 'you win the independent test' }, yes: (p) => `The independent test is out. Your ${u(p.unitId)} product won, and customers read it.`, no: () => 'The independent test is out. You came second.', does: (fx, x) => shock(fx, x, 'shareLoss', -0.012), doesNot: (fx, x) => shock(fx, x, 'shareLoss', 0.006) },
  adsPulled: { risk: { good: true, text: 'the ads come down' }, yes: () => 'Your rival took the ads down and printed a correction.', no: () => 'Your rival is still running the ads, now with a line about your lawyers.', does: (fx, x) => shock(fx, x, 'shareLoss', -0.008) },
  fitsAny: { risk: { good: true, text: 'your product runs in their machines' }, yes: (p) => `Your ${u(p.unitId)} product runs in your rival’s free machines. Customers noticed.`, no: () => 'Your product jams in your rival’s machines.', does: (fx, x) => shock(fx, x, 'shareLoss', -0.017) },
  startupCalls: { risk: { good: true, text: 'the company you backed makes something of the idea' }, yes: { card: 'startupOffer' }, no: () => 'The company you backed ran out of money. Your best inventor works for someone else now.' },
  coverUp: { risk: { good: false, text: 'it gets out that you kept it quiet' }, yes: (p) => `The faked ${u(p.unitId)} numbers got out, and so did the fact that you knew.`, no: () => 'Nobody has mentioned the faked numbers again.', does: (fx, x) => { morale(fx, -2.5); add(fx, 'credibility', -0.04); shock(fx, x, 'margin', -0.001); add(fx, 'charge', amt(fx.s, 15)); } },
};

const made = situationsOf(SITUATIONS);
const back = comebacksOf(COMEBACKS);
export const CUSTOMER_EVENTS = made.events;
export const CUSTOMER_STANCE = made.stance;
export const CUSTOMER_ADVICE = made.advice;
export const CUSTOMER_TURNS = made.turns;
export const CUSTOMER_COMEBACKS = back.defs;
export const CUSTOMER_RISKS = back.risks;
