import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { PERIODS, epsView, gaapView, revenueView, type BridgePeriod } from '../../../game/bridges';
import { epsDelta, sign, dollars, pctDelta, quarterLabel } from '../../../game/format';
import { Waterfall } from '../components/Waterfall';
import { Icon } from '../components/bits';
import { EpsByChoice } from './Choices';

const mil = (x: number) => `$${Math.abs(Math.round(x)).toLocaleString('en-US')}M`;
const milDelta = (x: number) => `${sign(Math.round(x))}${mil(x)}`;

const growthText = (x: number) => pctDelta(x);
const growthTone = (x: number) => (Math.abs(x) < 0.0005 ? 'muted' : x > 0 ? 'gain' : 'loss');

/** What drove growth: the adjusted-EPS and sales waterfalls, growth without deals, and the way from reported EPS to adjusted. */
export function GrowthPanels({ session, period, onPeriod }: { session: Session; period: BridgePeriod; onPeriod: (p: BridgePeriod) => void }) {
  const s = session;
  const eps = useMemo(() => epsView(s, period), [s, period]);
  const rev = useMemo(() => revenueView(s, period), [s, period]);
  const gaap = useMemo(() => gaapView(s), [s]);
  const change = Math.round(100 * (eps.to - eps.from)) / 100;
  const all = rev.growth.at(-1)!;
  return (
    <>
      <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="group" aria-label="Compare with">
        {PERIODS.map((p) => (
          <button key={p.id} className="seg small-text" aria-pressed={period === p.id} onClick={() => onPeriod(p.id)} data-testid={`period-${p.id}`}>
            {p.label}
          </button>
        ))}
      </div>

      <section className="moved flush growth" aria-label="Adjusted earnings per share, by source">
        <div className="growth-head">
          <h2>Adjusted EPS</h2>
          <div className="growth-big">
            <strong>{dollars(eps.to)}</strong>
            <span className={change > 0 ? 'gain' : change < 0 ? 'loss' : 'muted'}>
              {epsDelta(change)}
              {eps.from >= 0.1 ? ` (${pctDelta(change / eps.from, 0)})` : ''}
            </span>
          </div>
        </div>
        <p className="small" data-testid="eps-story">
          {eps.story}
        </p>
        <Waterfall big testid="eps-bridge" bridge={eps} level={dollars} delta={epsDelta} note={(r) => (r.id === 'shares' && (eps.buybacks || eps.dilution) ? `${r.note}: buybacks ${epsDelta(eps.buybacks)}, stock pay ${epsDelta(eps.dilution)}.` : r.id === 'shares' ? `${r.note}.` : r.note)} />
        <div className="src-split" data-testid="eps-split">
          <div>
            <span className="src-tag quality">From the business</span>
            <strong className={eps.quality > 0 ? 'gain' : eps.quality < 0 ? 'loss' : 'muted'}>{epsDelta(eps.quality)}</strong>
            <span className="small muted">volume, price, margin, SG&amp;A</span>
          </div>
          <div>
            <span className="src-tag engineering">Financial engineering</span>
            <strong className={eps.engineering > 0 ? 'gain' : eps.engineering < 0 ? 'loss' : 'muted'}>{epsDelta(eps.engineering)}</strong>
            <span className="small muted">tax, share count, one-off costs</span>
          </div>
        </div>
        {eps.other !== 0 ? <p className="small muted">Deals, R&amp;D and interest count as neither: {epsDelta(eps.other)}.</p> : null}
      </section>

      <section className="moved flush growth" aria-label="Sales, by source">
        <div className="growth-head">
          <h2>Sales</h2>
          <div className="growth-big">
            <strong>{mil(rev.byDriver.to)}</strong>
            <span className={growthTone(all.organic)}>{growthText(all.organic)} organic</span>
          </div>
        </div>
        <p className="small" data-testid="sales-story">
          {rev.story}
        </p>
        <Waterfall big testid="driver-bridge" bridge={rev.byDriver} level={mil} delta={milDelta} />
        <h3 className="growth-sub">By business</h3>
        <Waterfall big testid="unit-bridge" bridge={rev.byUnit} level={mil} delta={milDelta} />
        <table className="table business organic" data-testid="organic-table">
          <thead>
            <tr>
              <th>Growth</th>
              {rev.deals ? null : <th>Volume</th>}
              {rev.deals ? null : <th>Price</th>}
              <th>Organic</th>
              {rev.deals ? <th>Deals</th> : null}
              {rev.deals ? <th>Total</th> : null}
            </tr>
          </thead>
          <tbody>
            {rev.growth.map((r) => (
              <tr key={r.id} data-testid="organic-row" data-id={r.id} className={r.id === 'all' ? 'sum' : ''}>
                <td>{r.label}</td>
                {r.note ? (
                  <td colSpan={3} className="muted">
                    {r.note === 'New' ? 'New this year' : 'Left the company'}
                  </td>
                ) : (
                  (rev.deals ? [r.organic, r.deals, r.total] : [r.volume, r.price, r.organic]).map((x, i) => (
                    <td key={i} className={i === (rev.deals ? 0 : 2) ? `yours ${growthTone(x)}` : growthTone(x)}>
                      {growthText(x)}
                    </td>
                  ))
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="moved flush growth" aria-label="From reported to adjusted earnings per share" data-testid="gaap">
        <h2>From reported EPS to adjusted</h2>
        {gaap.rows.length ? (
          <>
            <p className="small muted">Special items cost or earned money this quarter but say little about how the business runs. Adjusted EPS leaves them out, and it’s the number the Street uses.</p>
            <Waterfall testid="gaap-bridge" bridge={gaap} level={dollars} delta={epsDelta} note={(r) => r.note} />
          </>
        ) : (
          <p className="small muted">No special items this quarter: reported (GAAP) EPS and adjusted EPS are both {dollars(gaap.to)}.</p>
        )}
        {gaap.ago && (gaap.rows.length || gaap.ago.gaap !== gaap.ago.adjusted) ? (
          <p className="small muted">
            A year ago: {dollars(gaap.ago.gaap)} reported, {dollars(gaap.ago.adjusted)} adjusted.
          </p>
        ) : null}
      </section>
    </>
  );
}

/** The first results screen: what drove growth. */
export function GrowthResults({ session, onNext }: { session: Session; onNext: () => void }) {
  const [period, setPeriod] = useState<BridgePeriod>('year');
  return (
    <>
      <header className="topbar">
        <div className="name">What drove growth</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        <GrowthPanels session={session} period={period} onPeriod={setPeriod} />
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="growth-next">
          How the business did
        </button>
      </div>
    </>
  );
}

/** The bridges as a screen, opened from the Company tab. */
export function BridgeScreen({ session, onBack }: { session: Session; onBack: () => void }) {
  const [period, setPeriod] = useState<BridgePeriod>('year');
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to company" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">What drove growth · {quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        <GrowthPanels session={session} period={period} onPeriod={setPeriod} />
        {session.ledger ? <EpsByChoice session={session} period={period} /> : null}
      </div>
    </>
  );
}
