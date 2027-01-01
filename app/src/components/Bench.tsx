import type { Session } from '../../../game/session';
import { ROLES, ROLE_INFO, findLeader, movedTo, rangeText, shownOvr, type TeamOrders } from '../../../game/execs';
import { READY, benchStyle, movingTo, restless, yearChanges, type Prospect } from '../../../game/bench';
import { COACH_COST, COACH_SLOTS, SLOWED } from '../../../game/growth';
import { JOB_TITLE, blocked } from '../../../game/skills';
import { money, salary } from '../../../game/format';
import { idFor, without, type Job } from '../../../game/moves';
import { STYLE, movedOn, styleFit } from '../../../game/presidents';
import type { StartMove } from '../screens/Move';
import { Candor, CoachButton, Flag, LeaderCard, LeaderHead, Skills, TraitChips, coachingNow } from './Leaders';

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const first = (x: { name: string }) => x.name.split(' ')[0]!;
const nameOf = (s: Session, unitId: string) => s.state.config.units.find((u) => u.id === unitId)!.short;

/** Who grew and who slipped in the year just closed. */
export function YearInPeople({ s }: { s: Session }) {
  const all = yearChanges(s);
  if (!all.length) return null;
  const moved = all.filter((x) => x.delta);
  // A weak year for the whole company is one line, not one on every row.
  const slow = moved.filter(({ e }) => e.year!.why.includes(SLOWED));
  const shared = slow.length > moved.length / 2;
  const why = (e: (typeof all)[number]['e']) => {
    const pts = Math.round(e.year!.coach ?? 0);
    return e.year!.why.filter((w) => !shared || w !== SLOWED).map((w) => (w === 'your coaching' && pts ? `about ${pts} from your coaching` : w)).join(', ');
  };
  const flat = all.length - moved.length;
  const year = Math.floor(all[0]!.e.year!.quarter / 4) + 1;
  return (
    <section className="panel year-people" data-testid="year-people" aria-label={`How your leaders changed in Year ${year}`}>
      <h2 className="panel-title">How your leaders changed in Year {year}</h2>
      {shared ? <div className="small muted">Your results trailed the rivals, so most of them learned more slowly.</div> : null}
      {moved.map(({ e, delta }) => (
        <div className="impact-row" key={e.id}>
          <span>
            {e.name}
            <span className="small muted">{` ${cap(why(e))}`}</span>
          </span>
          <strong className={delta > 0 ? 'gain' : 'loss'}>
            {delta > 0 ? '+' : '−'}{Math.abs(delta)} OVR
          </strong>
        </div>
      ))}
      {flat ? <div className="small muted">{flat === all.length ? 'Nobody changed much.' : `${flat} other${flat > 1 ? 's' : ''} stayed the same.`}</div> : null}
    </section>
  );
}

/** Who has your coaching hours. */
export function CoachingNote({ s, orders }: { s: Session; orders: TeamOrders }) {
  const names = coachingNow(s, orders).flatMap((id) => findLeader(s.team, id)?.name ?? []);
  return (
    <div className="panel small coaching-note" data-testid="coaching">
      <strong>Your coaching: {names.length ? names.join(' and ') : 'nobody yet'}.</strong>{' '}
      {names.length < COACH_SLOTS ? `You have time for ${COACH_SLOTS === names.length + 1 ? 'one more' : 'two people'}. ` : ''}
      <span className="muted">A coached leader closes the gap to their potential up to 2.5 times as fast. It costs {money(COACH_COST)} a year each and carries on until you change it.</span>
    </div>
  );
}

