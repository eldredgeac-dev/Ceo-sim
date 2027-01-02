/**
 * The tenure review: a one-page report card on the whole job. The return against the rivals and what it
 * was made of, the decisions that made and cost the most (each replayed without it, ledger.ts), the
 * promises, the programs, the team, the Street's trust, and the company you hand over.
 *
 * Everything reads from the finished game. Only the decisions need the replays, so they are measured once,
 * with the last quarter's results, and kept in the save.
 */
import { earnsEnough } from './valuation';
import { pointAt, pointsSoFar, yearSales } from './restated';
import { ovr } from './skills';
import { PE_FLOOR } from '../engine/attribution';
import type { QuarterRecord } from '../engine/types';
import { roundToSum } from './bridges';
import { credibilityChange } from './credibility';
import { DAY, dayValue, goalText, LEVEL_LABEL } from './investorday';
import { ROLES, ROLE_INFO, inheritedTeam, type Exec } from './execs';
import { cent, centUnit, dollars, dollarsDelta, halfCent, money, multiple, pct, pctDelta, quarterTag } from './format';
import { initiativeTitle, statusLabel } from './initiatives';
import { epsOf, type LedgerItem } from './ledger';
import { programToDate } from './payback';
import { rivalMean, rivalTsr } from './rivals';
import { tenureTsr, type Session } from './session';

/** One decision's mark on the whole tenure, against the same game without it. */
export interface TenureEffect {
  id: string;
  quarter: number;
  kind: LedgerItem['kind'];
  title: string;
  by?: string;
  /** Adjusted EPS over the tenure, summed ($ a share). */
  eps: number;
  /** What one share from your first day is worth at the end, dividends reinvested ($). */
  value: number;
  /** The main way it moved the stock: "mostly through credibility". */
  why?: string;
}

/** What one share bought on day one is worth now, dividends reinvested. */
export const shareValue = (s: Session) => s.state.tsrUnits * s.state.street.price;

// ------------------------------------------------------------------ the return, and what it was made of

export interface BridgePart {
  id: 'eps' | 'pe' | 'dividends' | 'total';
  label: string;
  /** Points a year, as shown (3.1). */
  you: number;
  rivals: number;
  gap: number;
  /** The numbers behind yours: "$5.20 to $7.90 a share". */
  note?: string;
}

const yearly = (multipleOf: number, years: number) => Math.pow(Math.max(multipleOf, 1e-6), 1 / years) - 1;
const floor = (eps: number) => Math.max(PE_FLOOR, eps);
const tenth = (x: number) => Math.round(1000 * x) / 10;

/** Split a return a year into EPS, P/E and dividends: the shares of its log, scaled to the return and rounded to add up. */
function split(eps: number, price: number, total: number, years: number): number[] {
  const logs = [Math.log(eps), Math.log(price / eps), Math.log(total / price)];
  const log = Math.log(Math.max(total, 1e-6));
  const scale = Math.abs(log) < 1e-9 ? 1 / years : yearly(total, years) / log;
  return roundToSum(logs.map((x) => 100 * x * scale), tenth(yearly(total, years)), 0.1);
}

