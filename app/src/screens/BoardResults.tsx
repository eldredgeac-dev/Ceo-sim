import type { Session } from '../../../game/session';
import { WARN_BAR, boardLine, boardStory, probationText } from '../../../game/board';
import { guideResultText } from '../../../game/yearguide';
import { quarterLabel, quarterShort } from '../../../game/format';
import { GoalTable, Meter, Points } from '../components/BoardBits';

const HEAD = { warned: 'The board warns you', spared: 'The board gives you more time', probation: 'You are on probation', fired: 'The board fires you', fine: 'The board is behind you again' } as const;

/** The last page of a quarter: what the board made of it. */
export function BoardResults({ session: s, onNext }: { session: Session; onNext: () => void }) {
  const b = s.board!;
  const e = b.log.at(-1)!;
  const year = s.guideResults.at(-1);
  const turned = e.note !== undefined;
  return (
    <>
      <header className="topbar">
        <div className="name">The board</div>
        <div className="when">{quarterLabel(s.quarter - 1)}</div>
      </header>
      <div className="page board">
        <h1 data-testid="board-head">{turned ? HEAD[e.stage === 'warned' && e.was === 'probation' ? 'spared' : e.stage === 'warned' ? 'warned' : e.stage] : boardLine(b)}</h1>
        {turned ? (
          <blockquote className={`board-note ${e.stage}`} data-testid="board-note">
            {e.note}
          </blockquote>
        ) : null}
        {e.test ? (
          <section className="panel probation-test" data-testid="probation-test" aria-label="Your probation test">
            <div className="t">Your probation test</div>
            <div className="small muted">{e.test.text}. {e.stage === 'fired' ? `You missed it, and confidence is under ${WARN_BAR}.` : e.test.met ? 'You made it.' : `You missed it, but confidence is back over ${WARN_BAR}.`}</div>
            <div className="points-line">
              <span>You</span>
              <strong className={e.test.met ? 'gain' : 'loss'}>{e.test.now}</strong>
            </div>
            <div className="points-line">
              <span>Needed</span>
              <strong>{e.test.needed}</strong>
            </div>
          </section>
        ) : null}
        <section className="panel confidence" aria-label="Board confidence">
          <div className="confidence-head">
            <span>Confidence in you</span>
            <strong data-testid="confidence" data-from={e.from} data-to={e.to}>
              {e.from === e.to ? e.to : `${e.from} to ${e.to}`}
            </strong>
          </div>
          <Meter value={e.to} from={e.from} />
          {turned ? null : <p className="small" data-testid="board-story">{boardStory(e)}</p>}
        </section>
        {b.probation && !turned ? (
          <p className="board-note probation" data-testid="probation-target">
            One more quarter. {probationText(b.probation)}, or you are fired.
          </p>
        ) : null}
        {year?.quarter === s.quarter - 1 ? <p data-testid="guide-result">{guideResultText(year)}</p> : null}
        <h2>Your goals</h2>
        <GoalTable session={s} />
        <h2>Why confidence moved</h2>
        <Points testid="board-points" start={e.from} startLabel={`Before ${quarterShort(e.quarter)}`} lines={e.lines} total={e.to} totalLabel="Confidence now" />
      </div>
      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="next-quarter">
          {e.stage === 'fired' ? 'What happens now' : 'Continue'}
        </button>
      </div>
    </>
  );
}