/** The up-and-comers: coach them, or move them up. */
export function BenchCards({ session: s, orders, onOrders, onMove }: { session: Session; orders: TeamOrders; onOrders: (o: TeamOrders) => void; onMove: StartMove }) {
  const list = s.team.bench ?? [];
  if (!list.length) return null;
  const now = { teamOrders: orders };
  const move = (b: Prospect, to: Job, on: boolean) => (on ? onOrders(without(orders, to)) : onMove(to, idFor(b, to)));
  const units = s.state.units.filter((u) => !u.gone && s.team.presidents?.[u.id]).map((u) => u.id);
  return (
    <section className="presidents" aria-label="Your bench">
      <h2>Your bench</h2>
      <p className="small muted">Up-and-comers, rated for the job they are heading for. A move up stretches them, so they learn faster for two years. From about {READY} they want a bigger job, and rivals watch the ones with high potential.</p>
      {list.map((b) => {
        const to = movingTo(now, b.id);
        const seats = ROLES.filter((r) => !blocked(b, r));
        const style = benchStyle(b);
        const inUnits = blocked(b, 'president') ? [] : units;
        // Whoever they follow leaves, unless that person is changing jobs too.
        const old = to?.role ? (movedTo(now, to.role) ? null : s.team.seats[to.role]) : to?.unitId && !movedOn(now, to.unitId) ? s.team.presidents![to.unitId]! : null;
        return (
          <LeaderCard
            key={b.id}
            data-testid="bench-card"
            head={<LeaderHead s={s} e={b} sub={`Heading for ${b.track === 'president' ? 'group president' : JOB_TITLE[b.track]}${style ? ` · ${STYLE[style].label}` : ''}`} flags={<><Flag on={coachingNow(s, orders).includes(b.id)}>Coaching</Flag><Flag on={restless(b)} tone="loss">Wants a bigger job</Flag></>} />}
            notes={
              to ? (
                <div className="small exec-note gain" data-testid="pending-bench">
                  {first(b)} {to.role ? `becomes your ${ROLE_INFO[to.role].title}` : `takes over ${nameOf(s, to.unitId!)}`} next quarter.{old && !old.interim ? ` ${old.name} leaves with severance.` : ''}
                </div>
              ) : null
            }
          >
            <Skills s={s} e={b} />
            <TraitChips traits={b.traits} />
            {style ? (
              <div className="small" data-testid="bench-style">
                <strong>Style: {STYLE[style].label}.</strong> {STYLE[style].blurb} They keep it after a move up.
              </div>
            ) : null}
            <Candor s={s} e={b} />
            <div className="small muted">
              {salary(b.pay)} a year · loyalty <span className={b.loyalty < 45 ? 'loss' : ''}>{Math.round(b.loyalty)}</span>
              {restless(b) ? <span className="loss"> · wants a bigger job</span> : ''}
            </div>
            <div className="exec-actions">
              <CoachButton s={s} e={b} orders={orders} onOrders={onOrders} />
            </div>
            <div data-testid="bench-move">
              <div className="small muted">Move up to</div>
              <div className="run-list">
                {inUnits.map((u) => {
                  const fit = styleFit(style!, s.postures[u] ?? s.book[u]!.posture);
                  return (
                    <button className="seg run-btn" key={u} aria-pressed={to?.unitId === u} onClick={() => move(b, { unitId: u }, to?.unitId === u)} data-testid="run-unit">
                      <span className="run-head">
                        <strong>Run {nameOf(s, u)}</strong>
                        <span>OVR {rangeText(shownOvr(s, b, 'president'))}</span>
                      </span>
                      <span className="small muted run-who">{movedOn(now, u) ? 'Fills the job' : 'Replaces'} {movedOn(now, u) ? `${s.team.presidents![u]!.name} is leaving` : `${s.team.presidents![u]!.name}, OVR ${rangeText(shownOvr(s, s.team.presidents![u]!))}`}</span>
                      <span className={`job-fit ${fit.good ? 'good' : 'poor'}`}>
                        <span aria-hidden="true">{fit.good ? '✓' : '✕'}</span> {fit.text}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="fit-row">
                {seats.map((r) => (
                  <button className="seg fit-btn" key={r} aria-pressed={to?.role === r} onClick={() => move(b, { role: r }, to?.role === r)}>
                    {ROLE_INFO[r].title}
                    <span className="seg-sub">OVR {rangeText(shownOvr(s, b, r))}</span>
                  </button>
                ))}
              </div>
            </div>
          </LeaderCard>
        );
      })}
    </section>
  );
}
