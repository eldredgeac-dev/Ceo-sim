/**
 * M0 balance run: every strategy plays the same N seeded worlds; writes a markdown report.
 * Each tenure is followed by a 3-year "legacy" window run by a default successor.
 * Usage: npm run balance -- [--games 1000] [--quarters 40] [--seed 1] [--out reports/m0-balance-report.md]
 * It takes hours. If it stops, run the same command again: it carries on from the last saved piece.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { industrialCompany, defaultEngineParams, defaultStreetParams } from '../data/industrial';
import { ALL_STRATEGIES, PROBES, passive, rdHeavy, variedGuides, type Strategy } from './strategies';
import {
  earningsReactions,
  dominanceVerdict,
  lagProfile,
  pairedDiff,
  pairedWinRate,
  runBatch,
  sentimentShare,
  strategyStats,
  varianceShares,
  type GameSummary,
} from './harness';
import { BENCHMARKS, FUTURE_TARGETS, fmtBench, passes, rangeText } from './benchmarks';
import { edgeRuns, playerReport, weakVentureRuns, type PlayResult, type PlayStats } from './players';
import { percentile, mean, stdev } from '../engine/metrics';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const games = Number(arg('games', '1000'));
const quarters = Number(arg('quarters', '40'));
const seedBase = Number(arg('seed', '1'));
const outPath = arg('out', 'reports/m0-balance-report.md');
const playerGames = Number(arg('players', '300'));
const LEGACY_QUARTERS = 12;
const EARLY_EXIT_QUARTERS = 12;

const common = {
  games,
  seedBase,
  config: industrialCompany,
  engine: defaultEngineParams,
  street: defaultStreetParams,
  legacyQuarters: LEGACY_QUARTERS,
  successor: passive.decide,
};

// Extra seeds for the edges over the rivals, which need more games than the same-seed comparisons. Quick runs skip them.
const edgeGames = Math.max(playerGames, Number(arg('edge-games', playerGames >= 300 ? '1000' : '0')));

// The same for the weak-team venture checks: a quick run asks for more of them than of the rest.
const weakGames = Math.max(playerGames, Number(arg('weak-games', '0')));

// The Quick Play games take hours, so they are played in small pieces, and each piece is saved as soon as it is done.
// Stop the report whenever you like: the same command carries on from there. A piece is kept under a fingerprint of the
// code that plays the games, so pieces from an older version of the game never get into a report.
type Kind = 'main' | 'edges' | 'weak';
interface Piece {
  seconds: number;
  results: [string, PlayResult[]][];
}
const PIECE: Record<Kind, number> = { main: 2, edges: 20, weak: 10 };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SAVED = join(ROOT, 'node_modules/.cache/balance');

function fingerprint(): string {
  const h = createHash('sha256');
  for (const dir of ['engine', 'data', 'game', 'bots'])
    for (const f of readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' }).sort())
      // The targets only judge the results.
      if (/\.(ts|json)$/.test(f) && f !== 'benchmarks.ts') h.update(`${dir}/${f}`).update(readFileSync(join(ROOT, dir, f)));
  return h.digest('hex').slice(0, 16);
}
const pieceFile = (code: string, kind: Kind, from: number, n: number) => join(SAVED, code, `${kind}-${from}-${n}.json`);

// A worker process plays the bots on one piece's seeds and saves the games.
if (process.argv.includes('--piece')) {
  const [kind, first, count] = arg('piece', '').split(':') as [Kind, string, string];
  const [from, n] = [Number(first), Number(count)];
  const file = pieceFile(fingerprint(), kind, from, n);
  const start = Date.now();
  const done = new Map<string, PlayResult[]>();
  const seeds = Array.from({ length: n }, (_, i) => from + i);
  if (kind === 'main') playerReport(n, from, done);
  else for (const [name, rs] of (kind === 'edges' ? edgeRuns : weakVentureRuns)(seeds)) done.set(name, rs);
  const piece: Piece = { seconds: (Date.now() - start) / 1000, results: [...done] };
  // Written whole or not at all, so a stop halfway leaves no broken piece.
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}`, JSON.stringify(piece));
  renameSync(`${file}.${process.pid}`, file);
  process.exit(0);
}

const cores = Math.max(1, availableParallelism());

/** Play what isn't saved yet, on every core, then put the pieces together in seed order (the same results as one long run). */
async function playAll(wanted: { kind: Kind; first: number; count: number }[]): Promise<{ results: Map<string, PlayResult[]>[]; seconds: number }> {
  const code = fingerprint();
  const groups = wanted.map(({ kind, first, count }) =>
    Array.from({ length: Math.ceil(Math.max(0, count) / PIECE[kind]) }, (_, i) => {
      const from = first + i * PIECE[kind];
      const n = Math.min(PIECE[kind], first + count - from);
      return { kind, from, n, file: pieceFile(code, kind, from, n) };
    }),
  );
  const pieces = groups.flat();
  const todo = pieces.filter((p) => !existsSync(p.file));
  const have = pieces.length - todo.length;
  // To stderr: the report itself goes to stdout.
  console.error(`Quick Play games: ${pieces.length} pieces, ${have ? `${have} already saved, ` : ''}${todo.length} to play. Stop any time: the same command carries on.`);
  let done = have;
  await Promise.all(
    Array.from({ length: cores }, async () => {
      for (let p = todo.shift(); p; p = todo.shift()) {
        const { kind, from, n, file } = p;
        await new Promise<void>((ok, fail) => {
          const child = fork(fileURLToPath(import.meta.url), ['--piece', `${kind}:${from}:${n}`]);
          child.on('error', fail);
          child.on('exit', (exit) => (existsSync(file) ? ok() : fail(new Error(`The piece ${kind} ${from} wasn't saved (exit ${exit}). If the game's code changed meanwhile, start the report again.`))));
        });
        console.error(`  ${++done} of ${pieces.length} pieces saved (${new Date().toTimeString().slice(0, 5)})`);
      }
    }),
  );
  let seconds = 0;
  const results = groups.map((group) => {
    const all = new Map<string, PlayResult[]>();
    for (const { file } of group) {
      const piece = JSON.parse(readFileSync(file, 'utf8')) as Piece;
      seconds += piece.seconds;
      for (const [name, rs] of piece.results) all.set(name, [...(all.get(name) ?? []), ...rs]);
    }
    return all;
  });
  return { results, seconds };
}

