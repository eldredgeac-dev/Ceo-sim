import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS } from '../../../game/session';
import { cfoMemo, moveRows, moveStory } from '../../../game/explain';
import { dollars, dollarsDelta, grade, money, moneyDelta, pctDelta, points, ptsDelta, quarterLabel, quarterShort, quarterTag } from '../../../game/format';
import type { RecapItem } from '../../../game/recap';
import { Voice } from '../components/bits';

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
  const operating = Math.abs(i.revenue) >= 0.5 || Math.abs(i.eps) >= 0.005 || Math.abs(i.margin) >= 0.0005;
  const parts =
    operating || i.kind !== 'call'
      ? [`${moneyDelta(i.revenue)} revenue`, `${dollarsDelta(i.eps)} EPS`, `${ptsDelta(i.margin)} margin`]
      : [];
  if (Math.abs(i.volume) >= 0.0005) parts.push(`${pctDelta(i.volume)} ${i.unitId ? 'unit ' : ''}volume`);
  const cred = Math.round(i.credibility * 100);
  if (cred !== 0) parts.push(`${cred > 0 ? '+' : '−'}${Math.abs(cred)} credibility`);
  const mor = Math.round(i.morale ?? 0);
  if (mor !== 0) parts.push(`${mor > 0 ? '+' : '−'}${Math.abs(mor)} morale`);
  if (Math.abs(i.shares ?? 0) >= 0.0005) parts.push(`${pctDelta(i.shares ?? 0)} shares`);
  return parts.length ? parts.join(', ') : 'No change to results';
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
          Each line is measured, not estimated: the same world replayed without that one choice (for guidance, with the usual cushion; for a call, with only the prepared remarks; for a people plan, with the CHRO’s). Figures are totals since you made it.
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
                  {i.kind === 'guidance' || i.kind === 'call' ? <span className="chip running">{i.kind === 'guidance' ? 'Guidance' : 'Call'}</span> : null}
                  {i.kind === 'plan' ? <span className="chip running">People</span> : null}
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
