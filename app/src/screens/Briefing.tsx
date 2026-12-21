import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, resolveCards, streetSetup } from '../../../game/session';
import { cardView, choiceSummary } from '../../../game/cards';
import { dollars, grade, pctDelta, quarterLabel, quarterShort } from '../../../game/format';
import { PriceChart } from '../components/PriceChart';
import { Icon } from '../components/bits';

/** One line on the economy, from what the CEO saw last quarter (design doc §10). */
function macroLine(s: Session): { text: string; warn: boolean } {
  const rate = `${(s.state.riskFreeRate * 100).toFixed(2).replace(/0$/, '')}%`;
  const last = s.records[s.records.length - 1];
  const orders = last ? (last.bookToBill >= 1 ? 'orders ran ahead of shipments' : 'orders slipped below shipments') : 'order books are steady';
  switch (s.state.regime) {
    case 'expansion':
      return { text: `Expansion. Rates are ${rate} and ${orders} last quarter.`, warn: false };
    case 'late':
      return { text: `Late cycle. The Fed is at ${rate} and ${orders}. Rate fears hit industrials first.`, warn: true };
    case 'recession':
      return { text: `Recession. The Fed cut to ${rate}. Customers are working down inventory.`, warn: true };
    case 'recovery':
      return { text: `Recovery. Rates are low at ${rate} and ${orders} last quarter.`, warn: false };
  }
}

export function Briefing({ session, onOpenCard, onClose }: { session: Session; onOpenCard: (id: string) => void; onClose: () => void }) {
  const s = session;
  const last = s.records[s.records.length - 1];
  const setup = useMemo(() => streetSetup(s.state, resolveCards(s.state, s.policy, s.cards).decisions), [s]);
  const macro = macroLine(s);
  const decided = s.cards.filter((c) => c.choice !== null).length;

  return (
    <>
      <header className="topbar">
        <div className="name">{COMPANY.name}</div>
        <div className="when" data-testid="quarter-label">
          {quarterLabel(s.quarter)}
        </div>
      </header>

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

      <section className="banner">
        {macro.warn ? Icon.warning('#9A5B00') : Icon.trend('#137A3F')}
        <div>{macro.text}</div>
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
                <div className="t">{v.title}</div>
                <div className="s">{done ? choiceSummary(s, c) : v.subtitle}</div>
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