const played = await playAll([
  { kind: 'main', first: seedBase, count: playerGames },
  { kind: 'edges', first: seedBase + playerGames, count: edgeGames - playerGames },
  { kind: 'weak', first: seedBase + playerGames, count: weakGames - playerGames },
]);
const t0 = Date.now();
const results = runBatch(ALL_STRATEGIES, { ...common, quarters });
const probes = runBatch(PROBES, { ...common, quarters, legacyQuarters: 0 });
const earlyExit = runBatch(ALL_STRATEGIES, { ...common, quarters: EARLY_EXIT_QUARTERS });
const guideRuns = runBatch([variedGuides], { ...common, quarters, legacyQuarters: 0 }).get(variedGuides.id)!;
const players = playerReport(playerGames, seedBase, played.results[0]!, new Map([...played.results[1]!, ...played.results[2]!]));
// Pieces can come from several runs, so this is the time they took, not the time since this one started.
const minutes = (played.seconds / cores + (Date.now() - t0) / 1000) / 60;

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const pp = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}`;
const mult = (x: number) => `${x.toFixed(2)}x`;
const minOf = (xs: number[]) => xs.reduce((a, b) => Math.min(a, b), Infinity);
const maxOf = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), -Infinity);

const stats = ALL_STRATEGIES.map((s) => strategyStats(s.id, s.name, results.get(s.id)!));
const verdict = dominanceVerdict(results, stats);
const nameOf = (id: string) => [...ALL_STRATEGIES, ...PROBES].find((s) => s.id === id)!.name;
const years = quarters / 4;
const ref = results.get('passive')!;

/** First quarter (1-based) where the mean paired effect vs Passive exceeds the threshold, or Infinity. */
function firstVisible(prof: number[], threshold: number): number {
  const i = prof.findIndex((x) => Math.abs(x) > threshold);
  return i >= 0 ? i + 1 : Infinity;
}
const runsOf = (s: Strategy) => results.get(s.id) ?? probes.get(s.id)!;

// ---------------------------------------------------------------- Benchmark values
const all: GameSummary[] = [...results.values()].flat();
const allQ = all.flatMap((g) => g.quarterlyReturns);
const allTsr = all.map((g) => g.annualizedTsr);
const h2h: number[] = [];
for (const a of ALL_STRATEGIES) for (const b of ALL_STRATEGIES) if (a !== b) h2h.push(pairedWinRate(results.get(a.id)!, results.get(b.id)!));
const fastLags = PROBES.map((s) => firstVisible(lagProfile(runsOf(s), ref, 'revenue'), 0.01));
const rdRuns = results.get(rdHeavy.id)!;
const rdRevenueLag = firstVisible(lagProfile(rdRuns, ref, 'revenue'), 0.01);
const rdLeadLag = Math.min(
  firstVisible(lagProfile(rdRuns, ref, 'pipelineValue'), 0.01),
  firstVisible(lagProfile(rdRuns, ref, 'bookings'), 0.01),
);
const values: Record<string, number> = {
  quarterlySd: stdev(allQ),
  annualVol: mean(stats.map((s) => s.annualizedVol)),
  bigMoves: allQ.filter((r) => Math.abs(r) > 0.1).length / allQ.length,
  worstQuarter: minOf(allQ),
  bestQuarter: maxOf(allQ),
  medianDrawdown: percentile(all.map((g) => g.maxDrawdown), 0.5),
  tsrP10: percentile(allTsr, 0.1),
  tsrP50: percentile(allTsr, 0.5),
  tsrP90: percentile(allTsr, 0.9),
  negativeShare: all.filter((g) => g.tsrMultiple < 1).length / all.length,
  beatRate: mean(stats.map((s) => s.beatRate)),
  eventShare: mean(stats.map((s) => s.pctAnyEvent)),
  fastLag: maxOf(fastLags),
  rdRevenueLag,
  rdLeadLag,
  h2hMin: minOf(h2h),
  h2hMax: maxOf(h2h),
  buybackRecessionLeverage: stats.find((s) => s.id === 'buyback')!.pctRecessionLeverageAbove35,
  evMultiple: percentile(all.flatMap((g) => g.evMultiple), 0.5),
  buybackLegacyWin:
    results.get('buyback')!.filter((g, i) => g.legacy!.tsr > ref[i]!.legacy!.tsr).length / ref.length,
};
const reactions = earningsReactions([...all, ...guideRuns].flatMap((g) => g.earnings), defaultStreetParams.guidanceHoldBand, {
  surprise: defaultStreetParams.surpriseClip,
  guide: defaultStreetParams.guidanceClip,
});
values.beatMove = reactions.beat;
values.beatRaiseMove = reactions.beatRaise;
values.missCutMove = reactions.missCut;
values.guidanceWeight = reactions.guidanceWeight;
const drivers = varianceShares(all.map((g) => g.splits));
values.epsVarShare = drivers.eps;
values.sentimentVarShare = sentimentShare(drivers);
Object.assign(values, players.values);
const benchRows = BENCHMARKS.map((b) => ({ b, v: values[b.id]!, ok: passes(b, values[b.id]!) }));
const passed = benchRows.filter((r) => r.ok).length;

const lines: string[] = [];
const w = (s = '') => lines.push(s);

w('# Balance report (M0 engine, through M4 and the business units)');
w();
w(`Company: ${industrialCompany.name} (3 BUs). ${games} games x ${years}-year tenures per strategy, seeds ${seedBase}..${seedBase + games - 1}; each tenure is followed by a ${LEGACY_QUARTERS / 4}-year legacy window under a default (Passive) successor.`);
w('All strategies play the **same** seeded worlds (macro cycle, demand, pipeline luck, event draws, market noise), so differences come from decisions. Event *odds* depend on the company (a run-down org has more recalls; more R&D bets mean more failed programs).');
w(`Generated by \`npm run balance\` in about ${Math.round(minutes)} minutes on ${cores} cores. Targets: [BENCHMARKS.md](../BENCHMARKS.md).`);
w();

