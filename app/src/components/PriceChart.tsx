import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { tenureTsr } from '../../../game/session';
import { chartData, priceTicks, type ChartPoint, type Range } from '../../../game/chart';
import { pctDelta } from '../../../game/format';

const RANGES: Range[] = ['1M', '6M', '1Y', 'Tenure'];
// A 304px plot plus a 46px gutter for the price tag, the rivals' label and the scale.
const W = 350;
const PLOT = 304;
const H = 168;
const TOP = 10;
const BOTTOM = 142;
const E_Y = 158;
const GUTTER = PLOT + 7;
/** Labels in the gutter keep at least this far apart. */
const LABEL_GAP = 16;

const SPAN = { '1M': 'Past month', '6M': 'Past 6 months', '1Y': 'Past year' };

const fmt = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(x % 1 === 0 ? 0 : 1) : x.toFixed(2));

export function PriceChart({ session, ticker }: { session: Session; ticker: string }) {
  const [range, setRange] = useState<Range>('6M');
  const data = useMemo(() => chartData(session, range), [session, range]);
  const tsr = tenureTsr(session);
  const ps = data.points;

  let body: React.ReactNode;
  if (ps.length === 0) {
    body = <div className="chart-empty">Your tenure starts this quarter.</div>;
  } else {
    const lo = Math.min(...ps.map((p) => Math.min(p.price, p.rivals)));
    const hi = Math.max(...ps.map((p) => Math.max(p.price, p.rivals)));
    const ticks = priceTicks(lo, hi, 5).filter((t) => t >= lo - (hi - lo) * 0.15 && t <= hi + (hi - lo) * 0.15);
    const yMin = Math.min(lo, ticks[0] ?? lo);
    const yMax = Math.max(hi, ticks[ticks.length - 1] ?? hi);
    const y = (v: number) => BOTTOM - ((v - yMin) / Math.max(yMax - yMin, 1e-9)) * (BOTTOM - TOP);
    const x = (i: number) => 6 + (i / Math.max(1, ps.length - 1)) * (PLOT - 12);
    const line = (get: (p: ChartPoint) => number) => ps.map((p, i) => `${x(i).toFixed(1)},${y(get(p)).toFixed(1)}`).join(' ');
    const first = ps[0]!;
    const last = ps[ps.length - 1]!;
    const ly = y(last.price);
    // The rivals' label sits at the end of their line, pushed clear of the price tag when the two are close.
    let ry = y(last.rivals);
    if (Math.abs(ry - ly) < LABEL_GAP) ry = ly + (ry < ly ? -LABEL_GAP : LABEL_GAP);
    if (ry < TOP - 4) ry = ly + LABEL_GAP;
    if (ry > BOTTOM + 6) ry = ly - LABEL_GAP;
    const clear = (t: number) => Math.abs(y(t) - ly) >= LABEL_GAP - 1 && Math.abs(y(t) - ry) >= LABEL_GAP - 3;
    body = (
      <svg
        className="chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${ticker} ${range === 'Tenure' ? 'tenure' : range} price line, ${data.period.toLowerCase()}, from $${first.price.toFixed(2)} to $${last.price.toFixed(2)}. The rivals' average from the same start ends at $${last.rivals.toFixed(2)}. E marks earnings.`}
        data-testid="price-chart"
      >
        {ticks.filter(clear).map((t) => (
          <g key={t}>
            <line x1={0} x2={PLOT} y1={y(t)} y2={y(t)} stroke="var(--night-line)" strokeWidth={1} opacity={0.55} />
            <text x={GUTTER} y={y(t) + 4} fill="var(--night-dim)" fontSize={11}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {ps.map((p, i) =>
          p.earnings ? (
            <text key={i} data-earnings="" x={x(i)} y={E_Y + 4} fill="var(--night-dim)" fontSize={10} fontWeight={700} textAnchor="middle">
              E
            </text>
          ) : null,
        )}
        <polyline data-line="rivals" points={line((p) => p.rivals)} fill="none" stroke="var(--night-dim)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.7} />
        <text x={GUTTER} y={ry + 4} fill="var(--night-muted)" fontSize={11}>
          Rivals
        </text>
        <polyline data-line="stock" points={line((p) => p.price)} fill="none" stroke="var(--night-ink)" strokeWidth={2.75} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(ps.length - 1)} cy={ly} r={4} fill="var(--night-ink)" />
        <rect x={PLOT + 2} y={ly - 9} width={44} height={18} rx={4} fill="var(--night-ink)" />
        <text x={PLOT + 24} y={ly + 4} fill="var(--night)" fontSize={12} fontWeight={800} textAnchor="middle" data-testid="price-tag">
          {last.price.toFixed(2)}
        </text>
      </svg>
    );
  }

  // How the window you picked went: total return a year for the tenure, the price move for the rest.
  const change = (get: (p: ChartPoint) => number) => pctDelta(get(ps[ps.length - 1]!) / get(ps[0]!) - 1);
  const result =
    range !== 'Tenure'
      ? `${SPAN[range]}: ${ticker} ${change((p) => p.price)}, rivals ${change((p) => p.rivals)}`
      : session.quarter === 0
        ? session.start && !session.start.origin ? 'Your job here starts now' : 'Tenure starts now'
        : `Tenure return${tsr.annualized ? ' a year' : ''}: ${ticker} ${pctDelta(tsr.player)}, rivals ${pctDelta(tsr.peers)}`;

  return (
    <div className="chart-panel">
      <div className="chart-head">
        <div className="ranges" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button key={r} className="range" aria-pressed={r === range} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
        <div className="chart-period">{ps.length ? data.period : ''}</div>
      </div>
      {body}
      <div className="legend">
        <span>
          <span className="swatch-stock" />
          {ticker}
        </span>
        <span>
          <span className="swatch-rivals" />
          Rivals’ average
        </span>
        <span>
          <b>E</b> Earnings
        </span>
        <span className="tenure" data-testid="chart-result">
          {result}
        </span>
      </div>
    </div>
  );
}
