import { STEPS, grain, open as unlocked } from '../../../game/size';
import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { lengthOf } from '../../../game/session';
import { stepAt, ATM_DISCOUNT, ON_PLAN, buyCase, buybackRecord, capitalSummary, cashGap, cashRead, checkText, flexLimit, flowsNow, isCapitalQuarter, restOf, sameCapital, stockValue, withFlex, yearView, type BuyCase, type CapitalCheck, type CapitalPlan, type CashRead, type FlexTo, type FlowBar, type YearView } from '../../../game/allocation';
import { askBoard, authLeft, authText, likelyAnswer, planRoom } from '../../../game/authorization';
import { AGENCY, agencyNote, capitalView, type AgencyNote } from '../../../game/capital';
import { creditRating, dollars, money, moneyUnit, nearest, pct, quarterShort, quarterTag } from '../../../game/format';
import { Icon } from './bits';
import { BuybackEps } from './Shares';
import { buybackCase, countText } from '../../../game/shares';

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
export function ValueLine({ session, brief = false }: { session: Session; brief?: boolean }) {
  const v = stockValue(session);
  if (v.pe === null) return <p className="small">Earnings are too close to zero, yours or a rival’s, for a P/E to judge the stock by.</p>;
  const gap = pct(Math.abs(v.premium));
  const read = { cheap: `${gap} below fair. Buying back is a bargain; selling stock is not.`, fair: Math.abs(v.premium) < 0.01 ? 'about fair. Timing neither helps nor hurts.' : `${gap} ${v.premium < 0 ? 'below' : 'above'} fair, which is normal for a sound company.`, dear: `${gap} above fair. A good price to sell stock at, a poor one to buy it back.` }[v.read];
  return (
    <p className="small value-line" data-testid="stock-value" data-read={v.read}>
      <span className={`value-chip ${v.read}`}>{{ cheap: 'Cheap', fair: 'Fair price', dear: 'Dear' }[v.read]}</span>
      <span>
        {brief ? <>The stock is at <strong>{v.pe.toFixed(1)}x</strong> earnings, {Math.abs(v.premium) < 0.01 ? 'right at' : `${gap} ${v.premium < 0 ? 'below' : 'above'}`} a fair {v.fair!.toFixed(1)}x.</> : <>Your stock trades at <strong>{v.pe.toFixed(1)}x</strong> earnings, against {v.fair!.toFixed(1)}x for your growth: {read}</>}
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
  if (!unlocked(session, 'bonds')) return <p className="small muted">{s.balance.debt >= moneyUnit() / 2 ? `${money(s.balance.debt)} in bank loans at ${pct(c.loans.rate, 1)}, a rate that floats. ` : 'You owe the bank nothing. '}The bond market opens at {money(STEPS[0]!.at)} in sales.</p>;
  if (!list.length) return <p className="small muted">No bonds outstanding, so nothing comes due.</p>;
  return (
    <div className="ladder" data-testid="maturity-ladder">
      {list.map((b, i) => (
        <div className="flow" key={`${b.due}-${b.rate}-${i}`}>
          <span>{b.due < lengthOf(session) ? quarterTag(b.due) : `Year ${Math.floor(b.due / 4) + 1}`}</span>
          <span className="flow-track" aria-hidden="true">
            <span className="flow-bar" style={{ width: `${(100 * b.amount) / top}%` }} />
          </span>
          <strong>
            {money(b.amount)} <span className="muted">at {pct(b.rate, 1)}</span>
          </strong>
        </div>
      ))}
      <div className="small muted">
        A new 10-year bond costs you {pct(c.newBond, 1)} today.{c.loans.amount >= moneyUnit() / 2 ? ` Another ${money(c.loans.amount)} is in bank loans at ${pct(c.loans.rate, 1)}, a rate that floats.` : ''}
      </div>
    </div>
  );
}

/** What the pace does: the same money, sooner or later, at a price you know or one you don't. */
function paceNote(s: Session, now: number): string {
  const left = Math.max(0, restOf(withFlex(s)).buyback - now);
  const last = s.quarter % 4 === 3;
  const pick = s.capitalCheck.buyback;
  const rest = left < moneyUnit() ? 'That finishes the year’s buybacks.' : last ? `${money(left)} of the year’s plan goes unspent and stays as cash.` : `Leaves ${money(left)} for later this year.`;
  if (pick === 'double') return `Same yearly total, sooner. ${rest} Pays off if the stock rises from here.`;
  if (pick === 'skip') return `${rest} Pays off if the stock falls first.`;
  return rest;
}

/** The light check in the other three quarters: buy more, buy less, or hold off selling. */
export function CheckControls({ session: s, onCheck }: { session: Session; onCheck: (c: CapitalCheck) => void }) {
  const { buyback: _pace, ...rest } = s.capitalCheck;
  const at = (check: CapitalCheck) => {
    const x = withFlex({ ...s, capitalCheck: { ...rest, ...check } });
    return flowsNow(x);
  };
  const plan = at({ buyback: 'plan' });
  const selling = plan.sale !== undefined || !!s.capitalCheck.pause;
  const due = at({ buyback: 'plan', pause: false }).sale?.amount ?? 0;
  const amounts = { skip: 0, plan: plan.buyback, double: at({ buyback: 'double' }).buyback };
  const set = (c: Partial<CapitalCheck>) => onCheck({ ...s.capitalCheck, kept: false, ...c });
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
          <div className="small muted">Sell stock at the market: {money(due)} this quarter</div>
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

/** The check on the briefing: how cash is doing, what is authorized, whether the stock is cheap, and one tap to keep the plan. Changes are made on the plan's own screen. */
function CapitalCheckPanel({ session: s, onOpen, onCheck }: { session: Session; onOpen: () => void; onCheck: (c: CapitalCheck) => void }) {
  const own = changed(s.capitalCheck);
  const kept = !own && !!s.capitalCheck.kept;
  const amount = flowsNow(withFlex(s)).buyback;
  const c = capitalView(s.state);
  const debt = useMemo(() => yearView(s, s.capital).leverage, [s]);
  const falls = debt > c.leverage && creditRating(debt) !== c.rating;
  return (
    <div className="panel capital-check" data-testid="capital-check">
      <CashHead session={s} />
      <AuthBar session={s} />
      <ValueLine session={s} brief />
      {falls ? <p className="small loss" data-testid="check-rating">On this plan, debt likely costs you the {c.rating} rating.</p> : null}
      {own ? <p className="small" data-testid="check-change"><strong>This quarter you</strong> {checkText(s.capitalCheck, amount)}.</p> : null}
      <div className="btn-row check-row">
        <button className="btn btn-outline" aria-pressed={kept} onClick={() => onCheck({ ...ON_PLAN, kept: true })} data-testid="check-keep">
          {own ? 'Undo' : kept ? 'Plan kept' : 'Keep the plan'}
        </button>
        <button className="btn btn-outline" onClick={onOpen} data-testid="capital-open">
          Change it
        </button>
      </div>
    </div>
  );
}

export const changed = (c: CapitalCheck) => c.buyback !== 'plan' || !!c.pause || !!c.flex;

/** The gap in whole millions, so it matches the two figures shown under it. */
export const cashHead = (r: Omit<CashRead, 'free' | 'spare'>): string => {
  if (r.plan === null) return 'The plan so far';
  const gap = nearest(nearest(r.now) - nearest(r.plan));
  return Math.abs(gap) < 10 * moneyUnit() ? 'Cash is close to plan' : `Cash is ${money(Math.abs(gap))} ${gap > 0 ? 'ahead of' : 'behind'} plan`;
};

/** Whether the year's cash is ahead of the plan or behind it. */
export function CashHead({ session: s }: { session: Session }) {
  const cash = cashGap(s);
  const sold = s.quarter % 4 > 0 && s.records.slice(-(s.quarter % 4)).some((r) => (r.cashFlow.divestitures ?? 0) > 0);
  return (
    <>
      <div className="t" data-testid="cash-read" data-read={cash.read}>
        <span className="tag-cat money">Capital check</span>
        {cashHead(cash)}
      </div>
      <p className="small">
        {sold ? 'The business, and what you sold of it, have' : 'The business has'} brought in {money(cash.now)} this year after plants and dividends{cash.plan === null ? '' : `, against ${money(cash.plan)} planned`}.
      </p>
    </>
  );
}

/** The controls of the quarter's check: whether to buy, how fast, and what to do with extra or missing cash. */
export function CashCheck({ session: s, view, onCheck, onAsk }: { session: Session; view: YearView; onCheck: (c: CapitalCheck) => void; onAsk: (next: Session) => void }) {
  const cash = useMemo(() => cashRead(s), [s]);
  return (
    <>
      <div className="panel capital-check">
        <CashHead session={s} />
        <FlexControls session={s} cash={cash} onCheck={onCheck} />
      </div>
      <h2>Buybacks</h2>
      <div className="panel capital-check">
        <AuthBar session={s} onAsk={onAsk} />
        <BuyCaseView session={s} view={view} />
        <CheckControls session={s} onCheck={onCheck} />
      </div>
    </>
  );
}

const FLEX_USES: { id: FlexTo; label: string }[] = [
  { id: 'buyback', label: 'Buybacks' },
  { id: 'debt', label: 'Debt' },
  { id: 'capex', label: 'Plants' },
  { id: 'deals', label: 'Deals' },
];

/** Put cash the plan has no use for to work, or cut back when it falls short. One use a quarter. */
function FlexControls({ session: s, cash, onCheck }: { session: Session; cash: CashRead; onCheck: (c: CapitalCheck) => void }) {
  const flex = s.capitalCheck.flex;
  const FLEX_STEP = stepAt(s.state);
  const [cut, setCut] = useState(flex ? flex.amount < 0 : cash.read === 'behind');
  const most = (to: FlexTo) => {
    const m = flexLimit(s, to);
    return cut ? Math.floor(m.cut / FLEX_STEP) * FLEX_STEP : Math.min(m.add, cash.free);
  };
  const set = (to: FlexTo | null, x = 0) => {
    const { flex: _f, ...rest } = s.capitalCheck;
    onCheck({ ...rest, kept: false, ...(to && x ? { flex: { to, amount: cut ? -x : x } } : {}) });
  };
  const first = (to: FlexTo) => Math.min(most(to), Math.max(FLEX_STEP, Math.round((Math.abs(cash.gap) || 2 * FLEX_STEP) / FLEX_STEP) * FLEX_STEP));
  const now = flex ? Math.abs(flex.amount) : 0;
  const short = !cut && cash.free < FLEX_STEP;
  return (
    <div className="plan-block" data-testid="flex">
      <div className="flex-head">
        <span className="small">
          {cut ? <strong>Cut back, to keep more cash</strong> : short ? 'No spare cash: the plan uses all of it.' : <><strong>{money(cash.spare)} spare</strong> by year-end, before any change. Put some to work?</>}
        </span>
        <button className="textbtn small" onClick={() => { set(null); setCut(!cut); }} data-testid="flex-mode">
          {cut ? 'Spend more instead' : 'Cut back instead'}
        </button>
      </div>
      {short ? null : (
        <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} role="group" aria-label={cut ? 'Cut back on' : 'Put extra cash into'}>
          {FLEX_USES.map((u) => (
            <button key={u.id} className="seg small-text" aria-pressed={flex?.to === u.id} disabled={most(u.id) < FLEX_STEP} onClick={() => (flex?.to === u.id ? set(null) : set(u.id, first(u.id)))} data-testid={`flex-${u.id}`}>
              {u.label}
            </button>
          ))}
        </div>
      )}
      {flex ? (
        <div className="plan-row flex-row">
          <div className="plan-label">
            <div className="s" data-testid="flex-note">{flexNote(s)}</div>
          </div>
          <div className="stepper" data-testid="flex-amount">
            <button className="seg" aria-label="Less" onClick={() => set(flex.to, now - FLEX_STEP)}>−</button>
            <span className="stepper-value">{money(now)}</span>
            <button className="seg" aria-label="More" disabled={now + FLEX_STEP > most(flex.to)} onClick={() => set(flex.to, now + FLEX_STEP)}>+</button>
          </div>
        </div>
      ) : !cut && !short && most('buyback') < FLEX_STEP ? (
        <p className="small muted">The board has authorized no more buybacks than the plan already uses.</p>
      ) : null}
    </div>
  );
}

/** What the change does to the year. */
function flexNote(s: Session): string {
  const [a, b] = [restOf(s), restOf(withFlex(s))];
  const to = s.capitalCheck.flex!.to;
  const move = `${money(a[to])} to ${money(b[to])}`;
  switch (to) {
    case 'buyback':
      return `Buybacks for the rest of the year go from ${move}${s.capitalCheck.buyback === 'plan' ? ', spread over the quarters left' : ''}.`;
    case 'debt':
      return `Debt repaid in the rest of the year goes from ${move}.`;
    case 'capex':
      return `Capital spending for the rest of the year goes from ${move}. ${b.capex > a.capex ? 'Newer machines add a little margin.' : 'Plants age, and margins with them.'}`;
    case 'deals':
      return `Cash kept for deals goes from ${move}.`;
  }
}

/** The board's authorization: how much is used, and asking for more. */
export function AuthBar({ session: s, onAsk }: { session: Session; onAsk?: (next: Session) => void }) {
  const [open, setOpen] = useState(false);
  const a = s.auth;
  const k = grain(s.state);
  const [ask, setAsk] = useState(() => Math.max(500 * k, Math.ceil((s.authCover?.asked ?? 1000 * k) / (500 * k)) * 500 * k));
  const likely = useMemo(() => (open && a ? likelyAnswer(s, ask) : null), [open, s, ask, a]);
  if (!a) return null;
  const last = s.asks?.at(-1);
  const left = authLeft(a);
  const step = (x: number) => k * (x > 2000 * k ? 500 : 250);
  return (
    <div className="plan-block auth" data-testid="auth" data-used={a.used} data-size={a.size}>
      <div className="flex-head">
        <span className="small">Authorized by the board</span>
        <strong className="small" data-testid="auth-text">{authText(a)}</strong>
      </div>
      <div className="meter-track" role="img" aria-label={`Buyback authorization: ${authText(a)}`}>
        <div className="meter-fill" style={{ width: `${a.size > 0 ? Math.min(100, (100 * a.used) / a.size) : 0}%` }} />
      </div>
      {last ? (
        <p className="small auth-answer" data-testid="auth-answer" data-granted={last.granted}>
          <strong>{last.granted >= last.asked ? `The board said yes to ${money(last.asked)}.` : last.granted ? `The board approved ${money(last.granted)} of the ${money(last.asked)} you asked for.` : `The board said no to ${money(last.asked)}.`}</strong> “{last.why}.”
        </p>
      ) : null}
      {onAsk ? (
        open ? (
          <div className="ask-board">
            <div className="plan-row">
              <div className="plan-label">
                <div className="t">Ask for</div>
                <div className="s">{left >= moneyUnit() ? `On top of the ${money(left)} you have left. ` : ''}It lasts until used and commits you to nothing.</div>
              </div>
              <div className="stepper" data-testid="ask-amount">
                <button className="seg" aria-label="Ask for less" disabled={ask <= 250 * k} onClick={() => setAsk(ask - step(ask))}>−</button>
                <span className="stepper-value">{money(ask)}</span>
                <button className="seg" aria-label="Ask for more" disabled={ask >= 10000 * k} onClick={() => setAsk(ask + step(ask + 1))}>+</button>
              </div>
            </div>
            <p className={`sale-read ${likely!.read === 'yes' ? 'good' : likely!.read === 'no' ? 'bad' : 'mixed'}`} data-testid="ask-likely" data-read={likely!.read}>
              <strong>{likely!.label}</strong>
              <span className="small">“{likely!.why}.”</span>
            </p>
            <div className="btn-row">
              <button className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => { onAsk(askBoard(s, ask)); setOpen(false); }} data-testid="ask-send">Ask the board</button>
            </div>
          </div>
        ) : (
          <button className="textbtn small" onClick={() => setOpen(true)} data-testid="ask-open">
            {a.size < 1 ? 'Ask the board to authorize buybacks' : 'Ask the board for more'}
          </button>
        )
      ) : null}
    </div>
  );
}

