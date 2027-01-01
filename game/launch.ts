/**
 * A venture that works has to be launched (design doc §5.3): as a unit of its own, folded into a unit
 * you have, or licensed to others. Your own unit loses money first and is worth the most later; the
 * other two are smaller and safer. The market's true size is only known once you are in it.
 */
import { craft } from './skills';
import { fairValuePerShare } from '../engine/street';
import { clamp, ttmEbitda, netDebt } from '../engine/metrics';
import { zeroShocks } from '../engine/macro';
import { playQuarter } from '../engine/sim';
import type { BusinessUnitConfig, ValuationInputs } from '../engine/types';
import { bookNow, withPostures } from './bu';
import { firstName, hasTrait, normalOf, seat, shownCraft } from './execs';
import { gateStrain, overload } from './integration';
import { leanOf, skillOf } from './forecasts';
import { newFx, shock, type Fx } from './fx';
import { SCALE_RISK, applyInitiatives, initiativeDef, payoffMultiple, planCost, programOf, quarterCost, type Initiative, type LaunchHow, type Orders } from './initiatives';
import { paidBackAt, type ProgramCase } from './payback';
import { lengthOf } from './length';
import { COMPANY, ENGINE, STREET, autopilotDecisions, type Session } from './session';
import { CTO_ODDS, MOVED, ODDS_MAX, ODDS_MIN, homeUnit, ideaOf, readyVenture, sizeOf, timedOdds, trialBlocked, trialOdds, trialToSet, windDown, type TrialTime } from './ventures';
import { stepsTo, withFate } from './industries';
import { noRoom, unitDef } from './units';

export const LAUNCH_LABEL: Record<LaunchHow, string> = { own: 'Its own unit', fold: 'Fold it in', license: 'License it' };

/** A new unit's selling and admin costs on day one, against what its first sales would normally carry. */
const OVERHEAD = 3.6;
/** Plant built at the launch: enough for twice the opening sales. */
const PLANT = 2;
/** Folded in, it brings this share of its opening sales, and this much of them again each year for a while. */
const FOLD_SALES = 0.75;
const FOLD_GROWTH = 0.3;
/** A year's royalty, as a share of the opening sales it would have had. */
const ROYALTY = 0.16;

/** First-year sales it opens with, at a market `m` times as big as hoped. */
const opening = (s: Session, defId: string, m: number) => ideaOf(defId).unit.annualRevenue * sizeOf(s) * widen(s, defId, m);
/** In an industry you don't know, a market that is bigger or smaller than hoped is further off either way. */
const widen = (s: Session, defId: string, m: number) => Math.pow(m, 1 + 0.35 * stepsTo(s.state, ideaOf(defId).unit.id));

/** The unit as it opens. A bigger market also means it grows for longer. */
function unitAt(s: Session, defId: string, m: number): BusinessUnitConfig {
  const u = ideaOf(defId).unit;
  const x = { ...u, annualRevenue: opening(s, defId, m), lifecycleGrowthPremium: u.lifecycleGrowthPremium * clamp(0.75 + 0.25 * m, 0.7, 1.25) };
  return ideaOf(defId).industry ? withFate(x, s.seed, stepsTo(s.state, u.id), s.quarter) : x;
}

/** Why it can't open as its own unit, or null. */
export function ownBlocked(s: Session): string | null {
  return noRoom(s.state);
}

/** The plant a new unit needs on day one ($M). */
export const launchCost = (s: Session, defId: string) => PLANT * ideaOf(defId).unit.capitalIntensity * opening(s, defId, 1);

/** What a failed trial costs in all, if you start now: the work up to the trial, and the shutdown. */
export function ventureSunk(s: Session, defId: string): { spent: number; charge: number; total: number; eps: number } {
  const def = initiativeDef(defId);
  const c = planCost(s, def);
  const spent = c.upfront + c.perQuarter * (def.milestones.find((m) => m.gate)!.at + 1);
  const charge = windDown(s);
  return { spent, charge, total: spent + charge, eps: (spent * (1 - COMPANY.taxRate)) / s.state.sharesOutstanding };
}

/** What an ordinary quarter of development takes off EPS ($ a share, positive). */
export const developmentEps = (s: Session, defId: string) => (planCost(s, initiativeDef(defId)).perQuarter * (1 - COMPANY.taxRate)) / s.state.sharesOutstanding;

