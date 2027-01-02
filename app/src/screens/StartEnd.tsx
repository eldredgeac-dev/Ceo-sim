import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, tenureTsr } from '../../../game/session';
import { FIRST_CONTRACT } from '../../../game/career';
import { capAt, capText } from '../../../game/investors';
import { RIVAL_SPECS, rivalSpec, rivalTsr } from '../../../game/rivals';
import { capitalize, dollars, dollarsDelta, grade, halfCent, pctDelta, quarterLabel, quarterTag } from '../../../game/format';
import { reviewView, type TenureEffect } from '../../../game/review';
import type { Kept } from '../storage';
import { ExecAvatar, Row } from '../components/bits';
import { signed } from '../components/Credibility';

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

export function Start({ saved, lost, onNew, onContinue, onSaves }: { saved: Session | null; lost: Kept | null; onNew: () => void; onContinue: () => void; onSaves: () => void }) {
  return (
    <>
      <section className="title-block">
        <div className="game-title">The Street</div>
        <p className="lede">
          Ten years as a CEO, one contract at a time. Every career starts at a different company. Beat your rivals,{' '}
          {RIVAL_SPECS.map((r) => r.short).join(', ').replace(/, ([^,]*)$/, ' and $1')}, on total shareholder return. Fall far behind and the board lets you go. Do well and one of them may hire you away.
        </p>
      </section>
      <div className="page">
        {lost ? (
          <section className="panel lost" role="status" data-testid="lost-save">
            <h2>Your last game can’t be continued</h2>
            <p>
              {lost.name}. {lost.why}
            </p>
            <p>It isn’t gone: it’s kept under Saved games, where you can export or delete it.</p>
          </section>
        ) : null}
        <div className="panel">
          <Row label="Company">New every time: small, mid-size or large</Row>
          <Row label="Each quarter">Strategy, one core lever and one situation</Row>
          <Row label="Your choices">Some come back later</Row>
          <Row label="First contract">{FIRST_CONTRACT / 4} years</Row>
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
          {saved && saved.phase !== 'ended' ? 'Start a new career' : 'See the job on offer'}
        </button>
        {saved?.phase === 'ended' ? (
          <button className="btn btn-outline" onClick={onContinue} data-testid="last-review">
            {saved.career ? 'Your last career' : 'Your last tenure review'}
          </button>
        ) : null}
        <button className="btn btn-outline" onClick={onSaves} data-testid="open-saves">
          Saved games
        </button>
      </div>
      <p className="version-note" data-testid="version">
        {__VERSION_NOTE__}
      </p>
    </>
  );
}

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
const tenths = (x: number) => (x === 0 ? '0.0' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`);

const Signed = ({ x }: { x: number }) => <strong className={`nowrap ${tone(x)}`}>{dollarsDelta(x)}</strong>;

/** Decisions with their mark on the tenure: value a share, then EPS. */
function Marks({ title, rows, none }: { title: string; rows: TenureEffect[]; none: string }) {
  return (
    <table className="table best-worst">
      <thead>
        <tr>
          <th>{title}</th>
          <th>Value a share</th>
          <th>EPS</th>
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((x) => (
            <tr key={x.id} data-testid="review-decision" data-value={x.value}>
              <td>
                {x.title}
                <div className="small muted">
                  {quarterTag(x.quarter)}
                  {x.by ? ` · ${x.by} on autopilot` : ''}
                  {x.why ? <div>{capitalize(x.why)}</div> : null}
                </div>
              </td>
              <td className={tone(x.value)}>{dollarsDelta(x.value)}</td>
              <td className={Math.abs(x.eps) < halfCent() ? 'muted' : tone(x.eps)}>{dollarsDelta(x.eps)}</td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={3} className="muted">
              {none}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** The credibility score from day one to the last quarter, with a line a year. */
function TrustChart({ path }: { path: number[] }) {
  const [w, h, left, right, top, bottom] = [320, 112, 24, 28, 8, 18];
  const x = (i: number) => left + (i * (w - left - right)) / Math.max(1, path.length - 1);
  const y = (v: number) => top + ((100 - v) * (h - top - bottom)) / 100;
  const last = path.length - 1;
  return (
    <svg className="trust-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Credibility went from ${path[0]} to ${path[last]} of 100`}>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={left} x2={w - right} y1={y(v)} y2={y(v)} className="grid" />
          <text x={left - 5} y={y(v) + 3} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {path.map((_, i) =>
        i > 0 && i % 4 === 0 ? (
          <text key={i} x={x(i - 2)} y={h - 4} textAnchor="middle">
            Year {i / 4}
          </text>
        ) : null,
      )}
      <polyline points={path.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />
      <circle cx={x(last)} cy={y(path[last]!)} r="3.2" />
      <text className="end" x={x(last) + 6} y={y(path[last]!) + 4}>
        {path[last]}
      </text>
    </svg>
  );
}

