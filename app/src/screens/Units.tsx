import { CustomerNote } from '../components/Size';
import { useMemo } from 'react';
import { shortOf } from '../../../game/units';
import { forecast, type Session } from '../../../game/session';
import { POSTURES, STAGE_LABEL, asRead, buAdvice, buStats, budgetShift, isReviewQuarter, postureDef, postureFit, stageNow, type BuStats, type Posture } from '../../../game/bu';
import { money, moneyDelta, multiple, pct, pctDelta, quarterLabel, quarterTag } from '../../../game/format';
import { exitLines, leftover, leftoverCost, setExit, type ExitPlan } from '../../../game/exits';
import { heldUnits } from '../../../engine/portfolio';
import { RunBy } from '../components/Presidents';
import { presidentAdvice } from '../../../game/presidents';
import { isHidden } from '../../../game/unitread';
import { UnitClues } from './Offer';
import { postureStrategyFit, strategyNow } from '../../../game/strategy';
import { FitTag } from '../components/MainStrategy';
import { IndustryNote } from '../components/Industry';
import { ExitPanel } from '../components/ExitPanel';
import { ExecAvatar, Icon, Voice } from '../components/bits';

function Stats({ b }: { b: BuStats }) {
  // A young unit is priced mostly on its sales, so its profits' multiple says little.
  const onSales = b.young > 0.5 * b.value;
  const cells: [string, string, string?][] = [
    [b.growth === null ? 'Revenue so far' : 'Revenue', money(b.revenue)],
    ['Growth', b.growth === null ? 'New' : pctDelta(b.growth), b.growth !== null && b.growth < 0 ? 'loss' : 'gain'],
    ['Op. margin', pct(b.operatingMargin, 1)],
    ['ROIC', pct(b.roic, 1)],
    ['Plant per $1', `$${b.capitalIntensity.toFixed(2)}`],
    ['Street pays', onSales ? `${multiple(b.value / Math.max(1, b.revenue))} sales` : multiple(b.multiple)],
  ];
  return (
    <div className="bu-stats">
      {cells.map(([k, v, c]) => (
        <div key={k}>
          <div className="stat-label">{k}</div>
          <div className={`bu-value ${c ?? ''}`}>{v}</div>
        </div>
      ))}
    </div>
  );
}

/** The business units on the Company tab: one card each. */
export function UnitCards({ session, onReview }: { session: Session; onReview: () => void }) {
  const s = session;
  const stats = useMemo(() => buStats(s.state), [s]);
  const open = s.phase === 'briefing' && isReviewQuarter(s.quarter);
  const gone = exitLines(s);
  return (
    <>
      <h2>Business units</h2>
      {stats.map((b) => {
        const u = s.state.units.find((x) => x.id === b.id)!;
        const prices = u.priceIndex / (s.start?.state.units.find((x) => x.id === b.id)?.priceIndex ?? 1) - 1;
        const book = s.book[b.id]!;
        const posture = open ? s.postures[b.id]! : book.posture;
        // The stage is read once a year, at the review.
        const stage = stageNow(s, b.id);
        return (
          <div className="panel bu-card" key={b.id} data-testid="bu-card" data-unit={b.id}>
            <div className="bu-head">
              <span className="unit-head">{b.name}</span>
              <span className={`chip stage-${stage}`} data-testid="bu-stage">
                {STAGE_LABEL[stage]}
              </span>
            </div>
            <Stats b={b} />
            <IndustryNote session={s} unitId={b.id} />
            <RunBy session={s} unitId={b.id} posture={posture} />
            <FitTag session={s} read={postureStrategyFit(strategyNow(s), posture, stage)} quiet />
            <div className="small muted bu-foot">
              {pct(b.share)} of revenue. {Math.abs(prices) < 0.0005 ? 'Prices are where you found them.' : `Prices ${pctDelta(prices)} since you started.`} Posture: <strong data-testid="bu-posture">{postureDef(posture).label}</strong>
              {book.since >= 0 && posture === book.posture ? ` since ${quarterTag(book.since)}` : ''}
              {posture === 'exit' ? ', and still yours' : ''}.
              {s.state.minority?.unitId === b.id ? ` The public owns ${pct(s.state.minority.share)} of it.` : ''}
            </div>
          </div>
        );
      })}
      {gone.length ? (
        <div className="panel" data-testid="exits-done">
          {gone.map((x) => (
            <div className="impact-row" key={`${x.unitId}-${x.quarter}`}>
              <span>{x.text}</span>
              <span className="muted nowrap">{quarterTag(x.quarter)}</span>
            </div>
          ))}
        </div>
      ) : null}
      <p className="small muted">Last four quarters; growth is the latest quarter against a year ago, as if you had always owned what you own now. Margin and ROIC are before corporate costs. “Street pays” is the EV/EBITDA multiple of the unit on its own, or a multiple of sales while a new unit is too young for profits.</p>
      {open ? (
        <button className="card-link" onClick={onReview} data-testid="bu-review-link">
          <div>
            <div className="t">Annual unit review</div>
            <div className="s">Set each unit’s posture for the year</div>
          </div>
          {Icon.chevron}
        </button>
      ) : (
        <p className="small muted">You set each unit’s posture at the annual review, every Q1.</p>
      )}
    </>
  );
}

/** The exits about to happen, for the button: "sell Consumer". */
function leaving(s: Session): string {
  const verbs = { sell: 'sell', spin: 'spin off', ipo: 'list part of', split: 'split' } as const;
  return heldUnits(s.state)
    .flatMap((u) => (s.postures[u.id] === 'exit' && s.exits[u.id] ? [`${verbs[s.exits[u.id]!.route]} ${shortOf(u.id)}`] : []))
    .join(', ');
}