/** Launch a venture into this quarter, with the market `m` times as big as hoped. */
export function launchInto(fx: Fx, a: Pick<Initiative, 'defId'>, how: LaunchHow, m: number): void {
  const s = fx.s;
  const e = (fx.d.extras ??= {});
  if (how === 'own' && !ownBlocked(s)) {
    const unit = unitAt(s, a.defId, m);
    (e.launches ??= []).push({ unit, overhead: OVERHEAD });
    e.capex = (e.capex ?? 0) + launchCost(s, a.defId);
    return;
  }
  const home = homeUnit(s, a.defId);
  const sales = 4 * s.state.units.find((u) => u.id === home)!.quarterlyRevenue;
  if (how === 'license') shock(fx, home, 'marginGain', (ROYALTY * opening(s, a.defId, m)) / sales);
  else {
    shock(fx, home, 'volume', (FOLD_SALES * opening(s, a.defId, m)) / sales);
    shock(fx, home, 'trend', (FOLD_GROWTH * opening(s, a.defId, m)) / sales);
  }
}

/** The launch ordered this quarter, if the venture behind it is there and ready. */
export function applyLaunch(fx: Fx): void {
  const s = fx.s;
  const o = s.orders.launch;
  const a = readyVenture(s);
  if (!o || a?.id !== o.id) return;
  launchInto(fx, a, o.how, fx.preview ? marketRead(s, a).mid : payoffMultiple(a));
}

export interface MarketRead {
  lo: number;
  mid: number;
  hi: number;
}

/** How big your CMO thinks the market is, as a multiple of the first hopes. The trial told them something; their own skill does the rest. */
export function marketRead(s: Session, a: Pick<Initiative, 'id' | 'luck' | 'scale' | 'defId'>): MarketRead {
  const e = seat(s, 'cmo');
  const truth = payoffMultiple(a as Initiative);
  const sd = 0.08 + 0.22 * skillOf(e);
  const lean = leanOf(e) * (hasTrait(e, 'empireBuilder') || hasTrait(e, 'visionary') ? 0.15 : hasTrait(e, 'riskAverse') ? -0.12 : 0);
  const mid = Math.max(0.1, truth * (1 + lean) * Math.exp(sd * clamp(normalOf(`${s.seed}|market|${a.id}|${e.id}`), -1.6, 1.6)));
  return { lo: mid * Math.exp(-1.28 * sd), mid, hi: mid * Math.exp(1.28 * sd) };
}

/** Opening sales a year it would have ($M), for a market multiple. */
export const openingSales = opening;

/** The odds as you can see them: exact but for the CTO's rating, which you only know as a range. */
export function oddsShown(s: Session, defId: string): { lo: number; hi: number; cto: number; people: number; skill: number; idea: number; you: number } {
  const { parts } = trialOdds(s, defId);
  const raw = parts.reduce((a, x) => a + x.v, 0);
  const e = seat(s, 'cto');
  const r = shownCraft(s, e);
  const at = (x: number) => clamp(raw + (CTO_ODDS * (x - craft(e))) / 50, ODDS_MIN, ODDS_MAX);
  const part = (id: string) => parts.find((x) => x.id === id)?.v ?? 0;
  return { lo: at(r.lo), hi: at(r.hi), cto: (CTO_ODDS * (r.mid - 60)) / 50, people: part('people'), skill: part('skill'), idea: part('idea'), you: part('you') };
}

export interface VentureCase extends ProgramCase {
  /** Sales it adds in the last four quarters of your tenure ($M). */
  sales: number;
  /** The lowest its EPS effect, added up, gets on the way ($ a share). */
  low: number;
  /** What the Street should do on the day, as a price move (a launch only). */
  news: number;
  /** What it adds to the stock's value by the end of your tenure (0.03 = 3%). */
  worth: number;
  /** EPS it adds over its first four quarters. */
  firstYear: number;
}

/**
 * The rest of the tenure with and without a venture, no surprises: from its start (its trial works, and
 * it launches `how`), or from its launch if it is ready. `m` is the size of the market against first hopes.
 */
export function ventureCase(s: Session, defId: string, how: LaunchHow, m = 1, ready?: Initiative): VentureCase {
  const program: Initiative = { id: 'case', defId, start: s.quarter, scale: 1, status: 'running', roll: 1, luck: 1, log: [] };
  return ready ? forecast(s, defId, how, m, null, s.quarter) : forecast(s, defId, how, m, program, s.quarter + initiativeDef(defId).duration);
}

