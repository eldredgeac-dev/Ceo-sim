/**
 * What the earnings call leaves behind: promises and spin that come due later through the
 * consequence queue. A promise is checked against the actual results of its target quarter; spin
 * is checked against what happened next, and only comes back if the Street catches it.
 */
import type { ConsequenceDef } from './consequences';
import type { Fx, Note, Pending } from './fx';
import { add } from './fx';
import { money, pct, quarterTag } from './format';
import type { Session } from './session';

/** What a promise is about. Each is checked on the results of its target quarter. */
export type PromiseKind = 'promiseBeat' | 'promiseRevenue' | 'promiseMargin' | 'promiseShare' | 'promiseLeverage' | 'promiseProgram';
/** What a spun answer bets on. It comes back only if the bet fails. */
export type SpinKind = 'spinBeat' | 'spinRevenue' | 'spinMargin' | 'spinShare' | 'spinLeverage' | 'spinProgram' | 'spinEvent';

/** Effects when a promise comes due: kept, or broken. */
export const PROMISE_KEPT = { credibility: 0.05, sentiment: 0.015 };
export const PROMISE_BROKEN = { credibility: -0.12, sentiment: -0.035 };
/** When spin is caught. */
export const SPIN_CAUGHT = { credibility: -0.07, sentiment: -0.02 };

/** The target quarter of a scheduled check: it resolves in the briefing after that quarter's results. */
export const targetOf = (p: Pending) => p.fireAt - 1;

const margin = (s: Session, q: number) => {
  const r = s.records[q]!;
  return r.income.adjustedEbitda / Math.max(1, r.income.revenue);
};
/** A unit's revenue in a quarter (all units if none named): the share the Street can see. */
export const unitRevenue = (s: { records: Session['records'] }, q: number, unitId?: string) =>
  s.records[q]!.income.byUnit.filter((u) => !unitId || u.id === unitId).reduce((a, u) => a + u.revenue, 0);

/** Was the promise kept? `p.data` holds the target. */
export function promiseKept(s: Session, p: Pending): boolean {
  const q = targetOf(p);
  const r = s.records[q];
  if (!r) return false;
  const target = p.data ?? 0;
  switch (p.kind as PromiseKind) {
    case 'promiseBeat':
      return r.surprise >= 0;
    case 'promiseRevenue':
      return r.income.revenue >= target;
    case 'promiseMargin':
      return margin(s, q) >= target;
    case 'promiseShare':
      return unitRevenue(s, q, p.unitId) >= target;
    case 'promiseLeverage':
      return r.netDebtToEbitda <= target;
    case 'promiseProgram': {
      const a = s.initiatives[target];
      return !!a && a.status === 'done' && a.luck * (a.scale > 1 ? 1.4 : 1) >= 0.85;
    }
  }
  return false;
}

/** Was the spin caught? `p.data` holds the level it bet on. */
export function spinCaught(s: Session, p: Pending): boolean {
  const q = targetOf(p);
  const r = s.records[q];
  if (!r) return false;
  const level = p.data ?? 0;
  switch (p.kind as SpinKind) {
    case 'spinBeat':
      return r.surprise < 0;
    case 'spinRevenue':
      return r.income.revenue < (s.revenueEstimates[q] ?? level) * 0.995 || r.income.revenue < level;
    case 'spinMargin':
      return margin(s, q) < level;
    case 'spinShare':
      return unitRevenue(s, q, p.unitId) < level;
    case 'spinLeverage':
      return r.netDebtToEbitda > level;
    case 'spinProgram': {
      const a = s.initiatives[level];
      return !a || a.status === 'failed' || a.status === 'killed' || (a.status === 'done' && a.luck * (a.scale > 1 ? 1.4 : 1) < 0.85);
    }
    case 'spinEvent': {
      // Any adverse event between the call and the check.
      const from = p.cause.quarter + 1;
      return s.records.slice(from, q + 1).some((x) => x.events.length > 0);
    }
  }
  return false;
}

/** How a promise reads in lists and headlines. */
export function promiseText(kind: string, data: number | undefined, fireAt: number, unitName = ''): string {
  const by = quarterTag(fireAt - 1);
  const t = data ?? 0;
  switch (kind as PromiseKind) {
    case 'promiseBeat':
      return `Beat the ${by} guide`;
    case 'promiseRevenue':
      return `Revenue of at least ${money(t)} in ${by}`;
    case 'promiseMargin':
      return `EBITDA margin back to ${pct(t, 1)} by ${by}`;
    case 'promiseShare':
      return `${unitName || 'Unit'} sales of at least ${money(t)} in ${by}`;
    case 'promiseLeverage':
      return `Net debt below ${t.toFixed(1)}x EBITDA by ${by}`;
    case 'promiseProgram':
      return `Deliver the program on plan by ${by}`;
  }
  return `A promise due ${by}`;
}

const isPromise = (kind: string) => kind.startsWith('promise');

function resolvePromise(s: Session, p: Pending) {
  const kept = promiseKept(s, p);
  const what = p.cause.choice;
  return kept
    ? { text: `Promise kept: “${what}”. The Street noticed.`, tone: 'good' as const, fired: true }
    : { text: `Promise broken: “${what}”. Analysts are quoting your call back at you.`, tone: 'bad' as const, fired: true };
}

function resolveSpin(s: Session, p: Pending) {
  if (!spinCaught(s, p)) return null; // the bet held: nothing comes back
  return { text: `Caught spinning: on the ${quarterTag(p.cause.quarter)} call you said “${p.cause.choice}”. It didn’t hold.`, tone: 'bad' as const, fired: true };
}

/** Promise headlines: kept (tone good) or broken (tone bad). */
function applyPromise(fx: Fx, n: Note) {
  const e = n.tone === 'good' ? PROMISE_KEPT : PROMISE_BROKEN;
  add(fx, 'credibility', e.credibility);
  add(fx, 'sentiment', e.sentiment);
}

function applySpin(fx: Fx) {
  add(fx, 'credibility', SPIN_CAUGHT.credibility);
  add(fx, 'sentiment', SPIN_CAUGHT.sentiment);
}

const PROMISE_KINDS: PromiseKind[] = ['promiseBeat', 'promiseRevenue', 'promiseMargin', 'promiseShare', 'promiseLeverage', 'promiseProgram'];
const SPIN_KINDS: SpinKind[] = ['spinBeat', 'spinRevenue', 'spinMargin', 'spinShare', 'spinLeverage', 'spinProgram', 'spinEvent'];

export const CALL_CONSEQUENCES: Record<string, ConsequenceDef> = {
  ...Object.fromEntries(PROMISE_KINDS.map((k) => [k, { resolve: (s: Session, p: Pending) => resolvePromise(s, p), apply: applyPromise }])),
  ...Object.fromEntries(SPIN_KINDS.map((k) => [k, { resolve: (s: Session, p: Pending) => resolveSpin(s, p), apply: applySpin }])),
};

/** Promises and spin from earnings calls still waiting to come due, for the Street tab. */
export function openCommitments(s: Session): { promise: boolean; text: string; due: number; said: string }[] {
  return s.pending
    .filter((p) => p.kind.startsWith('promise') || p.kind.startsWith('spin'))
    .map((p) => ({
      promise: isPromise(p.kind),
      text: isPromise(p.kind) ? promiseText(p.kind, p.data, p.fireAt) : `“${p.cause.choice}”`,
      due: targetOf(p),
      said: p.cause.title,
    }))
    .sort((a, b) => a.due - b.due);
}

