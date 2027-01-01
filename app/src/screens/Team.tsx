import { TipSwitch } from '../components/Tip';
import { grain } from '../../../game/size';
import { TrackRecord } from '../components/TrackRecord';
import { CASH_LINE } from '../../../game/treasury';
import { Fragment, useContext, useState } from 'react';
import type { Session } from '../../../game/session';
import {
  BASE_TEAM_COST,
  RETENTION_YEARS,
  ROLES,
  ROLE_INFO,
  SEVERANCE_YEARS,
  splitCost,
  PASSED_OVER,
  TRAITS,
  UNHAPPY,
  CLASH_STALE,
  clashes,
  peacemaker,
  execSigning,
  firstName,
  market,
  candidates,
  payOf,
  expecting,
  poachChance,
  teamCost,
  type Exec,
  type Role,
  type TeamOrders,
} from '../../../game/execs';
import { PAY_BASE } from '../../../game/presidents';
import { isHeld } from '../../../game/raids';
import { unitDef } from '../../../game/units';
import { Candor, CoachButton, Flag, LeaderCard, LeaderHead, coachingNow, Skills, TraitChips } from '../components/Leaders';
import { BenchCards, CoachingNote, YearInPeople } from '../components/Bench';
import { JOB, blocked, cameUp } from '../../../game/skills';
import { rivalSpec } from '../../../game/rivals';
import { PresidentCards } from '../components/Presidents';
import { QUARTER_METRIC, trackRecord } from '../../../game/forecasts';
import { money, pct, quarterLabel } from '../../../game/format';
import { leaderFit, strategyNow } from '../../../game/strategy';
import { FitTag } from '../components/MainStrategy';
import { Header, Icon, SavesContext } from '../components/bits';

/** The parts are rounded so they add up to the total shown. */
const payText = (e: Exec) => {
  const [all, cash] = [Math.round(payOf(e)), Math.round(e.salary)];
  return `${money(all)} a year (${money(cash)} cash, ${money(all - cash)} equity)`;
};
const fmtPay = (x: number) => `$${x.toFixed(1)}M`;

function Track({ s, e }: { s: Session; e: Exec }) {
  const t = trackRecord(s, e.id);
  if (!t.n) return <div className="small muted">No forecasts scored yet. Their first lands after this quarter.</div>;
  const m = QUARTER_METRIC[e.role];
  const miss = m.relative ? pct(t.error, 1) : m.metric === 'charges' ? money(t.error) : `${(100 * t.error).toFixed(1)} pts`;
  return (
    <div className="small" data-testid="track">
      <strong>{m.label} forecasts:</strong> {t.hits} of {t.n} in range, average miss {miss}
    </div>
  );
}

