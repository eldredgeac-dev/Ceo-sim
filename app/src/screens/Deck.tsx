import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dollars, epsDelta, exactDelta, pct, pctDelta, ptsDelta, quarterLabel, setSplit, setTenths } from '../../../game/format';
import type {
  CashRow,
  CashSlide,
  CauseRow,
  Cover,
  DeckData,
  EarnRow,
  EarningsSlide,
  GuideTrack,
  Highlights,
  Metric,
  OutlookSlide,
  SalesSlide,
  UnitSlide,
  CampaignSlide,
} from '../../../game/deck';
import type { DealLine, DealSlide as DealSlideData } from '../../../game/dealslide';
import { Logo, Mark, brandOf, themeOf, type Brand, type ReportStyle } from '../brand';
import { Icon } from '../components/bits';
import { shortDeck, type DeckShow, type SlideId } from '../../../game/show';
import { Costs, Gauge, Groups, MoodCover, Products, SalesMix, Strategy, Trends, livelyVars, useWide } from './Show';
import '../deck.css';
import '../show.css';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

function CoverSlide({ c, brand, ticker }: { c: Cover; brand: Brand; ticker: string }) {
  const when = `${c.quarter} quarter results, year ${c.year}`;

  if (brand.report === 'tech') {
    return (
      <div className="cover cover-tech">
        <Mark brand={brand} on="ghost" className="cover-art" />
        <div className="cover-top">
          <Logo brand={brand} on="dark" size={40} />
          <span className="cover-ticker">{ticker}</span>
        </div>
        <div className="cover-hero">
          <span className="cover-pill">Adjusted EPS</span>
          <strong className="cover-hero-eps num">{c.eps}</strong>
          <p className="cover-street">{c.street}</p>
        </div>
        <div className="cover-body">
          <p className="cover-when">{when}</p>
          <h1>{c.headline}</h1>
        </div>
      </div>
    );
  }

  if (brand.report === 'letter') {
    return (
      <div className="cover cover-letter">
        <div className="letter-frame">
          <div className="letter-inner">
            <p className="letter-kicker">Quarterly Report to Shareholders</p>
            <div className="letter-logo">
              <Logo brand={brand} on="light" size={44} />
            </div>
            <div className="letter-center">
              <span className="letter-rule" aria-hidden="true" />
              <p className="cover-when">{when}</p>
              <h1>{c.headline}</h1>
            </div>
            <div className="letter-band">
              <div>
                <span className="letter-band-label">Adjusted EPS</span>
                <strong className="num">{c.eps}</strong>
              </div>
              <span className="letter-band-street">{c.street}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (brand.report === 'holding') {
    return (
      <div className="cover cover-holding">
        <div className="holding-top">
          <Mark brand={brand} on="ghost" className="cover-art" />
          <div className="cover-top">
            <Logo brand={brand} on="dark" size={40} />
            <span className="cover-ticker">{ticker}</span>
          </div>
          <div className="holding-head">
            <p className="cover-when">{when}</p>
            <h1>{c.headline}</h1>
          </div>
        </div>
        <div className="holding-ledger">
          <div>
            <span className="holding-k">Adjusted EPS</span>
            <strong className="holding-v num">{c.eps}</strong>
          </div>
          <div>
            <span className="holding-k">Against the Street</span>
            <span className="holding-note">{c.street}</span>
          </div>
        </div>
      </div>
    );
  }

  if (brand.report === 'consumer') {
    return (
      <div className="cover cover-consumer">
        <div className="consumer-top">
          <Logo brand={brand} on="dark" size={44} />
        </div>
        <div className="consumer-bot">
          <Mark brand={brand} on="ghost" className="cover-art" />
          <div className="consumer-head">
            <p className="cover-when">{when}</p>
            <h1>{c.headline}</h1>
          </div>
          <div className="consumer-ticket">
            <div>
              <span className="ticket-label">Adjusted EPS</span>
              <strong className="num">{c.eps}</strong>
            </div>
            <span className="ticket-street">{c.street}</span>
          </div>
        </div>
      </div>
    );
  }

  // Industrial blue chip (default)
  return (
    <div className="cover cover-industrial">
      <Mark brand={brand} on="ghost" className="cover-art" />
      <div className="cover-top">
        <Logo brand={brand} on="dark" size={42} />
        <span className="cover-ticker">{ticker}</span>
      </div>
      <div className="cover-body">
        <p className="cover-when">{when}</p>
        <h1>{c.headline}</h1>
        <div className="cover-eps-box">
          <div>
            <span className="eps-box-label">Adjusted EPS</span>
            <strong className="num">{c.eps}</strong>
          </div>
          <span className="eps-box-street">{c.street}</span>
        </div>
      </div>
    </div>
  );
}

/** Five quarters of Adjusted EPS, handling positive, zero, and negative values across all 5 styles. */
function Trend({ title, bars, report }: { title: string; bars: Highlights['trend']; report: ReportStyle }) {
  const wide = useWide();
  if (!bars.length) return null;

  if (report === 'holding') {
    return (
      <figure className="trend trend-holding">
        <figcaption>{title}</figcaption>
        <div className="holding-strip num">
          {bars.map((b, i) => (
            <div key={i} className={b.now ? 'now' : ''}>
              <small>
                {b.label}
                <br />
                {b.year}
              </small>
              <strong className={b.value < 0 ? 'loss' : ''}>{b.text}</strong>
            </div>
          ))}
        </div>
      </figure>
    );
  }

  const values = bars.map((b) => b.value);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(max - min, 0.01);
  const width = 320;
  const height = wide ? 210 : 92;
  const topPad = 20;
  const botPad = 24;
  const plotH = height - topPad - botPad;
  const yOf = (v: number) => topPad + ((max - v) / span) * plotH;
  const y0 = yOf(0);
  const stepX = width / bars.length;

  if (report === 'tech') {
    const pts = bars.map((b, i) => ({
      x: stepX * (i + 0.5),
      y: yOf(b.value),
      b,
    }));
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length - 1]!.x.toFixed(1)} ${y0.toFixed(1)} L${pts[0]!.x.toFixed(1)} ${y0.toFixed(1)} Z`;

    return (
      <figure className="trend trend-tech">
        <figcaption>{title}</figcaption>
        <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" style={{ height }} role="img" aria-label={title}>
          <line x1="8" y1={y0} x2={width - 8} y2={y0} className="trend-zero" />
          <path d={areaD} className="trend-area" />
          <path d={lineD} className="trend-line" />
          {pts.map((p, i) => {
            const labelY = Math.max(13, Math.min(p.y, y0) - 10);
            return (
              <g key={i} className={p.b.now ? 'now' : ''}>
                <circle cx={p.x} cy={p.y} r={p.b.now ? 5.5 : 3.8} className={p.b.value < 0 ? 'pt-loss' : 'pt'} />
                <text x={p.x} y={labelY} textAnchor="middle" className={`trend-val ${p.b.value < 0 ? 'loss' : ''}`}>
                  {p.b.text}
                </text>
                <text x={p.x} y={height - 6} textAnchor="middle" className="trend-lbl">
                  {p.b.label}
                </text>
              </g>
            );
          })}
        </svg>
      </figure>
    );
  }

  if (report === 'letter') {
    return (
      <figure className="trend trend-letter">
        <figcaption>{title}</figcaption>
        <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" style={{ height }} role="img" aria-label={title}>
          <line x1="6" y1={y0} x2={width - 6} y2={y0} className="trend-zero" />
          {bars.map((b, i) => {
            const cx = stepX * (i + 0.5);
            const cy = yOf(b.value);
            const labelY = Math.max(13, Math.min(cy, y0) - 10);
            return (
              <g key={i} className={b.now ? 'now' : ''}>
                <line x1={cx} y1={y0} x2={cx} y2={cy} className={b.value < 0 ? 'stem-loss' : 'stem'} />
                <circle cx={cx} cy={cy} r={b.now ? 5.5 : 4.2} className={b.value < 0 ? 'dot-loss' : 'dot'} />
                <text x={cx} y={labelY} textAnchor="middle" className={`trend-val ${b.value < 0 ? 'loss' : ''}`}>
                  {b.text}
                </text>
                <text x={cx} y={height - 6} textAnchor="middle" className="trend-lbl">
                  {b.label}
                </text>
              </g>
            );
          })}
        </svg>
      </figure>
    );
  }

  // Industrial and Consumer: column chart with explicit zero baseline for negative/zero/positive EPS
  const barW = Math.min(38, stepX * 0.62);
  return (
    <figure className={`trend trend-${report}`}>
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" style={{ height }} role="img" aria-label={title}>
        <line x1="4" y1={y0} x2={width - 4} y2={y0} className="trend-zero" />
        {bars.map((b, i) => {
          const cx = stepX * (i + 0.5);
          const yVal = yOf(b.value);
          const rectY = Math.min(y0, yVal);
          const rectH = Math.max(2, Math.abs(yVal - y0));
          const labelY = Math.max(13, rectY - 6);
          return (
            <g key={i} className={b.now ? 'now' : ''}>
              <rect
                x={cx - barW / 2}
                y={rectY}
                width={barW}
                height={rectH}
                rx={report === 'consumer' ? 4 : 0}
                className={b.value < 0 ? 'col-loss' : 'col-bar'}
              />
              <text x={cx} y={labelY} textAnchor="middle" className={`trend-val ${b.value < 0 ? 'loss' : ''}`}>
                {b.text}
              </text>
              <text x={cx} y={height - 6} textAnchor="middle" className="trend-lbl">
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** The year so far against the full-year guide. */
function Guide({ g }: { g: GuideTrack }) {
  // A losing quarter can't be a piece of the bar, so the quarters go under it.
  const lost = g.quarters.some((x) => x.lost);
  return (
    <section className="year-guide" aria-label="Against your full-year guidance" data-testid="deck-guide">
      <h2>Your full-year EPS guide</h2>
      <p className="guide-sofar num">
        <strong>{g.soFar}</strong> {g.done ? 'for the year' : 'so far'} <span>{g.done ? 'against' : 'of'} {g.guide}</span>
      </p>
      <div className="guide-bar">
        {lost ? g.share > 0 && <i style={{ width: `${Math.min(100, 100 * g.share)}%` }} /> : g.quarters.map((x) => {
          const pctW = Math.max(0, Math.min(100, 100 * x.share));
          if (pctW <= 0) return null;
          return (
            <i key={x.label} style={{ width: `${pctW}%` }}>
              {x.label} {x.eps}
            </i>
          );
        })}
      </div>
      {lost ? <p className="small muted" data-testid="guide-quarters">{g.quarters.map((x) => `${x.label} ${x.eps}`).join(', ')}</p> : null}
      <p>
        {g.verdict ? <b className={g.tone}>{g.verdict} </b> : null}
        {g.text}
      </p>
    </section>
  );
}

function HighlightsSlide({ h, report }: { h: Highlights; report: ReportStyle }) {
  const heroMetric = report === 'tech' ? (h.metrics.find((m) => m.id === 'margin') ?? h.metrics[0]) : null;
  const restMetrics = heroMetric ? h.metrics.filter((m) => m.id !== heroMetric.id) : h.metrics;

  return (
    <>
      <h1>{h.title}</h1>
      <div className="split">
        <div className="metrics-wrap">
          {heroMetric ? (
            <div className="tech-hero-card" data-testid="deck-metric" data-id={heroMetric.id}>
              <div className="tech-hero-top">
                <span>{heroMetric.label}</span>
                {heroMetric.change ? <b className={heroMetric.tone}>{heroMetric.change}</b> : null}
              </div>
              <strong className="tech-hero-val num">{heroMetric.now}</strong>
              <small>{heroMetric.than}</small>
            </div>
          ) : null}
          <dl className="metrics">
            {restMetrics.map((m) => (
              <div key={m.id} data-testid="deck-metric" data-id={m.id}>
                <dt>
                  {m.label}
                  <small>{m.than}</small>
                </dt>
                <dd className="num">
                  <strong>{m.now}</strong>
                  {m.change ? <span className={m.tone}>{m.change}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="side">
          {h.guide ? <Guide g={h.guide} /> : null}
          <Trend title="Adjusted EPS by quarter" bars={h.trend} report={report} />
        </div>
      </div>
    </>
  );
}

function Stat({ m }: { m: Metric }) {
  return (
    <div data-testid="unit-metric" data-id={m.id}>
      <span>{m.label}</span>
      <strong className={`num ${m.id === 'organic' ? m.tone : ''}`}>{m.now}</strong>
      <small>
        {m.change ? <b className={m.tone}>{m.change}</b> : null} {m.than}
      </small>
    </div>
  );
}

function Cause({ c, max }: { c: CauseRow; max: number }) {
  const w = (50 * Math.abs(c.value)) / max;
  return (
    <li data-testid="volume-cause" data-id={c.id} data-value={c.value}>
      <div className="cause-text">
        <span className="kind">{c.kind}</span>
        <span className="cause-label">{c.label}</span>
      </div>
      <div className="cause-bar" aria-hidden="true">
        <i
          className={tone(c.value)}
          style={{ width: `${Math.max(1, w)}%`, left: c.value < 0 ? `${50 - w}%` : '50%' }}
        />
      </div>
      <strong className={`num ${tone(c.value)}`}>{c.text}</strong>
      {c.note ? <p>{c.note}</p> : null}
    </li>
  );
}

function BusinessSlide({ u }: { u: UnitSlide }) {
  return (
    <>
      <h1>{u.title}</h1>
      <div className="stats3">
        {u.metrics.map((m) => (
          <Stat key={m.id} m={m} />
        ))}
      </div>
      <UnitDetail u={u} />
    </>
  );
}

/** What drove a group's volume and margin, and where it sells. */
function UnitDetail({ u }: { u: UnitSlide }) {
  const max = Math.max(...u.causes.map((c) => Math.abs(c.value)), 1);
  const wide = useWide();
  return (
    <>
      <div className="split">
        <section className="drivers">
          <h2>
            What drove volume <strong className={`num ${tone(u.volume)}`}>{exactDelta(u.volume)}</strong>
          </h2>
          <ul>
            {u.causes.map((c) => (
              <Cause key={c.id} c={c} max={max} />
            ))}
          </ul>
          {u.rest.length ? (
            <details data-testid="volume-rest">
              <summary>
                <span>{u.restLabel ?? `${u.rest.length} smaller causes`}</span>
                <strong className={`num ${tone(u.restValue)}`}>{exactDelta(u.restValue)}</strong>
              </summary>
              <ul>
                {u.rest.map((c) => (
                  <Cause key={c.id} c={c} max={max} />
                ))}
              </ul>
            </details>
          ) : null}
          <p className="sum num" data-testid="unit-sum">
            {u.bridge.map((b, i) => (
              <span key={b.label}>
                {i ? '+ ' : ''}
                {b.label} <b className={tone(b.value)}>{exactDelta(b.value)}</b>
              </span>
            ))}
            <span>
              = Sales <b className={tone(u.change)}>{exactDelta(u.change)}</b>
            </span>
          </p>
        </section>
        <div className="side">
          {u.margin ? (
            <details className="margin-note" open={wide}>
              <summary>
                <h2>{u.margin.text}</h2>
                {wide ? null : <span>See why</span>}
              </summary>
              <ul>
                {u.margin.causes.map((c) => (
                  <li key={c.text}>
                    <span>
                      {c.text}
                      {c.note ? <small>{c.note}</small> : null}
                    </span>
                    <b className={`num ${tone(c.value)}`}>{ptsDelta(c.value)}</b>
                  </li>
                ))}
                {u.margin.more ? (
                  <li>
                    <span>{u.margin.restLabel ?? `${u.margin.more} smaller causes`}</span>
                    <b className={`num ${tone(u.margin.rest)}`}>{ptsDelta(u.margin.rest)}</b>
                  </li>
                ) : null}
              </ul>
            </details>
          ) : null}
          {u.markets.length ? (
            <details className="margin-note markets-note" open={wide}>
              <summary>
                <h2>The markets it sells to</h2>
                {wide ? null : <span>See them</span>}
              </summary>
              <table className="ends">
                <thead>
                  <tr>
                    <th>End market</th>
                    <th>Share of sales</th>
                    <th>Market growth</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {u.markets.map((m) => (
                    <tr key={m.id}>
                      <td>{m.name}</td>
                      <td>{m.share}</td>
                      <td className={m.tone}>{m.growth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** Where each bar of a bridge starts and ends, in % of the track: each one picks up where the last left off. */
function steps(values: number[]): { left: number; width: number }[] {
  let at = 0;
  const ends = values.map((v) => [at, (at += v)] as const);
  const [lo, hi] = [Math.min(0, ...ends.flat()), Math.max(0, ...ends.flat())];
  const span = Math.max(hi - lo, 1e-9);
  return ends.map(([a, b]) => ({
    left: (100 * (Math.min(a, b) - lo)) / span,
    width: Math.max(1.5, (100 * Math.abs(b - a)) / span),
  }));
}

const Step = ({ at, value }: { at: { left: number; width: number }; value: number }) => (
  <span className="step" aria-hidden="true">
    <i className={tone(value)} style={{ left: `${Math.min(at.left, 98.5)}%`, width: `${at.width}%` }} />
  </span>
);

function SalesBridge({ v }: { v: SalesSlide }) {
  const at = steps(v.bars.map((b) => b.value));
  return (
    <>
      <h1>{v.title}</h1>
      <div className="split">
        <section className="bridge" data-testid="sales-bridge">
          <p className="bridge-end">
            <span>Sales last year</span>
            <strong className="num">{v.from.text}</strong>
          </p>
          {v.bars.map((b, i) => (
            <div className="bridge-bar" key={b.id} data-testid="sales-bar" data-id={b.id} data-value={b.value}>
              <div className="bridge-line">
                <span>{b.label}</span>
                <Step at={at[i]!} value={b.value} />
                <strong className={`num ${tone(b.value)}`}>{b.text}</strong>
              </div>
              <ul>
                {b.notes.map((n) => (
                  <li key={n.text}>
                    <span>{n.text}</span>
                    <b className={`num ${n.tone}`}>{n.value}</b>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="bridge-end">
            <span>Sales now</span>
            <strong className="num">{v.to.text}</strong>
          </p>
        </section>
        <div className="side">
          <table className="ends by-group" data-testid="sales-groups">
            <caption>Growth by group</caption>
            <thead>
              <tr>
                <th>Against last year</th>
                <th>Volume</th>
                <th>Price</th>
                {v.deals ? <th>Deals</th> : null}
                <th>Total</th>
              </tr>
            </thead>
            <tbody className="num">
              {v.groups.map((g) => (
                <tr key={g.id}>
                  <td>{g.name}</td>
                  {g.cells.length ? (
                    g.cells.map((c, i) => (
                      <td key={i} className={c.tone}>
                        {c.text}
                      </td>
                    ))
                  ) : (
                    <td colSpan={v.deals ? 3 : 2} />
                  )}
                  <td className={g.total.tone}>
                    <b>{g.total.text}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function EarnLine({ r, at }: { r: EarnRow; at?: { left: number; width: number } }) {
  return (
    <>
      <span className="earn-text">
        <span className="cause-label">{r.label}</span>
        {r.kind === 'choice' && !/^You/.test(r.tag) ? <small className="by">{r.tag}</small> : null}
        {r.note && r.kind !== 'overlap' ? <small>{r.note}</small> : null}
      </span>
      {at ? <Step at={at} value={r.eps} /> : <span />}
      <strong className={`num ${tone(r.eps)}`}>{epsDelta(r.eps)}</strong>
      <strong className={`num pts ${tone(r.margin)}`}>{ptsDelta(r.margin)}</strong>
      {r.note && r.kind === 'overlap' ? <small className="earn-wide">{r.note}</small> : null}
    </>
  );
}

const notYou = (r: EarnRow) => r.kind === 'market' || r.kind === 'luck';

/** Why the bars above aren't the ones you signed up to. */
function moved(goals: { label: string; eased?: unknown; boosted?: unknown }[]): string {
  const of = (key: 'eased' | 'boosted') => {
    const some = goals.filter((g) => g[key]).map((g) => g.label.toLowerCase().replace('ebitda', 'EBITDA'));
    return !some.length ? '' : some.length === goals.length ? 'these' : some.join(', ').replace(/, ([^,]+)$/, ' and $1');
  };
  const [eased, raised] = [of('eased'), of('boosted')];
  if (eased && raised) return `To match your rivals’ year, the board eased ${eased} and raised ${raised}.`;
  return eased ? `The board eased ${eased}: your rivals had a worse year than planned.` : `The board raised ${raised === 'these' ? raised : `its goal for ${raised}`}: your rivals had a better year than planned.`;
}

/** EPS growth in two parts: more profit, and fewer shares to spread it over. */
function EpsGrowth({ g }: { g: NonNullable<EarningsSlide['growth']> }) {
  const top = g.parts ? Math.max(0.01, Math.abs(g.parts.profit), Math.abs(g.parts.shares)) : 1;
  return (
    <div className="eps-growth" data-testid="eps-growth">
      <strong>{g.text}</strong>
      {g.parts ? (
        <div className="eps-growth-bars">
          {(
            [
              ['Profit', g.parts.profit],
              ['Share count', g.parts.shares],
            ] as const
          ).map(([label, x]) => (
            <div key={label}>
              <span>{label}</span>
              <span className="eps-growth-track" aria-hidden="true">
                <i className={x < 0 ? 'neg' : 'pos'} style={{ width: `${(50 * Math.abs(x)) / top}%` }} />
              </span>
              <b className={`num ${tone(x)}`}>{pctDelta(x, 0)}</b>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Margin and EPS from last year to now, by what you chose and what you didn't. */
function EarningsBridge({ v }: { v: EarningsSlide }) {
  const at = steps(v.rows.map((r) => r.eps));
  return (
    <>
      <h1>{v.title}</h1>
      {v.growth ? <EpsGrowth g={v.growth} /> : null}
      {v.fit ? (
        <div className={`earn-fit ${v.fit.flat ? 'flat' : v.fit.good ? 'good' : 'bad'}`} data-testid="earn-fit">
          <strong>{v.fit.title}</strong>
          <span>{v.fit.text} Sales effect this quarter: {v.fit.sales}.</span>
        </div>
      ) : null}
      <section className="earn" data-testid="earnings-bridge">
        <div className="earn-row earn-head">
          <span />
          <span />
          <span>EPS</span>
          <span>Margin</span>
        </div>
        <div className="earn-row earn-end">
          <span>Last year</span>
          <span />
          <strong className="num">{dollars(v.eps[0])}</strong>
          <strong className="num">{pct(v.margin[0], 1)}</strong>
        </div>
        {v.rows.map((r, i) => [
          i === 0 || notYou(r) !== notYou(v.rows[i - 1]!) ? (
            <h2 className="earn-group" key={`${r.id}-head`}>
              {notYou(r) ? 'Not you' : 'You and your team, change since last year'}
            </h2>
          ) : null,
          r.inside?.length ? (
            <details key={r.id} data-testid="earn-smaller">
              <summary
                className="earn-row"
                data-testid="earn-row"
                data-id={r.id}
                data-eps={r.eps}
                data-margin={r.margin}
              >
                <EarnLine r={r} at={at[i]} />
              </summary>
              {r.inside.map((x) => (
                <div className="earn-row inner" key={x.id}>
                  <EarnLine r={x} />
                </div>
              ))}
            </details>
          ) : (
            <div
              className="earn-row"
              key={r.id}
              data-testid="earn-row"
              data-id={r.id}
              data-eps={r.eps}
              data-margin={r.margin}
            >
              <EarnLine r={r} at={at[i]} />
            </div>
          ),
        ])}
        <div className="earn-row earn-end">
          <span>This quarter</span>
          <span />
          <strong className="num">{dollars(v.eps[1])}</strong>
          <strong className="num">{pct(v.margin[1], 1)}</strong>
        </div>
      </section>
      <p className="slide-foot">Adjusted EPS and operating margin, against last year.</p>
    </>
  );
}

function Flows({
  title,
  rows,
  total,
  showStack,
}: {
  title: string;
  rows: CashRow[];
  total: string;
  showStack?: boolean;
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  const sum = Math.max(
    1,
    rows.reduce((a, r) => a + Math.abs(r.value), 0),
  );
  return (
    <section className="cash-side">
      <h2>
        {title} <strong className="num">{total}</strong>
      </h2>
      {showStack && rows.length > 1 ? (
        <div className="cash-stack" aria-hidden="true">
          {rows.map((r, i) => {
            const share = (100 * Math.abs(r.value)) / sum;
            if (share <= 0) return null;
            return <i key={r.id} className={`seg-${i % 5}`} style={{ width: `${share}%` }} />;
          })}
        </div>
      ) : null}
      <ul>
        {rows.map((r, i) => (
          <li key={r.id} className={`cash-item seg-${i % 5}`} data-testid="cash-row" data-id={r.id} data-value={r.value}>
            <span>
              <span className="cause-label">{r.label}</span>
              {r.note ? <small>{r.note}</small> : null}
            </span>
            <strong className={`num ${r.value < 0 ? 'loss' : ''}`}>{r.text}</strong>
            <span className="cash-bar" aria-hidden="true">
              <i
                className={r.value < 0 ? 'loss' : ''}
                style={{ width: `${Math.min(100, (100 * Math.abs(r.value)) / max)}%` }}
              />
            </span>
            {r.facts ? (
              <dl className="cash-facts" data-testid={`${r.id}-facts`}>
                {r.facts.map((f) => (
                  <div key={f.id}>
                    <dt>{f.label}</dt>
                    <dd className={`num ${f.tone ?? ''}`}>{f.text}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cash({ v, report }: { v: CashSlide; report: ReportStyle }) {
  const showStack = report === 'industrial' || report === 'consumer';
  return (
    <>
      <h1>{v.title}</h1>
      <div className="stats3">
        {v.metrics.map((m) => (
          <Stat key={m.id} m={m} />
        ))}
      </div>
      <div className="split">
        <Flows title="Where it went" rows={v.uses} total={v.total} showStack={showStack} />
        <Flows title="Where it came from" rows={v.sources} total={v.total} />
      </div>
    </>
  );
}

const READ = {
  ahead: ['Ahead', 'gain'],
  on: ['On pace', 'muted'],
  short: ['Just short', 'muted'],
  behind: ['Behind', 'loss'],
} as const;
const DONE = { ahead: 'Beat it', on: 'Met it', short: 'Just short', behind: 'Fell short' } as const;

function Outlook({ v, gauge }: { v: OutlookSlide; gauge?: boolean }) {
  return (
    <>
      <h1>{v.title}</h1>
      <div className="split">
        <section data-testid="deck-goals">
          <h2>The board’s goals for the year</h2>
          <table className="ends goals-table">
            <thead>
              <tr>
                <th>{v.done ? 'The whole year' : 'The year so far'}</th>
                <th>You</th>
                <th>{v.done ? 'Goal' : 'Needed by now'}</th>
              </tr>
            </thead>
            <tbody className="num">
              {v.goals.map((g) => (
                <tr key={g.id} data-testid="deck-goal" data-read={g.read}>
                  <td>
                    {g.label}
                    <small>
                      <b className={READ[g.read][1]}>{v.done ? DONE[g.read] : READ[g.read][0]}</b>
                      {v.done || (gauge && (g.eased || g.boosted)) ? '' : `. ${g.aim}${g.id === 'debt' ? ' or less' : ''} by year-end`}
                      {g.eased && !gauge ? '. Eased: your rivals had a bad year too' : ''}
                    </small>
                  </td>
                  <td className={READ[g.read][1] === 'muted' ? '' : READ[g.read][1]}>
                    <b>{g.now}</b>
                  </td>
                  <td>{g.bar}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {gauge && v.goals.some((g) => g.eased || g.boosted) ? <p className="small muted">{moved(v.goals)}</p> : null}
        </section>
        <div className="side">{!v.guide ? null : gauge ? <Gauge g={v.guide} /> : <Guide g={v.guide} />}</div>
      </div>
    </>
  );
}

/** An activist or a bid, as a page for the holders. */
const DealTable = ({ title, rows, sum, testid }: { title: string; rows: DealLine[]; sum?: { label: string; text: string; tone: string }; testid: string }) => (
  <section className="deal-part">
    <h2>{title}</h2>
    <table className="tidy" data-testid={testid}>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-id={r.id} data-value={r.value}>
            <td>{r.label}{r.note ? <small>{r.note}</small> : null}</td>
            <td className={r.tone}><b>{r.text}</b></td>
          </tr>
        ))}
        {sum ? <tr className="sum-row"><td>{sum.label}</td><td className={sum.tone}><b>{sum.text}</b></td></tr> : null}
      </tbody>
    </table>
  </section>
);

/** What a deal gave up or added, where the cash went, and what it does to a year's EPS. */
export function DealPage({ v }: { v: DealSlideData }) {
  return (
    <>
      <h1>{v.title}</h1>
      <div className="split">
        <div>
          <table className="tidy" data-testid="deal-units">
            <thead><tr><th>A year of</th><th>Sales</th><th>EPS</th></tr></thead>
            <tbody>
              {v.deals.map((d) => <tr key={d.id} data-id={d.id}><td>{d.name}<small>{d.what}</small></td><td>{d.sales}</td><td className={d.tone}><b>{d.eps}</b></td></tr>)}
            </tbody>
          </table>
          {v.cash.length ? <DealTable title={v.uses.length ? 'Cash it brought in' : 'How it was paid'} rows={v.cash} testid="deal-cash" /> : null}
          {v.uses.length ? <DealTable title="What we did with it" rows={v.uses} testid="deal-uses" /> : null}
        </div>
        <div>
          <DealTable title="EPS from the deal itself, a year" rows={v.eps} sum={{ label: 'In all', text: v.net.text, tone: v.net.tone }} testid="deal-eps" />
          {v.special.length ? <DealTable title="Not in adjusted EPS" rows={v.special} testid="deal-special" /> : null}
        </div>
      </div>
      {v.reported ? <p className="reported" data-testid="reported-line">{v.reported}</p> : null}
      <p className="reported">{v.note}</p>
    </>
  );
}

function CampaignPage({ v }: { v: CampaignSlide }) {
  return (
    <>
      <h1>{v.title}</h1>
      {v.vote ? (
        <section className="vote-count" data-testid="deck-vote">
          <div className="vote-ends">
            <b>{v.vote.forYou} {v.side === 'bid' ? 'to stay' : 'for us'}</b>
            <b>{v.vote.against} {v.side === 'bid' ? 'to sell' : `for ${v.who}`}</b>
          </div>
          <span className="vote-bar" aria-hidden="true">
            <i style={{ width: `${100 * v.vote.share}%` }} />
          </span>
        </section>
      ) : null}
      {v.offer ? (
        <section className="bid-bars" data-testid="deck-offer">
          {v.offer.map((o) => (
            <div key={o.label} className={o.bid ? 'bid' : ''}>
              <span>{o.label}</span>
              <i aria-hidden="true"><u className="grow-x" style={{ width: `${(100 * o.value) / Math.max(...v.offer!.map((x) => x.value))}%` }} /></i>
              <strong>{o.text}</strong>
            </div>
          ))}
        </section>
      ) : null}
      <div className="split">
        <section>
          <h2>{v.side === 'bid' ? `What ${v.who} offers` : `What ${v.who} says`}</h2>
          <ul className="case">
            {v.theirs.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2>What we say</h2>
          <ul className="case">
            {v.ours.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      </div>
      <p className="case-next">{v.next}</p>
    </>
  );
}

function News({ news }: { news: DeckData['news'] }) {
  const [first] = news;
  return (
    <>
      <h1>{news.length === 1 ? `News from ${first!.name}` : 'News from your new businesses'}</h1>
      {news.map((m) => (
        <section className={`venture-news ${m.tone}`} key={m.name + m.text} data-testid="venture-moment">
          {news.length > 1 ? <h2>{m.name}</h2> : null}
          <p>{m.text}</p>
        </section>
      ))}
    </>
  );
}

interface Slide {
  id: string;
  label: string;
  body: ReactNode;
}
/** Decks saved before the livelier slides keep the look they had. */
const plainSlides = (d: DeckData, brand: Brand): Slide[] => [
  { id: 'cover', label: 'Cover', body: <CoverSlide c={d.cover} brand={brand} ticker={d.company.ticker} /> },
  ...(d.news.length ? [{ id: 'news', label: 'New ventures', body: <News news={d.news} /> }] : []),
  { id: 'highlights', label: 'Highlights', body: <HighlightsSlide h={d.highlights} report={brand.report} /> },
  { id: 'sales', label: 'Sales', body: <SalesBridge v={d.sales} /> },
  ...(d.deal ? [{ id: 'deal', label: 'The deal', body: <DealPage v={d.deal} /> }] : []),
  ...(d.earnings ? [{ id: 'earnings', label: 'Margin and EPS', body: <EarningsBridge v={d.earnings} /> }] : []),
  ...d.units.map((u) => ({ id: u.id, label: u.name, body: <BusinessSlide u={u} /> })),
  { id: 'cash', label: 'Cash', body: <Cash v={d.cash} report={brand.report} /> },
  ...(d.campaign ? [{ id: 'campaign', label: d.campaign.who, body: <CampaignPage v={d.campaign} /> }] : []),
  { id: 'outlook', label: 'The year', body: <Outlook v={d.outlook} /> },
];

/** The slides this quarter calls for, in its own order (game/show.ts). */
function livelySlides(d: DeckData, show: DeckShow, brand: Brand): Slide[] {
  const { fit, ...rest } = d.earnings ?? { fit: undefined, rows: [] as EarnRow[] };
  // After a miss, what did the damage comes first.
  const sum = (rs: EarnRow[]) => rs.reduce((a, r) => a + r.eps, 0);
  const [out, mine] = [rest.rows.filter(notYou), rest.rows.filter((r) => !notYou(r))];
  const rows = show.mood === 'miss' && sum(out) < sum(mine) ? [...out, ...mine] : rest.rows;
  // The main strategy has a slide of its own.
  const bridge = { ...rest, rows, ...(show.strategy || !fit ? {} : { fit }) } as EarningsSlide;
  const solo = show.order.flatMap((id) => (id.startsWith('unit:') ? [id.slice(5)] : []));
  const others = d.units.filter((u) => !solo.includes(u.id));
  const sales = (id: string) => show.mix.find((r) => r.id === id)?.sales ?? 0;
  const ranked = [...others].sort((a, b) => sales(b.id) - sales(a.id));
  const small = show.order.includes('small') ? ranked.slice(4) : [];
  const together = others.filter((u) => !small.includes(u));
  const all: Record<string, () => Omit<Slide, 'id'>> = {
    cover: () => ({ label: 'Cover', body: <MoodCover d={d} show={show} brand={brand} /> }),
    products: () => ({ label: 'Products', body: <Products show={show} /> }),
    highlights: () => ({ label: 'Highlights', body: <Trends h={d.highlights} show={show} /> }),
    sales: () => ({ label: 'Sales', body: <SalesMix v={d.sales} show={show} /> }),
    groups: () => ({ label: 'Our groups', body: <Groups show={show} units={together} next={small.map((u) => show.mix.find((r) => r.id === u.id)?.name ?? u.name)} detail={(u) => <UnitDetail u={u} />} /> }),
    small: () => ({ label: 'Our smaller groups', body: <Groups show={{ ...show, mix: show.mix.filter((r) => small.some((u) => u.id === r.id)) }} units={small} smaller detail={(u) => <UnitDetail u={u} />} /> }),
    costs: () => ({ label: 'Costs', body: <Costs show={show} /> }),
    earnings: () => ({ label: show.mood === 'miss' ? 'What went wrong' : 'EPS and margin', body: <EarningsBridge v={bridge} /> }),
    strategy: () => ({ label: 'Main strategy', body: <Strategy v={show.strategy!} /> }),
    cash: () => ({ label: 'Cash', body: <Cash v={d.cash} report="industrial" /> }),
    campaign: () => ({ label: d.campaign!.who, body: <CampaignPage v={d.campaign!} /> }),
    deal: () => ({ label: 'The deal', body: <DealPage v={d.deal!} /> }),
    outlook: () => ({ label: 'The year', body: <Outlook v={d.outlook} gauge /> }),
  };
  return show.order.map((id) => {
    const u = id.startsWith('unit:') ? d.units.find((x) => `unit:${x.id}` === id) : undefined;
    return { id, ...(u ? { label: u.name, body: <BusinessSlide u={u} /> } : all[id]!()) };
  });
}

/** A quarter's results as slides you swipe through. `past`: opened again later. */
export function Deck({ data: d, onDone, past }: { data: DeckData; onDone: (skipped: boolean) => void; past?: boolean }) {
  setTenths(!!d.tenths);
  setSplit(d.split ?? 1);
  const brand = brandOf(d.company);
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const show = d.show;
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set([0]));
  const every = useMemo((): Slide[] => (show ? livelySlides(d, show, brand) : plainSlides(d, brand)), [d, show, brand]);
  const [all, setAll] = useState(!!past || !show);
  const slides = useMemo(() => {
    if (all || !show) return every;
    const keep = new Set<string>(shortDeck(show, d.quarter));
    return every.filter((x) => keep.has(x.id));
  }, [all, every, show, d.quarter]);
  // The slide you were on stays in front of you when the rest slide in around it.
  const here = useRef<string | null>(null);
  useLayoutEffect(() => {
    const i = slides.findIndex((x) => x.id === here.current);
    here.current = null;
    if (i > 0 && track.current) track.current.scrollLeft = i * track.current.clientWidth;
    if (i >= 0) setAt(i);
  }, [slides]);
  const go = (i: number) => {
    const el = track.current;
    if (el) {
      el.scrollTo({
        left: i * el.clientWidth,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }
  };
  const last = at === slides.length - 1;
  const darkHeader = show ? true : at === 0 ? brand.report !== 'letter' : brand.report === 'holding' || brand.report === 'consumer';

  return (
    <div
      className={`deck style-${brand.report} ${brand.type}${at === 0 ? ' on-cover' : ''}${show ? ` lively mood-${show.mood}` : ''}`}
      style={show ? { ...themeOf(brand), ...livelyVars(brand) } : themeOf(brand)}
      data-testid="deck"
    >
      <header className={darkHeader ? 'header-dark' : ''}>
        {at === 0 ? <span /> : <Logo brand={brand} size={24} on={darkHeader ? 'dark' : 'light'} />}
        <button onClick={() => onDone(true)} data-testid="deck-skip">
          {past ? 'Close' : 'Skip to summary'}
        </button>
      </header>
      <div
        className="deck-track"
        ref={track}
        onScroll={(e) => {
          const i = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth));
          setAt(i);
          if (!seen.has(i)) setSeen(new Set([...seen, i]));
        }}
        onKeyDown={(e) => (e.key === 'ArrowRight' ? go(at + 1) : e.key === 'ArrowLeft' ? go(at - 1) : undefined)}
        tabIndex={0}
        role="region"
        aria-label="Results slides"
      >
        {slides.map((x, i) => (
          <section
            key={x.id}
            className={`slide is-${x.id}${seen.has(i) ? ' seen' : ''}`}
            aria-label={`Slide ${i + 1}: ${x.label}`}
            data-testid="slide"
            data-id={x.id}
            inert={i !== at}
          >
            {i ? (
              <p className="slide-name">
                {x.label}
                <span>
                  {quarterLabel(d.quarter)}
                  {x.id === 'cash' || x.id === 'outlook' || x.id === 'news' || x.id === 'campaign' || x.id === 'products' || x.id === 'strategy' || x.id === 'costs' ? '' : ' against last year'}
                </span>
              </p>
            ) : null}
            {x.body}
          </section>
        ))}
      </div>
      <footer>
        <button aria-label="Previous slide" onClick={() => go(at - 1)} disabled={at === 0}>
          {Icon.back}
        </button>
        <span aria-live="polite">
          {at + 1} of {slides.length}
          {slides.length < every.length ? (
            <button
              className="more-slides"
              onClick={() => {
                here.current = slides[at]!.id;
                setSeen(new Set(every.map((_, i) => i)));
                setAll(true);
              }}
              data-testid="all-slides"
            >
              See all {every.length}
            </button>
          ) : null}
        </span>
        <button className="next" onClick={() => (last ? onDone(false) : go(at + 1))} data-testid="slide-next">
          {last ? (past ? 'Close' : 'Summary') : 'Next'}
          {Icon.chevron}
        </button>
      </footer>
    </div>
  );
}