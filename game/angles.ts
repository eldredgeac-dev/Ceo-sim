/**
 * What a card's best answer turns on (design doc §3d): a few facts about your company this quarter (main strategy, cash, orders,
 * plants, morale, who would run it, what a rival can afford) and one clue that differs each time the card comes up. Each fact
 * makes some answers turn out better and others worse, so no answer is right every time. The facts are on the card in plain
 * English; how much each one counts isn't. Each executive weighs only some of them: that is their blind spot.
 * The effect goes in with the card's own, so forecasts, luck and results all see it.
 */
import { stageOf } from './bu';
import { cardView, isCore } from './cards';
import { SITUATION_DEFS } from './consequences';
import { customer, leverage, rivalName, unitName, unitShort } from './events';
import { craft } from './skills';
import { ROLE_INFO, firstName, hashOf, seat, shownCraft, type Exec, type Role } from './execs';
import { leadRole } from './forecasts';
import { shock, type Fx } from './fx';
import { multiple, pct } from './format';
import { programOf, running } from './initiatives';
import { overload } from './integration';
import { netDebt, ttmEbitda } from '../engine/metrics';
import { STYLES, type BossStyle } from '../data/rivals';
import { rivalSpec } from './rivals';
import { strategyDef, strategyNow, type StrategyId } from './strategy';
import { TURNS } from './turns';
import type { CardState, Session } from './session';

export type Axis = 'strategy' | 'cash' | 'cycle' | 'morale' | 'leader' | 'plants' | 'price' | 'busy' | 'rival' | 'stage' | 'trust' | 'boss' | 'history' | 'clue';
/** How many steps better (+) or worse (−) each answer turns out. */
export type Pull = Record<string, number>;

export interface Turns {
  /** The clue: what it is about, the two ways it can read, and what the first does to each answer (the second does the opposite). */
  clue: { about: string; hi: string; lo: string; pull: Pull };
  /** Answers that suit or cut against each main strategy. */
  fits?: Partial<Record<StrategyId, Pull>>;
  /** What suits or backfires against each sort of rival CEO (data/rivals.ts). */
  boss?: Record<BossStyle, Pull>;
  /** What each of the other facts does at its high end; at its low end, the opposite. */
  on?: Partial<Record<Exclude<Axis, 'strategy' | 'clue' | 'boss'>, Pull>>;
  /** What nobody can tell you before you choose. */
  unknown: string;
  /** How much the facts swing this card, where it isn't the usual step. */
  size?: number;
}

export interface Fact {
  axis: Axis;
  label: string;
  text: string;
  level: 1 | -1;
  pull: Pull;
}

/** What each step is worth: volume in the unit, or gross margin where the card is about costs. A company-wide card spreads it over every unit. */
const STEP = { volume: { unit: 0.012, all: 0.005 }, margin: { unit: 0.003, all: 0.0012 } };
const COSTS = new Set(['supply', 'people', 'legal', 'finance']);

/** The likely answer to a card that comes back, for a forecast made before it does. */
export const TURNED: Record<string, string> = { strike: 'settle', plantOutage: 'expedite', promiseMissed: 'own', integration: 'invest', distributorRevolt: 'peace', startupOffer: 'license', banDecided: 'rush', founderLeaves: 'free' };

const LABEL: Record<Axis, string> = { strategy: 'Main strategy', cash: 'Cash', cycle: 'Orders', morale: 'Morale', leader: 'Who runs it', plants: 'Plants', price: 'Prices', busy: 'Attention', rival: 'The rival', boss: 'Their CEO', history: 'You and them', stage: 'The business', trust: 'Investors', clue: 'A clue' };

const fill = (s: Session, c: CardState, x: string) =>
  x.replace(/\{U\}/g, unitName(c.unitId)).replace(/\{u\}/g, unitShort(c.unitId).toLowerCase()).replace(/\{R\}/g, rivalName(s, c)).replace(/\{C\}/g, customer(c)).replace(/\{N\}/g, c.rival?.name ?? 'their CEO');