const TIGHT: Record<NonNullable<BuyCase['tight']>, string> = {
  debt: 'Debt is too high to be buying stock. Investors will mark you down for it.',
  cash: 'This takes cash the business needs to run. Investors will mark you down for it.',
};

/** Is it a good time to buy? The price against fair value, and what the rest of the year's buyback does. */
export function BuyCaseView({ session: s, view }: { session: Session; view?: YearView }) {
  const b = useMemo(() => buyCase(s, view), [s, view]);
  const c = useMemo(() => buybackCase(s), [s]);
  const cell = (label: string, value: string, tone = '') => (
    <div>
      <span className="stat-label">{label}</span>
      <strong className={tone}>{value}</strong>
    </div>
  );
  return (
    <>
      <ValueLine session={s} />
      {b ? (
        <div className="buy-case" data-testid="buy-case" data-read={b.read}>
          {c ? cell(`${money(c.spend)} retires`, `${countText(c.retired, s.state.sharesOutstanding)} (${pct(c.retired / s.state.sharesOutstanding, 1)})`) : null}
          {cell('Debt afterward', b.leverage < -0.05 ? 'None, net of cash' : `${b.leverage.toFixed(1)}x EBITDA`)}
        </div>
      ) : null}
      {b && c ? <BuybackEps session={s} c={c} /> : null}
      {b?.tight ? <p className="small loss" data-testid="buy-tight">{TIGHT[b.tight]}</p> : null}
    </>
  );
}

