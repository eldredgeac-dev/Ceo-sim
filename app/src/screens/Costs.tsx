import { reportedLine } from '../../../game/restated';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../../../game/session';
import { AGAINST, costView, lineDetail, type Against, type CostLine, type CostView, type LineDetail, type LineId } from '../../../game/costs';
import { capitalize, dollars, epsDelta, exact, money, nearest, pct, points, quarterLabel, quarterTag, showsTenths, sign } from '../../../game/format';
import { Icon } from '../components/bits';

type Open = LineId | 'eps' | null;
const mil = (x: number) => (showsTenths() && Math.abs(x) < 999.5 ? exact(x) : `${x < 0 ? '−' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-US')}M`);
const milDelta = (x: number) => (nearest(x) === 0 ? '$0M' : `${sign(x)}${mil(Math.abs(x))}`);
const tenthMil = (x: number) => `${x < 0 ? '−' : ''}$${Math.abs(x).toFixed(1)}M`;

/** Unfolded there is room for the statement and the line you tapped side by side. */
function useWide(): boolean {
  const q = '(min-width: 700px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Each $1 of sales as a bar: what it went on, and what was left. */
function EachDollar({ v, onOpen }: { v: CostView; onOpen: (id: LineId) => void }) {
  const slices = v.dollar.filter((d) => d.cents > 0);
  return (
    <section className="each-dollar" aria-label="Where each $1 of sales went">
      <div className="dollar-bar" role="img" aria-label={slices.map((d) => `${d.label} ${d.cents} cents`).join(', ')}>
        {slices.map((d) => (
          <i key={d.id} className={`slice s-${d.id}`} style={{ flexGrow: d.cents }}>
            {d.cents >= 9 ? `${d.cents}¢` : ''}
          </i>
        ))}
      </div>
      <div className="dollar-key">
        {v.dollar.filter((d) => d.cents !== 0).map((d) => (
          <button key={d.id} onClick={() => onOpen(d.id)}>
            <i className={`slice s-${d.id}`} />
            {d.label} <strong>{d.cents < 0 ? '−' : ''}{Math.abs(d.cents)}¢</strong>
          </button>
        ))}
      </div>
    </section>
  );
}

const Change = ({ x, unit }: { x: number; unit: LineDetail['unit'] }) => <>{unit === 'eps' ? epsDelta(x) : milDelta(x)}</>;
const Level = ({ x, unit }: { x: number; unit: LineDetail['unit'] }) => <>{unit === 'eps' ? dollars(x) : mil(x)}</>;

/** Interest that comes in, counted up instead of as a cost below zero. */
const turned = (l: CostLine): CostLine => {
  const t = <T extends { dollars?: number; share: number }>(c: T): T => ({ ...c, ...(c.dollars !== undefined ? { dollars: 0 - c.dollars } : {}), share: 0 - c.share });
  return { ...l, now: t(l.now), then: t(l.then), change: t(l.change) };
};

/** What is in a line, what moved it, and which choices reach it. */
function Detail({ s, id, against, thenWords }: { s: Session; id: Exclude<Open, null>; against: Against; thenWords: string }) {
  const d = useMemo(() => lineDetail(s, id, against), [s, id, against]);
  if (!d) return null;
  const name = id === 'eps' ? 'adjusted EPS' : 'this line';
  const changes = d.inside.some((p) => p.change !== undefined);
  return (
    <div className="line-detail" data-testid="line-detail" data-line={id}>
      <p>{d.meaning}</p>
      {d.debt ? (
        <>
          <h3>{d.income ? 'What you earn, and what you pay' : 'What you pay interest on'}</h3>
          <table className="table debt" data-testid="interest-debt">
            <thead>
              <tr>
                <th>Debt</th>
                <th>Rate</th>
                <th>Comes due</th>
                <th>{d.debt.rows.some((r) => r.cost !== undefined) ? 'This quarter' : ''}</th>
              </tr>
            </thead>
            <tbody>
              {d.debt.rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    {money(r.amount)}
                    <small>{r.label}</small>
                  </td>
                  <td>
                    {pct(r.rate, 2).replace(/0%$/, '%')}
                    <small>{r.floating ? 'floating' : 'fixed'}</small>
                  </td>
                  <td>{r.due === 'Now' ? <strong className="due-now">Now</strong> : r.due}</td>
                  <td>{r.cost !== undefined ? tenthMil(r.cost) : ''}</td>
                </tr>
              ))}
              {d.debt.earned ? (
                <tr>
                  <td colSpan={3}>{d.debt.earned.label}</td>
                  <td>{tenthMil(d.debt.earned.value)}</td>
                </tr>
              ) : null}
              <tr className="sum-row">
                <td colSpan={3}>{d.income ? 'Interest income on the statement' : 'Interest on the statement'}</td>
                <td>{mil(d.total)}</td>
              </tr>
            </tbody>
          </table>
          {d.debt.rows.some((r) => r.due === 'Now') ? <p className="small">The bond due now has to be replaced or repaid this quarter. That is a card on your Decisions tab.</p> : null}
          <p className="small muted" data-testid="interest-next">{d.debt.next}</p>
        </>
      ) : d.inside.length > 1 ? (
        <>
          <h3>What’s in it</h3>
          <table className="table parts" data-testid="line-inside">
            {changes ? (
              <thead>
                <tr>
                  <th />
                  <th>$M</th>
                  <th>Change</th>
                </tr>
              </thead>
            ) : null}
            <tbody>
              {d.inside.map((p) => (
                <tr key={p.label}>
                  <td>
                    {p.label}
                    {p.note ? <small>{p.note}</small> : null}
                  </td>
                  <td><Level x={p.value} unit={d.unit} /></td>
                  {changes ? <td className="muted">{p.change === undefined ? '' : <Change x={p.change} unit={d.unit} />}</td> : null}
                </tr>
              ))}
              <tr className="sum-row">
                <td>{id === 'eps' ? 'Adjusted EPS' : 'Total'}</td>
                <td><Level x={d.total} unit={d.unit} /></td>
                {changes ? <td>{<Change x={d.change} unit={d.unit} />}</td> : null}
              </tr>
            </tbody>
          </table>
        </>
      ) : null}
      {against === 'rivals' && d.rivals.length ? (
        <>
          <h3>Rival by rival</h3>
          <table className="table parts" data-testid="line-rivals">
            <thead>
              <tr>
                <th />
                <th>$M</th>
                <th>Of sales</th>
              </tr>
            </thead>
            <tbody>
              {d.rivals.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{mil(r.dollars)}</td>
                  <td>{pct(r.share, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {d.moved.length ? (
        <>
          <h3>What moved it since {thenWords}</h3>
          <table className="table parts" data-testid="line-moved">
            <tbody>
              {d.moved.map((p) => (
                <tr key={p.label}>
                  <td>
                    {p.label}
                    {p.note ? <small>{p.note}</small> : null}
                  </td>
                  <td><Change x={p.value} unit={d.unit} /></td>
                </tr>
              ))}
              <tr className="sum-row">
                <td>Change</td>
                <td><Change x={d.change} unit={d.unit} /></td>
              </tr>
            </tbody>
          </table>
        </>
      ) : against !== 'rivals' && d.change === 0 ? (
        <p className="small muted">No change since {thenWords}.</p>
      ) : null}
      {d.choices.length ? (
        <>
          <h3>Decisions behind it</h3>
          <p className="small muted">What each one, yours or your team’s, did to {name} this quarter, compared with never making it.</p>
          <table className="table parts" data-testid="line-choices">
            <tbody>
              {d.choices.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.label}
                    {c.quarter !== undefined ? <small>{quarterTag(c.quarter)}{c.by ? ` · ${c.by} on autopilot` : ''}</small> : null}
                  </td>
                  <td><Change x={c.value} unit={d.unit} /></td>
                </tr>
              ))}
              <tr className="sum-row">
                <td>All decisions together</td>
                <td><Change x={d.together} unit={d.unit} /></td>
              </tr>
            </tbody>
          </table>
        </>
      ) : null}
      <p className="lever">
        <strong>What moves it</strong> {d.lever}
      </p>
    </div>
  );
}

/** The income statement of the quarter just played, line by line (design doc §5.2). */
export function Costs({ session, onBack }: { session: Session; onBack: () => void }) {
  const s = session;
  const wide = useWide();
  const [against, setAgainst] = useState<Against>('quarter');
  const [open, setOpen] = useState<Open>(wide ? 'sga' : null);
  const v = useMemo(() => costView(s, against), [s, against]);
  const list = useRef<HTMLDivElement>(null);
  if (!v) return null;
  const rivals = against === 'rivals';
  const thenWords = against === 'year' ? 'last year' : 'last quarter';
  const here = open && (open === 'eps' || v.lines.some((l) => l.id === open)) ? open : wide ? 'sga' : null;
  const toggle = (id: Exclude<Open, null>) => setOpen(!wide && here === id ? null : id);
  const show = (id: LineId) => {
    setOpen(id);
    if (!wide) requestAnimationFrame(() => list.current?.querySelector(`[data-line="${id}"]`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  };
  const detail = (id: Exclude<Open, null>) => <Detail s={s} id={id} against={against} thenWords={thenWords} />;
  const line = (cost: CostLine) => {
    const l = cost.income ? turned(cost) : cost;
    const plus = cost.income && l.now.dollars > 0 ? '+' : '';
    return (
    <div key={l.id} className={`line${l.result ? ' is-result' : ''}${here === l.id ? ' open' : ''}`} data-line={l.id}>
      <button className="line-row" aria-expanded={here === l.id} onClick={() => toggle(l.id)} data-testid={`line-${l.id}`}>
        <span className="line-name">
          {l.label}
          {Icon.chevron}
        </span>
        <span className="line-now">
          <b>{plus}{mil(l.now.dollars)}</b>
          <small>{plus}{pct(l.now.share, 1)}</small>
        </span>
        <span className="line-then">
          {l.then.dollars !== undefined ? <b>{mil(l.then.dollars)}</b> : null}
          <small className={rivals ? 'solo' : ''}>{pct(l.then.share, 1)}</small>
        </span>
        <span className={`line-change ${l.tone}`}>
          {l.change.dollars !== undefined ? <b className={l.id === 'sales' ? '' : 'plain'}>{milDelta(l.change.dollars)}</b> : null}
          {l.id === 'sales' ? (l.change.dollars === undefined ? '' : <small>{l.then.dollars ? growth(l.change.dollars / l.then.dollars) : ''}</small>) : <small className={rivals ? 'solo' : ''}>{points(l.change.share)} pt</small>}
        </span>
      </button>
      {!wide && here === l.id ? detail(l.id) : null}
    </div>
    );
  };
  const then = v.eps.then;
  const eps = v.growth?.find((r) => r.id === 'eps');
  const [change, reported] = then ? [Math.round(100 * (v.eps.adjusted - then.adjusted)) / 100, Math.round(100 * (v.eps.reported - then.reported)) / 100] : [0, 0];
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to company" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Where the money goes · {quarterLabel(v.quarter)}</div>
      </header>
      <div className="page costs">
        <h1 data-testid="costs-headline">{v.headline}</h1>
        <EachDollar v={v} onOpen={show} />
        <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="group" aria-label="Compare with">
          {AGAINST.map((a) => (
            <button key={a.id} className="seg small-text" aria-pressed={against === a.id} onClick={() => setAgainst(a.id)} data-testid={`against-${a.id}`}>
              {a.label}
            </button>
          ))}
        </div>
        <p data-testid="costs-story">{v.story}</p>
        {v.apart ? <p className="small muted" data-testid="costs-apart">{v.apart}</p> : null}
        <div className="statement-wrap">
          <div className="statement" ref={list} data-testid="statement">
            <div className="line-row line-head">
              <span>Tap a line</span>
              <span>{quarterTag(v.quarter)}</span>
              <span>{rivals ? 'Rivals’ average' : v.thenLabel}</span>
              <span>{rivals ? 'Gap' : 'Change'}</span>
            </div>
            {v.lines.map(line)}
            <div className={`line is-result${here === 'eps' ? ' open' : ''}`} data-line="eps">
              <button className="line-row" aria-expanded={here === 'eps'} onClick={() => toggle('eps')} data-testid="line-eps">
                <span className="line-name">
                  <span>
                    Adjusted EPS
                    {v.eps.reported !== v.eps.adjusted || (then && then.reported !== then.adjusted) ? <small>Reported EPS</small> : null}
                  </span>
                  {Icon.chevron}
                </span>
                <span className="line-now">
                  <b>{dollars(v.eps.adjusted)}</b>
                  {v.eps.reported !== v.eps.adjusted || (then && then.reported !== then.adjusted) ? <small>{dollars(v.eps.reported)}</small> : null}
                </span>
                <span className="line-then">
                  {then ? <b>{dollars(then.adjusted)}</b> : <b>–</b>}
                  {then && (v.eps.reported !== v.eps.adjusted || then.reported !== then.adjusted) ? <small>{dollars(then.reported)}</small> : null}
                </span>
                <span className={`line-change ${change > 0 ? 'gain' : change < 0 ? 'loss' : 'muted'}`}>
                  {then ? <b>{epsDelta(change)}</b> : null}
                  {then && (v.eps.reported !== v.eps.adjusted || then.reported !== then.adjusted) ? <small className={reported > 0 ? 'gain' : reported < 0 ? 'loss' : 'muted'}>{epsDelta(reported)}</small> : null}
                </span>
              </button>
              {!wide && here === 'eps' ? detail('eps') : null}
            </div>
          </div>
          {wide && here ? (
            <aside className="detail-side" aria-live="polite">
              <h2>{here === 'eps' ? 'Adjusted EPS' : v.lines.find((l) => l.id === here)!.label}</h2>
              {detail(here)}
            </aside>
          ) : null}
        </div>
        {v.growth ? (
          <p className="small muted" data-testid="costs-growth">
            {v.growth.map((r) => `${capitalize(r.label)} from a year ago: you ${r.you}, rivals ${r.rivals}.`).join(' ')}{eps ? ' A rival’s EPS itself says little: it depends on how many shares it has.' : ''}
          </p>
        ) : null}
        {against === 'year' && reportedLine(session, session.records.length - 5) ? <p className="small muted" data-testid="reported-line">{reportedLine(session, session.records.length - 5)}</p> : null}
        <p className="small muted">Percentages are shares of sales. Lines are rounded so they add up.</p>
      </div>
    </>
  );
}

const growth = (x: number) => (Math.abs(x) < 0.0005 ? '0.0%' : `${x > 0 ? '+' : '−'}${Math.abs(100 * x).toFixed(1)}%`);
