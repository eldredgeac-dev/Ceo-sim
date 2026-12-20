# Working title: **The Street**: a CEO / CFO career simulator

*Design doc v0.2, Dec 20, 2026. Built with Claude Code. Phone-first, also playable in a desktop browser.*

---

## 1. Pitch

You build a career as a CEO. At each company you run things quarter by quarter: grow business units, staff divisions, keep employees, hire the C-suite, allocate capital, buy and sell businesses, and manage Wall Street. Each tenure is scored on **total shareholder return (TSR) vs. peers**. Your reputation and skills carry over, so you can stay, jump to a competitor or take over a different company in a new sector.

## 2. Design pillars

1. **Quick by default, deep on demand.** A quarter takes about 1–2 minutes and asks for at most 3–5 decisions. Every system has a sensible default run by your executive, and you step in only where you want to.
2. **Every decision is a trade-off.** Good decisions never feel free: beat now vs. invest for later, buyback vs. M&A, retention grants vs. dilution, cost cuts vs. morale.
3. **Cause and effect are always explained.** After every quarter, "What moved the stock" and short exec memos say why things happened. This prevents a pile of numbers with no story.
4. **Complexity unlocks with scale.** A small company has few systems turned on. More appear as you grow (see §3).
5. **Readable on a phone.** Lesson from the WWI playtest: big cards, one decision per screen, no fiddly controls.

## 3. Complexity budget (the most important section)

The risk is building something too deep to actually play. These rules prevent that:

| Rule | How it shows up |
|---|---|
| **Delegation** | Every system (hiring plan, comp, capex, IR) has an owner exec with an "auto" policy. A strong exec runs it well, a weak one runs it badly. Overriding is optional. |
| **Cadence** | Quarterly: decision cards, earnings call. **Annual:** headcount plan by division, raise/bonus/equity pool, BU strategy review, board review. Most heavy planning happens 1 out of 4 turns. |
| **Abstraction** | No individual employees: divisions are headcount + morale + quality. Individuals exist only in the C-suite. |
| **Card cap** | No more than 5 decision cards per quarter, chosen from events and exec requests. Everything else is "Ops Room" (optional). |
| **Progressive unlock** | Startup/small cap: 1–2 BUs, no bonds, no activists. Mid cap: bond market, tuck-in M&A, credit rating. Large cap: activists, big M&A, spin-offs, the full analyst roster. |
| **Kill test** | If playtesting shows a system rarely changes decisions, it gets merged or cut. |

**Target play feel:** a quarter in under 2 minutes on autopilot, or 5+ minutes if you go deep. A 10-year tenure takes about 60–90 minutes across several sessions.

## 4. Career mode

- **Your CEO profile carries across companies:** skill tree (§8), reputation (Street, Board, Employees) and a résumé of tenures with TSR percentile.
- **Offers** arrive based on reputation: a competitor's top job, a turnaround elsewhere, a bigger company in another sector, a startup founder role or a private-equity-backed company.
- **Leaving mid-tenure** is allowed. Your tenure is scored at the exit point, with a reputation hit if it looks like you bailed. A stock drop on news of your exit raises your Street reputation.
- **Getting fired** is not game over in career mode: your reputation drops and offers get worse. A scandal (§11) can end the career.
- **Contracts:** pay package, equity, severance. You can accept, negotiate or decline.
- **Career score:** a lifetime value-creation total plus a "Hall of Fame" checklist (e.g., a successful turnaround, an IPO, a 10x run).

Single-tenure "Quick Play" stays available for a 20-quarter run.

## 5. Company structure: business units

Each company has **2–4 business units (BUs)** at the start, e.g., a 3M-style conglomerate has Safety & Industrial / Transportation & Electronics / Consumer.

Each BU has: revenue, growth, gross margin, capital intensity, market share, product pipeline and a **lifecycle stage** (emerging → growth → mature → declining).

Each year in the **BU strategy review** you set each BU's posture:

- **Invest:** extra R&D/marketing/capex, which hurts margin now and helps growth later.
- **Maintain**
- **Harvest:** cut investment and maximize cash.
- **Exit:** sell or spin off (§7).

**R&D → new BUs:** R&D programs are bets with a hit probability (helped by CTO quality, R&D headcount and skill). A successful program graduates into a new **emerging BU** with its own growth curve. Failed programs are written off. The Street rewards a visible pipeline, depending on credibility.

## 6. Workforce, morale and retention

### 6.1 Divisions
| Division | Drives |
|---|---|
| Sales | Revenue growth, market share |
| Customer support / success | Retention/churn, pricing power, brand |
| R&D / engineering | Program hit rate, new BUs, product quality |
| Manufacturing / operations | Capacity, gross margin, quality incidents |
| IT | Productivity multiplier, cyber-incident risk |
| Marketing | Demand, brand (big lever in staples) |
| G&A (finance, HR, legal) | Control quality, scrutiny risk, recruiting efficiency |

