import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import {
  DAY,
  DAY_LEVELS,
  DAY_METRICS,
  NOT_OFFERED,
  dayMetrics,
  LEVEL_LABEL,
  MAX_TARGETS,
  RESET_COST,
  STAKES,
  announceTurns,
  cfoOdds,
  dayTurns,
  dayValue,
  goalText,
  dayFrom,
  isDayQuarter,
  metricsNow,
  pickAt,
  stakeNow,
  turnsToReturn,
  yearsLeft,
  type DayLevel,
  type DayMetric,
} from '../../../game/investorday';
import { firstName, seat } from '../../../game/execs';
import { pct, pctDelta, quarterLabel } from '../../../game/format';
import { DayTrack } from '../components/DayTrack';
import { Icon, Voice } from '../components/bits';

type Pick = { metric: DayMetric; level: DayLevel };
const tone = (x: number) => (x >= 0.0005 ? 'gain' : x <= -0.0005 ? 'loss' : '');

/** Investor Day: one to three targets for the next three years, or the one reset midway. */
export function InvestorDay({ session, onBack, onSet }: { session: Session; onBack: () => void; onSet: (picks: Pick[]) => void }) {
  const s = session;
  const first = isDayQuarter(s.quarter, dayFrom(s));
  const now = useMemo(() => metricsNow(s), [s.records]);
  const picks = s.dayPicks;
  const cfo = firstName(seat(s, 'cfo'));
  const years = yearsLeft(s);
  // The numbers and the odds for every choice, from the plan as it stands.
  const menu = useMemo(
    () => dayMetrics(s).map((metric) => ({ metric, levels: DAY_LEVELS.map((level) => ({ level, pick: pickAt(s, metric, level), odds: cfoOdds(s, pickAt(s, metric, level)).odds })) })),
    [s.state, s.orders, s.postures, s.plan, s.quarter],
  );
  const toggle = (metric: DayMetric, level: DayLevel) => {
    const old = picks.find((p) => p.metric === metric);
    const rest = picks.filter((p) => p.metric !== metric);
    if (old?.level === level) onSet(rest);
    else if (old) onSet(picks.map((p) => (p.metric === metric ? { metric, level } : p)));
    else onSet([...rest, { metric, level }]);
  };
  const stake = stakeNow(s);
  const last = first && stake < 1;
  const turns = picks.reduce((a, p) => a + announceTurns(s, p.level), 0);
  const today = turns - (first ? 0 : (s.day.now?.targets.reduce((a, t) => a + t.turns, 0) ?? 0));
  const hit = picks.reduce((a, p) => a + stake * STAKES[p.level].hit, 0);
  const miss = -turns - picks.reduce((a, p) => a + stake * STAKES[p.level].miss, 0);
  const due = first ? s.quarter + Math.round(stake * 12) - 1 : s.day.now!.due;
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">
          Investor Day · {quarterLabel(s.quarter)}
        </div>
      </header>
      <div className="page">
        <h1>{!first ? 'Reset your targets?' : last ? 'What will you promise for your last year?' : 'Where will we be in three years?'}</h1>
        <p className="small muted">
          {first
            ? last
              ? `Pick one to three targets. These are the first-year steps of a three-year plan: you are judged on the numbers shown, with the ${quarterLabel(due)} results, for a third of the usual reward or penalty. The Street pays half the usual premium today, because it knows you are leaving.`
              : `Pick one to three targets. The Street pays for them today, more for bolder ones, and holds you to them with the ${quarterLabel(due)} results.`
            : `You can do this once. It costs ${Math.round(100 * RESET_COST)} points of credibility, and the Street pays half as much for new targets. The deadline stays ${quarterLabel(due)}. New targets replace all the old ones, and what the Street paid for those comes back out of the stock.`}
        </p>
        {first ? null : (
          <>
            <h2>What you promised</h2>
            <DayTrack session={s} />
            <h2>New targets</h2>
          </>
        )}
        <Voice who="cfo">
          The odds are mine, for the plan as it stands. Levels are what companies like ours usually manage, so some are easier for us than others.
        </Voice>
        {menu.map(({ metric, levels }) => {
          const d = DAY[metric];
          const on = picks.find((p) => p.metric === metric);
          return (
            <section className={`panel day-metric${on ? ' on' : ''}`} key={metric} aria-label={d.label} data-testid="day-metric" data-metric={metric}>
              <div className="bu-head">
                <span className="unit-head">{d.label}</span>
                {metric === 'revenue' ? null : <span className="small muted nowrap">now {dayValue(metric, now[metric], now[metric], 1)}</span>}
              </div>
              <div className="small muted">{d.about}</div>
              <div className="segmented day-levels" role="group" aria-label={`${d.label} target`}>
                {levels.map((x) => (
                  <button
                    key={x.level}
                    className="seg day-seg"
                    aria-pressed={on?.level === x.level}
                    disabled={!on && picks.length >= MAX_TARGETS}
                    onClick={() => toggle(metric, x.level)}
                    data-testid={`day-${metric}-${x.level}`}
                  >
                    <span className="day-level">{LEVEL_LABEL[x.level]}</span>
                    <span className="day-goal">{goalText(x.pick, now[metric], last ? 1 : years, last).replace('at most ', '').replace(' a year', '')}</span>
                    <span className="day-odds">{pct(x.odds)} odds</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        {DAY_METRICS.filter((m) => !menu.some((x) => x.metric === m)).map((m) => (
          <p className="small muted" key={m} data-testid={`day-off-${m}`}>
            {NOT_OFFERED[m]}
          </p>
        ))}
        <div className="panel" data-testid="day-stakes">
          <div className="impact-row">
            <span>{first ? 'Stock today, from the announcement' : 'Stock today, new premium less the old'}</span>
            <strong className={tone(turnsToReturn(s, today))}>{picks.length ? pctDelta(turnsToReturn(s, today)) : 'Pick a target'}</strong>
          </div>
          <div className="impact-row">
            <span>If you hit {picks.length > 1 ? 'them all' : 'it'}, on top</span>
            <strong className="gain">{picks.length ? pctDelta(turnsToReturn(s, hit)) : '–'}</strong>
          </div>
          <div className="impact-row">
            <span>If you miss {picks.length > 1 ? 'them all' : 'it'}</span>
            <strong className="loss">{picks.length ? pctDelta(turnsToReturn(s, miss)) : '–'}</strong>
          </div>
          <p className="small muted day-foot">
            Each target counts on its own. Hits also build credibility; misses cost it and draw activists. {dayTurns(s.day) !== 0 && first ? 'What earlier targets earned or cost stays in the price.' : ''}
          </p>
        </div>
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onBack} data-testid="day-done">
          {picks.length ? first ? `Announce ${picks.length} target${picks.length > 1 ? 's' : ''}` : `Replace the old targets with ${picks.length > 1 ? `these ${picks.length}` : 'this one'}` : first ? `Leave it to ${cfo}: one safe target` : 'Keep the old targets'}
        </button>
      </div>
    </>
  );
}
