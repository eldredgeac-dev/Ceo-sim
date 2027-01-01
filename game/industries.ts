/**
 * Industries the company doesn't know (design doc §7.5): how far each is from what you do, how each one plays, what
 * related units give each other, and what the Street and your board make of a company that does a bit of everything.
 * Every draw is fixed by the seed.
 */
import { INDUSTRIES, NEW_IDEAS, NEW_LARGE, NEW_MID, type Industry, type IndustryId } from '../data/industries';
import { defaultStreetParams as STREET } from '../data/industrial';
import { clamp } from '../engine/metrics';
import { standingTotal } from '../engine/standing';
import type { BusinessUnitConfig, CompanyState } from '../engine/types';
import { craft } from './skills';
import { normalOf, uniformOf } from './execs';
import { add, flag, shock, type Fx, type Note } from './fx';
import type { Session } from './session';
import { ownedUnits, shortOf } from './units';

const OF: Record<string, IndustryId> = Object.fromEntries([...NEW_MID, ...NEW_LARGE].map((t) => [t.unit.id, t.industry!]).concat(NEW_IDEAS.map((v) => [v.unit.id, v.industry!])));
/** The new industry a unit is in, if it is in one. */
export const industryOf = (unitId?: string): Industry | undefined => (unitId && OF[unitId] ? INDUSTRIES[OF[unitId]] : undefined);

export type Steps = 0 | 1 | 2 | 3;
export const FAR_LABEL: Record<Steps, string> = { 0: 'You know this', 1: 'Next door', 2: 'A long way off', 3: 'Another world' };
export interface Distance {
  steps: Steps;
  label: string;
  /** What you own that helps, in words. */
  helps: string[];
}
/** How far an industry is from everything else you own. */
export function distanceTo(state: CompanyState, x: Industry, but?: string): Distance {
  const held = ownedUnits(state).filter((u) => u.id !== but);
  if (held.some((u) => OF[u.id] === x.id)) return { steps: 0, label: FAR_LABEL[0], helps: ['You already run one like it'] };
  const near = x.near.filter((n) => held.some((u) => u.id === n.id || OF[u.id] === n.id));
  const steps = Math.max(1, x.far - near.length) as Steps;
  return { steps, label: FAR_LABEL[steps], helps: near.map((n) => n.why) };
}
/** The same for a unit you own or could: 0 for anything in the trades you grew up in. */
export function stepsTo(state: CompanyState, unitId?: string): Steps {
  const x = industryOf(unitId);
  return x ? distanceTo(state, x, unitId).steps : 0;
}

/** The units that have little to do with the rest. */
export const strangers = (state: CompanyState): BusinessUnitConfig[] => ownedUnits(state).filter((u) => stepsTo(state, u.id) >= 2);
/** What each takes from the team on top of being one more unit: points of capacity, and head-office costs as a share of the company's sales. */
export const STRANGER_ATTENTION = 8;
export const STRANGER_OVERHEAD = 0.0008;

// ------------------------------------------------------------------ luck

/** How a move turns out once you are in: unknowable before, and wilder the further you go. Growth a year, from its third quarter on. */
const FATE = 0.008;
export const fateOf = (seed: number, unitId: string, steps: Steps): number => {
  const z = clamp(normalOf(`${seed}|fate|${unitId}`), -2, 2);
  return FATE * steps * (z > 0 ? 1.5 * z : z);
};
export const withFate = (u: BusinessUnitConfig, seed: number, steps: Steps, quarter: number): BusinessUnitConfig =>
  steps ? { ...u, turns: [...(u.turns ?? []), { at: quarter + 3, by: fateOf(seed, u.id, steps) }] } : u;

// ------------------------------------------------------------------ people

