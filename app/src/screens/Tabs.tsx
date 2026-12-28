import { StockFeedback, Valuation } from '../components/Valuation';
import { ownedUnits } from '../../../game/units';
import { useState } from 'react';
import type { QuarterRecord } from '../../../engine/types';
import type { Session } from '../../../game/session';
import { COMPANY, ENGINE, STREET, TENURE_QUARTERS, isPlanQuarter, planCalls, rivalMoves, tenureTsr } from '../../../game/session';
import { DIVISIONS, divisionMorale, equityPosition, need, planSummary } from '../../../game/workforce';
import { capitalView } from '../../../game/capital';
import { ttmOf } from '../../../game/kpis';
import { rivalSpec, rivalTsr } from '../../../game/rivals';
import { moveText } from '../../../game/news';
import { cardView, choiceSummary } from '../../../game/cards';
import { initiativeTitle, running, withOrders } from '../../../game/initiatives';
import { ANALYSTS, PEOPLE } from '../../../game/people';
import { capitalize, dollars, grade, money, multiple, pct, pctDelta, quarterLabel, quarterTag } from '../../../game/format';
import { openCommitments } from '../../../game/promises';
import { cashPolicyText } from '../../../game/treasury';
import { guideDef, CALL_QA } from '../../../game/call';
import { credScore } from '../../../game/explain';
import { DEFAULT_CUSHION, guideRead } from '../../../engine/street';
import { Icon, Row } from '../components/bits';
import { isReviewQuarter, postureDef, postureSummary, posturesOf, samePostures } from '../../../game/bu';
import { ChoiceScoreboard } from './Choices';
import { UnitCards } from './Units';
import { Scoreboard } from '../components/Scoreboard';
import { DayPanel } from '../components/DayTrack';
import { DealLink } from '../components/DealLink';
import { LaunchLink } from '../components/LaunchLink';
import { heldUnits } from '../../../engine/portfolio';
import { dayOpen, pickLabel } from '../../../game/investorday';

