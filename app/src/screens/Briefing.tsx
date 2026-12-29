import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { emptySeats, lengthOf, isPlanQuarter, planCalls, resolveCards, streetSetup } from '../../../game/session';
import { planSummary, samePlan } from '../../../game/workforce';
import { cardView, categoryOf, choiceSummary, isCore } from '../../../game/cards';
import { CATEGORY_LABEL } from '../../../game/events';
import { bandwidth, initiativeTitle, initiativeDef, programOf, running, withOrders } from '../../../game/initiatives';
import { castOf, storyOf } from '../../../game/origins';
import { cameAlong, contractLine } from './Career';
import { InitiativeProgress } from './Strategy';
import { NEWS_LINES, briefingNews, type NewsLine } from '../../../game/news';
import { dollars, midSentence, money, pct, pctDelta, quarterLabel, quarterShort } from '../../../game/format';
import { averageTarget } from '../../../game/analysts';
import { guideNow, type YearPick } from '../../../game/yearguide';
import { BoardStrip } from '../components/BoardBits';
import { YearLink } from './Year';
import { buStats, isReviewQuarter, postureSummary, posturesOf, samePostures } from '../../../game/bu';
import { rivalSpec } from '../../../game/rivals';
import { heldUnits } from '../../../engine/portfolio';
import { PriceChart } from '../components/PriceChart';
import { Icon } from '../components/bits';
import { oddsText } from '../components/Ventures';
import { DealLink } from '../components/DealLink';
import { isVenture, readyVenture } from '../../../game/ventures';
import { ROLE_INFO, candidates, type Role } from '../../../game/execs';
import { MarketLink, MarketTable } from './Markets';
import { TalentNote } from '../components/Talent';
import { CapitalLink } from '../components/Capital';
import type { CapitalCheck } from '../../../game/allocation';
import { LaunchLink } from '../components/LaunchLink';
import { DayTrack } from '../components/DayTrack';
import { canReset, dayOpen, pickLabel } from '../../../game/investorday';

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

