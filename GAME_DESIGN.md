# Working title: **The Street**: a CEO / CFO career simulator

*Design doc v0.2, Dec 20, 2026. Built with Claude Code. Phone-first, also playable in a desktop browser.*

---

## 1. Pitch

You build a career as a CEO. At each company you run things quarter by quarter: grow business units, allocate capital, keep good people, hire the C-suite, buy and sell businesses, and manage Wall Street. Each tenure is scored on **total shareholder return (TSR) vs. peers**. Your reputation and skills carry over, so you can stay, jump to a competitor or take over a different company in a new sector.

## 2. Design pillars

1. **Quick by default, deep on demand.** A normal quarter takes about 2–3 minutes and asks for at most 3–5 decisions. Every system has a sensible default run by your executive, and you step in only where you want to.
2. **Every decision is a trade-off.** Good decisions never feel free: beat now vs. invest for later, buyback vs. M&A, retention grants vs. dilution, cost cuts vs. morale.
3. **Cause and effect are always explained.** After every quarter, the results slides (§3b) say what drove growth, how the business did, and what your decisions did to it. The stock comes last. This prevents a pile of numbers with no story.
4. **Complexity unlocks with scale.** A small company has few systems turned on. More appear as you grow (see §3).
5. **Readable on a phone.** Lesson from the WWI playtest: big cards, one decision per screen, no fiddly controls.

## 3. Complexity budget (the most important section)

The risk is building something too deep to actually play. These rules prevent that:

| Rule | How it shows up |
|---|---|
| **Delegation** | Every system (people, capital, IR) has an owner exec with an "auto" policy. A strong exec runs it well, a weak one runs it badly. Overriding is optional. |
| **Cadence** | Quarterly: decision cards, the results, a word from the board. **Annual:** goals with the board and guidance for the year (§4, §10), the capital plan, the people plan (raise, bonus, equity pool, culture), BU strategy review, bets on end markets (§5.4), board review. Most heavy planning happens 1 out of 4 turns. |
| **Abstraction** | No individual employees and no headcount plan: the company has one morale and one talent level. Individuals exist only in the C-suite, as one president per business and as a bench of four (§9.4). |
| **Card cap** | Three slots a quarter (an Investor Day, §10, comes on top, once every three years): the **strategy slot** (initiatives, §3a), **one core lever** (pricing, budgets, a bond coming due; capital returns moved to the yearly capital plan in build 2; guidance and the board's goals are one yearly screen) and **one situation**. The yearly bets are drafted for you and run unless you change them. An early warning (§9.4) takes the situation slot. Later milestones may raise this, never above 5. Everything else is "Ops Room" (optional). |
| **What matters first** | The briefing puts the two or three decisions with the most at stake first (`game/priorities.ts`). After the first quarter of a year a third needs more at stake to be shown. The rest wait behind one tap, "Your team can handle N more", each showing who handles it if you leave it; the Decisions tab always lists them. This only sets the order: no choice is removed or changed. |
| **One point a screen** | Each screen leads with one thing, and details open on a tap. The company you work for sets the logo and colors everywhere. At 760 px wide, screens use two columns. |
| **Progressive unlock** | Startup/small cap: 1–2 BUs, no bonds, no activists. Mid cap: bond market, tuck-in M&A, credit rating. Large cap: activists, big M&A, spin-offs, the full analyst roster. |
| **Kill test** | If playtesting shows a system rarely changes decisions, it gets merged or cut. |

**First-time tips** (`app/src/tips.ts`): one short tip the first time you open each main screen, never again. Turn them off on any tip, or off and on again on the Team tab.

**Target play feel:** a quarter in under 2 minutes on autopilot, 2–3 minutes played normally, or 5+ minutes if you go deep. A 10-year career takes about 60–90 minutes across several sessions.

## 3a. Core features: steer, see, learn (core pass 2)

Playtest feedback after the fun pass: too repetitive (too many union and bid cards), choices felt like a random
generator, and the player only reacted and never steered. These four features are the core loop, not extras.
Every later system plugs into them.

### Strategic initiatives (the proactive layer)

- A **Strategy screen** with a menu of 16 multi-quarter programs, split into *In one business* and *Across the company*: pricing excellence, lean ops / 80-20
  simplification, a new product push in a chosen unit, entering a new region, sales force expansion,
  digital/IT modernization, a cost reset, a working capital focus, a bolt-on M&A program, an R&D platform bet,
  plant automation, a customer experience program, sales execution, investing in employees and growth, a company-wide product push
  and international expansion. The last three company-wide ones overlap a unit program (sales, product, region): running one leaves its
  twin 70% fresh. Going abroad also adds 35 to the integration load, and strain raises its odds of failing.
- Each has an **upfront and a per-quarter cost**, a **duration of 2–8 quarters**, **milestones**, one **gate**
  where it can fail (its failure risk), and an **expected payoff** that lands through the same engine levers as
  everything else (price, volume, share, margin, SG&A, working capital, pipeline, growth). The realized payoff
  varies around plan, so a completed program usually pays, but not always. Each row of the menu leads with that payoff in EPS, biggest first. The rivals run programs of their
  own (§16), so running programs keeps pace with the peer group; choosing and running them well gets ahead. As they improve, customers
  expect more from you too: each unit you own loses 0.285 pt of gross margin a quarter, leveling off near 2.9 pts (`RIVAL_PRESSURE`).
- **Gains last (core pass before M5).** A program's margin and SG&A gains stay in the cost structure instead of
  fading, so most programs earn their cost back within two to three years. The menu shows when each should pay
  back and what it adds to EPS by the end of your tenure, on its owner's read (`game/payback.ts`); running and
  finished programs show EPS so far and the quarter they paid back. One started in the last year rarely
  pays back.
- **Freshness (strategy depth).** Each program has a freshness of 0–100% in each unit (company programs have one). A run
  that finishes uses up half of what was there, and the next run pays out at freshness × plan: about 50% for a second run
  straight after, 25% for a third. It comes back over 10 quarters. The menu shows it once it is below 100%, with the
  quarter it is fully back; the details say what a run started now would find. Failed and killed programs use none.
- **Price fatigue** works the same way on the core pricing lever. Customers add up the raises of the last four quarters,
  so each further raise inside a year loses more share. The card says how much more, and when they will have forgotten.
- **Management bandwidth:** 2 slots in year 1, 3 after. The Juggler perk (§8) adds one. Choosing what *not* to
  do matters.
- **Start, scale up or kill** any program at the start of a quarter. Scaling costs 60% more a quarter for 40%
  more payoff and a little less risk. Killing stops the costs; what was already delivered stays.
- Initiatives take **one of the three card slots** each quarter (the strategy slot), so there are fewer pure
  reactions.
- The briefing shows a **progress bar and the next milestone** for each running program.
- The Street treats announced program spend like R&D above baseline: it models the cost in consensus and
  partly looks through it in valuation, more so when it trusts management.

### Operating scoreboard

The Company tab is a KPI dashboard with **8-quarter sparklines**: revenue and orders, book-to-bill and backlog,
sales pipeline, R&D pipeline (programs by stage, with expected launch quarter and revenue), gross margin, SG&A %
of revenue and SG&A growth vs revenue growth, R&D % of revenue, capex, free cash flow, and net debt/EBITDA.

A metric turns **amber or red** when it drifts outside the [BENCHMARKS.md](BENCHMARKS.md) industrial range
(research §15: gross margin 30–42%, SG&A 14–21%, R&D 2–4.5%, capex 3–6%, FCF 6–15% of revenue, leverage
1.0–2.8x) or moves the wrong way **3 quarters running** (for example "SG&A growing faster than revenue for 3
quarters", or "R&D at 5.8% of revenue, above the 2–4.5% industrial range").

### Measured, never estimated

Each active decision and initiative is measured by **re-running the seeded game without that one choice**: same world, same
cards, same everything else. The results screens (§3b) show what came out.

### A bigger, balanced situational deck

- **About 85 situational cards** in 8 categories: customers, supply chain, people, product & R&D, competitors, regulatory & legal, finance &
  capital, and opportunities & good news. Each has 2–3 real choices and a default, and some lead to a follow-up card later.
- **Caps:** union and labor cards at most once every 6 quarters; bids (acquisition targets, contract bids,
  takeover approaches, supplier buyouts) at most once every 4. **Never the same category twice in a quarter or two quarters running**,
  and at most 2 of a category in any 6 quarters.
- **Repeats:** no situation comes back within 14 quarters, and one you have seen is a third as likely as one you haven't. The core levers wait
  too: pricing 2 quarters, R&D 3, sales 4, overhead 9, and 11 before the same question about the same unit. A lever that comes
  back says when you last decided it and what you chose. A freed slot goes to a second situation, so there are never more than two cards.
- **All of it goes with you to a new job** (`StartState.seen`), and so does the wait between Investor Days (at least 8 quarters).
- Consequences of past choices still come back as their own cards (taking the situation slot) or as headlines.

## 3d. No obvious answers (as built, build 2B)

- **What it turns on** (`game/angles.ts`, `game/turns.ts`). Every situation, and the pricing and sales levers, turns on two to five facts: a clue
  that reads one of two ways each time the card comes up, your main strategy, and some of debt, orders, morale, who would run it, the plants, recent
  prices, how busy the team is, what the rival can afford, how the business is growing, and how far investors trust you. Each makes some answers turn out better and others
  worse. The card lists them in plain words. It doesn't say how much each one counts.
- **Leaders have blind spots.** Each role leaves some facts out of its numbers (the CFO: morale, plants, growth, who runs it), and one of the two advisers
  misses the clue unless they are very good. The card says what each leaves out, and their ranges really do leave it out. A fact the forecaster
  missed is marked "Not in Nikolai's forecast" beside it: it says what to weigh, never which answer it favors.
- **The team's pick waits behind a tap.** The card shows each leader's reasons, the ranges, and what nobody knows. "See what the team would do"
  opens the picks. The briefing says who decides if you don't, not what they would choose.
- **Forecasts look ahead.** An executive who can see the hidden risks counts what a choice may bring back, by its odds (`game/expected.ts`).
- **New situations** are written in one place each (`game/situations.ts`, `events4.ts`, `events5.ts`).
- **Measured with** `npm run cards`: the likely best answer to every card at 32 companies and eight moments. No card should have one answer best more than 75% of the time.

## 3b. Choices → company → EPS → stock (as built)

One chain, every quarter, with the same choices at each step. All of it comes from the **choice ledger**
(`game/ledger.ts`): the game is replayed without each choice (cards, programs, unit postures, the people plan, the capital plan, the team,
guidance), and the difference is kept for every quarter of the tenure as revenue and the lines of EPS.

**The results are earnings slides, then one page on how they were taken** (`game/deck.ts`, `app/src/screens/Deck.tsx`, `Reaction.tsx`).
You swipe or tap through them, or tap "Skip to summary".
- **What kind of quarter it was** (`game/show.ts`) picks the cover picture and the slide that comes first: a record (highlights), a miss
  (margin and EPS), a big deal (sales), a launch (products), a recession (cash) or a steady quarter. Slides that add least that quarter are
  dropped, so a deck is never longer than before.
- **An ordinary quarter opens on 3 to 5 slides** (`shortDeck`): the cover, your groups, why EPS moved, a deal or campaign if there is one, and the one slide that
  fits the kind of quarter. How the year is going comes halfway and at year-end, and the cash at year-end. "See all 9" opens the rest, and a past deck always shows all.
- **Cover:** one headline, on the company's own logo and colors (`app/src/brand.tsx`; `vivid` holds the bolder set and the group colors,
  checked for color blindness), with a picture for the kind of quarter.
- **Five report styles** (`report` in `brand.tsx`, looks in `deck.css`): industrial, tech, shareholder letter, holding company and consumer.
  Each company wears one. Only the looks differ; every style shows the same facts.
- **Highlights:** sales and adjusted EPS as trend lines, then organic growth, margin and free cash flow against last year.
- **Sales:** a donut of sales by group, a table with each group's growth, and what volume, price and deals added, with the named cause. Currency isn't
  simulated, so it isn't on the slide.
- **Products:** one to three invented products a quarter, each with a name and small logo of its company's own (`data/products.ts`). They
  stand for something real in the game: a program that launched, a platform or venture that failed (a flop, with what it cost), or the group
  that grew fastest. The game doesn't track sales by product, so a best seller shows its group's growth and says so. News from a venture goes here too.
- **Groups:** one bubble chart of growth against margin. Tap a group for what drove its volume (`game/volume.ts`).
- **Costs:** where each $1 of sales went over five quarters, matching "Where the money goes" to the dollar.
- **Main strategy:** what it added or cost each quarter and in all, and how much of the company is lined up behind it.
- **Margin and EPS:** the deck's only waterfall. Last year to now, by your biggest choices, the smaller ones in one bar that opens, and what wasn't you.
- **Cash:** where it came from and where it went.
- **The year:** each board goal against where it should be by now, and a gauge for the full-year guide. A near miss the board lets go still reads "Just short".
- **Notes name the real cause** (an end market, a program, a rival, a leader). Causes too small to list share one line that names the biggest of them ("30 smaller choices, led by Working capital focus"), so every slide adds up.
- **How they took it:** the stock and why, your P/E against the rivals', analysts who changed their rating, and the board. The board leads when it
  warns you. If you skipped the slides, the quarter's main numbers come first.
- Every deck is kept in the save as it was shown (`decks`), and reopens from the Company tab. Decks go with you to a new job. Saves from before
  this build only have slides from here on.

**The detail is on the Company tab** (`game/results.ts`, `game/bridges.ts`, `app/src/screens/Results.tsx`, `Bridges.tsx`):
- **Where growth came from:** large waterfalls for adjusted EPS and for sales, against last year, last quarter or your tenure,
  with a note on what was behind each bar. Growth by unit is split into **organic** (volume and price) and **deals and exits**, and the
  screen ends with the special items between reported (GAAP) and adjusted EPS (§7.3).
- **The numbers, and your effect on them:** sales (from volume, price and deals), margins, EPS and free cash flow, then what comes next: orders, the sales and R&D
  pipelines, and morale. Each has two comparisons: **last year**, and **your effect**, which is today's number less the same game
  with no choices made. Then each unit, and up to two warnings from the scoreboard, plus any unit whose margin moved 2 points or more in a
  year, up or down, with **what really did it, in dollars** (`game/margins.ts`): a program or card by name, prices, R&D, overhead, sales force,
  raw materials, rivals, plants, morale. Every change in a margin is booked under its cause as it happens, and the causes add up to the change.
  The stock isn't mentioned.
- **Against your rivals** (`game/peers.ts`), on the reaction page: your organic growth, change in operating margin and EPS growth against the
  three rivals' average, and the gap in points, taken from the figures shown. A recession cuts everyone; the gap is how you ran the
  company. The stock panel adds the stock's own move. EPS growth is left out when last year's EPS was under $0.10.
- **Are your decisions paying off?** (a tap from the reaction page or the Company tab) One EPS number per choice, details on tap. EPS with no choices, your choices, and EPS as reported. Then every choice, sorted by what was
  measured: **paying off** (EPS so far is up), **not paid back yet** (down so far, but still being built or now adding), **costing
  you**, or **little effect**. Each shows what it did to **sales, gross margin,
  operating margin, EPS and cash**, this quarter and so far, never to the stock. Guidance, the call and Investor Day aren't listed: they move
  the P/E, not the business. Up to two older choices stay while they still move EPS by 1.5 cents a quarter. A program also
  shows its **plan** (below). A choice that moved **credibility** by 3 points or more says why (`credibilityWhy` in `game/recap.ts`): the
  quarter that did it, and what would have happened without the choice.
  Under the list, **How that adds up** splits this quarter's total into the choices on the screen, **older choices** (a year or more
  old, or ended, so no longer listed) and where choices overlap. The three always add up to "Your choices" at the top.
  A program's plan is what its owner's forecast, on the day it started, said it would have added by now, and when it should
  pay back.
- **Every change in credibility is named with its cause** (`game/credibility.ts`), in points that add up to the change: "Litigation reserve
  −10". It shows in the stock panel.
- **On the reaction page the stock comes first:** EPS did this, the P/E did this, and why (`priceStory` in `game/explain.ts`), then your P/E against
  the rivals'. The P/E by cause, the rivals and credibility are one tap away.
- The execs' forecasts against what happened are on the Team tab.

**1. "How your choices built EPS"** (`game/choices.ts`, `app/src/screens/Choices.tsx`), on the Company tab under "Where growth came from".
A waterfall in adjusted EPS from the same quarter last year to this quarter, with a toggle for last quarter and tenure to
date. Each choice has its own bar.
- **Market and economy (not you):** the company on its default plan, with none of its own luck.
- **Luck (not you):** the gap between that and the same plan with its luck (demand, costs, execution, rare events).
- **Where your choices overlap:** a bar is the effect of taking back one choice, and choices change each other. Two cost
  cuts can't save the same dollar twice, and a price rise earns more on more volume. This bar is that difference, so
  nothing is hidden or spread around. On the earnings slide this line names the part of EPS where the overlap is biggest
  and the two or three choices that move that part most. Pairs of choices aren't measured, so it gives no amount for them.
- The bars add up exactly to the change, unrounded and in the cents shown. Past 8 choices, the smallest fold into one bar
  that opens to a list.
- **Tap a bar** for how it got there: revenue (volume, price), then EPS from volume, price, gross margin, SG&A, R&D and
  interest (and share count, tax or acquisitions when they matter). The lines add up to the bar.