/** Quarters until anyone has learned a new industry. */
const LEARNED = 12;
const sinceOf = (u: BusinessUnitConfig) => u.launched ?? u.joined?.quarter ?? 0;
/** Does whoever runs it know the industry? The people you bought it with do, and so does an outsider. Your own people have to learn. */
export function knows(s: Pick<Session, 'team' | 'state' | 'quarter' | 'neutralTeam'>, unitId: string): boolean {
  const u = s.state.config.units.find((x) => x.id === unitId);
  const p = s.team.presidents?.[unitId];
  if (!u || !industryOf(unitId) || s.neutralTeam || s.quarter - sinceOf(u) >= LEARNED) return true;
  if (!p) return !!u.joined;
  return p.from === 'deputy' ? !!u.joined : p.from !== 'bench';
}
/** What a leader who is learning on the job costs each quarter, for each step away: customers, and margin. */
const LEARNING = { share: 0.003, margin: 0.001 };

// ------------------------------------------------------------------ how each one plays

type Kind = 'fateUp' | 'fateDown' | 'aeroWon' | 'aeroLost' | 'healthYes' | 'healthHeld' | 'softCopied' | 'cloudWar' | 'cloudRush' | 'powerUp' | 'powerDown' | 'creditCrunch';
export interface IndustryNews {
  kind: Kind;
  unitId: string;
  text: string;
  tone: 'good' | 'bad';
}
const roll = (s: Pick<Session, 'seed'>, unitId: string, q: number, what: string) => uniformOf(`${s.seed}|industry|${unitId}|${q}|${what}`);
/** The price of power, in swings around its usual level: a long wave with noise on it. */
const powerPrice = (seed: number, q: number) => 0.9 * Math.sin(2 * Math.PI * (q / 14 + uniformOf(`${seed}|power`))) + 0.45 * clamp(normalOf(`${seed}|power|${q}`), -2, 2);
const POWER_MARGIN = 0.045;
const CRISIS_GAP = 10;

/** Odds the next contract or verdict goes your way: better with money behind it and a strong leader. */
export function industryOdds(s: Session, unitId: string): number | null {
  const x = industryOf(unitId);
  if (x?.id !== 'aero' && x?.id !== 'health') return null;
  const posture = s.book[unitId]?.posture;
  const p = s.team.presidents?.[unitId];
  return clamp(0.57 + (posture === 'invest' ? 0.14 : posture === 'harvest' ? -0.18 : 0) + (p && !s.neutralTeam ? 0.005 * (craft(p) - 60) : 0) - (knows(s, unitId) ? 0 : 0.12), 0.15, 0.9);
}

/** When the next contract or verdict is due: the first quarter after this one that brings it. */
export function nextTest(s: Session, unitId: string): number | null {
  const x = industryOf(unitId);
  const u = s.state.config.units.find((y) => y.id === unitId);
  if (!u || (x?.id !== 'aero' && x?.id !== 'health')) return null;
  const [every, first] = x.id === 'aero' ? [8, 3] : [6, 4];
  let k = s.quarter + 1 - sinceOf(u);
  while (k < first || k % every !== first) k++;
  return sinceOf(u) + k;
}