const plus = (x: number) => (Math.abs(x) < 0.5 ? 'no change' : moneyDelta(x));

/** The annual business-unit review: a posture for each unit. */
export function UnitReview({ session, onBack, onSet, onSession }: { session: Session; onBack: () => void; onSet: (unitId: string, p: Posture) => void; onSession: (s: Session) => void }) {
  const s = session;
  const stats = useMemo(() => buStats(s.state), [s.state]);
  // A year of EPS with the postures as set, against every unit on Maintain.
  // Read the way the team reads the units, so the number gives away nothing they don't know.
  const eps = useMemo(() => {
    const s = asRead(session);
    const flat = Object.fromEntries(s.state.units.map((u) => [u.id, 'maintain' as const]));
    const base = forecast({ ...s, postures: flat, exits: {}, cutLeftover: undefined }, s.cards).eps4;
    return forecast(s, s.cards).eps4 / base - 1;
  }, [session]);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Annual unit review · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page">
        <h1>Which units get the money?</h1>
        <p className="small muted">
          Set once a year. The same posture pays in one unit and costs in another. Go by the numbers and by what your team tells you, and remember they can be wrong. Budgets move over about a year, growth and margin over two. The Street values the company as the sum of its units, so a mix that grows faster and earns more is worth a higher multiple.
        </p>
        {stats.map((b) => {
          const posture = s.postures[b.id]!;
          const def = postureDef(posture);
          const x = budgetShift(s.state, s.policy, b.id, posture);
          const advice = buAdvice(s, b.id);
          const hidden = isHidden(s.state.config.units.find((u) => u.id === b.id));
          const other = presidentAdvice(s, b.id);
          const boss = s.team.presidents?.[b.id];
          const fit = postureFit(posture, stageNow(s, b.id), s.book[b.id]!.margin, !hidden);
          return (
            <section className="panel bu-card" key={b.id} aria-label={b.name} data-testid="review-unit" data-unit={b.id}>
              <div className="bu-head">
                <span className="unit-head">{b.name}</span>
                <span className={`chip stage-${stageNow(s, b.id)}`}>{STAGE_LABEL[stageNow(s, b.id)]}</span>
              </div>
              <Stats b={b} />
              <UnitClues session={s} id={b.id} />
              <CustomerNote session={s} unitId={b.id} posture={posture} />
              <IndustryNote session={s} unitId={b.id} />
              <Voice who={advice.who}>
                {postureDef(advice.posture).label}. {advice.text}
              </Voice>
              {other && boss && other.posture !== advice.posture ? (
                <div className="voice" data-testid="disagrees">
                  <ExecAvatar e={boss} size={36} />
                  <div className="quote">
                    <span className="who">{boss.name}, runs it, and disagrees</span>
                    {postureDef(other.posture).label}. {other.text}
                  </div>
                </div>
              ) : null}
              <div className="segmented postures" role="group" aria-label={`Posture for ${b.name}`}>
                {POSTURES.map((p) => (
                  <button key={p.id} className="seg" aria-pressed={posture === p.id} onClick={() => onSet(b.id, p.id)} data-testid={`posture-${p.id}`}>
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="small">{posture === 'maintain' && b.growth === null ? 'Keeps to the launch plan: it grows, and its losses shrink as it does.' : def.blurb}</p>
              <FitTag session={s} read={postureStrategyFit(strategyNow(s), posture, stageNow(s, b.id))} />
              {posture === 'exit' ? null : <RunBy session={s} unitId={b.id} posture={posture} />}
              {posture === 'exit' ? <ExitPanel session={s} unitId={b.id} name={b.name} onExit={(x: ExitPlan | undefined) => onSession(setExit(s, b.id, x))} /> : null}
              {fit && posture !== 'exit' ? (
                <p className={`small ${fit.good === undefined ? 'muted' : fit.good ? 'gain' : 'loss'}`} data-testid="posture-fit">
                  {fit.text}
                </p>
              ) : null}
              {posture === 'exit' || posture === 'maintain' ? null : <p className="small muted bu-foot" data-testid="budget-shift">
                A year, against Maintain: R&amp;D {plus(x.rd)}, capex {plus(x.capex)}, marketing {plus(x.marketing)}
                {x.charge && s.book[b.id]!.posture !== 'fix' ? `, and a ${money(x.charge)} charge this quarter` : ''}.
              </p>}
            </section>
          );
        })}
        {leftover(s) > 1 ? (
          <section className="panel bu-card" data-testid="leftover">
            <div className="unit-head">Leftover overhead</div>
            <p className="small">You still pay {money(leftover(s))} a year for head-office work that belonged to a unit you no longer own.</p>
            <button className="seg exit-cut" aria-pressed={!!s.cutLeftover} onClick={() => onSession({ ...s, cutLeftover: s.cutLeftover ? undefined : true })} data-testid="cut-leftover">
              {s.cutLeftover ? '✓ ' : ''}Cut it for {money(leftoverCost(s))}
            </button>
          </section>
        ) : null}
        <div className="panel impact-row bu-total">
          <span>EPS, next 4 quarters, against all on Maintain</span>
          <strong className={eps >= 0.0005 ? 'gain' : eps <= -0.0005 ? 'loss' : ''} data-testid="review-eps">
            {Math.abs(eps) < 0.0005 ? 'No change' : pctDelta(eps)}
          </strong>
        </div>
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onBack} data-testid="review-done">
          {leaving(s) ? `Lock in, and ${leaving(s)}` : 'Lock in for the year'}
        </button>
      </div>
    </>
  );
}