Each division has **headcount, morale, and talent quality**. Under- or over-staffing has diminishing returns. IT and G&A are classic "cut them and pay later" traps.

### 6.2 Morale and retention
- **Company morale** (0–100) plus division modifiers. Drivers: comp vs. market, layoffs, wins and stock performance, culture investments, CEO leadership skill, exec drama.
- **Attrition** rises when morale or comp is low. Losing people drops talent quality, and replacements cost recruiting time and money.
- Morale feeds into productivity, recruiting cost and the odds that execs get poached.

### 6.3 Comp and equity (annual)
- Set **raise %, bonus pool and equity pool**.
- **Equity grants** help retention and recruiting a lot, especially in tech. They also create **stock-based compensation expense and share dilution**.
- You can offset dilution with buybacks, which costs cash. The Street watches "net dilution," and tech investors tolerate more of it than staples investors.
- **Underwater options:** when the stock falls, existing grants lose retention power, and you may need a refresh grant (more dilution) or you lose people.

This is a strong built-in tension loop: stock falls → grants underwater → attrition → execution slips → stock falls.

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

### 7.4 Divestitures
For any BU or part of a BU:
- **Sell** to a buyer (cash, can pay down debt or fund buybacks; tax hit on the gain)
- **Spin off** to shareholders (no cash, can unlock a "conglomerate discount")
- **Carve-out IPO** (sell a slice and keep control)

Stranded costs remain after a divestiture unless you cut G&A to match.

## 8. CEO skills (carry across your career)

You earn skill points from strong quarters, milestones and board reviews.

| Branch | Example unlocks |
|---|---|
| **Operations** | Margin programs cost less, supply chain shocks hit softer |
| **Investor relations** | Credibility builds faster, more answer options on calls, misses punished less |
| **Growth / R&D** | Higher program hit rates, cheaper market entry, faster BU graduation |
| **Leadership & culture** | Higher baseline morale, cheaper recruiting for execs and workers, less attrition after layoffs, "rally the troops" ability |
| **Dealmaking** | Better diligence reads, lower integration risk, better divestiture prices |

## 9. Executive team

Slots: CFO, COO, CTO/CPO, CMO, CHRO, General Counsel, plus BU presidents as you grow.

- **Ratings:** competence, leadership, integrity, Street credibility. Salary and equity asks.
- **Traits:** *Cost Cutter, Empire Builder, Street Darling, Visionary, Risk Averse, Poachable, Loyal*
- **Agendas and drama:** execs lobby, clash and can be poached. Departures move the stock, especially the CFO's.
- Each exec runs their area's **auto policy** (§3). Better execs mean you can stay hands-off.
- The **CHRO** affects morale, recruiting and comp efficiency.

## 10. The Street

- **Consensus and guidance:** 5–8 named analysts. Consensus anchors on your guidance, adjusted for your credibility. Sandbagging makes beats easier but lowers your valuation multiple over time.
- **Earnings call:** set guidance and tone, then answer 2–3 analyst questions.
- **Macro cycle and rates:** a hidden expansion → late → recession → recovery cycle. Rates drive borrowing costs, multiples and bank interest income.
- **Capital structure:** credit rating, bond maturities, buybacks, dividends.
- **Activists:** appear when the stock lags and cash sits idle. They push for spin-offs, buybacks or board seats. Proxy fights are a mini-game.
- **Inbound takeover bids:** accept, reject or find a white knight.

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
- `/engine`: pure TypeScript, deterministic with a seeded RNG, no UI dependencies.
- `/data`: sectors, companies, BUs, execs, analysts and events as config files.
- **Automated checks:** accounting-identity unit tests (balance sheet balances, cash flow ties), bot balance runs with summary stats, and Playwright tests at phone viewport (390×844).

## 15. Milestones

| # | Milestone | Outcome |
|---|---|---|
| **M0** | Headless engine prototype + bot harness | One company, 2 BUs, 3 statements, consensus/stock model, 4 bot strategies, balance report |
| M1 | Playable loop on the phone | Decision cards, earnings reveal, "What moved the stock" |
| M2 | Earnings call + guidance credibility | |
| M3 | Workforce: divisions, morale, attrition, comp, equity/dilution | Annual planning screen |
| M4 | Exec team + delegation/auto policies | |
| M5 | Capital structure + macro | Bonds, ratings, buybacks, dividends |
| M6 | BUs, R&D → new BU, divestitures | |
| M7 | M&A (3 tiers, financing mix, integration, goodwill) | |
| M8 | Tech, staples and bank sectors | |
| M9 | Activists, takeovers, gray zone | |
| M10 | Career mode (offers, persistent skills, résumé) + Founder mode | |
| M11 | Balance pass + polish | |

**Rule:** after M1 and every 2 milestones after that, do a real playtest on the phone. If it's not fun yet, fix the core before adding systems.

## 16. Open questions
- Working title: *The Street*, *Beat & Raise* or *Consensus*?
- Should rival companies react to you (price wars, poaching, competing bids)?
- Historical scenario starts (e.g., CEO in 2007)?
