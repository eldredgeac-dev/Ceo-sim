import { Tip } from '../components/Tip';
import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { lengthOf, isPlanQuarter, planCalls, resolveCards, streetSetup } from '../../../game/session';
import { planSummary, samePlan } from '../../../game/workforce';
import { bandwidth, running, withOrders } from '../../../game/initiatives';
import { castOf, storyOf } from '../../../game/origins';
import { cameAlong, contractLine } from './Career';
import { InitiativeProgress } from './Strategy';
import { NEWS_LINES, briefingNews, type NewsLine } from '../../../game/news';
import { dollars, money, pct, pctDelta, quarterLabel, quarterShort, wholeDollars } from '../../../game/format';
import { heldReturn } from '../../../game/spins';
import { averageTarget } from '../../../game/analysts';
import { guideNow } from '../../../game/yearguide';
import { Exposed, PromiseStrip } from '../components/Campaign';
import { BoardStrip } from '../components/BoardBits';
import { buStats } from '../../../game/bu';
import { rivalSpec } from '../../../game/rivals';
import { MarketCap } from '../components/Investors';
import { StockSplitPanel } from '../components/StockSplit';
import { PriceChart } from '../components/PriceChart';
import { Fold, WhenSaved } from '../components/bits';
import { DecisionList, type Openers } from '../components/DecisionList';
import { Logo, brandOf } from '../brand';
import { readyVenture } from '../../../game/ventures';
import { MarketTable } from './Markets';
import { Grew } from '../components/Size';
import { TalentNote } from '../components/Talent';
import { DayTrack } from '../components/DayTrack';
import { canReset, pickLabel } from '../../../game/investorday';

const TEST_ID: Record<NewsLine['tag'], string> = {
  Economy: 'headline',
  Rivals: 'headline',
  Sector: 'headline',
  Opening: 'opening-brief',
  Strategy: 'strategy-news',
  Team: 'team-news',
  'Comes back': 'comes-back',
  'Investor Day': 'day-news',
  Deals: 'deal-news',
  Capital: 'capital-news',
  Board: 'board-news',
  Markets: 'headline',
  Luck: 'headline',
  Activist: 'camp-news',
  Takeover: 'camp-news',
  Customer: 'customer-news',
};

/** Day one at a company you were hired away to. */
/** Day one at the company your career starts at. */
function FirstJob({ session: s, rivals }: { session: Session; rivals: string[] }) {
  const story = storyOf(s.start!.origin!.story);
  return (
    <section className="welcome" aria-label="Your new job" data-testid="welcome">
      <h1>It’s your first day as CEO</h1>
      <p>{story.problem(castOf(s))} The board: “{story.board}”</p>
      <p>
        <strong>To win:</strong> earn shareholders more than {rivals.slice(0, -1).join(', ')} and {rivals.at(-1)} do, in share price and dividends. {s.career ? `Your first contract is ${s.career.contract.until / 4} years of a ten-year career. The board sets goals each year, and can fire you if you fall short.` : ''}
      </p>
    </section>
  );
}

function NewJob({ session: s, rivals }: { session: Session; rivals: string[] }) {
  const old = s.career?.jobs.at(-1)?.ticker;
  const units = buStats(s.state);
  const slow = [...units].sort((a, b) => (a.growth ?? 0) - (b.growth ?? 0))[0]!;
  const debt = s.state.balance.debt - s.state.balance.cash;
  const friend = cameAlong(s);
  return (
    <section className="welcome" aria-label="Your new job" data-testid="welcome">
      <h1>It’s your first day at {s.state.config.name}</h1>
      <p>
        {s.career ? `Year ${s.career.before / 4 + 1} of your ten. ` : ''}You take over {money(units.reduce((a, u) => a + u.revenue, 0))} in sales, {debt > 0 ? `${money(debt)} of net debt` : `${money(-debt)} more cash than debt`} and a team you didn’t pick. {slow.name} is growing slowest: sales {slow.growth === null ? 'are only starting' : `${slow.growth >= 0 ? 'grew' : 'fell'} ${pct(Math.abs(slow.growth), 1)} last year`}.{friend ? ` ${friend}.` : ''}
      </p>
      <p>
        <strong>To win:</strong> earn shareholders more than {rivals.slice(0, -1).join(', ')} and {rivals.at(-1)} do.{old ? ` ${old} is now a rival, with everything you built there.` : ''}
      </p>
    </section>
  );
}