/** Your return a year against the rivals', from EPS growth, the P/E and dividends. Null for games saved before the rivals' starting EPS was kept. */
export function returnBridge(s: Session): BridgePart[] | null {
  const t = tenureTsr(s);
  const [first, last] = [s.records[0], s.records.at(-1)];
  if (!first?.ttmEpsBefore || !last || t.years < 1 || !s.rivals.length || s.rivals.some((r) => !r.startEps)) return null;
  const [from, to] = [floor(first.ttmEpsBefore), floor(last.ttmEps)];
  const you = split(to / from, s.state.street.price / s.state.initialPrice, shareValue(s) / s.state.initialPrice, t.years);
  // The rivals as one basket, a third of the money in each on day one (less in a company you wrecked and left).
  const mean = (f: (r: Session['rivals'][number]) => number) => rivalMean(s.rivals, f);
  const basket = {
    start: mean((r) => floor(r.startEps!) / r.prices[0]!),
    end: mean((r) => floor(r.state.trailing.slice(-4).reduce((a, x) => a + x.adjEps, 0)) / r.prices[0]!),
    price: mean((r) => r.prices.at(-1)! / r.prices[0]!),
    total: mean((r) => rivalTsr(r, s.quarter)),
  };
  const them = split(basket.end / basket.start, basket.price, basket.total, t.years);
  const pe = (price: number, eps: number, after: number) => (earnsEnough(eps, pointAt(s, after).shares, yearSales(s, after)) ? (price / eps).toFixed(1) : null);
  const [was, is] = [pe(s.state.initialPrice, first.ttmEpsBefore, -1), pe(s.state.street.price, last.ttmEps, s.records.length - 1)];
  const r1 = (x: number) => Math.round(10 * x) / 10;
  const row = (id: BridgePart['id'], label: string, a: number, b: number, note?: string): BridgePart => ({ id, label, you: r1(a), rivals: r1(b), gap: r1(a - b), ...(note ? { note } : {}) });
  return [
    row('eps', 'EPS growth', you[0]!, them[0]!, `${dollars(first.ttmEpsBefore)} to ${dollars(last.ttmEps)}`),
    row('pe', 'P/E change', you[1]!, them[1]!, was && is ? `${was} to ${is} times` : was ? `From ${was} times. It isn’t meaningful now: EPS is too close to zero` : is ? `Now ${is} times. It wasn’t meaningful at the start: EPS was too close to zero` : 'Not meaningful: EPS was too close to zero'),
    row('dividends', 'Dividends', you[2]!, them[2]!),
    row('total', 'Total, a year', tenth(t.player), tenth(t.peers)),
  ];
}

/** Why your EPS is where it is: the change over the tenure as the market and economy, your own luck, and your choices ($ a share). */
export function epsSplit(s: Session): { from: number; to: number; market: number; luck: number; choices: number } | null {
  const l = s.ledger;
  const first = s.records[0];
  if (!l || l.world.length < 4 || !first?.ttmEpsBefore) return null;
  const year = (xs: number[]) => xs.slice(-4).reduce((a, x) => a + x, 0);
  const [from, to] = [cent(first.ttmEpsBefore), cent(s.records.at(-1)!.ttmEps)];
  const [market, luck, choices] = roundToSum([year(l.world.map((p) => p.adjustedEps)) - first.ttmEpsBefore, year(l.luck.map(epsOf)), year(l.choices.map(epsOf))], to - from, centUnit());
  return { from, to, market: market!, luck: luck!, choices: choices! };
}

// ------------------------------------------------------------------ best and worst decisions

const NAMED = 3;
/** The decisions that made the most value a share, and those that cost the most. The team has its own section. */
export function bestAndWorst(all: TenureEffect[]): { best: TenureEffect[]; worst: TenureEffect[] } {
  const own = all.filter((x) => x.kind !== 'team' && Math.abs(x.value) >= halfCent()).sort((a, b) => b.value - a.value);
  return { best: own.filter((x) => x.value > 0).slice(0, NAMED), worst: own.filter((x) => x.value < 0).reverse().slice(0, NAMED) };
}

// ------------------------------------------------------------------ the rest of the card

export interface DayLine {
  label: string;
  goal: string;
  actual: string;
  hit: boolean;
}
export interface DaySummary {
  when: string;
  /** What the results did to the Street's trust: "+4 credibility". */
  trust: string;
  lines: DayLine[];
}

function investorDays(s: Session): DaySummary[] {
  return (s.day?.results ?? []).map((r) => {
    const years = (r.quarter - r.held + 1) / 4;
    // Revenue is quoted as growth from the four quarters before the day.
    const start = s.records.slice(Math.max(0, r.held - 4), r.held).reduce((a, x) => a + x.income.revenue, 0);
    const trust = Math.round(100 * r.credibility);
    return {
      when: `Set ${quarterTag(r.held)}, judged ${quarterTag(r.quarter)}`,
      trust: trust ? `${trust > 0 ? '+' : '−'}${Math.abs(trust)} credibility` : '',
      lines: r.targets.map((t) => ({ label: `${DAY[t.metric].label} (${LEVEL_LABEL[t.level].toLowerCase()})`, goal: goalText(t, start, years, true), actual: dayValue(t.metric, t.actual, start, years), hit: t.hit })),
    };
  });
}

