/**
 * The earnings call (M2, design doc §10). Before the call you set next quarter's guidance and your
 * tone; then two or three named analysts ask questions driven by the quarter: its results, rival
 * moves, running initiatives and consequences that came back. Each answer is candid, spin or a
 * promise, with real trade-offs. Guidance and answers move the stock and credibility today; promises
 * and spin go into the consequence queue and come due later (promises.ts).
 */
import { DEFAULT_SANDBAG } from '../engine/sim';
import type { GuideRead } from '../engine/street';
import { mean } from '../engine/metrics';
import type { CallInput, EventKind, QuarterRecord } from '../engine/types';
import { epsBridge } from '../engine/bridge';
import { Rng } from '../engine/rng';
import { industrialCompany as COMPANY } from '../data/industrial';
import { ANALYSTS, type AnalystId } from './people';
import { dollars, money, pct, quarterTag } from './format';
import { initiativeDef, initiativeTitle, quarterCost } from './initiatives';
import { rivalSpec } from './rivals';
import { unitRevenue, type PromiseKind, type SpinKind } from './promises';
import { TENURE_QUARTERS, type Session } from './session';

// ------------------------------------------------------------------ guidance and tone

export type GuideId = 'stretch' | 'plan' | 'conservative' | 'sandbag';

export interface GuideDef {
  id: GuideId;
  label: string;
  /** Shading vs your own forecast: 0.04 = guide 4% below plan. */
  sandbag: number;
  blurb: string;
}

export const GUIDES: GuideDef[] = [
  { id: 'stretch', label: 'Stretch', sandbag: -0.03, blurb: '3% above your own plan. Lifts the stock now; a likely miss next quarter.' },
  { id: 'plan', label: 'To plan', sandbag: 0, blurb: 'Your plan, no cushion. A coin flip in an ordinary quarter.' },
  { id: 'conservative', label: 'Conservative', sandbag: DEFAULT_SANDBAG, blurb: 'A small cushion under plan, as most companies guide. Your habit reads as a hold, but it can’t absorb a weak quarter.' },
  { id: 'sandbag', label: 'Sandbag', sandbag: 0.09, blurb: '9% under plan. For a quarter that looks weak. It reads as a cut, a blowout beat earns little trust, and the habit costs you multiple.' },
];
export const guideDef = (id: GuideId) => GUIDES.find((g) => g.id === id)!;
/** The guide option nearest a standing sandbag. */
export const guideFor = (sandbag: number): GuideId =>
  [...GUIDES].sort((a, b) => Math.abs(a.sandbag - sandbag) - Math.abs(b.sandbag - sandbag))[0]!.id;

export type ToneId = 'confident' | 'balanced' | 'cautious';
export const TONES: { id: ToneId; label: string; blurb: string }[] = [
  { id: 'confident', label: 'Confident', blurb: 'Lifts the stock a little. Sounds tone-deaf after a miss or a cut, and costs credibility.' },
  { id: 'balanced', label: 'Balanced', blurb: 'Neutral.' },
  { id: 'cautious', label: 'Cautious', blurb: 'Weighs on the stock today. The Street trusts a CFO who under-promises.' },
];

/** One guidance option as the Street would read it: computed by playing the quarter with that guide. */
export interface GuideOption {
  id: GuideId;
  sandbag: number;
  /** Next quarter's guided adjusted EPS. */
  nextGuidance: number;
  /** The guide the Street expects going in (your plan as it sees it, less your usual cushion). */
  view: number;
  change: number;
  read: GuideRead;
  /** Log move the guide alone causes today. */
  move: number;
}

/** What is on the table during a call (phase 'call'). */
export interface CallState {
  /** The briefing the quarter was closed from: the call re-closes it with the player's choices. */
  from: Session;
  options: GuideOption[];
}

// ------------------------------------------------------------------ answers

export type AnswerKind = 'candid' | 'spin' | 'promise';

/** A promise or spin check to schedule: it resolves in the briefing of `fireAt` (on the results of fireAt - 1). */
export interface Scheduled {
  kind: PromiseKind | SpinKind;
  fireAt: number;
  data?: number;
  unitId?: string;
}

export interface Answer {
  kind: AnswerKind;
  label: string;
  /** What it will likely do, shown under the answer. */
  note: string;
  /** The analyst's comeback once you answer. */
  reply: string;
  /** Log move in the stock today. */
  sentiment: number;
  /** Change in credibility today (0.01 = 1 point on the 0–100 score). */
  credibility: number;
  later?: Scheduled;
}

export interface Question {
  id: string;
  analyst: AnalystId;
  text: string;
  answers: Answer[];
}

/** One answered question, as logged (enough to replay the call exactly). */
export interface CallAnswerLog {
  q: string;
  analyst: AnalystId;
  kind: AnswerKind;
  label: string;
  sentiment: number;
  credibility: number;
  later?: Scheduled;
}

