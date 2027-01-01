import { TalentNote } from './Talent';
import { useMemo } from 'react';
import { lengthOf, type Session } from '../../../game/session';
import { SCALE_RISK, cannotStart, initiativeDef, planCost, running, withOrders, type Initiative } from '../../../game/initiatives';
import { developmentEps, oddsShown, ventureCase, ventureSunk } from '../../../game/launch';
import { ideasNow, isVenture, streetHope, timedOdds } from '../../../game/ventures';
import { gateStrain, overload } from '../../../game/integration';
import { clamp } from '../../../engine/metrics';
import type { VentureIdea } from '../../../data/ventures';
import { firstName, seat } from '../../../game/execs';
import { epsDelta, money, pct, pctDelta, ptsDelta, quarterLabel, quarterTag } from '../../../game/format';
import { credScore } from '../../../game/explain';
import { distanceTo, industryOf } from '../../../game/industries';
import { Far, NewIndustry } from './Industry';
import { Fold, Icon, Row } from './bits';

export const range = (o: { lo: number; hi: number }) => (Math.round(100 * o.lo) === Math.round(100 * o.hi) ? pct(o.lo) : `${Math.round(100 * o.lo)}–${pct(o.hi)}`);
/** The odds of a venture under way, as you can see them. Scaling it up helps a little; too many deals to integrate hurts. */
export function oddsText(s: Session, a: Initiative): string {
  const o = oddsShown(s, a.defId);
  const more = (a.scale > 1 ? SCALE_RISK : 0) - gateStrain(a.defId, overload(s));
  return range({ lo: clamp(timedOdds(o.lo, a.trial) + more, 0, 1), hi: clamp(timedOdds(o.hi, a.trial) + more, 0, 1) });
}
const points = (x: number) => (Math.abs(x) < 0.005 ? 'no change' : ptsDelta(x));
const tone = (x: number) => (x >= 0.005 ? 'gain' : x <= -0.005 ? 'loss' : 'muted');

function Idea({ s, v, onStart }: { s: Session; v: VentureIdea; onStart: () => void }) {
  const def = initiativeDef(v.id);
  const x = industryOf(v.unit.id);
  const odds = oddsShown(s, v.id);
  const cost = planCost(s, def);
  const why = cannotStart(s, v.id);
  const cto = seat(s, 'cto');
  const c = useMemo(() => ventureCase(s, v.id, 'own'), [s, v.id]);
  const lost = ventureSunk(s, v.id);
  const drag = developmentEps(s, v.id);
  const hope = streetHope(s, v.id);
  const gate = def.milestones.find((m) => m.gate)!;
  const late = s.quarter + def.duration >= lengthOf(s);
  return (
    <details className="menu-item" data-testid="venture-idea" data-id={v.id}>
      <summary>
        <div>
          <div className="t">{v.unit.name}</div>
          <div className="s">
            {x ? <Far d={distanceTo(s.state, x, v.unit.id)} /> : null}{x ? ' · ' : ''}{def.duration} qtrs · {money(cost.perQuarter)} a quarter · <span data-testid="venture-odds">{range(odds)} odds it works</span>
          </div>
        </div>
        {Icon.chevron}
      </summary>
      <div className="menu-body">
        <p>{v.pitch}</p>
        {x ? <NewIndustry session={s} industry={x} unitId={v.unit.id} text={`Your own people would have to learn it. You can hire someone from outside to run it once it opens.`} /> : null}
        <Fold title="Odds it works" note={`${firstName(cto)}, morale and talent all count`} value={range(odds)} testid="venture-why">
          <Row label="The idea itself">{pct(odds.idea)}</Row>
          <Row label={`Your CTO, ${firstName(cto)}${cto.interim ? ' (acting)' : ''}`}>
            <span className={tone(odds.cto)}>{points(odds.cto)}</span>
          </Row>
          <Row label="Morale">
            <span className={tone(odds.people)}>{points(odds.people)}</span>
          </Row>
          <Row label="Talent of your people">
            <span className={tone(odds.skill)}>{points(odds.skill)}</span>
          </Row>
          {Math.abs(odds.you) >= 0.005 ? (
            <Row label="You, in growth and R&D">
              <span className={tone(odds.you)}>{points(odds.you)}</span>
            </Row>
          ) : null}
          <TalentNote session={s} />
        </Fold>
        {late ? null : (
          <div className="venture-block">
            <Row
              label={
                <span>
                  While you develop it
                  <span className="small muted block-note">
                    {money(cost.upfront + cost.perQuarter)} this quarter, then {money(cost.perQuarter)} a quarter: {money(cost.opex)} in all
                  </span>
                </span>
              }
            >
              <span className="loss" data-testid="venture-drag">{epsDelta(-drag)} EPS a quarter</span>
            </Row>
            <Row
              label={
                <span>
                  If it works
                  <span className="small muted block-note">
                    A new unit in {quarterLabel(s.quarter + def.duration)}, with {money(c.sales)} of sales in your last year. {c.payback !== null ? `Pays back by ${quarterTag(c.payback).replace(' ', '\u00a0')}` : 'It won’t pay back in your tenure'}
                  </span>
                </span>
              }
            >
              <span className={c.worth >= 0 ? 'gain' : 'loss'}>{pctDelta(c.worth, 0)} stock</span>
            </Row>
            <Row
              label={
                <span>
                  If it fails
                  <span className="small muted block-note">
                    The {money(lost.spent)} you spent by then is gone, and shutting it down costs {money(lost.charge)} more
                  </span>
                </span>
              }
            >
              <span className="loss">{epsDelta(-lost.eps)} EPS</span>
            </Row>
            <Row
              label={
                <span>
                  The Street’s hope
                  <span className="small muted block-note">What it pays for the idea before the trial, at your credibility of {credScore(s.state.street.credibility)}. A failure takes it back</span>
                </span>
              }
            >
              <span className="gain">{pctDelta(hope)} stock</span>
            </Row>
          </div>
        )}
        <p className="small muted">
          The trial comes in {quarterLabel(s.quarter + gate.at)}: {gate.text.charAt(0).toLowerCase() + gate.text.slice(1)}.{late ? '' : ' The quarter before, you can hold it early or pay for more time. If it passes, you choose how to launch it.'}
        </p>
        <button className="btn btn-primary" disabled={!!why} onClick={onStart} data-testid="start-venture">
          {why ?? `Develop ${v.unit.name}`}
        </button>
      </div>
    </details>
  );
}

/** Ideas in the labs that could become a business of their own (design doc §5.3). */
export function Ventures({ session: s, onStart }: { session: Session; onStart: (defId: string) => void }) {
  const ideas = ideasNow(s).filter((v) => !withOrders(s).some((a) => a.defId === v.id));
  const busy = running(withOrders(s)).some((a) => isVenture(a.defId));
  return (
    <section className="ventures" data-testid="ventures">
      <h2>New ventures</h2>
      <p className="small muted">
        {busy ? 'One at a time: finish or kill the one you have first.' : 'Pay R&D to invent a whole new business. It takes over a year and it can fail. It works more often with a strong CTO and a full R&D team, and pays more the earlier you start.'}
      </p>
      {ideas.map((v) => (
        <Idea key={v.id} s={s} v={v} onStart={() => onStart(v.id)} />
      ))}
      {ideas.length === 0 ? <p className="small muted">The labs have no new ideas left.</p> : null}
    </section>
  );
}