export interface ProgramLine {
  id: string;
  title: string;
  /** "Started Y1 Q3 by the COO". */
  when: string;
  eps: number;
  result: string;
  tone: 'gain' | 'loss' | '';
}

function programs(s: Session): ProgramLine[] {
  return s.initiatives
    .flatMap((a): ProgramLine[] => {
      const d = programToDate(s, a.id);
      if (!d) return [];
      const paid = d.paidBack !== null;
      const value = s.review?.find((x) => x.id === a.id)?.value ?? 0;
      // A unit you opened can still owe EPS while the stock already pays for its sales: say both, or it reads like a mistake.
      const open = a.launch ? `${statusLabel(a)} since ${quarterTag(a.launch.quarter)}, ${paid ? `paid back ${quarterTag(d.paidBack!)}` : `EPS not paid back${value > halfCent() ? `, but worth ${dollarsDelta(value)} a share` : ''}`}` : null;
      const result = open ? open : a.status === 'failed' ? 'Failed' : a.status === 'killed' ? 'Stopped' : paid ? `Paid back ${quarterTag(d.paidBack!)}` : a.status === 'running' ? 'Still running' : 'Not paid back';
      return [{ id: a.id, title: initiativeTitle(a), when: `Started ${quarterTag(a.start)}${a.by ? ` by the ${ROLE_INFO[a.by].title}` : ''}`, eps: d.eps, result, tone: paid && a.status !== 'failed' ? 'gain' : a.status === 'running' ? '' : 'loss' }];
    })
    .sort((a, b) => b.eps - a.eps);
}

export interface SeatLine {
  exec: Exec;
  title: string;
  since: string;
  /** Their real OVR, no longer a range. */
  rating: number;
  /** Against whoever held the seat on your first day. */
  change: number;
}

function team(s: Session, effect?: TenureEffect) {
  const then = s.start?.team ?? inheritedTeam(s.seed);
  const seats = ROLES.map((role): SeatLine => {
    const [now, was] = [s.team.seats[role], then.seats[role]];
    const rating = Math.round(ovr(now));
    return { exec: now, title: ROLE_INFO[role].title, since: now.interim ? 'Seat never filled' : now.since > 0 ? `Hired ${quarterTag(now.since)}` : 'There when you arrived', rating, change: rating - Math.round(ovr(was)) };
  });
  const average = (f: (x: SeatLine) => number) => Math.round(seats.reduce((a, x) => a + f(x), 0) / seats.length);
  const left = (why: 'fired' | 'poached') => s.team.alumni.filter((x) => x.why === why).length;
  return { seats, from: average((x) => x.rating - x.change), to: average((x) => x.rating), fired: left('fired'), poached: left('poached'), effect };
}

export interface TrustMove {
  when: string;
  label: string;
  pts: number;
}

/** The score each quarter from day one, and the single biggest rises and falls with their causes. */
function trustPath(s: Session): { path: number[]; ups: TrustMove[]; downs: TrustMove[] } {
  const moves = s.records.flatMap((_, q) => (credibilityChange(s, q)?.lines ?? []).map((x): TrustMove => ({ when: quarterTag(q), label: x.label, pts: x.pts })));
  const top = (sign: number) => moves.filter((x) => sign * x.pts > 0).sort((a, b) => sign * (b.pts - a.pts)).slice(0, 2);
  return { path: [s.records[0]!.credibilityBefore, ...s.records.map((r) => r.credibility)].map((x) => Math.round(100 * x)), ups: top(1), downs: top(-1) };
}

export interface ShapeLine {
  label: string;
  from: string;
  to: string;
  tone: 'gain' | 'loss' | '';
}