/** What happens in your new industries this quarter, known as it opens. */
export function industryNews(s: Session): IndustryNews[] {
  const out: IndustryNews[] = [];
  for (const u of ownedUnits(s.state)) {
    const x = industryOf(u.id);
    const k = s.quarter - sinceOf(u);
    if (!x || k < 1) continue;
    const turn = u.turns?.at(-1);
    const say = (kind: Kind, tone: 'good' | 'bad', text: string) => out.push({ kind, unitId: u.id, tone, text });
    const invest = s.book[u.id]?.posture === 'invest';
    const odds = industryOdds(s, u.id) ?? 0;
    // A year in, you learn what you really got.
    if (k === 4 && turn && Math.abs(turn.by) >= 0.008) say(turn.by > 0 ? 'fateUp' : 'fateDown', turn.by > 0 ? 'good' : 'bad', turn.by > 0 ? `${u.short} is turning out better than anyone told you. It is growing ${turn.by > 0.025 ? 'much ' : ''}faster than planned.` : `${u.short} isn’t the business you thought. It is growing ${turn.by < -0.025 ? 'much ' : ''}more slowly than planned.`);
    if (x.id === 'aero' && k % 8 === 3) {
      if (roll(s, u.id, s.quarter, 'contract') < odds) say('aeroWon', 'good', `${u.short} won a plane maker’s next contract. Its sales rise over the coming year.`);
      else say('aeroLost', 'bad', `${u.short} lost a big contract to a rival. Its sales fall over the coming year.`);
    }
    if (x.id === 'health' && k % 6 === 4) {
      if (roll(s, u.id, s.quarter, 'verdict') < odds) say('healthYes', 'good', `The regulator cleared ${u.short}’s new product. Hospitals are ordering.`);
      else say('healthHeld', 'bad', `The regulator is holding ${u.short}’s new product for a year. Hospitals buy from others meanwhile.`);
    }
    if (x.id === 'software' && roll(s, u.id, s.quarter, 'copied') < (invest ? 0.035 : 0.075)) say('softCopied', 'bad', `A rival copied ${u.short}’s best feature and gives it away. Some customers are leaving.`);
    if (x.id === 'cloud') {
      const r = roll(s, u.id, s.quarter, 'cloud');
      if (r < 0.06) say('cloudWar', 'bad', `The cloud giants cut prices. ${u.short} has to follow.`);
      else if (r > 0.93) say('cloudRush', 'good', `A rush for computing: ${u.short} signs its biggest customer yet.`);
    }
    if (x.id === 'energy') {
      const move = powerPrice(s.seed, s.quarter) - powerPrice(s.seed, s.quarter - 1);
      if (Math.abs(move) > 0.75) say(move > 0 ? 'powerUp' : 'powerDown', move > 0 ? 'good' : 'bad', move > 0 ? `Power prices jumped. ${u.short} earns more on every hour it sells.` : `Power prices fell hard, and ${u.short}’s profit with them.`);
    }
    if (x.id === 'finance' && s.state.regime === 'recession' && (s.flags.crunchUntil ?? -1) < s.quarter) say('creditCrunch', 'bad', `The recession is here, and ${u.short}’s borrowers are falling behind. Bad loans eat most of its profit.`);
  }
  return out;
}

/** The same as headlines for the briefing. They come back in the results under their own name. */
export const industryNotes = (s: Session): Note[] =>
  industryNews(s).map((n) => ({ kind: n.kind, quarter: s.quarter, text: n.text, tone: n.tone, fired: true, unitId: n.unitId, cause: { quarter: Math.max(0, sinceOf(s.state.config.units.find((u) => u.id === n.unitId)!)), title: `Going into ${industryOf(n.unitId)!.name.toLowerCase()}`, choice: shortOf(n.unitId) } }));

/** What each piece of news does to the unit. */
const HITS: Record<Kind, { share?: number; margin?: number; lasting?: number }> = {
  fateUp: {},
  fateDown: {},
  aeroWon: { share: -0.13 },
  aeroLost: { share: 0.12 },
  healthYes: { share: -0.07 },
  healthHeld: { share: 0.045 },
  softCopied: { share: 0.04, margin: -0.02 },
  cloudWar: { lasting: -0.025 },
  cloudRush: { share: -0.07 },
  powerUp: {},
  powerDown: {},
  creditCrunch: { margin: -0.24 },
};
export function applyNews(fx: Fx, n: Note): void {
  const h = HITS[n.kind as Kind];
  if (!h || !n.unitId) return;
  const invest = fx.s.book[n.unitId]?.posture === 'invest';
  if (h.share) shock(fx, n.unitId, 'shareLoss', h.share);
  // Lending fast in good years means worse loans in the bad one.
  if (h.margin) shock(fx, n.unitId, 'margin', h.margin * (n.kind === 'creditCrunch' && invest ? 1.3 : 1));
  if (h.lasting) shock(fx, n.unitId, 'marginGain', h.lasting);
  if (n.kind === 'creditCrunch') flag(fx, 'crunchUntil', fx.s.quarter + CRISIS_GAP);
}

// ------------------------------------------------------------------ together

