# Ceo-sim: *The Street*

CEO/CFO career simulator. See [GAME_DESIGN.md](GAME_DESIGN.md) for the design.

## Status: M1 (playable quarterly loop on the phone)

A 5-year Quick Play tenure as CEO of Minnesota Coatings & Adhesives. Each quarter:

1. **Briefing:** share price, candlestick chart (1M / 6M / 1Y / tenure, 8-period average, peer line, earnings dates), the Street's EPS estimate, your guidance, credibility, the economy, and 3 decision cards.
2. **Decision:** one card per screen. Each option shows a no-surprise forecast against passing: EPS and revenue over the next 4 quarters, leverage, credit rating, likely Street reaction. Everything you don't decide runs on autopilot.
3. **Earnings call:** EPS and revenue against the Street, next quarter's guide, one analyst question. Live Q&A is M2; for now there is one neutral answer.
4. **What moved the stock:** the quarter's price move split into causes that add up exactly to the move (`engine/attribution.ts`).

The game saves after every step (IndexedDB, with a localStorage fallback) and resumes where you left off. The target screens are in [design/](design/).

```
engine/   pure TypeScript, deterministic (seeded RNG), no UI deps
  types.ts        state, statements, decisions, shocks
  accounting.ts   one quarter: BUs -> income statement -> cash flow -> balance sheet
  street.ts       guidance-anchored consensus, credibility, EV/EBITDA valuation, sentiment, move caps
  macro.ts        hidden expansion/late/recession/recovery cycle; pre-drawn shock paths
  sim.ts          createCompany, playQuarter, runGame (with an optional successor: the legacy window)
  attribution.ts  "What moved the stock": price move split by cause
game/     the playable session on top of the engine (no DOM)
  session.ts  new game, autopilot policy, close quarter, previews, save format
  cards.ts    decision cards, each mapped to an engine lever
  chart.ts    daily price path that lands on each quarter-end price
  explain.ts  earnings-call numbers, move labels and the one-line story
app/      React + TypeScript + Vite PWA (phone-first)
data/     industrial company (2 BUs) and all tuning parameters
bots/     4 strategies + 2 lever probes, batch harness, benchmarks check, balance report
tests/    unit tests: accounting identities, engine levers, attribution, game session, chart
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
npm run balance      # 1,000 ten-year games per strategy -> reports/m0-balance-report.md
```

`.github/workflows/pages.yml` deploys `dist/` to GitHub Pages on every push to main, once Pages is turned on for the repository (Settings → Pages → Source: GitHub Actions). GitHub Pages for a private repository needs a paid GitHub plan.

All bot strategies play the same seeded worlds (common random numbers), so differences in TSR come from decisions alone. Tuning knobs live in `data/industrial.ts`.
