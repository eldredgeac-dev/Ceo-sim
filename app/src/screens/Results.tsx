import { kpisSoFar, reportedLine } from '../../../game/restated';
import { useMemo } from 'react';
import type { Session } from '../../../game/session';

import { capitalize, dollars, quarterLabel, quarterTag } from '../../../game/format';
import { MARK_HEADS, businessView, decisionsView, type MarkRow, type BusinessRow, type DecisionRow, type Delta } from '../../../game/results';
import { kpiFlags } from '../../../game/kpis';
import { rdFlagContext } from '../../../game/cards';
import type { PeerRow } from '../../../game/peers';
import { Fold, Icon } from '../components/bits';

const Back = ({ onBack, when }: { onBack: () => void; when: string }) => (
  <header className="backbar">
    <button className="iconbtn" aria-label="Back" onClick={onBack}>
      {Icon.back}
    </button>
    <div className="small muted">{when}</div>
  </header>
);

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

/** The numbers behind the last quarter, from the Company tab: against a year ago, against no choices at all, and what comes next. */
export function BusinessResults({ session, onBack }: { session: Session; onBack: () => void }) {
  const v = useMemo(() => businessView(session), [session]);
  const flags = kpiFlags(kpisSoFar(session), { rd: rdFlagContext(session) }).slice(0, 2);
  return (
    <>
      <Back onBack={onBack} when={quarterLabel(session.quarter - 1)} />
      <div className="page">
        <h1>The numbers, and your effect on them</h1>
        <p className="lead" data-testid="business-story">
          {v.story}
        </p>
        <Numbers rows={v.rows} head="This quarter" first="vs last year" testid="business-now" />
        {reportedLine(session, session.records.length - 5) ? <p className="small muted" data-testid="reported-line">{reportedLine(session, session.records.length - 5)}</p> : null}
        <Numbers rows={v.next} head="What comes next" first={v.sinceFirst ? 'vs first qtr' : 'vs last year'} testid="business-next-up" />
        <p className="small muted">
          “Your effect” is today’s number less what it would be if you had made no choices: the same game, replayed on the default plan.
        </p>
        {v.watch.length + flags.length ? (
          <div className="panel flags" aria-label="Watch list">
            {v.watch.map(({ text, good }) => (
              <div className={`flag ${good ? 'green' : 'amber'}`} key={text} data-testid="unit-watch">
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
    <details className="fold pay-row" data-testid="recap-item" data-verdict={r.verdict}>
      <summary>
        <span className="fold-title">
          {i.title.replace('?: ', ': ')}
          <small>{meta}</small>
        </span>
        <strong className={r.soFar.tone}>{r.soFar.text}</strong>
        {Icon.chevron}
      </summary>
      <div className="fold-body">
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
    </details>
  );
}

/** What each choice has earned so far, one number each. Sales, margins and cash are on tap. */
export function DecisionResults({ session, onBack }: { session: Session; onBack: () => void }) {
  const v = useMemo(() => decisionsView(session), [session]);
  return (
    <>
      <Back onBack={onBack} when={quarterLabel(session.quarter - 1)} />
      <div className="page">
        <h1>Are your decisions paying off?</h1>
        <section className="moved flush" aria-label="Your choices and this quarter’s EPS">
          <div className="eps-sum">
            <div>
              <span className="stat-label">Had you made none</span>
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
        {v.strategy ? (
          <section className="panel strategy-effect" data-testid="strategy-effect">
            <div className="strategy-top">
              <strong>{v.strategy.title}</strong>
            </div>
            <p className="small">{v.strategy.text}</p>
            <div className="decision-fx">
              <span>EPS this quarter <b className={v.strategy.eps.tone}>{v.strategy.eps.text}</b></span>
              <span>Sales <b className={v.strategy.sales.tone}>{v.strategy.sales.text}</b></span>
              <span>EPS since you picked it <b className={v.strategy.soFar.tone}>{v.strategy.soFar.text}</b></span>
            </div>
          </section>
        ) : null}
        {v.groups.length === 0 ? (
          <div className="panel recap-empty" data-testid="recap-empty">
            <p className="small">Nothing to measure yet: everything ran on the default plan. Start an initiative or decide a card, and what it does shows here.</p>
          </div>
        ) : (
          v.groups.map((g) => (
            <section key={g.id} data-testid="verdict" data-id={g.id}>
              <div className="verdict-head">
                <h2>{g.label}</h2>
                <span className="small muted">All EPS since you chose</span>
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
          <Fold title="How this quarter adds up" value={v.you.text} tone={v.you.tone} testid="choices-sum">
            <div>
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
          </Fold>
        ) : null}
        <p className="small muted">Measured, not estimated: each is this game against the same game without that one choice. Margins are the whole company’s, in points. Cash is after deals, buybacks and debt.</p>
      </div>
    </>
  );
}
