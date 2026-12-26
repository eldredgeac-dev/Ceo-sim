import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { TRIAL_LABEL, ctoTrial, trialCase, trialPromise } from '../../../game/launch';
import { ideaOf, trialToSet, type TrialTime } from '../../../game/ventures';
import { epsDelta, money, pctDelta, quarterLabel, quarterTag } from '../../../game/format';
import { Icon, Row, Voice } from '../components/bits';
import { range } from '../components/Ventures';

type When = TrialTime | 'plan';
const WAYS: When[] = ['early', 'plan', 'late'];

/** The one choice while a venture is in development: hold its trial now, as planned, or after one more quarter. */
export function Trial({ session: s, onBack, onPick }: { session: Session; onBack: () => void; onPick: (when: When) => void }) {
  const a = trialToSet(s)!;
  const idea = ideaOf(a.defId);
  const cto = useMemo(() => ctoTrial(s, a), [s, a]);
  const [when, setWhen] = useState<When>(s.orders.trial?.when ?? 'plan');
  const cases = useMemo(() => Object.fromEntries(WAYS.map((w) => [w, trialCase(s, a, w === 'plan' ? undefined : w)])) as Record<When, ReturnType<typeof trialCase>>, [s, a]);
  const c = cases[when];
  const blocked = WAYS.map((w) => cases[w].blocked).find(Boolean);
  const about: Record<When, string> = {
    early: 'You test what you have today. If it passes, you launch a quarter sooner, pay for one quarter less, and free the labs and a management slot for the next idea.',
    plan: `You finish the work and hold the trial next quarter, as you planned when you started.`,
    late: `Outside labs test a second set of samples and fix problems first. This quarter costs ${money(cases.late.now)} instead of ${money(cases.plan.now)}, and the venture ties up the labs and a management slot for a quarter longer.`,
  };
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">New venture · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page deal">
        <h1>Is {idea.unit.name} ready to test?</h1>
        <p>
          Next up: {idea.trial.charAt(0).toLowerCase() + idea.trial.slice(1)}. If it fails, the venture is over. You can hold the trial early or push it back, but only this once.
        </p>
        <Voice who="cto">
          {TRIAL_LABEL[cto.when]}. {cto.text}
        </Voice>

        <h2>When do you hold the trial?</h2>
        <div className="segmented exit-routes" role="group" aria-label="When to hold the trial">
          {WAYS.map((w) => (
            <button key={w} className="seg day-seg" aria-pressed={when === w} disabled={!!cases[w].blocked} onClick={() => setWhen(w)} data-testid={`trial-${w}`}>
              <span className="day-level">{TRIAL_LABEL[w]}</span>
              <span className="day-goal">{range(cases[w].odds)}</span>
              <span className="day-odds">odds it works</span>
              <span className="small launch-cost">{money(cases[w].now)} this qtr</span>
              <span className="small launch-cost">{cases[w].blocked ? 'too late' : `launch ${quarterTag(cases[w].launch)}`}</span>
            </button>
          ))}
        </div>
        {blocked ? <p className="small muted">{blocked}</p> : null}
        <p>{about[when]}</p>
        <div className="panel" data-testid="trial-read">
          <Row label="The trial">{c.trial === s.quarter ? `This quarter (${quarterTag(c.trial)})` : quarterTag(c.trial)}</Row>
          <Row label={<span>Off this quarter’s EPS<span className="small muted block-note">{money(c.now)} of development. {money(c.left)} in all from here to a launch</span></span>}>
            <span className="loss">{epsDelta(-c.eps)}</span>
          </Row>
          <Row label={<span>If it works<span className="small muted block-note">Your stock when your term ends, if you open it as a new unit</span></span>}>
            <span className={c.win >= 0 ? 'gain' : 'loss'}>{pctDelta(c.win)}</span>
          </Row>
          <Row label={<span>If it fails<span className="small muted block-note">Your stock when your term ends. You spend {money(c.sunk)} more, and lose the gain above</span></span>}>
            <span className={c.lose >= 0 ? 'gain' : 'loss'}>{pctDelta(c.lose)}</span>
          </Row>
        </div>
        {when === 'late' && trialPromise(s, a) ? (
          <p className="loss" data-testid="trial-promise">
            You promised the Street this would be done sooner. One more quarter breaks that promise.
          </p>
        ) : null}
        <p className="small muted">Stock is compared with stopping the venture today, all costs included. The gain assumes the market is as big as you hoped. Odds are a range because you only know your CTO’s skill as one.</p>
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onPick(when)} data-testid="trial-done">
          {when === 'early' ? 'Test it now' : when === 'plan' ? 'Keep to the plan' : `Pay ${money(cases.late.now)} and wait`}
        </button>
      </div>
    </>
  );
}
