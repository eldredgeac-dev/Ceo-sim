# Balance benchmarks

Target ranges the bot balance run is checked against. `bots/benchmarks.ts` mirrors this file (the same
ranges and the same source notes), and the balance report marks each metric pass or **MISS**.
**Edit both together.**

**Sources.** `§n` means section n of [research/gemini-benchmarks.md](research/gemini-benchmarks.md).
**Unsourced** means the research has nothing usable for that metric. Those targets are design choices
or provisional guesses: replace them when better data turns up. Where a target departs from what the
research says, the reason is under [Conflicts](#conflicts-with-the-research).

## Stock behavior (all strategies pooled, 10-year tenures)

| Metric | Target | Source |
|---|---|---|
| Quarterly total-return s.d. | 8–12% | Unsourced: follows from the annual volatility target |
| Annualized volatility | 18–30% | **Unsourced, provisional.** §8 gives only sector-index volatility (IT 21.9%, Staples 13.2%). A single stock should sit above its sector index. |
| Share of quarters with a move > 10% | 20–30% | Unsourced: design target |
| Worst single quarter | no worse than −45% | Unsourced: design cap on extreme moves (for context, §13: S&P 500 fell 56.8% peak to trough in 2008–09) |
| Best single quarter | no better than +50% | Unsourced: design cap |
| Median max drawdown over 10 years | 30–55% | §8, §13. Upper end set by decision (see Conflicts). |
| 10-year annualized TSR, p10 | −4% to 0% (aim −2%) | **Unsourced, provisional.** §8 has no individual-stock TSR deciles ("data gap"). |
| 10-year annualized TSR, median | 7–10% | §8, set by decision: below the 12.5% Industrials sector index (see Conflicts) |
| 10-year annualized TSR, p90 | 13–18% | Unsourced (§8 data gap) |
| Share of 10-year tenures with negative TSR | 10–25% | Unsourced: follows from p10 |
| EPS beat rate (above the Street by a cent or more; a tie is in line) | 65–80% (aim ~76%) | §7: 75–77% (10-yr average), 78% (5-yr), 65% in shock quarters, 82–85% in booms |

## What drives the stock

Price = EPS × P/E, on the last four quarters' adjusted EPS. Each quarter's log price move splits exactly into the EPS
change and the causes of a P/E change (`splitPrice`). Over every 4-quarter window, a part's share is its covariance with
the price move over the variance of the price move, so shares add up to 100%. For sentiment and luck, the check uses the
higher of that share and its own variance over the price's.

| Metric | Target | Source |
|---|---|---|
| EPS change: share of 4-quarter stock variance, 4 strategies pooled | ≥ 60% | Unsourced: playtest target (GAME_DESIGN.md §3b) |
| Sentiment and luck: share of 4-quarter stock variance, 4 strategies pooled | ≤ 30% | Unsourced: playtest target |
| The same two, for deliberate Quick Play (5-year tenures) | ≥ 60%, ≤ 30% | Unsourced: playtest target |

## Valuation sanity check

| Metric | Target | Source |
|---|---|---|
| EV/EBITDA, median of all simulated quarters | 10–15x (mid-cycle 12.5x) | §5 summary table, Diversified Industrials / Materials column |

The engine prices on run-rate *forward* EBITDA; the research does not say whether its range is
trailing or forward. Treat this check as a sanity check only, not a tuning target.

## Events

| Metric | Target | Source |
|---|---|---|
| Tenures with at least one major adverse event (litigation, recall, failed program) | 30–50% | Unsourced. §14 covers only restatements (~3% a year) and the stock drops that follow them. |

## Decision lag (mean paired effect vs Passive in the same worlds)

| Metric | Target | Source |
|---|---|---|
| Fast levers (pricing, sales hiring): revenue effect > 1% | within 2 quarters | Unsourced: design target |
| R&D: revenue effect > 1% | 4–8 quarters (slow on purpose) | Unsourced: design target |
| R&D leading indicator (pipeline value or bookings) > 1% | within 2 quarters | Unsourced: design target |

## Balance

| Metric | Target | Source |
|---|---|---|
| Dominant strategy (best mean, median and p10, and wins ≥ 60% vs every rival) | none | Unsourced: design target (GAME_DESIGN.md) |
| Head-to-head win rate, every pair of the 4 strategies | 25–75% | Unsourced: balance target |
| Buyback-heavy: share of tenures with net debt/EBITDA > 3.5x in any recession quarter | ≤ 10% | §4: 3.5x is the top of the industrial range (median 1.8x) |
| Buyback-heavy: share of worlds where its 3-year legacy TSR beats Passive's (exit at year 10) | 45–60% | Unsourced: balance target. Levered buybacks shouldn't be a predictable win after the CEO leaves. |

## Earnings reactions (M2)

The **earnings-day move** is the EPS-surprise, guidance and call lines of "What moved the stock": the
kicks the release itself gives the stock, as an event study's short window measures them. The slower
re-rating of run-rate earnings, the market and trading noise are left out. A guide reads as a **raise**
or a **cut** when it is more than 2% above or below the Street's pre-call view (your plan less the cushion
it has learned you keep), otherwise **held**. Bots take the default call: guidance at their standing
cushion, no Q&A. A standing cushion always reads as a hold, so the sample adds a strategy that varies its guide.