// ---------------------------------------------------------------- Verdict
w('## Verdict');
w();
if (verdict.dominant) {
  w(`**Dominant strategy found: ${nameOf(verdict.dominant)}.** ${verdict.reasons.join(' ')} Rules need adjusting (design doc §13, Q2).`);
} else {
  w('**No strategy dominates.** None has the best mean *and* median *and* downside TSR while also winning >=60% of paired worlds against every rival.');
}
w();
if (verdict.stochasticDominance.length) {
  w(`First-order stochastic dominance (TSR distribution at every 5th percentile): ${verdict.stochasticDominance.map(([a, b]) => `${nameOf(a)} over ${nameOf(b)}`).join('; ')}.`);
} else {
  w("No strategy's TSR distribution stochastically dominates another's (every pair crosses somewhere).");
}
if (verdict.dominated.length) {
  w(`Clearly dominated at ${years} years (another strategy wins >=60% of paired worlds with a >3 s.e. mean edge): ${verdict.dominated.map(nameOf).join(', ')}.`);
} else {
  w('No strategy is clearly dominated by another.');
}
const horizonYears = Object.keys(stats[0]!.medianTsrYear).map(Number);
const leaders = horizonYears.map((y) => {
  const best = [...stats].sort((x, z) => z.medianTsrYear[y]! - x.medianTsrYear[y]!)[0]!;
  return `year ${y}: ${best.name}`;
});
w();
w(`Leader by median cumulative TSR at each horizon: ${leaders.join('; ')}.`);
w();
w(`Benchmarks: **${passed} of ${benchRows.length} in range** (table below).`);
w();