/** Everything decided on a call. Logged with the quarter; replays apply it as is. */
export interface CallLog {
  guide: GuideId;
  tone: ToneId;
  toneSentiment: number;
  toneCredibility: number;
  answers: CallAnswerLog[];
  /** Filled in when the quarter closes: what the guide was and how the Street read it. */
  nextGuidance?: number;
  guideChange?: number;
  read?: GuideRead;
}

export function defaultCall(sandbag: number): CallLog {
  return { guide: guideFor(sandbag), tone: 'balanced', toneSentiment: 0, toneCredibility: 0, answers: [] };
}

/** The engine's view of a call. */
export function callInput(c: CallLog): CallInput {
  return {
    sandbag: guideDef(c.guide).sandbag,
    sentiment: c.toneSentiment + c.answers.reduce((a, x) => a + x.sentiment, 0),
    credibility: c.toneCredibility + c.answers.reduce((a, x) => a + x.credibility, 0),
  };
}

export function logAnswer(q: Question, a: Answer): CallAnswerLog {
  const out: CallAnswerLog = { q: q.id, analyst: q.analyst, kind: a.kind, label: a.label, sentiment: a.sentiment, credibility: a.credibility };
  if (a.later) out.later = a.later;
  return out;
}

/**
 * The analyst Q&A and the tone choice are switched off for now (playtest, Dec 2026: the answers moved
 * the stock more than the decisions did). The call is guidance only. The question bank below is kept
 * for a later redesign; `analystQuestions` still builds it for tests.
 */
export const CALL_QA = false;

/** Tone effects, given how the quarter and the guide read. */
export function toneEffect(tone: ToneId, r: QuarterRecord, read: GuideRead): { sentiment: number; credibility: number } {
  if (!CALL_QA) return { sentiment: 0, credibility: 0 };
  const trust = 0.5 + r.credibility;
  const bad = r.surprise < 0 || read === 'cut';
  switch (tone) {
    case 'confident':
      return { sentiment: 0.01 * trust, credibility: bad ? -0.04 : 0 };
    case 'cautious':
      return { sentiment: -0.008, credibility: bad ? 0.03 : 0.02 };
    default:
      return { sentiment: 0, credibility: 0 };
  }
}

// ------------------------------------------------------------------ questions

interface Ctx {
  s: Session;
  /** Quarter reported (0-based). */
  q: number;
  r: QuarterRecord;
  yearAgo?: QuarterRecord;
  est: number;
  opt: GuideOption;
  cred: number;
  margin: number;
  tenure: number;
}

/** How each analyst bends an answer's effects. */
const MOD: Record<AnalystId, { candidCred: number; candidSent: number; spinSent: number; spinCred: number; promiseSent: number }> = {
  priya: { candidCred: 1.4, candidSent: 1, spinSent: 0.5, spinCred: 1.6, promiseSent: 0.8 },
  tom: { candidCred: 0.8, candidSent: 1.4, spinSent: 1.4, spinCred: 0.6, promiseSent: 1.3 },
  elena: { candidCred: 1.2, candidSent: 1, spinSent: 0.9, spinCred: 1.3, promiseSent: 1 },
};

const REPLY: Record<AnalystId, Record<AnswerKind, string>> = {
  priya: { candid: 'Appreciate the straight answer.', spin: 'We’ll see. I’ll check it next quarter.', promise: 'I’ll hold you to that.' },
  tom: { candid: 'Fair enough. Long story intact.', spin: 'Love to hear it. That’s the story.', promise: 'That’s the number we needed.' },
  elena: { candid: 'That matches what I hear from distributors.', spin: 'That’s not quite what your distributors tell me.', promise: 'Noted. I’ll be watching that line.' },
};

const SPIN_RISK: Record<SpinKind, string> = {
  spinBeat: 'next quarter misses',
  spinRevenue: 'revenue disappoints',
  spinMargin: 'margins don’t recover',
  spinShare: 'sales keep slipping',
  spinLeverage: 'leverage goes up',
  spinProgram: 'the program stumbles',
  spinEvent: 'another charge lands',
};

const first = (s: string) => ANALYSTS[s as AnalystId].name.split(' ')[0]!;

/** The quarter a check lands on: `k` quarters out, kept inside the tenure. Undefined if none is left. */
function dueAt(c: Ctx, k: number): number | undefined {
  const target = Math.min(c.q + k, c.tenure - 2);
  return target > c.q ? target + 1 : undefined;
}

/** Candor on an everyday question: nothing went wrong, so it proves little. */
const EASY_CANDOR = 0.015;

function candid(c: Ctx, a: AnalystId, label: string, sentiment = -0.005, credibility = 0.04): Answer {
  const m = MOD[a];
  const sent = sentiment * (sentiment < 0 ? m.candidSent : 1);
  // Candor rebuilds trust; it adds little once the Street already trusts you.
  const cred = credibility * m.candidCred * Math.max(0.15, Math.min(1, (0.95 - c.cred) / 0.45));
  const who = m.candidCred > 1.1 ? ` ${first(a)} rewards it.` : '';
  return {
    kind: 'candid',
    label,
    note: `Builds credibility.${who}${sent < -0.003 ? ' The stock may dip today.' : ''}`,
    reply: REPLY[a].candid,
    sentiment: sent,
    credibility: cred,
  };
}

