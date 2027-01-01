import { distanceTo, industryOdds, industryOf, knows, nextTest, pairs, stepsTo, type Distance } from '../../../game/industries';
import type { Industry } from '../../../data/industries';
import { shortOf } from '../../../game/units';
import { pct, quarterLabel } from '../../../game/format';
import type { Session } from '../../../game/session';
import { Row } from './bits';

/** How far from home, as three steps. */
export function Far({ d }: { d: Distance }) {
  return (
    <span className="far" data-testid="far">
      <span className="far-steps" role="img" aria-label={`${d.steps} of 3 steps from what you know`}>
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= d.steps ? `on far-${d.steps}` : ''} />
        ))}
      </span>
      {d.label}
    </span>
  );
}

/** What a business in an industry you don't know is like, before you go in: on the deal screen and on an idea in the labs. */
export function NewIndustry({ session: s, industry: x, unitId, text }: { session: Session; industry: Industry; unitId: string; text?: string }) {
  const d = distanceTo(s.state, x, unitId);
  return (
    <div className="panel new-industry" data-testid="new-industry">
      <div className="bu-head">
        <span className="unit-head">{x.name}</span>
        <Far d={d} />
      </div>
      <p>{x.plays}</p>
      <Row label="What goes wrong"><span className="plain">{x.risk}</span></Row>
      <Row label="What you own that helps"><span className="plain">{d.helps.length ? d.helps.join('. ') : 'Nothing yet'}</span></Row>
      {text ? <p className="small muted">{text}</p> : null}
    </div>
  );
}

/** How a unit in a new industry is doing at the things that matter there. */
export function IndustryNote({ session: s, unitId }: { session: Session; unitId: string }) {
  const x = industryOf(unitId);
  if (!x) return null;
  const steps = stepsTo(s.state, unitId);
  const odds = industryOdds(s, unitId);
  const next = nextTest(s, unitId);
  const friends = pairs(s.state).filter((p) => p.a === unitId || p.b === unitId).map((p) => shortOf(p.a === unitId ? p.b : p.a));
  const bits = [
    x.risk + '.',
    odds !== null && next !== null ? `${x.id === 'aero' ? 'The next contract is decided' : 'The next verdict comes'} in ${quarterLabel(next)}: ${pct(odds)} odds today.` : '',
    !knows(s, unitId) ? `Whoever runs it is still learning ${x.name.toLowerCase()}, and customers notice. Someone from outside would know it.` : '',
    friends.length ? `It and ${friends.join(' and ')} help each other.` : steps >= 2 ? 'Nothing else you own helps it.' : '',
  ].filter(Boolean);
  return (
    <p className="small industry-note" data-testid="industry-note">
      <strong>{x.name}.</strong> {bits.join(' ')}
    </p>
  );
}