/** The report card: the return and what made it, the decisions that mattered, and what you leave behind. */
export function TenureReview({ session, onNew, onBack }: { session: Session; onNew: () => void; onBack?: () => void }) {
  const n = session.quarter / 4;
  const years = n === 1 ? '1 year' : `${n} years`;
  const t = tenureTsr(session);
  const v = useMemo(() => reviewView(session), [session]);
  const beats = session.records.filter((r) => r.surprise > 0).length;
  const team = v.team.effect;
  const spun = session.records.reduce((a, r) => a + (r.spinValue ?? 0), 0);
  const left = [v.team.fired ? `You let ${v.team.fired} go.` : '', v.team.poached ? `Rivals hired away ${v.team.poached}.` : ''].filter(Boolean).join(' ');
  return (
    <>
      <header className="topbar">
        <div className="name">{onBack ? `Your time at ${session.state.config.ticker}` : 'Tenure review'}</div>
        <div className="when">{years}</div>
      </header>
      <section className="result">
        <div className="small muted">Total return to your investors, a year</div>
        <div className={`score ${t.player >= 0 ? 'gain' : 'loss'}`} data-testid="tenure-tsr">
          {pctDelta(t.player)}
        </div>
        <p className="story" data-testid="review-verdict">
          {v.verdict}
        </p>
      </section>
      <div className="page review">
        <section aria-label="Return against your rivals">
          <h2 className="panel-title">Your return against your rivals</h2>
          <div className="panel">
            {v.bridge ? (
              <table className="table business peers" data-testid="review-bridge">
                <thead>
                  <tr>
                    <th>Points a year</th>
                    <th>You</th>
                    <th>Rivals</th>
                    <th className="yours">Gap</th>
                  </tr>
                </thead>
                <tbody>
                  {v.bridge.map((x) => (
                    <tr key={x.id} className={x.id === 'total' ? 'total' : ''} data-testid="bridge-part" data-id={x.id}>
                      <td>
                        {x.label}
                        {x.note ? <div className="small muted">{x.note}</div> : null}
                      </td>
                      <td>{tenths(x.you)}</td>
                      <td>{tenths(x.rivals)}</td>
                      <td className={`yours ${tone(x.gap)}`}>{tenths(x.gap)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Row label="Rivals, per year">{pctDelta(t.peers)}</Row>
            )}
            {v.eps ? (
              <p className="small eps-why" data-testid="review-eps">
                Your EPS went from {dollars(v.eps.from)} to {dollars(v.eps.to)} a year: market and economy <Signed x={v.eps.market} />, luck <Signed x={v.eps.luck} />, your choices <Signed x={v.eps.choices} />.
              </p>
            ) : null}
            <div className="small muted each-rival">Each rival’s return, a year (above: equal money in all three)</div>
            {session.rivals.map((r) => (
              <Row key={r.id} label={rivalSpec(r.id).name}>
                {pctDelta(Math.pow(rivalTsr(r, session.quarter), 1 / t.years) - 1)}
              </Row>
            ))}
            <Row label="Your share price">
              {dollars(session.state.initialPrice)} to {dollars(session.state.street.price)}{spun > 0 ? `, and ${dollars(spun)} of spun-off stock` : ''}
            </Row>
            <Row label="Your market cap">
              {capText(capAt(session, 0))} to {capText(capAt(session))}
            </Row>
          </div>
        </section>

        {v.decisions ? (
          <section aria-label="Your best and worst decisions">
            <h2 className="panel-title">Your best and worst decisions</h2>
            <div className="panel">
              <Marks title="Made the most" rows={v.decisions.best} none="No decision left your shareholders better off." />
              <Marks title="Cost the most" rows={v.decisions.worst} none="No decision left your shareholders worse off." />
            </div>
            <p className="small muted under">
              Each is your game against the same game without that one decision: what a share from day one is worth at the end, dividends included, and the EPS it added over the {years}.
            </p>
          </section>
        ) : null}

        <section aria-label="Investor Day">
          <h2 className="panel-title">Your Investor Day promises</h2>
          <div className="panel">
            {v.days.length ? (
              v.days.map((d) => (
                <div className="review-day" key={d.when} data-testid="review-day">
                  <div className="small muted">
                    {[d.when, d.trust].filter(Boolean).join(' · ')}
                  </div>
                  {d.lines.map((x) => (
                    <div className="review-line" key={x.label}>
                      <span>
                        {x.label}
                        <span className="small muted">
                          Promised {x.goal}, delivered {x.actual}
                        </span>
                      </span>
                      <strong className={x.hit ? 'gain' : 'loss'}>{x.hit ? 'Hit' : 'Missed'}</strong>
                    </div>
                  ))}
                </div>
              ))
            ) : (
              <p className="small muted empty">You set no targets.</p>
            )}
          </div>
        </section>

        <section aria-label="Programs">
          <h2 className="panel-title">Programs you ran</h2>
          <div className="panel">
            {v.programs.length ? (
              v.programs.map((x) => (
                <div className="review-line" key={x.id} data-testid="review-program">
                  <span>
                    {x.title}
                    <span className="small muted">
                      {x.when} · {x.result}
                    </span>
                  </span>
                  <strong className={Math.abs(x.eps) < halfCent() ? 'muted' : tone(x.eps)}>{dollarsDelta(x.eps)}</strong>
                </div>
              ))
            ) : (
              <p className="small muted empty">You ran none.</p>
            )}
          </div>
          {v.programs.length ? <p className="small muted under">EPS each added over the {years}, after its costs.</p> : null}
        </section>

        <section aria-label="Your team">
          <h2 className="panel-title">{v.team.seats.every((x) => x.exec.since <= 0) ? 'Your team' : 'The team you built'}</h2>
          <div className="panel" data-testid="review-team">
            <p className="small peer-story">
              {v.team.from === v.team.to ? `Average OVR stayed at ${v.team.to}.` : `Average OVR went from ${v.team.from} to ${v.team.to}.`} {left}
              {team && Math.abs(team.value) >= halfCent() ? ` The team ${team.value > 0 ? 'added' : 'cost'} ${dollars(Math.abs(team.value))} a share against an average team.` : ''}
            </p>
            {v.team.seats.map((x) => (
              <div className="review-line person-line" key={x.exec.role}>
                <ExecAvatar e={x.exec} size={30} />
                <span>
                  {x.exec.name}
                  <span className="small muted">
                    {x.exec.interim ? '' : `${x.title} · `}
                    {x.since}
                  </span>
                </span>
                <strong>
                  {x.rating}
                  {x.change ? <span className={`small ${tone(x.change)}`}> {signed(x.change)}</span> : null}
                </strong>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Credibility">
          <h2 className="panel-title">Your credibility with the Street</h2>
          <div className="panel" data-testid="review-trust">
            <TrustChart path={v.trust.path} />
            {[...v.trust.ups, ...v.trust.downs].map((x) => (
              <div className="trust-line" key={`${x.when}${x.label}`}>
                <span>
                  <span className="muted">{x.when}</span> {x.label}
                </span>
                <strong className={tone(x.pts)}>{signed(x.pts)}</strong>
              </div>
            ))}
            <Row label="Quarters beating the Street">
              {beats} of {session.records.length}
            </Row>
            <Row label="Final grade">{grade(session.state.street.credibility)}</Row>
          </div>
        </section>

        {v.shape ? (
          <section aria-label="The company you leave">
            <h2 className="panel-title">The company you leave</h2>
            <div className="panel">
              <table className="table business shape" data-testid="review-shape">
                <thead>
                  <tr>
                    <th aria-label="Measure" />
                    <th>Your first year</th>
                    <th>Your last year</th>
                  </tr>
                </thead>
                <tbody>
                  {v.shape.map((x) => (
                    <tr key={x.label}>
                      <td>{x.label}</td>
                      <td>{x.from}</td>
                      <td className={`yours ${x.tone}`}>{x.to}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onBack ?? onNew} data-testid={onBack ? 'review-back' : 'play-again'}>
          {onBack ? 'Back' : 'Play again'}
        </button>
      </div>
    </>
  );
}