export function Briefing({
  session,
  onOpenCard,
  onOpenStrategy,
  onOpenPlan,
  onOpenUnits,
  onOpenDay,
  onOpenDeal,
  onOpenLaunch,
  onOpenCapital,
  onOpenMarkets,
  onHire,
  onOpenCareer,
  onCheck,
  onOpenYear,
  onGuide,
  onClose,
}: {
  session: Session;
  onOpenCard: (id: string) => void;
  onOpenStrategy: () => void;
  onOpenPlan: () => void;
  onOpenUnits: () => void;
  onOpenDay: () => void;
  onOpenDeal: () => void;
  onOpenLaunch: () => void;
  onOpenCapital: () => void;
  onOpenMarkets: () => void;
  onHire: (role: Role) => void;
  onOpenCareer: () => void;
  onCheck: (c: CapitalCheck) => void;
  onOpenYear: () => void;
  onGuide: (p: YearPick) => void;
  onClose: () => void;
}) {
  const s = session;
  const last = s.records[s.records.length - 1];
  const setup = useMemo(() => streetSetup(s.state, resolveCards(s).decisions), [s]);
  const needs = planCalls(s);
  const news = useMemo(() => briefingNews(s), [s]);
  const [more, setMore] = useState(false);
  const decided = s.cards.filter((c) => c.choice !== null).length;
  const list = withOrders(s);
  const active = running(list);
  const trial = active.find((a) => isVenture(a.defId) && programOf(a).milestones.some((m) => m.gate && a.start + m.at === s.quarter));
  const o = s.orders;
  const names = s.rivals.map((r) => rivalSpec(r.id).short);
  const ordered = o.start.length + o.scale.length + o.kill.length;
  const orderText = [
    ...o.start.map((x) => `Start ${midSentence(initiativeDef(x.defId).name)}`),
    ...o.scale.map((id) => `Scale up ${midSentence(initiativeTitle(list.find((a) => a.id === id)!))}`),
    ...o.kill.map((id) => `Kill ${midSentence(initiativeTitle(list.find((a) => a.id === id)!))}`),
  ].join('; ');

  return (
    <>
      <header className="topbar">
        <div className="name">{s.state.config.name}</div>
        <div className="when" data-testid="quarter-label">
          {quarterLabel(s.quarter)}
        </div>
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

      {s.career && s.board ? <BoardStrip session={s} onOpen={onOpenCareer} /> : null}

      <section className="decisions">
        <div className="section-head">
          <h2>Your decisions</h2>
          <div className="small muted">The rest go to your execs</div>
        </div>
        {emptySeats(s).map((r) => {
          const hire = s.teamOrders.hire[r];
          const name = hire ? candidates(s, r).find((c) => c.id === hire)?.name : undefined;
          return (
            <button className={`card-link${name ? ' done' : ''}`} key={r} onClick={() => onHire(r)} data-testid="hire-card">
              <div>
                <div className="t">
                  <span className="tag-cat people">Empty seat</span>
                  Hire a {ROLE_INFO[r].title}
                </div>
                <div className="s">{name ? `${name} joins next quarter` : 'Leave it, and the CHRO picks someone'}</div>
              </div>
              {name ? Icon.check : Icon.chevron}
            </button>
          );
        })}
        {dayOpen(s) ? (
          <button className={`card-link${s.dayPicks.length ? ' done' : ''}`} onClick={onOpenDay} data-testid="day-card">
            <div>
              <div className="t">
                <span className="tag-cat strategy">Investor Day</span>
                Set your three-year targets
              </div>
              <div className="s">{s.dayPicks.length ? pickLabel(s.dayPicks) : 'Leave it, and the CFO gives the Street one safe target'}</div>
            </div>
            {s.dayPicks.length ? Icon.check : Icon.chevron}
          </button>
        ) : null}
        <YearLink session={s} onOpen={onOpenYear} onGuide={onGuide} />
        <LaunchLink session={s} onOpen={onOpenLaunch} />
        <DealLink session={s} onOpen={onOpenDeal} />
        {isReviewQuarter(s.quarter) ? (
          <button className={`card-link${samePostures(s.postures, posturesOf(s.book)) ? '' : ' done'}`} onClick={onOpenUnits} data-testid="units-card">
            <div>
              <div className="t">
                <span className="tag-cat strategy">Unit review</span>
                {s.quarter === 0 ? 'Set a direction for each unit' : 'Invest, maintain, harvest, fix or exit'}
              </div>
              <div className="s">{postureSummary(s.postures, heldUnits(s.state).map((u) => u.id))}</div>
            </div>
            {samePostures(s.postures, posturesOf(s.book)) ? Icon.chevron : Icon.check}
          </button>
        ) : null}
        <MarketLink session={s} onOpen={onOpenMarkets} />
        <CapitalLink session={s} onOpen={onOpenCapital} onCheck={onCheck} />
        {needs.length ? (
          <button className={`card-link${s.plan !== s.planDefault ? ' done' : ''}`} onClick={onOpenPlan} data-testid="plan-card">
            <div>
              <div className="t">
                <span className="tag-cat people">People plan</span>
                {needs[0]}
              </div>
              <div className="s">{samePlan(s.plan, s.planDefault) ? `The CHRO’s plan: ${midSentence(planSummary(s.plan))}` : `Your plan: ${planSummary(s.plan, s.planDefault)}`}</div>
            </div>
            {s.plan !== s.planDefault ? Icon.check : Icon.chevron}
          </button>
        ) : null}
        <button className={`card-link strategy-link${ordered ? ' done' : ''}`} onClick={onOpenStrategy} data-testid="strategy-card">
          <div>
            <div className="t">
              <span className="tag-cat strategy">Strategy</span>
              Start, scale or kill an initiative
            </div>
            <div className="s">{ordered ? orderText : trial ? `${initiativeDef(trial.defId).name} faces its trial this quarter: ${oddsText(s, trial)} odds it works` : `${active.length} of ${bandwidth(s)} management slots in use`}</div>
          </div>
          {ordered ? Icon.check : Icon.chevron}
        </button>
        {s.cards.map((c) => {
          const v = cardView(s, c);
          const done = c.choice !== null;
          return (
            <button key={c.id} className={`card-link${done ? ' done' : ''}`} onClick={() => onOpenCard(c.id)} data-testid="decision-card">
              <div>
                <div className="t">
                  {c.cause ? <span className="tag-back">Comes back</span> : null}
                  {!c.cause && !isCore(c.kind) ? <span className="tag-cat">{CATEGORY_LABEL[categoryOf(c.kind)!]}</span> : null}
                  {v.title}
                </div>
                <div className="s">{done ? choiceSummary(s, c) : c.cause ? `From ${quarterLabel(c.cause.quarter)}: ${c.cause.choice}` : v.subtitle}</div>
              </div>
              {done ? Icon.check : Icon.chevron}
            </button>
          );
        })}
      </section>

      <section className="price-block">
        <div className="small muted">{s.state.config.ticker} share price</div>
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
        <PriceChart session={s} ticker={s.state.config.ticker} />
      </section>

      <section className="stats" aria-label="The Street's view">
        <div>
          <div className="stat-label">Street EPS</div>
          <div className="stat-value" data-testid="street-eps">
            {dollars(setup.consensus)}
          </div>
        </div>
        <div>
          <div className="stat-label">Year guide</div>
          <div className="stat-value" data-testid="your-guide">
            {dollars(guideNow(s).eps)}
          </div>
        </div>
        <div>
          <div className="stat-label">Avg target</div>
          <div className="stat-value" data-testid="briefing-target">
            {s.analysts ? `$${Math.round(averageTarget(s.analysts))}` : '—'}
          </div>
        </div>
      </section>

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

      <MarketTable session={s} onOpen={onOpenMarkets} />

      <section className="decisions" aria-label="Strategic initiatives">
        <div className="section-head">
          <h2>Initiatives</h2>
          <div className="small muted">
            {active.length} of {bandwidth(s)} slots
          </div>
        </div>
        {active.length === 0 ? (
          <div className="init-empty small muted">{readyVenture(s) ? 'No initiatives running, and a new business is ready to launch.' : 'No initiatives running. You are only reacting. Open Strategy to steer.'}</div>
        ) : (
          active.map((a) => (
            <div className="panel init-panel" key={a.id}>
              <InitiativeProgress session={s} a={a} />
            </div>
          ))
        )}
      </section>

      {s.day.now ? (
        <section className="decisions" aria-label="Investor Day targets">
          <div className="section-head">
            <h2>Three-year targets</h2>
            <div className="small muted">From Investor Day</div>
          </div>
          <DayTrack session={s} brief />
          {canReset(s) ? (
          <button className={s.dayPicks.length ? 'card-link done' : 'quiet-link day-reset'} onClick={onOpenDay} data-testid="day-reset">
            {s.dayPicks.length ? `Resetting your targets: ${pickLabel(s.dayPicks)}` : 'You can reset these targets once, at a cost in credibility.'} {s.dayPicks.length ? '' : <span className="link">Review</span>}
          </button>
        ) : null}
        </section>
      ) : null}

      {isPlanQuarter(s.quarter) && !needs.length ? (
        <button className="quiet-link" onClick={onOpenPlan} data-testid="plan-quiet">
          {samePlan(s.plan, s.planDefault) ? 'The CHRO’s people plan runs this year unless you change it.' : `Your people plan: ${planSummary(s.plan, s.planDefault)}.`} <span className="link">Review</span>
        </button>
      ) : null}

      {s.career ? (
        <button className="quiet-link" onClick={onOpenCareer} data-testid="career-link">
          {contractLine(s)} <span className="link">Your career</span>
        </button>
      ) : null}

      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onClose} data-testid="close-quarter">
          {decided === s.cards.length ? `Report ${quarterShort(s.quarter)} results` : `Report ${quarterShort(s.quarter)} results, execs decide the rest`}
        </button>
      </div>
    </>
  );
}
