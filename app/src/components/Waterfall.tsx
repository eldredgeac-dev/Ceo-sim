import type { ReactNode } from 'react';
import type { Bridge, BridgeRow } from '../../../game/bridges';

const TAG = { quality: null, engineering: 'financial', neutral: null } as const;

/** A waterfall in the style of "What moved it": each bar starts where the last one ended. */
export function Waterfall({ bridge, level, delta, note, testid, big }: { big?: boolean; bridge: Bridge; level: (x: number) => string; delta: (x: number) => string; note?: (r: BridgeRow) => ReactNode; testid: string }) {
  const steps = bridge.rows.map((r, i) => {
    const start = bridge.from + bridge.rows.slice(0, i).reduce((a, x) => a + x.value, 0);
    return { r, start, end: start + r.value };
  });
  const all = [bridge.from, bridge.to, ...steps.map((x) => x.end)];
  const lo = Math.min(...all);
  const span = Math.max(1e-9, Math.max(...all) - lo);
  // Leave a little room so the first and last markers are never on the edge.
  const x = (v: number) => 3 + (94 * (v - lo)) / span;
  const change = bridge.to - bridge.from;
  const end = (label: string, v: number, id: string) => (
    <div className="bar-row fall-end">
      <span className="lbl">{label}</span>
      <div className="fall-track" aria-hidden="true">
        <div className="fall-mark" style={{ left: `${x(v)}%` }} />
      </div>
      <strong data-testid={`${testid}-${id}`}>{level(v)}</strong>
    </div>
  );
  return (
    <div className={`fall${big ? ' big' : ''}`} data-testid={testid}>
      {end(bridge.fromLabel, bridge.from, 'from')}
      {steps.map(({ r, start, end: stop }) => {
        const tag = r.kind ? TAG[r.kind] : null;
        const extra = note?.(r);
        return (
          <div key={r.id}>
            <div className="bar-row" data-testid={`${testid}-row`} data-id={r.id} data-value={r.value}>
              <span className="lbl">
                {r.label}
                {tag ? <span className={`src-tag ${r.kind}`}>{tag}</span> : null}
              </span>
              <div className="fall-track" aria-hidden="true">
                <div className={`fall-link ${r.value === 0 ? 'through' : ''}`} style={{ left: `${x(start)}%` }} />
                {r.value === 0 ? null : <div className={`fall-bar ${r.value >= 0 ? 'pos' : 'neg'}`} style={{ left: `${x(Math.min(start, stop))}%`, width: `${Math.max(0.8, (94 * Math.abs(r.value)) / span)}%` }} />}
              </div>
              <strong className={r.value > 0 ? 'gain' : r.value < 0 ? 'loss' : 'muted'}>{delta(r.value)}</strong>
            </div>
            {extra ? <div className="small muted fall-note">{extra}</div> : null}
          </div>
        );
      })}
      {end(bridge.toLabel, bridge.to, 'to')}
      <div className="total-row">
        <span>Change</span>
        <span className={change >= 0 ? 'gain' : 'loss'} data-testid={`${testid}-total`}>
          {delta(change)}
        </span>
      </div>
    </div>
  );
}
