import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { tenureTsr } from '../../../game/session';
import { chartData, priceTicks, type Range } from '../../../game/chart';
import { pctDelta } from '../../../game/format';
import { rivalSpec } from '../../../game/rivals';

const RANGES: Range[] = ['1M', '6M', '1Y', 'Tenure'];
// Geometry from design/1-briefing.html: 316px plot plus a 34px price gutter.
const W = 350;
const PLOT = 316;
const H = 178;
const TOP = 6;
const BOTTOM = 128;
const E_Y = 142;
const VOL_BASE = 176;
const VOL_MAX = 26;

const fmt = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(x % 1 === 0 ? 0 : 1) : x.toFixed(2));

export function PriceChart({ session, ticker }: { session: Session; ticker: string }) {
  const [range, setRange] = useState<Range>('6M');
  const data = useMemo(() => chartData(session, range), [session, range]);
  const tsr = tenureTsr(session);
  const cs = data.candles;

  let body: React.ReactNode;
  if (cs.length === 0) {
    body = <div className="chart-empty">Your tenure starts this quarter.</div>;
  } else {
    const lo = Math.min(...cs.map((c) => Math.min(c.l, c.ma, ...c.rivals)));
    const hi = Math.max(...cs.map((c) => Math.max(c.h, c.ma, ...c.rivals)));
    const ticks = priceTicks(lo, hi).filter((t) => t >= lo - (hi - lo) * 0.15 && t <= hi + (hi - lo) * 0.15);
    const yMin = Math.min(lo, ticks[0] ?? lo);
    const yMax = Math.max(hi, ticks[ticks.length - 1] ?? hi);
    const y = (p: number) => BOTTOM - ((p - yMin) / Math.max(yMax - yMin, 1e-9)) * (BOTTOM - TOP);
    const step = PLOT / cs.length;
    const bw = Math.max(1.2, step * 0.62);
    const x = (i: number) => step * (i + 0.5);
    const vMax = Math.max(...cs.map((c) => c.v));
    const last = cs[cs.length - 1]!;
    const lastUp = last.c >= last.o;
    const lastColor = lastUp ? 'var(--up)' : 'var(--down)';
    const ly = y(last.c);
    const line = (get: (i: number) => number) => cs.map((_, i) => `${x(i).toFixed(1)},${get(i).toFixed(1)}`).join(' ');
    const first = cs[0]!;
    body = (
      <svg
        className="chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${ticker} ${range === 'Tenure' ? 'tenure' : range} price chart: ${data.period.toLowerCase()} candles from $${first.o.toFixed(2)} to $${last.c.toFixed(2)}, ${data.maLabel}, rival lines rebased to the same start, and earnings dates`}
        data-testid="price-chart"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={0} x2={PLOT} y1={y(t)} y2={y(t)} stroke="var(--night-line)" strokeWidth={1} />
            <text x={320} y={y(t) + 4} fill="var(--night-dim)" fontSize={10}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {session.rivals.map((r, k) => (
          <polyline
            key={r.id}
            data-rival={r.id}
            points={line((i) => y(cs[i]!.rivals[k]!))}
            fill="none"
            stroke={rivalSpec(r.id).color}
            strokeWidth={1.1}
            strokeDasharray="3 2"
            opacity={0.85}
          />
        ))}
        {cs.map((c, i) => {
          const up = c.c >= c.o;
          const color = up ? 'var(--up)' : 'var(--down)';
          const top = y(Math.max(c.o, c.c));
          const h = Math.max(1.2, Math.abs(y(c.o) - y(c.c)));
          return (
            <g key={i} data-candle={up ? 'up' : 'down'}>
              <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={color} strokeWidth={1} />
              <rect x={x(i) - bw / 2} y={top} width={bw} height={h} fill={up ? 'var(--night)' : color} stroke={color} strokeWidth={1} />
            </g>
          );
        })}
        <polyline points={line((i) => y(cs[i]!.ma))} fill="none" stroke="var(--gold)" strokeWidth={1.6} />
        {cs.map((c, i) =>
          c.earnings ? (
            <g key={`e${i}`} data-earnings="">
              <circle cx={x(i)} cy={E_Y} r={6} fill="var(--night-line)" />
              <text x={x(i)} y={E_Y + 3.5} fill="var(--night-ink)" fontSize={9} fontWeight={700} textAnchor="middle">
                E
              </text>
            </g>
          ) : null,
        )}
        {cs.map((c, i) => {
          const h = Math.max(1, (c.v / vMax) * VOL_MAX);
          return <rect key={`v${i}`} x={x(i) - bw / 2} y={VOL_BASE - h} width={bw} height={h} fill={c.c >= c.o ? 'var(--up)' : 'var(--down)'} opacity={0.45} />;
        })}
        <line x1={0} x2={PLOT} y1={ly} y2={ly} stroke={lastColor} strokeWidth={1} strokeDasharray="2 2" />
        <rect x={PLOT} y={ly - 8} width={34} height={16} rx={3} fill={lastColor} />
        <text x={333} y={ly + 4} fill="var(--night)" fontSize={10} fontWeight={800} textAnchor="middle">
          {last.c.toFixed(2)}
        </text>
      </svg>
    );
  }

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
        <div className="chart-period">{cs.length ? data.period : ''}</div>
      </div>
      {body}
      <div className="legend">
        <span>
          <span className="swatch-ma" />
          {data.maLabel}
        </span>
        {session.rivals.map((r) => (
          <span key={r.id}>
            <span className="peer-swatch" style={{ borderTopColor: rivalSpec(r.id).color, borderTopStyle: 'dashed' }} />
            {rivalSpec(r.id).ticker}
          </span>
        ))}
        <span className="tenure">
          {session.quarter === 0 ? 'Tenure starts now' : `Tenure ${pctDelta(tsr.player)}${tsr.annualized ? '/yr' : ''} vs. peers ${pctDelta(tsr.peers)}`}
        </span>
      </div>
    </div>
  );
}