const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);

/** The company in your first year and in your last: growth, margin, debt and what is coming. */
function shape(s: Session): ShapeLine[] | null {
  if (s.records.length < 8) return null;
  const [first, last] = [s.records.slice(0, 4), s.records.slice(-4)];
  const points = pointsSoFar(s);
  const year = (from: number) => points.slice(from, from + 4 || undefined).reduce((a, p) => a + p.revenue, 0);
  const sales = (rs: QuarterRecord[]) => sum(rs, (r) => r.income.revenue);
  const margin = (rs: QuarterRecord[]) => sum(rs, (r) => r.income.adjustedEbitda) / sales(rs);
  const end = (rs: QuarterRecord[]) => rs.at(-1)!;
  const line = (label: string, a: number, b: number, f: (x: number) => string, better: 1 | -1 = 1): ShapeLine => ({ label, from: f(a), to: f(b), tone: f(a) === f(b) ? '' : better * (b - a) > 0 ? 'gain' : 'loss' });
  return [
    ...(year(0) > 0 ? [line('Sales growth', year(4) / year(0) - 1, year(-4) / year(-8) - 1, (x) => pctDelta(x))] : []),
    line('EBITDA margin', margin(first), margin(last), (x) => pct(x, 1)),
    line('Net debt / EBITDA', end(first).netDebtToEbitda, end(last).netDebtToEbitda, multiple, -1),
    line('R&D pipeline', end(first).pipelineValue, end(last).pipelineValue, money),
  ];
}

export interface ReviewView {
  verdict: string;
  bridge: BridgePart[] | null;
  eps: ReturnType<typeof epsSplit>;
  decisions: { best: TenureEffect[]; worst: TenureEffect[] } | null;
  days: DaySummary[];
  programs: ProgramLine[];
  team: ReturnType<typeof team>;
  trust: ReturnType<typeof trustPath>;
  shape: ShapeLine[] | null;
}

function epsWhy(x: BridgePart, gap: number): string {
  if (gap > 0) return x.you > 0 && x.rivals < 0 ? 'your EPS grew while theirs fell' : x.you > 0 ? 'your EPS grew faster' : 'your EPS fell less than theirs';
  return x.you < 0 && x.rivals > 0 ? 'your EPS fell while theirs grew' : x.rivals > 0 ? 'their EPS grew faster' : 'your EPS fell more than theirs';
}

/** The lead in two sentences: how far ahead or behind, and which part of the return made most of the gap. */
function verdict(s: Session, bridge: BridgePart[] | null): string {
  const t = tenureTsr(s);
  const gap = Math.round(10 * (tenth(t.player) - tenth(t.peers))) / 10;
  const unit = (x: number) => (Math.abs(x) === 1 ? 'point' : 'points');
  const lead = gap === 0 ? 'You finished level with your rivals.' : gap > 0 ? `You beat your rivals by ${gap.toFixed(1)} ${unit(gap)} a year.` : `Your rivals beat you by ${(-gap).toFixed(1)} ${unit(gap)} a year.`;
  if (!bridge || gap === 0) return lead;
  const top = bridge.filter((x) => x.id !== 'total').sort((a, b) => Math.sign(gap) * (b.gap - a.gap))[0]!;
  const why = { eps: epsWhy(bridge[0]!, gap), pe: gap > 0 ? 'investors came to pay more for each dollar of your EPS' : 'investors came to pay less for each dollar of your EPS', dividends: gap > 0 ? 'you paid more in dividends' : 'they paid more in dividends', total: '' }[top.id];
  return `${lead} Mostly because ${why}.`;
}

export function reviewView(s: Session): ReviewView {
  const bridge = returnBridge(s);
  return {
    verdict: verdict(s, bridge),
    bridge,
    eps: epsSplit(s),
    decisions: s.review ? bestAndWorst(s.review) : null,
    days: investorDays(s),
    programs: programs(s),
    team: team(s, s.review?.find((x) => x.id === 'team-effect')),
    trust: trustPath(s),
    shape: shape(s),
  };
}
