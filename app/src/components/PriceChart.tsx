import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { tenureTsr } from '../../../game/session';
import { chartData, priceTicks, type ChartPoint, type Measure, type Range } from '../../../game/chart';
import { dollars, pctDelta, splitNow } from '../../../game/format';
import { capText } from '../../../game/investors';
import { rivalMean, rivalSpec } from '../../../game/rivals';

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

const MEASURES: [Measure, string][] = [
  ['price', 'Share price'],
  ['return', 'Total return'],
  ['cap', 'Market cap'],
];

const fmtPrice = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(x % 1 === 0 ? 0 : 1) : x.toFixed(2));

/** The scale and the tag on your line. */
const SCALE: Record<Measure, (x: number) => string> = {
  price: fmtPrice,
  return: (x) => pctDelta(x, 0),
  cap: (x) => capText(x).replace('.0B', 'B'),
};
const TAG: Record<Measure, (x: number) => string> = { price: (x) => x.toFixed(2), return: (x) => pctDelta(x, Math.abs(x) >= 0.995 ? 0 : 1), cap: capText };
const SAID: Record<Measure, (x: number) => string> = { price: (x) => dollars(x * splitNow()), return: (x) => pctDelta(x), cap: capText };

/** Keep labels in the gutter apart and inside it, moving each as little as it can. */
function spread(ys: number[]): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k]!.y = Math.max(order[k]!.y, order[k - 1]!.y + LABEL_GAP);
  let cap = BOTTOM + 4;
  for (let k = order.length - 1; k >= 0; k--, cap -= LABEL_GAP) order[k]!.y = Math.min(order[k]!.y, cap);
  const out = [...ys];
  for (const o of order) out[o.i] = o.y;
  return out;
}