The three moves are set at half of what the research says. The player asked for a stock that follows the
business and big moves, not each quarter's print (GAME_DESIGN.md §3b).

| Metric | Target | Source |
|---|---|---|
| Earnings-day move on an EPS beat (all beats) | +0.25% to +0.75% (aim ≈ +0.5%) | Half of §7: +0.9% to +1.0% (FactSet 5-yr average) |
| Earnings-day move on a beat + guidance raise | +1.5% to +2.5% (aim ≈ +2%) | Half of §7: +4.2% (30-day excess return) |
| Earnings-day move on a miss + guidance cut | −5% to −2.5% | Half of §7 and the cross-sector defaults |
| Weight of the guide change vs the EPS surprise | 2–3× | §7. Measured as the ratio of OLS slopes of the earnings-day move on the guide change and on the EPS surprise, both winsorized at their ±10% clips. |

The beat rate target (65–80%, aim ~76%) is in the stock behavior table above.

## The economy

Researched January 1, 2027. Measured with `npm run economy 80` (the cycle alone over 4,000 worlds, then 80 careers of 5 years each).

| | US history | Game before | Game now |
|---|---|---|---|
| Recession length, average | 10 months since 1945 (3.4 quarters) | 3.3 quarters | 3.3 quarters |
| Longest recession | 18 months (2007-09) | 27 quarters | 6 quarters |
| Growth between recessions, average | 5.4 years since 1945, 8.6 since 1982 | 4.7 years | 6.6 years |
| Share of time in recession | 13% since 1945, 7% since 1982 | 14% | 10% |
| Ten-year careers with two recessions or more | not looked up | 59% | 35% |
| Slowdowns that end without a recession | about 1 in 4 (3 of 11 tightenings) | 25% | 30% |
| Sales in a recession, careful play, median (worst tenth) | down 8% to 24% at three industrials in 2009, a deep one | −3.8% (−16.5%) | −4.9% (−11.9%) |
| EPS in a recession, careful play, median (worst tenth) | down 9% to 46% at the same three in 2009 | −5.4% (−33.8%) | −10.4% (−45.5%) |

- **The before and after hits aren't the same recessions.** Each rests on 31 of them, and the old count left out the longest, which ran past the end of the sample.
- **End markets** (`data/markets.ts`) follow output and sales in 2001 and 2008-09: machinery −17% and −26%, electrical equipment −13% and −15%, factories
  −6% and −13%, consumer goods −2% and −7%, power −4% and −3%, healthcare about flat. Aerospace and loan losses fall late, in the recovery. Usual growth rates, data
  centers, software and safety rest partly on estimates.
- **Not modeled:** stocks usually turn about a quarter before a recession ends. The market's mood has its own luck here.
- **Sources:** NBER business cycle dates; Bordo and Haubrich (New York Fed, 2013); Romer and Romer (1994); Congressional Research Service IF10411 (December 2026); Taylor on Blinder's soft landings;
  Federal Reserve G.17 revisions of 2003 and 2010; Rockwell 10-K 2010; 3M 10-K and Q4 release 2009; ITW 10-K 2011; Dover 10-K 2009; FRED CORBLACBS.

## The world and guidance over a tenure

Measured on the same Quick Play games as the players below.

| Metric | Target | Source |
|---|---|---|
| 5-year tenures with a slowdown (late cycle) or a recession | ≥ 60% | Unsourced: playtest target ("most tenures") |
| 5-year tenures where the Fed both raises and cuts | ≥ 60% | Unsourced: playtest target |
| Rivals: median 5-year annualized TSR | 7–10% | §8, the same range as the 10-year median |
| "Always conservative": what guidance adds to the stock over a tenure (mean) | ≤ 0 | Unsourced: playtest finding (a usual cushion is a hold) |
| "Always conservative": guides that read as a raise | none | Unsourced: playtest finding |

## Quick Play players (game layer)

