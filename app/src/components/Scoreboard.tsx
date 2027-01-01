import { kpisSoFar } from '../../../game/restated';
import type { Session } from '../../../game/session';
import { RANGES, fcfMargin, kpiFlags, rdProjects, ttmOf, type Kpi, type KpiFlag, type MetricId } from '../../../game/kpis';
import { rdFlagContext } from '../../../game/cards';
import { debtMultiple, money, multiple, pct, pctDelta, quarterTag } from '../../../game/format';

/** An 8-quarter trend line. */
function Sparkline({ values, tone }: { values: number[]; tone: string }) {
  const w = 72;
  const h = 24;
  if (values.length < 2) return <svg className="spark" width={w} height={h} aria-hidden="true" />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || Math.abs(hi) * 0.01 || 1;
  const x = (i: number) => 2 + (i * (w - 4)) / (values.length - 1);
  const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className={`spark ${tone}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="2.4" />
    </svg>
  );
}

interface Metric {
  id: MetricId;
  label: string;
  series: (k: Kpi, all: Kpi[], i: number) => number;
  value: (k: Kpi, all: Kpi[]) => string;
  sub: (k: Kpi, all: Kpi[]) => string;
}

const range = (r: readonly [number, number]) => `${+(r[0] * 100).toFixed(1)}–${+(r[1] * 100).toFixed(1)}%`;
const ttmFcf = (all: Kpi[], i: number) => fcfMargin(all.slice(0, i + 1));

const METRICS: Metric[] = [
  { id: 'revenue', label: 'Revenue', series: (k) => k.revenue, value: (k) => money(k.revenue), sub: (k) => `Orders ${money(k.orders)} this quarter` },
  {
    id: 'bookToBill',
    label: 'Book-to-bill',
    series: (k) => k.bookToBill,
    value: (k) => k.bookToBill.toFixed(2),
    sub: (k) => `Backlog ${money(k.backlog)}, ${((3 * k.backlog) / k.revenue).toFixed(1)} months of shipments`,
  },
  { id: 'salesPipeline', label: 'Sales pipeline', series: (k) => k.salesPipeline, value: (k) => money(k.salesPipeline), sub: () => 'Open opportunities, weighted by sales capacity' },
  { id: 'rdPipeline', label: 'R&D pipeline', series: (k) => k.rdPipeline, value: (k) => money(k.rdPipeline), sub: () => 'Risk-adjusted value of programs (see below)' },
  { id: 'grossMargin', label: 'Gross margin', series: (k) => k.grossMargin, value: (k) => pct(k.grossMargin, 1), sub: () => `Industrial range ${range(RANGES.grossMargin)}` },
  {
    id: 'sgaPct',
    label: 'SG&A % of revenue',
    series: (k) => k.sgaPct,
    value: (k) => pct(k.sgaPct, 1),
    sub: (k, all) => (all.length > 1 ? `SG&A ${pctDelta(k.sgaGrowth)} vs revenue ${pctDelta(k.revenueGrowth)} last qtr · range ${range(RANGES.sgaPct)}` : `Industrial range ${range(RANGES.sgaPct)}`),
  },
  { id: 'rdPct', label: 'R&D % of revenue', series: (k) => k.rdPct, value: (k) => pct(k.rdPct, 1), sub: () => `Industrial range 2–4.5%` },
  { id: 'capexPct', label: 'Capex', series: (k) => k.capex, value: (k) => money(k.capex), sub: (k) => `${pct(k.capexPct, 1)} of revenue · range ${range(RANGES.capexPct)}` },
  {
    id: 'fcfMargin',
    label: 'Free cash flow',
    series: (k) => k.fcf,
    value: (k) => money(k.fcf),
    sub: (_k, all) => (all.length >= 4 ? `${pct(ttmFcf(all, all.length - 1), 1)} of revenue over the year · range ${range(RANGES.fcfMargin)}` : `Range ${range(RANGES.fcfMargin)} of revenue`),
  },
  { id: 'leverage', label: 'Net debt / EBITDA', series: (k) => k.leverage, value: (k) => debtMultiple(k.leverage), sub: () => 'Industrial range 1.0–2.8x' },
  // People (M3)
  { id: 'morale', label: 'Morale', series: (k) => k.morale ?? 0, value: (k) => `${Math.round(k.morale ?? 0)}`, sub: () => 'Company, 0–100. Below 50, people start looking.' },
  {
    id: 'attrition',
    label: 'Attrition',
    series: (k) => k.attrition ?? 0,
    value: (k) => pct(k.attrition ?? 0, 1),
    sub: () => `A year, all divisions · range ${range(RANGES.attrition)}`,
  },
  { id: 'headcount', label: 'Headcount', series: (k) => k.headcount ?? 0, value: (k) => `${((k.headcount ?? 0) / 1000).toFixed(1)}k`, sub: (k) => `$${Math.round((k.revenue * 4 * 1000) / Math.max(1, k.headcount ?? 1))}K revenue per employee (industrial ~$450K)` },
  {
    id: 'sbc',
    label: 'Stock comp',
    series: (k) => (k.sbcPct ?? 0) * k.revenue,
    value: (k) => money((k.sbcPct ?? 0) * k.revenue),
    sub: (_k, all) => `${pct(ttmOf(all, (x) => (x.sbcPct ?? 0) * x.revenue) / ttmOf(all, (x) => x.revenue), 1)} of revenue over the year · range ${range(RANGES.sbcPct)}`,
  },
  {
    id: 'dilution',
    label: 'Dilution',
    series: (k) => k.dilution ?? 0,
    value: (_k, all) => pct(ttmOf(all, (x) => x.dilution), 1),
    sub: (_k, all) => `Gross, last 4 qtrs · ${pctDelta(ttmOf(all, (x) => x.netShares))} net of buybacks · range ${range(RANGES.dilution)}`,
  },
];

const worst = (flags: KpiFlag[], id: MetricId) => (flags.some((f) => f.metric === id && f.level === 'red') ? 'red' : flags.some((f) => f.metric === id) ? 'amber' : '');

export function Scoreboard({ session }: { session: Session }) {
  const k = kpisSoFar(session);
  const last = k.at(-1);
  const flags = kpiFlags(k, { rd: rdFlagContext(session) });
  const projects = rdProjects(session.state, session.quarter, session.initiatives)
    .filter((p) => p.revenue > 0)
    .sort((a, b) => a.launchQuarter - b.launchQuarter);
  if (!last) {
    return (
      <div className="panel">
        <p className="small muted">The operating scoreboard fills in once you report your first quarter.</p>
      </div>
    );
  }
  const window = k.slice(-8);
  return (
    <>
      {flags.length > 0 ? (
        <div className="panel flags" aria-label="Watch list">
          {flags.map((f, i) => (
            <div className={`flag ${f.level}`} key={i} data-testid="kpi-flag">
              <span className="flag-dot" aria-hidden="true" />
              <span>{f.text}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel flags">
          <div className="flag ok">
            <span className="flag-dot" aria-hidden="true" />
            <span>Every metric inside its industrial range and trending the right way.</span>
          </div>
        </div>
      )}
      <div className="panel kpis">
        {METRICS.filter((m) => last.morale !== undefined || !['morale', 'attrition', 'headcount', 'sbc', 'dilution'].includes(m.id)).map((m) => {
          const tone = worst(flags, m.id);
          const start = k.length - window.length;
          return (
            <div className={`kpi ${tone}`} key={m.id} data-testid="kpi" data-metric={m.id}>
              <div className="kpi-text">
                <div className="kpi-label">
                  {tone ? <span className="flag-dot" aria-label={tone === 'red' ? 'Red flag' : 'Amber flag'} /> : null}
                  {m.label}
                </div>
                <div className="kpi-sub">{m.sub(last, k)}</div>
              </div>
              <Sparkline values={window.map((x, i) => (m.id === 'fcfMargin' ? x.fcf : m.series(x, k, start + i)))} tone={tone} />
              <div className="kpi-value">{m.value(last, k)}</div>
            </div>
          );
        })}
        <div className="small muted kpi-foot">{window.length < 2 ? 'Trend lines fill in as quarters go by.' : `Trend lines show the last ${window.length} quarters.`}</div>
      </div>
      <h2>R&amp;D pipeline by stage</h2>
      <div className="panel">
        <table className="table rd-table" data-testid="rd-projects">
          <thead>
            <tr>
              <th>Program</th>
              <th>Stage</th>
              <th>Launch</th>
              <th>Rev./yr</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p, i) => (
              <tr key={i} className={p.initiative ? 'is-init' : ''}>
                <td>{p.name}</td>
                <td>{p.stage}</td>
                <td className="nowrap">{quarterTag(p.launchQuarter)}</td>
                <td>{money(p.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
