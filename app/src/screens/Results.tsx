import { careerMoment } from '../../../game/career';
import { useMemo, type ReactNode } from 'react';
import type { Session } from '../../../game/session';
import { lengthOf } from '../../../game/session';
import { cfoMemo, priceView } from '../../../game/explain';
import { capitalize, dollars, pctDelta, points, quarterLabel, quarterShort, quarterTag } from '../../../game/format';
import { valuationView } from '../../../game/valuation';
import { MARK_HEADS, businessView, decisionsView, type MarkRow, type BusinessRow, type DecisionRow, type Delta } from '../../../game/results';
import { ventureMoments } from '../../../game/venture-news';
import { kpiFlags } from '../../../game/kpis';
import { rdFlagContext } from '../../../game/cards';
import { resultText } from '../../../game/investorday';
import { peerView, stockAgainst, type PeerRow } from '../../../game/peers';
import { credibilityChange } from '../../../game/credibility';
import { CredibilityCauses } from '../components/Credibility';
import { Voice } from '../components/bits';
import { PathTable, StackedFall } from '../components/StackedFall';

const Change = ({ d }: { d: Delta | null }) => (d ? <span className={d.tone}>{d.text}</span> : <span className="muted">–</span>);

function Numbers({ rows, head, first, testid }: { rows: BusinessRow[]; head: string; first: string; testid: string }) {
  return (
    <div className="panel" data-testid={testid}>
      <table className="table business">
        <thead>
          <tr>
            <th>{head}</th>
            <th>Now</th>
            <th>{first}</th>
            <th className="yours">Your effect</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.part ? 'part' : ''} data-testid="business-row" data-id={r.id}>
              <td>{r.label}</td>
              <td>{r.now}</td>
              <td>
                <Change d={r.year} />
              </td>
              <td className="yours">
                <Change d={r.you} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** You, the rivals' average, and the gap in points. */
export function PeerTable({ rows, head }: { rows: PeerRow[]; head: string }) {
  return (
    <table className="table business peers" data-testid="peer-table">
      <thead>
        <tr>
          <th>{head}</th>
          <th>You</th>
          <th>Rivals</th>
          <th className="yours">Gap, pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-testid="peer-row" data-id={r.id}>
            <td>{r.label}</td>
            <td>{r.you}</td>
            <td>{r.rivals}</td>
            <td className={`yours ${r.gap > 0 ? 'gain' : r.gap < 0 ? 'loss' : 'muted'}`}>{r.gapText}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The second results screen: sales, margins and what is coming, against a year ago and against no choices at all. */
export function BusinessResults({ session, onNext }: { session: Session; onNext: () => void }) {
  const v = useMemo(() => businessView(session), [session]);
  const peers = useMemo(() => peerView(session), [session]);
  const moments = ventureMoments(session);
  const flags = kpiFlags(session.kpis, { rd: rdFlagContext(session) }).slice(0, 2);
  return (
    <>
      <header className="topbar">
        <div className="name">How the business did</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        {moments.map((m) => (
          <section className={`panel venture-moment ${m.tone}`} key={m.name + m.text} data-testid="venture-moment">
            <strong>{m.name}</strong>
            <p>{m.text}</p>
          </section>
        ))}
        <p className="lead" data-testid="business-story">
          {v.story}
        </p>
        <Numbers rows={v.rows} head="This quarter" first="vs last year" testid="business-now" />
        {peers ? (
          <section aria-label="Against your rivals" data-testid="peers">
            <h2 className="panel-title">Against your rivals</h2>
            <div className="panel">
              <p className="small peer-story" data-testid="peer-story">{peers.story}</p>
              <PeerTable rows={peers.rows} head="vs last year" />
            </div>
          </section>
        ) : null}
        <Numbers rows={v.next} head="What comes next" first={v.sinceFirst ? 'vs first qtr' : 'vs last year'} testid="business-next-up" />
        <p className="small muted">
          “Your effect” is today’s number less what it would be if you had made no choices: the same game, replayed on the default plan.
        </p>
        <h2>By business</h2>
        <div className="panel">
          <table className="table business units">
            <thead>
              <tr>
                <th>vs last year</th>
                <th>Sales</th>
                <th>Organic</th>
                <th>Margin</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {v.units.map((u) => (
                <tr key={u.id} data-testid="business-unit" data-id={u.id}>
                  <td>{u.label}</td>
                  <td>{u.sales}</td>
                  <td>
                    {u.isNew ? 'New' : <Change d={u.growth} />}
                  </td>
                  <td>{u.margin}</td>
                  <td>{u.isNew ? '–' : <Change d={u.marginChange} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {v.watch.length + flags.length ? (
          <div className="panel flags" aria-label="Watch list">
            {v.watch.map((text) => (
              <div className="flag amber" key={text} data-testid="unit-watch">
                <span className="flag-dot" aria-hidden="true" />
                <span>{text}</span>
              </div>
            ))}
            {flags.map((f, i) => (
              <div className={`flag ${f.level}`} key={i}>
                <span className="flag-dot" aria-hidden="true" />
                <span>{f.text}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="business-next">
          Are your decisions paying off?
        </button>
      </div>
    </>
  );
}

/** Sales, margins, EPS and cash, side by side. */
function MarkGrid({ rows }: { rows: MarkRow[] }) {
  return (
    <table className="mark-grid" data-testid="marks">
      <thead>
        <tr>
          <th aria-label="When" />
          {MARK_HEADS.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} data-testid="mark-row" data-id={r.label}>
            <td>{r.label}</td>
            {r.cells.map((c, i) => (
              <td key={MARK_HEADS[i]} className={c.tone}>
                {c.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PLAN_READ = { ahead: 'Ahead of plan', on: 'On plan', behind: 'Behind plan' } as const;

function DecisionItem({ r }: { r: DecisionRow }) {
  const i = r.item;
  const meta = [quarterTag(i.quarter), i.statusLabel ?? (i.status ? capitalize(i.status) : ''), i.by ? `${i.by} on autopilot` : ''].filter(Boolean).join(' · ');
  return (
    <div className="decision-row" data-testid="recap-item" data-verdict={r.verdict}>
      <div className="decision-head">
        <span className="decision-title">
          {i.title.replace('?: ', ': ')}
          <span className="decision-meta">{meta}</span>
        </span>
        {r.marks.length ? null : (
          <span className="decision-eps">
            <strong className={r.soFar.tone}>{r.soFar.text} EPS</strong>
          </span>
        )}
      </div>
      {r.marks.length ? <MarkGrid rows={r.marks} /> : null}
      {r.effects.length ? (
        <div className="decision-fx" data-testid="recap-fx">
          <span className="muted">Also:</span>
          {r.effects.map((e) => (
            <span key={e.text} className={e.tone}>
              {e.text}
            </span>
          ))}
        </div>
      ) : null}
      {r.trust ? (
        <div className="small muted" data-testid="recap-credibility">
          <strong className={i.credibility > 0 ? 'gain' : 'loss'}>
            {i.credibility > 0 ? '+' : '−'}
            {Math.abs(Math.round(100 * i.credibility))} credibility.
          </strong>{' '}
          {r.trust}
        </div>
      ) : null}
      {r.faded ? <div className="small muted">Most of this gain came in earlier quarters.</div> : null}
      {r.plan ? (
        <div className="small muted" data-testid="recap-plan">
          {r.plan.text} {r.plan.read ? <strong className={r.plan.read === 'ahead' ? 'gain' : r.plan.read === 'behind' ? 'loss' : ''}>{PLAN_READ[r.plan.read]}</strong> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The third results screen: what each choice has done to sales, margins, EPS and cash, then the stock that followed. */
export function DecisionResults({ session, onNext }: { session: Session; onNext: () => void }) {
  const v = useMemo(() => decisionsView(session), [session]);
  const moment = useMemo(() => careerMoment(session), [session]);
  const ended = session.quarter >= lengthOf(session);
  return (
    <>
      <header className="topbar">
        <div className="name">Are your decisions paying off?</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        <section className="moved flush" aria-label="Your choices and this quarter’s EPS">
          <div className="eps-sum">
            <div>
              <span className="stat-label">With no choices</span>
              <strong>{dollars(v.without)}</strong>
            </div>
            <div>
              <span className="stat-label">Your choices</span>
              <strong className={v.you.tone} data-testid="choices-you">
                {v.you.text}
              </strong>
            </div>
            <div>
              <span className="stat-label">EPS this quarter</span>
              <strong>{dollars(v.eps)}</strong>
            </div>
          </div>
          {v.total ? <MarkGrid rows={[{ ...v.total, label: 'You' }]} /> : null}
        </section>
        {v.groups.length === 0 ? (
          <div className="panel recap-empty" data-testid="recap-empty">
            <p className="small">Nothing to measure yet: everything ran on the default plan. Start an initiative or decide a card, and what it does shows here.</p>
          </div>
        ) : (
          v.groups.map((g) => (
            <section key={g.id} data-testid="verdict" data-id={g.id}>
              <div className="verdict-head">
                <h2>{g.label}</h2>
              </div>
              <div className="panel">
                {g.rows.map((r) => (
                  <DecisionItem key={r.item.id} r={r} />
                ))}
              </div>
            </section>
          ))
        )}
        {v.sum.length ? (
          <section className="choices-sum" data-testid="choices-sum">
            <div className="verdict-head">
              <h2>How that adds up</h2>
              <span className="small muted">EPS this qtr</span>
            </div>
            <div className="panel">
              {v.sum.map((l) => (
                <div className="decision-row" key={l.id} data-testid="sum-line" data-id={l.id}>
                  <div className="decision-head">
                    <span className="decision-title">
                      {l.label}
                      {l.note ? <span className="decision-meta">{l.note}</span> : null}
                    </span>
                    <span className="decision-eps">
                      <strong className={l.value.tone}>{l.value.text}</strong>
                    </span>
                  </div>
                </div>
              ))}
              <div className="total-row">
                <span>Your choices</span>
                <span className={v.you.tone}>{v.you.text}</span>
              </div>
            </div>
          </section>
        ) : null}
        <p className="small muted">Measured, not estimated: each is this game against the same game without that one choice. Margins are the whole company’s, in points. Cash is after deals, buybacks and debt.</p>
        <StockPanel session={session} />
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="next-quarter">
          {ended ? (session.career ? 'See how your career went' : 'See your tenure review') : moment ? (moment.due ? 'Meet the board' : 'Take a call about a job') : `Start ${quarterShort(session.quarter)}`}
        </button>
      </div>
    </>
  );
}

const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="stock-more" data-testid="stock-more">
    <summary>{title}</summary>
    {children}
  </details>
);

/** The stock, last and short: what EPS did, what the P/E did, and why. */
function StockPanel({ session }: { session: Session }) {
  const r = session.records[session.records.length - 1]!;
  const judged = session.day.results.find((x) => x.quarter === session.quarter - 1);
  const v = useMemo(() => priceView(session), [session]);
  const val = useMemo(() => valuationView(session), [session]);
  const peers = useMemo(() => {
    const [stock, business] = [stockAgainst(session), peerView(session)];
    return stock ? [stock, ...(business?.rows ?? [])] : [];
  }, [session]);
  const trust = useMemo(() => credibilityChange(session), [session]);
  const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
  return (
    <>
      <h2>And the stock</h2>
      <section className="moved flush" aria-label="The stock">
        <div className="stock-line">
          <strong className={tone(v.ret)} data-testid="big-move" data-pts={v.ret}>
            {pctDelta(r.priceReturn)}
          </strong>
          <span className="small muted">
            {session.state.config.ticker} closed at {dollars(r.price)}
          </span>
        </div>
        <div className="src-split price-split" data-testid="price-split">
          <div>
            <span className="src-tag">EPS did this</span>
            <strong className={tone(v.eps.pts)} data-testid="eps-part" data-pts={v.eps.pts}>
              {points(v.eps.pts)} pts
            </strong>
            <span className="small muted">
              {dollars(v.eps.before)} to {dollars(v.eps.after)} a year
            </span>
          </div>
          <div>
            <span className="src-tag">The P/E did this</span>
            <strong className={tone(v.pe.pts)} data-testid="pe-part" data-pts={v.pe.pts}>
              {points(v.pe.pts)} pts
            </strong>
            <span className="small muted">
              {v.pe.before.toFixed(1)} to {v.pe.after.toFixed(1)} times
            </span>
          </div>
        </div>
        <p className="small" data-testid="move-story">
          {v.story}
        </p>
        {judged ? (
          <p className="small" data-testid="day-judged">
            {resultText(judged)}
          </p>
        ) : null}
        {val ? (
          <p className="small" data-testid="pe-against">
            {val.story}
          </p>
        ) : null}
        <Fold title="More on the P/E, rivals and credibility">
          <section className="moved flush" aria-label="The P/E part, by cause">
            <h2>What moved the P/E</h2>
            <StackedFall
              testid="move"
              part="pe"
              rows={v.peRows.map((x) => ({
                id: x.id,
                label: x.label,
                value: x.pts,
                notYou: x.notYou,
                detail: x.details.length ? <PathTable lines={x.details.map((d) => ({ id: d.cause, label: d.label, value: d.pts }))} fmt={points} /> : <p className="small muted">{x.note ?? 'No change this quarter.'}</p>,
              }))}
              delta={points}
              total={{ label: 'P/E change, in points', value: v.pe.pts }}
            />
          </section>
          {peers.length ? <PeerTable rows={peers} head="Against your rivals" /> : null}
          {trust ? (
            <div className="trust-block">
              <div className="trust-head">
                <span>Credibility</span>
                <strong data-testid="trust-change">{trust.from === trust.to ? `Stayed at ${trust.to}` : `${trust.from} to ${trust.to}`}</strong>
              </div>
              <CredibilityCauses change={trust} />
            </div>
          ) : null}
        </Fold>
      </section>
      <section className="voices memo flush">
        <Voice who="cfo">{cfoMemo(session)}</Voice>
      </section>
    </>
  );
}