Checked with game-level bots (`bots/players.ts`) that play full 5-year Quick Play tenures through the game's own
session API against the three rivals: 300 games per player, the same seeds for every player. Deliberate play and autopilot play
1,000 games for their own edges and win shares over the rivals, because one game's edge swings by about 11 pts a year. The **edge** is the
player's annualized TSR minus the rivals' average, in pts a year. **Deliberate** play reads each card the way the
decision screen shows it and takes the best option, starts the programs whose rows in the list show the best payoff for their odds and
length (none that won't pay back in time), guides
once a year on the CFO's odds and changes the guide only when they move. The balance report describes each player.

| Metric | Target | Source |
|---|---|---|
| Deliberate play: median TSR edge over the rivals | +2 to +4 pts/yr | Unsourced: playtest target (GAME_DESIGN.md §16) |
| Deliberate play: share of games that beat the rivals | 60–70% (aim ~65%) | Unsourced: playtest target |
| Autopilot: median edge, and share of games that beat the rivals | below 0; at most 50% | Unsourced: autopilot should lose |
| Random play: median edge, and share of games that beat the rivals | below 0; at most 50% | Unsourced: random play should lose |
| Deliberate play beats every fixed position (first, second, last option everywhere) and simple rule (always sandbag, always stretch, always candid, always spin, always promise): lowest same-seed win rate | ≥ 60% | Unsourced: playtest finding (§16) |
| Guidance rule: how much always guiding cautiously, to plan or ambitiously changes the median edge | ≤ 1 pt/yr | Unsourced: design target (guidance is a small thing) |
| Careful play fired within a 4-year contract | ≤ 10% | Unsourced: Alex, Dec 2026 |
| Autopilot fired within a 4-year contract | 10–35% | Unsourced: Alex's playtest ("sometimes") |
| Poor play (random choices, weak team) fired within a 4-year contract | ≥ 50% | Unsourced: Alex's playtest ("usually") |
| Deliberate play vs the same play with no strategic programs, the COO's included (same-seed win rate) | ≥ 60% | Unsourced: core pass target (programs pay) |
| Opening R&D card: an answer that dominates the others (same test) | none | Unsourced: design target (§16) |

Checked by hand with `playGame({ length: 40 })` and `playCareer` when the career changes, not in the report: careful play at one company for ten
years, median edge +2 to +4 pts/yr (measured +3.2, 180 games); staying put or taking every offer never beats the other clearly on
career score (53 against 49, 90 games each); autopilot careers end behind the rivals.

## Starting companies

What `npm run starts` measures for the companies careers start at (GAME_DESIGN.md §4.1): 40 first contracts a story and player, 6 minutes. Points are
stock return a year. The **judged edge** is the edge over the rivals less the company's allowance. Each story's edge is good to about ±2 to 4 points.

| Metric | Target | Measured |
|---|---|---|
| How often one set of postures is the best (160 starts, 64 sets, 4 years) | ≤ 33% | 13% (Harvest everywhere) |
| Careful play fired within the first contract, all stories | ≤ 10%, and at most half as often as autopilot | 6%, against 27% |
| Correlation of careful play's and autopilot's edges over the rivals, same companies | ≤ 0.6 | 0.63, **just missed** (returns: 0.92, as everyone shares the market) |
| At 95 or more confidence when the contract ends | rare | careful 17%, **missed**; autopilot 7% |
| Careful play fired on the story with the big debt | about 15% | 13% (18% on other companies) |
| Careful play fired on any story | ≥ 5%: no free win | 0% to 15%, **missed** |
| Points a year: right set each time / team's advice / best single plan | advice beats the single plan | 4.9 / 4.0 / 2.9 |

| Story | Careful: edge over rivals | Of that, the company | Careful: judged edge | Fired | Autopilot: judged edge | Fired |
|---|---|---|---|---|---|---|
| A fallen star | 6.5 | 1.9 | 4.6 | 0% | -0.8 | 18% |
| The deal that went too far | 1.0 | 1.3 | -0.3 | 13% | -3.9 | 50% |
| A sleepy cash machine | 3.0 | -0.0 | 3.0 | 3% | -0.5 | 18% |
| All growth, little profit | 4.9 | 0.4 | 4.5 | 0% | 0.9 | 23% |
| Two companies in one | 2.4 | 0.2 | 2.2 | 15% | -1.5 | 25% |
| The founder has left the building | -0.4 | -0.3 | -0.1 | 13% | -1.8 | 30% |
| Cut to the bone | 0.4 | -0.1 | 0.6 | 0% | -2.8 | 23% |
| Priced for perfection | 2.1 | -0.2 | 2.3 | 3% | -2.8 | 30% |
| All | 2.5 | 0.4 | 2.1 | 6% | -1.6 | 27% |

This table is 40 contracts a story and player, so a story's fired share is only good to about ±5 points.

## M&A and spin-offs

What the deal and exit rules in `game/mna.ts`, `game/exits.ts` and `data/industrial.ts` are set from. `tests/mna.test.ts`
checks the ones marked *tested*. Section numbers are those of `research/gemini-benchmarks.md`.

| Measure | Real companies | In the game |
|---|---|---|
| Premium over the target's own value | about 36% | mean 36%, from 8% to 75% |
| Price / EBITDA | 10.4x median | 11.2x median at the ask, mostly 9x to 14x |
| Deals offered | 1–4 a year | 1–3 tuck-ins a year, others rarer (*tested*) |
| Buyer's stock on an all-cash deal | +0.4% | +0.6% median for the payment, +0.3% to +1.1% (*tested*) |
| Buyer's stock on an all-stock deal | −1.5%, to −4% | −2.5% median for the payment, −1.1% to −4.8% by credibility (*tested*) |
| Deals that end badly for the buyer | 70–90% | buying everything loses in 78% of games |
| Conglomerate discount | 5–10%, up to 65% smaller in recessions | 4%, 65% smaller |
| Spun-off company, first year | median +4.9%, mean +29.5% | median +5%, long tail (news only) |

## Strategy depth

Measured on the same Quick Play games. Each group plays everything else the same way and differs only in how it picks
programs, how often it buys companies, or how it sets Investor Day targets.

| Metric | Target | Source |
|---|---|---|
| A different program each time vs rerunning the same one (same-seed win rate) | ≥ 55% | Unsourced: design target (GAME_DESIGN.md §3a) |
| About one deal a year vs none: mean TSR edge gained | ≥ −0.5 pts/yr | Unsourced: design target (§7.3, fine at normal capacity) |
| Stacking deals vs about one a year (same-seed win rate) | ≤ 40% | Unsourced: design target (§7.3, usually hurts) |
| Stacking deals vs none: mean TSR edge gained | ≤ 0 | Unsourced: design target (§7.3) |
| Buying companies on the execs' read vs never: mean TSR edge gained | ≥ −0.3 pts/yr | Unsourced: design target (§7, a good read should not lose) |
| Buying every company vs never buying (same-seed win rate) | ≤ 35% | §10: 70–90% of acquirers end up worse off |
| Leaving a unit: ways that dominate (keep, sell, spin off, list part) | 0 | Unsourced: design target (§7.4) |
| Timing a venture's trial: ways that dominate (always early, as planned, always a quarter late) | 0 | Unsourced: design target (§5.3) |
| New ventures with a strong team, against none: mean TSR edge gained | ≥ 0.5 pts/yr | Unsourced: design target (§5.3, worth it with a strong CTO) |
| New ventures with a weak team, against none: mean TSR edge gained | ≤ 0 | Unsourced: design target (§5.3, a loser with a weak CTO when trials go as planned) |
| New ventures with a weak team that times its trials well, against none: mean TSR edge gained | −1 to +1 pts/yr | Unsourced: design target (§5.3, roughly breaks even) |
| Investor Day: realistic targets over always stretch, and over always conservative, mean TSR edge gained | ≥ 0 each | Unsourced: design target (§10) |
| Investor Day: "always stretch" or "always conservative" dominates | none | Unsourced: design target (§10) |

## Workforce (M3)

Measured on the same Quick Play games. **Deliberate** play adapts the annual people plan; the fixed workforce
rules play everything else deliberately and apply one plan rule every year: always max equity (2.5% of revenue
plus refreshes), never grant equity, always cut (1% raises, half bonus, no equity, lean culture),
always invest in people (the draft plus the culture budget), pay top of market (market raise +3%, 150% bonus, invest in
culture) and lean and mean (75% bonus, lean culture). The CHRO's default plan is reported alongside.

| Metric | Target | Source |
|---|---|---|
| Deliberate play: stock-based comp, % of revenue | 0.5–1.5% (aim 0.9%) | §3: Damodaran machinery 0.92%, chemicals 0.47–0.68%, electrical equipment 1.36% |
| Deliberate play: gross dilution a year | 0.5–1.2% (aim 0.8%) | §3: no burn-rate table; accounting-reconciled ~0.5–1.2%, midpoint +0.8% |
| Deliberate play: voluntary attrition a year | 8–16% | §2: Mercer 2026 all-US average 12.3%, BLS manufacturing quits ~17% |
| Deliberate play: average morale (0–100) | 55–75 | Unsourced: design target (65 = an ordinary company) |
| A fixed workforce rule dominates (best mean, median and p10 edge, and wins ≥ 60% of same-seed games against every other rule and the CHRO's plan) | none | Unsourced: design target (M3) |
| Deliberate plan vs each fixed workforce rule: lowest same-seed win rate | ≥ 50% | Unsourced: design target (M3) |

## Capital allocation (build 2)

Same games. The fixed capital rules play everything else deliberately and apply one rule to the CFO's yearly draft: always buy back (all free
cash), never borrow (free cash repays debt first), max leverage (borrow to the limit and buy back), always raise equity, and always
raise the dividend. The timing pair follows the CFO's draft and doubles or skips each quarter's buyback on the price against fair
value, one with it and one against it. Since build 1B the unit test (`tests/allocation.test.ts`, not the report) adds three rules that put all
spare cash in Q2 to Q4 into buybacks, debt or plants.

| Metric | Target | Source |
|---|---|---|
| A fixed capital rule dominates (best mean, median and p10 edge, and wins ≥ 60% of same-seed games against every other rule and the CFO's draft) | none | Unsourced: design target (GAME_DESIGN.md §10) |
| Buybacks timed when the stock is cheap vs when it is dear: mean TSR edge gained | ≥ 0 | Unsourced: design target (GAME_DESIGN.md §10) |

The game's market merit raise follows §2: about 3.8–4.0% in an expansion or late cycle, 1.5% in a recession
(§2: 3.5–3.9% normal, 1.3% recession trough). SBC is inside adjusted EPS, as 95% of S&P 500 industrials report it (§3).

## Executive team (M4)

Measured on the same Quick Play games. **Autopilot by team** leaves every card to the exec whose area it is, the
COO starting one program at a time and the CHRO filling empty seats, with a preset strong team (job skills ~86) or
weak team (~32). The **hiring strategies** play everything else deliberately, reading the execs' ranges rather than
the truth, and differ only in whom they hire: keep the inherited team, upgrade the weak seats, always hire the most
expensive, the cheapest, for Street cred (how well investors know them), best value per dollar, or replace the whole team. Four more build a team
over the years: coach the people you have, develop and hire (coach two, up to three changes a year, your own people preferred), always hire stars,
and always promote from within.

| Metric | Target | Source |
|---|---|---|
| Autopilot with a strong team: mean TSR edge over the rivals | −1.5 to +1.5 pts/yr | Unsourced: design target (M4, near even) |
| Autopilot with a weak team: mean TSR edge over the rivals | −7 to −3 pts/yr | Unsourced: design target (M4, near −5) |
| A hiring strategy dominates (best mean, median and p10 edge, and wins ≥ 60% of same-seed games against every other strategy) | none | Unsourced: design target (M4) |
| Coaching, promoting and hiring as needed, against leaving the team alone: mean TSR edge gained | ≥ 0.3 pts/yr | Unsourced: Alex, Dec 2026 (developing people should pay) |
| Always hiring stars, against developing and hiring: mean TSR edge gained | ≤ 0.3 pts/yr | Unsourced: Alex, Dec 2026 (stars shouldn't dominate) |
| Always promoting, against developing and hiring: mean TSR edge gained | ≤ 0.3 pts/yr | Unsourced: Alex, Dec 2026 (promoting shouldn't dominate) |
| Upgrading the weak seats beats keeping the inherited team (same-seed win rate) | 55–85% | Unsourced: design target (M4, most but not all games) |

## Business-unit postures

Measured on the same Quick Play games. Each player plays everything else deliberately and differs only in the annual
unit review. **Unit by unit** (the deliberate player) follows each unit's stage and margin. The fixed patterns hold every
year: always Maintain, always Invest, always Harvest, always Fix, feed growth and harvest the rest, feed growth and fix
the rest, and invest then harvest the last two years. Always Exit is left out: it runs the same as Maintain.

| Metric | Target | Source |
|---|---|---|
| A fixed posture pattern dominates (best mean, median and p10 edge, and wins ≥ 60% of same-seed games against every other pattern) | none | Unsourced: design target (GAME_DESIGN.md §5) |
| Unit-by-unit review vs each fixed pattern: lowest same-seed win rate | ≥ 50% | Unsourced: design target (§5) |

## Company size (build 4C)

Target: no size is an easy big score. Careful play from small and mid-size averages no more than a few points above large, and small on autopilot does worse than large.

**Latest, fair pay (2027-01-02).** Target: careful play scores about the same at every size. 64 ten-year careers each, seeds 3000 to 3063 (careful, stays), so an average is good to about ±4.

| Start | Before (hidden boost) | Fair pay, round 1 | Fair pay, round 2 (now) |
|---|---|---|---|
| Small | 49.3 | 42.1 | 47.0 |
| Mid-size | 53.3 | 49.0 | 50.3 |
| Large | 50.8 | unchanged | unchanged |

Round 1 took away the boost and the extra squeeze from rivals, and gave small markets faster growth (1.2 points a year, 0.3 at mid-size). Round 2 cut what the career score
takes off for being small from 5 points a year to 2. The fair pay alone, on the first 32 seeds: small 43.5, mid-size 47.6.

The older table below is from build 4C, before the recessions and fair pay changed.

`node tools/fast.mjs bots/size-run.ts 32`, seeds 3000 to 3031, ten-year careers. With 32 careers an average score is good to about ±5.

| Start | Player | Score (10th to 90th) | Points a year against rivals | Sales, start to end | Sold |
|---|---|---|---|---|---|
| Small | Careful, stays | 46 (4 to 79) | +1.3 | $0.66B to $1.1B | 13 |
| Small | Careful, takes every better job | 53 (9 to 82) | +5.4 | to $2.2B | 11 |
| Small | Careful, buys at a fair price | 54 (16 to 95) | +2.9 | to $1.4B | 12 |
| Small | Sells when it can | 45 (1 to 82) | +0.6 | to $1.2B | 16 |
| Small | Autopilot | 17 (0 to 39) | −7.9 | to $0.9B | 2 |
| Small | Guesses | 2 (0 to 5) | −24.7 | to $0.8B | 9 |
| Mid-size | Careful, stays | 46 (11 to 74) | +0.9 | $2.8B to $4.2B | 8 |
| Mid-size | Careful, takes every better job | 35 (2 to 59) | −0.8 | to $4.9B | 7 |
| Mid-size | Careful, buys at a fair price | 46 (2 to 79) | +0.6 | to $4.0B | 9 |
| Mid-size | Autopilot | 33 (0 to 65) | −3.0 | to $3.4B | 1 |
| Large | Careful, stays | 50 (25 to 78) | +2.1 | $9.7B to $11.5B | 9 |
| Large | Careful, buys at a fair price | 48 (18 to 76) | +1.7 | to $12.2B | 8 |

## Your own skills, perks and reputation (build 6)

Measured apart from the report, with `node tools/fast.mjs bots/ceo-run.ts` (about 10 minutes for the backgrounds). The report's standard games have no CEO of their own, so its checks don't move with these.

| Metric | Target | Source |
|---|---|---|
| Career score of careful play with each background, against the same careers without skills | within 3 points, all sizes together | Unsourced: Alex asked that it not get easier, and that none be best |
| Share of careers that beat rivals, careful play with skills | no more than 3 points above without | Unsourced: same |
| Random play with every skill at 80 | still fails: under 20 points | Unsourced: same |
| Year 4 quarters over 95 confidence, careful play | 25% or less | Unsourced: same |
| Each perk, against the same careers with none | within two standard errors | Unsourced: same |

## Conflicts with the research

These are places where a target departs from the research or the research is not used as written.

1. **10-year median TSR.** §8 gives 12.5% for the Industrials sector index over the last 10 years.
   That figure is cap-weighted and covers one strong decade, and §8's own skewness note (about 4% of
   stocks created all net wealth) means the median single company trails its index. **Decision:**
   the target is 7–10%.
2. **Max drawdown.** §8 reports an 85% median peak-to-trough drawdown, but that covers more than
   6,500 US stocks including small caps, and it is measured over a stock's whole listed life, not over
   10 years. **Decision:** the 85% figure is not used. The target is widened to 30–55% (it was 30–45%).
   For context, the S&P 500 fell 56.8% in 2008–09 (§8, §13).
3. **10-year TSR p10 (≈ −2%) and volatility (18–30%).** The research has no individual-stock data
   for either. **Decision:** both are kept as provisional and unsourced.
4. **EV/EBITDA figure.** The request named "industrial EV/EBITDA 11.5x [9–14x]". In the §5 summary
   table, 11.5x [9x–14x] is the *banks forward P/E* cell (fourth column of the Forward P/E row). The
   industrials EV/EBITDA cell is **12.5x [10x–15x]**, so that is the range used here. §5 also lists
   sub-sector prints (Aerospace & Defense 21.6x, Electrical Equipment 24.6x) far above that range. These
   are recent highs and aren't used.
5. **Beat rate.** §7's 75–77% is the S&P 500 average. The 65–80% target keeps room for shock quarters
   (65%) and doesn't chase boom-period rates (82–85%).

## Change log

- You, over a career (GAME_DESIGN.md §8 and §16): added the table above. No existing target changed.

- The company you're dealt matters less (GAME_DESIGN.md §16): no target changed. The full report and the starting-company check were both run after this pass. **71 of the report's 75
  checks pass.** Four miss, all narrowly: yearly volatility (15.8%, target 18 to 30%; it was 16.7%), careful play's people plan against never granting stock (wins 49.0%, target 50%), the
  unit-by-unit review against "invest, then harvest the last two years" (47.0%, target 50%; it was 51.0%), and the rivals' own return (a hair over 10.0%, target at most 10%).
  No fixed people plan, posture, capital plan, hiring rule or opening R&D answer dominates. The quick balance had flagged a people plan that dominates and buying on the execs' read (−0.9);
  over 300 games neither holds (0 dominate, and +0.0). Close to the line: quarterly swings (8.2%, target 8%), the miss-and-cut move (−2.6%, target −2.5%) and unit reviews.

- Autopilot loses less (GAME_DESIGN.md §16): no target changed. The COO keeps one slot open instead of two, and a weak CHRO catches pay up at 2% behind. Over 240 fresh games: strong team
  +0.5 points a year, inherited −1.4 (47% of games beat the rivals), weak −6.4, all in range. The Starting companies tables are from after this pass; the full report is from before it.
  The quick balance (40 games) put the people plan and Investor Day just out of range. Replayed over the full report's 300 games they are in: 56.3% and +0.6 points, with the unit review
  at 53.0%. Careful play is +3.1 at the median there and autopilot −0.5, close to its limit of 0. With a weak team the quick balance says −8.3 (40 games) against −6.4 over 240.

- Swings everyone shares (GAME_DESIGN.md §16): no target changed. The stock is back inside most real-world ranges in the quick balance (150 games): 8.6% a quarter,
  35% median worst fall, 15% losing tenures, 67% beats. Yearly volatility is just under, at 16.7%.
  The full report and the starting-company check were both run after this pass. **71 of the report's 75 checks pass; 19 missed before it.** Still missing: autopilot with a
  weak team (−9.3 points a year, target −7 to −3), autopilot with a strong team (−2.3, target −1.5 to +1.5), Trim dominating the opening R&D card, and yearly volatility
  (16.7%, target 18 to 30%). Passing by a hair, so likely to flip: unit-by-unit review (51.0%, target 50%), EV/EBITDA (10.07x, target 10x), the miss-and-cut move (−2.7%, target
  −2.5%), careful play beating the rivals (61.6%, target 60%) and the rivals' own return (9.9%, target at most 10%).

- Decisions over luck (GAME_DESIGN.md §16): careful play's fired target is now 10%, and the starting companies have targets for the correlation and for 95+
  confidence. **No other target changed, and 19 checks in the full report now miss (5 before).** Alex asked for less luck, so the stock is far calmer than the real-world
  ranges: 7% volatility a year against 18 to 30%, a 10% worst fall in ten years against 30 to 55%, almost no losing tenures, and 85% of quarters beat the guide.
  With less noise, small steady advantages win more often, so buybacks for the next CEO (83% of games) and selling Consumer in year 2 at the standard company now win too reliably. Weak teams
  gain about a point a year from ventures, and autopilot is 1 to 2 points a year too weak whatever the team. Four unit tests that held the old
  ranges (the miss-and-cut move, the beat rate, the buyback win share and the rivals' return) now hold what the game does, with the gap to the target noted in each. The unit test for a dominant posture pattern now checks a suspect again over 80 new games:
  40 games flagged "invest, then harvest the last two years", which wins only 48% against the unit-by-unit review over 300.

- Safer careful play (GAME_DESIGN.md §16): the starting-company targets now ask for careful play to be fired less than autopilot, about 15% on the big-debt
  story, and at least 5% on every story. The careful test player changed too: above 2x debt it repays instead of buying back stock, asks for an easier profit
  goal when the board is uneasy, and under a warning or probation starts no programs and leans its choices toward the number the board watches. Rates from
  before this aren't like for like: the old careful player is fired 11.8% of the time under the new rules, the new one 9.5% (same 800 companies).

- Leaders like players (GAME_DESIGN.md §9.4): four hiring strategies that build a team over the years, and three checks: developing people pays, and neither
  always hiring stars nor always promoting clearly beats a mix. The ± 0.3 points allow for luck. No existing target changed.
- Ventures with a weak team (GAME_DESIGN.md §5.3): the design now says they roughly break even when the trials are timed well, with one new
  check for it. "Timed well" picks, for each trial, the way worth most on the odds and values the screen shows. Nothing in the game changed,
  and the check with trials as planned stays (≤ 0). Over 300 games, mean edge against no ventures in points a year (± standard error):
  timed well +0.2 ± 0.3, as planned −0.4 ± 0.3. Over 40 games the error is about 0.8, so the quick run plays 200 games for both
  weak-team checks (error about 0.35).
- When to test a venture (GAME_DESIGN.md §5.3): one new check, that no way of timing the trial dominates. No existing target or number changed.
  Always one way against as planned, ventures all tenure from the first quarter, 200 games each, mean edge in points a year (± standard error):
  strong team, early +1.0 ± 0.3 and late −1.6 ± 0.3; weak team, early −1.0 ± 0.3 and late +0.6 ± 0.3. With a single venture the differences
  are mostly within the noise. A weak team that times its trials well gains about 0.8, so ventures may no longer lose for it: the weak-team
  check above only plays them as planned.

- The board, yearly guidance and analysts (GAME_DESIGN.md §4, §10): added the three fired rates and the guidance-rule check. The checks on call
  styles and on guiding every quarter are gone with the guidance screen. Credibility counts for less in the P/E, and growth, margin and returns
  against the rivals for more, so the rivals' own improvement (`RIVAL_PROGRESS`) was set again.

- M6 (GAME_DESIGN.md §5.3): added two checks for new ventures under Strategy depth. No existing target or number changed. Over 40 games:
  +2.0 points a year with a strong team, −1.3 with a weak one. Over 60 games with the inherited team: +0.7 when started from the first
  quarter, −0.4 when started from Year 3.
- M7 (GAME_DESIGN.md §7): added "M&A and spin-offs" (the numbers were only in the research file until now) and three checks
  under Strategy depth. No existing target changed. The "acquisition target" card left the deck.
  Open: guiding on the CFO's read against always conservative measured 59.3% over 300 games, just under its 60% target
  (63.3% before). The sampling error is about 3 points, so it may be luck; watch it at the next balance work.

- Feel pass before M6 (GAME_DESIGN.md §16): no target changed. A miss costs only the part the rivals didn't share, and low credibility comes
  back faster (`credibilityMissFloor`, `credibilityLowStart`, `credibilityLowBoost`), so a miss costs a little more (`credibilityMissRate`)
  and rivals improve more slowly (`RIVAL_PROGRESS`). New bot check in tests/feel-pass.test.ts, outside the balance report: the biggest bar
  the stock headline names is the market or economy in under 35% of quarters.

- Balance pass (GAME_DESIGN.md §16): no target changed, two players did. Deliberate play picks programs by the payoff the list now shows
  first, not from a fixed order. "No programs" now runs none: before, the COO went on starting some, so the check compared your programs with
  the COO's.

- Unit review pass 2 (GAME_DESIGN.md §16): no target changed. The unit-by-unit player follows the game's new advice: a weak-margin
  declining unit is fixed for two years, then harvested, and Harvest there keeps the margin the fix won.

- Heavy buybacks pass (GAME_DESIGN.md §16): no target changed. The Street prices in new debt slowly (`leverageNotice`) except past 3.5x
  (`leverageAlarm`), debt past 1.75x slows growth in calm years (`debtDrag`), and buybacks stop at 2.4x.

- Quieter luck pass (GAME_DESIGN.md §16): no target changed. The company-specific luck in the stock went from 2.8% to 2.2% a quarter
  (`idioVol`), which brings quarters with a move over 10% under 30%.

- Capital allocation, build 2 of 5 (GAME_DESIGN.md §16): added the capital table; the workforce rules lost their headcount parts. No existing target
  changed. Program payoffs are about 5% smaller at slightly lower cost, and rivals improve a little faster (`RIVAL_PROGRESS`), to bring careful play back
  to +2 to +4 points a year.

- Situation cards pass (GAME_DESIGN.md §16): no target changed. Situations hide part of each option's outcome from every exec
  (`TUNE.unknown`), sized to what is at stake on the card.

- Unit review pass (GAME_DESIGN.md §16): no target changed. The edges of deliberate play and autopilot (every team) are now measured
  over 1,000 games instead of 300. Invest and Harvest depend on a unit's stage, programs pay about 10% less, and rivals improve
  faster (`RIVAL_PROGRESS`).

- Guidance that says something (GAME_DESIGN.md §10): the target for guiding on the CFO's read went from 50% to 60%. A raise
  you deliver or a warning that comes true wins 30% of the credibility left to win; a false alarm costs 25% of what you have.

- Strategy depth (GAME_DESIGN.md §3a, §7.3, §10): added the checks above. No existing target changed. To hold careful play
  at +2 to +4 pts/yr, programs got about a third smaller, in cost and payoff alike, and vary more around plan; and the
  rivals improve a little faster (`RIVAL_PROGRESS`).

- Core pass before M5 (GAME_DESIGN.md §16): added the guidance-read and programs checks. No existing target changed.
  Programs' margin and SG&A gains last; credibility moves less on one miss (1.7 per unit, at most 0.2), pays more for a
  close beat and little for a lowball, and is discounted from 75 down; guides below the analysts' model are followed 70%
  of the way; the guide's pop and the growth multiple are slightly smaller; the economy moves demand 10% more; equity
  keeps at least 20% of enterprise value; rivals improve a little faster (`RIVAL_PROGRESS`).

- Choices → EPS → stock (GAME_DESIGN.md §3b): added "What drives the stock". No existing target changed. Tuned to meet it:
  quieter, faster-fading sentiment; steadier multiples over the cycle; a slower growth view that doesn't chase the latest
  quarter; larger demand swings in recession and recovery; smaller unit demand noise. To keep decisions paying off with a
  steadier P/E, pricing excellence, lean, product push and digital pay more, R&D adds slightly more growth, and rivals
  barely improve on their own (`RIVAL_PROGRESS`).

- Playtest fix pass before M5 (GAME_DESIGN.md §16): added the world and guidance table (macro cycle, Fed moves,
  rivals' TSR, no gain from always guiding conservatively).

- Business units: added the posture table. The test company now has three units.

- M4 (executive team): added the Executive team table (autopilot by team strength, no dominant hiring strategy,
  an upgrade pays in most but not all games). Autopilot's own check is unchanged (it runs the inherited team).

- M3 (workforce): added the Workforce table (SBC, dilution, attrition, morale, no dominant workforce rule).

- Playtest fixes (GAME_DESIGN.md §16): added the Quick Play player checks (deliberate play vs the rivals,
  autopilot and random play, fixed positions and simple rules, call styles, the opening R&D card).
- M2 (earnings call): the four earnings-reaction targets moved from "Later milestones" into a
  checked table, with the earnings-day move and guidance-weight measures defined. Beat rate aim ~76%.
- Rewritten to cite research/gemini-benchmarks.md.
  - TSR median: 6–10% → 7–10%.
  - Median max drawdown: 30–45% → 30–55%.
  - Added: EV/EBITDA sanity check, buyback legacy target, M2 earnings-reaction targets.
- First draft (M0 tuning pass): targets taken from the tuning request plus rough large-cap industrial
  ranges. None were sourced.
