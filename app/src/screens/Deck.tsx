import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Session } from '../../../game/session';
import { ownedUnits } from '../../../game/units';
import { moneyDelta, ptsDelta, quarterLabel } from '../../../game/format';
import { coverSlide, highlightsSlide, unitSlide, type CauseRow, type Highlights, type Metric, type UnitSlide } from '../../../game/deck';
import { Logo, Mark, brandOf, themeOf, type Brand } from '../brand';
import { Icon } from '../components/bits';
import '../deck.css';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

function CoverSlide({ s, brand }: { s: Session; brand: Brand }) {
  const c = useMemo(() => coverSlide(s), [s]);
  return (
    <div className="cover">
      <Mark brand={brand} on="ghost" className="cover-art" />
      <Logo brand={brand} on="dark" size={52} />
      <div className="cover-body">
        <p className="cover-when">
          {c.quarter} quarter results, year {c.year}
        </p>
        <h1>{c.headline}</h1>
        <p className="cover-eps">
          <strong>{c.eps}</strong>
          <span>
            adjusted EPS
            <br />
            {c.street}
          </span>
        </p>
      </div>
    </div>
  );
}

/** Whether the phone is open. It can change while a slide is up. */
const WIDE = '(min-width: 640px)';
const useWide = () =>
  useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => window.matchMedia(WIDE).matches,
  );

/** Five quarters as columns, this one in color. */
function Trend({ title, bars }: { title: string; bars: Highlights['trend'] }) {
  const top = Math.max(...bars.map((b) => b.value), 0.01);
  return (
    <figure className="trend">
      <figcaption>{title}</figcaption>
      <div className="trend-bars">
        {bars.map((b, i) => (
          <div key={i} className={b.now ? 'now' : ''}>
            <div className="col">
              <span>{b.text}</span>
              <i style={{ height: `${Math.max(2, (86 * Math.max(0, b.value)) / top)}%` }} />
            </div>
            <small>
              {b.label}
              <br />
              {b.year}
            </small>
          </div>
        ))}
      </div>
    </figure>
  );
}

