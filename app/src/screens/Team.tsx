import { TrackRecord } from '../components/TrackRecord';
import { CASH_LINE } from '../../../game/treasury';
import { useState } from 'react';
import type { Session } from '../../../game/session';
import {
  BASE_TEAM_COST,
  RATING_KEYS,
  RATING_LABEL,
  RETENTION_YEARS,
  ROLES,
  ROLE_INFO,
  SEVERANCE_YEARS,
  SPLIT_COST,
  TRAITS,
  UNHAPPY,
  CLASH_STALE,
  clashes,
  peacemaker,
  execSigning,
  firstName,
  market,
  payOf,
  poachChance,
  shownRating,
  teamCost,
  type Exec,
  type Role,
  type TeamOrders,
} from '../../../game/execs';
import { PAY_BASE } from '../../../game/presidents';
import { rivalSpec } from '../../../game/rivals';
import { PresidentCards } from '../components/Presidents';
import { QUARTER_METRIC, trackRecord } from '../../../game/forecasts';
import { money, pct, quarterLabel } from '../../../game/format';
import { ExecAvatar, Icon } from '../components/bits';

const payText = (e: Exec) => `${money(payOf(e) * 1)} a year (${money(e.salary)} cash, ${money(e.equity)} equity)`;
const fmtPay = (x: number) => `$${x.toFixed(1)}M`;