function ExecCard({
  s,
  e,
  orders,
  onOrders,
  onHire,
}: {
  s: Session;
  e: Exec;
  orders: TeamOrders;
  onOrders: (o: TeamOrders) => void;
  onHire: (role: Role) => void;
}) {
  const role = e.role;
  const incoming = s.team.incoming[role];
  const hireId = orders.hire[role];
  const hire = hireId ? candidates(s, role).find((x) => x.id === hireId) : undefined;
  const fired = orders.fire.includes(role);
  const retained = orders.retain.includes(role);
  const unhappy = !e.interim && e.loyalty < UNHAPPY;
  const atRisk = !e.interim && poachChance(e) > 0;
  const toggle = (list: Role[], on: boolean) => (on ? list.filter((r) => r !== role) : [...list, role]);
  return (
    <LeaderCard data-testid="exec-card" data-role={role} head={<LeaderHead s={s} e={e} flags={<><Flag on={coachingNow(s, orders).includes(e.id)}>Coaching</Flag><Flag on={unhappy} tone="loss">Unhappy</Flag></>} sub={`${ROLE_INFO[role].long}${e.interim ? ' · acting' : e.since > 0 ? ` · since ${quarterLabel(e.since)}` : ' · inherited'}`} />} notes={<>
      {e.interim ? (
        <div className="small exec-note loss">The seat is empty. An acting exec gives weak forecasts and runs a costly autopilot until you hire.</div>
      ) : null}
      {incoming ? <div className="small exec-note">Joining next quarter: {incoming.name}</div> : null}
      {hire ? <div className="small exec-note gain" data-testid="pending-hire">{hire.unitId || hire.bench ? 'Promoting' : 'Hiring'} {hire.name}: joins next quarter{e.interim ? '' : `, ${firstName(e)} leaves with ${money(SEVERANCE_YEARS * payOf(e))} severance`}.</div> : null}
      {fired ? <div className="small exec-note loss">Firing {firstName(e)}: {money(SEVERANCE_YEARS * payOf(e))} severance and an acting {ROLE_INFO[role].title} until you hire.</div> : null}
      {retained ? <div className="small exec-note gain">Retention grant: {money(RETENTION_YEARS * payOf(e))}, loyalty up 25, and rivals mostly leave them alone for two years.</div> : null}
      {e.interim ? null : <FitTag session={s} read={leaderFit(strategyNow(s), e.traits)} quiet />}
      </>}>
      <div className="small muted exec-area">{ROLE_INFO[role].area}</div>
      {e.interim ? null : (
        <>
          <Skills s={s} e={e} fit={false} />
          <TraitChips traits={e.traits} />
          <Candor s={s} e={e} />
          <div className="exec-facts">
            <div className="small">
              <strong>Pay</strong> {payText(e)}
            </div>
            <div className="small">
              <strong>Loyalty</strong> <span className={unhappy ? 'loss' : ''}>{Math.round(e.loyalty)}</span>
              {isHeld(s, e) ? ` · retention grant to ${quarterLabel(e.held!)}` : ''}{unhappy ? (atRisk ? ' · unhappy, rivals are calling' : ' · unhappy') : ''} · followed {e.followed}, overruled {e.ignored}
            </div>
          </div>
        </>
      )}
      <Track s={s} e={e} />
      <div className="exec-actions">
        <button className="btn btn-outline small-btn" onClick={() => onHire(role)} data-testid="replace">
          {e.interim ? 'Hire' : hire ? 'Change hire' : 'Replace'}
        </button>
        <CoachButton s={s} e={e} orders={orders} onOrders={onOrders} />
        {!e.interim ? (
          <button
            className={`btn btn-outline small-btn${fired ? ' on' : ''}`}
            aria-pressed={fired}
            onClick={() => onOrders({ ...orders, fire: toggle(orders.fire, fired), hire: Object.fromEntries(Object.entries(orders.hire).filter(([r]) => r !== role)) })}
          >
            {fired ? 'Keep' : 'Fire'}
          </button>
        ) : null}
        {!e.interim && !isHeld(s, e) ? (
          <button className={`btn btn-outline small-btn${retained ? ' on' : ''}`} aria-pressed={retained} onClick={() => onOrders({ ...orders, retain: toggle(orders.retain, retained) })}>
            {retained ? 'Cancel grant' : `Retain (${money(RETENTION_YEARS * payOf(e))})`}
          </button>
        ) : null}
      </div>
    </LeaderCard>
  );
}

