import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, currentNotes, resolveCards, streetSetup } from '../../../game/session';
import { cardView, choiceSummary } from '../../../game/cards';
import { headlines } from '../../../game/news';
import { dollars, grade, pctDelta, quarterLabel, quarterShort } from '../../../game/format';
import { PriceChart } from '../components/PriceChart';
import { Icon } from '../components/bits';

export function Briefing({ session, onOpenCard, onClose }: { session: Session; onOpenCard: (id: string) => void; onClose: () => void }) {
  const s = session;
  const last = s.records[s.records.length - 1];
  const setup = useMemo(() => streetSetup(s.state, resolveCards(s).decisions), [s]);
  const news = useMemo(() => headlines(s), [s]);
  const notes = currentNotes(s);
  const decided = s.cards.filter((c) => c.choice !== null).length;

  return (
    <>
      <header className="topbar">
        <div className="name">{COMPANY.name}</div>
        <div className="when" data-testid="quarter-label">
          {quarterLabel(s.quarter)}
        </div>
      </header>

      <section className="news" aria-label="This quarter’s news">
        {news.map((h) => (
          <div className={`news-row ${h.tone}`} key={h.tag} data-testid="headline">
            <div className="news-tag">{h.tag}</div>
            <div className="news-text">{h.text}</div>
          </div>
        ))}
        {notes.map((n) => (
          <div className={`news-row back ${n.tone}`} key={`${n.kind}-${n.cause.quarter}`} data-testid="comes-back">
            <div className="news-tag">Comes back</div>
            <div>
              <div className="news-text">{n.text}</div>
              <div className="news-cause">
                From {quarterLabel(n.cause.quarter)}: {n.cause.choice}
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="price-block">
        <div className="small muted">{COMPANY.ticker} share price</div>
        <div className="price-row">
          <div className="price" data-testid="share-price">
            {dollars(s.state.street.price)}
          </div>
          {last ? (
            <div className={`change ${last.priceReturn >= 0 ? 'gain' : 'loss'}`}>{pctDelta(last.priceReturn)} last qtr</div>
          ) : (
            <div className="change muted">Opening price</div>
          )}
        </div>
        <PriceChart session={s} ticker={COMPANY.ticker} />
      </section>

      <section className="stats" aria-label="The Street's view">
        <div>
          <div className="stat-label">Street EPS</div>
          <div className="stat-value" data-testid="street-eps">
            {dollars(setup.consensus)}
          </div>
        </div>
        <div>
          <div className="stat-label">Your guide</div>
          <div className="stat-value range-value">
            {dollars(setup.guidance * 0.98)}–{dollars(setup.guidance * 1.02).slice(1)}
          </div>
        </div>
        <div>
          <div className="stat-label">Credibility</div>
          <div className="stat-value">{grade(s.state.street.credibility)}</div>
        </div>
      </section>

      <section className="decisions">
        <div className="section-head">
          <h2>This quarter’s decisions</h2>
          <div className="small muted">Rest on autopilot</div>
        </div>
        {s.cards.map((c) => {
          const v = cardView(s, c);
          const done = c.choice !== null;
          return (
            <button key={c.id} className={`card-link${done ? ' done' : ''}`} onClick={() => onOpenCard(c.id)} data-testid="decision-card">
              <div>
                <div className="t">
                  {c.cause ? <span className="tag-back">Comes back</span> : null}
                  {v.title}
                </div>
                <div className="s">{done ? choiceSummary(s, c) : c.cause ? `From ${quarterLabel(c.cause.quarter)}: ${c.cause.choice}` : v.subtitle}</div>
              </div>
              {done ? Icon.check : Icon.chevron}
            </button>
          );
        })}
      </section>
      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onClose} data-testid="close-quarter">
          {decided === s.cards.length ? `Report ${quarterShort(s.quarter)} results` : `Report ${quarterShort(s.quarter)} results, rest on autopilot`}
        </button>
      </div>
    </>
  );
}