/** Pairs of your units that help each other. */
export function pairs(state: CompanyState): { a: string; b: string; why: string }[] {
  const held = ownedUnits(state);
  return held.flatMap((u) => (industryOf(u.id)?.near ?? []).flatMap((n) => held.filter((h) => h.id !== u.id && (h.id === n.id || OF[h.id] === n.id)).map((h) => ({ a: u.id, b: h.id, why: n.why }))))
    .filter((p, i, all) => all.findIndex((q) => (q.a === p.a && q.b === p.b) || (q.a === p.b && q.b === p.a)) === i);
}
/** What a pair adds to each, a quarter, over its first two years together: customers, and margin. */
const TOGETHER = { share: 0.004, margin: 0.0015, quarters: 8 };
/** Software nobody invests in loses customers every quarter. */
const STALE = 0.007;

/** What running your new industries does to a quarter, beyond the news. */
export function runIndustries(fx: Fx): void {
  const s = fx.s;
  const held = ownedUnits(s.state);
  if (!held.some((u) => industryOf(u.id)) && !s.state.sprawl) return;
  const sales = (id: string) => 4 * (s.state.units.find((u) => u.id === id)?.quarterlyRevenue ?? 0);
  for (const u of held) {
    const x = industryOf(u.id);
    if (!x) continue;
    const posture = s.book[u.id]?.posture;
    if (x.id === 'software' && posture !== 'invest') shock(fx, u.id, 'shareLoss', STALE * (posture === 'harvest' ? 2 : 1));
    if (x.id === 'energy' && s.quarter > sinceOf(u)) shock(fx, u.id, 'marginGain', POWER_MARGIN * (powerPrice(s.seed, s.quarter) - powerPrice(s.seed, s.quarter - 1)));
    if (!knows(s, u.id)) {
      const steps = stepsTo(s.state, u.id);
      shock(fx, u.id, 'shareLoss', LEARNING.share * steps);
      shock(fx, u.id, 'marginGain', -LEARNING.margin * steps);
    }
  }
  for (const p of pairs(s.state)) {
    const k = s.quarter - Math.max(...[p.a, p.b].map((id) => sinceOf(held.find((u) => u.id === id)!)));
    if (k < 1 || k > TOGETHER.quarters) continue;
    for (const [id, other] of [[p.a, p.b], [p.b, p.a]] as const) {
      // A small unit can only do so much for a big one.
      const w = Math.min(1, sales(other) / Math.max(1, sales(id)));
      shock(fx, id, 'shareLoss', -TOGETHER.share * w);
      shock(fx, id, 'marginGain', TOGETHER.margin * w);
    }
  }
  const odd = strangers(s.state).length;
  const company = held.reduce((a, u) => a + sales(u.id), 0);
  if (odd) add(fx, 'opex', (STRANGER_OVERHEAD * company * odd) / 4);
  (fx.d.extras ??= {}).sprawl = nextSprawl(s.state);
}

// ------------------------------------------------------------------ the Street and the board

/** What the Street takes off a company for each step its units are from the rest, at most, and how fast it makes up its mind. */
const SPRAWL_STEP = 0.016;
const SPRAWL_MAX = 0.13;
const SPRAWL_PACE = 0.3;
/** How far results have silenced the doubters: 1 when you beat the rivals on growth, margins and returns. */
export const proof = (state: CompanyState) => clamp(standingTotal(state.street.valuation.standing, STREET) / 1.2, 0, 1);
/** Where the Street's discount for doing a bit of everything is heading, as a share of your value. */
export const sprawlDue = (state: CompanyState) => Math.min(SPRAWL_MAX, SPRAWL_STEP * strangers(state).reduce((a, u) => a + stepsTo(state, u.id), 0)) * (1 - proof(state));
export const nextSprawl = (state: CompanyState) => {
  const x = (state.sprawl ?? 0) + SPRAWL_PACE * (sprawlDue(state) - (state.sprawl ?? 0));
  return x < 0.0005 ? 0 : x;
};

/** The confidence your board wants before it backs building something this far from home (null: it doesn't ask). */
export const boardBar = (steps: Steps): number | null => (steps >= 2 ? 30 + 5 * steps : null);
export function boardNo(s: Pick<Session, 'board'>, steps: Steps): string | null {
  const bar = boardBar(steps);
  return bar !== null && s.board && s.board.confidence < bar ? `Your board won’t back a move this far from home until its confidence is ${bar} or more.` : null;
}
