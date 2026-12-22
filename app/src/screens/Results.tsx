import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS } from '../../../game/session';
import { cfoMemo, priceView } from '../../../game/explain';
import { dollars, dollarsDelta, grade, money, moneyDelta, pctDelta, points, ptsDelta, quarterLabel, quarterShort, quarterTag } from '../../../game/format';
import type { RecapItem } from '../../../game/recap';
import { QUARTER_METRIC, type QuarterForecast } from '../../../game/forecasts';
import { ROLE_INFO } from '../../../game/execs';
import { resultText } from '../../../game/investorday';
import { Voice } from '../components/bits';
import { PathTable, StackedFall } from '../components/StackedFall';
import { ChoiceDetail, choiceBar } from './Choices';

/** One forecast figure in its own units. */
function fmt(f: QuarterForecast, x: number): string {
  switch (f.metric) {
    case 'eps':
      return dollars(x);
    case 'revenue':
    case 'pipeline':
      return money(x);
    case 'charges':
      return money(x);
    default:
      return `${(100 * x).toFixed(1)}%`;
  }
}

/** Each exec's forecast for the quarter against what happened: whom to trust. */
export function TrackRecord({ forecasts }: { forecasts: QuarterForecast[] }) {
  return (
    <section className="panel track" aria-label="Forecasts against what happened" data-testid="track-record">
      {forecasts.map((f) => (
        <div className="impact-row" key={f.role} data-testid="forecast-row">
          <span>
            <strong>{f.name}</strong>
            <div className="small muted">
              {ROLE_INFO[f.role].title}: {QUARTER_METRIC[f.role].label.toLowerCase()} {fmt(f, f.lo)} to {fmt(f, f.hi)}
            </div>
          </span>
          <strong className={f.hit ? 'gain' : 'loss'}>
            {fmt(f, f.actual)} {f.hit ? 'in range' : 'missed'}
          </strong>
        </div>
      ))}
    </section>
  );
}

/** "What moved the stock": price = EPS x P/E. First the two halves, then what is inside each. */
export function WhatMoved({ session, onNext }: { session: Session; onNext: () => void }) {
  const r = session.records[session.records.length - 1]!;
  const judged = session.day.results.find((r) => r.quarter === session.quarter - 1);
  const v = useMemo(() => priceView(session), [session]);
  const q = session.quarter - 1;
  const up = r.priceReturn >= 0;
  const ended = session.quarter >= TENURE_QUARTERS;
  const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
  return (
    <>
      <header className="topbar">
        <div className="name">What moved the stock</div>
        <div className="when">{quarterLabel(q)}</div>
      </header>

      <section className="result">
        <div className="small muted">
          {COMPANY.ticker} closed the quarter at {dollars(r.price)}
        </div>
        <div className={`big-move ${up ? 'gain' : 'loss'}`} data-testid="big-move">
          {pctDelta(r.priceReturn)}
        </div>
        <p className="story">{v.story}</p>
        {judged ? <p className="small" data-testid="day-judged">{resultText(judged)}</p> : null}
      </section>

      <section className="moved" aria-label="Price is EPS times P/E">
        <h2>Price = EPS × P/E</h2>
        <div className="src-split price-split" data-testid="price-split">
          <div>
            <span className="src-tag">EPS change</span>
            <strong className={tone(v.eps.pts)} data-testid="eps-part" data-pts={v.eps.pts}>
              {points(v.eps.pts)}
            </strong>
            <span className="small muted">
              {dollars(v.eps.before)} to {dollars(v.eps.after)}, last 4 quarters
            </span>
          </div>
          <div>
            <span className="src-tag">P/E change</span>
            <strong className={tone(v.pe.pts)} data-testid="pe-part" data-pts={v.pe.pts}>
              {points(v.pe.pts)}
            </strong>
            <span className="small muted">
              {v.pe.before.toFixed(1)} to {v.pe.after.toFixed(1)} times
            </span>
          </div>
        </div>
        <div className="total-row">
          <span>Total, in % points</span>
          <span className={up ? 'gain' : 'loss'} data-testid="move-total" data-pts={v.ret}>
            {points(v.ret)}
          </span>
        </div>
      </section>

      <section className="moved" aria-label="The EPS part, by choice">
        <h2>EPS change, by choice</h2>
        <p className="small muted">This quarter replaced the same quarter last year in the 4-quarter total. Tap a bar for how it got there.</p>
        <StackedFall
          testid="move"
          part="eps"
          rows={v.epsRows.map((x) => ({ ...choiceBar(x), detail: <ChoiceDetail row={x} unit={0.001} fmt={points} per="in points of the stock’s move" scale={v.epsScale} /> }))}
          delta={points}
          total={{ label: 'EPS change', value: v.eps.pts }}
        />
      </section>

      <section className="moved" aria-label="The P/E part, by cause">
        <h2>P/E change, by cause</h2>
        <StackedFall
          testid="move"
          part="pe"
          rows={v.peRows.map((x) => ({
            id: x.id,
            label: x.label,
            value: x.pts,
            notYou: x.notYou,
            detail: x.details.length ? <PathTable lines={x.details.map((d) => ({ id: d.cause, label: d.label, value: d.pts }))} fmt={points} /> : <p className="small muted">No change this quarter.</p>,
          }))}
          delta={points}
          total={{ label: 'P/E change', value: v.pe.pts }}
        />
      </section>

      <p className="small muted moved-note">
        The P/E is the price over the last four quarters’ adjusted EPS. “Not you” is the market, the economy, luck and trading noise.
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
  const forecasts = session.history.at(-1)?.forecasts;
  return (
    <>
      <header className="topbar">
        <div className="name">Your decisions at work</div>
        <div className="when">{quarterLabel(q)}</div>
      </header>
      <div className="page">
        <p className="small muted" style={{ marginTop: 0 }}>
          Each line is measured, not estimated: the same world replayed without that one choice (for guidance, with the usual cushion; for a people plan, with the CHRO’s; for a unit’s posture, on Maintain; for the team, with an average one). Lines marked “on autopilot” were your execs’ calls. Figures are totals since you made it.
        </p>
        {items.length === 0 ? (
          <div className="panel recap-empty" data-testid="recap-empty">
            <p className="small">Nothing to measure yet: everything ran on the default plan. Start an initiative or decide a card, and its effect shows here.</p>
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
                  {i.kind === 'day' ? <span className="chip running">Targets</span> : null}
                  {i.kind === 'bu' ? <span className="chip running">Unit</span> : null}
                  {i.kind === 'team' ? <span className="chip running">Team</span> : null}
                  {i.by ? <span className="chip by" data-testid="by-exec">{i.by} on autopilot</span> : null}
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
        {forecasts?.length ? (
          <>
            <h2 style={{ marginBottom: 0 }}>Forecasts vs. what happened</h2>
            <p className="small muted" style={{ margin: 0 }}>
              Each exec’s range for their number this quarter, made before the luck. Learn whom to trust.
            </p>
            <TrackRecord forecasts={forecasts} />
          </>
        ) : null}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="recap-next">
          How your choices built EPS
        </button>
      </div>
    </>
  );
}