function spin(c: Ctx, a: AnalystId, label: string, check?: { kind: SpinKind; k: number; data?: number; unitId?: string }, sentiment = 0.012, credibility = -0.02): Answer {
  const m = MOD[a];
  const fireAt = check ? dueAt(c, check.k) : undefined;
  const out: Answer = {
    kind: 'spin',
    label,
    note:
      `Lifts the stock a little today${a === 'tom' ? ', and Tom will run with it' : ''}. Costs some credibility${a === 'priya' ? ', more with Priya' : ''}` +
      (check && fireAt !== undefined ? `, and more if ${SPIN_RISK[check.kind]} by ${quarterTag(fireAt - 1)}.` : '.'),
    reply: REPLY[a].spin,
    sentiment: sentiment * m.spinSent * (0.5 + c.cred),
    credibility: credibility * m.spinCred,
  };
  if (check && fireAt !== undefined) {
    out.later = { kind: check.kind, fireAt };
    if (check.data !== undefined) out.later.data = check.data;
    if (check.unitId) out.later.unitId = check.unitId;
  }
  return out;
}

/** A promise answer, or nothing if no quarter is left to check it in. */
function promise(c: Ctx, a: AnalystId, label: (by: string) => string, p: { kind: PromiseKind; k: number; data?: number; unitId?: string }, sentiment = 0.028): Answer[] {
  const fireAt = dueAt(c, p.k);
  if (fireAt === undefined) return [];
  const by = quarterTag(fireAt - 1);
  const later: Scheduled = { kind: p.kind, fireAt };
  if (p.data !== undefined) later.data = p.data;
  if (p.unitId) later.unitId = p.unitId;
  return [
    {
      kind: 'promise',
      label: label(by),
      note: `Pops the stock today. Comes due ${by}: keep it and credibility rises; miss it and credibility drops hard.`,
      reply: REPLY[a].promise,
      sentiment: sentiment * MOD[a].promiseSent * (0.4 + c.cred),
      credibility: 0,
      later,
    },
  ];
}

const EVENT_NAME: Record<EventKind, string> = { litigation: 'litigation charge', recall: 'product recall', programFailure: 'failed program' };
const unitShort = (id?: string) => COMPANY.units.find((u) => u.id === id)?.short ?? 'the unit';

interface QuestionDef {
  id: string;
  /** Questions on one topic are alternatives: a call asks at most one of them. */
  topic?: string;
  /** Who asks it, in order of preference. */
  analysts: AnalystId[];
  priority(c: Ctx): number;
  build(c: Ctx, a: AnalystId): { text: string; answers: Answer[] };
}

const rivalMovesNow = (c: Ctx) => c.s.rivals.flatMap((r) => r.moves.filter((m) => m.quarter === c.q).map((m) => ({ rival: r, move: m })));
const runningPrograms = (c: Ctx) => c.s.initiatives.map((a, i) => ({ a, i })).filter(({ a }) => a.status === 'running');
const programEnd = (a: { start: number; defId: string }) => a.start + initiativeDef(a.defId).duration - 1;

/** Did buybacks, tax and one-timers make up most of a real rise in EPS? */
export const lowQuality = (r: QuarterRecord) => r.quality.growth > 0.02 && r.quality.share >= 0.5;

/** The biggest engineered source of this year's EPS growth, in words. */
function qualitySource(c: Ctx): string {
  const then = c.yearAgo?.point ?? c.s.before.at(c.q - 4)!;
  const bars = epsBridge(then, c.r.point).bars.filter((b) => b.kind === 'engineering' && b.value > 0).sort((x, y) => y.value - x.value);
  const name: Partial<Record<(typeof bars)[number]['id'], string>> = { shares: 'a smaller share count', tax: 'a lower tax rate', oneTime: 'one-time items' };
  return bars.slice(0, 2).map((b) => name[b.id]!).join(' and ') || 'not from operations';
}

/** A question is not asked again for this many quarters. */
export const QUESTION_GAP = 4;
/** Was this question asked on one of the last QUESTION_GAP calls? */
const asked = (c: Ctx, id: string) =>
  c.s.history.some((h) => h.quarter < c.q && c.q - h.quarter <= QUESTION_GAP && h.call?.answers.some((a) => a.q === id));

/** Beating your own guide by this much is a big cushion, not a good quarter. */
export const SANDBAG_BEAT = 0.055;
/** Quarters of it the Street wants to see, of the last four, before it says so. */
export const SANDBAG_EVIDENCE = 3;
/** Your beats over your own guide, in the recent quarters where they were big. */
export function sandbagEvidence(records: QuarterRecord[]): number[] {
  return records
    .slice(-4)
    .map((r) => (r.income.adjustedEps - r.guidance) / Math.max(0.02, Math.abs(r.guidance)))
    .filter((x) => x >= SANDBAG_BEAT);
}