const lastN = (s: Session, n: number) => s.records.slice(-n);
const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);
/** Multiple turns the Street takes off for a habit of beating by too much (design doc §10). */
const sandbagTurns = (s: Session) => STREET.sandbagPenalty * Math.max(0, s.state.street.avgSurprise - STREET.sandbagTolerance);
const turns = (x: number) => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(1)}x multiple`;
const level = (x: number) => (Math.abs(x - 1) < 0.01 ? 'Baseline' : pctDelta(x - 1, 0));

function Header({ title, when }: { title: string; when?: string }) {
  return (
    <header className="topbar">
      <div className="name">{title}</div>
      {when ? <div className="when">{when}</div> : null}
    </header>
  );
}

export function DecisionsTab({ session, onOpenCard, onOpenStrategy, onOpenPlan, onOpenUnits, onOpenDay, onOpenDeal, onOpenLaunch }: { session: Session; onOpenLaunch: () => void; onOpenDeal: () => void; onOpenCard: (id: string) => void; onOpenStrategy: () => void; onOpenPlan: () => void; onOpenUnits: () => void; onOpenDay: () => void }) {
  const s = session;
  const p = s.policy;
  const active = running(withOrders(s));
  return (
    <>
      <Header title="Decisions" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>This quarter’s decisions</h1>
        {dayOpen(s) ? (
          <button className={`card-link${s.dayPicks.length ? ' done' : ''}`} onClick={onOpenDay}>
            <div>
              <div className="t">
                <span className="tag-cat strategy">Investor Day</span>
                Set your three-year targets
              </div>
              <div className="s">{s.dayPicks.length ? pickLabel(s.dayPicks) : 'Leave it, and the CFO gives the Street one safe target'}</div>
            </div>
            {s.dayPicks.length ? Icon.check : Icon.chevron}
          </button>
        ) : null}
        <LaunchLink session={s} onOpen={onOpenLaunch} />
        <DealLink session={s} onOpen={onOpenDeal} />
        {isReviewQuarter(s.quarter) ? (
          <button className={`card-link${samePostures(s.postures, posturesOf(s.book)) ? '' : ' done'}`} onClick={onOpenUnits}>
            <div>
              <div className="t">
                <span className="tag-cat strategy">Unit review</span>
                Invest, maintain, harvest, fix or exit
              </div>
              <div className="s">{postureSummary(s.postures, heldUnits(s.state).map((u) => u.id))}</div>
            </div>
            {samePostures(s.postures, posturesOf(s.book)) ? Icon.chevron : Icon.check}
          </button>
        ) : null}
        {isPlanQuarter(s.quarter) ? (
          <button className="card-link" onClick={onOpenPlan} data-testid="plan-link">
            <div>
              <div className="t">
                <span className="tag-cat people">People plan</span>
                {planCalls(s)[0] ?? 'The CHRO runs it'}
              </div>
              <div className="s">{planSummary(s.plan, s.planDefault)}</div>
            </div>
            {Icon.chevron}
          </button>
        ) : null}
        <button className="card-link" onClick={onOpenStrategy}>
          <div>
            <div className="t">
              <span className="tag-cat strategy">Strategy</span>
              Initiatives
            </div>
            <div className="s">{active.length ? active.map(initiativeTitle).join(', ') : 'None running'}</div>
          </div>
          {Icon.chevron}
        </button>
        {s.cards.map((c) => {
          const v = cardView(s, c);
          return (
            <button key={c.id} className={`card-link${c.choice ? ' done' : ''}`} onClick={() => onOpenCard(c.id)}>
              <div>
                <div className="t">
                  {c.cause ? <span className="tag-back">Comes back</span> : null}
                  {v.title}
                </div>
                <div className="s">{c.choice ? choiceSummary(s, c) : v.subtitle}</div>
              </div>
              {c.choice ? Icon.check : Icon.chevron}
            </button>
          );
        })}
        {s.pending.length > 0 ? (
          <>
            <h2>Could come back</h2>
            <div className="panel" data-testid="pending">
              {s.pending.map((p, i) => (
                <Row
                  key={i}
                  label={
                    <span>
                      {p.cause.title}
                      <span className="small muted" style={{ display: 'block' }}>
                        {p.cause.choice}
                      </span>
                    </span>
                  }
                >
                  <span className="muted nowrap">{quarterLabel(p.cause.quarter)}</span>
                </Row>
              ))}
            </div>
            <p className="small muted">Earlier choices with effects still to play out. Some may never come back.</p>
          </>
        ) : null}
        <h2>Standing orders on autopilot</h2>
        <div className="panel">
          {ownedUnits(s.state).map((u) => (
            <div key={u.id}>
              <div className="unit-head">{u.name}</div>
              <Row label="Posture">{postureDef(s.book[u.id]!.posture).label}</Row>
              <Row label="R&D">{level(p.rd[u.id] ?? 1)}</Row>
              <Row label="Capex">{level(p.capex[u.id] ?? 1)}</Row>
              <Row label="Sales team">{level(p.sales[u.id] ?? 1)}</Row>
            </div>
          ))}
          <div className="unit-head">Company</div>
          <Row label="Dividend payout">{pct(p.payout)} of earnings</Row>
          <Row label="Spare cash">
            <span style={{ textAlign: 'right' }}>{cashPolicyText(s)}</span>
          </Row>
          <Row label="People plan">
            <span style={{ textAlign: 'right' }}>{planSummary(s.workforce.plan)}</span>
          </Row>
          <Row label="Guidance">{s.history.at(-1)?.call ? `${capitalize(guideDef(s.history.at(-1)!.call!.guide).label)}, set with each quarter’s results` : 'Set each quarter with your results'}</Row>
        </div>
        <p className="small muted">Decision cards change these, and each unit’s posture scales them up or down. Everything else runs on the default plan.</p>
      </div>
    </>
  );
}

export function CompanyTab({ session, onOpenUnits, onOpenBridges }: { session: Session; onOpenUnits: () => void; onOpenBridges: () => void }) {
  const s = session;
  const ttm = lastN(s, 4);
  const ebitdaTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0);
  const revTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);
  const epsTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.adjEps, 0);
  const fcf = sum(ttm, (r) => r.cashFlow.cashFromOperations + r.cashFlow.capex);
  return (
    <>
      <Header title="Company" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>{COMPANY.name}</h1>
        {s.records.length ? (
          <button className="card-link" onClick={onOpenBridges} data-testid="bridges-link">
            <div>
              <div className="t">Where growth came from</div>
              <div className="s">EPS by choice and by source, sales by unit</div>
            </div>
            {Icon.chevron}
          </button>
        ) : null}
        <UnitCards session={s} onReview={onOpenUnits} />
        <DayPanel session={s} />
        <ChoiceScoreboard session={s} />
        <h2>Operating scoreboard</h2>
        <Scoreboard session={s} />
        <People session={s} />
        <h2>Last four quarters</h2>
        <div className="panel">
          <Row label="Revenue">{money(revTtm)}</Row>
          <Row label="Adjusted EBITDA margin">{pct(ebitdaTtm / revTtm, 1)}</Row>
          <Row label="Adjusted EPS">{dollars(epsTtm)}</Row>
          <Row label="Free cash flow">{ttm.length ? money(fcf) : 'After your first quarter'}</Row>
        </div>
        <Capital session={s} />
      </div>
    </>
  );
}

/** What you owe, to whom, at what rate and until when; and what goes to holders. */
function Capital({ session }: { session: Session }) {
  const s = session.state;
  const c = capitalView(s);
  const last = session.records.at(-1);
  const rate = (x: number) => pct(x, 1);
  return (
    <>
      <h2>Debt and dividend</h2>
      <div className="panel" data-testid="capital">
        <Row label="Credit rating">
          {c.rating}, {c.leverage < 1.5 ? 'strong' : c.leverage < ENGINE.junkStart ? 'sound' : 'junk'}
        </Row>
        <Row label="Net debt / EBITDA">{multiple(c.leverage)}</Row>
        <Row label={c.room > 0 ? 'Room to borrow before a junk rating' : 'Investment grade'}>{c.room > 0 ? money(c.room) : 'Lost: new bonds cost 1 pt more'}</Row>
        <Row label="A new 10-year bond today">{rate(c.newBond)}</Row>
        {last ? <Row label="Interest last quarter">{money(last.income.interestExpense)}</Row> : null}
        <Row label="Cash">{money(s.balance.cash)}</Row>
      </div>
      <div className="panel" style={{ marginTop: 8 }}>
        <table className="table" data-testid="debt-stack">
          <thead>
            <tr>
              <th>Debt, {money(s.balance.debt)} in all</th>
              <th>Rate</th>
              <th>Comes due</th>
            </tr>
          </thead>
          <tbody>
            {c.bonds.map((x) => (
              <tr key={`${x.due}-${x.rate}`}>
                <td>{money(x.amount)} bond</td>
                <td>{rate(x.rate)} fixed</td>
                <td>{x.due === s.quarter ? 'This quarter' : x.due < TENURE_QUARTERS ? quarterTag(x.due) : 'After your term'}</td>
              </tr>
            ))}
            {c.loans.amount >= 0.5 ? (
              <tr>
                <td>{money(c.loans.amount)} bank loans</td>
                <td>{rate(c.loans.rate)} floating</td>
                <td>No set date</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="panel" style={{ marginTop: 8 }}>
        <Row label="Dividend">
          {dollars(c.dividend)} a share a year · {rate(c.yield)} yield
        </Row>
        <Row label="Share of earnings paid out">{pct(c.payout)}</Row>
        <Row label="Shares outstanding">{s.sharesOutstanding.toFixed(0)}M</Row>
      </div>
    </>
  );
}

/** The workforce by division, pay, equity and the slow-moving systems behind them. */
function People({ session }: { session: Session }) {
  const s = session;
  const w = s.workforce;
  const eq = equityPosition(w, s.state, s.quarter);
  const k = s.kpis;
  const rev = ttmOf(k, (x) => x.revenue);
  const sbc = ttmOf(k, (x) => (x.sbcPct ?? 0) * x.revenue);
  const dil = ttmOf(k, (x) => x.dilution);
  const net = ttmOf(k, (x) => x.netShares);
  const health = (x: number) => (x >= 0.97 ? 'Sound' : x >= 0.9 ? 'Slipping' : 'Run down');
  return (
    <>
      <h2>People</h2>
      <div className="panel" data-testid="workforce">
        <table className="table">
          <thead>
            <tr>
              <th>Division</th>
              <th>Staffed</th>
              <th>Morale</th>
              <th>Talent</th>
              <th>Leaving</th>
            </tr>
          </thead>
          <tbody>
            {DIVISIONS.map((d) => {
              const x = w.divisions[d.id];
              const staffed = x.headcount / need(s.state, d.id);
              const m = divisionMorale(w, d.id);
              return (
                <tr key={d.id}>
                  <td>
                    {d.short} <span className="muted small">{(x.headcount / 1000).toFixed(1)}k</span>
                  </td>
                  <td className={staffed < 0.93 ? 'loss' : ''}>{Math.round(staffed * 100)}%</td>
                  <td className={m < 50 ? 'loss' : m > 72 ? 'gain' : ''}>{Math.round(m)}</td>
                  <td className={x.quality < 0.95 ? 'loss' : x.quality > 1.03 ? 'gain' : ''}>{Math.round(x.quality * 100)}</td>
                  <td className={x.attrition > 0.16 ? 'loss' : ''}>{pct(x.attrition)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="small muted kpi-foot">Staffed vs what the business needs. Talent: 100 = an average industrial team. Leaving: attrition a year.</div>
      </div>
      <div className="panel" style={{ marginTop: 8 }}>
        <Row label="Company morale">{Math.round(w.morale)} of 100</Row>
        <Row label="Pay vs market">{Math.abs(w.payIndex - 1) < 0.0005 ? 'At market' : pctDelta(w.payIndex - 1)}</Row>
        <Row label="Unvested equity">{eq.underwater > 0.05 ? <span className={eq.underwater > 0.5 ? 'loss' : ''}>{pct(eq.underwater)} underwater</span> : 'Above water'}</Row>
        <Row label="Stock comp, last 4 qtrs">{k.length ? `${money(sbc)} · ${pct(sbc / rev, 1)} of revenue` : 'After your first quarter'}</Row>
        <Row label="Dilution, last 4 qtrs">{k.length ? `${pct(dil, 1)} gross · ${pctDelta(net)} net of buybacks` : 'After your first quarter'}</Row>
        <Row label="IT systems">{health(w.systems)}</Row>
        <Row label="Finance controls">{health(w.controls)}</Row>
      </div>
    </>
  );
}

export function StreetTab({ session }: { session: Session }) {
  const s = session;
  const t = tenureTsr(s);
  const recent = lastN(s, 6).reverse();
  return (
    <>
      <Header title="The Street" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>
          {COMPANY.ticker} at {dollars(s.state.street.price)}
        </h1>
        <Valuation session={s} />
        <h2>How the Street sees you</h2>
        <div className="panel">
          <Row label="EV / EBITDA">{multiple(s.state.street.evMultiple || s.state.street.valuation.baseMultiple)}</Row>
          <Row label="Business mix, in the multiple">{turns(s.state.street.valuation.mix)}</Row>
          <Row label="Low-quality EPS growth">
            <span data-testid="street-quality">{s.state.street.valuation.lowQuality > 0.001 ? <span className="loss">{turns(-STREET.qualitySlope * s.state.street.valuation.lowQuality)}</span> : 'None'}</span>
          </Row>
          <Row label="Credibility">
            <span data-testid="street-cred">
              {credScore(s.state.street.credibility)} of 100 ({grade(s.state.street.credibility)})
            </span>
          </Row>
          <Row label="Your usual guidance cushion">
            <span data-testid="street-cushion">{pct(Math.abs(s.state.street.cushion ?? DEFAULT_CUSHION), 1)} {(s.state.street.cushion ?? DEFAULT_CUSHION) < 0 ? 'over' : 'under'} plan</span>
          </Row>
          <Row label="Your usual beat over guidance">{pctDelta(s.state.street.guideBeat ?? 0.03)}</Row>
          <Row label="Sandbagging discount">
            {sandbagTurns(s) > 0.005 ? <span className="loss">−{sandbagTurns(s).toFixed(1)}x multiple</span> : 'None'}
          </Row>
          <Row label={t.annualized ? 'Your TSR, per year' : 'Your TSR so far'}>{s.quarter ? pctDelta(t.player) : '—'}</Row>
          <Row label={t.annualized ? 'Peers, per year' : 'Peers so far'}>{s.quarter ? pctDelta(t.peers) : '—'}</Row>
        </div>
        <StockFeedback session={s} />
        <h2>Peer group</h2>
        <div className="panel" data-testid="peers">
          <table className="table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Price</th>
                <th>Last qtr</th>
                <th>{t.annualized ? 'TSR/yr' : 'TSR'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>{COMPANY.ticker}</b> (you)
                </td>
                <td>{dollars(s.state.street.price)}</td>
                <td className={(s.records.at(-1)?.priceReturn ?? 0) >= 0 ? 'gain' : 'loss'}>{s.quarter ? pctDelta(s.records.at(-1)!.priceReturn) : '—'}</td>
                <td>{s.quarter ? pctDelta(t.player) : '—'}</td>
              </tr>
              {s.rivals.map((r) => {
                const m = rivalTsr(r, s.quarter);
                const tsr = t.annualized ? Math.pow(m, 1 / t.years) - 1 : m - 1;
                const ret = r.last?.priceReturn ?? 0;
                return (
                  <tr key={r.id}>
                    <td>
                      <span className="peer-swatch" style={{ borderTopColor: rivalSpec(r.id).color }} />
                      {rivalSpec(r.id).ticker}
                    </td>
                    <td>{dollars(r.state.street.price)}</td>
                    <td className={ret >= 0 ? 'gain' : 'loss'}>{s.quarter ? pctDelta(ret) : '—'}</td>
                    <td>{s.quarter ? pctDelta(tsr) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel">
          {s.rivals.map((r) => (
            <div className="person" key={r.id}>
              <div className="avatar" style={{ background: 'var(--night-line)', color: rivalSpec(r.id).color }} aria-hidden="true">
                {rivalSpec(r.id).ticker.slice(0, 2)}
              </div>
              <div>
                <div className="n">{rivalSpec(r.id).name}</div>
                <div className="small muted">{rivalSpec(r.id).blurb}</div>
              </div>
            </div>
          ))}
        </div>
        {rivalMoves(s).length > 0 ? (
          <>
            <h2>Rival moves</h2>
            <div className="panel">
              {rivalMoves(s)
                .slice(0, 6)
                .map(({ rival, move }, i) => (
                  <Row key={i} label={moveText(rival, move).text}>
                    <span className="muted nowrap">{quarterLabel(move.quarter)}</span>
                  </Row>
                ))}
            </div>
          </>
        ) : null}
        {CALL_QA ? (
          <>
        <h2>On the record</h2>
        {openCommitments(s).length === 0 ? (
          <p className="small muted">No promises or claims waiting to be checked. What you promise on a call comes due later.</p>
        ) : (
          <div className="panel" data-testid="commitments">
            {openCommitments(s).map((c, i) => (
              <Row
                key={i}
                label={
                  <span>
                    {c.promise ? c.text : `Claim: ${c.text}`}
                    <span className="small muted" style={{ display: 'block' }}>
                      {c.said}
                    </span>
                  </span>
                }
              >
                <span className="muted nowrap">{quarterTag(c.due)}</span>
              </Row>
            ))}
          </div>
        )}
          </>
        ) : null}
        <h2>Earnings record</h2>
        {recent.length === 0 ? (
          <p className="small muted">Your first report is at the end of this quarter.</p>
        ) : (
          <div className="panel">
            <table className="table">
              <thead>
                <tr>
                  <th>Quarter</th>
                  <th>EPS</th>
                  <th>Street</th>
                  <th>Guide</th>
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.quarter}>
                    <td>{quarterLabel(r.quarter - 1)}</td>
                    <td className={r.surprise > 0 ? 'gain' : r.surprise < 0 ? 'loss' : ''}>{dollars(r.income.adjustedEps)}</td>
                    <td>{dollars(r.consensus)}</td>
                    <td className={guideRead(r.guideChange, STREET) === 'raise' ? 'gain' : guideRead(r.guideChange, STREET) === 'cut' ? 'loss' : ''}>{guideRead(r.guideChange, STREET)}</td>
                    <td className={r.priceReturn >= 0 ? 'gain' : 'loss'}>{pctDelta(r.priceReturn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {CALL_QA ? (
          <>
        <h2>Analysts</h2>
        <div className="panel">
          {Object.values(ANALYSTS).map((a) => (
            <div className="person" key={a.name}>
              <div className="avatar" style={{ background: 'var(--night-line)' }} aria-hidden="true">
                {a.initials}
              </div>
              <div>
                <div className="n">
                  {a.name}, {a.firm}
                </div>
                <div className="small muted">{a.stance}</div>
              </div>
            </div>
          ))}
        </div>
          </>
        ) : null}
        <p className="small muted">Street multiples range {STREET.regimeMultiple.recession}x to {STREET.regimeMultiple.expansion}x EBITDA over the cycle, before growth, leverage and credibility.</p>
      </div>
    </>
  );
}
