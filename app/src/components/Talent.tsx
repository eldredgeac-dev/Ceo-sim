import type { Session } from '../../../game/session';
import { talentView } from '../../../game/workforce';
import { money } from '../../../game/format';

/** A small line of the last quarters, with a dot on the latest. `zero` draws the line growth is measured from. */
export function Spark({ values, label, width = 96, height = 28, zero = false, span = 1 }: { values: number[]; label: string; width?: number; height?: number; zero?: boolean; span?: number }) {
  if (values.length < 2) return null;
  const all = zero ? [...values, 0] : values;
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const half = Math.max(span / 2, (Math.max(...all) - Math.min(...all)) / 2);
  const x = (i: number) => 3 + (i * (width - 6)) / (values.length - 1);
  const y = (v: number) => 4 + ((mid + half - v) * (height - 8)) / (2 * half);
  return (
    <svg className="trendline" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {zero ? <line x1="0" x2={width} y1={y(0)} y2={y(0)} className="trendline-zero" /> : null}
      <polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} className="trendline-line" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="3" className="trendline-dot" />
    </svg>
  );
}

/** Talent wherever it shows: its last two years, what is moving it, and what a point is worth. */
export function TalentNote({ session, bare = false }: { session: Session; bare?: boolean }) {
  const t = talentView(session);
  const sales = session.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0);
  const d = Math.round(10 * t.change) / 10;
  return (
    <div className={`talent${bare ? ' bare' : ''}`} data-testid="talent">
      <div className="talent-top">
        <span>
          <strong>Talent {Math.round(t.now)}</strong> <span className="muted">(100 is average)</span>
          {t.past.length > 1 ? (
            <span className={`talent-change ${d > 0 ? 'gain' : d < 0 ? 'loss' : 'muted'}`}>{d ? `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} in ${t.past.length > 4 ? 'a year' : `${t.past.length - 1} qtr${t.past.length > 2 ? 's' : ''}`}` : 'flat'}</span>
          ) : null}
        </span>
        <Spark values={t.past} label={`Talent over the last ${t.past.length} quarters, from ${t.past[0]?.toFixed(1)} to ${t.past.at(-1)?.toFixed(1)}`} />
      </div>
      <div className="small">{t.moving}</div>
      <div className="small muted">
        One more point adds about {(100 * t.worth.sales).toFixed(1)}% to sales ({money(t.worth.sales * sales)} a year) and {(100 * t.worth.margin).toFixed(2)} pt to gross margin.
      </div>
    </div>
  );
}
