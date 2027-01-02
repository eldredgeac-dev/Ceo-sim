import { currentNotes, type Session } from '../../../game/session';
import { isRenewal, nextRenewal, ofCompany, ofUnit, renewalOdds, MATTERS } from '../../../game/customer';
import { oldDeal } from '../../../game/execs';
import { SIZES, STEPS, nextStep, salesOf, wayThere, type Size } from '../../../game/size';
import { postureDef, type Posture } from '../../../game/bu';
import { midSentence, money, pct, quarterLabel } from '../../../game/format';
import { shortOf } from '../../../game/units';
import { lengthOf } from '../../../game/length';
import { Row } from './bits';

/** How big a company to start at, on the offer screen. */
export function SizePick({ size, onPick }: { size: Size; onPick: (x: Size) => void }) {
  const now = SIZES.find((x) => x.id === size)!;
  return (
    <div className="size-pick">
      <div className="segmented" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="group" aria-label="Size of company">
        {SIZES.map((x) => (
          <button key={x.id} className="seg" aria-pressed={x.id === size} onClick={() => onPick(x.id)} data-testid={`size-${x.id}`}>
            {x.name}
          </button>
        ))}
      </div>
      <p className="small muted">
        <strong>{now.sales} in sales.</strong> {now.about}
      </p>
    </div>
  );
}

/** The one customer a small company can't afford to lose. Nothing to decide: what moves the odds is the unit itself. */
export function CustomerPanel({ session: s }: { session: Session }) {
  const c = s.customer;
  if (!c || !s.state.units.some((u) => u.id === c.unitId && !u.gone) || ofCompany(s, c) < MATTERS) return null;
  const next = nextRenewal(s.quarter);
  const unit = shortOf(c.unitId);
  return (
    <section className="panel customer" aria-label="Your big customer" data-testid="customer">
      <div className="bu-head">
        <span className="unit-head">{c.name}</span>
        <strong>{pct(ofCompany(s, c))} of sales</strong>
      </div>
      <p className="small">
        It buys {money(c.sales)} a year, {pct(ofUnit(s, c))} of what {unit} sells.{' '}
        {s.quarter === 0 || next < lengthOf(s) ? <>{isRenewal(s.quarter) ? 'The contract after this one' : 'Its contract'} comes up in {quarterLabel(next)}: <strong>{pct(renewalOdds(s, c))} odds</strong> today that it signs again at the same price or better.</> : null}
      </p>
      <p className="small muted">A strong president and money for {unit} raise the odds. Harvesting it lowers them. Every other sale you add makes it matter less.</p>
    </section>
  );
}

/** In the unit review: what this choice does to the contract. */
export function CustomerNote({ session: s, unitId, posture }: { session: Session; unitId: string; posture: Posture }) {
  const c = s.customer;
  if (!c || c.unitId !== unitId || ofCompany(s, c) < MATTERS) return null;
  return (
    <p className="small customer-note" data-testid="customer-note">
      {c.name} buys {pct(ofUnit(s, c))} of it: <strong>{pct(renewalOdds(s, c, posture))} odds</strong> on {postureDef(posture).label} that it signs again in {quarterLabel(nextRenewal(s.quarter))}.
    </p>
  );
}

/** What growing has opened, and what it opens next. */
export function GrowthLadder({ session: s }: { session: Session }) {
  const next = nextStep(s);
  if (s.steps === undefined) return null;
  return (
    <div className="panel size-ladder" data-testid="size-ladder">
      {next ? (
        <>
          <Row label={`${money(Math.round(salesOf(s.state)))} a year at today’s pace. Next step at ${money(next.at)}`}>{pct(wayThere(s))}</Row>
          <div className="meter-track" aria-hidden="true">
            <div className="meter-fill" style={{ width: pct(wayThere(s)) }} />
          </div>
        </>
      ) : null}
      <ol>
        {STEPS.map((x, i) => (
          <li key={x.id} className={i < s.steps! ? 'done' : i === s.steps ? 'next' : ''}>
            <span className="at">{money(x.at)}</span>
            <span>
              <strong>{x.name}</strong>
              <span className="small muted">{i < s.steps! ? 'Yours' : x.brings}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="small muted">What you have opened stays open, even if sales fall. Loans get cheaper as you grow{oldDeal(s.team) ? ', and rivals squeeze you less' : ''}.</p>
    </div>
  );
}

/** The day you pass a step: the briefing says so before anything else. */
export function Grew({ session: s }: { session: Session }) {
  const notes = currentNotes(s).filter((n) => n.kind === 'grown');
  if (!notes.length) return null;
  return (
    <section className="grew" aria-label="You have grown" data-testid="grew">
      <div className="small">You have passed {money(Math.max(...STEPS.filter((x) => notes.some((n) => n.cause.choice === x.name)).map((x) => x.at)))} in sales</div>
      {notes.map((n) => (
        <div key={n.cause.choice}>
          <h2>New: {midSentence(n.cause.choice)}</h2>
          <p>{n.text}</p>
        </div>
      ))}
    </section>
  );
}