export function TeamTab({
  session,
  onOrders,
  onAutoStrategy,
  onAutoCash,
  onHire,
  onHirePresident,
  onNewGame,
}: {
  session: Session;
  onOrders: (o: TeamOrders) => void;
  onAutoStrategy: (on: boolean) => void; onAutoCash: (on: boolean) => void;
  onHire: (role: Role) => void;
  onHirePresident: (unitId: string) => void;
  onNewGame: () => void;
}) {
  const saves = useContext(SavesContext);
  const s = session;
  const orders = s.teamOrders;
  const last = s.history.at(-1)?.forecasts;
  const presidents = Object.values(s.team.presidents ?? {});
  const cost = teamCost(s.team) + presidents.reduce((a, p) => a + p.pay, 0);
  const gap = Math.round(10 * (cost - (s.team.pay ?? 1) * (BASE_TEAM_COST + PAY_BASE * presidents.length))) / 10;
  const open = clashes(s.team, s.quarter);
  const settle = (key: string, pick: 'a' | 'b' | 'split' | null) =>
    onOrders({ ...orders, settle: [...orders.settle.filter((x) => x.key !== key), ...(pick ? [{ key, pick }] : [])] });
  return (
    <>
      <Header title="Team" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>Your leaders</h1>
        <div className="panel team-cost" data-testid="team-cost">
          <div className="impact-row">
            <span>Team pay, in SG&amp;A</span>
            <strong>{fmtPay(cost)} a year</strong>
          </div>
          <div className="impact-row">
            <span>Against a typical team</span>
            <strong className={gap > 0 ? 'loss' : gap < 0 ? 'gain' : ''}>{gap ? `${gap > 0 ? '+' : '−'}${fmtPay(Math.abs(gap))}` : 'The same'}</strong>
          </div>
        </div>
        <YearInPeople s={s} />
        <CoachingNote s={s} orders={orders} />
        <PresidentCards session={s} orders={orders} onReplace={onHirePresident} onOrders={onOrders} />


        {open.length ? (
          <section className="clashes" aria-label="Clashes">
            <h2>Clashes</h2>
            {open.map((c) => {
              const pick = orders.settle.find((x) => x.key === c.key)?.pick ?? null;
              return (
                <div className="panel clash" key={c.key} data-testid="clash">
                  <div className="small">
                    <strong>{firstName(c.a)}</strong> ({TRAITS[c.traits[0]].label}) and <strong>{firstName(c.b)}</strong> ({TRAITS[c.traits[1]].label}) are fighting over turf. Morale pays for it every quarter until you settle it.
                  </div>
                  <div className="segmented small-seg" role="group" aria-label="Settle the clash">
                    <button className="seg" aria-pressed={pick === 'a'} onClick={() => settle(c.key, pick === 'a' ? null : 'a')}>
                      Back {firstName(c.a)}
                    </button>
                    <button className="seg" aria-pressed={pick === 'b'} onClick={() => settle(c.key, pick === 'b' ? null : 'b')}>
                      Back {firstName(c.b)}
                    </button>
                    <button className="seg" aria-pressed={pick === 'split'} onClick={() => settle(c.key, pick === 'split' ? null : 'split')}>
                      Split ({money(splitCost(s.team))})
                    </button>
                  </div>
                  <div className="small muted">Backing one costs the other a lot of loyalty. Splitting the turf costs a reorganization and a little of both. Leave it and {(() => { const p = peacemaker(s.team, c); return p ? firstName(p) : 'the team'; })()} will split it by {quarterLabel(s.team.clash!.since + CLASH_STALE)}.</div>
                </div>
              );
            })}
          </section>
        ) : null}

        <h2 style={{ marginBottom: 0 }}>Your executives</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Each exec forecasts the cards in their area and runs it on autopilot. OVR is how good they are at this job: a range at first, tighter the longer they work for you.
        </p>
        {ROLES.map((r) => (
          <ExecCard key={r} s={s} e={s.team.seats[r]} orders={orders} onOrders={onOrders} onHire={onHire} />
        ))}

        <BenchCards session={s} orders={orders} onOrders={onOrders} />

        {last?.length ? (
          <>
            <h2 style={{ marginBottom: 0 }}>Forecasts vs. what happened</h2>
            <p className="small muted" style={{ margin: 0 }}>
              Each exec’s range for their number last quarter, made before the luck. Learn whom to trust.
            </p>
            <TrackRecord forecasts={last} />
          </>
        ) : null}

        <section className="panel" aria-label="Autopilot">
          <div className="impact-row">
            <span>
              <strong>Delegation</strong>
              <div className="small muted">Cards you leave undecided go to the exec whose area they are when you report.</div>
            </span>
          </div>
          <label className="impact-row toggle-row">
            <span>
              Let the COO start programs
              <div className="small muted">On autopilot the COO keeps one slot open for you and fills the rest: one program in Year 1, two after that.</div>
            </span>
            <input type="checkbox" checked={s.autoStrategy !== false} onChange={(ev) => onAutoStrategy(ev.target.checked)} data-testid="auto-strategy" />
          </label>
          <label className="impact-row toggle-row">
            <span>
              Let the CFO use spare cash
              <div className="small muted">When a year’s plan leaves more than {money(CASH_LINE * grain(s.state))} with no use, the CFO repays debt with it, or holds it in a recession. Buying stock past the plan is always your call.</div>
            </span>
            <input type="checkbox" checked={s.autoCash !== false} onChange={(ev) => onAutoCash(ev.target.checked)} data-testid="auto-cash" />
          </label>
        </section>

        {s.team.alumni.length ? (
          <section className="panel" aria-label="Former execs">
            {s.team.alumni.map((d) => (
              <div className="impact-row" key={`${d.exec.id}-${d.quarter}`}>
                <span>
                  {d.exec.name}, {ROLE_INFO[d.exec.role].title}
                </span>
                <strong className="small">
                  {d.why === 'poached' ? 'Poached' : 'Let go'}, {quarterLabel(d.quarter)}
                </strong>
              </div>
            ))}
          </section>
        ) : null}

        <div className="spacer" />
        {saves ? (
          <button className="btn btn-outline" onClick={saves} data-testid="open-saves">
            Saved games
          </button>
        ) : null}
        <TipSwitch />
        <button className="btn btn-outline" onClick={onNewGame} data-testid="new-game">
          Start a new game
        </button>
      </div>
    </>
  );
}

