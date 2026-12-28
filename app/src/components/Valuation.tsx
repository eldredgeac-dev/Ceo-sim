import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { valuationView } from '../../../game/valuation';
import { stockEffects } from '../../../game/stock';
import { equityPosition } from '../../../game/workforce';
import { stockDiscount } from '../../../game/mna';
import { pct } from '../../../game/format';
import { PathTable } from './StackedFall';

const times = (x: number) => `${x.toFixed(1)}x`;
const turnsDelta = (x: number) => (Math.abs(x) < 0.05 ? '0.0' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`);

/** Your P/E against the rivals' and the sector's, what your growth would earn, and why you trade where you do. */
export function Valuation({ session }: { session: Session }) {
  const v = useMemo(() => valuationView(session), [session]);
  if (!v) return <p className="small muted">With next to no earnings, a P/E says nothing. It comes back when profits do.</p>;
  const bars = [
    ...v.rows.map((r) => ({ id: r.id, label: r.name, value: r.pe, growth: r.growth, you: r.you })),
    { id: 'sector', label: 'Sector', value: v.sector, growth: null, you: false },
  ];
  const top = Math.max(v.fair, ...bars.map((b) => b.value ?? 0)) * 1.08;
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
      <p className="small" data-testid="val-story">
        {v.story} {v.verdict}
      </p>
      <div className="val-bars">
        <div className="val-row val-axis">
          <span />
          <span />
          <span>P/E</span>
          <span>EPS growth</span>
        </div>
        {bars.map((b) => (
          <div className={`val-row${b.you ? ' you' : ''}`} key={b.id} data-testid="val-row" data-id={b.id}>
            <span className="val-name">{b.label}</span>
            <span className="val-track" aria-hidden="true">
              {b.value === null ? null : <span className="val-bar" style={{ width: `${(100 * b.value) / top}%` }} />}
              <span className="val-fair" style={{ left: `${(100 * v.fair) / top}%` }} />
            </span>
            <strong>{b.value === null ? 'n/a' : times(b.value)}</strong>
            <span className="muted">{b.growth === null ? '' : pct(b.growth, 1)}</span>
          </div>
        ))}
        <div className="small muted">The line marks your fair P/E.</div>
      </div>
      <p className="small muted">
        Fair P/E: what your rivals’ investors pay, moved for growth. The Street expects your EPS to grow {pct(v.you.growth, 1)} a year and theirs {pct(v.rivalGrowth, 1)}. Each point of growth is worth about {v.perPoint.toFixed(1)} on the P/E now.
      </p>
      <h3 className="growth-sub">Why you trade {v.gap > 0.05 ? 'above' : v.gap < -0.05 ? 'below' : 'level with'} your rivals</h3>
      <PathTable lines={v.parts.map((p) => ({ id: p.id, label: p.label, value: p.turns }))} fmt={turnsDelta} />
      <div className="total-row">
        <span>Your P/E less theirs</span>
        <span className={v.gap > 0 ? 'gain' : v.gap < 0 ? 'loss' : 'muted'}>{turnsDelta(v.gap)}</span>
      </div>
    </section>
  );
}

/** What the stock is doing to the company. */
export function StockFeedback({ session }: { session: Session }) {
  const v = useMemo(() => stockEffects(session, equityPosition(session.workforce, session.state, session.quarter), stockDiscount(session)), [session]);
  return (
    <>
      <h2>What your stock does to the company</h2>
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