/** Where each fact stands: 1, −1, or 0 when it is too close to the middle to matter, and how to say it. */
function standing(s: Session, c: CardState, axis: Exclude<Axis, 'strategy' | 'clue' | 'boss'>): [level: number, text: string] {
  const u = s.state.units.find((x) => x.id === c.unitId);
  const between = (x: number, lo: number, hi: number) => (x >= hi ? 1 : x <= lo ? -1 : 0);
  switch (axis) {
    case 'cash': {
      const x = leverage(s);
      const l = -between(x, 1, 1.7);
      return [l, l > 0 ? `Debt is ${multiple(Math.max(0, x))} EBITDA. You can afford the expensive answer.` : `Debt is ${multiple(x)} EBITDA. Expensive answers cost you more than usual.`];
    }
    case 'cycle': {
      const good = s.state.regime === 'expansion' || s.state.regime === 'recovery';
      return [good ? 1 : -1, good ? 'Demand is growing, so added volume finds buyers.' : 'Demand is weakening, so bets on growth take longer to pay.'];
    }
    case 'morale': {
      const x = s.workforce.morale;
      const l = between(x, 60, 70);
      return [l, l > 0 ? `Morale is ${Math.round(x)} of 100. People will go along with a hard change.` : `Morale is ${Math.round(x)} of 100. People have little patience left for a hard change.`];
    }
    case 'leader': {
      const e = seat(s, leadRole(c.kind));
      // As you know them, not as they are.
      const x = s.neutralTeam ? 60 : shownCraft(s, e).mid;
      const l = e.interim ? -1 : between(x, 52, 70);
      return [l, l > 0 ? `${firstName(e)}, your ${ROLE_INFO[e.role].title}, is good at this. The harder plan is in safe hands.` : `${firstName(e)}${e.interim ? '' : `, your ${ROLE_INFO[e.role].title},`} is not strong at this. A complicated plan could slip.`];
    }
    case 'plants': {
      const held = s.state.units.filter((x) => !x.gone);
      const x = u?.health ?? Math.min(...held.map((k) => k.health));
      const l = between(x, 0.88, 0.97);
      const who = u ? `${unitName(u.id)}’s plants are` : 'Your plants are';
      return [l, l > 0 ? `${who} in good shape and can take on more.` : `${who} run down. Asking more of them is risky.`];
    }
    case 'price': {
      const at = (ago: number) => s.records[s.records.length - 1 - ago]?.point.units.find((x) => x.id === c.unitId)?.price ?? 1;
      const up = at(0) / at(4) - 1;
      const l = up >= 0.02 ? -1 : up < 0.005 ? 1 : 0;
      return [l, l > 0 ? `You haven’t raised ${unitName(c.unitId)} prices in a year. Customers can take one.` : `You raised ${unitName(c.unitId)} prices ${pct(up)} in the last year. Customers are tired of it.`];
    }
    case 'busy': {
      const n = running(s.initiatives).length;
      const over = overload(s) > 0;
      const l = over || n >= 3 ? -1 : n <= 1 ? 1 : 0;
      return [l, l > 0 ? `Your team is running ${n ? 'only one program' : 'no programs'}. It has time for a project.` : over ? 'Your team is still integrating a deal. Another project would stretch it.' : `Your team is already running ${n} programs. Another project would stretch it.`];
    }
    case 'rival': {
      const r = s.rivals.find((x) => x.id === c.rivalId);
      if (!r) return [0, ''];
      const x = ttmEbitda(r.state) > 0 ? netDebt(r.state) / ttmEbitda(r.state) : 9;
      const l = -between(x, 0.8, 1.3);
      const name = rivalSpec(r.id).short;
      return [l, l > 0 ? `${name} has little debt. It can keep up a fight for years.` : `${name} carries a lot of debt. It can’t keep up a fight for long.`];
    }
    case 'history': {
      const b = c.rival;
      if (!b) return [0, ''];
      const l = between(b.mind, -12, 12);
      return [l, l > 0 ? `${b.name} trusts you. An agreement with them is likely to hold.` : `${b.name} is sore at you${b.why ? `: ${b.why[0]!.toLowerCase()}${b.why.slice(1)}` : ''}. Don’t expect favors.`];
    }
    case 'stage': {
      if (!u) return [0, ''];
      const st = stageOf(s.state, u.id);
      const up = st === 'emerging' || st === 'growth';
      return [up ? 1 : -1, up ? `${unitName(u.id)} is a growing business. What you build there compounds.` : `${unitName(u.id)} is a ${st} business. There is little growth to build on.`];
    }
    case 'trust': {
      const x = s.state.street.credibility;
      const l = between(x, 0.48, 0.66);
      return [l, l > 0 ? 'Investors trust you. They will wait for a slower payoff.' : 'Investors doubt you. They want to see results, not plans.'];
    }
  }
}

