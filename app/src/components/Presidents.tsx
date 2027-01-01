import type { Session } from '../../../game/session';
import { industryOf } from '../../../game/industries';
import type { Posture } from '../../../game/bu';
import { useMemo, useState } from 'react';
import { RETENTION_YEARS, ROLES, ROLE_INFO, SEVERANCE_YEARS, payOf, rangeText, shownOvr, shownSkill, movedTo, type TeamOrders } from '../../../game/execs';
import { money, quarterLabel, salary } from '../../../game/format';
import { biasFlag } from '../../../game/forecasts';
import { crewMorale } from '../../../game/leaders';
import { isHeld } from '../../../game/raids';
import { unitOutlook, unitRecord } from '../../../game/unitplan';
import { SKILL_KEYS, blocked, cameUp } from '../../../game/skills';
import { Candor, CoachButton, Flag, LeaderCard, LeaderHead, coachingNow, Skills, TraitChips, range } from './Leaders';
import { idFor, without, type Job } from '../../../game/moves';
import { Fit, type StartMove } from '../screens/Move';
import { STYLE, SETTLING, crossedTo, crossers, styleFit, employer, hiredPresident, liftOf, presidentMarket, promotedTo, signingFee, type President } from '../../../game/presidents';
import { isReviewQuarter, postureDef } from '../../../game/bu';
import { leaderFit, strategyNow } from '../../../game/strategy';
import { FitTag } from './MainStrategy';
import { ExecAvatar, Icon } from './bits';

const firstName = (p: President) => p.name.split(' ')[0]!;
const skillText = (s: Pick<Session, 'quarter'>, p: President) => range(shownOvr(s, p));
const nameOf = (s: Session, unitId: string) => s.state.config.units.find((u) => u.id === unitId)!.short;
const postureOf = (s: Session, unitId: string): Posture => s.postures[unitId] ?? s.book[unitId]!.posture;
const a = (style: string) => (/^[aeiou]/i.test(style) ? 'an' : 'a');

/** One line on a unit: who runs it, and whether its posture suits them. */
export function RunBy({ session, unitId, posture }: { session: Session; unitId: string; posture: Posture }) {
  const p = session.team.presidents?.[unitId];
  if (!p) return null;
  const suits = STYLE[p.style].suits.includes(posture);
  const label = STYLE[p.style].label.toLowerCase();
  const draft = isReviewQuarter(session.quarter) ? session.drafts?.[unitId]?.posture : undefined;
  const flag = draft === 'invest' ? biasFlag(p, { growth: true }) : null;
  return (
    <p className="small run-by" data-testid="run-by">
      <ExecAvatar e={p} size={24} />
      <span>
        Run by <strong>{p.name}</strong>, {a(label)} {label}, OVR {skillText(session, p)}. {suits ? <span className="gain">{postureDef(posture).label} suits {firstName(p)}.</span> : <span className="muted">Best on {STYLE[p.style].best}.</span>}
        {draft ? <> {firstName(p)}’s draft: <strong>{postureDef(draft).label}</strong>.{flag ? <span className="bias-inline"> {flag.text}</span> : null}</> : null}
      </span>
    </p>
  );
}

/** Why some top seats are closed to them. */
function whyBlocked(p: President): string {
  const shut = ROLES.filter((r) => blocked(p, r));
  if (!shut.length) return '';
  const names = shut.map((r) => ROLE_INFO[r].title);
  return `${firstName(p)} came up through ${cameUp(p.background)}. ${names.slice(0, -1).join(', ')}${names.length > 1 ? ' and ' : ''}${names.at(-1)} need${names.length > 1 ? '' : 's'} someone who built a career in ${names.length > 1 ? 'those fields' : 'that field'}.`;
}

/** What they expect their unit to sell, and how good their past forecasts were. */
function UnitCall({ s, p }: { s: Session; p: President }) {
  const f = useMemo(() => unitOutlook(s, p), [s, p]);
  const { n, hits } = unitRecord(s, p.id);
  const flag = biasFlag(p, { growth: true });
  if (!f) return null;
  return (
    <div className="small" data-testid="unit-forecast">
      <strong>Expects</strong> {money(f.lo)} to {money(f.hi)} of sales this quarter{n ? <span className="muted"> · {hits} of {n} forecasts in range</span> : null}
      {flag ? <div className="bias">{flag.text}</div> : null}
    </div>
  );
}

