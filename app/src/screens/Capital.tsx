import { Tip } from '../components/Tip';
import { grain, open as unlocked } from '../../../game/size';
import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import {
  CAPEX_STEPS,
  DIVIDEND_STEPS,
  OFFERING_EXTRA,
  ON_PLAN,
  RATING_TARGETS,
  STEP,
  capitalSummary,
  dividendAt,
  dividendNow,
  fit,
  isCapitalQuarter,
  limits,
  marketCap,
  modernGain,
  ratingCost,
  runRate,
  sameCapital,
  unitCapex,
  withFlex,
  saleRead,
  yearView,
  type CapitalCheck,
  type CapitalPlan,
  type YearView,
} from '../../../game/allocation';
import { agencyNote, capitalView } from '../../../game/capital';
import { planRoom } from '../../../game/authorization';
import { fullYear } from '../../../game/yearguide';
import { stockDiscount } from '../../../game/mna';
import { CASH_LINE, cfoCashCall } from '../../../game/treasury';
import { creditRating, debtMultiple, dollars, halfCent, money, pct, quarterLabel } from '../../../game/format';
import { Icon, Voice } from '../components/bits';
import { Agency, AuthBar, BuyCaseView, BuybackScore, CashCheck, MaturityLadder, SourcesAndUses, changed, coverText, saleTerms } from '../components/Capital';
import { capitalFit, dealsLately, strategyNow } from '../../../game/strategy';
import { FitTag } from '../components/MainStrategy';
import { Stepper } from './Plan';

const cash = (x: number) => (x === 0 ? 'None' : money(x));
const signed = (x: number) => (x === 0 ? 'Hold' : x === -1 ? 'Stop' : `${x > 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`);
/** Bigger steps for bigger amounts, so nothing takes twenty taps. */
const stepOf = (x: number) => (Math.abs(x) >= 1000 ? 5 * STEP : Math.abs(x) >= 400 ? 2 * STEP : STEP);
const upBig = (x: number) => (x < 0 && -x > 400 ? x + 2 * STEP : x + stepOf(x));
const downBig = (x: number) => (x > 400 ? x - (x > 1000 ? 5 * STEP : 2 * STEP) : x - stepOf(x));

/** What the CFO makes of the year's cash, in the same numbers as the chart of the draft. */
function brief(s: Session, draft: YearView): string {
  const v = (id: string) => [...draft.sources, ...draft.uses].find((x) => x.id === id)?.v ?? 0;
  const left = v('operations') - v('capex') - v('dividends');
  const call = cfoCashCall(s);
  const p = s.capitalDefault;
  const had = capitalView(s.state).rating;
  const worse = draft.leverage > capitalView(s.state).leverage && creditRating(draft.leverage) !== had;
  const next =
    call === 'buyback'
      ? `Debt is comfortable, so my draft ${p.buyback > left + 25 ? 'adds some of the cash we hold and ' : ''}buys back ${money(p.buyback)} of stock.`
      : call === 'paydown'
        ? `Debt comes first, so my draft repays ${money(-p.debt)}.`
        : 'With the economy this weak, my draft keeps it as cash.';
  return `The business should bring in about ${money(v('operations'))} this year. The plants take ${money(v('capex'))} and the dividend ${money(v('dividends'))}, which leaves ${money(Math.max(0, left))}. ${next}${worse ? ` It would likely cost us our ${had} rating.` : ''}`;
}