function HighlightsSlide({ h }: { h: Highlights }) {
  return (
    <>
      <h1>{h.title}</h1>
      <div className="split">
        <dl className="metrics">
          {h.metrics.map((m) => (
            <div key={m.id} data-testid="deck-metric" data-id={m.id}>
              <dt>
                {m.label}
                <small>{m.than}</small>
              </dt>
              <dd>
                <strong>{m.now}</strong>
                {m.change ? <span className={m.tone}>{m.change}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <div className="side">
          {h.guide ? (
            <section className="year-guide" aria-label="Against your full-year guidance" data-testid="deck-guide">
              <h2>Your full-year EPS guide</h2>
              <p className="guide-sofar">
                <strong>{h.guide.soFar}</strong> so far <span>of {h.guide.guide}</span>
              </p>
              <div className="guide-bar">
                {h.guide.quarters.map((x) => (
                  <i key={x.label} style={{ width: `${100 * x.share}%` }}>
                    {x.label} {x.eps}
                  </i>
                ))}
              </div>
              <p>
                {h.guide.verdict ? <b className={h.guide.tone}>{h.guide.verdict} </b> : null}
                {h.guide.text}
              </p>
            </section>
          ) : null}
          <div className="wide-only">
            <Trend title="Adjusted EPS by quarter" bars={h.trend} />
          </div>
        </div>
      </div>
    </>
  );
}

function Stat({ m }: { m: Metric }) {
  return (
    <div data-testid="unit-metric" data-id={m.id}>
      <span>{m.label}</span>
      <strong className={m.id === 'organic' ? m.tone : ''}>{m.now}</strong>
      <small>{m.change ? <b className={m.tone}>{m.change}</b> : null} {m.than}</small>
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
        <i className={tone(c.value)} style={{ width: `${Math.max(1, w)}%`, left: c.value < 0 ? `${50 - w}%` : '50%' }} />
      </div>
      <strong className={tone(c.value)}>{c.text}</strong>
      {c.note ? <p>{c.note}</p> : null}
    </li>
  );
}

function BusinessSlide({ u }: { u: UnitSlide }) {
  const max = Math.max(...u.causes.map((c) => Math.abs(c.value)), 1);
  const wide = useWide();
  return (
    <>
      <h1>{u.title}</h1>
      <div className="stats3">
        {u.metrics.map((m) => (
          <Stat key={m.id} m={m} />
        ))}
      </div>
      <div className="split">
        <section className="drivers">
          <h2>
            What drove volume <strong className={tone(u.volume)}>{moneyDelta(u.volume)}</strong>
          </h2>
          <ul>
            {u.causes.map((c) => (
              <Cause key={c.id} c={c} max={max} />
            ))}
          </ul>
          {u.rest.length ? (
            <details data-testid="volume-rest">
              <summary>
                <span>{u.rest.length} smaller causes</span>
                <strong className={tone(u.restValue)}>{moneyDelta(u.restValue)}</strong>
              </summary>
              <ul>
                {u.rest.map((c) => (
                  <Cause key={c.id} c={c} max={max} />
                ))}
              </ul>
            </details>
          ) : null}
          <p className="sum" data-testid="unit-sum">
            {u.bridge.map((b, i) => (
              <span key={b.label}>
                {i ? '+ ' : ''}
                {b.label} <b className={tone(b.value)}>{moneyDelta(b.value)}</b>
              </span>
            ))}
            <span>
              = Sales <b className={tone(u.change)}>{moneyDelta(u.change)}</b>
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
                    <b className={tone(c.value)}>{ptsDelta(c.value)}</b>
                  </li>
                ))}
                {u.margin.more ? (
                  <li>
                    <span>{u.margin.more} smaller causes</span>
                    <b className={tone(u.margin.rest)}>{ptsDelta(u.margin.rest)}</b>
                  </li>
                ) : null}
              </ul>
            </details>
          ) : null}
          {wide && u.markets.length ? (
            <table className="ends">
              <caption>The markets it sells to</caption>
              <thead>
                <tr>
                  <th>End market</th>
                  <th>Share of sales</th>
                  <th>Market growth</th>
                </tr>
              </thead>
              <tbody>
                {u.markets.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{m.share}</td>
                    <td className={m.tone}>{m.growth}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** The quarter's results as slides you swipe through. */
export function Deck({ session: s, onDone }: { session: Session; onDone: () => void }) {
  const brand = brandOf(s.state.config);
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const slides = useMemo(() => {
    const h = highlightsSlide(s);
    const units = ownedUnits(s.state).flatMap((u) => unitSlide(s, u.id) ?? []);
    return [
      { id: 'cover', label: 'Cover', body: <CoverSlide s={s} brand={brand} /> },
      { id: 'highlights', label: 'Highlights', body: <HighlightsSlide h={h} /> },
      ...units.map((u) => ({ id: u.id, label: u.name, body: <BusinessSlide u={u} /> })),
    ] as { id: string; label: string; body: ReactNode }[];
  }, [s, brand]);
  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const last = at === slides.length - 1;
  return (
    <div className={`deck ${brand.type}${at === 0 ? ' on-cover' : ''}`} style={themeOf(brand)} data-testid="deck">
      <header>
        {at === 0 ? <span /> : <Logo brand={brand} size={26} />}
        <button onClick={onDone} data-testid="deck-skip">
          Skip to summary
        </button>
      </header>
      <div
        className="deck-track"
        ref={track}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        onKeyDown={(e) => (e.key === 'ArrowRight' ? go(at + 1) : e.key === 'ArrowLeft' ? go(at - 1) : undefined)}
        tabIndex={0}
        role="region"
        aria-label="Results slides"
      >
        {slides.map((x, i) => (
          <section key={x.id} className={`slide is-${x.id}`} aria-label={`Slide ${i + 1}: ${x.label}`} data-testid="slide" data-id={x.id} inert={i !== at}>
            {i ? (
              <p className="slide-name">
                {x.label}
                <span>{quarterLabel(s.quarter - 1)} against last year</span>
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
        </span>
        <button className="next" onClick={() => (last ? onDone() : go(at + 1))} data-testid="slide-next">
          {last ? 'Summary' : 'Next'}
          {Icon.chevron}
        </button>
      </footer>
    </div>
  );
}
