import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS } from '../../../game/session';
import { ANALYSTS, callSummary, cfoMemo, moveRows, moveStory } from '../../../game/explain';
import { dollars, grade, money, pctDelta, points, quarterLabel, quarterShort } from '../../../game/format';
import { Voice } from '../components/bits';

/** The earnings call. M1 shows the numbers and one analyst question; live Q&A comes in M2. */
export function EarningsCall({ session, onNext }: { session: Session; onNext: () => void }) {
  const c = useMemo(() => callSummary(session), [session]);
  const a = ANALYSTS[c.analyst];
  const q = session.quarter - 1;
  return (
    <>
      <header className="topbar">
        <div className="name">{quarterShort(q)} earnings call</div>
        <div className="live">
          <i aria-hidden="true" />
          Live
        </div>
      </header>

      <section className="call-numbers">
        <div>
          <div className="lbl">EPS vs. Street {dollars(c.consensus)}</div>
          <div className="num" data-testid="call-eps">
            {dollars(c.eps)} <span className={c.epsBeat ? 'beat' : 'miss'}>{c.epsBeat ? 'beat' : 'miss'}</span>
          </div>
        </div>
        <div>
          <div className="lbl">Revenue vs. {money(c.revenueEstimate)}</div>
          <div className="num">
            {money(c.revenue)} <span className={c.revenueBeat ? 'beat' : 'miss'}>{c.revenueBeat ? 'beat' : 'miss'}</span>
          </div>
        </div>
        <div className="wide">{c.guidanceLine}</div>
      </section>

      <section className="analyst">
        <div className="analyst-id">
          <div className="avatar" aria-hidden="true">
            {a.initials}
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>
              {a.name}, {a.firm}
            </div>
            <div className="small" style={{ color: 'var(--night-muted)' }}>
              {a.stance}
            </div>
          </div>
        </div>
        <p className="analyst-q">{c.question}</p>
      </section>

      <section className="answers">
        <h2>Your answer</h2>
        <button className="answer" onClick={onNext} data-testid="answer">
          <span className="a">Stick to the prepared remarks</span>
          <span className="n">A neutral answer. No effect on the stock or your credibility.</span>
        </button>
      </section>

      <div className="spacer" />
      <div className="call-foot">Credibility {grade(session.state.street.credibility)}. Live Q&amp;A, where answers move the stock, comes in a later update.</div>
    </>
  );
}

export function WhatMoved({ session, onNext }: { session: Session; onNext: () => void }) {
  const r = session.records[session.records.length - 1]!;
  const news = session.history.at(-1)?.news;
  const rows = useMemo(() => moveRows(r, news), [r, news]);
  const story = moveStory(r, rows, news);
  const q = session.quarter - 1;
  const max = Math.max(...rows.map((x) => Math.abs(x.pts)), 1e-9);
  const scale = 80 / max;
  const up = r.priceReturn >= 0;
  const ended = session.quarter >= TENURE_QUARTERS;
  return (
    <>
      <header className="topbar">
        <div className="name">{quarterShort(q)} results are in</div>
        <div className="when">{quarterLabel(q)}</div>
      </header>

      <section className="result">
        <div className="small muted">
          {COMPANY.ticker} closed the quarter at {dollars(r.price)}
        </div>
        <div className={`big-move ${up ? 'gain' : 'loss'}`} data-testid="big-move">
          {pctDelta(r.priceReturn)}
        </div>
        <p className="story">{story}</p>
      </section>

      <section className="moved" aria-label="What moved it, in percentage points">
        <h2>What moved it</h2>
        {rows.map((x) => {
          const w = Math.max(1, Math.abs(x.pts) * scale);
          return (
            <div className="bar-row" key={x.cause} data-testid="move-row">
              <span className="lbl">{x.label}</span>
              <div className="bar-track" aria-hidden="true">
                <div className="bar-zero" />
                <div className={`bar ${x.pts >= 0 ? 'pos' : 'neg'}`} style={x.pts >= 0 ? { width: w } : { left: 85 - w, width: w }} />
              </div>
              <strong className={x.pts >= 0 ? 'gain' : 'loss'} data-pts={x.pts}>
                {points(x.pts)}
              </strong>
            </div>
          );
        })}
        <div className="total-row">
          <span>Total, in % points</span>
          <span className={up ? 'gain' : 'loss'} data-testid="move-total">
            {points(r.priceReturn)}
          </span>
        </div>
      </section>

      <section className="voices memo">
        <Voice who="cfo">{cfoMemo(session)}</Voice>
      </section>

      <div className="spacer" />
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="next-quarter">
          {ended ? 'See your tenure review' : `Start ${quarterShort(session.quarter)}`}
        </button>
      </div>
    </>
  );
}