**2. "What moved the stock"** is **price = EPS × P/E** (`splitPrice` in `engine/attribution.ts`), on the last four quarters'
adjusted EPS. The move splits in logs into an EPS part and a P/E part, so the two add up exactly.
- **Only big moves re-rate the P/E:** buying or selling a business, Investor Day targets, a dividend change, a stock sale, a credit rating change
  (`creditMove`), and a big program that works or fails (`programRerating`: it costs over 0.6% of a year's sales). They fade by a tenth a quarter
  (`ratingPersistence`). Ordinary cards move the stock only through the business. A takeover rumor and a missed public promise still count.
- **Beats, guidance and executive changes still move it, at half (executives a quarter) of what they did.**
- **A reaction to you that wears off is yours.** Nearly all of a quarter's sentiment fades in the next one. The part that began with your
  results, guidance, team or big moves fades inside those bars (`faded`), not in sentiment and luck. The balance report's split is unchanged.
- **The market comes in two bars** in the P/E: what moved the rivals' stocks too, and what only you felt. They read "Sector" and
  "only you".
- The **EPS part** uses the bars above: trailing EPS changes by this quarter less the same quarter last year.
- **Your big moves** get their own P/E bar in the quarters that have some. A takeover rumor you left alone stays in sentiment and luck.
- The **P/E part** has these causes: growth outlook; your big moves; a deal and how you paid; your credit rating; credibility and guidance; Investor Day (§10); EPS quality; market and rates (not you);
  sentiment and luck (not you). Tap one for what is inside.

**3. The mark of each choice** (Company tab): per unit and company-wide, what each choice has added since you made it to
sales, gross margin, operating margin and EPS, plus all choices together. Margins are the whole company's.

**4. Fundamentals drive the stock.** Over 4-quarter windows the EPS part must explain at least 60% of the stock's variance,
and sentiment and luck at most 30%, for the engine bots and for deliberate Quick Play ([BENCHMARKS.md](BENCHMARKS.md)).
To get there: day-to-day sentiment is quieter and fades faster, multiples move less with the cycle, the Street's growth
view moves slowly and doesn't chase one quarter, and recessions and recoveries move demand (so EPS) more.
When it was built, EPS explained 63.5% (engine bots) and 60.2% (deliberate Quick Play), and sentiment and luck 16.0% and
14.6%. 52 of 53 checks passed. The miss was the known one: buyback-heavy leaves a better legacy than the passive plan in
66.1% of games (target 45–60%, was 71.9%), and it waits for M5. Deliberate play has little room: it wins 60.3% of games
(target 60–70%).

## 3c. The tenure review (as built)

Since build 3 it is the review of one job, reached from the board's page and the end of the career (§4).

One scrolling report card at the end (`game/review.ts`, `app/src/screens/StartEnd.tsx`), in this order:
- **Your return against your rivals,** in points a year, split into EPS growth, P/E change and dividends, for you and for the rivals as one
  basket (a third of the money in each). The columns and the gaps add up exactly. The opening line says which part made most of the gap.
- **Your best and worst three decisions,** each measured by replaying the tenure without it: what a share from day one is worth at the end,
  dividends included, and the EPS it added. Ranked by value. Calls made on autopilot count and are labeled. The team has its own section.
- **Investor Day promises** kept and missed, **programs** with the EPS they added and when they paid back, **the team** with real ratings
  (no longer a range) against whoever you inherited, and **credibility** from day one with its biggest rises and falls.
- **The company you leave:** sales growth, EBITDA margin, net debt / EBITDA and R&D pipeline, your first year against your last.

The decisions are measured once, with the last quarter, and kept in the save. A review saved before this opens without the new parts.

## 4. The career (as built, build 3)

Every game is a ten-year career (`game/career.ts`, `app/src/screens/Career.tsx`). You start at a different company every time (§4.1).

- **Contracts.** The first runs 4 years, the next 3, and the last to the end of year 10. Each pays cash every year and a stock grant
  that is yours only when the contract ends, even if the board lets you go. A bigger company and a better name pay more.
- **The board (`game/board.ts`, `app/src/screens/Year.tsx`, `Reaction.tsx`)** can fire you in any quarter, whatever your contract says.
  - **Goals.** Each Q1 it asks for four: sales growth, operating margin, EPS, and debt or free cash flow. They start from your own forecast. You can
    ask for less on any of them, which costs confidence, or offer more, which earns it. Leave the page and you agree to all four.
  - **Raised after good years.** When confidence is over 60 at the start of a year, the board asks for more, up to +1 point of sales growth, +0.6 of
    margin and +8% EPS at 100. A new year also pulls confidence a fifth of the way back to 55. The page says when goals were raised.
  - **What your choices added** (`game/added.ts`). Each quarter is forecast three years out twice, without surprises: as you decided it, and as your team
    would have. The difference in value is yours, whatever company you were dealt. The board expects 2% a year. Autopilot adds nothing, so it slowly loses ground.
  - **Confidence** runs from 0 to 100 and starts at 60. After every report it moves on the year so far against each goal, what your choices added over
    the last year, your stock against the rivals over two years (at about half its old weight), and misses against the Street or your own guide. The page lists each reason in points, and they add up to the move.
    Your first four quarters count half.
  - **Cutting your guide** costs 2 points the first time in a year and 1 after that, so owning up never costs more than a miss (4 to 8).
  - **Bad times are forgiven.** What the rivals lost against last year comes off your goals, and off a probation target. The page says "eased". Good times are not yours either: what the rivals gained
    beyond an ordinary year goes onto your yearly goals ("raised"), though not onto your guide or a probation target.
  - **Warning, probation, fired.** Below 35 you get a warning. If you are still there next quarter, you are on probation: one number to hit over
    two quarters. Hit it and you are safe again. Miss it with confidence still under 35 and you are fired. Miss it with confidence back over 35 and you get more time. A second probation asks for more. There is one warning per job.
  - **Contracts.** When one is up, 40 or more renews it.
  - **Fired mid-contract**, you keep the share of your stock you had served for, lose 10 career points, and can join the weakest rival from
    the new year.
  - **A stock that collapses counts for more.** Trailing the rivals costs at most 2.5 points a quarter, until the gap passes 35 points a year. Beyond that, each
    further point costs more. Meeting a probation target still ends the probation, but the board says how far the stock has fallen.
  - The board only watches. It never changes how the business or the stock plays.
- **A way back from too much debt (`game/rescue.ts`).** When net debt passes 3.25 times EBITDA and the stock has lost half its value since you arrived (or debt passes
  6 times, whatever the stock did), the lenders offer a swap. Only for debt you took over: if net debt is more than 1.25 times what it was on your first day, you ran it up yourself and they don't come.
  They also wait while an activist or a bidder has a card. The deep one leaves 1.75 times and gives them 40% of the company or more; the small one leaves 2.5 times for 20% or
  more. The worse the debt, the bigger the share. It takes the place of a situation that quarter, so it adds no decision. Take it and the board starts again with you: confidence goes back to at
  least 50, any warning or probation ends, and it judges the stock from that quarter on. Once a job. Say no and they ask again after a year. It was added because a company
  taken on with about 3 times debt could sink in the next recession with nothing left to do about it: selling 10% of a nearly worthless company raises nothing.
- **Offers.** From year 2, a rival may call at a year-end, likelier when your contract is up, when they are doing worst, or when your
  name is good. The company doing best only calls a CEO with a strong name. If you are fired or not renewed, the weakest rival always calls.
- **Taking a job.** You run that rival exactly as it stands: units, margins, debt, share price. The company you left becomes a rival
  with everything you did to it still in place, and can hire you back. Leaving mid-contract forfeits the stock (the new company makes
  up half) and costs a little career score. Your most loyal executive (loyalty 72 or more) comes along. The clock restarts at Year 1.
- **The score.** 45 to start, then total return: what $1 that followed you from job to job became against the rivals (2 points for each point a
  year, up to +29 or −32). Then **market cap growth** against the rivals (half a point for each point a year, up to +7 or −8). Only growth counts, so a big
  company earns nothing for its size. Stock issued, buybacks and spin-offs are set aside: paying with stock adds nothing, overpaying costs you through the
  share price, and making the company smaller isn't punished. The allowance for the company you started at (§4.1) comes off both. Then contracts (+4 renewed, −10 let go, −3 walked out), promises kept and the Street's trust. The last page
  shows the sum, what $100 became, and a résumé with the best and worst call in each job. Each job's full review (§3c) is one tap away.
- **A company you wrecked and left** counts in the rivals' average only for what was left of it (`RivalState.weight`). Left at 30% of its value, it weighs 30% as much
  as the others; under 10%, nothing. What the rivals lost over the same job isn't held against you. It earns its weight back as its price recovers, checked each time you
  change jobs. This holds for every average of the rivals' stocks (`rivalMean`): score, board, chart, analysts, news and review. The averages of their sales, margins and EPS are unchanged.
- **How it is built.** Each job is a game of its own that starts from a real company instead of the opening one, so replays and the
  measured effect of each choice work in every job.

### 4.1 The company you start at (as built)

Alex: "The company always starts the same, so I always make the same choices." Each career now deals a company from its seed
(`game/origins.ts`, `data/stories.ts`). The same seed always deals the same one.

- **Eight stories:** a fallen star, the deal that went too far, a sleepy cash machine, all growth and little profit, two companies in one,
  the founder has left, cut to the bone, and priced for perfection. A story sets ranges for debt, cash, valuation, morale, talent, leaders and
  the R&D pipeline, and which roles are in play.
- **Roles.** Growth engine, cash cow, turnaround and steady core go to the three groups at random; two groups can share one. Size,
  growth, margin, R&D and market position vary inside each role. The group names stay.
- **What nobody can look up.** Each group has hidden numbers: whether its growth lasts or fades, how much of a weak margin can be won
  back, and a possible turn later in the career, which arrives as market news. The screens show the numbers of today and what your team thinks. An executive and the
  group's president each judge by their own skill, and are wrong about 1 time in 10 at best and 4 in 10 at worst (`game/unitread.ts`).
  The unit review no longer says "Fits here" or "Poor fit" for these groups, and its EPS line rests on the team's read.
- **The job on offer** (`app/src/screens/Offer.tsx`): the story, the biggest problem, what the board wants and the three groups. "Show me another"
  deals the next company, never the same story twice running. Nothing is saved until you take the job.
- **Fair judging.** Before you start, the game plays your company and the standard one through the same four economies, both run
  sensibly, and the gap in stock return a year is the company's **allowance**. The board takes it off your stock against the rivals, the career
  score takes it off your return, and the offer tells you roughly what it is. It covers the first four years.
- **Most of a head start is in the price on day one** (`PRICED_IN`). A company set to do well costs up to 14% more when you arrive, and one set to struggle up to
  14% less. That wears off over a few years, so more than half of the head start or handicap is gone by the end of the first contract.
- **First-year goals fit the story.** The goal the board cares most about (debt after the big deal, margin for thin profits, and so on) counts 1.6 times. Debt keeps that weight for two years, because it takes longer to repay.
- **After the big deal the board has little patience** (`strict` in `data/stories.ts`): confidence starts at 48 instead of 60, the debt goal asks for more than your plan already
  does, and the first probation asks as much as a second one elsewhere.
- Rivals keep the old company's shape, so a move to one lands you in a more familiar mix. `newSession(seed)` without a start still
  gives the old company: the tests and the balance report use it as a fixed yardstick. `npm run starts` measures the new ones.

Not built: other sectors, startups and private equity, negotiating pay.

### 4.4 Small, mid-size and large (as built, build 4C)

The job on offer has a size. **Large** is the company of §4.1, unchanged. Old saves and the standard game count as large.

| | Small | Mid-size | Large |
|---|---|---|---|
| Sales | $350M to $1.2B | $2B to $3.7B | $6B and up |
| Business units | 1 or 2 | 3 | 3 |
| Rivals, in sales | about 1.1, 2.5 and 6 times yours | 0.9, 1.5 and 3 times | about your size |
| Stories | one big customer, one plant, spun off, the family sold | the eight of §4.1 | the eight of §4.1 |

- **Small plays differently.** One matter a quarter instead of two, two programs at once, three analysts, bank loans only (up to 1.8 points dearer),
  lower pay, a thin team with one seat empty, and bids for the whole company now and then. No activists.
- **One big customer** (`game/customer.ts`) buys a fifth or more of the main unit. Every third quarter of a year its contract comes up:
  it buys more, stays, stays at a lower price, or leaves and takes most of its sales over the next year. The odds are on screen and follow
  the unit's posture, its president and its health, and the unit review shows them for the posture you press. It adds no decision. Once it is under 6% of company sales it stops mattering.
- **Growth opens things** (`STEPS` in `game/size.ts`): bonds at $1B; five analysts, Investor Days, market bets, a third program and a second
  matter a quarter at $1.5B; big deals and new industries at $2B; activists at $3B; all eight analysts at $6B. The briefing announces each
  step, the Company tab has the ladder, and what has opened never closes.
- **The problem to solve is relying on one business.** Deepen it (Invest), build (ventures), buy (deals are bigger against your size than at a large company), or take a bid for the whole company.
- **Small amounts.** Below $4B in sales, every amount under $10M shows a tenth ($0.4M), and so do columns that have to add up. Costs are set to the tenth too. Large companies read in whole millions.
- **Scale.** Amounts in cards, programs, deals and the capital plan follow your sales (`grain`). Rivals squeeze every size alike.
- **Small markets grow faster.** Each business at a small company grows 1.2 points a year faster than the same one at a large company, and 0.3 points at a mid-size one (`NICHE`). The size picker says so.
- **Fair pay.** Your leaders' pay is compared with normal pay at a company your size (`Team.usual`), so ordinary salaries neither help nor hurt profit. Until 2027-01-02
  they were compared with a $10B company's from the second quarter. That hid a profit boost of about 3.5% of sales at a small company, and a harder squeeze from rivals hid most of it. Jobs begun before then keep both old rules until they end.
- **Career score.** A small company's stock is easier to move, so up to 2 points a year come off its return in your career score (5 in jobs begun before 2027-01-02, which had the hidden boost).
  Each step you grow through adds 2 points, 10 at most. Selling pays no extra.
- **Moving up.** A company more than three times your size calls only once your standing is 60 or better. If you're fired, the company nearest in size calls.
- `bots/size-run.ts` plays whole careers from each size. Results are in BENCHMARKS.md.

## 5. Company structure: business units

Each company has **2–4 business units (BUs)** at the start, e.g., a 3M-style conglomerate has Safety & Industrial / Transportation & Electronics / Consumer.

Each BU has: revenue, growth, gross margin, capital intensity, market share, product pipeline and a **lifecycle stage** (emerging → growth → mature → declining).

Each year in the **BU strategy review** you set each BU's posture:

- **Invest:** extra R&D/marketing/capex, which hurts margin now and helps growth later.
- **Maintain**
- **Harvest:** cut investment and maximize cash.
- **Exit:** sell or spin off (§7).

**R&D → new BUs:** R&D programs are bets with a hit probability (helped by CTO quality, R&D headcount and skill). A successful program graduates into a new **emerging BU** with its own growth curve. Failed programs are written off. The Street rewards a visible pipeline, depending on credibility.

### 5.1 As built (light version, after M4)

Pulled forward from M6. Selling, spinning off or listing a unit came with M7 (§7.4). R&D into new units came with M6 (§5.3).
Still to come: market share per unit.

- **Three units.** These are the standard company's numbers (`data/industrial.ts`), used by tests and the balance report. A career deals its own (§4.1):

  | Unit | Sales | Underlying growth | EBITDA margin | R&D | Plant per $1 of sales | Starts as |
  |---|---:|---:|---:|---:|---:|---|
  | Safety & Industrial | $4.5B | 1.8% | ~21% | 3.5% | $0.35 | Mature |
  | Transportation & Electronics | $3.5B | 5.8%, fading toward 2.8% | ~23% | 8% | $0.42 | Growth |
  | Consumer | $2.0B | −0.7% | ~15% | 2% | $0.25 | Declining |

  Consumer barely feels a recession; the other two do. The Company tab shows a card per unit: revenue, growth,
  operating margin, ROIC, capital intensity, the multiple the Street would pay for it alone, lifecycle stage and posture.
- **Lifecycle stage** is read once a year from underlying growth (the cycle taken out): emerging ≥ 5.5% and under a
  quarter of company sales, growth ≥ 3.5%, mature ≥ 0.75%, otherwise declining. It moves at most one step a year.
- **Programs target a unit.** Pricing, lean and customer experience join the unit programs, with costs scaled to the
  unit. Only digital, cost reset and working capital stay company-wide.
- **The annual unit review** (`game/bu.ts`, every Q1) sets each unit's posture. Budgets move over about a year, growth and
  margin over about two, and what a posture has built or damaged fades slowly after you change it.

  | Posture | R&D / capex / marketing | Growth (a year, once it works) | Gross margin | Also |
  |---|---|---|---|---|
  | Invest | +25% / +20% / +10% | +4.0 pts emerging, +3.2 growth, +0.2 mature, −0.4 declining | none while it grows, −0.6 pt mature, −1.0 declining (spare capacity) | Costs EPS for years |
  | Maintain | as ordered | none | none | |
  | Harvest | −28% / −24% / −12% | −6.0 pts emerging, −5.0 growth, −3.0 mature, −1.2 declining | +0.5 pt declining, none mature, −0.8 growth, −1.0 emerging | Small morale and quality cost |
  | Fix | as ordered | −0.6 pts | +0.3 pt, more the weaker the margin; no further gain after two years | 2.8% of sales charged up front, 1.6% of sales in program costs for a year |
  | Exit | as ordered | none | none | Sell, spin off or list part (§7.4). Until you pick one, it runs as on Maintain |

- **Sum of the parts.** The Street gives each unit its own multiple: 0.3 turns per point of growth above the company's, and
  0.12 turns per point of EBITDA margin above 20.5%, weighted by EBITDA. Mix shift toward faster, richer units raises the
  company's multiple ("Business mix" in "What moved the stock"). A harvested unit is marked down the day you announce it, by a bit more than the growth it will lose;
  promised growth earns about a fifth of its value ahead of time, more with credibility. Without that markdown, "invest for
  three years, then harvest the last two" beat every other pattern in the bot checks.
- **The right posture depends on the unit** (unit review pass). Invest pays where there is growth to win, and Harvest where growth
  has gone. A weak-margin unit in decline (Consumer) wants both in turn: Fix for two years, then Harvest. Harvest in a declining unit
  keeps the margin a fix won; Maintain lets it fade. The review says for each unit whether a posture fits and what it costs if it doesn't (`postureFit`). At the companies careers start at, it only says when a posture pays, and your team argues the rest (§4.1).
- Each posture gets a line in "Your decisions at work", measured by replaying the game with that unit on Maintain.

### 5.2 Growth attribution (as built)

The Company tab shows **Where growth came from**, with a toggle: against last
quarter, the same quarter last year, or tenure to date (the quarter before you took over).

- **EPS bridge** (`engine/bridge.ts`): a waterfall in adjusted EPS with bars for volume, deals and exits, price, gross margin, SG&A,
  R&D, interest, tax rate, shares bought back, new shares issued (to employees, or sold for cash) and one-off costs. The deals bar is what bought (or sold) sales
  earn at the unit's own margins, and the other bars leave that out. The bars add up
  exactly, and the cents on screen are rounded so they add up too. Order matters in any bridge: volume is
  valued at the old gross margin, price drops straight through, and the gross-margin bar is what is left. Its note
  names the three biggest causes in dollars (`game/margins.ts`). Tax, then shares, then one-timers come after operations.
  What a buyback costs in interest sits in the interest bar, and the note on the buyback bar says so.
- **Labels:** volume, price, gross margin and SG&A are *quality*. Tax, both share bars and one-off costs are *financial
  engineering*. R&D, interest and acquisitions are neither.
- **Revenue bridge:** one waterfall by unit, one by driver (volume, price, acquisitions), and a table of both.
- **Tax** now varies a little each quarter, and a finance card offers a patent structure that cuts the rate by about 3 points,
  with a 45% chance the authority strikes it down.

### 5.2a Where the money goes (as built)
`game/costs.ts`, `app/src/screens/Costs.tsx`, opened from the Company tab after the first quarter.
- **The statement:** sales, cost of goods, gross profit, SG&A, R&D, depreciation, operating profit, special items, the gain on a business sold (its own line, with a plus), interest, taxes, profit and EPS,
  in $M and as a share of sales, against last quarter, last year or the rivals' average (shares only: companies of different sizes). On top, each $1 of sales in cents, without the gain or loss on a business you sold: a line under it says how much that was.
- **It is the slides' numbers.** Operating profit is the slides' adjusted one, and EPS shows adjusted first, then reported. SG&A includes one-time decision costs, as on the
  scoreboard. Cost of goods leaves depreciation out, on its own line. Results are rounded on their own; costs take the rounding difference, so every column adds up as read.
- **Tap a line:** what is in it, what moved it, which decisions reach it (from the choice ledger, against never making them), and what the player can do about it.
- **Interest** lists each bond (rate, due date, cost) and the floating bank loans, less what cash earned, then next quarter's bill on today's debt. When more comes in than goes out the line is called interest income and counts up.
- The engine keeps what each quarter's costs were made of (`IncomeStatement.detail`). It only explains: no result reads it. Quarters from before it open with less detail and say so.
- R&D, depreciation and taxes are never colored good or bad.
- **Whose doing it was (`game/whose.ts`):** in your first year the year before includes the last CEO's. Deals, bets and a main strategy from before you are credited to the last CEO, or to the company when both of you did some.

### 5.3 R&D into new units (as built, M6)

**New ventures** on the Strategy screen: pay R&D to invent a business you don't have yet. Six ideas in `data/ventures.ts` and six from new industries (§7.5); each game
offers two of the first and one of the second at a time, in its own order. A venture takes a management slot, and only one runs at a time.

- **The bet.** Five or six quarters of development at $26–44M a quarter (at today's size), with a trial halfway. The odds start from the
  idea (50–70% with an ordinary CTO), plus or minus 1.3 points for each point the CTO rates above or below 60, plus or
  minus a few points for the size and skill of the R&D team against need. They stay between 10% and 85%. The card shows them as a range, because you only
  know the CTO's rating as a range, and lists each part.
- **When to test (the one choice in development).** In the quarter before the trial, and only then, you can move it:

  | Trial | Odds | Money and time |
  |---|---|---|
  | Test now | The risk of failing is a quarter higher (60% odds become 50%) | One quarter less to pay for, and it launches a quarter sooner |
  | As planned (what happens if you say nothing) | As they stand | As planned |
  | One more quarter | The risk is 30% lower (60% odds become 72%) | This quarter costs three times as much, one more is paid for, and it launches a quarter later |

  The change is a share of the risk, so waiting helps a shaky idea most and a safe one loses little by going early. Late in a tenure, or with
  another idea to start, a quarter is worth more. You can't wait past the last quarter it could launch, and waiting breaks a promise to the
  Street that it would be done sooner. The CTO says what they would do. The trial's luck is drawn once, so all three ways face the same roll.
- **Who it pays for.** With a strong team, ventures are worth it. With a weak team they lose when every trial goes ahead as planned, and
  roughly break even when each trial is timed well, on the odds and values the screen shows. Good timing makes up for a weak team; it
  doesn't turn ventures into a winner. `BENCHMARKS.md` (Strategy depth) checks all three.
- **A failure** is written off: the work so far, and about $100M to shut it down (a one-time charge, outside adjusted EPS).
- **The Street pays for hope:** a quarter of what a young unit would be worth before the trial and three quarters after it, times your credibility.
  A failure takes it back.
- **If it works, you launch it** (`game/launch.ts`; with no word from you, the CTO decides):

  | Launch | Cost | What you get |
  |---|---|---|
  | Its own unit | A plant now, and losses in the first year | An emerging unit with its own card, posture, programs, sum-of-the-parts value and exits. Worth most with a big market and years left. At most two |
  | Fold it into a unit | Nothing | Three quarters of its opening sales, growing for a while. Safer, and smaller |
  | License it | Nothing | A royalty of 16% of the sales it would have had. For a company that owes too much, or a small market |

  The CMO reads how big the market is, as a range. The true size (the program's luck) shows once you are in it.
- **A young unit is valued on sales**, not on the profits it doesn't have: up to 3.5x sales times your credibility, fading to its earnings
  as it grows up. A unit you opened never earns the focus gain for being sold.
- **Timing:** you can't start one that couldn't launch before you leave, and the later it opens the less it pays back.
- **Its moments lead** (`game/venture-news.ts`): the trial, the launch with the market's true size, and the unit's first profit open the
  results and the next briefing. Its plan on the results is the one on its card, for the way it was launched. A new unit's sales have their
  own line ("from new units") for as long as there is no year ago to compare with.
- **Known limits:** rivals never launch new units, and events never hit yours. Market share per unit is still to come.

### 5.4 Priority markets (as built)

Your units sell into fourteen end markets (`data/markets.ts`, `game/markets.ts`): data centers, aerospace & defense, semiconductors, automotive
electrification, energy & grid, industrial automation, worker safety, general industrial, consumer & home, construction & roofing, healthcare, and for the new industries software, power prices and lending.

- **Each has its own growth**: a usual rate, a cycle tied to the economy, noise and the odd shock with a headline. Construction and consumer
  feel interest rates. Aerospace runs its own seven-year cycle. Chips and data centers boom and swing the most. A unit grows with the markets it
  sells to, and its mix drifts toward the ones that grow. Rivals sell into the same markets and bet on them under the same rules, once a
  year, reading the same open numbers with ordinary judgment (`rivalBets`).
- **Every first quarter you bet on up to three.** R&D, sales and capex lean toward the units that sell there, you win some share, and the
  market's ups and downs reach you harder. The rest gets a little less. One bet gets the whole push, two get 75% each, three 60%. The push
  builds over about a year and fades when you stop. When the last unit that sells into a market leaves, the bet ends and the next briefing says so.
- **What you see:** the usual year, last year, the order book now, your sales there and what a bet looks worth. Orders are a real lead on next
  quarter, not a promise. The CMO drafts the bets, bias included, and the draft runs unless you change it. The briefing shows growth and
  orders for your bets and your biggest markets.
- **Balance:** a careful pick is worth about a point a year over no bets. No fixed list beats reading the numbers in most games.

### 5.5 The main strategy (as built)

`game/strategy.ts`; the pick is the first thing on the year-ahead screen each Q1 (no extra step), `components/MainStrategy.tsx` draws it.

- **The pick:** innovation leader, low-cost producer, premium brand, growth by acquisition, cash machine, or no single strategy. No single
  strategy is the default, costs nothing and gains nothing, so a mixed plan plays exactly as it did before. Old saves open on it.
- **Works with, works against:** every program, unit posture, leader (traits, and a president's style), the R&D level, prices against a year ago, and each part of
  the capital plan has a score for each strategy and a reason in plain words. The tag shows wherever you make that choice. The COO never
  starts a program that works against the strategy.
- **The picture:** six kinds of choice tied to the strategy (green, thicker is stronger) or pulling against it (red, dashed), with the
  strongest link, the biggest conflict and what would fix it. It is on the year-ahead screen and the Company tab. Each box counts the same
  pieces the cards tag: when they split it says so ("2 fit, 1 against"), and the line shows which way they pull together.
- **Building it:** the six kinds, weighted for each strategy, give the fit your plan is heading for. What the company really has built moves toward it by
  at most 11 points a quarter up or 18 down. Sales volume and gross margin follow, about half the gap each quarter.
- **The cost:** 0.2% of sales a quarter from day one, whatever the fit. Below zero fit, volume and margin are lost too.
- **Changing it** keeps a quarter of what was built. Going back to no single strategy keeps none.
- **All in** (more than 50% built) you are exposed in one part of the cycle: a recession for innovation, premium and acquisition; late
  in a boom for low cost; the recovery for cash.
- **The company matters:** each strategy earns 0.45 to 1.4 times its usual gain, on things the player can see: growing units (innovation, and
  the reverse for cash), EBITDA margin (premium high, low cost low), debt (acquisition). The picker says "Suits you well", "Could work" or "A hard fit here", and why.
- **Measured, not estimated:** the strategy is a choice in the ledger like any other, so the earnings slide and "Are your decisions paying
  off?" show the EPS and sales it really added or cost, against the same game without it.

## 6. Workforce, morale and retention

### 6.1 One people plan (as built, build 2)

Alex, after playing: "Headcount for each division isn't really playing very hard." So staffing by division is gone. Headcount follows
the business, and is one number on the scoreboard.

- **The yearly plan** (Q1, `game/workforce.ts`) has four levers: **raise** against the market, **bonus**, **equity pool** (with an optional
  refresh grant) and **culture spend** (lean, standard, invest). The HR chief drafts it (market raise, target bonus, the 0.9% equity norm)
  and runs it. It comes to you as a decision only when something needs you: low morale, high attrition, pay behind the market, grants
  under water while people are restless, or stretched back-office systems (`planNeeds`).
- **What it moves:** three numbers for the whole company.
  - **Morale** (0–100, 65 = an ordinary company) moves 35% a quarter toward a target set by pay, bonus, equity hold, culture, the stock's
    year, workload, layoffs (remembered, fading) and the economy, plus shocks from beats, misses, milestones and card choices.
  - **Attrition** = the normal rate × morale × pay × equity hold × the job market. Leavers cost recruiting time and money.
  - **Talent** drains when attrition runs above normal, and rises slowly with good pay and culture spend. It drives sales, margin and how well
    programs go, with gains above a normal team halved. Each game starts within 3% of average.
- **Talent explains itself.** Wherever it appears it shows the last eight quarters, one line on what is moving it (pay against the market,
  culture and training, good people quitting, businesses you bought) and what one more point is worth in sales and gross margin. The people
  plan says in one line what morale and talent will be worth in sales, margin and quitting.
- **Culture is the slow lever.** Lean saves money at once. Morale, talent and the back office then slide, and the cards that come with that
  (cyber, IT outage, weak controls) turn up more. Investing costs 1.1% of revenue a year and pays back over years.
- **Equity**: grants vest over 3 years, expensed straight-line as SBC (non-cash, inside adjusted EPS) and issued as shares. A grant's hold
  depends on the price against its grant price. Stock falls → grants under water → attrition → slower business is a loop you can break with
  a refresh, at the cost of dilution.
- **People cards** (`game/events3.ts`): an attrition wave, bad reviews, a union drive (and a strike), a top-workplace award, underwater
  grants, a wage war, an IT outage and a controls weakness.
- On the scoreboard: morale, attrition, headcount, SBC % of revenue and dilution. A plan that differs from the HR chief's is measured in
  "Your decisions at work".
- **Balance:** no fixed rule dominates (BENCHMARKS.md). Always investing in people and the HR chief's draft are the closest to careful play;
  always cutting collapses morale and loses by far the most.

## 7. M&A and divestitures

### 7.1 Deal flow by size
| Tier | Size (vs. your market cap) | Frequency | Notes |
|---|---|---|---|
| **Tuck-in** | < 2% | Often (1–3 per year offered) | Tech, a product line, a small competitor; low integration risk; can add a BU or bolt onto one |
| **Mid-size** | 2–15% | Occasional | Adds a BU or market; real integration work |
| **Transformational** | 15%+ | Rare | Merger of equals, needs shareholder/board approval, big upside and big risk |

Targets show a valuation range, a quality rating with **diligence uncertainty** (narrowed by CFO/GC quality) and synergy estimates that may not materialize.

### 7.2 Financing every deal
Choose the mix:
- **Cash on hand**
- **New debt** (bonds or term loan): rate depends on credit rating and macro; can trigger a downgrade
- **Stock**: dilution, and the Street judges whether your stock is a strong currency
- **Earnout** (tuck-ins only): pay part later if targets are hit

The Street reacts to the deal and the financing separately ("good asset, bad price," "accretive, but levered").

### 7.3 Post-deal
- **Integration:** a short multi-quarter process with a risk of morale hits, culture clash or key-talent loss.
- **Goodwill:** overpaying shows up later as an impairment charge.

**As built (strategy depth, `game/integration.ts`), ahead of the full M7:**
- Every acquisition (each deal of a bolt-on program, a deal card, a supplier buyout) adds **integration load**, more for a
  bigger target. It fades to nothing over 7 quarters.
- **Capacity** is 100 with an average team. A strong COO counts most, then the CHRO, then the CFO for deal
  skill. The Integrator perk (§8) adds 30.
- Over capacity, everything about deals gets worse in step: a bolt-on program is likelier to fail (other programs a
  little), synergies fall short, morale and key talent slip each quarter, integration trouble is likelier, and a deal has
  higher odds of a goodwill write-off five quarters after it closes. A write-off is a one-time charge, outside adjusted EPS.
- The **meter** is on the Strategy screen and on deal cards, where it shows the load with this deal and what going over costs.
- One deal a year fits an ordinary team. Three in a year usually hurt.

**Adjusted numbers (`specialItems` in `engine/bridge.ts`, `gaapView` in `game/bridges.ts`), the way 3M reports:** adjusted EPS leaves out deal
costs, integration costs, exit costs, amortization of what a deal bought (35% of goodwill, written down over 40 quarters),
gains on sales, restructuring, legal charges and write-offs. The bridge from GAAP adds up to the cent.

**As built (M7, `game/mna.ts`, screen `Deal.tsx`):**
- **Offers** come in Q2 to Q4, never in a review quarter, from Year 1 Q3 to two quarters before your last: 1 to 3 tuck-ins a
  year (one in Year 1), a mid-size company about every other year, and at most one transformational in a tenure, in about a
  third of games. They sit on top of the decision cards, and leaving one alone is a pass. A company joins one of your units.
- **Diligence:** the CFO gives a range for the business and for the savings, the General Counsel for hidden problems. The
  better they are, the narrower and closer to the truth. The screen adds them up against the price, with the odds you overpay.
- **Bid** low, at the ask, or to win: a higher price for better odds. A transformational deal also needs your holders' vote.
- **Pay** in tenths with cash, stock, an earnout (tuck-ins, up to 30%, paid five quarters later if the business delivers)
  and new debt for the rest. The CFO suggests a mix. Lenders stop at 4x net debt / EBITDA.
- **The Street** prices the business at your price first, then the way you pay: a little up for cash, down for stock, more so
  when it trusts you less. Both show on the deal screen and as their own bars in "What moved the stock".
- **Afterwards** the savings arrive over six quarters, less what an overloaded team loses, and joining it up costs about a
  year of them. Hidden problems surface after three quarters. After five, the auditors test the price: if you paid over 10%
  more than it turned out to be worth, you write off the difference and lose credibility.
- **Investor Day targets** are restated for what you buy or sell, except the debt target: debt is your own choice.
- **Bolt-on programs** stay as the small, steady way to buy. They pay 1.6 times sales, down from 2: with shared swings the old price only paid off half the time. The old "acquisition target" card is gone.
- **Keep it or fold it in (build 4A).** Mid-size and large companies come from a fixed list (`data/targets.ts`), each with its own growth, costs, end
  markets, products and fit with one of your units. Kept separate, it is a unit like any other, with the manager it came with as president: 30% of the
  savings, 60% of the integration load, less trouble. Folded in, savings shrink with a poor fit, up to 30% of its profit leaves, and trouble is likelier.
  It sits inside the same deal decision, so there is no extra step in a quarter.
- **A named rival bids too** on about half the mid-size and large ones and a fifth of the small ones. That takes 30 points off the odds of a low bid or the asking
  price, and 7 off a bid to win. If you lose or pass, the rival gets the business.
- **Build or buy (`game/buildbuy.ts`)** sits folded on the deal screen: the company for sale next to your labs' best idea on cost, sales, time, risk, debt and EPS.

### 7.3a How many units (build 4A, `game/units.ts`)
- **Six at most**, however they arrive. Each one past the third takes 13 points of the team's capacity and 0.1% of company sales a year in head-office cost.
- **Slides:** a new unit has its own slide for two years, and keeps it while you run four or fewer. Past four, the four largest established units share the Groups slide
  and the rest share "Our smaller groups".
- **Balance** (`bots/units-run.ts`, 40 careers each, edge over a neutral path; leaving it alone is +1.4%): always fold −0.8%, always keep apart −1.4%, buy only good ones +0.1%
  (beats leaving it 53% of the time), build every time +2.9% (57%), build at even odds +2.3% (42%), split and run both +0.9% (35%), split and spin one off −0.5% (25%). Measured before splitting was made a little better, in the one tuning round used.

### 7.3b Results adjusted for deals (build 4A, `game/restated.ts`, `engine/restate.ts`)
- **Like for like is the headline.** Every comparison restates last year for the company as it is now: what you sold is taken out, what you bought is put in. One small
  line says what was reported. It ends by itself after four quarters, when both years hold the same businesses. The Company tab and the EPS × P/E story use the same adjusted four quarters, so the P/E is one number on every screen.
- **The guide, board goals and estimates move** by what a deal does to the rest of the year, in the quarter it closes. Your own plan already had it if you set it that quarter.
- **The deal slide** (`game/dealslide.ts`) stays for a year: sales and EPS gained or given up, cash after tax, where the cash went, and the net effect.
- **Outside adjusted EPS:** gains and losses on a sale, deal and splitting costs, integration and write-offs. **Inside:** lost profit, leftover overhead, new interest, idle cash.
- **A new job starts clean.** The deals your old boss or a rival made are settled into last year's numbers when you take over, so they never come back on your clock.
- **A spin-off is never a fall in the stock.** Morale, stock grants, price targets, the price chart, the buyback record and the rivals' comparison all count the new stock holders got.
- **The gain on a sale and its tax stay with the sale.** "Each $1 of sales", the analysts' cash reading and the cash conversion target leave them out.
  So does free cash flow everywhere (`freeCash` in `engine/metrics.ts`): the scoreboard, the slides, and the board's goal, which no longer has to move for the tax.
- **Old saves** (version 21 and before) get their past deals rebuilt from the history (`game/saves.ts`).

### 7.4 Divestitures
For any BU or part of a BU:
- **Sell** to a buyer (cash, can pay down debt or fund buybacks; tax hit on the gain)
- **Spin off** to shareholders (no cash, can unlock a "conglomerate discount")
- **Carve-out IPO** (sell a slice and keep control)

Stranded costs remain after a divestiture unless you cut G&A to match.

**As built (`game/exits.ts`, on the annual unit review):** choose Exit, then the way out. With none chosen the unit stays.
- **Sell:** the CFO gives a price range; you pay 21% tax on the gain and choose whether the cash repays debt, buys back stock
  or stays. **Spin off:** holders get the new stock, it takes its share of the debt, and nothing is taxed. **List part:** 20%
  goes to the public for cash; you keep control, and can sell or spin off the rest later.
- **Stranded overhead** is 2.5% of the unit's sales a year. Cutting 90% of it costs 1.25 years of it, and morale. What you
  leave can be cut at a later review.
- **Prices are a gamble.** A buyer pays from 8% under the Street's value to 22% over it in ordinary times, less in a recession, and the
  CFO's range shows which. New stock from a spin-off opens about 20% under what the unit is worth, give or take 10%, because holders who
  never chose it sell, and splitting costs 4% of the unit's sales.
- **Conglomerate discount:** 4% in good times, much smaller in a recession. Fewer units win part of it back.
- **Split in two (build 4A):** each of the three first units has one natural split (`SPLITS` in `data/targets.ts`): worker safety, electric mobility, home repair. It costs 1.2% of the unit's sales.
  The halves add up to the old unit and then grow half a point faster each, for the focus. Either can be sold or spun off at a later review.
- **Does it belong outside?** Selling or spinning off shows three tests with a yes or no: worth more apart, a poor fit, and needing different money.
- The last unit can't leave, and only one can be part-listed at a time. A unit that left takes its people and programs along.

### 7.5 New industries (build 4B, `data/industries.ts`, `game/industries.ts`)
Six industries an industrial company doesn't know. Each has a mid-size and a large company to buy and one idea for the labs to build, all invented.
They come inside choices you already have (a company for sale, an idea in the labs, the yearly unit review), so there are no new decisions.

| Industry | Steps away | How it plays | Turns, against an ordinary industrial |
|---|---|---|---|
| Aerospace systems | 1 | A big contract is won or lost every two years | +1 |
| Healthcare | 2 | Ignores recessions; a regulator's verdict every six quarters | +2 |
| Software | 3 | Best margins; copied by rivals; loses customers in any year it isn't on Invest | +4 |
| Cloud & data | 3 | Fastest growth, heavy plants, price wars | +5 |
| Energy | 2 | Margin follows the price of power | −1.5 |
| Finance arm | 2 | Steady until a recession turns loans bad, worse if you were on Invest | −2.5 |

- **Distance.** Three steps at most. Each thing you own that helps takes one off (electronics for aerospace, a cloud for software). Shown as three bars with the reason.
- **Further is riskier.** Each step widens every due-diligence range, the gap between what you were told and what you get, and how an idea's market turns out. Each
  purchase or launch also has a hidden turn in its growth, up to ±5 points a year at three steps, with a longer tail on the good side. You hear about it a year in.
- **Someone who knows the trade.** A bought company's own people, or a hire from outside. Your own people take three years to learn it: until then customers drift away and contracts go worse.
- **Related units help each other** for two years after they meet: share and margin for both, by size. **Unrelated ones** (two steps or more) each take 8 points of the team's capacity and 0.08% of company sales a year.
- **Each is valued against its own industry**, outside the usual limit on how far a unit can sit from the company.
- **The sprawl discount.** 1.6% of value for each step beyond the first industry you know, 13% at most, growing over about a year. Beating your rivals on growth, margins and returns
  takes it away. It is also a weak spot that draws an activist who wants a break-up.
- **The board.** A mid-size purchase two or more steps away needs its yes (a no costs the bankers' fees); starting an idea there needs 40 (two steps) or 45 (three steps) board confidence. Large deals still go to the holders.
- **Balance:** `bots/units-run.ts`, one ten-year job each in the same 24 games, points a year over the rivals (middle game; worst tenth to best tenth). One tuning round used.

| How it plays | Average | Middle | Worst to best tenth | Beats leaving the company alone |
|---|---|---|---|---|
| Leave it as it is | +5.5 | +7.1 | 0 to +11.8 | |
| Focused: buys close fits only, at a fair price | +5.4 | +6.5 | −4.0 to +11.8 | 29% |
| Spread out: buys every business from a new industry | +4.5 | +4.7 | −4.6 to +11.0 | 38% |
| Spread out, but only at a fair price | +5.5 | +6.8 | 0 to +10.6 | 21% |
| Builds into every new industry | +4.1 | +6.3 | −5.0 to +12.9 | 38% |
| Builds into one only at 45% odds or better | +4.9 | +7.6 | −6.3 to +12.9 | 46% |

  So focused and spread-out companies both win most games. Spreading out costs about a point a year when done without thinking, and has the best top tenth.

## 8. You, over a career (as built, build 6)

Numbers in `data/ceo.ts`. What you are and what it does: `game/ceo.ts`. What you learn: `game/lessons.ts`. Screens: `app/src/screens/Me.tsx`.
The rule behind all of it: **it opens different ways to play, and doesn't make the game easier.** An ordinary CEO has 50 in everything, where
nothing changes. Below 50 you are worse than that, above it better, and boards expect more of a better name.

**Your background.** A career opens with a pick of four: engineer, finance, sales or operations. Each has one strength and one weakness,
and the same total. You learn 35% slower in the weakness for the whole career.

**Four skills, out of 100**

| Skill | What it does |
|---|---|
| Operations | Cost programs fail less and pay more. Trouble you didn't stop hits softer |
| Investor relations | Good results win more credibility, and misses cost less |
| Growth and R&D | Growth programs fail less and pay more. New ventures get better odds |
| Leading people | Morale, how loyal your leaders are, and how good the candidates are |

They grow from what you do: calls you make yourself, programs that finish (a failed one teaches about half as much), ventures, beats and
misses, the year guide, Investor Day, campaigns, deals and write-downs, hires, and how each year went. What you leave to the team teaches
nothing. The better you are, the less the same thing teaches, and one quarter teaches one skill 3 points at most. "You" lists what raised
each skill, and the reaction screen has one line on the quarter's lessons.

**Perks.** At the start of every second career year, "The year ahead" offers one of three: two that fit what you have done and one from
another side of the job. Each has a price. You can change the pick until you report, then it is for good. Leave it and it waits a year.
There are 14, such as Dealmaker (sellers ask less, but the board expects deals) and Juggler (one more program at once, but all of them are riskier).

**Reputation.** What you do counts towards 11 labels and fades by a seventh a year, so a label can be lost. Good: turnaround expert, empire
builder, cost cutter, innovator, keeps their word, builder of people. Bad: overpromiser, overpays for deals, hard to work for, job
hopper, fired before. "Keeps their word" also takes few misses: what you kept must outweigh what you broke 3.5 to 1. Each says what it does to your job offers, to who will work for you, and to boards, the Street and activists. They
come with you: bad ones cost confidence with a new board and credibility with its investors.

**What a name costs.** The stronger your name (return over the career, credibility, how jobs ended), the higher the board's goals
for sales growth, margin and EPS each year.

**Old saves** have their career read back from its history, and start with the skills and labels it would have earned. Quarters already
played replay as they were. **Standard games** (the 68% yardstick) have no CEO of their own, so nothing there changed.

Not built: a dealmaking skill of its own (dealing is a perk and a label), and "rally the troops".

## 9. Executive team

Slots: CFO, COO, CTO/CPO, CMO, CHRO, General Counsel, plus a group president for each business (§9.2).

- **One number, OVR,** for the job they hold, built from seven skills (§9.4), with an age and a potential that decide where it goes. Salary and equity asks.
- **Traits:** *Cost Cutter, Empire Builder, Street Darling, Visionary, Risk Averse, Poachable, Loyal*
- **Agendas and drama:** execs lobby, clash and can be poached. Departures move the stock, especially the CFO's.
- Each exec runs their area's **auto policy** (§3). Better execs mean you can stay hands-off.
- The **CHRO** affects morale, recruiting and comp efficiency.

### 9.1 As built in M4

Built ahead of M3 in the original plan order; M3 (workforce) was already in, so the CHRO's effects are real but light.
Code: `game/execs.ts` (the team, market, loyalty, poaching, clashes), `game/forecasts.ts` (exec reads, delegation,
track record).

**Slots and hiring.** Six seats: CFO, COO, CTO, CMO, General Counsel, CHRO. You inherit a team of mixed quality (two
strong, two middling, two weak, dealt to seats per world; a long-serving team has made peace with all but one feud).
The Team tab shows each exec's OVR as a range that narrows the longer they work for you (the skills are on tap), age and potential,
two traits, pay (cash + equity), loyalty and forecast record. **Replace** opens a market of
three candidates per seat (a strong, a middling and a weak archetype, re-drawn each quarter), rated as the CHRO
assesses them: a weak CHRO gives wide ranges. Better candidates ask more, and traits move the ask (a Street Darling
costs more, a Poachable one less). A hire joins at the next briefing; the outgoing exec leaves with 1.5 years of pay
as severance, and the Street reacts: a sudden CFO exit costs about 3–6%, any other seat about 1%, softened when a
successor is named; a Street Darling hire lifts the stock. Firing without a hire leaves an acting exec (weak reads,
costly autopilot) until you fill the seat. Exec pay runs through SG&A against a $27M/yr typical team.

**Information quality.** Every forecast on a decision card is a range from the exec whose area it is: CFO for finance
and capital cards, COO for plants, supply and capex, CTO for R&D and product, CMO for pricing, sales and customers,
GC for legal, CHRO for people. Width and accuracy follow their skills for the job: a strong exec is nearly exact (high confidence),
a weak one guesses wide and is often off (low confidence). Weak execs also lean the way their traits pull, more so
if they Spin Bad News: an Empire Builder or Visionary overstates growth bets, a Cost Cutter overstates savings, a Street
Darling overstates the cheer, a Risk Averse exec shades everything down and overstates risks. Hidden risks (delayed
consequences, a program's odds of failing at its gate) show only when the GC (on legal cards and deals) or the lead
exec has job skills of 55 or more; card notes no longer state the odds. The strategy menu shows each program's payoff
as the owning exec's range ("0.8x to 1.3x the plan"), and a strong exec partly sees how this particular attempt will
go.

**What nobody can see.** Situation cards are one-offs, so part of how each option turns out is hidden from every exec, however
strong (`TUNE.unknown`). It is sized to what is at stake on the card, not to the option, so ranges overlap and the option that
looks best on paper is best only about 60% of the time. It shows as wider ranges, a confidence one notch lower and a line on the
card. A second opinion doesn't remove it. Core levers, programs and the CFO's guidance read don't have it. An exec left to decide
acts as the situation unfolds, without the unknown but with their own error, and only when the case is clear.

**Recommendations and drama.** Each card shows the lead exec's view and a second voice (usually the CFO; the COO on
CFO cards), what each leaves out, and their picks behind a tap (§3d). Each exec picks by their own agenda (the CFO weighs EPS, the CMO revenue, the GC
risk, the CHRO morale), and a weak exec pushes their silo harder. Following a recommendation adds 3 loyalty;
overruling costs 7 (Loyal execs 3, Empire Builders 9). Loyalty drifts back toward 65. Rivals make offers for
your people (§9.3). A departure is announced at the next briefing and moves
the stock. A retention grant (a year's pay) restores loyalty. Clashing traits (Cost Cutter vs Empire Builder,
Visionary vs Risk Averse, Street Darling vs Risk Averse) cost 3 morale points a quarter each and wear on both execs'
loyalty until you settle them on the Team tab: back one (the other loses 20 loyalty) or split their turf ($4M).
Only one clash is active at a time, with a 2-quarter break between them. The news mentions it once and
says who steps in: if you leave it for 2 quarters, the CHRO (or a neutral exec, if the CHRO is in it) splits the turf.
What an exec says on a card always supports the choice they recommend (`game/quotes.ts`), and argues it from their own
job: every adviser has a written line for every choice they could back (`game/advice.ts`), and no line is used twice in the
deck. The core levers, which come round often, rotate through a few.

**Delegation.** Cards you leave undecided go to the lead exec when you report the quarter. They act on their own
read, biases included, and hold unless it beats passing. The COO keeps one slot open for you and fills the
rest, so one program runs in Year 1 and two after that (you can turn that off on the Team tab), and the CHRO fills an empty seat.
A weak CHRO's draft lets pay slip, but catches it up once it is 2% behind the market. The exec's quality also moves
the business a little directly: volume (CMO), gross margin (COO), R&D efficiency (CTO), recruiting and attrition
(CHRO), morale (average leadership). Tuned with the bots: autopilot with a strong team lands near even with the
rivals, with the inherited team 1 to 2 points a year behind, with a weak team about 6 behind.

**Track record.** Each quarter every exec forecasts their number (CFO adjusted EPS, CMO revenue, COO gross margin, CTO
pipeline value, CHRO attrition, GC one-off charges) as a range made before the luck. The Team tab shows
each range against what happened and keeps the running record (in range, average miss), so you learn
whom to trust.

**On the results screens.** Exec departures and hires get their own line in "What moved the stock". "Your decisions
at work" measures the team itself (replayed with an average team at typical pay), each quarter's team orders, and
marks autopilot calls with the exec who made them.

### 9.2 Group presidents (as built, build 3)

One runs each business (`game/presidents.ts`). They have a style, loyalty and pay.
They have the same skills, potential and traits as executives (§9.4).

- **They run the unit.** They draft its posture each year (it runs unless you change it), decide its cards when you leave them alone, and say
  what they would choose on the card. Each quarter they forecast the unit's sales as a range, and the Team tab keeps the score.
- **They can be promoted** to a C-suite seat they have the background for (§9.4): always COO, sometimes CMO, now and then CFO. From the Team tab
  or the hiring screen. No signing fee, a lower ask, you already know them, and it lifts their loyalty; whoever held the seat leaves.
- **Promote and backfill in one go** (`game/moves.ts`). Pick the job, then who takes over the one they leave: the bench, your other leaders who fit, or outsiders,
  each with OVR, style, cost and fit, or let the HR chief choose. If that opens another job, you fill it too. You see every move before you confirm, and one button cancels them all.
  Executives can change seats and presidents can change businesses the same way, without severance. A unit you leave open gets its deputy; a top seat gets an acting executive.
- **Retention grants** (a year's pay) lift loyalty by 25 and mostly keep rivals away for two years. Executives' grants do the same.
- **Commercial skill** moves the unit's growth and **operations skill** its gross margin: each 10 points from 60 is worth about 0.15 points of growth a year
  and 0.1 of margin.
- **Style** decides which posture gets the best out of them: a **grower** on Invest (+0.3 points of growth), an **operator** on Maintain
  or Harvest (+0.2 of margin), a **fixer** on Fix (+0.35 of margin). The unit review says whether the posture suits them.
- The effect builds like a posture's. A new president needs two quarters before anything shows.
- **Replacing one** offers their deputy (cheap, usually weaker), an outsider, and often whoever runs the same business at a rival. The
  screen shows what each would add against the one you have, on the unit's posture.

### 9.3 Poaching, both ways (as built, build 3)

- **They come for yours.** From Y1 Q4, at most once a year, a rival may make an offer to an executive or a group president
  (`game/raids.ts`). Good and unhappy people draw most of the calls; a weak stock and low morale draw more, and high morale fewer. Rivals also hire away key people below the top more often when morale is low. You **match it** (1.5 years' pay now and 25% more
  for good, and they stay), **make your case** (free; the card shows the odds, which rest on loyalty) or **let them go**. A president's
  deputy steps up; an executive's seat sits empty until you hire. Either way some volume leaves with them. The CHRO is never a target.
- **You go for theirs.** About half the time an executive opening has a fourth candidate who holds that seat at a rival: better, dearer
  and a year's pay to sign. A rival you take someone from calls your people more often for six quarters.

### 9.4 Leaders like players: OVR, fit, growth and the bench (as built, playtest session 2)

**One number for the job** (`game/skills.ts`). Seven skills: finance, operations, technology, commercial, people, legal and deals, and
leadership. OVR weighs the ones the job uses, so the same person rates differently in each job.

| Job | Mostly | Also | Leadership | Background it takes |
|---|---|---|---|---|
| CFO | Finance | Legal, operations | 20% | Finance |
| COO | Operations | Commercial, finance | 30% | Operations or sales |
| CTO | Technology | Operations | 20% | Technology |
| CMO | Commercial | Technology | 20% | Sales |
| General Counsel | Legal and deals | Finance | 15% | Law |
| CHRO | People | Legal | 30% | HR |
| Group president | Commercial and operations | Finance | 25% | Operations or sales |

- **What it does.** The job's own skills set how close forecasts land, whether hidden risks are seen (55 or more), how well they run what you leave
  to them, and their area's results. Leadership sets their people's morale and quitting, and the odds that their programs fail at the gate.
- **Position fit.** Everyone has a background (one or two fields), which is on the résumé, so there is nothing to guess. A job outside it is blocked,
  and the screen says why. The hiring screen lists your own people who can't do the job.
- **How well investors know someone** isn't a rating. It follows OVR, and a Street Darling is well known whatever their OVR.

**Growth** (`game/growth.ts`). After every fourth quarter each leader closes part of the gap to their **potential** (the OVR they could reach):
about a quarter of it before 40, a fifth to 45, a seventh to 50, then little, and never more than 6 points in a year (10 with your coaching). From 57 they slip by 0.6 to 1.3 points a year.
- **Faster with** good results against the rivals (their unit for a president, the company for everyone else), **your coaching** (two people at a time,
  $1M a year each, up to 2.5 times as fast) and **a stretch job** (the first two years after a move up, half as fast again). A strong boss speeds up the bench.
- **Potential is a letter:** A (85 or better), B (75), C (65) or D. It starts as a range such as "A to C" and narrows as you watch them.
- Each first quarter the Team tab lists who changed and why, and the news names the biggest move. Someone who improves gets half of it in a raise.

**The bench** (`game/bench.ts`). Four up-and-comers in their thirties, rated for the job they are heading for: two who could run a business, two in
corporate seats. The two who could run a business show the style they would bring (§9.2),
and each move says whether it suits that unit's direction. Coach them, move them up into a unit or a top seat they fit, or lose them: rivals watch the ones with high potential, and from
OVR 66 they grow restless without a bigger job. A place that opens is filled at the year's end; a strong CHRO spots better people.

**Hire or develop?** On the open market each point of OVR from 68 costs extra in pay, and outside stars are mostly past growing. Your own people ask 15% less. Everyone's ask, inside or out, scales with the company's size when you took the job (`team.pay`). Hire an
outsider for a job one of them could do (OVR 64 there) and that person loses 12 loyalty. The balance report checks that developing people beats leaving the
team alone, and that neither always hiring stars nor always promoting does clearly better than mixing the two.

**Honesty is a trait.** A Straight Shooter tells you about trouble two quarters early nearly every time, someone ordinary about 7 times in 10, and someone who
Spins Bad News about 3 times in 10. It also decides how far their other traits bend a forecast. About half the people you meet have neither.

**A biased forecast is flagged by name** when its author's traits bend it enough to matter: "Tomás is a Visionary: this growth number likely
runs high" (`game/reads.ts`). Strong, honest people lean too little to flag.

**Trouble and luck** (`game/surprises.ts`). About one quarter in six something starts to go wrong in someone's area. An honest leader brings
it to you two quarters early as a card: fix it, watch it (cheaper, and it hits half as hard) or hope. A less honest one says nothing, and you
read about it when it lands, with their name on it. The Team tab keeps count. About one quarter in ten something goes right for no reason.

**Outcomes vary** (`game/scatter.ts`). A choice's real effect lands above or below its forecast by hidden luck fixed by the seed. The ranges
you see include it. Replays are exact.

### 9.5 Rival CEOs (as built, build 7)

Each rival is run by a named person (`data/rivals.ts`, `game/rivalceos.ts`). It is one system with the rest: the same engine, the same deals, raids and market bets.

- **Style.** Price fighter, innovator, dealmaker, cost cutter or steady hand. It sets the rival's real budgets, prices, debt and purchases, so it shows in the results:
  over five years a dealmaker grows about 2 points a year faster with about twice the debt, a cost cutter has 2 points more margin and the slowest growth, and a price fighter and an
  innovator have the thinnest margins. No style gives a hidden bonus. Each CEO also has a skill, which helps or hurts the company a little and decides how often their plans flop or they overpay.
- **Plans.** At most one plan is aimed at you at a time, across all three, with two quarters of peace after it. About one lands every four or five quarters. Kinds: a price war, a launch,
  a deal, a push into your market, one of your big customers, or one of your leaders (the offer card of §9.3). They only plan what they can afford.
- **Hints.** One or two quarters before, someone on your team hears of it (CMO, CTO, CFO, COO or CHRO, by kind). The better they are, the clearer the word: who, what and when; or only who and where;
  or next to nothing; now and then a wrong rumor. A clear reading cuts the damage by a third, a rough one by a seventh.
- **The card** takes the quarter's situation slot, never an extra one. Answers: match, hit back elsewhere, team up (always something legal: a supply deal, a license, a shared plant, a joint bid) or ignore.
  What works turns on their style, how you stand with them, what each of you can afford, one clue and your main strategy.
- **Memory.** Each CEO has feelings about you from −100 to 100, which fade 4% a quarter. Outbidding them, hiring their leaders and raiding their customers hurt; teaming up, deals that work and
  buying from them help. With a grudge they plan against you up to 2.6 times as often, say why, and bid against you for companies. Past 20 they stop attacking, may offer a partnership, and may sell you a business about 8% cheaper.
- **Careers.** Once a year a board may fire a CEO who trails badly over two years; others retire from 64 or leave. One change a year at most. A new CEO changes the style and takes over a third of the old feelings. CEOs who lost
  a job can turn up at another rival. Take a rival's job and the one you replaced may run your old company, sore at you.
- **The page** (`app/src/screens/Rivals.tsx`, from the Street tab): what your team hears, each rival's CEO, style, results, latest move and history with you, and market share by end market among the four of you.
- **Old games** keep their past: a quarter played before this replays by the old rules (`QuarterLog.bosses`), and the CEOs arrive when the save is opened.

## 10. The Street

- **Market cap, total return and the ranking (`game/investors.ts`).** Every screen, the chart and the career score take these from one place.
  - **Market cap** sits beside the share price on the briefing, the Street tab and the reaction page, with its change since last quarter and since you took over. Always written like $18.4B.
  - **Total return to investors is the main measure:** the share price's change with dividends reinvested, shown as those two parts (and stock from a spin-off, when there is one).
    Buybacks are already in the share price, so they are never added.
  - **The chart** switches between share price (against the rivals' average), total return and market cap (a line for each rival).
  - **Where you rank** (Street tab): you and the three rivals by total return and by market cap, with your place in each and your place a quarter ago, this year or since you took over.
    The reaction page says it in one line: "2nd of 4 for what investors earned, 3rd of 4 for size". When the two differ, a line under it says what each means, and that what investors earned is the one you are judged on.
  - **Why market cap changed:** share price, new shares issued, shares bought back, and units spun off, in $M that add up. Shares count at the price they changed hands at,
    so a buyback is the cash spent on it. A spin-off has its own line and counts in total return, because holders got the stock.
  - **After a spin-off** both market cap changes say beside them how much went to holders and how much is what you kept. The two add up.
  - It is a scoreboard: it changes nothing about the stock, the board or the sack.
- **Guidance is once a year (`game/yearguide.ts`).** In Q1 you guide full-year EPS: *cautious*, *to plan* or *ambitious*, each with your CFO's odds.
  Leave it and the CFO guides cautiously. In the other quarters a small panel on the briefing shows what is in so far and what the CFO now expects.
  "Keep it" is already chosen; raise or cut if you want to.
  - The year's guide sets a guide for each quarter, and the Street's number follows it. A better CFO gives truer odds. Results are judged to the cent.
  - Making your guide earns board confidence (§4), more for a bolder one. Missing it costs 4 to 8 points, less if the rivals had a bad year too. Guiding well or badly is worth under a point a year in the stock.
- **What drives the P/E is how you compare (`engine/standing.ts`).** Your growth, operating margin and return on capital against the rivals'
  average add to or take from the multiple. The Street notices about a third of any change each quarter.
- **Credibility is small.** It is still a 0–100 score and still moves on hits and misses (§3b names each cause), but ten points is worth only
  a sliver of P/E. A habit of beating by a lot costs a little, less than half of what it did. A miss the rivals share costs less.
- **Analysts (`game/analysts.ts`, Street tab):** eight fictional firms, each with its own way of looking at a company: growth, margins, debt,
  cash, price and so on. Each gives Buy, Hold or Sell, a price target and one line built from your real numbers. The tab shows the average target
  against your price. After results, the stock screen lists who upgraded or downgraded you. They react to the business and have no effect on the stock.
- **The earnings call is gone.** The analyst Q&A stays switched off (`CALL_QA = false` in `game/call.ts`); the questions are kept for a later redesign.
- **Investor Day (as built in the strategy-depth pass, `game/investorday.ts`):** at Year 2 Q1, and every three years after.
  - Pick **one to three targets** out of revenue growth, operating margin, adjusted EPS, net debt/EBITDA, cash conversion
    and ROIC, each at **Conservative, Base or Stretch**. Every level shows its number and your CFO's odds of hitting it,
    for the plan as it stands.
  - **Only targets that mean something are offered** (`dayMetrics`). No debt target when you have almost no net debt or more cash than debt, no cash target against tiny earnings,
    and no ROIC target on tiny capital. The page says why one is missing. No debt target goes below zero.
  - **Announcing re-rates the multiple at once:** more for bolder targets, scaled by credibility.
  - **Progress** (on track, could go either way, behind) shows on the briefing and the Company tab.
  - **At the end** each target is judged on its own. A hit adds to the multiple and to credibility. A miss takes back what
    the Street paid and more, costs credibility and makes an activist likelier for six quarters. A miss costs more than a
    hit pays, so only promise what you expect to reach.
  - **One reset** midway replaces all the targets. It costs 10 points of credibility, the old premium comes back out, and
    the Street pays half as much for the new ones.
  - The second Investor Day of a five-year tenure falls in its last year, so you are judged on the first year of the plan
    at a third of the stakes. Leave the day blank and your CFO sets one safe target.
  - It has its own bar in "What moved the stock". It replaced the old one-year margin-promise card.
- **Valuation (`game/valuation.ts`, top of the Street tab):** your P/E, the rivals' average and the sector, and a **fair P/E**: the rivals' P/E moved by what
  the Street now pays for each point of expected EPS growth (PEG-style). A line and a table say why you trade above or below the rivals: growth, margin,
  return on capital, mix and targets, credibility, risk from debt, the mood on the stock, the latest quarter and R&D, net debt and its interest, plants wearing out, tax, and share count and small items.
  They add up to the gap, and one that reads 0.0 isn't shown.
- **A P/E that isn't meaningful.** When the last four quarters' earnings are a loss or under 2% of sales (`THIN`; or under $0.25 a share before splits), screens say so instead of comparing. A solidly profitable company shows its P/E however high it is. A rival without one stays out of the average shown.
  What funds and the board's advisers go by still counts every P/E, so nothing in play depends on this.
- **Stock splits (`game/splits.ts`).** At $300 a share or more the board offers a split on the briefing, to land near $100 (2, 3, 4, 5, 10, 20, 50 or 100 for 1). It is optional and never blocks the quarter; after
  "Not now" it asks again in a year. Only what one share is changes: value, returns, goals, the stock and the score are the same with or without one, and a test plays both. The engine keeps counting the original shares;
  every screen divides by `state.split`, so past prices, EPS, charts, guidance, targets, grants and old slides all read in the new shares, in old saves too. Text saved before is rewritten once. Each company keeps its own split when you change jobs.
- **What the stock does to the company (`game/stock.ts`, Street tab):** a falling stock costs morale (up to 8 points; a rise adds up to 6) and puts
  grants under water. A good year against the rivals makes hiring faster, brings better candidates and keeps headhunters away. Lagging them raises
  investor pressure, and with it the odds of an activist. New shares sell at a smaller discount when the stock is strong, so deals in stock cost less.
- **EPS quality:** the Street splits each year's adjusted EPS growth into operations and financial engineering (§5.2). From 40%
  engineered it starts to discount, fully by 75%: 5% growth that is all buybacks and tax costs half a turn. It shows as
  "Low-quality EPS" in "What moved the stock" and on the Street tab, and once half the growth is engineered an analyst asks about it.
- **Shared swings (`marketVol`, `economySwing`):** each quarter the market's mood moves, and it fades by 15% a quarter. The same mood moves the stock of
  you and every rival by the same share, whatever each owes, and customers' orders follow it over the next year (more for units that feel the economy most).
  So a slump first costs you P/E, then sales and EPS, and the reaction page says how much of it your rivals shared. Luck of your own stays small.
  **The rivals feel a slump much as you do** (`game/rivals.ts`): each keeps a normal amount of debt and buys back stock with the rest, builds the plants its orders need,
  and loses a little margin to competition every quarter.
- **Macro cycle and rates:** a hidden expansion → late → recession → recovery cycle, set from US history since 1945 (BENCHMARKS.md, "The economy"). A recession lasts two to six quarters, never more. Seven in ten are mild, two ordinary and one deep, and a deep one drags on longer. Growth runs 6 to 7 years between them, sometimes over 12, and 3 slowdowns in 10 end in a soft landing. In a ten-year career, about 1 in 6 players see no recession and 1 in 3 see two or more. How hard one hits each end market follows the same research (`data/markets.ts`). The Fed steps toward a target rate for each phase, up and down. Rates drive borrowing costs, multiples and bank interest income.
- **Capital allocation (as built, build 2; `game/allocation.ts`, `app/src/screens/Capital.tsx`):** where the cash goes is one yearly screen, and
  the center of the financial game.
  - **The yearly plan (Q1).** Free cash flow in, then the uses: dividend, buybacks, debt paydown (or new bonds), capital spending, and cash kept
    for deals. A **sources-and-uses chart** redraws as you change it. The CFO drafts a plan and runs it if you leave it.
  - **Board authorization (`game/authorization.ts`).** The board authorizes buybacks as a total, such as $2B. It lasts until it's used up,
    carries over years and commits you to nothing. The year's buyback must fit inside it. You can ask in any quarter, and the likely answer
    shows first: yes, less, or no, with the reason. The board weighs its confidence in you, debt, cash flow, whether the stock is cheap or
    dear, the economy, bonds coming due, recent asks and stock you overpaid for. If the Q1 plan needs more and you never asked, the CFO asks
    for about two years' worth with it. The bar ("$1.2B used of $2B") is always the dollars really spent since the program began; a new
    program folds in what was left and restarts the bar.
  - **Investors notice.** A new program lifts the price up to 0.8%, or not at all if the stock is dear. Announce one worth 5% of the company
    or more, use under a fifth of it in a year, and you lose a little credibility. An activist who wants buybacks makes the board more willing,
    and settling with one brings its own authorization. So does selling a unit to buy back stock, up to half the company; the rest stays in the bank.
  - **The quarterly check (Q2 to Q4)** is a few lines on the briefing: cash against the plan, the bar, and one tap to keep the plan. Ignore it
    and the CFO follows the plan. "Change it" opens the capital screen: put spare cash into buybacks (up to what is authorized), debt, plants
    or deals, or cut one of them back, one use a quarter; wait or buy faster; pause a stock sale. No new borrowing mid-year.
  - **Buying at the wrong time.** Buying with debt at 2.2x EBITDA or more, or with cash the business needs to run, costs 0.3% to 2% of the price
    in that quarter. Overpaying is bad news and makes the board less willing next time.
  - **Buybacks** pay only through the shares they retire, so the price is what matters. The screen shows your P/E against the fair P/E (above).
    Buying well under it is read as good news, and buying more than 10% over it as bad. The review scores what you paid against today's price.
  - **How buybacks drive EPS** (`game/shares.ts`; display only, it changes no rule). Every screen shows the same sum: profit ÷ shares = EPS, with the boost
    from fewer shares, the interest it costs, and the net, which can be a loss.
    - *The plan* shows three lines: without it, this year, and the full effect, which is a whole year with every share gone at this year's profit.
      Shares retired are counted at today's price. Interest is what the debt costs, or what the cash would have earned. Borrowed money goes to deals
      and extra plants first, and only the rest counts as borrowed for the buyback. It also says how much of the money only offsets new employee shares,
      and what the gain would be at a fair price when the stock is dear.
    - *The earnings slide* splits EPS growth into profit and share count. *The cash slide* gives shares retired, price paid and EPS a year beside the amount.
    - *The Street tab* shows bought back, issued and net by year since you took over, and what your buybacks add to a year's EPS.
    - Counts are in today's shares after a split, prices leave out a spun-off business, and a new job starts from zero.
  - **The dividend.** A raise helps a little. A cut costs 4% of the price plus a fifth of the size of the cut, and credibility. If cash runs
    out, the board halves it for you.
  - **Selling stock,** at the market a bit each quarter (1.5% discount) or in one offering (a bigger one), up to 10% of the company a year.
    The Street reads the reason and the price: **growth** (a full price, and deals or plants to fund: a small plus), **cheap** (selling under
    fair value), **repair** (paying debt down), **forced** (debt is already a problem: the worst) or **puzzling** (selling while buying
    back). Say it's for deals and don't buy anything, and it costs credibility at year-end.
  - **A target rating** (A, BBB or none) you tell everyone. It caps borrowing, and buybacks turn into debt paydown when the line is close. The
    screen shows what defending it costs. Harbor Ratings, the agency, writes a short note each quarter with an outlook.
  - **The maturity ladder** shows each bond, its rate, when it's due, and what refinancing it would cost today.
  - **Capital spending** above baseline adds a little margin for good, with less for each extra dollar. Below it, plants age.
  - **Balance:** the bots find no dominant rule among always buy back, never borrow, max leverage, always raise equity, always raise the
    dividend, and always putting extra cash into buybacks, debt or plants (BENCHMARKS.md). Max leverage loses badly; never borrowing is the safest and gives up some return.
- **Capital structure (as built in M5, `game/capital.ts`, `engine/accounting.ts`):** bonds, rates and the rating. What to do with the cash is the capital plan, above.
  - **You inherit three bonds** at fixed rates, $2.1B of your $3B of debt: $800M at 4.25% due Y2 Q2, $700M at 5% due Y3 Q4 and $600M
    at 5.5% due Y5 Q2. The rest is bank loans, whose rate follows the Fed and your debt every quarter.
  - **When a bond comes due,** a card takes the core-lever slot: a new 10-year bond (the default), a bank loan that starts a quarter point
    cheaper but floats, or repayment from spare cash. The rate quoted is the rate you get. The card says where rates usually go from
    this point in the economic cycle: over 100 test games, interest came out lower with the bond 71% of the time in a recovery, and with
    the loan 91% of the time late in an expansion. In an expansion or a recession it is closer (the loan wins about 6 in 10).
  - **Your credit rating prices it.** Lenders charge more past 2x net debt/EBITDA, twice as much more in a recession, and all new and floating
    debt costs another point once you lose investment grade at 2.8x (BB). A change of rating shows on "How the business did".
  - **Repaying debt** goes to the bank loans first, then to the next bond to come due.
  - **BBB to BB is a cliff.** Losing investment grade makes new and floating debt a full point dearer and takes about 10% off the P/E, against
    about 1.5% for A to BBB. Winning it back gives it back.
  - The Company tab's **Debt and dividend** panel shows the rating, how much more you could borrow before a junk rating, today's rate, each
    bond and its due date, and the dividend.
  - Games saved before M5 keep all their debt floating, so they play on as they were.
- **Heavy debt (as built, `nextPricedLeverage` in `engine/street.ts`, `debtGrowthDrag` in `engine/accounting.ts`):** past 1.75x net
  debt/EBITDA the multiple falls. Past 1.25x, rivals with cash out-invest you: 1.5% less growth a year for each turn above, in expansions and
  recoveries. **In a market slump investors run from debt first** (`slumpFear`): past 1x, each turn costs 0.4 of a turn of EV/EBITDA when the
  market is 10% under its usual level, and it comes back with the market. The Street is slow to notice new debt (2% of the gap a quarter) and slow to forgive it, so much of the bill lands on the
  next CEO. Anything past 3.5x is priced at once. Lenders block buybacks above 2.4x.
- **Activists and bids** (*built*; rules in `game/campaign.ts`, numbers in `data/campaigns.ts`):
  - **Why someone comes** (`game/exposure.ts`): a score from 0 to 100, made of the stock against the rivals, idle cash, margins below theirs, a unit worth more on its own, a cheap P/E and missed targets.
    "How exposed are you?" on the Street tab and the briefing shows the top three with what would lower each. The odds each quarter rise with it. Nobody comes in a job's first year or its last, there is one
    campaign at a time, and after one ends you get two quiet years.
  - **Five funds:** break-up, cost cutter, buyback, replace the CEO, and a patient builder who wants more research. Each asks for something sized on your numbers, with a hidden mark for how right it is.
    Break-up funds come in Q2 or Q3, so the sale can be made at the yearly unit review.
  - **Two to four quarters:** a letter, a public letter, then a vote or a promise. You can hear them out, offer part, settle (a board seat and the whole plan) or fight. A deal leaves a promise with a
    date. Keep it and they go home; break it and your holders vote. On the eve of a vote you can still buy a deal for two seats, but a fund you broke your word to
    refuses about half the time, and then the vote goes ahead.
  - **The vote:** five groups of holders lean on your stock, results, board confidence, how right the fund is and your record on promises, plus what you did in the campaign. The General Counsel gives the odds as
    a range. Losing costs two seats (three if they came for your job) and a lot of confidence, and under a bar it is the sack. Fund seats weigh a lagging stock more for two years.
  - **Bids:** a rival or a buyout firm offers a price built on fair value. Accept, ask for more (they may walk), look for a friendlier buyer, or reject. Reject a good price and they may go to your
    holders. A year later the board compares your stock with the price you turned down. Selling pays out your stock and ends the job, and rivals may call (§4).
  - **Your team:** the CFO judges the plan or the price, the General Counsel counts votes, and the president with most to lose speaks for the unit. Better leaders are nearer the truth. Left alone, the CFO
    decides, but nobody sells the company except you.
  - **It takes the quarter's situation slot,** so it never adds a decision. It shows in the briefing, on the reaction page and as one slide.

## 11. Ethical gray zone

Channel stuffing, aggressive accounting estimates, deferred maintenance capex, cookie-jar reserves. These fill a hidden **Scrutiny meter**. Possible outcomes: short-seller report, auditor pushback, whistleblower (a high-integrity exec or low-morale G&A), SEC inquiry, restatement, termination and career damage.

## 12. Sectors (v1)

| Sector | Archetype | Distinct flavor |
|---|---|---|
| Industrial / materials | "Minnesota Coatings & Adhesives" | Cyclical, capex, many BUs, portfolio pruning |
| Technology | "Fruitstand Computing" | R&D-driven, SBC/dilution matters most, growth multiples |
| Consumer staples | "Prompter & Gamble" | Brands, marketing, pricing vs. volume |
| Financials / banks | "J.P. Morgenstern" | Interest income, credit losses, capital ratios: separate model, milestone M8 |

## 13. Simulate before building?

**Yes, but do it cheaply and as the first Claude Code milestone, not as separate paperwork.**

- **M0 is a headless engine prototype:** no UI, just the core economic loop for one company in TypeScript, run thousands of times by bot strategies.
- **Questions M0 must answer:**
  1. Do stock moves look believable (quarterly swings, a 10-year TSR spread across strategies like real companies)?
  2. Is there a dominant strategy (e.g., always buy back stock, always cut costs)? If so, adjust the rules.
  3. Do decisions show up in results within a readable time lag (1–4 quarters, not 12)?
- Each later system (workforce, M&A, gray zone) gets the same bot-run check when it is added.
- **Don't** simulate everything up front. Tuning is easier once the code exists, and the bot harness makes it automatic.

## 14. Tech approach

- TypeScript + React + Vite, installable PWA; saves in IndexedDB.
- **Saves (as built):** one autosave after every choice, with "Saved" and the time in the header; three named slots; export to a file and import (`game/saves.ts`, `app/src/storage.ts`,
  `app/src/screens/Saves.tsx`). Anything that would replace or delete a game asks first, a new career included.
- **Updates keep games.** When you change `SAVE_VERSION`, add the step from the old version to `UPGRADES` in `game/saves.ts` and a save to `tests/fixtures/`. A save from another build plays one
  quarter on a copy before it opens. One that can't go on is set aside under Saved games with the reason, never overwritten. Version 20 and later carry on; older ones can't.
- **Past quarters may replay differently under new rules.** The choice ledger then measures every choice inside the replay, and what the update did goes to luck.
- `/engine`: pure TypeScript, deterministic with a seeded RNG, no UI dependencies.
- `/data`: sectors, companies, BUs, execs, analysts and events as config files.
- **Automated checks:** accounting-identity unit tests (balance sheet balances, cash flow ties), bot balance runs with summary stats, and Playwright tests at phone viewport (390×844).

## 15. Milestones

| # | Milestone | Outcome |
|---|---|---|
| **M0** | Headless engine prototype + bot harness | One company, 2 BUs, 3 statements, consensus/stock model, 4 bot strategies, balance report |
| M1 | Playable loop on the phone | Decision cards, earnings reveal, "What moved the stock" |
| Fun pass | Variety and consequences | Situational cards, delayed consequences, three named rivals, quarterly headlines |
| Core pass 2 | Steer, see, learn (§3a) | Strategic initiatives, operating scoreboard, "Your decisions at work", ~50-card balanced deck |
| M2 | Earnings call + guidance credibility | Guidance and tone before the call, 2–3 named analysts with results-driven questions, candid/spin/promise answers, visible credibility score, promises in the consequence queue, sandbagging multiple penalty (§10) |
| **M3** | Workforce: morale, attrition, comp, equity/dilution | Annual planning screen. *Built*, simplified in build 2 (§6) |
| **M4** | Exec team + delegation/auto policies | Forecast ranges by exec, recommendations, hiring market, loyalty and poaching, track record. *Built* (§9.1), after M3 |
| **Units** | Growth attribution + unit strategy (light §5) | EPS and revenue bridges, 3 BUs with cards, annual postures, sum of the parts, EPS quality. *Built* (§5.1, §5.2) |
| **Choices → EPS → stock** | One chain from choices to the price (§3b) | EPS by choice, price = EPS × P/E, each choice's mark on the company, fundamentals checks. *Built* |
| **Core pass** | Make choices count before M5 (§16) | Programs that pay back, an early read for guidance, people plan on demand, leaner deck. *Built* |
| **Strategy depth** | Variety pays, deals need digesting, promises get judged | Freshness, price fatigue, integration load, Investor Day. *Built* (§3a, §7.3, §10) |
| M5 | Capital structure + macro | Bonds, ratings, buybacks, dividends (§10). *Built* |
| **M6** | R&D → new BU | *Built* (§5.3). Divestitures came with M7 (§7.4) |
| **M7** | M&A (3 tiers, financing mix, integration, goodwill) and divestitures | *Built* (§7) |
| M8 | Tech, staples and bank sectors | |
| M9 | Activists, takeovers, gray zone | Activists and takeovers *built* (§10). The gray zone is not |
| **Build 3** | Career, group presidents, poaching | *Built* (§4, §9.2, §9.3) |
| **Business first 3** | Presidents who lead, end markets, more doubt | *Built* (§5.4, §9.2 to §9.4) |
| M10 | Persistent skills + Founder mode | Skills, perks and reputation *Built* in build 6 (§8). Founder mode is not |
| M11 | Balance pass + polish | |

**Rule:** after M1 and every 2 milestones after that, do a real playtest on the phone. If it's not fun yet, fix the core before adding systems.

## 16. Known issues


Found in the core pass 2 playtest and fixed in one pass after M2. `npm run balance` now checks all three with game-level
bots (`bots/players.ts`) that play full Quick Play tenures through the same session API as the app. Numbers below are
from the latest report (300 games per player, the same seeds for every player).

1. **"First option on every card" played as well as deliberate play.** *Fixed.* Situation options, and the opening
   R&D card, now show in a per-card random order (stable for that card, so a reload doesn't reshuffle). Core levers
   keep their scales in order, low to high, because a shuffled scale is unreadable. The first option everywhere now
   loses to the rivals (−4.6 pts/yr median edge), and deliberate play beats it in 91% of same-seed games.
   Deliberate play beats "second option", "last option", "always sandbag",
   "always stretch", "always candid", "always spin" and "always promise" in 58–97% of same-seed games ("always
   candid" is the closest).
2. **Deliberate play only tied the rivals.** *Fixed.* Deliberate play now beats the peer group by a median
   **+2.6 pts/yr** and in **61%** of games (after the smaller-bugs pass). Random play loses; autopilot now depends on the team (below). What changed:
   - **No more price spillover.** Rivals used to drift up toward the player's price level every quarter, so a
     raise lifted the whole peer group and the player's gains were shared. Now a rival follows a raise only by
     matching it, which is a move of its own and shows on the Street tab. After a price war, a rival works its
     prices back toward where it started.
   - **Overreaching on price costs bids.** A raise above 2% (above what rivals do) loses extra share, 2.5 points of
     share per point above 2% (it was 2 points above 3% until the pricing pass below), on top of the usual volume response. The decision screen's forecast includes it.
   - **The Street judges growth on volume.** Revenue growth that comes from price shows up as margin, not as a
     growth story that lifts the multiple.
   - **Rivals improve too.** Each rival's management runs its own improvement programs: a steady margin and growth
     inflow that builds to a plateau. Running programs keeps you level with peers; running them well, with good
     cards and a good call, pulls you ahead. Program payoffs were trimmed by 25% to match. A completed program
     still beats not running it in about 52–80% of seeds, depending on the program (rechecked after M3; the platform bet's payoff was raised once units got smaller).
   - **Credibility is a scarce resource.** It tops out at 0.95 however the call goes. Candor adds little once the
     Street already trusts you. A broken promise costs more (credibility −0.15, stock −5%). So "always candid" and
     "always promise" each lose to a mix that is candid on bad news, promises only targets inside the plan and
     spends spare credibility on a little spin after a good quarter. No single call style dominates.
3. **The R&D benchmark flag was red from Q1 with no context.** *Fixed: an intentional opening decision.* Y1 Q2
   (Q1 until the pre-M5 fix pass) always deals **"The R&D you inherited"** in the core-lever slot, and that briefing leads with an *Opening*
   line: R&D runs at 4.8% of revenue, above the 2–4.5% industrial range, because your predecessor bet on Transportation
   & Electronics (8% of its sales). The choices are to **trim** Electronics R&D into the range (EPS now, slower growth
   later), **refocus** by cutting Industrial R&D to fund Electronics (inside the range; Industrial growth slips),
   **double down**, or **keep the bet** (the default). If you keep or double the bet, the scoreboard flag says so
   ("Your call in Y1 Q2: you kept the inherited bet on Electronics") and stays amber, never red. No answer
   dominates: each one's median edge lands between +1.3 and +2.7 pts/yr. Trimming also costs 2% of Electronics volume.

Autopilot (M4): how much it loses now depends on the team running it: −0.7 pts/yr (mean) with a strong team, −3.1
with the one you inherit, −6.5 with a weak one (§9.1, latest report). Whether that feels right for
players who use autopilot to move quickly (§3, "a quarter in under 2 minutes on autopilot") is worth checking in the
next playtest.

Business units: reviewing unit by unit has the best median edge of all the posture patterns and beats each of them in
more than half of same-seed games.

### Playtest fix pass before M5

- **Guidance was free money.** The Street now expects your plan less your usual cushion, so "always conservative" never
  reads as a raise and gains nothing from guidance. A habit of big beats costs more of the multiple than it did.
- **The economy rarely turned.** 94% of 5-year tenures now see a slowdown or a recession, and the Fed both raises and
  cuts in 89%. The rivals' median TSR is 9.9%, at the top of the 7–10% target.
- **Also fixed:** stacked clashes and repeated news (§9.1), quotes that contradicted the recommendation, repeated analyst
  questions, credibility that stuck near the top (§10), long bets judged on 4 quarters (a 3-year view on every card),
  and a crowded Year 1, Q1 (the R&D opening moved to Q2).

### Smaller-bugs pass before M5

- **Spare cash (light version).** On autopilot, cash more than $400M above what operations need no longer sits. The CFO
  repays debt above 2x net debt/EBITDA (1.5x if Risk Averse), holds in a recession, and otherwise buys back stock,
  keeping $150M. Keeping the cash yourself stands for a year, and the Team tab has a switch. M5 replaces this.
- **Exec traits** can't contradict each other (Cost Cutter with Visionary, for one), and a Street Darling has at least
  70 Street cred (since playtest session 2 there is no such rating: a Street Darling is well known).
- **Division talent** was real but flat: every division started at 100 and barely moved. Inherited divisions now
  start, and settle, at different levels, averaging 100 across the company.
- **Rivals improve more slowly** (`RIVAL_PROGRESS`, a fifth of the old rate). Deliberate play beats them in 61% of
  games, up from 58.7% (target 60–70%). Their median TSR is 8.7%, down from 10.0%.
- **Still open (at the time):** 48 of 49 checks pass. Buyback-heavy leaves a better legacy than the passive plan in 71.9% of games
  (target 45–60%). That waits for M5.

### Core pass before M5

An analysis of the game so far found that programs added to EPS in only about a third of cases, always guiding
conservatively beat careful guiding, the people plan rarely mattered, and a few cards moved nothing. Fixed:

- **Programs pay back** (§3a). Their gains used to fade 10% a year (margin) and creep back within quarters (SG&A).
- **Guidance has something to read** (§10): the CFO's early look, analysts who follow a guide down, and little credit
  for lowballing.
- **The people plan is on demand** (§6.1).
- **Cards that moved neither EPS nor the stock are out of the deck:** the dividend lever, pension, refinancing, tax
  audit, patent suit and the chief chemist. The dividend and refinancing cards came back with M5; the pension card is still out.
- **No more near-zero stocks.** A levered company that still earned over $1 a share could fall to $0.70. Equity now keeps
  at least 20% of the business's value (`distressFloor`).
- **More slack.** Careful play beats the rivals in 65.0% of games by 3.2 pts a year (was 60.3%), autopilot in 46.3%.
  Playing the same games with programs beats skipping them 66% of the time, and guiding on the CFO's read beats always
  guiding conservatively 53% of the time: a small edge, so guidance is worth reading but not decisive.
- EPS explains 66.8% (engine bots) and 61.1% (deliberate Quick Play) of the stock's moves; sentiment and luck 9.5% and
  10.1%. 54 of 55 checks pass. Still open: buyback-heavy leaves a better legacy than the passive plan in 67.9% of
  games (target 45–60%), which waits for M5.

### Strategy depth (before M5)

Three rules so the same good move doesn't win every time: freshness (§3a), integration load (§7.3) and Investor Day (§10).
From the full report (300 games a player, the same seeds):

- A different program each time beats rerunning the same one in 68% of games.
- About one deal a year beats no deals by 1.6 pts a year. Stacking deals beats one a year in 12% of games, and loses 4.7
  pts a year to no deals.
- Realistic Investor Day targets beat always stretch by 3.9 pts a year and always conservative by 0.4. The second gap is
  small: safe targets are a fair choice, not a trap.
- Programs are about a third smaller than before, in cost and payoff alike, and vary more around plan. The plan shown is
  now what a program averages. Digital / IT modernization kept its cost and pays less, because it never lost.
- The one-year margin promise card is out of the deck; a short seller's report took its place.
- **Still open:** 57 of 62 checks pass. Buyback-heavy's legacy (67.9%, target 45–60%) waits for M5. Four slipped a little:
  EPS explains 57.9% of the stock in deliberate Quick Play (target 60%), because Investor Day now moves the multiple;
  careful play's median edge is just over 4.0 (target 2 to 4); guiding on the CFO's read beats always conservative in 48%
  of games (target 50%); and reviewing units one by one beats "invest, then harvest the last two years" in only 45%
  (target 50%).

### Exec advice and guidance that says something (before M5)

- **Advice from each exec's own job** (§9.1). 61% of what execs said was a stock line that fit any of them; now none is.
- **Guiding on the CFO's read clearly pays** (§10). Over 300 games on the same seeds it beats always guiding conservatively in
  63% (was 48%), by 1.0 pt a year on average (was even). Changing the guide at random gains nothing measurable.
- **Still open:** 58 of 62 checks pass. Careful play's median edge is now 4.7 pts a year (target 2 to 4), because it reads the
  CFO. Quarters with a move over 10% are 30.6% (target 20 to 30%). Buyback-heavy's legacy and the unit-by-unit review are
  as before.

### Pricing pass (before M5)

- **Careful play's edge is back in range:** 3.9 pts a year at the median (was 4.7, target 2 to 4), and it beats the rivals in 65% of games.
- **The pricing card was too easy.** Alone it was worth about 1.4 pts a year, while the other common cards were worth about
  nothing. Raises past 2% now lose bids faster (2.5 points of share per point, was 2 past 3%), and a year's raises still count
  together. 2%, 4% and 6% are all still worth taking at times. Any harsher and the card costs careful players money.
- **Rivals improve 25% faster** (`RIVAL_PROGRESS`). Their median return stays at 9.0% a year.
- **The CFO's read is untouched.** It beats always guiding conservatively in 62% of games (was 63%, within noise).
- **EPS is judged to the cent** (§10), so the balance counts a beat only when EPS tops the Street by a cent: 71.5% of quarters.
- **Still open:** 59 of 62 checks pass. The edge sits at the top of its range, and over 600 games it runs above 4 (main ran
  about 5.5). Going lower with these levers would push autopilot with a strong team under its own floor. Moves over 10%
  (30.9%), buyback-heavy's legacy and the unit-by-unit review are still out.

### Unit review pass (before M5)

- **Reviewing units one by one now beats every fixed pattern.** "Invest, then harvest the last two years" used to win 57% of
  same-seed games against it, for two reasons: investing paid even in units with no growth to win, and harvesting everything at
  the end cost little. Postures now depend on the unit's stage (§5.1).
- **Careful play's true edge was about 4.9 pts a year, not 3.9.** The report's 300 games were an unlucky sample. Careful play and
  autopilot are now judged over 1,000 games. On that measure careful play is down to 3.8 at the median (3.5 on average); on the old 300 games it is 2.9.
- **How:** smaller gains from Invest and Harvest, programs that pay about 10% less, and rivals that improve 50% faster
  (`RIVAL_PROGRESS`). Rivals can't go faster without pushing autopilot with a strong team under its floor.
- **The CFO’s read is as strong as before.** It beats always guiding conservatively in 62% of games (62% before), by about 1 pt
  a year on average (0.8 before).
- **Still open:** 60 of 62 checks pass. Careful play’s 3.8 is still above the 3 Alex asked for. Quarters with a move over 10% (30.9%) and
  buyback-heavy's legacy are as before.

### Situation cards pass (before M5)

- **Careful play is at 3.2 pts a year** at the median over 1,000 games (was 3.8; 2.8 on average, was 3.5), and beats the rivals in 61%.
- **Why it was high:** situation cards gave the answer away. Careful play did as well reading them as with perfect foresight, because
  forecast errors grew with each option's own effect and almost never changed which option looked best.
- **How:** situations now hide something from everyone (§9.1).
- **The CFO's read is untouched.** It beats always guiding conservatively in 63% of games (was 62%), by about 1 pt a year.
- **Autopilot is unchanged** with every team (strong: −1.4 on average), because an exec left to decide doesn't face the unknown.
- **Still open:** 60 of 62 checks pass. Moves over 10% (30.9%) and buyback-heavy's legacy are as before. Careful play's share of games
  won is near the bottom of its 60 to 70% range, so there is little room to go lower.

### Quieter luck pass (before M5)

- **Quarters with a move over 10% are down to 29.4%** (was 30.9%, target 20 to 30%).
- **How:** the stock's own luck, which no choice affects, is 2.2% a quarter instead of 2.8% (`idioVol`), for you and the rivals alike.
  Earnings, guidance and the market move the stock as much as before.
- **Careful play's edge is unchanged:** 2.8 pts a year on average over the same 1,000 games, before and after (the difference is
  0.01, give or take 0.04). The median is 3.1 (was 3.2), and it beats the rivals in 62% of games (was 61%).
- **The CFO's read is worth the same** 1 pt a year. It beats always guiding conservatively in 62% of 1,000 games, before and after.
  The report's 300 games show 60.3% (was 63.0%), which is sampling noise but close to the 60% floor.
- **Still open:** 61 of 62 checks pass. Only buyback-heavy's legacy (67.9%, target 45 to 60%) is out. Annual volatility is 18.8%,
  near its 18% floor, so there is little room to calm the stock further this way.

### Heavy buybacks pass (before M5)

- **Heavy buybacks leave a better legacy than the passive plan in 57.3% of games** (was 67.9%, target 45 to 60%), and in 56 to 58% on two
  other sets of 1,000 games. During the tenure they beat it in 48.5% (was 55.5%).
- **Why it was high:** the Street marked the stock down the moment debt rose, so the next CEO started from a cheap price and earned a
  levered return on it. Making debt cost more only lowered that starting price, and barely moved the number.
- **How:** the Street is slow to notice debt, heavy debt slows growth in calm years, and buybacks stop at 2.4x instead of 2.75x (§10).
- **Careful play's edge** is 2.95 pts a year on average over the same 1,000 games (was 2.85). It never carries that much debt itself; the
  0.09 comes from Bramwell, the rival that does.
- **Still open:** 61 of 62 checks pass. The CFO's read shows 59.7% against its 60% floor on the report's 300 games. Over 1,000 games it is
  62.3% and worth 1 pt a year, as before.

### Open playtest items pass (before M5)

- **A new game opens with your job:** the first briefing names what you inherit (Consumer has stopped growing, R&D above the range, no
  program running) and how you win, and marks the unit review "Start here". It shows in Year 1, Q1 only.
- **News has names** (`game/newsnames.ts`): every choice and returning consequence that moves the stock on news has a short noun phrase,
  so the headline says "The takeover rumor lifted the stock" and never quotes a card title. With several, it names the biggest on
  the side the news moved the stock.
- **One number each:** a price raise shows the whole volume it costs in time, before rivals respond (long-run elasticity plus lost bids);
  the leverage row shows the figure if you pass; each guide shows its odds and stock move as two numbers.
- **Exec forecasts are judged on the figures shown,** so a result equal to the end of the range counts as in range.
- No rule or balance number changed: the quick balance moved 0 of 62 checks.

### Last playtest items pass (before M5)

- The guide words follow the odds (§10), "News from your choices" is its own bar (§3b), and the recap leads with the stock (§3a).
- **Decision cards open the forecast with the trade-off** (`game/tradeoff.ts`): this year's EPS against value in 3 years, from the same ranges
  as the table. The pricing card's text is half as long.
- No rule or balance number changed.

### Two results screens (before M5)

- After guidance there are two screens, not five: the business, then whether your decisions are paying off, with the stock last (§3b).
- Programs show their plan against what happened. The older screens' detail moved to the Company and Team tabs.
- No rule or balance number changed.

### M5: bonds, credit rating, dividend (Dec 2026)
- Kept small on purpose: no new screen and no extra card slot. The rules are in §10.
- **Tuned:** a bond first cost 0.75 points over a loan, and the loan won 82% of games. At a quarter point the choice turns on the economy.
- **Balance:** 61 of 62 checks pass, as before. The CFO's read is back over its target (62.7%). **Now missing:** reviewing each unit
  beats "feed growth, fix the rest" in only 44.0% of games (target 50%, was 51.3%), though its average edge is still slightly higher.
- **Known limit:** bond or loan is worth about $5M to $20M of interest over a tenure, a cent or two of EPS a year at most.

### Unit review pass 2 (Dec 2026)
- **Reviewing each unit yourself pays again.** It beats "feed growth, fix the rest" in 56% of games (was 44%), and every other fixed
  pattern in at least 55%. On 1,000 other seeds it is 56% (was 52%, so part of the 44% was an unlucky sample).
- **The advice was wrong on Consumer:** it said Harvest at once, and fixing its weak margins first does better. It now says Fix for two
  years, then Harvest. Harvest in a declining unit keeps the margin a fix won; before, it leaked away, so Harvest was never the best choice.
- The review no longer warns of a second charge in a fix's second year: there never was one.
- **Balance:** 62 of 62 checks pass. Careful play is at 3.7 points a year at the median (was 3.5; target 2 to 4).
- **Known limit:** keeping Consumer on Fix for the whole tenure still does about as well as fixing it, then harvesting.

### Guidance and advice wording pass (Dec 2026)

- The plan in dollars, choices higher up when folded, wider odds at both ends (§10), "Your team says: Hold", and why a choice moved
  credibility (§3b).
- The only rule touched is the CFO's odds, which the careful bot also guides from.

### Feel pass before M6 (Dec 2026)

- You against the rivals on the results screens (§3b), fairer credibility (§10), every credibility change named, a
  tenure review that explains the job (§3c), clashes settled after 2 quarters (§9.1).
- Doing nothing is an answer in the row with the rest on every decision card, with one confirm button. The guidance button names your
  guide and stays in reach.
- **Tuned:** cheaper misses lifted the rivals too, so a miss costs 1.9 per unit (was 1.7) and rivals improve a quarter more slowly
  (`RIVAL_PROGRESS`).
- **Known limits:** guiding on the CFO's read is worth less than before, because a miss the rivals share costs less: about 0.9 points a year
  over always guiding conservatively (was 1.3, over 240 games). Luck was still the biggest bar the headline named in about 4 quarters of 10 (fixed since: §3b).

### Business first, build 1 of 5 (Dec 2026)

- From Alex's notes (docs/PLAYTEST.md): three results screens led by the growth waterfall, each choice measured on the business, only big
  moves re-rate the P/E (§3b), adjusted numbers for deals (§7.3), and the valuation panel and stock feedback (§10).
- **Balance:** 67 of 69 checks pass, two new misses. Careful play beats the rivals by 4.6 points a year (target 2 to 4; it wins 64% of games, in
  range), and the CHRO's default people plan now beats every other fixed rule. Left for the build that reworks pay and staffing.
- Saves from before (format 14) don't carry over mid-game: the accounting and the Street changed. Finished reviews still open.

### Capital allocation, build 2 of 5 (Dec 2026)

- The financial game is now a yearly capital plan with a light quarterly check (§10), and the people side is one plan with four levers (§6).
- **Program payoffs are about 5% smaller, cost a little less,** and rivals improve a little faster, to bring careful play back into its target.
- **The CFO sees a little more of the coming quarter,** so guiding on the read stays worth it now that quarters are steadier (§10).
- **Balance:** 69 of 71 checks pass. Careful play beats the rivals by 3.9 points a year (was 4.6; target 2 to 4) and wins 65% of games. No
  capital rule and no people rule dominates. Buying back when the stock is cheap rather than dear is worth 0.8 points a year.
- **Two near misses.** Guiding on the CFO's read beats always guiding conservatively in 59.7% of games (target 60%). New ventures under a
  weak team, meant to lose a little, gain 0.4 points a year. Venture costs were nudged back up after that report: about +0.3 over 600 games.
- Games in progress from before (format 15) don't carry over: the capital and people plans changed. Finished reviews still open.

### A career, build 3 of 5 (Dec 2026)

- The game is a ten-year career with contracts, a board that renews or ends them, offers from rivals and one score (§4).
- A group president runs each business (§9.2), and leaders are poached both ways (§9.3).
- **Balance.** Careful play over ten years at one company beats the rivals by a median 3.2 points a year (180 games). Over
  whole careers (90 games each way) careful play scores about 50 whether it stays or takes every offer, and beats the rivals by about a point a
  year: the bot is let go in about half of its careers and starts again at a weaker company. Autopilot loses either way.
- **Watch.** In the 5-year report careful play's median edge is 4.5 points a year against a 2 to 4 target (3.9 before). The mean (3.8 against 3.7)
  and the share of games won (64%) didn't move, so nothing was retuned.
- **Rivals over ten years.** Some used to go broke or pile up years of cash. A rival whose EBITDA margin falls under 10% now cuts costs, and one
  with spare cash past 0.75 times EBITDA buys back stock.

### Presidents who lead, markets and doubt, build 3 of 5 (Dec 2026)

- Presidents run their units and can be promoted (§9.2), ten end markets to bet on (§5.4), four new programs (§3a), and trouble, luck and wider
  outcomes (§9.4).
- **Fixed on the way:** leadership was meant to move morale, but the number was worked out and never used. It counts now.
- **Balance.** Full report: careful play wins 66.8% of games and nothing dominates (bets, programs, people plans, hiring, postures).
  63 of 71 checks are in range, against 68 before. Newly out: autopilot is a coin flip (50.7% of games, target 50% at most), careful play
  beats the closest fixed rule in 53.7% of games and no programs in 58.3% (both should be 60%), the closest fixed people plan in 49%
  (should be 50%), and rivals return 10.0% a year at the median (just over the top of 7–10%). Still out: careful play's median edge, +5.4
  points a year (target 2 to 4), and the CFO's read against always guiding low (53.7%).

### Balance pass (Dec 2026)

- **Rivals bet on end markets too** (§5.4), with ordinary judgment. Measured alone over the same 1,000 games, before anything else changed:
  careful play's median edge fell from 5.4 to 4.4 points a year, so the bets explain about 70% of the 1.4 points it was over its target.
  Autopilot went from +0.2 to −0.7.
- **Rivals press on your margins** (§3a). Their own improvement was cut to make room, so their returns stay in range.
- **Programs.** The strongest ones were trimmed: pricing, lean, automation, the cost reset and bolt-ons. Each row of the list leads with its
  payoff in EPS, so the gap between a good and a poor pick is there to be read.
- **The CFO's read.** Trust is worth more in the P/E but sinks in over a few quarters (§10). A warning that comes true wins back half the
  credibility you're missing, a guide cut costs the stock a little less, and missing the Street's number costs more trust. So calling it right
  pays, and guiding high (or low) every quarter doesn't.
- **Situation cards** are a little harder to read on paper. That is where most of careful play's edge came from.
- **Executives' direct effect** on sales and margins is halved; their reads and decisions matter as before. The new trust rules hit weak teams
  hard enough.
- **Everyone prices the pressure in.** The plan the CFO guides from allows for it, and so do the seller and your executives when a company is
  for sale. Without that, every quarter looked like bad luck and every deal like a mistake. The CFO's odds were refitted to match.
- **Smaller changes.** Fix costs more, and wins nothing further after two years. Investing in culture costs 1.1% of revenue. On autopilot,
  executives act on any option they think beats passing.
- **Test players.** The careful player now picks programs from the list, as you would; and "no programs" now stops the COO from running any.
- **Result.** Full report: 69 of 71 checks in range, against 63 before; all eight that were out before this pass now pass or sit at their
  limit. Careful play: +4.0 points a year at the median, winning 61.6% of 1,000 games. Autopilot: −1.3, winning 46.2%. Rivals return 9.2%.
  Careful play beats always guiding high in 63% of games, always guiding low in 68%, and running no programs in 82%.
- **Still out, accepted by Alex's rule (4.5 points or less, winning 60 to 70%):** careful play's median is a hair over 4.0.
- **Still out, new:** among the fixed ways to use cash, **never borrowing** beats all the others, and beats the CFO's own plan in 63% of
  games (50% before). Thinner margins make debt a worse deal. Careful play still beats it, but in only 57% of games (59% before).
- **Close to a limit:** a weak team on autopilot (−7.0, limit −7), stock moves over 10% (29.7% of quarters, limit 30%), and unit-by-unit
  reviews against the best fixed posture (52%, limit 50%).

### The board, yearly guidance and analysts (Dec 2026)

- Alex's playtest: "If you do badly you should be accountable to the board, and it should fire you." The board now sets goals each year, warns,
  puts you on probation and fires you mid-contract (§4). It replaces the score out of 100 at the end of a contract.
- Guidance went from every quarter to once a year, with an optional raise or cut (§10). The guidance screen is gone.
- Credibility shrank. Growth, margin and returns against the rivals drive the P/E. Eight analysts rate you from your real numbers.
- **Fired within a four-year contract:** careful play 10.7%, autopilot 12.9%, poor play 51.1% (full report).
- **Result:** 70 of 72 checks in range. Two are out and left for the next balance work: careful play's median edge is +6.4 points a year
  (target +2 to +4) though it wins a normal 66.1% of games, and the stock swings 15.6% a year (target 18 to 30%).
- **Saves:** games in progress from before this can't be continued.

### Leaders like players (Dec 2026)

Competence, leadership, integrity and Street credibility as four ratings became one OVR for the job, seven skills, position fit, age, potential,
a bench of four, coaching and an honesty trait (§9.4).

- **Tuned in two rounds.** First, always hiring stars beat a mix of developing and hiring by 1.2 points a year and coaching gained nothing. Star
  hires now cost a premium, coaching works up to 2.5 times as fast as growing alone, and passing over your own people costs their loyalty.
  In the full report, developing and hiring gains 2.0 points a year over leaving the team alone. Always hiring stars ends 0.1 behind it and always
  promoting 0.3 behind.
- **Left after two rounds.** Autopilot now beats the rivals by a median 1.1 points a year and in 53% of games (it should lose slightly). The likely
  cause, not measured by itself: people now get better on their own, even if you never look at them. Poor play is fired in 49.4% of games (target 50%).
  Careful play's median edge is +7.1 (it was +6.4 before this, target 2 to 4), though it still wins 67% of games. Volatility is unchanged at 15.6% (target 18 to 30%).
- Executives can't move sideways between top seats. Presidents and the bench move up; that's all.
- Nobody retires. Leaders past 57 only slip.

### A different company every game (Dec 2026)

Every career starts at a new company, with its own story, hidden prospects and allowance (§4.1). Numbers in BENCHMARKS.md, "Starting companies".

- **No set of postures wins.** The best single one is best in 12% of 160 starts (limit: a third): all three on Harvest.
- **Left after two rounds of tuning.** Careful play is fired in 13% of first contracts (target 12%), and in 23% after the big deal, where a
  bad patch can turn the debt into a spiral. Autopilot is fired about as often as careful play (12%), so care earns more but doesn't make the job safer.
  Thin margins and two companies in one are easier than their allowance says.
- Company-wide forecasts still know the hidden numbers. Only the unit review and the advice rest on the team's read.

### Careful play is safer than autopilot (Dec 2026)

- **Fired in the first contract:** careful play 9.4%, autopilot 11.6% (1,600 contracts each). On the big-debt story careful play is at 12%, from 22%.
- **Why it wasn't safer.** Careful play spends in year one and earns it back from year two, so it was as exposed as autopilot when a bad patch came early.
  Each cut to the guide cost 3 points, so three honest cuts cost more than the worst miss. And the careful test player ignored the board: it bought back
  stock with debt at 2.5 times EBITDA, and on probation it kept starting programs.
- **Rules changed:** cheaper guide cuts, and debt comes first for two years when that is what you were hired for (§4, §4.1).
- **The test player changed more than the rules did.** Most of the gain comes from repaying debt and answering a warning, which the game already allowed.
- **No free win:** careful play still loses the job in 7% to 13% of contracts on every story, and its return is unchanged (about 3.5 points a year).
- **Left:** the founder story is no safer with care (13% against 12%), nor is priced for perfection (8% against 6%); both gaps are within luck.

### My decisions matter more than the company I'm dealt (Dec 2026)

**Why results swung so much by company.** Each group's margin and growth were re-rolled every year, by up to several points, and the P/E's comparison with
rivals counted the same luck a second time. Then came the economy, start prices that didn't fit the story (cut to the bone, the big deal and the fallen star too dear, thin
margins too cheap), and rare disasters: a lawsuit could take 18% of a group's sales.

**Why careful play trails in Year 1.** Fix, Invest and programs cost about 6 points of return up front and pay back from Year 2, and the Street read Fix's costs as a
worse business. And executives acting alone could see how a situation would turn out, which you never could.

**What changed.** Yearly margin and growth luck is much smaller, lawsuits, recalls, failures and recessions are milder, and the P/E counts the comparison with rivals about
half as much. Invest wins more growth, Harvest more margin in a fading group, and rivals press harder on anyone who stands still. Nobody sees the unknowns. The board
weighs what your choices added and raises goals after good years (§4). First contracts, careful play and autopilot on the same companies:

| | Target | Before (100) | Now (100) | Now, 160 fresh companies |
|---|---|---|---|---|
| Correlation of the two players' returns | ≤ 0.6 | 0.92 | **0.73, missed** | **0.78, missed** |
| Careful play against the rivals, a year | +2 to +4 | +5.4 | +2.8 | +2.4 |
| Autopilot against the rivals, a year | slightly below 0 | +0.8 | −3.7 | −2.8 |
| Fired: careful play / autopilot | ≤ 10%, and at least twice as often | 10% / 13% | 2% / 18% | 2% / 11% |
| At 95+ confidence in Year 4: careful play / autopilot | rare | 42% / 36% | **25%** / 3% | **22%** / 5% |
| Careful play in Year 1 | | −9.3 | −5.1 | −5.1 |

**Left.**
- **The correlation is still 0.73 to 0.78.** With every surprise in a group switched off it was still 0.73: what is left is the company itself. Getting to 0.6 takes a wider gap
  between good and bad choices than "careful +2 to 4, autopilot slightly losing" allows, or companies that are more alike.
- **Year 1 is still bad** on cut to the bone, the fallen star and the big deal (−12 to −28 points), then turns. On fresh companies the rest run from −10 to +7.
- **Careful play is almost never fired now** (2%), below the 5% floor meant to stop any story being a free win.
- ~~The stock is much calmer than real ones.~~ Fixed by the next pass.
- ~~Small edges win more reliably without the noise.~~ Fixed by the next pass.

### Swings everyone shares (Dec 2026)

**What changed.** The market now has moods again, and you and your rivals get the same one (§10). Stocks move first and orders follow, so a slump also costs sales.
A slump hits companies with debt harder. The board raises yearly goals when the rivals have a good year too, or a boom would make every goal easy.

| | Target | Before | Now |
|---|---|---|---|
| Typical quarterly move of the stock | 8–12% | 3.7% | 8.6% |
| Quarters that move more than 10% | 20–30% | 2% | 26% |
| Debt-funded buybacks beat doing nothing | 45–60% of games | 85% | 59% |
| Selling Consumer in Year 2 beats keeping it | about half | 64–69% | 50% |
| Spinning Consumer off beats keeping it | about half | 84% | 48% |
| Harvest everywhere is the best plan | at most 33% of starts | 27% | 13% |

**How the three easy wins went.**
- **Debt-funded buybacks:** debt slows growth from 1.25 times EBITDA, and a slump takes more off the P/E of a company that owes a lot.
- **Selling Consumer early:** bids now run from poor to good, spun-off stock is sold at first, separating costs twice as much, and being a conglomerate costs 4% instead of 7%.
- **Harvest everywhere:** a group you harvest shrinks faster, and a mature one gains no extra margin.

**Left.**
- **Your company still matters a lot:** careful play's and autopilot's edges over the rivals correlate at 0.76, against a target of 0.6. (This is measured on the edge now;
  returns themselves correlate at 0.92, because everyone shares the market.)
- **Debt-funded buybacks** beat doing nothing in 56% of games in the full report, inside their range.
- **The full balance report** was run after this pass: 71 of 75 checks pass (19 missed before it). The first three rows above are the quick balance, the rest are separate probes. Still missing, worst first:
  - ~~**Autopilot with a weak team** loses 9.3 points a year to the rivals (target 3 to 7).~~ Fixed by the next pass.
  - **Trimming the R&D you inherited** is the best answer to that opening card on average, in bad games and head to head. No answer should be.
  - ~~**Autopilot with a strong team** loses 2.3 points a year (target: within 1.5 of the rivals).~~ Fixed by the next pass.
  - **The stock's yearly volatility** is 16.7% (target 18 to 30%).
- **The founder story** still trails its rivals under careful play.

### Autopilot loses less (Dec 2026)

**Why it lost so much.** Swapping one piece of careful play at a time into autopilot (96 games a team) showed the card picks cost little. The COO left two slots open, and there are only two in
Year 1, so **no program ran that year**, and only one after that. A weak CHRO also let pay fall behind the market for good.

**What changed.** The COO keeps one slot open for you and fills the rest. A weak CHRO still lets pay slip, but catches it up at 2% behind.

| Points a year against the rivals, 240 fresh games | Target | Before (full report) | Now | Careful play with the same team |
|---|---|---|---|---|
| Autopilot, strong team | −1.5 to +1.5 | −2.3 | +0.5 | +6.1 |
| Autopilot, the team you inherit | below 0 | −4.1 | −1.4 | +2.0 |
| Autopilot, weak team | −7 to −3 | −9.3 | −6.4 | −3.9 |

On the same 240 games, autopilot with the inherited team went from −4.2 to −1.4 and beats the rivals in 47% (30% before). Careful play gained 0.3, as the COO fills a slot it leaves open.
Over first contracts, careful play is fired 4% of the time and autopilot 19%.

**Left.**
- **Your company matters slightly more:** the two players' edges correlate at 0.79 over first contracts (0.76 before, target 0.6).
- **Unit presidents** still misread their business some years, which costs autopilot 1 to 3 points a year. Kept: it is what makes good presidents and your own review worth something.

### The company you're dealt matters less (Dec 2026)

**Why it mattered so much.** Playing the same companies through different luck showed that only about a fifth of the link between careful play's and autopilot's results is the company itself. The rest
is luck that hits that company and not its rivals. Above all, one slump costs some companies 13 points a year and others up to 39, because debt and thin margins magnify it, whoever is in charge.

**What changed.**
- A market swing moves every stock by the same share. Before, debt magnified it both ways. A slump still costs a company in debt extra (`slumpFear`).
- Each group's private luck in growth and margins is half as big, and the stock's own luck is 1.0% a quarter instead of 1.4%. The rivals get the same.
- Most of a head start or a handicap is in the price on day one (§4.1), so the eight stories start closer together.

| First contracts, careful play and autopilot on the same companies | Target | Before | Now |
|---|---|---|---|
| Link between their edges over the rivals (correlation) | ≤ 0.6 | 0.79 | **0.73, missed** |
| The same, on 320 fresh companies | ≤ 0.6 | 0.83 | **0.80, missed** |
| First contracts careful play wins against the rivals (usual / fresh companies) | no more than before | 63% / 65% | 62% / 65% |
| Careful play, points a year against the rivals | +2 to +4 | +3.2 | +2.8 |
| Autopilot, judged on what the company can do | below 0 | −1.4 | −1.2 |
| What the company itself is worth, typical size in points a year | | 3.7 | 1.6 |

**Left.**
- **0.6 is not reached, and this is the price of getting there.** A version with a much weaker economy reached 0.63. But then earnings explained 21% of the stock's moves instead of over 60%, and
  debt-funded buybacks won 73% of games instead of about 58%. Both undo things Alex asked for, so it was dropped. The next step would be rivals that feel a slump as much as your own company does.
- **Full report: 71 of 75 checks pass, and nothing dominates.** Stocks are a little calmer (15.8% a year, was 16.7%, target 18%). Two simple plans are now about as good as judging case by case:
  never granting stock (careful play wins 49% against it) and investing in every unit, then harvesting the last two years (47%). Neither is an easy win.

### Rivals feel the slump too (Dec 2026)

**Why they didn't.** In the same slump you and the rivals lost the same sales, about 20%, but your margin fell about 2 points and theirs about 0.6. They had too few plants: that cost them margin in good
years, and a slump that took the orders away gave it back. Two of the three also paid off all their debt and sat on cash.

**What changed.** Rivals build the plants they need, keep a normal amount of debt and lose a little margin to competition each quarter, so they are no stronger overall. The board after the big deal is stricter (§4.1).

| First contracts, careful play and autopilot on the same companies | Target | Before | Now |
|---|---|---|---|
| Link between their edges over the rivals (correlation) | ≤ 0.6 | 0.73 | **0.63, just missed** |
| The same, on 320 fresh companies | ≤ 0.6 | 0.80 | **0.66, missed** (other fresh companies than before) |
| Careful play fired on the big-debt story (usual / fresh companies, 40 games each) | about 15% | 5% | 13% / 18% |
| Careful play, points a year against the rivals | +2 to +4 | +2.8 | +2.5 |
| Autopilot, judged on what the company can do | below 0 | −1.2 | −1.6 |
| Fired, all stories: careful play / autopilot | ≤ 10% / 10–35% | 4% / 18% | 6% / 27% |

**Tried and dropped.** Giving rivals your own company's debt, margins and mix of sales: the link was no lower once they had enough plants, and they lost what makes them different. More opening debt on the big-debt
story: firings hardly moved, and the company mattered more.

**Full balance report:** 72 of 75 checks in range (71 before). The rivals' median return is back in range (9.2% a year, was 10.0%). Careful play beats the rivals by 3.1 points a year (was 2.5) and in 69.5% of games
(was 62.9%; the limit is 70%). The three misses were there before: daily share price swings are too small, one fixed workforce rule and one fixed plan for the units each do as well as careful play or slightly better.

**Left.** With no market swings at all the link was still 0.54, so most of what is left is the company and its own luck. Autopilot is let go in about half of big-debt games.

### Activists and takeover fights (Dec 2026)

`npm run campaigns` plays 100 ten-year careers each for careful play and autopilot, then replays every campaign careful play met with each answer.

| Per ten-year career | Careful play | Autopilot |
|---|---|---|
| Campaigns | 1.6 (none in 8% of careers, one or two in 81%) | 1.8 (one or two in 72%) |
| Fired, before → now (same 100 careers) | 0.65 → 0.68 | 1.48 → 1.50 |
| Career score, before → now | 55.0 → 53.6 | 31.5 → 32.3 |

The least exposed third of all careers meet 1.3 campaigns in ten years, the middle 1.75, the most exposed 2.1. About a quarter of campaigns are bids.

| Answer to every activist (121 campaigns) | Career score | Fired | Answer to every bid (36 bids) | Career score | Fired |
|---|---|---|---|---|---|
| Always settle | 51.0 | 0.79 | Always sell | 54.7 | 0.58 |
| Always offer part | 52.6 | 0.76 | Ask for more, then sell | 51.1 | 0.61 |
| Always fight | 49.5 | 0.86 | Find another, then sell | 49.4 | 0.64 |
| Never answer | 51.2 | 0.80 | Always say no | 52.9 | 0.69 |
| Judge each one | 51.7 | 0.75 | Judge each one | 56.1 | 0.61 |

No fixed answer is best or tied for best in more than 38% of campaigns. The gaps have a margin of about 1.2 points for activists and 3 for bids. No tuning rounds were needed after the first full run.

**Left.** The full balance report has no new misses: careful play beats the rivals in 67.7% of games (was 69.5%), and no answer on the opening R&D card dominates. Firings in the first
contract rose from 4.5% to 5.9% for careful play and from 23.5% to 28.9% on autopilot, both inside their targets. Two old misses remain: small share price swings, and one fixed plan for the units
that does as well as judging each. The two answers "ask for more" and "find another" come out behind on average, inside a wide margin (36 bids). Firings hardly rose:
most campaigns end in a kept promise, a won vote or a sale, and lost votes are rare (about 1 in 22 for careful play). Judging each activist scores no better than always offering part: a bot that follows its team is not a sharp player.

#### Closer votes (Dec 2026)

Alex asked for careful play to lose about 1 activist campaign in 8.

| Careful play, 200 careers | Before | Now |
|---|---|---|
| Activist campaigns lost | 11 of 228 (1 in 21) | 30 of 229 (1 in 8) |
| Campaigns that reach a vote | 77 | 96 |
| Bought off on the eve of the vote | 39 | 17 |
| Fired in a career | 0.67 | 0.70 |

- **What changed:** a fund you broke your word to takes a late deal only half the time (it always did). Holders split more evenly (`VOTE.scale` 12 to 16), and a broken promise costs a little less in the vote (9 to 6).
- **Tried and dropped:** making every fund stronger. Losses didn't move (9 to 12 of about 225), because careful play saw the worse odds and settled.
- **Answers still balanced** (`npm run campaigns`, 100 careers): settling scores 50.7, offering part 52.8, fighting 50.0, never answering 51.6. No fixed answer is best or tied in more than 38% of campaigns. Autopilot is
  fired 1.54 times a career (was 1.50).
- **Left:** about half the lost votes are heavy defeats: a weak company that also broke its promise. The table above this section is from before the change.

### Earnings slides and a new look (Dec 2026)

- **What changed:** results are slides and one reaction page (§3b), each company has its own look, and the briefing sorts decisions by what is at stake (§3).
  The Street, Company and Strategy screens open with the main point and keep the rest a tap away. Rules and balance are the same: three
  simulated careers end on the same share price and sales as before.
- **Left:** a deck is 8 or 9 slides with three groups, one more when a venture has news. On a short phone the earnings slide can scroll.
- ~~A first-year board goal can sit a hair under today's figure on the job offer.~~ The offer now says so, and why.

### Livelier earnings slides (build 3, Dec 2026)

- **What changed:** the slides in §3b: the right chart for each point, invented products, bolder colors, short motion (off when the phone asks for less),
  and a different cover and first slide for each kind of quarter. Looks and wording only. Decks saved before this build keep their old slides.
- **To see every kind of quarter:** `npx tsx tools/deck-scenes.ts <folder>` finds saves, then `node tools/deck-shots.mjs <out> <saves>` photographs them.
- **Left:** sales by product would need a new rule. When the CFO expects a loss, the guidance panel still offers "Keep" at 2% odds.

### Board-authorized buybacks and a plan you can change (build 1B, Dec 2026)

- **What changed:** the board authorizes buybacks, and the yearly plan can change in Q2 to Q4 (§10). This replaces the rule that a year's
  buybacks can't go past the Q1 plan.
- **The CFO's spare cash rule** no longer buys stock. In Q1 it can repay debt; after that, extra cash waits for you.
- **Old saves** load with this year's plan as already approved, and their past quarters replay as they were played.
- **Fixed on the way:** a unit sold for more than the company's market value could buy back every share, and a missing number could freeze
  the game (`roundToSum`).
- **Balance (40 games, mean yearly return over the rivals):** no tuning was needed.

| The CFO's plan | Extra cash to buybacks | to debt | to plants | Buys when cheap | Buys when dear |
|---|---|---|---|---|---|
| +2.7 points | +1.7 | +2.8 | +2.4 | +3.1 | +2.1 |

### The main strategy (build 2A, Dec 2026)

Points a year against the rivals over the first contract, the company's own head start taken off (`npm run main-strategy`, 10 starts of each company,
the same for every player, 9 minutes). A company's figure is good to about ±3 points. The five strategies are played with care by a bot that leans every choice toward its pick.

| Company | No single strategy | Innovation leader | Low-cost producer | Premium brand | Growth by acquisition | Cash machine | What suits the company | A new one every year | Best |
|---|---|---|---|---|---|---|---|---|---|
| A fallen star | +4.5 | +1.6 | +1.8 | +2.0 | +1.0 | +3.3 | +3.5 | −6.3 | Cash machine |
| The deal that went too far | −1.7 | −6.4 | −6.5 | −3.4 | −3.6 | −2.3 | −1.4 | −12.4 | Cash machine |
| A sleepy cash machine | +4.1 | +4.6 | +5.3 | +8.3 | +5.9 | +5.0 | +5.0 | +0.6 | Premium brand |
| All growth, little profit | +3.7 | −0.3 | +5.0 | +2.0 | +5.6 | +2.4 | +1.6 | −3.3 | Growth by acquisition |
| Two companies in one | −1.8 | −9.9 | +1.0 | −8.8 | +1.3 | +2.2 | +1.1 | −10.3 | Cash machine |
| The founder has left the building | −1.9 | −1.4 | −4.3 | −2.6 | −2.7 | −1.7 | −1.0 | −3.3 | Innovation leader |
| Cut to the bone | −2.9 | −6.7 | −2.4 | −4.4 | +0.8 | −1.7 | −1.7 | −5.4 | Growth by acquisition |
| Priced for perfection | +5.6 | +7.8 | +5.0 | +7.7 | +6.2 | +3.7 | +5.6 | +1.8 | Innovation leader |
| **All** | +1.2 | −1.3 | +0.6 | +0.1 | +1.8 | +1.4 | +1.6 | −4.8 | |
| Beat the rivals | 59% | 54% | 53% | 57% | 56% | 60% | 59% | 35% | |
| Fired | 10% | 21% | 14% | 20% | 9% | 10% | 10% | 29% | |
| Fit in the last quarter | 0% | 71% | 78% | 84% | 85% | 92% | 90% | 32% | |

- **No one strategy is best everywhere:** four of the five lead at some company. On the same company the best is acquisition 26%, premium 23%, innovation 15%, low cost 13%, cash 13%, no strategy 11%.
- **A mixed plan still works:** +1.2 points a year, third of six, and it wins as often as any.
- **Careful play doesn't win too easily:** picking what suits the company gives +1.6 against +1.2 with no strategy, the same share of wins (59%) and of firings (10%).
- **Chasing a new one every year** is the worst way to play: −4.8.
- **One tuning round of two:** acquisition was best at 5 of 8 companies and got less; innovation and premium got more and lose less in a recession.
- **Left:** low cost leads at no company on average (it is close behind at two). Innovation and premium still get you fired in 1 game in 5, mostly at companies they don't suit, where they lose 6 to 10 points a year.

### More variety, fewer obvious answers (build 2B, Dec 2026)

How it works: §3a (the deck) and §3d (what a card turns on). Measured with `npm run cards` (32 companies, eight moments each):

| | Before | After |
|---|---|---|
| The most common best answer on a card is best | 76% of the time | 50% |
| Cards where one answer is best more than 75% of the time | 30 | 0 of 89 |
| Following the team's pick is right | 41% | 40% |
| Reading the ranges carefully is right | 41% | 38% |
| Guessing is right | 32% | 30% |
| The two advisers agree | 85% | 81% |

- **Closest to obvious now:** underwater grants 67% (cash), top workplace 62% (recruit on it), free machines 61% (match the offer), wage war 61% (match), the ban ruling
  60% (rush the new recipe). Underwater grants, wage war and top workplace are rare, so theirs rest on 18 to 45 looks.
- **Not measured:** refinancing, viral reviews and the union drive never came up in the sample. Campaigns and early warnings aren't in the tool.
- "Best" is the likely value in three years, before luck. Many answers are within about 1% of a share, so a wrong one is rarely a disaster.
- **Tuning:** one round, of the two allowed.
- **A side effect:** an adviser who misses the clue gives a range that is too narrow, so a weak executive's ranges are now 1.5 times as wide as a strong one's, not 1.8.

### Simpler, faster, and thinking pays (build 5, Dec 2026)

Measured by playing a whole career at each company size through the real phone screens. Minutes are a rough estimate: half the words on screen at a normal
reading speed, a second a tap and six a decision. Nobody has timed a person.

| A normal quarter (not the first of a year) | Before | After |
|---|---|---|
| Small company | 1,630 words, 3.8 min | 1,250 words, 2.9 min |
| Mid-size | 1,910 words, 4.5 min | 1,380 words, 3.3 min |
| Large | 1,940 words, 4.5 min | 1,350 words, 3.2 min |
| Slides | 8 or 9 | 3 to 6 |

The first quarter of a year, with its plans, went from about 5 minutes to 3.7.

**Thinking against guessing.** What nobody can know about a card blurs its forecasts less (`TUNE.unknown` 1.9 to 1.2), so weighing it well shows up in the result.
`npm run cards` measures a new player, one who weighs the facts the forecaster leaves out, by direction only:

| On 89 cards | Before | After |
|---|---|---|
| Right: a guess | 30% | 30% |
| Right: the team's pick | 40% | 43% |
| Right: reading the ranges | 38% | 40% |
| Right: reading the whole card | 57% | 63% |
| Of what the best answer adds over a guess, reading the whole card gets | 59% | 69% |
| The most common best answer is best | 50% | 50% |
| Cards where one answer is best more than 75% of the time | 0 | 0 |

Over a whole career at a large company (40 games, the same careful player apart from the cards, career score out of 100): guessing the cards scores 9 before and after;
reading the whole card 48 before and 52 after. With 40 games, a few points of that could be luck.

- **Tuning:** two rounds, the most allowed, and the second was taken back. Making the facts on a card count 40% more (`STEP` in `game/angles.ts`) widened the gap to 51 points,
  but helped autopilot just as much: over the full balance report it beat the rivals in 54% of games (at most 50% wanted), and careful play in 72% (60 to 70%).
- **Left:** a small company gains less from it (43 to 44), because it gets about one card a quarter.
- **Balance now** (quick check, 40 games): careful play beats the rivals in 70% of games (limit 70%) and autopilot in 50% (limit 50%), both at the edge. One fixed capital rule comes out
  ahead of a careful plan again, and buying on the execs' read costs 0.3 points a year, on its limit. The full report wasn't rerun on this setting.

### You, over a career (build 6, Dec 2026)

How it works: §8. Measured with `node tools/fast.mjs bots/ceo-run.ts` (whole ten-year careers on the same seeds, 120 a row, all three company sizes; `±` is one standard error):

| Careful play | Career score | Against no skills | Beats rivals | Fired | Over 95 confidence, Year 4 |
|---|---|---|---|---|---|
| No skills | 54.4 | | 68% | 0.61 | 9% |
| Engineer | 54.5 | +0.1 ±1.6 | 66% | 0.68 | 9% |
| Finance | 53.5 | −0.8 ±1.8 | 71% | 0.77 | 7% |
| Sales | 53.2 | −1.2 ±1.6 | 66% | 0.68 | 7% |
| Operations | 55.2 | +0.8 ±1.7 | 70% | 0.68 | 7% |

- **Skills don't make it easier:** the four average −0.3, and win as often as no skills (68%). What a name costs in goals pays for what skills add.
- **Skill doesn't save bad calls:** with every skill at 80 all career, random play scores 6, loses to its rivals 91% of the time and is fired 2.6 times. Leaving it to the team scores 40, careful play 69.
- **High confidence is rarer:** 7% to 9% of Year 4 quarters, and 21% for that CEO with every skill at 80.
- **Other ways to play** (72 careers a row), with skills against without: changing jobs 46.3 against 47.2, buying companies 57.8 against 56.8, autopilot 39 against 38, random 2.7 against 3.7. No path gains or loses more than about a point.
- **Perks** (48 careers each, against none): 13 of 14 are within about two standard errors, from Friend of the holders (−3.4 ±2.0) to People first (+3.2 ±1.7). **Juggler is the
  exception at +6.9 ±2.6.** It was level in the first run (−0.1, 42 careers), so it may be luck, or it may be a little too good. Both tuning rounds were used, so it stands.
- **Tuning:** two rounds, the most allowed. The first eased what a name costs and gave every background a fairer start (skills were 4 points too hard). The second closed the gap between Finance and Operations.
- **Left:** One size alone is 40 careers a row, so differences of 3 or 4 points there are luck.
- **Juggler again (Jan 2027):** over 201 careers on new seeds it is worth +1.4 ±1.3 against no perk, and wins 70% against 69%. The +6.9 was mostly luck, so it is unchanged.
- **"Keeps their word" is rarer (Jan 2027):** careful careers that end with it fell from 65% to 40% (201 careers; 37% to 43% at each company size). What you kept must now outweigh
  what you broke 3.5 to 1, not 2 to 1. Asking for more beats instead would have put it in Year 8 or 9, and almost out of reach at a small company. Scores (54.1, was 54.2) and wins (69%) didn't move.

### Rivals that feel alive (build 7, Jan 2027)

Rival CEOs as in §9.5. The old one-off cards for a rival's price cut, launch and merger are no longer dealt; the planned ones took their place.
- **Styles** (36 company-runs of five years each): stock return a year 3.5% to 7.6%, against 5.7% under the old rules. A cost cutter does a little best, a price fighter a little worst.
- **No answer is always best** (160 cards of each kind at 20 companies): the top answer is best 31% to 46% of the time on the five attacks, 67% on an offer to partner.
  Reading the whole card is right 56% of the time, a guess 26%.
- **Careful ten-year careers** (144, same seeds before and after, all three sizes): score 50.5 before, 48.6 after (±2.4); beats the rivals in 60% and 59%. By size the differences are small, mid and large
  +3.0 ±3.5, −5.6 ±4.0 and −3.0 ±4.6, so none is clearly real. Measured before the second tuning round, which only made rivals' hits softer.
- **Left to the team** (432 five-year games): fired 36% before, 35% after; the yearly gap to the rivals goes from −1.4 to −1.9 points (±0.2), and wins from 45% to 41%. Rivals who plan punish not paying attention a little more.
- **No repeats:** each kind of planned move sits out 14 quarters, like every other situation.
- **Tuning:** two rounds, the most allowed. The first evened out the answers. The second made every hit from a planned move a quarter softer (`HIT`).
- **Careful five-year games** (300, same seeds): beats the rivals in 66.3%, was 67.7% (target 60–70%).
- **The quick balance** (40 games a player) put six checks outside their targets, careful play among them at 55%. Played again on 120 to 300 games, all six are inside: rivals' return 9.3% a year
  (7–10%), a weak team left alone −6.8 points (−7 to −3, close to the edge), always hiring stars −0.0 and always promoting −1.2 against developing people (at most +0.3), and no fixed unit pattern
  dominates. The full report wasn't run.

## 17. Open questions
- Working title: *The Street*, *Beat & Raise* or *Consensus*?
- ~~Should rival companies react to you?~~ Yes: three named rivals since the fun pass.
- Historical scenario starts (e.g., CEO in 2007)?