// ---------------------------------------------------------------- Benchmarks
w('## Benchmarks');
w();
w('| Metric | Simulated | Target | | Source |');
w('|---|---:|---|---|---|');
for (const { b, v, ok } of benchRows) w(`| ${b.label} | ${fmtBench(v, b.unit)} | ${rangeText(b)} | ${ok ? 'pass' : '**MISS**'} | ${b.source} |`);
w();
w('Source sections refer to [research/gemini-benchmarks.md](../research/gemini-benchmarks.md).');
w();
if (FUTURE_TARGETS.length) {
  w('Later-milestone targets, not checked yet:');
  w();
  w('| Milestone | Metric | Target | Source |');
  w('|---|---|---|---|');
  for (const t of FUTURE_TARGETS) w(`| ${t.milestone} | ${t.label} | ${t.target} | ${t.source} |`);
  w();
}

// ---------------------------------------------------------------- Earnings reactions (M2)
// ---------------------------------------------------------------- Quick Play players
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  const statRow = (st: PlayStats, h2h: string) => `| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${h2h} |`;
  w('## Quick Play players (game layer)');
  w();
  w(`Bots play full 5-year Quick Play tenures through the game's own session API (cards, the strategy slot, the year's guide) against the three rivals: ${players.games} games each, the same seeds for every player. The edge is the player's annualized TSR minus the rivals' average, in pts a year. "Deliberate wins" is the share of same-seed games where deliberate play ends with the higher TSR.`);
  w();
  w('- **Deliberate:** reads every card the way the decision screen shows it (EPS and revenue over the next 4 quarters, value in 3 years, leverage, the likely Street reaction, each option against passing) and takes the best, passing unless an option clearly helps. Starts the programs whose rows in the list show the best payoff for their odds and length, and none that won\'t pay back in time. Guides with the usual cushion (more when credibility is weak), goes cautious after a miss or a cut, answers candidly on bad news and promises only targets inside the plan.');
  w('- **Autopilot:** passes on every card, starts nothing, keeps the CFO’s cautious guide. **Random:** any option or pass, programs half the time, any guide.');
  w('- **Fixed positions** take the option at that place on every card, the program at that place on the menu, and that guide. Situation options are shuffled per card, so a position is not a strategy there; core levers keep their scales in order.');
  w();
  w('| Player | Median edge | Mean edge | p10 edge | Beats the rivals | Deliberate wins |');
  w('|---|---:|---:|---:|---:|---:|');
  for (const r of players.rows) w(statRow(r.stats, r.group === 'reference' ? '' : pct(r.h2h, 0)));
  w();
  if (players.edges[0]!.games > players.games) {
    w(`**Over ${players.edges[0]!.games} games.** One game's edge swings by about 11 pts a year, so the edges over the rivals are judged on more games than the same-seed comparisons above.`);
    w();
    w('| Player | Median edge | Mean edge | p10 edge | Beats the rivals | |');
    w('|---|---:|---:|---:|---:|---:|');
    for (const st of players.edges) w(statRow(st, ''));
    w();
  }
  w('**The board.** Share of games in which the board fires the player within one four-year contract, and ever in the game (it plays on, so the edges stay comparable). Poor play is random play, the last option everywhere, and random play with a weak team.');
  w();
  w('| Player | Fired within a contract | Fired ever | Warned | On probation | Confidence at the end | Mean edge |');
  w('|---|---:|---:|---:|---:|---:|---:|');
  for (const b of players.board.rows) w(`| ${b.name} | ${pct(b.firedContract, 0)} | ${pct(b.firedEver, 0)} | ${pct(b.warnedEver, 0)} | ${pct(b.probationEver, 0)} | ${b.confidence.toFixed(0)} | ${e(b.meanEdge)} |`);
  w();
  w(`**Opening R&D card** (Y1 Q2), answered one way every game, the rest played deliberately: ${players.opening.dominant ? `${players.opening.dominant} dominates.` : 'no answer dominates.'}`);
  w();
  w('| Answer | Median edge | Mean edge | p10 edge | Beats the rivals | Beats "keep" same seed |');
  w('|---|---:|---:|---:|---:|---:|');
  for (const r of players.opening.rows) w(statRow(r.stats, r.stats.name === 'Keep the bet' ? '' : pct(r.h2hKeep, 0)));
  w();
}

// ---------------------------------------------------------------- Workforce (M3)
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  w('## Workforce plans (M3)');
  w();
  w('Each player plays the cards, the strategy slot and the call deliberately and fixes only the annual people plan, every year. **Deliberate** adapts the plan (pays to fix weak morale, trims the bonus when morale has room, holds back grants after a run-up); **CHRO default plan** keeps the plan the game drafts. SBC is a share of revenue; dilution is gross shares issued a year. Head to head counts a tie as a loss, and in many years the careful plan is the CHRO\'s, so Deliberate vs the CHRO plan reads below 50% even though its edge is higher.');
  w();
  w('| Plan | Median edge | Mean edge | p10 edge | Beats the rivals | Morale | Attrition | SBC | Dilution | Deliberate wins | Beats CHRO plan |');
  w('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of players.workforce.rows) {
    const st = r.stats;
    const self = st.name === 'Deliberate';
    w(`| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${st.morale.toFixed(0)} | ${pct(st.attrition, 1)} | ${pct(st.sbcPct, 2)} | ${pct(st.dilution, 2)} | ${self ? '' : pct(r.h2h, 0)} | ${st.name === 'CHRO default plan' ? '' : pct(r.h2hDefault, 0)} |`);
  }
  w();
  w(players.workforce.dominant ? `**${players.workforce.dominant} dominates** (best mean, median and p10, and wins ≥60% head to head against every other rule).` : 'No fixed workforce rule dominates: each one that wins on average gives it back on the downside or head to head.');
  w();
}