const QUESTIONS: QuestionDef[] = [
  {
    id: 'miss',
    topic: 'miss',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.r.surprise < 0 ? 5 : 0),
    build: (c, a) => ({
      text: `“${dollars(c.r.income.adjustedEps)} against a Street at ${dollars(c.r.consensus)}. That’s a miss ${c.r.income.adjustedEps < c.r.guidance ? 'on your own guide' : 'against the Street'}. What changed inside the quarter, and why should we trust the next one?”`,
      answers: [
        candid(c, a, 'Own it: we planned the quarter badly', -0.006, 0.05),
        spin(c, a, 'Timing: orders slipped into next quarter', { kind: 'spinBeat', k: 1 }),
        ...promise(c, a, (by) => `Commit: we beat the ${by} guide`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'missAgain',
    topic: 'miss',
    analysts: ['elena', 'priya'],
    priority: (c) => (c.r.surprise < 0 && asked(c, 'miss') ? 4.9 : 0),
    build: (c, a) => ({
      text: `“That’s another miss inside a year: ${dollars(c.r.income.adjustedEps)}, and we were at ${dollars(c.r.consensus)}. Is the problem the business, or the forecast?”`,
      answers: [
        candid(c, a, 'The forecast. We’re changing how we build it', -0.006, 0.05),
        spin(c, a, 'Neither. Two bad breaks in a row', { kind: 'spinBeat', k: 1 }),
        ...promise(c, a, (by) => `Commit: no miss in ${by}`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'missPattern',
    topic: 'miss',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.r.surprise < 0 && asked(c, 'missAgain') ? 4.8 : 0),
    build: (c, a) => ({
      text: '“This is becoming a pattern. What would you tell a holder who is thinking of selling today?”',
      answers: [candid(c, a, 'I’d understand it. We have to earn this back', -0.008, 0.06), spin(c, a, 'They’d be selling at the bottom', { kind: 'spinBeat', k: 2 }, 0.014)],
    }),
  },
  {
    id: 'missFix',
    topic: 'miss',
    analysts: ['elena', 'priya'],
    priority: (c) => (c.r.surprise < 0 && asked(c, 'missPattern') ? 4.7 : 0),
    build: (c, a) => ({
      text: `“${dollars(c.r.income.adjustedEps)}, short again. Name one thing you’re doing differently from last quarter.”`,
      answers: [
        candid(c, a, 'We’re cutting the plan to what we can hit', -0.006, 0.05),
        spin(c, a, 'The plan is right. It needs time', { kind: 'spinBeat', k: 2 }),
        ...promise(c, a, (by) => `Judge us on ${by}: we beat it`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'missBoard',
    topic: 'miss',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.r.surprise < 0 && asked(c, 'missFix') ? 4.6 : 0),
    build: (c, a) => ({
      text: '“Five misses in a little over a year. What does the board say when you show them these numbers?”',
      answers: [candid(c, a, 'What you’d expect. They want it fixed, and so do I', -0.007, 0.06), spin(c, a, 'They’re fully behind the plan', { kind: 'spinBeat', k: 1 })],
    }),
  },
  {
    id: 'event',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.r.events.length > 0 ? 4.5 : 0),
    build: (c, a) => {
      const e = c.r.events[0]!;
      return {
        text: `“The ${EVENT_NAME[e.kind]} cost ${money(e.charge + e.impairment)}. Is that the end of it, or should we model more?”`,
        answers: [
          candid(c, a, 'The reserve may grow; we’ll update you', -0.008, 0.05),
          spin(c, a, 'One-time, and fully behind us', { kind: 'spinEvent', k: 3 }, 0.015),
        ],
      };
    },
  },
  {
    // EPS grew, but mostly from the share count, the tax rate or one-timers (engine/bridge.ts epsQuality).
    id: 'epsQuality',
    analysts: ['priya', 'elena'],
    priority: (c) => (lowQuality(c.r) ? 4.2 : 0),
    build: (c, a) => {
      const x = c.r.quality;
      return {
        text: `“EPS is up ${pct(x.growth, 0)} on last year, but by my math ${x.share >= 0.995 ? 'all' : pct(x.share, 0)} of that is ${qualitySource(c)}. Where is the growth in the business itself?”`,
        answers: [
          candid(c, a, 'Fair. Operations have to carry more of it', -0.006, 0.045),
          spin(c, a, 'EPS is EPS, and capital returns are part of the story', { kind: 'spinRevenue', k: 2, data: 0 }, 0.01, -0.03),
          ...promise(c, a, (by) => `Revenue grows 2% by ${by}`, { kind: 'promiseRevenue', k: 3, data: c.r.income.revenue * 1.02 }),
        ],
      };
    },
  },
  {
    id: 'guideCut',
    topic: 'guideCut',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.opt.read === 'cut' ? 4 : 0),
    build: (c, a) => ({
      text: `“You’re guiding ${dollars(c.opt.nextGuidance)}, below where we were. Is that conservatism, or is the business slowing?”`,
      answers: [
        candid(c, a, 'The business is slower than we planned', -0.008, 0.05),
        spin(c, a, 'Pure conservatism. We expect to beat it', { kind: 'spinBeat', k: 1 }),
        ...promise(c, a, (by) => `Growth is back by ${by}`, { kind: 'promiseRevenue', k: 3, data: c.r.income.revenue * 1.02 }),
      ],
    }),
  },
  {
    id: 'guideCutAgain',
    topic: 'guideCut',
    analysts: ['elena', 'priya'],
    priority: (c) => (c.opt.read === 'cut' && asked(c, 'guideCut') ? 3.9 : 0),
    build: (c, a) => ({
      text: `“${dollars(c.opt.nextGuidance)}. You’ve lowered the bar again. How do we know this is the last cut?”`,
      answers: [
        candid(c, a, 'You don’t. We guide to what we see', -0.007, 0.05),
        spin(c, a, 'This is the floor', { kind: 'spinBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'revenueMiss',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.r.surprise >= 0 && c.r.income.revenue < c.est * 0.995 ? 4 : 0),
    build: (c, a) => ({
      text: `“You beat on EPS but revenue came in ${money(c.est - c.r.income.revenue)} light. How much of the beat is cost, and how much is real demand?”`,
      answers: [
        candid(c, a, 'Own it: costs carried us, volume was soft', -0.006, 0.04),
        spin(c, a, 'Point to the order book: demand is there', { kind: 'spinRevenue', k: 1, data: 0 }),
        ...promise(c, a, (by) => `Revenue grows 2% by ${by}`, { kind: 'promiseRevenue', k: 2, data: c.r.income.revenue * 1.02 }),
      ],
    }),
  },
  {
    id: 'margin',
    analysts: ['elena', 'priya'],
    priority: (c) => {
      if (!c.yearAgo) return 0;
      const before = c.yearAgo.income.adjustedEbitda / c.yearAgo.income.revenue;
      return before - c.margin > 0.005 ? 3.5 : 0;
    },
    build: (c, a) => {
      const before = c.yearAgo!.income.adjustedEbitda / c.yearAgo!.income.revenue;
      return {
        text: `“EBITDA margin is ${pct(c.margin, 1)}, down from ${pct(before, 1)} a year ago. Input costs, price or mix, and when does it come back?”`,
        answers: [
          candid(c, a, 'Input costs. Pricing catches up over the year', -0.004, 0.04),
          spin(c, a, 'Mix, and it’s already turning', { kind: 'spinMargin', k: 2, data: c.margin + 0.003 }),
          ...promise(c, a, (by) => `Margin back to ${pct(before - 0.002, 1)} by ${by}`, { kind: 'promiseMargin', k: 3, data: before - 0.002 }),
        ],
      };
    },
  },
  {
    id: 'rivalCut',
    analysts: ['elena', 'tom'],
    priority: (c) => (rivalMovesNow(c).some((x) => x.move.kind === 'priceCut' || x.move.kind === 'undercut') ? 3.5 : 0),
    build: (c, a) => {
      const m = rivalMovesNow(c).find((x) => x.move.kind === 'priceCut' || x.move.kind === 'undercut')!;
      const u = m.move.unitId;
      const now = unitRevenue(c.s, c.q, u);
      return {
        text: `“${rivalSpec(m.rival.id).short} just cut prices in ${unitShort(u)}. Do you follow them down, or give up share?”`,
        answers: [
          candid(c, a, 'We hold price and accept some share loss', -0.005, 0.035),
          spin(c, a, 'Our customers buy on quality, not price', { kind: 'spinShare', k: 2, data: now * 0.99, ...(u ? { unitId: u } : {}) }),
          ...promise(c, a, (by) => `${unitShort(u)} sales hold at ${money(now)} through ${by}`, { kind: 'promiseShare', k: 2, data: now, ...(u ? { unitId: u } : {}) }),
        ],
      };
    },
  },
  {
    id: 'rivalWin',
    analysts: ['elena', 'priya'],
    priority: (c) => (rivalMovesNow(c).some((x) => ['wonBusiness', 'courting', 'poachTalent', 'acquired'].includes(x.move.kind)) ? 3 : 0),
    build: (c, a) => {
      const m = rivalMovesNow(c).find((x) => ['wonBusiness', 'courting', 'poachTalent', 'acquired'].includes(x.move.kind))!;
      const name = rivalSpec(m.rival.id).short;
      const what = m.move.kind === 'poachTalent' ? 'hiring your engineers' : m.move.kind === 'acquired' ? 'buying the business you passed on' : 'picking off your customers';
      const now = unitRevenue(c.s, c.q);
      return {
        text: `“${name} has been ${what}. Is this a pattern, and what are you doing about it?”`,
        answers: [
          candid(c, a, 'It hurt. Here’s what we’re changing', -0.004, 0.035),
          spin(c, a, 'One-off. Nothing we wanted to keep', { kind: 'spinShare', k: 2, data: now * 0.985 }),
        ],
      };
    },
  },
  {
    id: 'leverage',
    analysts: ['elena', 'priya'],
    priority: (c) => (c.r.netDebtToEbitda > 2.3 ? 3 : 0),
    build: (c, a) => ({
      text: `“Net debt is ${c.r.netDebtToEbitda.toFixed(1)}x EBITDA. What’s the plan if the cycle turns?”`,
      answers: [
        candid(c, a, 'Paying it down comes first', -0.004, 0.04),
        spin(c, a, 'We’re comfortable through a full cycle', { kind: 'spinLeverage', k: 4, data: c.r.netDebtToEbitda }),
        ...promise(c, a, (by) => `Below 2.0x by ${by}`, { kind: 'promiseLeverage', k: 4, data: 2 }),
      ],
    }),
  },
  {
    id: 'programSpend',
    analysts: ['priya', 'elena'],
    priority: (c) => {
      const run = runningPrograms(c);
      if (!run.length || (c.s.state.street.lastInvestment ?? 0) <= 0) return 0;
      return c.r.surprise < 0 ? 3.5 : 2.5;
    },
    build: (c, a) => {
      const { a: prog, i } = runningPrograms(c)[0]!;
      const end = programEnd(prog);
      // This program's own running cost, not every program's together (nor its upfront cost).
      const cost = quarterCost({ ...c.s, quarter: c.q }, prog, Math.max(1, c.q - prog.start)).opex;
      return {
        text: `“You’re spending ${money(cost)} a quarter on ${initiativeTitle(prog).toLowerCase()}. When do we see a return?”`,
        answers: [
          candid(c, a, `It costs EPS until ${quarterTag(end)}, then it pays`, -0.005, 0.04),
          spin(c, a, 'The payback is already showing', { kind: 'spinProgram', k: Math.max(1, end - c.q), data: i }),
          ...(end - c.q >= 1 && end <= c.tenure - 2
            ? promise(c, a, (by) => `It delivers on plan by ${by}`, { kind: 'promiseProgram', k: end - c.q, data: i })
            : []),
        ],
      };
    },
  },
  {
    id: 'programUpside',
    analysts: ['tom'],
    priority: (c) => (runningPrograms(c).length && c.r.surprise >= 0 ? 2 : 0),
    build: (c, a) => {
      const { a: prog, i } = runningPrograms(c).at(-1)!;
      const end = programEnd(prog);
      return {
        text: `“${initiativeTitle(prog)} sounds exciting. How big can it get? Give us a number.”`,
        answers: [
          candid(c, a, 'Plan numbers only, nothing more', -0.003, 0.025),
          spin(c, a, 'Bigger than the plan we showed you', { kind: 'spinProgram', k: Math.max(1, end - c.q), data: i }, 0.015),
        ],
      };
    },
  },
  {
    id: 'guideRaise',
    analysts: ['tom', 'elena'],
    priority: (c) => (c.opt.read === 'raise' ? 3 : 0),
    build: (c, a) => ({
      text: `“You’re guiding ${dollars(c.opt.nextGuidance)}, ahead of us. Is there still cushion in that number?”`,
      answers: [
        candid(c, a, 'It’s what we see. No more, no less', -0.003, 0.03),
        spin(c, a, 'There’s upside to it', { kind: 'spinBeat', k: 1 }, 0.014),
        ...promise(c, a, (by) => `We beat the raised guide in ${by}`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'sandbag',
    analysts: ['priya'],
    // Only with the evidence in: three of the last four quarters well over your own guide.
    priority: (c) => (sandbagEvidence(c.s.records).length >= SANDBAG_EVIDENCE ? 3 : 0),
    build: (c, a) => ({
      text: `“You’ve beaten your own guide by about ${pct(mean(sandbagEvidence(c.s.records)), 0)} in ${sandbagEvidence(c.s.records).length === 4 ? 'each of the last four quarters' : 'three of the last four quarters'}. Why should we take the guide seriously?”`,
      answers: [
        candid(c, a, 'Fair. We’ll guide closer to plan', 0, 0.05),
        spin(c, a, 'We just keep executing', undefined, 0.01, -0.025),
      ],
    }),
  },
  {
    id: 'cameBack',
    analysts: ['priya', 'elena'],
    priority: (c) => (c.s.notes.some((n) => n.quarter === c.q && n.tone === 'bad' && n.fired) ? 3 : 0),
    build: (c, a) => {
      const n = c.s.notes.find((x) => x.quarter === c.q && x.tone === 'bad' && x.fired)!;
      return {
        text: `“${n.text} Is there more of that coming?”`,
        answers: [candid(c, a, 'Maybe. Here’s what we’re watching', -0.005, 0.04), spin(c, a, 'No. That chapter is closed', { kind: 'spinEvent', k: 2 })],
      };
    },
  },
  {
    id: 'demand',
    analysts: ['tom'],
    priority: (c) => (c.r.bookToBill > 1.02 ? 2 : 0),
    build: (c, a) => ({
      text: `“Bookings ran ${pct(c.r.bookToBill - 1, 0)} ahead of revenue. Is demand accelerating?”`,
      answers: [
        candid(c, a, 'Partly customers ordering early', -0.003, 0.03),
        spin(c, a, 'Accelerating across every unit', { kind: 'spinRevenue', k: 1, data: c.r.income.revenue }, 0.015),
        ...promise(c, a, (by) => `Revenue up 3% by ${by}`, { kind: 'promiseRevenue', k: 2, data: c.r.income.revenue * 1.03 }),
      ],
    }),
  },
  {
    id: 'macro',
    analysts: ['elena', 'tom'],
    priority: (c) => (c.r.regime === 'late' || c.r.regime === 'recession' ? 2.5 : 0),
    build: (c, a) => ({
      text:
        c.r.regime === 'recession'
          ? '“Orders across the sector are falling. How deep does this go for you, and what are you cutting?”'
          : '“Rates are up and orders are softening across the sector. How are you positioned for a turn?”',
      answers: [
        candid(c, a, 'Orders are slowing; we’re planning for it', -0.007, 0.04),
        spin(c, a, 'We don’t see a slowdown in our book', { kind: 'spinRevenue', k: 2, data: c.r.income.revenue }),
        ...promise(c, a, (by) => `Margin holds at ${pct(c.margin - 0.005, 1)} through ${by}`, { kind: 'promiseMargin', k: 3, data: c.margin - 0.005 }),
      ],
    }),
  },
  {
    id: 'peers',
    analysts: ['tom', 'priya'],
    priority: (c) => {
      const me = c.s.state.tsrUnits * c.s.state.street.price / c.s.state.initialPrice;
      const peers = c.s.rivals.reduce((a, r) => a + (r.prices[c.q + 1] ?? r.prices.at(-1)!) / r.prices[0]!, 0) / Math.max(1, c.s.rivals.length);
      return c.q >= 3 && me < peers * 0.9 ? 2 : 0;
    },
    build: (c, a) => ({
      text: '“The stock is trailing the peer group. What closes the gap?”',
      answers: [
        candid(c, a, 'We’re investing now; judge us in a year', -0.003, 0.03),
        spin(c, a, 'The market will come around to our story', undefined, 0.012, -0.02),
      ],
    }),
  },
  {
    id: 'outlook',
    analysts: ['elena', 'priya', 'tom'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Walk us through next quarter by unit. Anything we should know that isn’t in the guide?”',
      answers: [
        candid(c, a, 'Nothing beyond the guide. Steady as planned', 0, 0.02),
        spin(c, a, 'Every unit is getting stronger', { kind: 'spinRevenue', k: 1, data: c.r.income.revenue }),
        ...promise(c, a, (by) => `Revenue up 1% in ${by}`, { kind: 'promiseRevenue', k: 1, data: c.r.income.revenue * 1.01 }),
      ],
    }),
  },
  {
    id: 'capital',
    analysts: ['tom', 'elena', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Where does the next dollar go: the pipeline, buybacks or a deal?”',
      answers: [
        candid(c, a, 'Fund the plan and the dividend. No surprises', 0.002, 0.02),
        spin(c, a, 'We have a deep pipeline of deals', undefined, 0.01, -0.02),
      ],
    }),
  },
  {
    id: 'pricePower',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“How much of this year’s growth is price, and how much more can you take before customers push back?”',
      answers: [
        candid(c, a, 'Most of the easy price is behind us', -0.003, EASY_CANDOR),
        spin(c, a, 'Customers pay for quality. There’s room left', { kind: 'spinRevenue', k: 2, data: c.r.income.revenue }),
        ...promise(c, a, (by) => `Margin holds at ${pct(c.margin - 0.003, 1)} through ${by}`, { kind: 'promiseMargin', k: 2, data: c.margin - 0.003 }),
      ],
    }),
  },
  {
    id: 'pipeline',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“What’s in the R&D pipeline that we can’t see yet, and when does it reach revenue?”',
      answers: [
        candid(c, a, 'Two or three years out. Some of it will fail', -0.003, EASY_CANDOR),
        spin(c, a, 'The best pipeline this company has had', { kind: 'spinRevenue', k: 3, data: c.r.income.revenue * 1.01 }, 0.014),
      ],
    }),
  },
  {
    id: 'weakUnit',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Three businesses, one management team. Which one would you worry about if you were me?”',
      answers: [
        candid(c, a, `${unitLabel('consumer')}. It’s a mature market`, -0.004, EASY_CANDOR),
        spin(c, a, 'None of them. The mix is the strength', { kind: 'spinRevenue', k: 2, data: c.r.income.revenue }),
        ...promise(c, a, (by) => `None. Add them up and we beat ${by}`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'cashFlow',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Talk about cash. How much of your earnings turn into free cash flow, and does that hold?”',
      answers: [
        candid(c, a, 'Working capital moves it around quarter to quarter', -0.002, EASY_CANDOR),
        spin(c, a, 'Cash follows earnings. Always has', undefined, 0.009, -0.02),
        ...promise(c, a, (by) => `Net debt stays under ${Math.max(1.5, c.r.netDebtToEbitda + 0.2).toFixed(1)}x through ${by}`, { kind: 'promiseLeverage', k: 3, data: Math.max(1.5, c.r.netDebtToEbitda + 0.2) }, 0.012),
      ],
    }),
  },
  {
    id: 'labor',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“What are you seeing in wages and hiring? Can you keep the people you need?”',
      answers: [
        candid(c, a, 'It’s our tightest cost line. We pay to keep the best', -0.003, EASY_CANDOR),
        spin(c, a, 'No trouble at all. People want to work here', undefined, 0.009, -0.02),
        ...promise(c, a, (by) => `Wages are in the plan. We beat ${by}`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'inputs',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Where are raw materials heading, and how fast can you pass a move through?”',
      answers: [
        candid(c, a, 'We lag costs by a quarter or two', -0.003, EASY_CANDOR),
        spin(c, a, 'We’re hedged. It won’t touch margins', { kind: 'spinMargin', k: 2, data: c.margin - 0.002 }),
        ...promise(c, a, (by) => `It’s covered. We beat our number for ${by}`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'customers',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Your distributors sound careful with inventory. What are they telling you?”',
      answers: [
        candid(c, a, 'They’re ordering closer to need', -0.004, EASY_CANDOR),
        spin(c, a, 'They’re leaning in with us', { kind: 'spinRevenue', k: 1, data: c.r.income.revenue }),
        ...promise(c, a, (by) => `Revenue holds at ${money(c.r.income.revenue)} in ${by}`, { kind: 'promiseRevenue', k: 2, data: c.r.income.revenue }),
      ],
    }),
  },
  {
    id: 'deals',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Bankers say the sector is full of bolt-ons for sale. What’s your discipline on price?”',
      answers: [
        candid(c, a, 'We walk away more often than we buy', 0.001, EASY_CANDOR),
        spin(c, a, 'We always find the good ones first', undefined, 0.01, -0.02),
        ...promise(c, a, (by) => `We don’t need one. We beat ${by} on our own`, { kind: 'promiseBeat', k: 1 }),
      ],
    }),
  },
  {
    id: 'longTerm',
    analysts: ['elena', 'tom', 'priya'],
    priority: () => 1,
    build: (c, a) => ({
      text: '“Skip the quarter. What does this company look like in three years?”',
      answers: [
        candid(c, a, 'A little bigger and a little better. No moonshots', -0.002, EASY_CANDOR),
        spin(c, a, 'You won’t recognize it', { kind: 'spinRevenue', k: 4, data: c.r.income.revenue * 1.03 }, 0.014),
        ...promise(c, a, (by) => `Revenue is 4% higher by ${by}`, { kind: 'promiseRevenue', k: 4, data: c.r.income.revenue * 1.04 }),
      ],
    }),
  },
];

function context(s: Session, opt: GuideOption): Ctx {
  const q = s.quarter - 1;
  const r = s.records[q]!;
  const c: Ctx = {
    s,
    q,
    r,
    est: s.revenueEstimates[q] ?? r.income.revenue,
    opt,
    cred: r.credibility,
    margin: r.income.adjustedEbitda / Math.max(1, r.income.revenue),
    tenure: TENURE_QUARTERS,
  };
  if (q >= 4) c.yearAgo = s.records[q - 4]!;
  return c;
}

/**
 * The call's questions: two, or three when the quarter gives the analysts a lot to ask about. Each
 * from a different analyst, the most pressing first, and none asked in the last QUESTION_GAP quarters. Answer order is shuffled (deterministically),
 * so the first answer is not always the same kind.
 */
export function callQuestions(s: Session, guide: GuideId): Question[] {
  return CALL_QA ? analystQuestions(s, guide) : [];
}

/** The question bank's pick for this quarter, whether or not the Q&A is switched on. */
export function analystQuestions(s: Session, guide: GuideId): Question[] {
  const opt = s.call?.options.find((o) => o.id === guide);
  if (!opt || s.records.length === 0) return [];
  const c = context(s, opt);
  const rng = new Rng(s.seed * 5023 + c.q * 389 + 11);
  const ranked = QUESTIONS.map((d) => ({ d, p: d.priority(c), jitter: rng.next() }))
    .filter((x) => x.p > 0 && !asked(c, x.d.id))
    .sort((a, b) => b.p - a.p || a.jitter - b.jitter);
  const big = ranked.filter((x) => x.p >= 3).length;
  const count = ranked[0] && ranked[0].p >= 4 && big >= 2 ? 3 : big >= 3 ? 3 : 2;
  const used = new Set<AnalystId>();
  const topics = new Set<string>();
  const out: Question[] = [];
  for (const { d } of ranked) {
    if (out.length >= count) break;
    if (d.topic && topics.has(d.topic)) continue;
    const a = d.analysts.find((x) => !used.has(x));
    if (!a) continue;
    used.add(a);
    if (d.topic) topics.add(d.topic);
    const built = d.build(c, a);
    const answers = [...built.answers];
    for (let i = answers.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [answers[i], answers[j]] = [answers[j]!, answers[i]!];
    }
    out.push({ id: d.id, analyst: a, text: built.text, answers });
  }
  return out;
}

export const unitLabel = (id?: string) => COMPANY.units.find((u) => u.id === id)?.name ?? '';
