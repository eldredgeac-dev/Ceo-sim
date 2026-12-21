import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS } from '../../../game/session';
import { ANALYSTS, callSummary, cfoMemo, moveRows, moveStory } from '../../../game/explain';
import { dollars, dollarsDelta, grade, money, moneyDelta, pctDelta, points, ptsDelta, quarterLabel, quarterShort, quarterTag } from '../../../game/format';
import type { RecapItem } from '../../../game/recap';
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
  const log = session.history.at(-1);
  const news = log?.news;
  const moved = log?.moved;
  const rows = useMemo(() => moveRows(r, news, moved), [r, news, moved]);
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
            <div className={`bar-row${x.cause === 'luck' || x.cause === 'market' ? ' outside' : ''}`} key={x.cause} data-testid="move-row" data-cause={x.cause}>
              <span className="lbl">
                {x.label}
                {x.cause === 'luck' || x.cause === 'market' ? <span className="not-you">not you</span> : null}
              </span>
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

      <p className="small muted moved-note">
        Market is the whole sector’s move. Luck is what this quarter’s demand, cost, execution and trading surprises did, measured by replaying the quarter without them.
      </p>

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

const STATUS: Record<string, string> = { running: 'Running', done: 'Done', failed: 'Failed', killed: 'Killed' };

function effectLine(i: RecapItem): string {
  const parts = [`${moneyDelta(i.revenue)} revenue`, `${dollarsDelta(i.eps)} EPS`, `${ptsDelta(i.margin)} margin`];
  if (Math.abs(i.volume) >= 0.0005) parts.push(`${pctDelta(i.volume)} ${i.unitId ? 'unit ' : ''}volume`);
  return parts.join(', ');
}

/** "Your decisions at work": each active decision and initiative, measured against a replay without it. */
export function DecisionsAtWork({ session, onNext }: { session: Session; onNext: () => void }) {
  const q = session.quarter - 1;
  const items = [...(session.recap ?? [])].sort((a, b) => Math.abs(b.price) - Math.abs(a.price));
  return (
    <>
      <header className="topbar">
        <div className="name">Your decisions at work</div>
        <div className="when">{quarterLabel(q)}</div>
      </header>
      <div className="page">
        <p className="small muted" style={{ marginTop: 0 }}>
          Each line is measured, not estimated: the same world replayed without that one choice. Figures are totals since you made it.
        </p>
        {items.length === 0 ? (
          <div className="panel recap-empty" data-testid="recap-empty">
            <p className="small">Nothing to measure yet: everything ran on the default plan. Start an initiative or make a call on a card, and its effect shows here.</p>
          </div>
        ) : (
          <div className="panel">
            {items.map((i) => (
              <div className="recap-row" key={i.id} data-testid="recap-item">
                <div className="recap-head">
                  <span className="recap-title">
                    <span className="muted nowrap">{quarterTag(i.quarter)}</span> {i.title}
                  </span>
                  {i.status ? <span className={`chip ${i.status}`}>{STATUS[i.status]}</span> : null}
                </div>
                <div className="recap-fx">
                  {effectLine(i)} so far
                </div>
                <div className={`recap-price ${i.price >= 0 ? 'gain' : 'loss'}`}>
                  {pctDelta(i.price)} on the stock price
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="recap-next">
          What moved the stock
        </button>
      </div>
    </>
  );
}
