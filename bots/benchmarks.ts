/**
 * Mirrors BENCHMARKS.md. Edit both together.
 * `source` names the section of research/gemini-benchmarks.md behind the range, or says why there is none.
 */
export interface Benchmark {
  id: string;
  label: string;
  min?: number;
  max?: number;
  /** How to print values and bounds. */
  unit: 'pct' | 'quarters' | 'x' | 'pts' | 'count' | 'score';
  source: string;
}

export const BENCHMARKS: Benchmark[] = [
  { id: 'quarterlySd', label: 'Quarterly total-return s.d.', min: 0.08, max: 0.12, unit: 'pct', source: 'Unsourced: follows from annual vol' },
  { id: 'annualVol', label: 'Annualized volatility', min: 0.18, max: 0.3, unit: 'pct', source: 'Unsourced, provisional (§8 has sector indices only)' },
  { id: 'bigMoves', label: 'Quarters with a move > 10%', min: 0.2, max: 0.3, unit: 'pct', source: 'Unsourced: design target' },
  { id: 'worstQuarter', label: 'Worst single quarter', min: -0.45, unit: 'pct', source: 'Unsourced: design cap' },
  { id: 'bestQuarter', label: 'Best single quarter', max: 0.5, unit: 'pct', source: 'Unsourced: design cap' },
  { id: 'medianDrawdown', label: 'Median max drawdown (10 yrs)', min: 0.3, max: 0.55, unit: 'pct', source: '§8, §13 (decision: 85% all-stock figure excluded)' },
  { id: 'tsrP10', label: '10-yr annualized TSR, p10', min: -0.04, max: 0.0, unit: 'pct', source: 'Unsourced, provisional (§8 data gap)' },
  { id: 'tsrP50', label: '10-yr annualized TSR, median', min: 0.07, max: 0.1, unit: 'pct', source: '§8 (decision: below 12.5% sector index)' },
  { id: 'tsrP90', label: '10-yr annualized TSR, p90', min: 0.13, max: 0.18, unit: 'pct', source: 'Unsourced (§8 data gap)' },
  { id: 'negativeShare', label: 'Tenures with negative TSR', min: 0.1, max: 0.25, unit: 'pct', source: 'Unsourced: follows from p10' },
  { id: 'beatRate', label: 'EPS beat rate', min: 0.65, max: 0.8, unit: 'pct', source: '§7 (aim ~76%)' },
  { id: 'beatMove', label: 'Earnings-day move on an EPS beat', min: 0.0025, max: 0.0075, unit: 'pct', source: 'Half of §7: +0.9% to +1.0%' },
  { id: 'beatRaiseMove', label: 'Earnings-day move on a beat + guidance raise', min: 0.015, max: 0.025, unit: 'pct', source: 'Half of §7: +4.2%' },
  { id: 'missCutMove', label: 'Earnings-day move on a miss + guidance cut', min: -0.05, max: -0.025, unit: 'pct', source: 'Half of §7 and cross-sector defaults' },
  { id: 'guidanceWeight', label: 'Weight of the guide change vs the EPS surprise (OLS)', min: 2, max: 3, unit: 'x', source: '§7: 2–3x' },
  { id: 'epsVarShare', label: 'Fundamentals: EPS change, share of 4-quarter stock variance (four strategies)', min: 0.6, unit: 'pct', source: 'Unsourced: playtest target' },
  { id: 'sentimentVarShare', label: 'Sentiment and luck, share of 4-quarter stock variance (four strategies)', max: 0.3, unit: 'pct', source: 'Unsourced: playtest target' },
  { id: 'playEpsVarShare', label: 'Fundamentals: EPS change, share of 4-quarter stock variance (deliberate Quick Play)', min: 0.6, unit: 'pct', source: 'Unsourced: playtest target' },
  { id: 'playSentimentVarShare', label: 'Sentiment and luck, share of 4-quarter stock variance (deliberate Quick Play)', max: 0.3, unit: 'pct', source: 'Unsourced: playtest target' },
  { id: 'evMultiple', label: 'EV/EBITDA, median quarter (sanity check)', min: 10, max: 15, unit: 'x', source: '§5 summary table, industrials' },
  { id: 'eventShare', label: 'Tenures with >= 1 major adverse event', min: 0.3, max: 0.5, unit: 'pct', source: 'Unsourced (§14 covers restatements only)' },
  { id: 'fastLag', label: 'Fast levers: quarters to a >1% revenue effect (slowest probe)', max: 2, unit: 'quarters', source: 'Unsourced: design target' },
  { id: 'rdRevenueLag', label: 'R&D: quarters to a >1% revenue effect', min: 4, max: 8, unit: 'quarters', source: 'Unsourced: design target' },
  { id: 'rdLeadLag', label: 'R&D: quarters to a >1% move in a leading indicator', max: 2, unit: 'quarters', source: 'Unsourced: design target' },
  { id: 'h2hMin', label: 'Head-to-head win rate, lowest pair', min: 0.25, unit: 'pct', source: 'Unsourced: balance target' },
  { id: 'h2hMax', label: 'Head-to-head win rate, highest pair', max: 0.75, unit: 'pct', source: 'Unsourced: balance target' },
  { id: 'buybackRecessionLeverage', label: 'Buyback-heavy: tenures >3.5x ND/EBITDA in a recession', max: 0.1, unit: 'pct', source: '§4 (3.5x = top of industrial range)' },
  { id: 'buybackLegacyWin', label: 'Buyback-heavy legacy TSR beats Passive (exit at yr 10)', min: 0.45, max: 0.6, unit: 'pct', source: 'Unsourced: balance target' },
  // The world of a tenure (macro cycle and the peer group), and the guidance check.
  { id: 'slowdownShare', label: '5-year tenures with a slowdown or a recession', min: 0.6, unit: 'pct', source: 'Unsourced: playtest target (most tenures)' },
  { id: 'fedBothWays', label: '5-year tenures where the Fed both raises and cuts', min: 0.6, unit: 'pct', source: 'Unsourced: playtest target (most tenures)' },
  { id: 'rivalTsr', label: 'Rivals: median 5-year annualized TSR', min: 0.07, max: 0.1, unit: 'pct', source: '§8, as the 10-yr median (playtest target)' },
  // Quick Play (game layer): 5-year tenures against the three rivals, played by bots/players.ts.
  { id: 'deliberateEdge', label: 'Deliberate play: median TSR edge over the rivals', min: 0.02, max: 0.04, unit: 'pts', source: 'Unsourced: playtest target (GAME_DESIGN.md §16)' },
  { id: 'deliberateWin', label: 'Deliberate play: games that beat the rivals', min: 0.6, max: 0.7, unit: 'pct', source: 'Unsourced: playtest target, aim ~65%' },
  { id: 'autopilotEdge', label: 'Autopilot: median TSR edge over the rivals', max: 0, unit: 'pts', source: 'Unsourced: autopilot should lose' },
  { id: 'autopilotWin', label: 'Autopilot: games that beat the rivals', max: 0.5, unit: 'pct', source: 'Unsourced: autopilot should lose' },
  { id: 'randomEdge', label: 'Random play: median TSR edge over the rivals', max: 0, unit: 'pts', source: 'Unsourced: random play should lose' },
  { id: 'randomWin', label: 'Random play: games that beat the rivals', max: 0.5, unit: 'pct', source: 'Unsourced: random play should lose' },
  { id: 'ruleH2hMin', label: 'Deliberate play beats every fixed position and simple rule (lowest same-seed win rate)', min: 0.6, unit: 'pct', source: 'Unsourced: playtest finding (§16)' },
  { id: 'guideRuleGap', label: 'Always guiding the year one way: largest change in mean TSR edge', max: 0.01, unit: 'pts', source: 'Unsourced: Alex, Dec 2026 (guidance barely moves the stock)' },
  // The board: who gets fired within one four-year contract.
  { id: 'firedCareful', label: 'Careful play: fired within a contract', max: 0.1, unit: 'pct', source: 'Unsourced: Alex, Dec 2026 (10% or less)' },
  { id: 'firedAutopilot', label: 'Autopilot: fired within a contract', min: 0.1, max: 0.35, unit: 'pct', source: 'Unsourced: Alex, Dec 2026 (sometimes)' },
  { id: 'firedPoor', label: 'Poor play (random, last option, random with a weak team): fired within a contract', min: 0.5, unit: 'pct', source: 'Unsourced: Alex, Dec 2026 (usually)' },
  { id: 'programsWin', label: 'Deliberate play beats the same play with no strategic programs, the COO’s included (same seeds)', min: 0.6, unit: 'pct', source: 'Unsourced: core pass target (programs pay)' },
  { id: 'rotateWin', label: 'A different program each time beats rerunning the same one (same seeds)', min: 0.55, unit: 'pct', source: 'Unsourced: design target (§3a, freshness)' },
  { id: 'steadyDealsEdge', label: 'About one deal a year against none: mean TSR edge gained', min: -0.005, unit: 'pts', source: 'Unsourced: design target (§7.3, fine at normal capacity)' },
  { id: 'stackDealsWin', label: 'Stacking deals beats about one a year (same seeds)', max: 0.4, unit: 'pct', source: 'Unsourced: design target (§7.3, usually hurts)' },
  { id: 'stackDealsEdge', label: 'Stacking deals against none: mean TSR edge gained', max: 0, unit: 'pts', source: 'Unsourced: design target (§7.3, usually hurts)' },
  { id: 'readDealsEdge', label: 'Buying companies on the execs’ read against never: mean TSR edge gained', min: -0.003, unit: 'pts', source: 'Unsourced: design target (§7, a good read should not lose)' },
  { id: 'allDealsWin', label: 'Buying every company beats never buying (same seeds)', max: 0.35, unit: 'pct', source: '§10: 70–90% of acquirers end up worse off' },
  { id: 'exitDominant', label: 'Leaving a unit: ways that dominate (keep, sell, spin off, list part)', max: 0, unit: 'count', source: 'Unsourced: design target (§7.4)' },
  { id: 'trialDominant', label: 'Timing a venture’s trial: ways that dominate (early, as planned, a quarter late)', max: 0, unit: 'count', source: 'Unsourced: design target (§5.3)' },
  { id: 'venturesStrongEdge', label: 'New ventures with a strong team, against none: mean TSR edge gained', min: 0.005, unit: 'pts', source: 'Unsourced: design target (§5.3, worth it with a strong CTO)' },
  { id: 'venturesWeakEdge', label: 'New ventures with a weak team, against none: mean TSR edge gained', max: 0, unit: 'pts', source: 'Unsourced: design target (§5.3, a loser with a weak CTO when trials go as planned)' },
  { id: 'venturesWeakTimedEdge', label: 'New ventures with a weak team that times its trials well, against none: mean TSR edge gained', min: -0.01, max: 0.01, unit: 'pts', source: 'Unsourced: design target (§5.3, roughly breaks even)' },
  { id: 'dayStretchEdge', label: 'Investor Day: realistic targets over always stretch, mean TSR edge gained', min: 0, unit: 'pts', source: 'Unsourced: design target (§10)' },
  { id: 'dayConservativeEdge', label: 'Investor Day: realistic targets over always conservative, mean TSR edge gained', min: 0, unit: 'pts', source: 'Unsourced: design target (§10)' },
  { id: 'dayDominant', label: 'Investor Day: fixed rules that dominate (always stretch, always conservative)', max: 0, unit: 'count', source: 'Unsourced: design target (§10)' },
  { id: 'openingDominant', label: 'Opening R&D card: answers that dominate', max: 0, unit: 'count', source: 'Unsourced: design target (§16)' },
  // Workforce (M3): the careful plan's people numbers, and no fixed workforce rule dominating.
  { id: 'sbcPct', label: 'Deliberate play: stock-based comp, % of revenue', min: 0.005, max: 0.015, unit: 'pct', source: '§3: Damodaran machinery 0.92%, chemicals 0.47–0.68%, electrical 1.36%' },
  { id: 'dilution', label: 'Deliberate play: gross dilution a year', min: 0.005, max: 0.012, unit: 'pct', source: '§3: accounting-reconciled ~0.5–1.2% (midpoint +0.8%)' },
  { id: 'attrition', label: 'Deliberate play: voluntary attrition a year', min: 0.08, max: 0.16, unit: 'pct', source: '§2: Mercer all-US avg 12.3%, BLS manufacturing quits ~17%' },
  { id: 'morale', label: 'Deliberate play: average morale (0–100)', min: 55, max: 75, unit: 'score', source: 'Unsourced: design target (65 = an ordinary company)' },
  { id: 'workforceDominant', label: 'Workforce plans: fixed rules that dominate (max equity, cut, pay top, ...)', max: 0, unit: 'count', source: 'Unsourced: design target (M3)' },
  // Capital (build 2): no fixed way of using the cash dominates, and buying the stock back cheap beats buying it dear.
  { id: 'capitalDominant', label: 'Capital plans: fixed rules that dominate (always buy back, never borrow, max leverage, ...)', max: 0, unit: 'count', source: 'Unsourced: design target (§10)' },
  { id: 'timingEdge', label: 'Buybacks timed when the stock is cheap vs dear: mean TSR edge gained', min: 0, unit: 'pts', source: 'Unsourced: design target (§10)' },
  // Executive team (M4): autopilot is only as good as the team; no hiring rule dominates; upgrades usually pay.
  { id: 'autopilotStrongEdge', label: 'Autopilot with a strong team: mean TSR edge over the rivals', min: -0.015, max: 0.015, unit: 'pts', source: 'Unsourced: design target (M4, near even)' },
  { id: 'autopilotWeakEdge', label: 'Autopilot with a weak team: mean TSR edge over the rivals', min: -0.07, max: -0.03, unit: 'pts', source: 'Unsourced: design target (M4, near −5 pts/yr)' },
  { id: 'hiringDominant', label: 'Hiring strategies that dominate (most expensive, cheapest, Street cred, ...)', max: 0, unit: 'count', source: 'Unsourced: design target (M4)' },
  { id: 'developEdge', label: 'Coaching, promoting and hiring as needed, against leaving the team alone: mean TSR edge gained', min: 0.003, unit: 'pts', source: 'Unsourced: Alex, Dec 2026 (developing people should pay)' },
  { id: 'starsOverDevelop', label: 'Always hiring stars, against developing and hiring: mean TSR edge gained', max: 0.003, unit: 'pts', source: 'Unsourced: Alex, Dec 2026 (always hiring stars shouldn’t dominate)' },
  { id: 'promoteOverDevelop', label: 'Always promoting, against developing and hiring: mean TSR edge gained', max: 0.003, unit: 'pts', source: 'Unsourced: Alex, Dec 2026 (always promoting shouldn’t dominate)' },
  { id: 'upgradeWin', label: 'Upgrading the weak seats beats keeping the team (same seeds)', min: 0.55, max: 0.85, unit: 'pct', source: 'Unsourced: design target (M4, most but not all games)' },
  { id: 'workforceH2hMin', label: 'Deliberate plan vs each fixed workforce rule (lowest same-seed win rate)', min: 0.5, unit: 'pct', source: 'Unsourced: design target (M3)' },
  // Business-unit postures: no fixed pattern dominates, and reading each unit pays.
  { id: 'postureDominant', label: 'Unit postures: fixed patterns that dominate (always Invest, always Harvest, ...)', max: 0, unit: 'count', source: 'Unsourced: design target (§5)' },
  { id: 'postureH2hMin', label: 'Unit-by-unit review vs each fixed posture pattern (lowest same-seed win rate)', min: 0.5, unit: 'pct', source: 'Unsourced: design target (§5)' },
];

/** Targets for later milestones: listed in the report, not checked yet. */
export interface FutureTarget {
  milestone: string;
  label: string;
  target: string;
  source: string;
}

export const FUTURE_TARGETS: FutureTarget[] = [];

export function fmtBench(v: number, unit: Benchmark['unit']): string {
  if (!Number.isFinite(v)) return 'never';
  if (unit === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (unit === 'quarters') return `Q${v}`;
  if (unit === 'pts') return `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)} pts/yr`;
  if (unit === 'count') return `${v}`;
  if (unit === 'score') return v.toFixed(0);
  return `${v.toFixed(2)}x`;
}

export function rangeText(b: Benchmark): string {
  if (b.min !== undefined && b.max !== undefined) return `${fmtBench(b.min, b.unit)} to ${fmtBench(b.max, b.unit)}`;
  if (b.min !== undefined) return `>= ${fmtBench(b.min, b.unit)}`;
  return `<= ${fmtBench(b.max!, b.unit)}`;
}

export function passes(b: Benchmark, v: number): boolean {
  if (!Number.isFinite(v)) return false;
  return (b.min === undefined || v >= b.min) && (b.max === undefined || v <= b.max);
}