export function PriceChart({ session, ticker }: { session: Session; ticker: string }) {
  const [range, setRange] = useState<Range>('6M');
  const [measure, setMeasure] = useState<Measure>('price');
  const data = useMemo(() => chartData(session, range, measure), [session, range, measure]);
  const tsr = tenureTsr(session);
  // Prices in today's shares: past a stock split, the whole line moves with it.
  const k = measure === 'price' ? splitNow() : 1;
  const ps = k === 1 ? data.points : data.points.map((p) => ({ ...p, price: p.price / k, rivals: p.rivals / k }));

  let body: React.ReactNode;
  if (ps.length === 0) {
    body = <div className="chart-empty">Your tenure starts this quarter.</div>;
  } else {
    // The price has one line for the rivals' average. Total return and market cap compare as they are, so each rival has its own.
    const lines = measure === 'price' ? [{ id: 'rivals', name: 'Rivals', color: 'var(--night-dim)', get: (p: ChartPoint) => p.rivals }] : session.rivals.map((r, k) => ({ id: r.id, name: rivalSpec(r.id).ticker, color: rivalSpec(r.id).color, get: (p: ChartPoint) => p.each[k]! }));
    const all = ps.flatMap((p) => [p.price, ...lines.map((l) => l.get(p))]);
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    const ticks = priceTicks(lo, hi, 5).filter((t) => t >= lo - (hi - lo) * 0.15 && t <= hi + (hi - lo) * 0.15);
    const yMin = Math.min(lo, ticks[0] ?? lo);
    const yMax = Math.max(hi, ticks[ticks.length - 1] ?? hi);
    const y = (v: number) => BOTTOM - ((v - yMin) / Math.max(yMax - yMin, 1e-9)) * (BOTTOM - TOP);
    const x = (i: number) => 6 + (i / Math.max(1, ps.length - 1)) * (PLOT - 12);
    const line = (get: (p: ChartPoint) => number) => ps.map((p, i) => `${x(i).toFixed(1)},${y(get(p)).toFixed(1)}`).join(' ');
    const first = ps[0]!;
    const last = ps[ps.length - 1]!;
    const ly = y(last.price);
    // Each label sits at the end of its line, pushed clear of the others when they are close.
    const [tagY, ...labelY] = spread([ly, ...lines.map((l) => y(l.get(last)))]) as [number, ...number[]];
    const clear = (t: number) => Math.abs(y(t) - tagY) >= LABEL_GAP - 1 && labelY.every((l) => Math.abs(y(t) - l) >= LABEL_GAP - 3);
    const said = SAID[measure];
    body = (
      <svg
        className="chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${ticker} ${range === 'Tenure' ? 'tenure' : range} ${MEASURES.find(([m]) => m === measure)![1].toLowerCase()} line, ${data.period.toLowerCase()}, from ${said(first.price)} to ${said(last.price)}. ${measure === 'price' ? `The rivals' average from the same start ends at ${said(last.rivals)}` : `${lines.map((l) => `${l.name} ends at ${said(l.get(last))}`).join(', ')}`}. E marks earnings.`}
        data-testid="price-chart"
      >
        {ticks.filter(clear).map((t) => (
          <g key={t}>
            <line x1={0} x2={PLOT} y1={y(t)} y2={y(t)} stroke="var(--night-line)" strokeWidth={1} opacity={0.55} />
            <text x={GUTTER} y={y(t) + 4} fill="var(--night-dim)" fontSize={11}>
              {SCALE[measure](t)}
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
        {lines.map((l, k) => (
          <g key={l.id}>
            <polyline data-line={l.id} data-end={l.get(last)} points={line(l.get)} fill="none" stroke={l.color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={measure === 'price' ? 0.7 : 0.9} />
            <text x={GUTTER} y={labelY[k]! + 4} fill={measure === 'price' ? 'var(--night-muted)' : l.color} fontSize={11}>
              {l.name}
            </text>
          </g>
        ))}
        <polyline data-line="stock" points={line((p) => p.price)} fill="none" stroke="var(--night-ink)" strokeWidth={2.75} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(ps.length - 1)} cy={ly} r={4} fill="var(--night-ink)" />
        <rect x={PLOT + 2} y={tagY - 9} width={44} height={18} rx={4} fill="var(--night-ink)" />
        <text x={PLOT + 24} y={tagY + 4} fill="var(--night)" fontSize={measure === 'price' ? 12 : 11} fontWeight={800} textAnchor="middle" data-testid="price-tag">
          {TAG[measure](last.price)}
        </text>
      </svg>
    );
  }

  // How the window you picked went, in the measure you picked: total return a year for the tenure.
  const change = (get: (p: ChartPoint) => number) => (measure === 'return' ? pctDelta(get(ps[ps.length - 1]!)) : pctDelta(get(ps[ps.length - 1]!) / get(ps[0]!) - 1));
  const growth = () => pctDelta(rivalMean(session.rivals, (_, k) => ps[ps.length - 1]!.each[k]! / ps[0]!.each[k]! - 1));
  const moved = () => `${ticker} ${change((p) => p.price)}, rivals’ average ${measure === 'cap' ? growth() : change((p) => p.rivals)}`;
  const result =
    range !== 'Tenure'
      ? `${SPAN[range]}: ${moved()}`
      : session.quarter === 0
        ? session.start && !session.start.origin ? 'Your job here starts now' : 'Tenure starts now'
        : measure === 'return'
          ? `Since you took over${tsr.annualized ? ', a year' : ''}: ${ticker} ${pctDelta(tsr.player)}, rivals’ average ${pctDelta(tsr.peers)}`
          : `Since you took over: ${moved()}`;

  return (
    <div className="chart-panel">
      <div className="ranges measures" role="group" aria-label="Chart shows">
        {MEASURES.map(([m, label]) => (
          <button key={m} className="range" aria-pressed={m === measure} onClick={() => setMeasure(m)}>
            {label}
          </button>
        ))}
      </div>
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
        {measure === 'price' ? (
          <span>
            <span className="swatch-rivals" />
            Rivals’ average
          </span>
        ) : null}
        <span>
          <b>E</b> Earnings
        </span>
        {measure === 'return' ? <span>Price and dividends, reinvested</span> : null}
        <span className="tenure" data-testid="chart-result">
          {result}
        </span>
      </div>
    </div>
  );
}
