import type { Session } from '../../../game/session';
import type { Mood } from '../../../game/bosses';
import { hintNow } from '../../../game/rivalceos';
import { marketShares, rivalRows, type RivalRow, type ShareRow } from '../../../game/rivalview';
import { money, multiple, pct, pctDelta, quarterShort } from '../../../game/format';
import { Fold, Icon } from '../components/bits';
import { Mark, brandOf } from '../brand';

const tone = (x: number | null) => (x === null || Math.abs(x) < 0.0005 ? '' : x > 0 ? 'gain' : 'loss');
const MOOD: Record<Mood, { label: string; tone: string }> = {
  friend: { label: 'Trusts you', tone: 'gain' },
  warm: { label: 'Warm', tone: 'gain' },
  even: { label: 'Neutral', tone: '' },
  cool: { label: 'Cool', tone: 'loss' },
  grudge: { label: 'Holds a grudge', tone: 'loss' },
};
const when = (q: number) => (q < 0 ? 'Your last job' : quarterShort(q));

function Rival({ r }: { r: RivalRow }) {
  const m = MOOD[r.mood];
  const [last, ...older] = r.past;
  const line = (x: (typeof r.past)[number], i: number) => (
    <li key={i}>
      <span>{x.text}</span>
      <span className="muted nowrap">{when(x.quarter)}</span>
    </li>
  );
  return (
    <section className="panel rv-card" aria-label={r.spec.name} data-testid="rival">
      <div className="rv-head">
        <Mark brand={brandOf(r.spec)} size={36} />
        <div>
          <h2 className="rv-name">{r.spec.name}</h2>
          {r.boss ? (
            <div className="small" data-testid="rival-boss">
              <strong>{r.boss.name}</strong>, CEO, {r.tenure}
            </div>
          ) : (
            <div className="small muted">You meet its CEO next quarter.</div>
          )}
        </div>
        {r.style ? <span className="mk-tag rv-style" data-testid="rival-style">{r.style.label}</span> : null}
      </div>
      <p className="small rv-about">
        {r.style ? `${r.style.blurb} ` : ''}
        <span className="muted">{r.spec.blurb}</span>
      </p>
      <dl className="rv-facts">
        <div>
          <dt>Stock, 1 year</dt>
          <dd className={tone(r.stock)}>{r.stock === null ? '–' : pctDelta(r.stock, 0)}</dd>
        </div>
        <div>
          <dt>Sales, 1 year</dt>
          <dd className={tone(r.growth)}>{r.growth === null ? '–' : pctDelta(r.growth, 0)}</dd>
        </div>
        <div>
          <dt>Margin</dt>
          <dd>{pct(r.margin, 0)}</dd>
        </div>
        <div>
          <dt>Debt</dt>
          <dd>{r.debt <= 0.05 ? 'None' : multiple(r.debt)}</dd>
        </div>
      </dl>
      <div className="rv-line small" data-testid="rival-latest">
        <strong>Latest</strong>
        <span>{r.latest ? <>{r.latest.text} <span className="muted nowrap">{when(r.latest.quarter)}</span></> : 'Nothing that made the news yet.'}</span>
      </div>
      {r.boss ? (
        <div className="rv-line small" data-testid="rival-history">
          <strong>You and them</strong>
          <div>
            <b className={m.tone}>{m.label}.</b> {r.mood === 'even' ? '' : r.moodText.replace(/^(Trusts you|Holds a grudge)\. /, '')}
            {last ? <ul className="rv-past">{line(last, 0)}</ul> : <span className="muted"> No history yet.</span>}
            {older.length ? (
              <Fold title={`${older.length} more`} testid="rival-past">
                <ul className="rv-past">{older.map(line)}</ul>
              </Fold>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Shares({ rows }: { rows: ShareRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="panel rv-card" aria-label="Market share" data-testid="market-shares">
      <h2 className="rv-name">Market share</h2>
      <p className="small muted rv-about">Of what you and these three sell in each market. Smaller makers aren’t counted.</p>
      <div className="rv-key small" aria-hidden="true">
        {rows[0]!.shares.map((x) => (
          <span key={x.id}>
            <i style={{ background: x.color ?? 'var(--brand)' }} />
            {x.name}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.def.id} className="rv-market" data-testid="market-share">
          <div className="rv-market-head small">
            <span>
              <strong>{r.def.name}</strong> <span className="muted">{money(r.sales)}</span>
            </span>
            <span>
              You <strong>{pct(r.shares[0]!.share, 0)}</strong>
              <span className="muted">, No. {r.place}</span>
            </span>
          </div>
          <div className="rv-bar" role="img" aria-label={r.shares.map((x) => `${x.name} ${pct(x.share, 0)}`).join(', ')}>
            {r.shares.filter((x) => x.share > 0.004).map((x) => (
              <span key={x.id} style={{ flexGrow: x.share, background: x.color ?? 'var(--brand)' }}>{x.id !== 'you' && x.share >= 0.1 ? pct(x.share, 0) : ''}</span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** Who you are up against: each rival's CEO, results and history with you, what may be coming, and who sells how much where. */
export function Rivals({ session: s, onBack }: { session: Session; onBack: () => void }) {
  const hint = hintNow(s);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the Street" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">The Street</div>
      </header>
      <div className="page">
        <h1>Your rivals</h1>
        <div className="panel rv-hint" data-testid="rival-hint">
          <div className="small muted">What your team hears</div>
          <p>{hint ? hint.says : 'Nothing is coming that anyone here has heard of.'}</p>
        </div>
        {rivalRows(s).map((r) => (
          <Rival key={r.spec.id} r={r} />
        ))}
        <Shares rows={marketShares(s)} />
      </div>
    </>
  );
}
