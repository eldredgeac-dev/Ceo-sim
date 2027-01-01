import { useMemo } from 'react';
import { emptySeats, planCalls, type Session } from '../../../game/session';
import { cardDecider, decisionsNow, hirePick, strategyPick, type Listed } from '../../../game/priorities';
import { cardView, categoryOf, choiceSummary, isCore } from '../../../game/cards';
import { CATEGORY_LABEL } from '../../../game/events';
import { bandwidth, initiativeDef, initiativeTitle, programOf, running, withOrders } from '../../../game/initiatives';
import { dollars, midSentence, quarterLabel } from '../../../game/format';
import { postureSummary, posturesOf, samePostures } from '../../../game/bu';
import { heldUnits } from '../../../engine/portfolio';
import { ROLE_INFO, candidates, type Role } from '../../../game/execs';
import { isVenture } from '../../../game/ventures';
import { pickLabel } from '../../../game/investorday';
import { planSummary, samePlan } from '../../../game/workforce';
import { guideNow, type YearPick } from '../../../game/yearguide';
import { cashGap, type CapitalCheck } from '../../../game/allocation';
import { YearLink } from '../screens/Year';
import { MarketLink } from '../screens/Markets';
import { CapitalLink, cashHead, changed } from './Capital';
import { DealLink } from './DealLink';
import { LaunchLink } from './LaunchLink';
import { oddsText } from './Ventures';
import { Icon } from './bits';

export interface Openers {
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
  onCheck: (c: CapitalCheck) => void;
  onOpenYear: () => void;
  onGuide: (p: YearPick) => void;
}

function Item({ tag, tone = '', title, sub, done, onOpen, testid, extra }: { tag?: string; tone?: string; title: string; sub: string; done: boolean; onOpen: () => void; testid: string; extra?: string }) {
  return (
    <button className={`card-link${extra ?? ''}${done ? ' done' : ''}`} onClick={onOpen} data-testid={testid}>
      <div>
        <div className="t">
          {tag ? <span className={tone === 'back' ? 'tag-back' : `tag-cat ${tone}`}>{tag}</span> : null}
          {title}
        </div>
        <div className="s">{sub}</div>
      </div>
      {done ? Icon.check : Icon.chevron}
    </button>
  );
}

