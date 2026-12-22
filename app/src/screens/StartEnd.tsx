import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS, tenureTsr } from '../../../game/session';
import { RIVAL_SPECS, rivalSpec, rivalTsr } from '../../../game/rivals';
import { dollars, grade, pctDelta, quarterLabel } from '../../../game/format';
import { Row } from '../components/bits';

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

export function Start({ saved, onNew, onContinue }: { saved: Session | null; onNew: () => void; onContinue: () => void }) {
  return (
    <>
      <section className="title-block">
        <div className="game-title">The Street</div>
        <p className="lede">
          You’re the new CEO of {COMPANY.name}. Run it quarter by quarter for {TENURE_QUARTERS / 4} years, and beat your rivals,{' '}
          {RIVAL_SPECS.map((r) => r.short).join(', ').replace(/, ([^,]*)$/, ' and $1')}, on total shareholder return.
        </p>
      </section>
      <div className="page">
        <div className="panel">
          <Row label="Company">{COMPANY.ticker}, {COUNT[COMPANY.units.length]} business units</Row>
          <Row label="Each quarter">Strategy, one core lever and one situation</Row>
          <Row label="Your choices">Some come back later</Row>
          <Row label="Everything else">Runs on autopilot</Row>
        </div>
      </div>
      <div className="start-actions">
        {saved && saved.phase !== 'ended' ? (
          <button className="btn btn-primary" onClick={onContinue} data-testid="continue">
            Continue: {quarterLabel(saved.phase === 'results' || saved.phase === 'call' ? saved.quarter - 1 : saved.quarter)}
          </button>
        ) : null}
        <button className={`btn ${saved && saved.phase !== 'ended' ? 'btn-outline' : 'btn-primary'}`} onClick={onNew} data-testid="start">
          {saved && saved.phase !== 'ended' ? 'Start over' : 'Start as CEO'}
        </button>
        {saved?.phase === 'ended' ? (
          <button className="btn btn-outline" onClick={onContinue} data-testid="last-review">
            Your last tenure review
          </button>
        ) : null}
      </div>
    </>
  );
}

export function TenureReview({ session, onNew }: { session: Session; onNew: () => void }) {
  const t = tenureTsr(session);
  const ahead = t.player >= t.peers;
  const beats = session.records.filter((r) => r.surprise >= 0).length;
  return (
    <>
      <header className="topbar">
        <div className="name">Tenure review</div>
        <div className="when">{TENURE_QUARTERS / 4} years</div>
      </header>
      <section className="result">
        <div className="small muted">Your total shareholder return, per year</div>
        <div className={`score ${t.player >= 0 ? 'gain' : 'loss'}`} data-testid="tenure-tsr">
          {pctDelta(t.player)}
        </div>
        <p className="story">
          {ahead
            ? `You beat the peers by ${((t.player - t.peers) * 100).toFixed(1)} points a year.`
            : `The peers beat you by ${((t.peers - t.player) * 100).toFixed(1)} points a year.`}
        </p>
      </section>
      <div className="page">
        <div className="panel">
          <Row label="Peers, per year">{pctDelta(t.peers)}</Row>
          {session.rivals.map((r) => (
            <Row key={r.id} label={`${rivalSpec(r.id).name}`}>
              {pctDelta(Math.pow(rivalTsr(r, session.quarter), 1 / t.years) - 1)}
            </Row>
          ))}
          <Row label="Share price">
            {dollars(session.state.initialPrice)} to {dollars(session.state.street.price)}
          </Row>
          <Row label="Quarters beating the Street">
            {beats} of {session.records.length}
          </Row>
          <Row label="Final credibility">{grade(session.state.street.credibility)}</Row>
        </div>
      </div>
      <div className="spacer" />
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNew} data-testid="play-again">
          Play again
        </button>
      </div>
    </>
  );
}
