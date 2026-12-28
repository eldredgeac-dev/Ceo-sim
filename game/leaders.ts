/**
 * What the four ratings do, for executives and group presidents alike (design doc §9.4).
 *   Competence:  how good their forecasts, risk sight and autopilot calls are (forecasts.ts).
 *   Leadership:  their own people's morale and quitting, and the odds their programs pass the gate.
 *   Integrity:   whether they tell you about trouble early or let you find out (surprises.ts).
 *   Street cred: what hiring or losing them does to the stock, and to trust in you.
 * Everything is measured from an ordinary leader at 60.
 */
import { clamp } from '../engine/metrics';
import { ROLES, departureMove, shownRating, type Exec, type RatingKey, type Ratings, type Role, type Team } from './execs';
import { RISK_SIGHT, confidenceOf } from './reads';
import { points } from './format';
import type { Session } from './session';

/** What an executive and a group president have in common. */
export interface Leader {
  id: string;
  name: string;
  ratings: Ratings;
  seen: Ratings;
  assess: number;
  traits: Exec['traits'];
  loyalty: number;
  since: number;
  interim?: boolean;
}

export const PAR = 60;
/** Morale points a leader's own people gain or lose for each point of leadership. */
export const LEAD_MORALE = 0.15;
/** How much less (or more) their people quit, for each point. */
export const LEAD_QUIT = 0.005;
/** How much the odds of failing a program's gate shrink or grow, for each point. */
export const LEAD_GATE = 0.01;
/** Gross margin a unit gains for each point of its president's leadership: happier plants. */
export const LEAD_MARGIN = 0.00004;

export const crewMorale = (leadership: number) => LEAD_MORALE * (leadership - PAR);
export const quitFactor = (leadership: number) => Math.exp(-LEAD_QUIT * (leadership - PAR));
export const gateFactor = (leadership: number) => clamp(1 - LEAD_GATE * (leadership - PAR), 0.6, 1.5);
/** Odds that a leader tells you about trouble before it hits. */
export const candor = (integrity: number) => clamp((integrity - 25) / 55, 0.05, 0.97);

/** The company's leadership, half from the six seats and half from the units' presidents. */
export function leadershipOf(t: Pick<Team, 'seats' | 'presidents'>): number {
  const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const top = mean(ROLES.map((r) => t.seats[r].ratings.leadership));
  const units = Object.values(t.presidents ?? {}).map((p) => p.ratings.leadership);
  return units.length ? (top + mean(units)) / 2 : top;
}

/** Who runs a program: the unit's president, or the executive it belongs to. */
export const programLeader = (t: Pick<Team, 'seats' | 'presidents'>, role: Role, unitId?: string): Leader => (unitId && t.presidents?.[unitId]) || t.seats[role];

const signed = (x: number, digits = 0) => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(digits)}`;

/** What a rating does for this person: a few words for the card, and a sentence or two for when you tap it. */
export function ratingEffect(s: Pick<Session, 'quarter'>, e: Leader, k: RatingKey): { short: string; long: string; tone: 'good' | 'bad' | 'neutral' } {
  const president = !('role' in e);
  const x = shownRating(s, e, k).mid;
  const who = e.interim ? 'They' : e.name.split(' ')[0]!;
  const tone = x >= PAR + 6 ? 'good' : x <= PAR - 6 ? 'bad' : 'neutral';
  if (k === 'competence') {
    const c = confidenceOf({ ratings: { ...e.ratings, competence: x } });
    const sees = x >= RISK_SIGHT;
    const runs = president ? 'Also moves the unit’s growth and margin.' : 'Also decides how well they run the cards you leave to them.';
    return {
      tone,
      short: `${c === 'high' ? 'Tight' : c === 'medium' ? 'Fair' : 'Loose'} forecasts, ${sees ? 'sees risks' : 'misses risks'}`,
      long: `How close their forecasts land, and whether they spot hidden risks (that takes about ${RISK_SIGHT}). ${who}’s ranges are ${c === 'high' ? 'tight' : c === 'medium' ? 'fair' : 'loose'}, and ${who} probably ${sees ? 'sees' : 'misses'} the risks. ${runs}`,
    };
  }
  if (k === 'leadership') {
    const [m, q, g] = [crewMorale(x), quitFactor(x) - 1, gateFactor(x) - 1];
    const flat = Math.abs(m) < 0.5;
    return {
      tone,
      short: flat ? 'Ordinary morale and quitting' : `Morale ${signed(m)}, quitting ${signed(100 * q)}%`,
      long: `Moves the people under them. ${flat ? `${who}’s team feels about like any other.` : `${who}’s team has morale ${points(Math.round(m))} against an ordinary boss, and quits ${Math.abs(100 * q).toFixed(0)}% ${q < 0 ? 'less' : 'more'}.`} Programs they run are ${Math.abs(g) < 0.03 ? 'about as likely as usual' : `${Math.abs(100 * g).toFixed(0)}% ${g < 0 ? 'less' : 'more'} likely`} to fail at their big test.`,
    };
  }
  if (k === 'integrity') {
    const odds = Math.round((10 * candor(x)));
    return {
      tone,
      short: odds >= 10 ? 'Tells you bad news early' : odds >= 6 ? `Bad news early ${odds} times in 10` : `Hides bad news ${10 - odds} times in 10`,
      long: `When something goes wrong on their watch, an honest leader tells you two quarters early, while it is cheap to fix. Others say nothing and you find out when it hits. ${who} would probably tell you ${odds >= 10 ? 'every time' : `about ${odds} times in 10`}. Low integrity also lets their traits bend their forecasts more.`,
    };
  }
  const move = president ? presidentExit(x) : 'role' in e ? departureMove({ ...(e as unknown as Exec), ratings: { ...e.ratings, street: x } }, false) : 0;
  return {
    tone: 'neutral',
    short: `Stock ${signed(100 * move, 1)}% if they leave`,
    long: `How well investors know and trust them. Losing ${who} would move the stock about ${signed(100 * move, 1)}%${president ? '' : ', less if you name a successor the same quarter'}. Hiring someone with a high score lifts the stock and trust in you a little, most of all a CFO.`,
  };
}

/** The stock's move when a group president goes: small, and larger for a name investors know. */
export const presidentExit = (street: number) => -0.006 * (0.5 + street / 100);

/** What a leader's record says about their integrity so far: trouble they told you about, and trouble that came out later. */
export function candorRecord(s: Pick<Session, 'history' | 'team' | 'quarter'>, id: string): { told: number; hid: number } {
  return {
    told: s.history.reduce((a, h) => a + h.cards.filter((c) => c.teller === id).length, 0),
    hid: (s.team.hidden ?? []).filter((x) => x.id === id && x.out <= s.quarter).length,
  };
}
