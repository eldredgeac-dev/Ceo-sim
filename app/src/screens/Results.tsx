import { useMemo, type ReactNode } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, TENURE_QUARTERS } from '../../../game/session';
import { cfoMemo, priceView } from '../../../game/explain';
import { capitalize, dollars, pctDelta, points, quarterLabel, quarterShort, quarterTag } from '../../../game/format';
import { stockLine, type RecapItem } from '../../../game/recap';
import { businessView, decisionsView, type BusinessRow, type DecisionRow, type Delta } from '../../../game/results';
import { ventureMoments } from '../../../game/venture-news';
import { kpiFlags } from '../../../game/kpis';
import { rdFlagContext } from '../../../game/cards';
import { resultText } from '../../../game/investorday';
import { peerView, stockAgainst, type PeerRow } from '../../../game/peers';
import { credibilityChange } from '../../../game/credibility';
import { CredibilityCauses } from '../components/Credibility';
import { Voice } from '../components/bits';
import { PathTable, StackedFall } from '../components/StackedFall';
import { ChoiceDetail, choiceBar } from './Choices';

const Change = ({ d }: { d: Delta | null }) => (d ? <span className={d.tone}>{d.text}</span> : <span className="muted">–</span>);

function Numbers({ rows, head, first, testid }: { rows: BusinessRow[]; head: string; first: string; testid: string }) {
  return (
    <div className="panel" data-testid={testid}>
      <table className="table business">
        <thead>
          <tr>
            <th>{head}</th>
            <th>Now</th>
            <th>{first}</th>
            <th className="yours">Your effect</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.part ? 'part' : ''} data-testid="business-row" data-id={r.id}>
              <td>{r.label}</td>
              <td>{r.now}</td>
              <td>
                <Change d={r.year} />
              </td>
              <td className="yours">
                <Change d={r.you} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** You, the rivals' average, and the gap in points. */
export function PeerTable({ rows, head }: { rows: PeerRow[]; head: string }) {
  return (
    <table className="table business peers" data-testid="peer-table">
      <thead>
        <tr>
          <th>{head}</th>
          <th>You</th>
          <th>Rivals</th>
          <th className="yours">Gap, pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-testid="peer-row" data-id={r.id}>
            <td>{r.label}</td>
            <td>{r.you}</td>
            <td>{r.rivals}</td>
            <td className={`yours ${r.gap > 0 ? 'gain' : r.gap < 0 ? 'loss' : 'muted'}`}>{r.gapText}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The first results screen: sales, margins and what is coming, against a year ago and against no choices at all. */
export function BusinessResults({ session, onNext }: { session: Session; onNext: () => void }) {
  const v = useMemo(() => businessView(session), [session]);
  const peers = useMemo(() => peerView(session), [session]);
  const moments = ventureMoments(session);
  const flags = kpiFlags(session.kpis, { rd: rdFlagContext(session) }).slice(0, 2);
  return (
    <>
      <header className="topbar">
        <div className="name">How the business did</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        {moments.map((m) => (
          <section className={`panel venture-moment ${m.tone}`} key={m.name + m.text} data-testid="venture-moment">
            <strong>{m.name}</strong>
            <p>{m.text}</p>
          </section>
        ))}
        <p className="lead" data-testid="business-story">
          {v.story}
        </p>
        <Numbers rows={v.rows} head="This quarter" first="vs last year" testid="business-now" />
        {peers ? (
          <section aria-label="Against your rivals" data-testid="peers">
            <h2 className="panel-title">Against your rivals</h2>
            <div className="panel">
              <p className="small peer-story" data-testid="peer-story">{peers.story}</p>
              <PeerTable rows={peers.rows} head="vs last year" />
            </div>
          </section>
        ) : null}
        <Numbers rows={v.next} head="What comes next" first={v.sinceFirst ? 'vs first qtr' : 'vs last year'} testid="business-next-up" />
        <p className="small muted">
          “Your effect” is today’s number less what it would be if you had made no choices: the same game, replayed on the default plan.
        </p>
        <h2>By business</h2>
        <div className="panel">
          <table className="table business units">
            <thead>
              <tr>
                <th>vs last year</th>
                <th>Sales</th>
                <th>Growth</th>
                <th>Volume</th>
                <th>Price</th>
                <th>Margin</th>
              </tr>
            </thead>
            <tbody>
              {v.units.map((u) => (
                <tr key={u.id} data-testid="business-unit" data-id={u.id}>
                  <td>{u.label}</td>
                  <td>{u.sales}</td>
                  <td>
                    {u.isNew ? 'New' : <Change d={u.growth} />}
                  </td>
                  <td>{u.isNew ? '–' : <Change d={u.volume} />}</td>
                  <td>{u.isNew ? '–' : <Change d={u.price} />}</td>
                  <td>
                    {u.margin}
                    {u.isNew ? null : <div className={`small ${u.marginChange.tone}`}>{u.marginChange.text}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {v.watch.length + flags.length ? (
          <div className="panel flags" aria-label="Watch list">
            {v.watch.map((text) => (
              <div className="flag amber" key={text} data-testid="unit-watch">
                <span className="flag-dot" aria-hidden="true" />
                <span>{text}</span>
              </div>
            ))}
            {flags.map((f, i) => (
              <div className={`flag ${f.level}`} key={i}>
                <span className="flag-dot" aria-hidden="true" />
                <span>{f.text}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="business-next">
          Are your decisions paying off?
        </button>
      </div>
    </>
  );
}

const PLAN_READ = { ahead: 'Ahead of plan', on: 'On plan', behind: 'Behind plan' } as const;

function DecisionItem({ r }: { r: DecisionRow }) {
  const i = r.item;
  const meta = [quarterTag(i.quarter), i.statusLabel ?? (i.status ? capitalize(i.status) : ''), i.by ? `${i.by} on autopilot` : ''].filter(Boolean).join(' · ');
  return (
    <div className="decision-row" data-testid="recap-item" data-verdict={r.verdict}>
      <div className="decision-head">
        <span className="decision-title">
          {i.title.replace('?: ', ': ')}
          <span className="decision-meta">{meta}</span>
        </span>
        <span className="decision-eps">
          <strong className={r.soFar.tone} data-testid="recap-eps">
            {r.soFar.text}
          </strong>
          {r.now ? <span className="small muted">{r.now.text} this qtr</span> : null}
        </span>
      </div>
      {r.effects.length ? (
        <div className="decision-fx" data-testid="recap-fx">
          <span className="muted">Now:</span>
          {r.effects.map((e) => (
            <span key={e.text} className={e.tone}>
              {e.text}
            </span>
          ))}
        </div>
      ) : null}
      {r.trust ? (
        <div className="small muted" data-testid="recap-credibility">
          <strong className={i.credibility > 0 ? 'gain' : 'loss'}>
            {i.credibility > 0 ? '+' : '−'}
            {Math.abs(Math.round(100 * i.credibility))} credibility.
          </strong>{' '}
          {r.trust}
        </div>
      ) : null}
      {r.faded ? <div className="small muted">Most of this gain came in earlier quarters.</div> : null}
      {r.plan ? (
        <div className="small muted" data-testid="recap-plan">
          {r.plan.text} {r.plan.read ? <strong className={r.plan.read === 'ahead' ? 'gain' : r.plan.read === 'behind' ? 'loss' : ''}>{PLAN_READ[r.plan.read]}</strong> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The second results screen: what each choice has done to EPS and the business, then the stock that followed. */
export function DecisionResults({ session, onNext }: { session: Session; onNext: () => void }) {
  const v = useMemo(() => decisionsView(session), [session]);
  const ended = session.quarter >= TENURE_QUARTERS;
  return (
    <>
      <header className="topbar">
        <div className="name">Are your decisions paying off?</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        <section className="moved flush" aria-label="Your choices and this quarter’s EPS">
          <div className="eps-sum">
            <div>
              <span className="stat-label">With no choices</span>
              <strong>{dollars(v.without)}</strong>
            </div>
            <div>
              <span className="stat-label">Your choices</span>
              <strong className={v.you.tone} data-testid="choices-you">
                {v.you.text}
              </strong>
            </div>
            <div>
              <span className="stat-label">EPS this quarter</span>
              <strong>{dollars(v.eps)}</strong>
            </div>
          </div>
        </section>
        {v.groups.length === 0 ? (
          <div className="panel recap-empty" data-testid="recap-empty">
            <p className="small">Nothing to measure yet: everything ran on the default plan. Start an initiative or decide a card, and what it does shows here.</p>
          </div>
        ) : (
          v.groups.map((g, n) => (
            <section key={g.id} data-testid="verdict" data-id={g.id}>
              <div className="verdict-head">
                <h2>{g.label}</h2>
                {n === 0 ? <span className="small muted">EPS so far</span> : null}
              </div>
              <div className="panel">
                {g.rows.map((r) => (
                  <DecisionItem key={r.item.id} r={r} />
                ))}
              </div>
            </section>
          ))
        )}
        {v.sum.length ? (
          <section className="choices-sum" data-testid="choices-sum">
            <div className="verdict-head">
              <h2>How that adds up</h2>
              <span className="small muted">EPS this qtr</span>
            </div>
            <div className="panel">
              {v.sum.map((l) => (
                <div className="decision-row" key={l.id} data-testid="sum-line" data-id={l.id}>
                  <div className="decision-head">
                    <span className="decision-title">
                      {l.label}
                      {l.note ? <span className="decision-meta">{l.note}</span> : null}
                    </span>
                    <span className="decision-eps">
                      <strong className={l.value.tone}>{l.value.text}</strong>
                    </span>
                  </div>
                </div>
              ))}
              <div className="total-row">
                <span>Your choices</span>
                <span className={v.you.tone}>{v.you.text}</span>
              </div>
            </div>
          </section>
        ) : null}
        <p className="small muted">Measured, not estimated: each is this game against the same game without that one choice.</p>
        <StockPanel session={session} street={v.street} />
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="next-quarter">
          {ended ? 'See your tenure review' : `Start ${quarterShort(session.quarter)}`}
        </button>
      </div>
    </>
  );
}

const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="stock-more" data-testid="stock-more">
    <summary>{title}</summary>
    {children}
  </details>
);

/** The stock, last: price = EPS x P/E in two numbers, with every cause one tap away. */
function StockPanel({ session, street }: { session: Session; street: RecapItem[] }) {
  const r = session.records[session.records.length - 1]!;
  const judged = session.day.results.find((x) => x.quarter === session.quarter - 1);
  const v = useMemo(() => priceView(session), [session]);
  const peers = useMemo(() => {
    const [stock, business] = [stockAgainst(session), peerView(session)];
    return stock ? [stock, ...(business?.rows ?? [])] : [];
  }, [session]);
  const trust = useMemo(() => credibilityChange(session), [session]);
  // To the cent the two can read the same while the stock still moved a little on them.
  const sameCents = dollars(v.eps.before) === dollars(v.eps.after);
  const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
  return (
    <>
      <h2>And the stock</h2>
      <section className="moved flush" aria-label="The stock">
        <div className="stock-line">
          <strong className={tone(v.ret)} data-testid="big-move">
            {pctDelta(r.priceReturn)}
          </strong>
          <span className="small muted">
            {COMPANY.ticker} closed at {dollars(r.price)}
          </span>
        </div>
        <p className="small" data-testid="move-story">{v.story}</p>
        {judged ? (
          <p className="small" data-testid="day-judged">
            {resultText(judged)}
          </p>
        ) : null}
        <div className="src-split price-split" data-testid="price-split">
          <div>
            <span className="src-tag">From EPS</span>
            <strong className={tone(v.eps.pts)} data-testid="eps-part" data-pts={v.eps.pts}>
              {points(v.eps.pts)} pts
            </strong>
            <span className="small muted">
              {sameCents ? (v.eps.pts === 0 ? `Steady at ${dollars(v.eps.after)} a year` : `${v.eps.pts > 0 ? 'Up' : 'Down'} less than a cent, ${dollars(v.eps.after)} a year`) : `${dollars(v.eps.before)} to ${dollars(v.eps.after)} a year`}
            </span>
          </div>
          <div>
            <span className="src-tag">From P/E</span>
            <strong className={tone(v.pe.pts)} data-testid="pe-part" data-pts={v.pe.pts}>
              {points(v.pe.pts)} pts
            </strong>
            <span className="small muted">
              {v.pe.before.toFixed(1)} to {v.pe.after.toFixed(1)} times
            </span>
          </div>
        </div>
        {peers.length ? <PeerTable rows={peers} head="Against your rivals" /> : null}
        {trust ? (
          <div className="trust-block">
            <div className="trust-head">
              <span>Credibility</span>
              <strong data-testid="trust-change">
                {trust.from === trust.to ? `Stayed at ${trust.to}` : `${trust.from} to ${trust.to}`}
              </strong>
            </div>
            <CredibilityCauses change={trust} />
          </div>
        ) : null}
        <Fold title="Every cause, bar by bar">
        {v.gap !== undefined ? (
          <section className="moved flush" aria-label="What made the gap" data-testid="gap-bars">
            <h2>What made the gap with your rivals</h2>
            <p className="small muted">What moved every stock cancels out. The rest adds up to the gap.</p>
            <PathTable lines={v.gapBars.filter((b) => b.pts !== 0).map((b) => ({ id: b.id, label: b.label, value: b.pts }))} fmt={points} />
            <div className="total-row">
              <span>Gap, in % points</span>
              <span className={tone(v.gap)}>{points(v.gap)}</span>
            </div>
          </section>
        ) : null}
        <section className="moved flush" aria-label="What moved your stock">
          <h2>What moved your stock</h2>
            <p className="small muted">The price is the last four quarters’ EPS times the P/E, so every cause moves one or the other. In % points of the stock’s move.</p>
          <PathTable lines={[{ id: 'eps', label: 'From EPS', value: v.eps.pts }, { id: 'pe', label: 'From P/E', value: v.pe.pts }]} fmt={points} />
          <div className="total-row">
            <span>Your stock, in % points</span>
            <span className={tone(v.ret)} data-testid="move-total" data-pts={v.ret}>
              {points(v.ret)}
            </span>
          </div>
        </section>
      <section className="moved flush" aria-label="The EPS part, by choice">
        <h2>EPS change, by choice</h2>
        <p className="small muted">This quarter replaced the same quarter last year in the 4-quarter total. Tap a bar for how it got there.</p>
        <StackedFall
          testid="move"
          part="eps"
          rows={v.epsRows.map((x) => ({ ...choiceBar(x), detail: x.note ? <p className="small muted">{x.note}</p> : <ChoiceDetail row={x} unit={0.001} fmt={points} per="in points of the stock’s move" scale={v.epsScale} /> }))}
          delta={points}
          total={{ label: 'EPS change', value: v.eps.pts }}
        />
      </section>

      <section className="moved flush" aria-label="The P/E part, by cause">
        <h2>P/E change, by cause</h2>
        <StackedFall
          testid="move"
          part="pe"
          rows={v.peRows.map((x) => ({
            id: x.id,
            label: x.label,
            value: x.pts,
            notYou: x.notYou,
            detail: x.details.length ? <PathTable lines={x.details.map((d) => ({ id: d.cause, label: d.label, value: d.pts }))} fmt={points} /> : <p className="small muted">{x.note ?? 'No change this quarter.'}</p>,
          }))}
          delta={points}
          total={{ label: 'P/E change', value: v.pe.pts }}
        />
      </section>

          {street.length ? (
            <section className="moved flush" aria-label="Your guidance and targets">
              <h2>Your guidance and targets, on the stock so far</h2>
              {street.map((i) => (
                <div className="decision-row small" key={i.id} data-testid="street-item">
                  <span className="muted">{quarterTag(i.quarter)}</span> {i.title}: <strong>{stockLine(i)}</strong>
                </div>
              ))}
            </section>
          ) : null}
        </Fold>
      </section>
      <section className="voices memo flush">
        <Voice who="cfo">{cfoMemo(session)}</Voice>
      </section>
    </>
  );
}
