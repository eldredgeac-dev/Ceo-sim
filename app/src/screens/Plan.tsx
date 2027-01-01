import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import {
  BONUS_STEPS,
  CULTURE_LABEL,
  CULTURE_SPEND,
  CULTURE_STEPS,
  EQUITY_STEPS,
  MARKET_RAISE,
  RAISE_STEPS,
  equityPosition,
  peopleWorth,
  planCost,
  planOutlook,
  samePlan,
  type AnnualPlan,
} from '../../../game/workforce';
import { execEffects } from '../../../game/execs';
import { money, moneyDelta, moneyUnit, pct, pctDelta, ptsDelta, quarterLabel } from '../../../game/format';
import { TalentNote } from '../components/Talent';
import { Icon, Row, Voice } from '../components/bits';

const pct1 = (x: number) => `${+(x * 100).toFixed(1)}%`;

/** A − value + stepper on a 44px grid, like the segmented controls. */
export function Stepper({ label, value, onDown, onUp, canDown, canUp, testId }: { label: string; value: string; onDown: () => void; onUp: () => void; canDown: boolean; canUp: boolean; testId?: string }) {
  return (
    <div className="stepper" data-testid={testId}>
      <button className="seg" aria-label={`Less ${label}`} disabled={!canDown} onClick={onDown}>
        −
      </button>
      <span className="stepper-value">{value}</span>
      <button className="seg" aria-label={`More ${label}`} disabled={!canUp} onClick={onUp}>
        +
      </button>
    </div>
  );
}

/** A change against the CHRO's plan, when there is one. */
const against = (d: number, upIsGood: boolean, unit: string) =>
  d === 0 ? null : (
    <span className={d > 0 === upIsGood ? 'gain' : 'loss'}>
      {' '}
      {d > 0 ? '+' : '−'}
      {Math.abs(d)}
      {unit}
    </span>
  );

/** What the CHRO says about the year ahead, from the state of the workforce. */
function chroBrief(s: Session): string {
  const w = s.workforce;
  const last = s.people.at(-1);
  const eq = equityPosition(w, s.state, s.quarter);
  const market = MARKET_RAISE[s.state.regime];
  const bits: string[] = [];
  bits.push(`Morale is ${Math.round(w.morale)}${last ? `, and we are losing ${pct(last.attrition)} of our people a year` : ''}.`);
  const gap = w.payIndex - 1;
  bits.push(Math.abs(gap) < 0.005 ? `Pay is at market; the market raise this year is ${pct1(market)}.` : `Pay is ${pct1(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} market; the market raise this year is ${pct1(market)}.`);
  if (eq.underwater > 0.3) bits.push(`${Math.round(eq.underwater * 100)}% of unvested grants are underwater, so they hold people less than they should.`);
  bits.push('My plan keeps pay near the market and the grants at the usual size.');
  return bits.join(' ');
}