export function Capital({ session, onBack, onSet, onCheck, onAsk }: { session: Session; onBack: () => void; onSet: (p: CapitalPlan) => void; onCheck: (c: CapitalCheck) => void; onAsk: (next: Session) => void }) {
  const s = session;
  const open = isCapitalQuarter(s.quarter);
  const bonds = unlocked(s, 'bonds');
  // Steps follow the size of the company.
  const k = grain(s.state);
  const up = (x: number) => k * upBig(x / k);
  const down = (x: number) => k * downBig(x / k);
  const [draft, setDraft] = useState<CapitalPlan>(s.capital);
  const plan = open ? draft : s.capital;
  const set = (p: Partial<CapitalPlan>) => setDraft(fit(s.state, { ...draft, ...p }, planRoom(s)));
  const room = planRoom(s);
  /** The CFO redrafts on what the board said; a plan of your own stays, inside the new limit. */
  const asked = (next: Session) => {
    onAsk(next);
    setDraft(sameCapital(draft, s.capitalDefault) ? next.capitalDefault : fit(next.state, draft, planRoom(next)));
  };
  const drafted = useMemo(() => ({ ...s, capital: plan }), [s, plan]);
  const now = withFlex(s);
  const view = useMemo(() => yearView(s, plan), [s, plan]);
  const base = useMemo(() => yearView(s, s.capitalDefault), [s]);
  // The CFO's full-year number, as on the guidance page.
  const eps = useMemo(() => fullYear({ ...s, capital: plan }).mid, [s, plan]);
  const baseEps = useMemo(() => fullYear({ ...s, capital: s.capitalDefault }).mid, [s]);
  const max = limits(s.state, plan.rating);
  const note = agencyNote(s.state, view.leverage);
  const d = dividendAt(s.state, plan.dividend);
  const read = saleRead(s, plan);
  const forced = dividendNow(s.state, s.policy, plan.dividend).forced;
  const year = Math.floor(s.quarter / 4) + 1;
  const steps = DIVIDEND_STEPS;
  const at = steps.findIndex((x) => Math.abs(x - plan.dividend) < 1e-9);
  const rating = creditRating(view.leverage);
  const works = capitalFit(strategyNow(s), plan, s.state, dealsLately(s.deals, s.quarter));
  const net = (read?.dilution ?? 0) - (plan.buyback - view.short) / marketCap(s.state);
  const c = capitalView(s.state);

  const summary = (
    <div className="capital-sum" data-testid="capital-summary" aria-live="polite">
      <div>
        <span className="stat-label">Year-end debt</span>
        <strong>
          {debtMultiple(view.leverage)} <span className={rating === c.rating ? 'muted' : view.leverage > c.leverage ? 'loss' : 'gain'}>{rating === c.rating ? rating : `${c.rating} → ${rating}`}</span>
        </strong>
      </div>
      <div>
        <span className="stat-label">{plan.deals > 0 ? 'Spare after deals' : 'Spare cash left'}</span>
        <strong>{money(Math.max(0, view.spare - plan.deals))}</strong>
      </div>
      <div>
        <span className="stat-label">{open && Math.abs(eps - baseEps) >= halfCent() ? 'EPS vs CFO’s plan' : 'EPS this year'}</span>
        <strong>
          {dollars(eps)}
          {open && Math.abs(eps - baseEps) >= halfCent() ? <span className={eps > baseEps ? 'gain' : 'loss'}> {eps > baseEps ? '+' : '−'}{dollars(Math.abs(eps - baseEps)).slice(1)}</span> : null}
        </strong>
      </div>
    </div>
  );

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">
          {open ? 'Annual capital plan' : 'Capital check'} · {quarterLabel(s.quarter)}
        </div>
      </header>
      <div className="page capital-page">
        <Tip id="capital" />
        <h1>{open ? `Where Year ${year}’s cash goes` : `Year ${year} capital plan`}</h1>
        {open ? (
          <section className="voices" style={{ padding: 0, margin: 0 }}>
            <Voice who="cfo">{brief(s, base)}</Voice>
          </section>
        ) : null}
        {open ? null : <CashCheck session={s} view={view} onCheck={onCheck} onAsk={onAsk} />}

        <h2>{open ? 'The year on this plan' : 'The year so far, and what is left'}</h2>
        {open ? null : <p className="small muted" data-testid="plan-now">The plan now: {capitalSummary(now.capital)}.</p>}
        <SourcesAndUses view={view} />
        {!open && view.short > 25 ? <p className="small loss">{shortText(now.capital, view)}</p> : null}

        {open ? (
          <>
            <h2>For your shareholders</h2>
            <div className="panel">
              <div className="plan-row">
                <div className="plan-label">
                  <div className="t">Dividend</div>
                  <div className="s">
                    {dollars(4 * d.perShare)} a share, {Number.isFinite(d.payout) ? `${pct(d.payout)} of earnings` : 'with no earnings to pay it'}
                  </div>
                </div>
                <Stepper label="dividend" testId="cap-dividend" value={signed(plan.dividend)} canDown={at > 0} canUp={at < steps.length - 1} onDown={() => set({ dividend: steps[at - 1]! })} onUp={() => set({ dividend: steps[at + 1]! })} />
                {forced ? (
                  <div className="plan-note small loss">At this debt and these earnings the board will halve it, whatever you plan.</div>
                ) : plan.dividend < 0 ? (
                  <div className="plan-note small loss" data-testid="cut-warning">
                    A cut is the one thing income holders never forgive: the P/E falls at once, and so does your credibility.
                  </div>
                ) : d.payout > 0.6 ? (
                  <div className="plan-note small">Over 60% of earnings, a weak year could force a cut.</div>
                ) : null}
              </div>
              <div className="plan-row">
                <div className="plan-label">
                  <div className="t">Buybacks</div>
                  <div className="s">{plan.buyback ? `About ${pct(plan.buyback / marketCap(s.state), 1)} of your shares, a quarter at a time` : 'None this year'}</div>
                </div>
                <Stepper label="buybacks" testId="cap-buyback" value={cash(plan.buyback)} canDown={plan.buyback > 0} canUp={plan.buyback < room - 0.5} onDown={() => set({ buyback: Math.max(0, down(plan.buyback)) })} onUp={() => set({ buyback: up(plan.buyback) })} />
                {works.payout ? <div className="plan-note"><FitTag session={s} read={works.payout} /></div> : null}
                <div className="plan-note"><BuyCaseView session={drafted} view={view} /></div>
                {coverText(s, plan) ? <div className="plan-note small muted" data-testid="cover-note">{coverText(s, plan)}</div> : null}
                {view.short > 25 ? (
                  <div className="plan-note small loss" data-testid="buyback-short">
                    {shortText(plan, view)}
                  </div>
                ) : null}
              </div>
              <AuthBar session={s} onAsk={asked} />
            </div>
            <BuybackScore session={s} />

            <h2>For the business</h2>
            <div className="panel">
              <div className="plan-block">
                <div className="plan-label">
                  <div className="t">Capital spending</div>
                  <div className="s">
                    {plan.capex > 1
                      ? `Newer machines add about ${(modernGain(plan.capex) * 400).toFixed(2)} points of margin over the year. Part of it fades.`
                      : plan.capex < 1
                        ? 'Frees cash now. Plants fall behind, and orders go elsewhere when demand is strong.'
                        : 'Keeps the plants current and growing with sales.'}
                  </div>
                </div>
                <div className="segmented" style={{ gridTemplateColumns: `repeat(${CAPEX_STEPS.length}, minmax(0, 1fr))` }} role="group" aria-label="Capital spending" data-testid="cap-capex">
                  {CAPEX_STEPS.map((x) => (
                    <button key={x} className="seg" aria-pressed={plan.capex === x} onClick={() => set({ capex: x })}>
                      {x === 1 ? 'Normal' : signed(x - 1)}
                    </button>
                  ))}
                </div>
                <FitTag session={s} read={works.capex} quiet />
              </div>
              <div className="plan-row">
                <div className="plan-label">
                  <div className="t">Kept for acquisitions</div>
                  <div className="s">{plan.deals ? 'The CFO won’t spend it. Bids still go up one company at a time.' : `Spare cash above ${money(CASH_LINE * grain(s.state))} repays debt when the year starts`}</div>
                </div>
                <Stepper label="acquisition cash" testId="cap-deals" value={cash(plan.deals)} canDown={plan.deals > 0} canUp={plan.deals < 5000} onDown={() => set({ deals: Math.max(0, down(plan.deals)) })} onUp={() => set({ deals: up(plan.deals) })} />
                {works.deals ? <div className="plan-note"><FitTag session={s} read={works.deals} /></div> : null}
              </div>
            </div>
          </>
        ) : (
          <BuybackScore session={s} />
        )}

        <h2>Debt and your credit rating</h2>
        <div className="panel">
          <Agency note={note} />
          {open ? (
            <>
              <div className="plan-block">
                <div className="small muted">The rating you promise to keep</div>
                <div className="segmented" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="group" aria-label="Target rating" data-testid="cap-rating">
                  {RATING_TARGETS.map((r) => (
                    <button key={r} className="seg" aria-pressed={plan.rating === r} onClick={() => set({ rating: r })}>
                      {r === 'none' ? 'No promise' : r}
                    </button>
                  ))}
                </div>
                <div className="small muted" data-testid="rating-cost">
                  {targetText(s, plan)}
                </div>
              </div>
              <div className="plan-row">
                <div className="plan-label">
                  <div className="t">{plan.debt < 0 ? 'Repay debt' : plan.debt > 0 ? 'Borrow' : 'Borrow or repay'}</div>
                  <div className="s">{plan.debt > 0 ? bonds ? `A new 10-year bond at ${pct(c.newBond, 1)}, sold this quarter` : `A bank loan at ${pct(c.loans.rate, 1)}. The rate floats` : plan.debt < 0 ? `Over the year, saving about ${money(-plan.debt * c.loans.rate)} of interest a year` : `You owe ${money(s.state.balance.debt)}. Tap − to repay some of it.`}</div>
                </div>
                <Stepper label="debt" testId="cap-debt" value={plan.debt < 0 ? `−${money(-plan.debt)}` : cash(plan.debt)} canDown={plan.debt > -max.repay} canUp={plan.debt < max.borrow} onDown={() => set({ debt: down(plan.debt) })} onUp={() => set({ debt: up(plan.debt) })} />
              </div>
            </>
          ) : null}
          <div className="plan-block">
            <div className="small muted">{bonds ? 'When your bonds come due' : 'Your loans'}</div>
            <MaturityLadder session={s} issue={open && bonds ? plan.debt : 0} />
          </div>
        </div>

        {open ? (
          <>
            <h2>Sell new stock</h2>
            <div className="panel">
              <div className="plan-row">
                <div className="plan-label">
                  <div className="t">Raise from investors</div>
                  <div className="s">{plan.equity ? saleTerms(s, plan) : `Up to ${money(max.equity)} this year`}</div>
                </div>
                <Stepper label="stock sale" testId="cap-equity" value={cash(plan.equity)} canDown={plan.equity > 0} canUp={plan.equity < max.equity} onDown={() => set({ equity: Math.max(0, down(plan.equity)) })} onUp={() => set({ equity: up(plan.equity) })} />
              </div>
              {plan.equity > 0 ? (
                <div className="plan-block">
                  <div className="segmented" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }} role="group" aria-label="How to sell">
                    {(['atm', 'offering'] as const).map((x) => (
                      <button key={x} className="seg two-line" aria-pressed={plan.sale === x} onClick={() => set({ sale: x })} data-testid={`cap-${x}`}>
                        {x === 'atm' ? 'Bit by bit' : 'All at once'}
                        <span>{x === 'atm' ? 'at market, can pause' : `${pct(stockDiscount(s) + OFFERING_EXTRA)} below the price`}</span>
                      </button>
                    ))}
                  </div>
                  {read ? (
                    <div className={`sale-read ${read.sentiment >= -0.004 ? 'good' : 'bad'}`} data-testid="sale-read" data-id={read.id}>
                      <strong>The Street will say: “{read.title}”</strong>
                      <span className="small">{read.text}</span>
                      <span className="small">
                        {pct(read.dilution, 1)} more shares, so every holder owns {pct(1 - 1 / (1 + read.dilution), 1)} less.{plan.buyback > 0 ? ` With your buybacks, the share count ends the year about ${pct(Math.abs(net), 1)} ${net > 0 ? 'higher' : 'lower'}.` : ''}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      <div className="spacer" />
      <div className="capital-foot">
        {summary}
        {open ? (
          <div className="btn-row">
            <button className="btn btn-outline" onClick={() => setDraft(s.capitalDefault)} disabled={sameCapital(plan, s.capitalDefault)} data-testid="capital-default">
              {sameCapital(plan, s.capitalDefault) ? 'On CFO’s plan' : 'CFO’s plan'}
            </button>
            <button className="btn btn-primary" onClick={() => onSet(plan)} data-testid="capital-lock">
              Set the plan
            </button>
          </div>
        ) : (
          <div className="btn-row">
            <button className="btn btn-outline" onClick={() => { onCheck({ ...ON_PLAN, kept: true }); if (!changed(s.capitalCheck)) onBack(); }} data-testid="check-keep">
              {changed(s.capitalCheck) ? 'Undo changes' : 'Keep the plan'}
            </button>
            <button className="btn btn-primary" onClick={onBack} data-testid="capital-done">
              Done
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/** Why part of the buyback won't happen: the cash runs out first, or debt gets too close to the limit. */
function shortText(p: CapitalPlan, v: YearView): string {
  const limit = v.spare < 50 ? 'then the cash runs out' : p.rating === 'none' ? 'then lenders block the rest' : `then debt gets too close to losing ${p.rating}`;
  return `Only ${money(p.buyback - v.short)} of the ${money(p.buyback)} will happen: ${limit}.`;
}

/** What a rating target costs to defend, or how much room it leaves. */
function targetText(s: Session, p: CapitalPlan): string {
  if (p.rating === 'none') return 'You may borrow up to 3.6x EBITDA. Below BBB you lose the funds that need investment grade: the P/E drops about 10% and new debt costs far more.';
  const c = ratingCost(s.state, p.rating);
  const stop = 'Buybacks stop before it is at risk. Break the promise and you lose credibility.';
  if (c.shed > 0) return `You need ${money(c.shed)} less debt to get to ${p.rating}. ${stop}`;
  const slump = c.inRecession >= 0 ? `still ${money(c.inRecession)} if profit fell by a quarter` : 'gone if profit fell by a quarter';
  return `You have ${money(c.room)} of room before you lose ${p.rating}, ${slump}. ${stop}`;
}
