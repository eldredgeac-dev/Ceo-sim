import { STEPS, open } from '../../../game/size';
import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { DAY, LEVEL_LABEL, dayFrom, dayValue, goalText, nextDay, track, type DayResult } from '../../../game/investorday';
import { lengthOf } from '../../../game/session';
import { money, pct, quarterLabel, quarterTag } from '../../../game/format';

/** The Investor Day targets you are being held to: where each one is, and the CFO's odds. */
export function DayTrack({ session, brief = false }: { session: Session; brief?: boolean }) {
  const rows = useMemo(() => track(session), [session]);
  const d = session.day.now;
  if (!d) return null;
  return (
    <div className="panel day-track" data-testid="day-track">
      {rows.map((r) => (
        <div className="day-row" key={r.metric} data-testid="day-row">
          <div className="day-row-head">
            <span className="day-name">{r.label}</span>
            <span className={`chip day-${r.tone}`}>{r.status}</span>
          </div>
          <div className="small">
            <strong>{r.now}</strong> now, target <strong>{r.goal}</strong>
            {brief ? '' : <span className="muted">{r.start ? ` (from ${r.start})` : ''}. {LEVEL_LABEL[r.level]}. CFO’s odds {pct(r.odds)}.</span>}
          </div>
        </div>
      ))}
      <div className="small muted day-foot">
        Judged with the {quarterLabel(d.due)} results{d.stake < 1 ? ', at a third of the usual stakes' : ''}.{d.resetAt !== undefined ? ` Reset in ${quarterTag(d.resetAt)}.` : ''}
      </div>
    </div>
  );
}

const Past = ({ r }: { r: DayResult }) => (
  <div className="day-row">
    <div className="small muted">
      Set {quarterTag(r.held)}, judged {quarterTag(r.quarter)}
    </div>
    {r.targets.map((t) => (
      <div className="day-row-head" key={t.metric}>
        <span className="small">
          {DAY[t.metric].label}: <strong>{t.metric === 'revenue' ? (t.hit ? 'reached' : 'fell short') : dayValue(t.metric, t.actual, 1, 1)}</strong>
          {t.metric === 'revenue' ? '' : `, target ${goalText(t, 1, 1, true)}`}
        </span>
        <span className={`chip ${t.hit ? 'done' : 'failed'}`}>{t.hit ? 'Hit' : 'Missed'}</span>
      </div>
    ))}
  </div>
);

/** Investor Day on the Company tab: targets standing, and how past ones ended. */
export function DayPanel({ session }: { session: Session }) {
  const s = session;
  const next = nextDay(s.quarter, dayFrom(s));
  return (
    <>
      <h2>Investor Day targets</h2>
      {s.day.now ? <DayTrack session={s} /> : <p className="small muted">{!open(s, 'coverage') ? `The Street doesn’t ask a company this small for three-year targets. That starts at ${money(STEPS[1]!.at)} in sales.` : next < lengthOf(s) ? `No targets yet. You hold an Investor Day in ${quarterLabel(next)} and tell the Street where the company will be in three years.` : 'No targets standing.'}</p>}
      {s.day.results.length ? (
        <div className="panel day-track" data-testid="day-results">
          {s.day.results.map((r) => (
            <Past key={r.quarter} r={r} />
          ))}
        </div>
      ) : null}
    </>
  );
}
