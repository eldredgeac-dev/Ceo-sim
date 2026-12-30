import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { dollars, epsDelta, moneyDelta, pct, ptsDelta, quarterLabel } from '../../../game/format';
import type { CashRow, CashSlide, CauseRow, Cover, DeckData, EarnRow, EarningsSlide, GuideTrack, Highlights, Metric, OutlookSlide, SalesSlide, UnitSlide } from '../../../game/deck';
import { Logo, Mark, brandOf, themeOf, type Brand } from '../brand';
import { Icon } from '../components/bits';
import '../deck.css';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

function CoverSlide({ c, brand }: { c: Cover; brand: Brand }) {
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

/** The year so far against the full-year guide. */
function Guide({ g }: { g: GuideTrack }) {
  return (
    <section className="year-guide" aria-label="Against your full-year guidance" data-testid="deck-guide">
      <h2>Your full-year EPS guide</h2>
      <p className="guide-sofar">
        <strong>{g.soFar}</strong> so far <span>of {g.guide}</span>
      </p>
      <div className="guide-bar">
        {g.quarters.map((x) => (
          <i key={x.label} style={{ width: `${100 * x.share}%` }}>
            {x.label} {x.eps}
          </i>
        ))}
      </div>
      <p>
        {g.verdict ? <b className={g.tone}>{g.verdict} </b> : null}
        {g.text}
      </p>
    </section>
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
          {h.guide ? <Guide g={h.guide} /> : null}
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

/** Where each bar of a bridge starts and ends, in % of the track: each one picks up where the last left off. */
function steps(values: number[]): { left: number; width: number }[] {
  let at = 0;
  const ends = values.map((v) => [at, (at += v)] as const);
  const [lo, hi] = [Math.min(0, ...ends.flat()), Math.max(0, ...ends.flat())];
  const span = Math.max(hi - lo, 1e-9);
  return ends.map(([a, b]) => ({ left: (100 * (Math.min(a, b) - lo)) / span, width: Math.max(1.5, (100 * Math.abs(b - a)) / span) }));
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
            <strong>{v.from.text}</strong>
          </p>
          {v.bars.map((b, i) => (
            <div className="bridge-bar" key={b.id} data-testid="sales-bar" data-id={b.id} data-value={b.value}>
              <div className="bridge-line">
                <span>{b.label}</span>
                <Step at={at[i]!} value={b.value} />
                <strong className={tone(b.value)}>{b.text}</strong>
              </div>
              <ul>
                {b.notes.map((n) => (
                  <li key={n.text}>
                    <span>{n.text}</span>
                    <b className={n.tone}>{n.value}</b>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="bridge-end">
            <span>Sales now</span>
            <strong>{v.to.text}</strong>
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
            <tbody>
              {v.groups.map((g) => (
                <tr key={g.id}>
                  <td>{g.name}</td>
                  {g.cells.length ? g.cells.map((c, i) => <td key={i} className={c.tone}>{c.text}</td>) : <td colSpan={v.deals ? 3 : 2} />}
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
        {r.kind === 'choice' && !/^You/.test(r.tag) ? <small>{r.tag}</small> : null}
        {r.note ? <small>{r.note}</small> : null}
      </span>
      {at ? <Step at={at} value={r.eps} /> : <span />}
      <strong className={tone(r.eps)}>{epsDelta(r.eps)}</strong>
      <strong className={`pts ${tone(r.margin)}`}>{ptsDelta(r.margin)}</strong>
    </>
  );
}

const notYou = (r: EarnRow) => r.kind === 'market' || r.kind === 'luck';

/** Margin and EPS from last year to now, by what you chose and what you didn't. */
function EarningsBridge({ v }: { v: EarningsSlide }) {
  const at = steps(v.rows.map((r) => r.eps));
  return (
    <>
      <h1>{v.title}</h1>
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
          <strong>{dollars(v.eps[0])}</strong>
          <strong>{pct(v.margin[0], 1)}</strong>
        </div>
        {v.rows.map((r, i) => [
          i === 0 || notYou(r) !== notYou(v.rows[i - 1]!) ? (
            <h2 className="earn-group" key={`${r.id}-head`}>
              {notYou(r) ? 'Not you' : 'Your choices'}
            </h2>
          ) : null,
          r.inside?.length ? (
            <details key={r.id} data-testid="earn-smaller">
              <summary className="earn-row" data-testid="earn-row" data-id={r.id} data-eps={r.eps} data-margin={r.margin}>
                <EarnLine r={r} at={at[i]} />
              </summary>
              {r.inside.map((x) => (
                <div className="earn-row inner" key={x.id}>
                  <EarnLine r={x} />
                </div>
              ))}
            </details>
          ) : (
            <div className="earn-row" key={r.id} data-testid="earn-row" data-id={r.id} data-eps={r.eps} data-margin={r.margin}>
              <EarnLine r={r} at={at[i]} />
            </div>
          ),
        ])}
        <div className="earn-row earn-end">
          <span>This quarter</span>
          <span />
          <strong>{dollars(v.eps[1])}</strong>
          <strong>{pct(v.margin[1], 1)}</strong>
        </div>
      </section>
      <p className="slide-foot">Adjusted EPS and operating margin, against last year.</p>
    </>
  );
}

function Flows({ title, rows, total }: { title: string; rows: CashRow[]; total: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <section className="cash-side">
      <h2>
        {title} <strong>{total}</strong>
      </h2>
      <ul>
        {rows.map((r) => (
          <li key={r.id} data-testid="cash-row" data-id={r.id} data-value={r.value}>
            <span>
              <span className="cause-label">{r.label}</span>
              {r.note ? <small>{r.note}</small> : null}
            </span>
            <strong>{r.text}</strong>
            <span className="cash-bar" aria-hidden="true">
              <i style={{ width: `${(100 * Math.abs(r.value)) / max}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cash({ v }: { v: CashSlide }) {
  return (
    <>
      <h1>{v.title}</h1>
      <div className="stats3">
        {v.metrics.map((m) => (
          <Stat key={m.id} m={m} />
        ))}
      </div>
      <div className="split">
        <Flows title="Where it went" rows={v.uses} total={v.total} />
        <Flows title="Where it came from" rows={v.sources} total={v.total} />
      </div>
    </>
  );
}

const READ = { ahead: ['Ahead', 'gain'], on: ['On pace', 'muted'], short: ['Just short', 'muted'], behind: ['Behind', 'loss'] } as const;
const DONE = { ahead: 'Beat it', on: 'Met it', short: 'Just short', behind: 'Fell short' } as const;

function Outlook({ v }: { v: OutlookSlide }) {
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
            <tbody>
              {v.goals.map((g) => (
                <tr key={g.id} data-testid="deck-goal" data-read={g.read}>
                  <td>
                    {g.label}
                    <small>
                      <b className={READ[g.read][1]}>{v.done ? DONE[g.read] : READ[g.read][0]}</b>
                      {v.done ? '' : `. ${g.aim}${g.id === 'debt' ? ' or less' : ''} by year-end`}
                      {g.eased ? '. Eased' : g.boosted ? (g.id === 'debt' ? '. Tightened' : '. Raised') : ''}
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
          {v.goals.some((g) => g.eased) ? <p className="small muted" style={{ marginTop: 8 }}>Eased: your rivals had a bad year too, so the board takes that part off.</p> : null}
          {v.goals.some((g) => g.boosted) ? <p className="small muted" style={{ marginTop: 8 }}>Raised: your rivals had a good year too, so the board adds that part to what you need.</p> : null}
        </section>
        <div className="side">{v.guide ? <Guide g={v.guide} /> : null}</div>
      </div>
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

/** A quarter's results as slides you swipe through. `past`: opened again later. */
export function Deck({ data: d, onDone, past }: { data: DeckData; onDone: (skipped: boolean) => void; past?: boolean }) {
  const brand = brandOf(d.company);
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const slides = useMemo(
    (): { id: string; label: string; body: ReactNode }[] => [
      { id: 'cover', label: 'Cover', body: <CoverSlide c={d.cover} brand={brand} /> },
      ...(d.news.length ? [{ id: 'news', label: 'New ventures', body: <News news={d.news} /> }] : []),
      { id: 'highlights', label: 'Highlights', body: <HighlightsSlide h={d.highlights} /> },
      { id: 'sales', label: 'Sales', body: <SalesBridge v={d.sales} /> },
      ...(d.earnings ? [{ id: 'earnings', label: 'Margin and EPS', body: <EarningsBridge v={d.earnings} /> }] : []),
      ...d.units.map((u) => ({ id: u.id, label: u.name, body: <BusinessSlide u={u} /> })),
      { id: 'cash', label: 'Cash', body: <Cash v={d.cash} /> },
      { id: 'outlook', label: 'The year', body: <Outlook v={d.outlook} /> },
    ],
    [d, brand],
  );
  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const last = at === slides.length - 1;
  return (
    <div className={`deck ${brand.type}${at === 0 ? ' on-cover' : ''}`} style={themeOf(brand)} data-testid="deck">
      <header>
        {at === 0 ? <span /> : <Logo brand={brand} size={26} />}
        <button onClick={() => onDone(true)} data-testid="deck-skip">
          {past ? 'Close' : 'Skip to summary'}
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
                <span>{quarterLabel(d.quarter)}{x.id === 'cash' || x.id === 'outlook' || x.id === 'news' ? '' : ' against last year'}</span>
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
        <button className="next" onClick={() => (last ? onDone(false) : go(at + 1))} data-testid="slide-next">
          {last ? (past ? 'Close' : 'Summary') : 'Next'}
          {Icon.chevron}
        </button>
      </footer>
    </div>
  );
}