export function Briefing({ session, on, onOpenCareer, onClose, onChange }: { session: Session; on: Openers; onOpenCareer: (part: 'you' | 'board') => void; onClose: () => void; onChange: (s: Session) => void }) {
  const s = session;
  const last = s.records[s.records.length - 1];
  const setup = useMemo(() => streetSetup(s.state, resolveCards(s).decisions), [s]);
  const needs = planCalls(s);
  const news = useMemo(() => briefingNews(s), [s]);
  const [more, setMore] = useState(false);
  const decided = s.cards.filter((c) => c.choice !== null).length;
  const list = withOrders(s);
  const active = running(list);
  const names = s.rivals.map((r) => rivalSpec(r.id).short);

  const board = <div className="home-board">{s.career && s.board ? <BoardStrip session={s} onOpen={() => onOpenCareer('board')} /> : null}</div>;
  // The decisions come right under the news, unless your job is at risk.
  const trouble = !!s.board && s.board.stage !== 'fine';

  return (
    <>
      <header className="topbar home">
        <Logo brand={brandOf(s.state.config)} size={32} on="dark" />
        <WhenSaved when={quarterLabel(s.quarter)} testid="quarter-label" />
      </header>

      {s.quarter === 0 && s.start?.origin ? (
        <FirstJob session={s} rivals={names} />
      ) : s.quarter === 0 && s.start ? (
        <NewJob session={s} rivals={names} />
      ) : s.quarter === 0 ? (
        <section className="welcome" aria-label="Your new job" data-testid="welcome">
          <h1>It’s your first day as CEO</h1>
          <p>
            You inherit three problems: Consumer has stopped growing, R&amp;D costs more than the industry norm, and no program is running to fix either.
          </p>
          <p>
            <strong>To win:</strong> earn shareholders more than {names.slice(0, -1).join(', ')} and {names.at(-1)} do, in share price and dividends. {s.career ? `Your first contract is ${s.career.contract.until / 4} years of a ten-year career. The board sets goals each year, and can fire you if you fall short.` : `You have ${lengthOf(s) / 4} years.`}
          </p>
        </section>
      ) : null}

      <Grew session={s} />
      <Tip id="briefing" />
      <section className="news" aria-label="This quarter’s news">
        {(more ? news : news.slice(0, NEWS_LINES)).map((n) => (
          <div className={`news-row ${n.tone}${TEST_ID[n.tag] === 'headline' ? '' : ' back'}`} key={`${n.tag}-${n.text}`} data-testid={TEST_ID[n.tag]}>
            <div className="news-tag">{n.tag}</div>
            <div>
              <div className="news-text">{n.text}</div>
              {n.cause ? <div className="news-cause">{n.cause}</div> : null}
            </div>
          </div>
        ))}
        {news.length > NEWS_LINES ? (
          <button className="news-more" aria-expanded={more} onClick={() => setMore(!more)} data-testid="news-more">
            {more ? 'Show less' : `${news.length - NEWS_LINES} more`}
          </button>
        ) : null}
      </section>

      <div className="home-grid">
      {trouble ? board : null}
      <div className="home-decisions">
        <PromiseStrip session={s} />
        <DecisionList session={s} on={on} />
        <StockSplitPanel session={s} onChange={onChange} />
      <section className="decisions" aria-label="Strategic initiatives">
        <div className="section-head">
          <h2>Initiatives</h2>
          <div className="small muted">
            {active.length} of {bandwidth(s)} slots
          </div>
        </div>
        {active.length === 0 ? (
          <button className="init-empty small muted" onClick={readyVenture(s) ? on.onOpenLaunch : on.onOpenStrategy} data-testid="init-empty">
            {readyVenture(s) ? 'No initiatives running, and a new business is ready to launch.' : 'No initiatives running. You are only reacting.'} <span className="link">{readyVenture(s) ? 'Launch it' : 'Start one'}</span>
          </button>
        ) : (
          active.map((a) => (
            <div className="panel init-panel" key={a.id}>
              <InitiativeProgress session={s} a={a} />
            </div>
          ))
        )}
      </section>
      </div>
      {trouble ? null : board}

      <div className="home-rest">
      <section className="price-block">
        <div className="price-pair">
        <div>
          <div className="small muted">{s.state.config.ticker} share price</div>
          <div className="price" data-testid="share-price">
            {dollars(s.state.street.price)}
          </div>
          {last ? (
            <><div className={`change ${heldReturn(last) >= 0 ? 'gain' : 'loss'}`}>{pctDelta(heldReturn(last))} last qtr</div>{last.spinValue ? <div className="small muted">with the {dollars(last.spinValue)} a share you spun off</div> : null}</>
          ) : (
            <div className="change muted">Opening price</div>
          )}
        </div>
        <MarketCap session={s} block />
        </div>
        <PriceChart session={s} ticker={s.state.config.ticker} />
      </section>

      <section className="stats" aria-label="The Street's view">
        <div>
          <div className="stat-label">EPS expected</div>
          <div className="stat-value" data-testid="street-eps">
            {dollars(setup.consensus)}
          </div>
        </div>
        <div>
          <div className="stat-label">Your year guide</div>
          <div className="stat-value" data-testid="your-guide">
            {dollars(guideNow(s).eps)}
          </div>
        </div>
        <div>
          <div className="stat-label">Price target</div>
          <div className="stat-value" data-testid="briefing-target">
            {s.analysts ? wholeDollars(averageTarget(s.analysts)) : '—'}
          </div>
        </div>
      </section>

      {s.day.now ? (
        <section className="decisions" aria-label="Investor Day targets">
          <div className="section-head">
            <h2>Three-year targets</h2>
            <div className="small muted">From Investor Day</div>
          </div>
          <DayTrack session={s} brief />
          {canReset(s) ? (
          <button className={s.dayPicks.length ? 'card-link done' : 'quiet-link day-reset'} onClick={on.onOpenDay} data-testid="day-reset">
            {s.dayPicks.length ? `Resetting your targets: ${pickLabel(s.dayPicks)}` : 'You can reset these targets once, at a cost in credibility.'} {s.dayPicks.length ? '' : <span className="link">Review</span>}
          </button>
        ) : null}
        </section>
      ) : null}

      {isPlanQuarter(s.quarter) && !needs.length ? (
        <button className="quiet-link" onClick={on.onOpenPlan} data-testid="plan-quiet">
          {samePlan(s.plan, s.planDefault) ? 'The CHRO’s people plan runs this year unless you change it.' : `Your people plan: ${planSummary(s.plan, s.planDefault)}.`} <span className="link">Review</span>
        </button>
      ) : null}

      {s.career ? (
        <button className="quiet-link" onClick={() => onOpenCareer('you')} data-testid="career-link">
          {contractLine(s)} <span className="link">You and your career</span>
        </button>
      ) : null}

      </div>
      <div className="home-more">
      <div className="decisions folds">
        <Fold title="Your people" note="Morale, out of 100" value={Math.round(s.workforce.morale)} tone={s.workforce.morale < 50 ? 'loss' : ''} testid="people-fold">
      <section className="stats people-stats" aria-label="Your people" data-testid="people-stats">
        <div>
          <div className="stat-label">Morale</div>
          <div className={`stat-value${s.workforce.morale < 50 ? ' loss' : ''}`} data-testid="briefing-morale">
            {Math.round(s.workforce.morale)}
          </div>
        </div>
        <div>
          <div className="stat-label">Attrition</div>
          <div className="stat-value">{Math.round(100 * (s.people.at(-1)?.attrition ?? s.workforce.attrition))}%</div>
        </div>
        <div>
          <div className="stat-label">Talent</div>
          <div className="stat-value">{Math.round(100 * s.workforce.quality)}</div>
        </div>
      </section>
      <section className="decisions talent-block" aria-label="Talent">
        <TalentNote session={s} bare />
      </section>
        </Fold>
        <Exposed session={s} />
        <Fold title="Your markets" testid="markets-fold">
          <MarketTable session={s} onOpen={on.onOpenMarkets} />
        </Fold>
      </div>
      </div>
      </div>

      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onClose} data-testid="close-quarter">
          {decided === s.cards.length ? `Report ${quarterShort(s.quarter)} results` : `Report ${quarterShort(s.quarter)} results, execs decide the rest`}
        </button>
      </div>
    </>
  );
}