const listNames = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]!);

/** Already works for you. */
const yours = (c: Exec) => !!c.unitId || !!c.bench;

/** The hiring market for one seat: three candidates, rated as your CHRO assesses them. */
export function Hire({ session, role, onBack, onPick }: { session: Session; role: Role; onBack: () => void; onPick: (id: string | null) => void }) {
  const s = session;
  const now = s.team.seats[role];
  const picked = s.teamOrders.hire[role];
  const chro = s.team.seats.chro;
  const hopeful = expecting(s.team, role);
  const shut = [...Object.values(s.team.presidents ?? {}), ...(s.team.bench ?? [])].filter((p) => blocked(p, role));
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the team" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Hiring market</div>
      </header>
      <div className="page">
        <h1>{now.interim ? `Hire a ${ROLE_INFO[role].title}` : `Replace ${firstName(now)}?`}</h1>
        <p className="small muted" style={{ margin: 0 }}>
          {firstName(chro)} assessed {market(s, role).length === 4 ? 'four' : 'three'} outsiders. {chro.interim ? 'An acting CHRO reads people poorly: the ranges are wide.' : 'A stronger CHRO reads people more tightly.'} A hire joins next quarter
          {now.interim ? '.' : `; ${firstName(now)} leaves with ${money(SEVERANCE_YEARS * payOf(now))} severance, and the Street reacts${role === 'cfo' ? ' (a CFO exit most of all)' : ''}.`}
        </p>
        {hopeful.length ? <p className="small" data-testid="hopeful" style={{ margin: 0 }}><strong>{listNames(hopeful.map((x) => firstName(x)))} expect{hopeful.length > 1 ? '' : 's'} to be asked.</strong> Hire an outsider and their loyalty drops {PASSED_OVER} points.</p> : null}
        <h2>From outside</h2>
        {candidates(s, role).map((c, i, all) => {
          const on = picked === c.id;
          return (
            <Fragment key={c.id}>
            {yours(c) && !yours(all[i - 1]!) ? <h2>Your own people</h2> : null}
            <div className={`panel exec-card candidate${on ? ' picked' : ''}`} data-testid="candidate">
              <LeaderHead
                s={s}
                e={c}
                at={yours(c) ? s.quarter : c.since}
                sub={<>{c.from ? `${ROLE_INFO[role].title} at ${rivalSpec(c.from).short}. ` : c.unitId ? `Runs ${unitDef(c.unitId)!.short} for you. ` : c.bench ? 'On your bench. ' : ''}Asks {payText(c)}</>}
              />
              <Skills s={s} e={c} at={yours(c) ? s.quarter : c.since} />
              <TraitChips traits={c.traits} />
              {c.unitId ? <div className="small" data-testid="promote-note">You already know {firstName(c)}: no signing fee, and the promotion lifts their loyalty. Their deputy takes over {unitDef(c.unitId)!.short}.</div> : null}
              {c.bench ? <div className="small" data-testid="promote-note">From your own bench: no signing fee, a lower ask, and the bigger job makes them learn faster for two years.</div> : null}
              {c.from ? <div className="small" data-testid="signing">{firstName(c)} has a job. Signing them costs {money(execSigning(c))} now, and {rivalSpec(c.from).short} will come after your people.</div> : null}
              <button className={`btn ${on ? 'btn-outline' : 'btn-primary'}`} onClick={() => onPick(on ? null : c.id)} data-testid="hire">
                {on ? (yours(c) ? 'Cancel this promotion' : 'Cancel this hire') : `${yours(c) ? 'Promote' : 'Hire'} ${firstName(c)}`}
              </button>
            </div>
            </Fragment>
          );
        })}
        {shut.length ? (
          <section className="panel not-a-fit" aria-label="Not a fit" data-testid="not-a-fit">
            <h2 className="panel-title">Your people who can’t do this job</h2>
            <p className="small muted">{ROLE_INFO[role].title} takes a background in {JOB[role].needs.map((f) => cameUp([f])).join(' or ')}.</p>
            {shut.map((p) => (
              <div className="impact-row" key={p.id}>
                <span>{p.name}</span>
                <span className="small muted">Came up through {cameUp(p.background)}</span>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </>
  );
}