/** The tenure with a venture and without it: `program` runs until quarter `at`, when it launches (null: it never does, and stops after quarter `stop`). */
function forecast(s: Session, defId: string, how: LaunchHow, m: number, program: Initiative | null, at: number | null, stop = Infinity): VentureCase {
  const policy = withPostures(s.policy, bookNow(s));
  const run = (on: boolean) => {
    let state: Session['state'] = { ...s.state, plain: true };
    const eps: number[] = [];
    const sales: number[] = [];
    let value = 0;
    let end: ValuationInputs | undefined;
    for (let q = s.quarter; q < lengthOf(s); q++) {
      const d = autopilotDecisions(state, policy);
      const fx = newFx({ ...s, state, quarter: q }, d, policy, true);
      if (on && program && q < (at ?? Infinity) && q <= stop) applyInitiatives(fx, [program]);
      if (on && q === at) launchInto(fx, { defId }, how, m);
      const out = playQuarter(state, d, zeroShocks(state.units.length), ENGINE, STREET);
      eps.push(out.record.income.adjustedEps);
      sales.push(out.record.income.revenue);
      end = out.record.valuation;
      if (q === s.quarter) value = fairValuePerShare(end, STREET).perShare;
      state = out.state;
    }
    return { eps, sales, value, end: end! };
  };
  const [a, b] = [run(true), run(false)];
  const effects = a.eps.map((x, i) => x - b.eps[i]!);
  const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
  const back = paidBackAt(effects);
  let total = 0;
  let low = 0;
  for (const x of effects) low = Math.min(low, (total += x));
  return {
    effects,
    total,
    low,
    lastYear: sum(effects.slice(-4)),
    firstYear: sum(effects.slice(0, 4)),
    payback: back === null ? null : s.quarter + back,
    sales: sum(a.sales.slice(-4)) - sum(b.sales.slice(-4)),
    news: a.value / b.value - 1,
    // On the same trust: this forecast has nobody running the calls, so credibility drifts in it.
    worth: fairValuePerShare({ ...a.end, credibility: b.end.credibility, avgSurprise: b.end.avgSurprise, ventures: ((a.end.ventures ?? 0) * b.end.credibility) / a.end.credibility }, STREET).perShare / fairValuePerShare(b.end, STREET).perShare - 1,
  };
}

/** One way to time the trial, as you can see it before you choose. */
export interface TrialCase {
  blocked: string | null;
  /** Odds the trial works, as a range (you only know the CTO's rating as one). */
  odds: { lo: number; hi: number };
  /** Quarter the trial is held, and the first quarter it could launch. */
  trial: number;
  launch: number;
  /** Development still to pay for if it works, this quarter included ($M). */
  left: number;
  /** Development this quarter ($M), and what it takes off this quarter's EPS ($ a share, positive). */
  now: number;
  eps: number;
  /** Still to spend if it fails: the work up to the trial, and the shutdown ($M). */
  sunk: number;
  /** What it does to your stock by the end of your tenure, against stopping it today: opened as its own unit, or failed. */
  win: number;
  lose: number;
}

/** The venture due for its trial next quarter, if the trial were held at `when` (left out: as planned). */
export function trialCase(s: Session, a0: Initiative, when?: TrialTime): TrialCase {
  // It pays the way it was set up: a scaled-up program aims for a bigger market. Its luck stays hidden.
  const scaling = a0.scale === 1 && s.orders.scale.includes(a0.id);
  const a: Initiative = { ...a0, ...(scaling ? { scale: 1.5, scaledAt: s.quarter } : {}), ...(when ? { trial: when } : {}), luck: 1 };
  const def = programOf(a);
  const trial = a.start + def.milestones.find((x) => x.gate)!.at;
  const launch = a.start + def.duration;
  const o = oddsShown(s, a.defId);
  const more = (a.scale > 1 ? SCALE_RISK : 0) - gateStrain(a.defId, overload(s));
  const at = (x: number) => clamp(timedOdds(x, when) + more, 0, 1);
  const blocked = when ? trialBlocked(a, when, s) : null;
  const upTo = (end: number) => Array.from({ length: end - s.quarter }, (_, i) => quarterCost(s, a, s.quarter - a.start + i).opex).reduce((t, x) => t + x, 0);
  const now = upTo(s.quarter + 1);
  return {
    blocked,
    odds: { lo: at(o.lo), hi: at(o.hi) },
    trial,
    launch,
    left: upTo(launch),
    now,
    eps: (now * (1 - COMPANY.taxRate)) / s.state.sharesOutstanding,
    sunk: upTo(trial + 1) + windDown(s),
    win: blocked ? 0 : forecast(s, a.defId, 'own', payoffMultiple(a), { ...a, roll: 1 }, launch).worth,
    lose: blocked ? 0 : forecast(s, a.defId, 'own', 1, { ...a, roll: -1 }, null, trial).worth,
  };
}

