/**
 * R&D into new business units (design doc §5.3): the ideas on offer as strategic programs, the odds
 * their trial works, and what the Street pays for one in development. Launching is in launch.ts.
 * Nothing here may load initiatives.ts, which builds its list from this file.
 */
import { ventureIdeas, type VentureIdea } from '../data/ventures';
import { TENURE_QUARTERS, defaultStreetParams as STREET } from '../data/industrial';
import { clamp } from '../engine/metrics';
import { coreUnits } from '../engine/portfolio';
import { Rng } from '../engine/rng';
import { add } from './fx';
import type { Initiative, InitiativeDef } from './initiatives';
import type { Session } from './session';
import { need } from './workforce';

export const isVenture = (defId: string) => defId.startsWith('venture-');
export const ideaOf = (defId: string): VentureIdea => ventureIdeas.find((v) => v.id === defId)!;

/** Ideas on offer at once. */
export const IDEAS_SHOWN = 3;

/** The ideas on offer: each game has them in its own order, and one you have tried makes room for the next. */
export function ideasNow(s: Pick<Session, 'seed' | 'initiatives'>): VentureIdea[] {
  const rng = new Rng(s.seed * 6151 + 77);
  rng.next();
  return ventureIdeas
    .map((v) => ({ v, x: rng.next() }))
    .sort((a, b) => a.x - b.x)
    .map(({ v }) => v)
    .filter((v) => !s.initiatives.some((a) => a.defId === v.id))
    .slice(0, IDEAS_SHOWN);
}

/** What an ordinary CTO rates. */
const ORDINARY = 60;
/** Odds gained by 50 more points of CTO rating, by a tenth more R&D people, and by a tenth more skill. */
export const CTO_ODDS = 0.65;
export const ODDS_MIN = 0.1;
export const ODDS_MAX = 0.85;
const PEOPLE_ODDS = 0.4;
const SKILL_ODDS = 0.4;

export interface OddsPart {
  id: 'idea' | 'cto' | 'people' | 'skill';
  /** Points of the odds of success (0.05 = 5 points). */
  v: number;
}

/** The odds the trial works if it were held now, and what makes them. */
export function trialOdds(s: Session, defId: string): { odds: number; parts: OddsPart[] } {
  const v = ideaOf(defId);
  const rnd = s.workforce.divisions.rnd;
  const cto = s.neutralTeam ? ORDINARY : s.team.seats.cto.ratings.competence;
  const parts: OddsPart[] = [
    { id: 'idea', v: 1 - v.risk },
    { id: 'cto', v: (CTO_ODDS * (cto - ORDINARY)) / 50 },
    { id: 'people', v: clamp(PEOPLE_ODDS * (rnd.headcount / Math.max(1, need(s.state, 'rnd')) - 1), -0.12, 0.08) },
    { id: 'skill', v: clamp(SKILL_ODDS * (rnd.quality - 1), -0.12, 0.08) },
  ];
  return { odds: clamp(parts.reduce((a, x) => a + x.v, 0), ODDS_MIN, ODDS_MAX), parts };
}

/** Company size against the $10B the ideas were priced for. */
export const sizeOf = (s: Session) => s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0) / 10000;

/** The Street's share of a young unit's value it pays before the trial and after a good one, at full credibility. */
const HOPE = { before: 0.25, after: 0.75 };
/** Shutting a failed program down ($M at a $10B company). */
export const WIND_DOWN = 100;

export const windDown = (s: Session) => Math.round(WIND_DOWN * sizeOf(s));

/** What the Street puts on an idea in development, before its trial ($M at full credibility). */
const hopeValue = (s: Session, v: VentureIdea, share: number) => share * STREET.youngTurns * v.unit.annualRevenue * sizeOf(s);
/** The same as a share of the stock price today, at the credibility you have. */
export const streetHope = (s: Session, defId: string) => (s.state.street.credibility * hopeValue(s, ideaOf(defId), HOPE.before)) / (s.state.street.price * s.state.sharesOutstanding);

const defOf = (v: VentureIdea): InitiativeDef => {
  const gate = v.duration - 3;
  return {
    id: v.id,
    name: v.unit.name,
    blurb: v.pitch,
    scope: 'company',
    duration: v.duration,
    upfront: 15,
    perQuarter: v.perQuarter,
    risk: v.risk,
    riskNow: (s) => 1 - trialOdds(s, v.id).odds,
    milestones: [
      { at: 1, text: 'Samples out of the lab' },
      { at: gate, text: v.trial, gate: true },
      { at: v.duration - 1, text: 'Ready to launch' },
    ],
    payoff: () => 'A business you can open as a unit of its own, fold into a unit you have, or license out.',
    failure: v.failure,
    effects: (fx, a, k) => {
      const hope = k < gate ? HOPE.before : HOPE.after;
      add(fx, 'ventures', hopeValue(fx.s, v, hope) * (a.scale > 1 ? 1.4 : 1));
    },
    onFail: (fx) => add(fx, 'charge', windDown(fx.s)),
    blocked: (s, list) => (s.quarter + v.duration >= TENURE_QUARTERS ? 'Too late: it couldn’t launch before you leave.' : list.some((a) => isVenture(a.defId) && a.status === 'running') ? 'One new venture at a time.' : list.some((a) => a.defId === v.id) ? 'Already tried.' : null),
  };
};

export const VENTURES: InitiativeDef[] = ventureIdeas.map(defOf);

/** The unit a venture would join: its natural home, or the biggest one left. */
export function homeUnit(s: Pick<Session, 'state'>, defId: string): string {
  const core = coreUnits(s.state);
  return (core.find((u) => u.id === ideaOf(defId).home) ?? [...core].sort((a, b) => b.quarterlyRevenue - a.quarterlyRevenue)[0]!).id;
}

/** A venture whose trial worked and that waits for you to say how to launch it. */
export const readyVenture = (s: Pick<Session, 'initiatives'>): Initiative | undefined => s.initiatives.find((a) => isVenture(a.defId) && a.status === 'done' && !a.launch);
