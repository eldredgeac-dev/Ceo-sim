import { boardCause, CLEAR_BAR, GOAL_LABEL, WARN_BAR, boardLine, goalAbout, goalRows, goalText, probationRow, probationText, type BoardNote } from '../../../game/board';
import type { Session } from '../../../game/session';
import { signed } from './Credibility';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

/** Confidence from 0 to 100, with the warning line marked. `from` leaves a mark where it stood last quarter. */
export function Meter({ value, from }: { value: number; from?: number }) {
  const band = value < WARN_BAR ? 'low' : value < CLEAR_BAR ? 'mid' : 'high';
  return (
    <div className="meter" role="img" aria-label={`Board confidence ${value} of 100. Under ${WARN_BAR} brings a warning.`}>
      <div className="meter-track">
        <span className={`meter-fill ${band}`} style={{ width: `${Math.max(1, value)}%` }} />
        {from !== undefined && from !== value ? <span className="meter-was" style={{ left: `${from}%` }} /> : null}
        <span className="meter-line" style={{ left: `${WARN_BAR}%` }} />
      </div>
      <div className="meter-legend" aria-hidden="true">
        <span style={{ left: `${WARN_BAR}%` }}>{WARN_BAR}: warning</span>
      </div>
    </div>
  );
}

/** Where you stand with the board, on the briefing. */
export function BoardStrip({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  const b = s.board!;
  const row = probationRow(s);
  const last = b.log.at(-1);
  const change = last && last.quarter === s.quarter - 1 ? last.to - last.from : 0;
  const alarm = b.stage === 'probation' ? ' probation' : b.stage === 'warned' ? ' warned' : '';
  return (
    <button className={`board-strip${alarm}`} onClick={onOpen} data-testid="board-strip" data-stage={b.stage}>
      <div className="board-strip-head">
        <span>{boardLine(b)}</span>
        <strong>
          {b.confidence}
          {change ? <span className={`small ${tone(change)}`}> {signed(change)}</span> : null}
        </strong>
      </div>
      <Meter value={b.confidence} />
      {last && Math.abs(change) >= 3 && !b.probation ? <div className="small" data-testid="board-cause">{boardCause(last)}</div> : null}
      {b.probation ? (
        <div className="small" data-testid="probation-target">
          <strong>{probationText(b.probation)}, or you are fired.</strong>
          {row?.now !== null && row ? ` So far: ${goalText(b.probation.id, row.now)}.` : ''}
          {row?.eased ? ` The industry’s bad patch has eased the bar to ${goalText(b.probation.id, row.bar)}.` : ''}
        </div>
      ) : b.stage === 'warned' ? (
        <div className="small">Still under {WARN_BAR} next quarter, and you are on probation.</div>
      ) : null}
    </button>
  );
}

/** This year's goals against the year so far. */
export function GoalTable({ session: s }: { session: Session }) {
  const rows = goalRows(s);
  if (!rows.length) return null;
  const done = s.quarter % 4 === 0;
  return (
    <div className="panel" data-testid="goals">
      <table className="table goals">
        <thead>
          <tr>
            <th>Goal for the year</th>
            <th>{done ? 'You' : 'So far'}</th>
            <th>{done ? 'Needed' : 'Needed'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.goal.id} data-testid="goal-row" data-read={r.read}>
              <td>
                {GOAL_LABEL[r.goal.id]}
                <span className="small muted">{done ? goalAbout[r.goal.id] : `${goalText(r.goal.id, r.goal.aim)} ${r.goal.id === 'debt' ? 'or less by year-end' : 'for the year'}`}{!done && r.goal.before !== undefined ? `. Was ${goalText(r.goal.id, r.goal.before)} before your deal` : ''}</span>
              </td>
              <td className={r.read === 'ahead' ? 'gain' : r.read === 'behind' ? 'loss' : ''}>{goalText(r.goal.id, r.now)}</td>
              <td>
                {goalText(r.goal.id, r.bar)}
                {r.eased || r.boosted ? <span className="small muted">{r.eased ? 'eased' : r.goal.id === 'debt' ? 'tightened' : 'raised'}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((r) => r.eased) ? <p className="small muted">Eased: your rivals are having a bad year too, so the board takes that part off your goals.</p> : null}
      {rows.some((r) => r.boosted) ? <p className="small muted">Raised: your rivals are having a good year too, so the board adds that part to your goals.</p> : null}
    </div>
  );
}

/** Points that add up to a score. */
export function Points({ start, startLabel, lines, total, totalLabel, testid }: { start: number; startLabel: string; lines: BoardNote[]; total: number; totalLabel: string; testid: string }) {
  return (
    <div className="panel points" data-testid={testid}>
      <div className="points-line muted">
        <span>{startLabel}</span>
        <strong>{start}</strong>
      </div>
      {lines.map((l) => (
        <div className="points-line" key={l.label}>
          <span>
            {l.label}
            <span className="small muted">{l.text}</span>
          </span>
          <strong className={tone(l.points)}>{l.points ? signed(l.points) : '0'}</strong>
        </div>
      ))}
      <div className="points-line total">
        <span>{totalLabel}</span>
        <strong>{total}</strong>
      </div>
    </div>
  );
}
