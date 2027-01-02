import { useMemo, useState } from 'react';
import { averageNote, capRows, capText, capView, millionsDelta, ordinal, rankLine, ranking, rankWhy, type RankSpan, type SpunPart } from '../../../game/investors';
import { pctDelta, quarterShort } from '../../../game/format';
import { rivalSpec } from '../../../game/rivals';
import type { Session } from '../../../game/session';
import { StackedFall } from './StackedFall';
import { Fold, Row } from './bits';

const tone = (x: number) => (/[1-9]/.test(pctDelta(x)) ? (x > 0 ? 'gain' : 'loss') : 'muted');

/** Beside a fall in market cap: how much of it is a business handed to your holders, and what the rest did. */
const Spun = ({ x }: { x: SpunPart | null }) =>
  x ? (
    <span className="cap-spun" data-testid="cap-spun">
      {pctDelta(x.spun).replace('%', '')} points spun off to your holders, <b className={tone(x.rest)}>{pctDelta(x.rest).replace('%', '')}</b> the rest
    </span>
  ) : null;

/** Market cap with its change since last quarter and since you took over: a block beside the share price, or one line. */
export function MarketCap({ session, block }: { session: Session; block?: boolean }) {
  const v = capView(session);
  const changes =
    v.quarter === null || v.tenure === null ? (
      <span className="muted">on day one</span>
    ) : (
      <>
        <span>
          <b className={tone(v.quarter)} data-testid="cap-quarter">
            {pctDelta(v.quarter)}
          </b>{' '}
          {session.phase === 'results' ? 'this quarter' : 'last qtr'}
        </span>
        {session.quarter > 1 ? <Spun x={v.quarterSpun} /> : null}
        <span>
          <b className={tone(v.tenure)} data-testid="cap-tenure">
            {pctDelta(v.tenure)}
          </b>{' '}
          since you took over
        </span>
        <Spun x={v.tenureSpun} />
      </>
    );
  return block ? (
    <div className="cap-block">
      <div className="small muted">Market cap</div>
      <div className="cap-now" data-testid="market-cap">
        {v.now}
      </div>
      <div className="cap-changes">{changes}</div>
    </div>
  ) : (
    <p className="cap-line">
      <span>
        Market cap <strong data-testid="market-cap">{v.now}</strong>
      </span>
      {changes}
    </p>
  );
}

/** Why market cap changed since the quarter `from`: the price, shares issued and bought, and anything spun off. */
export function CapWhy({ session, from, start }: { session: Session; from: number; start: string }) {
  const c = capRows(session, from);
  return (
    <StackedFall
      testid="cap-why"
      rows={c.rows.map((r) => ({ id: r.id, label: r.label, value: r.value, detail: <p className="small muted">{r.detail}</p> }))}
      delta={millionsDelta}
      level={capText}
      from={{ label: start, value: c.from }}
      to={{ label: 'Now', value: c.to }}
      total={{ label: 'Change in market cap', value: c.total }}
    />
  );
}

/** You and your rivals by total return and market cap, this year or since you took over. */
export function RankTable({ session: s }: { session: Session }) {
  const [span, setSpan] = useState<RankSpan>('tenure');
  const r = useMemo(() => ranking(s, span), [s, span]);
  // At a new year's start, the year on show is the one just finished.
  const over = s.phase !== 'results' && s.quarter % 4 === 0 && s.quarter > 0;
  const year = over ? 'Last year' : 'This year';
  const since = span === 'tenure' ? 'Since you took over' : `${year}${over || s.quarter === 0 ? '' : `, through ${quarterShort(s.quarter - 1)}`}`;
  const was = (x: number | null) => (x === null ? '' : `, was ${ordinal(x)}`);
  return (
    <section className="rank" aria-label="Where you rank" data-testid="rank">
      <h2>Where you rank</h2>
      <div className="segmented rank-span" role="group" aria-label="Rank over">
        {(
          [
            ['year', year],
            ['tenure', 'Since you took over'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className="seg" aria-pressed={span === id} onClick={() => setSpan(id)}>
            {label}
          </button>
        ))}
      </div>
      <p data-testid="rank-line">
        <strong>{rankLine(r)}</strong>
        {rankWhy(r) ? <span className="rank-why muted small">{rankWhy(r)}</span> : null}
      </p>
      <table className="table rank-table">
        <thead>
          <tr>
            <th>Company</th>
            <th>{r.yearly ? 'Total return a year' : 'Total return'}</th>
            <th>Size (market cap)</th>
            <th>{r.yearly ? 'Size change, total' : 'Size change'}</th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map((x) => (
            <tr key={x.id} className={x.you ? 'me' : ''} data-testid="rank-row" data-id={x.id}>
              <td>
                {x.you ? null : <span className="peer-swatch" style={{ borderTopColor: rivalSpec(x.id).color }} />}
                {x.ticker}
                {x.you ? <small>You</small> : null}
              </td>
              <td>
                {x.ret === null ? '—' : <span data-testid="rank-return">{pctDelta(x.ret)}</span>}
                {x.retPlace === null ? null : (
                  <small>
                    {ordinal(x.retPlace)}
                    {x.you ? was(r.was.ret) : ''}
                  </small>
                )}
              </td>
              <td>
                <span data-testid="rank-cap">{capText(x.cap)}</span>
                <small>
                  {ordinal(x.capPlace)}
                  {x.you ? was(r.was.cap) : ''}
                </small>
              </td>
              <td className={s.quarter ? tone(x.capChange) : ''}>{s.quarter ? pctDelta(x.capChange) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.quarter ? <p className="small muted">“Was” is your place a quarter ago. {averageNote(s.rivals)}</p> : null}
      {r.split ? (
        <>
          <h3>What your investors earned{r.yearly ? ', a year' : ''}</h3>
          <div data-testid="return-split">
            <Row label="Share price">{pctDelta(r.split.price)}</Row>
            <Row label="Dividends, reinvested">{pctDelta(r.split.dividends)}</Row>
            {r.split.spun ? <Row label="Stock spun off to them">{pctDelta(r.split.spun)}</Row> : null}
            <Row label={<strong>{r.yearly ? 'Total return a year' : 'Total return'}</strong>}>
              <strong data-testid="split-total">{pctDelta(r.split.total)}</strong>
            </Row>
          </div>
          <Fold title="Why your market cap changed" note={since} testid="cap-fold">
            <CapWhy session={s} from={r.from} start={span === 'tenure' ? 'When you took over' : 'At the start of the year'} />
          </Fold>
        </>
      ) : null}
    </section>
  );
}

/** Your places in one line, for the page after the results. */
export function RankNote({ session }: { session: Session }) {
  const r = useMemo(() => ranking(session), [session]);
  return (
    <p data-testid="rank-note">
      <strong>{rankLine(r)}</strong> <span className="muted">since you took over.</span>
      {rankWhy(r) ? <span className="rank-why muted small">{rankWhy(r)}</span> : null}
    </p>
  );
}