/** Whether a plan needs the CFO to go to the board, and what they expect to get. */
export const coverText = (s: Session, plan: CapitalPlan): string | null => {
  const left = authLeft(s.auth);
  if (s.authCover && plan.buyback > left) return `More than the board has authorized. Unless you ask first, the CFO asks for ${money(s.authCover.asked)} when you set the plan, and expects ${s.authCover.granted >= s.authCover.asked ? 'a yes' : `to get ${money(s.authCover.granted)}`}.`;
  return plan.buyback >= planRoom(s) - 1 ? 'That is all the board allows. Ask for more to go higher.' : null;
};

/** What your buybacks have cost against the price today. */
export function BuybackScore({ session }: { session: Session }) {
  const b = buybackRecord(session);
  if (!b) return null;
  const x = b.now / b.paid - 1;
  return (
    <p className="small" data-testid="buyback-record">
      So far you have bought back {money(b.spent)} of stock at {dollars(b.paid)} a share on average{b.spun ? ', less the business you spun off since' : ''}. It trades at {dollars(b.now)} today, {Math.abs(x) < 0.005 ? 'about what you paid.' : <><strong className={x >= 0 ? 'gain' : 'loss'}>{pct(Math.abs(x))} {x >= 0 ? 'more' : 'less'}</strong> than you paid.</>}
    </p>
  );
}

export const saleTerms = (s: Session, p: CapitalPlan) => (p.sale === 'offering' ? 'All at once this quarter, at a discount to the price' : `A quarter of it each quarter, ${pct(ATM_DISCOUNT, 1)} in fees`);