/** One rating as you can see it: a range that narrows the longer they work for you. */
function RatingBar({ s, e, k }: { s: Pick<Session, 'quarter'>; e: Exec; k: (typeof RATING_KEYS)[number] }) {
  const r = shownRating(s, e, k);
  const lo = Math.round(r.lo);
  const hi = Math.round(r.hi);
  return (
    <div className="rating" data-testid="rating">
      <span className="rating-lbl">{RATING_LABEL[k]}</span>
      <span className="rating-track" aria-hidden="true">
        <span className="rating-fill" style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%` }} />
      </span>
      <span className="rating-num">{lo === hi ? lo : `${lo}–${hi}`}</span>
    </div>
  );
}

function Traits({ e }: { e: Exec }) {
  if (!e.traits.length) return null;
  return (
    <div className="traits">
      {e.traits.map((t) => (
        <span className={`trait ${t}`} key={t} title={TRAITS[t].blurb}>
          {TRAITS[t].label}
        </span>
      ))}
    </div>
  );
}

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
  const hire = hireId ? market(s, role).find((x) => x.id === hireId) : undefined;
  const fired = orders.fire.includes(role);
  const retained = orders.retain.includes(role);
  const unhappy = !e.interim && e.loyalty < UNHAPPY;
  const atRisk = !e.interim && poachChance(e) > 0;
  const toggle = (list: Role[], on: boolean) => (on ? list.filter((r) => r !== role) : [...list, role]);
  return (
    <div className="panel exec-card" data-testid="exec-card" data-role={role}>
      <div className="exec-head">
        <ExecAvatar e={e} size={44} />
        <div className="exec-id">
          <div className="n">{e.name}</div>
          <div className="small muted">
            {ROLE_INFO[role].long}
            {e.interim ? ' · acting' : e.since > 0 ? ` · since ${quarterLabel(e.since)}` : ' · inherited'}
          </div>
        </div>
      </div>
      <div className="small muted exec-area">{ROLE_INFO[role].area}</div>
      {e.interim ? (
        <div className="small exec-note loss">The seat is empty. An acting exec gives weak forecasts and runs a costly autopilot until you hire.</div>
      ) : (
        <>
          {RATING_KEYS.map((k) => (
            <RatingBar key={k} s={s} e={e} k={k} />
          ))}
          <Traits e={e} />
          <div className="exec-facts">
            <div className="small">
              <strong>Pay</strong> {payText(e)}
            </div>
            <div className="small">
              <strong>Loyalty</strong> <span className={unhappy ? 'loss' : ''}>{Math.round(e.loyalty)}</span>
              {unhappy ? (atRisk ? ' · unhappy, rivals are calling' : ' · unhappy') : ''} · followed {e.followed}, overruled {e.ignored}
            </div>
          </div>
        </>
      )}
      <Track s={s} e={e} />
      {incoming ? <div className="small exec-note">Joining next quarter: {incoming.name}</div> : null}
      {hire ? <div className="small exec-note gain" data-testid="pending-hire">Hiring {hire.name}: joins next quarter{e.interim ? '' : `, ${firstName(e)} leaves with ${money(SEVERANCE_YEARS * payOf(e))} severance`}.</div> : null}
      {fired ? <div className="small exec-note loss">Firing {firstName(e)}: {money(SEVERANCE_YEARS * payOf(e))} severance and an acting {ROLE_INFO[role].title} until you hire.</div> : null}
      {retained ? <div className="small exec-note gain">Retention grant: {money(RETENTION_YEARS * payOf(e))}, loyalty back up.</div> : null}
      <div className="exec-actions">
        <button className="btn btn-outline small-btn" onClick={() => onHire(role)} data-testid="replace">
          {e.interim ? 'Hire' : hire ? 'Change hire' : 'Replace'}
        </button>
        {!e.interim ? (
          <button
            className={`btn btn-outline small-btn${fired ? ' on' : ''}`}
            aria-pressed={fired}
            onClick={() => onOrders({ ...orders, fire: toggle(orders.fire, fired), hire: Object.fromEntries(Object.entries(orders.hire).filter(([r]) => r !== role)) })}
          >
            {fired ? 'Keep' : 'Fire'}
          </button>
        ) : null}
        {!e.interim && e.loyalty < 65 ? (
          <button className={`btn btn-outline small-btn${retained ? ' on' : ''}`} aria-pressed={retained} onClick={() => onOrders({ ...orders, retain: toggle(orders.retain, retained) })}>
            {retained ? 'Cancel grant' : `Retain (${money(RETENTION_YEARS * payOf(e))})`}
          </button>
        ) : null}
      </div>
    </div>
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
  const [confirm, setConfirm] = useState(false);
  const s = session;
  const orders = s.teamOrders;
  const last = s.history.at(-1)?.forecasts;
  const presidents = Object.values(s.team.presidents ?? {});
  const cost = teamCost(s.team) + presidents.reduce((a, p) => a + p.pay, 0);
  const gap = Math.round(10 * (cost - BASE_TEAM_COST - PAY_BASE * presidents.length)) / 10;
  const open = clashes(s.team, s.quarter);
  const settle = (key: string, pick: 'a' | 'b' | 'split' | null) =>
    onOrders({ ...orders, settle: [...orders.settle.filter((x) => x.key !== key), ...(pick ? [{ key, pick }] : [])] });
  return (
    <>
      <header className="topbar">
        <div className="name">Team</div>
        <div className="when">{quarterLabel(s.quarter)}</div>
      </header>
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
        <PresidentCards session={s} orders={orders} onReplace={onHirePresident} />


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
                      Split ({money(SPLIT_COST)})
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
          Each exec forecasts the cards in their area and runs it on autopilot. Strong ones give tight, honest ranges and see the hidden risks; weak ones guess wide and lean the way their traits pull. You see ratings as ranges until they’ve worked for you a while.
        </p>
        {ROLES.map((r) => (
          <ExecCard key={r} s={s} e={s.team.seats[r]} orders={orders} onOrders={onOrders} onHire={onHire} />
        ))}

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
              <div className="small muted">On autopilot the COO keeps a slot open for you and starts one program at a time.</div>
            </span>
            <input type="checkbox" checked={s.autoStrategy !== false} onChange={(ev) => onAutoStrategy(ev.target.checked)} data-testid="auto-strategy" />
          </label>
          <label className="impact-row toggle-row">
            <span>
              Let the CFO use spare cash
              <div className="small muted">Above {money(CASH_LINE)}, the CFO repays debt, buys back stock or holds it. Money your capital plan has a use for is left alone.</div>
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
        <button className="btn btn-outline" onClick={() => (confirm ? onNewGame() : setConfirm(true))} data-testid="new-game">
          {confirm ? 'Tap again to erase this game and start over' : 'Start a new game'}
        </button>
      </div>
    </>
  );
}

/** The hiring market for one seat: three candidates, rated as your CHRO assesses them. */
export function Hire({ session, role, onBack, onPick }: { session: Session; role: Role; onBack: () => void; onPick: (id: string | null) => void }) {
  const s = session;
  const now = s.team.seats[role];
  const picked = s.teamOrders.hire[role];
  const chro = s.team.seats.chro;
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
          {firstName(chro)} assessed {market(s, role).length === 4 ? 'four' : 'three'} candidates. {chro.interim ? 'An acting CHRO reads people poorly: the ranges are wide.' : 'A stronger CHRO reads people more tightly.'} A hire joins next quarter
          {now.interim ? '.' : `; ${firstName(now)} leaves with ${money(SEVERANCE_YEARS * payOf(now))} severance, and the Street reacts${role === 'cfo' ? ' (a CFO exit most of all)' : ''}.`}
        </p>
        {market(s, role).map((c) => {
          const on = picked === c.id;
          return (
            <div className={`panel exec-card candidate${on ? ' picked' : ''}`} key={c.id} data-testid="candidate">
              <div className="exec-head">
                <ExecAvatar e={c} size={44} />
                <div className="exec-id">
                  <div className="n">{c.name}</div>
                  <div className="small muted">{c.from ? `${ROLE_INFO[role].title} at ${rivalSpec(c.from).short}. ` : ''}Asks {payText(c)}</div>
                </div>
              </div>
              {RATING_KEYS.map((k) => (
                <RatingBar key={k} s={{ quarter: c.since }} e={c} k={k} />
              ))}
              <Traits e={c} />
              <div className="small muted">
                {c.traits.map((t) => TRAITS[t].blurb).join(' ')}
              </div>
              {c.from ? <div className="small" data-testid="signing">{firstName(c)} has a job. Signing them costs {money(execSigning(c))} now, and {rivalSpec(c.from).short} will come after your people.</div> : null}
              <button className={`btn ${on ? 'btn-outline' : 'btn-primary'}`} onClick={() => onPick(on ? null : c.id)} data-testid="hire">
                {on ? 'Cancel this hire' : `Hire ${firstName(c)}`}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
