# Ceo-sim: *The Street*

CEO/CFO career simulator. See [GAME_DESIGN.md](GAME_DESIGN.md) for the design.

## Status: choices → company → EPS → stock (GAME_DESIGN.md §3b), after business units and growth attribution (§5.1, §5.2)

A ten-year CEO career that starts at Minnesota Coatings & Adhesives, against three named rivals who can hire you away. Each quarter:

1. **Briefing:** three news lines, most important first (anything that came back, team news, the economy, a rival, the sector) with "more" for the rest, then your decisions, the share price, a line chart of the stock (1M / 6M / 1Y / tenure, one faint line for the rivals' average from the same start, earnings dates), the Street's EPS estimate, your guidance, credibility, your running initiatives (progress bar and next milestone), and 3 slots: the strategy slot, one core lever and one situation. Year 1, Q1 has the unit review, the annual plan and one card; Q2 brings **the R&D you inherited**: R&D runs above the industrial range because your predecessor bet on Advanced Materials, and you choose to trim it, refocus it, double down or keep the bet.
2. **Decision:** one card per screen. A situation's options show in a per-card random order (core levers keep their scales low to high), so no screen position is a strategy. Each option shows the lead exec's forecast against passing, as a range with their confidence: EPS and revenue over the next 4 quarters, a 3-year view (revenue, EPS, value a share), leverage, credit rating, a P/E re-rating if it's a big move, and the delayed risks if they can see them. One or two execs recommend a choice, in words that match it. Everything you don't decide goes to the lead exec.
3. **The year ahead** (Q1 only; `game/board.ts`, `game/yearguide.ts`, `app/src/screens/Year.tsx`): four goals to agree with the board, and full-year EPS guidance with the CFO's odds. In other quarters a panel on the briefing keeps the guide unless you raise or cut it.
4. **The results, as slides** (`game/deck.ts`, `app/src/screens/Deck.tsx`): a cover and first slide that suit the kind of quarter, then highlights, sales, products, groups, costs, margin and EPS by your choices, your main strategy, cash, and the year against the guide and the board's goals. Skip them, or reopen any past deck from the Company tab.
5. **How they took it** (`app/src/screens/Reaction.tsx`): the stock as EPS × P/E (`engine/attribution.ts`) and why, your P/E against the rivals', analysts who changed their rating, and the board's confidence in you. Low confidence brings a warning, then probation, then the sack.

First-time tips are in `app/src/tips.ts` and `app/src/components/Tip.tsx`.
The briefing leads with the two or three decisions that matter most (`game/priorities.ts`, `app/src/components/DecisionList.tsx`); the rest show your team's pick. Each company's logo, colors and earnings report style are in `app/src/brand.tsx`, and their fonts in `app/src/fonts.ts`.

The detail is on the Company tab: **what drove growth** (`engine/bridge.ts`, `app/src/screens/Bridges.tsx`), with EPS by choice (`game/ledger.ts`, `game/choices.ts`) and by source, and revenue by unit and driver. The bars add up exactly.

**Strategic initiatives** (`game/initiatives.ts`): the Strategy screen offers 12 multi-quarter programs (pricing excellence, 80-20, a product push, a new region, sales expansion, digital/IT, a cost reset, working capital, bolt-on M&A, an R&D platform, automation, customer experience). Each has upfront and per-quarter costs, a 2–8 quarter duration, milestones, a gate where it can fail and a payoff that varies around plan. You run 2 at once in year 1 and 3 after, and can start, scale up or kill one at the start of any quarter. The gains last, so most programs pay back within two to three years: the menu shows the expected payback and each program's EPS so far (`game/payback.ts`). A repeat in the same place finds half as much.

**Strategy depth:** each program has a freshness per unit that a finished run halves and ten quarters restore, and repeated price raises tire customers the same way (`game/initiatives.ts`, `game/cards.ts`). Acquisitions add integration load that fades over 7 quarters; past the team's capacity, deals go wrong more often (`game/integration.ts`, meter on the Strategy screen and deal cards). At Year 2 Q1 and every three years, **Investor Day** (`game/investorday.ts`, `app/src/screens/InvestorDay.tsx`) has you set one to three public targets with your CFO's odds; the Street pays at once and settles up at the end.

**Main strategy** (`game/strategy.ts`, `app/src/components/MainStrategy.tsx`): one pick a year, on the year-ahead screen. Everything else you run works with it or against it; good fit builds over quarters and pays in sales and margin, and changing it loses most of that.

**Business units** (`game/bu.ts`, `app/src/screens/Units.tsx`): three units, each with its own card on the Company tab (revenue, growth, margin, ROIC, capital intensity, stage, Street multiple). Every Q1 you set each one's posture: Invest, Maintain, Harvest, Fix or Exit (a flag for now). Postures move budgets first and growth and margin later, and the right one depends on the unit: Invest pays where there is growth to win, Harvest where growth has gone. The Street values the company as the sum of its units, and discounts EPS growth that comes from buybacks, tax or one-timers.

**Operating scoreboard** (`game/kpis.ts`, Company tab): revenue and orders, book-to-bill and backlog, sales and R&D pipelines (R&D programs by stage with launch quarter and revenue), gross margin, SG&A % and SG&A vs revenue growth, R&D %, capex, FCF and leverage, each with an 8-quarter sparkline. A metric turns amber or red outside the BENCHMARKS.md industrial range or after 3 quarters moving the wrong way.

**Situations** (`game/events.ts` to `game/events5.ts`): about 85 event cards in 8 categories, 8 of which only come up when the workforce gives them a reason (customers, supply chain, people, product & R&D, competitors, regulatory & legal, finance & capital, opportunities), drawn by the state of the game (macro phase, margins, leverage, org health, recent choices, what the rivals just did). Examples: a key customer threatening to leave, a supplier price spike, a quality defect, a union contract, a rival's price cut, a takeover rumor, a big contract, a rival stumbling, a bolt-on for sale. Each has two or three real choices plus a default that is what happens if you let it ride. What the best answer depends on is on the card (`game/angles.ts`, `game/turns.ts`), and the team's pick waits behind a tap. A situation never comes back within 14 quarters, even in a new job, a category never comes two quarters running (at most 2 in any 6), union and labor cards come at most once every 6 quarters and bids once every 4.

**Consequences** (`game/consequences.ts`): many choices schedule a delayed effect that resolves 1–4 quarters later as its own card (strike, plant outage, a margin promise coming due, integration trouble) or as a headline. Each one names the decision that caused it. The Decisions tab lists what could still come back.

**Rivals** (`game/rivals.ts`, `game/rivalceos.ts`, `game/rivalcards.ts`): Vantrell, Ostrander and Bramwell. Each is a full engine company in the same macro world with its own luck, run by a named CEO whose style (`data/rivals.ts`) sets its budgets, prices, debt and deals. They answer your price moves (match, hold or undercut), plan one move at a time against you with a hint first, remember how you treat them, bid for the same deals, and get fired, retire or change companies. They bet on end markets every year, as you do. They are the peer group for TSR, averaged on the chart and one by one on the Street tab. They follow your price raises only by matching them (a visible move), and their managements run improvement programs of their own, so running programs keeps pace and running them well gets ahead. Over 1,000 bot tenures, deliberate play beats the rivals by a median 3.2 pts/yr and in about 61% of games; autopilot and random play lose.

**Capital allocation** (`game/allocation.ts`, `app/src/screens/Capital.tsx`): each Q1, one screen decides where the year's cash goes (dividend, buybacks, debt, capital spending, deals) and whether to sell stock or bonds, with a sources-and-uses chart; Q2 to Q4 bring a light check, where extra cash can go to buybacks, debt, plants or deals. Buybacks need the board's authorization (`game/authorization.ts`), and `game/shares.ts` with `app/src/components/Shares.tsx` shows what they do to EPS. The CFO drafts and runs it. Your P/E against fair value decides whether buybacks and stock sales read well, a dividend cut or losing investment grade hurts, and a rating agency comments (`game/capital.ts`).

**Workforce** (`game/workforce.ts`, `app/src/screens/Plan.tsx`): one people plan a year (raise, bonus, equity pool, culture), drafted and run by the HR chief; it comes to you only when something needs you. It moves morale, attrition and talent for the whole company. Equity grants hold people but add stock-based comp and dilution, and lose their hold when underwater. People cards (`game/events3.ts`) react to all of it.

**Career** (`game/career.ts`, `app/src/screens/Career.tsx`): ten years over several contracts. Each career starts at a different company with a story of its own (`game/origins.ts`, `app/src/screens/Offer.tsx`), and you are judged on what that company could do. The board can fire you in any quarter or renew you, rivals offer you their top job, and it all ends in one score and a résumé. Each job is a session of its own that can start from a rival's company (`SessionOptions.start`).

**Executive team** (`game/execs.ts`, `game/forecasts.ts`, `app/src/screens/Team.tsx`, `app/src/screens/Move.tsx`, M4): six execs (CFO, COO, CTO, CMO, General Counsel, CHRO), inherited at mixed quality, each with one overall rating (OVR) for the job, built from seven skills (`game/skills.ts`) and seen as a range, an age and a potential (`game/growth.ts`), traits, pay and loyalty. Four up-and-comers sit on the bench (`game/bench.ts`). Every forecast on a card is a range from the exec whose area it is, with their confidence; weak execs guess wide and lean the way their traits pull, and only a strong enough exec sees the hidden risks. On situations, part of the outcome is hidden from every exec, so ranges are wider and overlap. Each card shows one or two recommendations that can disagree; overruling execs costs loyalty, and rivals make offers to your best and unhappiest people (`game/raids.ts`). A group president runs each business (`game/presidents.ts`). The Team tab hires from a market of three candidates per seat, sometimes with a fourth from a rival (a hire takes a quarter; firing costs severance and a stock reaction, a CFO's most), grants retention and settles clashes (one at a time; the CHRO splits one you ignore for 2 quarters). Undecided cards go to the lead exec on autopilot, so autopilot is only as good as the team. After each quarter, "Your decisions at work" shows each exec's forecast against what happened.

The game saves after every step (IndexedDB, with a localStorage fallback) and resumes where you left off. The target screens are in [design/](design/).

```
engine/   pure TypeScript, deterministic (seeded RNG), no UI deps
  types.ts        state, statements, decisions, shocks
  accounting.ts   one quarter: BUs -> income statement -> cash flow -> balance sheet
  street.ts       guidance-anchored consensus, guide read (raise/hold/cut), credibility, EV/EBITDA valuation, sentiment, move caps
  standing.ts     growth, margin and returns against the rivals, and what the Street pays for them
  macro.ts        hidden expansion/late/recession/recovery cycle; pre-drawn shock paths
  sim.ts          createCompany, playQuarter, runGame (with an optional successor: the legacy window)
  bridge.ts       EPS and revenue bridges, and EPS quality
  attribution.ts  price move split by cause, and as EPS x P/E
game/     the playable session on top of the engine (no DOM)
  session.ts       new game, autopilot policy, close quarter, previews, save format
  cards.ts         core levers (pricing, budgets, bonds coming due) and the dealer
  call.ts          guide options; the analyst Q&A and tone (switched off: CALL_QA)
  yearguide.ts     full-year guidance: the options, keep, raise or cut, and how it came out
  odds.ts          the CFO's read of a quarter and the odds of making a number
  industry.ts      how the rivals' year is going, and what of a bad one is forgiven
  rescue.ts        a way back from too much debt: when lenders offer to swap it for shares, and the terms
  board.ts         the year's goals, the board's confidence, warning, probation and the sack
  analysts.ts      eight firms' ratings, price targets and reasons
  promises.ts      promises and spin from the call, resolved through the consequence queue
  events.ts        situational cards, part 1, and the categories
  events2.ts       situational cards, part 2, and their consequences
  events3.ts       people cards that react to the workforce (M3)
  situations.ts    how the newer situations are written: one definition a card
  events4.ts       newer situations: customers, product, competitors, people
  events5.ts       newer situations: supply, regulation, deals, finance, and the cards that come back
  angles.ts        what a card's best answer turns on, and each leader's blind spot
  turns.ts         the facts and clues for every card
  expected.ts      what a choice may bring back, counted by its odds
  skills.ts        the seven skills, the OVR for each job, and which jobs need a background
  growth.ts        how leaders grow and fade each year, and what coaching and stretch jobs add
  bench.ts         the up-and-comers: moving them up, keeping them, and the year's changes for every leader
  execs.ts         the executive team: traits, hiring market, pay, loyalty, poaching, clashes (M4)
  quotes.ts        which line each exec says on a card, always in line with their pick
  advice.ts        a line for each choice an adviser could back, argued from their job
  forecasts.ts     exec reads of cards and programs (ranges, bias, hidden risks), delegation, track record (M4)
  treasury.ts      what the CFO does with spare cash on autopilot
  authorization.ts the board's buyback authorization: asking, the answer, and what is used
  allocation.ts    the yearly capital plan, the quarterly check, stock sales, and how the Street reads them
  shares.ts        how buybacks drive EPS: the plan's before and after, shares bought and issued by year, EPS growth split
  capital.ts       bonds, what comes due when, what your credit rating costs, and the agency's notes
  workforce.ts     morale, attrition, talent, pay, equity grants, SBC and dilution; the annual people plan
  moves.ts         changing who holds which job: promote, backfill, swap, and the HR chief's pick
  presidents.ts    group presidents: style, hiring, promotion, the posture they draft, their lift on a unit
  unitplan.ts      each president's sales forecast for their unit, and how often it was right
  leaders.ts       what the four ratings do for executives and presidents, and the text that says so
  reads.ts         how well someone reads a number: error, bias, confidence
  surprises.ts     trouble that brews (told early or hidden) and good luck
  scatter.ts       the hidden luck in how a choice turns out
  industries.ts    new industries: how far, what goes right and wrong there, and what sprawl costs (data/industries.ts)
  markets.ts       fourteen end markets, their orders, and your yearly bets (numbers in data/markets.ts)
  exposure.ts      why an activist or a bidder would come for you, and what would lower it
  campaign.ts      activists and bids: who comes, what they want, the promises, the vote, how it ends
  campaigncards.ts their decision each quarter, what it does, and how the team reads it (numbers in data/campaigns.ts)
  raids.ts         rivals' offers to your leaders, and how they end
  ceo.ts           you: what your skills, perks and labels do, and the perks on offer (numbers in data/ceo.ts)
  lessons.ts       what each quarter teaches you, and what an old save is taken to have taught
  career.ts        contracts, job offers, being fired, taking over a rival, the career score
  size.ts          small, mid-size and large: what each step of growth opens, and how amounts scale
  customer.ts      the one big customer of a small company
  origins.ts       the company a career starts at, dealt from the seed, and what is fair to expect of it
  unitread.ts      what your leaders make of a unit's prospects, right or wrong
  length.ts        how many quarters a job runs
  bu.ts            business units: stats, lifecycle stage, postures and the annual review
  deck.ts          the earnings slides, as plain data kept in the save
  show.ts          the livelier slides: the kind of quarter, which slide leads, products (names in data/products.ts), charts
  volume.ts        what moved each group's volume, by named cause
  priorities.ts    which decisions to show first, and what the team will do with the rest
  results.ts       the business against last year, and what each choice did
  stock.ts         what the stock does to the company: morale, grants, hiring, pressure, deal currency
  valuation.ts     your P/E against the rivals and the sector, a fair P/E, and why you trade where you do
  peers.ts         you against the rivals' average each quarter
  credibility.ts   every change in credibility with its cause
  review.ts        the tenure review: return bridge, best and worst decisions, team, what you leave
  bridges.ts       what drove growth, as shown: bridges, notes, organic growth, reported to adjusted EPS
  initiatives.ts   strategic initiatives: menu, bandwidth, milestones, payoffs
  mna.ts           companies for sale: offers, diligence, bids, financing, savings and the price test
  buildbuy.ts      the company for sale next to the best idea in your labs
  restated.ts      last year's numbers for the company as it is today: every comparison on screen reads these
  dealslide.ts     the slide about the year's deals: what left or joined, the cash, and what it does to EPS
  exits.ts         splitting a unit in two, and leaving one a unit: sale, spin-off, part listing, stranded overhead
  ventures.ts      R&D into new units: the ideas on offer, the odds their trial works, what the Street pays for one
  launch.ts        launching a venture that works: its own unit, folded in or licensed, and the case for each
  units.ts         names of every unit a company can own, opened ones included
  integration.ts   load from acquisitions, the team's capacity, and what going over costs
  investorday.ts   Investor Day: levels, the CFO's odds, premium, progress, reset and settling
  payback.ts       when a program should pay back, and what it has earned so far
  kpis.ts          the operating scoreboard and its benchmark flags
  recap.ts         exact replay of a logged game; "Your decisions at work" by counterfactual
  costs.ts         where the money goes: the income statement, and what is behind each line
  saves.ts         opening saved games: old versions brought up to date, reasons when one can't be, files in and out
  ledger.ts        every choice's effect on every quarter, by replaying without it
  choices.ts       EPS by choice, each bar's path, and each choice's mark on the company
  consequences.ts  delayed effects of past choices: cards and headlines
  rivals.ts        three rival companies and how they play a quarter
  rivalceos.ts     their CEOs: plans and hints, memory, careers
  rivalcards.ts    the cards their planned moves land as
  bosses.ts        a rival CEO as cards and screens see them
  rivalview.ts     what the Rivals page shows
  news.ts          the briefing's three headlines
  newsnames.ts     plain names for the news that moves the stock
  tradeoff.ts      a choice's main trade-off in one line, for the decision card
  fx.ts            what a choice does: engine extras, rival effects, scheduled consequences
  investors.ts     market cap and why it changed, total return in parts, and the ranking against the rivals; every screen reads these
  splits.ts        stock splits: when the board offers one, and putting saved text and slides in the new shares
  whose.ts         whether a deal, bet or strategy in a comparison was yours or the last CEO's
  chart.ts         daily price path that lands on each quarter-end price, and total return and market cap along it
  explain.ts       earnings-call numbers, move labels and the one-line story
app/      React + TypeScript + Vite PWA (phone-first)
data/     industrial company (3 BUs), the eight starting stories (stories.ts), the new-business ideas (ventures.ts) and all tuning parameters
bots/     4 engine strategies + 2 lever probes, batch harness, benchmarks check, balance report;
          main-strategy.ts, main-strategy-run.ts: how each main strategy does by starting company (npm run main-strategy);
          starts.ts, starts-run.ts: how the starting companies play out, story by story (npm run starts);
          cards.ts, cards-run.ts: how often each answer is best on every card, and how often the team is right (npm run cards);
          campaign-run.ts: how often activists and bids come, and how each answer does (npm run campaigns);
          players.ts: game-level players (deliberate, autopilot, random, fixed positions, simple rules,
          fixed workforce and capital plans, hiring strategies, unit postures)
tests/    unit tests: accounting identities, engine levers, attribution, game session, chart, core pass 2, M2 call,
          the playtest fixes (known-issues.test.ts), capital plan (allocation.test.ts), buyback authorization (authorization.test.ts), M3 workforce (workforce.test.ts; the long bot checks are in *-bots.test.ts),
          M4 executive team (execs.test.ts), business units and bridges (bu.test.ts),
          choices to EPS to the stock (choices.test.ts), the core pass before M5 (core-pass.test.ts),
          R&D into new units (ventures.test.ts), freshness, integration load and Investor Day (strategy-depth.test.ts),
          activists and bids (campaign.test.ts), exec advice (advice.test.ts), news names and card numbers (newsnames.test.ts),
          what cards turn on and repeats (variety.test.ts),
          guide words, your own news, the recap and trade-off lines (open-items.test.ts)
e2e/      Playwright tests at the phone viewport (390x844)
design/   target screens for M1
reports/  latest balance report
BENCHMARKS.md  target ranges the balance report is checked against (mirrored in bots/benchmarks.ts)
```

## Commands

```bash
npm install
npm run dev          # the app at http://localhost:5173 (?seed=N for a fixed world)
npm run build        # static build in dist/ (relative paths: any static host works)
npm test             # unit tests
npm run e2e          # Playwright phone tests (builds and serves the app)
npm run typecheck
npm run main-strategy # how each main strategy does at each kind of starting company, 8 min
npm run cards        # whether any card has an obvious answer, 2 min
npm run starts       # how careful play and autopilot do at each kind of starting company, 6 min
npm run balance      # the full balance report -> reports/m0-balance-report.md, about 2 h 15 min; if it stops, run it again and it carries on
```

`.github/workflows/pages.yml` deploys `dist/` to GitHub Pages on every push to main, once Pages is turned on for the repository (Settings → Pages → Source: GitHub Actions). GitHub Pages for a private repository needs a paid GitHub plan.

All bot strategies play the same seeded worlds (common random numbers), so differences in TSR come from decisions alone. Tuning knobs live in `data/industrial.ts`.