/** One decision. `team`: left to your team unless you step in, so it shows their pick. */
function One({ s, x, team, on }: { s: Session; x: Listed; team: boolean; on: Openers }) {
  const first = s.quarter % 4 === 0;
  switch (x.kind) {
    case 'hire': {
      const role = x.role!;
      const id = s.teamOrders.hire[role];
      const name = id ? candidates(s, role).find((c) => c.id === id)?.name : undefined;
      const pick = team && !name ? hirePick(s, role) : null;
      return <Item tag="Empty seat" tone="people" title={`Hire a ${ROLE_INFO[role].title}`} sub={name ? `${name} joins next quarter` : pick ? `${pick.who}’s pick: ${pick.what}` : 'Leave it, and the CHRO picks someone'} done={!!name} onOpen={() => on.onHire(role)} testid="hire-card" />;
    }
    case 'day':
      return <Item tag="Investor Day" tone="strategy" title="Set your three-year targets" sub={s.dayPicks.length ? pickLabel(s.dayPicks) : 'Leave it, and the CFO gives the Street one safe target'} done={!!s.dayPicks.length} onOpen={on.onOpenDay} testid="day-card" />;
    case 'year': {
      const link = <YearLink session={s} onOpen={on.onOpenYear} onGuide={on.onGuide} />;
      if (first || !team) return link;
      const g = guideNow(s);
      return (
        <details className="team-fold" data-testid="guide-fold">
          <summary>
            <span>
              Guidance to the Street
              <small>{{ keep: 'Keep', raise: 'Raise to', cut: 'Cut to' }[g.pick as 'keep'] ?? 'Guide'} {dollars(g.eps)} for the year</small>
            </span>
            {Icon.chevron}
          </summary>
          {link}
        </details>
      );
    }
    case 'launch':
      return <LaunchLink session={s} onOpen={on.onOpenLaunch} />;
    case 'deal':
      return <DealLink session={s} onOpen={on.onOpenDeal} />;
    case 'units': {
      const same = samePostures(s.postures, posturesOf(s.book));
      return <Item tag="Unit review" tone="strategy" title={s.quarter === 0 ? 'Set a direction for each unit' : 'Invest, maintain, harvest, fix or exit'} sub={postureSummary(s.postures, heldUnits(s.state).map((u) => u.id))} done={!same} onOpen={on.onOpenUnits} testid="units-card" />;
    }
    case 'markets':
      return <MarketLink session={s} onOpen={on.onOpenMarkets} />;
    case 'capital': {
      const link = <CapitalLink session={s} onOpen={on.onOpenCapital} onCheck={on.onCheck} />;
      if (first || !team) return link;
      const own = changed(s.capitalCheck);
      return (
        <details className="team-fold" data-testid="capital-fold">
          <summary>
            <span>
              Buybacks and debt
              <small>{own ? 'You changed the plan this quarter' : s.capitalCheck.kept ? 'You kept the year’s plan' : `${cashHead(cashGap(s))}. The CFO follows it.`}</small>
            </span>
            {Icon.chevron}
          </summary>
          {link}
        </details>
      );
    }
    case 'plan': {
      const own = s.plan !== s.planDefault;
      return <Item tag="People plan" tone="people" title={planCalls(s)[0] ?? 'The CHRO runs it'} sub={samePlan(s.plan, s.planDefault) ? `The CHRO’s plan: ${midSentence(planSummary(s.plan))}` : `Your plan: ${planSummary(s.plan, s.planDefault)}`} done={own} onOpen={on.onOpenPlan} testid="plan-card" />;
    }
    case 'strategy': {
      const list = withOrders(s);
      const active = running(list);
      const trial = active.find((a) => isVenture(a.defId) && programOf(a).milestones.some((m) => m.gate && a.start + m.at === s.quarter));
      const o = s.orders;
      const named = (id: string) => midSentence(initiativeTitle(list.find((a) => a.id === id)!));
      const ordered = [...o.start.map((i) => `Start ${midSentence(initiativeDef(i.defId).name)}`), ...o.scale.map((id) => `Scale up ${named(id)}`), ...o.kill.map((id) => `Kill ${named(id)}`)];
      const pick = ordered.length || trial ? null : strategyPick(s);
      const slots = `${active.length} of ${bandwidth(s)} slots in use`;
      return (
        <Item
          tag="Strategy"
          tone="strategy"
          title={active.length ? 'Start, scale or kill an initiative' : 'Start an initiative'}
          sub={ordered.length ? ordered.join('; ') : trial ? `${initiativeDef(trial.defId).name} faces its trial this quarter: ${oddsText(s, trial)} odds it works` : team ? `${pick!.who}’s pick: ${midSentence(pick!.what)}` : slots}
          done={!!ordered.length}
          onOpen={on.onOpenStrategy}
          testid="strategy-card"
        />
      );
    }
    case 'card': {
      const c = s.cards.find((y) => y.id === x.cardId)!;
      const v = cardView(s, c);
      const done = c.choice !== null;
      const pick = team && !done ? cardDecider(s, c) : null;
      const tag = c.camp ? (c.camp.side === 'bid' ? 'Takeover' : 'Activist') : c.cause ? 'Comes back' : isCore(c.kind) ? undefined : CATEGORY_LABEL[categoryOf(c.kind)!];
      return <Item tag={tag} tone={c.cause || c.camp ? 'back' : ''} title={v.title} sub={done ? choiceSummary(s, c) : pick ? `${pick} decides unless you do` : c.cause ? `From ${quarterLabel(c.cause.quarter)}: ${c.cause.choice}` : v.subtitle} done={done} onOpen={() => on.onOpenCard(c.id)} testid="decision-card" />;
    }
  }
}

/** This quarter's decisions: the few that matter most, then the ones your team can handle, with what they'll do filled in. */
const SHORT: Partial<Record<Listed['kind'], string>> = { hire: 'an empty seat', day: 'Investor Day', year: 'guidance', launch: 'a launch', deal: 'a deal', units: 'unit directions', markets: 'market bets', capital: 'cash', plan: 'the people plan', strategy: 'programs', card: 'a decision' };

/** The quarter whose team list you opened: it stays open while you go in and out of its decisions. */
let opened: object | null = null;

/** `open`: everything in view, as on the Decisions tab. The briefing keeps what the team can handle behind one tap. */
export function DecisionList({ session: s, on, open = false }: { session: Session; on: Openers; open?: boolean }) {
  const { first, rest } = useMemo(() => decisionsNow(s), [s, emptySeats(s).length]);
  return (
    <>
      <section className="decisions first-calls" data-testid="first-decisions">
        <div className="section-head">
          <h2>{first.length === 1 ? 'What needs you' : `The ${first.length} that matter most`}</h2>
        </div>
        {first.map((x) => (
          <One key={x.key} s={s} x={x} team={false} on={on} />
        ))}
      </section>
      {rest.length ? (
        <section className="decisions team-calls" data-testid="team-decisions">
          <details className="fold team-rest" open={open || opened === s.records} onToggle={(e) => (open || e.target !== e.currentTarget ? undefined : (opened = e.currentTarget.open ? s.records : null))} data-testid="team-fold">
            <summary>
              <span className="fold-title">
                Your team can handle {rest.length} more
                <small>{rest.map((x) => SHORT[x.kind]!).filter((x, i, all) => all.indexOf(x) === i).join(', ').replace(/^./, (c) => c.toUpperCase())}</small>
              </span>
              {Icon.chevron}
            </summary>
            <div className="team-list">
              {rest.map((x) => (
                <One key={x.key} s={s} x={x} team on={on} />
              ))}
            </div>
          </details>
        </section>
      ) : null}
    </>
  );
}
