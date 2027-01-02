import { earnsInterest } from '../../../game/bridges';
import { Analysts } from '../components/Analysts';
import { Exposed } from '../components/Campaign';
import { StockFeedback, Valuation } from '../components/Valuation';
import { ownedUnits } from '../../../game/units';
import type { QuarterRecord } from '../../../engine/types';
import type { Session } from '../../../game/session';
import { STREET, lengthOf, isPlanQuarter, planCalls, rivalMoves, tenureTsr } from '../../../game/session';
import { equityPosition, headcountNow, planSummary } from '../../../game/workforce';
import { agencyNote, capitalView } from '../../../game/capital';
import { capitalSummary, yearView } from '../../../game/allocation';
import { MarketCap, RankTable } from '../components/Investors';
import { TalentNote } from '../components/Talent';
import { Agency, AuthBar, BuybackScore } from '../components/Capital';
import { ttmOf } from '../../../game/kpis';
import { kpisSoFar } from '../../../game/restated';
import { restatedEps } from '../../../engine/metrics';
import { heldReturn } from '../../../game/spins';
import { rivalSpec } from '../../../game/rivals';
import { moveText } from '../../../game/news';
import { ANALYSTS } from '../../../game/people';
import { debtMultiple, dollars, dollarsAt, epsDelta, grade, money, moneyUnit, multiple, pct, pctDelta, quarterLabel, quarterTag, shareCount, wholeDollars } from '../../../game/format';
import { openCommitments } from '../../../game/promises';
import { cashPolicyText } from '../../../game/treasury';
import { CALL_QA } from '../../../game/call';
import { credScore } from '../../../game/explain';
import { coverageView } from '../../../game/analysts';
import { Fold, Header, Icon, LinkRow, Row } from '../components/bits';
import { DecisionList, type Openers } from '../components/DecisionList';
import { Logo, Mark, brandOf } from '../brand';
import { postureDef } from '../../../game/bu';
import { ChoiceScoreboard } from './Choices';
import { UnitCards } from './Units';
import { strategyDef, strategyNow } from '../../../game/strategy';
import { PlanPicture } from '../components/MainStrategy';
import { Scoreboard } from '../components/Scoreboard';
import { DayPanel } from '../components/DayTrack';
import { CustomerPanel, GrowthLadder } from '../components/Size';
import { STEPS, nextStep, open } from '../../../game/size';