const clueUp = (s: Session, c: CardState) => hashOf(`${s.seed}|${c.id}|clue`) % 2 === 0;

/** The facts this card turns on right now. Ones too close to the middle to matter are left out. */
export function factsOf(s: Session, c: CardState): Fact[] {
  const t = c.camp ? undefined : TURNS[c.kind];
  if (!t) return [];
  const out: Fact[] = [];
  const up = clueUp(s, c);
  out.push({ axis: 'clue', label: LABEL.clue, text: fill(s, c, up ? t.clue.hi : t.clue.lo), level: up ? 1 : -1, pull: t.clue.pull });
  const id = strategyNow(s);
  const fit = t.fits?.[id];
  if (fit) out.push({ axis: 'strategy', label: LABEL.strategy, text: '', level: 1, pull: fit });
  if (t.boss && c.rival) out.push({ axis: 'boss', label: LABEL.boss, text: fill(s, c, STYLES[c.rival.style].tell), level: 1, pull: t.boss[c.rival.style] });
  for (const [axis, pull] of Object.entries(t.on ?? {}) as [Exclude<Axis, 'strategy' | 'clue' | 'boss'>, Pull][]) {
    const [level, text] = standing(s, c, axis);
    if (level) out.push({ axis, label: LABEL[axis], text, level: level as 1 | -1, pull });
  }
  return out;
}

/** The facts with every one in words: the main strategy's names the answers it suits. */
export function shownFacts(s: Session, c: CardState): Fact[] {
  const v = cardView(s, c);
  const list = [...v.options, { id: 'pass', label: v.passLabel }];
  const names = (f: Fact, sign: 1 | -1) => list.filter((o) => Math.sign(pullOf(s, c, f, o.id)) === sign).map((o) => `“${o.label}”`);
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? ''));
  return factsOf(s, c).map((f) => {
    if (f.axis !== 'strategy') return f;
    const [yes, no] = [names(f, 1), names(f, -1)];
    const says = [yes.length ? `${join(yes)} ${yes.length > 1 ? 'fit' : 'fits'} it` : '', no.length ? `${join(no)} ${no.length > 1 ? 'cut' : 'cuts'} against it` : ''].filter(Boolean).join('; ');
    return { ...f, text: `You run on ${strategyDef(strategyNow(s)).label}. ${says}.` };
  });
}

/** On a sliding scale, the pull goes with the size of the move: `step` is the smallest one, `up` and `down` its two ways. */
function pullOf(s: Session, c: CardState, f: Fact, choice: string): number {
  if (!isCore(c.kind)) return f.pull[choice] ?? 0;
  if (choice === 'pass') return f.pull.pass ?? 0;
  const x = Number(choice.slice(1));
  const now = c.kind === 'salesForce' ? (s.policy.sales[c.unitId!] ?? 1) : 0;
  const steps = (x - now) / (c.kind === 'salesForce' ? 0.15 : 0.02);
  return steps > 0 ? (f.pull.up ?? 0) * Math.min(3, steps) ** 0.8 : (f.pull.down ?? 0) * Math.min(3, -steps) ** 0.8;
}