// ---------------------------------------------------------------- Capital allocation (build 2)
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  w('## Capital plans');
  w();
  w('Each player plays everything else deliberately and fixes only the yearly capital plan. **Deliberate** sets it on the stock’s price against fair value and times the quarterly buyback; the **CFO’s capital plan** is the draft the game opens on. A tie counts as a loss, so a rule that is often the CFO’s own draft reads low against it.');
  w();
  w('| Plan | Median edge | Mean edge | p10 edge | Beats the rivals | Deliberate wins | Beats the CFO’s plan |');
  w('|---|---:|---:|---:|---:|---:|---:|');
  for (const r of players.capital.rows) {
    const st = r.stats;
    w(`| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${st.name === 'Deliberate' ? '' : pct(r.h2h, 0)} | ${st.name === 'CFO’s capital plan' ? '' : pct(r.h2hDefault, 0)} |`);
  }
  w();
  w(players.capital.dominant ? `**${players.capital.dominant} dominates** (best mean, median and p10, and wins ≥60% head to head against every other rule).` : 'No fixed capital rule dominates.');
  w();
}

// ---------------------------------------------------------------- Executive team (M4)
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  w('## Executive team (M4)');
  w();
  w('**Autopilot by team.** Every card left to the exec whose area it is (they act on their own read, ranges and biases included, and hold unless it clearly beats passing), the COO starting one program at a time, the CHRO filling empty seats. Edges are TSR points a year over the rivals.');
  w();
  w('| Team | Median edge | Mean edge | p10 edge | Beats the rivals | Team pay ($M/yr) | Execs poached |');
  w('|---|---:|---:|---:|---:|---:|---:|');
  for (const st of players.team.autopilot) w(`| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${st.teamPay.toFixed(1)} | ${st.poached.toFixed(2)} |`);
  w();
  w('**Hiring strategies.** Each plays the cards, strategy and call deliberately (reading the execs\' ranges, not the truth) and differs only in whom it hires: on the first quarter and whenever a seat empties. Head to head is against keeping the inherited team.');
  w();
  w('| Strategy | Median edge | Mean edge | p10 edge | Beats the rivals | Team pay ($M/yr) | Hires | Poached | Beats keeping the team |');
  w('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of players.team.rows) {
    const st = r.stats;
    w(`| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${st.teamPay.toFixed(1)} | ${st.hires.toFixed(1)} | ${st.poached.toFixed(2)} | ${st.name === 'Keep the team' ? '' : pct(r.h2hKeep, 0)} |`);
  }
  w();
  w(players.team.dominant ? `**${players.team.dominant} dominates** (best mean, median and p10, and wins ≥60% head to head against every other strategy).` : 'No hiring strategy dominates: the expensive teams pay for themselves on average but not head to head against each other, and the cheap team loses.');
  w(`Upgrading the weak seats beats keeping the inherited team in ${pct(players.team.upgradeWin, 0)} of games: it usually pays for itself, not always.`);
  w();
}

// ---------------------------------------------------------------- Business-unit postures
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  w('## Business-unit postures');
  w();
  w('Each player plays everything else deliberately and differs only in the annual unit review. **Unit by unit** follows each unit\'s stage and margin (fix weak margins for two years, invest in growth, harvest decline, else maintain). The rest hold one pattern every year; "Invest, then harvest the last two years" checks that you can\'t game the end of a tenure.');
  w();
  w('| Pattern | Median edge | Mean edge | p10 edge | Beats the rivals | Unit by unit wins | Beats always Maintain |');
  w('|---|---:|---:|---:|---:|---:|---:|');
  for (const r of players.posture.rows) {
    const st = r.stats;
    w(`| ${st.name} | ${e(st.medianEdge)} | ${e(st.meanEdge)} | ${e(st.p10Edge)} | ${pct(st.winShare, 0)} | ${st.name === 'Unit by unit' ? '' : pct(r.h2h, 0)} | ${st.name === 'Always Maintain' ? '' : pct(r.h2hMaintain, 0)} |`);
  }
  w();
  w(players.posture.dominant ? `**${players.posture.dominant} dominates** (best mean, median and p10, and wins ≥60% head to head against every other pattern).` : 'No fixed posture pattern dominates: none has the best mean, median and p10 while winning ≥60% head to head against every other.');
  w();
}

