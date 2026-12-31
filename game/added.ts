/**
 * What your choices added (design doc §4): each quarter's decisions as you made them, against the same quarter left
 * to your team. Both are forecast three years out without surprises, so the company you were dealt, the economy and
 * luck cancel out, and only the difference you made is left. Agreeing with your team adds nothing; overruling them well does.
 *
 * It is what the board judges a CEO on besides the results. A program counts at the odds anyone would give it, never at how it turns out.
 */
import { emptyTeamOrders } from './execs';
import { posturesOf } from './bu';
import { ON_PLAN } from './allocation';
import { delegateRest } from './forecasts';
import { effectiveRisk, emptyOrders, initiativeDef, running, withOrders } from './initiatives';
import { isVenture } from './ventures';
import { forecast, type Session } from './session';

/** The quarter as your team would run it: their picks on every card, their drafts for the year, and nothing else. */
export function leftToTeam(s: Session, played: Session): Session {
  const drafts = Object.fromEntries(Object.entries(s.drafts ?? {}).map(([id, d]) => [id, d.posture]));
  const { dealPick: _deal, cash: _cash, betsSet: _set, dayBy: _day, strategyPick: _strategy, ...rest } = s;
  return delegateRest({
    ...rest,
    cards: played.cards.map((c) => ({ ...c, choice: c.team ?? 'pass' })),
    orders: emptyOrders(),
    autoStrategy: true,
    postures: { ...posturesOf(s.book), ...drafts },
    plan: s.planDefault,
    capital: s.capitalDefault,
    capitalCheck: ON_PLAN,
    asks: [],
    bets: s.betsDefault,
    teamOrders: emptyTeamOrders(),
    exits: {},
    dayPicks: [],
  });
}

/** What the company should be worth a share in three years, dividends included, if everything goes to plan. */
function worthOf(s: Session): number {
  const programs = running(withOrders(s)).filter((a) => !isVenture(a.defId)).map((a) => ({ ...a, roll: 1, luck: 1 - effectiveRisk(initiativeDef(a.defId), a, 0, s) }));
  return forecast(s, s.cards, { programs }).valueY3;
}

/** What this quarter's choices add to the value of a share, as a share of it. `played` is the quarter with the open ends settled by your team. */
export function addedBy(s: Session, played: Session): number {
  const [mine, team] = [worthOf(played), worthOf(leftToTeam(s, played))];
  return mine > 0 && team > 0 ? Math.log(mine / team) : 0;
}
