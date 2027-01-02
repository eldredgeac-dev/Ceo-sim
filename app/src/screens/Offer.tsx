import { peMeans, peOf } from '../../../game/valuation';
import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { castOf, expectation, storyOf } from '../../../game/origins';
import { buAdvice, buStats } from '../../../game/bu';
import { GOAL_LABEL, goalDraft, goalText } from '../../../game/board';
import { midSentence, money, multiple, pct, pctDelta } from '../../../game/format';
import { POSITION, overheadOf, pipelineNow } from '../../../game/unitread';
import { ttmEbitda } from '../../../engine/metrics';
import { defaultEngineParams as ENGINE } from '../../../data/industrial';
import type { MacroRegime } from '../../../engine/types';
import { Logo, brandOf } from '../brand';
import { Icon, TeamContext, Voice } from '../components/bits';
import { CustomerPanel, SizePick } from '../components/Size';
import type { Size } from '../../../game/size';
import { backgroundOf } from '../../../data/ceo';
import { rivalSpec } from '../../../game/rivals';
import { salesOf } from '../../../game/size';

/** Sales everywhere move with the economy, so a year's growth needs its weather. */
const WEATHER: Record<MacroRegime, string> = {
  expansion: 'The economy is growing.',
  late: 'The economy is growing, but slowing down.',
  recession: 'The economy is in recession, so sales are down almost everywhere.',
  recovery: 'The economy is bouncing back, so last year’s sales growth flatters everyone.',
};

/** What anyone can see about a unit that no single year's margin shows: its market, its products to come and its overhead. */
export function UnitClues({ session: s, id }: { session: Session; id: string }) {
  const uc = s.state.config.units.find((u) => u.id === id)!;
  if (!uc.position) return null;
  const pipe = pipelineNow(s.state, id, ENGINE.pipelineDecay);
  return (
    <p className="clues small" data-testid="clues">
      {POSITION[uc.position]}. {pipe.text}. Overhead takes {pct(overheadOf(s.state, id))} of sales.
    </p>
  );
}

/** The company you are offered, before you take the job. */
export function Offer({ session: s, onAccept, onAnother, onBack, onSize, onWho }: { session: Session; onWho: () => void; onAccept: () => void; onAnother: () => void; onBack: () => void; onSize: (x: Size) => void }) {
  const origin = s.start!.origin!;
  const story = storyOf(origin.story);
  const cast = useMemo(() => castOf(s), [s]);
  const units = useMemo(() => buStats(s.state), [s]);
  const goal = useMemo(() => goalDraft(s).find((g) => g.focus), [s]);
  const debt = (s.state.balance.debt - s.state.balance.cash) / ttmEbitda(s.state);
  // Some companies are getting worse as you arrive, so a goal can sit behind today's figure above: say why.
  const softer =
    goal?.id === 'margin' && 100 * goal.aim < parseFloat(cast.margin) - 0.04 ? `below today’s ${cast.margin}` : goal?.id === 'debt' && goal.aim > debt + 0.04 ? `above today’s ${multiple(debt)}` : null;
  const facts: [string, string][] = [
    ['Sales', money(units.reduce((a, u) => a + u.revenue, 0))],
    ['Op. margin', cast.margin],
    ['Debt / EBITDA', debt > 0.05 ? multiple(debt) : 'None'],
    ['Price / earnings', peMeans(peOf(s.state)) ? multiple(peOf(s.state)!) : 'Not meaningful'],
    ['Morale', `${cast.morale} of 100`],
    ['Your leaders', `${cast.leaders} of 100`],
  ];
  const size: Size = origin.size ?? 'large';
  const giants = [...s.rivals].map((r) => ({ name: rivalSpec(r.id).short, sales: salesOf(r.state) })).sort((a, b) => a.sales - b.sales);
  return (
    <TeamContext.Provider value={s.team}>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the start" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">The job on offer</div>
      </header>
      <div className="page">
        {s.ceoFile ? (
          <button className="quiet-link who-link" onClick={onWho} data-testid="change-who">
            You: {backgroundOf(s.ceoFile.background).label.toLowerCase()} by background. <span className="link">Change</span>
          </button>
        ) : null}
        <SizePick size={size} onPick={onSize} />
      </div>
      <div className="offer-brand">
        <Logo brand={brandOf(s.state.config)} size={56} on="dark" />
        <span>{s.state.config.ticker}</span>
      </div>
      <div className="page offer" data-testid="offer" data-story={origin.story}>
        <h1>{story.name}</h1>
        <p className="offer-tale">{story.tale(cast)}</p>
        <div className="offer-problem" data-testid="offer-problem">
          <strong>The biggest problem</strong>
          <p>{story.problem(cast)}</p>
        </div>
        <div className="panel offer-facts bu-stats" data-testid="offer-facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <div className="stat-label">{k}</div>
              <div className="bu-value">{v}</div>
            </div>
          ))}
        </div>
        {size === 'small' ? (
          <>
            <h2>Your big customer</h2>
            <CustomerPanel session={s} />
            <p className="small muted">
              You are measured against the same three rivals, and they are bigger: {giants.map((g) => `${g.name} sells ${money(g.sales)}`).join(', ')}.
            </p>
          </>
        ) : null}
        <h2>What the board wants</h2>
        <blockquote className="board-note" data-testid="offer-board">
          {story.board}
        </blockquote>
        <p className="small">
          {goal ? (
            <>
              First year, above all: <strong>{midSentence(GOAL_LABEL[goal.id])} of {goalText(goal.id, goal.aim)}{goal.id === 'debt' ? ' or less' : ''}</strong>.{' '}
              {softer ? `That is ${softer}, so holding the line is enough: they expect it to get worse before you turn it. ` : null}
            </>
          ) : null}
          {expectation(origin)}
        </p>
        <h2>{units.length === 1 ? 'The business' : `The ${units.length === 2 ? 'two' : 'three'} ${size === 'small' ? 'businesses' : 'groups'}`}</h2>
        <p className="small muted">{WEATHER[s.state.regime]} Under {units.length === 1 ? 'it' : 'each'} is what one of your team thinks. They have been wrong before.</p>
        <div className="offer-units">
          {units.map((b) => {
            const read = buAdvice(s, b.id);
            return (
              <section className="panel bu-card" key={b.id} aria-label={b.name} data-testid="offer-unit">
                <div className="bu-head">
                  <span className="unit-head">{b.name}</span>
                </div>
                <div className="bu-stats">
                  <div>
                    <div className="stat-label">Of sales</div>
                    <div className="bu-value">{pct(b.share)}</div>
                  </div>
                  <div>
                    <div className="stat-label">Growth</div>
                    <div className={`bu-value ${(b.growth ?? 0) < 0 ? 'loss' : ''}`}>{pctDelta(b.growth ?? 0)}</div>
                  </div>
                  <div>
                    <div className="stat-label">Op. margin</div>
                    <div className="bu-value">{pct(b.operatingMargin, 1)}</div>
                  </div>
                </div>
                <UnitClues session={s} id={b.id} />
                <Voice who={read.who}>{read.text}</Voice>
              </section>
            );
          })}
        </div>
      </div>
      <div className="offer-actions">
        <button className="btn btn-primary" onClick={onAccept} data-testid="accept-job">
          Take the job
        </button>
        <button className="btn btn-outline" onClick={onAnother} data-testid="reroll">
          Show me another
        </button>
      </div>
    </TeamContext.Provider>
  );
}