// ---------------------------------------------------------------- Strategy depth
{
  const e = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`;
  w('## Strategy depth: repeats, deals and Investor Days');
  w();
  w('Each group plays everything else the same way. **Programs:** one at a time all tenure, no other programs. **Acquisitions:** bolt-on programs only; "about one a year" runs one at a time (it buys two businesses over two years); "stacking" fills every slot with bolt-ons and buys every company for sale. **Whole companies:** careful play that never buys, buys what the execs\' ranges support, or buys everything at the ask. **Leaving a unit:** Consumer goes at the Year 2 review, with its overhead cut. **New ventures:** careful play that also develops the likeliest idea on offer whenever it can, launched the CTO\'s way, with trials as planned unless the row says otherwise; "timed well" picks the timing worth most on the odds and values the screen shows. **Investor Day:** realistic takes, for each measure, the level worth most on the CFO\'s odds, and only targets likelier hit than missed; the fixed rules take the three likeliest measures at one level.');
  for (const g of players.depth) {
    w();
    w(`| ${g.title} | Median edge | Mean edge | p10 edge | Beats the rivals | Beats the first row |`);
    w('|---|---:|---:|---:|---:|---:|');
    g.rows.forEach((r, i) => w(`| ${r.stats.name} | ${e(r.stats.medianEdge)} | ${e(r.stats.meanEdge)} | ${e(r.stats.p10Edge)} | ${pct(r.stats.winShare, 0)} | ${i ? pct(r.h2h, 0) : ''} |`));
  }
  w();
}

// ---------------------------------------------------------------- Fundamentals
{
  w('## What drives the stock');
  w();
  w('Price = EPS x P/E, on trailing four-quarter adjusted EPS. Deals and how they are paid for have bars of their own in the game, but these bots make none. Each quarter\'s move is split (in logs, so it adds up exactly) into the EPS change and six causes of a P/E change. Over every 4-quarter window, a part\'s share is its covariance with the price move over the price move\'s variance: the shares add up to 100%, and a part that moves against the price is negative. The last column is sentiment\'s own variance over the price\'s; the check uses the higher of its two numbers.');
  w();
  w('| | EPS change | Growth outlook | Credibility and guidance | Investor Day | EPS quality | Market and rates | Sentiment and luck | s.d. of the move | Sentiment\'s own variance |');
  w('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [name, d] of [['The four strategies, 10 years', drivers], ['Deliberate Quick Play, 5 years', players.drivers]] as const)
    w(`| ${name} | ${pct(d.eps, 0)} | ${pct(d.growth, 0)} | ${pct(d.credibility, 0)} | ${pct(d.investorDay, 0)} | ${pct(d.quality, 0)} | ${pct(d.market, 0)} | ${pct(d.sentiment, 0)} | ${pct(d.sd, 0)} | ${pct(d.sentimentOwn, 0)} |`);
  w();
}

w('## Earnings reactions (M2)');
w();
w("The earnings-day move is the EPS-surprise, guidance and call lines of \"What moved the stock\": the kicks the release itself gives the stock, as an event study's short window measures them. The slower re-rating of run-rate earnings, the market and trading noise are left out. A guide reads as a raise or a cut when it is more than " + pct(defaultStreetParams.guidanceHoldBand, 0) + " above or below the Street's pre-call view (its run-rate model less the beat it has learned to expect from you). Bots take the default call: guidance at their standing cushion, no Q&A.");
w();
w('| | Guidance raise | Held | Guidance cut |');
w('|---|---:|---:|---:|');
const cell = (k: keyof typeof reactions.means) => `${pp(reactions.means[k])}% (${pct(reactions.shares[k], 0)})`;
w(`| **EPS beat** | ${cell('beatRaise')} | ${cell('beatHold')} | ${cell('beatCut')} |`);
w(`| **EPS miss** | ${cell('missRaise')} | ${cell('missHold')} | ${cell('missCut')} |`);
w();
w(`Mean earnings-day move in each bucket (share of all quarters in brackets). All beats: ${pp(reactions.beat)}%. OLS weight of the guide change vs the EPS surprise: ${reactions.guidanceWeight.toFixed(2)}x.`);
w();

// ---------------------------------------------------------------- TSR spread
w(`## ${years}-year TSR by strategy (annualized, dividends reinvested)`);
w();
w('| Strategy | Mean | Median | p10 | p90 | s.d. | % tenures TSR<0 | Median max drawdown |');
w('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const s of stats) {
  w(`| ${s.name} | ${pct(s.meanTsr)} | ${pct(s.medianTsr)} | ${pct(s.p10Tsr)} | ${pct(s.p90Tsr)} | ${pct(s.sdTsr)} | ${pct(s.pctNegative, 0)} | ${pct(s.medianMaxDrawdown, 0)} |`);
}
w();
const spread = maxOf(stats.map((s) => s.medianTsr)) - minOf(stats.map((s) => s.medianTsr));
w(`Spread between best and worst median: ${(spread * 100).toFixed(1)} pts/yr.`);
w();
w('### Cumulative TSR over time (median multiple of starting wealth)');
w();
w(`| Strategy | ${horizonYears.map((y) => `Year ${y}`).join(' | ')} |`);
w(`|---|${horizonYears.map(() => '---:').join('|')}|`);
for (const s of stats) w(`| ${s.name} | ${horizonYears.map((y) => mult(s.medianTsrYear[y]!)).join(' | ')} |`);
w();

// ---------------------------------------------------------------- Pairwise
w('## Head-to-head (same worlds)');
w();
w("Row strategy's win rate vs column strategy on 10-year TSR; in brackets, mean annualized TSR edge in pts (± 2 s.e.).");
w();
w(`| | ${ALL_STRATEGIES.map((s) => s.name).join(' | ')} |`);
w(`|---|${ALL_STRATEGIES.map(() => '---').join('|')}|`);
for (const a of ALL_STRATEGIES) {
  const cells = ALL_STRATEGIES.map((b) => {
    if (a.id === b.id) return '—';
    const ra = results.get(a.id)!;
    const rb = results.get(b.id)!;
    const d = pairedDiff(ra, rb);
    return `${pct(pairedWinRate(ra, rb), 0)} (${pp(d.mean)} ±${(2 * d.se * 100).toFixed(1)})`;
  });
  w(`| **${a.name}** | ${cells.join(' | ')} |`);
}
w();

// ---------------------------------------------------------------- Legacy
w('## Legacy: the 3 years after the CEO leaves');
w();
w(`Each tenure ends with the CEO's exit; a default successor (Passive policy) then runs the company for ${LEGACY_QUARTERS / 4} years. Legacy TSR is measured from the exit-day price, so it shows what the market had *not* priced in at exit. "Win vs Passive" is the paired share of worlds where the legacy TSR beats the Passive CEO's legacy.`);
w();
for (const [label, batch, tenureYears] of [
  [`Exit after year ${EARLY_EXIT_QUARTERS / 4}`, earlyExit, EARLY_EXIT_QUARTERS / 4],
  [`Exit after year ${years}`, results, years],
] as const) {
  const passiveRuns = batch.get('passive')!;
  w(`**${label}**`);
  w();
  w('| Strategy | Tenure TSR (median, ann.) | Legacy TSR (median, ann.) | Legacy p10 | Legacy revenue CAGR | Δ EBITDA margin in legacy | Org health at exit | Recalls in legacy /100 | Legacy win vs Passive |');
  w('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of ALL_STRATEGIES) {
    const g = batch.get(s.id)!;
    const lg = g.map((x) => x.legacy!);
    const win = g.filter((x, i) => x.legacy!.tsr > passiveRuns[i]!.legacy!.tsr).length / g.length;
    w(
      `| ${s.name} | ${pct(percentile(g.map((x) => x.annualizedTsr), 0.5))} | ${pct(percentile(lg.map((l) => l.tsr), 0.5))} | ${pct(percentile(lg.map((l) => l.tsr), 0.1))} | ${pct(percentile(lg.map((l) => l.revenueCagr), 0.5))} | ${pp(mean(lg.map((l) => l.marginChange)))} pts | ${mean(g.map((x) => x.exitHealth)).toFixed(2)} | ${((100 * lg.reduce((a, l) => a + l.recalls, 0)) / g.length).toFixed(1)} | ${s.id === 'passive' ? '—' : pct(win, 0)} |`,
    );
  }
  w();
  void tenureYears;
}
const cc = (b: Map<string, GameSummary[]>) => percentile(b.get('costcut')!.map((x) => x.legacy!.tsr), 0.5);
const others = (b: Map<string, GameSummary[]>) =>
  ALL_STRATEGIES.filter((s) => s.id !== 'costcut').map((s) => percentile(b.get(s.id)!.map((x) => x.legacy!.tsr), 0.5));
w(`Cost-cutter legacy vs the others (median legacy TSR): exit at year ${EARLY_EXIT_QUARTERS / 4}: ${pct(cc(earlyExit))} vs ${others(earlyExit).map((x) => pct(x)).join(' / ')} (Passive / Buyback / R&D); exit at year ${years}: ${pct(cc(results))} vs ${others(results).map((x) => pct(x)).join(' / ')}.`);
w();

// ---------------------------------------------------------------- Events
w('## Company-specific events');
w();
w('| Strategy | Tenures with >=1 event | Litigation /100 tenures | Recalls /100 | Failed programs /100 |');
w('|---|---:|---:|---:|---:|');
for (const s of stats) w(`| ${s.name} | ${pct(s.pctAnyEvent, 0)} | ${s.per100.litigation.toFixed(1)} | ${s.per100.recall.toFixed(1)} | ${s.per100.programFailure.toFixed(1)} |`);
w();
w('Litigation hits everyone alike. Recalls are likelier when org health is run down (cost-cutter); failed programs are likelier with more R&D bets (R&D-heavy), which also hit more often.');
w();

// ---------------------------------------------------------------- Profiles
w('## Strategy profiles');
w();
w('| Strategy | Beat rate | End credibility | Org health at exit | Shares retired | Median end ND/EBITDA | Tenures >3.5x ND/EBITDA in a recession |');
w('|---|---:|---:|---:|---:|---:|---:|');
for (const s of stats) {
  w(`| ${s.name} | ${pct(s.beatRate, 0)} | ${s.finalCredibility.toFixed(2)} | ${s.finalHealth.toFixed(2)} | ${pct(s.sharesRetired, 0)} | ${s.medianFinalLeverage.toFixed(1)}x | ${pct(s.pctRecessionLeverageAbove35, 0)} |`);
}
w();
for (const s of ALL_STRATEGIES) w(`- **${s.name}**: ${s.description}`);
w();

// ---------------------------------------------------------------- Lag
w('## Decision lag');
w();
w('Mean paired % difference vs Passive in the same worlds, by quarter. "First visible" = first quarter the effect exceeds 1% (3% for share price). The two probes are lever tests, not part of the balance comparison:');
for (const s of PROBES) w(`- **${s.name}**: ${s.description}`);
w();
const probeQs = [1, 2, 3, 4, 8, 12, 20, quarters].filter((q, i, a) => q <= quarters && a.indexOf(q) === i);
const fields = [
  ['revenue', 'Revenue', 0.01],
  ['bookings', 'Bookings (leading indicator)', 0.01],
  ['pipelineValue', 'R&D pipeline value (leading indicator)', 0.01],
  ['adjEps', 'Adjusted EPS', 0.01],
  ['price', 'Share price', 0.03],
] as const;
const lagStrategies = [...ALL_STRATEGIES.filter((s) => s.id !== 'passive'), ...PROBES];
for (const [field, label, threshold] of fields) {
  w(`**${label}**`);
  w();
  w(`| Strategy | ${probeQs.map((q) => `Q${q}`).join(' | ')} | First visible |`);
  w(`|---|${probeQs.map(() => '---:').join('|')}|---:|`);
  for (const s of lagStrategies) {
    const prof = lagProfile(runsOf(s), ref, field);
    const first = firstVisible(prof, threshold);
    w(`| ${s.name} | ${probeQs.map((q) => pp(prof[q - 1]!)).join(' | ')} | ${Number.isFinite(first) ? `Q${first}` : 'never'} |`);
  }
  w();
}

// ---------------------------------------------------------------- Notes
w('## How to read this');
w();
w('- TSR = share price change plus dividends reinvested at the quarter-end price.');
w(`- One quarter's price move is soft-capped (tanh) at ${pct(Math.exp(-defaultStreetParams.maxLogDrop) - 1, 0)} / +${pct(Math.exp(defaultStreetParams.maxLogGain) - 1, 0)}; the squeezed-out part stays in sentiment and plays out over the next quarters.`);
w(`- Buybacks execute at the prior quarter-end price; the Street values idle cash at a ${pct(defaultStreetParams.idleCashHaircut, 0)} haircut and cuts the multiple above ${defaultStreetParams.leveragePenaltyStart}x net debt/EBITDA (distress above ${defaultStreetParams.distressStart}x; up to ${defaultStreetParams.recessionLeverageMultiplier}x harsher as the market sours). Buybacks are blocked above ${defaultEngineParams.maxLeverageForBuybacks}x.`);
w('- Cost cuts lift margins at once but drain hidden organizational health (slower growth, quality slips, more recalls); SG&A savings creep back over time.');
w('- R&D builds a capability stock with a lag; the payoff is lumpy (annual pipeline luck, failed programs). Pipeline value moves at once and is the leading indicator; the Street gives partial, credibility-weighted credit for it.');
w('- Pricing moves revenue and margin at once, but most of the volume loss arrives over the next year as competitors respond. New sales reps ramp within two quarters, with diminishing returns.');
w("- Events: litigation (reserve deducted by the Street, paid out over time), product recalls (volume loss, half of it recoverable, plus cost), failed programs (goodwill impairment, growth cut). Adjusted EPS excludes them; the stock does not.");
w();

const md = lines.join('\n');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, md + '\n');
console.log(md);
console.log(`\nWrote ${outPath}`);
