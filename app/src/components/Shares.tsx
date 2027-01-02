/** How buybacks drive EPS: the sum for a plan, and the share count by year. The maths is game/shares.ts. */
import { useMemo } from 'react';
import { dollars, epsDelta, money, moneyUnit, pct } from '../../../game/format';
import { millions } from '../../../game/investors';
import type { Session } from '../../../game/session';
import { countDelta, countText, countUnit, shareHistory, type BuybackCase, type Gain, type PlanLine, type ShareRow } from '../../../game/shares';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');

/** What the interest is on: money borrowed for it, or cash that would have earned some. */
const interestLabel = (borrowed: number, spend: number) => (borrowed < moneyUnit() / 2 ? 'Interest that cash would earn' : borrowed > 0.98 * spend ? 'Interest on the new debt' : 'Interest, paid and not earned');

/** What the gain leaves out, or why it is small: new stock for employees, a dear price, debt, or a loss. */
function notes(c: BuybackCase): { id: string; text: string; bad?: boolean }[] {
  const out: { id: string; text: string; bad?: boolean }[] = [];
  // One decimal for all three, so that they add up as read.
  const like = c.without.shares;
  const whole = (x: number) => Math.round(x / countUnit(like)) * countUnit(like);
  const rest = whole(c.retired) - whole(c.staff);
  if (c.staff > 0.0005 * c.retired)
    out.push({
      id: 'staff',
      text:
        rest > 0
          ? `The first ${money(c.staffCost)} only offsets ${countText(c.staff, like)} new employee shares. The rest shrinks the count by ${countText(rest, like)}.`
          : `All of it only offsets new employee shares: they add ${countText(c.staff, like)}, and this retires ${countText(c.retired, like)}.`,
    });
  if (c.sold > 0.0005 * c.retired) out.push({ id: 'sold', text: `New shares you sell or pay with add another ${countText(c.sold, like)}.`, bad: true });
  if (c.borrowed >= moneyUnit() / 2 && c.borrowed <= 0.98 * c.spend) out.push({ id: 'debt', text: `${money(c.borrowed)} of it is borrowed.` });
  if (c.atFair !== null) out.push({ id: 'dear', text: c.atFair > c.fullGain.net ? `At a fair price the same money would retire more shares, and the full effect would be ${epsDelta(c.atFair)}.` : 'At this price the money retires fewer shares than it would at a fair one.', bad: true });
  // The verdict comes first.
  if (c.year.profit <= 0) out.unshift({ id: 'loss', text: 'With no profit this year, fewer shares only make the loss a share bigger.', bad: true });
  else if (c.fullGain.net < 0) out.unshift({ id: 'net', text: 'This buyback lowers EPS: the interest costs more than fewer shares add.', bad: true });
  return out;
}

/** The buyback plan's effect on EPS: profit ÷ shares before and after, then the gain in its parts. */
export function BuybackEps({ session: s, c }: { session: Session; c: BuybackCase }) {
  const line = (id: string, label: string, x: PlanLine) => (
    <tr data-testid={`case-${id}`} data-eps={x.eps}>
      <td>{label}</td>
      <td>{x.profit < 0 ? '−' : ''}{millions(x.profit)}</td>
      <td>{countText(x.shares)}</td>
      <td><strong>{dollars(x.eps)}</strong></td>
    </tr>
  );
  const part = (id: string, label: string, of: (g: Gain) => number, sum = false) => (
    <tr className={sum ? 'all' : ''} data-testid={`gain-${id}`} data-year={of(c.yearGain)} data-full={of(c.fullGain)}>
      <td>{label}</td>
      <td className={tone(of(c.yearGain))}>{epsDelta(of(c.yearGain))}</td>
      <td className={tone(of(c.fullGain))}>{epsDelta(of(c.fullGain))}</td>
    </tr>
  );
  const slower = c.yearGain.growth || c.fullGain.growth;
  return (
    <div className="eps-case" data-testid="eps-case">
      <table className="table case-sum">
        <thead>
          <tr>
            <th>{s.quarter % 4 ? 'The rest of the buyback' : 'What it does to EPS'}</th>
            <th>Profit</th>
            <th>÷ Shares</th>
            <th>= EPS</th>
          </tr>
        </thead>
        <tbody>
          {line('without', 'Without it', c.without)}
          {line('year', 'This year', c.year)}
          {line('full', 'Full effect', c.full)}
        </tbody>
      </table>
      <table className="table eps-parts">
        <thead>
          <tr>
            <th>Change in EPS</th>
            <th>This year</th>
            <th>Full effect</th>
          </tr>
        </thead>
        <tbody>
          {part('boost', 'Fewer shares', (g) => g.boost)}
          {part('interest', interestLabel(c.borrowed, c.spend), (g) => g.interest)}
          {slower ? part('growth', 'Slower growth from debt', (g) => g.growth) : null}
          {part('net', c.fullGain.net < 0 ? 'Net cost' : 'Net gain', (g) => g.net, true)}
        </tbody>
      </table>
      <p className="small muted">Full effect: a whole year with all those shares gone, at this year’s profit.</p>
      {notes(c).map((n) => (
        <p key={n.id} className={`small${n.bad ? ' loss' : ''}`} data-testid={`case-note-${n.id}`}>{n.text}</p>
      ))}
    </div>
  );
}

