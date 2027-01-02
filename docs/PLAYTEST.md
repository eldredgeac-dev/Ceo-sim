# Playtest notes

Newest first. Alex's words stay as he said them; the fix list under them is Claude's reading.
Tick an item when it's merged, with the PR number. Don't delete old entries.

## 2027-01-02: how buybacks drive EPS

His words, unedited:

> Double check that buybacks boost EPS, and make it more clear how buybacks drive EPS growth.

The math was checked and is correct, so no rule or balance changes. Only what the screens show:

- [ ] Buyback plan: profit ÷ shares = EPS, before and after. The boost from fewer shares, the cost in interest and the net gain, this year and once every share is retired
- [ ] What stock awards take back
- [ ] EPS chart: "Share count" split into shares bought back and new shares issued, still adding up
- [ ] Earnings slides: EPS growth split into profit and fewer shares
- [ ] Cash slide: shares retired, price paid and EPS added, beside the buyback
- [ ] Street tab: share count by year, and the EPS gained from buybacks since he took over
- [ ] Honest when the stock is expensive or the buyback uses debt: a smaller gain, or a loss
- [ ] Found on the way: after a job change, the EPS chart counted your predecessor's buybacks as yours
- [ ] Right with stock splits, spin-offs, stock sales and old saves, at both phone sizes

## 2027-01-02: rivals that feel alive (build 7)

His words, unedited:

> Build 7: rivals that feel alive. Save this brief to docs/PLAYTEST.md first. Rivals already bid on deals, poach people, run programs and bet on markets. Build on that; don't add a second system.
> 1. Each rival has a named CEO with a style, such as price fighter, innovator, dealmaker, cost cutter or steady hand. Their style shows in what the company actually does and in its real results.
> 2. They make moves you can see coming: price wars, product launches, big deals, entering your markets, and going after your leaders or customers. Give a hint first, which a good team reads better.
> 3. You can answer: match, ignore, counter somewhere else, or team up. The right answer depends on their style, your strategy and your finances. Use the existing cards, with no extra decisions per quarter.
> 4. They remember. Beat them on a deal or take their people, and they may come back at you. Treat them fairly and they may partner with you or sell you a business.
> 5. They have careers too: rival CEOs get fired, retire or change companies, and a new one changes how that rival plays. When you take a rival's job, its old CEO may show up elsewhere.
> 6. One simple page on the Street tab: each rival's CEO, style, results, latest move and history with you. Show market share by market where you compete.
> 7. Keep it fair: rivals follow the same rules and can make mistakes. They shouldn't all target you at once. Careful play should still win 60–70% of games, and no single response should always be best.
> 8. Old saves must work. Test full careers at each company size. Two tuning rounds at most.

