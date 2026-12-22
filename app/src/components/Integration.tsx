import type { Session } from '../../../game/session';
import { meter } from '../../../game/integration';
import { quarterLabel } from '../../../game/format';

/** Integration load against what the team can carry; `extra` adds the deal under consideration. */
export function IntegrationMeter({ session, extra = 0 }: { session: Session; extra?: number }) {
  const m = meter(session, extra);
  const now = extra ? meter(session) : m;
  const full = Math.max(m.load, m.capacity) * 1.12;
  const pct = (x: number) => `${(100 * x) / full}%`;
  return (
    <div className={`integration ${m.tone}`} data-testid="integration-meter" data-load={m.load} data-capacity={m.capacity}>
      <div className="integration-head">
        <span>{extra ? 'Integration load with this deal' : 'Integration load'}</span>
        <strong>
          {m.load} <span className="muted">of {m.capacity}</span>
        </strong>
      </div>
      <div className="integration-bar" role="meter" aria-valuemin={0} aria-valuemax={m.capacity} aria-valuenow={m.load} aria-label="Integration load against capacity">
        <div className="integration-fill add" style={{ width: pct(m.load) }} />
        {extra ? <div className="integration-fill" style={{ width: pct(now.load) }} /> : null}
        <span className="integration-cap" style={{ left: pct(m.capacity) }} />
      </div>
      <p className="small">
        {m.text}
        {m.fitsAt !== null ? ` Back within capacity by ${quarterLabel(m.fitsAt)}.` : ''} <span className="muted">{m.team}</span>
      </p>
    </div>
  );
}