/** Your share count by year: bought back, issued and the difference, and what all of it did for EPS. */
export function ShareCount({ session: s }: { session: Session }) {
  const h = useMemo(() => shareHistory(s), [s]);
  if (!h) return null;
  const top = Math.max(1e-9, ...h.rows.flatMap((r) => [r.bought, r.issued]));
  const row = (r: ShareRow, sum = false) => (
    <tr key={r.label} className={sum ? 'all' : ''} data-testid="share-row" data-bought={r.bought} data-issued={r.issued} data-net={r.net}>
      <td>{r.label}</td>
      <td>{countDelta(-r.bought, h.now)}</td>
      <td className="share-bars" aria-hidden="true">
        {sum ? null : (
          <span>
            <i className="bought" style={{ width: `${(50 * r.bought) / top}%` }} />
            <i className="issued" style={{ width: `${(50 * r.issued) / top}%` }} />
          </span>
        )}
      </td>
      <td>{countDelta(r.issued, h.now)}</td>
      <td><strong>{countDelta(r.net, h.now)}</strong></td>
    </tr>
  );
  const fresh = ([['to employees', h.staff], ['sold for cash', h.sold], ['paid for companies', h.deals]] as const).filter(([, x]) => x >= 0.0005 * h.now);
  const moved = h.now / h.start - 1;
  const g = h.gain;
  return (
    <section className="panel share-count" data-testid="share-count" aria-label="Your share count">
      <h2>Your share count</h2>
      <p>
        {g ? (
          <>
            Your buybacks {g.net < 0 ? 'take' : 'add'} <strong className={tone(g.net)} data-testid="buyback-gain">{g.net ? dollars(Math.abs(g.net)) : 'less than a cent'}</strong> {g.net < 0 ? 'from' : 'to'} a year’s EPS: {dollars(g.after)}, against {dollars(g.before)} without them.
          </>
        ) : (
          'You haven’t bought back any stock yet.'
        )}
      </p>
      {g ? (
        <p className="small muted" data-testid="buyback-parts">
          Fewer shares {epsDelta(g.boost)}, interest {epsDelta(g.interest)}{h.owed > 0.05 * h.spent ? `, with ${money(h.owed)} of the ${money(h.spent)} still owed` : ''}. At the last four quarters’ profit.
        </p>
      ) : null}
      <table className="table share-table">
        <thead>
          <tr>
            <th />
            <th>Bought back</th>
            <th aria-hidden="true" />
            <th>Issued</th>
            <th>Net</th>
          </tr>
        </thead>
        <tbody>
          {h.rows.map((r) => row(r))}
          {h.rows.length > 1 ? row(h.total, true) : null}
        </tbody>
      </table>
      <p className="small muted">
        {countText(h.start)} shares when you took over, {countText(h.now)} now{Math.abs(moved) < 0.0005 ? '' : ` (${pct(Math.abs(moved), 1)} ${moved < 0 ? 'fewer' : 'more'})`}.
        {fresh.length ? ` New shares: ${fresh.map(([k, x]) => `${countText(x, h.now)} ${k}`).join(', ')}.` : ''}
      </p>
    </section>
  );
}
