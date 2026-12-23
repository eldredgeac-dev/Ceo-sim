/**
 * What each exec says when they back a choice the card's own lines (events*.ts, cards.ts) don't argue for.
 *
 * Every line argues from that exec's job: the CFO from cash, EPS and the guide; the CMO from accounts and
 * reps; the COO from lines, shifts and suppliers; the CTO from the lab and the pipeline; the General
 * Counsel from exposure; the CHRO from who stays and who leaves. No line is used twice (tests/advice.test.ts).
 *
 * Keys: an option id, 'pass', or for the sliding scales 'up' and 'down' (by the action's first word) and
 * 'any' (whatever isn't pass). The core levers come round often, so they carry a few lines, used in turn with the card's own.
 */
import type { Role } from './execs';

type Lines = Record<string, string | string[]>;

export const ADVICE: Record<string, Partial<Record<Role, Lines>>> = {
  // ---------------------------------------------------------------- core levers
  pricing: {
    cmo: {
      up: [
        'I’d go now. My reps can explain an increase once a year, so make it one worth the conversation.',
        'The accounts that buy on price alone have mostly gone. The ones we’d keep will pay this.',
        'Give me two weeks to brief the key accounts first and I can make this stick.',
      ],
      pass: [
        'Leave the list price alone. I have renewals open, and a price change restarts every one of them.',
        'Not this quarter. My reps have just stopped apologizing for the last change.',
        'Hold. Buyers have our price in their budgets, and that’s worth more to me than a point either way.',
      ],
    },
    cfo: {
      up: [
        'Raise it. A point of price drops straight to gross profit, and nothing else I have does that.',
        'Our input costs didn’t stand still, and neither should the price list. I’d take it.',
        'I’ve netted off the volume we’d lose, and we still come out ahead on EPS.',
      ],
      pass: [
        'I’d hold. I can forecast this margin, and I’ve guided on it.',
        'Hold. The volume that moves on a price change takes its gross profit along, and I don’t see us coming out ahead.',
      ],
      down: ['A cut costs margin on day one, but idle plants cost more. The volume covers it on my sheet.', 'I don’t say this often: cut. Fixed cost spread over more pounds beats a list price nobody pays.'],
    },
  },
  salesForce: {
    cmo: {
      up: ['There are accounts in this unit nobody has visited in a year. Give me the reps and I’ll fix that.', 'We lose bids because we answer them late. More people on the team would fix that.'],
      down: ['I’ll say it before you do: the bottom of my sales team isn’t earning its territory. Let me trim it.', 'Fewer reps, better accounts. Half of my team’s calls go to customers who never reorder.'],
      pass: ['My team is the right size for the leads we have. More reps would only split the same accounts.', 'Leave my team be this year. A rep takes months to learn a territory, and I’ve just got them settled.'],
    },
    cfo: {
      up: ['Each rep covers their cost within the year on my sheet. I’ll fund it and check every quarter.'],
      down: ['I’d take selling cost down before somebody asks about it on the call.', 'SG&A is the line I can still move this quarter, and sales spend is the biggest piece of it.'],
      pass: ['The sales budget pays for itself about as it stands. I’d spend my next dollar somewhere else.', 'I can’t make the payback work on more reps, or the savings work on fewer.'],
    },
  },
  rdBudget: {
    cto: {
      up: ['I’m turning down good ideas for lack of bench time. More money now is a launch I can name.', 'Our best chemists are splitting their weeks across four projects. Let me hire around them.'],
      down: ['I have projects nobody would miss. Let me close them myself before they eat another year.', 'Cut it, but let me choose. I’d rather run five programs properly than nine badly.'],
      pass: ['The lab is loaded about right. More money now would only buy me a queue for the test benches.', 'Keep it steady. Stop-and-start funding kills more programs than bad science does.'],
    },
    cfo: {
      down: ['R&D is above what this unit’s growth can justify. I’d bring it down and bank the EPS.', 'I’ve asked for launch dates on this spend twice. Until I get them, I’d cut it.'],
      pass: ['I’ve guided on this R&D number. Leave it where it is.', 'It’s in line with what the unit earns back. I have no reason to touch it.'],
      up: ['I’ll defend this one to the Street. R&D is the only cost here that turns into growth.', 'We can carry it. I’ll show it as investment, and I need launch dates to go with it.'],
    },
  },
  rdOpening: {
    cto: { trim: 'It hurts to say, but some of these programs are there because nobody dared stop them. I’d trim.' },
    cfo: {
      double: 'If we believe in Electronics, half a bet is the worst size. I’ll find the EPS elsewhere.',
      pass: 'The money is already in our run-rate, so keeping the bet doesn’t surprise anyone. A U-turn in your first year might.',
    },
  },
  capexBudget: {
    coo: {
      up: ['I’m turning away rush orders because the line can’t take them. Give me the machines.', 'New equipment runs with less scrap and fewer stops. I’d take all of it you’ll give me.'],
      down: ['I have slack on second shift. I can get another year out of what’s on the floor.', 'Trim it. Half of this list is nice to have, and my crews can’t install it all anyway.'],
      pass: ['The plan covers what’s wearing out. I don’t need more, and I wouldn’t want less.', 'Keep the schedule. My maintenance crews are booked around it already.'],
    },
    cfo: {
      down: ['Free cash flow is the number holders can’t argue with. Trimming here is how I protect it.'],
      pass: ['Capex matches depreciation about where it is. That’s a comfortable place to be.'],
      up: ['Rare for me, but spend it. These projects clear our cost of capital with room to spare.', 'We have the cash, and depreciation is easier to explain than lost orders.'],
    },
  },
  restructure: {
    coo: {
      'c0.1': 'Ten percent I can find in layers and reports, without touching anyone who runs a line.',
      'c0.25': 'Too many people approve things and too few make them. A quarter of the overhead can go, and the plants would run faster.',
      'c0.4': 'Cut once and cut deep. Three small rounds would have my supervisors looking over their shoulders for two years.',
      pass: 'We’re thin already. The next cut comes out of planning and quality, and I’d see it in scrap within months.',
    },
    cfo: {
      any: ['One charge, and the savings are in every quarter after it. That’s arithmetic I like.', 'Overhead has crept up as a share of sales. I’d reset it before the Street asks me why.'],
      pass: 'The charge lands now and the savings lean on people we’d have to hire back. I’d pass.',
    },
  },
  spareCash: {
    cfo: {
      buyback: ['Retire shares. It’s the one use of this cash whose return I can work out today.', 'Fewer shares means more EPS for everyone left. I have nothing on my list that beats it.'],
      paydown: ['Repay debt. It’s dull, it’s certain, and it means nobody at the bank gets a vote in the next downturn.', 'Take the interest line down while we have the cash. I’ll be glad of it when rates move.'],
      special: 'Send it to holders once and be done. No promise to keep, and no pile for an activist to point at.',
      pass: 'Keep it. Cash looks lazy right up to the quarter you need it.',
    },
    coo: {
      buyback: ['My plants are funded. If the cash has no job here, buy the stock and don’t invent me a project.', 'I’ve got no line that needs this money. I’d back the shares before I’d build something for the sake of it.'],
      paydown: ['Less debt means nobody freezes my capex the next time orders drop. That’s worth a lot on the floor.', 'Last downturn we stopped maintenance to pay interest. I’d like to not do that again.'],
      special: 'Hand it back. Money sitting around here turns into pet projects, some of them mine.',
      pass: 'Hold on to it. When a line goes down I need parts that week, not a loan committee.',
    },
  },
  leveredBuyback: {
    cfo: { pass: 'I won’t borrow for this. The EPS lift is small, and the interest is there every quarter.' },
    coo: {
      any: 'Orders are steady enough to carry the payments. Just promise me the maintenance budget isn’t the cushion.',
      pass: 'Borrow for a plant and I can show you what it makes. Borrow for stock and I can’t.',
    },
  },

  refinance: {
    cfo: {
      loan: ['Take the loan. I’d rather float down with the Fed than lock this rate in for ten years.', 'The bank is cheaper today, and I can move it into a bond when rates come to us.'],
      repay: ['Use the spare cash. Every dollar we repay is one less to refinance in a bad year.', 'Pay down what we can. The interest we save is the surest return on my desk.'],
      pass: ['Lock it in. I can plan ten years around a fixed coupon, and I can’t plan one around the Fed.', 'Sell the bond. The extra we pay over a loan is cheap insurance.'],
    },
    coo: {
      loan: 'If the loan is cheaper, take it. I can find uses for the difference in every plant.',
      repay: 'Clear it. Every dollar of interest is a dollar my maintenance crews don’t see.',
      pass: 'Fix the rate and leave it alone. I don’t want a Fed meeting deciding my capital budget.',
    },
  },
  dividend: {
    cfo: {
      up: 'We cover this with room to spare, and income funds pay up for a payout they can count on.',
      any: 'I’d set it here. It leaves enough cash for the debt and the programs we’ve already promised.',
      pass: 'Leave the payout. A dividend only makes news when it surprises people.',
    },
    coo: {
      any: 'Fine by me, as long as the equipment budget is counted before the checks go out.',
      pass: 'Keep it where it is. I’ve planned my capital projects around that number.',
    },
  },

  // ---------------------------------------------------------------- customers
  keyCustomer: {
    cmo: { match: 'Match it. Winning back an account this size takes years, and we’d pay more than 8% to do it.', pass: 'Let them walk. An account that shops us every year ties up my best people.' },
    cfo: { match: 'I’ve priced losing them, and it’s worse. That volume carries a lot of fixed cost, so I’d match.' },
  },
  competitorPriceCut: {
    cmo: { match: 'Match it before the quotes go out. Once a buyer has switched, it’s a year before I’m back in the room.' },
    cfo: { match: 'Matching costs me a slice of revenue. Losing the accounts costs me the gross profit on all of it.' },
  },
  distributorMerger: {
    cmo: { concede: 'They own the shelf. Pay for our place on it now, before they’ve picked a favorite.', pass: 'Merged distributors spend a year fighting each other. I’d keep calling on both and give nothing away.' },
    cfo: { direct: 'I’d fund our own channel. It’s one cost up front, against better terms we’d be paying forever.' },
  },
  customerBankruptcy: {
    cmo: { writeoff: 'I like these people, but my reps should be filling that volume with somebody who can pay.', pass: 'Stop shipping. I can’t ask other customers to pay on time while we carry one who can’t.' },
    cfo: { ship: 'Secured terms put us near the front of the line. I’d keep the volume and watch the collateral every week.' },
  },
  bigContract: {
    cfo: { sharp: 'Thin, but it fills capacity we’re already paying for. I can live with this margin if the plant is full.', pass: 'Win it or lose it, we’d spend five years explaining the margin. I’d sit this out.' },
    gc: {
      sharp: 'A certain win on terms we write ourselves. A contested bid gives their lawyers the pen.',
      standard: 'Bid normally. A five-year fixed low price is the kind of contract I end up trying to get us out of.',
      pass: 'Five years, one customer and penalties for late delivery. I’d rather we didn’t sign that.',
    },
  },
  paymentTerms: {
    cmo: { pass: 'Refuse. They re-bid every time a new CFO arrives, and they come back when the other supplier ships late.' },
    cfo: { accept: 'The carrying cost is a rounding error next to the account. Accept, and I’ll fund it with our own payables.' },
  },
  privateLabel: {
    cmo: { pass: 'I’ve spent ten years getting end customers to ask for us by name. I’m not printing someone else’s on the box.' },
    cfo: { accept: 'It’s lower margin, but it’s new gross profit on lines we already own. I’d take it.' },
  },
  customerAudit: {
    cmo: {
      plan: 'Get a plan in their hands this week. Their buyer needs something to show upstairs.',
      fix: 'Fix it for real. Every other customer’s auditor will ask the same questions, and I’d like a good answer.',
      pass: 'They audit every supplier hard and then stay. I’d talk to the buyer, not the auditor.',
    },
    cfo: { fix: 'Pay for the fix. The orders they’ve moved are worth more than it costs.', pass: 'I don’t see the money coming back on this one. They’re using the audit to spread their orders anyway.' },
  },

  // ---------------------------------------------------------------- competitors
  rivalStumbles: {
    cmo: { hire: 'Take the engineers. My reps win accounts with better products, and that’s who makes them.', pass: 'Their customers will call us anyway. I’d rather pick up the phone than look like we’re circling.' },
    cfo: {
      hire: 'Sign-on money is a small check for skills we’d otherwise spend years building.',
      blitz: 'Fund the push. Customers cost far less to win when somebody else has just lost them.',
      pass: 'We’d be buying customers who go home once the recall is over. I’d save the money.',
    },
  },
  rivalLaunch: {
    cmo: { follow: 'A discount buys me one quarter. Something better to sell buys me the account.', pass: 'Hold course. Samples aren’t orders, and our customers have a process built around our product.' },
    cfo: {
      discount: 'Two percent off one product is a cost I can contain. Losing the flagship isn’t.',
      follow: 'I’d fund the answer. It’s a one-time spend, and a price cut never comes back.',
      pass: 'I wouldn’t spend on this until I see it in our orders. So far it’s a press release and some samples.',
    },
  },
  rivalCapacity: {
    cmo: { service: 'They’ll sell on price because the plant is empty. I’ll sell on who ships by Friday.', pass: 'Leave it. A new plant takes a while to run well, and customers will find that out for us.' },
    cfo: { lock: 'I’d give a little price for three years of volume I can put in a forecast.' },
  },
  newEntrant: {
    cmo: { premium: 'Let the 15%-cheaper buyers go. They were never ours, and my best reps are wasted on them.', pass: 'Their warehouse is new and their service is a phone number. Let’s see who actually switches.' },
    cfo: {
      premium: 'Losing the low end lifts the unit’s margin. That’s the easiest trade on my desk.',
      fight: 'Those grades carry overhead. Defend them, or the specialty business has to pay for the whole plant.',
      pass: 'I can’t find the volume loss in our numbers yet, so I wouldn’t give up price to stop it.',
    },
  },
  priceSignal: {
    cmo: { follow: 'When the other side goes first, my reps have the easiest price talk of their careers. Go the whole way.', half: 'Raise by half. My reps can tell every customer we’re the ones who held back.' },
    cfo: { pass: 'I’d take their volume at today’s margin. It’s already a good margin.' },
  },
  rivalMerger: {
    cmo: { talent: 'I can’t outsell a merged giant with the same catalog. Get me the people who’d change it.', pass: 'Watch for now. Their reps will be quoting anything to hold accounts until the dust settles.' },
    cfo: {
      customers: 'A small budget, and I can count the accounts at the end of it. Approved, as far as I’m concerned.',
      talent: 'Hire them. It’s the cheapest thing on this page and it keeps paying.',
      pass: 'Their integration is their problem. I wouldn’t make it our expense.',
    },
  },

  // ---------------------------------------------------------------- supply
  supplierSpike: {
    coo: { surcharge: 'Pass it on. I can’t engineer 12% out of resin, and a second source won’t help me this quarter.', pass: 'Absorb it. Changing resin mid-year means requalifying every line that runs it.' },
    cfo: {
      dual: 'One supplier with all the leverage is a cost that only goes up. I’d pay once to end it.',
      surcharge: 'It’s their cost, and it belongs on the invoice. Otherwise it’s 1.2 points out of my gross margin.',
      pass: 'I can cover it this year. What I can’t cover is a drop in volume on top of it.',
    },
  },
  deferMaintenance: {
    coo: { defer: 'I walked the line last week. It’ll hold a year if we watch the bearings, and I need the output now.' },
    cfo: { upgrade: 'We’re paying for the downtime either way. Spend the extra while it’s off and the savings start in two quarters.', pass: 'Do it on schedule. I’ve budgeted a shutdown. I haven’t budgeted a breakdown.' },
  },
  capacityCrunch: {
    coo: { overtime: 'I have crews asking for the hours. Weekends get product out the door while we see if this lasts.' },
    cfo: { expand: 'Sold out is the best reason to build I’ll ever hear. The orders are there to pay for it.' },
  },
  energySpike: {
    coo: {
      hedge: 'Lock it in. I can’t schedule the furnaces around the morning gas price.',
      surcharge: 'My ovens burn what they burn. If we can’t use less of it, we have to charge for it.',
      pass: 'We’ve ridden out cold snaps before. I’ll shift the heavy runs to nights and wait.',
    },
    cfo: { surcharge: 'Gas went up, so the invoice goes up. I’d rather explain a surcharge than a margin miss.', pass: 'Futures say it’s over within a year. I wouldn’t pay a premium or annoy a customer over that.' },
  },
  logistics: {
    coo: { reroute: 'I’ve used the Gulf before. It’s slower, but the lines keep turning and I won’t be flying resin.', pass: 'I have about three weeks of material on site. I’d run it down before I pay anybody’s panic rates.' },
    cfo: { reroute: 'It protects most of the quarter for a fraction of the airfreight bill. That’s the one I’d pay.', air: 'Fly it. A lost shipment costs me the gross profit and the guide.' },
  },
  supplierDistress: {
    coo: { pass: 'I’ve wanted a second source on that additive for years. Let’s qualify one and stop worrying about their bank.' },
    cfo: { buy: 'At this price we pay less for the company than a quarter of missed shipments would cost. Buy it.' },
  },
  itOutage: {
    coo: { pass: 'My team knows how to run on paper, and IT knows this system. Strangers in the server room would slow both.' },
    cfo: { patch: 'Patch it. I’d put real money into replacing that system, not into nursing it.', pass: 'The orders are late, not lost. I wouldn’t pay contractor rates to hurry them.' },
  },
  plantOutage: {
    coo: { rebuild: 'I’m not bolting this back together so it can seize again in six months. Rebuild it.', pass: 'I can move the urgent orders to other lines and fix this one at a sane pace.' },
    cfo: { rebuild: 'If we’re paying for downtime, I want a newer line at the end of it.', expedite: 'Every week down is revenue I’ve guided to. Get the parts on a plane.', pass: 'The quarter is dented already. I wouldn’t spend that much to polish it.' },
  },

  // ---------------------------------------------------------------- product and R&D
  qualityDefect: {
    cto: {
      recall: 'My lab found the failure and I can’t tell you which units will show it. Bring them all back.',
      field: 'We know the cause and we have the fix. My engineers can do it at the customer’s site.',
      pass: 'The failure mode is slow and we can see it coming. Give the lab a quarter of data before we act.',
    },
    cfo: {
      recall: 'A charge we choose is one number, once. I’d take it over a string of them.',
      field: 'The field fix is a third of the recall’s cost. I’d reserve for the rest and hope not to use it.',
      pass: 'No injuries and no claims yet. I wouldn’t book a charge for something we’re still measuring.',
    },
  },
  productLaunch: {
    cto: { launch: 'It works. The last fifth of the trials would tell me what I already know. Ship it.', pass: 'It works in my lab, not in a customer’s plant. I’d sooner shelve it than put our name on it now.' },
    cfo: { launch: 'The development money is spent. Revenue is the only thing left to get out of it.', refine: 'A little more testing to better the odds on a big launch bill. I’ll sign that.', pass: 'I’ve run the launch at half the volume, and it doesn’t earn back its cost. Shelve it.' },
  },
  patentExpiry: {
    cto: { price: 'The next version isn’t ready, and rushing chemistry gets people hurt. Use price until it is.', pass: 'A copy of our old formula is still our old formula. I’d keep my chemists on what comes next.' },
    cfo: {
      nextGen: 'Restarting the clock on our best earner is cheap insurance.',
      price: 'Give up three points now, or a quarter of the volume later. I’d take the three points.',
      pass: 'It’s had a good run and it’s paid for. I’d collect what’s left and not spend to defend it.',
    },
  },
  greenLine: {
    cto: { pilot: 'I want it on two real production lines before I promise a third. A pilot gets me the data.', pass: 'The plant-based version still loses on cure time. I don’t want customers meeting it yet.' },
    cfo: { launch: 'A year’s head start is when the margins are made. If we’re doing this, do it whole.', pass: 'Neither customer has named a price. Until one does, I’m not writing a check.' },
  },
  techLicense: {
    cto: { pass: 'Their process is clever, but it’s university-clever. My team can get most of the way there without it.' },
    cfo: { exclusive: 'If it cuts cycle times by a third, I don’t want to read about it in a competitor’s results.' },
  },
  smartService: {
    cto: { partner: 'I have chemists, not coders. Let a software firm build it and I’ll make the sensors work.', pass: 'It would take my best people off the pipeline to build something we’ve never built.' },
    cfo: { build: 'Reorders that place themselves are the steadiest revenue I could ask for. Own all of it.' },
  },
  university: {
    cfo: { lab: 'It’s a one-time check with ten years of recruits behind it. I’ve signed worse.', pass: 'I can’t put a date or a dollar on what comes back, so I’d pass.' },
    coo: {
      lab: 'Build it next to my pilot line’s people. Ideas that start near a plant are the ones we can actually make.',
      fund: 'Sponsor a few projects, and let me pick one about scrap rates.',
      pass: 'I’ve got process problems my own engineers could solve with that money.',
    },
  },

  // ---------------------------------------------------------------- people
  unionContract: {
    chro: { pass: 'I’ve sat across from this local before. They ask for six and settle nearer three if we stay calm.' },
    cfo: { generous: 'I’ve priced a strike. Three years of peace at 6% is the cheaper line.' },
  },
  hiringFreeze: {
    chro: {
      freeze: 'If we freeze, freeze everyone. The moment one team is exempt, everybody else knows where they rank.',
      targeted: 'Protect engineering. Those are the offers I can’t get accepted twice.',
      pass: 'I have candidates who’ve already given notice elsewhere. Freeze now and recruiters will tell that story for years.',
    },
    cfo: { pass: 'It’s a one-quarter saving, and we hire them all back at higher salaries. I’d leave it.' },
  },
  talentPoach: {
    chro: { retain: 'Forty percent raises start conversations at every desk. Get grants in front of the rest this week.' },
    cfo: { sue: 'Legal fees stop when the case does. Matching their pay never stops.', retain: 'A round of grants against two years of R&D already spent. That’s an easy one.', pass: 'If they’re worth 40% more to someone else, I can’t make that bid pay here.' },
  },
  safetyIncident: {
    chro: { pass: 'I’ve been to the hospital and to the line. The crew wants to get back to work, not sit through a program.' },
    cfo: {
      standDown: 'A week of output is a number I can explain. A second injury isn’t.',
      investigate: 'Look hard at this one line and fund what it finds. That’s in proportion.',
      pass: 'The insurer is handling the claim. I wouldn’t add cost before we know the cause.',
    },
  },
  engagement: {
    chro: { raise: 'They named workload, but they’re leaving for pay. Start with the thing we can fix by Friday.', pass: 'We ran this survey in our worst month. I’d ask again before we spend on the answer.' },
    cfo: { raise: 'Each person who quits costs me more than a raise would. On operations, I’d pay it.', pass: 'A survey score isn’t a cost yet. When turnover moves, I’ll find the money.' },
  },
  attritionWave: {
    chro: { pass: 'The ones who wanted to go have mostly gone. Chasing the rest with money teaches people to resign loudly.' },
    cfo: { raise: 'We’re paying for this already, in recruiters and training. I’d rather pay it as wages.', pass: 'Replacement hires start at today’s market rate, not above it. I can absorb the churn.' },
  },
  viralReviews: {
    chro: { pr: 'Tell our side, with real employees and no script. Silence is what candidates read as guilt.', pass: 'Answer one post and you’ll be answering posts all year. I’ll talk to the team it came from.' },
    cfo: { pr: 'It’s a small check, and it’s over by next quarter. I’d keep it to that.', townhall: 'If recruiting gets harder, my payroll line is where it shows. Fund the fixes.', pass: 'I’ve never seen a post move our orders. I wouldn’t spend on it.' },
  },
  unionDrive: {
    chro: { fight: 'If the floor votes, I lose the chance to fix things with them directly. I’d make our case, hard.', pass: 'Stay neutral. However the vote goes, I have to work with these people the next morning.' },
    cfo: {
      listen: 'A third of a percent on payroll costs less than a first contract. Fix the shifts.',
      fight: 'One bill now, against a cost base we’d be negotiating for good.',
      pass: 'I’d put a contract in the forecast and move on. Fighting it costs money and settles nothing.',
    },
  },
  topWorkplace: {
    chro: { celebrate: 'They earned this one. Thank the people who are here before we chase the ones who aren’t.', pass: 'Post it on the careers page and leave it. The minute we spend money on it, it looks bought.' },
    cfo: { celebrate: 'It’s cheap for something people will remember. I’ve approved worse bonuses.', recruit: 'Recruiting will never be cheaper than while they’re calling us.', pass: 'It’s free publicity. I’d keep it free.' },
  },
  underwaterGrants: {
    chro: {
      cash: 'Cash is something people can count tonight. Another option grant is one more promise.',
      refresh: 'A fresh grant gives people three more years of reasons to stay. Cash gives them one.',
      pass: 'People here aren’t staying for the options. I’d work on their managers first.',
    },
    cfo: { refresh: 'It costs shares, not cash, and the expense spreads over three years. I can guide around that.' },
  },
  wageWar: {
    chro: {
      match: 'The warehouse down the road is hiring at our gate. Match it, or I’ll be training strangers by next quarter.',
      bonus: 'A stay bonus gets me through this hiring season without rewriting every pay grade.',
      pass: 'Warehouse jobs turn over fast. Half of the people who leave will ask to come back.',
    },
    cfo: { match: 'Turnover on the lines costs me yield as well as recruiting. A raise is the smaller number.' },
  },
  strike: {
    chro: { temps: 'I don’t like it, but the talks go nowhere while they think we can’t run without them.' },
    cfo: {
      temps: 'Temps are expensive for a quarter. Signing away margin is expensive for years.',
      settle: 'Every week out hands customers to a rival, and I can’t buy those back. Settle.',
      pass: 'Strike pay runs out before our cash does. I’d wait.',
    },
  },

  // ---------------------------------------------------------------- legal
  cyberAttack: {
    gc: { pay: 'I’ve checked the group and we can pay lawfully. Every day dark is another late-delivery clause triggered.' },
    cfo: {
      experts: 'Hire the firm. I need to certify these books, and I can’t do that from a spreadsheet.',
      pay: 'I hate it, but I’ve set the ransom against two weeks of lost orders, and it’s the smaller number.',
      pass: 'Restore from the backups. That’s what we bought them for, and it’s the cheapest way out.',
    },
  },
  regulation: {
    gc: { exit: 'You can’t be fined for a line you don’t run. Closing it ends the exposure.', pass: 'A proposed rule isn’t a rule. Most get softened in the comment period, and I’d file ours.' },
    cfo: {
      comply: 'I can depreciate scrubbers. I can’t depreciate a fine.',
      exit: 'That line barely earns its keep, and now it wants capital. I’d close it.',
      pass: 'I wouldn’t put that much capex behind a rule that’s 18 months away and may not pass.',
    },
  },
  tariffs: {
    gc: {
      reshore: 'Trade law changes with every election. Supply on our own soil is the one position I don’t have to defend.',
      price: 'Our contracts have a tariff clause. Use it now, because it gets harder to invoke with every shipment.',
      pass: 'There’s an exclusion process and I’d like to try it. Until then, change nothing we’d have to unwind.',
    },
    cfo: {
      reshore: 'Capital once, margin back in three quarters. I’d take that over paying a tax forever.',
      price: 'Put it on its own line on the bill. When the tariff goes, the line goes, and our price never moved.',
      pass: 'It’s 0.6 points, and every rival has it too. I’d carry it and leave price alone.',
    },
  },
  esgPush: {
    gc: {
      commit: 'Put a real plan in writing. Vague promises are what holders sue over.',
      report: 'Disclose what we measure and promise nothing yet. A published target is a liability with a date on it.',
      pass: 'We have no duty to answer a letter. If it comes to a vote, we argue it there.',
    },
    cfo: { pass: 'That’s the price of a plant upgrade. I wouldn’t spend it on a letter.' },
  },
  exportControls: {
    gc: { localize: 'Made there and sold there means no license to lose. It’s the cleanest answer I have.', pass: 'One mislabeled shipment is a criminal matter. For 2% of volume, I’d walk away.' },
    cfo: {
      localize: 'It ties up capital, but it brings the revenue back and keeps it.',
      license: 'Legal fees to keep the revenue alive are a fair ticket, even with a quarter’s gap.',
      pass: 'It’s 2% of one unit. I can cover that faster than we could win it back.',
    },
  },
  controlWeakness: {
    gc: { remediate: 'Fix it and write down that we fixed it. I don’t want to defend an email saying we argued.', pass: 'Accept it and disclose it in our own words. It’s the version of this I can defend.' },
    cfo: { contest: 'I know these ledgers. The items are late, they aren’t wrong, and I’ll show the auditors why.', pass: 'Let them write it up. We’ll catch up on the reconciliations with the people we have.' },
  },

  // ---------------------------------------------------------------- finance and capital
  takeoverRumor: {
    cfo: { engage: 'A public price on the company tells holders what I’ve been telling them for a year.', defend: 'A lowball bid in a weak market is how holders lose. I’d make them negotiate.', pass: 'I’m not guiding on a rumor. We report in a few weeks, and the numbers can answer.' },
    gc: { engage: 'The board has a duty to hear a real offer. Saying so now is the safest sentence we have.', defend: 'Put the defenses up before there’s a bid. Afterward, every one of them gets litigated.' },
  },
  taxPlanning: {
    cfo: { pass: 'The Street backs out tax savings anyway. I’d spend my credibility on something else.' },
    coo: {
      full: 'If the patents are taxed less abroad, that’s money for the plants. I just need to know who signs for what.',
      light: 'Take the credits. Most of them are for work my engineers have already done.',
      pass: 'I don’t want my plant managers filling in transfer-price forms for a paper move.',
    },
  },
  activist: {
    cfo: { engage: 'I’ve read their deck, and some of it is on my own list. Take the good parts and it stops being a fight.', pass: 'Their buyback would use up our borrowing room for years. I’ll take that argument to the holders.' },
    coo: {
      buyback: 'Give them the buyback. It gets them out of here before they start touring my plants.',
      engage: 'Let them see the floor. They’ll find a few savings I’ve been asking for, too.',
      pass: 'They’ve never run a plant, and two board seats won’t teach them. I’d fight it.',
    },
  },
  creditWatch: {
    cfo: { plan: 'No buybacks and no deals for a year is a promise I can keep, and the agency will believe it.', pass: 'We’re still covering interest comfortably. I’d show the agency the next two quarters, not a gesture.' },
    coo: {
      dividend: 'If somebody has to take a cut, better the dividend than my maintenance budget.',
      plan: 'A year without deals suits me. My plants could use a stretch with nothing new bolted on.',
      pass: 'Agencies rate the last downturn. The lines are busy, and that will show up in the ratios.',
    },
  },
  shortReport: {
    cfo: { sue: 'They’ve called my books false. I’d put that in front of a judge.', pass: 'Our next results are the rebuttal. Answering now only gets their report read.' },
    coo: {
      sue: 'My shipping records say they’re wrong. I’ll hand them to the lawyers myself.',
      open: 'Let people walk the warehouses. The stock on the shelves is what we say it is.',
      pass: 'My plants ran the same this morning as yesterday. I wouldn’t give this another hour.',
    },
  },

  // ---------------------------------------------------------------- opportunities
  acquisitionTarget: {
    cfo: { full: 'At the full price it still beats what our own capex earns, and we don’t get to bid twice.', pass: 'I can’t reach that price without heroic synergies, and I’d be the one explaining them.' },
    gc: {
      full: 'A clean offer they’ll accept closes fast. A bidding war gets leaked, second-guessed and sued over.',
      low: 'Bid low, with a full set of warranties. Family businesses have things in the filing cabinet.',
      pass: 'I’ve seen the first disclosures, and I’d want six more months of digging. We won’t be given six.',
    },
  },
  stimulus: {
    cfo: { bid: 'Federal money is slow, but it doesn’t go bankrupt. I’d pay the bid costs.', gearUp: 'Five years of funded demand is about the best backing a capex plan can have.' },
    coo: {
      bid: 'Let me run the bid. We make the grades they’ll specify, and I can show it on the floor.',
      gearUp: 'It takes me two quarters to add output, and that’s when the orders land. Start now.',
      pass: 'Show me an order and I’ll add a shift. I won’t hire for a bill.',
    },
  },
  commodityDrop: {
    cfo: { split: 'Bank half of it and spend half on share. That holds up even if costs bounce.', share: 'Costs like these get competed away within a year. I’d trade them for accounts while they’re worth something.' },
    coo: {
      split: 'A little more volume would even out my schedules, and we’d still keep half the gain.',
      share: 'I’ve got open hours on the lines. Give customers the savings and I’ll fill them.',
      pass: 'Resin that falls 8% can climb 8%. Keep the gain, so I’m not begging for budget when it does.',
    },
  },
  jointVenture: {
    cfo: { jv: 'They bring the plants and we bring know-how we’ve already paid for. I like that split.', license: 'License it. That’s income this year with no capital and no partner to consolidate.', pass: 'Half of a venture is all of the headaches in my consolidation. I’d decline.' },
    coo: {
      jv: 'I’ve seen their plants, and they’re good. I could learn as much from them as they would from us.',
      license: 'Send them the recipe and I keep my engineers here. A joint plant would take my best ones.',
      pass: 'Our process works because of how my people run it. I don’t want to teach that to somebody else’s shift.',
    },
  },
  grant: {
    cfo: { big: 'Somebody else is paying more than a third of a capex plan. I’d take as much of that as they’ll give.' },
    coo: { pass: 'Five years of promising headcount at every plant ties my hands on the first bad quarter.' },
  },
  integration: {
    cfo: {
      push: 'We paid for synergies, and I haven’t seen one yet. Fold them in and let’s get started.',
      invest: 'A proper team protects what we paid for. A write-down would cost a great deal more.',
      pass: 'I’d leave their P&L alone for a while. It was healthy before we started helping.',
    },
    gc: {
      push: 'Get them onto our contracts and our policies now. Two rulebooks is where claims come from.',
      invest: 'Their salespeople are leaving with the customer list. A proper team gets the non-competes signed.',
      pass: 'We made the family promises about independence. Moving too fast could breach them.',
    },
  },
};

/** The advice lines for a choice: by its id, else by which way a sliding scale moves, else whatever isn't passing. */
export function adviceFor(kind: string, who: Role, choice: string, action: string): string[] {
  const t = ADVICE[kind]?.[who];
  if (!t) return [];
  const way = choice === 'pass' ? undefined : action.startsWith('Raise') ? t.up : action.startsWith('Cut') ? t.down : undefined;
  const x = t[choice] ?? way ?? (choice === 'pass' ? undefined : t.any);
  return x === undefined ? [] : Array.isArray(x) ? x : [x];
}