/** What you called each way to time the trial, on the buttons and the list of decisions. */
export const TRIAL_LABEL: Record<TrialTime | 'plan', string> = { early: 'Test now', plan: 'As planned', late: 'One more quarter' };

/** Say when to hold the trial. */
export function setTrial(s: Session, when: TrialTime | 'plan'): Session {
  const a = trialToSet(s);
  if (!a || s.phase !== 'briefing' || (when !== 'plan' && trialBlocked(a, when, s))) return s;
  return { ...s, orders: { ...s.orders, trial: { id: a.id, when } } };
}

/** Did you promise the Street this program by a date that one more quarter would miss? */
export function trialPromise(s: Session, a: Initiative): boolean {
  const end = a.start + MOVED.late[a.defId]!.duration - 1;
  return s.pending.some((p) => p.kind === 'promiseProgram' && s.initiatives[p.data ?? -1]?.id === a.id && p.fireAt - 1 < end);
}

/** Risk above which your CTO wants more time, and below which they would test now. */
const CTO_WAIT = 0.4;
const CTO_GO = 0.25;
/** Quarters a new business needs in your tenure to be worth waiting for. */
const ROOM = 6;

/** When your CTO would hold the trial. */
export function ctoTrial(s: Session, a: Initiative): { when: TrialTime | 'plan'; text: string } {
  const { odds, launch } = trialCase(s, a);
  const risk = 1 - (odds.lo + odds.hi) / 2;
  if (lengthOf(s) - launch < ROOM) return { when: 'early', text: 'You don’t have many quarters left. Every one we save is one it can sell in.' };
  if (risk > CTO_WAIT) return { when: 'late', text: 'Too much can still go wrong. It will hurt this quarter’s earnings, but that’s cheaper than a failed trial.' };
  if (risk < CTO_GO) return { when: 'early', text: 'The samples look good. Launch sooner, and the labs are free for the next idea.' };
  return { when: 'plan', text: 'It’s on track. More time would add a few points of odds, but it hurts this quarter’s earnings and ties up the labs for longer.' };
}

/** What your CTO would do with a venture that works. */
export function ctoPick(s: Session, a: Initiative): { how: LaunchHow; text: string } {
  const lev = ttmEbitda(s.state) > 0 ? netDebt(s.state) / ttmEbitda(s.state) : 9;
  const left = lengthOf(s) - s.quarter;
  const home = unitDef(homeUnit(s, a.defId))!.short;
  const m = marketRead(s, a).mid;
  if (lev > 3) return { how: 'license', text: 'We owe too much to build a plant. Take the royalty.' };
  if (ownBlocked(s)) return { how: 'fold', text: `We already run as many units as we can. ${home} can sell it.` };
  if (left < 9) return { how: 'fold', text: `A new unit needs years to earn its keep. ${home} can start selling it now.` };
  if (m < 0.65) return { how: 'fold', text: `The market looks small for a unit of its own. Let ${home} sell it.` };
  return { how: 'own', text: 'It deserves a plant and a sales team that do nothing else. It will lose money first, and that’s fine.' };
}

/** Order a launch (or take it back). */
export function setLaunch(s: Session, how?: LaunchHow): Session {
  const a = readyVenture(s);
  if (!a || s.phase !== 'briefing') return s;
  const { launch: _was, ...orders } = s.orders;
  return { ...s, orders: how ? { ...orders, launch: { id: a.id, how } } : orders };
}

/** With no word from you, the CTO launches it their way. */
export function delegateLaunch(s: Session, orders: Orders): Orders {
  const a = readyVenture(s);
  if (!a || orders.launch) return orders;
  return { ...orders, launch: { id: a.id, how: ctoPick(s, a).how, by: 'cto' } };
}

export const ctoName = (s: Session) => firstName(seat(s, 'cto'));
