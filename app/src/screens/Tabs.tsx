import { useState } from 'react';
import type { QuarterRecord } from '../../../engine/types';
import type { Session } from '../../../game/session';
import { COMPANY, STREET, tenureTsr } from '../../../game/session';
import { cardView, choiceSummary } from '../../../game/cards';
import { ANALYSTS, PEOPLE } from '../../../game/people';
import { dollars, grade, money, multiple, pct, pctDelta, quarterLabel } from '../../../game/format';
import { Icon, Row } from '../components/bits';

const lastN = (s: Session, n: number) => s.records.slice(-n);
const sum = (rs: QuarterRecord[], f: (r: QuarterRecord) => number) => rs.reduce((a, r) => a + f(r), 0);
const level = (x: number) => (Math.abs(x - 1) < 0.01 ? 'Baseline' : pctDelta(x - 1, 0));

function Header({ title, when }: { title: string; when?: string }) {
  return (
    <header className="topbar">
      <div className="name">{title}</div>
      {when ? <div className="when">{when}</div> : null}
    </header>
  );
}

export function DecisionsTab({ session, onOpenCard }: { session: Session; onOpenCard: (id: string) => void }) {
  const s = session;
  const p = s.policy;
  return (
    <>
      <Header title="Decisions" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>This quarter’s decisions</h1>
        {s.cards.map((c) => {
          const v = cardView(s, c);
          return (
            <button key={c.id} className={`card-link${c.choice ? ' done' : ''}`} onClick={() => onOpenCard(c.id)}>
              <div>
                <div className="t">{v.title}</div>
                <div className="s">{c.choice ? choiceSummary(s, c) : v.subtitle}</div>
              </div>
              {c.choice ? Icon.check : Icon.chevron}
            </button>
          );
        })}
        <h2>Standing orders on autopilot</h2>
        <div className="panel">
          {COMPANY.units.map((u) => (
            <div key={u.id}>
              <div className="unit-head">{u.name}</div>
              <Row label="R&D">{level(p.rd[u.id] ?? 1)}</Row>
              <Row label="Capex">{level(p.capex[u.id] ?? 1)}</Row>
              <Row label="Sales team">{level(p.sales[u.id] ?? 1)}</Row>
            </div>
          ))}
          <div className="unit-head">Company</div>
          <Row label="Dividend payout">{pct(p.payout)} of earnings</Row>
          <Row label="Guidance">{p.sandbag >= 0.05 ? 'Low' : p.sandbag > 0.01 ? 'A bit low' : p.sandbag > -0.01 ? 'To plan' : 'Stretch'}</Row>
        </div>
        <p className="small muted">Decision cards change these. Everything else runs on the default plan.</p>
      </div>
    </>
  );
}

export function CompanyTab({ session }: { session: Session }) {
  const s = session;
  const ttm = lastN(s, 4);
  const b = s.state.balance;
  const ebitdaTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0);
  const revTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.revenue, 0);
  const epsTtm = s.state.trailing.slice(-4).reduce((a, t) => a + t.adjEps, 0);
  const fcf = sum(ttm, (r) => r.cashFlow.cashFromOperations + r.cashFlow.capex);
  return (
    <>
      <Header title="Company" when={quarterLabel(s.quarter)} />
      <div className="page">
        <h1>{COMPANY.name}</h1>
        <h2>Business units, this quarter</h2>
        <div className="panel">
          {s.state.units.map((u) => {
            const byUnit = s.records.at(-1)?.income.byUnit.find((x) => x.id === u.id);
            return (
              <div key={u.id}>
                <div className="unit-head">{u.name}</div>
                <Row label="Revenue">{money(u.quarterlyRevenue)}</Row>
                {byUnit ? <Row label="Operating margin">{pct(byUnit.ebit / Math.max(1, byUnit.revenue), 1)}</Row> : null}
                <Row label="Price level vs start">{pctDelta(u.priceIndex - 1)}</Row>
              </div>
            );
          })}
        </div>
        <h2>Last four quarters</h2>
        <div className="panel">
          <Row label="Revenue">{money(revTtm)}</Row>
          <Row label="Adjusted EBITDA margin">{pct(ebitdaTtm / revTtm, 1)}</Row>
          <Row label="Adjusted EPS">{dollars(epsTtm)}</Row>
          <Row label="Free cash flow">{ttm.length ? money(fcf) : 'After your first quarter'}</Row>
        </div>
        <h2>Balance sheet</h2>
        <div className="panel">
          <Row label="Cash">{money(b.cash)}</Row>
          <Row label="Debt">{money(b.debt)}</Row>
          <Row label="Net debt / EBITDA">{multiple((b.debt - b.cash) / ebitdaTtm)}</Row>
          <Row label="Shares outstanding">{s.state.sharesOutstanding.toFixed(0)}M</Row>
        </div>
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
        <div className="panel">
          <Row label="EV / EBITDA">{multiple(s.state.street.evMultiple || s.state.street.valuation.baseMultiple)}</Row>
          <Row label="Credibility">{grade(s.state.street.credibility)}</Row>
          <Row label={t.annualized ? 'Your TSR, per year' : 'Your TSR so far'}>{s.quarter ? pctDelta(t.player) : '—'}</Row>
          <Row label={t.annualized ? 'Peers, per year' : 'Peers so far'}>{s.quarter ? pctDelta(t.peers) : '—'}</Row>
        </div>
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
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.quarter}>
                    <td>{quarterLabel(r.quarter - 1)}</td>
                    <td className={r.surprise >= 0 ? 'gain' : 'loss'}>{dollars(r.income.adjustedEps)}</td>
                    <td>{dollars(r.consensus)}</td>
                    <td className={r.priceReturn >= 0 ? 'gain' : 'loss'}>{pctDelta(r.priceReturn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
        <p className="small muted">Street multiples range {STREET.regimeMultiple.recession}x to {STREET.regimeMultiple.expansion}x EBITDA over the cycle, before growth, leverage and credibility.</p>
      </div>
    </>
  );
}

export function TeamTab({ onNewGame }: { onNewGame: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Header title="Team" />
      <div className="page">
        <h1>Your executive team</h1>
        <div className="panel">
          {Object.values(PEOPLE).map((p) => (
            <div className="person" key={p.name}>
              <div className="avatar" style={{ background: p.color }} aria-hidden="true">
                {p.initials}
              </div>
              <div>
                <div className="n">{p.name}</div>
                <div className="small muted">{p.role}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="small muted">Hiring, firing and each executive’s autopilot policy come in a later update.</p>
        <div className="spacer" />
        <button className="btn btn-outline" onClick={() => (confirm ? onNewGame() : setConfirm(true))} data-testid="new-game">
          {confirm ? 'Tap again to erase this game and start over' : 'Start a new game'}
        </button>
      </div>
    </>
  );
}