- [x] (#88) Named rival CEOs with a style that shows in what they do and their results
- [x] (#88) Moves with a hint first, read better by a good team
- [x] (#88) Four answers on the existing card: match, ignore, counter elsewhere, team up
- [x] (#88) They remember, both ways
- [x] (#88) Rival CEOs have careers
- [x] (#88) One page on the Street tab, with market share
- [x] (#88) Fair: same rules, mistakes, never all at once, 60–70% wins, no answer always best
- [x] (#88) Old saves work, full careers at each size

## 2027-01-02: small fixes, and fair pay at small companies

> Two parts, one PR each. No new features.
> Part 1, small fixes: On the costs page, show a gain on a sale as a plus. Fill the empty left side of the unfolded results page. Call a P/E "not meaningful" only when earnings are close to zero or negative compared with sales, not just because it's over 40. Show a high P/E normally when the company is solidly profitable. Look at a fading-plan message and a stock split on real screens at both sizes.
> Part 2, fair pay at small companies: Fix the open item in docs/PLAYTEST.md. From the second quarter, small and mid-size companies get a hidden profit boost because their leaders' pay is compared with a big company's payroll. Compare it with normal pay for their own size. That alone dropped careful play's score at small companies from 56 to 35, so make up the difference openly, such as with faster growth in small markets, lower overhead or a more patient board. Careful play should score about the same at every size. Old saves must work. Two tuning rounds at most.

- [x] (#85) A gain on a sale has its own line on the costs page, with a plus. Special items are only costs now.
- [x] (#85) The results page fills both columns when unfolded, also when the board warns or fires you.
- [x] (#85) A P/E is "not meaningful" only when earnings are a loss or under 2% of sales. A high one shows normally.
- [x] (#85) Fading plan and stock split checked at both sizes. `npm run shots -- --only 'rare*'` takes them again.
- [x] (#86) Part 2: leaders at small and mid-size companies are measured against normal pay for their size. Made up for with faster-growing small markets, no extra squeeze from rivals, and 2 points a year off the career score for being small, not 5. Over 64 careers each, careful play scores 47 small, 50 mid-size, 51 large. Jobs already begun keep the old rules.

## 2027-01-02: Juggler and "Keeps their word"

> Check whether the Juggler perk is too strong over 200 careers and fix it if so, and make "Keeps their word" harder to earn.

- [x] (#83) Juggler: checked over 201 careers, +1.4 ±1.3 points against no perk. Not too strong, so it is unchanged.
- [x] (#83) "Keeps their word" now takes few misses too, not only many beats.

## 2027-01-01: my CEO grows over a career (build 6)

His words, unedited:

> Build 6: my CEO grows over a career. Save this brief to docs/PLAYTEST.md first, and read §8 of GAME_DESIGN.md.
> 1. Four skills: operations, investor relations, growth and R&D, and leading people. They improve from what I actually do, including from mistakes, and follow me between jobs. Show what raised each one.
> 2. Perks: every couple of years I pick one of three. Each has a real trade-off, such as "Dealmaker: better prices, but the board expects more deals." Offer ones that fit how I've played.
> 3. Reputation: my record earns me labels, such as turnaround expert, empire builder or cost cutter. They affect which jobs I'm offered, who wants to work for me, and how the board, investors and activists treat me. A bad record follows me too.
> 4. My background: at the start of a career, pick one of four, such as engineer, finance, sales or operations. It sets my first skills and a weakness.
> 5. One simple page with my skills, perks, reputation and career history. Don't add decisions per quarter; perk picks go in an existing yearly step.
> 6. Don't make the game easier overall. Careful play already wins 68% of games, near the 70% limit. Skills should open different ways to play, and a skilled CEO making bad calls should still fail. No background, perk or path should be best.
> 7. Keep high confidence rare: in Year 4, careful play is still above 95 board confidence about a quarter of the time. Have a stronger reputation raise what the board expects.
> 8. Old saves must work, starting with skills based on that career so far. Test full careers on each path and at each company size. Two tuning rounds at most.

- [x] (#82) Four skills that grow from what you do and follow you between jobs, each with its reasons
- [x] (#82) Perks: one of three, every couple of years, in a yearly step
- [x] (#82) Reputation labels, good and bad, that others react to
- [x] (#82) Four backgrounds
- [x] (#82) One page for all of it
- [x] (#82) No easier overall, and nothing that is always best. *The Juggler perk may be a little too good: +6.9 ±2.6 in the last run, level in the first.*
- [x] (#82) High confidence stays rare
- [x] (#82) Old saves start with skills from their career so far

## 2027-01-01: pay for promotions at small companies

> At small companies, promoting my own people asks for big-company pay. Scale it to the company's size like outside hires, then run the quick balance check.

- [x] (#81) Presidents and bench leaders moving up to a top job ask for pay that fits the company's size, 15% under the market, as they already did at large companies.
- [x] (#81) People who join the bench later are paid for the company's size too. Only the first four were.

Found on the way:
- [x] (#81) A small or mid-size company forgot its pay scale at the end of its first quarter. From then on everyone asked for big-company pay,
  outside hires too. The scale now lasts, and saves that lost it get it back.

Left for Alex to decide:
- [x] (#86) From its second quarter, a small or mid-size company's leaders are compared with a big company's payroll, so their normal salaries count as savings
  (about $5M to $6M a quarter at a small one). Taking it away is more correct but makes small careers much harder: over 32 careers on the same seeds, careful
  play fell from 56 to 35 points and autopilot from 21 to 9. It would need its own balance pass.

## 2027-01-01: small amounts, promotions and the bench

> For small companies the numbers need to be in hundreds of thousands of dollars. It's either 1M a quarter or 0 for initiatives and spend, so it needs decimals like 0.4M. When you promote someone, have a button for who to replace them with on that screen: promote, pick the job, then choose who backfills right away. And add style to the bench people so you know if they are a good fit for the business you promote them to.

- [x] (#80) Small and mid-size companies show amounts under $10M to a tenth, such as $0.4M, on every screen. Totals still add up. Large companies keep whole millions.
- [x] (#80) Two real costs were rounded too, not just shown that way: fixing a surprise, and winding down a new business. Both are now set to the tenth.
- [x] (#80) Promote, pick the job, then choose who takes over the old one, from the bench, your other leaders or outside, or let the HR chief choose. You see every move before you confirm, and can cancel them all.
- [x] (#80) Bench leaders who could run a business show their style, and each "Run" button says whether they fit what that business is doing now, and why. They keep that style after the move.

## 2027-01-01: too many recessions

> I think the economy goes into recession too much. Research average economic growth, how long a recession lasts, average growth per quarter, and break it up by sector too, so it can be realistic, and then build that into the game. Right now the economy goes into recession and it kills your company too much, or it just goes on a rip and you're great, and that's fine. The economy can grow a lot because we have 10 year stretches of growth, but we don't have five year stretches of recession often.

- [x] (#79) Recessions last 2 to 6 quarters, never more. Before, one in nine ran past 6 and the longest ran 27.
- [x] (#79) Good times last 6.6 years on average, up from 4.7, and sometimes over 12.
- [x] (#79) Most recessions are mild, and one in ten is deep.
- [x] (#79) Each end market falls and recovers the way its real industry did.
- [x] (#79) The research and where it came from: BENCHMARKS.md, "The economy".

Found on the way:
- [x] (#79) "Are your decisions paying off?" could count a big deal the board had voted down. A replay has no board, so it held the vote again and sometimes got another answer (3 of 60 games that buy everything). It now uses how the vote really went.
- [x] (#79) Investing everywhere and harvesting the last two years beat the next best fixed plan in 61% of games once recessions were milder (limit 60%, 56% before). Harvesting a unit that isn't declining now costs up to half a point more margin: 57%. One tuning round of two.
- [x] (#79) Milder recessions made careful play a little too safe: it beat the rivals in 72% of 450 games (limit 70%). Rivals now squeeze your margins slightly harder (0.285 points a quarter, was 0.27), and it wins 68%, by 3.1 points a year. Second and last round.

## 2027-01-01: bug hunt

His words, unedited:

> Bug hunt, no new features or balance changes. Play four full careers through the real phone screens: a small company that grows large, a company that buys and sells often, one that enters three new industries, and one that gets into trouble. Check that sales, EPS, cash, debt, share count and market cap agree on every screen, especially in the year after a deal, split or spin-off. Test old saves and job changes. Fix clear bugs and confusing wording, with tests. List everything else in docs/PLAYTEST.md, worst first.

How it was done: a robot player tapped through the real 390-pixel screens, in careers of up to ten years: small companies, a constant buyer and seller, one that entered aerospace, diagnostics and customer finance (across four jobs), and one that borrowed until it was fired. No small company grew large from day one this way, so one that had (about $0.7B to $6B a year in sales) was picked up from saved games in years 5 and 8 and played on. Four old saves went in through the import screen and were played for five quarters each.

Market cap, share price, cash, debt, share count, sales, adjusted EPS, P/E and debt to EBITDA were read off the Briefing, Street, Company, scoreboard, costs, slides and reaction screens every quarter and compared with the saved game.

Fixed, worst first:
- [x] **Wrong sales and EPS after a job change.** Taking over a company whose old boss (or a rival) had just bought a business showed about 8% too much sales, and the deal came back months later as if you had made it. Old saves that already had it are cleaned up when they open. *(#76)*
- [x] **A spin-off looked like a crash.** Morale, hiring, stock grants, analysts' targets, the price chart, the buyback record and the rivals' comparison all treated it as lost value. Your holders got the stock, so they now count it. *(#76)*
- [x] **The Company tab's yearly EPS** was the old, unadjusted one for a year after a deal, and didn't match the slides. *(#76)*
- [x] **Two P/Es in the same quarter** (5.2 on one line, 21.8 on the next) after a deal or spin-off. There is now one, on what you own today. *(#76)*
- [x] **"Each $1 of sales" counted the gain on a sale,** so you seemed to keep more than you sold. The gain now has its own line. *(#76)*
- [x] **Price, "Your choices" and the strategy track record** compared a split unit's prices with the unit from before the split. *(#76)*
- [x] **The tax on a sale** made analysts say cash was weak, and gave a cash target of "−1763%". It stays with the sale. *(#76)*
- [x] The deal slide's title mixed in last year's deals, and said "fell because you bought" when buying had helped. *(#76)*
- [x] The by-business sales chart showed businesses you no longer own, at $0. *(#76)*
- [x] EPS and its change on "Your choices" could be a cent apart from the slides. *(#76)*
- [x] Wording: "−0.0x" debt now says "Net cash", "-0.0%" is gone, "paid off about to plan" is "about as planned", repaid bonds say so, prices over $1,000 have a comma, old slides name the company they came from. *(#76)*

Everything else, worst first (not changed: each is a balance or design choice, or needs your call):
- [x] **The second company can sink with no way back.** One career took a job at a company whose stock then fell to $0.64, and the board's confidence still read 38. *Lenders now offer to swap debt for shares, and a collapsed stock costs more confidence.*
- [x] **The year after a big sale looks weak on free cash flow.** The sale's tax is still in the scoreboard's and the board's free cash flow. The board moves its goal for it; the scoreboard only shows red. *The tax now stays with the sale everywhere.*
- [x] **A poor, small company can promise silly targets.** Investor Day offers debt targets like "−4.5x or lower" when you have more cash than debt, at 5% odds. *Targets that mean nothing for your company are no longer offered.*
- [x] **"Everything else +7.2"** is the biggest line in the P/E comparison after a spin-off, with no reason given. *The comparison now names the mood on the stock, net debt and its interest, plants, tax and the latest quarter. (#84)*
- [x] Bets on a market stay open after you sell the unit that served it ("$0M of your sales"). *The bet ends with the unit, and the next briefing says so. (#84)*
- [x] Market cap "since you took over" falls by the whole spin-off (−78%). The reason is one tap away, not beside it. *What went to holders and what you kept now stand beside each change. (#84)*
- [x] A new boss's first slides say "We bought" and "Your" about things done before they arrived. *Credited to the last CEO, or the company. (#84)*
- [x] "4th of 4 in total return, 2nd in market cap" and "P/E is 24.9 above your rivals'" when EPS is close to zero: true, but not useful. *It says the P/E isn't meaningful, and a line explains the two rankings. (#84)*
- [x] A share price can pass $1,000, because the company never splits its stock. *The board offers a split from $300. (#84)*
- [x] Net interest reads "−$24M, down from −$23M" when it is money coming in. *Now "Interest income: $24M, up from $23M". (#84)*
- [x] "About 1 quarter to 0%" for a plan that is fading. *Now "what you have built fades away, in about 1 quarter". (#84)*
- [x] A cause worth less than $0.5M still shows, as "(−$0M)". *Left out; totals still add up. (#84)*
- [x] "Payback was due Y1 Q1" on a program that was already running when you arrived. *No date is shown for those. (#84)*

## 2026-12-31: the build queue (4A, 4B, 4C, 5)

**PROGRESS (read this first if you are taking over)**

| Build | State | PR | To undo, go back to |
|---|---|---|---|
| Earnings slide fix (`claude/youthful-edison-rni2ee`) | Merged before the queue started | #71 | |
| 4A: buy, build or split units, and results adjusted for deals | **Done**, live as Version 72 | #72 | `c54f286` |
| 4B: risky new industries | **Done**, live as Version 73 | #73 | `a7e6c50` |
| 4C: smaller companies | **Done**, live as Version 74 | #74 | `67f2a09` |
| 5: simplify and speed up, then STOP | **Done**, live as Version 75. Waiting for Alex to play | #75 | `015c6c8` |

Notes for whoever takes over: GitHub refuses tags from a cloud session, so the last column is the commit main was at before each build.
Careers from each size: `node tools/fast.mjs bots/size-run.ts 32 small,mid,large` (BENCHMARKS.md, "Company size").
Balance of buying, building and splitting: `node tools/fast.mjs bots/units-run.ts 40 <0 to 7>`, one process per number (see the file).

Found by the fresh critic during 4C (not Alex), for Build 5:
- [x] The board's confidence drops with no reason beside it on the briefing. *(#75)*
- [x] Guidance: "Keep" is highlighted at 2% odds, and "+2 if you make it" doesn't say 2 of what. *(#75)*
- [x] "Open Strategy to steer" names a place that isn't in the bottom bar. "Start, scale or kill" when nothing is running. *(#75)*
- [x] "Or build it yourself?" offers something other than what is for sale. *(#75)*
- [x] "Street EPS" is a quarter and "Year guide" is a year, with nothing saying so. *(#75)*

His words, unedited:

> Build this queue for The Street in order, by yourself, in this one session. Don't wait for me between builds.
>
> HOW TO WORK
> - Follow CLAUDE.md. First save this whole queue to docs/PLAYTEST.md, with a progress list: current build, what's finished, what's next. Update and commit it as you go so a new session could take over.
> - Before starting, check for unmerged branches with recent work. claude/youthful-edison-rni2ee had a small earnings slide fix. If it's finished and not merged, run the final check and merge it first. If someone is still working on it, tell me and wait.
> - Use a new branch from the latest main for each build. Start the next build only after the last one is merged and the live site has deployed.
> - Before each build, reread CLAUDE.md, the progress list and that build's section. Don't rely on memory.
> - You have my OK to open and merge each PR once the final check passes, and to update the artifact. Tag main before each build so we can undo it.
> - Wait for tests and deploys to finish instead of ending your turn.
> - Make normal design choices yourself and list them. Two tuning rounds at most per build.
> - Old saves must keep working. Don't add more decisions per quarter.
> - After each build, send me 5 lines: what changed, what's weak, choices you made, version number, what's next. Then keep going.
>
> STOP and message me only if: the final check or deploy fails twice, a save would break, one strategy clearly dominates after tuning, a choice would change what the game is, or you finish Build 5.
>
> BUILD 4A: BUY, BUILD OR SPLIT UNITS
> 1. Let me buy whole business units with their own sales, margin, growth, leader, products, end markets and price. I can keep one separate or fold it into a unit I own.
> 2. Compare building (R&D) and buying on one screen: cost, time, risk, debt and EPS effect.
> 3. Rivals can bid against me. Bad fit, overpaying and too much debt hurt.
> 4. Let me split a large unit in two, then run, sell or spin off each part. Show when a spin-off makes sense: the parts are worth more apart, poor fit, or they need different investment.
> 5. Every new unit gets its own slide from its first quarter, plus a president, direction, programs, income statement and end markets that really fit it. Example: healthcare for Medical Adhesives.
> 6. Up to 6 units. Past 4, combine the smallest established ones on one slide. Each extra unit takes management attention.
> 7. Building, buying or splitting shouldn't always be best.
>
> ALSO IN 4A: ADJUST RESULTS FOR DEALS
> My words: "When you buy a company or divest one, the earnings going forward need to be adjusted for that. If you sell 20% of revenue, your revenue shouldn't show a 20% drop next quarter, because it's adjusted and you got cash for the business."
> 1. Like-for-like comparisons are the headline. When I sell or spin off a business, take it out of last year's numbers too. When I buy one, keep organic growth separate from sales the deal added.
> 2. Use this everywhere: slides, sales, margin and EPS growth, charts, "Where the money goes," unit tables and rival comparisons. Use the same restated numbers the P/E already uses.
> 3. Still show what was reported in one small line, such as: "Reported sales fell 18% because you sold Consumer. Without it, they grew 3%."
> 4. Adjust my yearly guidance, board goals and analyst estimates the quarter a deal closes. A deal alone should never count as a miss or a beat.
> 5. Show one deal slide: sales and EPS given up or added, cash received or paid after tax, how I used the cash, and the net EPS effect from less debt, fewer shares or new interest. Update it as I use the cash.
> 6. Keep gains or losses on sales, deal costs and write-downs out of adjusted EPS. Show them separately.
> 7. Don't hide real effects: lost profit, leftover overhead, a bad price or idle cash should still hurt.
> 8. Test buying, selling, spinning off, part-listing, splitting, and two deals in one year. Totals must match on every screen, and the adjustment must end correctly after four quarters. Old saves with past deals must load.
>
> BUILD 4B: RISKY NEW INDUSTRIES
> 1. Let me enter about 6 industries by buying or building, like GE, Google and Amazon did: aerospace systems, healthcare, software, cloud and data, energy, and a finance arm. Use fictional companies.
> 2. Each plays differently. Examples: aerospace has long contracts, software has high margins and fast rivals, cloud needs heavy spending, and finance earns steadily until a credit crisis.
> 3. Show how far each is from what we know. Far moves have wider odds, need new leaders and can fail badly, but the best can remake the company.
> 4. Related units help each other. Unrelated ones add complexity.
> 5. Value each unit against its own industry. A sprawling company can trade at a discount and draw activists, unless results prove them wrong.
> 6. Big moves need board approval.
> 7. Focused and spread-out companies should both be able to win. Report how each does.
>
> BUILD 4C: SMALLER COMPANIES
> 1. Offer small, mid-size and large companies at the start. Small means 1-2 units and about $300M-$1.5B in sales.
> 2. Small plays differently: fewer decisions, less cash, pricier debt, a thin leadership team, fewer analysts and one big customer that matters.
> 3. Growth unlocks bonds, bigger deals, more analysts, activists and new industries. Mark each step.
> 4. The main problem is relying on one business: deepen it, build, buy or sell the company.
> 5. Scale costs, deals, rivals, goals and career score to size. Small shouldn't be an easy way to earn a big score.
> 6. Let me move to a bigger company, or stay and build this one into a giant.
> 7. Test full careers from each size.
>
> BUILD 5: SIMPLIFY AND SPEED UP
> 1. Play full careers at each company size through the real phone screens.
> 2. Get a normal quarter down to 2-3 minutes: merge or cut low-value steps and shorten text. Keep the choices that matter.
> 3. Add short first-time tips that appear once and can be turned off.
> 4. Fix the worst open items in docs/PLAYTEST.md.
> 5. Make careful thinking beat guessing by more than it does now, without making the right answer obvious.
> 6. Then STOP. Tell me what to try first and wait for me to play.

## 2026-12-31: costs, saves, strategies, slides and choices

> Need somewhere about costs and SG&A and interest etc. Save game. Need it more clear how strategies align, so they boost each other. Slides need a UI update to make them more dynamic: add logos of hit products for the quarter, more color and more types of charts. They are all waterfalls; we can have tables and graphs too. Make more variety of choices, and make it not so obvious what the right decision is.

Build 1 (#67) (his brief: costs, saves and two bugs only, no balance changes):
- [x] A "Where the money goes" page on the Company tab: an income statement in dollars and as a percent of sales, against last quarter, last year and rivals.
- [x] Tap a line to see what's in it, what moved it and which of my choices affect it. Interest by bond and floating debt, with rates and due dates. Every number matches the slides.
- [x] Autosave shows "Saved" with the time. Three named save slots: load, delete, and a warning before overwriting. Export to a file and import.
- [x] Updates keep old saves working where possible. One that can't be continued says so clearly, and is kept.
- [x] The two open bugs below: the freeze in `roundToSum` and the crash in `gradeOf`, with tests.

Build 2A (#68) (his brief: make it clear how strategies align and boost each other; leave the decision cards for the next session):
- [x] Pick a main strategy each year (innovation leader, low-cost producer, premium brand, growth by acquisition, cash machine) in an existing yearly screen, with no new step.
- [x] Programs, unit directions, leaders, R&D, pricing and capital plans each say "Works with" or "Works against", and why, in plain words.
- [x] One simple picture of how my plan fits together: the strongest link, the biggest conflict and what would fix it.
- [x] Real effects with a real cost: fit takes a few quarters to build and shows in sales, margin and EPS. Changing strategy loses most of it. Going all in leaves me exposed when the market turns.
- [x] The earnings slides and "Are your decisions paying off?" say what good or poor fit added or cost.
- [x] No one strategy is best at every company, a mixed plan still works, and old saves keep working.
- [x] Report how each does by starting company, and whether careful play wins too easily: GAME_DESIGN.md §16.

Build 2B (#69), his brief:

> Build 2B: more variety, and less obvious right answers. Work from Alex's December 31 notes in docs/PLAYTEST.md.
> 1. Hide the easy answer: don't show the team's pick up front. Show each leader's view with their reasons and blind spots, and put the team's overall pick behind a tap. Show ranges and what isn't known, not one clear winner.
> 2. Real trade-offs: check every card. Where one option wins most of the time, rework it so the best answer depends on my company, main strategy, cash, leaders and timing.
> 3. About 25 new situations across customers, products, competitors, people, supply, regulation and deals. Some should have 3–4 options or lead to a follow-up later. Don't add more decisions per quarter.
> 4. Fewer repeats: fix the repeated cards and messages listed in docs/PLAYTEST.md, including cards that return after a job change.
> 5. Report how often the best option on each card changes, how often following the team's pick is right, and which cards still have an obvious answer. Two tuning rounds at most.

- [x] The team's pick waits behind a tap. Each leader gives their reasons and what they leave out, and the card says what nobody knows.
- [x] Every card lists what it turns on, and no card has one answer best more than 75% of the time.
- [x] 27 new situations and 4 follow-up cards. Still two cards a quarter.
- [x] Fewer repeats, in the same job and the next one.
- [x] The report: GAME_DESIGN.md §16.

Still to build, in later sessions:
- [x] (#70) Slides: more dynamic, logos of the quarter's hit products, more color, more kinds of charts (tables and graphs, not only waterfalls).
- [x] (#69) More variety of choices, and make the right decision less obvious.

## 2026-12-31: board-authorized buybacks and a flexible capital plan (build 1B)

> You need authorization from the board to do buyback programs. We set buyback targets for the year, but if the stock or cash is doing better through the year, I should be able to increase buybacks within what the board has authorized. I still like setting my capital allocation, but I want to flex it when new cash comes in.

What he asked for with it:
- [x] (#66) Ask the board for a total ($2B, say). It lasts until used, carries over years, and commits you to nothing.
- [x] (#66) The board says yes, less or no, with a reason, and the likely answer shows before you ask.
- [x] (#66) The Q1 plan stays. Its buyback is the year's target, inside the authorization.
- [x] (#66) In Q2 to Q4, see cash against the plan, and put extra to work or cut back.
- [x] (#66) See whether it's a good time: P/E against fair, shares retired, EPS effect, debt afterward. Buying dear or with tight cash is a real mistake.
- [x] (#66) Ask again mid-year. Asking too often, or overpaying, makes the board less willing.
- [x] (#66) Investors notice: a small reaction to a new one, a little credibility lost for a big one barely used. Activists can push for more.
- [x] (#66) Light: the same screen and check, a bar ("$1.2B used of $2B"), one tap keeps the plan, and the CFO follows the plan if it's ignored.
- [x] (#66) Rating limits stay. Always putting extra cash into buybacks isn't the best plan.

## 2026-12-31: the rivals' average and wrecked companies

> Fix the rivals' average so a company I wrecked and left doesn't inflate it (item 1 of the three-careers list in docs/PLAYTEST.md), and check career scores before and after.

- [x] A company you wrecked and left counts only for what was left of it, everywhere the rivals' stocks are averaged (PR #65). In 267 bot careers, the 75 that left a company
  at under half its value saw $100 in the rivals average $195 instead of $981. Career scores barely moved: careful play 40.2 to 41.1 when it takes jobs and 63.0 to 63.2 when it stays.
  In the aggressive career played here, $1,025 becomes $836: the rest was real growth at rivals Claude hadn't wrecked.

Found on the way, still open (old bugs, both hit by bots):
- [x] (#66) The game can freeze. When a P/E comparison has no valid number, `roundToSum` (`game/bridges.ts`) looped forever. Seen from `valuationView` (seed 7, random play).
- [x] (#67) A card crashed one career: `gradeOf` (`game/skills.ts`) found no grade for an executive's potential, from `game/events3.ts:144`.

## 2026-12-31: three full careers through the screens

> Play three full ten-year careers through the real screens at phone size: one careful, one aggressive, one careless. Find bugs, confusing wording, numbers that don't agree between screens, repeated cards and dull stretches. Fix clear bugs and wording. Don't change balance or add features. List everything else worst first, with screenshots.

Fixed (PR #64):
- [x] "Are your decisions paying off?" and the job review blamed "the deal" for every choice, whenever a deal had closed that quarter.
- [x] Losses read as nonsense: "Earnings fell 171%", "Earn at least −$0.15 a share", a P/E worked out on no earnings, and "Debt / EBITDA −16.2x" with cash in the bank.
- [x] The guide bar left out losing quarters.
- [x] Numbers that differed between screens: headcount, EPS growth, EPS this year on the capital plan, points behind rivals, and the P/E after a deal (now explained).
- [x] A raise in R&D to −20% said it would lift EPS now. It costs EPS.
- [x] Old deals came back as "$20M: 100% stock", with no company named. "a industrial", card titles loose in headlines, and squeezed labels.

Still open, worst first (found by Claude, not Alex):
- [x] A company you wrecked and left counts as a rival. Its rebound inflates your rivals' return: $100 became $1,025 with them in the aggressive career. (PR #65)
- [x] (#69) Dull stretches: the results cover gave the same reason, "the recession", 6 quarters running in one career and 7 in another.
- [x] (#69) The same few cards keep coming: "Raise Consumer prices?" 7 times in one career, "Cut overhead?" 6 in another, "Resize the Consumer sales team" 5 in the third.
- [x] (#70) "33 smaller causes" and "Choices working on each other" can be among the biggest lines on a slide.
- [x] The guidance panel offers "Keep $0.50" and "Raise to $0.55" at 2% odds while the CFO expects a loss. *(#75)*
- [x] (#69) Changing jobs forgets which cards you have seen: the same short seller came back 6 quarters later. Investor Day also starts over at each job.
- [x] (#69) "X is unhappy. Rivals may call." can repeat 9 quarters in a row.
- [x] (#70) A failed venture gets a nearly empty slide.
- [x] (#69) An analyst can give a reason that isn't what the firm says it looks at, and two firms can give the same one word for word.

## 2026-12-31: livelier earnings slides (build 3)

> Livelier earnings slides, looks and wording only. Use the right chart for each point, and at most one waterfall per deck. Give each company invented products with original names and small logos, one to three a quarter, tied to real launches, programs or growth, and show a flop when something fails. More color and energy, and short motion. A record quarter, a bad miss, a big deal, a launch and a recession should each look different and lead with a different slide. One visual for how my main strategy is going. Stay readable: one point per slide, no more slides than now, and every number matching "Where the money goes."

He saw three sample decks (great quarter, bad quarter, launch) and said:

> OK, do the rest and put it in the game

- [x] (#70) Built for all 13 companies and every kind of quarter.

## 2026-12-31: closer activist votes

> Make activist votes closer, so careful play loses about 1 in 8

- [x] Careful play lost about 1 activist campaign in 21. Now about 1 in 8, and firings barely moved (PR #63).

## 2026-12-31: activist investors and takeover fights

> Build activist investors and takeover fights (the activist and takeover part of M9 in GAME_DESIGN.md). Goal: make the middle and later years of a career tense, with real stakes for my job. Expand the existing activist and takeover rumor cards instead of adding a second system beside them.
>
> 1. Someone shows up for a reason. The odds depend on my real weak spots: stock behind rivals, idle cash, low margins, a unit worth more on its own, or a cheap P/E. Show a simple "How exposed are you?" meter with the top reasons and what would lower it.
> 2. Activist campaigns last 2–4 quarters. Create about 5 fictional funds with different styles: break-up, cost cutter, buyback, replace the CEO, and patient builder. Each makes a specific demand based on my actual numbers, and sometimes they're right. I can meet, settle, adopt part of the plan, or fight. If they aren't satisfied, it goes to a shareholder vote.
> 3. The vote: show rough odds and the big holders' views. My results, promises kept, board confidence and choices during the campaign decide it. Losing costs board seats and confidence, and can get me fired.
> 4. Takeover bids: a rival or buyout firm offers a real price based on my company's value. I can negotiate, reject, look for a friendlier buyer, or accept. Turning down a good price has consequences if my stock then lags. Accepting ends the job with a payout and moves me to the next part of my career.
> 5. My team weighs in. The CFO, General Counsel and group presidents disagree for believable reasons, and better leaders give better reads.
> 6. Keep it light: one campaign at a time, at most one extra decision a quarter, no new tab. Show it in the briefing, on the reaction page and as one slide in the earnings deck while it's active.
> 7. Keep it fair: no attacks in my first year, usually one or two campaigns in a ten-year career for an average player, fewer if I run the company well. No single response, including always settling, always fighting or always selling, should be best.
> 8. Test and report: how often campaigns happen, how each response does, and firing rates for careful play and autopilot. Two tuning rounds at most.
>
> Use a fresh-critic review on the new screens. Leave out the ethical gray zone and CEO skills.

- [x] Someone shows up for a reason, with a "How exposed are you?" meter: the top reasons and what would lower each. (PR #61)
- [x] Five funds with different styles, demands from my numbers, two to four quarters, and a vote if they aren't satisfied. (PR #61)
- [x] The vote: rough odds, the big holders' views, and seats, confidence and my job at stake. (PR #61)
- [x] Takeover bids: negotiate, reject, find a friendlier buyer or accept. A good price turned down is judged a year later. (PR #61)
- [x] The CFO, General Counsel and a group president weigh in, and often disagree. (PR #61)
- [x] One at a time, no extra decision, no new tab. Briefing, reaction page and one slide. (PR #61)
- [x] Fair: none in the first year, and no single answer is best. (PR #61)
- [x] Tested and reported: GAME_DESIGN.md §16. (PR #61)

## 2026-12-31: market cap and an industry ranking

> Add a tracker for market cap, and make it one of the ranking determinations. It shouldn't just be stock price return, but total return to investors and the market cap of the company.

- [x] Market cap beside the share price, with its change since last quarter and since I took over.
- [x] The stock chart switches between share price, total return and market cap, with the rivals on each.
- [x] Total return to investors is the main measure, split into price and dividends.
- [x] An industry ranking on the Street tab, and one line of it on the reaction page.
- [x] Why market cap changed: share price, shares issued, shares bought back, with spin-offs shown fairly.
- [x] Both count in the career score: total return most, market cap growth against rivals a smaller part.
      Over 120 ten-year careers each, the average score stays 49.8 for careful play and goes from 31.3 to 31.0 for autopilot.

Found by the fresh critic while checking these screens (there before, not Alex):
- [x] Reaction page: "what your choices added, 4.2% less value" contradicts itself. *(#75)*
- [x] Briefing: an Investor Day target already beaten today (85%, target 75%) can say "Could go either way" with no reason. *(#75)*
- [x] Briefing, unfolded: the left column ends early and leaves a gap. *(#75)*
- [x] Street tab: "Why you trade where you do +2.0" doesn't say it is against the rivals. *(#75)*

## 2026-12-30: rivals should feel a slump too

> Make rivals feel a market slump as much as my own company does, to bring the link between careful play's and autopilot's results from 0.73 toward 0.6, and bring big-debt firings back to about 15%.

- [x] Rivals feel a slump much as you do.
      Done: they keep normal debt and enough plants, so a slump costs them margin as well. (PR #59)
- [x] The link is nearer 0.6.
      Nearly: 0.63 (was 0.73), and 0.66 on fresh companies (was 0.80). (PR #59)
- [x] Careful play is fired in about 15% of big-debt games.
      Done: 13% and 18% on two sets of 40 companies (was 5%). (PR #59)

## 2026-12-30: the company I'm dealt still matters too much

> Make the company I'm dealt matter less: bring the link between careful play's and autopilot's results from 0.79 down toward 0.6, without making careful play win more often.

- [x] The link between the two players' results on the same company is nearer 0.6.
      Partly: 0.73 (was 0.79). 0.6 is not reached; GAME_DESIGN.md §16 says why. (PR #58)
- [x] Careful play doesn't win more often than before.
      Done: 62% of first contracts (was 63%). (PR #58)

## 2026-12-30: autopilot loses too much

> Make autopilot lose less, without making it better than careful play

(After the full balance report: 9.3 points a year behind the rivals with a weak team, target 3 to 7, and 2.3 behind with a strong one, target within 1.5.)

- [x] Autopilot with a weak team loses less.
      Done: 6.4 points a year behind the rivals.
- [x] Autopilot with a strong team roughly keeps up with the rivals.
      Done: 0.5 ahead.
- [x] Careful play stays clearly better.
      Done: 2.5 to 5.6 points a year better than autopilot with the same team.

## 2026-12-29: exciting stock swings, and three plans that win too reliably

> Bring back exciting stock swings that hit me and my rivals alike, and stop debt-funded buybacks, selling Consumer early and Harvest
> everywhere from winning too reliably.

- [x] The stock swings again, and the swings hit you and your rivals alike.
      Done: a typical quarter now moves it 8.6% (3.7% before), and the market's part is the same for everyone.
- [x] Buying back stock with debt doesn't win too reliably (83% of games for the next CEO; target 45 to 60%).
      Done: 56% in the full report.
- [x] Selling Consumer early isn't the best answer every time.
      Done: selling in Year 2 wins half the time, spinning it off 48%.
- [x] Harvest everywhere isn't the best plan in 27% of starts (it was 12%).
      Done: best in 13%.

## 2026-12-29: my decisions should matter more than the company I'm dealt

> Make my decisions matter more than the company I'm dealt. In 100 same-seed careers on Version 50, careful play and autopilot returns had a
> 0.88 correlation. They were fired 16 and 17 times, and by Year 4, 49 and 45 were at 95+ board confidence.
> 1. Find the cause first: why results swing so much by company, and why careful play trails rivals by about 11 points in Year 1.
> 2. Less luck, more skill: narrow the swings that come from the starting company and economy, and make good and bad choices count for more.
>    Aim for a correlation of 0.6 or less, with careful play beating rivals by 2–4 points a year and autopilot slightly losing.
> 3. A board that judges me: weigh what my choices added, not just the stock. Autopilot should be fired at least twice as often as careful
>    play, with careful at 10% or less. Raise the goals after good years, so confidence above 95 is rare.
> 4. Explain big moves: when a group's margin moves 2 points or more, name the real cause in dollars. Don't use a catch-all like "input
>    costs, mix and rivals."
> 5. Fix two bugs: freshName in game/execs.ts lets first names repeat on the starting team, so also limit shared last names. The rating news
>    in game/news.ts assumes opening debt of 1.0x instead of the real figure.
> No new features. Two rounds of tuning at most, then report what's left.

- [x] The cause of the swings by company, and of careful play's bad first year (GAME_DESIGN.md §16).
- [ ] Correlation of careful play and autopilot returns: 0.6 or less. **Missed after two rounds: 0.73 to 0.78** (0.92 measured the same way before; 0.88 in the brief).
- [x] Careful play beats the rivals by 2 to 4 points a year (2.4 to 2.9); autopilot loses, by 2.8 to 3.7, more than "slightly".
- [x] The board weighs what your choices added. Careful play fired 2 to 3%, autopilot 10 to 18%.
- [x] Goals rise after good years: done. Confidence above 95 is rare: for autopilot (3 to 5%), **not for careful play (22 to 26% in Year 4)**. *Fixed by build 6: careful play is over 95 in 7 to 9% of Year 4 quarters, against a limit of 25% (GAME_DESIGN.md §16).*
- [x] A margin move of 2 points or more names its real cause in dollars.
- [x] First names don't repeat on the starting team, and neither do last names.
- [x] The rating news uses the company's real opening debt.

## 2026-12-29: careful play and firings

> Make careful play safer than autopilot in the first contract, and bring firings on the big-debt story down to about 15%, without making any story a free win.

- [x] Careful play is fired less than autopilot: 9.4% against 11.6% of first contracts.
- [x] The big-debt story: 12% (was 22%).
- [x] No free win: every story still fires careful play 7% to 13% of the time, and returns are no higher.

## 2026-12-29: a different company every game

> The company always starts the same, so I always make the same choices: maintain or fix Industrial, harvest Consumer, invest in
> Transportation. The starting company should be different every game, including where the growth is and which part is strong.

What he asked for, done in PR #50:
- [x] Shuffle the roles: any group can be the growth engine, the cash cow, the turnaround or the steady core, and two can share one.
      Size, growth, margin, R&D pipeline and market position vary within believable ranges.
- [x] Vary debt, cash, valuation, morale and the leaders he inherits.
- [x] About eight stories (fallen star, too much debt after a big deal, sleepy cash machine, growth with weak margins…). The board's
      first goals fit the story.
- [x] Don't give the answer: show the numbers and the team's read, which can be wrong. Some growth is fading, some weak groups can be
      fixed, and strengths shift during a career.
- [x] A short opening screen: the story, the three groups, the biggest problem. Re-roll before accepting the job.
- [x] Fair: judged on what that company could reasonably do. The same seed always gives the same company.
- [x] Test: no single set of maintain, fix, harvest and invest best in more than about a third of starts. Report careful play by story.
- Keep the three group names for now. No new sectors.

## 2026-12-29: the board, guidance and analysts

> "The game plays really well and I like the group presidents. I don't like integrity and competence. You shouldn't be able to move people
> between jobs that need different skills; it should be like Madden, where players grow and have potential, and you can't put a kicker at
> QB. Less focus on guiding each quarter and getting street cred and a higher P/E for hitting it. If you do badly you should be accountable
> to the board, and it should fire you. Right now I can't get fired. Add analyst ratings and price targets."

Session 1 (Alex's brief: the board, guidance and analysts), done in PR #48:
- [x] The board can fire you any year. 3 to 4 goals agreed each Q1 (sales growth, margin, EPS, cash or debt), a confidence meter that moves
      every quarter on those goals and the rivals, with recessions and shared shocks forgiven. Low confidence: a warning, then probation
      with a clear target, then fired mid-contract. Always say why.
- [x] Guidance once a year: full-year guidance in Q1; the other quarters default to "keep it", with an optional raise or cut.
- [x] Street credibility shrinks to a small effect on the P/E. Growth, margin and returns against the rivals drive it instead. Repeated
      misses mainly cost board confidence.
- [x] Analysts on the Street tab: 6 to 8 fictional firms with Buy, Hold or Sell, a price target and a one-line reason from your real numbers;
      the average target against your price; upgrades and downgrades after results. They barely move the stock.
- [x] Balance: careful play rarely fired, autopilot sometimes, poor play usually within a contract. Rates reported.

Session 2 (Alex's brief, 2026-12-29: "rebuild executives and group presidents like Madden players"; built in PR #49):
- [x] One overall rating (OVR) for the job they're in, built from skills: finance, operations, technology, commercial, people, legal and
      deals, and leadership. Competence and integrity are gone as ratings. OVR first, skills on tap.
- [x] Position fit: the same person has a different OVR in each job. Presidents fit COO best, sometimes CMO. CFO, CTO, General Counsel and
      HR chief need that background: poor fits are blocked, and it says why.
- [x] Growth and potential: an age and a potential grade that starts uncertain and gets clearer. Young leaders improve with results, coaching
      and stretch jobs; older ones level off or decline. Changes shown each year.
- [x] Bench: a few up-and-comers under the top jobs to develop, promote or lose to rivals.
- [x] Honesty is a trait, such as Straight Shooter or Spins Bad News, instead of a rating.
- [x] Group presidents, poaching and forecast ranges stay, driven by the right skill for the job. Developing people should pay, but always
      hiring stars or always promoting shouldn't dominate.

## 2026-12-28: balance pass

> "Balance pass: make autopilot lose slightly, bring careful play's edge down to 2–4 points a year while it still wins 60–70%, and show each
> program's payoff first in the program list."

> "Cover all 8 missed checks in GAME_DESIGN.md §16, not only autopilot and careful play. Programs and the CFO's read should clearly pay, and
> no simple rule should come close to careful play. Let rivals place end-market bets too, with ordinary judgment, before retuning anything
> else. Then measure how much of the excess edge that removes. No other new features."

- [x] Rivals bet on end markets, with ordinary judgment, and the effect on the edge is measured.
- [x] Autopilot loses slightly.
- [x] Careful play: 2 to 4 points a year over the rivals, winning 60 to 70% of games.
- [x] Programs and the CFO's read clearly pay; rivals' returns back in range.
- [ ] No simple rule comes close to careful play. The fixed guiding rules now lose clearly, but "never borrow" still loses only 57% of games.
      See GAME_DESIGN.md §16.
- [x] Program list: each row leads with its payoff, biggest first.

> "No more tuning. If careful play is at 4.5 points or less and still wins 60–70% of games, accept it and merge. Record any small misses."

- [x] Accepted at +4.0 points and 61.6% of games. CLAUDE.md now caps a balance pass at two rounds of tuning.

## 2026-12-28: build 3 of 5, presidents who lead, markets to bet on, and doubt

> "Build 3 of 5 (notes in docs/PLAYTEST.md):
> 1. Group presidents: each business unit gets a president with ratings and traits who runs the unit's autopilot, gives its forecasts and can
> be promoted to the C-suite. Rivals poach top performers and key talent more often; retention grants and morale matter.
> 2. New initiatives: sales execution, working capital focus, invest in employees and growth, a company-wide new product push and
> international expansion, on the existing freshness and integration-load rules.
> 3. Priority verticals: once a year, pick up to 3 end markets to bet on from: data centers, aerospace & defense, semiconductors and
> electronics, automotive electrification, energy and grid, industrial automation, worker safety, general industrial, consumer/home, and
> construction/roofing. Each has its own growth trend, its own cycle tied to the economy (construction and consumer are rate-sensitive;
> aerospace runs long cycles; semis and data centers are booming but volatile) and random shocks. Betting shifts R&D, sales and capex toward
> it; units grow with their verticals. Show vertical growth and orders in the briefing.
> 4. More uncertainty: widen outcome ranges on choices, add hidden variance and occasional surprises (good and bad), so forecasts are a guide,
> not a promise. Keep careful play winning about 60–70% of the time.
> 5. Make traits and people effects clear on a phone: tap a trait chip to see what it does (title tooltips don't work on iPhone); flag a
> biased forecast with the exec's trait ("Tomás is a Visionary: this growth number likely runs high"); on the people plan, show in one line how
> morale and talent feed sales, margin and quitting."

Added while it was being built:

> "Show talent's trend (last 8 quarters) and a one-line "what's moving it" (pay vs market, culture, quitting, deals) wherever talent appears,
> and say what a point of talent is worth in sales and margin."

And later the same day:

> "Make all four exec ratings matter and say so on the card: competence (forecast accuracy, risk sight, autopilot: keep), leadership (drives that
> leader's unit or function morale, attrition and initiative milestone odds), integrity (bad news surfaces early vs. is hidden until it hits; sets
> up M9's gray zone), Street cred (hire/exit moves, credibility, keep). Tap a rating to see what it does. Keep careful play at 60–70% wins."

- [x] Presidents have ratings and traits, run their unit's autopilot, forecast it, and can be promoted to the C-suite (PR #44).
- [x] Rivals come for leaders and key talent more often; morale and retention grants change the odds (PR #44).
- [x] Five programs: sales execution, working capital focus, invest in employees and growth, a company-wide product push, going international (PR #44).
- [x] Priority verticals: ten end markets, up to three bets a year, growth and orders in the briefing (PR #44).
- [x] Wider ranges, hidden variance and surprises, with careful play winning 60–70% of games (PR #44).
- [x] Trait chips you can tap, a flag on a biased forecast, and one line on what morale and talent do (PR #44).
- [x] Talent: its last 8 quarters, what is moving it, and what a point is worth, wherever it appears (PR #44).
- [x] All four ratings matter, the card says what each does, and tapping one explains it (PR #44).

## 2026-12-28: build 3 of 5, a career

> "Build 3 of 5: a longer game with the career part folded in, more poaching of leaders and talent, and a group president for each business
> (notes in docs/PLAYTEST.md)."

- [x] A ten-year career: contracts the board renews or ends, offers from rivals, and a score for the whole career (PR #43).
- [x] A group president for each business, whose skill and style move its growth and margin (PR #43).
- [x] Poaching both ways: rivals make offers to your leaders and you answer; you can hire theirs (PR #43).

## 2026-12-28: build 2 of 5, capital allocation

> "Build 2 of 5 (notes in docs/PLAYTEST.md): shift the financial game toward capital allocation and simplify the people side (GAME_DESIGN §3,
> §6, §10). Also fix the two balance misses from build 1 (careful play +4.6 pts/yr vs a 2–4 target; the default people plan dominating).
> 1. Remove per-division headcount. Keep one people plan: pay vs. market, bonus, equity pool and culture spend, plus morale, attrition and
> talent quality. Keep the HR chief.
> 2. An annual capital allocation screen, plus a light quarterly check: free cash flow in, then uses. Dividend policy (payout ratio and growth;
> a cut is punished hard), buybacks with timing against valuation (use the build-1 fair P/E: buying cheap vs. expensive), debt paydown,
> acquisitions and capex. Show a sources-and-uses chart.
> 3. Selling stock to fund priorities: an equity raise or at-the-market program priced off the current P/E, with dilution and the Street's
> read ("raising at a high multiple to fund growth" vs. "raising because they have to").
> 4. Bonds and ratings feel real: a maturity ladder, refinancing at current rates, a target rating and what it costs to defend it, a
> downgrade cliff (BBB → BB), and short rating-agency notes.
> 5. Rebalance so no capital strategy dominates (always buy back, never borrow, max leverage, always raise equity)."

- [x] One people plan, no headcount by division (PR #42).
- [x] The yearly capital plan with its sources-and-uses chart, and the quarterly check (PR #42).
- [x] Selling stock, read by its price and its reason (PR #42).
- [x] Maturity ladder, target rating, the BBB to BB cliff and agency notes (PR #42).
- [x] No dominant capital or people strategy, and careful play back in its target (PR #42).

## 2026-12-28: decisions should show in the business, not the stock

> "Stock price doesn't [track] decisions. There should be less focus on decision means stock do this; it should be about revenue and
> stuff, and some big decisions impact stock by re-rating P/E etc. Stock price matters for morale, momentum, investor pressure. Add more
> on selling stock to fund priorities vs buyback timing, more on capital allocation without going too far into the weeds; cut back the
> high detail on compensation and staffing and make this more capital allocation and much more realistic: dividends, bonds coming due,
> credit rating. Headcount for each division isn't really playing very hard. Make the growth waterfall more prominent; I like that screen
> better than some of the other stuff. Add something about the P/E ratio, comparing to the industry and other stocks, with a target based
> on growth potential (P/E for earnings growth). When you divest or acquire, everything should be adjusted EPS and adjusted sales. Game
> needs to be longer than 5 years and fold in the career part, more poaching of top leadership and talent, and group presidents for each
> business. Initiatives can also be sales execution, working capital focus, invest in employees' growth, new product push across the whole
> company, international expansion, and a spot to pick priority verticals to bet on (automotive, electronics, aerospace etc.) that grow
> with business cycles and randomness. More uncertainty in choices. Display quarterly earnings in a slide format like real company
> earnings decks (3M as a model), with a logo and theme and notes on what drove volume, and update the overall UI to match."

No screenshots. Alex split it into five builds. Build 1 (PR #41):
- [x] Results lead with each choice's effect on sales, gross and operating margin, EPS and cash. No per-decision stock bars. Only big moves
      re-rate the P/E: an acquisition, a divestiture, Investor Day targets, a dividend change, a credit downgrade, a big program result.
      The stock section says "EPS did this, the P/E did this, because…"
- [x] The stock feeds back: morale, what equity grants are worth, recruiting, investor pressure and activist odds, stock as deal currency.
- [x] Valuation panel: your P/E against the rivals and the sector, a fair P/E from expected EPS growth, and why you trade where you do.
- [x] The growth waterfall (EPS and sales) is the first results screen, larger, with the clearest notes.
- [x] After a deal or an exit: organic growth against acquisitions and divestitures, and a GAAP-to-adjusted EPS bridge of special items.

Later builds (from the notes, grouping is Claude's; don't start them without Alex):
- [x] Capital allocation: selling stock to fund priorities, buyback timing, dividends, bonds coming due, credit rating. Less detail on pay,
      staffing and headcount by division (build 2, PR #42).
- [x] A longer game with the career part folded in, more poaching of leaders and talent, a group president for each business (PR #43).
- [x] New initiatives (sales execution, working capital, employee growth, company-wide new products, international) and priority verticals
      that move with the cycle and luck. More uncertainty in choices (PR #44).
- [x] Quarterly earnings as slides like a real deck (3M as a model), with a logo, a theme and notes on what drove volume. The whole UI to match.

## 2026-12-27: Build 5, earnings slides and a new look

> "Build 5: earnings slides and a new look. This changes how the game looks and reads, not its rules or balance."

What he asked for, in short (3M's public decks are a model for structure only, never logo, colors or wording):
- [x] Each company gets its own logo and colors, on the job offer, the slides and the whole game. A new job changes the look.
- [x] Results become slides to swipe: cover, highlights, sales bridge, margin and EPS bridges naming his choices, one slide per business
      group, cash, then guidance and board goals. They replace the four results pages.
- [x] Notes name the real cause. No catch-all like "input costs, mix and rivals". Every number adds up.
- [x] One reaction page after them: the stock and why, his P/E against rivals, analysts, the board.
- [x] "Skip to summary", and past slides saved to reopen.
- [x] Year 2 opened with eight decisions. Show the 2 or 3 that matter most, and group the rest under "Your team can handle these" with
      their picks filled in. No choice removed or changed.
- [x] The rest of the game to match, one main point a screen, details on tap. Simpler Street tab, program list and "Are your decisions
      paying off?" The Team page's roster layout stays: it works well.
- [x] Reads well at 390 px without zooming or sideways scrolling, and uses the room at 760 px.

He saw the cover, highlights and one business slide for two companies first, and said: "Yes I'm okay." Everything above is in the Build 5 PR.

## 2026-12-26: a venture from the first quarter

> "Playtest a full game where I start a venture in the first quarter, and fix what's confusing or dull"

No screenshots. Claude played two full tenures through the screens: game 8 (Battery Materials works and opens as a unit) and game 3
(Medical Adhesives fails its trial). The findings are Claude's and the fresh critic's, not Alex's. The ticked fixes are in PR #36.

Broken:
- [x] The trial working was never shown: it sat behind "3 more" in the news. The trial, the launch and the first profit now open the
      results and lead the next briefing.
- [x] The launch promised you would find out the market's true size, and nothing ever said it. Now: "the market is 15% smaller than you hoped".
- [x] The idea's card said "pays back by Y5 Q3" and the results "due Y5 Q4". The plan is now the card's, for the way you launched it.
- [x] A new unit's sales counted as "more volume", which hid that the rest had shrunk. They have their own line.

Confusing:
- [x] Starting one cut Street EPS by $0.09 without warning. The card now shows the EPS cost a quarter and the total.
- [x] A launched business was called "Done". It says "Its own unit", "Folded in" or "Licensed out", and the tenure review says what it's
      worth when EPS hasn't paid back.
- [x] "Scale up" and "Kill" didn't say what they do. The briefing also names the trial quarter, with its odds.

Dull:
- [x] A failed program stayed on the results for the rest of the game, and one line about an old credibility change repeated for 11
      quarters. Both leave after a year.

Wishes, not built:
- [x] The four quarters between the start and the trial, and the years after the launch, ask nothing of you. One choice in development
      (for example: test early at worse odds, or pay for one more quarter) would need a new rule. Built at Alex's request: "Add one real
      choice during a venture's development, such as testing early at worse odds or paying for an extra quarter, and check the balance".
      The years after the launch still ask little of you.

## 2026-12-23: the stock headline and luck

> "The stock headline names luck as the biggest cause in about 4 quarters of 10. Make it lead with what my decisions or my rivals did
> whenever that's a fair reading."

- [x] Your choices count together against luck, the rivals' own moves are a cause, and a sell-off on your guidance that wears off is no
      longer called luck. Luck now leads in about 1.5 quarters of 10 (GAME_DESIGN §3b).

## 2026-12-23: feel pass before M6

> "Feel pass before M6 (record it in docs/PLAYTEST.md). From Claude's full-tenure playtest:
> 1. Show me against my rivals, not just the economy: on "How the business did" and in "And the stock", add a peer comparison each quarter:
> my sales growth, margin change and EPS growth vs the rivals' average, and the gap in points ("the recession cut everyone's EPS 12%; yours
> fell 7%: 5 points better than peers"). In the stock headline, net market-wide moves against peers' moves so the biggest named bar is
> usually something about me. Bot check: across deliberate games, the named biggest bar is "market and economy" in under 35% of quarters.
> 2. Credibility: scale a miss's penalty by how much of it was mine (my surprise less the rivals' average surprise that quarter) so
> sector-wide misses cost less; recover faster from low levels (e.g., beats earn more below 50). Keep the M2 benchmark reactions in range.
> 3. New CEO: company events in the honeymoon quarters cost half credibility, and the results screens name every credibility change with its
> cause ("Litigation reserve: −10").
> 4. Tenure review report card: TSR vs peers with a bridge (EPS growth, P/E change, dividends), best 3 and worst 3 decisions by EPS and
> value (from the counterfactual replays), Investor Day results, programs run and how they paid, the team I built, the credibility path, and
> the shape of the company I left (growth, margin, leverage, pipeline). Keep it one scrolling screen in the /design style.
> 5. Clashes: the HR chief settles a clash after 2 quarters if I don't.
> 6. Close the four open items in docs/PLAYTEST.md."

- [x] 1 to 5. Done in PR #31 (GAME_DESIGN §3b, §3c, §9.1, §10).
- [x] 6. Ticked below.

Still open, noticed during this pass (the fresh critic and Claude, not Alex):
- [x] "Are your decisions paying off?": the top says "Your choices +$0.05" but the list explains less than $0.02 of it. One-off choices
      drop off the list after 4 quarters, while the total keeps counting them. Add a row for older choices. (Done: "How that adds up", GAME_DESIGN §3b.)
- [x] The stock headline names luck as the biggest bar in about 4 quarters of 10. It isn't the market any more, but it isn't you either.
      (Done, see the entry above: about 1.5 in 10.)
- [ ] Guiding on the CFO's read is worth about 0.9 points a year over always guiding conservatively (was 1.3): a miss the rivals share
      now costs less.

## 2026-12-23: the five open items

> "Fix the five open playtest items in docs/PLAYTEST.md: show the plan in dollars, move the guidance choices up when folded, make the
> extreme guidance odds honest, correct "Your team agrees" when they said hold, and explain why cutting sales spend earns credibility."

No screenshots. The items are ticked where they were listed, below.

Found by the fresh critic during this pass (not Alex), all there before it:
- [x] Decision card: the choice behind the outlined button ("Hold price") isn't in the "Your answer" row, even when the whole team
      recommends it. Put it in the row, with one confirm button. Done in PR #31.
- [x] Decision card: "–$0.82 to –$0.39" wraps between the minus sign and the number when folded. Done in PR #31.
- [x] The stock panel: "From EPS +0.3 pts" over "$2.17 to $2.17 a year" looks like a mistake. Say "up less than a cent". Done in PR #31.
- [x] Guidance: "Issue guidance" doesn't name the guide you picked, and it's at the bottom of a long page when folded.
      Done in PR #31: the button says "Guide Q3 at $0.53" and stays at the bottom of the screen.

## 2026-12-23: the stock headline and guidance

> "Fix the "What moved the stock" headline so it only names the biggest bars on the screen, then the other open guidance items in
> docs/PLAYTEST.md."

No screenshots. The items are ticked in the fresh critic's PR #25 list below.

Found by the fresh critic during this pass (not Alex), still open:
- [x] Guidance: "3% over plan" and "5% behind plan", but the plan is never given in dollars. Show it in the outlook box.
      Done in PR #30: "Your plan $0.55" is in the box, and the CFO's early read is in dollars too.
- [x] Guidance: when you're folded, the choices start halfway down a long page. Move them up or fold the neutral signals.
      Done in PR #30: only the CFO's early read and bad news stay above them. The rest opens on a tap below.
- [x] Guidance (Claude's note): the extreme odds are overconfident. Guides shown under 20% come in more like 25%, and those over 80%
      (about 93% on average) more like 83%. It was there before; the CFO's read (`cfoRead`) is a little too narrow.
      Done in PR #30: the odds allow for the odd wild quarter. A test holds both ends to within 4 points over 25 games.

## 2026-12-23: too many results screens, and the business should come first

> "I think it has too many screens on what moved the stock and it should be like 1-2 that are clear like how they impacted eps
> and how your decisions worked in practice are they laying off not guessing like initiatives and also should focus on how
> business are doing and sales and margin and volume and moral and pipeline more etc. so how you impact business because stock
> price follows fundamentals not other way around."

Claude's reading ("laying off" is "paying off"): after guidance there are five screens (wrap-up, growth, decisions at work, EPS by
choice, what moved the stock). Two should do: how the business did, then whether your decisions are paying off, with the stock last.

Done: two screens (GAME_DESIGN §3b). Programs show their plan against what happened. It worked if Alex can say, without tapping
anything, which decision helped most and which one isn't working.

## 2026-12-23: heavy buybacks after the CEO leaves

> "Make heavy buybacks stop being a predictable win after the CEO leaves (68% of games, target 45 to 60%), without changing
> careful play's edge"

- [x] Heavy buybacks: 57.3% of games (was 67.9%). Careful play's edge over the same 1,000 games moved by 0.09 points a year
      (2.85 to 2.95 on average), because Bramwell, the rival with the most debt, is slightly weaker.

## 2026-12-23: fewer big stock moves

> "Bring quarters with a stock move over 10% from 30.9% to under 30% without changing careful play's edge"

- [x] Moves over 10%: 29.4% of quarters. Careful play's edge is unchanged over the same 1,000 games: 2.8 points a year on average
      before and after (median 3.1, was 3.2).

## 2026-12-23: situation cards harder to read

> "Bring careful play from 3.8 to about 3 points a year over 1,000 games by making situation cards harder to read perfectly,
> without weakening the CFO's read or autopilot with a strong team"

- [x] Careful play: 3.2 points a year at the median over 1,000 games (2.8 on average). The CFO's read wins 63% (was 62%), and
      autopilot with a strong team is unchanged.

## 2026-12-23: unit reviews worth it again

> "Make reviewing each division yourself worth it again: it beats "feed growth, fix the rest" in only 44% of games, target 50% or more."

- [x] It wins 56% now. Consumer is best fixed for two years, then harvested, and your execs say so.

## 2026-12-23: a cleaner stock graph, and unit reviews that pay

> "The stock graph on the Briefing is too messy, and I don't like the box lines (the red and green candle boxes). Show my
> stock as one clean, solid price line that stands out. Remove the boxes, the volume bars, the gold average line and the
> dotted line across the graph. Replace the three dashed rival lines with one faint line for the rivals' average, labeled.
> Keep the 1M / 6M / 1Y / Tenure buttons, the current price tag and small earnings markers. It should read at a glance on
> my phone, folded and unfolded."

> "Make reviewing units one by one beat "invest, then harvest the last two years", and use that to bring careful play to
> about 3 points a year over the rivals, without weakening the CFO's read."

- [x] Stock graph (PR #19): one white line, the rivals' average as one faint labeled line, and nothing else but the scale,
      the price tag and the earnings markers.
- [x] Unit reviews: one by one beats "invest, then harvest the last two years" in 59% of games (was 43%), and every other pattern.
- [x] Careful play: 3.8 points a year at the median over 1,000 games (was 4.9 on the same games; the old 3.9 was a lucky-low sample).
      Closer to 3, not there. The CFO's read is unchanged at 62%.
      Done later the same day by the situation cards pass (3.2 points, see above).

## 2026-12-23: careful play and rounding

> "Bring careful play back to 2 to 4 points a year over the rivals without weakening the CFO's read, and fix the "$0.54
> miss, guided $0.54" rounding."

- [x] Careful play: 3.9 points a year (was 4.7), mostly by making big price raises riskier.
- [x] Rounding: EPS and guides are compared on the cents shown.

## 2026-12-22: exec advice and guidance

> "Make exec advice on decision cards specific to each exec's job, so no two say the same thing, and make guiding on the
> CFO's read clearly beat always guiding conservatively."

- [x] Exec advice: 61% of lines were generic filler, the same for every exec. Each adviser now has their own.
- [x] Guidance: a raise you deliver or a warning that comes true now earns credibility.

Found by the fresh critic on the way (not Alex), still open:
- [x] Guidance: "$0.54 miss" next to "You had guided $0.54: you fell short". Judge or show it to the same digit.
      Done in the pricing-pass PR: judged to the cent, and a tie is "in line".
- [x] Pricing card: "it costs 4.0% more of the unit's volume" is unclear. Give one total.
      Done in PR #24: every raise shows one total.
- [x] Decision card: show net debt / EBITDA if you pass, not only now. Done in PR #24.

## 2026-12-22: first fresh-critic pass (a reviewing agent, not Alex)

Seed 7, Year 2, rechecked on main after PR #14. "Seen in code" means the cause was confirmed.

**Confusing**
- [x] Guidance: the "To plan" card says "26% chance you beat it" and "A coin flip on beating it." Seen in code: the
      phrase is fixed text in `game/call.ts`, so it ignores the real odds. Check the other three guides too.
      Done with the exec-advice PR: the fixed phrases are gone, and each guide shows what it puts at stake.
- [x] What moved the stock: PR #13 fixed the grammar, but the headline still quotes a card title ("The news 'Investor
      day: set a target?' lifted the stock"). Give each decision a short past-tense name.
      Done in PR #24: every choice and outcome that moves the stock on news has a plain name ("The forced Industrial recall
      pulled the stock down"). A test fails if a new one has none.
- [x] What moved the stock: the headline credits the investor day, but no bar on the screen names it. The big bar is
      "Sentiment and luck, NOT YOU" at +7.6, while "Your decisions at work" gives the investor day +6.1% on the stock.
      Say on both screens whether it was a choice, whose (the CFO, on autopilot), and by how much.
      Done in the strategy-depth PR: Investor Day has its own bar.
- [x] The investor day changed sales, EPS and margin by nothing, yet it led the quarter's stock move. Decide whether a
      promise should move the stock that much.
      Done in the strategy-depth PR: that card is gone; targets now earn or lose their premium when they are judged.
- [x] A new game doesn't say who you are, what's wrong with the company or how you win. Open turn one with that, and
      mark one decision "Start here."
      Done in PR #24: the first briefing opens with your problems and how you win, and the unit review says "Start here".

**Smaller**
- [x] "Your decisions at work": cut the six-line intro to one line; fix "adjusted eps" and "r&d" in lower case.
- [x] Decision card: "lift EPS per share" (`game/cards.ts`) repeats itself; "Keep it" should name what is kept.
- [x] Guidance: line up the odds and the stock move as two numbers on every card.
- [x] Briefing: the "COO's pick" tag wraps and runs into "Electronics" when folded.
      All four done in PR #24.

Found by the fresh critic during PR #24 (not Alex):
- [x] Forecasts: "$0.54 missed" next to a range of "$0.54 to $0.59". Now judged on the figures shown.
- [x] Guidance: when the quarter runs behind plan, "Conservative" can be more likely to miss than to beat. The names measure against
      the plan, not the CFO's read. The card now says "under plan", but the name still misleads.
      Done in PR #25: the word follows the odds (Long shot, Stretch, Coin flip, Conservative, Very safe), so "Conservative" always
      means at least a 60% chance to beat. A test checks it over 12 games.
- [x] Decision card: say the main trade-off in one line above the table (a little more EPS now, a lower value by year 3), and cut
      the pricing card's ten-line text. Done in PR #25: ten lines are now five.
- [x] Your decisions at work: lead with the stock effect and one cause, keep the two or three biggest numbers, drop the zeros.
      Done in PR #25.
- [x] Briefing: "VTRL slides 3.4% on an earnings beat" uses the ticker and reads like a mistake.
      Done in PR #25: "Vantrell stock slides 3.4% despite an earnings beat".
- [x] What moved the stock (Claude's note): news you caused, such as fighting the activist, still sits in "Sentiment and luck, NOT YOU".
      Done in PR #25: it has its own bar, "News from your choices".

Found by the fresh critic during PR #25 (not Alex), all there before it:
- [x] What moved the stock: the headline can name a cause no bar shows ("Last quarter's rally fading", inside "Sentiment and luck", which
      was up overall). Build it from the biggest bars.
      Done in PR #27: it names the biggest bar each way, with the number on it. A test checks it over four games.
- [x] Guidance: the top judges EPS against the Street, but the odds are against your own guide. Say which one counts.
      Done in PR #27: the Street's number counts, the screen says so, and the odds are now against where it lands after each guide.
- [x] Guidance: a raise shows what you win but not what a miss costs. A cut shows both.
      Done in PR #27: every guide says what a miss costs.
- [x] Decision card: "Your team agrees" under "Raise prices" when both say Hold. Say "Your team says hold". The table says "passing" where the button says "Hold".
      Done in PR #30: "Your team says: Hold", and the table compares with "Hold".
- [x] Your decisions at work: "Cut sales spend" earning 12 credibility isn't explained.
      Done in PR #30: a saving lifts EPS after the guide is set, which can turn a miss into a beat. Any choice that moves credibility
      3 points or more now says which quarter did it and what would have happened without it.
- [x] What moved the stock: the CFO says credibility "holds at 66" when it fell from 69 (the letter grade held).
      Done in PR #26: "Credibility slipped from 69 to 66, still a B."
- [x] Forecasts: "$0M in range" wraps. Unfolded, guidance could use two columns.
      Done in PR #27.