/** The group presidents on the Team tab. */
export function PresidentCards({ session, orders, onReplace, onOrders, onMove }: { session: Session; orders: TeamOrders; onReplace: (unitId: string) => void; onOrders: (o: TeamOrders) => void; onMove: StartMove }) {
  const s = session;
  const [promoting, setPromoting] = useState<string | null>(null);
  const move = (unitId: string, to: Job, on: boolean) => (on ? onOrders(without(orders, to)) : onMove(to, idFor({ unitId }, to)));
  const list = s.state.units.flatMap((u) => (!u.gone && s.team.presidents?.[u.id] ? [s.team.presidents[u.id]!] : []));
  if (!list.length) return null;
  return (
    <section className="presidents" aria-label="Group presidents">
      <h2>Your group presidents</h2>
      <p className="small muted">One runs each business: they draft its posture, forecast its sales and decide any of its cards you leave alone. Style says which posture gets the best out of them. OVR is how good they are at this job. Potential is the grade they could reach: A is 85 or better, B 75, C 65. Tap someone to open them.</p>
      {list.map((p) => {
        const hire = orders.gp?.[p.unitId] ? hiredPresident(s, p.unitId) : undefined;
        const posture = postureOf(s, p.unitId);
        const suits = STYLE[p.style].suits.includes(posture);
        const seat = promotedTo(s, p.unitId);
        const across = crossedTo(s, p.unitId);
        const next = hire ? hire.name : 'their deputy';
        const kept = !!orders.keep?.includes(p.unitId);
        return (
          <LeaderCard key={p.unitId} data-testid="president-card" data-unit={p.unitId} head={<LeaderHead s={s} e={p} flags={<><Flag on={coachingNow(s, orders).includes(p.id)}>Coaching</Flag><Flag on={p.loyalty < 45} tone="loss">Unhappy</Flag></>} sub={`${nameOf(s, p.unitId)}${p.since > 0 ? ` · since ${quarterLabel(p.since)}` : ' · inherited'}`} />} notes={<>
            {seat ? (
              <div className="small exec-note gain" data-testid="pending-promotion">
                {firstName(p)} becomes your {ROLE_INFO[seat].title} next quarter, and {next} takes over {nameOf(s, p.unitId)}.{s.team.seats[seat].interim || movedTo(s, seat) ? '' : ` ${s.team.seats[seat].name} leaves with ${salary(SEVERANCE_YEARS * payOf(s.team.seats[seat]))} severance.`}
              </div>
            ) : null}
            {across ? (
              <div className="small exec-note gain" data-testid="pending-promotion">
                {firstName(p)} moves across to run {nameOf(s, across)} next quarter, and {next} takes over {nameOf(s, p.unitId)}.
              </div>
            ) : null}
            {hire && !seat && !across ? (
              <div className="small exec-note gain" data-testid="pending-president">
                {hire.name} takes over next quarter. {firstName(p)} leaves with {salary(SEVERANCE_YEARS * p.pay)} severance.
              </div>
            ) : null}
            <FitTag session={s} read={leaderFit(strategyNow(s), p.traits, p.style)} quiet />
            </>}>
            <Skills s={s} e={p} />
            <TraitChips traits={p.traits} />
            <Candor s={s} e={p} />
            <div className="small">
              <strong>Style: {STYLE[p.style].label}.</strong> {STYLE[p.style].blurb} The unit is on {postureDef(posture).label}
              {suits ? <span className="gain">, which suits them.</span> : '.'}
            </div>
            <div className="small muted">
              {salary(p.pay)} a year · {nameOf(s, p.unitId)} morale {Math.round(Math.max(0, Math.min(100, s.workforce.morale + crewMorale(shownSkill(s, p, 'leadership').mid))))} · loyalty <span className={p.loyalty < 45 ? 'loss' : ''}>{Math.round(p.loyalty)}</span>
              {isHeld(s, p) ? ` · retention grant to ${quarterLabel(p.held!)}` : ''}
              {s.quarter - p.since < SETTLING ? ' · still settling in' : ''}
            </div>
            <UnitCall s={s} p={p} />
            {kept ? <div className="small exec-note gain">Retention grant: {salary(RETENTION_YEARS * p.pay)}, loyalty up 25, and rivals mostly leave them alone for two years.</div> : null}
            <div className="exec-actions">
              <button className="btn btn-outline small-btn" onClick={() => onReplace(p.unitId)} data-testid="replace-president">
                {hire ? 'Change' : 'Replace'}
              </button>
              <button className={`btn btn-outline small-btn${seat ? ' on' : ''}`} aria-expanded={promoting === p.unitId} onClick={() => setPromoting(promoting === p.unitId ? null : p.unitId)} data-testid="promote">
                Promote
              </button>
              <CoachButton s={s} e={p} orders={orders} onOrders={onOrders} />
              {isHeld(s, p) ? null : (
                <button className={`btn btn-outline small-btn${kept ? ' on' : ''}`} aria-pressed={kept} onClick={() => onOrders({ ...orders, keep: kept ? orders.keep!.filter((x) => x !== p.unitId) : [...(orders.keep ?? []), p.unitId] })} data-testid="retain-president">
                  {kept ? 'Cancel grant' : `Retain (${salary(RETENTION_YEARS * p.pay)})`}
                </button>
              )}
            </div>
            {promoting === p.unitId ? (
              <div data-testid="promote-seats">
                <div className="small muted">Which job? Next you pick who takes over {nameOf(s, p.unitId)}.</div>
                <div className="segmented seats" role="group" aria-label={`Promote ${p.name} to`}>
                  {ROLES.filter((r) => !blocked(p, r)).map((r) => {
                    return (
                      <button className="seg" key={r} aria-pressed={seat === r} onClick={() => move(p.unitId, { role: r }, seat === r)}>
                        {ROLE_INFO[r].title}
                        <span className="seg-sub">OVR {rangeText(shownOvr(s, p, r))}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="small muted" data-testid="why-blocked">{whyBlocked(p)}</div>
              </div>
            ) : null}
          </LeaderCard>
        );
      })}
    </section>
  );
}

/** Someone you know already. A deputy is still new to you. */
const yours = (p: President) => p.from === 'bench' || p.from === 'own';

/** Points to a tenth, with no sign or color on a zero. */
const tenth = (x: number) => Math.round(1000 * x) / 10;
const Pts = ({ t }: { t: number }) => (t ? <strong className={t > 0 ? 'gain' : 'loss'}>{`${t > 0 ? '+' : '−'}${Math.abs(t).toFixed(1)} pts`}</strong> : <strong>no change</strong>);

/** Who could run a unit: the deputy, an outsider, and sometimes the person who runs it at a rival. */
export function HirePresident({ session, unitId, onBack, onPick }: { session: Session; unitId: string; onBack: () => void; onPick: (id: string | null) => void }) {
  const s = session;
  const now = s.team.presidents![unitId]!;
  const picked = s.teamOrders.gp?.[unitId];
  const posture = postureOf(s, unitId);
  // What you can see: the middle of the range, for them and for whoever has the job.
  const shown = (p: President, at: number) => liftOf({ ...p, skills: Object.fromEntries(SKILL_KEYS.map((k) => [k, shownSkill({ quarter: at }, p, k).mid])) as President['skills'] }, posture);
  const base = shown(now, s.quarter);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the team" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Group president · {nameOf(s, unitId)}</div>
      </header>
      <div className="page">
        <h1>Who should run {nameOf(s, unitId)}?</h1>
        <p className="small muted" style={{ margin: 0 }}>
          {now.name} runs it now: {a(STYLE[now.style].label)} {STYLE[now.style].label.toLowerCase()}, OVR {skillText(s, now)}. Replacing {firstName(now)} costs {salary(SEVERANCE_YEARS * now.pay)} in severance, and a newcomer takes {SETTLING} quarters to settle in. Their commercial skill moves growth, their operations skill moves margin, and the right style adds to both.
        </p>
        {[...presidentMarket(s, unitId), ...crossers(s, unitId)].map((c) => {
          const on = picked === c.id;
          const x = shown(c, yours(c) ? s.quarter : c.since);
          const fee = signingFee(c);
          const [growth, margin] = [tenth(x.trend - base.trend), tenth(x.margin - base.margin)];
          return (
            <div className={`panel exec-card candidate${on ? ' picked' : ''}`} key={c.id} data-testid="president-candidate">
              <LeaderHead s={s} e={c} sub={employer(c.from, industryOf(unitId)?.name)} at={yours(c) ? s.quarter : c.since} />
              <Skills s={s} e={c} at={yours(c) ? s.quarter : c.since} />
              <TraitChips traits={c.traits} />
              <div className="small">
                <strong>Style: {STYLE[c.style].label}.</strong> {STYLE[c.style].blurb}
              </div>
              <Fit {...styleFit(c.style, posture)} />
              <div className="small" data-testid="president-gain">
                {growth || margin ? (
                  <>
                    Against {firstName(now)}, on {postureDef(posture).label}: growth a year <Pts t={growth} />, margin <Pts t={margin} />
                  </>
                ) : (
                  `Looks no better than ${firstName(now)} on ${postureDef(posture).label}.`
                )}
              </div>
              <div className="small muted">
                Asks {salary(c.pay)} a year{fee ? `, and ${salary(fee)} to sign. Their old employer won’t forget it.` : '.'}
              </div>
              <button className={`btn ${on ? 'btn-outline' : 'btn-primary'}`} onClick={() => onPick(on ? null : c.id)} data-testid="hire-president">
                {on ? 'Cancel this change' : `Give ${firstName(c)} the job`}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