/** How many steps better or worse an answer turns out, on the facts someone counts (all of them, unless told otherwise). */
export function tiltOf(s: Session, c: CardState, choice: string, counts: (f: Fact) => boolean = () => true): number {
  return factsOf(s, c).filter(counts).reduce((a, f) => a + f.level * pullOf(s, c, f, choice), 0);
}

/** Put the facts' effect in with the card's own. */
export function applyAngles(fx: Fx, c: CardState, choice: string): void {
  const t = c.camp ? undefined : TURNS[c.kind];
  if (!t) return;
  const x = (tiltOf(fx.s, c, choice) + (c.nudge ?? 0)) * (t.size ?? 1);
  if (!x) return;
  const costs = !isCore(c.kind) && COSTS.has(SITUATION_DEFS[c.kind]!.category);
  const [key, step] = costs ? (['margin', STEP.margin] as const) : (['volume', STEP.volume] as const);
  if (c.unitId) shock(fx, c.unitId, key, x * step.unit);
  else for (const u of fx.s.state.units) if (!u.gone) shock(fx, u.id, key, x * step.all);
}

// ------------------------------------------------------------------ blind spots

/** What each role leaves out of its numbers, and what it never thinks about first. */
const BLIND: Record<Role, { axes: Axis[]; always: string }> = {
  cfo: { axes: ['boss', 'morale', 'plants', 'stage', 'leader'], always: 'what customers and staff will feel, because it isn’t in the numbers yet' },
  coo: { axes: ['history', 'trust', 'strategy', 'price', 'cash'], always: 'how customers and investors will read it' },
  cto: { axes: ['cash', 'cycle', 'busy', 'price'], always: 'what it costs this year' },
  cmo: { axes: ['history', 'cash', 'plants', 'busy', 'morale'], always: 'what a sale costs to win' },
  gc: { axes: ['cycle', 'stage', 'strategy', 'plants'], always: 'what we’d miss by playing it safe' },
  chro: { axes: ['cash', 'cycle', 'price', 'strategy'], always: 'what it does to margin' },
};
const NOUN: Record<Exclude<Axis, 'clue'>, string> = {
  strategy: 'your main strategy',
  cash: 'your debt',
  cycle: 'where demand is heading',
  morale: 'how people here feel',
  leader: 'who would have to run it',
  plants: 'the shape the plants are in',
  price: 'your prices over the last year',
  busy: 'how much your team already has on',
  rival: 'what the rival can afford',
  stage: 'how much this business can still grow',
  trust: 'how far investors trust you',
  boss: 'what sort of person runs the rival',
  history: 'how things stand between you and them',
};
/** This good at their job, and an executive never misses the clue. */
const SHARP = 78;

/** Whether an executive leaves a fact out. On each card one or the other of your advisers has missed the clue, unless they are sharp. */
export function misses(s: Session, c: CardState, e: Exec, f: Fact): boolean {
  if (f.axis !== 'clue') return BLIND[e.role].axes.includes(f.axis);
  // The president is on the spot.
  if (craft(e) >= SHARP || e.track === 'president') return false;
  const leadMissed = hashOf(`${s.seed}|${c.id}|missed`) % 5 < 2;
  return e.role === leadRole(c.kind) ? leadMissed : !leadMissed;
}

/** An executive's blind spot on a card, in words. */
export function blindSpot(s: Session, c: CardState, e: Exec): string {
  const missed = factsOf(s, c).filter((f) => misses(s, c, e, f)).map((f) => (f.axis === 'clue' ? fill(s, c, TURNS[c.kind]!.clue.about) : NOUN[f.axis]));
  if (!missed.length) return BLIND[e.role].always;
  return missed.length > 1 ? `${missed.slice(0, -1).join(', ')} and ${missed.at(-1)}` : missed[0]!;
}

/** What nobody can tell you before you choose. */
export const unknownOf = (s: Session, c: CardState): string | null => {
  const t = c.camp ? undefined : TURNS[c.kind];
  return t ? fill(s, c, t.unknown) : null;
};
