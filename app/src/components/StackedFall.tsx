import { useId, useState, type ReactNode } from 'react';

export interface FallRow {
  id: string;
  label: string;
  value: number;
  /** A line under the label: when, and by whom. */
  meta?: string;
  notYou?: boolean;
  /** Shown when the bar is tapped. */
  detail?: ReactNode;
}

interface End {
  label: string;
  value: number;
}

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

/**
 * A waterfall for long labels: the label and number on one line, the bar under them, each bar starting
 * where the last one ended. Tap a bar for what is behind it. With `from`, it runs between two levels;
 * without, from zero.
 */
export function StackedFall({ rows, delta, level, from, to, total, testid, part }: { rows: FallRow[]; delta: (x: number) => string; level?: (x: number) => string; from?: End; to?: End; total: End; testid: string; part?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  const start = from?.value ?? 0;
  const steps = rows.map((r, i) => {
    const a = start + rows.slice(0, i).reduce((s, x) => s + x.value, 0);
    return { r, a, b: a + r.value };
  });
  const all = [start, start + total.value, ...steps.map((s) => s.b)];
  const lo = Math.min(...all);
  const span = Math.max(1e-9, Math.max(...all) - lo);
  const x = (v: number) => 1 + (98 * (v - lo)) / span;
  const end = (e: End, id: string) => (
    <div className="stack-end">
      <span>{e.label}</span>
      <strong data-testid={`${testid}-${id}`}>{level!(e.value)}</strong>
    </div>
  );
  return (
    <div className="stack" data-testid={part ? `${testid}-${part}` : testid}>
      {from ? end(from, 'from') : null}
      {steps.map(({ r, a, b }) => {
        const isOpen = open === r.id;
        const panel = `${base}-${r.id}`;
        return (
          <div key={r.id} className={`stack-item${isOpen ? ' open' : ''}`}>
            <button className="stack-row" aria-expanded={isOpen} aria-controls={panel} onClick={() => setOpen(isOpen ? null : r.id)} data-testid={`${testid}-row`} data-id={r.id} data-value={r.value}>
              <span className="stack-line">
                <span className="stack-label">
                  {r.label}
                  {r.notYou ? <span className="not-you">not you</span> : r.meta ? <span className="stack-meta">{r.meta}</span> : null}
                </span>
                <strong className={tone(r.value)}>{delta(r.value)}</strong>
              </span>
              <span className="stack-track" aria-hidden="true">
                <span className="stack-link" style={{ left: `${x(a)}%` }} />
                {r.value === 0 ? null : <span className={`stack-bar ${r.value > 0 ? 'pos' : 'neg'}${r.notYou ? ' outside' : ''}`} style={{ left: `${x(Math.min(a, b))}%`, width: `${Math.max(0.8, (98 * Math.abs(r.value)) / span)}%` }} />}
              </span>
            </button>
            {isOpen ? (
              <div className="stack-detail" id={panel} data-testid={`${testid}-detail`}>
                {r.detail}
              </div>
            ) : null}
          </div>
        );
      })}
      {to ? end(to, 'to') : null}
      <div className="total-row">
        <span>{total.label}</span>
        <span className={tone(total.value)} data-testid={`${testid}-${part ? `${part}-` : ''}total`}>
          {delta(total.value)}
        </span>
      </div>
    </div>
  );
}

/** Lines that add up to a bar. */
export function PathTable({ lines, fmt }: { lines: { id: string; label: string; value: number; meta?: string }[]; fmt: (x: number) => string }) {
  return (
    <div className="path">
      {lines.map((l) => (
        <div className="path-line" key={l.id} data-testid="path-line" data-id={l.id} data-value={l.value}>
          <span>
            {l.label}
            {l.meta ? <span className="muted"> · {l.meta}</span> : null}
          </span>
          <strong className={tone(l.value)}>{fmt(l.value)}</strong>
        </div>
      ))}
    </div>
  );
}
