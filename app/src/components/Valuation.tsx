import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { noPeText, peMeans, type ValuationView, valuationView } from '../../../game/valuation';
import { stockEffects } from '../../../game/stock';
import { equityPosition } from '../../../game/workforce';
import { stockDiscount } from '../../../game/mna';
import { pct } from '../../../game/format';
import { PathTable } from './StackedFall';
import { Fold } from './bits';

const times = (x: number) => `${x.toFixed(1)}x`;
const turnsDelta = (x: number) => (Math.abs(x) < 0.05 ? '0.0' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`);

/** Your P/E and each rival's as bars, with your fair P/E marked. */
export function PeBars({ v }: { v: ValuationView }) {
  const bars = [
    ...v.rows.map((r) => ({ id: r.id, label: r.name, value: r.pe, growth: r.growth, you: r.you })),
    { id: 'sector', label: 'Sector', value: v.sector, growth: null, you: false },
  ];
  const none = v.rows.filter((r) => r.pe === null);
  const top = Math.max(v.fair, ...bars.map((b) => b.value ?? 0)) * 1.08;
  return (
    <div className="val-bars">
      <div className="val-row val-axis">
        <span />
        <span />
        <span>P/E</span>
        <span>Growth expected</span>
      </div>
      {bars.map((b) => (
        <div className={`val-row${b.you ? ' you' : ''}`} key={b.id} data-testid="val-row" data-id={b.id}>
          <span className="val-name">{b.label}</span>
          <span className="val-track" aria-hidden="true">
            {b.value === null ? null : <span className="val-bar" style={{ width: `${(100 * b.value) / top}%` }} />}
            <span className="val-fair" style={{ left: `${(100 * v.fair) / top}%` }} />
          </span>
          <strong>{b.value === null ? '–' : times(b.value)}</strong>
          <span className="muted">{b.growth === null ? '' : pct(b.growth, 1)}</span>
        </div>
      ))}
      {none.length ? <div className="small muted" data-testid="val-thin">No P/E for {none.map((r) => r.name).join(' or ')}: earnings too close to zero for one to mean anything. The average leaves {none.length > 1 ? 'them' : 'it'} out.</div> : null}
      <div className="small muted">The line marks {times(v.fair)}, a fair P/E for your growth.</div>
    </div>
  );
}

/** Your P/E against the rivals' and what your growth would earn. Why you trade where you do is on tap. */
export function Valuation({ session }: { session: Session }) {
  const v = useMemo(() => valuationView(session), [session]);
  if (!v || !peMeans(session.state)) return <p className="small muted" data-testid="val-none">{noPeText(session.state)}</p>;
  if (!v.means) return <p className="small muted" data-testid="val-none">You trade at {times(v.raw.pe)} earnings. There is nothing to compare it with: your rivals’ profits are too close to zero for a P/E to mean anything.</p>;
  return (
    <section className="moved flush valuation" aria-label="Your P/E" data-testid="valuation">
      <div className="val-heads">
        <div>
          <span className="stat-label">Your P/E</span>
          <strong data-testid="val-pe">{times(v.you.pe!)}</strong>
        </div>
        <div>
          <span className="stat-label">Rivals</span>
          <strong data-testid="val-rivals">{times(v.rivals)}</strong>
        </div>
        <div>
          <span className="stat-label">Fair for your growth</span>
          <strong data-testid="val-fair">{times(v.fair)}</strong>
        </div>
      </div>
      <PeBars v={v} />
      <Fold title="Why you trade where you do" note="Your P/E against your rivals’" value={turnsDelta(v.gap)} tone={v.gap > 0 ? 'gain' : v.gap < 0 ? 'loss' : 'muted'} testid="val-why">
        <p className="small" data-testid="val-story">
          {v.story} {v.verdict}
        </p>
        <PathTable lines={v.parts.map((p) => ({ id: p.id, label: p.label, value: p.turns }))} fmt={turnsDelta} />
        <div className="total-row">
          <span>Your P/E less theirs</span>
          <span className={v.gap > 0 ? 'gain' : v.gap < 0 ? 'loss' : 'muted'}>{turnsDelta(v.gap)}</span>
        </div>
        <p className="small muted">
          Fair P/E: what your rivals’ investors pay, moved for growth. The Street expects your EPS to grow {pct(v.you.growth, 1)} a year and theirs {pct(v.rivalGrowth, 1)}. Each point of growth is worth about {v.perPoint.toFixed(1)} on the P/E now.
        </p>
      </Fold>
    </section>
  );
}

/** What the stock is doing to the company. */
export function StockFeedback({ session }: { session: Session }) {
  const v = useMemo(() => stockEffects(session, equityPosition(session.workforce, session.state, session.quarter), stockDiscount(session)), [session]);
  return (
    <>
      <div className="panel" data-testid="stock-effects">
        <p className="small">{v.lead}</p>
        {v.rows.map((r) => (
          <div className="decision-row" key={r.id} data-testid="stock-effect" data-id={r.id}>
            <div className="decision-head">
              <span className="decision-title">
                {r.label}
                <span className="decision-meta">{r.note}</span>
              </span>
              <strong className={`nowrap ${r.tone}`}>{r.value}</strong>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
