# Balance benchmarks

Target ranges the bot balance run is checked against. `bots/benchmarks.ts` mirrors this table and the
balance report marks each metric pass/fail. **Edit both together.**

> Provenance: drafted during the first M0 tuning pass from the targets in the tuning request
> (20–30% of quarters moving >10%, 10th-percentile 10-year TSR near −2%, fast levers visible in
> 1–2 quarters) and rough large-cap industrial ranges. They are calibration targets for a game,
> not sourced market statistics: replace any number with a better one.

## Stock behavior (all strategies pooled, 10-year tenures)

| Metric | Target | Why |
|---|---|---|
| Quarterly total-return s.d. | 8–12% | Large-cap industrial |
| Annualized volatility | 18–30% | Large-cap industrial |
| Share of quarters with a move > 10% | 20–30% | Tuning request |
| Worst single quarter | no worse than −45% | Extreme moves capped |
| Best single quarter | no better than +50% | Extreme moves capped |
| Median max drawdown over 10 years | 30–45% | One recession per decade, roughly |
| 10-year annualized TSR, p10 | −4% to 0% (aim −2%) | Tuning request: rare disasters must exist |
| 10-year annualized TSR, median | 6–10% | Long-run equity returns |
| 10-year annualized TSR, p90 | 13–18% | Long-run equity returns |
| Share of 10-year tenures with negative TSR | 10–25% | Follows from p10 |
| EPS beat rate | 65–80% | Guidance is sandbagged slightly |

## Events

| Metric | Target |
|---|---|
| Tenures with at least one major adverse event (litigation, recall, failed program) | 30–50% |

## Decision lag (mean paired effect vs Passive in the same worlds)

| Metric | Target |
|---|---|
| Fast levers (pricing, sales hiring): revenue effect > 1% | within 2 quarters |
| R&D: revenue effect > 1% | 4–8 quarters (slow on purpose) |
| R&D leading indicator (pipeline value or bookings) > 1% | within 2 quarters |

## Balance

| Metric | Target |
|---|---|
| Dominant strategy (best mean, median and p10, wins >= 60% vs all) | none |
| Head-to-head win rate, every pair of the 4 strategies | 25–75% |
| Buyback-heavy: share of tenures with net debt/EBITDA > 3.5x in any recession quarter | <= 10% |
