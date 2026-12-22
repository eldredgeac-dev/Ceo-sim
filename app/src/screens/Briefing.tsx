import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, currentNotes, isPlanQuarter, resolveCards, streetSetup } from '../../../game/session';
import { planSummary, samePlan } from '../../../game/workforce';
import { cardView, categoryOf, choiceSummary, isCore, openingBrief } from '../../../game/cards';
import { CATEGORY_LABEL } from '../../../game/events';
import { bandwidth, initiativeTitle, initiativeDef, running, withOrders } from '../../../game/initiatives';
import { InitiativeProgress } from './Strategy';
import { headlines } from '../../../game/news';
import { dollars, grade, pctDelta, quarterLabel, quarterShort } from '../../../game/format';
import { credScore } from '../../../game/explain';
import { isReviewQuarter, postureSummary, posturesOf, samePostures } from '../../../game/bu';
import { PriceChart } from '../components/PriceChart';
import { Icon } from '../components/bits';
import { ROLES, ROLE_INFO, UNHAPPY, clashes, firstName } from '../../../game/execs';

export function Briefing({
  session,
  onOpenCard,
  onOpenStrategy,
  onOpenPlan,
  onOpenUnits,
  onClose,
}: {
  session: Session;
  onOpenCard: (id: string) => void;
  onOpenStrategy: () => void;
  onOpenPlan: () => void;
  onOpenUnits: () => void;
  onClose: () => void;
}) {
  const s = session;
  const last = s.records[s.records.length - 1];
  const setup = useMemo(() => streetSetup(s.state, resolveCards(s).decisions), [s]);
  const news = useMemo(() => headlines(s), [s]);
  const notes = currentNotes(s);
  const opening = openingBrief(s);
  const decided = s.cards.filter((c) => c.choice !== null).length;
  const list = withOrders(s);
  // What the initiatives did last quarter: milestones, failures, completions.
  const progressNews = s.initiatives.flatMap((a) =>
    a.log.filter((e) => e.quarter === s.quarter - 1 && !/^(Started|Scaled up)/.test(e.text)).map((e) => ({ a, e })),
  );
  const active = running(list);
  // The team: departures announced this quarter, hires who joined, empty seats, unhappy execs, clashes.
  const teamNews = [
    ...s.team.news.filter((n) => n.quarter === s.quarter && n.kind === 'poached').map((n) => ({ tone: 'bad', text: `${n.text}. An acting ${ROLE_INFO[n.role].title} covers until you hire.` })),
    ...ROLES.map((r) => s.team.seats[r])
      .filter((e) => !e.interim && e.since === s.quarter && s.quarter > 0)
      .map((e) => ({ tone: 'good', text: `${e.name} joined as ${ROLE_INFO[e.role].title}.` })),
    ...ROLES.map((r) => s.team.seats[r])
      .filter((e) => e.interim && !s.teamOrders.hire[e.role] && !s.team.news.some((n) => n.quarter === s.quarter && n.role === e.role))
      .map((e) => ({ tone: 'bad', text: `No ${ROLE_INFO[e.role].title}: the seat is empty. Hire on the Team tab.` })),
    ...ROLES.map((r) => s.team.seats[r])
      .filter((e) => !e.interim && e.loyalty < UNHAPPY && e.ratings.competence >= 60)
      .map((e) => ({ tone: 'neutral', text: `${e.name} is unhappy. Rivals may call.` })),
    ...clashes(s.team, s.quarter).map((c) => ({ tone: 'neutral', text: `${firstName(c.a)} and ${firstName(c.b)} are clashing. It costs morale until you settle it.` })),
  ];
  const o = s.orders;
  const ordered = o.start.length + o.scale.length + o.kill.length;
  const orderText = [
    ...o.start.map((x) => `Start ${initiativeDef(x.defId).name.toLowerCase()}`),
    ...o.scale.map((id) => `Scale up ${initiativeTitle(list.find((a) => a.id === id)!).toLowerCase()}`),
    ...o.kill.map((id) => `Kill ${initiativeTitle(list.find((a) => a.id === id)!).toLowerCase()}`),
  ].join('; ');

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
        {opening ? (
          <div className="news-row back neutral" data-testid="opening-brief">
            <div className="news-tag">Opening</div>
            <div className="news-text">{opening}</div>
          </div>
        ) : null}
        {progressNews.map(({ a, e }) => (
          <div className={`news-row back ${e.tone}`} key={`${a.id}-${e.text}`} data-testid="strategy-news">
            <div className="news-tag">Strategy</div>
            <div>
              <div className="news-text">
                {initiativeTitle(a)}: {e.text}
              </div>
            </div>
          </div>
        ))}
        {teamNews.map((t) => (
          <div className={`news-row back ${t.tone}`} key={t.text} data-testid="team-news">
            <div className="news-tag">Team</div>
            <div className="news-text">{t.text}</div>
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
          <div className="stat-value" data-testid="your-guide">
            {dollars(setup.guidance)}
          </div>
        </div>
        <div>
          <div className="stat-label">Credibility</div>
          <div className="stat-value" data-testid="briefing-cred">
            {credScore(s.state.street.credibility)} <span className="small muted">{grade(s.state.street.credibility)}</span>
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
          <div className="stat-value">{Math.round(100 * (s.people.at(-1)?.attrition ?? 0.12))}%</div>
        </div>
        <div>
          <div className="stat-label">People</div>
          <div className="stat-value">{(Object.values(s.workforce.divisions).reduce((a, d) => a + d.headcount, 0) / 1000).toFixed(1)}k</div>
        </div>
      </section>

      <section className="decisions" aria-label="Strategic initiatives">
        <div className="section-head">
          <h2>Initiatives</h2>
          <div className="small muted">
            {active.length} of {bandwidth(s)} slots
          </div>
        </div>
        {active.length === 0 ? (
          <div className="init-empty small muted">No initiatives running. You are only reacting. Open the strategy slot to steer.</div>
        ) : (
          active.map((a) => (
            <div className="panel init-panel" key={a.id}>
              <InitiativeProgress session={s} a={a} />
            </div>
          ))
        )}
      </section>

      <section className="decisions">
        <div className="section-head">
          <h2>This quarter’s decisions</h2>
          <div className="small muted">The rest go to your execs</div>
        </div>
        {isReviewQuarter(s.quarter) ? (
          <button className={`card-link${samePostures(s.postures, posturesOf(s.book)) ? '' : ' done'}`} onClick={onOpenUnits} data-testid="units-card">
            <div>
              <div className="t">
                <span className="tag-cat strategy">Unit review</span>
                Invest, maintain, harvest, fix or exit
              </div>
              <div className="s">{postureSummary(s.postures)}</div>
            </div>
            {samePostures(s.postures, posturesOf(s.book)) ? Icon.chevron : Icon.check}
          </button>
        ) : null}
        {isPlanQuarter(s.quarter) ? (
          <button className={`card-link${s.plan !== s.planDefault ? ' done' : ''}`} onClick={onOpenPlan} data-testid="plan-card">
            <div>
              <div className="t">
                <span className="tag-cat people">Annual plan</span>
                Headcount, pay and equity
              </div>
              <div className="s">{samePlan(s.plan, s.planDefault) ? `The CHRO’s plan: ${planSummary(s.plan).toLowerCase()}` : `Your plan: ${planSummary(s.plan, s.planDefault)}`}</div>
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
            <div className="s">{ordered ? orderText : `${active.length} of ${bandwidth(s)} management slots in use`}</div>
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
      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onClose} data-testid="close-quarter">
          {decided === s.cards.length ? `Report ${quarterShort(s.quarter)} results` : `Report ${quarterShort(s.quarter)} results, execs decide the rest`}
        </button>
      </div>
    </>
  );
}