const lastN = (s: Session, n: number) => s.records.slice(-n);
const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);
const turns = (x: number) => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(1)}x multiple`;
const level = (x: number) => (Math.abs(x - 1) < 0.01 ? 'Baseline' : pctDelta(x - 1, 0));

export function DecisionsTab({ session, on }: { session: Session; on: Openers }) {
  const s = session;
  const p = s.policy;
  return (
    <>
      <Header title="Decisions" when={quarterLabel(s.quarter)} />
      <DecisionList session={s} on={on} open />
      <div className="page folds">
        {s.pending.length > 0 ? (
          <Fold title="Could come back" value={s.pending.length}>
            <div data-testid="pending">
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
          </Fold>
        ) : null}
        {isPlanQuarter(s.quarter) && !planCalls(s).length ? <LinkRow title="People plan" note={planSummary(s.plan, s.planDefault)} onClick={on.onOpenPlan} testid="plan-link" /> : null}
        <Fold title="Standing orders on autopilot" testid="standing-orders">
        <div>
          {ownedUnits(s.state).map((u) => (
            <div key={u.id}>
              <div className="unit-head">{u.name}</div>
              <Row label="Posture">{postureDef(s.book[u.id]!.posture).label}</Row>
              <Row label="R&D">{level(p.rd[u.id] ?? 1)}</Row>
              <Row label="Sales team">{level(p.sales[u.id] ?? 1)}</Row>
            </div>
          ))}
          <div className="unit-head">Company</div>
          <Row label="Main strategy">{strategyDef(strategyNow(s)).label}</Row>
          <Row label="Capital plan">
            <span style={{ textAlign: 'right' }}>{capitalSummary(s.capital)}</span>
          </Row>
          <Row label="Spare cash">
            <span style={{ textAlign: 'right' }}>{cashPolicyText(s)}</span>
          </Row>
          <Row label="People plan">
            <span style={{ textAlign: 'right' }}>{planSummary(s.workforce.plan)}</span>
          </Row>
          <Row label="Full-year guidance">{s.guide ? `${dollars(s.guide.eps)}, given in ${quarterTag(s.guide.moves.at(-1)?.quarter ?? s.guide.from)}${s.guide.moved ? `, moved ${epsDelta(s.guide.moved)} by your deals` : ''}` : 'Set in the first quarter'}</Row>
        </div>
        <p className="small muted">Decision cards change these, and each unit’s posture scales them up or down. Everything else runs on the default plan.</p>
        </Fold>
      </div>
    </>
  );
}

export function CompanyTab({ session, onOpenUnits, onOpenBridges, onOpenCosts, onOpenChoices, onOpenNumbers, onOpenDeck }: { session: Session; onOpenUnits: () => void; onOpenBridges: () => void; onOpenCosts: () => void; onOpenChoices: () => void; onOpenNumbers: () => void; onOpenDeck: (i: number) => void }) {
  const s = session;
  const ttm = lastN(s, 4);
  const ebitdaTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0);
  const revTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);
  const epsTtm = restatedEps(s.state);
  const fcf = ttmOf(kpisSoFar(s), (k) => k.fcf);
  return (
    <>
      <Header title="Company" when={quarterLabel(s.quarter)} />
      <div className="page folds">
        <h1 className="company-name">
          <Logo brand={brandOf(s.state.config)} size={44} />
        </h1>
        {strategyNow(s) === 'mixed' ? null : (
          <>
            <h2>How your plan fits together</h2>
            <PlanPicture session={s} />
          </>
        )}
        {s.customer ? <CustomerPanel session={s} /> : null}
        <UnitCards session={s} onReview={onOpenUnits} />
        {s.records.length ? (
          <>
            <h2>Last quarter</h2>
            <LinkRow title="Where the money goes" note="Sales, costs, interest, taxes and profit, line by line" onClick={onOpenCosts} testid="costs-link" />
            <LinkRow title="Are your decisions paying off?" note="What each choice has earned so far" onClick={onOpenChoices} testid="choices-link" />
            <LinkRow title="Where growth came from" note="EPS by choice and by source, sales by unit" onClick={onOpenBridges} testid="bridges-link" />
            <LinkRow title="The numbers, and your effect on them" note="Against last year, and what comes next" onClick={onOpenNumbers} testid="numbers-link" />
            <PastDecks session={s} onOpen={onOpenDeck} />
          </>
        ) : null}
        <h2>The company in detail</h2>
        {nextStep(s) ? (
          <Fold title="Growing into a giant" note={`Next: ${nextStep(s)!.name.toLowerCase()}`} value={`${s.steps} of ${STEPS.length}`} testid="ladder-fold">
            <GrowthLadder session={s} />
          </Fold>
        ) : null}
        <Fold title="Investor Day targets" value={s.day.now ? s.day.now.targets.length : 'None'}>
          <DayPanel session={s} />
        </Fold>
        <Fold title="Your choices’ mark on the company">
          <ChoiceScoreboard session={s} />
        </Fold>
        <Fold title="Operating scoreboard" testid="scoreboard-fold">
          <Scoreboard session={s} />
        </Fold>
        <Fold title="People" value={`${(headcountNow(s) / 1000).toFixed(1)}k`}>
          <People session={s} />
        </Fold>
        <Fold title="Last four quarters" value={money(revTtm)}>
          <Row label="Revenue">{money(revTtm)}</Row>
          <Row label="Adjusted EBITDA margin">{pct(ebitdaTtm / revTtm, 1)}</Row>
          <Row label="Adjusted EPS">{dollars(epsTtm)}</Row>
          <Row label="Free cash flow">{ttm.length ? money(fcf) : 'After your first quarter'}</Row>
        </Fold>
        <Fold title="Debt and dividend" value={debtMultiple(capitalView(s.state).leverage)} testid="capital-detail">
          <Capital session={s} />
        </Fold>
      </div>
    </>
  );
}

/** Every quarter's slides so far, newest first, past jobs under their own marks. */
function PastDecks({ session: s, onOpen }: { session: Session; onOpen: (i: number) => void }) {
  const decks = (s.decks ?? []).map((d, i) => ({ d, i })).reverse();
  if (!decks.length) return null;
  return (
    <Fold title="Past earnings slides" value={decks.length} testid="past-decks">
      {decks.map(({ d, i }) => (
        <button className="past-deck" key={i} onClick={() => onOpen(i)} data-testid="past-deck">
          <Mark brand={brandOf(d.company)} size={26} />
          <span>
            <strong>{quarterLabel(d.quarter)}{d.company.ticker === s.state.config.ticker ? '' : ` at ${d.company.ticker}`}</strong>
            <small>{d.cover.headline}</small>
          </span>
          {Icon.chevron}
        </button>
      ))}
    </Fold>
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
      <div className="panel" data-testid="capital">
        <Agency note={agencyNote(s, yearView(session).leverage)} />
        <Row label="Net debt / EBITDA">{debtMultiple(c.leverage)}</Row>
        <Row label={c.room > 0 ? 'Room to borrow before a junk rating' : 'Investment grade'}>{c.room > 0 ? money(c.room) : 'Lost: every loan and bond costs far more'}</Row>
        {open(session, 'bonds') ? <Row label="A new 10-year bond today">{rate(c.newBond)}</Row> : <Row label="A new bank loan today">{rate(c.loans.rate)}</Row>}
        {last ? <Row label={earnsInterest(last.point.interest) ? 'Interest income last quarter, after what your debt cost' : 'Interest last quarter, after what your cash earned'}>{money(Math.abs(last.point.interest))}</Row> : null}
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
                <td>{x.due === s.quarter ? 'This quarter' : x.due < lengthOf(session) ? quarterTag(x.due) : 'After your term'}</td>
              </tr>
            ))}
            {c.loans.amount >= moneyUnit() / 2 ? (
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
        <Row label="Shares outstanding">{shareCount(s.sharesOutstanding, 0)}</Row>
        <AuthBar session={session} />
      </div>
      <BuybackScore session={session} />
    </>
  );
}

/** The workforce: how many, how they feel, how good they are, and what holds them. */
function People({ session }: { session: Session }) {
  const s = session;
  const w = s.workforce;
  const eq = equityPosition(w, s.state, s.quarter);
  const k = kpisSoFar(s);
  const rev = ttmOf(k, (x) => x.revenue);
  const sbc = ttmOf(k, (x) => (x.sbcPct ?? 0) * x.revenue);
  const dil = ttmOf(k, (x) => x.dilution);
  const net = ttmOf(k, (x) => x.netShares);
  return (
    <>
      <div className="panel" data-testid="workforce">
        <Row label="People">{(headcountNow(s) / 1000).toFixed(1)}k</Row>
        <Row label="Leaving a year"><span className={w.attrition > 0.16 ? 'loss' : ''}>{pct(w.attrition)}</span></Row>
        <TalentNote session={s} />
        <Row label="Company morale">{Math.round(w.morale)} of 100</Row>
        <Row label="Pay vs market">{Math.abs(w.payIndex - 1) < 0.0005 ? 'At market' : pctDelta(w.payIndex - 1)}</Row>
        <Row label="Unvested equity">{eq.underwater > 0.05 ? <span className={eq.underwater > 0.5 ? 'loss' : ''}>{pct(eq.underwater)} underwater</span> : 'Above water'}</Row>
        <Row label="Stock comp, last 4 qtrs">{k.length ? `${money(sbc)} · ${pct(sbc / rev, 1)} of revenue` : 'After your first quarter'}</Row>
        <Row label="Dilution, last 4 qtrs">{k.length ? `${pct(dil, 1)} gross · ${pctDelta(net)} net of buybacks` : 'After your first quarter'}</Row>
      </div>
    </>
  );
}

export function StreetTab({ session }: { session: Session }) {
  const s = session;
  const t = tenureTsr(s);
  const recent = lastN(s, 6).reverse();
  const coverage = coverageView(s);
  return (
    <>
      <Header title="The Street" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>
          {s.state.config.ticker} at {dollars(s.state.street.price)}
          {s.quarter ? <span className="h1-note">{t.annualized ? `Total return ${pctDelta(t.player)} a year with you, rivals’ average ${pctDelta(t.peers)}` : `Total return ${pctDelta(t.player)} with you, rivals’ average ${pctDelta(t.peers)}`}</span> : null}
        </h1>
        <MarketCap session={s} />
        <RankTable session={s} />
        <Valuation session={s} />
        {coverage ? (
          <Fold title="What analysts say" note={`${coverage.counts.Buy} Buy, ${coverage.counts.Hold} Hold, ${coverage.counts.Sell} Sell`} value={wholeDollars(coverage.target)} testid="analysts-fold">
            <Analysts session={s} />
          </Fold>
        ) : null}
        <Fold title="How the Street sees you" note="Credibility, business mix and return" value={`${credScore(s.state.street.credibility)} (${grade(s.state.street.credibility)})`} testid="sees-fold">
        <div>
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
          <Row label={t.annualized ? 'Your total return, a year' : 'Your total return so far'}>{s.quarter ? pctDelta(t.player) : '—'}</Row>
          <Row label={t.annualized ? 'Rivals’ average, a year' : 'Rivals’ average so far'}>{s.quarter ? pctDelta(t.peers) : '—'}</Row>
        </div>
        <p className="small muted">Street multiples range {STREET.regimeMultiple.recession}x to {STREET.regimeMultiple.expansion}x EBITDA over the cycle, before growth, leverage and credibility.</p>
        </Fold>
        <Exposed session={s} />
        <Fold title="What your stock does to the company" note="Morale, hiring, grants and deals" testid="effects-fold">
          <StockFeedback session={s} />
        </Fold>
        <Fold title="Your rivals" note={s.rivals.map((r) => rivalSpec(r.id).short).join(', ')} testid="rivals-fold">
        <div data-testid="peers">
          <table className="table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Price</th>
                <th>Last qtr</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <b>{s.state.config.ticker}</b> (you)
                </td>
                <td>{dollars(s.state.street.price)}</td>
                <td className={(s.records.at(-1)?.priceReturn ?? 0) >= 0 ? 'gain' : 'loss'}>{s.quarter ? pctDelta(heldReturn(s.records.at(-1)!)) : '—'}</td>
              </tr>
              {s.rivals.map((r) => {
                const ret = r.last?.priceReturn ?? 0;
                return (
                  <tr key={r.id}>
                    <td>
                      <span className="peer-swatch" style={{ borderTopColor: rivalSpec(r.id).color }} />
                      {rivalSpec(r.id).ticker}
                    </td>
                    <td>{dollarsAt(r.state.street.price, r.state.split)}</td>
                    <td className={ret >= 0 ? 'gain' : 'loss'}>{s.quarter ? pctDelta(ret) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          {s.rivals.map((r) => (
            <div className="person" key={r.id}>
              <Mark brand={brandOf(rivalSpec(r.id))} size={32} />
              <div>
                <div className="n">{rivalSpec(r.id).name}</div>
                <div className="small muted">{rivalSpec(r.id).blurb}</div>
              </div>
            </div>
          ))}
        </div>
        {rivalMoves(s).length > 0 ? (
          <>
            <h3 className="growth-sub">What they did lately</h3>
            <div>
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
        </Fold>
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
        <Fold title="Earnings record" note="Each quarter against the Street’s estimate" testid="record-fold">
        {recent.length === 0 ? (
          <p className="small muted">Your first report is at the end of this quarter.</p>
        ) : (
          <div>
            <table className="table">
              <thead>
                <tr>
                  <th>Quarter</th>
                  <th>EPS</th>
                  <th>Street</th>
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.quarter}>
                    <td>{quarterLabel(r.quarter - 1)}</td>
                    <td className={r.surprise > 0 ? 'gain' : r.surprise < 0 ? 'loss' : ''}>{dollars(r.income.adjustedEps)}</td>
                    <td>{dollars(r.consensus)}</td>
                    <td className={heldReturn(r) >= 0 ? 'gain' : 'loss'}>{pctDelta(heldReturn(r))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </Fold>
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
      </div>
    </>
  );
}
