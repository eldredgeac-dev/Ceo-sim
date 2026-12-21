import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import {
  BONUS_STEPS,
  CULTURE_LABEL,
  CULTURE_STEPS,
  DIVISIONS,
  EQUITY_STEPS,
  MARKET_RAISE,
  RAISE_STEPS,
  STAFF_MAX,
  STAFF_MIN,
  divisionMorale,
  equityPosition,
  need,
  planCost,
  samePlan,
  type AnnualPlan,
  type DivId,
} from '../../../game/workforce';
import { money, moneyDelta, pct, quarterLabel } from '../../../game/format';
import { Icon, Row, Voice } from '../components/bits';

const pct1 = (x: number) => `${+(x * 100).toFixed(1)}%`;
const k = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : Math.round(n).toLocaleString('en-US'));

/** A − value + stepper on a 44px grid, like the segmented controls. */
function Stepper({ label, value, onDown, onUp, canDown, canUp, testId }: { label: string; value: string; onDown: () => void; onUp: () => void; canDown: boolean; canUp: boolean; testId?: string }) {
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

/** What the CHRO says about the year ahead, from the state of the workforce. */
function chroBrief(s: Session): string {
  const w = s.workforce;
  const last = s.people.at(-1);
  const eq = equityPosition(w, s.state, s.quarter);
  const market = MARKET_RAISE[s.state.regime];
  const bits: string[] = [];
  bits.push(`Morale is ${Math.round(w.morale)}${last ? ` and ${pct(last.attrition)} of people left last year at that rate` : ''}.`);
  const gap = w.payIndex - 1;
  bits.push(Math.abs(gap) < 0.005 ? `Pay is at market; the market raise this year is ${pct1(market)}.` : `Pay is ${pct1(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} market; the market raise this year is ${pct1(market)}.`);
  if (eq.underwater > 0.3) bits.push(`${Math.round(eq.underwater * 100)}% of unvested grants are underwater, so they hold people less than they should.`);
  if (w.systems < 0.95) bits.push('IT systems are falling behind.');
  if (w.controls < 0.95) bits.push('Finance controls are stretched.');
  bits.push('My plan keeps every team at full strength and pay at market.');
  return bits.join(' ');
}

export function Plan({ session, onBack, onLock }: { session: Session; onBack: () => void; onLock: (p: AnnualPlan) => void }) {
  const s = session;
  const base = s.planDefault;
  const [plan, setPlan] = useState<AnnualPlan>(s.plan);
  const set = (p: Partial<AnnualPlan>) => setPlan({ ...plan, ...p });
  const staff = (id: DivId, by: number) =>
    set({ staffing: { ...plan.staffing, [id]: Math.round(Math.min(STAFF_MAX, Math.max(STAFF_MIN, plan.staffing[id] + by)) * 100) / 100 } });
  const cost = useMemo(() => planCost(s.workforce, s.state, s.quarter, plan), [s, plan]);
  const cost0 = useMemo(() => planCost(s.workforce, s.state, s.quarter, base), [s, base]);
  const eq = equityPosition(s.workforce, s.state, s.quarter);
  const revenue = s.state.units.reduce((a, u) => a + u.quarterlyRevenue, 0) * 4;
  const cash = cost.payroll + cost.bonus + cost.culture - (cost0.payroll + cost0.bonus + cost0.culture);
  const stepIn = (steps: readonly number[], x: number, by: number) => {
    const i = steps.findIndex((v) => Math.abs(v - x) < 1e-9);
    return steps[Math.min(steps.length - 1, Math.max(0, (i < 0 ? 0 : i) + by))]!;
  };
  const market = MARKET_RAISE[s.state.regime];
  const isDefault = samePlan(plan, base);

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

        <h2>Headcount</h2>
        <div className="panel" data-testid="plan-headcount">
          {DIVISIONS.map((d) => {
            const n = need(s.state, d.id);
            const x = plan.staffing[d.id];
            const now = s.workforce.divisions[d.id];
            return (
              <div className="plan-row" key={d.id} data-testid="plan-division" data-div={d.id}>
                <div className="plan-label">
                  <div className="t">{d.name}</div>
                  <div className="s">
                    {k(n * x)} people · morale {Math.round(divisionMorale(s.workforce, d.id))} · {d.drives}
                  </div>
                </div>
                <Stepper
                  label={`${d.short} headcount`}
                  value={`${Math.round(x * 100)}%`}
                  canDown={x > STAFF_MIN + 1e-9}
                  canUp={x < STAFF_MAX - 1e-9}
                  onDown={() => staff(d.id, -0.05)}
                  onUp={() => staff(d.id, 0.05)}
                />
                {Math.abs(now.headcount - n) / n > 0.02 ? <div className="plan-note small muted">Now {Math.round((now.headcount / n) * 100)}% staffed.</div> : null}
              </div>
            );
          })}
          <div className="small muted plan-foot">100% = what the business needs at today’s volume. Under it, people are overworked and output falls off fast; over it, each extra hire adds less. Sales and R&amp;D set those teams’ spend. Cutting IT or G&amp;A saves money now and shows up in a year or two.</div>
        </div>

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
            <div className="small muted">Bonus pool, share of target</div>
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
            <div className="small muted">Grants hold people (most in R&amp;D, IT and sales) but cost stock comp and new shares. A grant that goes underwater holds much less.</div>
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
            <div className="small muted">Training, managers and the things that make people stay. Invest lifts morale and talent; lean saves {money(0.6 * 0.004 * revenue)} a year and wears them down.</div>
          </div>
        </div>

        <section className="impact" aria-label="What the plan costs" data-testid="plan-impact" style={{ margin: '16px 0 0' }}>
          <Row label="Cash cost vs the CHRO’s plan">
            <span className={cash > 0.5 ? 'loss' : cash < -0.5 ? 'gain' : ''}>{Math.abs(cash) < 0.5 ? 'Same' : `${moneyDelta(cash)} a year`}</span>
          </Row>
          <Row label="New grants (stock comp)">
            {money(cost.grants + cost.refresh)} · {pct1((cost.grants + cost.refresh) / revenue)} of revenue
          </Row>
          <Row label="Dilution from new grants">{pct1(cost.dilution)}</Row>
          {cost.severance > 0.5 ? <Row label="Severance (one-off)">{money(cost.severance)}</Row> : null}
          <Row label="Headcount">
            {k(s.workforce ? DIVISIONS.reduce((a, d) => a + s.workforce.divisions[d.id].headcount, 0) : 0)} to {k(cost.headcount)}
          </Row>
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
