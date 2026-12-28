import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { TENURE_QUARTERS } from '../../../game/session';
import { ATM_DISCOUNT, buybackRecord, capitalSummary, isCapitalQuarter, quarterFlows, sameCapital, stockValue, yearView, type CapitalCheck, type CapitalPlan, type FlowBar, type YearView } from '../../../game/allocation';
import { AGENCY, agencyNote, capitalView, type AgencyNote } from '../../../game/capital';
import { stockDiscount } from '../../../game/mna';
import { dollars, money, pct, quarterShort, quarterTag } from '../../../game/format';
import { Icon } from './bits';

/** Where the year's cash comes from and where it goes. Both sides share one scale and add up to the same. */
export function SourcesAndUses({ view }: { view: YearView }) {
  const total = (xs: FlowBar[]) => xs.reduce((a, x) => a + x.v, 0);
  const top = Math.max(1, ...[...view.sources, ...view.uses].map((x) => x.v));
  const side = (title: string, xs: FlowBar[], id: 'in' | 'out') => (
    <div className={`flows ${id}`} data-testid={`flows-${id}`}>
      <div className="flows-head">
        <span>{title}</span>
        <strong>{money(total(xs))}</strong>
      </div>
      {xs.map((x) => (
        <div className="flow" key={x.id} data-id={x.id} data-value={x.v}>
          <span>{x.label}</span>
          <span className="flow-track" aria-hidden="true">
            <span className="flow-bar" style={{ width: `${Math.max(1, (100 * x.v) / top)}%` }} />
          </span>
          <strong>{money(x.v)}</strong>
        </div>
      ))}
    </div>
  );
  return (
    <div className="panel flows-panel" data-testid="sources-uses">
      {side('Cash in', view.sources, 'in')}
      {side('Cash out', view.uses, 'out')}
    </div>
  );
}

/** Your P/E against what your growth would earn: is the stock worth buying, or selling? */
export function ValueLine({ session }: { session: Session }) {
  const v = stockValue(session);
  if (v.pe === null) return <p className="small">With next to no earnings there is no P/E to judge the stock by.</p>;
  const gap = pct(Math.abs(v.premium));
  const read = { cheap: `${gap} below fair. Buying back is a bargain; selling stock is not.`, fair: Math.abs(v.premium) < 0.01 ? 'about fair. Timing neither helps nor hurts.' : `${gap} ${v.premium < 0 ? 'below' : 'above'} fair, which is normal for a sound company.`, dear: `${gap} above fair. A good price to sell stock at, a poor one to buy it back.` }[v.read];
  return (
    <p className="small value-line" data-testid="stock-value" data-read={v.read}>
      <span className={`value-chip ${v.read}`}>{{ cheap: 'Cheap', fair: 'Fair', dear: 'Dear' }[v.read]}</span>
      <span>
        Your stock trades at <strong>{v.pe.toFixed(1)}x</strong> earnings, against {v.fair!.toFixed(1)}x for your growth: {read}
      </span>
    </p>
  );
}

export function Agency({ note }: { note: AgencyNote }) {
  return (
    <div className="agency" data-testid="agency-note" data-outlook={note.outlook}>
      <div className={`agency-grade ${note.outlook}`}>{note.rating}</div>
      <div>
        <div className="small">
          <strong>{AGENCY}</strong> · outlook {note.outlook}
        </div>
        <div className="small muted">{note.text}</div>
      </div>
    </div>
  );
}

/** What comes due when, and what it would cost to replace today. */
export function MaturityLadder({ session, issue = 0 }: { session: Session; issue?: number }) {
  const s = session.state;
  const c = capitalView(s);
  const list = issue > 0 ? [...c.bonds, { amount: issue, rate: c.newBond, due: s.quarter + 40 }] : c.bonds;
  const top = Math.max(1, ...list.map((b) => b.amount));
  if (!list.length) return <p className="small muted">No bonds outstanding, so nothing comes due.</p>;
  return (
    <div className="ladder" data-testid="maturity-ladder">
      {list.map((b, i) => (
        <div className="flow" key={`${b.due}-${b.rate}-${i}`}>
          <span>{b.due < TENURE_QUARTERS ? quarterTag(b.due) : `Year ${Math.floor(b.due / 4) + 1}`}</span>
          <span className="flow-track" aria-hidden="true">
            <span className="flow-bar" style={{ width: `${(100 * b.amount) / top}%` }} />
          </span>
          <strong>
            {money(b.amount)} <span className="muted">at {pct(b.rate, 1)}</span>
          </strong>
        </div>
      ))}
      <div className="small muted">
        A new 10-year bond costs you {pct(c.newBond, 1)} today.{c.loans.amount >= 0.5 ? ` Another ${money(c.loans.amount)} is in bank loans at ${pct(c.loans.rate, 1)}, a rate that floats.` : ''}
      </div>
    </div>
  );
}

/** What the pace does: the same money, sooner or later, at a price you know or one you don't. */
function paceNote(s: Session, now: number): string {
  const left = Math.max(0, s.capital.buyback - s.capitalUsed.bought - now);
  const last = s.quarter % 4 === 3;
  const pick = s.capitalCheck.buyback;
  const rest = left < 1 ? 'That finishes the year’s buybacks.' : last ? `${money(left)} of the year’s plan goes unspent and stays as cash.` : `Leaves ${money(left)} for later this year.`;
  if (pick === 'double') return `Same yearly total, sooner. ${rest} Pays off if the stock rises from here.`;
  if (pick === 'skip') return `${rest} Pays off if the stock falls first.`;
  return rest;
}

