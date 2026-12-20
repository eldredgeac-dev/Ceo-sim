# Ceo-sim: *The Street*

CEO/CFO career simulator. See [GAME_DESIGN.md](GAME_DESIGN.md) for the design.

## Status: M0 (headless engine + bot harness)

No UI yet. M0 answers the design doc's §13 questions with bots: are stock moves believable, is there a dominant strategy, and do decisions show up within a readable lag?

```
engine/   pure TypeScript, deterministic (seeded RNG), no UI deps
  types.ts       state, statements, decisions, shocks
  accounting.ts  one quarter: BUs (volume x price, sales force, R&D pipeline, events)
                 -> income statement -> cash flow -> balance sheet
  street.ts      guidance-anchored consensus, credibility, EV/EBITDA valuation, sentiment, move caps
  macro.ts       hidden expansion/late/recession/recovery cycle; pre-drawn shock paths
  sim.ts         createCompany, playQuarter (guide -> consensus -> results -> reaction),
                 runGame (optionally hands over to a successor: the CEO's legacy window)
data/     industrial company (2 BUs) and all tuning parameters
bots/     4 strategies + 2 lever probes, batch harness, benchmarks check, balance report
tests/    accounting identities (balance sheet balances, cash ties, roll-forwards), lever sanity
reports/  latest balance report
BENCHMARKS.md  target ranges the balance report is checked against (mirrored in bots/benchmarks.ts)
```

## Commands

```bash
npm install
npm test             # accounting-identity + engine tests
npm run typecheck
npm run balance      # 1,000 ten-year games per strategy -> reports/m0-balance-report.md
npm run balance -- --games 200 --seed 7 --out /tmp/report.md
```

All strategies play the same seeded worlds (common random numbers), so differences in TSR come from decisions alone. Tuning knobs live in `data/industrial.ts`.
