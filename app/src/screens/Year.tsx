import { Tip } from '../components/Tip';
import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { CUT_POINTS, ASK, RAISED, GOAL_LABEL, goalAbout, goalDraft, goalText, type Ask, type GoalId } from '../../../game/board';
import { MISS_POINTS, fullYear, guideChoices, guideNow, type YearPick } from '../../../game/yearguide';
import { dollars, pct, quarterShort } from '../../../game/format';
import { strategyDef, strategyNow, type StrategyId } from '../../../game/strategy';
import { PlanPicture, StrategyPicker } from '../components/MainStrategy';
import { Fold, Icon } from '../components/bits';
import { PerkPicker } from './Me';
import { nameStrength, perkOpen, perkPicked } from '../../../game/ceo';
import { perkOf, type PerkId } from '../../../data/ceo';
import { signed } from '../components/Credibility';

const ASKS: [Ask, string][] = [
  ['less', 'Ask for less'],
  ['agree', 'Agree'],
  ['more', 'Offer more'],
];

/** Once a year: agree the goals with your board, and tell the Street what you'll earn. */
export function Year({ session: s, onStrategy, onAsk, onGuide, onPerk, onBack }: { session: Session; onPerk: (id: PerkId) => void; onStrategy: (id: StrategyId) => void; onAsk: (id: GoalId, a: Ask) => void; onGuide: (p: YearPick) => void; onBack: () => void }) {
  const goals = goalDraft(s);
  const aims = useMemo(() => Object.fromEntries(ASKS.map(([a]) => [a, goalDraft(s, Object.fromEntries(goals.map((g) => [g.id, a])))])), [s]);
  const plan = useMemo(() => fullYear(s), [s]);
  const choices = guideChoices(s);
  const pick = guideNow(s).pick;
  const asked = goals.reduce((a, g) => a + ASK[g.ask].points, 0);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">The year ahead</div>
      </header>
      <div className="page board">
        <h1>Set your course for the year</h1>
        {perkOpen(s) ? null : <Tip id="year" />}
        <PerkPicker session={s} onPick={onPerk} />
        <h2>Your main strategy</h2>
        <p>
          Everything you run does more when it pulls the same way. Fit builds over a few quarters, and changing course loses most of it.
        </p>
        <StrategyPicker session={s} onPick={onStrategy} />
        {strategyNow(s) === 'mixed' ? null : (
          <>
            <h2>How your plan fits together</h2>
            <PlanPicture session={s} />
          </>
        )}
        <h2>Goals with your board</h2>
        <Fold title={asked ? 'Your version of the goals' : 'Agree them as they stand'} note={goals.map((g) => `${GOAL_LABEL[g.id]} ${goalText(g.id, g.aim)}`).join(' · ')} testid="goals-fold">
        <p>
          Checked every quarter. In a bad year for the whole industry, the bar drops.
        </p>
        {goals.some((g) => g.raised) ? (
          <p data-testid="goals-raised">
            <strong>{(s.board?.confidence ?? 0) > RAISED.from && s.quarter ? 'You have done well, so the board has raised this year’s goals.' : 'The board asks more of you than of most.'}</strong>{nameStrength(s) > 0.1 ? ' With a name like yours, they expect more.' : ''}
          </p>
        ) : null}
        {goals.map((g) => (
          <div className="panel goal" key={g.id} data-testid="goal" data-id={g.id}>
            <div className="goal-head">
              <span>
                {GOAL_LABEL[g.id]}
                <span className="small muted">{goalAbout[g.id]}</span>
              </span>
              <strong data-testid={`aim-${g.id}`}>{goalText(g.id, g.aim)}</strong>
            </div>
            <div className="segmented answers-3" role="group" aria-label={GOAL_LABEL[g.id]}>
              {ASKS.map(([id, label]) => (
                <button key={id} className="seg" aria-pressed={g.ask === id} onClick={() => onAsk(g.id, id)} data-testid={`ask-${g.id}-${id}`}>
                  {label}
                  <span className="small">{goalText(g.id, aims[id]!.find((x) => x.id === g.id)!.aim)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="small muted" data-testid="ask-cost">
          {asked ? `Your changes move the board’s confidence by ${signed(asked)} now.` : `Asking for less costs ${-ASK.less.points} points of confidence now. Offering more earns ${ASK.more.points}, and is harder to hit.`}
        </p>
        </Fold>
        <h2>Full-year guidance to the Street</h2>
        <p>
          The CFO expects about {dollars(plan.mid)} a share. You can change it later in the year.
        </p>
        <GuideOptions choices={choices} pick={pick} onGuide={onGuide} />
        <p className="small muted">Make it and the board’s confidence rises by that many points at year-end. Just miss it and you lose {MISS_POINTS.near}; miss by a lot, {MISS_POINTS.far}.</p>
      </div>
      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onBack} data-testid="year-done">
          Agree the year
        </button>
      </div>
    </>
  );
}

function GuideOptions({ choices, pick, onGuide }: { choices: ReturnType<typeof guideChoices>; pick: YearPick; onGuide: (p: YearPick) => void }) {
  return (
    <div className="guide-options" role="group" aria-label="Full-year guidance">
      {choices.map((c) => (
        <button key={c.id} className="guide-option" aria-pressed={c.id === pick} onClick={() => onGuide(c.id)} data-testid={`guide-${c.id}`}>
          <span>{c.label}</span>
          <strong>{dollars(c.eps)}</strong>
          <span className="small">{pct(c.odds)} odds</span>
          <span className="small">{c.worth ? `${signed(c.worth)} with the board` : 'earns nothing'}</span>
        </button>
      ))}
    </div>
  );
}

/** The card in the first quarter; a small panel to keep, raise or cut the guide in the others. */
export function YearLink({ session: s, onOpen, onGuide }: { session: Session; onOpen: () => void; onGuide: (p: YearPick) => void }) {
  const now = guideNow(s);
  if (s.quarter % 4 === 0) {
    const goals = goalDraft(s);
    const due = perkOpen(s) && !perkPicked(s);
    const own = !!s.guidePick || !!s.strategyPick || !!perkPicked(s) || goals.some((g) => g.ask !== 'agree');
    return (
      <button className={`card-link${own ? ' done' : ''}`} onClick={onOpen} data-testid="year-card">
        <div>
          {s.quarter === 0 && !own ? <div className="start-here">Start here</div> : null}
          <div className="t">
            <span className="tag-cat money">The year ahead</span>
            {due ? 'Pick a perk, a strategy and goals, and guide the Street' : 'Pick a strategy, agree goals and guide the Street'}
          </div>
          <div className="s">
            {own ? 'Yours' : 'As it stands'}: {goals.map((g) => `${{ sales: 'sales', margin: 'margin', eps: 'EPS', debt: 'debt', cash: 'cash' }[g.id]} ${goalText(g.id, g.aim)}`).join(', ')}. Guide {dollars(now.eps)}{strategyNow(s) === 'mixed' ? '' : `. ${strategyDef(strategyNow(s)).label}`}{perkPicked(s) ? `. ${perkOf(perkPicked(s)!).label}` : ''}
          </div>
        </div>
        {own ? Icon.check : Icon.chevron}
      </button>
    );
  }
  const y = fullYear(s);
  return (
    <div className="panel capital-check" data-testid="guide-check">
      <div className="t">
        <span className="tag-cat money">Guidance</span>
        You told the Street {dollars(s.guide!.eps)} for the year
      </div>
      <p className="small">
        {y.done ? `${dollars(y.done)} is in after ${quarterShort(s.quarter - 1)}. ` : ''}The CFO now expects about {dollars(y.mid)}.
      </p>
      <GuideOptions choices={guideChoices(s)} pick={now.pick} onGuide={onGuide} />
      {now.pick !== 'cut' && (guideChoices(s).find((c) => c.id === now.pick)?.odds ?? 1) < 0.25 ? <p className="small" data-testid="guide-warning"><strong>You are likely to miss this.</strong> A miss costs up to {MISS_POINTS.far} points of board confidence, and a cut now {s.guide!.moves.some((m) => m.pick === 'cut') ? CUT_POINTS.again : CUT_POINTS.first}.</p> : null}
      {now.pick === 'cut' ? <p className="small muted">A cut costs {s.guide!.moves.some((m) => m.pick === 'cut') ? CUT_POINTS.again : CUT_POINTS.first} {s.guide!.moves.some((m) => m.pick === 'cut') ? 'more point' : 'points'} of board confidence and a little of the stock. A miss at year-end can cost {MISS_POINTS.far}.</p> : null}
    </div>
  );
}