export function Plan({ session, onBack, onLock }: { session: Session; onBack: () => void; onLock: (p: AnnualPlan) => void }) {
  const s = session;
  const base = s.planDefault;
  const [plan, setPlan] = useState<AnnualPlan>(s.plan);
  const set = (p: Partial<AnnualPlan>) => setPlan({ ...plan, ...p });
  const cost = useMemo(() => planCost(s.workforce, s.state, s.quarter, plan), [s, plan]);
  const cost0 = useMemo(() => planCost(s.workforce, s.state, s.quarter, base), [s, base]);
  const out = useMemo(() => planOutlook(s.workforce, s.state, s.quarter, plan, execEffects(s.team, s.quarter)), [s, plan]);
  const out0 = useMemo(() => planOutlook(s.workforce, s.state, s.quarter, base, execEffects(s.team, s.quarter)), [s, base]);
  const eq = equityPosition(s.workforce, s.state, s.quarter);
  const revenue = s.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0) * 4;
  const cash = cost.payroll + cost.bonus + cost.culture - (cost0.payroll + cost0.bonus + cost0.culture);
  const stepIn = (steps: readonly number[], x: number, by: number) => {
    const i = steps.findIndex((v) => Math.abs(v - x) < 1e-9);
    return steps[Math.min(steps.length - 1, Math.max(0, (i < 0 ? 0 : i) + by))]!;
  };
  const market = MARKET_RAISE[s.state.regime];
  const isDefault = samePlan(plan, base);
  const worth = peopleWorth(out.quality, out.morale);

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Annual plan · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page">
        <h1>Year {Math.floor(s.quarter / 4) + 1} people plan</h1>
        <p className="small muted">Set once a year and runs all year. The CHRO’s plan is filled in: change what you want, or keep it.</p>
        <section className="voices" style={{ padding: 0 }}>
          <Voice who="chro">{chroBrief(s)}</Voice>
        </section>

        <div className="panel"><TalentNote session={s} /></div>

        <h2>Pay</h2>
        <div className="panel">
          <div className="plan-row">
            <div className="plan-label">
              <div className="t">Merit raise</div>
              <div className="s">Market this year: {pct1(market)}</div>
            </div>
            <Stepper
              label="raise"
              testId="plan-raise"
              value={pct1(plan.raise)}
              canDown={plan.raise > RAISE_STEPS[0]!}
              canUp={plan.raise < RAISE_STEPS.at(-1)!}
              onDown={() => set({ raise: stepIn(RAISE_STEPS, plan.raise, -1) })}
              onUp={() => set({ raise: stepIn(RAISE_STEPS, plan.raise, 1) })}
            />
          </div>
          <div className="plan-block">
            <div className="small muted">Bonus pool, share of target. A bigger pool lifts morale and holds people; a smaller one saves cash.</div>
            <div className="segmented" style={{ gridTemplateColumns: `repeat(${BONUS_STEPS.length}, minmax(0, 1fr))` }} role="group" aria-label="Bonus pool">
              {BONUS_STEPS.map((b) => (
                <button key={b} className="seg" aria-pressed={plan.bonus === b} onClick={() => set({ bonus: b })}>
                  {Math.round(b * 100)}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <h2>Equity</h2>
        <div className="panel">
          <div className="plan-block">
            <div className="small muted">New grants, share of revenue (industrial norm 0.9%)</div>
            <div className="segmented" style={{ gridTemplateColumns: `repeat(${EQUITY_STEPS.length}, minmax(0, 1fr))` }} role="group" aria-label="Equity pool" data-testid="plan-equity">
              {EQUITY_STEPS.map((e) => (
                <button key={e} className="seg" aria-pressed={plan.equity === e} onClick={() => set({ equity: e })}>
                  {e === 0 ? 'None' : pct1(e)}
                </button>
              ))}
            </div>
            <div className="small muted">Grants hold people but cost stock comp and new shares. A grant that goes underwater holds much less.</div>
          </div>
          {eq.underwater > 0.05 ? (
            <div className="plan-block">
              <button className="seg plan-toggle" aria-pressed={plan.refresh} onClick={() => set({ refresh: !plan.refresh })} data-testid="plan-refresh">
                {plan.refresh ? 'Refresh grant included' : 'Add a refresh grant'}
              </button>
              <div className="small muted">
                {Math.round(eq.underwater * 100)}% of unvested grants are underwater. A refresh restores their hold: {money(cost.refresh || planCost(s.workforce, s.state, s.quarter, { ...plan, refresh: true }).refresh)} of new grants.
              </div>
            </div>
          ) : null}
        </div>

        <h2>Culture and training</h2>
        <div className="panel">
          <div className="plan-block">
            <div className="segmented" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="group" aria-label="Culture and training">
              {CULTURE_STEPS.map((c) => (
                <button key={c} className="seg" aria-pressed={plan.culture === c} onClick={() => set({ culture: c })}>
                  {CULTURE_LABEL[c]}
                </button>
              ))}
            </div>
            <div className="small muted">Training, managers and the things that make people stay. Invest lifts morale and talent; lean saves {money(0.5 * CULTURE_SPEND * revenue)} a year and wears them down.</div>
          </div>
        </div>

        <section className="impact" aria-label="What the plan costs" data-testid="plan-impact" style={{ margin: '16px 0 0' }}>
          <Row label="Morale in a year">
            {Math.round(out.morale)}
            {against(Math.round(out.morale) - Math.round(out0.morale), true, '')}
          </Row>
          <Row label="People leaving a year">
            {pct(out.attrition)}
            {against(Math.round(100 * out.attrition) - Math.round(100 * out0.attrition), false, ' pts')}
          </Row>
          <div className="feeds small" data-testid="people-feed">
            Morale {Math.round(out.morale)} and talent {Math.round(100 * out.quality)} would be worth <strong className={worth.sales >= 0 ? 'gain' : 'loss'}>{pctDelta(worth.sales)}</strong> of sales and <strong className={worth.margin >= 0 ? 'gain' : 'loss'}>{ptsDelta(worth.margin)}</strong> of gross margin against an ordinary company, with {pct(out.attrition)} of people quitting a year.
          </div>
          <Row label="Cash cost vs the CHRO’s plan">
            <span className={cash >= moneyUnit() / 2 ? 'loss' : cash <= -moneyUnit() / 2 ? 'gain' : ''}>{Math.abs(cash) < moneyUnit() / 2 ? 'Same' : `${moneyDelta(cash)} a year`}</span>
          </Row>
          <Row label="New grants (stock comp)">
            {money(cost.grants + cost.refresh)} · {pct1((cost.grants + cost.refresh) / revenue)} of revenue
          </Row>
          <Row label="Dilution from new grants">{pct1(cost.dilution)}</Row>
        </section>
      </div>
      <div className="spacer" />
      <div className="btn-row">
        <button className="btn btn-outline" onClick={() => setPlan(base)} disabled={isDefault} data-testid="plan-default">
          CHRO’s plan
        </button>
        <button className="btn btn-primary" onClick={() => onLock(plan)} data-testid="plan-lock">
          Lock in the plan
        </button>
      </div>
    </>
  );
}