/** The light check in the other three quarters: buy more, buy less, or hold off selling. */
export function CheckControls({ session: s, onCheck }: { session: Session; onCheck: (c: CapitalCheck) => void }) {
  const at = (check: CapitalCheck) => quarterFlows(s.state, s.capital, s.capitalUsed, check, stockDiscount(s), (s.flags.deleverUntil ?? -1) > s.quarter);
  const plan = at({ buyback: 'plan' });
  const selling = plan.sale !== undefined;
  const amounts = { skip: 0, plan: plan.buyback, double: at({ buyback: 'double' }).buyback };
  const set = (c: Partial<CapitalCheck>) => onCheck({ ...s.capitalCheck, ...c });
  return (
    <>
      {plan.buyback > 0.5 ? (
        <div className="plan-block">
          <div className="small muted">Buy back stock this quarter</div>
          <div className="segmented" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="group" aria-label="Buyback this quarter">
            {(['skip', 'plan', 'double'] as const).map((id) => (
              <button key={id} className="seg two-line" aria-pressed={s.capitalCheck.buyback === id} onClick={() => set({ buyback: id })} data-testid={`check-${id}`}>
                {{ skip: 'Wait', plan: 'As planned', double: 'Buy faster' }[id]}
                <span>{id === 'skip' ? 'nothing now' : money(amounts[id])}</span>
              </button>
            ))}
          </div>
          <div className="small muted" data-testid="check-note">
            {paceNote(s, amounts[s.capitalCheck.buyback])}
          </div>
        </div>
      ) : plan.diverted > 0.5 ? (
        <p className="small">Debt is too close to the limit, so this quarter’s {money(plan.diverted)} buyback repays debt instead.</p>
      ) : null}
      {selling ? (
        <div className="plan-block">
          <div className="small muted">Sell stock at the market: {money(plan.sale!.amount)} this quarter</div>
          <div className="segmented" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }} role="group" aria-label="Stock sale this quarter">
            {[false, true].map((pause) => (
              <button key={String(pause)} className="seg" aria-pressed={!!s.capitalCheck.pause === pause} onClick={() => set({ pause })} data-testid={pause ? 'check-pause' : 'check-sell'}>
                {pause ? 'Pause' : 'Keep selling'}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** The capital plan on the list of decisions: the whole plan in a first quarter, the light check in the others. */
export function CapitalLink({ session: s, onOpen, onCheck }: { session: Session; onOpen: () => void; onCheck: (c: CapitalCheck) => void }) {
  if (isCapitalQuarter(s.quarter)) {
    const own = !sameCapital(s.capital, s.capitalDefault);
    return (
      <button className={`card-link${own ? ' done' : ''}`} onClick={onOpen} data-testid="capital-card">
        <div>
          <div className="t">
            <span className="tag-cat money">Capital plan</span>
            Decide where this year’s cash goes
          </div>
          <div className="s">{own ? `Your plan: ${capitalSummary(s.capital, s.capitalDefault)}` : `The CFO’s plan: ${capitalSummary(s.capital)}`}</div>
        </div>
        {own ? Icon.check : Icon.chevron}
      </button>
    );
  }
  return <CapitalCheckPanel session={s} onOpen={onOpen} onCheck={onCheck} />;
}

function CapitalCheckPanel({ session: s, onOpen, onCheck }: { session: Session; onOpen: () => void; onCheck: (c: CapitalCheck) => void }) {
  const view = useMemo(() => yearView(s), [s]);
  const note = agencyNote(s.state, view.leverage);
  const flows = quarterFlows(s.state, s.capital, s.capitalUsed, { buyback: 'plan' }, 0, (s.flags.deleverUntil ?? -1) > s.quarter);
  const live = flows.buyback > 0.5 || flows.sale !== undefined;
  return (
    <div className="panel capital-check" data-testid="capital-check">
      <div className="t">
        <span className="tag-cat money">Capital check</span>
        {live ? `${quarterShort(s.quarter)}: change the pace, or leave it` : 'Nothing to change this quarter'}
      </div>
      <ValueLine session={s} />
      <CheckControls session={s} onCheck={onCheck} />
      <button className="quiet-link flush" onClick={onOpen} data-testid="capital-open">
        Rated {note.rating}, outlook {note.outlook}. Debt ends the year at {view.leverage.toFixed(1)}x EBITDA. <span className="link">See the plan</span>
      </button>
    </div>
  );
}

/** What your buybacks have cost against the price today. */
export function BuybackScore({ session }: { session: Session }) {
  const b = buybackRecord(session);
  if (!b) return null;
  const x = b.now / b.paid - 1;
  return (
    <p className="small" data-testid="buyback-record">
      So far you have bought back {money(b.spent)} of stock at {dollars(b.paid)} a share on average. It trades at {dollars(b.now)} today, <strong className={x >= 0 ? 'gain' : 'loss'}>{pct(Math.abs(x))} {x >= 0 ? 'more' : 'less'}</strong> than you paid.
    </p>
  );
}

export const saleTerms = (s: Session, p: CapitalPlan) => (p.sale === 'offering' ? 'All at once this quarter, at a discount to the price' : `A quarter of it each quarter, ${pct(ATM_DISCOUNT, 1)} in fees`);
